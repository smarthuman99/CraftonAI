import ExcelJS from "exceljs";
import { buildRfqWorkbook } from "../shared/rfqWorkbook.js";
import { personalize } from "../server/lib/partnerFiles.mjs";

export const company = { id: "factory", name: "示例家具厂" };
export const day = (offset = 0) => new Date(Date.now() + offset * 86400000).toISOString();
export const document = {
  project: { clientName: "Private Buyer", projectName: "Private Apartment" },
  items: [
    {
      itemNo: "SF-01",
      nameCn: "橡木双人沙发",
      nameEn: "Two-seat sofa",
      quantity: 12,
      unit: "pcs",
      dimensions: "1800 × 820 × 760 mm",
      materialCn: "白橡木实木框架，高密度海绵",
      materialEn: "Solid white oak frame, high-density foam",
      finishColor: "原木色，哑光清漆",
      finishColorEn: "Natural wood, clear matte varnish",
      fabricCode: "L-018 米白色",
      fabricCodeEn: "L-018 Ivory",
      tolerance: "± 3 mm",
      supplierNotes: "面料打样后确认。",
      supplierNotesEn: "Subject to fabric sample approval."
    },
    {
      itemNo: "ST-02",
      nameCn: "圆形边几",
      nameEn: "Round side table",
      quantity: 24,
      unit: "pcs",
      dimensions: "Ø 450 × 510 mm",
      materialCn: "白橡木实木",
      materialEn: "Solid white oak",
      finishColor: "原木色，哑光清漆",
      finishColorEn: "Natural wood, clear matte varnish",
      tolerance: "± 2 mm"
    },
    {
      itemNo: "CH-03",
      nameCn: "休闲单椅",
      nameEn: "Lounge chair",
      quantity: 12,
      unit: "pcs",
      dimensions: "720 × 750 × 810 mm",
      materialCn: "白橡木、亚麻混纺",
      materialEn: "White oak and linen blend",
      fabricCode: "L-018 米白色",
      fabricCodeEn: "L-018 Ivory",
      tolerance: "± 3 mm"
    }
  ],
  commercialRequirements: [
    {
      key: "packing",
      labelCn: "包装",
      labelEn: "Packaging",
      value: "独立防潮包装，四角加固",
      valueEn: "Individual moisture-proof packaging with reinforced corners"
    },
    {
      key: "delivery",
      labelCn: "交付方式",
      labelEn: "Delivery",
      value: "工厂交货，单价含包装费用",
      valueEn: "Ex works, packaging included in the unit price"
    }
  ]
};
export const batch = {
  id: "sample-inquiry",
  rfq_code: "RFQ-2612-018",
  currency: "USD",
  due_at: day(5),
  payload: { version: 2, document }
};
export async function example() {
  const { buffer } = await buildRfqWorkbook({
    project: { id: "private-project" },
    batch,
    document,
    form: { partner: true }
  });
  const template = await personalize(Buffer.from(buffer), batch, company, "example");
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(template);
  const form = book.getWorksheet("RFQ");
  for (const [cell, value] of Object.entries({
    H8: 32,
    H6: "Q-128",
    M8: "30% 预付，70% 出货前付清",
    B9: "确认按指定材质生产",
    H7: day(30).slice(0, 10),
    M7: 1,
    H9: "EXW",
    M9: "含独立包装"
  }))
    form.getCell(cell).value = value;
  const sheet = book.getWorksheet("Quote Lines");
  [480, 85, 240].forEach((price, i) => {
    sheet.getCell("I" + (3 + i)).value = price;
    sheet.getCell("M" + (3 + i)).value = "确认";
  });
  return { archived: Buffer.from(buffer), template, book, filled: Buffer.from(await book.xlsx.writeBuffer()) };
}
