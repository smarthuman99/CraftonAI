import { canRetryPdf } from "../../shared/pdfIntakeRetry.mjs";

function conflict() {
  throw Object.assign(new Error("Refresh the order before retrying the original PDF."), { statusCode: 409 });
}

// Called only by the staff handler or a scoped service-role maintenance task.
// Requeue the same row. Never create an upload, project or intake job here.
export async function retryPdfIntake(supabase, { jobId, projectId, fileId, updatedAt }) {
  if (![jobId, projectId, fileId, updatedAt].every((s) => typeof s === "string" && s)) conflict();
  const { data: job, error } = await supabase
    .from("intake_jobs")
    .select("*,intake_files(*),projects(*)")
    .eq("id", jobId)
    .eq("project_id", projectId)
    .eq("intake_file_id", fileId)
    .maybeSingle();
  if (error) throw error;
  if (!job || !canRetryPdf(job) || job.updated_at !== updatedAt) conflict();
  const result = job.result_json;
  const { data, error: updateError } = await supabase
    .from("intake_jobs")
    .update({
      status: "queued",
      step: "pdf_intake_retry",
      attempts: 0,
      started_at: null,
      completed_at: null,
      locked_at: null,
      error_message: null,
      result_json: { ...result, processing: { ...result.processing, retry_requested_at: new Date().toISOString() } }
    })
    .eq("id", jobId)
    .eq("project_id", projectId)
    .eq("intake_file_id", fileId)
    .eq("status", "needs_review")
    .eq("review_status", "pending")
    .eq("updated_at", updatedAt)
    .select("id,status,project_id")
    .maybeSingle();
  if (updateError) throw updateError;
  if (!data) conflict();
  return data;
}
