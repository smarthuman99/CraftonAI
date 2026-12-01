import React, { useRef, useState } from "react";
import { ArrowRight, ChevronDown } from "lucide-react";
import IntakeReportDialog from "./IntakeReportDialog";
import IntakeSpecialRequirements from "./IntakeSpecialRequirements";
import IntakeSourceFilename from "./IntakeSourceFilename";
import { intakeReviewText } from "../adminI18n";
import { questionKey } from "../intakeReplyReview.mjs";
import { customerItemRef, intakeFurnitureName, questionItemIndex } from "../intakeItemIdentity.mjs";
import { screenClientQuestions } from "../../shared/intakeQuestionCheck.mjs";

export const stageCopy = {
  ask: ["管理员提出问题", "Prepare questions"],
  waiting: ["等待客户回复", "Awaiting client reply"],
  processing: ["正在整理客户回复", "Processing client answers"],
  review: ["管理员复核答案", "Review client answers"],
  internal: ["内部核对原件", "Check source documents"],
  done: ["当前没有待处理问题", "No outstanding questions"]
};

export default function IntakeReplyReview({
  sources,
  source,
  onSource,
  lang,
  triggerRef,
  onClose,
  onContinue,
  continueLabel,
  continueHint,
  onSave,
  downloadClient,
  initialItem
}) {
  const cn = lang === "Cn";
  const t = (zh, en) => (cn ? zh : en);
  const { job, view, file, items = job.result_json?.items || [] } = source;
  const { stage, entries, record, workflow } = view;
  const display = (value, translations = view.translations) => intakeReviewText(value, lang, translations);
  const [checked, setChecked] = useState([]);
  const [custom, setCustom] = useState("");
  const [followUpNotes, setFollowUpNotes] = useState({});
  const [sourceCheckKey, setSourceCheckKey] = useState("");
  const [composing, setComposing] = useState(Boolean(initialItem));
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const saving = useRef(false);
  const isDraft =
    stage === "ask" || (stage === "done" && composing && !view.approved) || (stage === "internal" && composing);
  const step = isDraft ? 0 : stage === "waiting" || stage === "processing" ? 1 : 2;
  const draftRows = entries.filter((r) => r.state === "draft");
  const pending = entries.filter((r) => r.state === "answered");
  const sent = entries.filter((r) => r.state === "waiting" || r.state === "processing");
  const done = entries.filter((r) => r.state === "confirmed");
  const focusItem = (row) => initialItem && row.item_id === initialItem;
  const sortedDrafts = [...draftRows].sort((a, b) => Number(Boolean(focusItem(b))) - Number(Boolean(focusItem(a))));
  const recordedDrafts = sortedDrafts.filter((r) => !r.suggested);
  const lastAnswers = Array.isArray(record.answers) && record.request_id === view.roundId ? record.answers : [];
  const unansweredKeys = new Set(lastAnswers.filter((r) => !r.answer?.trim()).map(questionKey));
  const previousUnanswered = lastAnswers.some((r) => r.answer?.trim())
    ? recordedDrafts.filter((row) => unansweredKeys.has(row.key))
    : [];
  const suggestions = sortedDrafts.filter((r) => r.suggested);
  const chosen = draftRows
    .filter((r) => checked.includes(r.key))
    .map((r) => ({ ...r, follow_up_note: followUpNotes[r.key] || "" }));
  const customRow = { question: custom.trim(), scope: "project" };
  const selected =
    customRow.question && !chosen.some((r) => questionKey(r) === questionKey(customRow))
      ? [...chosen, customRow]
      : chosen;
  const checkedPacket = screenClientQuestions(
    job,
    selected,
    sources.map((s) => s.job)
  );
  const payload = checkedPacket.eligible;
  const packetKey = JSON.stringify([job.id, job.updated_at, payload.map((r) => [questionKey(r), r.follow_up_note])]);
  const requiresCheck = payload.some((r) => r.needsSourceCheck);
  const sourceChecked = requiresCheck && sourceCheckKey === packetKey;
  const excludedLabels = {
    waiting: t("同一项目已发出，等待回复", "Already sent for this project"),
    answered: t("已有客户回复", "Already answered"),
    known: t("订单已记录", "Already on the order"),
    duplicate: t("重复问题", "Duplicate"),
    source: t("原件已可确认", "Verified from source"),
    internal: t("管理员核对", "Internal check"),
    factory: t("工厂确认", "Factory decision"),
    later: t("详细地址留到物流安排", "Full address deferred to logistics")
  };
  const group = (title, content, count, open) => (
    <details className="evidence-group" open={open}>
      <summary>
        <span>{title}</span>
        {count != null && <small>{count}</small>}
        <ChevronDown size={16} aria-hidden="true" />
      </summary>
      <div className="evidence-group-body">{content}</div>
    </details>
  );
  async function save(action) {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setNotice("");
    try {
      await onSave(job, action);
      setNotice(
        action.type === "send"
          ? t("问题已发送至客户中心。", "Questions sent to the client portal.")
          : action.type === "flag_requirement" || action.type === "decide_requirement"
            ? t("已更新特殊要求。", "Special requirement updated.")
            : action.type === "confirmed"
              ? t("已确认这条回复。", "Answer confirmed.")
              : t("已放回待提问清单。", "Question queued for follow-up.")
      );
      if (action.type === "follow_up") setChecked((previous) => [...new Set([...previous, action.row.key])]);
      if (action.type === "send") setChecked([]);
      if (action.type === "flag_requirement" || action.type === "decide_requirement") return;
      setSourceCheckKey("");
      setFollowUpNotes({});
      setCustom("");
      setComposing(false);
    } catch (err) {
      setNotice(
        err.message === "stale"
          ? t("订单已更新，请按最新问题重新操作。", "The order changed. Review the latest questions and try again.")
          : err.message === "internal"
            ? t(
                "这项属于内部核对，请写下需要客户确认的具体问题。",
                "This is an internal check. Enter the detail the client needs to confirm."
              )
            : err.message === "empty" || err.message === "source_check"
              ? t(
                  "请按最新核对结果选择仍需客户决定的问题。",
                  "Check the latest evidence and select the remaining client decisions."
                )
              : t("未能保存，请重试。", "Could not save. Please try again.")
      );
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  const question = (row, translations) => {
    const index = questionItemIndex(row, items);
    const item = items[index];
    const model = item && customerItemRef(item);
    return (
      <>
        {item && (
          <small className="order-question-item">
            {model && (
              <>
                {t("客户型号", "Client model")} <bdi translate="no">{model}</bdi> ·{" "}
              </>
            )}
            {intakeFurnitureName(item, index, lang)}
          </small>
        )}
        {display(row.question, translations)}
        {row.follow_up_note && <small className="order-question-followup">{row.follow_up_note}</small>}
      </>
    );
  };
  const pair = (row, translations) => (
    <div key={row.id || row.key || row.question}>
      <dt>{question(row, translations)}</dt>
      <dd translate="no">{row.answer || t("尚未回复", "No answer yet")}</dd>
    </div>
  );
  const previousReply = (value) =>
    value && (
      <small>
        {t("上次回复", "Previous reply")} · <span translate="no">{value}</span>
      </small>
    );
  const choice = (r) => (
    <div key={r.key}>
      <label>
        <input
          type="checkbox"
          checked={checked.includes(r.key)}
          onChange={(event) =>
            setChecked(event.target.checked ? [...checked, r.key] : checked.filter((k) => k !== r.key))
          }
        />
        <span>
          {question(r)}
          {previousReply(r.answer || r.previousAnswer)}
        </span>
      </label>
      {checked.includes(r.key) && (r.answer || r.previousAnswer) && (
        <label className="order-question-followup-field">
          {t("本次想问清什么（选填）", "Follow-up detail (optional)")}
          <textarea
            rows={2}
            maxLength={1000}
            value={followUpNotes[r.key] || ""}
            onChange={(e) => setFollowUpNotes({ ...followUpNotes, [r.key]: e.target.value })}
          />
        </label>
      )}
    </div>
  );
  const heading = stageCopy[stage][cn ? 0 : 1];
  const next = isDraft
    ? view.sourceReview
      ? t(
          "先核对原文件，再勾选或写下仍需客户回答的问题。",
          "Check the original file, then select or write the questions that still need a client answer."
        )
      : t(
          "勾选或写下需要客户确认的问题，再点「发送给客户」。",
          "Select or write the questions you need answered, then choose “Send to client”."
        )
    : {
        waiting: t(
          "问题已发送。客户在客户中心回答后，回复会出现在原问题下方。",
          "The questions have been sent. Replies from the client portal will appear with each question."
        ),
        processing: t(
          "已收到客户回复，正在整理复核结果。",
          "The client has replied. The answers are being prepared for review."
        ),
        review: t(
          "对照原件逐条确认。答案不完整时，选择「需要追问」。",
          "Check each answer against the source. Choose “Follow up” if more detail is needed."
        ),
        internal:
          continueHint ||
          t(
            "客户问题已整理。请核对来源资料，再继续处理订单。",
            "The client questions are organized. Check the source before continuing the order."
          ),
        done: view.approved
          ? t("订单已审批，问题记录可供查阅。", "The order is approved. Its question history is available below.")
          : continueHint || t("本轮问题已处理。", "This round is complete.")
      }[stage];
  return (
    <IntakeReportDialog
      title={t("订单问题", "Order questions")}
      statusText={
        view.approved
          ? t("已审批 · 只读", "Approved · Read only")
          : stage === "waiting" || stage === "processing"
            ? t("进度 · 只读", "Progress · Read only")
            : ""
      }
      readOnly={false}
      lang={lang}
      onClose={onClose}
      triggerRef={triggerRef}
    >
      {sources.length > 1 && (
        <label className="order-question-source">
          {t("订单文件", "Order file")}
          <select disabled={busy} value={job.id} onChange={(e) => onSource(e.target.value)}>
            {sources.map((s) => (
              <option key={s.job.id} value={s.job.id}>
                {s.file?.original_name || s.job.project_name || s.job.id} · {stageCopy[s.view.stage][cn ? 0 : 1]}
              </option>
            ))}
          </select>
        </label>
      )}
      <ol className="order-question-steps" aria-label={t("问题处理流程", "Question workflow")}>
        {[t("提出问题", "Ask"), t("客户回复", "Client reply"), t("复核答案", "Review")].map((name, i) => (
          <li key={i} aria-current={i === step ? "step" : undefined}>
            {name}
          </li>
        ))}
      </ol>
      <section className="evidence-next">
        <p className="evidence-next-caption">{t("下一步", "Next step")}</p>
        <h3>{isDraft ? stageCopy.ask[cn ? 0 : 1] : heading}</h3>
        <p>
          {stage === "review" && job.result_json?.special_requirements?.some((r) => r.status === "pending")
            ? t(
                "核对客户原话，决定哪些要求要写入工厂生产单。仍有疑问时，可在原回复上追问。",
                "Check the client's words and decide what belongs on the factory order. Follow up on the original answer if needed."
              )
            : next}
        </p>
      </section>
      <IntakeSpecialRequirements
        records={job.result_json?.special_requirements}
        items={items}
        busy={busy}
        onSave={save}
        lang={lang}
        t={t}
        approved={view.approved}
      />
      {isDraft && (
        <div className="order-question-compose">
          {previousUnanswered.length > 0 && (
            <button
              type="button"
              className="evidence-secondary"
              disabled={busy}
              onClick={() => setChecked(previousUnanswered.map((row) => row.key))}
            >
              {t(
                `选择上轮未答的 ${previousUnanswered.length} 条问题`,
                `Select ${previousUnanswered.length} unanswered from last round`
              )}
            </button>
          )}
          {recordedDrafts.length > 0 && (
            <fieldset disabled={busy}>
              <legend>{t("待提问", "Questions to ask")}</legend>
              {recordedDrafts.map(choice)}
            </fieldset>
          )}
          {suggestions.length > 0 &&
            group(
              t("从资料缺项中选择", "Choose from missing details"),
              <fieldset disabled={busy} aria-label={t("可选问题", "Suggested questions")}>
                {suggestions.map(choice)}
              </fieldset>,
              suggestions.length,
              initialItem ? true : undefined
            )}
          <label>
            {t("新增问题", "New question")}
            <textarea
              disabled={busy}
              rows={2}
              value={custom}
              maxLength={1000}
              onChange={(e) => setCustom(e.target.value)}
              placeholder={t("写下需要客户确认的具体内容", "What do you need the client to confirm?")}
            />
          </label>
          {checkedPacket.excluded.length > 0 && (
            <small role="status">
              {t("已从发送清单排除", "Excluded from this request")} ·{" "}
              {checkedPacket.excluded.map((r) => excludedLabels[r.reason]).join("、")}
            </small>
          )}
          {requiresCheck && (
            <label>
              <input
                type="checkbox"
                checked={sourceChecked}
                onChange={(e) => setSourceCheckKey(e.target.checked ? packetKey : "")}
              />
              {t(
                "已核对原件，所选问题仍需客户决定",
                "I checked the source files. These decisions still need the client."
              )}
            </label>
          )}
          <button
            type="button"
            className="order-question-primary"
            disabled={busy || !payload.length || (requiresCheck && !sourceChecked)}
            onClick={() => save({ type: "send", rows: payload, sourceChecked })}
          >
            {busy ? t("正在保存…", "Saving…") : t("发送给客户", "Send to client")}
            {payload.length > 0 && ` (${payload.length})`}
          </button>
        </div>
      )}
      {stage === "review" && pending.length > 0 && (
        <div className="order-question-review">
          <h4>
            {t("待复核", "Answers to review")} · {pending.length}
          </h4>
          {pending.map((r, i) => (
            <details className="evidence-group" key={r.key} {...(i === 0 ? { open: true } : {})}>
              <summary>
                <span>{question(r)}</span>
                <ChevronDown size={16} />
              </summary>
              <div className="evidence-group-body">
                <small>{t("客户原回复", "Client’s answer")}</small>
                <p className="order-question-answer" translate="no">
                  {r.answer}
                </p>
                {previousReply(r.previousAnswer)}
                <div className="evidence-actions">
                  <button
                    type="button"
                    className="evidence-secondary"
                    disabled={busy}
                    onClick={() => save({ type: "flag_requirement", row: r })}
                  >
                    {t("标记特殊要求", "Flag special requirement")}
                  </button>
                  <button
                    className="evidence-primary"
                    disabled={busy}
                    onClick={() => save({ type: "confirmed", row: r })}
                  >
                    {t("确认回复", "Confirm answer")}
                  </button>
                  <button
                    className="evidence-secondary"
                    disabled={busy}
                    onClick={() => save({ type: "follow_up", row: r })}
                  >
                    {t("需要追问", "Follow up")}
                  </button>
                </div>
              </div>
            </details>
          ))}
        </div>
      )}
      {!isDraft && (stage === "done" || stage === "internal") && !view.approved && (
        <div className="evidence-actions">
          <button className="evidence-primary" onClick={onContinue}>
            {continueLabel}
            <ArrowRight size={16} />
          </button>
          <button className="evidence-secondary" onClick={() => setComposing(true)}>
            {t("新增问题", "New question")}
          </button>
        </div>
      )}
      {notice && (
        <p role="status" className="order-question-notice">
          {notice}
        </p>
      )}
      <div className="evidence-groups reply-review-details">
        {view.excluded.length > 0 &&
          group(
            t("发送前已排除 · 只读", "Excluded before sending · Read only"),
            <ul>
              {view.excluded.map((r, i) => (
                <li key={i}>
                  {question(r)} · {excludedLabels[r.reason]}
                </li>
              ))}
            </ul>,
            view.excluded.length
          )}
        {sent.length > 0 &&
          group(
            t("已发给客户的问题", "Questions sent to the client"),
            <ul>
              {sent.map((r) => (
                <li key={r.key}>
                  {question(r)}
                  {r.previousAnswer && <div>{previousReply(r.previousAnswer)}</div>}
                </li>
              ))}
            </ul>,
            sent.length
          )}
        {!isDraft &&
          recordedDrafts.length > 0 &&
          group(
            t("尚未发出的问题", "Unsent questions"),
            <ul>
              {recordedDrafts.map((r) => (
                <li key={r.key}>{question(r)}</li>
              ))}
            </ul>,
            recordedDrafts.length
          )}
        {done.length > 0 &&
          group(
            t("已确认的答复", "Confirmed answers"),
            <dl className="reply-review-answers">{done.map((row) => pair(row))}</dl>,
            done.length
          )}
        {(view.approved || stage === "waiting") &&
          pending.length > 0 &&
          group(
            t("客户原回复", "Client answers"),
            <dl className="reply-review-answers">{pending.map((row) => pair(row))}</dl>,
            pending.length
          )}
        {file &&
          group(
            t("原文件", "Original file"),
            <IntakeSourceFilename asset={{ file, name: file.original_name }} client={downloadClient} lang={lang} />
          )}
        {(view.changes.length > 0 || workflow.summary_en || workflow.summary_cn) &&
          group(
            t("本轮复核记录", "Review notes for this round"),
            <>
              <p>
                {display(
                  (cn ? workflow.summary_cn : workflow.summary_en) || workflow.summary_en || workflow.summary_cn
                )}
              </p>
              <ul>
                {view.changes.map((c, i) => (
                  <li key={i}>{display(c)}</li>
                ))}
              </ul>
            </>
          )}
        {view.history.some((h) => h !== record) &&
          group(
            t("以往问答", "Earlier rounds"),
            view.history
              .filter((h) => h !== record)
              .slice()
              .reverse()
              .map((h, i) => (
                <div key={i}>
                  <strong>{h.analyzed_at?.slice(0, 10) || t("过往记录", "Previous round")}</strong>
                  <dl className="reply-review-answers">
                    {(h.answers || []).map((r) => (
                      <div key={r.id || r.question}>
                        <dt>{question(r, h.text_translations || [])}</dt>
                        <dd translate="no">{r.answer || t("尚未回复", "No answer yet")}</dd>
                        {view.reviews.some(
                          (v) =>
                            v.round_id === (h.request_id || h.analyzed_at || "legacy") &&
                            (r.id ? v.id === r.id : v.question === r.question) &&
                            v.answer === r.answer &&
                            v.decision === "confirmed"
                        ) && <small>{t("已确认", "Confirmed")}</small>}
                      </div>
                    ))}
                  </dl>
                </div>
              ))
          )}
      </div>
    </IntakeReportDialog>
  );
}
