// Only fields needed to quote and build the order may cross the portal boundary.
export function externalText(value, privateNames = []) {
  let s = String(value ?? "").normalize("NFKC");
  for (const name of privateNames.filter((n) => typeof n === "string" && n.trim().length > 1)) {
    s = s.replace(
      new RegExp(
        name
          .trim()
          .normalize("NFKC")
          .replace(/[.*+?^$(){}|[\]\\]/g, "\\$&"),
        "gi"
      ),
      "—"
    );
  }
  return s.replace(/(?:https?:\/\/|www\.)\S+|[\w.+-]+@[\w.-]+|(?:the\s*)?crafton(?:\.[a-z]+)*|\bcho\b/gi, "—").trim();
}

export function partnerDocument(document, project = {}) {
  const strip = [
    document.project?.clientName,
    document.project?.projectName,
    project.clientName,
    project.clientCompany,
    project.projectName,
    project.orderId
  ];
  const clean = (v) => externalText(v, strip);
  const keys = [
    "nameCn",
    "nameEn",
    "unit",
    "dimensions",
    "tolerance",
    "materialEn",
    "materialCn",
    "fabricCodeEn",
    "fabricCode",
    "finishColorEn",
    "finishColor",
    "hardwareEn",
    "hardware",
    "complianceEn",
    "compliance",
    "supplierNotesEn",
    "supplierNotes"
  ];
  return {
    items: (document.items || []).map((item, i) => ({
      ...Object.fromEntries(keys.map((key) => [key, clean(item[key])])),
      itemNo: clean(item.itemNo) || String(i + 1),
      quantity: Number(item.quantity ?? item.qty ?? 0)
    })),
    commercialRequirements: (document.commercialRequirements || [])
      .filter(
        (row) =>
          !/client|customer|project|contact|address|destination|客户|地址|项目|联系人|收件|邮箱|电话|公司|buyer|target.?price|目标价/i.test(
            [row.key, row.labelCn, row.labelEn].join(" ")
          )
      )
      .map((row) => ({
        labelCn: clean(row.labelCn),
        labelEn: clean(row.labelEn),
        value: clean(row.value),
        valueEn: clean(row.valueEn)
      })),
    supplierResponseFields: (document.supplierResponseFields || []).map((row) => ({
      key: clean(row.key),
      labelCn: clean(row.labelCn),
      labelEn: clean(row.labelEn)
    }))
  };
}

export const isPortalInvite = (batch, id) =>
  batch?.status === "sent" &&
  batch.supplier_ids?.includes(id) &&
  batch.payload?.dispatch?.recipients?.some(
    (r) =>
      r.supplierId === id &&
      r.method === "portal" &&
      r.status === "sent" &&
      r.workbookId &&
      Number(r.version) === Number(batch.payload.version)
  );

export function portalAccountEligible(s) {
  return Boolean(
    s?.name?.trim() &&
    s.is_active !== false &&
    (!s.status || s.status === "active") &&
    s.verified !== false &&
    s.is_verified !== false
  );
}
