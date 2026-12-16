import { setTimeout as delay } from "node:timers/promises";
import { PDFDocument } from "pdf-lib";
import { buildPaymentSchedule, parseIntakeBrief, retryAfterMs } from "./intakeProcessor.mjs";
import { compactPdf } from "./intakePdfCompact.mjs";
import { createPageBatches } from "./intakeBatchProcessor.mjs";

const inlineLimit = 12 * 1024 * 1024;
export const maxOriginalPdfBytes = 50 * 1024 * 1024;
const transient = (status) => !status || status === 408 || status === 429 || status >= 500;
export const blockedPdfRequest = (result) =>
  [401, 402, 403, 429].includes(result.quality_gate?.http_status) ||
  ["gemini_payment_required", "vision_not_configured"].includes(result.visual_analysis?.reason);

export async function analyzeOriginalPdf({
  buffer,
  pages,
  job,
  file,
  parse = parseIntakeBrief,
  inlineBytes = process.env.INTAKE_GEMINI_PDF_INLINE_MAX_BYTES,
  onProgress = async () => {},
  wait = delay,
  nativeMatched = false
}) {
  const media = {
    sourceKind: "pdf_document",
    mimeType: "application/pdf",
    byteLength: buffer.length,
    pageNumbers: pages
  };
  const hold = (mediaIssue) => parse({ job, file, sourceMedia: media, mediaIssue });
  if (buffer.length > maxOriginalPdfBytes || pages.length > 1000) return hold("pdf_exceeds_gemini_document_limit");
  if (!process.env.GEMINI_API_KEY) return hold("vision_not_configured");
  const threshold = Math.min(Number(inlineBytes) || inlineLimit, inlineLimit);
  const prepared = buffer.length > threshold ? await compactPdf(buffer, pages.length) : { buffer, duplicates: 0 };
  const attempts = [];
  async function submit(bytes, count, batch = false) {
    const sourceMedia = { ...media, byteLength: bytes.length, pageNumbers: pages.slice(0, count), pageBatch: batch };
    const inline = bytes.length <= threshold;
    if (inline) sourceMedia.dataBase64 = bytes.toString("base64");
    for (let attempt = 0; ; attempt++) {
      await onProgress();
      let result,
        stage = "analysis",
        status;
      const generate = (fileUri) =>
        parse({ job, file, sourceMedia: fileUri ? { ...sourceMedia, fileUri } : sourceMedia });
      try {
        result = inline ? await generate() : await withUploadedPdf(bytes, generate);
        status = result.quality_gate?.http_status;
      } catch (error) {
        status = Number(error.status) || 0;
        stage = error.stage || "analysis";
        result = await hold(status === 402 ? "gemini_payment_required" : "pdf_original_submission_failed");
        result.quality_gate = { ...result.quality_gate, http_status: status, stage, retry_after_ms: error.retryAfter };
      }
      const completed = result.visual_analysis?.status === "completed";
      attempts.push({
        stage,
        submission: inline ? "inline" : "files_api",
        pages: count,
        http_status: status,
        completed
      });
      if (completed || (blockedPdfRequest(result) && status !== 429) || !transient(status) || attempt >= 1)
        return result;
      const retryAfter = result.quality_gate?.retry_after_ms;
      // Do not hold a worker for long quota resets, or retry ahead of the provider's window.
      if (retryAfter > 120000) return result;
      await wait(retryAfter || (status === 429 ? 60000 : 1200));
    }
  }
  let result = await submit(prepared.buffer, pages.length);
  let batchCount = 1;
  const classified = new Set((result.document_analysis?.pages || []).map((p) => p.source_page));
  const incomplete = !result.items?.length || pages.some((p) => !classified.has(p));
  // A fully reconciled native manifest already has a dedicated visual review in
  // groups of three pages. Do not bill for a second extraction of the same rows.
  if (!nativeMatched && pages.length > 1 && incomplete && !blockedPdfRequest(result)) {
    const recovered = await analyzeBatches(prepared.buffer, pages, submit, threshold);
    if (recovered) {
      result = recovered.result;
      batchCount = recovered.count;
    }
  }
  return {
    ...result,
    pdf_submission: {
      original_bytes: buffer.length,
      submitted_bytes: prepared.buffer.length,
      duplicate_images_removed: prepared.duplicates,
      attempts,
      batch_count: batchCount
    }
  };
}

async function analyzeBatches(buffer, pages, submit, threshold) {
  let source;
  try {
    source = await PDFDocument.load(buffer, { updateMetadata: false });
    if (source.getPageCount() !== pages.length) return null;
  } catch {
    return null;
  }
  const pending = createPageBatches(pages.length, Math.min(4, Math.ceil(pages.length / 2)));
  const results = [];
  while (pending.length) {
    const ids = pending.shift();
    let bytes;
    try {
      const doc = await PDFDocument.create();
      for (const page of await doc.copyPages(
        source,
        ids.map((n) => n - 1)
      ))
        doc.addPage(page);
      bytes = Buffer.from(await doc.save());
    } catch {
      return null;
    }
    if (bytes.length > threshold && ids.length > 1) {
      const mid = Math.ceil(ids.length / 2);
      pending.unshift(ids.slice(0, mid), ids.slice(mid));
      continue;
    }
    const r = await submit(bytes, ids.length, true);
    // Never replace the first pass with a partial document.
    if (
      r.visual_analysis?.status !== "completed" ||
      !ids.every((_, i) => r.document_analysis?.pages?.some((p) => p.source_page === i + 1))
    )
      return null;
    const page = (n) => ids[n - 1] || 0;
    const mapPage = (record) => ({ ...record, source_page: page(record.source_page) });
    if (r.items.some((item) => !page(item.source_page))) return null;
    results.push({
      ...r,
      items: r.items.map((item) => ({
        ...mapPage(item),
        source_pages: (item.source_pages || []).map(page).filter(Boolean),
        photo_page: page(item.photo_page),
        field_evidence: (item.field_evidence || []).map(mapPage)
      })),
      pages: r.document_analysis.pages.map(mapPage).filter((p) => p.source_page),
      layout_references: (r.layout_references || []).map(mapPage),
      rejected: (r.quality_gate?.rejected_candidates || []).map(mapPage)
    });
  }
  const first = results[0];
  const items = results.flatMap((r) => r.items);
  if (!items.length) return null;
  const rejected = results.flatMap((r) => r.rejected);
  const allPages = results.flatMap((r) => r.pages);
  const { pages: unusedPages, rejected: unusedRejected, ...base } = first;
  return {
    count: results.length,
    result: {
      ...base,
      items,
      summary_cn: "已分批识别 " + items.length + " 行，请核对型号及数量。",
      summary_en: "Review " + items.length + " lines extracted in page batches.",
      document_analysis: {
        pages: allPages,
        document_summary: results.map((r) => r.document_analysis.document_summary).join(" ")
      },
      layout_references: results.flatMap((r) => r.layout_references),
      questions: [
        ...new Set(results.flatMap((r) => r.questions || [])),
        "Crafton must verify cross-page quantities before approval."
      ],
      payments: buildPaymentSchedule(items.reduce((n, r) => n + r.quantity * r.unit_price, 0)),
      quality_gate: {
        status: "manual_review_required",
        accepted_item_count: items.length,
        rejected_candidates: rejected,
        rejected_item_count: rejected.length
      },
      visual_analysis: {
        ...first.visual_analysis,
        submission: "page_batches",
        page_numbers: pages,
        limitations: results.flatMap((r) => r.visual_analysis.limitations || [])
      }
    }
  };
}

async function withUploadedPdf(buffer, generate) {
  let stage = "upload_start";
  const base = (process.env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com/v1beta").replace(/\/+$/, "");
  const endpoint = new URL(base);
  endpoint.pathname = "/upload" + endpoint.pathname + "/files";
  const headers = { "x-goog-api-key": process.env.GEMINI_API_KEY };
  let name;
  try {
    const start = await fetch(endpoint, {
      method: "POST",
      headers: {
        ...headers,
        "Content-Type": "application/json",
        "X-Goog-Upload-Protocol": "resumable",
        "X-Goog-Upload-Command": "start",
        "X-Goog-Upload-Header-Content-Length": String(buffer.length),
        "X-Goog-Upload-Header-Content-Type": "application/pdf"
      },
      body: JSON.stringify({ file: { display_name: "FF&E intake.pdf" } }),
      signal: AbortSignal.timeout(30000)
    });
    const upload = start.headers.get("x-goog-upload-url");
    if (!start.ok || !upload)
      throw Object.assign(new Error("upload_start_failed"), { status: start.status, retryAfter: retryAfterMs(start) });
    stage = "upload_finalize";
    const response = await fetch(upload, {
      method: "POST",
      headers: { "X-Goog-Upload-Command": "upload, finalize", "X-Goog-Upload-Offset": "0" },
      body: buffer,
      signal: AbortSignal.timeout(120000)
    });
    if (!response.ok)
      throw Object.assign(new Error("upload_failed"), { status: response.status, retryAfter: retryAfterMs(response) });
    let resource = (await response.json()).file;
    if (!/^files\/[\w-]+$/.test(resource?.name)) throw new Error("invalid_upload_response");
    name = resource.name;
    stage = "file_processing";
    const deadline = Date.now() + 120000;
    while (resource.state === "PROCESSING" && Date.now() < deadline) {
      await delay(1500);
      const state = await fetch(base + "/" + name, { headers, signal: AbortSignal.timeout(15000) });
      if (!state.ok)
        throw Object.assign(new Error("file_state_unavailable"), {
          status: state.status,
          retryAfter: retryAfterMs(state)
        });
      resource = await state.json();
    }
    if (!resource.uri || resource.state !== "ACTIVE") throw new Error("file_not_ready");
    stage = "analysis";
    return await generate(resource.uri);
  } catch (error) {
    throw Object.assign(new Error("PDF submission failed"), {
      stage,
      status: error.status,
      retryAfter: error.retryAfter
    });
  } finally {
    if (name) {
      try {
        const removed = await fetch(base + "/" + name, {
          method: "DELETE",
          headers,
          signal: AbortSignal.timeout(15000)
        });
        if (!removed.ok && removed.status !== 404)
          console.warn("Temporary Gemini file cleanup returned", removed.status);
      } catch {
        console.warn("Temporary Gemini file cleanup did not complete.");
      }
    }
  }
}
