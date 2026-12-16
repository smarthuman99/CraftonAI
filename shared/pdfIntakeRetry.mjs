const one = (value) => (Array.isArray(value) ? value[0] : value);

export function canRetryPdf(job) {
  const project = one(job.projects),
    file = one(job.intake_files),
    r = job.result_json;
  return Boolean(
    job.status === "needs_review" &&
    job.review_status === "pending" &&
    !job.reviewed_at &&
    !job.client_import_state &&
    !job.rfq_draft_json &&
    (!job.rfq_status || job.rfq_status === "not_started") &&
    job.user_id &&
    job.project_id &&
    job.intake_file_id &&
    job.updated_at &&
    project?.id === job.project_id &&
    project.user_id === job.user_id &&
    project.current_stage < 6 &&
    !project.selected_supplier &&
    (!project.lifecycle_status || project.lifecycle_status === "active") &&
    file?.id === job.intake_file_id &&
    file.user_id === job.user_id &&
    file.project_id === project.id &&
    (file.mime_type === "application/pdf" || /\.pdf$/i.test(file.original_name)) &&
    r?.processing?.mode === "original_pdf" &&
    r.processing.state === "manual_review_required" &&
    Array.isArray(r.items) &&
    !r.items.length &&
    !Object.keys(job.client_answers || {}).length &&
    (!r.clarification_request?.status || ["not_required", "draft"].includes(r.clarification_request.status)) &&
    !r.clarification_request?.items?.length
  );
}

export function pdfRetryMessage(job, label) {
  const r = job.result_json;
  if (r.quality_gate?.http_status === 429)
    return label(
      "识别服务暂时限流，请稍后重试，无需重新上传。",
      "The service is rate limited. Retry later using the saved PDF."
    );
  const reason = r.visual_analysis?.reason || r.quality_gate?.reason;
  if (reason === "pdf_original_submission_failed")
    return label(
      "PDF 提交失败。请用已上传的原件重试，无需新建项目。",
      "PDF submission failed. Retry with the saved file in this project."
    );
  if (["pdf_exceeds_document_limit", "pdf_exceeds_gemini_document_limit"].includes(reason))
    return label(
      "原件超出识别上限，请联系管理员核对文件大小或页数。",
      "The PDF exceeds the processing limit. Check its size and page count."
    );
  if (reason === "pdf_unreadable_or_password_protected")
    return label("原件无法读取，请检查文件是否损坏或加密。", "Check whether the PDF is encrypted or damaged.");
  if (
    ["gemini_payment_required", "vision_not_configured"].includes(reason) ||
    [401, 403].includes(r.quality_gate?.http_status)
  )
    return label("请先检查识别服务的配置和额度，恢复后再重试。", "Check service access and credits before retrying.");
  return label(
    "未识别出可核对的产品。请核对原件后重试，无需重新上传。",
    "No product lines were verified. Check the original and retry without uploading again."
  );
}
