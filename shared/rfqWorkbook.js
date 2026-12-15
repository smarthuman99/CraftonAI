import { partnerDocument, externalText } from "./partnerSpec.mjs";
import { isImageReference, referencesForItem } from "./rfqReferences.mjs";
import { commercialTerms, distinctLines, quantitySummary, quotationDue } from "./rfqPresentation.mjs";
import { isUnconfirmed } from "./rfqValidation.mjs";

const COLORS = {
  cream: "FFEFE7D6",
  paper: "FFFBF6EC",
  ink: "FF232220",
  walnut: "FF4A3525",
  stone: "FF8F8064",
  input: "FFFFE8AB",
  line: "FFD7CEBD"
};

const MIME_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const valueOf = (cell) => {
  const value = cell?.value;
  if (value == null) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "object") {
    if (Object.prototype.hasOwnProperty.call(value, "result")) return value.result ?? "";
    if (Array.isArray(value.richText)) return value.richText.map((part) => part.text || "").join("");
    if (value.text) return value.text;
  }
  return value;
};

const textOf = (cell) => String(valueOf(cell) ?? "").trim();
const numberOf = (cell) => {
  const value = valueOf(cell);
  if (typeof value === "number") return value;
  const parsed = Number(String(value || "").replace(/[^0-9.-]+/g, ""));
  return Number.isFinite(parsed) ? parsed : 0;
};

const headerText = (cell) => textOf(cell).normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();

const HEADER_PATTERNS = {
  itemNo: /(?:item\s*(?:no|number|#)|sku|model|product\s*code|品项编号|品項編號|货号|貨號|型号|型號)/i,
  itemName:
    /^(?!.*(?:code|no\.?|number|#))(?:product(?:\s*(?:name|description))?|description|item\s*name|品名|产品|產品|描述|家具名称|傢俬名稱)$/i,
  quantity: /(?:^|\b)(?:qty|quantity)(?:\b|$)|数量|數量/i,
  unit: /(?:^|\b)unit(?:\b|$)|单位|單位/i,
  unitPrice: /(?:unit\s*price|price\s*\/\s*unit|quoted\s*price|报价单价|報價單價|供应商单价|供應商單價|单价|單價)/i,
  lineTotal: /(?:line\s*total|amount|extended\s*price|小计|小計|金额|金額)/i,
  moq: /(?:moq|minimum\s*order|起订量|起訂量)/i,
  leadTime: /(?:lead\s*(?:time|days)|delivery\s*(?:time|days)|交期|生产周期|生產週期)/i,
  material: /(?:material\s*(?:confirmed|confirmation)|材质确认|材質確認)/i,
  deviation: /(?:deviation|exception|偏差|差异|差異)/i,
  notes: /(?:supplier\s*notes|remarks|remark|notes|备注|備註)/i
};

function rowHeaderMap(row, maxColumns) {
  const result = {};
  for (let column = 1; column <= maxColumns; column += 1) {
    const value = headerText(row.getCell(column));
    if (!value) continue;
    Object.entries(HEADER_PATTERNS).forEach(([key, pattern]) => {
      if (!result[key] && pattern.test(value)) result[key] = column;
    });
  }
  return result;
}

function findLabelValue(workbook, pattern) {
  for (const sheet of workbook.worksheets) {
    const maxRows = Math.min(sheet.rowCount, 120);
    const maxColumns = Math.min(Math.max(sheet.columnCount, 1), 40);
    for (let rowNumber = 1; rowNumber <= maxRows; rowNumber += 1) {
      const row = sheet.getRow(rowNumber);
      for (let column = 1; column <= maxColumns; column += 1) {
        if (!pattern.test(headerText(row.getCell(column)))) continue;
        for (let offset = 1; offset <= 4 && column + offset <= maxColumns; offset += 1) {
          const adjacent = textOf(row.getCell(column + offset));
          if (adjacent && !pattern.test(adjacent)) return adjacent;
        }
        const below = textOf(sheet.getCell(rowNumber + 1, column));
        if (below && !pattern.test(below)) return below;
      }
    }
  }
  return "";
}

function parseGenericSupplierWorkbook(workbook) {
  const candidates = [];
  for (const sheet of workbook.worksheets) {
    if (sheet.name === "_CraftonMeta") continue;
    const maxRows = Math.min(sheet.rowCount, 300);
    const maxColumns = Math.min(Math.max(sheet.columnCount, 1), 40);
    for (let headerRow = 1; headerRow <= Math.min(maxRows, 80); headerRow += 1) {
      const columns = rowHeaderMap(sheet.getRow(headerRow), maxColumns);
      if (!columns.unitPrice || (!columns.itemName && !columns.itemNo)) continue;
      const items = [];
      let blankRows = 0;
      for (let rowNumber = headerRow + 1; rowNumber <= maxRows; rowNumber += 1) {
        const row = sheet.getRow(rowNumber);
        const itemNo = columns.itemNo ? textOf(row.getCell(columns.itemNo)) : "";
        const itemNameValue = columns.itemName ? textOf(row.getCell(columns.itemName)) : "";
        const unitPrice = numberOf(row.getCell(columns.unitPrice));
        const combined = `${itemNo} ${itemNameValue}`.trim();
        if (/^(?:total|subtotal|grand total|合计|合計|总计|總計)/i.test(combined)) break;
        if (!combined && !unitPrice) {
          blankRows += 1;
          if (blankRows >= 4 && items.length) break;
          continue;
        }
        blankRows = 0;
        if (!combined || unitPrice <= 0) continue;
        const quantity = columns.quantity ? numberOf(row.getCell(columns.quantity)) : 0;
        items.push({
          itemNo,
          itemName: itemNameValue,
          quantity,
          unit: columns.unit ? textOf(row.getCell(columns.unit)) || "pcs" : "pcs",
          unitPrice,
          lineTotal: columns.lineTotal
            ? numberOf(row.getCell(columns.lineTotal)) || quantity * unitPrice
            : quantity * unitPrice,
          moq: columns.moq ? numberOf(row.getCell(columns.moq)) : 0,
          leadTimeDays: columns.leadTime ? numberOf(row.getCell(columns.leadTime)) : 0,
          materialConfirmation: columns.material ? textOf(row.getCell(columns.material)) : "",
          deviation: columns.deviation ? textOf(row.getCell(columns.deviation)) : "",
          supplierNotes: columns.notes ? textOf(row.getCell(columns.notes)) : "",
          sourceSheet: sheet.name,
          sourceRow: rowNumber
        });
      }
      if (items.length) candidates.push({ items, headerRow, sheet: sheet.name });
    }
  }
  const best = candidates.sort((a, b) => b.items.length - a.items.length)[0];
  if (!best) throw new Error("No recognizable item and unit-price table was found in this Excel quotation.");
  const currencyText = findLabelValue(workbook, /^(?:currency|币种|幣種)$/i);
  const detectedCurrency = String(currencyText).match(/\b(?:USD|CNY|RMB|GBP|EUR|HKD)\b/i)?.[0] || "USD";
  const items = best.items;
  return {
    metadata: {
      template_version: "generic-supplier-quote-v1",
      source_sheet: best.sheet,
      header_row: best.headerRow
    },
    supplierCompany: findLabelValue(workbook, /^(?:supplier|vendor|company|供应商|供應商|公司名称|公司名稱)$/i),
    quoteCode: findLabelValue(workbook, /^(?:(?:quote|quotation)(?:\s*(?:no|number|#))?\.?|报价编号|報價編號)$/i),
    currency: detectedCurrency.toUpperCase() === "RMB" ? "CNY" : detectedCurrency.toUpperCase(),
    contactPerson: findLabelValue(workbook, /^(?:contact|contact person|联系人|聯絡人)$/i),
    contactEmail: findLabelValue(workbook, /^(?:email|e-mail|邮箱|電郵)$/i),
    validityUntil: findLabelValue(workbook, /^(?:valid until|validity|有效期)$/i),
    moq:
      Number(findLabelValue(workbook, /^(?:overall moq|moq|minimum order|起订量|起訂量)$/i).replace(/[^0-9.-]/g, "")) ||
      0,
    leadTimeDays:
      Number(
        findLabelValue(workbook, /^(?:lead time|production lead|delivery time|交期|生产周期|生產週期)$/i).replace(
          /[^0-9.-]/g,
          ""
        )
      ) || Math.max(0, ...items.map((item) => item.leadTimeDays)),
    paymentTerms: findLabelValue(workbook, /^(?:payment terms|payment|付款条件|付款條件)$/i),
    materialConfirmation: findLabelValue(workbook, /^(?:material confirmation|material|材质确认|材質確認)$/i),
    deliveryTerms: findLabelValue(workbook, /^(?:delivery terms|incoterm|交货条款|交貨條款)$/i),
    packing: findLabelValue(workbook, /^(?:packing|packaging|包装|包裝)$/i),
    notes: findLabelValue(workbook, /^(?:notes|remarks|备注|備註)$/i),
    items,
    quotedItemCount: items.length,
    totalAmount: items.reduce((sum, item) => sum + item.lineTotal, 0),
    genericFormat: true
  };
}

const safeFilePart = (value) =>
  String(value || "RFQ")
    .replace(/[\\/:*?"<>|]+/g, "-")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 90);

const borders = {
  top: { style: "thin", color: { argb: COLORS.line } },
  left: { style: "thin", color: { argb: COLORS.line } },
  bottom: { style: "thin", color: { argb: COLORS.line } },
  right: { style: "thin", color: { argb: COLORS.line } }
};

function styleLabel(cell) {
  cell.font = { name: "Arial", size: 10, bold: true, color: { argb: COLORS.walnut } };
  cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.cream } };
  cell.border = borders;
  cell.alignment = { vertical: "middle", wrapText: true };
}

function styleInput(cell) {
  cell.font = { name: "Arial", size: 10, color: { argb: COLORS.ink } };
  cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.input } };
  cell.border = borders;
  cell.alignment = { vertical: "middle", wrapText: true };
  cell.protection = { locked: false };
}

function styleHeader(cell) {
  cell.font = { name: "Arial", size: 10, bold: true, color: { argb: COLORS.paper } };
  cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.walnut } };
  cell.border = borders;
  cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
}

function styleRequestCell(cell) {
  cell.font = { name: "Arial", size: 10, color: { argb: COLORS.ink } };
  cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFFFFF" } };
  cell.border = borders;
  cell.alignment = { vertical: "top", wrapText: true };
}

async function excelJs() {
  const module = await import("exceljs");
  return module.default || module;
}

export async function imageAsBase64(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Image download failed: ${response.status}`);
  const blob = await response.blob();
  if (!blob.type.startsWith("image/")) throw new Error("Reference did not return an image.");
  // Excel cannot embed WebP/AVIF. Convert to a bounded PNG without stretching
  // portrait document pages or downloading the image again.
  if (typeof globalThis.createImageBitmap === "function") {
    const bitmap = await globalThis.createImageBitmap(blob);
    try {
      const scale = Math.min(1, 1400 / Math.max(bitmap.width, bitmap.height));
      const canvas = globalThis.document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      return { base64: canvas.toDataURL("image/png"), extension: "png", width: canvas.width, height: canvas.height };
    } finally {
      bitmap.close();
    }
  }
  if (!/^image\/(png|jpe?g)$/i.test(blob.type)) throw new Error("This browser cannot convert this reference image.");
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const png = blob.type === "image/png" && bytes.length >= 24 ? new DataView(bytes.buffer) : null;
  let binary = "";
  for (let index = 0; index < bytes.length; index += 8192)
    binary += String.fromCharCode(...bytes.subarray(index, index + 8192));
  return {
    base64: `data:${blob.type};base64,${globalThis.btoa(binary)}`,
    extension: blob.type.includes("png") ? "png" : "jpeg",
    ...(png ? { width: png.getUint32(16), height: png.getUint32(20) } : {})
  };
}

// A photograph can arrive twice, as an upload and as a line-specific reference.
// Keep its line association and render unassigned images separately.
export async function prepareRfqReferences(items, references) {
  const prepared = [];
  for (const file of references) {
    if (!isImageReference(file)) {
      prepared.push(file);
      continue;
    }
    try {
      if (!file.url) throw new Error("Missing image URL");
      prepared.push({ ...file, image: await imageAsBase64(file.url) });
    } catch {
      throw new Error(`参考图片无法嵌入：${file.name}。请刷新后重试。 / Reference image could not be embedded.`);
    }
  }
  const linked = new Set(
    prepared
      .filter((ref) => ref.itemNo && ref.image && items.some((item) => item.itemNo === ref.itemNo))
      .map((ref) => ref.image.base64)
  );
  return prepared
    .filter((ref) => !ref.image || ref.itemNo || ref.note || !linked.has(ref.image.base64))
    .map((ref) => {
      // Earlier drafts automatically added every project upload to every line.
      if (!ref.itemNo && items.length > 1 && items.every((item) => item.referenceFiles?.includes(ref.name))) {
        return { ...ref, projectOnly: true };
      }
      return ref;
    });
}

function lineCount(value, width) {
  return String(value ?? "")
    .split("\n")
    .reduce((sum, line) => {
      const units = line.replace(/[\u0100-\uffff]/g, "xx").length;
      return sum + Math.max(1, Math.ceil(units / Math.max(1, width - 3)));
    }, 0);
}

function block(sheet, row, start, end, value, style = styleRequestCell) {
  if (end > start) sheet.mergeCells(row, start, row, end);
  const cell = sheet.getCell(row, start);
  cell.value = value;
  style(cell);
  cell.alignment = { ...cell.alignment, vertical: "middle", indent: 1, horizontal: "left" };
  return cell;
}

function writeForm(sheet, { project, document, batch, form }, additionalResponses) {
  sheet.columns = [21, 7, 7, 7, 7, 8, 21, 9, 9, 9, 10, 21, 12, 12, 12].map((width) => ({ width }));
  sheet.properties.defaultRowHeight = 24;
  const title = block(
    sheet,
    1,
    1,
    15,
    (form.partner
      ? "SUPPLIER RFQ     供应商询价单      ·      v"
      : "THE CRAFTON     /     SUPPLIER RFQ     供应商询价单      ·      v") +
      (batch.payload?.version || 1) +
      (batch.status === "draft" ? "     DRAFT / 草稿" : ""),
    styleHeader
  );
  title.font = { ...title.font, size: 16 };
  sheet.getRow(1).height = 38;
  block(
    sheet,
    2,
    1,
    15,
    quantitySummary(document.items) +
      "     ·     01   Supplier details / 供应商资料     →     02   Quote Lines / 逐款报价     →     03   Product References / 参考资料",
    styleLabel
  );
  sheet.getRow(2).height = 30;
  const details = [
    ["RFQ / 询价编号", batch.rfq_code],
    form.partner
      ? ["Version / 版本", "v" + (batch.payload?.version || 1)]
      : ["Project / 项目", document.project?.projectName || project.projectName || project.orderId],
    form.partner
      ? ["Items / 款数", document.items.length]
      : ["Client / 客户", document.project?.clientName || project.clientCompany || project.clientName || "—"],
    ["Return by / 报价截止", quotationDue(form.dueAt || batch.due_at)],
    ["Requested currency / 询价币种", form.currency || batch.currency || "USD"]
  ];
  details.forEach(([label, value], index) => {
    const start = 1 + 3 * index;
    block(sheet, 3, start, start + 2, label, styleLabel);
    const cell = block(sheet, 4, start, start + 2, value);
    cell.font = { ...cell.font, bold: true };
  });
  sheet.getRow(4).height = Math.max(38, ...details.map(([, value]) => 10 + 16 * lineCount(value, 20)));
  block(
    sheet,
    5,
    1,
    15,
    form.partner
      ? "Enter lead time and each unit price in the yellow fields. Return this workbook through your order page.\n请填写生产天数和 Quote Lines 页每一项的单价，保留公司名称、币种与原始数量，通过订单页面回传此文件。"
      : "Fill the yellow cells here and on Quote Lines. Explain any exclusions or unpriced lines, then return the complete .xlsx file.\n请填写本页和 Quote Lines 页的黄色单元格。请注明不含费用及未报价原因，回传完整的 Excel 文件。",
    styleHeader
  );
  sheet.getRow(5).height = 44;

  const labels = [
    ["Company\n供应商名称", "Quote no.\n报价编号", "Currency\n报价币种"],
    ["Contact\n联系人", "Valid until\n报价有效期至", "Overall MOQ\n整单起订量"],
    ["Email\n联系邮箱", "Lead time (days)\n生产周期（天）", "Payment terms\n付款条件"],
    ["Material approval\n材质确认", "Delivery terms\n交货条款及地点", "Packing & freight\n包装及运费"]
  ];
  labels.forEach((row, i) => {
    row.forEach((label, j) => {
      const start = [1, 7, 12][j];
      block(sheet, i + 6, start, start, label, styleLabel);
      block(sheet, i + 6, start + 1, [6, 11, 15][j], null, styleInput);
    });
    sheet.getRow(i + 6).height = i === 3 ? 52 : 40;
  });
  sheet.getCell("M6").value = form.currency || batch.currency || "USD";
  if (form.partner)
    for (const key of ["M6", "B6"]) {
      const cell = sheet.getCell(key);
      cell.protection = { locked: true };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.cream } };
    }
  sheet.getCell("H7").numFmt = "yyyy-mm-dd";
  block(sheet, 10, 1, 1, "Exclusions / notes\n不含费用及备注", styleLabel);
  block(sheet, 10, 2, 15, null, styleInput);
  sheet.getRow(10).height = 45;
  let row = 11;
  if (additionalResponses.length) {
    block(sheet, row++, 1, 15, "Other supplier terms / 其他报价条件", styleHeader);
    additionalResponses.forEach((field) => {
      const label = distinctLines(field.labelEn || field.key, field.labelCn);
      block(sheet, row, 1, 4, label, styleLabel);
      const input = block(sheet, row, 5, 15, null, styleInput);
      if (field.key === "dispatchDate") input.numFmt = "yyyy-mm-dd";
      sheet.getRow(row++).height = Math.max(38, 8 + 15 * lineCount(label, 38));
    });
  }
  block(sheet, row++, 1, 15, "Order requirements / 整单要求", styleHeader);
  const intro = distinctLines(document.introductionEn, document.introductionCn);
  if (intro) {
    block(sheet, row, 1, 15, intro);
    sheet.getRow(row++).height = 10 + 16 * lineCount(intro, 130);
  }
  for (const term of commercialTerms(document)) {
    const label = distinctLines(term.labelEn, term.labelCn);
    block(sheet, row, 1, 4, label, styleLabel);
    block(sheet, row, 5, 15, term.value);
    sheet.getRow(row++).height = 9 + 15 * Math.max(lineCount(label, 36), lineCount(term.value, 104));
  }
  if (document.missingInformation?.length) {
    block(sheet, row++, 1, 15, "Please clarify in your quotation / 请在报价中说明", styleHeader);
    for (const warning of document.missingInformation) {
      const note = distinctLines(warning.messageEn, warning.messageCn);
      block(sheet, row, 1, 15, note);
      sheet.getRow(row++).height = 9 + 15 * lineCount(note, 130);
    }
  }
}

function placeImage(sheet, ref, col, row, width, height, offset = 6) {
  const { width: w, height: h } = ref.image;
  const scale = w && h ? Math.min(width / w, height / h) : 1;
  // ExcelJS emits an invalid editAs attribute on oneCellAnchor. With two
  // markers the image also survives round trips through other XLSX readers.
  const marker = (x, y) => {
    // DrawingML uses EMUs. Row heights are points and image extents are pixels.
    return {
      nativeCol: col,
      nativeRow: row - 1,
      nativeColOff: Math.round(x * 9525),
      nativeRowOff: Math.round(offset * 12700 + y * 9525)
    };
  };
  sheet.addImage(ref.imageId, {
    tl: marker(6, 0),
    br: marker(6 + (w ? w * scale : width), h ? h * scale : height),
    editAs: "oneCell"
  });
}

function writeLines(sheet, items, references, currency) {
  sheet.columns = [21, 32, 10, 10, 29, 30, 26, 32, 16, 17, 12, 16, 21, 25, 25].map((width) => ({ width }));
  block(sheet, 1, 1, 2, "02    Quote Lines / 逐款报价", styleHeader);
  block(sheet, 1, 3, 8, "Order specifications / 订单规格     ·     " + quantitySummary(items), styleHeader);
  const supplierHeader = "Supplier input in yellow / 黄色区域由供应商填写     ·     ";
  block(sheet, 1, 9, 15, { formula: `"${supplierHeader}"&RFQ!M6`, result: supplierHeader + currency }, styleHeader);
  sheet.getRow(1).height = 30;
  const headers = [
    "Line / model\n行号及客户型号",
    "Product\n产品名称",
    "Qty\n数量",
    "Unit\n单位",
    "Dimensions / tolerance\n尺寸及公差",
    "Material / fabric\n材质及面料编号",
    "Finish / hardware\n饰面及五金",
    "Compliance / notes\n合规要求及说明",
    "Unit price\n单价",
    "Amount\n自动小计",
    "MOQ\n起订量",
    "Lead days\n生产天数",
    "Material OK?\n材质确认",
    "Deviations\n偏差或替代方案",
    "Remarks\n报价备注"
  ];
  const head = sheet.getRow(2);
  head.values = headers;
  head.height = 46;
  head.eachCell(styleLabel);
  const overflow = [];
  items.forEach((item, index) => {
    const number = index + 3;
    const row = sheet.getRow(number);
    const photos = referencesForItem(item, references).filter((ref) => ref.image);
    const image = photos.find((ref) => ref.itemNo) || photos[0];
    const values = [
      item.itemNo,
      distinctLines(item.nameEn, item.nameCn, isUnconfirmed(item.usage) ? "" : "Location / 位置  " + item.usage),
      item.quantity,
      item.unit,
      distinctLines(item.dimensions, "Tolerance / 公差  " + (item.tolerance || "—")),
      distinctLines(item.materialEn, item.materialCn, item.fabricCode && "Fabric / 面料 " + item.fabricCode),
      distinctLines("Finish / 饰面  " + (item.finishColor || "—"), "Hardware / 五金  " + (item.hardware || "—")),
      distinctLines("Compliance / 合规  " + (item.compliance || "—"), item.supplierNotes)
    ];
    let height = 68;
    for (const [i, value] of values.entries()) {
      const cell = row.getCell(i + 1);
      styleRequestCell(cell);
      const lines = lineCount(value, sheet.columns[i].width);
      if (lines > (i === 1 && image ? 17 : 22)) {
        overflow.push({ title: item.itemNo + "    " + headers[i].replace("\n", " / "), value });
        cell.value = "See Product References\n详见参考资料页";
        if (i === 1 && image) height = Math.max(height, 148);
        continue;
      }
      cell.value = value;
      if (i < 4) cell.font = { ...cell.font, bold: true };
      if (i === 2) cell.alignment = { horizontal: "center", vertical: "top" };
      height = Math.max(height, 14 + 16 * lines + (i === 1 && image ? 102 : 0));
    }
    row.height = height;
    if (image) placeImage(sheet, image, 1, number, 175, 112, height - 93);
    for (const column of [9, 11, 12, 13, 14, 15]) styleInput(row.getCell(column));
    for (const column of [9, 11, 12]) {
      row.getCell(column).dataValidation = {
        type: "decimal",
        operator: column === 9 ? "greaterThan" : "greaterThanOrEqual",
        formulae: [0],
        allowBlank: true,
        showErrorMessage: true,
        error:
          column === 9
            ? "Enter a positive price or leave blank / 请填写正数单价或留空"
            : "Enter a non-negative number / 请填写非负数字"
      };
    }
    row.getCell(13).dataValidation = {
      type: "list",
      allowBlank: true,
      formulae: ['"Yes / 是,No / 否,Conditional / 有条件"']
    };
    const amount = row.getCell(10);
    styleLabel(amount);
    amount.value = { formula: `IF(COUNT(C${number},I${number})=2,C${number}*I${number},"")` };
    amount.numFmt = row.getCell(9).numFmt = "#,##0.00";
  });
  const total = items.length + 3;
  block(sheet, total, 1, 9, "Quoted goods subtotal / 已报价货品小计", styleHeader);
  const subtotal = sheet.getCell(total, 10);
  styleHeader(subtotal);
  subtotal.value = { formula: `IF(COUNT(I3:I${total - 1})=0,"",SUM(J3:J${total - 1}))` };
  subtotal.numFmt = "#,##0.00";
  block(
    sheet,
    total,
    11,
    15,
    { formula: `COUNT(I3:I${total - 1})&" / "&ROWS(I3:I${total - 1})&" lines quoted / 已报价"` },
    styleHeader
  );
  sheet.getRow(total).height = 34;
  sheet.autoFilter = { from: "A2", to: "O" + (total - 1) };
  return overflow;
}

function writeReferences(sheet, items, references, overflow) {
  sheet.columns = [48, 88].map((width) => ({ width }));
  block(sheet, 1, 1, 2, "03    Product References / 产品参考资料", styleHeader);
  sheet.getRow(1).height = 34;
  let row = 2;
  if (!references.length) {
    block(sheet, row, 1, 2, "No linked reference files / 无关联参考文件");
    sheet.getRow(row++).height = 32;
  }
  for (const ref of references) {
    const linked = items.filter((item) => referencesForItem(item, [ref]).length);
    const info = linked
      .map((item) =>
        distinctLines(
          item.itemNo,
          item.nameEn,
          item.nameCn,
          item.quantity + " " + item.unit + "    " + (item.dimensions || "")
        )
      )
      .join("\n");
    const description = distinctLines(info || "Project / 整单参考", !info && ref.image ? ref.name : "", ref.note);
    const caption = block(sheet, row, 2, 2, description);
    caption.font = { ...caption.font, size: 12 };
    sheet.getRow(row).height = Math.min(400, Math.max(ref.image ? 186 : 72, lineCount(description, 64) * 20 + 12));
    if (ref.image) placeImage(sheet, ref, 0, row, 278, 222);
    else block(sheet, row, 1, 1, "Separate file / 独立文件\n" + ref.name, styleLabel);
    row++;
  }
  for (const { title, value } of overflow) {
    block(sheet, row, 1, 2, title, styleHeader);
    sheet.getRow(row++).height = 32;
    for (const chunk of String(value).match(/[^\n]{1,800}/gu) || []) {
      block(sheet, row, 1, 2, chunk);
      sheet.getRow(row++).height = 12 + 16 * lineCount(chunk, 110);
    }
  }
}

export async function buildRfqWorkbook({ project, batch, document, form = {}, references = [] }) {
  if (!document?.items?.length) throw new Error("The RFQ has no BOM item rows.");
  if (!batch?.id || !batch?.rfq_code) throw new Error("Save and approve the RFQ before creating Excel.");

  const ExcelJS = await excelJs();
  const workbook = new ExcelJS.Workbook();
  const neutral = form.partner;
  workbook.creator = neutral ? "Procurement" : "The Crafton";
  workbook.company = workbook.creator;
  workbook.subject = `${batch.rfq_code} supplier request for quotation`;
  workbook.title = `${batch.rfq_code} Supplier RFQ`;
  workbook.created = new Date();
  workbook.modified = new Date();
  workbook.calcProperties.fullCalcOnLoad = true;

  let prepared = await prepareRfqReferences(document.items, references);
  if (neutral) {
    const clean = partnerDocument(document, project);
    const links = document.items.map((item) => referencesForItem(item, prepared));
    prepared = prepared
      .filter((ref) => ref.image)
      .map((ref, i) => {
        const name = "Reference-" + (i + 1);
        const owner = links.findIndex((list) => list.includes(ref));
        if (owner >= 0) (clean.items[owner].referenceFiles ||= []).push(name);
        return { name, itemNo: owner >= 0 ? clean.items[owner].itemNo : "", image: ref.image };
      });
    document = clean;
    project = { id: project.id, orderId: externalText(batch.rfq_code) };
    batch = { ...batch, rfq_code: externalText(batch.rfq_code) };
  }
  for (const ref of prepared) {
    if (ref.image) ref.imageId = workbook.addImage({ base64: ref.image.base64, extension: ref.image.extension });
  }
  const pageSetup = {
    orientation: "portrait",
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    paperSize: 9,
    margins: { left: 0.28, right: 0.28, top: 0.4, bottom: 0.45, header: 0.2, footer: 0.2 }
  };
  const sheet = workbook.addWorksheet("RFQ", {
    views: [{ showGridLines: false }],
    pageSetup
  });
  const lines = workbook.addWorksheet("Quote Lines", {
    views: [{ state: "frozen", xSplit: 2, ySplit: 2, showGridLines: false }],
    pageSetup: { ...pageSetup, orientation: "landscape", paperSize: 8, printTitlesRow: "1:2" }
  });
  const referenceSheet = workbook.addWorksheet("Product References", {
    views: [{ showGridLines: false }],
    pageSetup: { ...pageSetup, printTitlesRow: "1:1" }
  });
  for (const tab of [sheet, lines, referenceSheet]) {
    tab.headerFooter.oddFooter = `&C${workbook.creator} · ${batch.rfq_code} · v${batch.payload?.version || 1} · &P / &N`;
  }
  const existingResponseKeys = new Set(["unitPrice", "totalPrice", "moq", "leadTime", "validity", "payment"]);
  const additionalResponses = (document.supplierResponseFields || []).filter(
    (field) => !existingResponseKeys.has(field.key)
  );
  writeForm(sheet, { project, document, batch, form }, additionalResponses);
  const overflow = writeLines(lines, document.items, prepared, form.currency || batch.currency || "USD");
  writeReferences(referenceSheet, document.items, prepared, overflow);

  const metadata = workbook.addWorksheet(neutral ? "_Return" : "_CraftonMeta", { state: "veryHidden" });
  const metaRows = [
    ["template_version", neutral ? "supplier-xlsx-v2" : "crafton-rfq-xlsx-v2"],
    ["project_id", neutral ? "" : project.id],
    ["rfq_batch_id", batch.id],
    ["rfq_code", batch.rfq_code],
    ["currency", form.currency || batch.currency || "USD"],
    ["document_version", batch.payload?.version || 1],
    ["item_start_row", 3],
    ["item_end_row", document.items.length + 2],
    ["response_start_row", 12],
    ["response_keys", JSON.stringify(additionalResponses.map((field) => field.key))],
    ["exported_at", new Date().toISOString()]
  ];
  metadata.addRows(metaRows);
  metadata.columns = [{ width: 24 }, { width: 50 }];

  for (const tab of [sheet, lines])
    await tab.protect(neutral ? "supplier-sheet" : "crafton-rfq", {
      selectLockedCells: true,
      selectUnlockedCells: true,
      formatCells: false,
      formatColumns: false,
      formatRows: true,
      insertRows: false,
      deleteRows: false,
      sort: false,
      autoFilter: true
    });

  const buffer = await workbook.xlsx.writeBuffer();
  return {
    buffer,
    mimeType: MIME_XLSX,
    fileName: neutral
      ? `${safeFilePart(batch.rfq_code)}-RFQ.xlsx`
      : `${safeFilePart(batch.rfq_code)}-${safeFilePart(project.orderId || project.projectName || "project")}-supplier-RFQ.xlsx`,
    metadata: Object.fromEntries(metaRows)
  };
}

export async function parseSupplierRfqWorkbook(file, { partner = false } = {}) {
  if (!file) throw new Error("Choose a supplier .xlsx file first.");
  if (!/\.xlsx$/i.test(file.name)) throw new Error("Only .xlsx supplier quotation files can be imported.");
  const ExcelJS = await excelJs();
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await file.arrayBuffer());

  const metadataSheet = workbook.getWorksheet("_CraftonMeta") || workbook.getWorksheet("_Return");
  if (partner && (!workbook.getWorksheet("_Return") || !metadataSheet || metadataSheet.rowCount > 20))
    throw Error("Invalid template");
  if (!metadataSheet) return parseGenericSupplierWorkbook(workbook);
  const metadata = {};
  metadataSheet.eachRow((row) => {
    const key = textOf(row.getCell(1));
    if (key) metadata[key] = valueOf(row.getCell(2));
  });
  if (partner && metadata.template_version !== "supplier-xlsx-v2") throw Error("Invalid template");
  const v2 = ["crafton-rfq-xlsx-v2", "supplier-xlsx-v2"].includes(metadata.template_version);
  if (!v2 && metadata.template_version !== "crafton-rfq-xlsx-v1") {
    return parseGenericSupplierWorkbook(workbook);
  }

  const sheet = workbook.getWorksheet("RFQ");
  if (!sheet) throw new Error("The RFQ worksheet is missing.");
  const lines = v2 ? workbook.getWorksheet("Quote Lines") : sheet;
  if (!lines) throw new Error("The Quote Lines worksheet is missing. / 缺少逐款报价页。");
  const readNumber = (cell) => {
    if (!partner) return numberOf(cell);
    if (cell.formula) throw Error("Enter values in supplier fields");
    const value = textOf(cell);
    if (!value) return 0;
    if (!/^\d+(?:\.\d+)?$/.test(value)) throw Error("Invalid number");
    return Number(value);
  };
  if (
    partner &&
    (Number(metadata.item_start_row) !== 3 ||
      Number(metadata.response_start_row) !== 12 ||
      String(metadata.response_keys).length > 4096)
  )
    throw Error("Invalid template");
  const itemStartRow = Number(metadata.item_start_row || (v2 ? 3 : 15));
  const itemEndRow = Number(metadata.item_end_row || lines.rowCount);
  const items = [];
  if (
    !Number.isSafeInteger(itemStartRow) ||
    !Number.isSafeInteger(itemEndRow) ||
    itemStartRow < 1 ||
    itemEndRow > 10000
  )
    throw Error("Invalid row range");
  for (let rowNumber = itemStartRow; rowNumber <= itemEndRow; rowNumber += 1) {
    const row = lines.getRow(rowNumber);
    const itemNo = textOf(row.getCell(1));
    if (!itemNo) continue;
    items.push({
      itemNo,
      itemName: textOf(row.getCell(2)),
      quantity: readNumber(row.getCell(3)),
      unit: textOf(row.getCell(4)) || "pcs",
      unitPrice: readNumber(row.getCell(9)),
      lineTotal: (!partner && numberOf(row.getCell(10))) || readNumber(row.getCell(3)) * readNumber(row.getCell(9)),
      moq: readNumber(row.getCell(11)),
      leadTimeDays: readNumber(row.getCell(12)),
      materialConfirmation: textOf(row.getCell(13)),
      deviation: textOf(row.getCell(14)),
      supplierNotes: textOf(row.getCell(15))
    });
  }
  if (!items.length) throw new Error("No RFQ item rows were found in the workbook.");

  const extraResponses = metadata.response_start_row
    ? JSON.parse(metadata.response_keys || "[]")
        .map((key, index) => {
          const row = Number(metadata.response_start_row) + index;
          return { key, label: textOf(sheet.getCell(row, 1)), value: textOf(sheet.getCell(row, 5)) };
        })
        .filter((field) => field.value)
    : [];

  return {
    metadata,
    supplierCompany: textOf(sheet.getCell("B6")),
    quoteCode: textOf(sheet.getCell("H6")),
    currency: textOf(sheet.getCell("M6")) || metadata.currency || "USD",
    contactPerson: textOf(sheet.getCell("B7")),
    validityUntil: textOf(sheet.getCell("H7")),
    moq: readNumber(sheet.getCell("M7")),
    contactEmail: textOf(sheet.getCell("B8")),
    leadTimeDays: readNumber(sheet.getCell("H8")) || Math.max(0, ...items.map((item) => item.leadTimeDays)),
    paymentTerms: textOf(sheet.getCell("M8")),
    materialConfirmation: textOf(sheet.getCell("B9")),
    deliveryTerms: textOf(sheet.getCell("H9")),
    packing: textOf(sheet.getCell("M9")),
    notes: [textOf(sheet.getCell("B10")), ...extraResponses.map((field) => `${field.label}: ${field.value}`)]
      .filter(Boolean)
      .join("\n"),
    items,
    quotedItemCount: items.filter((item) => item.unitPrice > 0).length,
    totalAmount: items.reduce((sum, item) => sum + item.lineTotal, 0)
  };
}
