// Loopback only. This preview never connects to a database or a mail service.
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createPartnerServer } from "../server/lib/partnerHttp.mjs";
import { reject, parsePartnerQuote, productionFile, xlsxType, digest } from "../server/lib/partnerFiles.mjs";
import { company, batch, document, example, day } from "./example.mjs";
const { template, filled } = await example();
const folder = new URL("../outputs/partner-portal/", import.meta.url);
await mkdir(folder, { recursive: true });
await writeFile(new URL("sample-return.xlsx", folder), filled);
const user = { id: "demo", app_metadata: { role: "supplier", supplier_id: company.id, partner_epoch: "demo" } };
const photos = new Map();
const task = (id, name, progress, required, start, end) => ({
  id,
  name,
  progress,
  required: [required],
  missing: progress === 100 ? [] : [required],
  state: progress === 100 ? "approved" : "pending",
  photos: [],
  startsAt: day(start),
  expectedAt: day(end),
  capacitySlot: "木工一线",
  updateFrequency: "daily"
});
function workspace() {
  return {
    company: company.name,
    orders: [
      {
        id: batch.id,
        code: batch.rfq_code,
        due: batch.due_at,
        currency: batch.currency,
        items: document.items,
        terms: document.commercialRequirements,
        downloadable: true
      },
      {
        id: "sample-production",
        code: "RFQ-2611-067",
        currency: "USD",
        items: [
          {
            itemNo: "TB-08",
            nameCn: "胡桃木长餐桌",
            nameEn: "Walnut dining table",
            quantity: 16,
            dimensions: "2200 × 920 × 750 mm",
            unit: "pcs",
            materialCn: "北美黑胡桃木",
            materialEn: "North American black walnut"
          }
        ],
        quote: { amount: 11520, days: 40, at: day(-12) },
        production: {
          allowed: true,
          plan: { version: 1, status: "approved" },
          drawings: [{ index: 0, status: "approved", revision: "R01" }],
          tasks: [
            task("wood", "material_procurement", 100, "木料全景", -9, -3),
            task("frame", "frame_production", 40, "桌架组装全景", -0.6, 5),
            task("finish", "finishing", 0, "表面饰面细节", 5, 10),
            task("inspect", "pre_shipment_qc", 0, "整批包装全景", 10, 13)
          ]
        }
      },
      {
        id: "sample-plan",
        code: "RFQ-2611-083",
        currency: "USD",
        items: [document.items[2]],
        quote: { amount: 2880, days: 30, at: day(-3) },
        production: {
          allowed: false,
          plan: { version: 0, status: "awaiting_supplier_plan" },
          drawings: [{ index: 0, status: "missing" }],
          tasks: ["frame_production", "upholstery", "assembly"].map((name, i) => ({
            id: String(i),
            name,
            progress: 0,
            required: [],
            missing: [],
            photos: []
          }))
        }
      }
    ]
  };
}
let ws = workspace();
const api = {
  async login(name, password) {
    if (name !== company.name || password !== "Factory2026!") return null;
    ws = workspace();
    photos.clear();
    return user;
  },
  async verify() {
    return user;
  },
  async run(_, action, id, input, bytes) {
    if (action === "workspace") return ws;
    const order = ws.orders.find((o) => o.id === id);
    if (!order) reject("订单不存在。", 404);
    if (action === "download" && order.downloadable) return { bytes: template, type: xlsxType };
    if (action === "quote" && order.downloadable) {
      const q = await parsePartnerQuote(bytes, batch, company, "example");
      order.quote = {
        amount: q.line_items.reduce((sum, row) => sum + row.line_total, 0),
        days: q.lead_time_days,
        at: day(),
        updated: day()
      };
      return {};
    }
    const p = order.production;
    if (!p) reject("当前操作不可用。");
    if (action === "plan") {
      for (const row of input.rows) {
        if (Date.parse(row.expectedAt) <= Date.parse(row.startsAt)) reject("完成时间应晚于开始时间。");
        Object.assign(
          p.tasks.find((t) => t.id === row.productionUpdateId),
          row
        );
      }
      p.plan = { status: "awaiting_cho_approval", version: p.plan.version + 1 };
      return {};
    }
    if (action === "drawing") {
      await productionFile(bytes, true);
      p.drawings[Number(input.item)].status = "pending_review";
      return {};
    }
    const t = p.tasks.find((t) => t.id === input.task);
    if (action === "photo" && t?.photos.some((p) => p.hash === input.photo))
      return { bytes: photos.get(input.photo), type: "image/jpeg" };
    if (action === "evidence" && t && p.allowed && t.state !== "approved") {
      const [image] = await productionFile(bytes, false);
      const hash = digest(image);
      if (photos.has(hash)) reject("这张照片已提交。");
      photos.set(hash, image);
      t.lastUpload = day();
      t.photos.push({ hash, at: t.lastUpload });
      t.progress = Number(input.progress);
      t.missing = [];
      return {};
    }
    reject("当前操作不可用。");
  }
};
const port = Number(process.env.PARTNER_DEMO_PORT || 5199);
const origin = "http://127.0.0.1:" + port;
createPartnerServer({
  api,
  secure: false,
  origin,
  staticDir: fileURLToPath(new URL("../tmp/partner-site", import.meta.url))
}).listen(port, "127.0.0.1", () => console.log("Local demo " + origin + "/"));
