// A job-level rule survives reconciliation and the line IDs assigned when an import is merged.
const intakeRule = "@ffe-intake";
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const drawingMode = () => process.env.INTAKE_DRAWING_MODE || "auto";

export async function enrollExtractedDrawingJob(supabase, job, file, mode = drawingMode()) {
  const schedule =
    file?.intake_type === "FFE_SCHEDULE" ||
    (file?.intake_type === "PORTAL_FORM" && /^Source: customer FF&E schedule upload$/m.test(job.brief_text || ""));
  const addition = file?.intake_type === "PROJECT_ADDITION" && job.client_import_state === "processing";
  if (mode !== "auto" || (!schedule && !addition)) return;
  const { error } = await supabase
    .from("intake_drawing_pilots")
    .upsert(
      { job_id: job.id, item_id: intakeRule, enabled: true },
      { onConflict: "job_id,item_id", ignoreDuplicates: true }
    );
  if (error) throw error;
}

function importSource(item) {
  const source = item.source_import;
  return Number.isSafeInteger(source?.item_index) && source.item_index >= 0 && uuid.test(source.job_id)
    ? source.job_id
    : null;
}

export async function drawingRoutes(supabase, jobs, mode = drawingMode()) {
  if (mode === "parametric") return () => "parametric";
  const rules = new Map();
  const ids = new Set(jobs.map((job) => job.id));
  if (mode === "auto") {
    for (const job of jobs)
      for (const item of job.result_json?.items || []) {
        const source = importSource(item);
        if (source) ids.add(source);
      }
  }
  if (mode === "auto" || mode === "pilot") {
    const list = [...ids];
    for (let start = 0; start < list.length; start += 60) {
      for (let offset = 0; ; offset += 500) {
        const { data, error } = await supabase
          .from("intake_drawing_pilots")
          .select("job_id,item_id,enabled,intake_jobs!inner(project_id,client_import_state)")
          .in("job_id", list.slice(start, start + 60))
          .order("job_id")
          .order("item_id")
          .range(offset, offset + 499);
        if (error && mode === "pilot" && ["PGRST205", "42P01"].includes(error.code)) break;
        if (error) throw error;
        for (const row of data) rules.set(row.job_id + "/" + row.item_id, row);
        if (data.length < 500) break;
      }
    }
  }
  const projectIds = new Map(jobs.map((job) => [job.id, job.project_id]));
  return (jobId, item, index) => {
    const id = item.id || "DRAFT-ITEM-" + (index + 1);
    let rule = id !== intakeRule ? rules.get(jobId + "/" + id) : undefined;
    if (mode === "auto" && !rule) {
      rule = rules.get(jobId + "/" + intakeRule);
      if (!rule) {
        const source = rules.get(importSource(item) + "/" + intakeRule);
        if (
          source?.intake_jobs?.client_import_state === "merged" &&
          projectIds.get(jobId) &&
          source.intake_jobs.project_id === projectIds.get(jobId)
        )
          rule = source;
      }
    }
    if (rule?.enabled) return "parametric";
    const reason = item.technical_drawing?.regeneration_reason;
    return ["parameter_edit", "vector_requested"].includes(reason) ? "paused" : "legacy";
  };
}
