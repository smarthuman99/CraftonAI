import { createHash, randomUUID } from "node:crypto";
import { inflateRawSync } from "node:zlib";
import ExcelJS from "exceljs";
import sharp from "sharp";
import { parseSupplierRfqWorkbook } from "../../shared/rfqWorkbook.js";
import { externalText, partnerDocument } from "../../shared/partnerSpec.mjs";

export const xlsxType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
export const reject = (message, statusCode = 400) => {
  throw Object.assign(new Error(message), { statusCode, publicMessage: message });
};
export async function result(request) {
  const { data, error } = await request;
  if (error) throw error;
  return data;
}

export async function archivePartnerSheet(db, batch, workbookId) {
  const row = await result(
    db
      .from("project_files")
      .select("*")
      .eq("project_id", batch.project_id)
      .eq("id", workbookId)
      .eq("file_group", "rfq_partner")
      .maybeSingle()
  );
  if (
    !row ||
    row.payload?.rfq_batch_id !== batch.id ||
    Number(row.payload?.document_version) !== Number(batch.payload.version) ||
    !row.file_path?.includes("/rfq-exports/" + batch.project_id + "/")
  )
    reject("询价文件已更新，请重新发布。", 409);
  const blob = await result(db.storage.from("intake-files").download(row.file_path));
  if (blob.size > 14 * 1024 * 1024) reject("询价文件过大，请先压缩参考照片。");
  const bytes = Buffer.from(await blob.arrayBuffer());
  if (digest(bytes) !== row.sha256) reject("文件校验失败。");
  return bytes;
}

// Bound the real expanded size before passing an untrusted upload to the XML parser.
export function inspectXlsx(bytes, { outbound = false } = {}) {
  const bad = () => reject("请上传本订单下载的有效 .xlsx 原表，勿添加外部链接、宏或附件。");
  if (!bytes.length || bytes.length > 15 * 1024 * 1024) bad();
  const end = bytes.lastIndexOf(Buffer.from([80, 75, 5, 6]));
  if (end < 0 || end + 22 > bytes.length) bad();
  const entries = bytes.readUInt16LE(end + 10);
  let start = bytes.readUInt32LE(end + 16),
    budget = 60 * 1024 * 1024;
  const paths = new Set();
  if (!entries || entries > 700) bad();
  for (let i = 0; i < entries; i++) {
    if (start + 46 > end || bytes.readUInt32LE(start) !== 0x02014b50) bad();
    const method = bytes.readUInt16LE(start + 10),
      size = bytes.readUInt32LE(start + 20),
      len = bytes.readUInt16LE(start + 28),
      offset = bytes.readUInt32LE(start + 42);
    const name = bytes.toString("utf8", start + 46, start + 46 + len);
    if (
      paths.has(name) ||
      /(\.\.|\\|^\/|vbaProject|externalLinks|embeddings|\.bin$|activex|\.exe$)/i.test(name) ||
      ![0, 8].includes(method) ||
      offset + 30 > end ||
      bytes.readUInt32LE(offset) !== 0x04034b50 ||
      bytes.readUInt16LE(offset + 6) & 1
    )
      bad();
    paths.add(name);
    const from = offset + 30 + bytes.readUInt16LE(offset + 26) + bytes.readUInt16LE(offset + 28);
    if (from + size > end || budget <= 0) bad();
    const packed = bytes.subarray(from, from + size);
    let data;
    try {
      data = method === 0 ? packed : inflateRawSync(packed, { maxOutputLength: Math.min(budget, 16 * 1024 * 1024) });
    } catch {
      bad();
    }
    budget -= data.length;
    if (budget < 0 || data.length !== bytes.readUInt32LE(start + 24)) bad();
    if (/\.(xml|rels)$/i.test(name)) {
      const xml = data.toString("utf8");
      if (
        /<!DOCTYPE|<!ENTITY|TargetMode\s*=\s*["']external|macroEnabled|<[^ >]*oleObject|<[^ >]*hyperlink\b/i.test(xml)
      )
        bad();
      if (outbound && /crafton/i.test(xml)) reject("询价表仍含平台标识，请检查明细及附件。");
    }
    start += 46 + len + bytes.readUInt16LE(start + 30) + bytes.readUInt16LE(start + 32);
  }
  if (!paths.has("xl/workbook.xml") || start !== end) bad();
}

export async function personalize(bytes, batch, supplier, workbookId) {
  inspectXlsx(bytes, { outbound: true });
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(bytes);
  const meta = book.getWorksheet("_Return"),
    sheet = book.getWorksheet("RFQ");
  if (
    !meta ||
    !sheet ||
    meta.getCell("B3").text !== batch.id ||
    Number(meta.getCell("B6").value) !== Number(batch.payload.version)
  )
    reject("模板版本不符。");
  sheet.getCell("B6").value = externalText(supplier.name);
  meta.addRow(["recipient", digest(Buffer.from([supplier.id, batch.id, workbookId].join(":")))]);
  return Buffer.from(await book.xlsx.writeBuffer());
}

export async function parsePartnerQuote(bytes, batch, supplier, workbookId, project = {}) {
  inspectXlsx(bytes);
  let parsed;
  try {
    parsed = await parseSupplierRfqWorkbook({ name: "return.xlsx", arrayBuffer: async () => bytes }, { partner: true });
  } catch {
    reject("报价表无法读取，请使用本页下载的原表。");
  }
  const m = parsed.metadata;
  if (
    m.rfq_batch_id !== batch.id ||
    Number(m.document_version) !== Number(batch.payload.version) ||
    m.recipient !== digest(Buffer.from([supplier.id, batch.id, workbookId].join(":")))
  )
    reject("这份表格的供应商、订单或版本不符，请重新下载。");
  if (parsed.currency !== batch.currency) reject("报价币种需与询价单一致。");
  if (parsed.supplierCompany !== externalText(supplier.name)) reject("请保留表内的供应商名称。");
  if (!Number.isInteger(parsed.leadTimeDays) || parsed.leadTimeDays < 1 || parsed.leadTimeDays > 3650)
    reject("请在 RFQ 页填写有效的生产天数。");
  if (!Number.isSafeInteger(parsed.moq) || parsed.moq < 0 || parsed.moq > 2147483647) reject("请填写有效的起订量。");
  const doc = batch.payload.document,
    items = partnerDocument(doc, project).items;
  if (!items.length || parsed.items.length !== items.length) reject("请保留完整报价明细。");
  const lines = items.map((item, i) => {
    const r = parsed.items[i],
      original = doc.items[i];
    if (String(r.itemNo) !== item.itemNo || r.quantity !== item.quantity || !(item.quantity > 0))
      reject("请保留原始品号、数量及顺序。");
    if (!Number.isFinite(r.unitPrice) || r.unitPrice <= 0 || r.unitPrice > 1e10)
      reject("请填写第 " + (i + 1) + " 项的有效单价。");
    if (!Number.isSafeInteger(r.moq) || r.moq < 0 || r.moq > 2147483647) reject("请填写有效的逐项起订量。");
    if (!Number.isInteger(r.leadTimeDays) || r.leadTimeDays < 0 || r.leadTimeDays > 3650)
      reject("请检查逐项生产天数。");
    return {
      item_no: original.itemNo || item.itemNo,
      item_id: original.id || original.itemNo || item.itemNo,
      item_name: original.nameEn || original.nameCn,
      item_name_cn: original.nameCn,
      quantity: item.quantity,
      unit: item.unit,
      unit_price: r.unitPrice,
      line_total: item.quantity * r.unitPrice,
      line_moq: r.moq,
      lead_time_days: r.leadTimeDays,
      material_confirmation: r.materialConfirmation,
      deviation: r.deviation,
      supplier_notes: r.supplierNotes
    };
  });
  return {
    line_items: lines,
    quote_code: parsed.quoteCode || batch.rfq_code,
    moq: parsed.moq,
    lead_time_days: Math.max(parsed.leadTimeDays, ...lines.map((l) => l.lead_time_days)),
    payment_terms: parsed.paymentTerms,
    material_confirmation:
      parsed.materialConfirmation ||
      lines
        .map((l) => l.material_confirmation)
        .filter(Boolean)
        .join(" / "),
    validity_until: /^\d{4}-\d{2}-\d{2}/.test(parsed.validityUntil) ? parsed.validityUntil.slice(0, 10) : null,
    risk_notes: lines
      .map((l) => l.deviation)
      .filter(Boolean)
      .join("\n"),
    notes: [
      parsed.deliveryTerms && "Delivery / Incoterm: " + parsed.deliveryTerms,
      parsed.packing && "Packing: " + parsed.packing,
      parsed.notes
    ]
      .filter(Boolean)
      .join("\n"),
    supplier_return: {
      supplier_company: supplier.name,
      contact_person: parsed.contactPerson,
      contact_email: parsed.contactEmail,
      delivery_terms: parsed.deliveryTerms,
      packing: parsed.packing,
      workbook_total: parsed.totalAmount
    }
  };
}

export async function storeFile(db, user, projectId, group, bytes, mimeType, extension) {
  const bucket = "intake-files",
    name = randomUUID() + "." + extension;
  const path = [user.id, group, projectId, name].join("/");
  await result(db.storage.from(bucket).upload(path, bytes, { contentType: mimeType, upsert: false }));
  return { bucket, path, name, sha256: digest(bytes), size: bytes.length, mimeType };
}

export async function productionFile(bytes, drawing) {
  if (drawing && bytes.subarray(0, 5).toString() === "%PDF-") {
    if (!bytes.subarray(-2048).includes(Buffer.from("%%EOF"))) reject("图纸 PDF 不完整。");
    return [bytes, "application/pdf", "pdf"];
  }
  try {
    const img = sharp(bytes, { limitInputPixels: 50000000 });
    const info = await img.metadata();
    if (["jpeg", "png", "webp"].includes(info.format)) {
      const data = await img
        .rotate()
        .resize({ width: 3200, height: 3200, fit: "inside", withoutEnlargement: true })
        .jpeg({ quality: 90 })
        .toBuffer();
      return [data, "image/jpeg", "jpg"];
    }
  } catch {}
  reject(drawing ? "请上传 PDF 或 JPG、PNG、WebP 图纸。" : "请上传有效的 JPG、PNG 或 WebP 照片。");
}
