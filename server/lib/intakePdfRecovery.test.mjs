import test from "node:test";
import assert from "node:assert/strict";
import { PDFDocument, PDFName, PDFRawStream } from "pdf-lib";
import { randomBytes } from "node:crypto";
import { deflateSync, inflateSync } from "node:zlib";
import { compactPdf } from "./intakePdfCompact.mjs";
import { analyzeOriginalPdf } from "./intakeOriginalPdf.mjs";
import { readPdfSchedule, reconcilePdfSchedule } from "./intakePdfSchedule.mjs";
import { retryPdfIntake } from "./intakePdfRetry.mjs";
import { canRetryPdf } from "../../shared/pdfIntakeRetry.mjs";
import { evidenceSupported, runRiskBasedReview } from "./intakeRiskReview.mjs";

const file = { original_name: "sample.pdf", mime_type: "application/pdf" };

test("rate limits respect Retry-After and retain matched counts without manufacturing item conflicts", async (t) => {
  configure(t);
  const waits = [];
  t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 429, headers: { "retry-after": "45" } }));
  const raw = await analyzeOriginalPdf({
    buffer: Buffer.from("pdf"),
    pages: [1, 2, 3, 4],
    nativeMatched: true,
    file,
    job: {},
    wait: async (ms) => waits.push(ms)
  });
  assert.equal(globalThis.fetch.mock.callCount(), 2);
  assert.deepEqual(waits, [45000]);
  const result = reconcilePdfSchedule(raw, readPdfSchedule(sheet), sheet);
  const reviewed = await runRiskBasedReview({
    result,
    context: { units: sheet, sourceKind: "pdf" },
    unavailableReason: "rate limited"
  });
  assert.equal(reviewed.review_routing.route, "internal_review");
  assert.equal(reviewed.risk_review.status, "failed");
  assert.equal(reviewed.pdf_reconciliation.pieces, 3);
  assert.deepEqual(reviewed.risk_review.issues, []);
  assert.ok(reviewed.items.every((i) => !i.review_conflicts.length));
});
function configure(t) {
  const key = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = "fixture";
  t.after(() => {
    if (key === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = key;
  });
}

test("lossless copy shares identical streams without dropping pages or recompressing pixels", async () => {
  const doc = await PDFDocument.create();
  const pixels = randomBytes(80 * 80 * 3);
  for (let i = 0; i < 2; i++) {
    const page = doc.addPage();
    const stream = doc.context.stream(deflateSync(pixels), {
      Type: "XObject",
      Subtype: "Image",
      Width: 80,
      Height: 80,
      ColorSpace: "DeviceRGB",
      BitsPerComponent: 8,
      Filter: "FlateDecode"
    });
    page.node.setXObject(PDFName.of("Product"), doc.context.register(stream));
  }
  const original = Buffer.from(await doc.save()),
    snapshot = Buffer.from(original);
  const { buffer, duplicates } = await compactPdf(original, 2);
  assert.deepEqual(original, snapshot);
  assert.equal(duplicates, 1);
  assert.ok(buffer.length < original.length);
  const checked = await PDFDocument.load(buffer);
  assert.equal(checked.getPageCount(), 2);
  for (const p of checked.getPages()) {
    const image = p.node.Resources().lookup(PDFName.of("XObject")).lookup(PDFName.of("Product"), PDFRawStream);
    assert.deepEqual(inflateSync(image.contents), pixels);
  }
});

test("transient upload failure retries once before returning an internal hold", async (t) => {
  configure(t);
  t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 503 }));
  const r = await analyzeOriginalPdf({
    buffer: Buffer.from("test"),
    pages: [1],
    inlineBytes: 1,
    job: {},
    file,
    wait: async () => {}
  });
  assert.equal(globalThis.fetch.mock.callCount(), 2);
  assert.equal(r.quality_gate.stage, "upload_start");
  assert.equal(r.quality_gate.http_status, 503);
  assert.deepEqual(r.items, []);
  assert.equal(r.review_routing.route, "internal_review");
});

for (const failLast of [true, false])
  test(
    "batch fallback restores physical pages and never publishes partial output, last failed=" + failLast,
    async (t) => {
      configure(t);
      const doc = await PDFDocument.create();
      for (let i = 0; i < 4; i++) doc.addPage();
      let calls = 0;
      t.mock.method(globalThis, "fetch", async (_url, options) => {
        calls++;
        const input = JSON.parse(options.body).contents[0].parts[1].inlineData;
        const count = (await PDFDocument.load(Buffer.from(input.data, "base64"))).getPageCount();
        if (count === 4 || (calls > 3 && failLast)) return new Response(null, { status: 503 });
        const item = {
          item_type_en: "Chair",
          quantity: 1,
          item_ref: "C-" + calls,
          source_page: 2,
          source_pages: [1, 2],
          photo_page: 1,
          evidence_text: "Chair",
          field_evidence: [{ field: "product", source_page: 2, value: "Chair", quote: "Chair" }]
        };
        const output = {
          items: [item],
          document_analysis: {
            pages: [
              { source_page: 1, page_type: "cover" },
              { source_page: 2, page_type: "product_specification" }
            ]
          }
        };
        return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(output) }] } }] });
      });
      const r = await analyzeOriginalPdf({
        buffer: Buffer.from(await doc.save()),
        pages: [1, 2, 3, 4],
        job: {},
        file,
        wait: async () => {}
      });
      if (failLast) {
        assert.equal(calls, 5);
        assert.deepEqual(r.items, []);
        assert.equal(r.quality_gate.status, "manual_review_required");
        return;
      }
      assert.equal(r.pdf_submission.batch_count, 2);
      assert.equal(r.visual_analysis.submission, "page_batches");
      assert.deepEqual(
        r.document_analysis.pages.map((p) => p.source_page),
        [1, 2, 3, 4]
      );
      assert.deepEqual(
        r.items.map((i) => i.source_page),
        [2, 4]
      );
      assert.deepEqual(r.items[1].source_pages, [3, 4]);
      assert.equal(r.items[1].photo_page, 3);
      assert.equal(r.items[1].field_evidence[0].source_page, 4);
    }
  );

const sheet = [
  { id: 1, text: "Quotation for 2 items (3 pieces)" },
  {
    id: 2,
    text: "REF ITEM ROOM DIMENSIONS MATERIALS QTY\nX-8 STUDIO\nLamp Hall 110 mm Glass 1 cluster\nof 3\nX-2 STUDIO\nLamp Suite 110 mm Glass 2\nP L E A S E Q U O T E\n• ship in 5 days"
  },
  ...[
    ["X-2", "2", "Suite"],
    ["X-8", "1 cluster of 3", "Hall"]
  ].map(([code, qty, room], i) => ({
    id: 3 + i,
    text:
      "T H E P I E C E\nLamp\nReference " +
      code +
      "\nBrand Studio\nMaterials Glass\nDimensions 110 mm\nQ U A N T I T Y " +
      qty +
      "\nRoom " +
      room
  }))
];

test("match by REF, recover omitted products, count cluster once and trace evidence", () => {
  const manifest = readPdfSchedule(sheet);
  assert.deepEqual(manifest.issues, []);
  const draft = reconcilePdfSchedule(
    {
      items: [
        { item_ref: "X-8", quantity: 3 },
        { item_ref: "X-8", quantity: 1 }
      ]
    },
    manifest,
    sheet
  );
  assert.deepEqual(
    draft.items.map((i) => [i.source_item_code, i.quantity, i.source_page]),
    [
      ["X-2", 2, 3],
      ["X-8", 1, 4]
    ]
  );
  assert.equal(draft.items[1].quantity_text, "1 cluster of 3");
  assert.deepEqual(draft.pdf_reconciliation.visual_quantity_differences, ["X-8"]);
  assert.equal(draft.pdf_reconciliation.pieces, 3);
  for (const item of draft.items)
    for (const record of item.field_evidence) assert.ok(evidenceSupported(record, record.value, { units: sheet }));
});

test("an extra reference, inconsistent quantities, duplicate or conflicting total cannot pass native reconciliation", () => {
  for (const [idx, from, to] of [
    [0, "3 pieces", "5 pieces"],
    [1, "Glass 2", "Glass 3"],
    [1, "X-2", "X-8"],
    [1, "X-2", "X-3 STUDIO\nX-2"]
  ]) {
    const units = structuredClone(sheet);
    units[idx].text = units[idx].text.replace(from, to);
    const m = readPdfSchedule(units);
    assert.ok(m.issues.length);
    assert.deepEqual(reconcilePdfSchedule({ items: [] }, m, units).items, []);
  }
});

test("generic cross-page merging keeps different rooms or conflicting quantities separate", () => {
  const item = { item_type_en: "Desk", quantity: 1, item_ref: "D1", usage_location: "Lounge", unit_price: 0 };
  const draft = {
    items: [
      { ...item, source_page: 1 },
      { ...item, source_page: 2 }
    ],
    document_analysis: {
      pages: [
        { source_page: 1, page_type: "furniture_schedule" },
        { source_page: 2, page_type: "product_specification" }
      ]
    }
  };
  assert.equal(reconcilePdfSchedule(draft, null).items.length, 1);
  draft.items[1].usage_location = "Hall";
  assert.equal(reconcilePdfSchedule(draft, null).items.length, 2);
});

test("staff retry requires the same empty draft, file, owner and revision and cannot queue twice", async () => {
  const job = {
    id: "j",
    project_id: "p",
    user_id: "u",
    intake_file_id: "f",
    updated_at: "ts",
    review_status: "pending",
    status: "needs_review",
    projects: { id: "p", user_id: "u", current_stage: 1 },
    intake_files: { ...file, id: "f", user_id: "u", project_id: "p" },
    result_json: {
      items: [],
      processing: { mode: "original_pdf", state: "manual_review_required" },
      customer_delivery: { destination: "Town" }
    }
  };
  assert.ok(canRetryPdf(job));
  for (const patch of [
    { review_status: "approved" },
    { client_answers: { address: "City" } },
    { project_id: "other" },
    { result_json: { ...job.result_json, items: [{}] } },
    { user_id: "other" }
  ])
    assert.equal(canRetryPdf({ ...job, ...patch }), false);
  const db = {
    from(table) {
      assert.equal(table, "intake_jobs");
      const where = {};
      let changes;
      return {
        select() {
          return this;
        },
        eq(k, v) {
          where[k] = v;
          return this;
        },
        update(v) {
          changes = v;
          return this;
        },
        maybeSingle() {
          if (!Object.keys(where).every((k) => job[k] === where[k])) return { data: null };
          if (changes) Object.assign(job, changes);
          return { data: structuredClone(job) };
        }
      };
    }
  };
  const input = { jobId: "j", projectId: "p", fileId: "f", updatedAt: "ts" };
  await assert.rejects(retryPdfIntake(db, { ...input, updatedAt: "older" }), { statusCode: 409 });
  const results = await Promise.allSettled([retryPdfIntake(db, input), retryPdfIntake(db, input)]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(job.status, "queued");
  assert.equal(job.result_json.customer_delivery.destination, "Town");
});
