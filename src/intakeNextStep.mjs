// Recommend one action without making a decision on the administrator's behalf.
export function intakeNextStep({
  changes,
  held,
  questionStage,
  approved,
  rfqReady,
  hasItems,
  checkEmptySource,
  missing,
  bomReady
}) {
  if (changes) return "changes";
  if (rfqReady) return "sourcing";
  if (held) return "rows";
  if (approved) return hasItems ? "rfq" : "source";
  if (!hasItems && checkEmptySource && questionStage === "ask") return "source";
  if (["review", "ask", "waiting", "processing"].includes(questionStage)) return questionStage;
  if (!hasItems) return "source";
  if (missing) return "ask";
  if (bomReady) return "approval";
  return questionStage === "internal" ? "checkBom" : "bom";
}

// Use the same specification fields when saving a BOM and recognizing it on the next visit.
export const intakeBomSpec = (item) => ({
  item_type_cn: item.typeCn || item.typeEn || "Custom item",
  item_type_en: item.typeEn || item.typeCn || "Custom item",
  quantity: Number(item.qty || 0),
  material_cn: item.materialCn || item.materialEn || "",
  material_en: item.materialEn || item.materialCn || "",
  original_unit_price: Number(item.originalUnitPrice || item.unitPrice || 0),
  unit_price: Number(item.unitPrice || item.originalUnitPrice || 0),
  notes_cn: [item.notesCn, item.dimensionsText, item.finish, item.color, item.fireStandard].filter(Boolean).join(" / "),
  notes_en: [item.notesEn, item.dimensionsText, item.finish, item.color, item.fireStandard].filter(Boolean).join(" / ")
});

const specKeys = Object.keys(intakeBomSpec({}));
export const bomSpecColumns = specKeys.join(",");
export const bomSignature = (rows) =>
  JSON.stringify(rows.map((row) => JSON.stringify(specKeys.map((key) => row[key] ?? null))).sort());
