import assert from "node:assert/strict";
import test from "node:test";
import { createWorkspaceLoader, createStyleRecovery, isWorkspaceAssetError } from "./workspaceAssetRecovery.mjs";

const cssError = () => new Error("Unable to preload CSS for /assets/editor-abc.css");

test("retries only after every failed stylesheet is restored", async () => {
  let imports = 0;
  const restored = [];
  const loader = createWorkspaceLoader(
    async () => {
      if (++imports === 1) throw cssError();
      assert.deepEqual(restored, ["/assets/editor-abc.css", "/assets/other-def.css"]);
      return { default: "workspace" };
    },
    {
      recovery: {
        failedStyles: () => ["/assets/editor-abc.css", "/assets/other-def.css"],
        restore: async (urls) => restored.push(...urls)
      }
    }
  );
  assert.equal((await loader()).default, "workspace");
  assert.equal(imports, 2);
});

test("retains failed styles across an expired preview and manual retry", async () => {
  let expired = true,
    imports = 0;
  const loader = createWorkspaceLoader(
    async () => {
      if (++imports === 1) throw cssError();
      return { default: "workspace" };
    },
    {
      recovery: {
        failedStyles: () => ["/assets/editor-abc.css"],
        restore: async (urls) => {
          assert.deepEqual([...urls], ["/assets/editor-abc.css"]);
          if (expired) throw Object.assign(new Error(), { code: "WORKSPACE_ASSET_UNAVAILABLE", reason: "preview" });
        }
      }
    }
  );
  await assert.rejects(loader(), { reason: "preview" });
  assert.equal(imports, 1, "must not mount a module without its CSS");
  expired = false;
  assert.equal((await loader()).default, "workspace");
});

test("reports missing chunks without automatically reloading or hiding real code errors", async () => {
  const broken = new Error("Cannot read properties of undefined");
  assert.equal(isWorkspaceAssetError(broken), false);
  await assert.rejects(
    createWorkspaceLoader(
      async () => {
        throw broken;
      },
      { recovery: {} }
    )(),
    (error) => error === broken
  );
  await assert.rejects(
    createWorkspaceLoader(
      async () => {
        throw new TypeError("Failed to fetch dynamically imported module: https://thecrafton.com/assets/missing.js");
      },
      { recovery: {} }
    )(),
    { reason: "updated" }
  );
});

test("style repair distinguishes denied, missing and invalid content and never fetches external URLs", async () => {
  const document = { querySelectorAll: () => [] };
  const location = { href: "https://thecrafton.com/", origin: "https://thecrafton.com" };
  for (const [status, type, reason] of [
    [401, "text/html", "preview"],
    [403, "text/html", "preview"],
    [404, "text/html", "updated"],
    [200, "text/html", "network"]
  ]) {
    const recovery = createStyleRecovery({
      document,
      location,
      fetch: async (url, options) => {
        assert.equal(url, "https://thecrafton.com/assets/editor-abc.css");
        assert.equal(options.credentials, "same-origin");
        return { status, ok: status === 200, headers: { get: () => type } };
      }
    });
    const urls = recovery.failedStyles(cssError());
    await assert.rejects(recovery.restore(urls), { reason });
    assert.deepEqual(recovery.failedStyles(new Error("Unable to preload CSS for https://other.example/file.css")), []);
  }
});
