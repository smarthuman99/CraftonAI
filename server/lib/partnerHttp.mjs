import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { createSupabaseAdmin } from "./supabaseAdmin.mjs";
import { supplierIdentity, supplierLoginEmail } from "./supplierProductionPortal.mjs";
import { reject, digest } from "./partnerFiles.mjs";
import { companyByName, getWorkspace, orderAction, resolveAccess } from "./partnerWorkspace.mjs";

export function livePartnerApi(db) {
  return {
    async login(name, password) {
      const supplier = await companyByName(db, name);
      if (!supplier || !password || typeof password !== "string" || password.length > 256) return null;
      // Never attach a supplier session to the shared service client.
      const auth = createSupabaseAdmin().auth;
      const { data, error } = await auth.signInWithPassword({ email: supplierLoginEmail(supplier), password });
      if (error || supplierIdentity(data.user)?.supplierId !== supplier.id) return null;
      await auth.signOut({ scope: "local" });
      return data.user;
    },
    async verify(session) {
      const { data, error } = await db.auth.admin.getUserById(session.uid);
      const u = data?.user;
      return !error &&
        u &&
        !(Date.parse(u.banned_until) > Date.now()) &&
        supplierIdentity(u)?.supplierId === session.sid &&
        u.app_metadata.partner_epoch === session.epoch
        ? u
        : null;
    },
    async change(user, password) {
      const { data, error } = await db.auth.admin.updateUserById(user.id, {
        password,
        app_metadata: { ...user.app_metadata, partner_reset: false, partner_epoch: randomBytes(16).toString("hex") }
      });
      if (error) reject("密码不符合要求，请使用至少 12 位的字母和数字组合。");
      return data.user;
    },
    async run(user, action, id, input, bytes) {
      const access = await resolveAccess(db, user);
      return action === "workspace"
        ? getWorkspace(db, access)
        : orderAction({ db, user, access, id, action, input, bytes });
    }
  };
}

async function body(req, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) reject("文件过大，单份不能超过 15 MB。", 413);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
const maxAge = 8 * 3600;
export function createPartnerServer({ api, origin, staticDir, secure = true }) {
  if (!origin || (!secure && !/^http:\/\/127\.0\.0\.1:\d+$/.test(origin))) throw Error("Missing HTTPS origin.");
  const cookie = secure ? "__Host-portal" : "test-portal";
  const sessions = new Map(),
    attempts = new Map(),
    busy = new Set();
  const throttle = (key, max) => {
    const row = attempts.get(key) || { count: 0, end: Date.now() + 600000 };
    if (row.end < Date.now()) {
      row.count = 0;
      row.end = Date.now() + 600000;
    }
    attempts.set(key, row);
    if (++row.count > max) reject("尝试过于频繁，请稍后再试。", 429);
  };
  const timer = setInterval(() => {
    for (const map of [sessions, attempts]) for (const [k, v] of map) if (v.end < Date.now()) map.delete(k);
  }, 60000);
  timer.unref();
  const server = createServer(async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' blob: data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"
    );
    const send = (data, status = 200, type = "application/json; charset=utf-8") => {
      res.writeHead(status, { "Content-Type": type });
      res.end(Buffer.isBuffer(data) ? data : JSON.stringify(data));
    };
    const setCookie = (token) =>
      res.setHeader(
        "Set-Cookie",
        cookie +
          "=" +
          token +
          "; Path=/; HttpOnly; SameSite=Strict; Max-Age=" +
          (token ? maxAge : 0) +
          (secure ? "; Secure" : "")
      );
    try {
      const url = new URL(req.url, origin),
        path = url.pathname;
      if (
        req.method === "GET" &&
        staticDir &&
        (path === "/" || /^\/assets\/[a-zA-Z0-9_-]+\.(js|css|svg|woff2|txt)$/.test(path))
      ) {
        const type =
          path === "/"
            ? "text/html; charset=utf-8"
            : path.endsWith(".js")
              ? "text/javascript"
              : path.endsWith(".css")
                ? "text/css"
                : path.endsWith(".woff2")
                  ? "font/woff2"
                  : path.endsWith(".txt")
                    ? "text/plain; charset=utf-8"
                    : "image/svg+xml";
        return send(await readFile(staticDir + (path === "/" ? "/index.html" : path)), 200, type);
      }
      const match = /^\/api\/(login|logout|password|workspace|download|quote|drawing|plan|evidence|photo)$/.exec(path);
      if (!match) reject("找不到页面。", 404);
      const action = match[1];
      const get = ["workspace", "download", "photo"].includes(action);
      if (
        req.method !== (get ? "GET" : "POST") ||
        (!get && (req.headers.origin !== origin || req.headers["x-portal"] !== "1"))
      )
        reject("请从工作台提交。", 403);
      const token = (req.headers.cookie || "")
        .split(/;\s*/)
        .find((v) => v.startsWith(cookie + "="))
        ?.slice(cookie.length + 1);
      if (action === "logout") {
        sessions.delete(token);
        setCookie("");
        return send({});
      }
      const startSession = (user, initial) => {
        const key = randomBytes(32).toString("hex");
        if (!supplierIdentity(user)) reject("登录失败。", 403);
        sessions.delete(token);
        sessions.set(key, {
          uid: user.id,
          sid: user.app_metadata.supplier_id,
          epoch: user.app_metadata.partner_epoch,
          initial: user.app_metadata.partner_reset && initial ? digest(Buffer.from(initial)) : null,
          end: Date.now() + maxAge * 1000
        });
        setCookie(key);
        send({ reset: Boolean(user.app_metadata.partner_reset) });
      };
      const json = async () => {
        try {
          return JSON.parse((await body(req, 96 * 1024)).toString());
        } catch {
          reject("请求格式错误。");
        }
      };
      if (action === "login") {
        throttle("ip:" + (req.headers["x-real-ip"] || req.socket.remoteAddress), 35);
        const input = await json();
        const name = String(input.company || "").trim();
        throttle("company:" + name.normalize("NFKC").toLowerCase().slice(0, 160), 10);
        const user = await api.login(name, input.password);
        if (!user) reject("公司名称或密码不正确，请核对登录资料。", 401);
        return startSession(user, input.password);
      }
      const session = sessions.get(token);
      const user = session && session.end > Date.now() && (await api.verify(session));
      if (!user) {
        setCookie("");
        reject("请重新登录。", 401);
      }
      if (action === "password") {
        const input = await json();
        if (
          !user.app_metadata.partner_reset &&
          !(await api.login(input.company, input.current).then((u) => u?.id === user.id))
        )
          reject("当前密码不正确。");
        if (
          typeof input.password !== "string" ||
          input.password.length < 12 ||
          input.password.length > 128 ||
          !/[a-zA-Z]/.test(input.password) ||
          !/\d/.test(input.password)
        )
          reject("新密码须为 12 至 128 位，并包含字母与数字。");
        if (session.initial === digest(Buffer.from(input.password))) reject("新密码应与初始密码不同。");
        return startSession(await api.change(user, input.password));
      }
      if (user.app_metadata.partner_reset) {
        if (action === "workspace") return send({ reset: true });
        reject("请先更换初始密码。", 403);
      }
      const input = Object.fromEntries(url.searchParams);
      const id = input.id;
      if (action !== "workspace" && !/^[\w-]{1,80}$/.test(id || "")) reject("订单编号无效。");
      const lock = session.sid + ":" + id;
      if (!get && busy.has(lock)) reject("上一次提交尚未完成，请稍后重试。", 409);
      if (!get) busy.add(lock);
      try {
        let bytes;
        if (action === "plan") Object.assign(input, await json());
        else if (!get) {
          throttle("uploads:" + session.sid, 100);
          bytes = await body(req, 15 * 1024 * 1024);
          if (!bytes.length) reject("请选择文件。");
          input.note = decodeURIComponent(req.headers["x-note"] || "").slice(0, 1000);
        }
        const data = await api.run(user, action, id, input, bytes);
        if (action === "download") res.setHeader("Content-Disposition", 'attachment; filename="RFQ.xlsx"');
        return data.bytes ? send(data.bytes, 200, data.type) : send(data);
      } finally {
        if (!get) busy.delete(lock);
      }
    } catch (e) {
      const status = e.statusCode >= 400 && e.statusCode < 600 ? e.statusCode : 500;
      if (status >= 500) console.error("Portal request failed", e.code || e.name);
      send(
        {
          error:
            e.publicMessage ||
            (status === 409 ? "资料已变动，请刷新后重试。" : "暂时无法处理，请稍后再试或联系采购方。")
        },
        status
      );
    }
  });
  server.on("close", () => clearInterval(timer));
  return server;
}
