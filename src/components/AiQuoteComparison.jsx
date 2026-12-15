import React, { useEffect, useRef, useState } from "react";
import { canAward } from "./sourcingWorkflow.mjs";
import { callWorkflowAi, sha256Payload } from "./workflowAiClient";

const money = (value, currency = "USD") =>
  new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: 2 }).format(Number(value || 0));

const displayedRisks = (quote, zh) => {
  if (zh && quote.risksCn?.length) return quote.risksCn;
  if (!zh && quote.risksEn?.length) return quote.risksEn;
  return quote.risks || [];
};

const displayedAdvantages = (quote, zh) => (zh ? quote.advantagesCn || [] : quote.advantagesEn || []);

export default function AiQuoteComparison({
  lang,
  project,
  supabaseClient,
  batch,
  batchQuotes,
  projectFiles,
  autoAnalyzeToken,
  onChanged,
  result,
  candidateId,
  onCandidate,
  onConfirm,
  onCollect,
  selected,
  locked,
  onBusy
}) {
  const zh = lang === "Cn";
  const t = (en, cn) => (zh ? cn : en);
  const batchId = batch.id;
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const lastAutoAnalyzeRef = useRef("");
  const minimumQuoteCount = 2;
  const minimumMissingCount = Math.max(0, minimumQuoteCount - batchQuotes.length);

  useEffect(() => {
    if (result || selected || locked) return;
    if (
      !autoAnalyzeToken ||
      lastAutoAnalyzeRef.current === autoAnalyzeToken ||
      !autoAnalyzeToken.startsWith(`${batchId}:`) ||
      batchQuotes.length < minimumQuoteCount ||
      busy
    ) {
      return;
    }
    lastAutoAnalyzeRef.current = autoAnalyzeToken;
    analyze();
  }, [autoAnalyzeToken, batchId, batchQuotes.length, locked, result, selected, busy]);

  async function analyze() {
    if (!batchId) return setMessage(t("Select an RFQ first.", "请先选择一份询价单。"));
    if (batchQuotes.length < minimumQuoteCount) {
      return setMessage(
        t(
          `Record ${minimumMissingCount} more supplier quotation(s) before comparison.`,
          `还需要录入 ${minimumMissingCount} 份供应商报价，才能进行比价。`
        )
      );
    }
    setBusy(true);
    onBusy(true);
    setMessage("");
    try {
      const next = await callWorkflowAi(supabaseClient, {
        action: "analyze_quotes",
        projectId: project.id,
        rfqBatchId: batchId
      });
      if (
        next.quotes.length !== batchQuotes.length ||
        !next.quotes.every((row) => batchQuotes.some((quote) => quote.id === row.id))
      ) {
        throw new Error(t("Quotes changed. Refresh before comparing.", "报价已有变动，请刷新后再比价。"));
      }
      const hash = await sha256Payload(next);
      const generatedAt = next.generation?.generatedAt || new Date().toISOString();
      const version =
        Math.max(
          0,
          ...projectFiles
            .filter((file) => file.file_group === "quote_analysis" && file.payload?.analysis?.rfqBatchId === batchId)
            .map((file) => Number(file.payload?.version || 0))
        ) + 1;
      const safeTimestamp = generatedAt.replace(/[:.]/g, "-");
      const { error: fileError } = await supabaseClient.from("project_files").insert({
        project_id: project.id,
        stage_id: "S07",
        file_group: "quote_analysis",
        file_name: `${next.rfqCode || "RFQ"}-quote-analysis-v${version}-${safeTimestamp}.json`,
        sha256: hash,
        audit_hash: hash,
        payload: {
          analysis: next,
          version,
          source_quote_ids: batchQuotes.map((quote) => quote.id),
          source_supplier_ids: batchQuotes.map((quote) => quote.supplier_id).filter(Boolean)
        }
      });
      if (fileError) throw fileError;

      const recommendedId = next.recommendation?.quoteId;
      const updates = next.quotes.map((row) => {
        const source = batchQuotes.find((quote) => quote.id === row.id);
        return supabaseClient
          .from("supplier_quotes")
          .update({
            ai_verdict: row.id === recommendedId ? "recommended_best_weighted_value" : `rank_${row.rank}`,
            recommendation: row.id === recommendedId ? next.recommendation?.reasonCn : row.aiSummaryCn || "",
            payload: {
              ...(source?.payload || {}),
              ai_analysis: {
                analysisHash: hash,
                generatedAt,
                promptVersion: next.generation?.promptVersion,
                method: next.generation?.method,
                rank: row.rank,
                totalScore: row.totalScore,
                scoreBreakdown: row.scoreBreakdown,
                priceDeltaPercent: row.priceDeltaPercent,
                lineItemCoverage: row.lineItemCoverage,
                risks: row.risks,
                recommended: row.id === recommendedId
              }
            }
          })
          .eq("id", row.id)
          .eq("updated_at", source.updated_at)
          .select("id")
          .single();
      });
      const updateResults = await Promise.all(updates);
      const updateError = updateResults.find((entry) => entry.error)?.error;
      if (updateError) throw updateError;
      const { error: eventError } = await supabaseClient.from("workflow_events").insert({
        project_id: project.id,
        stage_id: "S07",
        event_type: "ai_quote_analysis_generated",
        actor: "Crafton",
        message_cn: `已比较 ${next.quotes.length} 份报价，综合最优建议为 ${next.recommendation?.supplierName || "暂不推荐"}。`,
        message_en: `Compared ${next.quotes.length} quotations; the best overall value is ${next.recommendation?.supplierName || "not yet recommendable"}.`,
        payload: {
          analysis_hash: hash,
          analysis_version: version,
          rfq_batch_id: batchId,
          recommended_quote_id: recommendedId || null
        }
      });
      if (eventError) throw eventError;
      await onChanged?.();
    } catch (error) {
      setMessage(error.message || String(error));
      await onChanged?.();
    } finally {
      setBusy(false);
      onBusy(false);
    }
  }

  const warnings = zh ? result?.warningsCn || result?.warnings || [] : result?.warnings || [];
  const candidate = batchQuotes.find((row) => row.id === candidateId);
  const choice = candidate && canAward(candidate, result, batch) && result.quotes.find((q) => q.id === candidate.id);
  const reason = zh ? result?.recommendation?.reasonCn : result?.recommendation?.reasonEn;
  if (selected)
    return (
      <div className="buy-confirmed" role="status">
        <strong>
          {selected.supplier_name} · {money(selected.total_amount, selected.currency)} {selected.currency}
        </strong>
        <span>
          {t("Lead time", "交期")} {selected.lead_time_days || "—"} {t("days", "天")}
          {selected.payment_terms && (
            <>
              {" "}
              · {t("Payment", "付款条件")} {selected.payment_terms}
            </>
          )}
        </span>
        {result?.quotes?.length > 0 && (
          <details>
            <summary>{t("View original comparison", "查看当时的比价结果")}</summary>
            {result.quotes.map((row) => (
              <p key={row.id}>
                {row.supplierName} · {money(row.normalizedTotal, row.currency)} {row.currency} ·{" "}
                {row.leadTimeDays || "—"} {t("days", "天")} · {row.totalScore} / 100
                {row.id === selected.id && t(" · Selected", " · 中选")}
              </p>
            ))}
          </details>
        )}
      </div>
    );
  if (minimumMissingCount)
    return (
      <div className="buy-inline">
        <span>{t("At least two suppliers must reply before comparison.", "至少需要两家供应商的报价才能比价。")}</span>
        <button type="button" className="buy-secondary" onClick={onCollect}>
          {t("Collect quotes", "前往回收报价")}
        </button>
      </div>
    );
  return (
    <div className="buy-compare">
      {message && (
        <div role="alert" className="admin-ops-notice error">
          {message}
        </div>
      )}
      {!result ? (
        <div className="buy-inline" id="buy-compare" tabIndex={-1}>
          <span>{t("Compare the latest quote from each supplier.", "每家只比较最新一份报价，修订后需重新比价。")}</span>
          <button type="button" className="buy-primary" disabled={locked || busy} onClick={analyze}>
            {busy ? t("Comparing…", "正在比价…") : t("Compare now", "开始比价")}
          </button>
        </div>
      ) : (
        <>
          {warnings.map((warning) => (
            <p className="buy-note" key={warning}>
              {warning}
            </p>
          ))}
          {(!result.recommendation || !batchQuotes.some((q) => canAward(q, result, batch))) && (
            <div className="buy-inline">
              <span>
                {t(
                  "Check the RFQ currency and commercial terms before confirming.",
                  "暂无可选报价，请检查询价币种、数量、材质和起订量。"
                )}
              </span>
              <button type="button" className="buy-secondary" onClick={onCollect}>
                {t("Review replies", "复核报价")}
              </button>
            </div>
          )}
          <div
            id="buy-choose"
            className="buy-offers"
            tabIndex={-1}
            role="group"
            aria-label={t("Choose supplier", "选择中选供应商")}
          >
            {result.quotes.map((row) => {
              const source = batchQuotes.find((q) => q.id === row.id);
              const eligible = canAward(source, result, batch);
              const risks = displayedRisks(row, zh);
              const score = row.scoreBreakdown;
              const recommended = row.id === result.recommendation?.quoteId;
              return (
                <div className="buy-offer" key={row.id}>
                  <label>
                    <input
                      type="radio"
                      name="sourcing-offer"
                      disabled={!eligible || locked}
                      checked={candidateId === row.id}
                      onChange={() => onCandidate(row.id)}
                    />
                    <span>
                      <strong>{row.supplierName}</strong>
                      <small>
                        {!eligible
                          ? t("Review required", "需复核")
                          : recommended
                            ? t("Recommended", "综合推荐")
                            : row.quoteCode}
                      </small>
                    </span>
                    <span>
                      <small>{t("Total", "报价总额")}</small>
                      <strong>
                        {money(row.normalizedTotal, row.currency)} {row.currency}
                      </strong>
                    </span>
                    <span>
                      <small>{t("Lead time", "交期")}</small>
                      {row.leadTimeDays
                        ? t(`${row.leadTimeDays} days`, `${row.leadTimeDays} 天`)
                        : t("Unknown", "未提供")}
                    </span>
                    <span>
                      <small>{t("Score", "综合评分")}</small>
                      {row.totalScore} / 100
                    </span>
                  </label>
                  <details>
                    <summary>
                      {t("Terms and scoring", "商务条款与评分依据")} ·{" "}
                      {t(`${risks.length} risks`, `${risks.length} 条风险`)}
                    </summary>
                    {recommended && reason && <p>{reason}</p>}
                    <p>
                      {t("Minimum order", "起订量")} {row.moq || "—"} · {t("Priced items", "明细覆盖率")}{" "}
                      {row.lineItemCoverage}% · {t("Payment", "付款条件")} {row.paymentTerms || "—"}
                    </p>
                    {score && (
                      <p>
                        {t("Price", "价格")} {score.price} · {t("Lead time", "交期")} {score.leadTime} ·{" "}
                        {t("Quality", "质量")} {score.quality} · {t("Reliability", "可靠性")} {score.reliability} ·{" "}
                        {t("Terms", "商务")} {score.commercialCompleteness} · {t("Material", "材质")}{" "}
                        {score.materialCompliance}
                      </p>
                    )}
                    <p>{zh ? row.aiSummaryCn : row.aiSummaryEn}</p>
                    {displayedAdvantages(row, zh).map((line) => (
                      <p key={line}>{line}</p>
                    ))}
                    {risks.map((line) => (
                      <p key={line}>{line}</p>
                    ))}
                  </details>
                </div>
              );
            })}
          </div>
          {choice && (
            <div className="buy-order" id="buy-order" tabIndex={-1}>
              <strong>
                {t("Confirm order", "确认订单")} · {choice.supplierName}
              </strong>
              <p>
                {batch.rfq_code} · {money(choice.normalizedTotal, choice.currency)} {choice.currency} ·{" "}
                {t("Lead time", "交期")} {choice.leadTimeDays || "—"} {t("days", "天")}
              </p>
              {displayedRisks(choice, zh).map((risk) => (
                <p key={risk}>{risk}</p>
              ))}
              <p>
                {t(
                  "This records your choice and moves the order into production. No purchase order will be emailed.",
                  "确认后将记录中选供应商并转入生产进度。系统不会向工厂发送采购订单。"
                )}
              </p>
              <button
                className="buy-primary"
                type="button"
                disabled={locked || busy}
                onClick={() => onConfirm(candidate)}
              >
                {t("Confirm and move to production", "确认订单并转入生产")}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
