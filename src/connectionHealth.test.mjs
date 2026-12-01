import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import { observeSessionFetch, readServiceResponse } from "./connectionHealth.mjs";
import { getVerifiedBrowserUser } from "./portalPerformance.mjs";
import { callWorkflowAi } from "./components/workflowAiClient.js";

test("installed Auth SDK recovers its own interrupted refresh and persists the replacement session", async () => {
  const base = "https://auth-fixture.example";
  const notices = [];
  let requests = 0;
  const body = { sub: "fixture-owner", exp: Math.floor(Date.now() / 1000) + 3600 };
  const jwt =
    [{ alg: "HS256", typ: "JWT" }, body].map((v) => Buffer.from(JSON.stringify(v)).toString("base64url")).join(".") +
    ".dGVzdA";
  const session = {
    access_token: jwt,
    refresh_token: "replacement-fixture",
    expires_in: 3600,
    token_type: "bearer",
    user: { id: body.sub }
  };
  const fetch = observeSessionFetch(
    base,
    async (url) => {
      assert.equal(url, base + "/auth/v1/token?grant_type=refresh_token");
      requests++;
      return requests === 1 ? new Response(null, { status: 503 }) : Response.json(session);
    },
    (event) => notices.push(event)
  );
  const client = createClient(base, "test-public-key", {
    global: { fetch },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
  });
  const { data, error } = await client.auth.refreshSession({ refresh_token: "old-fixture" });
  assert.equal(error, null);
  assert.equal(data.session.user.id, body.sub);
  assert.equal((await client.auth.getSession()).data.session.refresh_token, session.refresh_token);
  assert.equal(requests, 2);
  assert.deepEqual(notices, [
    { failed: true, status: 503 },
    { failed: false, status: 200 }
  ]);
});

test("only refresh transport failures notify, once per interruption, without replaying any request", async () => {
  const base = "https://example.test";
  const url = base + "/auth/v1/token?grant_type=refresh_token";
  const offline = new TypeError("Failed to fetch");
  let result = offline;
  const reports = [],
    calls = [];
  const observed = observeSessionFetch(
    base,
    async (...args) => {
      calls.push(args);
      if (result instanceof Error) throw result;
      return result;
    },
    (event) => reports.push(event)
  );
  for (const target of [
    base + "/rest/v1/projects",
    url.replace("refresh_token", "password"),
    url.replace("example.test", "other.test")
  ]) {
    await assert.rejects(observed(target, { method: "POST" }), offline);
  }
  assert.deepEqual(reports, []);
  await assert.rejects(observed(new Request(url, { method: "POST" })), offline);
  await assert.rejects(observed(url, { method: "POST" }), offline);
  result = new Response(null, { status: 503 });
  assert.equal(await observed(url, { method: "POST" }), result);
  result = new Response("{}");
  assert.equal(await observed(url, { method: "POST" }), result);
  assert.deepEqual(reports, [
    { failed: true, status: 0 },
    { failed: false, status: 200 }
  ]);
  assert.equal(calls.length, 7);
});

test("identity verification distinguishes signed-out, interrupted, forbidden and recovered sessions", async () => {
  let sessionError = new TypeError("Failed to fetch");
  let userError;
  const client = {
    auth: {
      getSession: async () => ({ data: { session: { access_token: "test" } }, error: sessionError }),
      getUser: async () => ({ data: { user: { id: "owner" } }, error: userError })
    }
  };
  await assert.rejects(getVerifiedBrowserUser(client), sessionError);
  sessionError = null;
  for (const status of [403, 429, 503]) {
    userError = Object.assign(new Error("unavailable"), { status });
    await assert.rejects(getVerifiedBrowserUser(client), userError);
  }
  userError = { status: 401 };
  assert.equal(await getVerifiedBrowserUser(client), null);
  userError = null;
  assert.deepEqual(await getVerifiedBrowserUser(client), { id: "owner" });
});

test("invalid successful responses never acknowledge an operation; preserve service and preview failures", async () => {
  for (const response of [
    new Response("<html>Preview</html>", { headers: { "Content-Type": "text/html" } }),
    new Response("{", { headers: { "Content-Type": "application/json" } }),
    new Response(null, { status: 204 })
  ])
    await assert.rejects(readServiceResponse(response), /unreadable/);
  await assert.rejects(
    readServiceResponse(new Response("", { status: 401, headers: { "Content-Type": "text/html" } })),
    /Preview access/
  );
  for (const status of [401, 403, 429, 503]) {
    await assert.rejects(
      readServiceResponse(Response.json({ error: "service message", requestId: "trace" }, { status })),
      { message: "service message", status, requestId: "trace" }
    );
  }
  assert.deepEqual(await readServiceResponse(Response.json({ ok: true })), { ok: true });
});

test("a workflow mutation is never posted without a session or replayed after a lost response", async (t) => {
  const offline = new TypeError("Failed to fetch");
  const fetch = t.mock.method(globalThis, "fetch", async () => {
    throw offline;
  });
  let session = { error: offline };
  const client = { auth: { getSession: async () => session } };
  await assert.rejects(callWorkflowAi(client, {}), offline);
  session = { data: { session: null } };
  await assert.rejects(callWorkflowAi(client, {}), /sign in again/i);
  assert.equal(fetch.mock.callCount(), 0);
  session = { data: { session: { access_token: "test" } } };
  await assert.rejects(callWorkflowAi(client, { action: "save" }), offline);
  assert.equal(fetch.mock.callCount(), 1);
});
