import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import sharp from "sharp";
import { batch, company, day, example } from "../../partner/example.mjs";
import { partnerDocument, isPortalInvite } from "../../shared/partnerSpec.mjs";
import { digest, inspectXlsx, parsePartnerQuote, productionFile } from "./partnerFiles.mjs";
import { provisionPartners, resolveAccess, orderAction, publicOrigin, getWorkspace } from "./partnerWorkspace.mjs";
import { createPartnerServer } from "./partnerHttp.mjs";
import { createSupplierPortalAccount } from "./supplierProductionPortal.mjs";

test("neutral template round trip checks company, version, rows, prices and lead time", async () => {
  const { book, template, filled } = await example();
  inspectXlsx(template, { outbound: true });
  const fields = book.worksheets.map((tab) => [tab.name, tab.headerFooter, tab.getSheetValues()]);
  assert.doesNotMatch(
    JSON.stringify([book.creator, book.company, fields]),
    /crafton|Private Buyer|Private Apartment|private-project|Client \/ 客户/i
  );
  const read = (bytes, b = batch, s = company) => parsePartnerQuote(bytes, b, s, "example");
  const q = await read(filled);
  assert.equal(q.lead_time_days, 32);
  assert.equal(
    q.line_items.reduce((sum, l) => sum + l.line_total, 0),
    10680
  );
  await assert.rejects(read(template), /生产天数/);
  await assert.rejects(read(filled, batch, { ...company, id: "other" }), /版本不符/);
  await assert.rejects(read(filled, { ...batch, payload: { ...batch.payload, version: 3 } }), /版本不符/);
  const sheet = book.getWorksheet("Quote Lines");
  sheet.getCell("C3").value = 999;
  await assert.rejects(read(Buffer.from(await book.xlsx.writeBuffer())), /数量/);
  sheet.getCell("C3").value = 12;
  sheet.getCell("I3").value = "12USD3";
  await assert.rejects(read(Buffer.from(await book.xlsx.writeBuffer())), /无法读取/);
  assert.throws(() => inspectXlsx(Buffer.from("invalid")), /xlsx/);
});
test("no customer, financial or staff fields and no main-site URL cross the workspace boundary", () => {
  const d = partnerDocument({
    project: { clientName: "BuyerOne" },
    items: [
      {
        supplierNotes: "BuyerOne at https://thecrafton.com/path staff@brand.test",
        nameCn: "圆桌",
        privateNotes: "secret",
        price: 455
      }
    ],
    commercialRequirements: [
      { key: "clientName", value: "secret" },
      { labelCn: "项目地址", value: "secret" }
    ]
  });
  assert.doesNotMatch(JSON.stringify(d), /BuyerOne|crafton|secret|455|brand.test/);
  assert.equal(publicOrigin("https://thecrafton.com"), "");
  assert.equal(publicOrigin("http://192.0.2.42"), "");
  assert.equal(publicOrigin("https://192.0.2.42/"), "https://192.0.2.42");
});
const user = {
  id: "user",
  email: "demo@example.invalid",
  app_metadata: { role: "supplier", supplier_id: company.id, partner_epoch: "1" }
};
const recipient = { supplierId: company.id, method: "portal", status: "sent", version: 2, workbookId: "example" };
function storage() {
  const data = {
    workflow_events: [],
    suppliers: [company],
    projects: [{ id: "project", name: "Private Apartment", current_stage: 6 }],
    supplier_quotes: [],
    production_updates: [],
    project_files: [],
    rfq_batches: [
      {
        ...batch,
        status: "sent",
        project_id: "project",
        supplier_ids: [company.id],
        payload: { ...batch.payload, dispatch: { recipients: [recipient] } }
      }
    ]
  };
  const objects = new Map();
  const bucket = {
    upload(path, bytes) {
      objects.set(path, bytes);
      return { data: { path } };
    },
    download(path) {
      return { data: new Blob([objects.get(path)]) };
    },
    list(folder, { search }) {
      return { data: objects.has(folder + "/" + search) ? [{ name: search }] : [] };
    },
    createSignedUrl() {
      return { data: { signedUrl: "https://storage.invalid/private" } };
    }
  };
  return {
    data,
    storage: {
      from() {
        return bucket;
      }
    },
    from(table) {
      let rows = data[table].slice(),
        updates;
      return {
        select() {
          return this;
        },
        order() {
          return this;
        },
        eq(k, v) {
          rows = rows.filter((r) => r[k] === v);
          return this;
        },
        in(k, list) {
          rows = rows.filter((r) => list.includes(r[k]));
          return this;
        },
        contains(k, values) {
          rows = rows.filter((r) => values.every((v) => r[k].includes(v)));
          return this;
        },
        maybeSingle() {
          return { data: rows[0] };
        },
        single() {
          return this.maybeSingle();
        },
        limit(n) {
          rows = rows.slice(0, n);
          return this;
        },
        insert(row) {
          data[table].push(row);
          rows = [row];
          return this;
        },
        update(changes) {
          updates = changes;
          return this;
        },
        then(resolve) {
          if (updates) rows.forEach((r) => Object.assign(r, updates));
          resolve({ data: rows });
        }
      };
    }
  };
}
test("an invited supplier can only see its own project, and only the S08 winner receives production tasks", async () => {
  const db = storage(),
    b = db.data.rfq_batches[0],
    project = db.data.projects[0];
  const ws = async () => getWorkspace(db, await resolveAccess(db, user));
  assert.equal((await ws()).orders[0].production, null);
  for (const patch of [
    { version: 1 },
    { method: "manual" },
    { workbookId: null },
    { status: "failed" },
    { supplierId: "other" }
  ]) {
    b.payload.dispatch.recipients = [{ ...recipient, ...patch }];
    assert.ok(!isPortalInvite(b, company.id));
    assert.equal((await ws()).orders.length, 0);
  }
  b.payload.dispatch.recipients = [recipient];
  const access = await resolveAccess(db, user);
  await assert.rejects(orderAction({ access, id: b.id, action: "evidence" }), /无权/);
  await assert.rejects(orderAction({ access, id: "another", action: "download" }), /不可用/);
  project.current_stage = 9;
  project.selected_supplier = { id: "other" };
  assert.equal((await ws()).orders.length, 0);
  db.data.supplier_quotes.push({
    id: "winner",
    status: "selected",
    rfq_batch_id: b.id,
    supplier_id: company.id,
    project_id: "project",
    total_amount: 1234
  });
  assert.equal((await ws()).orders.length, 0);
  project.selected_supplier = { id: "winner" };
  db.data.production_updates.push({
    id: "task1",
    supplier_id: company.id,
    project_id: "project",
    process_name: "assembly",
    evidence: [
      { type: "ai_plan", required: ["照片"] },
      { type: "supplier_plan", version: 1, starts_at: day(1), expected_at: day(3) },
      { type: "cho_plan_approval", version: 1 }
    ]
  });
  db.data.project_files = b.payload.document.items.map((_, i) => ({
    file_group: "supplier_shop_drawing",
    project_id: "project",
    payload: { item_code: "ITEM-0" + (i + 1), supplier_id: company.id, review_status: "approved" }
  }));
  const order = (await ws()).orders[0];
  assert.equal(order.production.tasks[0].name, "assembly");
  assert.equal(order.production.allowed, true);
  assert.equal(order.production.plan.status, "approved");
  assert.equal(order.quote.amount, 1234);
  await assert.rejects(orderAction({ access: await resolveAccess(db, user), id: b.id, action: "quote" }), /关闭/);
  const photo = await sharp({ create: { width: 80, height: 60, channels: 3, background: "#123456" } })
    .png()
    .toBuffer();
  const submit = async () =>
    orderAction({
      db,
      user,
      access: await resolveAccess(db, user),
      id: b.id,
      action: "evidence",
      bytes: photo,
      input: { task: "task1", progress: 65, requirement: 0, note: "装配中" }
    });
  db.data.project_files[0].payload.review_status = "pending_review";
  await assert.rejects(submit(), /审核/);
  db.data.project_files[0].payload.review_status = "approved";
  await submit();
  const task = (await ws()).orders[0].production.tasks[0];
  assert.equal(task.progress, 65);
  assert.equal(task.photos.length, 1);
  assert.doesNotMatch(JSON.stringify(task), /storage.invalid|supplier-production|private/);
  assert.equal(db.data.project_files.at(-1).file_group, "production_evidence");
  assert.equal(db.data.workflow_events.at(-1).payload.production_update_id, task.id);
  const reply = await orderAction({
    db,
    user,
    access: await resolveAccess(db, user),
    id: b.id,
    action: "photo",
    input: { task: task.id, photo: task.photos[0].hash }
  });
  assert.equal(reply.type, "image/jpeg");
  assert.equal((await sharp(reply.bytes).metadata()).width, 80);
  project.lifecycle_status = "abandoned";
  assert.equal((await ws()).orders.length, 0);
});
test("provisioning reuses the company account and never converts another role", async () => {
  const supabase = storage();
  supabase.data.suppliers = [{ ...company, email: user.email }];
  const reuse = () => createSupplierPortalAccount({ supabase, supplierId: company.id, reuse: true });
  supabase.auth = { admin: { listUsers: async () => ({ data: { users: [user] } }) } };
  assert.equal((await reuse()).account.temporaryPassword, undefined);
  supabase.auth.admin.listUsers = async () => ({ data: { users: [{ ...user, app_metadata: { role: "admin" } }] } });
  await assert.rejects(reuse(), /其他账号/);
});
test("photo uploads are reencoded without EXIF and non-photo content is refused", async () => {
  const original = await sharp({ create: { width: 100, height: 60, channels: 3, background: "#ddeeff" } })
    .withMetadata()
    .png()
    .toBuffer();
  const [data, type] = await productionFile(original, false);
  assert.equal(type, "image/jpeg");
  assert.equal((await sharp(data).metadata()).exif, undefined);
  await assert.rejects(productionFile(Buffer.from("%PDF-1.4 %%EOF"), false), /照片/);
});
test("session checks reject requests before login, cross-origin writes and access before password change", async (t) => {
  const origin = "https://192.0.2.42";
  let active = { ...user, app_metadata: { ...user.app_metadata, partner_reset: true } };
  const server = createPartnerServer({
    origin,
    api: {
      login: async () => active,
      verify: async () => active,
      change: async () => (active = user),
      run: async (_, action) =>
        action === "download"
          ? {
              bytes: (await example()).template,
              type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            }
          : { orders: [] }
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const url = "http://127.0.0.1:" + server.address().port + "/api/";
  let cookie = "";
  const call = (action, data, source = origin) =>
    fetch(url + action, {
      method: data ? "POST" : "GET",
      headers: { Origin: source, "X-Portal": "1", cookie },
      body: JSON.stringify(data)
    });
  assert.equal((await call("workspace")).status, 401);
  assert.equal((await call("login", {}, "https://other.test")).status, 403);
  const login = await call("login", { company: "demo", password: "example" });
  const receipt = login.headers.get("set-cookie");
  assert.match(receipt, /HttpOnly; SameSite=Strict; Max-Age=\d+; Secure/);
  cookie = receipt.split(";")[0];
  assert.deepEqual(await (await call("workspace")).json(), { reset: true });
  assert.equal((await call("download?id=demo")).status, 403);
  assert.equal((await call("password", { password: "bad" })).status, 400);
  const changed = await call("password", { password: "NewTestSecret987" });
  assert.equal((await call("workspace")).status, 401);
  cookie = changed.headers.get("set-cookie").split(";")[0];
  assert.deepEqual(await (await call("workspace")).json(), { orders: [] });
  const downloaded = await call("download?id=demo");
  assert.equal(downloaded.status, 200);
  assert.match(downloaded.headers.get("content-disposition"), /RFQ.xlsx/);
  inspectXlsx(Buffer.from(await downloaded.arrayBuffer()), { outbound: true });
  await call("logout", {});
  assert.equal((await call("workspace")).status, 401);
});

test("S06 provisions without email, withholds drafts, personalizes the download and sends S07 structured prices", async (t) => {
  const db = storage(),
    b = db.data.rfq_batches[0];
  const origin = process.env.PARTNER_PUBLIC_ORIGIN;
  t.after(() => {
    if (origin === undefined) delete process.env.PARTNER_PUBLIC_ORIGIN;
    else process.env.PARTNER_PUBLIC_ORIGIN = origin;
  });
  process.env.PARTNER_PUBLIC_ORIGIN = "https://192.0.2.42";
  b.status = "approved";
  const { archived, filled } = await example();
  const path = "admin/rfq-exports/project/example.xlsx";
  db.storage.from("intake-files").upload(path, archived);
  db.data.project_files.push({
    id: "example",
    project_id: "project",
    file_group: "rfq_partner",
    file_path: path,
    sha256: digest(archived),
    payload: { rfq_batch_id: b.id, document_version: 2 }
  });
  let account;
  db.auth = {
    admin: {
      listUsers: async () => ({ data: { users: account ? [account] : [] } }),
      createUser: async (fields) => {
        account = { id: user.id, app_metadata: fields.app_metadata, email: fields.email };
        return { data: { user: account } };
      }
    }
  };
  const request = {
    projectId: "project",
    rfqBatchId: b.id,
    supplierIds: [company.id],
    version: 2,
    workbookId: "example"
  };
  await assert.rejects(provisionPartners(db, { ...request, version: 1 }), /版本/);
  const issued = await provisionPartners(db, request);
  assert.equal(issued.origin, process.env.PARTNER_PUBLIC_ORIGIN);
  assert.ok(issued.accounts[0].temporaryPassword);
  assert.equal(account.app_metadata.partner_reset, true);
  assert.match(account.email, /@access.invalid$/);
  assert.equal((await provisionPartners(db, request)).accounts[0].temporaryPassword, undefined);
  assert.equal((await resolveAccess(db, user)).orders.length, 0);
  b.status = "sent";
  const access = await resolveAccess(db, user);
  const download = await orderAction({ db, user, access, action: "download", id: b.id });
  const bytes = download.bytes;
  assert.notEqual(digest(bytes), digest(archived));
  await assert.rejects(orderAction({ db, user, access, action: "quote", id: b.id, bytes }), /生产天数/);
  let saved;
  db.rpc = async (name, input) => {
    assert.equal(name, "receive_partner_quote");
    saved = input;
    return { error: null };
  };
  await orderAction({ db, user, access, action: "quote", id: b.id, bytes: filled });
  assert.equal(saved.p_supplier, company.id);
  assert.equal(saved.p_project, "project");
  assert.equal(saved.p_quote.line_items.length, 3);
  assert.equal(saved.p_quote.lead_time_days, 32);
  assert.equal(saved.p_file.sha256, digest(filled));
});
