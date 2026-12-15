import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import test from "node:test";
import { sentSupplierIds, canInvite } from "../../shared/rfqRecipients.mjs";
import {
  latestQuotesForBatch,
  currentComparison,
  canAward,
  sourcingTask,
  isOtherVersion
} from "../../src/components/sourcingWorkflow.mjs";
import { dispatchApprovedWorkbook } from "./rfqDispatch.mjs";

const contacts = ["a", "b"].map((id) => ({ id, name: id, email: id + "@supplier.example" }));
const batch = {
  id: "rfq",
  status: "approved",
  supplier_ids: ["a", "b"],
  currency: "USD",
  payload: { version: 2, document: { items: [] } }
};

test("an export does not mark a supplier sent, and only successful recipients count", () => {
  assert.deepEqual(sentSupplierIds({ ...batch, payload: { manual_excel: { exported_at: "2026-12-15" } } }), []);
  assert.deepEqual(sentSupplierIds({ ...batch, status: "sent" }), ["a", "b"]);
  assert.deepEqual(
    sentSupplierIds({
      ...batch,
      payload: {
        dispatch: {
          recipients: [
            { supplierId: "a", status: "sent" },
            { supplierId: "a", status: "sent" },
            { supplierId: "b", status: "failed" }
          ]
        }
      }
    }),
    ["a"]
  );
  assert.equal(canInvite({ contact_email: "user@supplier.example" }), true);
  for (const overrides of [
    { is_active: false },
    { status: "Suspended" },
    { verified: false },
    { is_verified: false },
    { email: "invalid" }
  ]) {
    assert.equal(canInvite({ ...contacts[0], ...overrides }), false);
  }
});
test("the next step distinguishes selecting, sending, manual registration, collecting, comparing and ordering", () => {
  const task = (args = {}) => sourcingTask({ batch, sent: 0, count: 0, ...args });
  assert.equal(task({ batch: null }), "intake");
  assert.equal(task(), "invite");
  assert.equal(task({ pending: 2 }), "send");
  assert.equal(task({ pending: 2, manualReady: true }), "manual");
  assert.equal(task({ sent: 1 }), "invite");
  assert.equal(task({ sent: 2, count: 1 }), "collect");
  assert.equal(task({ sent: 2, count: 2 }), "compare");
  const compared = { sent: 2, count: 2, comparison: {} };
  assert.equal(task(compared), "correct");
  assert.equal(task({ ...compared, canSelect: true }), "choose");
  assert.equal(task({ ...compared, canSelect: true, candidate: true }), "order");
  assert.equal(task({ selected: {} }), "production");
});
test("only distinct suppliers and the latest, comparable, eligible quotes can be awarded", () => {
  assert.equal(isOtherVersion(batch, { document_version: "2" }), false);
  assert.equal(isOtherVersion(batch, { document_version: "1" }), true);
  const quotes = contacts.map(({ id }) => ({
    id: "q" + id,
    supplier_id: id,
    rfq_batch_id: batch.id,
    currency: "USD",
    total_amount: 10,
    updated_at: "2026-12-13",
    payload: { ai_analysis: { analysisHash: "current" } }
  }));
  const rows = latestQuotesForBatch(batch, [
    { ...quotes[0], id: "previous", updated_at: "2026-12-09" },
    ...quotes,
    { ...quotes[1], rfq_batch_id: "other" }
  ]);
  assert.deepEqual(rows, quotes);
  const comparison = {
    rfqBatchId: batch.id,
    recommendation: { quoteId: "qa" },
    quotes: rows.map((q) => ({
      id: q.id,
      supplierId: q.supplier_id,
      currency: q.currency,
      normalizedTotal: 10,
      commerciallyExecutable: true
    }))
  };
  const files = [{ file_group: "quote_analysis", payload: { analysis: comparison }, sha256: "current" }];
  assert.equal(currentComparison(batch, rows, files), comparison);
  assert.equal(currentComparison(batch, rows.slice(1), files), null);
  assert.equal(currentComparison(batch, [rows[0], { ...rows[1], total_amount: 22 }], files), null);
  assert.equal(currentComparison(batch, [rows[0], { ...rows[1], payload: {} }], files), null);
  assert.equal(canAward(rows[1], comparison, batch), true);
  assert.equal(canAward(rows[1], comparison, { ...batch, supplier_ids: ["a"] }), false);
  comparison.quotes[0].currency = "EUR";
  assert.equal(canAward(rows[1], comparison, batch), false);
  comparison.quotes[0].currency = "USD";
  comparison.quotes[1].commerciallyExecutable = false;
  assert.equal(canAward(rows[1], comparison, batch), false);
});
test("direct mail verifies the approved workbook and recipient list, isolates addresses and preserves partial success", async (t) => {
  const fakeEnv = { RESEND_API_KEY: "local-test", RFQ_FROM_EMAIL: "sender@crafton.example" };
  for (const [key, value] of Object.entries(fakeEnv)) {
    const prior = process.env[key];
    t.after(() => {
      if (prior === undefined) delete process.env[key];
      else process.env[key] = prior;
    });
    process.env[key] = value;
  }
  const bytes = Buffer.from("approved workbook");
  const file = {
    file_name: "RFQ.xlsx",
    file_path: "user/rfq-exports/project/file.xlsx",
    sha256: createHash("sha256").update(bytes).digest("hex"),
    payload: { document_version: 2, rfq_batch_id: batch.id }
  };
  const tables = { rfq_batches: batch, project_files: file, suppliers: contacts };
  const client = {
    from(name) {
      const read = () => ({ data: tables[name] });
      return {
        select() {
          return this;
        },
        eq() {
          return this;
        },
        in: read,
        single: read
      };
    },
    storage: { from: () => ({ download: () => ({ data: new Blob([bytes]) }) }) }
  };
  const requests = [];
  t.mock.method(globalThis, "fetch", async (_, init) => {
    requests.push({ body: JSON.parse(init.body), key: init.headers["Idempotency-Key"] });
    return requests.length === 2
      ? Response.json({ message: "test failure" }, { status: 500 })
      : Response.json({ id: "receipt" });
  });
  const send = (suppliers = contacts) =>
    dispatchApprovedWorkbook(client, { projectId: "project", rfqBatchId: "rfq", workbookId: "file", suppliers });
  await assert.rejects(send([{ ...contacts[0], email: "changed@other.example" }]), /核实/);
  await assert.rejects(send([contacts[0], contacts[0]]), /核实/);
  tables.rfq_batches = { ...batch, status: "sent" };
  await assert.rejects(send(), /发送记录/);
  tables.rfq_batches = batch;
  tables.project_files = { ...file, sha256: "different" };
  await assert.rejects(send(), /校验/);
  tables.project_files = { ...file, payload: { ...file.payload, document_version: 1 } };
  await assert.rejects(send(), /版本/);
  tables.project_files = file;
  assert.equal(requests.length, 0);
  const receipt = await send();
  assert.deepEqual(
    receipt.recipients.map((r) => r.supplierId),
    ["a"]
  );
  assert.deepEqual(
    requests.map((r) => r.body.to),
    contacts.map((c) => [c.email])
  );
  assert.deepEqual(requests[0].body.attachments, [{ filename: file.file_name, content: bytes.toString("base64") }]);
  assert.match(requests[0].body.html, /Excel/);
  assert.equal(requests[0].key, "rfq-rfq-v2-a");
});
