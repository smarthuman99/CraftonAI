import { buildPaymentSchedule, normalizeItem } from "./intakeProcessor.mjs";

const clean = (value) =>
  String(value ?? "")
    .trim()
    .replace(/\s+/g, " ");
const norm = (value) => clean(value).toLowerCase().replace(/\s/g, "").replace(/×/g, "x");
const header = /\bREF\s+ITEM\s+ROOM\s+DIMENSIONS\s+MATERIALS\s+QTY\b/i;
const field = (label) => label.split("").join("[ \\t]*");
const labels = ["THEPIECE", "REFERENCE", "BRAND", "MATERIALS", "DIMENSIONS", "QUANTITY", "ROOM"];
const labelPattern = new RegExp("^(?:" + labels.map(field).join("|") + ")(?=\\s|$)", "gim");

function detail({ id, text }) {
  const fields = [...text.matchAll(labelPattern)];
  if (fields.length !== labels.length || fields.some(([v], i) => norm(v) !== labels[i].toLowerCase())) return;
  const [piece, ref, brand, material, dimensions, quantityText, room] = fields.map((m, i) =>
    text.slice(m.index + m[0].length, fields[i + 1]?.index).trim()
  );
  const [name, ...description] = piece.split("\n");
  const quantity = clean(quantityText).match(
    /^([1-9]\d{0,5})(?:\s+(sets?|clusters?|pairs?|pcs|pieces?)(?: of [1-9]\d*)?)?$/i
  );
  if (!quantity || !/^[a-z0-9][\w./-]{0,63}$/i.test(ref) || ![name, brand, room, dimensions, material].every(clean))
    return;
  return {
    page: id,
    ref,
    brand,
    name,
    room: clean(room),
    quantity: Number(quantity[1]),
    quantityText: clean(quantityText),
    unit: quantity[2] || "pcs",
    material: clean(material),
    dimensions: clean(dimensions),
    description: clean(description.join(" ")),
    quantityQuote: clean(text.slice(fields[5].index, fields[6].index))
  };
}

// Only use the native manifest if two independent representations of every line
// and the declared order totals agree. Ignore printed page numbers and row order.
export function readPdfSchedule(units) {
  const schedules = units.filter((u) => header.test(u.text));
  if (!schedules.length) return null;
  const details = units.map(detail).filter(Boolean);
  if (!details.length) return null;
  const issues = [];
  const declarations = units.flatMap(({ text }) => [
    ...text.matchAll(/\b(\d+)\s+items?\s*\(\s*(\d+)\s+pieces?\s*\)/gi),
    ...text.matchAll(/\bITEMS\s+PIECES[ \t]*\n[^\n]*?\s(\d+)\s+(\d+)[ \t]*$/gim)
  ]);
  const other = units.filter((u) => !schedules.includes(u) && !details.some((d) => d.page === u.id));
  if (!declarations.length || other.some((u) => u.id !== 1 || !/\b\d+\s+items?\s*\(/i.test(u.text))) return null;
  const rows = new Map();
  const references = new Set(details.map((d) => norm(d.ref)));
  for (const page of schedules) {
    const body = page.text.split(header)[1];
    const starts = [...body.matchAll(/^([A-Za-z0-9][\w./-]*)[ \t]+[^\n]+/gm)].filter(
      (m) => references.has(norm(m[1])) || /^[a-z]+[-.]\d/i.test(m[1])
    );
    if (!starts.length || body.slice(0, starts[0].index).trim()) issues.push("unmapped_schedule_rows");
    for (const [i, m] of starts.entries()) {
      const key = norm(m[1]);
      if (rows.has(key)) issues.push("duplicate_schedule_reference");
      rows.set(key, { page: page.id, text: body.slice(m.index, starts[i + 1]?.index).trim() });
    }
  }
  const pieces = details.reduce((sum, r) => sum + r.quantity, 0);
  if (declarations.some(([, count, qty]) => Number(count) !== details.length || Number(qty) !== pieces))
    issues.push("declared_totals_mismatch");
  if (references.size !== details.length || rows.size !== details.length) issues.push("reference_count_mismatch");
  for (const d of details) {
    const row = rows.get(norm(d.ref));
    const expected = [d.ref, d.brand, d.name, d.room, d.dimensions, d.material, d.quantityText].join(" ");
    // End at the exact quantity column, allowing a wrapped 'set of N' and footer.
    const lines = row?.text.split("\n") || [];
    const footer = lines.findIndex((line, i) => i > 0 && /^(?:[A-Z]\s+){3,}|^•/.test(line));
    if (norm(lines.slice(0, footer < 0 ? lines.length : footer).join(" ")) !== norm(expected))
      issues.push("schedule_detail_mismatch:" + d.ref);
    else d.schedulePage = row.page;
  }
  return { details, pieces, issues: [...new Set(issues)], schedulePages: schedules.map((s) => s.id) };
}

function mergeRepeatedPages(result) {
  const types = new Map((result.document_analysis?.pages || []).map((p) => [p.source_page, p.page_type]));
  const groups = new Map();
  for (const item of result.items) {
    const key = norm(item.item_ref);
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  const merged = new Map(),
    excluded = new Set();
  for (const rows of groups.values()) {
    if (rows.length !== 2) continue;
    const summary = rows.find((i) => types.get(i.source_page) === "furniture_schedule");
    const detail = rows.find((i) => types.get(i.source_page) === "product_specification");
    if (
      !summary ||
      !detail ||
      !summary.quantity ||
      summary.quantity !== detail.quantity ||
      !["usage_location", "dimensions_text", "material_en", "item_type_en"].every(
        (k) => norm(summary[k]) === norm(detail[k])
      )
    )
      continue;
    excluded.add(summary);
    merged.set(detail, {
      ...detail,
      source_pages: [
        ...new Set([
          detail.source_page,
          summary.source_page,
          ...(detail.source_pages || []),
          ...(summary.source_pages || [])
        ])
      ],
      field_evidence: [...(detail.field_evidence || []), ...(summary.field_evidence || [])]
    });
  }
  if (!excluded.size) return result;
  const items = result.items.filter((i) => !excluded.has(i)).map((i) => merged.get(i) || i);
  return {
    ...result,
    items,
    payments: buildPaymentSchedule(items.reduce((n, i) => n + i.quantity * i.unit_price, 0)),
    quality_gate: { ...result.quality_gate, accepted_item_count: items.length },
    summary_cn: "已合并汇总表与单品页的重复记录，共 " + items.length + " 款，请核对数量。",
    summary_en: "Matched schedule and detail records for " + items.length + " items. Check quantities."
  };
}

export function reconcilePdfSchedule(result, manifest, units) {
  if (!manifest) return mergeRepeatedPages(result);
  const { details, pieces, issues, schedulePages } = manifest;
  const report = {
    status: issues.length ? "conflict" : "matched",
    lines: details.length,
    pieces,
    schedule_pages: schedulePages,
    issues
  };
  if (issues.length)
    return {
      ...result,
      pdf_reconciliation: report,
      questions: [
        ...(result.questions || []),
        "Crafton must check discrepancies between the schedule and detail pages."
      ]
    };
  const matched = new Set();
  const discrepancies = [];
  const items = details.map((d, i) => {
    const matches = result.items.filter((item) => norm(item.item_ref) === norm(d.ref));
    matches.forEach((m) => matched.add(m));
    if (matches.some((m) => m.quantity !== d.quantity)) discrepancies.push(d.ref);
    const ai = matches.find((m) => m.source_page === d.page) || matches[0];
    const notes = [d.description, d.brand, d.quantityText === String(d.quantity) ? "" : d.quantityText]
      .filter(Boolean)
      .join(" · ");
    const evidence = [
      ["product", d.name],
      ["quantity", String(d.quantity)],
      ["dimensions", d.dimensions],
      ["material", d.material]
    ].map(([field, value]) => ({
      field,
      value,
      quote: field === "quantity" ? d.quantityQuote : value,
      source_kind: "text",
      source_page: d.page,
      locator: d.ref
    }));
    return {
      ...normalizeItem(
        {
          ...ai,
          item_ref: d.ref,
          item_type_en: d.name,
          item_type_cn: ai?.item_type_cn || d.name,
          material_en: d.material,
          material_cn: ai?.material_cn || d.material,
          usage_location: d.room,
          dimensions_text: d.dimensions,
          quantity: d.quantity,
          source_page: d.page,
          source_pages: [d.page, d.schedulePage],
          page_type: "product_specification",
          image_ref: d.page,
          photo_page: ai?.photo_page === d.page ? d.page : 0,
          photo_bbox: ai?.photo_page === d.page ? ai.photo_bbox : null,
          evidence_text: [d.ref, d.name, d.quantityQuote].join(" · "),
          field_evidence: evidence,
          notes_en: notes,
          notes_cn: notes
        },
        i
      ),
      source_item_code: d.ref,
      quantity_text: d.quantityText,
      quantity_unit: d.unit,
      brand: d.brand
    };
  });
  const unmatched = result.items.length - matched.size;
  const questions = [...(result.questions || [])];
  if (unmatched || discrepancies.length)
    questions.push("Crafton must review differences between the visual extraction and the matched source schedule.");
  const pages = units.map(({ id }) => ({
    source_page: id,
    page_type: schedulePages.includes(id)
      ? "furniture_schedule"
      : details.some((d) => d.page === id)
        ? "product_specification"
        : "cover",
    contains_orderable_items: details.some((d) => d.page === id),
    classification_source: "source_text"
  }));
  return {
    ...result,
    items,
    questions,
    document_analysis: { ...result.document_analysis, pages },
    payments: buildPaymentSchedule(items.reduce((n, r) => n + r.quantity * r.unit_price, 0)),
    quality_gate: { ...result.quality_gate, accepted_item_count: items.length },
    pdf_reconciliation: { ...report, unmatched_visual_lines: unmatched, visual_quantity_differences: discrepancies },
    summary_cn: "汇总表与单品页已逐款核对，共 " + items.length + " 款、" + pieces + " 件。请复核待确认的规格。",
    summary_en:
      "Schedule and detail pages agree on " +
      items.length +
      " items (" +
      pieces +
      " pieces). Review outstanding specifications."
  };
}
