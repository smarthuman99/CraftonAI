import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRefreshQueue, getVerifiedBrowserUser, WORKFLOW_TABLES } from "../portalPerformance.mjs";
import { AdminLocalized, adminText } from "../adminI18n";
import { sentSupplierIds, supplierEmail } from "../../shared/rfqRecipients.mjs";
import { callWorkflowAi } from "./workflowAiClient";
import { isPortalInvite } from "../../shared/partnerSpec.mjs";
import SourcingGuide, { taskPhase } from "./SourcingGuide";
import {
  canAward,
  currentComparison,
  latestQuotesForBatch,
  isOtherVersion,
  sourcingTask
} from "./sourcingWorkflow.mjs";
import AiRfqWorkspace from "./AiRfqWorkspace";
import AiQuoteComparison from "./AiQuoteComparison";
import AiOperationsAutomation from "./AiOperationsAutomation";
import ProductionControlTower from "./ProductionControlTower";
import WorkflowOverview, { WorkflowDisclosure } from "./WorkflowOverview";
import { productionOverview, shippingOverview } from "./workflowPresentation.mjs";
import "./workflowOverview.css";
import "./sourcing.css";
import { parseSupplierRfqWorkbook } from "./rfqExcel";
import { downloadRfqBlob, readArchivedRfqFile } from "./rfqArchive";
import { matchSupplierReturn, mergeImportedQuoteLines, quoteLinesForBatch, quoteTotalsFromLines } from "./quoteIntake";
import { activeProjectJob } from "../../shared/clientProjectEditing.mjs";

const PROJECT_TABLES = [
  "specifications",
  "rfq_batches",
  "supplier_quotes",
  "approvals",
  "production_updates",
  "inspection_reports",
  "packing_plans",
  "shipment_documents",
  "shipments",
  "quantity_adjustments",
  "handover_reports",
  "project_files",
  "workflow_events",
  "intake_files",
  "intake_jobs"
];

const EMPTY_DATA = Object.fromEntries(PROJECT_TABLES.map((table) => [table, []]));

const money = (value, currency = "USD") => {
  const number = Number(value || 0);
  return new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: 2 }).format(number);
};

const shortDate = (value) => (value ? new Date(value).toLocaleString() : "-");
const valueList = (value) =>
  String(value || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

const quoteLinesFromProject = (project) => quoteLinesForBatch(null, project);

const EMPTY_SUPPLIER_FORM = {
  name: "",
  code: "",
  category: "",
  contact_name: "",
  contact_email: "",
  phone: "",
  country: "",
  city: "",
  capabilities: "",
  quality_score: "80",
  reliability_score: "80",
  notes: ""
};

function focusSourcing(id) {
  window.requestAnimationFrame(() => {
    const target =
      window.document.getElementById(id) ||
      window.document.querySelector(".buy-workspace [role=tabpanel]:not([hidden])");
    if (!target) return;
    target.focus({ preventScroll: true });
    target.scrollIntoView({
      block: "start",
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth"
    });
  });
}

function Notice({ tone = "", children }) {
  return <div className={`admin-ops-notice ${tone}`}>{children}</div>;
}

function StageSection({
  stage,
  title,
  status,
  description,
  actions,
  children,
  wide = false,
  hidden = false,
  panelId,
  tabId,
  className = ""
}) {
  return (
    <section
      className={`admin-ops-section ${wide ? "wide" : ""} ${className}`.trim()}
      hidden={hidden}
      id={panelId}
      role={panelId ? "tabpanel" : undefined}
      aria-labelledby={tabId}
      tabIndex={panelId ? 0 : undefined}
    >
      <header>
        <div>
          <span>{stage}</span>
          <h3>{title}</h3>
          {description && <p>{description}</p>}
        </div>
        {(status || actions) && (
          <div className="admin-ops-stage-actions">
            {status && <b>{String(status).replaceAll("_", " ")}</b>}
            {actions}
          </div>
        )}
      </header>
      <div className="admin-ops-body">{children}</div>
    </section>
  );
}

function Field({ label, children, wide = false }) {
  return (
    <label className={wide ? "wide" : ""}>
      <span>{label}</span>
      {children}
    </label>
  );
}

function Empty({ children }) {
  return <div className="admin-empty-state">{children}</div>;
}

export default function AdminWorkflowWorkspace({
  flow,
  lang = "En",
  project,
  supabaseClient,
  dbConnected,
  onOpenLoadingAi,
  onNavigateFlow,
  onProjectChanged
}) {
  const projectId = project?.id || null;
  const requestQueue = useRef(createRefreshQueue());
  const loadScope = useRef(null);
  const scope = useMemo(() => ({}), [projectId, flow, supabaseClient, dbConnected]);
  loadScope.current = scope;
  const t = (en, cn) => (lang === "Cn" ? cn : en);
  const localize = (content) => <AdminLocalized lang={lang}>{content}</AdminLocalized>;
  const [data, setData] = useState(EMPTY_DATA);
  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [missingTables, setMissingTables] = useState([]);
  const [activeForm, setActiveForm] = useState("");
  const [authStatus, setAuthStatus] = useState("checking");
  const [quoteLineItems, setQuoteLineItems] = useState(() => quoteLinesFromProject(project));
  const [quoteFile, setQuoteFile] = useState(null);
  const [quoteImport, setQuoteImport] = useState(null);
  const [quoteImportBusy, setQuoteImportBusy] = useState(false);
  const [editingQuoteId, setEditingQuoteId] = useState("");
  const [bulkQuoteBusy, setBulkQuoteBusy] = useState(false);
  const [bulkQuoteResults, setBulkQuoteResults] = useState([]);
  const [quoteAutoAnalyzeToken, setQuoteAutoAnalyzeToken] = useState("");
  const [requestedView, setSourcingView] = useState("");
  const [requestedBatch, setRequestedBatch] = useState("");
  const [release, setRelease] = useState({});
  const [candidateId, setCandidateId] = useState("");
  const [comparing, setComparing] = useState(false);
  const [openingRfqFile, setOpeningRfqFile] = useState("");
  async function reopenRfqFile(file) {
    setOpeningRfqFile(file.id);
    try {
      const blob = await readArchivedRfqFile(supabaseClient, file);
      downloadRfqBlob(blob, file.file_name);
    } catch (error) {
      setMessage(error.message || String(error));
    } finally {
      setOpeningRfqFile("");
    }
  }
  const [operationsSelection, setOperationsSelection] = useState({ scope: "", view: "" });
  const operationsScope = `${projectId}:${flow}`;
  const chooseOperationsView = (view) => setOperationsSelection({ scope: operationsScope, view });
  const openOperationsTask = (view) => {
    chooseOperationsView(view);
    window.requestAnimationFrame(() => {
      const panel = document.getElementById(`workflow-${flow}-${view}`);
      panel?.scrollIntoView({ block: "start", behavior: "auto" });
      panel?.focus({ preventScroll: true });
    });
  };
  const [accounts, setAccounts] = useState(null);
  const [showManualImport, setShowManualImport] = useState(false);
  useEffect(() => {
    setAccounts(null);
    setShowManualImport(false);
  }, [projectId, flow, authStatus]);
  const [showSupplierDirectory, setShowSupplierDirectory] = useState(false);

  const [supplierForm, setSupplierForm] = useState(EMPTY_SUPPLIER_FORM);
  const [editingSupplierId, setEditingSupplierId] = useState("");
  const [quoteForm, setQuoteForm] = useState({
    rfq_batch_id: "",
    supplier_id: "",
    quote_code: "",
    currency: "USD",
    unit_price: "",
    total_amount: "",
    moq: "",
    lead_time_days: "",
    payment_terms: "30% deposit, 70% before shipment",
    material_confirmation: "",
    validity_until: "",
    quality_score: "80",
    reliability_score: "80",
    risk_notes: "",
    notes: ""
  });
  const [productionForm, setProductionForm] = useState({
    production_update_id: "",
    item_name: "",
    process_name: "Frame production",
    status: "in_progress",
    progress_percent: "20",
    risk_level: "low",
    expected_at: "",
    notes: ""
  });
  const [inspectionForm, setInspectionForm] = useState({
    item_name: "",
    ai_match_score: "90",
    color_score: "90",
    geometry_score: "90",
    status: "pending",
    issues: "",
    reviewer_notes: ""
  });
  const [documentForm, setDocumentForm] = useState({
    document_type: "commercial_invoice",
    document_name: "",
    status: "pending_review",
    check_result: "",
    notes: ""
  });
  const [shipmentForm, setShipmentForm] = useState({
    reference_number: "",
    carrier: "",
    vessel_name: "",
    origin: "",
    destination: project?.projectLocation || "",
    etd: "",
    eta: "",
    status: "booking",
    current_location: "",
    tracking_url: "",
    container_type: "40HQ",
    container_count: "1",
    notes: ""
  });
  const [adjustmentForm, setAdjustmentForm] = useState({
    item_name: project?.items?.[0]?.typeEn || "",
    original_quantity: project?.items?.[0]?.qty || "",
    revised_quantity: project?.items?.[0]?.qty || "",
    unit_price: project?.items?.[0]?.unitPrice || "",
    reason: ""
  });
  const [handoverForm, setHandoverForm] = useState({
    status: "accepted",
    accepted_quantity: "",
    issue_summary: "",
    signed_by: "",
    signed_at: ""
  });

  const loadData = useCallback(
    (options = {}) =>
      requestQueue.current.run(
        scope,
        async () => {
          if (!supabaseClient || !dbConnected) return;
          const current = () => loadScope.current === scope;
          setLoading(true);
          setMessage("");
          const missing = [];

          const verifiedUser = await getVerifiedBrowserUser(supabaseClient);
          if (!current()) return;
          setAuthStatus(verifiedUser ? "authenticated" : "anonymous");
          if (!verifiedUser) {
            setData(EMPTY_DATA);
            setSuppliers([]);
            setLoading(false);
            return;
          }

          const readTable = async (table, queryBuilder) => {
            try {
              const { data: rows, error } = await queryBuilder(supabaseClient.from(table).select("*"));
              if (error) throw error;
              return rows || [];
            } catch (error) {
              if (/does not exist|schema cache|relation/i.test(error.message || "")) missing.push(table);
              else if (current()) setMessage((message) => message || `${table}: ${error.message || error}`);
              return [];
            }
          };

          const [supplierRows, entries] = await Promise.all([
            flow === "shipping" ? [] : readTable("suppliers", (query) => query.order("name", { ascending: true })),
            projectId
              ? Promise.all(
                  (WORKFLOW_TABLES[flow] || PROJECT_TABLES).map(async (table) => {
                    const rows = await readTable(table, (query) =>
                      query.eq("project_id", projectId).order("created_at", { ascending: false }).limit(100)
                    );
                    return [table, rows];
                  })
                )
              : []
          ]);
          if (!current()) return;
          setSuppliers(supplierRows);
          setData({ ...EMPTY_DATA, ...Object.fromEntries(entries) });

          setMissingTables([...new Set(missing)]);
          setLoading(false);
        },
        { invalidate: options.invalidate !== false }
      ),
    [dbConnected, projectId, supabaseClient, flow, scope]
  );

  useEffect(() => {
    loadScope.current = scope;
    setData(EMPTY_DATA);
    setSuppliers([]);
    setAuthStatus("checking");
    loadData({ invalidate: false });
    const refresh = () => loadData();
    window.addEventListener("crafton:workflow-refresh", refresh);
    return () => {
      loadScope.current = null;
      window.removeEventListener("crafton:workflow-refresh", refresh);
    };
  }, [loadData]);

  useEffect(() => {
    setQuoteLineItems(quoteLinesFromProject(project));
    setQuoteFile(null);
    setQuoteImport(null);
    setEditingQuoteId("");
    setEditingSupplierId("");
    setSupplierForm(EMPTY_SUPPLIER_FORM);
  }, [projectId]);

  const insert = async (table, payload) => {
    if (!supabaseClient || !projectId) throw new Error(adminText("Select a live Supabase project first.", lang));
    const { data: result, error } = await supabaseClient.from(table).insert(payload).select().single();
    if (error) throw error;
    return result;
  };

  const updateProjectStage = async (stage, extra = {}) => {
    let query = supabaseClient
      .from("projects")
      .update({ current_stage: stage, ...extra })
      .eq("id", projectId);
    if (stage === 7) query = query.lt("current_stage", 9).select("id").single();
    const { error } = await query;
    if (error) throw error;
    onProjectChanged?.();
  };

  const writeEvent = async (stageId, eventType, messageText, payload = {}) => {
    await insert("workflow_events", {
      project_id: projectId,
      stage_id: stageId,
      event_type: eventType,
      actor: "Cho",
      message_cn: messageText,
      message_en: messageText,
      payload
    });
  };

  const runAction = async (successMessage, action) => {
    try {
      if (authStatus !== "authenticated") {
        throw new Error(adminText("Sign in with a Supabase staff account before saving operational data.", lang));
      }
      setLoading(true);
      setMessage("");
      await action();
      setActiveForm("");
      await loadData();
      if (successMessage) setMessage(adminText(successMessage, lang));
    } catch (error) {
      setMessage(adminText(error.message || String(error), lang));
      setLoading(false);
    }
  };

  const submitSupplier = (event) => {
    event.preventDefault();
    runAction(editingSupplierId ? "Supplier details updated in Supabase." : "Supplier saved to Supabase.", async () => {
      const payload = {
        name: supplierForm.name.trim(),
        code: supplierForm.code || null,
        categories: valueList(supplierForm.category),
        contact_person: supplierForm.contact_name,
        email: supplierForm.contact_email.trim() || null,
        phone: supplierForm.phone,
        address: [supplierForm.country, supplierForm.city].filter(Boolean).join(" / "),
        capabilities: valueList(supplierForm.capabilities),
        rating: Number(supplierForm.quality_score || 0) / 20,
        reliability_score: Number(supplierForm.reliability_score || 0),
        notes: supplierForm.notes,
        is_active: editingSupplierId ? suppliers.find((row) => row.id === editingSupplierId)?.is_active !== false : true
      };
      const query = editingSupplierId
        ? supabaseClient.from("suppliers").update(payload).eq("id", editingSupplierId)
        : supabaseClient.from("suppliers").insert(payload);
      const { error } = await query;
      if (error) throw error;
      setEditingSupplierId("");
      setSupplierForm(EMPTY_SUPPLIER_FORM);
    });
  };

  const openSupplierForm = (supplier = null) => {
    focusSourcing("buy-directory");
    if (!supplier) {
      setEditingSupplierId("");
      setSupplierForm(EMPTY_SUPPLIER_FORM);
      setActiveForm("supplier");
      return;
    }
    const [country = "", city = ""] = String(supplier.address || "").split("/");
    setEditingSupplierId(supplier.id);
    setSupplierForm({
      name: supplier.name || "",
      code: supplier.code || "",
      category: (supplier.categories || []).join(", ") || supplier.category || "",
      contact_name: supplier.contact_person || supplier.contact_name || "",
      contact_email: supplier.email || supplier.contact_email || "",
      phone: supplier.phone || "",
      country: supplier.country || country.trim(),
      city: supplier.city || city.trim(),
      capabilities: (supplier.capabilities || []).join(", "),
      quality_score: String(
        supplier.rating !== null && supplier.rating !== undefined
          ? Math.round(Number(supplier.rating) * 20)
          : Number(supplier.quality_score || 80)
      ),
      reliability_score: String(supplier.reliability_score ?? 80),
      notes: supplier.notes || ""
    });
    setActiveForm("supplier");
  };

  const closeSupplierForm = () => {
    setEditingSupplierId("");
    setSupplierForm(EMPTY_SUPPLIER_FORM);
    setActiveForm("");
  };

  const quoteTotals = useMemo(() => {
    const quantity = quoteLineItems.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
    const total = quoteLineItems.reduce(
      (sum, item) => sum + Number(item.quantity || 0) * Number(item.unit_price || 0),
      0
    );
    return { quantity, total, weightedUnitPrice: quantity ? total / quantity : 0 };
  }, [quoteLineItems]);
  const editingQuoteRecord = data.supplier_quotes.find((row) => row.id === editingQuoteId);
  const quoteMissingPriceCount = quoteLineItems.filter((line) => Number(line.unit_price || 0) <= 0).length;
  const quoteHasSourceFile = Boolean(quoteFile || editingQuoteRecord?.payload?.supplier_quote_file);
  const quoteCanSave = Boolean(
    quoteForm.rfq_batch_id &&
    quoteForm.supplier_id &&
    quoteForm.quote_code.trim() &&
    quoteHasSourceFile &&
    quoteImport?.status !== "error" &&
    quoteLineItems.length &&
    quoteMissingPriceCount === 0 &&
    Number(quoteForm.lead_time_days || 0) > 0
  );
  const quoteSaveBlockReason = !quoteForm.rfq_batch_id
    ? t("Select an RFQ first.", "请先选择 RFQ。")
    : !quoteForm.supplier_id
      ? t("Select the supplier that returned this quotation.", "请选择回传本报价的供应商。")
      : !quoteForm.quote_code.trim()
        ? t("Enter the supplier quotation number.", "请输入供应商报价编号。")
        : !quoteHasSourceFile
          ? t("Import the supplier's returned RFQ Excel first.", "请先导入供应商回传的 RFQ Excel。")
          : !quoteLineItems.length
            ? t("No RFQ BOM items are available.", "当前 RFQ 没有可录入的 BOM 品项。")
            : quoteMissingPriceCount
              ? t(
                  `Enter a valid unit price for ${quoteMissingPriceCount} remaining BOM item(s).`,
                  `还有 ${quoteMissingPriceCount} 个 BOM 品项需要填写有效单价。`
                )
              : Number(quoteForm.lead_time_days || 0) <= 0
                ? t("Enter a valid lead time.", "请输入有效交期。")
                : "";

  const openQuoteForm = (rfqBatchId = "", supplierId = "") => {
    const supplier = suppliers.find((row) => row.id === supplierId);
    const batch = data.rfq_batches.find((row) => row.id === rfqBatchId);
    const existingQuote = sourcingLatestQuotes.find((quote) => quote.supplier_id === supplierId);
    focusSourcing("buy-revise");
    setQuoteForm((current) => ({
      ...current,
      rfq_batch_id: rfqBatchId,
      supplier_id: supplierId,
      quote_code:
        existingQuote?.quote_code ||
        (batch ? `${batch.rfq_code || "RFQ"}-${supplier?.code || String(supplierId).slice(0, 6).toUpperCase()}` : ""),
      currency: existingQuote?.currency || batch?.currency || current.currency || "USD",
      unit_price: "",
      total_amount: "",
      moq: existingQuote?.moq ?? "",
      lead_time_days: existingQuote?.lead_time_days ?? "",
      payment_terms: existingQuote?.payment_terms || "",
      material_confirmation: existingQuote?.material_confirmation || "",
      validity_until: existingQuote?.validity_until || "",
      risk_notes: existingQuote?.risk_notes || "",
      notes: existingQuote?.notes || "",
      quality_score: supplier?.rating ? Number(supplier.rating) * 20 : "80",
      reliability_score: supplier?.reliability_score || "80"
    }));
    const savedLines = existingQuote?.payload?.line_items;
    setQuoteLineItems(
      savedLines?.length
        ? savedLines.map((line) => ({ ...line, unit_price: String(line.unit_price || "") }))
        : quoteLinesForBatch(batch, project)
    );
    setQuoteFile(null);
    setQuoteImport(null);
    setEditingQuoteId(existingQuote?.id || "");
    setActiveForm("quote");
  };

  const importSupplierRfq = async (file) => {
    if (!file) {
      setQuoteFile(null);
      setQuoteImport(null);
      return;
    }
    if (!quoteForm.rfq_batch_id || !quoteForm.supplier_id) {
      setQuoteImport({
        status: "error",
        message: t("Select the RFQ and supplier before importing Excel.", "请先选择 RFQ 和对应供应商，再导入 Excel。")
      });
      return;
    }

    setQuoteImportBusy(true);
    setQuoteImport(null);
    try {
      const imported = await parseSupplierRfqWorkbook(file);
      if (imported.metadata.project_id && String(imported.metadata.project_id) !== String(projectId)) {
        throw new Error(
          t("This Excel file belongs to another project.", "这份 Excel 属于其他项目，不能录入当前项目。")
        );
      }
      if (imported.metadata.rfq_batch_id && String(imported.metadata.rfq_batch_id) !== String(quoteForm.rfq_batch_id)) {
        throw new Error(t("This Excel file belongs to another RFQ batch.", "这份 Excel 属于其他 RFQ 批次。"));
      }

      if (isOtherVersion(sourcingBatch, imported.metadata))
        throw new Error(t("Different inquiry version.", "报价表与当前询价单版本不符。"));
      const found = matchSupplierReturn({ imported, suppliers });
      if (found && found.supplier.id !== quoteForm.supplier_id)
        throw new Error(t("Supplier mismatch.", "报价表中的供应商与当前选择不一致。"));
      const { lines: nextLines, matchedCount: matched } = mergeImportedQuoteLines(
        quoteLinesForBatch(sourcingBatch, project),
        imported.items
      );
      const deviations = imported.items
        .filter((item) => item.deviation)
        .map((item) => `${item.itemNo}: ${item.deviation}`)
        .join("\n");
      const materialConfirmation =
        imported.materialConfirmation ||
        imported.items
          .filter((item) => item.materialConfirmation)
          .map((item) => `${item.itemNo}: ${item.materialConfirmation}`)
          .join("; ");
      const supportingNotes = [
        imported.deliveryTerms && `Delivery / Incoterm: ${imported.deliveryTerms}`,
        imported.packing && `Packing: ${imported.packing}`,
        imported.notes
      ]
        .filter(Boolean)
        .join("\n");

      setQuoteLineItems(nextLines);
      setQuoteForm((current) => ({
        ...current,
        quote_code: imported.quoteCode || current.quote_code,
        currency: String(imported.currency || current.currency || "USD").toUpperCase(),
        moq: imported.moq || current.moq,
        lead_time_days: imported.leadTimeDays || current.lead_time_days,
        payment_terms: imported.paymentTerms || current.payment_terms,
        material_confirmation: materialConfirmation || current.material_confirmation,
        validity_until: imported.validityUntil || current.validity_until,
        risk_notes: deviations || current.risk_notes,
        notes: supportingNotes || current.notes
      }));
      setQuoteFile(file);
      setQuoteImport({
        status: matched === nextLines.length ? "ready" : "warning",
        fileName: file.name,
        matched,
        itemCount: nextLines.length,
        supplierCompany: imported.supplierCompany,
        totalAmount: imported.totalAmount,
        metadata: imported.metadata,
        parsed: imported,
        message:
          matched === nextLines.length
            ? t("All BOM prices were read. Review them before saving.", "所有 BOM 单价均已读取，请复核后保存。")
            : t(
                `${nextLines.length - matched} BOM price(s) are still missing. Complete them manually.`,
                `仍有 ${nextLines.length - matched} 个 BOM 单价缺失，请手动补齐。`
              )
      });
    } catch (error) {
      setQuoteFile(null);
      setQuoteImport({ status: "error", message: error.message || String(error) });
    } finally {
      setQuoteImportBusy(false);
    }
  };

  const recordBulkSupplierQuotes = async (fileList) => {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    if (!canCollect) {
      setMessage(t("Generate an RFQ before uploading supplier quotations.", "请先生成 RFQ，再上传供应商报价。"));
      return;
    }
    setActiveForm("");
    if (authStatus !== "authenticated") {
      setMessage(t("Sign in with a staff account before uploading quotations.", "请先使用员工账户登录。"));
      return;
    }

    const initialResults = files.map((file) => ({ fileName: file.name, status: "queued", message: "" }));
    setBulkQuoteResults(initialResults);
    setBulkQuoteBusy(true);
    setMessage("");
    const updateResult = (index, patch) =>
      setBulkQuoteResults((current) =>
        current.map((result, resultIndex) => (resultIndex === index ? { ...result, ...patch } : result))
      );

    try {
      const { data: authData, error: authError } = await supabaseClient.auth.getUser();
      if (authError || !authData?.user?.id) throw authError || new Error("Staff session unavailable.");
      const existingBySupplier = new Map(
        sourcingLatestQuotes.filter((quote) => quote.supplier_id).map((quote) => [quote.supplier_id, quote])
      );
      let savedCount = 0;

      for (let index = 0; index < files.length; index += 1) {
        const file = files[index];
        updateResult(index, {
          status: "processing",
          message: t("Reading items, prices and commercial terms...", "正在读取品项、价格和商务条款……")
        });
        try {
          if (file.size > 15 * 1024 * 1024) throw new Error(t("Maximum size is 15 MB.", "每份报价表不能超过 15 MB。"));
          const imported = await parseSupplierRfqWorkbook(file);
          if (imported.metadata.project_id && String(imported.metadata.project_id) !== String(projectId)) {
            throw new Error(t("This quotation belongs to another project.", "报价表属于其他项目。"));
          }
          if (imported.metadata.rfq_batch_id && String(imported.metadata.rfq_batch_id) !== String(sourcingBatch.id)) {
            throw new Error(t("This quotation belongs to another RFQ batch.", "报价表与当前询价批次不符。"));
          }

          if (isOtherVersion(sourcingBatch, imported.metadata))
            throw new Error(t("Different inquiry version.", "报价表与当前询价单版本不符。"));
          const supplierMatch = matchSupplierReturn({
            imported,
            suppliers: invitedSuppliers,
            batch: sourcingBatch,
            fileName: file.name
          });
          if (!supplierMatch) {
            throw new Error(
              t(
                "Check company or email, or import from the supplier row.",
                "未识别到受邀供应商。请检查公司名称或邮箱，或在对应供应商一行单独导入。"
              )
            );
          }

          const baseLines = quoteLinesForBatch(sourcingBatch, project);
          const merged = mergeImportedQuoteLines(baseLines, imported.items);
          if (!merged.lines.length) throw new Error("The approved RFQ has no BOM items to compare.");
          if (merged.missingCount) {
            throw new Error(
              t(
                `${merged.missingCount} item prices missing.`,
                `有 ${merged.missingCount} 项未匹配到价格，请单独导入并复核。`
              )
            );
          }

          const safeName = file.name.replace(/[^a-zA-Z0-9._-]+/g, "-");
          const storagePath = `${authData.user.id}/supplier-quotes/${projectId}/${Date.now()}-${index}-${safeName}`;
          const { error: uploadError } = await supabaseClient.storage.from("intake-files").upload(storagePath, file, {
            contentType: file.type || "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            upsert: false
          });
          if (uploadError) throw uploadError;
          const digest = await window.crypto.subtle.digest("SHA-256", await file.arrayBuffer());
          const sha256 = Array.from(new Uint8Array(digest))
            .map((byte) => byte.toString(16).padStart(2, "0"))
            .join("");
          const uploadedQuote = {
            storage_bucket: "intake-files",
            storage_path: storagePath,
            file_name: file.name,
            mime_type: file.type || "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            size: file.size,
            sha256
          };
          const totals = quoteTotalsFromLines(merged.lines);
          const supplier = supplierMatch.supplier;
          const validityUntil = /^\d{4}-\d{2}-\d{2}/.test(imported.validityUntil || "")
            ? String(imported.validityUntil).slice(0, 10)
            : null;
          const quoteValues = {
            project_id: projectId,
            rfq_batch_id: sourcingBatch.id,
            supplier_id: supplier.id,
            supplier_name: supplier.name,
            quote_code:
              imported.quoteCode ||
              `${sourcingBatch.rfq_code || "RFQ"}-${supplier.code || String(supplier.id).slice(0, 6).toUpperCase()}`,
            currency: String(imported.currency || sourcingBatch.currency || "USD").toUpperCase(),
            unit_price: totals.weightedUnitPrice,
            total_amount: totals.total,
            moq: Number(imported.moq || 0),
            lead_time_days: Number(imported.leadTimeDays || 0),
            payment_terms: imported.paymentTerms || "",
            material_confirmation: imported.materialConfirmation || "",
            validity_until: validityUntil,
            quality_score: supplier.rating ? Number(supplier.rating) * 20 : 80,
            reliability_score: Number(supplier.reliability_score || 80),
            risk_notes: imported.items
              .filter((item) => item.deviation)
              .map((item) => `${item.itemNo || item.itemName}: ${item.deviation}`)
              .join("\n"),
            notes: [
              imported.deliveryTerms && `Delivery / Incoterm: ${imported.deliveryTerms}`,
              imported.packing && `Packing: ${imported.packing}`,
              imported.notes
            ]
              .filter(Boolean)
              .join("\n"),
            received_at: new Date().toISOString(),
            status: "quoted",
            payload: {
              line_items: merged.lines.map((line) => ({
                ...line,
                unit_price: Number(line.unit_price || 0),
                line_total: Number(line.quantity || 0) * Number(line.unit_price || 0)
              })),
              supplier_quote_file: uploadedQuote,
              supplier_return: {
                supplier_company: imported.supplierCompany || supplier.name,
                contact_person: imported.contactPerson || "",
                contact_email: imported.contactEmail || "",
                delivery_terms: imported.deliveryTerms || "",
                packing: imported.packing || "",
                workbook_total: Number(imported.totalAmount || 0)
              },
              rfq_excel_import: {
                template_version: imported.metadata.template_version,
                source_file_name: file.name,
                matched_item_count: merged.matchedCount,
                item_count: merged.lines.length,
                supplier_company: imported.supplierCompany || supplier.name,
                imported_at: new Date().toISOString()
              },
              automated_quote_intake: {
                method: imported.genericFormat ? "generic_excel_table" : "crafton_verified_template",
                supplier_match_score: supplierMatch.score,
                requires_manual_pricing: false
              }
            }
          };

          const existing = existingBySupplier.get(supplier.id);
          let quote;
          if (existing) {
            const { data: updated, error: updateError } = await supabaseClient
              .from("supplier_quotes")
              .update(quoteValues)
              .eq("id", existing.id)
              .eq("updated_at", existing.updated_at)
              .select()
              .single();
            if (updateError) throw updateError;
            quote = updated;
          } else {
            quote = await insert("supplier_quotes", quoteValues);
          }
          existingBySupplier.set(supplier.id, quote);
          await insert("project_files", {
            project_id: projectId,
            stage_id: "S07",
            file_group: "supplier_quote",
            file_name: uploadedQuote.file_name,
            file_path: uploadedQuote.storage_path,
            sha256,
            audit_hash: sha256,
            payload: {
              ...uploadedQuote,
              quote_id: quote.id,
              supplier_id: supplier.id,
              rfq_batch_id: sourcingBatch.id,
              automated: true
            }
          });
          await writeEvent(
            "S07",
            existing ? "supplier_quote_revised" : "supplier_quote_received",
            `${supplier.name} quotation was read and recorded automatically.`,
            {
              supplier_id: supplier.id,
              quote_id: quote.id,
              rfq_batch_id: sourcingBatch.id,
              matched_item_count: merged.matchedCount,
              total_amount: totals.total,
              source_sha256: sha256
            }
          );
          savedCount += 1;
          updateResult(index, {
            status: "saved",
            supplierName: supplier.name,
            totalAmount: totals.total,
            currency: quoteValues.currency,
            message: t("Automatically recorded and ready for comparison.", "已自动录入，可以进行比价。")
          });
        } catch (error) {
          updateResult(index, { status: "error", message: error.message || String(error) });
        }
      }

      if (savedCount) {
        await updateProjectStage(7);
        await loadData();
        setMessage(
          t(
            `${savedCount} supplier quotation(s) were recorded without manual price entry.`,
            `已自动录入 ${savedCount} 份供应商报价，无需逐项填写单价。`
          )
        );
        setCandidateId("");
        if (existingBySupplier.size >= 2) {
          setQuoteAutoAnalyzeToken(`${sourcingBatch.id}:${Date.now()}`);
          if (savedCount === files.length) openSourcing("decide");
        }
      }
    } catch (error) {
      setMessage(error.message || String(error));
    } finally {
      setBulkQuoteBusy(false);
    }
  };

  const submitQuote = (event) => {
    event.preventDefault();
    const supplier = suppliers.find((row) => row.id === quoteForm.supplier_id);
    const existingQuote = data.supplier_quotes.find((row) => row.id === editingQuoteId);
    if (
      !canCollect ||
      quoteForm.rfq_batch_id !== sourcingBatch.id ||
      !invitedSuppliers.some((row) => row.id === supplier?.id)
    )
      return;
    runAction(t("Quotation saved.", "供应商报价已保存。"), async () => {
      if (!quoteFile && !existingQuote?.payload?.supplier_quote_file) {
        throw new Error(
          t(
            "Import the supplier's returned RFQ .xlsx before saving the quotation.",
            "请先导入供应商回传的 RFQ .xlsx，再保存报价。"
          )
        );
      }
      if (!quoteLineItems.length || quoteLineItems.some((line) => Number(line.unit_price || 0) <= 0)) {
        throw new Error(t("Enter a unit price for every BOM item.", "请为每个 BOM 品项填写供应商单价。"));
      }

      let uploadedQuote = null;
      if (quoteFile) {
        if (quoteFile.size > 15 * 1024 * 1024) {
          throw new Error(t("Supplier quote files must be 15 MB or smaller.", "供应商报价文件不能超过 15 MB。"));
        }
        const { data: authData, error: authError } = await supabaseClient.auth.getUser();
        if (authError || !authData?.user?.id) throw authError || new Error("Staff session unavailable.");
        const safeName = quoteFile.name.replace(/[^a-zA-Z0-9._-]+/g, "-");
        const storagePath = `${authData.user.id}/supplier-quotes/${projectId}/${Date.now()}-${safeName}`;
        const { error: uploadError } = await supabaseClient.storage
          .from("intake-files")
          .upload(storagePath, quoteFile, {
            contentType: quoteFile.type || "application/octet-stream",
            upsert: false
          });
        if (uploadError) throw uploadError;
        const digest = await window.crypto.subtle.digest("SHA-256", await quoteFile.arrayBuffer());
        uploadedQuote = {
          storage_bucket: "intake-files",
          storage_path: storagePath,
          file_name: quoteFile.name,
          mime_type: quoteFile.type,
          size: quoteFile.size,
          sha256: Array.from(new Uint8Array(digest))
            .map((byte) => byte.toString(16).padStart(2, "0"))
            .join("")
        };
      }

      const quoteValues = {
        project_id: projectId,
        ...quoteForm,
        supplier_name: supplier?.name || "",
        unit_price: quoteTotals.weightedUnitPrice,
        total_amount: quoteTotals.total,
        moq: Number(quoteForm.moq || 0),
        lead_time_days: Number(quoteForm.lead_time_days || 0),
        quality_score: Number(quoteForm.quality_score || 0),
        reliability_score: Number(quoteForm.reliability_score || 0),
        validity_until: quoteForm.validity_until || null,
        received_at: new Date().toISOString(),
        status: "quoted",
        payload: {
          line_items: quoteLineItems.map((line) => ({
            ...line,
            unit_price: Number(line.unit_price || 0),
            line_total: Number(line.quantity || 0) * Number(line.unit_price || 0)
          })),
          supplier_quote_file: uploadedQuote || existingQuote?.payload?.supplier_quote_file || null,
          supplier_return: quoteImport
            ? {
                supplier_company: quoteImport.parsed?.supplierCompany || "",
                contact_person: quoteImport.parsed?.contactPerson || "",
                contact_email: quoteImport.parsed?.contactEmail || "",
                delivery_terms: quoteImport.parsed?.deliveryTerms || "",
                packing: quoteImport.parsed?.packing || "",
                workbook_total: Number(quoteImport.parsed?.totalAmount || 0)
              }
            : existingQuote?.payload?.supplier_return || null,
          rfq_excel_import: quoteImport
            ? {
                template_version: quoteImport.metadata?.template_version,
                source_file_name: quoteImport.fileName,
                matched_item_count: quoteImport.matched,
                item_count: quoteImport.itemCount,
                supplier_company: quoteImport.supplierCompany,
                imported_at: new Date().toISOString()
              }
            : existingQuote?.payload?.rfq_excel_import || null
        }
      };
      let quote;
      if (editingQuoteId) {
        const { data: updatedQuote, error: updateError } = await supabaseClient
          .from("supplier_quotes")
          .update(quoteValues)
          .eq("id", editingQuoteId)
          .eq("updated_at", existingQuote.updated_at)
          .select()
          .single();
        if (updateError) throw updateError;
        quote = updatedQuote;
      } else {
        quote = await insert("supplier_quotes", quoteValues);
      }
      if (uploadedQuote) {
        await insert("project_files", {
          project_id: projectId,
          stage_id: "S07",
          file_group: "supplier_quote",
          file_name: uploadedQuote.file_name,
          file_path: uploadedQuote.storage_path,
          sha256: uploadedQuote.sha256,
          audit_hash: uploadedQuote.sha256,
          payload: {
            ...uploadedQuote,
            quote_id: quote.id,
            supplier_id: quoteForm.supplier_id,
            rfq_batch_id: quoteForm.rfq_batch_id
          }
        });
      }
      await writeEvent(
        "S07",
        editingQuoteId ? "supplier_quote_revised" : "supplier_quote_received",
        `Quote received from ${supplier?.name || "supplier"}.`,
        {
          supplier_id: quoteForm.supplier_id,
          quote_id: quote.id,
          rfq_batch_id: quoteForm.rfq_batch_id,
          total_amount: quoteTotals.total
        }
      );
      await updateProjectStage(7);
      setCandidateId("");
      if (sourcingLatestQuotes.length + (editingQuoteId ? 0 : 1) >= 2) {
        setQuoteAutoAnalyzeToken(`${sourcingBatch.id}:${Date.now()}`);
        openSourcing("decide");
      }
      setQuoteFile(null);
      setQuoteImport(null);
      setEditingQuoteId("");
    });
  };

  const selectQuote = (quote) => {
    if (
      loading ||
      comparing ||
      projectWinner ||
      quote.id !== candidateId ||
      !canAward(quote, comparison, sourcingBatch)
    )
      return;
    runAction(null, async () => {
      const { error } = await supabaseClient.rpc("confirm_supplier_order", {
        p_project_id: projectId,
        p_batch_id: sourcingBatch.id,
        p_quote_id: quote.id,
        p_analysis_hash: quote.payload.ai_analysis.analysisHash
      });
      if (error) throw error;
      onProjectChanged?.();
      setCandidateId("");
      focusSourcing("workflow-sourcing-decide");
    });
  };

  const submitProduction = (event) => {
    event.preventDefault();
    runAction("Emergency production override saved.", async () => {
      const productionUpdate = data.production_updates.find((row) => row.id === productionForm.production_update_id);
      if (!productionUpdate) throw new Error("Select an existing production work package.");
      const { error } = await supabaseClient
        .from("production_updates")
        .update({
          status: productionForm.status,
          risk_level: productionForm.risk_level,
          notes: productionForm.notes,
          reported_at: new Date().toISOString(),
          progress_percent: Number(productionForm.progress_percent || 0)
        })
        .eq("id", productionUpdate.id)
        .eq("project_id", projectId);
      if (error) throw error;
      const auditPayload = {
        production_update_id: productionUpdate.id,
        process_name: productionUpdate.process_name,
        status: productionForm.status,
        risk_level: productionForm.risk_level,
        progress_percent: Number(productionForm.progress_percent || 0),
        notes: productionForm.notes,
        schedule_date_changed: false
      };
      await writeEvent(
        "S09",
        "production_manual_override",
        `${productionUpdate.process_name}: Cho emergency override saved without changing the approved schedule.`,
        auditPayload
      );
      if (productionForm.risk_level !== "low") {
        await writeEvent("S10", "delay_risk", `${productionUpdate.process_name} risk: ${productionForm.risk_level}.`, {
          risk_level: productionForm.risk_level,
          risk_score: productionForm.risk_level === "high" ? 85 : 55,
          next_action: productionForm.notes
        });
      }
      await updateProjectStage(productionForm.risk_level === "low" ? 9 : 10);
    });
  };

  const submitInspection = (event) => {
    event.preventDefault();
    runAction("Inspection report saved.", async () => {
      await insert("inspection_reports", {
        project_id: projectId,
        stage_id: "S11",
        report_code: `QC-${Date.now().toString().slice(-8)}`,
        ...inspectionForm,
        ai_match_score: Number(inspectionForm.ai_match_score || 0),
        color_score: Number(inspectionForm.color_score || 0),
        geometry_score: Number(inspectionForm.geometry_score || 0),
        issues: valueList(inspectionForm.issues),
        inspected_at: new Date().toISOString()
      });
      await writeEvent(
        "S11",
        "inspection_completed",
        `${inspectionForm.item_name || "Item"} inspection ${inspectionForm.status}.`,
        inspectionForm
      );
      await updateProjectStage(11);
    });
  };

  const approveInspection = (report) => {
    runAction("Inspection approved and project released to packing.", async () => {
      const { error } = await supabaseClient
        .from("inspection_reports")
        .update({ status: "approved" })
        .eq("id", report.id);
      if (error) throw error;
      await insert("approvals", {
        project_id: projectId,
        stage_id: "S11",
        approval_type: "quality_release",
        status: "approved",
        reviewer_name: "Cho",
        reviewed_at: new Date().toISOString(),
        payload: { inspection_report_id: report.id }
      });
      await updateProjectStage(12);
    });
  };

  const submitDocument = (event) => {
    event.preventDefault();
    runAction("Shipment document record saved.", async () => {
      await insert("shipment_documents", {
        project_id: projectId,
        stage_id: "S13",
        ...documentForm,
        uploaded_at: new Date().toISOString()
      });
      await writeEvent(
        "S13",
        "document_checked",
        `${documentForm.document_type}: ${documentForm.status}.`,
        documentForm
      );
      await updateProjectStage(13);
    });
  };

  const submitShipment = (event) => {
    event.preventDefault();
    runAction("Shipment tracking record saved.", async () => {
      await insert("shipments", {
        project_id: projectId,
        ...shipmentForm,
        container_count: Number(shipmentForm.container_count || 0),
        etd: shipmentForm.etd || null,
        eta: shipmentForm.eta || null
      });
      await writeEvent(
        "S14",
        "shipment_update",
        `${shipmentForm.reference_number || "Shipment"}: ${shipmentForm.status}.`,
        {
          location: shipmentForm.current_location,
          eta: shipmentForm.eta,
          carrier: shipmentForm.carrier
        }
      );
      await updateProjectStage(14);
    });
  };

  const submitAdjustment = (event) => {
    event.preventDefault();
    runAction("Quantity and financial adjustment recorded.", async () => {
      const original = Number(adjustmentForm.original_quantity || 0);
      const revised = Number(adjustmentForm.revised_quantity || 0);
      const unitPrice = Number(adjustmentForm.unit_price || 0);
      await insert("quantity_adjustments", {
        project_id: projectId,
        ...adjustmentForm,
        original_quantity: original,
        revised_quantity: revised,
        unit_price: unitPrice,
        financial_impact: (revised - original) * unitPrice
      });
      await writeEvent(
        "S15",
        "quantity_adjusted",
        `${adjustmentForm.item_name}: ${original} to ${revised}.`,
        adjustmentForm
      );
      await updateProjectStage(15);
    });
  };

  const submitHandover = (event) => {
    event.preventDefault();
    runAction("Handover report and approval saved.", async () => {
      const report = await insert("handover_reports", {
        project_id: projectId,
        ...handoverForm,
        accepted_quantity: Number(handoverForm.accepted_quantity || 0),
        signed_at: handoverForm.signed_at || null
      });
      await insert("approvals", {
        project_id: projectId,
        stage_id: "S16",
        approval_type: "client_handover",
        status: handoverForm.status === "accepted" ? "approved" : "needs_action",
        reviewer_name: handoverForm.signed_by,
        notes: handoverForm.issue_summary,
        reviewed_at: handoverForm.signed_at || new Date().toISOString(),
        payload: { handover_report_id: report.id }
      });
      await updateProjectStage(16);
    });
  };

  const archiveProject = () => {
    runAction("Project archive manifest generated with SHA-256 hash.", async () => {
      // Archive counts must cover every stage, including tables not loaded in this view.
      const counts = await Promise.all(
        PROJECT_TABLES.map(async (table) => {
          const { count, error } = await supabaseClient
            .from(table)
            .select("id", { count: "exact", head: true })
            .eq("project_id", projectId);
          if (error) throw error;
          return [table, count || 0];
        })
      );
      const manifest = {
        project_id: projectId,
        project_name: project?.orderId,
        generated_at: new Date().toISOString(),
        record_counts: Object.fromEntries(counts)
      };
      const digest = await window.crypto.subtle.digest(
        "SHA-256",
        new window.TextEncoder().encode(JSON.stringify(manifest))
      );
      const hash = Array.from(new Uint8Array(digest))
        .map((byte) => byte.toString(16).padStart(2, "0"))
        .join("");
      await insert("project_files", {
        project_id: projectId,
        stage_id: "S17",
        file_group: "archive",
        file_name: "project-archive-manifest.json",
        sha256: hash,
        audit_hash: hash,
        payload: manifest
      });
      await writeEvent("S17", "project_archived", `Project archive created: ${hash.slice(0, 12)}.`, { sha256: hash });
      await updateProjectStage(17);
    });
  };

  const projectWinner = data.supplier_quotes.find((quote) => quote.status === "selected");
  const sourcingBatch =
    data.rfq_batches.find((batch) => batch.id === (requestedBatch || projectWinner?.rfq_batch_id)) ||
    data.rfq_batches[0];
  const sourcingLatestQuotes = useMemo(
    () => latestQuotesForBatch(sourcingBatch, data.supplier_quotes),
    [sourcingBatch, data.supplier_quotes]
  );
  const selectedQuote = projectWinner?.rfq_batch_id === sourcingBatch?.id ? projectWinner : null;
  const sentIds = sentSupplierIds(sourcingBatch);
  // Existing manual projects can already have returns without a recorded dispatch.
  const replyIds = sourcingLatestQuotes.map((row) => row.supplier_id).filter(Boolean);
  const trackedIds = [...new Set([...sentIds, ...replyIds])];
  const invitedSuppliers = trackedIds.map((id) => suppliers.find((supplier) => supplier.id === id)).filter(Boolean);
  const comparison = currentComparison(sourcingBatch, sourcingLatestQuotes, data.project_files);
  const sourcingResponseCount = sourcingLatestQuotes.length;
  const pending = release.batchId === sourcingBatch?.id ? release.pending || 0 : 0;
  const canCollect = Boolean(!projectWinner && sourcingBatch && invitedSuppliers.length && !comparing && !release.busy);
  const task = sourcingTask({
    batch: sourcingBatch,
    selected: projectWinner,
    sent: sentIds.length,
    count: sourcingResponseCount,
    comparison,
    pending,
    manualReady: release.manualReady,
    candidate: canAward(
      sourcingLatestQuotes.find((row) => row.id === candidateId),
      comparison,
      sourcingBatch
    ),
    canSelect: sourcingLatestQuotes.some((quote) => canAward(quote, comparison, sourcingBatch))
  });
  const portalActive = sentIds.some((id) => isPortalInvite(sourcingBatch, id));
  const portalReturns =
    portalActive &&
    sourcingLatestQuotes.length >= 2 &&
    sourcingLatestQuotes.some((row) => row.payload?.source === "partner");
  const sourcingView = requestedView || taskPhase[task];
  const openSourcing = (view, id = `workflow-sourcing-${view}`) => {
    setShowSupplierDirectory(false);
    setSourcingView(view);
    focusSourcing(id);
  };
  const followSourcingTask = () => {
    if (task === "production" || task === "intake") return onNavigateFlow?.(task);
    const target = { manual: "send", correct: "collect" }[task] || task;
    openSourcing(taskPhase[task], `buy-${target}`);
  };
  const sourcingBusy = loading || bulkQuoteBusy || quoteImportBusy || comparing || release.busy;
  useEffect(() => {
    if (
      flow !== "sourcing" ||
      !portalActive ||
      sourcingBusy ||
      projectWinner ||
      activeForm ||
      !sourcingBatch ||
      authStatus !== "authenticated"
    )
      return;
    let cancelled = false,
      checking = false;
    const check = async () => {
      if (checking || window.document.hidden) return;
      checking = true;
      try {
        const { data: rows, error } = await supabaseClient
          .from("supplier_quotes")
          .select("id,updated_at,rfq_batch_id,supplier_id")
          .eq("project_id", projectId)
          .eq("rfq_batch_id", sourcingBatch.id);
        if (cancelled || error || !rows) return;
        const latest = latestQuotesForBatch(sourcingBatch, rows);
        if (
          latest.length === sourcingLatestQuotes.length &&
          latest.every((row) =>
            sourcingLatestQuotes.some((old) => old.id === row.id && old.updated_at === row.updated_at)
          )
        )
          return;
        setCandidateId("");
        await loadData();
        onProjectChanged?.();
      } finally {
        checking = false;
      }
    };
    const interval = window.setInterval(check, 30000);
    window.addEventListener("focus", check);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
      window.removeEventListener("focus", check);
    };
  }, [
    flow,
    portalActive,
    sourcingBusy,
    projectWinner,
    activeForm,
    authStatus,
    projectId,
    sourcingBatch,
    sourcingLatestQuotes,
    loadData,
    supabaseClient
  ]);
  const resetAccount = async (supplier) => {
    if (
      !window.confirm(
        t(
          "Reset this company's password for all orders?",
          "重置 " + supplier.name + " 的登录密码？这将使该公司所有项目的旧密码失效。"
        )
      )
    )
      return;
    setLoading(true);
    try {
      const result = await callWorkflowAi(supabaseClient, {
        action: "partner_publish",
        projectId,
        rfqBatchId: sourcingBatch.id,
        supplierIds: [supplier.id],
        reset: true
      });
      setAccounts(result);
      focusSourcing("partner-access");
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  };
  const changeSourcingBatch = (id) => {
    setAccounts(null);
    setShowManualImport(false);
    setRequestedBatch(id);
    setSourcingView("");
    setCandidateId("");
    setRelease({});
    setBulkQuoteResults([]);
    setQuoteAutoAnalyzeToken("");
    setActiveForm("");
    setShowSupplierDirectory(false);
    setMessage("");
  };

  if (!dbConnected)
    return localize(
      <Notice tone="error">
        Supabase is not connected. Configure the live database before testing this workspace.
      </Notice>
    );
  if (!projectId)
    return localize(
      <Notice tone="error">
        Select a customer project with a real Supabase project ID before entering operational data.
      </Notice>
    );

  const statusBanner = (
    <>
      {authStatus === "anonymous" && (
        <Notice tone="error">
          Demo staff login is read-only. Sign in with a Supabase staff email and password to create RFQs, quotes,
          suppliers, production records and shipping records.
        </Notice>
      )}
      {message && (
        <Notice
          tone={
            /saved|approved|recorded|generated|sent|已保存|已批准|已记录|已生成|已发送|已刷新|已放行|已自动录入|已修改/i.test(
              message
            )
              ? "success"
              : "error"
          }
        >
          {message}
        </Notice>
      )}
      {missingTables.length > 0 && (
        <Notice tone="error">
          Missing Supabase tables: {missingTables.join(", ")}. Apply the latest migrations before testing.
        </Notice>
      )}
    </>
  );

  if (flow === "sourcing") {
    const records = data.project_files.filter((file) =>
      [
        "rfq_document",
        "rfq_dispatch",
        "rfq_partner",
        "rfq_excel",
        "rfq_pdf",
        "supplier_quote",
        "quote_analysis"
      ].includes(file.file_group)
    );
    return localize(
      <div className="admin-ops-workspace sourcing-next-workspace workflow-next-workspace buy-workspace">
        {statusBanner}
        {authStatus === "checking" ? <Notice>{t("Loading inquiry…", "正在读取询价单…")}</Notice> : null}
        {authStatus === "authenticated" && (
          <>
            <SourcingGuide
              t={t}
              project={project}
              batches={data.rfq_batches}
              batch={sourcingBatch}
              onBatch={changeSourcingBatch}
              task={task}
              view={sourcingView}
              onView={(view) => {
                setSourcingView(view);
                setShowSupplierDirectory(false);
              }}
              onNext={followSourcingTask}
              sent={sentIds.length}
              pending={pending}
              count={sourcingResponseCount}
              selected={selectedQuote}
              manual={release.manual}
              portal={release.portal || portalActive}
              comparison={comparison}
              loading={sourcingBusy}
              refresh={() => loadData()}
            />

            {accounts && (
              <section className="buy-order" id="partner-access" tabIndex={-1}>
                <strong>{t("Supplier access", "供应商登录资料")}</strong>
                <p>
                  {t(
                    "Share the address privately. New passwords are displayed once. Existing logins are unchanged.",
                    "请分别告知各家公司网址和自己的登录资料。临时密码仅本次显示，首次登录需要修改。"
                  )}
                </p>
                <code>{accounts.origin}</code>
                {accounts.accounts.map((account) => (
                  <div className="buy-inline" key={account.id}>
                    <b>{account.name}</b>
                    <code>{account.temporaryPassword || t("Existing password", "沿用原密码")}</code>
                    <button
                      type="button"
                      className="buy-secondary"
                      onClick={async (e) => {
                        const button = e.currentTarget;
                        try {
                          await window.navigator.clipboard.writeText(
                            [accounts.origin, account.name, account.temporaryPassword].filter(Boolean).join("\n")
                          );
                          button.textContent = t("Copied", "已复制");
                        } catch {
                          setMessage(t("Copy manually.", "请手动复制。"));
                        }
                      }}
                    >
                      {t("Copy these details", "复制这家资料")}
                    </button>
                  </div>
                ))}
                <button type="button" className="buy-primary" onClick={() => setAccounts(null)}>
                  {t("Dismiss", "已保存，隐藏登录资料")}
                </button>
              </section>
            )}
            <div className="admin-ops-grid sourcing-next-grid">
              <StageSection
                stage="SUPPLIERS"
                title="Supplier directory"
                status={t(`${suppliers.length} suppliers`, `${suppliers.length} 家`)}
                description="Reusable supplier contacts, capability tags and performance scores."
                wide
                hidden={!showSupplierDirectory}
                className="sourcing-next-panel sourcing-next-supplier-panel"
                actions={
                  <>
                    <button
                      type="button"
                      id="buy-directory"
                      onClick={() => {
                        closeSupplierForm();
                        openSourcing("prepare", "buy-invite");
                      }}
                    >
                      {t("Back to selection", "返回选择")}
                    </button>
                    <button
                      onClick={() =>
                        activeForm === "supplier" && !editingSupplierId ? closeSupplierForm() : openSupplierForm()
                      }
                    >
                      {activeForm === "supplier" && !editingSupplierId
                        ? t("Close form", "关闭表单")
                        : t("Add supplier", "新增供应商")}
                    </button>
                  </>
                }
              >
                {activeForm === "supplier" && (
                  <form className="admin-ops-form" onSubmit={submitSupplier}>
                    <div className="supplier-form-heading">
                      <div>
                        <span>
                          {editingSupplierId ? t("EDIT SUPPLIER", "修改供应商资料") : t("NEW SUPPLIER", "新增供应商")}
                        </span>
                        <strong>
                          {release.portal
                            ? t("Use a unique company name for login.", "用唯一的公司全称登录工作台。")
                            : editingSupplierId
                              ? t(
                                  "Update the factory contact and portal login email",
                                  "修改工厂联系人及生产工作台登录邮箱"
                                )
                              : t("Create a reusable supplier record", "建立可重复使用的供应商资料")}
                        </strong>
                      </div>
                      {editingSupplierId && (
                        <button type="button" onClick={closeSupplierForm}>
                          {t("Cancel editing", "取消修改")}
                        </button>
                      )}
                    </div>
                    <Field label="Supplier name">
                      <input
                        required
                        value={supplierForm.name}
                        onChange={(e) => setSupplierForm({ ...supplierForm, name: e.target.value })}
                      />
                    </Field>
                    <Field label="Supplier code">
                      <input
                        value={supplierForm.code}
                        onChange={(e) => setSupplierForm({ ...supplierForm, code: e.target.value })}
                      />
                    </Field>
                    <Field label="Category">
                      <input
                        value={supplierForm.category}
                        onChange={(e) => setSupplierForm({ ...supplierForm, category: e.target.value })}
                      />
                    </Field>
                    <Field label="Capabilities">
                      <input
                        placeholder="chairs, upholstery, metalwork"
                        value={supplierForm.capabilities}
                        onChange={(e) => setSupplierForm({ ...supplierForm, capabilities: e.target.value })}
                      />
                    </Field>
                    <Field label="Contact">
                      <input
                        value={supplierForm.contact_name}
                        onChange={(e) => setSupplierForm({ ...supplierForm, contact_name: e.target.value })}
                      />
                    </Field>
                    <Field label={release.portal ? t("Email (optional)", "邮箱（选填）") : "Email"}>
                      <input
                        type="email"
                        required={!release.portal}
                        value={supplierForm.contact_email}
                        onChange={(e) => setSupplierForm({ ...supplierForm, contact_email: e.target.value })}
                      />
                    </Field>
                    <Field label="Phone">
                      <input
                        value={supplierForm.phone}
                        onChange={(e) => setSupplierForm({ ...supplierForm, phone: e.target.value })}
                      />
                    </Field>
                    <Field label="Country / city">
                      <input
                        value={`${supplierForm.country}${supplierForm.city ? ` / ${supplierForm.city}` : ""}`}
                        onChange={(e) => {
                          const [country, city = ""] = e.target.value.split("/");
                          setSupplierForm({ ...supplierForm, country: country.trim(), city: city.trim() });
                        }}
                      />
                    </Field>
                    <Field label="Quality score">
                      <input
                        type="number"
                        min="0"
                        max="100"
                        value={supplierForm.quality_score}
                        onChange={(e) => setSupplierForm({ ...supplierForm, quality_score: e.target.value })}
                      />
                    </Field>
                    <Field label="Reliability">
                      <input
                        type="number"
                        min="0"
                        max="100"
                        value={supplierForm.reliability_score}
                        onChange={(e) => setSupplierForm({ ...supplierForm, reliability_score: e.target.value })}
                      />
                    </Field>
                    <Field label="Notes" wide>
                      <textarea
                        value={supplierForm.notes}
                        onChange={(e) => setSupplierForm({ ...supplierForm, notes: e.target.value })}
                      />
                    </Field>
                    <div className="admin-ops-form-actions">
                      <button type="button" onClick={closeSupplierForm} disabled={loading}>
                        {t("Cancel", "取消")}
                      </button>
                      <button className="btn-premium" disabled={loading}>
                        {editingSupplierId
                          ? t("Save supplier changes", "保存供应商修改")
                          : t("Save supplier", "保存供应商")}
                      </button>
                    </div>
                  </form>
                )}
                {suppliers.length ? (
                  <div className="admin-table-wrap">
                    <table className="admin-mini-table">
                      <thead>
                        <tr>
                          <th>Supplier</th>
                          <th>Capabilities</th>
                          <th>Contact</th>
                          <th>Quality</th>
                          <th>Reliability</th>
                          <th>{t("Actions", "操作")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {suppliers.map((supplier) => (
                          <tr key={supplier.id}>
                            <td>
                              <strong>{supplier.name}</strong>
                              <br />
                              <small>{supplier.code || supplier.category || "-"}</small>
                            </td>
                            <td>{(supplier.capabilities || []).join(", ") || "-"}</td>
                            <td>
                              {supplier.contact_person || "-"}
                              <br />
                              <small>{supplier.email || supplier.phone}</small>
                            </td>
                            <td>{supplier.rating ? Math.round(Number(supplier.rating) * 20) : "-"}</td>
                            <td>{supplier.reliability_score || "-"}</td>
                            <td>
                              <button type="button" onClick={() => openSupplierForm(supplier)}>
                                {t("Edit details", "修改资料")}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <Empty>No suppliers yet. Add the first supplier before creating an RFQ.</Empty>
                )}
              </StageSection>

              <StageSection
                stage="S06"
                panelId="workflow-sourcing-prepare"
                tabId="workflow-sourcing-tab-prepare"
                title={t("Suppliers and inquiry", "供应商与询价单")}
                description={
                  release.portal
                    ? t(
                        "Only invited companies can view the inquiry.",
                        "核实公司名称后发布，只有受邀公司能查看询价单。"
                      )
                    : t(
                        "Only checked recipients will receive this inquiry.",
                        "请核实供应商和邮箱，只向勾选的收件人发送。"
                      )
                }
                actions={
                  <button
                    type="button"
                    onClick={() => {
                      setActiveForm("");
                      setShowSupplierDirectory(true);
                      focusSourcing("buy-directory");
                    }}
                  >
                    {t("Manage suppliers", "管理供应商")}
                  </button>
                }
                wide
                hidden={sourcingView !== "prepare" || showSupplierDirectory}
                className="sourcing-next-panel sourcing-next-prepare-panel"
              >
                {!sourcingBatch ? (
                  <button className="buy-secondary" type="button" onClick={() => onNavigateFlow?.("intake")}>
                    {t("Create inquiry in order intake", "返回接收客户订单，建立询价单")}
                  </button>
                ) : (
                  <AiRfqWorkspace
                    key={sourcingBatch.id}
                    batch={sourcingBatch}
                    sentIds={sentIds}
                    replyIds={replyIds}
                    locked={Boolean(projectWinner)}
                    onProgress={setRelease}
                    onAccounts={setAccounts}
                    onSent={(viaPortal) => openSourcing("collect", viaPortal ? "partner-access" : "buy-collect")}
                    lang={lang}
                    project={project}
                    supabaseClient={supabaseClient}
                    projectFiles={data.project_files}
                    intakeFiles={data.intake_files}
                    intakeJobs={data.intake_jobs.filter(activeProjectJob)}
                    specifications={project?.specifications || []}
                    suppliers={suppliers}
                    onChanged={loadData}
                  />
                )}
              </StageSection>

              <StageSection
                stage="S07"
                panelId="workflow-sourcing-collect"
                tabId="workflow-sourcing-tab-collect"
                title={t("Supplier replies", "回收供应商报价")}
                description={
                  portalActive
                    ? t("Comparison starts after two companies reply.", "收到两家报价后自动比价。")
                    : t(
                        "Upload returned Excel files together. Comparison starts after two suppliers reply.",
                        "可一次上传多份 Excel。收到两家报价后自动比价。"
                      )
                }
                wide
                hidden={sourcingView !== "collect" || showSupplierDirectory}
                className="sourcing-next-panel sourcing-next-collect-panel"
              >
                {!trackedIds.length && !projectWinner && (
                  <div className="buy-inline">
                    <span>
                      {release.portal
                        ? t("Publish the inquiry first.", "请先选择供应商并发布询价。")
                        : t(
                            "Send the inquiry or record manual delivery first.",
                            "请先发送询价单，已自行发信的请先登记。"
                          )}
                    </span>
                    <button type="button" className="buy-secondary" onClick={() => openSourcing("prepare")}>
                      {release.portal ? t("Publish inquiry", "前往发布询价") : t("Go to inquiry", "前往发送询价")}
                    </button>
                  </div>
                )}
                {!!trackedIds.length && (
                  <>
                    {!projectWinner && portalActive && (
                      <div className="buy-inline" id="buy-collect" tabIndex={-1}>
                        <span>
                          {t("Portal replies appear here automatically.", "供应商提交后，报价会自动显示在下方。")}
                        </span>
                        <button
                          type="button"
                          className="buy-link"
                          onClick={() => setShowManualImport(!showManualImport)}
                        >
                          {showManualImport
                            ? t("Hide manual import", "收起补录")
                            : t("Import an Excel file", "补录其他报价")}
                        </button>
                      </div>
                    )}
                    {!projectWinner && (!portalActive || showManualImport) && (
                      <section
                        className="bulk-quote-intake"
                        id={portalActive ? undefined : "buy-collect"}
                        tabIndex={-1}
                      >
                        <label
                          className={
                            canCollect && !sourcingBusy ? "bulk-quote-dropzone" : "bulk-quote-dropzone disabled"
                          }
                        >
                          <input
                            type="file"
                            multiple
                            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                            disabled={!canCollect || sourcingBusy}
                            onChange={(event) => {
                              recordBulkSupplierQuotes(event.target.files);
                              event.target.value = "";
                            }}
                          />
                          <strong>
                            {bulkQuoteBusy
                              ? t("We are reading quotations...", "正在读取报价……")
                              : t("Upload supplier workbooks", "上传回传报价表")}
                          </strong>
                          <small>{t("Excel .xlsx · up to 15 MB each", "Excel .xlsx · 每份不超过 15 MB")}</small>
                        </label>
                        {bulkQuoteResults.length > 0 && (
                          <div className="bulk-quote-results">
                            {bulkQuoteResults.map((result, index) => (
                              <article key={`${result.fileName}-${index}`} data-status={result.status}>
                                <div>
                                  <strong>{result.fileName}</strong>
                                  <span>{result.supplierName || result.message}</span>
                                </div>
                                <b>
                                  {result.status === "saved"
                                    ? money(result.totalAmount, result.currency)
                                    : result.status === "processing"
                                      ? t("Reading...", "读取中……")
                                      : result.status === "error"
                                        ? t("Needs review", "需要复核")
                                        : t("Queued", "等待处理")}
                                </b>
                                {result.supplierName && <small>{result.message}</small>}
                              </article>
                            ))}
                          </div>
                        )}
                      </section>
                    )}
                    <div className="buy-tracker">
                      <div className="buy-inline">
                        <strong>{t("Responses", "回传进度")}</strong>
                        <span>
                          {t("Due", "截止")} {shortDate(sourcingBatch?.due_at)}
                        </span>
                      </div>
                      {invitedSuppliers.map((supplier) => {
                        const quote = sourcingLatestQuotes.find((q) => q.supplier_id === supplier.id);
                        const overdue =
                          sentIds.includes(supplier.id) &&
                          sourcingBatch.due_at &&
                          new Date(sourcingBatch.due_at) < new Date();
                        return (
                          <div className="buy-reply" key={supplier.id}>
                            <span>
                              <strong>{supplier.name}</strong>
                              <small>
                                {isPortalInvite(sourcingBatch, supplier.id)
                                  ? quote?.payload?.source === "partner"
                                    ? t("Portal reply", "工作台回传") + " · " + shortDate(quote.received_at)
                                    : t("Portal invitation", "已开放工作台")
                                  : supplierEmail(supplier)}
                              </small>
                              {quote?.payload?.source === "partner" &&
                                quote.payload.supplier_quote_file?.storage_path && (
                                  <button
                                    type="button"
                                    className="buy-link"
                                    onClick={() =>
                                      reopenRfqFile({
                                        id: quote.id,
                                        file_name: quote.payload.supplier_quote_file.file_name,
                                        file_path: quote.payload.supplier_quote_file.storage_path,
                                        payload: quote.payload.supplier_quote_file
                                      })
                                    }
                                  >
                                    {t("Download original", "下载回传原表")}
                                  </button>
                                )}
                            </span>
                            <span>
                              {quote
                                ? money(quote.total_amount, quote.currency)
                                : overdue
                                  ? t("Overdue", "已逾期")
                                  : t("Awaiting reply", "待回传")}
                            </span>
                            {!projectWinner &&
                              (quote || !isPortalInvite(sourcingBatch, supplier.id) || showManualImport) && (
                                <button
                                  type="button"
                                  className="buy-secondary"
                                  disabled={sourcingBusy}
                                  aria-label={t(`Review ${supplier.name}`, `复核 ${supplier.name}`)}
                                  onClick={() => openQuoteForm(sourcingBatch.id, supplier.id)}
                                >
                                  {quote ? t("Review", "复核") : t("Import", "单独导入")}
                                </button>
                              )}
                          </div>
                        );
                      })}
                    </div>
                    {portalActive && !projectWinner && (
                      <details className="buy-portal-accounts">
                        <summary>{t("Manage workspace logins", "管理工作台账号")}</summary>
                        <p>
                          {t(
                            "Reset only if a supplier has lost access. This affects every order for that company.",
                            "仅在供应商忘记密码时重置。重置会影响这家公司的所有订单。"
                          )}
                        </p>
                        {invitedSuppliers
                          .filter((s) => isPortalInvite(sourcingBatch, s.id))
                          .map((supplier) => (
                            <div className="buy-inline" key={supplier.id}>
                              <strong>{supplier.name}</strong>
                              <button
                                type="button"
                                className="buy-link"
                                disabled={sourcingBusy}
                                onClick={() => resetAccount(supplier)}
                              >
                                {t("Reset password", "重置登录密码")}
                              </button>
                            </div>
                          ))}
                      </details>
                    )}
                    {activeForm === "quote" && !projectWinner && (
                      <form id="buy-revise" tabIndex={-1} className="admin-ops-form" onSubmit={submitQuote}>
                        <strong className="wide">
                          {invitedSuppliers.find((row) => row.id === quoteForm.supplier_id)?.name} ·{" "}
                          {sourcingBatch.rfq_code}
                        </strong>
                        <Field label="Quote code">
                          <input
                            required
                            value={quoteForm.quote_code}
                            onChange={(e) => setQuoteForm({ ...quoteForm, quote_code: e.target.value })}
                          />
                        </Field>
                        <Field label="Currency">
                          <select
                            value={quoteForm.currency}
                            onChange={(e) => setQuoteForm({ ...quoteForm, currency: e.target.value })}
                          >
                            <option>USD</option>
                            <option>CNY</option>
                            <option>GBP</option>
                            <option>EUR</option>
                            <option>HKD</option>
                          </select>
                        </Field>
                        <section className="quote-return-import wide">
                          <div className="quote-return-import-heading">
                            <div>
                              <span>STEP 1 · SUPPLIER RETURN</span>
                              <strong>{t("Import the returned RFQ Excel", "导入供应商回传的 RFQ Excel")}</strong>
                              <small>
                                {quoteForm.supplier_id
                                  ? t(
                                      `This file will be recorded under ${suppliers.find((row) => row.id === quoteForm.supplier_id)?.name || "the selected supplier"}.`,
                                      `这份文件将录入到 ${suppliers.find((row) => row.id === quoteForm.supplier_id)?.name || "当前供应商"} 名下。`
                                    )
                                  : t("Choose a supplier above first.", "请先在上方选择对应供应商。")}
                              </small>
                            </div>
                            <label className={quoteForm.rfq_batch_id && quoteForm.supplier_id ? "" : "disabled"}>
                              <input
                                type="file"
                                accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                                disabled={!quoteForm.rfq_batch_id || !quoteForm.supplier_id || quoteImportBusy}
                                onChange={(event) => importSupplierRfq(event.target.files?.[0] || null)}
                              />
                              <span>
                                {quoteImportBusy
                                  ? t("Reading Excel...", "正在读取 Excel...")
                                  : t("Choose .xlsx", "选择 .xlsx")}
                              </span>
                            </label>
                          </div>
                          {quoteImport && (
                            <div className="quote-import-result" data-status={quoteImport.status}>
                              <strong>{quoteImport.fileName || t("Import check", "导入检查")}</strong>
                              <span>{quoteImport.message}</span>
                              {quoteImport.status !== "error" && (
                                <small>
                                  {t(
                                    `${quoteImport.matched}/${quoteImport.itemCount} items priced · ${money(quoteImport.totalAmount, quoteForm.currency)}`,
                                    `已读取 ${quoteImport.matched}/${quoteImport.itemCount} 个品项 · ${money(quoteImport.totalAmount, quoteForm.currency)}`
                                  )}
                                </small>
                              )}
                            </div>
                          )}
                        </section>
                        <div className="quote-line-editor wide">
                          <div>
                            <strong>{t("BOM item pricing", "BOM 逐项报价")}</strong>
                            <span>
                              {t(
                                "Enter the supplier's unit price for every requested item.",
                                "请录入供应商对每个品项的单价。"
                              )}
                            </span>
                          </div>
                          <div className="admin-table-wrap">
                            <table className="admin-mini-table">
                              <thead>
                                <tr>
                                  <th>#</th>
                                  <th>{t("Item", "品项")}</th>
                                  <th>{t("Qty", "数量")}</th>
                                  <th>{t("Unit price", "单价")}</th>
                                  <th>{t("Line total", "小计")}</th>
                                </tr>
                              </thead>
                              <tbody>
                                {quoteLineItems.map((line, index) => (
                                  <tr key={line.item_id}>
                                    <td>{line.item_no}</td>
                                    <td>
                                      <strong>{line.item_name}</strong>
                                    </td>
                                    <td>
                                      {line.quantity} {line.unit}
                                    </td>
                                    <td>
                                      <input
                                        required
                                        type="number"
                                        min="0.01"
                                        step="0.01"
                                        value={line.unit_price}
                                        onChange={(event) =>
                                          setQuoteLineItems((current) =>
                                            current.map((item, itemIndex) =>
                                              itemIndex === index ? { ...item, unit_price: event.target.value } : item
                                            )
                                          )
                                        }
                                      />
                                    </td>
                                    <td>
                                      {money(
                                        Number(line.quantity || 0) * Number(line.unit_price || 0),
                                        quoteForm.currency
                                      )}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                              <tfoot>
                                <tr>
                                  <th colSpan="3">{t("Comparable total", "可比总价")}</th>
                                  <th>
                                    {money(quoteTotals.weightedUnitPrice, quoteForm.currency)} / {t("unit", "件")}
                                  </th>
                                  <th>{money(quoteTotals.total, quoteForm.currency)}</th>
                                </tr>
                              </tfoot>
                            </table>
                          </div>
                        </div>
                        <Field label="MOQ">
                          <input
                            type="number"
                            min="0"
                            value={quoteForm.moq}
                            onChange={(e) => setQuoteForm({ ...quoteForm, moq: e.target.value })}
                          />
                        </Field>
                        <Field label="Lead time (days)">
                          <input
                            required
                            type="number"
                            min="1"
                            value={quoteForm.lead_time_days}
                            onChange={(e) => setQuoteForm({ ...quoteForm, lead_time_days: e.target.value })}
                          />
                        </Field>
                        <Field label="Payment terms">
                          <input
                            value={quoteForm.payment_terms}
                            onChange={(e) => setQuoteForm({ ...quoteForm, payment_terms: e.target.value })}
                          />
                        </Field>
                        <Field label="Valid until">
                          <input
                            type="date"
                            value={quoteForm.validity_until}
                            onChange={(e) => setQuoteForm({ ...quoteForm, validity_until: e.target.value })}
                          />
                        </Field>
                        <Field label="Material confirmation">
                          <input
                            value={quoteForm.material_confirmation}
                            onChange={(e) => setQuoteForm({ ...quoteForm, material_confirmation: e.target.value })}
                          />
                        </Field>
                        <Field label="Risk notes">
                          <input
                            value={quoteForm.risk_notes}
                            onChange={(e) => setQuoteForm({ ...quoteForm, risk_notes: e.target.value })}
                          />
                        </Field>
                        <Field label={t("Internal notes", "内部备注")} wide>
                          <textarea
                            value={quoteForm.notes}
                            onChange={(event) => setQuoteForm({ ...quoteForm, notes: event.target.value })}
                          />
                        </Field>
                        <div className="admin-ops-form-actions">
                          <button
                            type="button"
                            onClick={() => {
                              setActiveForm("");
                              setQuoteImport(null);
                              setQuoteFile(null);
                            }}
                            disabled={loading || quoteImportBusy}
                          >
                            {t("Cancel", "取消")}
                          </button>
                          {quoteSaveBlockReason && (
                            <small className="admin-form-hint error">{quoteSaveBlockReason}</small>
                          )}
                          <button
                            className="btn-premium"
                            disabled={loading || quoteImportBusy || !quoteCanSave}
                            title={
                              quoteSaveBlockReason ||
                              t("Save this supplier return for comparison.", "保存供应商回传并进入比价。")
                            }
                          >
                            {t("Save supplier return", "保存供应商回传")}
                          </button>
                        </div>
                      </form>
                    )}
                  </>
                )}
              </StageSection>

              <StageSection
                stage="S08"
                panelId="workflow-sourcing-decide"
                tabId="workflow-sourcing-tab-decide"
                title={selectedQuote ? t("Order summary", "中选订单摘要") : t("Compare and confirm", "比价与确认订单")}
                description={
                  !selectedQuote &&
                  t(
                    "Check totals, lead time and risks before confirming.",
                    "结合总价、交期和风险选择供应商，推荐结果仅供参考。"
                  )
                }
                wide
                hidden={sourcingView !== "decide" || showSupplierDirectory}
                className="sourcing-next-panel sourcing-next-decision-panel"
              >
                {sourcingBatch ? (
                  <AiQuoteComparison
                    key={sourcingBatch.id}
                    lang={lang}
                    project={project}
                    supabaseClient={supabaseClient}
                    batch={sourcingBatch}
                    batchQuotes={sourcingLatestQuotes}
                    result={comparison}
                    projectFiles={data.project_files}
                    autoAnalyzeToken={
                      portalReturns
                        ? `${sourcingBatch.id}:${sourcingLatestQuotes
                            .map((row) => row.id + "-" + row.received_at)
                            .sort()
                            .join(",")}`
                        : quoteAutoAnalyzeToken
                    }
                    onChanged={loadData}
                    candidateId={candidateId}
                    onCandidate={setCandidateId}
                    onConfirm={selectQuote}
                    onCollect={() => openSourcing("collect")}
                    selected={selectedQuote}
                    locked={Boolean(loading || projectWinner || bulkQuoteBusy || quoteImportBusy)}
                    onBusy={setComparing}
                  />
                ) : (
                  <Empty>{t("Create the inquiry in order intake first.", "请先在接收客户订单页建立询价单。")}</Empty>
                )}
              </StageSection>
            </div>
            <div className="sourcing-next-disclosures">
              <details>
                <summary>
                  <span>
                    <strong>{t("RFQ and quote records", "询价与报价文件")}</strong>
                    <small>{t(`${records.length} records`, `${records.length} 份记录`)}</small>
                  </span>
                  <b aria-hidden="true">›</b>
                </summary>
                <div className="sourcing-next-record-list">
                  {records.map((file) => (
                    <div key={file.id}>
                      <span>{String(file.file_group || "FILE").replaceAll("_", " ")}</span>
                      <strong>{file.file_name || "-"}</strong>
                      <small>{shortDate(file.created_at)}</small>
                      {file.file_path &&
                        ["rfq_excel", "rfq_partner", "rfq_pdf", "supplier_quote"].includes(file.file_group) && (
                          <button type="button" disabled={Boolean(openingRfqFile)} onClick={() => reopenRfqFile(file)}>
                            {t("Download", "下载文件")}
                          </button>
                        )}
                    </div>
                  ))}
                  {!records.length && <Empty>{t("No sourcing records yet.", "当前还没有采购文件记录。")}</Empty>}
                </div>
              </details>
              <details>
                <summary>
                  <span>
                    <strong>{t("Sourcing activity", "采购活动记录")}</strong>
                    <small>
                      {t(
                        `${data.workflow_events.filter((event) => ["S06", "S07", "S08"].includes(event.stage_id)).length} events`,
                        `${data.workflow_events.filter((event) => ["S06", "S07", "S08"].includes(event.stage_id)).length} 条事件`
                      )}
                    </small>
                  </span>
                  <b aria-hidden="true">›</b>
                </summary>
                <div className="sourcing-next-record-list">
                  {data.workflow_events
                    .filter((event) => ["S06", "S07", "S08"].includes(event.stage_id))
                    .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0))
                    .map((event) => (
                      <div key={event.id}>
                        <span>{event.stage_id}</span>
                        <strong>
                          {lang === "Cn" ? event.message_cn || event.message_en : event.message_en || event.message_cn}
                        </strong>
                        <small>{shortDate(event.created_at)}</small>
                      </div>
                    ))}
                  {!data.workflow_events.some((event) => ["S06", "S07", "S08"].includes(event.stage_id)) && (
                    <Empty>{t("No sourcing activity yet.", "当前还没有采购活动记录。")}</Empty>
                  )}
                </div>
              </details>
            </div>
          </>
        )}
      </div>
    );
  }

  if (flow === "production") {
    const overview = productionOverview(data);
    const riskUpdates = overview.risks;
    const view = operationsSelection.scope === operationsScope ? operationsSelection.view : overview.suggestedView;
    const monitoring = overview.monitored.length > 0;
    const action = !overview.supplier
      ? {
          title: t("Supplier selection comes first", "请先确认生产供应商"),
          detail: t(
            "Approve the winning quote before preparing production access and work packages.",
            "先批准中选报价，再准备生产权限与工序。"
          ),
          label: t("Review supplier selection", "审核供应商选择"),
          onClick: onNavigateFlow ? () => onNavigateFlow("sourcing") : () => openOperationsTask("production")
        }
      : riskUpdates.length
        ? {
            title: t("Production needs attention", "生产事项需要关注"),
            detail: t(
              `${riskUpdates.length} work package(s) need follow-up.`,
              `${riskUpdates.length} 个生产工序需要跟进。`
            ),
            label: t("Review production risks", "查看生产风险"),
            onClick: () => openOperationsTask("risks")
          }
        : overview.inspections.length
          ? {
              title: t("Review quality and release", "查看质检与放行"),
              detail: t(
                "Check inspection results and the remaining approval decisions.",
                "检查质检结果与尚待处理的批准事项。"
              ),
              label: t("Review inspections", "查看质检报告"),
              onClick: () => openOperationsTask("quality")
            }
          : {
              title: monitoring
                ? t("Review factory progress", "查看工厂进度")
                : t("Prepare production release", "准备生产放行"),
              detail: monitoring
                ? t("Check the latest factory evidence and work-package progress.", "查看最新工厂凭证和工序进度。")
                : t("Review shop drawings, work packages and the supplier schedule.", "审核施工图、工序与供应商排程。"),
              label: monitoring
                ? t("View production progress", "查看生产进度")
                : t("Review production setup", "查看生产准备"),
              onClick: () => openOperationsTask("production")
            };
    return localize(
      <div className="admin-ops-workspace sourcing-next-workspace workflow-next-workspace workflow-production-workspace">
        {statusBanner}
        <WorkflowOverview
          lang={lang}
          project={project}
          kicker={t("PRODUCTION · S09–S11", "生产工作区 · S09–S11")}
          description={t(
            "Prepare the factory, follow production evidence and approve quality before shipment.",
            "准备工厂生产、跟进工序凭证，并在出货前完成品质放行。"
          )}
          loading={loading || authStatus === "checking"}
          onRefresh={loadData}
          action={action}
          panelPrefix="workflow-production"
          view={view}
          onViewChange={chooseOperationsView}
          metrics={[
            {
              value: overview.progress === null ? "—" : `${overview.progress}%`,
              label: t("REPORTED PROGRESS", "上报进度"),
              detail: t("Supplier-reported · not release approval", "供应商上报 · 不代表已放行")
            },
            { value: overview.tasks.length, label: t("WORK PACKAGES", "生产工序") },
            {
              value: monitoring ? riskUpdates.length : "—",
              label: t("RISK FLAGS", "风险事项"),
              detail: monitoring
                ? t("From approved schedules", "依据已批准排程")
                : t("Awaiting approved schedule", "等待排程获批")
            },
            {
              value: `${overview.approvedInspections}/${overview.inspections.length}`,
              label: t("INSPECTIONS APPROVED", "质检已批准")
            }
          ]}
          phases={[
            {
              id: "production",
              stage: "S09",
              label: t("Production progress", "生产进度"),
              detail: overview.supplier
                ? monitoring
                  ? t("Factory reporting active", "工厂正在上报")
                  : t("Prepare drawings and schedule", "准备施工图与排程")
                : t("Awaiting supplier selection", "等待确认供应商")
            },
            {
              id: "risks",
              stage: "S10",
              label: t("Risks & follow-up", "风险与跟进"),
              detail: monitoring
                ? t(`${riskUpdates.length} recorded risk(s)`, `${riskUpdates.length} 项已记录风险`)
                : t("Monitoring not started", "监测尚未开始")
            },
            {
              id: "quality",
              stage: "S11",
              label: t("Quality & release", "质检与放行"),
              detail: t(
                `${overview.inspections.length} inspection report(s)`,
                `${overview.inspections.length} 份质检报告`
              )
            }
          ]}
        />
        <div className="admin-ops-grid sourcing-next-grid">
          <StageSection
            panelId="workflow-production-production"
            tabId="workflow-production-tab-production"
            hidden={view !== "production"}
            stage="S09"
            title="Production controller"
            status={monitoring ? t("In progress", "生产中") : t("Preparation", "准备中")}
            description={t(
              "Review factory evidence and the approvals needed to move production forward.",
              "查看工厂凭证，以及推进生产所需的审核事项。"
            )}
            wide
          >
            <ProductionControlTower
              lang={lang}
              project={project}
              supabaseClient={supabaseClient}
              suppliers={suppliers}
              quotes={data.supplier_quotes}
              rfqBatches={data.rfq_batches}
              projectFiles={data.project_files}
              productionUpdates={data.production_updates}
              onChanged={loadData}
            />
            <WorkflowDisclosure
              key={`${projectId}-framework`}
              title={t("Work-package framework", "生产工序框架")}
              detail={t(
                "Generate the work packages before the supplier proposes factory dates.",
                "先生成生产工序，再由供应商提交工厂排程。"
              )}
              defaultOpen={Boolean(overview.supplier) && !overview.tasks.length}
            >
              <AiOperationsAutomation
                scope="production"
                lang={lang}
                project={project}
                supabaseClient={supabaseClient}
                projectFiles={data.project_files}
                productionUpdates={data.production_updates}
                shipmentDocuments={data.shipment_documents}
                onChanged={loadData}
                onOpenLoadingAi={onOpenLoadingAi}
              />
            </WorkflowDisclosure>
            <WorkflowDisclosure
              key={`${projectId}-override`}
              title={t("Emergency controls", "紧急调整")}
              detail={t("Update an existing work package with a recorded reason.", "填写原因后调整已有工序。")}
            >
              <button
                type="button"
                disabled={!overview.tasks.length}
                aria-expanded={activeForm === "production"}
                onClick={() => setActiveForm(activeForm === "production" ? "" : "production")}
              >
                {activeForm === "production"
                  ? t("Close override", "收起紧急调整")
                  : t("Emergency override", "紧急调整")}
              </button>
              {activeForm === "production" && (
                <form className="admin-ops-form" onSubmit={submitProduction}>
                  <Notice>
                    This emergency override can update progress, status, risk and notes only. Schedule changes must be
                    submitted by the supplier and approved as a new version by Cho.
                  </Notice>
                  <Field label="Existing work package" wide>
                    <select
                      required
                      value={productionForm.production_update_id}
                      onChange={(e) => {
                        const row = data.production_updates.find((entry) => entry.id === e.target.value);
                        setProductionForm({
                          ...productionForm,
                          production_update_id: e.target.value,
                          item_name: row?.item_name || "",
                          process_name: row?.process_name || "",
                          status: row?.status || "in_progress",
                          progress_percent: String(row?.progress_percent || 0),
                          risk_level: row?.risk_level || "low",
                          notes: row?.notes || ""
                        });
                      }}
                    >
                      <option value="">Select work package</option>
                      {data.production_updates.map((row) => (
                        <option key={row.id} value={row.id}>
                          {row.process_name} · {row.item_name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Status">
                    <select
                      value={productionForm.status}
                      onChange={(e) => setProductionForm({ ...productionForm, status: e.target.value })}
                    >
                      <option>not_started</option>
                      <option>in_progress</option>
                      <option>blocked</option>
                      <option>completed</option>
                    </select>
                  </Field>
                  <Field label="Progress %">
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={productionForm.progress_percent}
                      onChange={(e) => setProductionForm({ ...productionForm, progress_percent: e.target.value })}
                    />
                  </Field>
                  <Field label="Risk">
                    <select
                      value={productionForm.risk_level}
                      onChange={(e) => setProductionForm({ ...productionForm, risk_level: e.target.value })}
                    >
                      <option>low</option>
                      <option>medium</option>
                      <option>high</option>
                    </select>
                  </Field>
                  <Field label="Emergency override reason / note" wide>
                    <textarea
                      required
                      value={productionForm.notes}
                      onChange={(e) => setProductionForm({ ...productionForm, notes: e.target.value })}
                    />
                  </Field>
                  <div className="admin-ops-form-actions">
                    <button className="btn-premium" disabled={loading}>
                      Save emergency override
                    </button>
                  </div>
                </form>
              )}
            </WorkflowDisclosure>
          </StageSection>
          <StageSection
            panelId="workflow-production-risks"
            tabId="workflow-production-tab-risks"
            hidden={view !== "risks"}
            stage="S10"
            title="Delay risk control"
            status={
              riskUpdates.length
                ? t(`${riskUpdates.length} risks`, `${riskUpdates.length} 项风险`)
                : monitoring
                  ? t("No recorded risks", "暂无已记录风险")
                  : t("Not monitoring", "尚未监测")
            }
            description={t(
              "Follow up on missed deadlines, missing evidence and production reporting gaps.",
              "跟进逾期工序、缺失凭证与生产上报中断。"
            )}
          >
            {riskUpdates.length ? (
              riskUpdates.map((row) => (
                <Notice key={row.id} tone="error">
                  <strong>
                    {row.item_name}: {row.risk_level}
                  </strong>
                  <br />
                  {row.process_name} · {row.notes || "Follow-up required"}
                </Notice>
              ))
            ) : (
              <Notice>
                {monitoring
                  ? t("No medium or high production risks are currently recorded.", "目前没有已记录的中高风险。")
                  : t(
                      "Risk monitoring starts after a supplier production schedule is approved. No risk assessment is available yet.",
                      "供应商生产排程获批后才会开始风险监测，目前暂无风险评估。"
                    )}
              </Notice>
            )}
          </StageSection>
          <StageSection
            panelId="workflow-production-quality"
            tabId="workflow-production-tab-quality"
            hidden={view !== "quality"}
            stage="S11"
            title="Visual quality inspection"
            status={data.inspection_reports[0]?.status || "pending"}
            description="Record CAD/photo match, colour and geometry scores, defects and Cho release."
            wide
            actions={
              <button
                aria-expanded={activeForm === "inspection"}
                onClick={() => setActiveForm(activeForm === "inspection" ? "" : "inspection")}
              >
                {activeForm === "inspection" ? t("Close form", "收起表单") : t("New report", "新增报告")}
              </button>
            }
          >
            {activeForm === "inspection" && (
              <form className="admin-ops-form" onSubmit={submitInspection}>
                <Field label="Item">
                  <input
                    required
                    value={inspectionForm.item_name}
                    onChange={(e) => setInspectionForm({ ...inspectionForm, item_name: e.target.value })}
                  />
                </Field>
                <Field label="Match score">
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={inspectionForm.ai_match_score}
                    onChange={(e) => setInspectionForm({ ...inspectionForm, ai_match_score: e.target.value })}
                  />
                </Field>
                <Field label="Colour score">
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={inspectionForm.color_score}
                    onChange={(e) => setInspectionForm({ ...inspectionForm, color_score: e.target.value })}
                  />
                </Field>
                <Field label="Geometry score">
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={inspectionForm.geometry_score}
                    onChange={(e) => setInspectionForm({ ...inspectionForm, geometry_score: e.target.value })}
                  />
                </Field>
                <Field label="Result">
                  <select
                    value={inspectionForm.status}
                    onChange={(e) => setInspectionForm({ ...inspectionForm, status: e.target.value })}
                  >
                    <option>pending</option>
                    <option>passed</option>
                    <option>failed</option>
                    <option>rework_required</option>
                  </select>
                </Field>
                <Field label="Issue tags">
                  <input
                    placeholder="colour mismatch, scratch"
                    value={inspectionForm.issues}
                    onChange={(e) => setInspectionForm({ ...inspectionForm, issues: e.target.value })}
                  />
                </Field>
                <Field label="Reviewer notes" wide>
                  <textarea
                    value={inspectionForm.reviewer_notes}
                    onChange={(e) => setInspectionForm({ ...inspectionForm, reviewer_notes: e.target.value })}
                  />
                </Field>
                <div className="admin-ops-form-actions">
                  <button className="btn-premium" disabled={loading}>
                    Save inspection
                  </button>
                </div>
              </form>
            )}
            {data.inspection_reports.length ? (
              <div className="admin-table-wrap">
                <table className="admin-mini-table">
                  <thead>
                    <tr>
                      <th>Report</th>
                      <th>Item</th>
                      <th>Match / colour / geometry</th>
                      <th>Issues</th>
                      <th>Status</th>
                      <th>Gate</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.inspection_reports.map((row) => (
                      <tr key={row.id}>
                        <td>{row.report_code}</td>
                        <td>{row.item_name}</td>
                        <td>
                          {row.ai_match_score || "-"} / {row.color_score || "-"} / {row.geometry_score || "-"}
                        </td>
                        <td>{Array.isArray(row.issues) ? row.issues.join(", ") : "-"}</td>
                        <td>{String(adminText(row.status || "pending", lang)).replaceAll("_", " ")}</td>
                        <td>
                          <button
                            disabled={loading || row.status === "approved"}
                            onClick={() => approveInspection(row)}
                          >
                            {row.status === "approved" ? "Approved" : "Approve & release"}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty>No inspection reports yet.</Empty>
            )}
          </StageSection>
        </div>
      </div>
    );
  }

  const overview = shippingOverview(data);
  const view = operationsSelection.scope === operationsScope ? operationsSelection.view : overview.suggestedView;
  const dateLabel = overview.latestShipment?.eta
    ? new Date(overview.latestShipment.eta).toLocaleDateString(lang === "Cn" ? "zh-CN" : "en-GB", {
        day: "numeric",
        month: "short"
      })
    : t("Not scheduled", "尚未安排");
  const actionView = overview.suggestedView;
  const action =
    actionView === "handover"
      ? {
          title: t("Review delivery and sign-off", "查看交付与签收"),
          detail: t(
            "Confirm acceptance, resolve issues and prepare the project archive.",
            "确认验收、处理问题并准备项目归档。"
          ),
          label: t("Review handover", "查看交付"),
          onClick: () => openOperationsTask("handover")
        }
      : actionView === "tracking"
        ? {
            title: t("Follow the latest shipment", "跟进最新运输状态"),
            detail: t(
              "Review the carrier, arrival estimate and latest location.",
              "查看承运信息、预计到达日期与最新位置。"
            ),
            label: t("View shipment tracking", "查看运输追踪"),
            onClick: () => openOperationsTask("tracking")
          }
        : {
            title: t("Prepare the shipment", "准备出货"),
            detail: t(
              "Review the loading plan and export documents before booking transport.",
              "安排运输前先确认装柜方案与出口文件。"
            ),
            label: t("Review shipping preparation", "查看出货准备"),
            onClick: () => openOperationsTask("prepare")
          };
  return localize(
    <div className="admin-ops-workspace sourcing-next-workspace workflow-next-workspace workflow-shipping-workspace">
      {statusBanner}
      <WorkflowOverview
        lang={lang}
        project={project}
        kicker={t("SHIPPING & HANDOVER · S12–S17", "运输与交付 · S12–S17")}
        description={t(
          "Prepare shipment documents, follow delivery and complete client handover.",
          "准备出货文件、跟进运输并完成客户交付。"
        )}
        loading={loading || authStatus === "checking"}
        onRefresh={loadData}
        action={action}
        panelPrefix="workflow-shipping"
        view={view}
        onViewChange={chooseOperationsView}
        metrics={[
          { value: overview.packingPlans.length, label: t("LOADING PLANS", "装柜方案") },
          {
            value: `${overview.checkedDocuments}/${overview.documents.length}`,
            label: t("DOCUMENTS CHECKED", "文件检查通过"),
            detail: t("Of recorded documents", "占已登记文件")
          },
          { value: dateLabel, label: t("LATEST SHIPMENT ETA", "最新运输预计到达"), compact: true },
          { value: overview.handovers.length, label: t("HANDOVER RECORDS", "交付记录") }
        ]}
        phases={[
          {
            id: "prepare",
            stage: "S12–S13",
            label: t("Shipping preparation", "出货准备"),
            detail: t("Loading plan & export documents", "装柜方案与出口文件")
          },
          {
            id: "tracking",
            stage: "S14",
            label: t("Shipment tracking", "运输追踪"),
            detail: overview.shipments.length
              ? t(`${overview.shipments.length} shipment(s) recorded`, `已记录 ${overview.shipments.length} 批运输`)
              : t("Awaiting booking", "等待订舱")
          },
          {
            id: "handover",
            stage: "S16–S17",
            label: t("Handover & archive", "交付与归档"),
            detail: overview.archived
              ? t("Archive available", "已有归档记录")
              : overview.hasAcceptedHandover
                ? t("Acceptance recorded", "已记录验收")
                : t("Awaiting client acceptance", "等待客户验收")
          }
        ]}
      />
      <div className="admin-ops-grid sourcing-next-grid">
        <div
          className="workflow-phase-panel"
          id="workflow-shipping-prepare"
          role="tabpanel"
          aria-labelledby="workflow-shipping-tab-prepare"
          tabIndex={0}
          hidden={view !== "prepare"}
        >
          <StageSection
            stage="S12"
            title="Container loading plan"
            status={data.packing_plans[0]?.status || "pending"}
            description={t(
              "Use the project dimensions to plan container loading and save the packing result.",
              "使用项目尺寸规划装柜并保存装载结果。"
            )}
            wide
            actions={
              <button
                className="btn-premium"
                onClick={() => onOpenLoadingAi?.({ project, projectId, specifications: data.specifications })}
              >
                Open Loading Planner
              </button>
            }
          >
            <WorkflowDisclosure
              title={t("Delivery planning", "交付计划")}
              detail={t("Review the proposed loading and document checklist.", "查看建议的装柜与文件检查清单。")}
            >
              <AiOperationsAutomation
                scope="delivery"
                lang={lang}
                project={project}
                supabaseClient={supabaseClient}
                projectFiles={data.project_files}
                productionUpdates={data.production_updates}
                shipmentDocuments={data.shipment_documents}
                onChanged={loadData}
                onOpenLoadingAi={(context) => onOpenLoadingAi?.({ ...context, specifications: data.specifications })}
              />
            </WorkflowDisclosure>
            {data.packing_plans.length ? (
              <div className="admin-table-wrap">
                <table className="admin-mini-table">
                  <thead>
                    <tr>
                      <th>Generated</th>
                      <th>Engine</th>
                      <th>Container</th>
                      <th>Count</th>
                      <th>Utilization</th>
                      <th>Unpacked</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.packing_plans.map((row) => (
                      <tr key={row.id}>
                        <td>{shortDate(row.generated_at)}</td>
                        <td>{row.engine_mode}</td>
                        <td>{row.container_type || "-"}</td>
                        <td>{row.total_containers}</td>
                        <td>{row.utilization_percent || 0}%</td>
                        <td>{row.unpacked_count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty>No saved loading plan. Open Loading Planner and save a computed result.</Empty>
            )}
          </StageSection>
          <StageSection
            stage="S13"
            title="Export document compliance"
            status={
              overview.documents.length
                ? t(
                    `${overview.checkedDocuments}/${overview.documents.length} checked`,
                    `${overview.checkedDocuments}/${overview.documents.length} 已通过检查`
                  )
                : t("No documents", "暂无文件")
            }
            description="Register invoice, packing list, customs, IPPC and bill of lading checks."
            wide
            actions={
              <button
                aria-expanded={activeForm === "document"}
                onClick={() => setActiveForm(activeForm === "document" ? "" : "document")}
              >
                {activeForm === "document" ? t("Close form", "收起表单") : t("Add document", "添加文件")}
              </button>
            }
          >
            {activeForm === "document" && (
              <form className="admin-ops-form" onSubmit={submitDocument}>
                <Field label="Document type">
                  <select
                    value={documentForm.document_type}
                    onChange={(e) => setDocumentForm({ ...documentForm, document_type: e.target.value })}
                  >
                    <option>commercial_invoice</option>
                    <option>packing_list</option>
                    <option>customs_declaration</option>
                    <option>ippc_certificate</option>
                    <option>bill_of_lading</option>
                    <option>insurance</option>
                  </select>
                </Field>
                <Field label="Document name">
                  <input
                    required
                    value={documentForm.document_name}
                    onChange={(e) => setDocumentForm({ ...documentForm, document_name: e.target.value })}
                  />
                </Field>
                <Field label="Check status">
                  <select
                    value={documentForm.status}
                    onChange={(e) => setDocumentForm({ ...documentForm, status: e.target.value })}
                  >
                    <option>pending_review</option>
                    <option>passed</option>
                    <option>blocked</option>
                    <option>revision_required</option>
                  </select>
                </Field>
                <Field label="Check result">
                  <input
                    value={documentForm.check_result}
                    onChange={(e) => setDocumentForm({ ...documentForm, check_result: e.target.value })}
                  />
                </Field>
                <Field label="Notes" wide>
                  <textarea
                    value={documentForm.notes}
                    onChange={(e) => setDocumentForm({ ...documentForm, notes: e.target.value })}
                  />
                </Field>
                <div className="admin-ops-form-actions">
                  <button className="btn-premium" disabled={loading}>
                    Save document check
                  </button>
                </div>
              </form>
            )}
            {data.shipment_documents.length ? (
              <div className="admin-table-wrap">
                <table className="admin-mini-table">
                  <thead>
                    <tr>
                      <th>Document</th>
                      <th>Type</th>
                      <th>Status</th>
                      <th>Result</th>
                      <th>Updated</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.shipment_documents.map((row) => (
                      <tr key={row.id}>
                        <td>{row.document_name}</td>
                        <td>{row.document_type}</td>
                        <td>{String(adminText(row.status || "pending", lang)).replaceAll("_", " ")}</td>
                        <td>{row.check_result || row.notes || "-"}</td>
                        <td>{shortDate(row.updated_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty>No export documents recorded.</Empty>
            )}
          </StageSection>
        </div>
        <div
          className="workflow-phase-panel"
          id="workflow-shipping-tracking"
          role="tabpanel"
          aria-labelledby="workflow-shipping-tab-tracking"
          tabIndex={0}
          hidden={view !== "tracking"}
        >
          <StageSection
            stage="S14"
            title="Shipment and freight tracking"
            status={overview.latestShipment?.status || "pending"}
            description="Maintain booking reference, carrier, vessel, ports, ETD/ETA and current location."
            wide
            actions={
              <button
                aria-expanded={activeForm === "shipment"}
                onClick={() => setActiveForm(activeForm === "shipment" ? "" : "shipment")}
              >
                {activeForm === "shipment" ? t("Close form", "收起表单") : t("Add tracking", "添加运输记录")}
              </button>
            }
          >
            {activeForm === "shipment" && (
              <form className="admin-ops-form" onSubmit={submitShipment}>
                <Field label="Reference">
                  <input
                    required
                    value={shipmentForm.reference_number}
                    onChange={(e) => setShipmentForm({ ...shipmentForm, reference_number: e.target.value })}
                  />
                </Field>
                <Field label="Carrier">
                  <input
                    value={shipmentForm.carrier}
                    onChange={(e) => setShipmentForm({ ...shipmentForm, carrier: e.target.value })}
                  />
                </Field>
                <Field label="Vessel">
                  <input
                    value={shipmentForm.vessel_name}
                    onChange={(e) => setShipmentForm({ ...shipmentForm, vessel_name: e.target.value })}
                  />
                </Field>
                <Field label="Status">
                  <select
                    value={shipmentForm.status}
                    onChange={(e) => setShipmentForm({ ...shipmentForm, status: e.target.value })}
                  >
                    <option>booking</option>
                    <option>loaded</option>
                    <option>departed</option>
                    <option>in_transit</option>
                    <option>customs</option>
                    <option>delivered</option>
                    <option>delayed</option>
                  </select>
                </Field>
                <Field label="Origin">
                  <input
                    value={shipmentForm.origin}
                    onChange={(e) => setShipmentForm({ ...shipmentForm, origin: e.target.value })}
                  />
                </Field>
                <Field label="Destination">
                  <input
                    value={shipmentForm.destination}
                    onChange={(e) => setShipmentForm({ ...shipmentForm, destination: e.target.value })}
                  />
                </Field>
                <Field label="ETD">
                  <input
                    type="datetime-local"
                    value={shipmentForm.etd}
                    onChange={(e) => setShipmentForm({ ...shipmentForm, etd: e.target.value })}
                  />
                </Field>
                <Field label="ETA">
                  <input
                    type="datetime-local"
                    value={shipmentForm.eta}
                    onChange={(e) => setShipmentForm({ ...shipmentForm, eta: e.target.value })}
                  />
                </Field>
                <Field label="Current location">
                  <input
                    value={shipmentForm.current_location}
                    onChange={(e) => setShipmentForm({ ...shipmentForm, current_location: e.target.value })}
                  />
                </Field>
                <Field label="Tracking URL">
                  <input
                    type="url"
                    value={shipmentForm.tracking_url}
                    onChange={(e) => setShipmentForm({ ...shipmentForm, tracking_url: e.target.value })}
                  />
                </Field>
                <Field label="Container type / count">
                  <input
                    value={`${shipmentForm.container_type} / ${shipmentForm.container_count}`}
                    onChange={(e) => {
                      const [type, count = "1"] = e.target.value.split("/");
                      setShipmentForm({ ...shipmentForm, container_type: type.trim(), container_count: count.trim() });
                    }}
                  />
                </Field>
                <Field label="Notes">
                  <input
                    value={shipmentForm.notes}
                    onChange={(e) => setShipmentForm({ ...shipmentForm, notes: e.target.value })}
                  />
                </Field>
                <div className="admin-ops-form-actions">
                  <button className="btn-premium" disabled={loading}>
                    Save tracking update
                  </button>
                </div>
              </form>
            )}
            {data.shipments.length ? (
              <div className="admin-table-wrap">
                <table className="admin-mini-table">
                  <thead>
                    <tr>
                      <th>Reference</th>
                      <th>Carrier / vessel</th>
                      <th>Route</th>
                      <th>Status / location</th>
                      <th>ETA</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.shipments.map((row) => (
                      <tr key={row.id}>
                        <td>{row.reference_number}</td>
                        <td>
                          {row.carrier || "-"}
                          <br />
                          <small>{row.vessel_name}</small>
                        </td>
                        <td>
                          {row.origin || "-"} → {row.destination || "-"}
                        </td>
                        <td>
                          {String(adminText(row.status || "pending", lang)).replaceAll("_", " ")}
                          <br />
                          <small>{row.current_location}</small>
                        </td>
                        <td>{shortDate(row.eta)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty>No shipment tracking record.</Empty>
            )}
          </StageSection>
        </div>
        <div
          className="workflow-phase-panel"
          id="workflow-shipping-handover"
          role="tabpanel"
          aria-labelledby="workflow-shipping-tab-handover"
          tabIndex={0}
          hidden={view !== "handover"}
        >
          <StageSection
            stage="S16"
            title="Client handover"
            status={data.handover_reports[0]?.status || "pending"}
            description="Record accepted quantity, issues and client sign-off."
            actions={
              <button
                aria-expanded={activeForm === "handover"}
                onClick={() => setActiveForm(activeForm === "handover" ? "" : "handover")}
              >
                {activeForm === "handover" ? t("Close form", "收起表单") : t("Record handover", "登记交付")}
              </button>
            }
          >
            {activeForm === "handover" && (
              <form className="admin-ops-form one-column" onSubmit={submitHandover}>
                <Field label="Status">
                  <select
                    value={handoverForm.status}
                    onChange={(e) => setHandoverForm({ ...handoverForm, status: e.target.value })}
                  >
                    <option>accepted</option>
                    <option>accepted_with_issues</option>
                    <option>rejected</option>
                  </select>
                </Field>
                <Field label="Accepted quantity">
                  <input
                    type="number"
                    value={handoverForm.accepted_quantity}
                    onChange={(e) => setHandoverForm({ ...handoverForm, accepted_quantity: e.target.value })}
                  />
                </Field>
                <Field label="Signed by">
                  <input
                    required
                    value={handoverForm.signed_by}
                    onChange={(e) => setHandoverForm({ ...handoverForm, signed_by: e.target.value })}
                  />
                </Field>
                <Field label="Signed at">
                  <input
                    type="datetime-local"
                    value={handoverForm.signed_at}
                    onChange={(e) => setHandoverForm({ ...handoverForm, signed_at: e.target.value })}
                  />
                </Field>
                <Field label="Issue summary">
                  <textarea
                    value={handoverForm.issue_summary}
                    onChange={(e) => setHandoverForm({ ...handoverForm, issue_summary: e.target.value })}
                  />
                </Field>
                <div className="admin-ops-form-actions">
                  <button className="btn-premium" disabled={loading}>
                    Save handover
                  </button>
                </div>
              </form>
            )}
            {data.handover_reports.length ? (
              data.handover_reports.map((row) => (
                <Notice key={row.id} tone={row.status === "accepted" ? "success" : "error"}>
                  <strong>{String(adminText(row.status || "pending", lang)).replaceAll("_", " ")}</strong>
                  <br />
                  {row.accepted_quantity} accepted · {row.signed_by || "unsigned"} · {shortDate(row.signed_at)}
                </Notice>
              ))
            ) : (
              <Empty>No client handover record.</Empty>
            )}
          </StageSection>
          <WorkflowDisclosure
            title={t("S17 · Project archive", "S17 · 项目归档")}
            defaultOpen={overview.hasAcceptedHandover}
            detail={
              overview.archived
                ? t("Archive available for review", "已有归档可供查看")
                : t("Create a traceable record of the completed project.", "为已完成项目建立可追溯记录。")
            }
          >
            <StageSection
              stage="S17"
              title="Audit archive"
              status={data.project_files.some((row) => row.stage_id === "S17") ? "archived" : "pending"}
              description={t(
                "Save a manifest of project records with an integrity check.",
                "保存项目记录清单与完整性校验。"
              )}
              wide
              actions={
                <button className="btn-premium" disabled={loading} onClick={archiveProject}>
                  Generate archive
                </button>
              }
            >
              {data.project_files.filter((row) => row.stage_id === "S17").length ? (
                <div className="admin-table-wrap">
                  <table className="admin-mini-table">
                    <thead>
                      <tr>
                        <th>Manifest</th>
                        <th>SHA-256</th>
                        <th>Created</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.project_files
                        .filter((row) => row.stage_id === "S17")
                        .map((row) => (
                          <tr key={row.id}>
                            <td>{row.file_name}</td>
                            <td>
                              <code>{row.sha256}</code>
                            </td>
                            <td>{shortDate(row.created_at)}</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <Empty>No audit archive generated.</Empty>
              )}
            </StageSection>
          </WorkflowDisclosure>
        </div>
        <WorkflowDisclosure
          className="workflow-adjustments"
          title={t("S15 · Quantity adjustments", "S15 · 数量调整")}
          detail={t(
            `${data.quantity_adjustments.length} recorded adjustment(s) · open when delivery quantities change`,
            `${data.quantity_adjustments.length} 项调整记录 · 交付数量变更时打开`
          )}
        >
          <StageSection
            stage="S15"
            title="Split delivery and quantity audit"
            status={data.quantity_adjustments.length ? "recalculated" : t("No changes", "暂无变更")}
            description="Record approved quantity changes and calculate their commercial impact."
            actions={
              <button
                aria-expanded={activeForm === "adjustment"}
                onClick={() => setActiveForm(activeForm === "adjustment" ? "" : "adjustment")}
              >
                {activeForm === "adjustment" ? t("Close form", "收起表单") : t("New adjustment", "新增调整")}
              </button>
            }
          >
            {activeForm === "adjustment" && (
              <form className="admin-ops-form one-column" onSubmit={submitAdjustment}>
                <Field label="Item">
                  <input
                    required
                    value={adjustmentForm.item_name}
                    onChange={(e) => setAdjustmentForm({ ...adjustmentForm, item_name: e.target.value })}
                  />
                </Field>
                <Field label="Original quantity">
                  <input
                    type="number"
                    required
                    value={adjustmentForm.original_quantity}
                    onChange={(e) => setAdjustmentForm({ ...adjustmentForm, original_quantity: e.target.value })}
                  />
                </Field>
                <Field label="Revised quantity">
                  <input
                    type="number"
                    required
                    value={adjustmentForm.revised_quantity}
                    onChange={(e) => setAdjustmentForm({ ...adjustmentForm, revised_quantity: e.target.value })}
                  />
                </Field>
                <Field label="Unit price">
                  <input
                    type="number"
                    step="0.01"
                    value={adjustmentForm.unit_price}
                    onChange={(e) => setAdjustmentForm({ ...adjustmentForm, unit_price: e.target.value })}
                  />
                </Field>
                <Field label="Reason">
                  <textarea
                    value={adjustmentForm.reason}
                    onChange={(e) => setAdjustmentForm({ ...adjustmentForm, reason: e.target.value })}
                  />
                </Field>
                <div className="admin-ops-form-actions">
                  <button className="btn-premium" disabled={loading}>
                    Apply adjustment
                  </button>
                </div>
              </form>
            )}
            {data.quantity_adjustments.length ? (
              data.quantity_adjustments.map((row) => (
                <Notice key={row.id}>
                  <strong>{row.item_name}</strong>
                  <br />
                  {row.original_quantity} → {row.revised_quantity} · impact {money(row.financial_impact)}
                </Notice>
              ))
            ) : (
              <Empty>No quantity adjustments.</Empty>
            )}
          </StageSection>
        </WorkflowDisclosure>
      </div>
    </div>
  );
}
