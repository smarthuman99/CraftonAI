export function latestQuotesForBatch(batch, quotes) {
  if (!batch) return [];
  const timestamp = (row) => Date.parse(row.updated_at || row.received_at || row.created_at) || 0;
  const latest = new Map();
  for (const row of quotes) {
    if (row.rfq_batch_id !== batch.id) continue;
    const key = row.supplier_id || row.supplier_name || row.id;
    if (!latest.has(key) || timestamp(row) > timestamp(latest.get(key))) latest.set(key, row);
  }
  return [...latest.values()];
}

export function currentComparison(batch, quotes, files) {
  if (!batch || quotes.length < 2) return null;
  const file = files.find(
    (row) => row.file_group === "quote_analysis" && row.payload?.analysis?.rfqBatchId === batch.id
  );
  const result = file?.payload?.analysis;
  if (!file?.sha256 || result.quotes?.length !== quotes.length) return null;
  return quotes.every(
    (row) =>
      row.payload?.ai_analysis?.analysisHash === file.sha256 &&
      result.quotes.some(
        (item) =>
          item.id === row.id &&
          item.supplierId === row.supplier_id &&
          item.currency === row.currency &&
          Math.round(Number(row.total_amount) * 100) === Math.round(Number(item.normalizedTotal) * 100)
      )
  )
    ? result
    : null;
}

export function canAward(quote, comparison, batch) {
  if (!quote || !batch) return false;
  const row = comparison?.quotes.find((item) => item.id === quote.id);
  return Boolean(
    row &&
    comparison.recommendation?.quoteId &&
    quote.supplier_id &&
    batch.supplier_ids?.includes(quote.supplier_id) &&
    quote.rfq_batch_id === batch.id &&
    row.commerciallyExecutable === true &&
    row.normalizedTotal > 0 &&
    row.currency &&
    row.currency === batch.currency &&
    quote.currency === row.currency &&
    row.supplierId === quote.supplier_id &&
    comparison.quotes.every((item) => item.currency === row.currency)
  );
}

export function sourcingTask({ batch, selected, sent, count, comparison, pending, candidate, manualReady, canSelect }) {
  if (selected) return "production";
  if (!batch) return "intake";
  if (pending) return manualReady ? "manual" : "send";
  if (count >= 2) {
    if (!comparison) return "compare";
    if (!canSelect) return "correct";
    return candidate ? "order" : "choose";
  }
  if (sent === 1 || (count === 1 && sent === 0)) return "invite";
  return sent || count ? "collect" : "invite";
}

export function isOtherVersion(batch, metadata) {
  return Boolean(
    batch?.payload?.version &&
    metadata?.document_version &&
    Number(batch.payload.version) !== Number(metadata.document_version)
  );
}
