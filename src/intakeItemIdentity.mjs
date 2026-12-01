const usableRef = (value) => {
  if (typeof value !== "string" && typeof value !== "number") return "";
  const ref = String(value).trim();
  return /^(?:[-–—]|(?:draft|review)-item-\d+|to confirm|tbc|pending|unknown|n\/?a|待[确確][认認])$/i.test(ref)
    ? ""
    : ref;
};

export function customerItemRef(item = {}) {
  if (Object.hasOwn(item, "customerModel")) return usableRef(item.customerModel);
  const printed = usableRef(item.source_item_code);
  if (printed) return printed;
  const cells = Array.isArray(item.source_fields) ? item.source_fields : [];
  const codes = [
    ...new Set(
      cells
        .filter((cell) => cell?.role === "code")
        .map((cell) => usableRef(cell.value))
        .filter(Boolean)
    )
  ];
  if (codes.length) return codes.length === 1 ? codes[0] : "";
  return usableRef(item.item_ref) || usableRef(item.itemRef);
}

export function intakeFurnitureName(item, index, lang) {
  const cn = item.item_type_cn || item.typeCn;
  const en = item.item_type_en || item.typeEn;
  return (
    (lang === "Cn" ? [cn, en] : [en, cn]).find(
      (name) => usableRef(name) && !/^(?:Customer bespoke item|Submitted Bespoke Item)$/i.test(name)
    ) || `${lang === "Cn" ? "家具" : "Furniture item"} ${index + 1}`
  );
}

// Old questions may have only the printed code in the question text. Match complete model
// numbers (DH08 and DH-08), never just an overlapping prefix or a standalone measurement.
export function mentionsCustomerRef(question, ref) {
  if (!ref || !/^[a-z0-9]+(?:[\s_-]+[a-z0-9]+)*$/i.test(ref) || !/[a-z]/i.test(ref) || !/\d/.test(ref)) return false;
  const parts = ref.match(/[a-z]+|\d+/gi);
  return new RegExp(`(?:^|[^a-z0-9_‐‑–-])${parts.join("[\\s_‐‑–-]*")}(?![a-z0-9]|[-_‐‑–][a-z0-9])`, "i").test(question);
}

export function questionItemIndex(row, items) {
  if (row.scope === "project") return -1;
  const index = row.item_index;
  const id = String(row.item_id || "").trim();
  if (id) {
    const matches = items.flatMap((item, i) => ([item.id, customerItemRef(item), item.sku].includes(id) ? [i] : []));
    if (matches.includes(index)) return index;
    return matches.length === 1 ? matches[0] : -1;
  }
  if (Number.isInteger(index)) return items[index] ? index : -1;
  const matches = items.flatMap((item, i) =>
    mentionsCustomerRef(row.question || "", customerItemRef(item)) ? [i] : []
  );
  return matches.length === 1 ? matches[0] : -1;
}
