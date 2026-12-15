import React, { useRef } from "react";
import { ArrowDown, ArrowRight, Check, RefreshCw } from "lucide-react";

export const taskPhase = {
  intake: "prepare",
  invite: "prepare",
  send: "prepare",
  manual: "prepare",
  collect: "collect",
  correct: "collect",
  compare: "decide",
  choose: "decide",
  order: "decide",
  production: "decide"
};

export default function SourcingGuide({
  t,
  project,
  batches,
  batch,
  onBatch,
  task,
  view,
  onView,
  onNext,
  sent,
  count,
  pending,
  selected,
  manual,
  portal,
  comparison,
  loading,
  refresh
}) {
  const tabs = useRef([]);
  const items = batch?.payload?.document?.items || project.items || [];
  const quantity = items.reduce((sum, item) => sum + Number(item.quantity || item.qty || 0), 0);
  const name = project.orderId || project.projectName;
  const actions = {
    intake: [
      t("Open order intake", "返回接收客户订单"),
      t("Create the inquiry from the reviewed order first.", "请先在订单审核页建立询价单。")
    ],
    invite: [
      t("Choose suppliers", "选择供应商"),
      sent === 1
        ? t("Invite one more supplier to compare prices.", "再邀请一家供应商，才有两家报价可比。")
        : portal
          ? t("Check company names before publishing.", "核实公司名称，建议至少选择两家。")
          : t("Check contact details before sending.", "核对收件邮箱，建议至少选择两家。")
    ],
    send: [
      portal
        ? t("Review and publish", "核对并发布")
        : manual
          ? t("Review and download", "核对并下载")
          : t("Review recipients", "核对并发送"),
      portal
        ? t(`Check ${pending} companies and the deadline.`, `已选 ${pending} 家，核对报价截止时间和供应商版 Excel。`)
        : t(`Check ${pending} recipient(s) and the deadline.`, `已选 ${pending} 家，核对邮箱和报价截止时间。`)
    ],
    manual: [
      t("Record manual delivery", "登记已发送"),
      t("Send the workbook from your mailbox first.", "请先用自己的邮箱分别发送询价表。")
    ],
    collect: [
      t("Collect quotes", "回收报价"),
      portal
        ? t("Waiting for supplier replies.", `再收到 ${2 - count} 家的回传表即可比价。`)
        : t(`Upload Excel replies from ${2 - count} more supplier(s).`, `再上传 ${2 - count} 家的回传表即可比价。`)
    ],
    compare: [t("Compare quotes", "前往比价"), t("Check totals, lead times and risks.", "核对各家总价、交期与风险。")],
    correct: [
      t("Review replies", "复核报价"),
      t("Check currency, quantities and materials before choosing.", "请先核对币种、起订量、明细和材质。")
    ],
    choose: [
      t("Choose a supplier", "选定供应商"),
      t("Compare the offers and choose a supplier.", "比价已完成，请选择合适的供应商。")
    ],
    order: [
      t("Review order", "核对订单"),
      t("Check the supplier and total before confirming.", "请核对中选供应商、总价和交期。")
    ],
    production: [
      t("Track production", "进入生产进度"),
      t("Follow the production schedule and delivery date.", "跟进工厂排期与交付时间。")
    ]
  };
  const [action, hint] = actions[task];
  const phases = [
    [
      "prepare",
      portal ? t("Invite suppliers", "选择与发布") : t("Send inquiry", "选择与发送"),
      portal
        ? t(`${sent} invited`, `已邀请 ${sent} 家`)
        : sent
          ? t(`${sent} sent`, `已发 ${sent} 家`)
          : t("Not sent", "未发送"),
      sent > 0
    ],
    ["collect", t("Collect quotes", "回收报价"), t(`${count} received`, `已收 ${count} 家`), count >= 2],
    [
      "decide",
      t("Compare & confirm", "比价确认"),
      selected ? t("Confirmed", "已确认") : comparison ? t("Compared", "已比价") : t("Pending", "待比价"),
      !!selected
    ]
  ];
  return (
    <>
      <section className="buy-guide">
        <div className="buy-identity">
          <div className="buy-meta">
            {name}
            {batches.length > 1 ? (
              <select
                aria-label={t("Current inquiry", "当前询价单")}
                value={batch.id}
                onChange={(e) => onBatch(e.target.value)}
                disabled={loading}
              >
                {batches.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.rfq_code || row.title} · {new Date(row.created_at).toLocaleDateString()}
                  </option>
                ))}
              </select>
            ) : (
              batch && <span>{batch.rfq_code}</span>
            )}
            <button
              type="button"
              className="buy-icon"
              aria-label={t("Refresh", "刷新")}
              title={t("Refresh", "刷新")}
              disabled={loading}
              onClick={refresh}
            >
              <RefreshCw size={16} />
            </button>
          </div>
          <h2>{t("Supplier RFQ & Best Quote", "供应商报价与最优报价")}</h2>
          <p>
            {batch
              ? t(`${items.length} items · ${quantity} pieces`, `${items.length} 项明细 · ${quantity} 件`)
              : t("No inquiry yet", "尚未建立询价单")}
          </p>
        </div>
        <div className="buy-next">
          <strong>{t("Next step", "下一步")}</strong>
          <span aria-live="polite">{hint}</span>
          <button type="button" className="buy-primary" onClick={onNext} disabled={loading}>
            {action}
            {["production", "intake"].includes(task) ? <ArrowRight size={17} /> : <ArrowDown size={17} />}
          </button>
        </div>
      </section>
      <div role="tablist" aria-label={t("Sourcing steps", "采购步骤")} className="buy-tabs">
        {phases.map(([id, title, status, done], index) => (
          <button
            ref={(el) => {
              tabs.current[index] = el;
            }}
            key={id}
            type="button"
            role="tab"
            id={`workflow-sourcing-tab-${id}`}
            aria-controls={`workflow-sourcing-${id}`}
            aria-selected={view === id}
            tabIndex={view === id ? 0 : -1}
            onClick={() => onView(id)}
            onKeyDown={(event) => {
              const next = { ArrowLeft: (index + 2) % 3, ArrowRight: (index + 1) % 3, Home: 0, End: 2 }[event.key];
              if (next === undefined) return;
              event.preventDefault();
              onView(phases[next][0]);
              tabs.current[next]?.focus();
            }}
          >
            <i>{done ? <Check size={16} aria-label={t("Complete", "已完成")} /> : index + 1}</i>
            <strong>{title}</strong>
            <small>{status}</small>
          </button>
        ))}
      </div>
    </>
  );
}
