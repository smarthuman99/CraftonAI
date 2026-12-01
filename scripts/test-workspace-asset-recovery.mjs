// Exercise the real production Vite preload helper and React boundary, including
// its cached failed CSS list. This fixture never connects to customer services.
import assert from "node:assert/strict";
import { readFile, writeFile, mkdir, mkdtemp } from "node:fs/promises";
import path from "node:path";
import http from "node:http";
import { build } from "vite";
import react from "@vitejs/plugin-react";
import { chromium } from "playwright";

const root = process.cwd();
await mkdir(path.join(root, "server/.cache"), { recursive: true });
const fixture = await mkdtemp(path.join(root, "server/.cache/workspace-asset-test-"));
const source = (file) => path.join(root, file).replaceAll("\\", "/");
const errorTrap = (await readFile("index.html", "utf8")).match(/<script>([\s\S]*?)<\/script>/)[0];
await writeFile(
  path.join(fixture, "index.html"),
  `<html><head>${errorTrap}</head><body><div id="root"></div><script type="module" src="/main.jsx"></script></body></html>`
);
await writeFile(
  path.join(fixture, "main.jsx"),
  `import React from 'react';import{createRoot}from'react-dom/client';import{deferredWorkspace}from ${JSON.stringify(source("src/components/DeferredWorkspace.jsx"))};import ${JSON.stringify(source("src/components/listPagination.css"))};const Workspace=deferredWorkspace(()=>import('./LazyPanel.jsx'));function App(){const[open,setOpen]=React.useState(false);return <><header>Existing Crafton navigation</header><input aria-label="unsaved note"/><button onClick={()=>setOpen(true)}>Open project</button>{open&&<Workspace lang="En"/>}</>};createRoot(document.getElementById('root')).render(<App/>);`
);
await writeFile(
  path.join(fixture, "LazyPanel.jsx"),
  "import React from 'react';import Secondary from './Secondary.jsx';import './panel.css';export default function Panel(){return <section className='test-panel'>Project loaded<Secondary/></section>}"
);
await writeFile(
  path.join(fixture, "Secondary.jsx"),
  "import React from 'react';import './secondary.css';export default function Secondary(){return <div className='test-secondary'>Details loaded</div>}"
);
await writeFile(path.join(fixture, "panel.css"), ".test-panel{color:rgb(31,42,53)}");
await writeFile(path.join(fixture, "secondary.css"), ".test-secondary{background-color:rgb(61,72,83)}");
await build({
  root: fixture,
  configFile: false,
  logLevel: "error",
  plugins: [react()],
  build: {
    rollupOptions: { output: { manualChunks: (id) => (id.endsWith("/Secondary.jsx") ? "SharedPanel" : undefined) } }
  }
});
const dist = path.join(fixture, "dist");
const server = http.createServer(async (req, res) => {
  const pathname = new URL(req.url, "http://localhost").pathname;
  const file = path.resolve(dist, "." + (pathname === "/" ? "/index.html" : pathname));
  if (!file.startsWith(dist + path.sep)) {
    res.writeHead(403).end();
    return;
  }
  try {
    const body = await readFile(file);
    res.writeHead(200, {
      "Content-Type": file.endsWith(".css")
        ? "text/css"
        : file.endsWith(".js")
          ? "application/javascript"
          : "text/html",
      "Cache-Control": "no-store"
    });
    res.end(req.method === "HEAD" ? undefined : body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || "chrome", headless: true });
try {
  for (const scenario of ["normal", "transient", "expired", "missing", "module-missing"]) {
    const context = await browser.newContext();
    const page = await context.newPage();
    let blocked = scenario === "expired";
    const failed = new Set();
    await page.route("**/assets/*", async (route) => {
      const request = route.request(),
        url = request.url();
      const lazyCss = /\/(?:LazyPanel|SharedPanel)-[^/]+\.css$/.test(url);
      if (scenario === "module-missing" && /\/LazyPanel-[^/]+\.js$/.test(url)) {
        await route.fulfill({ status: 404, body: "missing" });
        return;
      }
      if (lazyCss && (blocked || scenario === "missing")) {
        await route.fulfill({ status: blocked ? 401 : 404, contentType: "text/html", body: "unavailable" });
        return;
      }
      if (lazyCss && scenario === "transient" && request.method() === "GET" && !failed.has(url)) {
        failed.add(url);
        await route.abort();
        return;
      }
      await route.continue();
    });
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.getByLabel("unsaved note").fill("Preserve this draft");
    if (scenario === "normal") {
      await page.evaluate(() => {
        Promise.reject(new TypeError("Failed to fetch"));
      });
      const notice = page.locator("#crafton-connection-notice");
      await notice.waitFor();
      await page.evaluate(() => {
        Promise.reject(new TypeError("Failed to fetch"));
      });
      await notice.getByRole("button").click();
      assert.equal(await page.locator("#crafton-error-overlay").count(), 0);
      assert.equal(await page.getByLabel("unsaved note").inputValue(), "Preserve this draft");
      await page.evaluate(() =>
        window.dispatchEvent(new CustomEvent("crafton:connection", { detail: { scope: "auth" } }))
      );
      await notice.waitFor();
      await page.evaluate(() =>
        window.dispatchEvent(new CustomEvent("crafton:connection", { detail: { scope: "auth", resolved: true } }))
      );
      await notice.waitFor({ state: "detached" });
    }
    await page.getByRole("button", { name: "Open project", exact: true }).click();
    if (scenario === "expired") {
      await page.getByRole("link", { name: "Re-enter preview password", exact: true }).waitFor();
      assert.equal(
        await page.getByRole("link", { name: "Re-enter preview password" }).getAttribute("target"),
        "_blank"
      );
      assert.equal(await page.locator(".test-panel").count(), 0, "Do not render without required CSS");
      blocked = false;
      await page.getByRole("button", { name: "Retry", exact: true }).click();
    }
    if (scenario === "missing" || scenario === "module-missing") {
      await page.getByRole("button", { name: "Refresh page", exact: true }).waitFor();
    } else {
      await page.getByText("Project loaded", { exact: false }).waitFor();
      const colors = await page.locator(".test-panel").evaluate((el) => ({
        foreground: getComputedStyle(el).color,
        background: getComputedStyle(el.querySelector(".test-secondary")).backgroundColor
      }));
      assert.deepEqual(colors, { foreground: "rgb(31, 42, 53)", background: "rgb(61, 72, 83)" });
    }
    if (scenario === "transient") assert.equal(failed.size, 2, "Test both independent failed CSS chunks");
    assert.equal(await page.locator("header").textContent(), "Existing Crafton navigation");
    assert.equal(await page.getByLabel("unsaved note").inputValue(), "Preserve this draft");
    assert.equal(await page.locator("#crafton-error-overlay").count(), 0, "No global crash overlay");
    console.log("PASS production browser recovery:", scenario);
    await context.close();
  }
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
