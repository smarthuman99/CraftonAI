import { createSupabaseAdmin } from "./lib/supabaseAdmin.mjs";
import {
  applyDrawingWorkerOutcome,
  drawingGeometryInputKey,
  generateIntakeDrawing,
  generateTechnicalDrawingForItem,
  parametricReferenceFile,
  technicalDrawingEligible,
  technicalDrawingPendingItems
} from "./lib/technicalDrawing.mjs";
import { isJobAutomationActive } from "./lib/projectLifecycle.mjs";

import { drawingRoutes } from "./lib/drawingRollout.mjs";

const supabase = createSupabaseAdmin();
const intervalMs = Number(process.env.THREE_VIEW_WORKER_INTERVAL_MS || 12000);
const scanLimit = Number(process.env.THREE_VIEW_WORKER_SCAN_LIMIT || 30);
const quotaBackoffMs = Number(process.env.THREE_VIEW_QUOTA_BACKOFF_MINUTES || 60) * 60 * 1000;
const runOnce = process.argv.includes("--once");
let running = false;
let pausedUntil = 0;
let scanOffset = 0;

const readResult = (value) => {
  if (!value) return {};
  if (typeof value === "object") return value;
  try {
    return JSON.parse(value);
  } catch {
    return {};
  }
};

const jobUserId = (job) => {
  const file = Array.isArray(job.intake_files) ? job.intake_files[0] : job.intake_files;
  return job.user_id || job.requested_by || file?.user_id || file?.uploaded_by || null;
};

async function findPendingItem() {
  const { data, error } = await supabase
    .from("intake_jobs")
    .select("*, intake_files(*), projects(*)")
    .in("status", ["needs_review", "completed"])
    .order("updated_at", { ascending: false })
    .order("id")
    .range(scanOffset, scanOffset + scanLimit - 1);
  if (error) throw error;

  const jobs = (data || [])
    .filter(isJobAutomationActive)
    .map((job) => ({ job, pending: technicalDrawingPendingItems(job) }))
    .filter((entry) => entry.pending.length);
  const route = await drawingRoutes(
    supabase,
    jobs.map(({ job }) => job)
  );
  for (const { job, pending } of jobs) {
    for (const candidate of pending) {
      const engine = route(job.id, candidate.item, candidate.index);
      if (engine === "paused") continue;
      if (engine === "parametric" && !technicalDrawingEligible({item: candidate.item, file: parametricReferenceFile(job)})) continue;
      const cached =
        engine === "parametric" &&
        candidate.item.technical_drawing?.regeneration_reason === "parameter_edit" &&
        candidate.item.technical_drawing?.parametric_model;
      if (!cached && (!process.env.GEMINI_API_KEY || Date.now() < pausedUntil)) continue;
      scanOffset = 0;
      return { job, ...candidate, engine };
    }
  }
  scanOffset = data?.length === scanLimit ? scanOffset + scanLimit : 0;
  return null;
}

async function saveResult(jobId, result, expectedVersion) {
  const { data, error } = await supabase
    .from("intake_jobs")
    .update({ result_json: result, updated_at: new Date().toISOString() })
    .eq("id", jobId)
    .eq("updated_at", expectedVersion)
    .select("updated_at")
    .maybeSingle();
  if (error) throw error;
  if (!data)
    throw Object.assign(new Error("The furniture specification changed during drawing generation."), {
      code: "EDIT_CONFLICT"
    });
  return data.updated_at;
}

async function processPendingItem({ job, item, index, engine }) {
  const result = readResult(job.result_json);
  const items = Array.isArray(result.items) ? [...result.items] : [];
  const previousDrawing = item.technical_drawing || {};
  const file = Array.isArray(job.intake_files) ? job.intake_files[0] : job.intake_files;
  const claim = {
    itemId: item.id,
    dimensions: { dimensions_text: item.dimensions_text, dimensions: item.dimensions },
    startedAt: new Date().toISOString(),
    geometryKey: drawingGeometryInputKey(item, file)
  };
  items[index] = {
    ...items[index],
    technical_drawing: {
      ...previousDrawing,
      engine,
      status: "generating",
      drawing_kind: "ai_concept",
      lifecycle_stage: "concept_generation",
      review_status: "not_applicable",
      attempts: Number(previousDrawing.attempts || 0) + 1,
      started_at: claim.startedAt
    }
  };
  const claimed = { ...job, result_json: { ...result, items } };
  claimed.updated_at = await saveResult(job.id, claimed.result_json, job.updated_at);
  let drawing;

  try {
    const generate = engine === "parametric" ? generateIntakeDrawing : generateTechnicalDrawingForItem;
    drawing = await generate({
      supabase,
      job,
      result,
      item,
      itemIndex: index,
      userId: jobUserId(job)
    });
  } catch (error) {
    const waitingForQuota = Number(error?.httpStatus || 0) === 429;
    const retryAfterMs = Math.max(Number(error?.retryAfterSeconds || 0) * 1000, quotaBackoffMs);
    const retryAfter = waitingForQuota ? new Date(Date.now() + retryAfterMs).toISOString() : null;
    if (waitingForQuota) pausedUntil = Date.now() + retryAfterMs;
    drawing = {
      ...previousDrawing,
      engine,
      status: waitingForQuota ? "waiting_for_quota" : "generation_failed",
      drawing_kind: "ai_concept",
      lifecycle_stage: "concept_generation",
      review_status: "not_applicable",
      attempts: waitingForQuota ? Number(previousDrawing.attempts || 0) : Number(previousDrawing.attempts || 0) + 1,
      error_code: waitingForQuota
        ? "provider_quota_exceeded"
        : error?.name === "AbortError"
          ? "generation_timeout"
          : error?.code === "DRAWING_RESPONSE_INCOMPLETE"
            ? "incomplete_model_response"
          : error?.code === "DRAWING_LAYOUT_REVIEW"
            ? "drawing_layout_review"
            : "generation_failed",
      provider_http_status: Number(error?.httpStatus) || null,
      diagnostic_geometry_path: error.diagnosticGeometryPath || null,
      diagnostic_geometry_key: error.diagnosticGeometryKey || null,
      layout_review_reason: error?.code === "DRAWING_LAYOUT_REVIEW" ? error.message : null,
      retry_after: retryAfter,
      updated_at: new Date().toISOString()
    };
    console.error(`Technical drawing failed for intake job ${job.id}, item ${index + 1}:`, error.message || error);
  }
  // Confirming an answer changes the order version while Gemini is running. Rebase the single
  // drawing on the latest order without paying for the same generation a second time.
  let current = claimed;
  for (let attempt = 0; attempt < 5; attempt++) {
    if (!current || !isJobAutomationActive(current)) return;
    const next = applyDrawingWorkerOutcome(current, index, claim, drawing);
    if (!next) return;
    try {
      await saveResult(job.id, next, current.updated_at);
      return;
    } catch (error) {
      if (error.code !== "EDIT_CONFLICT") throw error;
    }
    const { data, error } = await supabase
      .from("intake_jobs")
      .select("*, intake_files(*), projects(*)")
      .eq("id", job.id)
      .maybeSingle();
    if (error) throw error;
    current = data;
  }
}

async function tick() {
  if (running) return;
  running = true;
  try {
    const pending = await findPendingItem();
    if (pending) await processPendingItem(pending);
  } finally {
    running = false;
  }
}

if (runOnce) {
  await tick();
} else {
  console.log(`Crafton Technical Drawing Worker running every ${intervalMs}ms`);
  if (!process.env.GEMINI_API_KEY) {
    console.warn(
      "GEMINI_API_KEY is not configured. New model generation is paused; saved parameter edits can still redraw."
    );
  }
  await tick();
  setInterval(() => tick().catch((error) => console.error("Technical Drawing Worker tick failed:", error)), intervalMs);
}
