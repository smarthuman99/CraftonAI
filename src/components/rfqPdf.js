import { referencesForItem } from "../../shared/rfqReferences.mjs";
import {
  commercialTerms,
  distinctLines,
  itemSpecifications,
  quantitySummary,
  quotationDue
} from "../../shared/rfqPresentation.mjs";
import { prepareRfqReferences } from "./rfqExcel.js";

const FONT_PATH = "/fonts/NotoSansCJKsc-Regular.otf";
const brown = "#4A3525";
const paper = "#F4EFE6";
const header = (value) => ({ text: value, fillColor: brown, color: "#FFFFFF" });
const label = (value) => ({ text: value, fillColor: paper, color: brown });
const section = (value, newPage = false) => ({
  text: value,
  style: "section",
  ...(newPage ? { pageBreak: "before" } : {})
});
const inline = (...values) => distinctLines(...values).replaceAll("\n", "  /  ");
const table = (body, widths, headerRows = 0, padding = 5) => ({
  table: { body, widths, headerRows },
  layout: {
    hLineColor: () => "#D7CEBD",
    vLineColor: () => "#D7CEBD",
    hLineWidth: () => 0.5,
    vLineWidth: () => 0.5,
    paddingLeft: () => 6,
    paddingRight: () => 6,
    paddingTop: () => padding,
    paddingBottom: () => padding
  }
});

function schedule(items) {
  const result = table(
    [
      ["Line & model / 型号", "Product / 产品", "Dimensions / 尺寸", "Qty / 数量"].map(header),
      ...items.map((item, index) =>
        [item.itemNo, inline(item.nameEn, item.nameCn), item.dimensions || "—", `${item.quantity} ${item.unit}`].map(
          (value, column) => ({
            text: value,
            fillColor: index % 2 ? "#FBF8F2" : "#FFFFFF",
            alignment: column === 3 ? "right" : "left"
          })
        )
      )
    ],
    [92, "*", 171, 46],
    1,
    5
  );
  result.table.dontBreakRows = true;
  return { ...result, fontSize: 8.6 };
}

function commercialPage(document) {
  const terms = commercialTerms(document);
  const responses = (document.supplierResponseFields || []).filter(
    (field) => !["unitPrice", "totalPrice", "moq", "leadTime"].includes(field.key)
  );
  const intro = distinctLines(document.introductionEn, document.introductionCn);
  return [
    section("02    Commercial terms / 整单报价条件", true),
    ...(intro ? [{ text: intro, margin: [0, 0, 0, 12] }] : []),
    ...(terms.length
      ? [
          table(
            terms.map((row) => [label(inline(row.labelEn, row.labelCn)), row.value || "—"]),
            [182, "*"]
          )
        ]
      : []),
    section("Supplier response / 供应商填写"),
    table(
      [
        ["Company & contact / 公司及联系人", ""],
        ["Email / 联系邮箱", ""],
        ["Quote no. / 报价编号", ""],
        ["Production lead time (days) / 生产天数", ""],
        ...responses.map((field) => [inline(field.labelEn || field.key, field.labelCn), ""]),
        ["Delivery terms & place / 交货条款及地点", ""],
        ["Packing & freight / 包装及运费", ""],
        ["Goods subtotal / 货品报价小计", ""]
      ].map(([name, value]) => [label(name), value]),
      [200, "*"],
      0,
      7
    )
  ];
}

function productPage(item, photo, currency) {
  const spec = itemSpecifications(item);
  const quote = table(
    [
      ["Unit price / 单价", "Amount / 小计", "MOQ / 起订量", "Lead days / 生产天数"].map(header),
      [{ text: " ", margin: [0, 6] }, "", "", ""],
      [
        {
          text: "Material confirmation, deviations and exclusions / 材质确认、偏差及不含项目",
          colSpan: 4,
          fillColor: paper
        },
        {},
        {},
        {}
      ],
      [{ text: " ", margin: [0, 11], colSpan: 4 }, {}, {}, {}]
    ],
    ["*", "*", "*", "*"]
  );
  quote.table.dontBreakRows = true;
  return [
    { text: "03    Product specification / 产品规格", style: "muted", pageBreak: "before", margin: [0, 0, 0, 4] },
    {
      columns: [
        { width: "*", text: item.itemNo, style: "title" },
        {
          width: "auto",
          text: `Qty / 数量     ${item.quantity} ${item.unit}`,
          fontSize: 13,
          color: brown,
          margin: [0, 6, 0, 0]
        }
      ]
    },
    { text: inline(item.nameEn, item.nameCn), fontSize: 14, margin: [0, 3, 0, 15] },
    photo
      ? { image: photo.pdfImageKey, fit: [486, 245], alignment: "center", margin: [0, 0, 0, 15] }
      : { text: "No linked product image / 未关联产品图片", style: "muted", margin: [0, 0, 0, 16] },
    table(
      spec.map(([name, value]) => [label(name), value || "待确认 / To confirm"]),
      [146, "*"]
    ),
    { unbreakable: true, stack: [section(`Supplier quote / 逐款报价     ·     ${currency}`), quote] }
  ];
}

export async function buildRfqPdfDefinition({ project, batch, document, form = {}, references = [] }) {
  if (!document?.items?.length) throw new Error("The RFQ has no product rows.");
  const images = {};
  const prepared = await prepareRfqReferences(document.items, references);
  const photos = prepared.filter((ref) => ref.image);
  photos.forEach((ref, index) => {
    ref.pdfImageKey = "reference" + index;
    images[ref.pdfImageKey] = ref.image.base64;
  });
  const code = batch.rfq_code;
  const version = batch.payload?.version || 1;
  const currency = form.currency || batch.currency || "USD";
  const name = document.project?.projectName || project.projectName || project.orderId;
  const client = document.project?.clientName || project.clientCompany || project.clientName;
  const content = [
    {
      columns: [
        { text: "THE CRAFTON", style: "brand" },
        {
          text: `${code}    /    v${version}${batch.status === "draft" ? "    /    DRAFT 草稿" : ""}`,
          width: "auto",
          style: "muted"
        }
      ]
    },
    { text: name || document.titleEn || "Supplier RFQ", style: "title" },
    {
      text:
        inline(
          ...[document.titleEn, document.titleCn].map((title) =>
            name && title?.startsWith(name + " ") ? title.slice(name.length).trim() : title
          )
        ) || "Supplier RFQ / 供应商询价单",
      color: brown,
      margin: [0, 2, 0, 12]
    },
    table(
      [
        [label("Client / 客户"), client || "—", label("Currency / 币种"), currency],
        [
          label("Return by / 截止"),
          quotationDue(form.dueAt || batch.due_at),
          label("Scope / 数量"),
          quantitySummary(document.items)
        ]
      ],
      [78, "*", 78, "*"]
    ),
    section("01    Product schedule / 报价清单"),
    {
      text: "Quote each line separately, even for repeated model codes. Please state any exclusions or unpriced lines.\n请按行号逐款报价，同型号不同规格请分别报价。如有不含项目或无法报价的款式，请注明原因。",
      margin: [0, 0, 0, 10]
    },
    schedule(document.items),
    ...commercialPage(document)
  ];
  const used = new Set();
  for (const item of document.items) {
    const linked = referencesForItem(item, photos);
    const primary = linked.find((ref) => ref.itemNo) || linked[0];
    if (primary) used.add(primary);
    content.push(...productPage(item, primary, currency));
  }
  const extra = photos.filter((ref) => !used.has(ref));
  if (extra.length) {
    content.push(section("Additional references / 其他参考图片", true));
    for (const ref of extra) {
      const lines = document.items.filter((item) => referencesForItem(item, [ref]).length).map((item) => item.itemNo);
      content.push({
        unbreakable: true,
        stack: [
          { text: distinctLines(lines.join(", ") || "Project / 整单参考", ref.name, ref.note), margin: [0, 8, 0, 8] },
          { image: ref.pdfImageKey, fit: [470, 264], alignment: "center", margin: [0, 0, 0, 12] }
        ]
      });
    }
  }
  const warnings = document.missingInformation || [];
  const files = prepared.filter((ref) => !ref.image);
  content.push(section("04    Clarifications & sign-off / 报价确认", true));
  if (warnings.length) {
    content.push(
      {
        text: "State what your price includes for each open point. Flag alternatives separately for written approval.\n请列出以下待确认事项的报价依据。替代方案请单列，待书面确认。",
        margin: [0, 0, 0, 14]
      },
      table(
        warnings.map((row, index) => [
          label(String(index + 1).padStart(2, "0")),
          distinctLines(row.messageEn, row.messageCn)
        ]),
        [24, "*"],
        0,
        7
      )
    );
  }
  if (files.length) {
    content.push(
      section("Separate files / 另附文件"),
      ...files.map((ref) => ({ text: distinctLines(ref.name, ref.note), margin: [0, 0, 0, 6] }))
    );
  }
  content.push({
    unbreakable: true,
    stack: [
      section("Notes & exclusions / 报价说明及不含项目"),
      table([[{ text: " ", margin: [0, 35] }]], ["*"]),
      {
        text: "Supplier / 供应商     ________________________         Signed & dated / 签名及日期     __________________",
        margin: [0, 24, 0, 0]
      }
    ]
  });
  return {
    info: { title: `${code} Supplier RFQ`, author: "The Crafton", subject: "Supplier request for quotation" },
    pageSize: "A4",
    pageMargins: [38, 38, 38, 45],
    defaultStyle: { font: "CraftonCJK", fontSize: 9.4, color: "#232220", lineHeight: 1.1 },
    styles: {
      brand: { fontSize: 12, color: brown, characterSpacing: 2, margin: [0, 0, 0, 12] },
      title: { fontSize: 21, color: brown },
      section: { fontSize: 13, color: brown, margin: [0, 14, 0, 9] },
      muted: { fontSize: 8.5, color: "#675D50" }
    },
    footer: (page, pages) => ({
      text: [
        "THE CRAFTON",
        name,
        code,
        "v" + version,
        batch.status === "draft" ? "DRAFT 草稿" : "",
        `${page} of ${pages}`
      ]
        .filter(Boolean)
        .join("    /    "),
      alignment: "center",
      fontSize: 8,
      color: "#776D5D",
      margin: [38, 12]
    }),
    images,
    content
  };
}

export async function buildRfqPdf(options) {
  const definition = await buildRfqPdfDefinition(options);
  const module = await import("pdfmake/build/pdfmake");
  const pdfMake = module.default || module;
  const font = new URL(FONT_PATH, window.location.origin).href;
  const fonts = { CraftonCJK: { normal: font, bold: font, italics: font, bolditalics: font } };
  // getBuffer waits for fonts and embedded images before the archive is written.
  pdfMake.addFonts(fonts);
  const buffer = await pdfMake.createPdf(definition).getBuffer();
  return {
    buffer,
    mimeType: "application/pdf",
    fileName: `${options.batch.rfq_code}-v${options.batch.payload?.version || 1}-RFQ.pdf`,
    metadata: {
      document_version: options.batch.payload?.version || 1,
      embedded_images: Object.keys(definition.images).length
    }
  };
}
