const list = (value) => (Array.isArray(value) ? value : []);
const supportedStatuses = new Set(["supported", "not_marked_in_source"]);

// Read-only projection: never recalculate or approve a saved gate in the UI.
export function buildIntakeEvidenceView(result = {}) {
  const gate = result?.evidence_gate?.final;
  if (!gate) return null;
  const review = result.risk_review || {};
  const matched = result.pdf_reconciliation?.status === "matched" ? result.pdf_reconciliation : null;
  const visualPending = Boolean(matched && review.status === "failed");
  const rateLimited =
    visualPending &&
    (result.quality_gate?.http_status === 429 || list(review.failures).some((f) => /HTTP 429\b/.test(f.reason)));
  // Older jobs logged one synthetic conflict per item when the service never
  // returned a review. Keep the file-level hold and all actual source conflicts.
  const noReply = (message) => visualPending && /(?:^|: )No review returned for the targeted item\.$/.test(message);
  const routing = result.review_routing || {};
  const completeness = result.completeness_review || {};
  const risks = [
    ...list(gate.unresolved_risks),
    ...list(completeness.issues).filter(
      (issue) =>
        !list(gate.unresolved_risks).some(
          (risk) => risk.code === `spreadsheet_${issue.code}` && risk.item_index === issue.item_index
        )
    )
  ];
  const rows = list(gate.items).map((row) => {
    const reviewRows = result.spreadsheet_row_review;
    const held = reviewRows?.held?.find((entry) => entry.index === row.item_index);
    const index = Array.isArray(reviewRows?.accepted_indices)
      ? reviewRows.accepted_indices.indexOf(row.item_index)
      : row.item_index;
    const item = held?.item || result.items?.[index] || {};
    const fields = list(row.fields);
    const pendingFields = fields.filter((field) => !supportedStatuses.has(field.status));
    const conflicts = list(item.review_conflicts).filter((message) => !noReply(message));
    const serviceOnly = !conflicts.length && list(item.review_conflicts).some(noReply);
    const rowRisks = risks.filter(
      (risk) =>
        Number.isInteger(risk.item_index) &&
        risk.item_index === row.item_index &&
        !(serviceOnly && risk.code === "source_conflict")
    );
    return {
      ...row,
      item,
      fields,
      pendingFields,
      conflicts,
      risks: rowRisks,
      pending: pendingFields.length > 0 || conflicts.length > 0 || rowRisks.length > 0
    };
  });
  // A file-level failure must remain visible even when all furniture fields are supported.
  const projectRisks = risks.filter(
    (risk) => !Number.isInteger(risk.item_index) || !rows.some((row) => row.item_index === risk.item_index)
  );
  const findings = list(review.issues).filter((message) => !noReply(message));
  const failures = list(review.failures);
  const questions = list(routing.proposed_client_questions).filter(
    (q) =>
      !(
        visualPending &&
        q ===
          "Automated PDF visual extraction was not completed. Crafton must review the source PDF or retry the visual worker before requesting client clarification."
      )
  );
  const pendingRows = rows.filter((row) => row.pending);
  const needsReview =
    gate.status !== "passed" ||
    ["internal_review", "client_clarification"].includes(routing.route) ||
    (completeness.status && completeness.status !== "passed") ||
    review.status === "failed" ||
    pendingRows.length > 0 ||
    projectRisks.length > 0 ||
    findings.length > 0 ||
    failures.length > 0 ||
    questions.length > 0;
  return {
    matched,
    visualPending,
    rateLimited,
    gate,
    review,
    routing,
    rows,
    pendingRows,
    projectRisks,
    findings,
    failures,
    questions,
    needsReview: Boolean(needsReview)
  };
}

export function evidenceItemLabel(row, lang) {
  const item = row.item || {};
  const name = lang === "Cn" ? item.item_type_cn || item.item_type_en : item.item_type_en || item.item_type_cn;
  const code = [item.item_ref, item.sku, item.sku_code, row.item_ref].find(
    (value) => value && !/^REVIEW-ITEM-\d+$/i.test(value)
  );
  return (
    [code, name].filter((value, index, parts) => value && parts.indexOf(value) === index).join(" · ") ||
    (Number.isInteger(row.item_index)
      ? `${lang === "Cn" ? "家具" : "Furniture item"} ${row.item_index + 1}`
      : lang === "Cn"
        ? "未匹配的家具"
        : "Unmatched furniture item")
  );
}

export function evidenceNextStep(view, { hasHeldRows, hasSourceFile, hasReplyReview, awaitingClient, approved }) {
  if (hasHeldRows) return "rows";
  if (approved) return "close";
  if (awaitingClient && view.routing.route === "client_clarification") return "waiting";
  if (view.routing.route === "client_clarification") return hasReplyReview ? "clarification" : "approval";
  if (view.needsReview) {
    if (hasSourceFile) return "source";
    if (view.pendingRows.length) return "records";
    if (
      view.review.status === "failed" ||
      view.projectRisks.length ||
      view.findings.length ||
      view.failures.length ||
      view.questions.length
    )
      return "notes";
  }
  return "approval";
}
