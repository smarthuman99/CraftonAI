export const usableRef = (value) => {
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
