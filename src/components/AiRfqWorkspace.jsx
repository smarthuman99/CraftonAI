import React, { useEffect, useMemo, useRef, useState } from "react";
import { buildRfqWorkbook } from "./rfqExcel";
import { buildRfqPdf } from "./rfqPdf";
import { archiveRfqExport, downloadRfqBlob, readArchivedRfqFile } from "./rfqArchive";
import { isImageReference, resolveRfqReference } from "../../shared/rfqReferences.mjs";
import { isUnconfirmed, rfqReviewWarnings } from "../../shared/rfqValidation.mjs";
import { commercialField, quotationDue } from "../../shared/rfqPresentation.mjs";

import { portalAccountEligible } from "../../shared/partnerSpec.mjs";
import { canInvite, supplierEmail } from "../../shared/rfqRecipients.mjs";
import { callWorkflowAi } from "./workflowAiClient.js";

function withQuotationTerms(document, form) {
  const values = { currency: form.currency, dueAt: quotationDue(form.dueAt) };
  return {
    ...document,
    commercialRequirements: (document.commercialRequirements || []).map((row) =>
      commercialField(row) ? { ...row, value: values[commercialField(row)] } : row
    )
  };
}

function futureInput(days = 7) {
  const date = new Date(Date.now() + days * 86400000);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

function displayDate(value, lang) {
  return value
    ? new Date(value).toLocaleString(lang === "Cn" ? "zh-CN" : "en-GB", { dateStyle: "medium", timeStyle: "short" })
    : "-";
}

async function sha256(value) {
  const digest = await window.crypto.subtle.digest("SHA-256", new window.TextEncoder().encode(JSON.stringify(value)));
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function sha256Buffer(value) {
  const digest = await window.crypto.subtle.digest("SHA-256", value);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export default function AiRfqWorkspace({
  lang,
  project,
  supabaseClient,
  batch,
  sentIds,
  replyIds,
  locked,
  onProgress,
  onSent,
  onAccounts,
  projectFiles = [],
  intakeFiles = [],
  intakeJobs = [],
  specifications = [],
  suppliers = [],
  onChanged
}) {
  const zh = lang === "Cn";
  const t = (en, cn) => (zh ? cn : en);

  const [document, setDocument] = useState(batch.payload?.document || null);
  const [generation, setGeneration] = useState(batch.payload?.generation || null);
  const [status, setStatus] = useState(batch.status);
  const [search, setSearch] = useState("");
  const [manual, setManual] = useState(false);
  const [unrecorded, setUnrecorded] = useState(null);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [dispatchService, setDispatchService] = useState(null);
  const [attachmentUrls, setAttachmentUrls] = useState({});
  const [attachmentErrors, setAttachmentErrors] = useState({});
  const [attachmentRetry, setAttachmentRetry] = useState(0);
  const reviewWarnings = useMemo(() => (document ? rfqReviewWarnings(document) : []), [document]);
  const [form, setForm] = useState(() => {
    const due = batch.due_at ? new Date(batch.due_at) : null;
    if (due) due.setMinutes(due.getMinutes() - due.getTimezoneOffset());
    return {
      title: batch.title || "",
      dueAt: due ? due.toISOString().slice(0, 16) : futureInput(),
      currency: batch.currency || "USD",
      notes: batch.notes || "",
      supplierIds: batch.supplier_ids || []
    };
  });
  const autoUpgradeRef = useRef(false);
  const currentProjectFiles = useMemo(
    () => projectFiles.filter((file) => file.project_id === project.id),
    [projectFiles, project.id]
  );
  const currentIntakeJobs = useMemo(
    () => intakeJobs.filter((row) => row.project_id === project.id),
    [intakeJobs, project.id]
  );
  const currentIntakeFiles = useMemo(() => {
    const linkedFileIds = new Set(currentIntakeJobs.map((row) => row.intake_file_id).filter(Boolean));
    return intakeFiles.filter((row) => row.project_id === project.id || linkedFileIds.has(row.id));
  }, [intakeFiles, currentIntakeJobs, project.id]);
  const currentSpecifications = useMemo(
    () => specifications.filter((row) => row.project_id === project.id),
    [specifications, project.id]
  );
  const sourceFiles = useMemo(() => {
    const rows = [
      ...currentIntakeFiles.map((file) => ({
        id: file.id,
        name: file.original_name,
        mimeType: file.mime_type,
        group: file.intake_type,
        note: file.notes,
        bucket: file.storage_bucket,
        path: file.storage_path
      })),
      ...currentProjectFiles
        .filter(
          (file) =>
            ![
              "rfq_document",
              "rfq_dispatch",
              "rfq_partner",
              "rfq_excel",
              "rfq_pdf",
              "supplier_quote",
              "quote_analysis"
            ].includes(file.file_group)
        )
        .map((file) => ({
          id: file.id,
          name: file.file_name,
          mimeType: file.payload?.mime_type,
          group: file.file_group,
          note: file.payload?.note,
          url: file.file_url,
          bucket: file.payload?.storage_bucket,
          path: file.file_path
        }))
    ];
    const seen = new Set();
    return rows.filter((file) => file.name && !seen.has(file.name) && seen.add(file.name));
  }, [currentIntakeFiles, currentProjectFiles]);

  const [useMailbox, setUseMailbox] = useState(false);
  const portal = Boolean(dispatchService?.partnerOrigin && !useMailbox);
  const eligible = portal ? portalAccountEligible : canInvite;
  const sent = new Set([...sentIds, ...replyIds]);
  const frozen = Boolean(sent.size || locked || unrecorded);
  const selectedSuppliers = suppliers.filter((s) => form.supplierIds.includes(s.id) && !sent.has(s.id) && eligible(s));
  const recipientIds = selectedSuppliers.map((s) => s.id);
  const available = suppliers.filter((s) => !sent.has(s.id) && eligible(s));
  const filtered = available.filter((s) =>
    [s.name, s.code, supplierEmail(s), ...(s.capabilities || [])]
      .join(" ")
      .toLowerCase()
      .includes(search.trim().toLowerCase())
  );
  const highWarnings = reviewWarnings.filter((warning) => warning.severity === "high").length;
  const direct = !portal && dispatchService?.configured && dispatchService.workbook && !manual;
  const currentExcel =
    status !== "draft" &&
    currentProjectFiles.find(
      (file) =>
        file.file_group === "rfq_excel" &&
        file.payload?.rfq_batch_id === batch.id &&
        file.file_path &&
        Number(file.payload?.document_version) === Number(batch.payload?.version)
    );
  const duplicateEmail =
    new Set(selectedSuppliers.map((s) => (supplierEmail(s) || s.id).toLowerCase())).size !== recipientIds.length;
  const partnerSheet =
    status !== "draft" &&
    currentProjectFiles.find(
      (file) =>
        file.file_group === "rfq_partner" &&
        file.payload?.rfq_batch_id === batch.id &&
        Number(file.payload?.document_version) === Number(batch.payload.version)
    );
  const manualReady = Boolean(!direct && !portal && currentExcel && recipientIds.length);
  const tooMany = (direct || portal) && recipientIds.length > 20;
  const expired = !manualReady && form.dueAt && Date.parse(form.dueAt) < Date.now();
  useEffect(() => {
    onProgress({
      batchId: batch.id,
      pending: document ? recipientIds.length : 0,
      manualReady,
      manual: !direct && !portal,
      portal,
      busy: Boolean(busy)
    });
  }, [batch.id, document, recipientIds.length, direct, portal, manualReady, busy, onProgress]);
  useEffect(() => {
    if (document || autoUpgradeRef.current || frozen) return;
    autoUpgradeRef.current = true;
    generate();
  }, [batch.id, document, frozen]);

  useEffect(() => {
    let active = true;
    const attachments = document?.attachments || [];
    if (!attachments.length) {
      setAttachmentUrls({});
      return () => {
        active = false;
      };
    }

    const refresh = async () => {
      const results = await Promise.allSettled(attachments.map((file) => resolveRfqReference(file, supabaseClient)));
      if (!active) return;
      setAttachmentUrls(
        Object.fromEntries(
          attachments.map((file, index) => [
            file.id || file.name,
            results[index].status === "fulfilled" ? results[index].value : ""
          ])
        )
      );
      setAttachmentErrors(
        Object.fromEntries(
          attachments.map((file, index) => [
            file.id || file.name,
            results[index].status === "rejected" || !results[index].value
          ])
        )
      );
    };
    refresh();
    const timer = setInterval(refresh, 45 * 60 * 1000);

    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [document?.attachments, supabaseClient, attachmentRetry]);

  useEffect(() => {
    let active = true;
    post({ action: "rfq_dispatch_status" })
      .then((result) => {
        if (active) setDispatchService(result);
      })
      .catch(() => {
        if (active) setDispatchService({ configured: false, unavailable: true });
      });
    return () => {
      active = false;
    };
  }, [project.id]);

  function post(body) {
    return callWorkflowAi(supabaseClient, body, {
      loginMessage: t("Your staff login has expired. Sign in again.", "管理员登录已过期，请重新登录。")
    });
  }

  function context() {
    return {
      project: {
        id: project.id,
        projectName: project.orderId || project.projectName,
        orderId: project.orderId,
        clientName: project.clientName,
        company: project.clientCompany || project.company,
        destination: project.projectLocation || project.destination,
        deliveryDate: project.desiredDeliveryDate || project.deliveryDate,
        packaging: project.packagingRequirement || project.packaging,
        currency: form.currency,
        dueAt: form.dueAt,
        notes: [project.additionalOrderNotes, form.notes].filter(Boolean).join("\n")
      },
      items: project.items?.length
        ? project.items
        : (batch.payload?.items || []).map((item) => ({
            typeEn: item.item,
            quantity: item.quantity,
            dimensionsText: item.dimensions,
            materialEn: item.material,
            tolerance: item.tolerance,
            hardware: item.hardware,
            fireStandard: item.fire_standard,
            finish: item.finish,
            color: item.color,
            notesEn: item.notes
          })),
      files: sourceFiles,
      specifications: currentSpecifications,
      intake: currentIntakeJobs[0]?.result_json || currentIntakeJobs[0] || {}
    };
  }

  async function generate() {
    setBusy("generate");
    setMessage("");
    try {
      const result = await post({ action: "generate_rfq", context: context() });
      const generated = withQuotationTerms(result.document, form);
      await persist("draft", generated, result.generation);
      setDocument(generated);
      setGeneration(result.generation);
      await onChanged();
    } catch (error) {
      setMessage(error.message || String(error));
    } finally {
      setBusy("");
    }
  }

  async function event(type, cn, en, payload = {}) {
    const { error } = await supabaseClient.from("workflow_events").insert({
      project_id: project.id,
      stage_id: "S06",
      event_type: type,
      actor: "Cho",
      message_cn: cn,
      message_en: en,
      payload
    });
    if (error) throw error;
  }

  async function persist(
    nextStatus,
    workingDocument = { ...document, missingInformation: reviewWarnings },
    workingGeneration = generation
  ) {
    const version = Number(batch.payload?.version || 0) + 1;
    const payload = {
      ...batch.payload,
      document: workingDocument,
      generation: workingGeneration,
      document_pending: false,
      version,
      status: nextStatus,
      source: {
        project_id: project.id,
        intake_job_ids: currentIntakeJobs.map((row) => row.id),
        source_file_ids: sourceFiles.map((row) => row.id),
        specification_ids: currentSpecifications.map((row) => row.id)
      }
    };
    delete payload.manual_excel;
    const { data: updated, error } = await supabaseClient
      .from("rfq_batches")
      .update({
        title: form.title || workingDocument.titleEn,
        status: nextStatus,
        payload,
        supplier_ids: recipientIds,
        supplier_count: recipientIds.length,
        invited_count: 0,
        due_at: form.dueAt ? new Date(form.dueAt).toISOString() : null,
        currency: form.currency,
        notes: form.notes
      })
      .eq("id", batch.id)
      .eq("updated_at", batch.updated_at)
      .eq("status", batch.status)
      .select()
      .single();
    if (error) throw error;
    const record = { ...payload, rfq_batch_id: batch.id, rfq_code: batch.rfq_code };
    const hash = await sha256(record);
    const { error: fileError } = await supabaseClient.from("project_files").insert({
      project_id: project.id,
      stage_id: "S06",
      file_group: "rfq_document",
      file_name: `${batch.rfq_code}-v${version}.json`,
      sha256: hash,
      audit_hash: hash,
      payload: record
    });
    if (fileError) throw fileError;
    if (nextStatus === "approved") {
      const { error: approvalError } = await supabaseClient.from("approvals").insert({
        project_id: project.id,
        stage_id: "S06",
        approval_type: "rfq_document_approval",
        status: "approved",
        reviewer_name: "Cho",
        notes: `${batch.rfq_code} approved for supplier release.`,
        reviewed_at: new Date().toISOString(),
        payload: { rfq_batch_id: batch.id, version, warning_count: reviewWarnings.length, supplier_ids: recipientIds }
      });
      if (approvalError) throw approvalError;
    }
    await event(
      nextStatus === "approved" ? "rfq_document_approved" : "rfq_document_version_saved",
      `${batch.rfq_code} 第 ${version} 版询价单已${nextStatus === "approved" ? "批准" : "保存"}。`,
      `${batch.rfq_code} v${version} ${nextStatus === "approved" ? "approved" : "saved"}.`,
      { rfq_batch_id: batch.id, version, sha256: hash, supplier_ids: recipientIds }
    );
    setStatus(nextStatus);
    return updated;
  }

  function updateItem(index, field, value) {
    setDocument((current) => ({
      ...current,
      items: current.items.map((item, itemIndex) => (itemIndex === index ? { ...item, [field]: value } : item))
    }));
    if (status !== "draft") setStatus("draft");
  }

  function updateDocument(field, value) {
    setDocument((current) => ({ ...current, [field]: value }));
    if (status !== "draft") setStatus("draft");
  }

  function updateCommercial(index, value) {
    setDocument((current) => ({
      ...current,
      commercialRequirements: current.commercialRequirements.map((row, rowIndex) =>
        rowIndex === index ? { ...row, value } : row
      )
    }));
    if (status !== "draft") setStatus("draft");
  }

  function updateQuotation(field, value) {
    const next = { ...form, [field]: value };
    setForm(next);
    if (document) {
      setDocument(withQuotationTerms(document, next));
      setStatus("draft");
    }
  }

  async function exportReferences() {
    return Promise.all(
      (document.attachments || []).map(async (file) => ({
        ...file,
        url: await resolveRfqReference(file, supabaseClient)
      }))
    );
  }

  async function exportFile(target, group) {
    const build = group === "rfq_pdf" ? buildRfqPdf : buildRfqWorkbook;
    const exported = await build({
      project,
      batch: target,
      document: { ...document, missingInformation: reviewWarnings },
      form: { ...form, partner: group === "rfq_partner" },
      references: await exportReferences()
    });
    const hash = await sha256Buffer(exported.buffer);
    return archiveRfqExport({
      client: supabaseClient,
      projectId: project.id,
      batch: target,
      supplierIds: [...sentIds, ...recipientIds],
      exported,
      hash,
      group
    });
  }

  async function recordDelivery({ target, receipt, accounts }) {
    const prior = target.payload?.dispatch?.recipients || sentIds.map((supplierId) => ({ supplierId, status: "sent" }));
    const recipients = [...prior.filter((row) => !row.status || row.status === "sent"), ...receipt.recipients];
    const ids = [...new Set(recipients.map((r) => r.supplierId))];
    const suppliersInBatch = [...new Set([...ids, ...replyIds])];
    const { error } = await supabaseClient
      .from("rfq_batches")
      .update({
        status: "sent",
        sent_at: receipt.sentAt,
        supplier_ids: suppliersInBatch,
        supplier_count: suppliersInBatch.length,
        invited_count: ids.length,
        payload: { ...target.payload, status: "sent", dispatch: { ...receipt, recipients } }
      })
      .eq("id", target.id)
      .eq("updated_at", target.updated_at)
      .eq("status", target.status)
      .select()
      .single();
    if (error) throw error;
    if (accounts) onAccounts(accounts);
    setUnrecorded(null);
    setStatus("sent");
    const hash = await sha256(receipt);
    const { error: fileError } = await supabaseClient.from("project_files").insert({
      project_id: project.id,
      stage_id: "S06",
      file_group: "rfq_dispatch",
      file_name: `${target.rfq_code}-dispatch.json`,
      sha256: hash,
      audit_hash: hash,
      payload: { rfq_batch_id: target.id, ...receipt }
    });
    if (fileError) throw fileError;
    await event(
      "rfq_dispatched",
      `${target.rfq_code} 已发送给 ${receipt.recipients.length} 家供应商。`,
      `${target.rfq_code} sent to ${receipt.recipients.length} suppliers.`,
      { rfq_batch_id: target.id, ...receipt }
    );
  }

  async function execute(action) {
    if (busy || !document) return;
    const release = ["send", "excel", "manual", "publish"].includes(action);
    if (release) {
      if (!recipientIds.length || duplicateEmail || locked) return;
      const recipients = selectedSuppliers.map((s) => (portal ? s.name : `${s.name} <${supplierEmail(s)}>`)).join("\n");
      const prompt =
        action === "publish"
          ? t(
              "Open the order for the selected companies? Check that text and images do not reveal the buyer. New accounts are created once. No email will be sent.",
              "确认向这些公司开放询价？请确认图片与明细不含客户或平台标识。首次发布会开通账号，不会发送邮件。"
            )
          : action === "send"
            ? t("Send the Excel inquiry separately to these contacts?", "确认将询价 Excel 分别发送给以下供应商？")
            : action === "manual"
              ? t(
                  "Already sent this Excel file to all listed recipients? This only records delivery.",
                  "已通过自己的邮箱逐一发给以下供应商？此次只登记发送记录。"
                )
              : t(
                  "Approve and download the inquiry? No email will be sent.",
                  "确认放行并下载询价单？此操作不会发送邮件。"
                );
      const warning = highWarnings
        ? t(`High-priority warnings: ${highWarnings}`, `有 ${highWarnings} 项重要提示，请确认已核对。 `)
        : "";
      if (
        !window.confirm(
          [prompt, warning, `${batch.rfq_code} · ${form.currency} · ${displayDate(form.dueAt, lang)}`, recipients]
            .filter(Boolean)
            .join("\n\n")
        )
      )
        return;
    }
    setBusy(action);
    setMessage("");
    let delivered = false;
    try {
      if (action === "preview") {
        if (partnerSheet)
          downloadRfqBlob(await readArchivedRfqFile(supabaseClient, partnerSheet), partnerSheet.file_name);
        else {
          const draft = {
            ...batch,
            status: "approved",
            payload: { ...batch.payload, version: Number(batch.payload?.version || 0) + (status === "draft" ? 1 : 0) }
          };
          const copy = await buildRfqWorkbook({
            project,
            batch: draft,
            document,
            form: { ...form, partner: true },
            references: await exportReferences()
          });
          downloadRfqBlob(new window.Blob([copy.buffer], { type: copy.mimeType }), copy.fileName);
        }
        return;
      } else if (action === "save") {
        await persist("draft");
        setMessage(t("Changes saved.", "修改已保存。"));
      } else if (action === "pdf") {
        const { file, blob } = await exportFile(batch, "rfq_pdf");
        downloadRfqBlob(blob, file.file_name);
      } else if (action === "retry") {
        delivered = true;
        await recordDelivery(unrecorded);
      } else {
        const target = status === "draft" && !frozen ? await persist("approved") : batch;
        if (action === "publish") {
          const file = partnerSheet || (await exportFile(target, "rfq_partner")).file;
          const accounts = await post({
            action: "partner_publish",
            projectId: project.id,
            rfqBatchId: target.id,
            version: target.payload.version,
            workbookId: file.id,
            supplierIds: recipientIds
          });
          const receipt = {
            method: "portal",
            sentAt: new Date().toISOString(),
            workbookId: file.id,
            recipients: recipientIds.map((supplierId) => ({
              supplierId,
              status: "sent",
              method: "portal",
              version: target.payload.version,
              workbookId: file.id
            }))
          };
          const record = { target, receipt, accounts };
          setUnrecorded(record);
          await recordDelivery(record);
          delivered = true;
        } else if (action === "copy") {
          if (currentExcel)
            downloadRfqBlob(await readArchivedRfqFile(supabaseClient, currentExcel), currentExcel.file_name);
          else {
            const { file, blob } = await exportFile(target, "rfq_excel");
            downloadRfqBlob(blob, file.file_name);
          }
        } else {
          let file = currentExcel;
          let blob;
          if (!file) ({ file, blob } = await exportFile(target, "rfq_excel"));
          if (action === "excel" && currentExcel) {
            downloadRfqBlob(await readArchivedRfqFile(supabaseClient, file), file.file_name);
          } else if (action === "excel") {
            const ids = [...new Set([...sentIds, ...replyIds, ...recipientIds])];
            const { error } = await supabaseClient
              .from("rfq_batches")
              .update({
                supplier_ids: ids,
                supplier_count: ids.length,
                invited_count: sentIds.length,
                payload: {
                  ...target.payload,
                  manual_excel: {
                    exported_at: file.payload.exported_at,
                    file_name: file.file_name,
                    sha256: file.sha256,
                    supplier_ids: ids
                  }
                }
              })
              .eq("id", target.id)
              .eq("updated_at", target.updated_at)
              .eq("status", target.status)
              .select()
              .single();
            if (error) throw error;
            downloadRfqBlob(blob, file.file_name);
            await event(
              "rfq_excel_exported",
              `${batch.rfq_code} 已下载，尚未登记发送。`,
              `${batch.rfq_code} downloaded.`,
              { rfq_batch_id: batch.id, sha256: file.sha256 }
            );
          } else {
            const recipients = selectedSuppliers.map((s) => ({
              supplierId: s.id,
              email: supplierEmail(s),
              status: "sent"
            }));
            const receipt =
              action === "manual"
                ? { method: "manual", sentAt: new Date().toISOString(), recipients }
                : await post({
                    action: "dispatch_rfq",
                    projectId: project.id,
                    rfqBatchId: target.id,
                    workbookId: file.id,
                    suppliers: selectedSuppliers.map((s) => ({ id: s.id, email: supplierEmail(s) }))
                  });
            if (!receipt.recipients?.length)
              throw new Error(t("No delivery receipt. Check the outbox.", "没有发送回执，请核对发件记录。"));
            delivered = true;
            const record = { target, receipt: { ...receipt, workbookId: file.id } };
            setUnrecorded(record);
            await recordDelivery(record);
            if (receipt.recipients.length !== recipientIds.length) {
              delivered = false;
              setMessage(
                t(
                  "Some emails failed. Check the remaining recipients.",
                  "部分邮件发送失败。已发出的收件人已锁定，请核对其余收件人后再发。"
                )
              );
            }
          }
        }
      }
      await onChanged();
      if (delivered) onSent(portal);
    } catch (error) {
      setMessage(
        (delivered
          ? portal
            ? t("Check the invitation status before retrying. ", "请核对工作台的发布记录后再重试。 ")
            : t(
                "Email sent. Check the delivery record before retrying. ",
                "邮件已发出，请核对登记记录，避免重复发送。 "
              )
          : "") + (error.message || String(error))
      );
      await onChanged();
    } finally {
      setBusy("");
    }
  }
  return (
    <div className="ai-rfq-workspace is-hierarchical buy-rfq">
      <div id="buy-invite" className="buy-invite" tabIndex={-1}>
        {sentIds.length > 0 && (
          <div className="buy-inline">
            <span>
              {portal ? t("Invited", "已邀请") : t("Sent to", "已发送给")}{" "}
              {sentIds.map((id) => suppliers.find((s) => s.id === id)?.name || id).join("、")}
            </span>
            {document && !portal && (
              <button className="buy-secondary" type="button" disabled={Boolean(busy)} onClick={() => execute("copy")}>
                {t("Download Excel", "下载 Excel")}
              </button>
            )}
          </div>
        )}
        {!locked && (
          <>
            <div className="buy-inline">
              <strong>{t(`${recipientIds.length} selected`, `已选 ${recipientIds.length} 家`)}</strong>
              <input
                className="buy-search"
                type="search"
                placeholder={t("Search name, capability or email", "搜索名称、工艺或邮箱")}
                aria-label={t("Search suppliers", "搜索供应商")}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div className="buy-list">
              {filtered.map((supplier) => (
                <label key={supplier.id}>
                  <input
                    type="checkbox"
                    checked={recipientIds.includes(supplier.id)}
                    disabled={Boolean(busy || unrecorded)}
                    onChange={(e) => {
                      setMessage("");
                      setForm({
                        ...form,
                        supplierIds: e.target.checked
                          ? [...recipientIds, supplier.id]
                          : recipientIds.filter((id) => id !== supplier.id)
                      });
                    }}
                  />
                  <span>
                    <strong>{supplier.name}</strong>
                    <small>
                      {[supplier.contact_person || supplier.contact_name, ...(supplier.capabilities || []).slice(0, 3)]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                  </span>
                  <span>{supplierEmail(supplier)}</span>
                </label>
              ))}
              {!filtered.length && (
                <p>
                  {search
                    ? t("No matching suppliers.", "没有匹配的供应商。")
                    : t(
                        "No other eligible contacts. Check supplier details.",
                        "暂无其他可选联系人，可在“管理供应商”中补充资料。"
                      )}
                </p>
              )}
            </div>
            {suppliers.some((s) => !sent.has(s.id) && !eligible(s)) && (
              <small>
                {portal
                  ? t("Inactive or unverified companies are hidden.", "已隐藏停用或未核实的供应商。")
                  : t("Inactive, unverified or invalid contacts are hidden.", "已隐藏停用、未核实或邮箱无效的联系人。")}
              </small>
            )}
          </>
        )}
      </div>
      {!document && (
        <div className="buy-inline" role="status">
          {busy === "generate"
            ? t("Preparing the approved items…", "正在载入上一流程已审核的明细…")
            : message || t("Inquiry unavailable.", "暂时无法读取询价单。")}
          {!busy && !frozen && (
            <button className="buy-secondary" type="button" onClick={generate}>
              {t("Retry", "重新载入")}
            </button>
          )}
        </div>
      )}
      {document && !locked && (
        <div id="buy-send" tabIndex={-1} className="buy-send">
          <div className="buy-terms">
            <label>
              {t("Quotation deadline", "报价截止时间")}
              <input
                type="datetime-local"
                value={form.dueAt}
                disabled={frozen || Boolean(busy)}
                onChange={(e) => updateQuotation("dueAt", e.target.value)}
              />
            </label>
            <label>
              {t("Currency", "报价币种")}
              <select
                value={form.currency}
                disabled={frozen || Boolean(busy)}
                onChange={(e) => updateQuotation("currency", e.target.value)}
              >
                {["USD", "CNY", "GBP", "EUR", "HKD"].map((code) => (
                  <option key={code}>{code}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="buy-inline">
            <span>
              {portal
                ? t(
                    "Publish to each company’s private workspace. First-time passwords appear once.",
                    "发布到各家独立工作台。首次开通后显示一次初始密码，后续沿用原账号。"
                  )
                : direct
                  ? t(
                      "Each supplier receives a separate email with the Excel workbook.",
                      "系统会分别发信，每家收到同一份可填写的 Excel。"
                    )
                  : manualReady
                    ? t(
                        "Downloaded. Email separately, then record delivery.",
                        "已备好 Excel。请分别发给所选供应商，发完后在此登记。"
                      )
                    : t(
                        "Send the Excel from your mailbox, then record delivery.",
                        "请下载 Excel，用自己的邮箱分别发送，再登记已发。"
                      )}
            </span>
            {dispatchService?.partnerOrigin && (
              <button
                type="button"
                className="buy-link"
                disabled={Boolean(busy || unrecorded)}
                onClick={() => setUseMailbox(!useMailbox)}
              >
                {portal ? t("Use email instead", "改用邮件询价") : t("Use supplier workspace", "改用供应商工作台")}
              </button>
            )}
            {!portal && dispatchService?.configured && dispatchService.workbook && (
              <button
                className="buy-link"
                type="button"
                disabled={Boolean(busy || unrecorded)}
                onClick={() => setManual(!manual)}
              >
                {direct ? t("Use my mailbox", "改用自己的邮箱") : t("Use system email", "改用系统发信")}
              </button>
            )}
          </div>
          {recipientIds.length > 0 && (
            <span className="buy-recipients">
              {portal ? t("Companies", "发布给") : t("Recipients", "收件人")} ·{" "}
              {selectedSuppliers.map((s) => s.name).join("、")}
            </span>
          )}
          {tooMany && (
            <span role="alert">
              {t("Send to at most 20 recipients at a time.", "系统每次最多发送给 20 家，请分批发送。")}
            </span>
          )}
          {expired && (!frozen || portal) && (
            <span role="alert">{t("Choose a future deadline.", "报价截止时间已过，请检查当前询价批次。")}</span>
          )}
          {duplicateEmail && (
            <span role="alert">
              {t("Two contacts share an email address.", "有供应商使用同一邮箱，请核实后再发。")}
            </span>
          )}
          {highWarnings > 0 && (
            <span className="buy-note">
              {t(
                `Check ${highWarnings} warnings in inquiry details.`,
                `询价明细中有 ${highWarnings} 项重要提示，请在发送前查看。`
              )}
            </span>
          )}
          {message && (
            <span role="status" className="buy-note">
              {message}
            </span>
          )}
          <div className="buy-tools">
            {portal && !unrecorded && (
              <button type="button" className="buy-secondary" disabled={!!busy} onClick={() => execute("preview")}>
                {t("Preview supplier Excel", "预览供应商版 Excel")}
              </button>
            )}
            {unrecorded ? (
              <button type="button" className="buy-primary" disabled={Boolean(busy)} onClick={() => execute("retry")}>
                {t("Retry recording only", "仅重试登记")}
              </button>
            ) : (
              <>
                {manualReady && (
                  <button
                    type="button"
                    className="buy-secondary"
                    disabled={Boolean(busy)}
                    onClick={() => execute("excel")}
                  >
                    {t("Download again", "重新下载 Excel")}
                  </button>
                )}
                <button
                  type="button"
                  className="buy-primary"
                  disabled={Boolean(
                    busy ||
                    !dispatchService ||
                    duplicateEmail ||
                    tooMany ||
                    (expired && (!frozen || portal)) ||
                    !recipientIds.length ||
                    !form.dueAt ||
                    !document.items?.length
                  )}
                  onClick={() => execute(portal ? "publish" : direct ? "send" : manualReady ? "manual" : "excel")}
                >
                  {busy
                    ? t("Working…", "处理中…")
                    : portal
                      ? t("Publish inquiry", "确认发布询价")
                      : direct
                        ? t("Send inquiry", "确认并发送询价")
                        : manualReady
                          ? t("Record manual delivery", "登记已自行发送")
                          : t("Approve and download Excel", "确认并下载 Excel")}
                </button>
              </>
            )}
          </div>
        </div>
      )}
      {document && (
        <div className="ai-rfq-document" id={`rfq-preview-${project.id}`}>
          <details className="ai-rfq-document-details">
            <summary>
              <span>
                <strong>{t("Review RFQ contents", "查看询价明细与附件")}</strong>
                <small>
                  {t(
                    `${document.items.length} items · ${reviewWarnings.length} warning(s)`,
                    `${document.items.length} 项明细 · ${reviewWarnings.length} 条提示`
                  )}
                </small>
              </span>
              <b aria-hidden="true">›</b>
            </summary>
            <fieldset className="buy-details" disabled={frozen || Boolean(busy)}>
              <label>
                {t("Internal note", "内部备注")}
                <input
                  value={form.notes}
                  onChange={(e) => {
                    setForm({ ...form, notes: e.target.value });
                    setStatus("draft");
                  }}
                />
              </label>
              <div className="ai-rfq-title-block">
                <span>THE CRAFTON · REQUEST FOR QUOTATION</span>
                <input value={document.titleCn} onChange={(e) => updateDocument("titleCn", e.target.value)} />
                <input value={document.titleEn} onChange={(e) => updateDocument("titleEn", e.target.value)} />
                <div>
                  <b>{t("Project", "项目")}</b> {project.orderId || project.id}
                  <b>{t("Client", "客户")}</b> {document.project?.clientName || project.clientName || "-"}
                  <b>{t("Due", "截止")}</b> {displayDate(form.dueAt, lang)}
                  <b>{t("Currency", "币种")}</b> {form.currency}
                </div>
              </div>
              <div className="ai-rfq-introduction">
                <textarea
                  value={document.introductionCn}
                  onChange={(e) => updateDocument("introductionCn", e.target.value)}
                />
                <textarea
                  value={document.introductionEn}
                  onChange={(e) => updateDocument("introductionEn", e.target.value)}
                />
              </div>

              <div className="admin-table-wrap ai-rfq-items-table">
                <table className="admin-mini-table">
                  <thead>
                    <tr>
                      <th>{t("Line / model", "行号 / 型号")}</th>
                      <th>{t("Item", "品项")}</th>
                      <th>{t("Qty", "数量")}</th>
                      <th>{t("Dimensions / tolerance", "尺寸 / 公差")}</th>
                      <th>{t("Material", "材质")}</th>
                      <th>{t("Finish / hardware", "饰面 / 五金")}</th>
                      <th>{t("Compliance / notes", "合规 / 报价备注")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {document.items.map((item, index) => (
                      <tr key={`${item.itemNo}-${index}`}>
                        <td>{item.itemNo}</td>
                        <td>
                          <input value={item.nameCn} onChange={(e) => updateItem(index, "nameCn", e.target.value)} />
                          <input value={item.nameEn} onChange={(e) => updateItem(index, "nameEn", e.target.value)} />
                          {item.fabricCode && (
                            <small>
                              {t("Fabric", "面料编号")} {item.fabricCode}
                            </small>
                          )}
                          {item.usage && !isUnconfirmed(item.usage) && (
                            <small>
                              {t("Location", "使用位置")} {item.usage}
                            </small>
                          )}
                        </td>
                        <td>
                          <input
                            type="number"
                            min="1"
                            value={item.quantity}
                            onChange={(e) => updateItem(index, "quantity", Number(e.target.value))}
                          />
                          <small>{item.unit}</small>
                        </td>
                        <td>
                          <input
                            value={item.dimensions}
                            onChange={(e) => updateItem(index, "dimensions", e.target.value)}
                          />
                          <input
                            value={item.tolerance}
                            onChange={(e) => updateItem(index, "tolerance", e.target.value)}
                          />
                        </td>
                        <td>
                          <input
                            value={item.materialCn}
                            onChange={(e) => updateItem(index, "materialCn", e.target.value)}
                          />
                          <input
                            value={item.materialEn}
                            onChange={(e) => updateItem(index, "materialEn", e.target.value)}
                          />
                        </td>
                        <td>
                          <input
                            value={item.finishColor}
                            onChange={(e) => updateItem(index, "finishColor", e.target.value)}
                          />
                          <input
                            value={item.hardware}
                            onChange={(e) => updateItem(index, "hardware", e.target.value)}
                          />
                        </td>
                        <td>
                          <input
                            value={item.compliance}
                            onChange={(e) => updateItem(index, "compliance", e.target.value)}
                          />
                          <textarea
                            value={item.supplierNotes}
                            onChange={(e) => updateItem(index, "supplierNotes", e.target.value)}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="ai-rfq-lower-grid">
                <section>
                  <h4>{t("Commercial requirements", "商务要求")}</h4>
                  {document.commercialRequirements.map(
                    (row, index) =>
                      !commercialField(row) && (
                        <label key={`${row.labelEn}-${index}`}>
                          <span>
                            {row.labelCn}
                            <small>{row.labelEn}</small>
                          </span>
                          <input value={row.value} onChange={(e) => updateCommercial(index, e.target.value)} />
                        </label>
                      )
                  )}
                </section>
                <section>
                  <h4>{t("Supplier must return", "供应商必须回复")}</h4>
                  <div className="ai-rfq-response-fields">
                    {document.supplierResponseFields.map((row) => (
                      <span key={row.key}>
                        {row.labelCn}
                        <small>{row.labelEn}</small>
                      </span>
                    ))}
                  </div>
                </section>
                <section>
                  <h4>{t("Reference attachments", "参考附件")}</h4>
                  {document.attachments.length ? (
                    <ul>
                      {document.attachments.map((file, index) => (
                        <li key={`${file.name}-${index}`}>
                          {attachmentUrls[file.id || file.name] &&
                            !attachmentErrors[file.id || file.name] &&
                            isImageReference(file) && (
                              <img
                                src={attachmentUrls[file.id || file.name]}
                                alt={file.name}
                                onError={() =>
                                  setAttachmentErrors((current) => ({ ...current, [file.id || file.name]: true }))
                                }
                              />
                            )}
                          {attachmentErrors[file.id || file.name] && (
                            <span role="status">
                              {t("Reference unavailable. ", "参考附件暂时无法读取。")}
                              <button type="button" onClick={() => setAttachmentRetry((value) => value + 1)}>
                                {t("Retry", "重试")}
                              </button>
                            </span>
                          )}
                          <strong>{file.name}</strong>
                          <span>
                            {file.type} · {file.note}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p>{t("No attachment found.", "未找到附件。")}</p>
                  )}
                </section>
                <section className="ai-rfq-warnings">
                  <h4>{t("Review warnings", "审核警示")}</h4>
                  {reviewWarnings.length ? (
                    <ul>
                      {reviewWarnings.map((warning, index) => (
                        <li data-severity={warning.severity} key={`${warning.field}-${index}`}>
                          <b>{warning.severity}</b>
                          <span>{zh ? warning.messageCn : warning.messageEn}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p>{t("No missing information detected.", "未发现缺失资料。")}</p>
                  )}
                </section>
              </div>
            </fieldset>
            <div className="buy-tools">
              {!frozen && (
                <button
                  type="button"
                  className="buy-secondary"
                  disabled={Boolean(busy)}
                  onClick={() => execute("save")}
                >
                  {t("Save changes", "保存修改")}
                </button>
              )}
              <button type="button" className="buy-secondary" disabled={Boolean(busy)} onClick={() => execute("pdf")}>
                {t("Download PDF", "下载 PDF")}
              </button>
            </div>
          </details>
        </div>
      )}
    </div>
  );
}
