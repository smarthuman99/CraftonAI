import React, { useState } from "react";
import { customerItemRef, intakeFurnitureName } from "../intakeItemIdentity.mjs";

function PendingRequirement({ row, items, busy, onSave, lang, t }) {
  const [note, setNote] = useState("");
  const matches = items.flatMap((item, i) => (row.item_id && item.id === row.item_id ? [i] : []));
  const sourceIndex = matches.includes(row.item_index)
    ? row.item_index
    : matches.length === 1
      ? matches[0]
      : !row.item_id && Number.isInteger(row.item_index) && items[row.item_index]
        ? row.item_index
        : null;
  const [target, setTarget] = useState(
    sourceIndex != null ? String(sourceIndex) : row.item_id || row.item_index != null ? "" : "project"
  );
  const decide = (decision) =>
    onSave({
      type: "decide_requirement",
      id: row.id,
      decision,
      note,
      target: target === "project" ? target : Number(target)
    });
  return (
    <section className="evidence-group-body">
      <p translate="no">{row.quote}</p>
      <details>
        <summary>{t("查看原问题与完整回复", "View original question and answer")}</summary>
        <p>{row.question}</p>
        <p translate="no">{row.answer}</p>
      </details>
      <label>
        {t("适用范围", "Applies to")}
        <select value={target} onChange={(e) => setTarget(e.target.value)} disabled={busy}>
          <option value="" disabled>
            {t("请选择", "Choose scope")}
          </option>
          <option value="project">{t("整张订单", "Whole order")}</option>
          {items.map((item, i) => (
            <option key={i} value={i}>
              {[customerItemRef(item), intakeFurnitureName(item, i, lang)].filter(Boolean).join(" · ")}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("写给工厂的指示，或内部处理说明", "Factory instruction or internal handling note")}
        <textarea value={note} rows={2} maxLength={2000} disabled={busy} onChange={(e) => setNote(e.target.value)} />
      </label>
      <div className="evidence-actions">
        <button
          type="button"
          className="evidence-primary"
          disabled={busy || !target || !note.trim()}
          onClick={() => decide("production")}
        >
          {t("列入生产要求", "Include in production requirements")}
        </button>
        <button
          type="button"
          className="evidence-secondary"
          disabled={busy || !note.trim()}
          onClick={() => decide("internal")}
        >
          {t("记录内部处理", "Record internal handling")}
        </button>
      </div>
    </section>
  );
}

export default function IntakeSpecialRequirements({ records = [], items, busy, onSave, lang, t, approved }) {
  if (!records.length) return null;
  const pending = records.filter((r) => r.status === "pending");
  const handled = records.filter((r) => r.status !== "pending");
  return (
    <>
      {!!pending.length && (
        <div className="order-question-compose">
          <h4>
            {t("待确认的特殊要求", "Special requirements to review")} · {pending.length}
          </h4>
          {pending.map((row) => (
            <PendingRequirement
              key={row.id}
              row={row}
              items={items}
              busy={busy || approved}
              onSave={onSave}
              lang={lang}
              t={t}
            />
          ))}
        </div>
      )}
      {!!handled.length && (
        <details className="evidence-group">
          <summary>
            {t("已处理的特殊要求", "Reviewed special requirements")} · {handled.length}
          </summary>
          <ul>
            {handled.map((row) => (
              <li key={row.id}>
                {row.status === "production"
                  ? t("生产要求", "Production requirement")
                  : t("内部处理", "Internal handling")}{" "}
                · {row.target_label || ""} {row.instruction}
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
