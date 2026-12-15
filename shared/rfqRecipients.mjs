// A downloaded workbook is not evidence that it has been emailed.
export function sentSupplierIds(batch) {
  const receipt = batch?.payload?.dispatch;
  if (Array.isArray(receipt?.recipients)) {
    return [
      ...new Set(
        receipt.recipients
          .filter((row) => !row.status || row.status === "sent")
          .map((row) => row.supplierId)
          .filter(Boolean)
      )
    ];
  }
  return batch?.status === "sent" || batch?.sent_at ? batch.supplier_ids || [] : [];
}

export function supplierEmail(supplier) {
  return (supplier.email || supplier.contact_email || "").trim();
}

export function canInvite(supplier) {
  return (
    supplier.is_active !== false &&
    !["inactive", "blocked", "suspended", "archived", "pending", "unverified"].includes(
      String(supplier.status || "")
        .trim()
        .toLowerCase()
    ) &&
    supplier.verified !== false &&
    supplier.is_verified !== false &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(supplierEmail(supplier))
  );
}
