import React, { useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, Check, ChevronDown, ClipboardList, FileText, LockKeyhole, X } from "lucide-react";
import { buildIntakeEvidenceView, evidenceItemLabel, evidenceNextStep } from "../intakeEvidenceView.mjs";
import { intakeReviewText } from "../adminI18n";
import "./intakeEvidenceReview.css";

export default function IntakeEvidenceReview({
  result,
  lang,
  hasSourceFile,
  hasHeldRows,
  hasReplyReview,
  awaitingClient,
  approved,
  onNavigate
}) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState("pending");
  const dialogRef = useRef(null);
  const triggerRef = useRef(null);
  const recordsRef = useRef(null);
  const notesRef = useRef(null);
  const titleId = useId();
  const view = buildIntakeEvidenceView(result);
  const hasReview = Boolean(view);
  const label = (zh, en) => (lang === "Cn" ? zh : en);

  useLayoutEffect(() => {
    if (!open || !hasReview) return;
    const dialog = dialogRef.current;
    const trigger = triggerRef.current;
    const previousOverflow = document.body.style.overflow;
    dialog.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      dialog.close();
      document.body.style.overflow = previousOverflow;
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    };
  }, [open, hasReview]);

  if (!view) return null;
  const { gate, review, routing, rows, pendingRows, projectRisks, findings, failures, questions, needsReview } = view;
  const fields = {
    product: label("品名", "Product name"),
    quantity: label("数量", "Quantity"),
    dimensions: label("尺寸", "Dimensions"),
    material: label("材质", "Material"),
    image: label("图片", "Image"),
    optional: label("可选属性", "Options")
  };
  const statuses = {
    supported: label("有来源证据", "Evidence found"),
    not_marked_in_source: label("原文未标注可选", "No option marker"),
    missing: label("待查找", "Missing"),
    unverified: label("待核实", "Unverified"),
    partial: label("信息不完整", "Partial"),
    source_partial: label("原文仅有部分资料", "Partial in source"),
    source_missing: label("已复核，原文未提供", "Confirmed source gap")
  };
  const riskLabels = {
    missing_evidence: label("缺少来源证据", "Source evidence missing"),
    unverified_evidence: label("来源证据待核实", "Source evidence needs verification"),
    partial_dimensions: label("尺寸资料不完整", "Dimensions incomplete"),
    invalid_dimensions: label("请核对尺寸及单位", "Check dimensions and units"),
    invalid_quantity: label("请核对数量", "Check quantity"),
    quantity_conflict: label("数量存在冲突", "Conflicting quantities"),
    source_conflict: label("来源资料存在冲突", "Conflicting source details"),
    shared_image_mapping: label("请核对共用图片的家具", "Check shared product photo mapping"),
    small_product_image: label("产品图片清晰度待核实", "Check product photo resolution"),
    duplicate_product: label("可能存在重复家具", "Possible duplicate furniture"),
    complex_table: label("复杂表格需要核对", "Check the table structure"),
    options_or_unknown_source_values: label("可选方案或待定资料需要核对", "Check options and unspecified details"),
    multiple_products: label("多条家具的对应关系需要核对", "Check furniture mapping"),
    quantity_rollup: label("请核对数量汇总", "Check quantity totals"),
    cross_source_context: label("请核对跨页资料", "Check details across source units"),
    unclassified_pages: label("部分来源页面尚未分类", "Some source pages are unclassified"),
    visual_text_ambiguity: label("图片与文字资料需要核对", "Check image and text consistency"),
    low_model_confidence: label("提取资料需要核实", "Extracted details need verification"),
    multiple_variants: label("请核对家具的不同方案", "Check furniture variants"),
    no_products: label("未识别到家具", "No furniture identified"),
    source_read_failure: label("来源文件未能完整读取", "Source could not be fully read"),
    source_text_truncated: label("来源文字未能完整读取", "Source text could not be fully read"),
    missing_source_row: label("来源中有家具尚未提取", "Furniture missing from the extracted list"),
    unmatched_output_row: label("家具尚未匹配到来源行", "Furniture not matched to a source row"),
    duplicate_output_row: label("同一来源行对应多条家具", "Multiple items mapped to one source row"),
    source_field_not_retained: label("来源字段未完整保留", "Source field not fully retained"),
    source_value_mismatch: label("提取值与来源不一致", "Extracted value differs from the source"),
    source_photo_not_verified: label("来源图片尚未核实", "Source photo not yet verified"),
    native_image_storage_failure: label("来源图片尚未完成保存", "Source photo could not be saved")
  };
  const riskText = (risk) => {
    const code = String(risk.code || "").replace(/^spreadsheet_/, "");
    return [
      riskLabels[code] || label("来源资料待核实", "Source details need review"),
      fields[risk.field],
      risk.cell,
      riskLabels[code] ? "" : code
    ]
      .filter(Boolean)
      .join(" · ");
  };

  const step = evidenceNextStep(view, { hasSourceFile, hasHeldRows, hasReplyReview, awaitingClient, approved });
  const first =
    pendingRows.find((row) => row.conflicts.length || row.risks.some((risk) => risk.code === "source_conflict")) ||
    pendingRows.find((row) =>
      row.pendingFields.some((field) => field.field !== "optional" && field.status === "source_partial")
    ) ||
    pendingRows[0];
  const visibleRows = filter === "all" ? rows : first ? [first, ...pendingRows.filter((row) => row !== first)] : [];
  const readFailure =
    failures.length > 0 ||
    review.status === "failed" ||
    projectRisks.some((risk) => risk.code === "source_read_failure");
  const clientReview = routing.route === "client_clarification";
  const issueLabel = (row) => {
    if (row.conflicts.length) {
      const key = /^(\w+):/.exec(row.conflicts[0])?.[1];
      return fields[key]
        ? label(`${fields[key]}与原文件有出入`, `${fields[key]} differs from the source`)
        : label("与原文件有出入", "Differs from the source");
    }
    if (row.risks.length) return riskText(row.risks[0]);
    return row.pendingFields.map((field) => fields[field.field] || field.field).join(label("、", ", "));
  };
  const nextTitles = {
    rows: label("先确认表格中的家具行", "Match the source rows"),
    source: label("先对照订单原文件", "Check the original file"),
    records: label("先看待核对的单品", "Start with a flagged item"),
    notes: label("先查看项目提醒", "Check the project findings"),
    clarification: label("先查看客户已回复的内容", "Review the client’s answers"),
    approval: clientReview
      ? label("核对要向客户询问的内容", "Review what to ask the client")
      : needsReview
        ? label("在订单中核对待办", "Review the order tasks")
        : label("继续订单审核", "Continue the order review"),
    waiting: label("等待客户回复", "Await the client’s reply"),
    close: label("订单已审批", "Order approved")
  };
  const actions = {
    rows: label("核对来源行", "Review source rows"),
    source: label("查看订单附件", "View order files"),
    records: label("展开首项记录", "View first item"),
    notes: label("展开项目提醒", "View project findings"),
    clarification: label("查看客户回复", "View client answers"),
    approval: label("前往订单审核", "Open order review"),
    waiting: label("返回订单", "Back to order"),
    close: label("返回订单", "Back to order")
  };
  const guidance = () => {
    if (step === "waiting")
      return label(
        "补件请求已发送，收到回复后再核对。",
        "The request has been sent. Review the answers when they arrive."
      );
    if (step === "close")
      return label("核对记录已留存，当前无需操作。", "The checks are on file. No action is needed here.");
    if (step === "rows")
      return label(
        "对照原表，选中正确的家具行，或排除重复项。",
        "Compare with the spreadsheet, then accept the matching row or exclude a duplicate."
      );
    if (step === "clarification")
      return label(
        "对照已收到的答复，只跟进仍缺少的资料。",
        "Check the replies and follow up only on details that are still missing."
      );
    if (step === "approval" && clientReview)
      return label(
        "在审核区确认缺项，再决定是否发送补件请求。",
        "Check the missing details in the order before deciding whether to request clarification."
      );
    if (step === "source" || step === "records" || step === "notes") {
      if (readFailure)
        return label(
          "部分原文件未能完整读取，请先核实文件是否齐全。",
          "Part of the source could not be read. Check that the original files are complete."
        );
      if (first)
        return label(
          `请核对「${evidenceItemLabel(first, lang)}」。${issueLabel(first)}。`,
          `Check ${evidenceItemLabel(first, lang)} · ${issueLabel(first)}.`
        );
      return label(
        "提醒涉及整份订单。核对原文件后，再决定是否需要客户补充。",
        "The findings apply to the whole order. Check the source before asking the client."
      );
    }
    if (needsReview) return label("请在订单审核区查看剩余事项。", "Check the order review for the remaining tasks.");
    return label("来源核对已完成。", "The source checks are complete.");
  };
  const go = (destination) => {
    if (destination === "records" || destination === "notes") {
      const group = destination === "records" ? recordsRef.current : notesRef.current;
      if (!group) return;
      if (destination === "records") setFilter("pending");
      group.open = true;
      window.requestAnimationFrame(() => {
        if (!group.isConnected) return;
        const item = destination === "records" && group.querySelector(".intake-evidence-item");
        if (item) item.open = true;
        const target = (item || group).querySelector("summary");
        target.focus({ preventScroll: true });
        target.scrollIntoView({ block: "nearest" });
      });
      return;
    }
    setOpen(false);
    if (destination !== "close" && destination !== "waiting") onNavigate(destination);
  };
  const projectNotes = projectRisks.length || findings.length || readFailure || questions.length;
  const originalText = (value) => intakeReviewText(value, lang, result.clarification_workflow?.text_translations);
  const recordCount = (n) => label(`${n} 项`, String(n));
  const expandIcon = <ChevronDown aria-hidden="true" size={17} />;
  const openReport = () => {
    setFilter(pendingRows.length ? "pending" : "all");
    setOpen(true);
  };
  const readOnly = label("只读报告", "Read-only report");
  return (
    <>
      <section className="intake-evidence-bar" aria-label={label("资料核对", "Document checks")}>
        <div className="intake-evidence-bar-copy">
          <FileText size={19} aria-hidden="true" />
          <div>
            <strong>{label("资料核对", "Document checks")}</strong>
            <span>
              {readOnly} ·{" "}
              {pendingRows.length
                ? label(`${pendingRows.length} 项家具待核对`, `${pendingRows.length} items to check`)
                : needsReview
                  ? label("项目待核对", "Project review needed")
                  : label("已完成", "Complete")}
            </span>
          </div>
        </div>
        <button ref={triggerRef} type="button" aria-haspopup="dialog" aria-expanded={open} onClick={openReport}>
          {label("查看报告", "View report")} <ArrowRight aria-hidden="true" size={16} />
        </button>
      </section>
      {open &&
        createPortal(
          <dialog
            ref={dialogRef}
            className="intake-evidence-drawer"
            aria-labelledby={titleId}
            onCancel={(event) => {
              event.preventDefault();
              setOpen(false);
            }}
            onClick={(event) => {
              if (event.target !== event.currentTarget) return;
              const rect = event.currentTarget.getBoundingClientRect();
              if (
                event.clientX < rect.left ||
                event.clientX > rect.right ||
                event.clientY < rect.top ||
                event.clientY > rect.bottom
              )
                setOpen(false);
            }}
          >
            <header className="intake-evidence-header">
              <div>
                <span className="evidence-readonly">
                  <LockKeyhole size={13} aria-hidden="true" />
                  {readOnly}
                </span>
                <h2 id={titleId}>{label("资料核对", "Document checks")}</h2>
              </div>
              <button
                className="intake-evidence-close"
                type="button"
                aria-label={label("关闭资料核对", "Close document checks")}
                autoFocus
                onClick={() => setOpen(false)}
              >
                <X size={20} aria-hidden="true" />
              </button>
            </header>
            <div className="intake-evidence-content">
              <section className="evidence-next" aria-labelledby={titleId + "-next"}>
                <p className="evidence-next-caption">
                  {step === "close" || (!needsReview && !hasHeldRows) ? (
                    <Check size={16} aria-hidden="true" />
                  ) : (
                    <ClipboardList size={16} aria-hidden="true" />
                  )}
                  {label("下一步", "Next step")}
                </p>
                <h3 id={titleId + "-next"}>{nextTitles[step]}</h3>
                <p>{guidance()}</p>
                <div className="evidence-actions">
                  <button type="button" className="evidence-primary" onClick={() => go(step)}>
                    {actions[step]}
                    <ArrowRight size={16} aria-hidden="true" />
                  </button>
                  {["source", "records", "notes"].includes(step) && !approved && (
                    <button type="button" className="evidence-secondary" onClick={() => go("approval")}>
                      {label("前往订单审核", "Open order review")}
                    </button>
                  )}
                </div>
              </section>
              <p className="evidence-reference-label">{label("核对依据", "Supporting details")}</p>
              <div className="evidence-groups">
                <details className="evidence-group" ref={recordsRef}>
                  <summary>
                    <span>{label("家具明细", "Furniture items")}</span>
                    <small>
                      {pendingRows.length
                        ? label(`${pendingRows.length} 项待核对`, `${pendingRows.length} to check`)
                        : recordCount(rows.length)}
                    </small>
                    {expandIcon}
                  </summary>
                  <div className="evidence-group-body">
                    {pendingRows.length > 0 && (
                      <div
                        className="intake-evidence-filters"
                        role="group"
                        aria-label={label("显示范围", "Show records")}
                      >
                        {["pending", "all"].map((value) => (
                          <button
                            key={value}
                            type="button"
                            aria-pressed={filter === value}
                            onClick={() => setFilter(value)}
                          >
                            {value === "pending"
                              ? label("待核对字段", "Flagged fields")
                              : label("全部字段", "All fields")}
                          </button>
                        ))}
                      </div>
                    )}
                    {!visibleRows.length && (
                      <p>{label("没有单品来源记录。", "No item source records are available.")}</p>
                    )}
                    {visibleRows.map((row, index) => (
                      <details className="intake-evidence-item" key={`${filter}-${row.item_index}-${index}`}>
                        <summary>
                          <span>{evidenceItemLabel(row, lang)}</span>
                          <small>{row.pending ? issueLabel(row) : label("有来源记录", "Source recorded")}</small>
                        </summary>
                        <div className="intake-evidence-item-body">
                          <dl>
                            {(filter === "pending" ? row.pendingFields : row.fields).map((field, i) => (
                              <div key={`${field.field}-${i}`}>
                                <dt>
                                  <strong>{fields[field.field] || field.field}</strong>
                                  <span>{statuses[field.status] || field.status}</span>
                                </dt>
                                <dd>
                                  {field.value ?? "—"}
                                  {field.evidence?.source_page
                                    ? ` · ${label("来源页/单元", "Source page/unit")} ${field.evidence.source_page}`
                                    : ""}
                                  {field.evidence?.locator ? ` · ${field.evidence.locator}` : ""}
                                  {field.evidence?.quote && <blockquote>{field.evidence.quote}</blockquote>}
                                </dd>
                              </div>
                            ))}
                          </dl>
                          {row.risks.length > 0 && (
                            <ul>
                              {row.risks.map((risk, i) => (
                                <li key={i}>{riskText(risk)}</li>
                              ))}
                            </ul>
                          )}
                          {row.conflicts.length > 0 && (
                            <ul>
                              {row.conflicts.map((issue, i) => (
                                <li key={i}>{originalText(issue)}</li>
                              ))}
                            </ul>
                          )}
                          {filter === "all" && (
                            <p className="intake-evidence-source-note">
                              {label("证据覆盖率", "Evidence coverage")} · {row.coverage_percent ?? "—"}%
                            </p>
                          )}
                        </div>
                      </details>
                    ))}
                  </div>
                </details>
                {Boolean(projectNotes) && (
                  <details className="evidence-group" ref={notesRef}>
                    <summary>
                      <span>{label("项目提醒", "Project findings")}</span>
                      {expandIcon}
                    </summary>
                    <div className="evidence-group-body">
                      {readFailure && (
                        <p>{label("部分原文件未能完整复核。", "Some source files could not be fully checked.")}</p>
                      )}
                      {(projectRisks.length > 0 || findings.length > 0) && (
                        <ul>
                          {projectRisks.map((risk, i) => (
                            <li key={`risk-${i}`}>{riskText(risk)}</li>
                          ))}
                          {findings.map((issue, i) => (
                            <li key={`finding-${i}`}>{originalText(issue)}</li>
                          ))}
                        </ul>
                      )}
                      {questions.length > 0 && (
                        <details className="evidence-questions">
                          <summary>
                            {label("待内部核对的问题", "Questions for internal review")} ({questions.length})
                          </summary>
                          <ul>
                            {questions.map((question, i) => (
                              <li key={i}>{originalText(question)}</li>
                            ))}
                          </ul>
                        </details>
                      )}
                    </div>
                  </details>
                )}
                <details className="evidence-group">
                  <summary>
                    <span>{label("核对方式与覆盖率", "Method and coverage")}</span>
                    {expandIcon}
                  </summary>
                  <div className="evidence-group-body">
                    <p>
                      {label("证据覆盖率", "Evidence coverage")} · {gate.evidence_coverage_percent ?? "—"}%
                    </p>
                    <p>
                      {review.status === "not_required"
                        ? label("程序校验通过。", "Automated checks passed.")
                        : review.status === "completed"
                          ? label("已执行定向复核。", "Targeted review completed.")
                          : label("复核未完成。", "Review incomplete.")}{" "}
                      {label(
                        "覆盖率表示能追溯到原文件的字段比例，准确性仍需核实。",
                        "Coverage shows the share of fields traceable to the source. Accuracy requires a separate check."
                      )}
                    </p>
                  </div>
                </details>
              </div>
              <p className="evidence-readonly-note">
                {label(
                  "报告仅供查阅。补件和审批请在订单审核中办理。",
                  "For reference only. Manage clarification and approval in the order review."
                )}
              </p>
            </div>
          </dialog>,
          document.body
        )}
    </>
  );
}
