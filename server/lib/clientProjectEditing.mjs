import { createHash, randomUUID } from "node:crypto";
import sharp from "sharp";
import { drawingRoutes } from "./drawingRollout.mjs";
import { reviewSpreadsheetRow } from "./intakeSpreadsheetCompleteness.mjs";
import {
  activeProjectJob,
  buildEditPlan,
  editError,
  importCandidates,
  itemFields,
  requiresProjectReview,
  protectedItem
} from "../../shared/clientProjectEditing.mjs";

export const isProjectEditorStaff = (user) =>
  ["staff", "admin"].includes(user?.app_metadata?.role) || /@crafton\.com$/i.test(user?.email || "");
export function assertProjectOwner(project, user) {
  if (!user?.id || !project || (project.user_id !== user.id && !isProjectEditorStaff(user)))
    throw editError("You do not have access to this project.", 403);
}

export function projectEditVersion(workspace) {
  return createHash("sha256")
    .update(
      JSON.stringify({
        project: workspace.project,
        jobs: workspace.jobs.map((job) => [job.id, job.updated_at]).sort(([a], [b]) => a.localeCompare(b)),
        requiresReview: workspace.requiresReview
      })
    )
    .digest("hex");
}

export async function loadClientProjectWorkspace({ supabase, user, projectId }) {
  const { data: project, error } = await supabase.from("projects").select("*").eq("id", projectId).maybeSingle();
  if (error) throw error;
  assertProjectOwner(project, user);
  if (project.client_edit_revision === undefined)
    throw editError("Project editing is not yet available. Please contact Crafton.", 503);
  const jobs = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error: readError } = await supabase
      .from("intake_jobs")
      .select("*, intake_files(*)")
      .eq("project_id", project.id)
      .order("id")
      .range(offset, offset + 499);
    if (readError) throw readError;
    jobs.push(...data);
    if (data.length < 500) break;
  }
  if (!isProjectEditorStaff(user) && jobs.some((job) => (job.user_id || job.requested_by) !== project.user_id)) {
    throw editError("This project's ownership records need to be checked by Crafton.", 403);
  }
  const downstream = await Promise.all(
    ["rfq_batches", "supplier_quotes", "approvals"].map(async (table) => {
      const { count, error: readError } = await supabase
        .from(table)
        .select("id", { count: "exact", head: true })
        .eq("project_id", project.id);
      if (readError) throw readError;
      return count > 0;
    })
  );
  const workspace = { project, jobs, requiresReview: requiresProjectReview(project, jobs, downstream.some(Boolean)) };
  workspace.version = projectEditVersion(workspace);
  return workspace;
}

async function ownedFile(supabase, user, project, fileId) {
  const { data: file, error } = await supabase.from("intake_files").select("*").eq("id", fileId).maybeSingle();
  if (error) throw error;
  if (
    !file ||
    file.user_id !== user.id ||
    file.storage_bucket !== "intake-files" ||
    !file.storage_path?.startsWith(`${user.id}/`) ||
    (file.project_id && file.project_id !== project.id)
  ) {
    throw editError("This uploaded file is not available to your account or project.", 403);
  }
  return file;
}

async function referenceImage({ supabase, user, project, fileId }) {
  const file = await ownedFile(supabase, user, project, fileId);
  if (Number(file.file_size) > 12 * 1024 * 1024) throw editError("Use a JPG, PNG or WebP image no larger than 12MB.");
  const { data, error } = await supabase.storage.from(file.storage_bucket).download(file.storage_path);
  if (error) throw error;
  const buffer = Buffer.from(await data.arrayBuffer());
  if (buffer.length > 12 * 1024 * 1024) throw editError("Use an image no larger than 12MB.");
  const metadata = await sharp(buffer)
    .metadata()
    .catch(() => ({}));
  if (!["jpeg", "png", "webp"].includes(metadata.format) || !metadata.width)
    throw editError("Use a readable JPG, PNG or WebP image.");
  return {
    image_storage_bucket: file.storage_bucket,
    image_storage_path: file.storage_path,
    image_url: "",
    imageUrl: "",
    preview_url: "",
    image_mapping_status: "client_reference",
    image_sha256: createHash("sha256").update(buffer).digest("hex"),
    reference_file_id: file.id
  };
}

async function presentWorkspace(supabase, workspace) {
  const visible = structuredClone(workspace);
  await Promise.all(
    visible.jobs.flatMap((job) =>
      (job.result_json?.client_change_requests || []).flatMap((request) => {
        const proposals = request.proposed
          ? [request.proposed]
          : [...(request.additions || []), ...(request.updates || []).map((entry) => entry.after)];
        return proposals
          .filter((item) => item?.image_storage_bucket && item?.image_storage_path)
          .map(async (item) => {
            const { data } = await supabase.storage
              .from(item.image_storage_bucket)
              .createSignedUrl(item.image_storage_path, 3600);
            item.client_reference_preview = data?.signedUrl || "";
          });
      })
    )
  );
  const imports = visible.jobs.filter(
    (job) =>
      job.result_json?.source_mode !== "client_furniture" &&
      (!activeProjectJob(job) || job.client_import_state === "merged")
  );
  const documents = await Promise.all(
    workspace.jobs
      .filter((job) => job.intake_files && job.result_json?.source_mode !== "client_furniture")
      .map(async (job) => {
        const file = Array.isArray(job.intake_files) ? job.intake_files[0] : job.intake_files;
        const { data } = await supabase.storage.from(file.storage_bucket).createSignedUrl(file.storage_path, 3600);
        return {
          id: job.id,
          name: file.original_name,
          createdAt: job.created_at,
          state: job.client_import_state || "original",
          url: data?.signedUrl || ""
        };
      })
  );
  return {
    ...visible,
    imports: imports.map((job) => ({ ...job, candidates: importCandidates(workspace.jobs, job) })),
    documents
  };
}

export async function clientProjectCommand({ supabase, user, body }) {
  if (!body.projectId) throw editError("Select a project first.");
  const workspace = await loadClientProjectWorkspace({ supabase, user, projectId: body.projectId });
  if (body.operation === "read") return presentWorkspace(supabase, workspace);
  const isDrawingWrite = ["edit_drawing", "edit_item_drawing", "queue_vector_drawing"].includes(body.operation);
  const reviewingDrawing =
    body.operation === "review_request" &&
    body.status === "resolved" &&
    workspace.jobs
      .find((j) => j.id === body.jobId)
      ?.result_json?.client_change_requests?.find((r) => r.id === body.requestId && r.kind === "drawing_parameters");
  if (isDrawingWrite || reviewingDrawing) {
    const index = reviewingDrawing ? reviewingDrawing.item_index : body.itemIndex;
    const job = workspace.jobs.find((j) => j.id === body.jobId);
    const item = job?.result_json?.items?.[index];
    if (!item || (await drawingRoutes(supabase, [job]))(job.id, item, index) !== "parametric")
      throw editError("Dimension editing is paused for this item.", 409);
  }
  if (body.operation === "read_drawing" || body.operation === "read_item") {
    const job = workspace.jobs.find((j) => j.id === body.jobId && activeProjectJob(j));
    const item = Number.isInteger(body.itemIndex) && job?.result_json?.items?.[body.itemIndex];
    if (!item || (item.id || `DRAFT-ITEM-${body.itemIndex + 1}`) !== body.itemId)
      throw editError("Furniture line unavailable.", 404);
    const drawing = item.technical_drawing || {};
    const owner = job.user_id || job.requested_by || workspace.project.user_id;
    const prefix = owner + "/derived/" + job.id + "/technical-drawings/";
    let svgUrl = null,
      stepUrl = null,
      dxfUrl = null,
      nativeSvgUrl = null,
      sourcePngUrl = null,
      previewUrl = null;
    const route = await drawingRoutes(supabase, [job]);
    if (
      drawing.svg_storage_path?.startsWith(prefix) &&
      /^[a-zA-Z0-9_-]+\.svg$/.test(drawing.svg_storage_path.slice(prefix.length)) &&
      drawing.svg_storage_path === drawing.draft_storage_path?.replace(/\.png$/, ".svg")
    ) {
      const { data, error } = await supabase.storage
        .from("intake-files")
        .createSignedUrl(drawing.svg_storage_path, 900, { download: true });
      // A missing optional drawing file must not prevent editing the furniture itself.
      if (error && body.operation === "read_drawing") throw error;
      svgUrl = data?.signedUrl || null;
      for(const ext of ["step","dxf"]){
        const field=ext+"_storage_path",file=drawing[field];
        if(!file || file!==drawing.svg_storage_path.replace(/\.svg$/,"."+ext) ||
           !drawing.revisions?.some(r=>r.svg_storage_path===drawing.svg_storage_path&&r[field]===file))continue;
        const signed=await supabase.storage.from("intake-files").createSignedUrl(file,900,{download:true});
        if(ext==="step")stepUrl=signed.data?.signedUrl||null;
        else dxfUrl=signed.data?.signedUrl||null;
      }
      const preview = await supabase.storage.from("intake-files").createSignedUrl(drawing.draft_storage_path, 900);
      if (preview.error && body.operation === "read_drawing") throw preview.error;
      previewUrl = preview.data?.signedUrl || null;
      const raw = drawing.native_svg_storage_path;
      const source = drawing.source_linework_path;
      if (source?.startsWith(prefix) && /^trace-[a-f0-9-]{36}-source\.png$/.test(source.slice(prefix.length)) &&
          drawing.revisions?.some(r=>r.source_linework_path===source)) {
        const signed = await supabase.storage.from("intake-files").createSignedUrl(source,900,{download:true});
        if (signed.error && body.operation === "read_drawing") throw signed.error;
        sourcePngUrl = signed.data?.signedUrl || null;
      }
      if (raw?.startsWith(prefix) && /^[a-zA-Z0-9_-]+-native\.svg$/.test(raw.slice(prefix.length)) && drawing.revisions?.some(r=>r.native_svg_storage_path===raw)) {
        const signed = await supabase.storage.from("intake-files").createSignedUrl(raw, 900, {download:true});
        nativeSvgUrl = signed.data?.signedUrl || null;
      }
    }
    return {
      version: workspace.version,
      ...(body.operation === "read_item" && {
        fields: itemFields(item),
        project: { lifecycle_status: workspace.project.lifecycle_status },
        view_scope: drawing.parametric_model?.view_scope,
        section_count: drawing.parametric_model?.section_count,
        piece_count: drawing.parametric_model?.piece_count,
        source_dimensions: drawing.parametric_model?.source_dimensions
      }),
      parameters: drawing.parametric_model?.parameters || [],
      limitations: drawing.parametric_model?.limitations || [],
      status: drawing.status || "pending",
      requiresReview: workspace.requiresReview,
      svgUrl,
      ...(stepUrl&&{stepUrl}),
      ...(dxfUrl&&{dxfUrl}),
      ...(drawing.drawing_route&&{drawingRoute:drawing.drawing_route}),
      nativeSvgUrl,
      sourcePngUrl,
      previewUrl,
      revision: drawing.current_revision || null,
      readOnly:
        route(job.id, item, body.itemIndex) !== "parametric" ||
        (workspace.project.lifecycle_status && workspace.project.lifecycle_status !== "active") ||
        protectedItem(item) ||
        item.spreadsheet_review_status === "held" ||
        drawing.drawing_kind === "supplier_shop_drawing" ||
        Boolean(drawing.formal_storage_path)
    };
  }
  if (body.operation === "prepare_add") {
    return {
      project: { lifecycle_status: workspace.project.lifecycle_status },
      requiresReview: workspace.requiresReview
    };
  }
  const adding = body.operation === "add_item";
  if (adding) {
    if (workspace.project.user_id !== user.id) throw editError("Add furniture using the project owner's account.", 403);
    const previous = workspace.jobs.find(
      (job) => job.intake_file_id === body.referenceFileId && job.result_json?.source_mode === "client_furniture"
    );
    if (previous) {
      if (previous.client_import_state === "discarded") throw editError("This furniture request was declined.", 409);
      return {
        ok: true,
        outcome: previous.client_import_state === "merged" ? "added" : "requested",
        itemId: body.referenceFileId
      };
    }
  }
  if (body.operation === "queue_file") {
    if (workspace.project.user_id !== user.id) throw editError("Upload using the project owner's account.", 403);
    const file = await ownedFile(supabase, user, workspace.project, body.fileId);
    if (
      !/\.(pdf|xlsx?|csv|docx?|jpe?g|png|webp)$/i.test(file.original_name) ||
      !Number(file.file_size) ||
      Number(file.file_size) > 250 * 1024 * 1024
    ) {
      throw editError("Use a PDF, Excel, CSV, Word or reference image file up to 250MB.");
    }
    const { data, error } = await supabase.rpc("queue_client_project_file", {
      p_project_id: workspace.project.id,
      p_owner_id: user.id,
      p_file_id: file.id
    });
    if (error) throw error;
    return { ok: true, jobId: data, outcome: "queued" };
  }
  const reviewingRow = body.operation === "review_spreadsheet_row";
  const job = reviewingRow && workspace.jobs.find((j) => j.id === body.jobId);
  if (reviewingRow && !isProjectEditorStaff(user)) throw editError("Only Crafton staff can review source rows.", 403);
  if (reviewingRow && (!job || (!activeProjectJob(job) && job.client_import_state !== "preview")))
    throw editError("This import is unavailable for review.", 409);
  if (
    reviewingRow
      ? !body.updatedAt || body.updatedAt !== job.updated_at
      : !adding && (!body.version || body.version !== workspace.version)
  )
    throw editError(
      "This project has changed. Reload the latest details, then review and save your changes again.",
      409
    );
  const image = body.referenceFileId
    ? await referenceImage({ supabase, user, project: workspace.project, fileId: body.referenceFileId })
    : undefined;
  const plan = reviewingRow
    ? {
        patches: [
          { id: job.id, result_json: reviewSpreadsheetRow(job.result_json, body, user.id), review_status: "pending" }
        ],
        projectPatch: {},
        guardDraft: activeProjectJob(job),
        syncSpecs: activeProjectJob(job),
        outcome: "reviewed"
      }
    : buildEditPlan(workspace, body, {
        actorId: user.id,
        requestId: randomUUID(),
        staff: isProjectEditorStaff(user),
        image
      });
  const args = {
    p_project_id: workspace.project.id,
    p_owner_id: workspace.project.user_id,
    p_revision: workspace.project.client_edit_revision,
    p_expected_jobs: workspace.jobs.map(({ id, updated_at }) => ({ id, updated_at })),
    p_patches: plan.patches,
    p_guard_draft: plan.guardDraft,
    p_actor_id: user.id,
    p_operation: body.operation
  };
  const { error } = plan.furnitureJob
    ? await supabase.rpc("commit_client_furniture_line", { ...args, p_furniture_job: plan.furnitureJob })
    : await supabase.rpc("commit_client_project_edit", {
        ...args,
        p_project_patch: plan.projectPatch,
        p_sync_specs: plan.syncSpecs
      });
  if (error) {
    if (adding && /EDIT_CONFLICT|EDIT_REVIEW_REQUIRED/.test(error.message))
      throw editError("The project was updated. Submit again with the same photo and details.", 409);
    if (/EDIT_CONFLICT|EDIT_REVIEW_REQUIRED/.test(error.message))
      throw editError("This project changed while saving. Reload the latest details before continuing.", 409);
    if (error.code === "23505" && adding)
      throw editError("This photo has already been submitted. Refresh the project.", 409);
    if (error.code === "23505") throw editError("You already have a project with this name. Choose another name.", 409);
    throw error;
  }
  return { ok: true, outcome: plan.outcome, ...(adding && { itemId: body.referenceFileId }) };
}
