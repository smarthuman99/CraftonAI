import { attachRenderedItemCrops } from "./lib/intakeProductImages.mjs";
import { exclusiveTask } from "./lib/workerConcurrency.mjs";
import { runRiskBasedReview } from "./lib/intakeRiskReview.mjs";
import { createReviewSource } from "./lib/intakeReviewSource.mjs";
import { attachSpreadsheetImages } from "./lib/intakeNativeImages.mjs";
import { reconcileSpreadsheetRows, applySpreadsheetCompleteness } from "./lib/intakeSpreadsheetCompleteness.mjs";

import { createSupabaseAdmin } from "./lib/supabaseAdmin.mjs";
import { parseIntakeBrief } from "./lib/intakeProcessor.mjs";
import { prepareInitialClientCompletion } from "./lib/intakeClientCompletion.mjs";
import { enrollExtractedDrawingJob } from "./lib/drawingRollout.mjs";
import { applyCustomerDelivery } from "../shared/intakeDelivery.mjs";
import { bindIntakeResultToOwner } from "./lib/intakeOwnership.mjs";
import {
  extractIntakeSource,
  getIntakeSourceKind,
  openPdfBatchReader,
  requireExcelRowEvidence
} from "./lib/intakeSourceReader.mjs";
import { analyzeOriginalPdf, blockedPdfRequest, maxOriginalPdfBytes } from "./lib/intakeOriginalPdf.mjs";
import { readPdfSchedule, reconcilePdfSchedule } from "./lib/intakePdfSchedule.mjs";
import { isJobAutomationActive } from "./lib/projectLifecycle.mjs";

const supabase = createSupabaseAdmin();
const intervalMs = Number(process.env.INTAKE_WORKER_INTERVAL_MS || 8000);
const batchSize = Number(process.env.INTAKE_WORKER_BATCH_SIZE || 1);
const maxAttempts = Number(process.env.INTAKE_WORKER_MAX_ATTEMPTS || 3);
const maxReadableFileChars = Number(process.env.INTAKE_WORKER_MAX_FILE_TEXT_CHARS || 60000);
const maxVisionFileBytes = Number(process.env.INTAKE_VISION_MAX_FILE_BYTES || 12 * 1024 * 1024);
const maxDocumentFileBytes = Number(process.env.INTAKE_DOCUMENT_MAX_FILE_BYTES || 250 * 1024 * 1024);
const pdfVisualFallbackRenderWidth = Number(process.env.INTAKE_PDF_VISUAL_FALLBACK_RENDER_WIDTH || 1400);
const staleJobMinutes = Number(process.env.INTAKE_WORKER_STALE_MINUTES || 30);
const runOnce = process.argv.includes("--once");

async function claimQueuedJobs() {
  const { data: queuedJobs, error } = await supabase
    .from("intake_jobs")
    .select("*, intake_files(*), projects(*)")
    .eq("status", "queued")
    .lt("attempts", maxAttempts)
    .order("created_at", { ascending: true })
    .limit(batchSize);

  if (error) throw error;
  let jobs = queuedJobs || [];
  if (jobs.length < batchSize) {
    const staleBefore = new Date(Date.now() - staleJobMinutes * 60 * 1000).toISOString();
    const { data: staleJobs, error: staleError } = await supabase
      .from("intake_jobs")
      .select("*, intake_files(*), projects(*)")
      .eq("status", "processing")
      .lt("attempts", maxAttempts)
      .lt("updated_at", staleBefore)
      .order("updated_at", { ascending: true })
      .limit(batchSize - jobs.length);
    if (staleError) throw staleError;
    jobs = [...jobs, ...(staleJobs || [])];
  }
  jobs = jobs.filter((job) => isJobAutomationActive(job, true));
  if (!jobs.length) return [];

  const claimed = [];
  for (const job of jobs) {
    const { data, error: updateError } = await supabase
      .from("intake_jobs")
      .update({
        status: "processing",
        attempts: Number(job.attempts || 0) + 1,
        locked_at: new Date().toISOString(),
        started_at: job.started_at || new Date().toISOString(),
        error_message: null
      })
      .eq("id", job.id)
      .eq("status", job.status)
      .eq("updated_at", job.updated_at)
      .select("*, intake_files(*), projects(*)")
      .single();

    if (!updateError && data) claimed.push(data);
  }

  return claimed;
}

async function updateReviewProgress(jobId, step = "risk_evidence_review") {
  const { error } = await supabase
    .from("intake_jobs")
    .update({ locked_at: new Date().toISOString(), step })
    .eq("id", jobId)
    .eq("status", "processing");
  if (error) throw error;
}

async function processJob(job) {
  const file = Array.isArray(job.intake_files) ? job.intake_files[0] : job.intake_files;
  const userId = getJobUserId(job);
  await addWorkflowEvent({
    projectId: job.project_id,
    jobId: job.id,
    userId,
    eventType: "intake_started",
    messageCn: "Intake Worker 已领取客户资料解析任务。",
    messageEn: "Intake Worker claimed the client material parsing job."
  });

  let result;
  if (getIntakeSourceKind(file) === "pdf") {
    result = await parsePdfWithGeminiDocument({ job, file, userId });
  } else {
    const source = requireExcelRowEvidence(await readUploadedSource(file), file);
    result = await parseIntakeBrief({ job, file, ...source });
    const manifest = source.sourceMetadata?.spreadsheetManifest;
    const attachNative = (parsed) =>
      attachSpreadsheetImages({
        result: parsed,
        manifest,
        images: source.extractedImages,
        storage: supabase.storage,
        job,
        userId,
        onProgress: () => updateReviewProgress(job.id)
      });
    if (manifest) {
      if (source.sourceMedia?.sourceKind === "spreadsheet_regions" && result.visual_analysis?.provider !== "gemini") {
        for (const page of source.sourceMedia.pages)
          manifest.issues.push({
            code: "worksheet_visual_context_unreviewed",
            sheet: page.sheet,
            range: page.range,
            row_ids: manifest.rows
              .filter((r) => r.sheet === page.sheet && r.row >= page.top && r.row <= page.bottom)
              .map((r) => r.id)
          });
      }
      result = reconcileSpreadsheetRows(result, manifest);
      result = await attachNative(result);
    } else result = await attachExtractedProductImages({ job, result, images: source.extractedImages, userId });
    if (source.sourceKind === "image" && source.sourceMedia?.dataBase64 && result.items?.length === 1) {
      result.items[0] = {
        ...result.items[0],
        image_storage_bucket: file.storage_bucket,
        image_storage_path: file.storage_path,
        image_mapping_status: "uploaded_original"
      };
    }
    const reviewSource = await createReviewSource({ source, file, job });
    try {
      result = await runRiskBasedReview({
        result,
        context: reviewSource.context,
        readReviewUnits: reviewSource.readReviewUnits,
        onProgress: () => updateReviewProgress(job.id),
        attachImages: manifest
          ? attachNative
          : (parsed) =>
              attachRenderedItemCrops({
                storage: supabase.storage,
                job,
                result: parsed,
                userId,
                getRenderedPage: reviewSource.getRenderedPage,
                onProgress: () => updateReviewProgress(job.id)
              })
      });
    } finally {
      await reviewSource.destroy();
    }
    if (manifest) result = applySpreadsheetCompleteness(result, manifest, source.sourceMetadata);
  }
  result = applyCustomerDelivery(await bindResultToOwnerProfile(result, userId), job.result_json?.customer_delivery);
  const completedAt = new Date().toISOString();
  const clientCompletion = prepareInitialClientCompletion({
    result,
    requireAdminSend: Boolean(
      result.customer_delivery ||
      file?.intake_type === "FFE_SCHEDULE" ||
      job.brief_text?.includes("Source: customer FF&E schedule upload")
    ),
    jobId: job.id,
    createdAt: completedAt
  });
  result = clientCompletion.result;
  // Persist the drawing route before publishing rows that the drawing worker can claim.
  await enrollExtractedDrawingJob(supabase, job, file);
  if (job.client_import_state === "processing") {
    // Additions are parsed in isolation. No project, BOM, payments or drawings
    // are changed until the client reviews and confirms this file.
    const { error } = await supabase
      .from("intake_jobs")
      .update({
        status: "needs_review",
        step: "client_import_preview",
        client_import_state: "preview",
        review_status: "pending",
        result_json: result,
        completed_at: completedAt
      })
      .eq("id", job.id)
      .eq("client_import_state", "processing");
    if (error) throw error;
    return;
  }
  const project = await upsertProject(job, result);
  const ownerUserId = project.user_id || userId;

  const spreadsheet = result.source_reconciliation?.version === 2;
  const pdfHeld = result.processing?.mode === "original_pdf" && !result.items.length;
  const pdfRetry = job.result_json?.processing?.retry_requested_at && result.processing?.mode === "original_pdf";
  const syncDocument = spreadsheet || pdfHeld || pdfRetry;
  if (syncDocument) {
    await saveDocumentDraft(
      job,
      project,
      ownerUserId,
      result,
      spreadsheet ? "spreadsheet_intake_reconciliation" : "pdf_intake_review"
    );
  } else {
    await replaceDraftSpecs(project.id, ownerUserId, result.items);
  }
  if (!pdfHeld && !pdfRetry) await replaceDraftPayments(project.id, ownerUserId, result.payments);

  await supabase.from("agent_logs").insert({
    project_id: project.id,
    user_id: ownerUserId,
    operator: "Intake Worker",
    action_desc_cn: result.summary_cn,
    action_desc_en: result.summary_en
  });

  await supabase.from("workflow_events").insert({
    project_id: project.id,
    user_id: ownerUserId,
    job_id: job.id,
    stage_id: "S01",
    event_type: "intake_completed",
    actor: "intake-worker",
    message_cn: result.summary_cn,
    message_en: result.summary_en,
    payload: result
  });

  if (file?.id) {
    await supabase.from("intake_files").update({ project_id: project.id, user_id: ownerUserId }).eq("id", file.id);
  }

  const { error: completionError } = await supabase
    .from("intake_jobs")
    .update({
      status: "needs_review",
      step: clientCompletion.jobState.step,
      review_status: clientCompletion.jobState.reviewStatus,
      review_notes: clientCompletion.jobState.reviewNotes,
      project_id: project.id,
      user_id: ownerUserId,
      ...(syncDocument ? {} : { result_json: result }),
      completed_at: completedAt
    })
    .eq("id", job.id);
  if (completionError) throw completionError;

  console.log(`Processed intake job ${job.id} -> project ${project.name}`);
}

async function parsePdfWithGeminiDocument({ job, file, userId }) {
  const fileSize = Number(file?.file_size || 0);
  const sizeLimit = Math.min(maxDocumentFileBytes, maxOriginalPdfBytes);
  const held = (result, totalPages = 0) => ({
    ...result,
    processing: {
      version: 4,
      source_type: "pdf",
      mode: "original_pdf",
      state: "manual_review_required",
      total_pages: totalPages,
      completed_pages: [],
      item_count: 0,
      quality_gate_passed: false
    }
  });
  const manualReview = async (reason) =>
    held(
      await parseIntakeBrief({
        job,
        file,
        sourceMedia: { sourceKind: "pdf_document", mimeType: "application/pdf", byteLength: fileSize },
        mediaIssue: reason
      })
    );
  if (fileSize > sizeLimit) return manualReview("pdf_exceeds_document_limit");
  if (!file?.storage_bucket || !file?.storage_path) throw new Error("PDF storage location is missing.");

  const { data, error } = await supabase.storage.from(file.storage_bucket).download(file.storage_path);
  if (error) throw error;
  const buffer = Buffer.from(await data.arrayBuffer());
  if (buffer.length > sizeLimit) return manualReview("pdf_exceeds_document_limit");
  let reader;
  try {
    reader = await openPdfBatchReader({
      buffer,
      maxTextChars: maxReadableFileChars,
      maxVisionBytes: maxVisionFileBytes,
      visualFallbackRenderWidth: pdfVisualFallbackRenderWidth
    });
  } catch (error) {
    if (["PasswordException", "InvalidPDFException", "FormatError"].includes(error.name))
      return manualReview("pdf_unreadable_or_password_protected");
    throw error;
  }

  try {
    const pages = Array.from({ length: reader.totalPages }, (_, index) => index + 1);
    const reviewSource = await createReviewSource({
      reader,
      source: { sourceKind: "pdf", sourceBuffer: buffer },
      file,
      job
    });
    const { units, sourceMetadata } = reviewSource.context;
    const manifest = !sourceMetadata?.textTruncated && pages.length <= 1000 ? readPdfSchedule(units) : null;
    const nativeMatched = Boolean(manifest && !manifest.issues.length);
    let result = await analyzeOriginalPdf({
      job,
      file,
      buffer,
      pages,
      nativeMatched,
      onProgress: () => updateReviewProgress(job.id, "pdf_document_analysis")
    });
    if (result.visual_analysis?.status !== "completed" && !nativeMatched) {
      return held(result, reader.totalPages);
    }
    result = reconcilePdfSchedule(result, manifest, units);
    const classifiedPages = new Set(
      (result.document_analysis?.pages || []).map((page) => Number(page.source_page)).filter(Boolean)
    );
    const unclassifiedPages = pages.filter((page) => !classifiedPages.has(page));
    if (unclassifiedPages.length || !result.items?.length) {
      const reason = unclassifiedPages.length
        ? `Gemini did not classify PDF page(s) ${unclassifiedPages.join(", ")}.`
        : "Gemini produced no verified furniture lines.";
      result = {
        ...result,
        questions: uniqueText([
          ...(result.questions || []),
          `Crafton must review the source document because ${reason}`
        ]),
        visual_analysis: result.visual_analysis
          ? {
              ...result.visual_analysis,
              limitations: uniqueText([...(result.visual_analysis.limitations || []), reason])
            }
          : result.visual_analysis,
        quality_gate: {
          ...(result.quality_gate || {}),
          status: "manual_review_required",
          unclassified_pages: unclassifiedPages
        }
      };
    }

    result = await runRiskBasedReview({
      result,
      context: reviewSource.context,
      readReviewUnits: reviewSource.readReviewUnits,
      unavailableReason: blockedPdfRequest(result)
        ? result.visual_analysis?.reason || "PDF visual service unavailable"
        : "",
      onProgress: () => updateReviewProgress(job.id),
      attachImages: async (parsed) => {
        if (nativeMatched) {
          // Only take the single embedded product image from a verified detail page.
          // Ambiguous pages go through the existing reviewed crop path.
          for (let offset = 0; offset < manifest.details.length; offset += 3) {
            const ids = manifest.details.slice(offset, offset + 3).map((d) => d.page);
            try {
              const { images } = await reader.readPages(ids, { visualMode: "none" });
              const single = images.filter(
                (img) => ids.includes(img.page) && images.filter((other) => other.page === img.page).length === 1
              );
              parsed = await attachExtractedProductImages({ job, result: parsed, images: single, userId });
            } catch {
              console.warn("Embedded product images unavailable on PDF pages", ids);
            }
          }
        }
        return attachRenderedItemCrops({
          storage: supabase.storage,
          job,
          result: parsed,
          userId,
          getRenderedPage: reviewSource.getRenderedPage,
          onProgress: () => updateReviewProgress(job.id)
        });
      }
    });

    const qualityPassed = Boolean(result.items?.length) && result.quality_gate?.status !== "manual_review_required";
    return {
      ...result,
      processing: {
        version: 4,
        source_type: "pdf",
        mode: "original_pdf",
        state: qualityPassed ? "completed" : "manual_review_required",
        total_pages: reader.totalPages,
        completed_pages: pages.filter((p) => classifiedPages.has(p)),
        batch_count: result.pdf_submission?.batch_count || 1,
        item_count: result.items?.length || 0,
        quality_gate_passed: qualityPassed,
        completed_at: new Date().toISOString()
      }
    };
  } finally {
    await reader.destroy();
  }
}

function uniqueText(values) {
  return [
    ...new Map(
      (values || [])
        .map((value) =>
          String(value || "")
            .replace(/\s+/g, " ")
            .trim()
        )
        .filter(Boolean)
        .map((value) => [value.toLowerCase(), value])
    ).values()
  ];
}

async function upsertProject(job, result) {
  const projectName = result.project.name || job.project_name || `CRAFT-${Date.now()}`;
  const userId = getJobUserId(job);

  if (job.project_id) {
    let projectQuery = supabase.from("projects").select("*").eq("id", job.project_id).limit(1);
    projectQuery = userId ? projectQuery.eq("user_id", userId) : projectQuery.is("user_id", null);
    const { data: projectById, error: projectByIdError } = await projectQuery;
    if (projectByIdError) throw projectByIdError;
    if (!projectById?.[0]) throw new Error("The linked project is unavailable for this owner.");
    if (job.result_json?.processing?.retry_requested_at) return projectById[0];
    if (projectById?.[0]) {
      const { data: updated, error: updateError } = await supabase
        .from("projects")
        .update({
          name:
            projectById[0].client_edit_revision > 0 || isGeneratedIntakeProjectName(projectName)
              ? projectById[0].name
              : projectName,
          client_name: result.project.client_name || projectById[0].client_name,
          client_contact: result.project.destination || projectById[0].client_contact
        })
        .eq("id", projectById[0].id)
        .select()
        .single();
      if (updateError) throw updateError;
      return updated;
    }
  }

  let existingQuery = supabase.from("projects").select("*").eq("name", projectName).limit(1);

  existingQuery = userId ? existingQuery.eq("user_id", userId) : existingQuery.is("user_id", null);

  const { data: existing, error: existingError } = await existingQuery;

  if (existingError) throw existingError;
  if (existing && existing[0]) return existing[0];

  const { data, error } = await supabase
    .from("projects")
    .insert({
      user_id: userId,
      name: projectName,
      client_name: result.project.client_name,
      client_contact: result.project.destination,
      current_stage: 1,
      selected_fabric: "FAB-02",
      selected_leg: "matte-black",
      fabric_compatibility_test: null,
      is_crib5_blocked: false,
      selected_supplier: null,
      split_delivery_active: false
    })
    .select()
    .single();

  if (error) throw error;
  return data;
}

function isGeneratedIntakeProjectName(value) {
  return /^craft-(?:\d{4}-(?:intake|\d+)|\d{10,})/i.test(String(value || "").trim());
}

// Publish the partitioned intake and the whole project's provisional BOM together.
// Keep this job in processing until intake finalization so the drawing worker cannot claim it early.
async function saveDocumentDraft(job, project, ownerId, result, operation) {
  const link = await supabase
    .from("intake_jobs")
    .update({ project_id: project.id, user_id: ownerId })
    .eq("id", job.id)
    .eq("status", "processing")
    .select("updated_at")
    .single();
  if (link.error) throw link.error;
  for (let attempt = 0; attempt < 3; attempt++) {
    const [projectRead, jobsRead] = await Promise.all([
      supabase.from("projects").select("client_edit_revision").eq("id", project.id).single(),
      supabase.from("intake_jobs").select("id,updated_at").eq("project_id", project.id)
    ]);
    if (projectRead.error || jobsRead.error) throw projectRead.error || jobsRead.error;
    if (!jobsRead.data.some((j) => j.id === job.id && j.updated_at === link.data.updated_at))
      throw new Error("Intake changed during reconciliation.");
    const { error } = await supabase.rpc("commit_client_project_edit", {
      p_project_id: project.id,
      p_owner_id: ownerId,
      p_revision: projectRead.data.client_edit_revision,
      p_expected_jobs: jobsRead.data,
      p_project_patch: {},
      p_patches: [{ id: job.id, result_json: result }],
      p_guard_draft: true,
      p_sync_specs: true,
      p_actor_id: ownerId,
      p_operation: operation
    });
    if (!error) return;
    if (attempt === 2 || !error.message.includes("EDIT_CONFLICT")) throw error;
  }
}

async function replaceDraftSpecs(projectId, userId, items) {
  const { error: clearError } = await supabase.from("specifications").delete().eq("project_id", projectId);
  if (clearError) throw clearError;
  if (!items.length) return;

  const rows = items.map((item) => ({
    project_id: projectId,
    user_id: userId,
    item_type_cn: item.item_type_cn,
    item_type_en: item.item_type_en,
    quantity: Number(item.quantity || 0),
    material_cn: item.material_cn,
    material_en: item.material_en,
    original_unit_price: Number(item.original_unit_price || item.unit_price || 0),
    unit_price: Number(item.unit_price || item.original_unit_price || 0),
    notes_cn: item.notes_cn || "",
    notes_en: item.notes_en || ""
  }));

  const { error } = await supabase.from("specifications").insert(rows);
  if (error) throw error;
}

async function replaceDraftPayments(projectId, userId, payments) {
  await supabase.from("payments").delete().eq("project_id", projectId);

  const rows = payments.map((payment) => ({
    project_id: projectId,
    user_id: userId,
    milestone_cn: payment.milestone_cn,
    milestone_en: payment.milestone_en,
    amount: Number(payment.amount || 0),
    status: payment.status || "Pending",
    payment_date: payment.payment_date || "Pending"
  }));

  const { error } = await supabase.from("payments").insert(rows);
  if (error) throw error;
}

async function addWorkflowEvent({ projectId, jobId, userId, eventType, messageCn, messageEn }) {
  await supabase.from("workflow_events").insert({
    project_id: projectId,
    job_id: jobId,
    user_id: userId,
    stage_id: "S01",
    event_type: eventType,
    actor: "intake-worker",
    message_cn: messageCn,
    message_en: messageEn
  });
}

async function readUploadedSource(file) {
  const sourceKind = getIntakeSourceKind(file);
  const empty = { sourceText: "", sourceMedia: null, mediaIssue: "", sourceKind };
  if (!file?.storage_bucket || !file?.storage_path) return empty;
  if (sourceKind === "unsupported") return { ...empty, mediaIssue: "unsupported_source_format" };
  if (sourceKind === "image" && Number(file.file_size || 0) > maxVisionFileBytes) {
    return { ...empty, mediaIssue: "image_exceeds_inline_limit" };
  }
  if (sourceKind !== "image" && Number(file.file_size || 0) > maxDocumentFileBytes) {
    return { ...empty, mediaIssue: "document_exceeds_parse_limit" };
  }

  const { data, error } = await supabase.storage.from(file.storage_bucket).download(file.storage_path);
  if (error) {
    console.warn(`Could not download intake file ${file.id || file.storage_path}:`, error.message || error);
    return { ...empty, mediaIssue: sourceKind === "image" ? "image_download_failed" : "document_download_failed" };
  }

  try {
    const buffer = Buffer.from(await data.arrayBuffer());
    const extracted = await extractIntakeSource({
      file,
      buffer,
      maxTextChars: maxReadableFileChars,
      maxVisionBytes: maxVisionFileBytes,
      maxDocumentBytes: maxDocumentFileBytes,
      includeOfficeVisual:
        Boolean(process.env.GEMINI_API_KEY) && !["spreadsheet", "legacy_spreadsheet"].includes(sourceKind)
    });
    return { ...extracted, sourceBuffer: buffer };
  } catch (err) {
    console.warn(`Could not read intake file ${file.id || file.storage_path}:`, err.message || err);
    return { ...empty, mediaIssue: sourceKind === "image" ? "image_read_failed" : "document_parse_failed" };
  }
}

async function attachExtractedProductImages({ job, result, images = [], userId }) {
  if (!images.length || !Array.isArray(result.items) || !result.items.length) return result;

  const imagesByPage = images.reduce((map, image) => {
    const page = Number(image.page || 0);
    const existing = map.get(page) || [];
    existing.push(image);
    map.set(page, existing);
    return map;
  }, new Map());
  const uploadedItems = [];
  let uploadedImageCount = 0;

  for (const [index, item] of result.items.entries()) {
    if (item.image_storage_path) {
      uploadedItems.push(item);
      continue;
    }
    const imageRef = Math.max(0, Number(item.image_ref || 0));
    if (!imageRef) {
      uploadedItems.push(item);
      continue;
    }
    const sourcePage = Math.max(1, Number(item.source_page || index + 1));
    const primaryImage = imagesByPage.get(imageRef)?.[0];
    const relatedImages = primaryImage?.sourceRow
      ? images.filter(
          (image) =>
            image.sourceRow === primaryImage.sourceRow &&
            (!primaryImage.worksheet || image.worksheet === primaryImage.worksheet)
        )
      : imagesByPage.get(imageRef) || [primaryImage];
    const candidates = relatedImages.filter((image) => image?.data).slice(0, 4);
    if (!candidates.length) {
      uploadedItems.push(item);
      continue;
    }

    const savedReferences = [];
    for (const [imageIndex, image] of candidates.entries()) {
      const extension = imageFileExtension(image.mimeType);
      const storagePath = `${userId || "unowned"}/derived/${job.id}/source-image-${String(imageRef).padStart(4, "0")}-${String(imageIndex + 1).padStart(2, "0")}.${extension}`;
      const { error } = await supabase.storage.from("intake-files").upload(storagePath, image.data, {
        contentType: image.mimeType || "image/png",
        cacheControl: "3600",
        upsert: true
      });

      if (error) {
        console.warn(`Could not save extracted product image for intake job ${job.id}:`, error.message || error);
        continue;
      }
      uploadedImageCount += 1;
      savedReferences.push({
        storage_bucket: "intake-files",
        storage_path: storagePath,
        mime_type: image.mimeType || "image/png",
        width: Number(image.width || 0),
        height: Number(image.height || 0)
      });
    }

    const primaryReference = savedReferences[0];
    if (!primaryReference) {
      uploadedItems.push(item);
      continue;
    }
    uploadedItems.push({
      ...item,
      source_page: sourcePage,
      image_storage_bucket: primaryReference.storage_bucket,
      image_storage_path: primaryReference.storage_path,
      image_mime_type: primaryReference.mime_type,
      image_width: primaryReference.width,
      image_height: primaryReference.height,
      image_storage_paths: savedReferences
    });
  }

  return {
    ...result,
    items: uploadedItems,
    source_notes: [
      result.source_notes,
      `Saved ${uploadedImageCount} product reference image(s) across ${uploadedItems.filter((item) => item.image_storage_path).length} furniture line(s).`
    ]
      .filter(Boolean)
      .join("\n")
  };
}

function imageFileExtension(mimeType) {
  if (mimeType === "image/jpeg") return "jpg";
  if (mimeType === "image/webp") return "webp";
  return "png";
}

function getJobUserId(job) {
  const intakeFile = Array.isArray(job.intake_files) ? job.intake_files[0] : job.intake_files;
  return job.user_id || job.requested_by || intakeFile?.user_id || intakeFile?.uploaded_by || null;
}

async function bindResultToOwnerProfile(result, userId) {
  if (!userId) return result;
  const { data: profile, error } = await supabase
    .from("user_profiles")
    .select("full_name,company")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return bindIntakeResultToOwner(result, { profile: profile || {} });
}

async function markJobFailed(job, err) {
  const nextStatus = Number(job.attempts || 0) >= maxAttempts ? "failed" : "queued";
  await supabase
    .from("intake_jobs")
    .update({
      status: nextStatus,
      error_message: err.message || String(err),
      locked_at: null
    })
    .eq("id", job.id);

  console.error(`Intake job ${job.id} failed:`, err);
}

async function tick() {
  const jobs = await claimQueuedJobs();
  for (const job of jobs) {
    try {
      await processJob(job);
    } catch (err) {
      await markJobFailed(job, err);
    }
  }
}

const runTick = exclusiveTask(tick);
if (runOnce) {
  await runTick();
} else {
  console.log(`Crafton Intake Worker running every ${intervalMs}ms`);
  await runTick();
  setInterval(() => {
    runTick().catch((err) => console.error("Worker tick failed:", err));
  }, intervalMs);
}
