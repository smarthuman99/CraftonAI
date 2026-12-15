import { createHash } from "node:crypto";
import { canInvite, sentSupplierIds, supplierEmail } from "../../shared/rfqRecipients.mjs";
import { buildPrintableRfqHtml } from "../../shared/rfqPrint.mjs";
import { isUnconfirmed } from "../../shared/rfqValidation.mjs";

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function csvCell(value) {
  return `"${String(value ?? "").replaceAll('"', '""')}"`;
}

function safeFilePart(value) {
  return (
    String(value || "RFQ")
      .replace(/[^a-z0-9._-]+/gi, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || "RFQ"
  );
}

export function getRfqDispatchStatus() {
  return {
    configured: Boolean(process.env.RESEND_API_KEY && process.env.RFQ_FROM_EMAIL),
    provider: "resend",
    workbook: true,
    apiKeyConfigured: Boolean(process.env.RESEND_API_KEY),
    fromAddressConfigured: Boolean(process.env.RFQ_FROM_EMAIL),
    replyToConfigured: Boolean(process.env.RFQ_REPLY_TO)
  };
}

export function buildRfqResponseCsv({ rfqCode, document = {} }) {
  const header = [
    "RFQ code",
    "Item no. / 行号及客户型号",
    "Item / 品项",
    "Quantity / 数量",
    "Unit / 单位",
    "Dimensions & tolerance / 尺寸及公差",
    "Material / 材质",
    "Finish / hardware / 饰面五金",
    "Compliance / 合规",
    "Fabric code / 面料编号",
    "Location / 使用位置",
    "Specification notes / 规格说明",
    "Supplier unit price / 供应商单价",
    "Supplier total / 供应商总价",
    "MOQ",
    "Lead time days / 生产天数",
    "Material confirmed / 材质确认",
    "Deviation / 偏差说明"
  ];
  const rows = (document.items || []).map((item) => [
    rfqCode,
    item.itemNo,
    [item.nameEn, item.nameCn].filter(Boolean).join(" / "),
    item.quantity,
    item.unit,
    [item.dimensions, item.tolerance].filter(Boolean).join(" / "),
    [item.materialEn, item.materialCn].filter(Boolean).join(" / "),
    [item.finishColor, item.hardware].filter(Boolean).join(" / "),
    item.compliance,
    item.fabricCode,
    isUnconfirmed(item.usage) ? "" : item.usage,
    item.supplierNotes,
    "",
    "",
    "",
    "",
    "",
    ""
  ]);
  return `\uFEFF${[header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
}

export function buildGeneratedRfqAttachments({ rfqCode, document = {} }) {
  const baseName = safeFilePart(rfqCode);
  const csv = buildRfqResponseCsv({ rfqCode, document });
  const html = renderSupplierRfqAttachment({ rfqCode, document });
  return [
    { filename: `${baseName}-supplier-response.csv`, content: Buffer.from(csv, "utf8").toString("base64") },
    { filename: `${baseName}-inquiry.html`, content: Buffer.from(html, "utf8").toString("base64") }
  ];
}

// Resolve the approved version, contacts and stored attachment on the server.
// Never forward a raw client upload in place of the supplier workbook.
export async function dispatchApprovedWorkbook(supabase, { projectId, rfqBatchId, workbookId, suppliers = [] }) {
  const invalid = (message) => {
    throw Object.assign(new Error(message), { statusCode: 400 });
  };
  if (!projectId || !rfqBatchId || !workbookId || !suppliers.length || suppliers.length > 20) {
    invalid("请选择 1 至 20 家供应商并指定询价单。");
  }
  const [batchResult, fileResult, contactResult] = await Promise.all([
    supabase.from("rfq_batches").select("*").eq("project_id", projectId).eq("id", rfqBatchId).single(),
    supabase
      .from("project_files")
      .select("*")
      .eq("project_id", projectId)
      .eq("id", workbookId)
      .eq("file_group", "rfq_excel")
      .single(),
    supabase
      .from("suppliers")
      .select("*")
      .in(
        "id",
        suppliers.map((row) => row.id)
      )
  ]);
  for (const result of [batchResult, fileResult, contactResult]) if (result.error) throw result.error;
  const batch = batchResult.data;
  const file = fileResult.data;
  if (
    !["approved", "sent"].includes(batch.status) ||
    !batch.payload?.document ||
    file.payload?.rfq_batch_id !== batch.id ||
    Number(file.payload?.document_version) !== Number(batch.payload.version) ||
    !file.file_path?.includes(`/rfq-exports/${projectId}/`) ||
    !file.file_name?.toLowerCase().endsWith(".xlsx")
  )
    invalid("请刷新并核对已批准的询价单版本。");
  const sent = sentSupplierIds(batch);
  const addresses = new Set();
  const contacts = suppliers.map((input) => {
    const row = contactResult.data.find((s) => s.id === input.id);
    if (
      !row ||
      sent.includes(row.id) ||
      !canInvite(row) ||
      supplierEmail(row) !== input.email ||
      addresses.has(input.email.toLowerCase())
    )
      invalid("已有发送记录或联系人资料有变化，请刷新并核实。");
    addresses.add(input.email.toLowerCase());
    return { id: row.id, name: row.name, email: input.email };
  });
  const { data, error } = await supabase.storage.from("intake-files").download(file.file_path);
  if (error) throw error;
  const bytes = Buffer.from(await data.arrayBuffer());
  if (createHash("sha256").update(bytes).digest("hex") !== file.sha256) invalid("询价文件校验失败，请核对版本。");
  if (bytes.length > 15 * 1024 * 1024) invalid("询价表超过回传大小限制，请精简附件。");
  return dispatchRfqEmails({
    rfqCode: batch.rfq_code,
    document: batch.payload.document,
    suppliers: contacts,
    workbook: { filename: file.file_name, content: bytes.toString("base64") },
    deliveryKey: `rfq-${batch.id}-v${batch.payload.version}`
  });
}

export async function dispatchRfqEmails({
  rfqCode,
  document,
  suppliers = [],
  attachments = [],
  workbook,
  deliveryKey,
  omittedAttachments = []
}) {
  const service = getRfqDispatchStatus();
  if (!service.configured) {
    const error = new Error(
      "Supplier email service is not configured. Set RESEND_API_KEY and RFQ_FROM_EMAIL on the VPS."
    );
    error.statusCode = 503;
    throw error;
  }

  const generatedAttachments = workbook ? [workbook] : buildGeneratedRfqAttachments({ rfqCode, document });
  const emailAttachments = [...generatedAttachments, ...attachments];

  const recipients = suppliers
    .slice(0, 20)
    .map((supplier) => ({
      id: supplier.id,
      name: String(supplier.name || "Supplier"),
      email: String(supplier.email || "").trim()
    }))
    .filter((supplier) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(supplier.email));
  if (!recipients.length) {
    const error = new Error("None of the selected suppliers has a valid email address.");
    error.statusCode = 400;
    throw error;
  }

  const results = [];
  for (const supplier of recipients) {
    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          ...(deliveryKey && { "Idempotency-Key": `${deliveryKey}-${supplier.id}` }),
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          from: process.env.RFQ_FROM_EMAIL,
          to: [supplier.email],
          reply_to: process.env.RFQ_REPLY_TO || undefined,
          subject: `[${rfqCode}] ${document.email?.subjectEn || document.titleEn || "Request for Quotation"}`,
          html: renderRfqEmail({ rfqCode, document, supplier, workbook }),
          attachments: emailAttachments
        })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        const error = new Error(`Email to ${supplier.email} failed: ${payload.message || response.status}`);
        error.statusCode = 502;
        throw error;
      }
      results.push({ supplierId: supplier.id, email: supplier.email, providerMessageId: payload.id, status: "sent" });
    } catch (error) {
      if (!workbook || !results.length) throw error;
      // Never retry the successful recipients when a later request fails.
      break;
    }
  }

  return {
    sentAt: new Date().toISOString(),
    recipients: results,
    attachmentCount: emailAttachments.length,
    generatedAttachments: generatedAttachments.map((attachment) => attachment.filename),
    omittedAttachments
  };
}

export function renderSupplierRfqAttachment({ rfqCode, document }) {
  return buildPrintableRfqHtml({
    document,
    project: document.project || {},
    batch: { rfq_code: rfqCode },
    emailAttachment: true
  });
}

export function renderRfqEmail({ rfqCode, document, supplier, workbook }) {
  const responseFormat = workbook ? "Excel (.xlsx)" : "CSV";
  const rows = (document.items || [])
    .map(
      (item) => `<tr>
        <td>${escapeHtml(item.itemNo)}</td>
        <td><strong>${escapeHtml(item.nameCn)}</strong><br>${escapeHtml(item.nameEn)}</td>
        <td>${escapeHtml(item.quantity)} ${escapeHtml(item.unit)}</td>
        <td>${escapeHtml(item.dimensions)}<br>${escapeHtml(item.tolerance)}</td>
        <td>${escapeHtml(item.materialCn)}<br>${escapeHtml(item.materialEn)}</td>
        <td>${escapeHtml(item.finishColor)}<br>${escapeHtml(item.hardware)}</td>
        <td>${escapeHtml(item.compliance)}</td>
      </tr>`
    )
    .join("");
  const commercial = (document.commercialRequirements || [])
    .map(
      (row) =>
        `<li><strong>${escapeHtml(row.labelCn)} / ${escapeHtml(row.labelEn)}:</strong> ${escapeHtml(row.value)}</li>`
    )
    .join("");
  const attachments = (workbook ? [] : document.attachments || [])
    .map((file) => `<li>${escapeHtml(file.name)} - ${escapeHtml(file.note)}</li>`)
    .join("");

  return `<!doctype html><html><body style="font-family:Arial,sans-serif;color:#2f2925;line-height:1.5">
    <div style="max-width:1100px;margin:auto">
      <p>Dear ${escapeHtml(supplier.name)},</p>
      <p>${escapeHtml(document.email?.bodyEn || document.introductionEn)}</p>
      <h1 style="font-size:22px">${escapeHtml(document.titleCn)}<br><span style="font-size:16px;font-weight:normal">${escapeHtml(document.titleEn)}</span></h1>
      <p><strong>RFQ:</strong> ${escapeHtml(rfqCode)}</p>
      <table style="width:100%;border-collapse:collapse;font-size:12px" border="1" cellpadding="7"><thead><tr><th>#</th><th>Item</th><th>Qty</th><th>Dimensions</th><th>Material</th><th>Finish / Hardware</th><th>Compliance</th></tr></thead><tbody>${rows}</tbody></table>
      <h2 style="font-size:16px">Commercial requirements / 商务要求</h2><ul>${commercial}</ul>
      ${workbook ? "" : `<h2 style="font-size:16px">Reference attachments / 参考附件</h2><ul>${attachments || "<li>No attachment listed</li>"}</ul>`}
      <p>Return the completed ${responseFormat} with your quotation. Include production days, earliest dispatch date, payment, validity, warranty, packing, freight, sample and tooling costs. List all exceptions.</p>
      <p>请逐款填写随附的 ${responseFormat} 并回传报价。请注明生产天数、最早出厂日期、付款方式、报价有效期、质保、包装、运费、样板费、模具费及所有偏差。</p>
      <p>Regards,<br>Crafton Sourcing Team</p>
    </div></body></html>`;
}
