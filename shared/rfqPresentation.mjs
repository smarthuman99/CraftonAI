import { isUnconfirmed } from "./rfqValidation.mjs";

export function distinctLines(...values) {
  return [...new Set(values.map((value) => String(value ?? "").trim()).filter(Boolean))].join("\n");
}

export function quantitySummary(items) {
  const totals = new Map();
  for (const item of items) {
    const unit = item.unit || "pcs";
    const quantity = Number(item.quantity);
    if (!Number.isFinite(quantity) || quantity <= 0)
      return `${items.length} 款 / ${items.length} lines    Qty pending / 数量待确认`;
    totals.set(unit, (totals.get(unit) || 0) + quantity);
  }
  const quantities = Array.from(totals, ([unit, qty]) => [qty, unit]);
  const cn = quantities.map(([qty, unit]) => `${qty} ${{ pcs: "件", sets: "套" }[unit] || unit}`).join(" + ");
  const en = quantities.map(([qty, unit]) => `${qty} ${unit}`).join(" + ");
  return `${items.length} 款 · ${cn}    /    ${items.length} ${items.length === 1 ? "line" : "lines"} · ${en}`;
}

export function quotationDue(value) {
  if (!value) return "To confirm / 待确认";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "To confirm / 待确认";
  return new Intl.DateTimeFormat("sv-SE", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "shortOffset"
  }).format(date);
}

export function commercialField(row) {
  if (/^(Quotation currency|报价币种)$/i.test(row.labelEn || row.labelCn)) return "currency";
  if (/^(Quotation due|报价截止)$/i.test(row.labelEn || row.labelCn)) return "dueAt";
  return "";
}

// The approved form owns price currency and the return deadline. Both appear in the file header.
export function commercialTerms(document) {
  return (document.commercialRequirements || [])
    .filter((row) => !commercialField(row))
    .map((row) =>
      row.labelEn === "Target delivery" || row.labelCn === "目标交货期"
        ? { ...row, labelEn: "Preferred arrival", labelCn: "客户期望到货日期" }
        : row
    );
}

export function itemSpecifications(item) {
  const extra = [
    !isUnconfirmed(item.fabricCode) && ["Fabric / 面料编号", item.fabricCode],
    !isUnconfirmed(item.usage) && ["Location / 使用位置", item.usage]
  ].filter(Boolean);
  return [
    ["Dimensions / 尺寸", item.dimensions],
    ["Tolerance / 公差", item.tolerance],
    ["Material / 材质", distinctLines(item.materialEn, item.materialCn)],
    ...extra,
    ["Finish & colour / 饰面与颜色", item.finishColor],
    ["Hardware / 五金", item.hardware],
    ["Compliance / 合规要求", item.compliance],
    ...(item.supplierNotes ? [["Notes / 报价说明", item.supplierNotes]] : [])
  ];
}
