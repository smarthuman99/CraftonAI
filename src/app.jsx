/**
 * Crafton AI - Premium Interactive React Prototype Engine
 * Dual-Facing: (1) Client Website & Portal (2) Internal Backoffice & OpenClaw Console
 */

import React, { useState, useEffect, useMemo, useRef } from "react";
import { createClient } from "@supabase/supabase-js";
import { observeSessionFetch, readServiceResponse, temporaryReadFailure } from "./connectionHealth.mjs";
import * as tus from "tus-js-client";
import mockData from "./mockData";
import { customerServiceError, customerServiceText } from "./customerServiceCopy.js";

// Modularized components
import ChairSVG from "./components/ChairSVG";
import MaterialStudio from "./components/MaterialStudio";
import CVQASimulator from "./components/CVQASimulator";
import ClientPortalTeaser from "./components/ClientPortalTeaser";
import ErrorBoundary from "./components/ErrorBoundary";
import MaterialLibrary from "./components/MaterialLibrary";
import ContactBlock from "./components/ContactBlock";
import ProjectDetailModal from "./components/ProjectDetailModal";
import Footer from "./components/Footer";
import { SetFurnitureCatalog, SetFurnitureShowcase } from "./components/SetFurniture";
import { readPortalWorkspace } from "./portalWorkspace.mjs";
import PortalImage, { PortalImageProvider } from "./components/PortalImage.jsx";
import IntakeSourceFilename from "./components/IntakeSourceFilename.jsx";
import SpreadsheetRowReview from "./components/SpreadsheetRowReview.jsx";
import { deferredWorkspace } from "./components/DeferredWorkspace.jsx";
import {
  clearVerifiedBrowserUser,
  createRefreshQueue,
  createSignedPreviewCache,
  getVerifiedBrowserUser,
  mergeReviewPreviewUrls
} from "./portalPerformance.mjs";
const AdminWorkflowWorkspace = deferredWorkspace(() => import("./components/AdminWorkflowWorkspace"));
import DrawingParameters from "./components/DrawingParameters.jsx";
const ClientOrderDashboard = deferredWorkspace(() => import("./components/ClientOrderDashboard"));
const ClientChangeReview = deferredWorkspace(() => import("./components/ClientChangeReview.jsx"));
import { activeProjectJob, buildEditPlan, requiresProjectReview } from "../shared/clientProjectEditing.mjs";
import {
  buildOrderQuestions,
  isClientFacingClarification,
  prepareQuestionRequest,
  reviewOrderAnswer,
  reviewSpecialRequirement
} from "./intakeReplyReview.mjs";
import { intakeNextStep, intakeBomSpec, bomSpecColumns, bomSignature } from "./intakeNextStep.mjs";
import IntakeReplyReview from "./components/IntakeReplyReview";
import { factoryInstructions, pendingRequirements } from "../shared/intakeSpecialRequirements.mjs";
import { customerItemRef, intakeFurnitureName, mentionsCustomerRef } from "./intakeItemIdentity.mjs";
import {
  readCustomerDelivery,
  customerDeliveryLabel,
  intakeDestination,
  knownDeliveryLocation,
  projectDisplayDestination
} from "../shared/intakeDelivery.mjs";
import { screenClientQuestions } from "../shared/intakeQuestionCheck.mjs";
const IntakeEvidenceReview = deferredWorkspace(() => import("./components/IntakeEvidenceReview"));
const ClientFfeIntake = deferredWorkspace(() => import("./components/ClientFfeIntake"));
import CraftonHomepage from "./components/CraftonHomepage";
import SiteNavigation from "./components/SiteNavigation";
const SupplierProductionPortal = deferredWorkspace(() => import("./components/SupplierProductionPortal"));
import { AdminLocalized, adminText, createAdminPortal } from "./adminI18n";
import { deriveProjectLifecycle, mergeProjectJobSources } from "./projectLifecycle.js";
import { normalizeProjectItemsForLoading } from "./loadingAiProjectItems.js";
import {
  legacyClarificationQuestions,
  normalizeClarificationQuestions
} from "../shared/intakeClarificationQuestions.mjs";
import { answerAt, answerBatchKey, collectBatchAnswers } from "./intakeAnswerBatch.mjs";
import { callWorkflowAi } from "./components/workflowAiClient.js";
import { canRetryPdf, pdfRetryMessage } from "../shared/pdfIntakeRetry.mjs";
import "./components/projectSupport.css";
const ProjectSupportWidget = deferredWorkspace(() => import("./components/ProjectSupportWidget.jsx"));
const SupportReviewWorkspace = deferredWorkspace(() => import("./components/SupportReviewWorkspace.jsx"));
const callProjectSupport = (body) => callWorkflowAi(getSupabaseBrowserClient(), body);
import { buildPortalOwnershipFilter, filterPortalJobsForOwner, getPortalJobOwnerId } from "./portalOwnership.js";

const IMAGES = {
  heroChair: "/hero_chair.jpg", // 侘寂奢華皮質單椅 (取代 image1)
  workflowPhases: "https://images.unsplash.com/photo-1540555700478-4be289fbecef?q=80&w=800&auto=format&fit=crop", // 手作工坊布樣與尺規 (取代 image2)
  masterShowwall: "https://images.unsplash.com/photo-1618221195710-dd6b41faaea6?q=80&w=1200&auto=format&fit=crop", // 意式奢華客廳實景 (取代 image3)
  wabiTextures: "https://images.unsplash.com/photo-1600585154340-be6161a56a0c?q=80&w=800&auto=format&fit=crop", // 暖沙天然洞石幾何特寫 (取代 image4)
  blueprintIntake: "https://images.unsplash.com/photo-1503387762-592deb58ef4e?q=80&w=800&auto=format&fit=crop", // 設計手繪手稿與墨線圖 (取代 image5)
  caseGeneva: "https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?q=80&w=600&auto=format&fit=crop", // Westlake Penthouse 瑞士日內瓦豪宅 (案例 1)
  caseMayfair: "https://images.unsplash.com/photo-1497366216548-37526070297c?q=80&w=600&auto=format&fit=crop", // Portal Hedge Fund 倫敦對沖基金辦公室 (案例 2)
  caseBermondsey: "https://images.unsplash.com/photo-1586023492125-27b2c045efd7?q=80&w=600&auto=format&fit=crop", // Bermondsey Lofts 工業風公寓 (案例 3)
  caseBathHotel: "https://images.unsplash.com/photo-1566073771259-6a8506099945?q=80&w=600&auto=format&fit=crop", // The Stow Boutique Hotel 精品客房 (案例 4)
  caseCamden: "https://images.unsplash.com/photo-1524758631624-e2822e304c36?q=80&w=600&auto=format&fit=crop", // Camden Creative Studios 創意共享空間 (案例 5)
  setMilano: "https://images.unsplash.com/photo-1616486338812-3dadae4b4ace?q=80&w=800&auto=format&fit=crop", // Milano Elegance
  setToscana: "https://images.unsplash.com/photo-1505691938895-1758d7feb511?q=80&w=800&auto=format&fit=crop", // Toscana Warmth
  setVenezia: "https://images.unsplash.com/photo-1538688525198-9b88f6f53126?q=80&w=800&auto=format&fit=crop" // Venezia Contemporary
};

// Safely wrap localStorage operations to handle sandbox or private/incognito restrictions
const safeGetItem = (key) => {
  try {
    return localStorage.getItem(key) || "";
  } catch (e) {
    console.warn("localStorage.getItem is restricted in this environment:", e);
    return "";
  }
};

const safeSetItem = (key, val) => {
  try {
    localStorage.setItem(key, val);
  } catch (e) {
    console.warn("localStorage.setItem is restricted in this environment:", e);
  }
};

const safeRemoveItem = (key) => {
  try {
    localStorage.removeItem(key);
  } catch (e) {
    console.warn("localStorage.removeItem is restricted in this environment:", e);
  }
};

const clearSupabaseAuthStorage = () => {
  try {
    const keysToRemove = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key && key.startsWith("sb-") && key.includes("auth-token")) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach((key) => localStorage.removeItem(key));
  } catch (e) {
    console.warn("Supabase auth token cleanup was skipped:", e);
  }
};

// Inject into window for backward compatibility with legacy prototype code
window.supabase = { createClient };

const AI_SUPPORT_API_URL = "/api/ai-support-chat";
const INTAKE_UPLOAD_TIMEOUT_MS = 45000;
const INTAKE_DB_TIMEOUT_MS = 30000;
const INTAKE_TUS_THRESHOLD_BYTES = 6 * 1024 * 1024;
const INTAKE_MAX_FILE_BYTES = 250 * 1024 * 1024;
const ITEM_REFERENCE_MAX_FILE_BYTES = 12 * 1024 * 1024;
const ITEM_REFERENCE_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const ENV_SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL || "").trim();
const ENV_SUPABASE_ANON_KEY = (
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  import.meta.env.VITE_SUPABASE_KEY ||
  ""
).trim();
const isSupabaseConfiguredByEnv = Boolean(ENV_SUPABASE_URL && ENV_SUPABASE_ANON_KEY);
const WORKSHOP_MILESTONE_MEDIA = {
  frame: {
    src: "/thecrafton-assets/workshop/frame-woodwork.webp",
    altCn: "佛山家具工厂内，工匠正在组装并检查实木休闲椅木架。",
    altEn: "A craftsperson assembling and checking a solid-wood lounge-chair frame in the Foshan furniture mill."
  },
  upholstery: {
    src: "/thecrafton-assets/workshop/upholstery-sewing.webp",
    altCn: "软包工匠正在为休闲椅手工定位并贴合海军蓝面料。",
    altEn: "An upholsterer hand-fitting and aligning navy fabric on a lounge chair."
  },
  finishing: {
    src: "/thecrafton-assets/workshop/artisan-finishing.webp",
    altCn: "表面处理工匠正在通风工位精细打磨胡桃木椅架。",
    altEn: "A finishing artisan carefully sanding a walnut chair frame at a ventilated workstation."
  },
  packaging: {
    src: "/thecrafton-assets/workshop/protective-packaging.webp",
    altCn: "两名工人正在为成品休闲椅安装护角并固定到出口木托。",
    altEn: "Two workers fitting corner protection and securing a finished lounge chair to an export pallet."
  }
};

const getSupabaseUrl = () => ENV_SUPABASE_URL || safeGetItem("supabase_url");
const getSupabaseKey = () => ENV_SUPABASE_ANON_KEY || safeGetItem("supabase_key");

const getSupabaseTusEndpoint = () => {
  const supabaseUrl = new URL(getSupabaseUrl());
  if (supabaseUrl.hostname.endsWith(".supabase.co")) {
    const projectRef = supabaseUrl.hostname.split(".")[0];
    return `${supabaseUrl.protocol}//${projectRef}.storage.supabase.co/storage/v1/upload/resumable`;
  }
  return `${supabaseUrl.origin}/storage/v1/upload/resumable`;
};

const uploadIntakeFileWithTus = async ({ client, file, storagePath, onProgress }) => {
  const { data, error } = await client.auth.getSession();
  if (error) throw error;
  const accessToken = data?.session?.access_token;
  if (!accessToken) throw new Error("Your sign-in session expired. Please sign in again before uploading.");

  return new Promise((resolve, reject) => {
    let resolvedStoragePath = storagePath;
    const upload = new tus.Upload(file, {
      endpoint: getSupabaseTusEndpoint(),
      retryDelays: [0, 3000, 5000, 10000, 20000],
      headers: { authorization: `Bearer ${accessToken}` },
      uploadDataDuringCreation: true,
      removeFingerprintOnSuccess: true,
      chunkSize: 6 * 1024 * 1024,
      metadata: {
        bucketName: "intake-files",
        objectName: storagePath,
        contentType: file.type || "application/octet-stream",
        cacheControl: "3600"
      },
      onError: reject,
      onProgress: (uploaded, total) => {
        const percent = total > 0 ? Math.min(100, Math.round((uploaded / total) * 100)) : 0;
        onProgress?.(percent, uploaded, total);
      },
      onSuccess: () => {
        onProgress?.(100, file.size, file.size);
        resolve(resolvedStoragePath);
      }
    });

    upload
      .findPreviousUploads()
      .then((previousUploads) => {
        if (previousUploads.length) {
          resolvedStoragePath = previousUploads[0].metadata?.objectName || storagePath;
          upload.resumeFromPreviousUpload(previousUploads[0]);
        }
        upload.start();
      })
      .catch(reject);
  });
};

// Initialize Supabase from deploy-time env vars first, then browser storage as a fallback.
const savedUrl = getSupabaseUrl();
const savedKey = getSupabaseKey();
let supabaseClient = null;
let supabaseClientCacheKey = "";

function connectionNotice(scope, resolved = false) {
  window.dispatchEvent(new window.CustomEvent("crafton:connection", { detail: { scope, resolved } }));
}

function createBrowserClient(url, key) {
  const fetch = observeSessionFetch(
    url,
    (...args) => window.fetch(...args),
    ({ failed, status }) => {
      if (failed)
        console.warn("[Crafton] Auth session refresh interrupted", { status, online: window.navigator.onLine });
      connectionNotice("auth", !failed);
    }
  );
  return window.supabase.createClient(url, key, { global: { fetch } });
}

if (savedUrl && savedKey && window.supabase) {
  try {
    supabaseClient = createBrowserClient(savedUrl, savedKey);
    supabaseClientCacheKey = `${savedUrl}::${savedKey}`;
  } catch (err) {
    console.error("Supabase initialization error:", err);
  }
}

const getSupabaseBrowserClient = (urlOverride = "", keyOverride = "") => {
  const url = (urlOverride || getSupabaseUrl()).trim();
  const key = (keyOverride || getSupabaseKey()).trim();
  if (!url || !key || !window.supabase) return null;

  const cacheKey = `${url}::${key}`;
  if (supabaseClient && supabaseClientCacheKey === cacheKey) {
    return supabaseClient;
  }

  if (supabaseClient && supabaseClientCacheKey !== cacheKey) {
    try {
      supabaseClient.removeAllChannels?.().catch((err) => console.warn("Realtime cleanup failed:", err));
    } catch (err) {
      console.warn("Previous Supabase realtime channels were not fully cleared:", err.message || err);
    }
  }

  supabaseClient = createBrowserClient(url, key);
  supabaseClientCacheKey = cacheKey;
  return supabaseClient;
};

const withTimeout = (promise, timeoutMs, message) => {
  let timeoutId;
  const timeout = new Promise((_, reject) => {
    timeoutId = setTimeout(() => reject(new Error(message)), timeoutMs);
  });

  return Promise.race([promise, timeout]).finally(() => clearTimeout(timeoutId));
};

const getDisplayNameFromEmail = (email = "") => {
  const nameFromEmail = email.split("@")[0] || "Client";
  return nameFromEmail.charAt(0).toUpperCase() + nameFromEmail.slice(1);
};

const isCraftonStaffEmail = (email = "") =>
  String(email || "")
    .toLowerCase()
    .endsWith("@crafton.com");

const mapSupabaseUserToAppUser = (supabaseUser, fallback = {}) => {
  const metadata = supabaseUser?.user_metadata || {};
  const appMetadata = supabaseUser?.app_metadata || {};
  const email = supabaseUser?.email || fallback.email || "";
  const role = appMetadata.role || fallback.role || "";
  return {
    id: supabaseUser?.id || fallback.id || null,
    name: metadata.full_name || metadata.name || fallback.name || getDisplayNameFromEmail(email),
    email,
    company: metadata.company || fallback.company || "Independent Designer",
    messenger: metadata.preferred_messenger || fallback.messenger || "WhatsApp",
    messengerId: metadata.messenger_id || fallback.messengerId || "N/A",
    avatarUrl: metadata.avatar_url || fallback.avatarUrl || "",
    authProvider: appMetadata.provider || fallback.authProvider || "email",
    role,
    supplierId: appMetadata.supplier_id || fallback.supplierId || "",
    isSupplier: role === "supplier" && Boolean(appMetadata.supplier_id || fallback.supplierId),
    isStaff: role === "staff" || role === "admin" || isCraftonStaffEmail(email) || Boolean(fallback.isStaff)
  };
};

const getOAuthRedirectUrl = () => {
  if (typeof window === "undefined") return undefined;
  return window.location.href.split("#")[0];
};

const getItemTrackingRequest = () => {
  if (typeof window === "undefined") return "";
  const params = new window.URLSearchParams(window.location.search);
  if (params.get("view") !== "item-tracking") return "";
  const trackingId = String(params.get("tracking") || "")
    .trim()
    .toUpperCase();
  return /^TRK-[A-Z0-9]+$/.test(trackingId) ? trackingId : "";
};

const getLogActionEn = (cnText) => {
  if (!cnText) return "";

  // 1. Check exact match in mockData.changeLogs
  const match = mockData.changeLogs.find((cl) => cl.action === cnText);
  if (match && match.actionEn) return match.actionEn;

  // 2. Check other known exact matches
  const exactTranslations = {
    "技术规格书與BOM審核通過，簽名發布。": "Tech specifications and BOM approved, signed off.",
    "技術規格書與BOM審核通過，簽名發布。": "Tech specifications and BOM approved, signed off.",
    "現場反饋：因客戶硬裝現場變動，取消2把扶手椅與1張茶几。啟動劃線財務自動重算，餘款已核銷更新。":
      "Site feedback: Cancelled 2 Armchairs & 1 Table due to fitout changes. Auto strike-through recalculation initiated.",
    "CRIB 5 燃燒檢測失敗：純絲綢緞阻燃塗層收縮率/變色率超差（CRIB 5 BLOCKED）":
      "CRIB 5 Flammability Test Failed: Pure Silk Satin fire-retardant coating shrinkage and discoloration rate out of tolerance (CRIB 5 BLOCKED)",
    "CRIB 5 燃燒檢測合格：火焰暴露10秒內物理自熄（CRIB 5 PASSED）":
      "CRIB 5 Flammability Test Passed: Flame self-extinguished physically within 10 seconds of exposure (CRIB 5 PASSED)",
    "四大出口單證校驗成功：IPPC熏蒸證明、海關申報單、裝箱單序列號一致（100% MATCH）":
      "Four export compliance documents verified successfully: IPPC fumigation certificate, Customs declaration, Packing lists match perfectly (100% MATCH)",
    "項目資料哈希打包完畢：SHA-256: 8f5c90b6a7d18721c4b2e70e17631bd4fb6029cf8e11a2f4219b16752d586b51":
      "Project archive hashed and packaged: SHA-256: 8f5c90b6a7d18721c4b2e70e17631bd4fb6029cf8e11a2f4219b16752d586b51",
    "檢測到絲綢硬性不合規，一鍵替換面料為：L-4410 (海軍藍亞麻)":
      "Detected critical non-compliance on Silk. Swapped fabric to: L-4410 (Navy Classic Linen) with one click.",
    "生成PDF規格書，全自動調用 SMTP 郵件群發至 3 家意向工廠。":
      "Generated PDF specification sheet, automatically calling SMTP to dispatch RFQs to 3 target factories."
  };

  if (exactTranslations[cnText]) {
    return exactTranslations[cnText];
  }

  // 3. Dynamic templates (Crib 5 Override and supplier selections)
  if (cnText.includes("修改物料合规：替换面料为")) {
    const matchFabric = cnText.match(/替换面料为\s*(\S+)/);
    const code = matchFabric ? matchFabric[1] : "FAB-02";
    return `Bypassed Crib 5: Changed fabric to ${code} (Navy Classic Linen), successfully overriding gate.`;
  }

  if (cnText.includes("比价完成。最终选定代工厂:")) {
    const matchSupplier = cnText.match(/最终选定代工厂:\s*([^，]+)/);
    const matchPrice = cnText.match(/单价核定为\s*\$?([0-9.]+)/);
    const sName = matchSupplier ? matchSupplier[1] : "selected supplier";
    const sPrice = matchPrice ? matchPrice[1] : "195";
    return `Supplier bidding finalized. Factory selected: ${sName}. Lobby Armchair set to $${sPrice}/pc.`;
  }

  return cnText; // Fallback
};

const REVIEW_STATUS_META = {
  pending: { label: "Needs Cho review", tone: "orange" },
  revision_requested: { label: "Client answers needed", tone: "red" },
  approved: { label: "Specs approved", tone: "green" },
  rejected: { label: "Rejected", tone: "red" },
  rfq_ready: { label: "RFQ draft ready", tone: "green" }
};

const PREQUOTE_SUPPLIERS = [
  { name: "Foshan Gold-Sun Contract", leadTime: "45 days", terms: "50/40/10", score: 92 },
  { name: "Dongguan Atelier Works", leadTime: "52 days", terms: "40/50/10", score: 86 },
  { name: "Shenzhen Hospitality Mill", leadTime: "48 days", terms: "50/30/20", score: 83 }
];

const safeJsonObject = (value, fallback = {}) => {
  if (!value) return fallback;
  if (typeof value === "object") return value;
  try {
    return JSON.parse(value);
  } catch (err) {
    console.warn("Failed to parse JSON object:", err);
    return fallback;
  }
};

const isPendingIntakeValue = (value) =>
  /^(?:|to confirm|pending|unknown|n\/?a|待确认|待確認|未确认|未確認)$/i.test(String(value || "").trim());

const buildClarificationRequest = ({ questions = [], scope = "project", item = null } = {}) => {
  const requestId = `CLR-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  const normalized = normalizeClarificationQuestions(questions).filter(isClientFacingClarification);
  return {
    id: requestId,
    version: 2,
    status: "sent",
    scope,
    sent_at: new Date().toISOString(),
    questions: normalized,
    items: normalized.map((question, index) => ({
      id: `${requestId}-Q${String(index + 1).padStart(2, "0")}`,
      question,
      scope,
      item_id: item?.id || "",
      item_index: Number.isInteger(Number(item?.index)) ? Number(item.index) : null
    }))
  };
};

const normalizeGroupingText = (value) =>
  String(value || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

const getIntakeFileFromJob = (job = {}) => {
  if (Array.isArray(job.intake_files)) return job.intake_files[0] || null;
  return job.intake_files || null;
};

const formatDimensionPayload = (dimensions = {}) => {
  if (!dimensions || typeof dimensions !== "object") return "";
  const unit = dimensions.unit || "mm";
  const length = dimensions.length || dimensions.l || dimensions.width || "";
  const width = dimensions.width || dimensions.w || dimensions.depth || "";
  const height = dimensions.height || dimensions.h || "";
  const parts = [length ? `L ${length}` : "", width ? `W ${width}` : "", height ? `H ${height}` : ""].filter(Boolean);
  return parts.length ? `${parts.join(" x ")} ${unit}` : "";
};

const normalizeTechnicalDrawing = (item = {}) => {
  const drawing = safeJsonObject(item.technical_drawing || item.technicalDrawing, {});
  return {
    status: drawing.status || "not_started",
    drawingKind:
      drawing.drawing_kind ||
      drawing.drawingKind ||
      (["system_generated", "ai_concept"].includes(drawing.status) ? "ai_concept" : ""),
    lifecycleStage: drawing.lifecycle_stage || drawing.lifecycleStage || "",
    reviewStatus: drawing.review_status || drawing.reviewStatus || "pending_admin",
    currentRevision: drawing.current_revision || drawing.currentRevision || "R00",
    regenerationReason: drawing.regeneration_reason || "",
    editableDimensions: Boolean(
      drawing.engine === "parametric" ||
      drawing.parametric_model ||
      drawing.parameter_edit_id ||
      drawing.svg_storage_path
    ),
    specificationReviewRequired: Boolean(drawing.specification_review_required),
    revisions: Array.isArray(drawing.revisions) ? drawing.revisions : [],
    thumbnailRef: item.drawing_thumbnail_ref || null,
    url: drawing.drawing_url || drawing.url || "",
    draftUrl: drawing.draft_url || drawing.draftUrl || "",
    formalUrl: drawing.formal_url || drawing.formalUrl || "",
    storageBucket: drawing.storage_bucket || drawing.storageBucket || "",
    storagePath: drawing.drawing_storage_path || drawing.storagePath || "",
    draftStoragePath: drawing.draft_storage_path || drawing.draftStoragePath || "",
    formalStoragePath: drawing.formal_storage_path || drawing.formalStoragePath || "",
    generatedAt: drawing.generated_at || drawing.generatedAt || "",
    approvedAt: drawing.approved_at || drawing.approvedAt || "",
    approvedBy: drawing.approved_by || drawing.approvedBy || "",
    sourceCount: Number(drawing.source_count ?? drawing.sourceCount ?? drawing.source_images?.length ?? 0),
    model: drawing.model || "",
    promptVersion: drawing.prompt_version || drawing.promptVersion || "",
    trackingEmbedded: Boolean(drawing.traceability_embedded || drawing.trackingEmbedded),
    sku: drawing.sku || "",
    trackingId: drawing.tracking_id || drawing.trackingId || "",
    trackingUrl: drawing.tracking_url || drawing.trackingUrl || "",
    itemIndex: Number.isInteger(Number(drawing.item_index)) ? Number(drawing.item_index) : null,
    intakeJobId: drawing.intake_job_id || drawing.intakeJobId || "",
    attempts: Number(drawing.attempts || 0)
  };
};

const isAiConceptDrawing = (drawing = {}) =>
  drawing.drawingKind === "ai_concept" || ["system_generated", "ai_concept"].includes(drawing.status);

const isManufacturingDrawing = (drawing = {}) =>
  drawing.lifecycleStage === "approved_for_manufacture" ||
  ["formal", "approved_for_manufacture"].includes(drawing.status);

const getIntakeJobOwnerId = (job = {}) => {
  return getPortalJobOwnerId(job);
};

const getOwnerProfileClientName = (job = {}) => {
  const profile = safeJsonObject(job.owner_profile, {});
  return String(profile.full_name || profile.company || "").trim();
};

const normalizeProjectLifecycleStatus = (value) => {
  const status = String(value || "active")
    .trim()
    .toLowerCase();
  return ["active", "abandoned", "archived"].includes(status) ? status : "active";
};

const normalizeReviewJob = (job = {}) => {
  const result = safeJsonObject(job.result_json, {});
  const project = result.project || {};
  const linkedProject = Array.isArray(job.projects) ? job.projects[0] || {} : job.projects || {};
  const items = Array.isArray(result.items) ? result.items : [];
  const firstItem = items[0] || {};
  const payments = Array.isArray(result.payments) ? result.payments : [];
  const reviewStatus = job.review_status || (job.status === "completed" ? "approved" : "pending");
  const clarificationRequest = safeJsonObject(result.clarification_request, {});
  const clarificationWorkflow = safeJsonObject(result.clarification_workflow, {});
  const projectLifecycle = safeJsonObject(result.project_lifecycle || result.projectLifecycle, {});
  const questions = legacyClarificationQuestions(result, job);
  const requestedQuestions = clarificationRequest.items?.length
    ? clarificationRequest.items.map((item) =>
        [item.question || item.text || item, item.follow_up_note].filter(Boolean).join(" · ")
      )
    : normalizeClarificationQuestions(clarificationRequest.items, clarificationRequest.questions);
  const activeQuestions =
    reviewStatus !== "revision_requested"
      ? []
      : clarificationRequest.requires_admin_review
        ? clarificationRequest.status === "sent"
          ? requestedQuestions
          : []
        : requestedQuestions.length
          ? requestedQuestions
          : questions;
  const rfqDraft = safeJsonObject(job.rfq_draft_json, null);
  const intakeFile = getIntakeFileFromJob(job);
  const dimensionsText =
    result.dimensions_text ||
    result.dimensions ||
    firstItem.dimensions_text ||
    formatDimensionPayload(firstItem.dimensions || {});
  const ownerUserId = getIntakeJobOwnerId(job);
  const ownerClientName = getOwnerProfileClientName(job);
  const projectName = linkedProject.name || job.project_name || project.name || job.projectName || "To confirm";
  // Tracking codes on older unlinked orders use the original name and destination.
  const identityDestination = job.destination || project.destination || linkedProject.client_contact || "";
  const projectKey =
    job.project_id || [projectName, identityDestination].map(normalizeGroupingText).filter(Boolean).join("|");

  return {
    id: job.id || "LOCAL-INTAKE-DEMO",
    ownerUserId,
    projectId: job.project_id || null,
    projectKey,
    sourceMode: result.source_mode || result.sourceMode || "",
    isProjectAddition: Boolean(job.client_import_state),
    projectName,
    clientName: ownerClientName || project.client_name || linkedProject.client_name || "Portal Intake Client",
    destination: intakeDestination(job, result, linkedProject.client_contact),
    deliveryAddress: knownDeliveryLocation(project.delivery_address, result.delivery_address),
    desiredDeliveryDate: project.desired_delivery_date || result.desired_delivery_date || "",
    deliveryWindow: project.delivery_window || result.delivery_window || "",
    customerDelivery: readCustomerDelivery(result.customer_delivery || {}),
    targetBudget: project.target_budget || result.target_budget || "",
    currency: project.currency || result.currency || "USD",
    quantityText: job.quantity_text || job.quantityText || "",
    status: job.status || "needs_review",
    reviewStatus,
    rfqStatus: job.rfq_status || "not_started",
    reviewNotes: job.review_notes || "",
    clientAnswers: safeJsonObject(job.client_answers, safeJsonObject(result.client_answers, {})),
    activeQuestions,
    clarificationRequest,
    clarificationWorkflow,
    clarificationHistory: Array.isArray(result.clarification_history) ? result.clarification_history : [],
    sourceNotes: result.source_notes || job.brief_text || "",
    summaryEn: result.summary_en || "Intake draft parsed from client materials.",
    summaryCn: result.summary_cn || "",
    visualAnalysis: safeJsonObject(result.visual_analysis, null),
    createdAt: job.created_at || job.submittedAt || "",
    currentStage: Number(linkedProject.current_stage || result.current_stage || job.current_stage || 0),
    projectLifecycleStatus: normalizeProjectLifecycleStatus(
      linkedProject.lifecycle_status || projectLifecycle.status || job.project_lifecycle_status
    ),
    projectLifecycleReason: linkedProject.retirement_reason || projectLifecycle.reason || "",
    projectLifecycleUpdatedAt: linkedProject.lifecycle_updated_at || projectLifecycle.updated_at || "",
    clientProgress: safeJsonObject(job.client_progress, {}),
    drawingFilesState: job.client_drawing_files_state || "ready",
    fileName: intakeFile?.original_name || job.fileName || "",
    thumbnailRef: job.client_thumbnail_ref || null,
    previewUrl: job.client_preview_url || job.previewUrl || result.preview_url || "",
    dimensions: dimensionsText,
    tolerance: result.tolerance || firstItem.tolerance || "",
    fireStandard: result.fire_standard || firstItem.fire_standard || "",
    packaging: result.packaging || "",
    siteAccess: result.site_access || "",
    questions,
    rfqDraft,
    items: items.map((item, idx) => ({
      id: item.id || `DRAFT-ITEM-${idx + 1}`,
      sku: item.sku || item.sku_code || item.item_no || item.itemNo || "",
      trackingId: item.tracking_id || item.trackingId || item.qr_tracking_id || item.qrTrackingId || "",
      trackingUrl: item.tracking_url || item.trackingUrl || item.qr_url || item.qrUrl || "",
      typeCn: item.item_type_cn || item.typeCn || "Customer bespoke item",
      typeEn: item.item_type_en || item.typeEn || "Submitted Bespoke Item",
      qty: Number(item.quantity || item.qty || 0),
      qtyDisplay: item.quantity_text || item.qtyDisplay || String(item.quantity || item.qty || ""),
      dimensions: item.dimensions || {},
      dimensionsText:
        item.dimensions_text ||
        (typeof item.dimensions === "string" ? item.dimensions : formatDimensionPayload(item.dimensions || {})),
      tolerance: item.tolerance || "",
      materialCn: item.material_cn || item.materialCn || "To confirm",
      materialEn: item.material_en || item.materialEn || "To confirm",
      style: item.style_en || item.style_cn || item.style || "",
      fabricCode: item.fabric_code || item.fabricCode || "",
      finish: item.finish_en || item.finish_cn || item.finish || "",
      finishEn: item.finish_en || item.finishEn || "",
      finishCn: item.finish_cn || item.finishCn || "",
      color: item.color_en || item.color_cn || item.color || "",
      colorCn: item.color_cn || item.colorCn || "",
      colorEn: item.color_en || item.colorEn || "",
      hardware: item.hardware || "",
      visibleFeatures: item.visible_features_en || item.visible_features_cn || [],
      visualConfidence: Number(item.confidence || 0),
      usageLocation: item.usage_location || item.usageLocation || "",
      fireStandard: item.fire_standard || item.fireStandard || "",
      originalUnitPrice: Number(
        item.original_unit_price || item.originalUnitPrice || item.unit_price || item.unitPrice || 0
      ),
      unitPrice: Number(item.unit_price || item.unitPrice || item.original_unit_price || item.originalUnitPrice || 0),
      currency: item.currency || result.currency || project.currency || "USD",
      notesCn: item.notes_cn || item.notesCn || "",
      notesEn: item.notes_en || item.notesEn || item.note || "",
      itemRef: item.item_ref || item.itemRef || "",
      customerModel: customerItemRef(item),
      requirementStatus: item.requirement_status || item.requirementStatus || "",
      quantityReconciliation: item.quantity_reconciliation || item.quantityReconciliation || null,
      variantOptions: item.variant_options || item.variantOptions || [],
      imageUrl: item.image_url || item.imageUrl || item.preview_url || "",
      thumbnailRef: item.thumbnail_ref || null,
      technicalDrawing: normalizeTechnicalDrawing(item)
    })),
    payments: payments.map((payment, idx) => ({
      id: payment.id || `DRAFT-PAYMENT-${idx + 1}`,
      milestoneCn: payment.milestone_cn || payment.milestoneCn || payment.milestone_en || payment.milestone || "",
      milestoneEn: payment.milestone_en || payment.milestoneEn || payment.milestone_cn || payment.milestone || "",
      amount: Number(payment.amount || 0),
      status: payment.status || "Pending",
      date: payment.payment_date || payment.date || "Pending"
    }))
  };
};

const buildProjectGroupsFromJobs = (jobs = []) => {
  const groups = new Map();

  jobs
    .filter(activeProjectJob)
    .map((job) => normalizeReviewJob(job))
    .forEach((job) => {
      const projectKey = job.projectKey || job.id;
      const existing = groups.get(projectKey);

      if (existing) {
        existing.jobs.push(job);
        if ((!existing.projectName || existing.projectName === "To confirm") && job.projectName) {
          existing.projectName = job.projectName;
        }
        return;
      }

      groups.set(projectKey, {
        key: projectKey,
        projectId: job.projectId,
        projectName: job.projectName || "To confirm",
        jobs: [job]
      });
    });

  return Array.from(groups.values()).map((group) => ({
    ...group,
    destination: projectDisplayDestination(group.jobs),
    pendingImports: jobs.filter(
      (job) =>
        job.project_id === group.projectId &&
        job.result_json?.source_mode !== "client_furniture" &&
        ["processing", "preview"].includes(job.client_import_state)
    ).length,
    openChangeRequests: jobs
      .filter((job) => job.project_id === group.projectId)
      .reduce(
        (total, job) =>
          total +
          (safeJsonObject(job.result_json, {}).client_change_requests || []).filter((request) =>
            ["pending", "in_review"].includes(request.status)
          ).length,
        0
      ),
    jobs: group.jobs.sort((a, b) => {
      const aAdded = a.sourceMode === "client_furniture",
        bAdded = b.sourceMode === "client_furniture";
      if (aAdded !== bAdded) return aAdded ? 1 : -1;
      const byDate = new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
      return aAdded ? -byDate : byDate;
    })
  }));
};

const getReviewItemMergeKey = (item = {}) =>
  String(item.id || "").trim() ||
  [item.typeEn || item.typeCn, item.dimensionsText, item.materialEn || item.materialCn, item.finish, item.color]
    .map(normalizeGroupingText)
    .filter(Boolean)
    .join("|");

const mergeNormalizedProjectJobs = (jobs = [], preferredJobId = "", projectKey = "") => {
  const normalizedJobs = jobs.filter(Boolean);
  if (!normalizedJobs.length) return null;

  const preferredJob = normalizedJobs.find((job) => String(job.id) === String(preferredJobId));
  const base = preferredJob || normalizedJobs[0];
  const itemMap = new Map();

  normalizedJobs.forEach((job) => {
    (job.items || []).forEach((item, itemIndex) => {
      const key = JSON.stringify([getReviewItemMergeKey(item) || `${job.id}-item-${itemIndex}`, item.customerModel]);
      const quantity = Number(item.qty || item.quantity || 0);
      const existing = itemMap.get(key);
      if (existing) {
        const mergedQuantity = Number(existing.qty || 0) + quantity;
        itemMap.set(key, {
          ...existing,
          qty: mergedQuantity,
          qtyDisplay: `${mergedQuantity} pcs`,
          sourceJobIds: Array.from(new Set([...(existing.sourceJobIds || []), job.id]))
        });
        return;
      }

      itemMap.set(key, {
        ...item,
        qty: quantity,
        qtyDisplay: item.qtyDisplay || `${quantity} pcs`,
        sourceJobIds: [job.id]
      });
    });
  });

  const items = Array.from(itemMap.values());
  const totalQuantity = items.reduce((total, item) => total + Number(item.qty || 0), 0);
  const hasWorkflow = (job) => Object.keys(job.clarificationWorkflow || {}).length > 0;
  const reviewedJob = hasWorkflow(base) ? base : normalizedJobs.find(hasWorkflow);
  const reviewStatuses = normalizedJobs.map((job) => job.reviewStatus);
  const reviewStatus = reviewStatuses.includes("revision_requested")
    ? "revision_requested"
    : reviewStatuses.every((status) => ["approved", "rfq_ready"].includes(status))
      ? reviewStatuses.includes("rfq_ready")
        ? "rfq_ready"
        : "approved"
      : reviewStatuses.includes("pending")
        ? "pending"
        : base.reviewStatus;

  return {
    ...base,
    destination: projectDisplayDestination(normalizedJobs, base),
    projectKey: projectKey || base.projectKey,
    projectId: normalizedJobs.find((job) => job.projectId)?.projectId || base.projectId || null,
    sourceMode: normalizedJobs.every((job) => job.sourceMode === "set_furniture") ? "set_furniture" : base.sourceMode,
    jobIds: normalizedJobs.map((job) => job.id),
    orderCount: normalizedJobs.length,
    items,
    quantityText: `${totalQuantity} pcs / ${items.length} designs`,
    reviewStatus,
    questions: Array.from(new Set(normalizedJobs.flatMap((job) => job.questions || []))),
    clarificationWorkflow: reviewedJob?.clarificationWorkflow || {},
    clarificationHistory: reviewedJob?.clarificationHistory || [],
    desiredDeliveryDate: normalizedJobs.find((job) => job.desiredDeliveryDate)?.desiredDeliveryDate || "",
    deliveryWindow: normalizedJobs.find((job) => job.deliveryWindow)?.deliveryWindow || "",
    customerDelivery: normalizedJobs.find((job) => job.customerDelivery)?.customerDelivery || null,
    targetBudget: normalizedJobs.find((job) => job.targetBudget)?.targetBudget || "",
    summaryEn: `${normalizedJobs.length} project order${normalizedJobs.length === 1 ? "" : "s"} merged into ${items.length} BOM line${items.length === 1 ? "" : "s"}.`
  };
};

const buildClientDashboardDemoJobs = () => [
  {
    id: "DEMO-REGENT-02",
    project_id: "DEMO-PROJECT-REGENT",
    project_name: "Regent Grand Hotel",
    destination: "Jiangmen, Guangdong",
    quantity_text: "8 side tables",
    status: "completed",
    review_status: "approved",
    rfq_status: "not_started",
    created_at: "2026-07-14T09:30:00.000Z",
    result_json: {
      project: {
        name: "Regent Grand Hotel",
        client_name: "Jenkins Contract Interior Studio",
        destination: "Jiangmen, Guangdong",
        desired_delivery_date: "2026-10-20",
        fire_standard: "Not required"
      },
      summary_en:
        "Eight side tables for the hotel lounge extension. Dimensions, walnut finish and brushed brass base are confirmed.",
      items: [
        {
          item_type_cn: "酒店大堂邊几",
          item_type_en: "Hotel Lobby Side Table",
          image_url: "/set-furniture/side-table.jpg",
          quantity: 8,
          dimensions_text: "W 520 x D 520 x H 480 mm",
          material_cn: "胡桃木皮與香檳金不鏽鋼",
          material_en: "Walnut veneer and brushed champagne steel",
          finish: "Matt walnut",
          color: "Warm walnut",
          hardware: "Brushed brass plinth",
          usage_location: "Lobby lounge",
          fire_standard: "Not required"
        }
      ],
      questions: []
    }
  },
  {
    id: "DEMO-REGENT-01",
    project_id: "DEMO-PROJECT-REGENT",
    project_name: "Regent Grand Hotel",
    destination: "Jiangmen, Guangdong",
    quantity_text: "15 dining chairs and 4 lounge chairs",
    status: "needs_review",
    review_status: "revision_requested",
    rfq_status: "draft",
    created_at: "2026-07-12T07:15:00.000Z",
    intake_files: [{ original_name: "regent-chair-reference.jpg" }],
    result_json: {
      project: {
        name: "Regent Grand Hotel",
        client_name: "Jenkins Contract Interior Studio",
        destination: "Jiangmen, Guangdong",
        desired_delivery_date: "2026-10-15"
      },
      summary_en:
        "Guest-room and restaurant seating package. Product types, quantities and upholstery direction are recorded; dimensions and final compliance choice need confirmation.",
      items: [
        {
          item_type_cn: "餐廳餐椅",
          item_type_en: "Restaurant Dining Chair",
          image_url: "/set-furniture/dining-chair.jpg",
          quantity: 15,
          dimensions_text: "To confirm",
          material_cn: "海軍藍亞麻與白橡木",
          material_en: "Navy linen and white oak",
          fabric_code: "L-4410",
          finish: "Matt lacquer",
          color: "Navy",
          usage_location: "All-day dining",
          fire_standard: "UK BS 5852 - Source 5"
        },
        {
          item_type_cn: "客房休閒椅",
          item_type_en: "Guest Room Lounge Chair",
          image_url: "/set-furniture/armchair.jpg",
          quantity: 4,
          dimensions_text: "To confirm",
          material_cn: "皇家藍絲絨",
          material_en: "Royal blue velvet",
          fabric_code: "V-9082",
          finish: "Brushed bronze",
          color: "Royal blue",
          usage_location: "Guest suites",
          fire_standard: "UK BS 5852 - Source 5"
        }
      ],
      fire_standard: "UK BS 5852 - Source 5",
      questions: ["Please confirm the dining chair dimensions.", "Please confirm the final delivery window."]
    }
  },
  {
    id: "DEMO-WESTLAKE-01",
    project_id: "DEMO-PROJECT-WESTLAKE",
    project_name: "Westlake Penthouse",
    destination: "Geneva, Switzerland",
    quantity_text: "1 modular sofa",
    status: "needs_review",
    review_status: "pending",
    rfq_status: "not_started",
    created_at: "2026-07-15T12:20:00.000Z",
    intake_files: [{ original_name: "westlake-sofa-layout.pdf" }],
    result_json: {
      project: {
        name: "Westlake Penthouse",
        client_name: "Jenkins Contract Interior Studio",
        destination: "Geneva, Switzerland",
        desired_delivery_date: "2026-11-30"
      },
      summary_en:
        "Curved modular sofa for the main living room. The layout and reference image have been received and are under specification review.",
      items: [
        {
          item_type_cn: "弧形組合沙發",
          item_type_en: "Curved Modular Sofa",
          image_url: "/set-furniture/sofa.jpg",
          quantity: 1,
          dimensions_text: "Approx. W 4200 x D 1300 mm",
          material_cn: "羊毛混紡面料",
          material_en: "Wool-blend upholstery",
          color: "Warm ivory",
          usage_location: "Main living room",
          fire_standard: "EU EN 1021-1/2"
        }
      ],
      fire_standard: "EU EN 1021-1/2",
      questions: []
    }
  }
];

const buildClientGroupsFromJobs = (jobs = []) => {
  const groups = new Map();

  jobs.forEach((job) => {
    const normalized = normalizeReviewJob(job);
    const clientName = normalized.clientName || "Unassigned client";
    const key = normalized.ownerUserId
      ? `user:${normalized.ownerUserId}`
      : normalizeGroupingText(clientName) || "unassigned-client";
    const existing = groups.get(key);

    if (existing) {
      existing.jobs.push(job);
      return;
    }

    groups.set(key, { key, ownerUserId: normalized.ownerUserId || "", clientName, jobs: [job] });
  });

  return Array.from(groups.values())
    .map((group) => {
      const projects = buildProjectGroupsFromJobs(group.jobs);
      const reviewCount = projects
        .flatMap((project) => project.jobs)
        .filter((job) => job.reviewStatus === "pending").length;
      return { ...group, projects, reviewCount };
    })
    .sort((a, b) => a.clientName.localeCompare(b.clientName));
};

const buildAiOrderOverview = (job) => {
  const lifecycle = deriveProjectLifecycle(job);
  return {
    jobId: job.id,
    projectName: job.projectName,
    destination: job.destination,
    quantityText: job.quantityText,
    status: job.status,
    reviewStatus: job.reviewStatus,
    rfqStatus: job.rfqStatus,
    currentStage: lifecycle.stageNumber,
    stageId: lifecycle.stageId,
    lifecycle,
    summary: job.summaryEn,
    questions: job.questions,
    clientAnswers: job.clientAnswers,
    items: job.items.map((item) => ({
      item: item.typeEn || item.typeCn,
      quantity: item.qty,
      material: item.materialEn || item.materialCn,
      notes: item.notesEn || item.notesCn
    })),
    fileName: job.fileName,
    createdAt: job.createdAt
  };
};

const buildAiProjectOverviewFromJobs = (jobs = [], currentDraft = {}) => {
  const groups = buildProjectGroupsFromJobs(jobs);
  const allJobs = groups.flatMap((group) => group.jobs);
  const latestOrder = allJobs[0] || null;

  return {
    totalProjects: groups.length,
    totalOrders: allJobs.length,
    latestOrder: latestOrder ? buildAiOrderOverview(latestOrder) : null,
    currentDraft,
    projects: groups.slice(0, 8).map((group) => {
      const orders = group.jobs.slice(0, 6).map(buildAiOrderOverview);
      const lifecycle = [...orders].sort(
        (left, right) => Number(right.lifecycle?.stageNumber || 0) - Number(left.lifecycle?.stageNumber || 0)
      )[0]?.lifecycle;
      return {
        projectId: group.projectId,
        projectName: group.projectName,
        destination: group.destination,
        orderCount: group.jobs.length,
        lifecycle,
        orders
      };
    })
  };
};

const buildRfqDraft = (draft) => {
  const items = draft.items || [];
  const estimatedTotal = items.reduce((sum, item) => sum + Number(item.qty || 0) * Number(item.unitPrice || 0), 0);

  return {
    project_name: draft.projectName,
    destination: draft.destination,
    package_status: "draft",
    generated_at: new Date().toISOString(),
    items: items.map((item) => ({
      item: item.typeEn,
      quantity: Number(item.qty || 0),
      dimensions: item.dimensionsText || formatDimensionPayload(item.dimensions || {}),
      tolerance: item.tolerance || draft.tolerance || "",
      material: item.materialEn,
      finish: item.finish || "",
      color: item.color || "",
      hardware: item.hardware || "",
      fire_standard: item.fireStandard || draft.fireStandard || "",
      target_unit_price: Number(item.unitPrice || 0),
      notes: item.notesEn || ""
    })),
    suppliers: PREQUOTE_SUPPLIERS.map((supplier, idx) => ({
      ...supplier,
      estimatedTotal: Math.round(estimatedTotal * (0.95 + idx * 0.06))
    }))
  };
};

function App() {
  console.log("=== APP COMPONENT EXECUTING ===");
  const [currentView, setCurrentStageView] = useState(() => (getItemTrackingRequest() ? "ClientPortal" : "Marketing")); // Views: "Marketing", "Backoffice", "ClientPortal", "SupplierPortal"
  const [setFurnitureCategory, setSetFurnitureCategory] = useState("sofa");
  const [setFurnitureProduct, setSetFurnitureProduct] = useState("");
  const [lang, setLang] = useState("Cn"); // Language: "Cn" or "En"
  useEffect(() => {
    document.documentElement.lang = lang === "Cn" ? "zh-HK" : "en";
  }, [lang]);
  const [marketingTab, setMarketingTab] = useState("Overview"); // "Overview", "CaseStudies", "OurStory", "Contact"
  const [contactMessage, setContactMessage] = useState("");
  const [clientPortalTab, setClientPortalTab] = useState("Tracker"); // "Tracker", "Intake"
  const [openFaq, setOpenFaq] = useState(null); // Accordion FAQ toggle
  const [isIntakeUploading, setIsIntakeUploading] = useState(false); // For upload animation
  const [parsingLogs, setParsingLogs] = useState([]); // Real-time parsing logs

  // Premium Auth Gate States
  const [user, setUser] = useState(null);
  const [showAuthGate, setShowAuthGate] = useState(false);
  const [authMode, setAuthMode] = useState("login"); // "login" or "signup"
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState("");
  const [supabaseSessionUser, setSupabaseSessionUser] = useState(null);
  const [supabaseAuthReady, setSupabaseAuthReady] = useState(false);
  const [adminAccessStatus, setAdminAccessStatus] = useState("checking");
  const [showSupportReview, setShowSupportReview] = useState(false);
  const isStaffUser = Boolean(user?.isStaff);
  const isSupplierUser = Boolean(user?.isSupplier);

  // Custom Registration Input States
  const [signupName, setSignupName] = useState("");
  const [signupEmail, setSignupEmail] = useState("");
  const [signupCompany, setSignupCompany] = useState("");
  const [signupPassword, setSignupPassword] = useState("");
  const [signupMessenger, setSignupCompanyMessenger] = useState("WeChat");
  const [signupMessengerId, setSignupMessengerId] = useState("");

  // B2B Client Intake Form States
  const [intakeProjectName, setIntakeProjectName] = useState("");
  const [intakeDestination, setIntakeDestination] = useState("");
  const [intakeQuantity, setIntakeQuantity] = useState("");
  const [intakeItemType, setIntakeItemType] = useState("");
  const [intakeUsageLocation, setIntakeUsageLocation] = useState("");
  const [intakeLength, setIntakeLength] = useState("");
  const [intakeWidth, setIntakeWidth] = useState("");
  const [intakeHeight, setIntakeHeight] = useState("");
  const [intakeDimensionUnit, setIntakeDimensionUnit] = useState("mm");
  const [intakeTolerance, setIntakeTolerance] = useState("±5mm");
  const [intakeMaterial, setIntakeMaterial] = useState("");
  const [intakeFabricCode, setIntakeFabricCode] = useState("");
  const [intakeFinish, setIntakeFinish] = useState("");
  const [intakeColor, setIntakeColor] = useState("");
  const [intakeHardware, setIntakeHardware] = useState("");
  const [intakeDesiredDeliveryDate, setIntakeDesiredDeliveryDate] = useState("");
  const [intakeDeliveryWindow, setIntakeDeliveryWindow] = useState("");
  const [intakeDeliveryAddress, setIntakeDeliveryAddress] = useState("");
  const [intakeTargetBudget, setIntakeTargetBudget] = useState("");
  const [intakeCurrency, setIntakeCurrency] = useState("USD");
  const [intakeFireStandard, setIntakeFireStandard] = useState("UK BS 5852 - Source 5 (Crib 5)");
  const [intakePackaging, setIntakePackaging] = useState("");
  const [intakeSiteAccess, setIntakeSiteAccess] = useState("");
  const [intakeAdditionalNotes, setIntakeAdditionalNotes] = useState("");
  const [intakeSelectedFile, setIntakeSelectedFile] = useState(null);
  const [intakeSelectedFileName, setIntakeSelectedFileName] = useState("");
  const [intakeUploadedFileId, setIntakeUploadedFileId] = useState(null);
  const [intakeUploadStatus, setIntakeUploadStatus] = useState("");
  const [intakeUploadProgress, setIntakeUploadProgress] = useState(0);
  const [intakeFileUploading, setIntakeFileUploading] = useState(false);
  const [ffeAnalysisJobId, setFfeAnalysisJobId] = useState("");
  const [ffeConfirmationSaving, setFfeConfirmationSaving] = useState(false);
  const [latestIntakeJob, setLatestIntakeJob] = useState(null);
  const [liveIntakeWarning, setLiveIntakeWarning] = useState("");
  const [submittedTrackerProject, setSubmittedTrackerProject] = useState(null);
  const [trackerPreviewUrl, setTrackerPreviewUrl] = useState("");
  const [intakeReviewJobs, setIntakeReviewJobs] = useState([]);
  const [selectedReviewJobId, setSelectedReviewJobId] = useState(() => safeGetItem("crafton_admin_selected_job_id"));
  const [expandedIntakeClientKey, setExpandedIntakeClientKey] = useState("");
  const [reviewDraft, setReviewDraft] = useState(null);
  const [reviewNote, setReviewNote] = useState("");
  const [prequoteNotice, setPrequoteNotice] = useState("");
  const [intakeApprovalSaving, setIntakeApprovalSaving] = useState(false);
  const [pdfRetrySaving, setPdfRetrySaving] = useState(false);
  const [intakeBomDraftGenerated, setIntakeBomDraftGenerated] = useState(false);
  const [verifiedBom, setVerifiedBom] = useState(null);
  const [intakeBomDraftSaving, setIntakeBomDraftSaving] = useState(false);
  const [intakeBomDraftMessage, setIntakeBomDraftMessage] = useState("");
  const [intakeItemFilter, setIntakeItemFilter] = useState("all");
  const [intakeDetailKey, setIntakeDetailKey] = useState("");
  const rfqDraftSavingRef = useRef(false);
  const bomSavingRef = useRef(false);
  const approvalSavingRef = useRef(false);
  const [intakeFlowMenuOpen, setIntakeFlowMenuOpen] = useState(false);
  const [intakeDisclosure, setIntakeDisclosure] = useState("");
  const [replyReviewJobId, setReplyReviewJobId] = useState(null);
  const replyReviewTriggerRef = useRef(null);
  const [questionItem, setQuestionItem] = useState("");
  const [adminIntakePreview, setAdminIntakePreview] = useState({
    jobId: "",
    url: "",
    status: "idle",
    message: ""
  });
  const [clientProjectJobs, setClientProjectJobs] = useState([]);
  const [clientProjectsLoading, setClientProjectsLoading] = useState(true);
  const [clientAnswerDrafts, setClientAnswerDrafts] = useState({});
  const [clientAnswerSubmitState, setClientAnswerSubmitState] = useState({});
  const [adminRfqBatches, setAdminRfqBatches] = useState([]);
  const [adminSupplierQuotes, setAdminSupplierQuotes] = useState([]);
  const [adminApprovals, setAdminApprovals] = useState([]);
  const [adminInspectionReports, setAdminInspectionReports] = useState([]);
  const [adminShipmentDocuments, setAdminShipmentDocuments] = useState([]);
  const [adminWorkflowEvents, setAdminWorkflowEvents] = useState([]);
  const [adminProjectFiles, setAdminProjectFiles] = useState([]);
  const [adminDataStatus, setAdminDataStatus] = useState({ loaded: false, missingTables: [] });
  const [supportMessages, setSupportMessages] = useState([
    {
      sender: "ai",
      text: "您好，我是 Crafton 项目客服。您可以直接描述项目、数量、交付地、材质、防火要求，或上传 PDF / 图片 / Excel。我会先帮您整理需求，并提交给 Crafton 顾问团队跟进项目草稿。"
    }
  ]);
  const [supportInput, setSupportInput] = useState("");
  const [supportSelectedFile, setSupportSelectedFile] = useState(null);
  const [supportSelectedFileName, setSupportSelectedFileName] = useState("");
  const [supportUploadedFileId, setSupportUploadedFileId] = useState(null);
  const [supportSubmittedJobId, setSupportSubmittedJobId] = useState(null);
  const [supportConversationId, setSupportConversationId] = useState(null);
  const [supportIsTyping, setSupportIsTyping] = useState(false);
  const [supportStatus, setSupportStatus] = useState("");

  const [currentStageIndex, setCurrentStageIndex] = useState(0); // S01 to S17
  const [adminWorkspaceMode, setAdminWorkspaceMode] = useState("overview");
  const [adminPortfolioSearch, setAdminPortfolioSearch] = useState("");
  const [adminPortfolioFilter, setAdminPortfolioFilter] = useState("all");
  const [adminPortfolioClientKey, setAdminPortfolioClientKey] = useState("");
  const [adminProjectActionDialog, setAdminProjectActionDialog] = useState(null);
  const [adminProjectActionReason, setAdminProjectActionReason] = useState("");
  const [adminProjectDeleteConfirmation, setAdminProjectDeleteConfirmation] = useState("");
  const [adminProjectActionState, setAdminProjectActionState] = useState({ saving: false, error: "" });
  const [activeAdminFlow, setActiveAdminFlow] = useState(() => {
    const savedFlow = safeGetItem("crafton_admin_active_flow");
    return ["intake", "sourcing", "production", "shipping"].includes(savedFlow) ? savedFlow : "intake";
  });
  const [order, setOrder] = useState(JSON.parse(JSON.stringify(mockData.initialOrder)));
  const [logs, setLogs] = useState(JSON.parse(JSON.stringify(mockData.changeLogs)));
  const [chatMessages, setChatMessages] = useState([
    {
      sender: "client",
      text: "Hi, need 40 lobby armchairs and 20 club chairs for St Albans lobby. Blue style. Must pass UK fire safety."
    }
  ]);
  const [inputText, setInputText] = useState("");
  const [isBiddingDone, setIsBiddingDone] = useState(false);
  const [selectedSupplier, setSelectedSupplier] = useState(null);
  const [fabricCompatibilityTest, setFabricCompatibilityTest] = useState(null); // null, 'passed', 'blocked'
  const [splitDeliveryActive, setSplitDeliveryActive] = useState(false);
  const [isCrib5Blocked, setIsCrib5Blocked] = useState(false);
  const terminalEndRef = useRef(null);
  const supportConversationIdRef = useRef(null);
  const intakeFileInputRef = useRef(null);
  const lastProfileSyncRef = useRef("");
  const prequoteWorkspaceLoadRef = useRef(null);
  const prequoteWorkspaceLoadedRef = useRef(false);
  const trackingAuthPromptedRef = useRef(false);
  const portalOwnerIdRef = useRef("");
  const portalEpochRef = useRef(0);
  const interruptedWorkspaceRead = useRef(false);
  const portalRefreshRef = useRef(createRefreshQueue());
  const previewCacheRef = useRef(createSignedPreviewCache());
  const reviewDataVersionRef = useRef(0);
  const reviewPreviewRowsRef = useRef(null);
  const lastReviewSyncRef = useRef(null);
  const operationalProjectRef = useRef(order?.id || "");
  operationalProjectRef.current = order?.id || "";

  // Material Studio Swatch Configurator States
  const [selectedFabric, setSelectedFabric] = useState("FAB-02"); // default Navy Classic Linen
  const [selectedLeg, setSelectedLeg] = useState("matte-black"); // default Matte Black Steel
  const [configuratorCrib5Blocked, setConfiguratorCrib5Blocked] = useState(false);

  // Interactive Playgrounds State Variables
  const [signatureApproved, setSignatureApproved] = useState(false);
  const [crib5TestStatus, setCrib5TestStatus] = useState("idle"); // 'idle', 'running', 'passed', 'failed'
  const [crib5Progress, setCrib5Progress] = useState(0);
  const [rfqDispatched, setRfqDispatched] = useState(false);
  const [docAudited, setDocAudited] = useState(false);
  const [archiveHashed, setArchiveHashed] = useState(false);
  const [showVolumetricSimulation, setShowVolumetricSimulation] = useState(false);
  const [loadingAiContext, setLoadingAiContext] = useState(null);
  const [loadingAiResult, setLoadingAiResult] = useState(null);
  const [loadingAiSaveStatus, setLoadingAiSaveStatus] = useState("");
  const loadingAiFrameRef = useRef(null);
  const loadingAiPopupRef = useRef(null);

  // WOW effect state variables for homepage V1.2 enhancements
  const [activeSwatch, setActiveSwatch] = useState("nubuck"); // nubuck, linen, gold, walnut
  const [blueprintSliderPos, setBlueprintSliderPos] = useState(50);
  const [demoMilestone, setDemoMilestone] = useState("frame");
  const activeWorkshopMedia = WORKSHOP_MILESTONE_MEDIA[demoMilestone] || WORKSHOP_MILESTONE_MEDIA.frame;

  // V1.2/1.3 Intake Modal States
  const [activeIntakeModal, setActiveIntakeModal] = useState(null); // 'pdf', 'excel', 'words', 'item', or null
  const [modalProjectName, setModalProjectName] = useState("");
  const [modalDestination, setModalDestination] = useState("");
  const [modalQuantity, setModalQuantity] = useState("40");
  const [modalTextBrief, setModalTextBrief] = useState("");
  const [modalFilePreloaded, setModalFilePreloaded] = useState(false);
  const [modalFilePreloadedName, setModalFilePreloadedName] = useState("");
  const [modalSelectedFile, setModalSelectedFile] = useState(null);
  const [pendingSetFurnitureSelection, setPendingSetFurnitureSelection] = useState(null);
  const [selectedProject, setSelectedProject] = useState(null); // null or project object for detail overlay modal

  // V1.3 Marketing Bespoke Simulation States (Now modularly encapsulated in CVQASimulator and ClientPortalTeaser)

  useEffect(() => {
    const handleLoadingAiMessage = (event) => {
      if (event.origin !== window.location.origin) return;
      const isEmbeddedTool = event.source === loadingAiFrameRef.current?.contentWindow;
      const isPopupTool = event.source === loadingAiPopupRef.current;
      if (!isEmbeddedTool && !isPopupTool) return;
      if (event.data?.type === "CRAFTON_LOADING_READY" && loadingAiContext) {
        event.source.postMessage({ type: "CRAFTON_LOADING_INIT", payload: loadingAiContext }, window.location.origin);
      }
      if (event.data?.type === "CRAFTON_LOADING_RESULT") {
        setLoadingAiResult(event.data.payload || null);
        setLoadingAiSaveStatus("");
      }
    };

    window.addEventListener("message", handleLoadingAiMessage);
    return () => window.removeEventListener("message", handleLoadingAiMessage);
  }, [loadingAiContext]);

  const sendLoadingAiContext = () => {
    if (!loadingAiContext || !loadingAiFrameRef.current?.contentWindow) return;
    loadingAiFrameRef.current.contentWindow.postMessage(
      { type: "CRAFTON_LOADING_INIT", payload: loadingAiContext },
      window.location.origin
    );
  };

  const openLoadingAiPopup = () => {
    const popup = window.open(
      `/loading-ai/index.html?lang=${lang === "Cn" ? "cn" : "en"}&projectId=${encodeURIComponent(loadingAiContext?.projectId || "")}`,
      "_blank"
    );
    if (popup) loadingAiPopupRef.current = popup;
  };

  const saveLoadingAiPlan = async () => {
    if (!loadingAiContext?.projectId || !loadingAiResult) return;
    const client = getSupabaseBrowserClient();
    if (!client) {
      setLoadingAiSaveStatus("Supabase is not connected.");
      return;
    }

    setLoadingAiSaveStatus("Saving packing plan...");
    try {
      const { error } = await client.from("packing_plans").insert({
        project_id: loadingAiContext.projectId,
        stage_id: "S12",
        status: "generated",
        engine_mode: loadingAiResult.engineMode || "fast",
        container_type: loadingAiResult.containerType || "40HQ",
        total_containers: Number(loadingAiResult.totalContainers || 0),
        utilization_percent: Number(loadingAiResult.utilizationPercent || 0),
        unpacked_count: Number(loadingAiResult.unpackedCount || 0),
        plan_json: loadingAiResult,
        generated_at: loadingAiResult.generatedAt || new Date().toISOString()
      });
      if (error) throw error;

      const { error: projectError } = await client
        .from("projects")
        .update({ current_stage: 12 })
        .eq("id", loadingAiContext.projectId);
      if (projectError) throw projectError;

      const { error: eventError } = await client.from("workflow_events").insert({
        project_id: loadingAiContext.projectId,
        stage_id: "S12",
        event_type: "packing_plan_generated",
        actor: "Cho",
        message_cn: `Loading Planner 已生成 ${loadingAiResult.totalContainers || 0} 个货柜方案。`,
        message_en: `Loading Planner generated a ${loadingAiResult.totalContainers || 0}-container packing plan.`,
        payload: {
          container_type: loadingAiResult.containerType,
          utilization_percent: loadingAiResult.utilizationPercent,
          unpacked_count: loadingAiResult.unpackedCount
        }
      });
      if (eventError) throw eventError;

      setLoadingAiSaveStatus("Packing plan saved to Supabase.");
      window.dispatchEvent(new window.CustomEvent("crafton:workflow-refresh"));
      await loadAdminOperationalData();
    } catch (error) {
      setLoadingAiSaveStatus(`Save failed: ${error.message || error}`);
    }
  };

  // =====================================================================
  // THE CRAFTON - SESSION & AUTHENTICATION HANDLERS
  // =====================================================================
  const handleLogin = (e) => {
    if (e) e.preventDefault();
    if (!signupEmail) {
      alert(lang === "Cn" ? "請輸入電子郵件！" : "Please enter your email!");
      return;
    }
    const nameFromEmail = signupEmail.split("@")[0];
    const formattedName = nameFromEmail.charAt(0).toUpperCase() + nameFromEmail.slice(1);
    setUser({
      name: formattedName,
      email: signupEmail,
      company: "Contract Design Ltd",
      messenger: "WhatsApp",
      messengerId: "+44 7700 900077",
      isStaff: isCraftonStaffEmail(signupEmail)
    });
    setShowAuthGate(false);
  };

  const handleSignUp = (e) => {
    if (e) e.preventDefault();
    if (!signupEmail || !signupName) {
      alert(lang === "Cn" ? "請填寫電子郵件與姓名！" : "Please fill in email and name!");
      return;
    }
    setUser({
      name: signupName,
      email: signupEmail,
      company: signupCompany || "Independent Designer",
      messenger: signupMessenger,
      messengerId: signupMessengerId || "N/A",
      isStaff: isCraftonStaffEmail(signupEmail)
    });
    setShowAuthGate(false);
  };

  const handleLogout = () => {
    setUser(null);
    setCurrentStageView("Marketing");
    setMarketingTab("Overview");
  };

  const syncAuthenticatedUserProfile = async (supabaseUser, profilePatch = {}) => {
    if (!supabaseUser) return;

    const client = getSupabaseBrowserClient();
    if (!client) return;

    const appUser = mapSupabaseUserToAppUser(supabaseUser, profilePatch);
    const hasExplicitProfilePatch = Object.keys(profilePatch || {}).length > 0;
    const profileFingerprint = JSON.stringify({
      id: supabaseUser.id,
      name: appUser.name,
      company: appUser.company,
      messenger: appUser.messenger,
      messengerId: appUser.messengerId,
      avatarUrl: appUser.avatarUrl || null
    });

    if (!hasExplicitProfilePatch && lastProfileSyncRef.current === profileFingerprint) {
      return;
    }

    try {
      await client.from("user_profiles").upsert(
        {
          user_id: supabaseUser.id,
          full_name: appUser.name,
          company: appUser.company,
          preferred_messenger: appUser.messenger,
          messenger_id: appUser.messengerId,
          avatar_url: appUser.avatarUrl || null,
          onboarding_status: "active"
        },
        { onConflict: "user_id" }
      );

      const identities = Array.isArray(supabaseUser.identities) ? supabaseUser.identities : [];
      const providerRows =
        identities.length > 0
          ? identities
              .map((identity) => ({
                user_id: supabaseUser.id,
                provider: identity.provider,
                provider_subject: identity.id || identity.identity_id,
                email: supabaseUser.email || identity.identity_data?.email || null,
                email_verified: Boolean(supabaseUser.email_confirmed_at || identity.identity_data?.email_verified),
                last_used_at: new Date().toISOString()
              }))
              .filter(
                (identity) => ["email", "google", "apple"].includes(identity.provider) && identity.provider_subject
              )
          : [
              {
                user_id: supabaseUser.id,
                provider: "email",
                provider_subject: supabaseUser.id,
                email: supabaseUser.email || null,
                email_verified: Boolean(supabaseUser.email_confirmed_at),
                last_used_at: new Date().toISOString()
              }
            ];

      if (providerRows.length > 0) {
        await client.from("account_identities").upsert(providerRows, { onConflict: "provider,provider_subject" });
      }
      lastProfileSyncRef.current = profileFingerprint;
    } catch (err) {
      console.warn("User profile sync failed. Has the identity migration been run?", err.message || err);
    }
  };

  const handleAuthLogin = async (e) => {
    if (e) e.preventDefault();
    setAuthError("");

    const client = getSupabaseBrowserClient();
    if (!client) {
      setAuthError(
        lang === "Cn"
          ? "账户服务暂时不可用，请稍后再试。"
          : "The account service is temporarily unavailable. Please try again later."
      );
      return;
    }

    if (!signupEmail || !signupPassword) {
      setAuthError(lang === "Cn" ? "请输入邮箱和密码。" : "Please enter email and password.");
      return;
    }

    setAuthLoading(true);
    try {
      const { data, error } = await client.auth.signInWithPassword({
        email: signupEmail.trim(),
        password: signupPassword
      });

      if (error) throw error;
      if (!data?.user) throw new Error("No authenticated user returned.");

      setSupabaseSessionUser(data.user);
      setSupabaseAuthReady(true);
      const appUser = mapSupabaseUserToAppUser(data.user);
      setUser(appUser);
      if (appUser.isSupplier) setCurrentStageView("SupplierPortal");
      setShowAuthGate(false);
    } catch (err) {
      setAuthError(err.message || "Sign in failed.");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleAuthSignUp = async (e) => {
    if (e) e.preventDefault();
    setAuthError("");

    const client = getSupabaseBrowserClient();
    if (!client) {
      setAuthError(
        lang === "Cn"
          ? "账户服务暂时不可用，请稍后再试。"
          : "The account service is temporarily unavailable. Please try again later."
      );
      return;
    }

    if (!signupEmail || !signupName || !signupPassword) {
      setAuthError(lang === "Cn" ? "请填写邮箱、姓名和密码。" : "Please fill in email, name, and password.");
      return;
    }

    if (signupPassword.length < 8) {
      setAuthError(lang === "Cn" ? "密码至少 8 位。" : "Password must be at least 8 characters.");
      return;
    }

    setAuthLoading(true);
    const profilePatch = {
      name: signupName,
      email: signupEmail,
      company: signupCompany || "Independent Designer",
      messenger: signupMessenger,
      messengerId: signupMessengerId || "N/A"
    };

    try {
      const { data, error } = await client.auth.signUp({
        email: signupEmail.trim(),
        password: signupPassword,
        options: {
          emailRedirectTo: getOAuthRedirectUrl(),
          data: {
            full_name: signupName,
            company: signupCompany || "Independent Designer",
            preferred_messenger: signupMessenger,
            messenger_id: signupMessengerId || "N/A"
          }
        }
      });

      if (error) throw error;
      if (data?.user) await syncAuthenticatedUserProfile(data.user, profilePatch);

      if (data?.session && data?.user) {
        setUser(mapSupabaseUserToAppUser(data.user, profilePatch));
        setShowAuthGate(false);
      } else {
        setAuthError(
          lang === "Cn"
            ? "注册已送出，请到邮箱完成验证后再登录。"
            : "Registration submitted. Please verify your email, then sign in."
        );
      }
    } catch (err) {
      setAuthError(err.message || "Registration failed.");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleAuthOAuthSignIn = async (provider) => {
    setAuthError("");
    const client = getSupabaseBrowserClient();
    if (!client) {
      setAuthError(
        lang === "Cn"
          ? "账户服务暂时不可用，请稍后再试。"
          : "The account service is temporarily unavailable. Please try again later."
      );
      return;
    }

    setAuthLoading(true);
    const { error } = await client.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: getOAuthRedirectUrl()
      }
    });

    if (error) {
      setAuthError(error.message || `${provider} sign in failed.`);
      setAuthLoading(false);
    }
  };

  const resetClientPortalAccountData = () => {
    portalEpochRef.current += 1;
    interruptedWorkspaceRead.current = false;
    portalRefreshRef.current = createRefreshQueue();
    previewCacheRef.current = createSignedPreviewCache();
    reviewDataVersionRef.current += 1;
    reviewPreviewRowsRef.current = null;
    lastReviewSyncRef.current = null;
    clearVerifiedBrowserUser(getSupabaseBrowserClient());
    setIntakeReviewJobs([]);
    resetAdminOperationalData();
    setClientProjectJobs([]);
    setClientProjectsLoading(true);
    setClientAnswerDrafts({});
    setClientAnswerSubmitState({});
    setSubmittedTrackerProject(null);
    setLatestIntakeJob(null);
    setTrackerPreviewUrl("");
    setFfeAnalysisJobId("");
    prequoteWorkspaceLoadRef.current = null;
    prequoteWorkspaceLoadedRef.current = false;
  };

  const handleAuthLogout = async () => {
    const client = getSupabaseBrowserClient();
    setAuthError("");
    setAuthLoading(false);
    setSupabaseSessionUser(null);
    setSupabaseAuthReady(true);
    setAdminAccessStatus("unauthenticated");
    setUser(null);
    setSupportConversationId(null);
    setSupportUploadedFileId(null);
    setSupportSubmittedJobId(null);
    supportConversationIdRef.current = null;
    lastProfileSyncRef.current = "";
    setCurrentStageView("Marketing");
    setMarketingTab("Overview");
    setClientPortalTab("Tracker");
    portalOwnerIdRef.current = "";
    resetClientPortalAccountData();
    clearSupabaseAuthStorage();

    if (client) {
      client.auth
        .signOut({ scope: "global" })
        .catch((err) => console.warn("Supabase sign out failed:", err.message || err));
    }
  };

  const loginAsDemo = (role) => {
    if (role === "client") {
      setUser({
        name: "Sarah Jenkins",
        isDemo: true,
        email: "sarah@jenkins-design.co.uk",
        company: "Jenkins Contract Interior Studio",
        messenger: "WhatsApp",
        messengerId: "+44 7700 900077",
        isStaff: false
      });
      setClientProjectJobs(buildClientDashboardDemoJobs());
      setClientProjectsLoading(false);
      setClientPortalTab("Tracker");
    } else if (role === "cho") {
      if (getSupabaseBrowserClient()) {
        setSignupEmail("cho@crafton.com");
        setAuthMode("login");
        setAuthError(
          lang === "Cn"
            ? "管理员必须使用真实 Supabase 账号登录，输入 Cho 的密码后才能读取全部客户订单。"
            : "Administrators must sign in with the real Supabase account before customer orders can be loaded."
        );
        setShowAuthGate(true);
        return;
      }
      setUser({
        name: "Cho (Manager)",
        email: "cho@crafton.com",
        company: "The Crafton Ltd",
        messenger: "WeChat",
        messengerId: "cho_crafton",
        isStaff: true
      });
    }
    setShowAuthGate(false);
  };

  const getPortalSupabaseContext = async ({ requireAuth = true } = {}) => {
    if (!dbConnected || !window.supabase) return null;

    const client = getSupabaseBrowserClient();
    if (!client) return null;

    const supabaseUser = await getVerifiedBrowserUser(client);

    if (requireAuth && !supabaseUser) {
      // Quick-access demo users intentionally run the complete intake flow locally.
      // Avoid reopening the production auth gate while they test the customer dashboard.
      if (user && !supabaseSessionUser) return null;
      setAuthMode("login");
      setShowAuthGate(true);
      setAuthError(
        lang === "Cn"
          ? "请先登录，系统才能把操作绑定到你的用户 ID。"
          : "Please sign in so this action can be linked to your user ID."
      );
      return null;
    }

    return { client, supabaseUser };
  };

  const uploadIntakeFileRecord = async ({ file, fileType = "PORTAL_FORM", notes = "", onProgress }) => {
    const context = await getPortalSupabaseContext();
    if (!context) return null;
    if (Number(file?.size || 0) > INTAKE_MAX_FILE_BYTES) {
      throw new Error("This file exceeds the 250MB FF&E upload limit.");
    }

    const { client, supabaseUser } = context;
    const cleanName = file.name.replace(/[^\w.-]+/g, "_");
    let storagePath = `${supabaseUser.id}/${Date.now()}-${cleanName}`;
    let uploadError = null;

    if (Number(file.size || 0) > INTAKE_TUS_THRESHOLD_BYTES) {
      storagePath = await uploadIntakeFileWithTus({ client, file, storagePath, onProgress });
    } else {
      const uploadResult = await withTimeout(
        client.storage.from("intake-files").upload(storagePath, file, {
          contentType: file.type || "application/octet-stream",
          upsert: false
        }),
        INTAKE_UPLOAD_TIMEOUT_MS,
        "File upload to Supabase timed out. Please check the network and Storage bucket policy."
      );
      uploadError = uploadResult.error;
      if (!uploadError) onProgress?.(100, file.size, file.size);
    }

    if (uploadError) throw uploadError;

    const { data: fileRow, error: fileError } = await withTimeout(
      client
        .from("intake_files")
        .insert({
          user_id: supabaseUser.id,
          uploaded_by: supabaseUser.id,
          original_name: file.name,
          storage_bucket: "intake-files",
          storage_path: storagePath,
          mime_type: file.type || null,
          file_size: file.size || null,
          intake_type: fileType,
          notes
        })
        .select()
        .single(),
      INTAKE_DB_TIMEOUT_MS,
      "File metadata was uploaded, but saving the intake_files row timed out."
    );

    if (fileError) throw fileError;
    return fileRow;
  };

  const uploadItemReferenceImage = async ({ jobId, itemIndex, itemRef, sku, file }) => {
    const context = await getPortalSupabaseContext();
    if (!context) throw new Error("A signed-in account is required to add an item reference image.");
    if (!file || !Number.isInteger(Number(itemIndex)) || Number(itemIndex) < 0) {
      throw new Error("Choose a furniture item and product image first.");
    }
    if (Number(file.size || 0) > ITEM_REFERENCE_MAX_FILE_BYTES) {
      throw new Error("Use a JPG, PNG or WebP image no larger than 12MB.");
    }

    const extension = String(file.name || "")
      .split(".")
      .pop()
      .toLowerCase();
    const inferredMimeType =
      file.type || ({ jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" }[extension] ?? "");
    if (!ITEM_REFERENCE_MIME_TYPES.has(inferredMimeType)) {
      throw new Error("Use a JPG, PNG or WebP product image.");
    }

    const { client, supabaseUser } = context;
    const safeName = String(file.name || `reference.${extension || "jpg"}`)
      .replace(/[^A-Za-z0-9._-]+/g, "-")
      .replace(/-+/g, "-")
      .slice(-100);
    const storagePath = `${supabaseUser.id}/item-references/${jobId}/${Number(itemIndex) + 1}-${Date.now()}-${safeName}`;
    let uploaded = false;
    let linkRequested = false;

    try {
      const uploadResult = await withTimeout(
        client.storage.from("intake-files").upload(storagePath, file, {
          contentType: inferredMimeType,
          cacheControl: "3600",
          upsert: false
        }),
        INTAKE_UPLOAD_TIMEOUT_MS,
        "The reference image upload timed out. Please try again."
      );
      if (uploadResult.error) throw uploadResult.error;
      uploaded = true;

      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if (sessionError) throw sessionError;
      const accessToken = sessionData?.session?.access_token;
      if (!accessToken) throw new Error("Your sign-in session expired. Please sign in again.");

      linkRequested = true;
      const response = await withTimeout(
        fetch(AI_SUPPORT_API_URL, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`
          },
          body: JSON.stringify({
            action: "attach_intake_item_reference",
            jobId,
            itemIndex: Number(itemIndex),
            itemRef: itemRef || "",
            sku: sku || "",
            storageBucket: "intake-files",
            storagePath
          })
        }),
        INTAKE_DB_TIMEOUT_MS,
        "The item reference could not be linked in time. Please try again."
      );
      const payload = await readServiceResponse(response);

      await loadPrequoteWorkspace({ background: true }).catch((reloadError) => {
        console.warn("The item reference was saved, but the project view could not be refreshed:", reloadError);
      });
      return payload;
    } catch (error) {
      // A lost acknowledgement can follow a successful database write.
      if (uploaded && (!linkRequested || [400, 401, 403, 404, 409, 413, 415, 422].includes(error?.status))) {
        client.storage
          .from("intake-files")
          .remove([storagePath])
          .catch(() => {});
      }
      throw error;
    }
  };

  const ensurePortalIntakeProject = async ({ client, supabaseUser, projectName, destination, structuredBrief }) => {
    const normalizedProjectName = String(projectName || structuredBrief?.project?.name || "").trim();
    if (!normalizedProjectName || structuredBrief?.schema_version !== "portal_intake_v2") return null;

    const findExistingProject = async () => {
      const { data, error } = await client
        .from("projects")
        .select("id,name,current_stage")
        .eq("user_id", supabaseUser.id)
        .eq("name", normalizedProjectName)
        .maybeSingle();
      if (error) throw error;
      return data || null;
    };

    const existingProject = await findExistingProject();
    if (existingProject?.id) return existingProject;

    const { data: createdProject, error: createError } = await client
      .from("projects")
      .insert({
        user_id: supabaseUser.id,
        name: normalizedProjectName,
        client_name:
          supabaseUser.user_metadata?.full_name ||
          supabaseUser.user_metadata?.name ||
          user?.name ||
          user?.company ||
          "Portal Intake Client",
        client_contact: destination || structuredBrief?.project?.destination || "",
        current_stage: 1
      })
      .select("id,name,current_stage")
      .single();

    if (!createError) return createdProject;
    if (createError.code === "23505") return findExistingProject();
    throw createError;
  };

  const createLiveIntakeJob = async ({
    projectName,
    destination,
    quantity,
    fileType,
    textBrief,
    structuredBrief,
    file,
    intakeFileId: existingIntakeFileId
  }) => {
    const context = await getPortalSupabaseContext();
    if (!context) return null;

    const { client, supabaseUser } = context;
    let intakeFileId = existingIntakeFileId || null;

    if (file && !intakeFileId) {
      const fileRow = await uploadIntakeFileRecord({
        file,
        fileType: fileType || "PORTAL_FORM",
        notes: textBrief || quantity || ""
      });
      intakeFileId = fileRow?.id || null;
    }

    const linkedProject = await ensurePortalIntakeProject({
      client,
      supabaseUser,
      projectName,
      destination,
      structuredBrief
    });

    if (intakeFileId && linkedProject?.id) {
      const { error: fileLinkError } = await client
        .from("intake_files")
        .update({ project_id: linkedProject.id })
        .eq("id", intakeFileId);
      if (fileLinkError) throw fileLinkError;
    }

    const { data: job, error: jobError } = await withTimeout(
      client
        .from("intake_jobs")
        .insert({
          intake_file_id: intakeFileId,
          project_id: linkedProject?.id || null,
          user_id: supabaseUser.id,
          requested_by: supabaseUser.id,
          project_name: projectName || null,
          destination,
          quantity_text: quantity,
          brief_text: [projectName ? `Display project: ${projectName}` : "", textBrief || ""]
            .filter(Boolean)
            .join("\n"),
          result_json: structuredBrief || null,
          step: structuredBrief?.schema_version === "portal_intake_v2" ? "cho_review" : "parse_intake",
          status: structuredBrief?.schema_version === "portal_intake_v2" ? "needs_review" : "queued"
        })
        .select()
        .single(),
      INTAKE_DB_TIMEOUT_MS,
      "Creating the intake job timed out. Please retry after confirming Supabase is connected."
    );

    if (jobError) throw jobError;
    setLatestIntakeJob(job);
    setClientProjectJobs((prev) => [job, ...prev.filter((item) => item.id !== job.id)]);
    return job;
  };

  const summarizeSupportConversation = (messages = supportMessages) => {
    return messages
      .map((message) => `${message.sender === "client" ? "Client" : "Crafton Concierge"}: ${message.text}`)
      .join("\n");
  };

  const ensureSupportConversation = async () => {
    if (supportConversationIdRef.current) return supportConversationIdRef.current;

    const context = await getPortalSupabaseContext();
    if (!context) return null;

    const { client, supabaseUser } = context;
    const { data, error } = await client
      .from("ai_support_conversations")
      .insert({
        user_id: supabaseUser.id,
        requested_by: supabaseUser.id,
        client_name: user?.name || null,
        client_email: user?.email || null,
        company: user?.company || null,
        project_name: intakeProjectName || null,
        destination: intakeDestination || null,
        quantity_text: intakeQuantity || null,
        status: "open"
      })
      .select("id")
      .single();

    if (error) throw error;
    supportConversationIdRef.current = data.id;
    setSupportConversationId(data.id);
    return data.id;
  };

  const saveSupportMessage = async ({ sender, text, attachmentFileId = null, aiPayload = {} }) => {
    try {
      const conversationId = await ensureSupportConversation();
      if (!conversationId) return null;

      const context = await getPortalSupabaseContext();
      if (!context) return null;

      const { client, supabaseUser } = context;
      const { error } = await client.from("ai_support_messages").insert({
        user_id: supabaseUser.id,
        conversation_id: conversationId,
        sender,
        message_text: text,
        attachment_file_id: attachmentFileId,
        ai_payload: aiPayload
      });

      if (error) throw error;
      return conversationId;
    } catch (err) {
      console.warn("AI support message was not persisted:", err.message || err);
      return null;
    }
  };

  const updateSupportConversationSummary = async ({ status = "open", summaryText = "", latestIntakeFileId } = {}) => {
    try {
      const conversationId = await ensureSupportConversation();
      if (!conversationId) return;

      const context = await getPortalSupabaseContext();
      if (!context) return;

      await context.client
        .from("ai_support_conversations")
        .update({
          status,
          project_name: intakeProjectName || null,
          destination: intakeDestination || null,
          quantity_text: intakeQuantity || null,
          summary_text: summaryText || summarizeSupportConversation(),
          latest_intake_file_id: latestIntakeFileId ?? supportUploadedFileId ?? null
        })
        .eq("id", conversationId);
    } catch (err) {
      console.warn("AI support conversation summary was not persisted:", err.message || err);
    }
  };

  const applySupportExtraction = (extracted = {}) => {
    if (extracted.projectName) setIntakeProjectName(extracted.projectName);
    if (extracted.destination) setIntakeDestination(extracted.destination);
    if (extracted.quantityText) setIntakeQuantity(extracted.quantityText);
  };

  const getOwnedClientProjectJobs = () => {
    const authenticatedOwnerId = supabaseSessionUser?.id || "";
    if (authenticatedOwnerId) {
      return filterPortalJobsForOwner(clientProjectJobs, authenticatedOwnerId);
    }
    // Quick-access demo users may use the in-memory demo jobs, but a configured
    // Supabase portal must never fall back to another account's cached jobs.
    if (user && !supabaseSessionUser) return clientProjectJobs;
    return [];
  };

  const getPortalContextJobs = () => {
    return getOwnedClientProjectJobs();
  };

  const buildSupportProjectContext = () =>
    buildAiProjectOverviewFromJobs(getPortalContextJobs(), {
      projectName: intakeProjectName,
      destination: intakeDestination,
      quantityText: intakeQuantity,
      selectedFileName: supportSelectedFileName || intakeSelectedFileName || "",
      draftSource: supportSelectedFileName ? "ai_concierge" : "manual_intake"
    });

  /* legacy tracker fallback disabled after unified project context upgrade
  const buildTrackerContextReply = (latestText) => {
    const overview = buildSupportProjectContext();
    const latestOrder = overview.latestOrder;
    const wantsProgress = /progress|status|stage|when|ready|done|進度|进度|狀態|状态|完成|幾時|什么时候|何時/i.test(latestText);

    if (wantsProgress && latestOrder) {
      return lang === "Cn"
        ? `我看到最新订单是「${latestOrder.projectName || "待确认项目"}」，状态为 ${latestOrder.reviewStatus || latestOrder.status}。${latestOrder.summary || "Crafton 团队正在整理需求草稿。"}`
        : `The latest order I can see is "${latestOrder.projectName || "To confirm"}", currently ${latestOrder.reviewStatus || latestOrder.status}. ${latestOrder.summary || "The Crafton team is preparing the intake draft."}`;
    }

    if (latestOrder) {
      return lang === "Cn"
        ? `收到。我会参考当前项目概览：${latestOrder.projectName || "待确认项目"}，${latestOrder.destination || "目的地待确认"}，${latestOrder.quantityText || "数量待确认"}。请继续补充要新增、修改或查询的内容。`
        : `Received. I will use the current project overview: ${latestOrder.projectName || "To confirm"}, ${latestOrder.destination || "destination pending"}, ${latestOrder.quantityText || "quantity pending"}. Please tell me whether this is a new order, a modification, or a progress question.`;
    }

    return lang === "Cn"
      ? "收到。我还没有看到已提交的项目概览，请先提交一份需求或告诉我项目名、地点、数量和参考资料。"
      : "Received. I do not see a submitted project overview yet, so please share the project name, destination, quantity, and reference files first.";
  };

  */
  const buildTrackerContextReply = (latestText) => {
    const overview = buildSupportProjectContext();
    const latestOrder = overview.latestOrder;
    const wantsProgress = /progress|status|stage|when|ready|done|進度|进度|狀態|状态|完成|幾時|什么时候|何時/i.test(
      latestText
    );

    if (wantsProgress && latestOrder) {
      const lifecycle = latestOrder.lifecycle || deriveProjectLifecycle(latestOrder);
      const production = lifecycle.production || {};
      if (lifecycle.stageNumber >= 9) {
        return lang === "Cn"
          ? `「${latestOrder.projectName || "当前项目"}」已进入 ${lifecycle.stageId} 生产阶段。现有 ${production.updateCount || 0} 个生产工序，最高上报进度 ${production.maxProgressPercent || 0}%；${production.pendingReviewCount || 0} 项等待 Cho 审核，${production.revisionRequiredCount || 0} 项排期需要修改。`
          : `"${latestOrder.projectName || "Current project"}" is now at ${lifecycle.stageId} production. ${production.updateCount || 0} work packages are recorded, with a maximum reported progress of ${production.maxProgressPercent || 0}%; ${production.pendingReviewCount || 0} await Cho review and ${production.revisionRequiredCount || 0} require schedule changes.`;
      }
      return lang === "Cn"
        ? `「${latestOrder.projectName || "当前项目"}」目前处于 ${lifecycle.stageId}（${lifecycle.status}）。`
        : `"${latestOrder.projectName || "Current project"}" is currently at ${lifecycle.stageId} (${lifecycle.status}).`;
    }

    if (latestOrder) {
      return `Received. I will use the current project overview: ${latestOrder.projectName || "To confirm"}, ${
        latestOrder.destination || "destination pending"
      }, ${latestOrder.quantityText || "quantity pending"}. Please tell me whether this is a new order, a modification, or a progress question.`;
    }

    return "Received. I do not see a submitted project overview yet, so please share the project name, destination, quantity, and reference files first.";
  };

  const requestAiSupportReply = async (messages) => {
    let lastError;
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      try {
        return await requestAiSupportReplyOnce(messages);
      } catch (err) {
        lastError = err;
        if (attempt === 1) {
          setSupportStatus("客服连接不稳定，正在自动重试...");
          await new Promise((resolve) => setTimeout(resolve, 800));
        }
      }
    }

    throw lastError;
  };

  const requestAiSupportReplyOnce = async (messages) => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 110000);
    const projectOverview = buildSupportProjectContext();

    let response;
    try {
      response = await fetch(AI_SUPPORT_API_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          messages,
          context: {
            projectName: intakeProjectName,
            destination: intakeDestination,
            quantity: intakeQuantity,
            selectedFileName: supportSelectedFileName,
            clientName: user?.name || "",
            company: user?.company || "",
            preferredLanguage: lang,
            projectOverview
          }
        })
      });
    } finally {
      clearTimeout(timeoutId);
    }

    return readServiceResponse(response);
  };

  const handleSupportSend = async (e) => {
    if (e) e.preventDefault();
    const text = supportInput.trim();
    if (!text || supportIsTyping) return;

    const nextMessages = [...supportMessages, { sender: "client", text }];
    setSupportMessages(nextMessages);
    setSupportInput("");
    setSupportIsTyping(true);
    setSupportStatus("");
    saveSupportMessage({ sender: "client", text }).catch(() => {});

    try {
      const result = await requestAiSupportReply(nextMessages);
      applySupportExtraction(result.extracted);
      setSupportMessages((prev) => [...prev, { sender: "ai", text: result.reply }]);
      setSupportStatus("");
      saveSupportMessage({ sender: "ai", text: result.reply, aiPayload: result }).catch(() => {});
      updateSupportConversationSummary({ summaryText: result.extracted?.briefText || "" }).catch(() => {});
    } catch (err) {
      console.error("AI support reply failed:", err);
      const fallbackText =
        err.name === "AbortError"
          ? "抱歉，这一轮回复超时了。对话没有结束，您可以继续发送消息，或稍后再试。"
          : `抱歉，这一轮客服连接不稳定。对话没有结束，您可以继续发送消息，或直接提交项目需求给 Crafton 团队。${err.requestId ? `（错误编号：${err.requestId}）` : ""}`;
      setSupportMessages((prev) => [
        ...prev,
        {
          sender: "ai",
          text: fallbackText
        }
      ]);
      saveSupportMessage({ sender: "ai", text: fallbackText }).catch(() => {});
    } finally {
      setSupportIsTyping(false);
    }
  };

  const handleSupportFileSelect = async (e) => {
    const file = e.target.files && e.target.files[0];
    setSupportSelectedFile(file || null);
    setSupportSelectedFileName(file?.name || "");
    setSupportSubmittedJobId(null);
    if (!file) return;

    const isVisualImage =
      String(file.type || "")
        .toLowerCase()
        .startsWith("image/") || /\.(?:png|jpe?g|webp)$/i.test(file.name || "");
    const clientFileMessage = `Uploaded file: ${file.name} (${file.type || "unknown type"})`;
    const nextMessages = [...supportMessages, { sender: "client", text: clientFileMessage }];
    setSupportMessages(nextMessages);

    setSupportStatus("正在保存客户文件...");
    let uploadedFileRow = null;

    try {
      const fileRow = await uploadIntakeFileRecord({
        file,
        fileType: "AI_SUPPORT_FILE",
        notes: summarizeSupportConversation(nextMessages)
      });
      uploadedFileRow = fileRow;

      setSupportUploadedFileId(fileRow?.id || null);
      await saveSupportMessage({ sender: "client", text: clientFileMessage, attachmentFileId: fileRow?.id || null });

      if (isVisualImage && fileRow?.id) {
        setSupportStatus("图片已保存，正在创建视觉解析任务...");
        setSupportIsTyping(true);
        const job = await createLiveIntakeJob({
          projectName: intakeProjectName,
          destination: intakeDestination,
          quantity: intakeQuantity,
          fileType: "AI_SUPPORT_IMAGE",
          textBrief: [
            "Source: Crafton customer service image upload",
            `Client: ${user?.name || "Portal Client"} (${user?.company || "Unknown company"})`,
            summarizeSupportConversation(nextMessages)
          ].join("\n\n"),
          file: null,
          intakeFileId: fileRow.id
        });
        const aiFileReply = job
          ? "图片已上传并进入视觉解析。系统会识别家具类型、可见材质/颜色、风格与构造特征，生成双语需求草稿；数量、尺寸和防火认证等不能仅凭照片确认的内容会列为问题，交由 Cho 审核。"
          : "图片已保存，但当前未能创建视觉解析任务。请确认 Supabase 登录与连接后，再点击提交项目需求。";
        setSupportMessages((prev) => [...prev, { sender: "ai", text: aiFileReply }]);
        await saveSupportMessage({
          sender: "ai",
          text: aiFileReply,
          attachmentFileId: fileRow.id,
          aiPayload: job ? { intakeJobId: job.id, visualAnalysis: "queued" } : {}
        });
        if (job) {
          setSupportSubmittedJobId(job.id);
          setSupportStatus(`图片视觉解析已排队。任务 ID：${job.id}`);
          updateSupportConversationSummary({ status: "submitted", latestIntakeFileId: fileRow.id }).catch(() => {});
          loadPrequoteWorkspace().catch((err) => console.warn("Prequote refresh after image intake failed:", err));
        } else {
          setSupportStatus("图片已保存，但视觉解析任务尚未创建。");
        }
        setSupportIsTyping(false);
        return;
      }

      setSupportStatus("File saved. Crafton is updating the project overview...");
      setSupportIsTyping(true);
      const result = await requestAiSupportReply(nextMessages);
      applySupportExtraction(result.extracted);
      const aiFileReply =
        result.reply ||
        "文件已安全保存。我会把它作为客户原始资料，连同对话摘要一起提交给 Crafton 顾问团队。图片会自动进入视觉解析；其他文件会结合当前可读取的表单与对话文字整理草稿。";
      setSupportMessages((prev) => [...prev, { sender: "ai", text: aiFileReply }]);
      await saveSupportMessage({
        sender: "ai",
        text: aiFileReply,
        attachmentFileId: fileRow?.id || null,
        aiPayload: result
      });
      updateSupportConversationSummary({ summaryText: result.extracted?.briefText || "" }).catch(() => {});
      setSupportIsTyping(false);
      setSupportStatus(`文件已保存：${file.name}`);
    } catch (err) {
      console.error("Support file upload failed:", err);
      setSupportIsTyping(false);
      const aiFileError = uploadedFileRow?.id
        ? "文件已保存到云端，但视觉解析任务暂时创建失败。请稍后点击提交项目需求重试。"
        : "我已经在当前页面接收了这个文件，但暂时没有成功保存到云端。请稍后重试上传，或检查 Supabase 连接后再提交项目需求。";
      setSupportMessages((prev) => [...prev, { sender: "ai", text: aiFileError }]);
      setSupportStatus(
        uploadedFileRow?.id
          ? "文件已保存，但视觉解析任务创建失败。"
          : "文件暂时只保存在当前浏览器，尚未保存到 Supabase。"
      );
    }
  };

  const handleSupportHandoffToIntake = async () => {
    if (supportSubmittedJobId) {
      setSupportStatus(`图片需求已提交，正在等待视觉解析。任务 ID：${supportSubmittedJobId}`);
      loadPrequoteWorkspace().catch((err) => console.warn("Prequote refresh after image intake failed:", err));
      setClientPortalTab("Tracker");
      return;
    }

    const transcript = summarizeSupportConversation();
    const transcriptFile =
      supportSelectedFile ||
      new File([transcript], `crafton-support-transcript-${Date.now()}.txt`, { type: "text/plain" });

    setSupportStatus("正在整理对话并提交项目需求...");
    setLiveIntakeWarning("");

    try {
      const job = await createLiveIntakeJob({
        projectName: intakeProjectName,
        destination: intakeDestination,
        quantity: intakeQuantity,
        fileType: supportSelectedFile ? "AI_SUPPORT_FILE" : "AI_SUPPORT_CHAT",
        textBrief: [
          "Source: Crafton customer service chat",
          `Client: ${user?.name || "Portal Client"} (${user?.company || "Unknown company"})`,
          transcript
        ].join("\n\n"),
        file: supportUploadedFileId ? null : transcriptFile,
        intakeFileId: supportUploadedFileId
      });

      if (job) {
        setSupportStatus(`已提交项目需求。任务 ID：${job.id}`);
        updateSupportConversationSummary({ status: "submitted" }).catch(() => {});
        loadPrequoteWorkspace().catch((err) => console.warn("Prequote refresh after AI handoff failed:", err));
        setClientPortalTab("Tracker");
        setSupportMessages((prev) => [
          ...prev,
          {
            sender: "ai",
            text: "已提交项目需求。后台会继续整理资料并生成项目草稿，完成后会交由 Cho 审核。"
          }
        ]);
      } else {
        setSupportStatus("当前未连接 Supabase，已保留本地对话摘要。连接后可再次提交项目需求。");
      }
    } catch (err) {
      console.error("AI support handoff failed:", err);
      setSupportStatus(err.message || "提交项目需求失败，请检查 Supabase 连接和文件类型。");
    }
  };

  const getStructuredIntakeMissingQuestions = (payload = {}) => {
    const project = payload.project || {};
    const item = payload.items?.[0] || {};
    const dimensions = item.dimensions || {};
    return [
      project.name ? null : "Project name is missing.",
      project.destination ? null : "Delivery destination is missing.",
      project.desired_delivery_date ? null : "Desired delivery date is missing.",
      item.item_type_en && item.item_type_en !== "Custom furniture item" ? null : "Furniture type is missing.",
      item.quantity ? null : "Quantity is missing.",
      dimensions.length && dimensions.width && dimensions.height ? null : "Length, width, and height are incomplete.",
      (item.material_en && item.material_en !== "To confirm") || item.fabric_code || item.finish
        ? null
        : "Material, fabric, or finish is missing.",
      payload.file_name ? null : "Drawing, photo, or reference file is missing."
    ].filter(Boolean);
  };

  const buildStructuredIntakePayload = ({
    projectName = intakeProjectName,
    destination = intakeDestination,
    quantity = intakeQuantity,
    fileName = intakeSelectedFileName || supportSelectedFileName || ""
  } = {}) => {
    const quantityNumber = Number(String(quantity || "").match(/\d+/)?.[0] || 0);
    const dimensions = {
      length: intakeLength.trim(),
      width: intakeWidth.trim(),
      height: intakeHeight.trim(),
      unit: intakeDimensionUnit || "mm"
    };
    const dimensionsText = formatDimensionPayload(dimensions);
    const itemType = intakeItemType.trim();
    const material = intakeMaterial.trim();
    const finish = intakeFinish.trim();
    const color = intakeColor.trim();
    const fabricCode = intakeFabricCode.trim();
    const hardware = intakeHardware.trim();
    const notes = intakeAdditionalNotes.trim();
    const materialSummary = [material, fabricCode ? `Fabric ${fabricCode}` : "", finish, color]
      .filter(Boolean)
      .join(" / ");

    const payload = {
      schema_version: "portal_intake_v2",
      file_name: fileName,
      project: {
        name: projectName.trim(),
        client_name: user?.name || user?.company || "Portal Intake Client",
        contact_name: user?.name || "",
        destination: destination.trim(),
        delivery_address: intakeDeliveryAddress.trim(),
        desired_delivery_date: intakeDesiredDeliveryDate,
        delivery_window: intakeDeliveryWindow.trim(),
        target_budget: intakeTargetBudget.trim(),
        currency: intakeCurrency || "USD"
      },
      items: [
        {
          id: "CLIENT-ITEM-01",
          item_type_en: itemType || "Custom furniture item",
          item_type_cn: itemType || "Customer bespoke item",
          quantity: quantityNumber,
          quantity_text: quantity.trim(),
          dimensions,
          dimensions_text: dimensionsText,
          tolerance: intakeTolerance.trim(),
          material_en: materialSummary || "To confirm",
          material_cn: materialSummary || "To confirm",
          fabric_code: fabricCode,
          finish,
          color,
          hardware,
          usage_location: intakeUsageLocation.trim(),
          fire_standard: intakeFireStandard.trim(),
          notes_en: notes || "Client submitted through portal intake form."
        }
      ],
      dimensions: dimensionsText,
      tolerance: intakeTolerance.trim(),
      fire_standard: intakeFireStandard.trim(),
      packaging: intakePackaging.trim(),
      site_access: intakeSiteAccess.trim(),
      target_budget: intakeTargetBudget.trim(),
      currency: intakeCurrency || "USD",
      summary_en: [
        projectName ? `${projectName.trim()} furniture order` : "Customer furniture order",
        itemType ? `Item: ${itemType}` : "",
        quantity ? `Quantity: ${quantity.trim()}` : "",
        dimensionsText ? `Dimensions: ${dimensionsText}` : "",
        intakeDesiredDeliveryDate ? `Desired delivery: ${intakeDesiredDeliveryDate}` : ""
      ]
        .filter(Boolean)
        .join(" | "),
      source_notes: notes
    };

    payload.questions = getStructuredIntakeMissingQuestions(payload);
    return payload;
  };

  const buildStructuredIntakeBriefText = (payload = {}) => {
    const project = payload.project || {};
    const item = payload.items?.[0] || {};
    return [
      `Project: ${project.name || "To confirm"}`,
      `Client: ${project.client_name || "Portal Intake Client"}`,
      `Destination: ${project.destination || "To confirm"}`,
      `Delivery address: ${project.delivery_address || "To confirm"}`,
      `Desired delivery date: ${project.desired_delivery_date || "To confirm"}`,
      `Budget: ${project.target_budget || "To confirm"} ${project.currency || ""}`.trim(),
      `Furniture type: ${item.item_type_en || "To confirm"}`,
      `Quantity: ${item.quantity_text || item.quantity || "To confirm"}`,
      `Dimensions: ${item.dimensions_text || "To confirm"}`,
      `Tolerance: ${item.tolerance || "To confirm"}`,
      `Material/fabric/finish/color: ${item.material_en || "To confirm"}`,
      `Hardware/base: ${item.hardware || "To confirm"}`,
      `Usage location: ${item.usage_location || "To confirm"}`,
      `Fire/compliance: ${item.fire_standard || "To confirm"}`,
      `Packaging: ${payload.packaging || "To confirm"}`,
      `Site access: ${payload.site_access || "To confirm"}`,
      `Reference file: ${payload.file_name || "Not uploaded"}`,
      `Client notes: ${payload.source_notes || "None"}`
    ].join("\n");
  };

  const handleIntakeFileSelect = async (e, { selectOnly = false, delivery } = {}) => {
    const file = e.target.files && e.target.files[0];
    setIntakeSelectedFile(file || null);
    setIntakeSelectedFileName(file?.name || "");
    setIntakeUploadedFileId(null);
    setIntakeUploadStatus("");
    setIntakeUploadProgress(0);
    setIntakeFileUploading(false);
    setFfeAnalysisJobId("");
    if (!file) return;
    if (Number(file.size || 0) > INTAKE_MAX_FILE_BYTES) {
      setIntakeSelectedFile(null);
      setIntakeSelectedFileName("");
      setLiveIntakeWarning(
        lang === "Cn"
          ? "文件超过 250MB 上传上限，请联系 Crafton 团队协助处理。"
          : "This file exceeds the 250MB upload limit. Please contact the Crafton team for assistance."
      );
      return;
    }

    setLiveIntakeWarning("");
    if (selectOnly) return;
    setIntakeFileUploading(true);
    setIntakeUploadStatus(
      lang === "Cn" ? "\u6b63\u5728\u4fdd\u5b58\u6587\u4ef6\u5230 Supabase..." : "Saving file to Supabase..."
    );

    let uploadedFileIdForAnalysis = null;
    try {
      const fileRow = await uploadIntakeFileRecord({
        file,
        fileType: delivery ? "FFE_SCHEDULE" : "PORTAL_FORM",
        onProgress: (percent) => {
          setIntakeUploadProgress(percent);
          setIntakeUploadStatus(
            lang === "Cn" ? `正在安全上传到 Supabase... ${percent}%` : `Uploading securely to Supabase... ${percent}%`
          );
        },
        notes: delivery
          ? [intakeProjectName, delivery.city, delivery.country, customerDeliveryLabel(delivery, false)]
              .filter(Boolean)
              .join(" | ")
          : [
              intakeProjectName,
              intakeDestination,
              intakeQuantity,
              intakeItemType,
              formatDimensionPayload({
                length: intakeLength,
                width: intakeWidth,
                height: intakeHeight,
                unit: intakeDimensionUnit
              }),
              intakeDesiredDeliveryDate
            ]
              .filter(Boolean)
              .join(" | ")
      });

      if (fileRow?.id) {
        uploadedFileIdForAnalysis = fileRow.id;
        setIntakeUploadProgress(100);
        setIntakeUploadedFileId(fileRow.id);
        setIntakeUploadStatus(
          lang === "Cn"
            ? "文件已安全上传，我们正在检查文件内容。"
            : "Your file has been uploaded securely. We’re now checking its contents."
        );
      } else {
        setIntakeUploadStatus(
          lang === "Cn"
            ? "\u6587\u4ef6\u5df2\u9009\u4e2d\u3002\u8bf7\u5148\u767b\u5f55\u5e76\u4fdd\u6301 Supabase \u8fde\u63a5\uff0c\u63d0\u4ea4\u65f6\u4f1a\u518d\u6b21\u4e0a\u4f20\u3002"
            : "File selected. Please sign in and keep Supabase connected before submitting."
        );
      }
    } catch (err) {
      console.error("Intake file upload failed:", err);
      setIntakeUploadedFileId(null);
      setIntakeUploadProgress(0);
      setIntakeUploadStatus("");
      const sizeRejected = /\b413\b|maximum size exceeded|exceeds.*size.*limit/i.test(err.message || "");
      setLiveIntakeWarning(
        sizeRejected
          ? lang === "Cn"
            ? "文件超过当前上传上限。请尝试上传较小的文件，或联系 Crafton 获取帮助。"
            : "This file exceeds the current upload limit. Please try a smaller file or contact Crafton for help."
          : lang === "Cn"
            ? "文件未能上传。请检查网络和登录状态，然后重试。"
            : "Your file could not be uploaded. Please check your connection and sign-in, then try again."
      );
    } finally {
      setIntakeFileUploading(false);
    }

    if (uploadedFileIdForAnalysis) {
      await handleFfeScheduleAnalysis({ sourceFile: file, intakeFileId: uploadedFileIdForAnalysis, delivery });
    }
  };

  const handleFfeScheduleAnalysis = async (options = {}) => {
    const delivery = readCustomerDelivery(options.delivery || {});
    const sourceFile = options?.sourceFile || intakeSelectedFile;
    const sourceIntakeFileId = options?.intakeFileId || intakeUploadedFileId;
    if (!sourceFile && !sourceIntakeFileId) {
      setLiveIntakeWarning(
        lang === "Cn" ? "请先选择一份 FF&E 文件。" : "Choose an FF&E file before starting the extraction."
      );
      return;
    }

    setIsIntakeUploading(true);
    setLiveIntakeWarning("");
    setParsingLogs([]);

    try {
      const job = await createLiveIntakeJob({
        projectName: intakeProjectName.trim(),
        destination: delivery ? [delivery.city, delivery.country].join(", ") : intakeDestination.trim(),
        quantity: "",
        fileType: "FFE_SCHEDULE",
        textBrief: [
          "Source: customer FF&E schedule upload",
          intakeProjectName.trim() ? `Project hint: ${intakeProjectName.trim()}` : "",
          delivery
            ? `Customer-confirmed destination: ${delivery.city}, ${delivery.country}. ${customerDeliveryLabel(delivery, false)}. Factory schedule is confirmed separately.`
            : intakeDestination.trim()
              ? `Destination hint: ${intakeDestination.trim()}`
              : "",
          intakeAdditionalNotes.trim() ? `Client note: ${intakeAdditionalNotes.trim()}` : "",
          "Extract every furniture line, image reference, quantity, dimension, material, finish, use location, project name, delivery address, target date, and compliance requirement present in the source file. Keep missing facts as clarification questions."
        ]
          .filter(Boolean)
          .join("\n"),
        structuredBrief: delivery ? { customer_delivery: delivery } : null,
        file: sourceIntakeFileId ? null : sourceFile,
        intakeFileId: sourceIntakeFileId
      });

      if (!job) {
        throw new Error(
          lang === "Cn"
            ? "当前未连接到已登录的 Supabase 账户，无法创建分析任务。"
            : "A signed-in Supabase session is required to create the extraction job."
        );
      }

      setFfeAnalysisJobId(job.id);
      setLatestIntakeJob(job);
      setIntakeUploadStatus(
        lang === "Cn"
          ? "我们正在核对您的 FF&E 文件；检查完成后会自动进入资料确认步骤。"
          : "We’re reviewing your FF&E file. You’ll be taken to the next step when the check is complete."
      );
      loadPrequoteWorkspace().catch((error) => console.warn("FF&E extraction refresh failed:", error.message || error));
    } catch (error) {
      console.error("FF&E schedule analysis failed:", error);
      setLiveIntakeWarning(customerServiceError(error.message, lang));
    } finally {
      setIsIntakeUploading(false);
    }
  };

  const handleConfirmFfeExtraction = async () => {
    const job = getOwnedClientProjectJobs().find((row) => row && String(row.id) === String(ffeAnalysisJobId));
    if (!job) return;

    setFfeConfirmationSaving(true);
    setLiveIntakeWarning("");

    try {
      const context = await getPortalSupabaseContext();
      if (!context) throw new Error("A signed-in Supabase session is required to confirm this project.");

      const existingAnswers = safeJsonObject(job.client_answers, {});
      const confirmedAt = new Date().toISOString();
      const { data: updated, error } = await context.client
        .from("intake_jobs")
        .update({
          step: "client_confirmed_extraction",
          client_answers: {
            ...existingAnswers,
            intake_confirmation: "confirmed",
            intake_confirmed_at: confirmedAt
          }
        })
        .eq("id", job.id)
        .select()
        .single();
      if (error) throw error;

      setLatestIntakeJob(updated);
      setClientProjectJobs((previous) => [updated, ...previous.filter((row) => row.id !== updated.id)]);
      await loadPrequoteWorkspace();
      setClientPortalTab("Tracker");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (error) {
      console.error("FF&E extraction confirmation failed:", error);
      setLiveIntakeWarning(customerServiceError(error.message, lang));
    } finally {
      setFfeConfirmationSaving(false);
    }
  };

  const handleIntakeSubmit = async (e, override = {}) => {
    if (e) e.preventDefault();
    const submitProjectName = override.projectName || intakeProjectName;
    const submitDestination = override.destination || intakeDestination;
    const submitQuantity = override.quantity || intakeQuantity;
    const submitFileType = override.fileType || "PORTAL_FORM";
    const submitTextBrief = override.textBrief || "";
    const submitFile = override.file || intakeSelectedFile;
    const submitIntakeFileId = override.intakeFileId || intakeUploadedFileId;
    const submittedFileName = submitFile?.name || supportSelectedFileName || intakeSelectedFileName || "";
    const structuredBrief =
      override.structuredBrief ||
      buildStructuredIntakePayload({
        projectName: submitProjectName,
        destination: submitDestination,
        quantity: submitQuantity,
        fileName: submittedFileName
      });
    const structuredTextBrief = [submitTextBrief, buildStructuredIntakeBriefText(structuredBrief)]
      .filter(Boolean)
      .join("\n\n");

    setIsIntakeUploading(true);
    setParsingLogs([]);
    setLiveIntakeWarning("");
    let createdJob = null;

    try {
      const job = await createLiveIntakeJob({
        projectName: submitProjectName,
        destination: submitDestination,
        quantity: submitQuantity,
        fileType: submitFileType,
        textBrief: structuredTextBrief,
        structuredBrief,
        file: submitFile,
        intakeFileId: submitIntakeFileId
      });

      if (job) {
        createdJob = job;
        setParsingLogs((prev) => [
          ...prev,
          {
            cn: `已建立 Supabase Intake Job：${job.id}。VPS Worker 将接手后台解析。`,
            en: `Supabase Intake Job created: ${job.id}. The VPS worker will process it in the background.`
          }
        ]);
      }
    } catch (err) {
      console.error("Live intake job creation failed:", err);
      setLiveIntakeWarning(err.message || "Live intake job creation failed. Falling back to local simulation.");
    }

    // Simulate real-time parsing logs
    const simulatedLogs = [
      {
        delay: 400,
        cn: "[Crafton Intake] 已连接规格解析服务...",
        en: "[Crafton Intake] Connected to the specification service..."
      },
      {
        delay: 1000,
        cn: "🔍 正在核對您上傳的設計草圖…",
        en: "🔍 We’re reviewing your uploaded sketch…"
      },
      {
        delay: 1600,
        cn: "📐 正在整理扶手椅與休閒椅的尺寸及公差資料 (W:65cm, D:60cm, H:85cm)…",
        en: "📐 Preparing chair dimensions and tolerances (W:65cm, D:60cm, H:85cm)…"
      },
      {
        delay: 2200,
        cn: "🔥 正在核對英國 BS 5852 Crib 5 消防要求及面料資料…",
        en: "🔥 Reviewing British BS 5852 Crib 5 requirements and fabric details…"
      },
      {
        delay: 2800,
        cn: "📝 正在整理雙語技術 BOM 清單與圖紙…",
        en: "📝 Preparing your bilingual technical BOM and drawing records…"
      },
      {
        delay: 3400,
        cn: "[Crafton Intake] 项目主数据已导入，进度面板现已开放。",
        en: "[Crafton Intake] Project data synchronized. The tracker is now available."
      }
    ];

    simulatedLogs.forEach((log) => {
      setTimeout(() => {
        setParsingLogs((prev) => [...prev, log]);
      }, log.delay);
    });

    setTimeout(() => {
      const submittedFile = submitFile || supportSelectedFile || intakeSelectedFile || null;
      const newItems = buildSubmittedOrderItems(submitQuantity, structuredBrief);

      setSubmittedTrackerProject({
        projectName: submitProjectName || "",
        destination: submitDestination || "",
        quantityText: submitQuantity || "",
        desiredDeliveryDate: structuredBrief.project?.desired_delivery_date || "",
        dimensions: structuredBrief.dimensions || "",
        structuredBrief,
        file: submittedFile,
        fileName: submittedFileName,
        jobId: createdJob?.id || null,
        intakeFileId: createdJob?.intake_file_id || submitIntakeFileId || supportUploadedFileId || null,
        quoteStatus: "pending_quote",
        submittedAt: new Date().toISOString()
      });

      setOrder({
        orderId: "CRAFT-" + new Date().getFullYear() + ("0" + (new Date().getMonth() + 1)).slice(-2) + "-BESPOKE",
        clientName: user ? user.company : "Bespoke Partner",
        projectLocation: submitDestination,
        createdDate: new Date().toISOString().split("T")[0],
        currentStageId: "S02",
        quoteStatus: "pending_quote",
        items: newItems,
        payments: [
          {
            milestone: "Supplier quotation pending",
            amount: 0,
            date: "Pending",
            status: "Pending Quote"
          }
        ]
      });

      setCurrentStageIndex(1); // S02: specs received, supplier quote pending
      setIsIntakeUploading(false);
      setClientPortalTab("Tracker");
    }, 4000);
  };

  // =====================================================================
  // CRAFTON AI - LOW SATURATION VECTOR RENDERS & STAGE PLAYGROUNDS
  // =====================================================================

  const renderChairSVG = (fabricId, legId, animateStyle = {}) => {
    return <ChairSVG fabricId={fabricId} legId={legId} animateStyle={animateStyle} />;
  };

  const handleFabricSelect = async (fabId) => {
    setSelectedFabric(fabId);
    const isSilk = fabId === "FAB-03";
    setConfiguratorCrib5Blocked(isSilk);

    if (dbConnected && order.id) {
      try {
        const client = getSupabaseBrowserClient();
        await client
          .from("projects")
          .update({
            selected_fabric: fabId,
            is_crib5_blocked: isSilk,
            fabric_compatibility_test: isSilk ? "blocked" : "passed"
          })
          .eq("id", order.id);
      } catch (err) {
        console.error("Supabase fabric sync error:", err);
      }
    }
  };

  const handleLegSelect = async (legId) => {
    setSelectedLeg(legId);
    if (dbConnected && order.id) {
      try {
        const client = getSupabaseBrowserClient();
        await client.from("projects").update({ selected_leg: legId }).eq("id", order.id);
      } catch (err) {
        console.error("Supabase leg sync error:", err);
      }
    }
  };

  const handleStartCrib5Test = () => {
    setCrib5TestStatus("running");
    setCrib5Progress(0);
    const interval = setInterval(() => {
      setCrib5Progress((prev) => {
        if (prev >= 100) {
          clearInterval(interval);
          if (selectedFabric === "FAB-03") {
            setCrib5TestStatus("failed");
            addLog(
              "System",
              "CRIB 5 燃燒檢測失敗：純絲綢緞阻燃塗層收縮率/變色率超差（CRIB 5 BLOCKED）",
              "CRIB 5 Flammability Test Failed: Pure Silk Satin fire-retardant coating shrinkage and discoloration rate out of tolerance (CRIB 5 BLOCKED)"
            );
          } else {
            setCrib5TestStatus("passed");
            addLog(
              "System",
              "CRIB 5 燃燒檢測合格：火焰暴露10秒內物理自熄（CRIB 5 PASSED）",
              "CRIB 5 Flammability Test Passed: Flame self-extinguished physically within 10 seconds of exposure (CRIB 5 PASSED)"
            );
          }
          return 100;
        }
        return prev + 10;
      });
    }, 150);
  };

  const handleDocumentAudit = () => {
    setDocAudited(true);
    addLog(
      "System",
      "四大出口單證校驗成功：IPPC熏蒸證明、海關申報單、裝箱單序列號一致（100% MATCH）",
      "Four export compliance documents verified successfully: IPPC fumigation certificate, Customs declaration, Packing lists match perfectly (100% MATCH)"
    );
  };

  const handleCryptographicArchive = () => {
    setArchiveHashed(true);
    addLog(
      "System",
      "項目資料哈希打包完畢：SHA-256: 8f5c90b6a7d18721c4b2e70e17631bd4fb6029cf8e11a2f4219b16752d586b51",
      "Project archive hashed and packaged: SHA-256: 8f5c90b6a7d18721c4b2e70e17631bd4fb6029cf8e11a2f4219b16752d586b51"
    );
  };

  const handleIntakeFlowSubmit = (projectName, destination, quantity, fileType, textBrief, file) => {
    const selectedSetFurnitureItems = Array.isArray(pendingSetFurnitureSelection)
      ? pendingSetFurnitureSelection
      : pendingSetFurnitureSelection
        ? [{ ...pendingSetFurnitureSelection, quantity: Number(String(quantity || "").match(/\d+/)?.[0] || 10) }]
        : [];
    const quantityNumber = selectedSetFurnitureItems.length
      ? selectedSetFurnitureItems.reduce((total, selection) => total + Number(selection.quantity || 0), 0)
      : Number(String(quantity || "").match(/\d+/)?.[0] || 10);
    const setFurnitureBrief = selectedSetFurnitureItems.length
      ? {
          schema_version: "portal_intake_v2",
          source_mode: "set_furniture",
          file_name: file?.name || "",
          project: {
            name: projectName || "Set Furniture project",
            client_name: user?.name || user?.company || "Portal Intake Client",
            contact_name: user?.name || "",
            destination: destination || ""
          },
          items: selectedSetFurnitureItems.map(({ product, category, quantity: itemQuantity }) => ({
            id: product.code,
            item_type_en: product.name,
            item_type_cn: product.nameCn || product.name,
            quantity: Number(itemQuantity || 0),
            quantity_text: `${Number(itemQuantity || 0)} pcs`,
            dimensions_text: product.dimensions,
            material_en: product.material,
            material_cn: product.materialCn || product.material,
            finish: product.finish || "",
            fire_standard: product.compliance || "",
            image_url: product.image || "",
            ...(Number.isFinite(product.price)
              ? { original_unit_price: product.price, unit_price: product.price }
              : {}),
            currency: product.currency || "USD",
            notes_en: product.description || "Catalogue reference. Final specifications and price to be confirmed.",
            usage_location: category.nameEn
          })),
          fire_standard: selectedSetFurnitureItems.map(({ product }) => product.compliance).join(" · "),
          questions: destination ? [] : ["Please confirm the delivery destination and site address."],
          summary_en: `${quantityNumber} pieces across ${selectedSetFurnitureItems.length} Set Furniture product${selectedSetFurnitureItems.length === 1 ? "" : "s"} selected from the Crafton catalogue.`,
          source_notes: textBrief
        }
      : null;

    setIntakeProjectName(projectName || "");
    setIntakeDestination(destination || "");
    setIntakeQuantity(quantity || "");
    setIntakeSelectedFile(file || null);
    setIntakeSelectedFileName(file?.name || "");
    setIntakeUploadedFileId(null);
    setIntakeUploadStatus("");
    setIntakeUploadProgress(0);
    setIntakeFileUploading(false);
    setClientPortalTab("Intake");
    setCurrentStageView("ClientPortal");
    setActiveIntakeModal(null);
    setTimeout(() => {
      handleIntakeSubmit(null, {
        projectName: projectName || "",
        destination: destination || "",
        quantity: quantity || "",
        fileType,
        textBrief,
        file,
        structuredBrief: setFurnitureBrief || undefined
      });
      if (selectedSetFurnitureItems.length) {
        setPendingSetFurnitureSelection(null);
        safeRemoveItem("crafton_set_furniture_project_cart");
      }
    }, 100);
  };

  const renderIntakeModal = () => {
    if (!activeIntakeModal) return null;

    const titleCn =
      activeIntakeModal === "pdf"
        ? "No. 01 — 上傳招標 PDF 規格書"
        : activeIntakeModal === "excel"
          ? "No. 02 — 導入 Excel 家具清單"
          : activeIntakeModal === "item"
            ? "獲取精選配套定制報價"
            : "No. 03 — 貼入文字需求描述";
    const titleEn =
      activeIntakeModal === "pdf"
        ? "No. 01 — Upload Tender PDF Specs"
        : activeIntakeModal === "excel"
          ? "No. 02 — Import Excel Furniture List"
          : activeIntakeModal === "item"
            ? "Request Curated Package Quote"
            : "No. 03 — Paste Text Requirements";

    const descCn =
      activeIntakeModal === "pdf"
        ? "请拖曳上传您的 PDF 招标文件或技术规格书。系统将整理几何参数并进行合规性预审。"
        : activeIntakeModal === "excel"
          ? "請上傳包含家具品名、尺寸、面料與數量的 Excel 電子表格。系統將自動解析為 B2B 門戶中的物料清單。"
          : activeIntakeModal === "item"
            ? "確認配套定制信息，一鍵為您的項目生成專屬報價單，並在控制台中實時跟蹤。"
            : "直接粘贴邮件对话记录或输入需求，系统将整理为可生产的技术条目。";
    const descEn =
      activeIntakeModal === "pdf"
        ? "Drag and drop your PDF spec sheet or tender documents. The intake service will extract dimensions, geometry parameters, and perform a compliance review."
        : activeIntakeModal === "excel"
          ? "Upload your spreadsheet containing item schedules, sizes, and swatches. The system will automatically convert it to a structured BOM list."
          : activeIntakeModal === "item"
            ? "Confirm the details of your package. The system will automatically generate a tailored commercial bid and load it to your portal."
            : "Paste email threads or type out your requirements. Our multi-agent system will parse text into ready-to-manufacture line items.";

    return (
      <div className="volumetric-modal-overlay animate-fade-in" style={{ zIndex: 1100 }}>
        <div
          className="volumetric-modal-card"
          style={{ maxWidth: "650px", width: "90%", maxHeight: "90vh", display: "flex", flexDirection: "column" }}
        >
          {/* Header */}
          <div
            className="volumetric-modal-header"
            style={{ padding: "1.5rem 2rem", borderBottom: "1px solid var(--glass-border)" }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
              <span
                style={{
                  fontFamily: "var(--font-tech)",
                  fontSize: "1.2rem",
                  fontStyle: "italic",
                  color: "var(--accent-primary)",
                  flexShrink: 0
                }}
              >
                {activeIntakeModal === "pdf"
                  ? "No. 01"
                  : activeIntakeModal === "excel"
                    ? "No. 02"
                    : activeIntakeModal === "item"
                      ? "⭐"
                      : "No. 03"}
              </span>
              <div>
                <h3
                  style={{
                    margin: 0,
                    fontSize: "1.2rem",
                    fontFamily: "var(--font-tech)",
                    color: "var(--text-primary)",
                    fontWeight: "500"
                  }}
                >
                  {lang === "Cn" ? titleCn : titleEn}
                </h3>
                <p
                  style={{
                    margin: "4px 0 0 0",
                    fontSize: "0.78rem",
                    color: "var(--text-secondary)",
                    lineHeight: "1.4"
                  }}
                >
                  {lang === "Cn" ? descCn : descEn}
                </p>
              </div>
            </div>
            <button
              onClick={() => {
                setActiveIntakeModal(null);
                setPendingSetFurnitureSelection(null);
              }}
              style={{
                background: "none",
                border: "none",
                color: "var(--text-primary)",
                cursor: "pointer",
                fontSize: "1.2rem",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                width: "32px",
                height: "32px",
                borderRadius: "50%",
                transition: "background-color 0.2s"
              }}
              onMouseEnter={(e) => {
                e.target.style.backgroundColor = "rgba(28,27,24,0.06)";
              }}
              onMouseLeave={(e) => {
                e.target.style.backgroundColor = "transparent";
              }}
            >
              ✕
            </button>
          </div>

          {/* Body */}
          <div
            style={{
              padding: "1.8rem 2rem",
              overflowY: "auto",
              flex: 1,
              display: "flex",
              flexDirection: "column",
              gap: "1.2rem"
            }}
          >
            {/* Project Name */}
            <div style={{ display: "flex", flexDirection: "column", gap: "0.4rem" }}>
              <label
                style={{ fontSize: "0.75rem", fontWeight: "600", letterSpacing: "1px", color: "var(--text-secondary)" }}
              >
                {lang === "Cn" ? "項目名稱 / PROJECT NAME" : "PROJECT NAME"}
              </label>
              <input
                type="text"
                className="chat-input"
                value={modalProjectName}
                onChange={(e) => setModalProjectName(e.target.value)}
                placeholder={lang === "Cn" ? "請輸入項目名稱..." : "Enter project name..."}
                style={{
                  width: "100%",
                  background: "#FFFFFF",
                  padding: "0.7rem",
                  border: "1px solid var(--glass-border)",
                  color: "var(--text-primary)",
                  borderRadius: "2px",
                  fontFamily: "var(--font-sans)",
                  fontSize: "0.9rem"
                }}
                required
              />
            </div>

            {/* Destination & Quantity Row */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1.2rem" }}>
              <div style={{ display: "flex", flexDirection: "column", gap: "0.4rem" }}>
                <label
                  style={{
                    fontSize: "0.75rem",
                    fontWeight: "600",
                    letterSpacing: "1px",
                    color: "var(--text-secondary)"
                  }}
                >
                  {lang === "Cn" ? "交付目的地 / DESTINATION" : "DELIVERY DESTINATION"}
                </label>
                <input
                  type="text"
                  className="chat-input"
                  value={modalDestination}
                  onChange={(e) => setModalDestination(e.target.value)}
                  placeholder={lang === "Cn" ? "例如：英國倫敦" : "e.g. London, UK"}
                  style={{
                    width: "100%",
                    background: "#FFFFFF",
                    padding: "0.7rem",
                    border: "1px solid var(--glass-border)",
                    color: "var(--text-primary)",
                    borderRadius: "2px",
                    fontFamily: "var(--font-sans)",
                    fontSize: "0.9rem"
                  }}
                  required
                />
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: "0.4rem" }}>
                <label
                  style={{
                    fontSize: "0.75rem",
                    fontWeight: "600",
                    letterSpacing: "1px",
                    color: "var(--text-secondary)"
                  }}
                >
                  {lang === "Cn" ? "預估數量 / EST. QUANTITY" : "ESTIMATED QUANTITY"}
                </label>
                <input
                  type="text"
                  className="chat-input"
                  value={modalQuantity}
                  onChange={(e) => setModalQuantity(e.target.value)}
                  readOnly={activeIntakeModal === "item" && Array.isArray(pendingSetFurnitureSelection)}
                  placeholder="40"
                  style={{
                    width: "100%",
                    background: "#FFFFFF",
                    padding: "0.7rem",
                    border: "1px solid var(--glass-border)",
                    color: "var(--text-primary)",
                    borderRadius: "2px",
                    fontFamily: "var(--font-sans)",
                    fontSize: "0.9rem"
                  }}
                  required
                />
              </div>
            </div>

            {/* Interactive File Section or Textarea */}
            {activeIntakeModal === "item" ? (
              <div
                style={{
                  background: "#FAF7F2",
                  padding: "1.2rem",
                  border: "1px solid rgba(124, 114, 103, 0.15)",
                  borderRadius: "4px"
                }}
              >
                <span
                  style={{
                    fontSize: "0.72rem",
                    color: "var(--accent-primary)",
                    fontWeight: "600",
                    letterSpacing: "1px",
                    display: "block",
                    marginBottom: "0.4rem"
                  }}
                >
                  {lang === "Cn" ? "已选家具" : "Selected furniture"}
                </span>
                <span style={{ fontSize: "0.88rem", color: "var(--text-primary)", fontWeight: "bold" }}>
                  {modalProjectName}
                </span>
                {Array.isArray(pendingSetFurnitureSelection) && pendingSetFurnitureSelection.length > 0 && (
                  <div style={{ display: "grid", gap: "0.55rem", marginTop: "0.9rem" }}>
                    {pendingSetFurnitureSelection.map(({ product, quantity }) => (
                      <div
                        key={product.code}
                        style={{
                          display: "grid",
                          gridTemplateColumns: "1fr auto",
                          gap: "1rem",
                          paddingTop: "0.55rem",
                          borderTop: "1px solid rgba(124, 114, 103, 0.14)",
                          color: "var(--text-secondary)",
                          fontSize: "0.76rem"
                        }}
                      >
                        <span>
                          {product.code} · {lang === "Cn" ? product.nameCn : product.name}
                        </span>
                        <strong>
                          {Number.isFinite(product.price)
                            ? `${quantity} × ${product.currency} ${product.price.toLocaleString()}`
                            : lang === "Cn"
                              ? `${quantity} 件 · 待报价`
                              : `${quantity} pcs · Quote pending`}
                        </strong>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : activeIntakeModal === "words" ? (
              <div style={{ display: "flex", flexDirection: "column", gap: "0.4rem" }}>
                <label
                  style={{
                    fontSize: "0.75rem",
                    fontWeight: "600",
                    letterSpacing: "1px",
                    color: "var(--text-secondary)"
                  }}
                >
                  {lang === "Cn" ? "手寫文字需求描述 / WORDS BRIEF" : "TEXT REQUIREMENTS BRIEF"}
                </label>
                <textarea
                  className="chat-input"
                  value={modalTextBrief}
                  onChange={(e) => setModalTextBrief(e.target.value)}
                  placeholder={
                    lang === "Cn"
                      ? "在此處輸入或粘貼您的家具定製要求、材質防火指標、交期限制等..."
                      : "Paste or type your furniture specs, fabric options, Crib 5 requirements here..."
                  }
                  style={{
                    width: "100%",
                    minHeight: "120px",
                    background: "#FFFFFF",
                    padding: "0.7rem",
                    border: "1px solid var(--glass-border)",
                    color: "var(--text-primary)",
                    borderRadius: "2px",
                    fontFamily: "var(--font-sans)",
                    fontSize: "0.85rem",
                    lineHeight: "1.6",
                    resize: "vertical"
                  }}
                  required
                />
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: "0.4rem" }}>
                <label
                  style={{
                    fontSize: "0.75rem",
                    fontWeight: "600",
                    letterSpacing: "1px",
                    color: "var(--text-secondary)"
                  }}
                >
                  {activeIntakeModal === "pdf"
                    ? lang === "Cn"
                      ? "招標 PDF 規格書 / TENDER PDF"
                      : "TENDER PDF ATTACHMENT"
                    : lang === "Cn"
                      ? "Excel 家具清單表格 / EXCEL SHEET"
                      : "EXCEL SHEET ATTACHMENT"}
                </label>
                <div
                  style={{
                    border: "1px dashed var(--accent-primary)",
                    borderRadius: "2px",
                    padding: "2rem 1.5rem",
                    textAlign: "center",
                    background: "rgba(176, 91, 67, 0.02)",
                    position: "relative"
                  }}
                >
                  <svg
                    style={{
                      width: "32px",
                      height: "32px",
                      display: "block",
                      margin: "0 auto 0.6rem auto",
                      color: "var(--accent-primary)"
                    }}
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth="1.2"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M12 16.5V9.75m0 0l3 3m-3-3l-3 3M6.75 19.5a4.5 4.5 0 01-1.41-8.775 5.25 5.25 0 0110.233-2.33 3 3 0 013.758 3.848A3.752 3.752 0 0118 19.5H6.75z"
                    />
                  </svg>
                  {modalFilePreloaded ? (
                    <div>
                      <span
                        style={{
                          fontSize: "0.82rem",
                          fontFamily: "var(--font-tech)",
                          color: "var(--text-primary)",
                          display: "block",
                          fontWeight: "500"
                        }}
                      >
                        📎 {modalFilePreloadedName}
                      </span>
                      <span
                        style={{ fontSize: "0.7rem", color: "var(--accent-muted)", display: "block", marginTop: "4px" }}
                      >
                        {lang === "Cn" ? "⚡ 系統預加載文件已就緒！" : "⚡ System preloaded file is active!"}
                      </span>
                    </div>
                  ) : (
                    <div>
                      <span style={{ fontSize: "0.8rem", color: "var(--text-secondary)", display: "block" }}>
                        {lang === "Cn"
                          ? "拖曳文件到此處，或點擊瀏覽本地"
                          : "Drag & drop files here, or click to browse"}
                      </span>
                    </div>
                  )}
                  <input
                    type="file"
                    style={{
                      position: "absolute",
                      top: 0,
                      left: 0,
                      width: "100%",
                      height: "100%",
                      opacity: 0,
                      cursor: "pointer"
                    }}
                    onChange={(e) => {
                      if (e.target.files && e.target.files[0]) {
                        const file = e.target.files[0];
                        setModalSelectedFile(file);
                        setModalFilePreloadedName(file.name);
                        setModalFilePreloaded(true);
                      }
                    }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Footer */}
          <div
            className="volumetric-modal-footer"
            style={{
              padding: "1.2rem 2rem",
              background: "rgba(124, 114, 103, 0.02)",
              borderTop: "1px solid var(--glass-border)",
              display: "flex",
              justifyContent: "flex-end",
              gap: "12px"
            }}
          >
            <button
              className="btn-secondary"
              style={{ padding: "0.5rem 1.5rem", fontSize: "0.82rem" }}
              onClick={() => {
                setActiveIntakeModal(null);
                setPendingSetFurnitureSelection(null);
              }}
            >
              {lang === "Cn" ? "取消 / CANCEL" : "CANCEL"}
            </button>
            <button
              className="btn-premium"
              style={{ padding: "0.5rem 2rem", fontSize: "0.82rem" }}
              onClick={() => {
                const fileTypeLabel =
                  activeIntakeModal === "pdf"
                    ? "TENDER_PDF"
                    : activeIntakeModal === "excel"
                      ? "EXCEL_BOM"
                      : activeIntakeModal === "item"
                        ? "CURATED_PACKAGE"
                        : "TEXT_BRIEF";
                handleIntakeFlowSubmit(
                  modalProjectName,
                  modalDestination,
                  modalQuantity,
                  fileTypeLabel,
                  modalTextBrief,
                  modalSelectedFile
                );
              }}
            >
              {lang === "Cn" ? "开始整理规格" : "PROCESS SPECIFICATIONS →"}
            </button>
          </div>
        </div>
      </div>
    );
  };

  const renderInteractivePlayground = () => {
    const stageId = currentStage.id;

    // 1. S01, S02, S03, S04: CAD Drafting and Approvals
    if (stageId === "S01" || stageId === "S02" || stageId === "S03" || stageId === "S04") {
      return (
        <div className="glass-card animate-fade-in" style={{ marginBottom: "1rem" }}>
          <div className="panel-header" style={{ background: "rgba(124,114,103,0.03)" }}>
            <div className="panel-title">
              <svg
                style={{
                  width: "16px",
                  height: "16px",
                  display: "inline-block",
                  verticalAlign: "middle",
                  marginRight: "6px",
                  color: "var(--accent-primary)"
                }}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M22 22L2 2v20h20z" />
                <path d="M18 18L6 6v12h12z" />
              </svg>
              {lang === "Cn" ? "中英雙語 CAD 技術藍圖規格書" : "Bilingual CAD Technical Specs"}
            </div>
            <span className="logo-badge" style={{ color: "var(--accent-primary)" }}>
              AUTO-DRAFTED
            </span>
          </div>
          <div className="panel-body" style={{ padding: "1rem" }}>
            <div className="blueprint-board">
              <span className="blueprint-title-tag">
                {stageId === "S01"
                  ? "S01: Intake Draft"
                  : stageId === "S02"
                    ? "S02: Attributes Query"
                    : stageId === "S03"
                      ? "S03: Spec Ready"
                      : "S04: Approved BOM"}
              </span>

              {/* Dimensions Layout */}
              <div
                style={{
                  position: "absolute",
                  top: "40px",
                  left: "46px",
                  right: "46px",
                  height: "1px",
                  background: "var(--accent-secondary)",
                  opacity: 0.5
                }}
              ></div>
              <div
                style={{
                  position: "absolute",
                  top: "35px",
                  left: "46px",
                  width: "1px",
                  height: "10px",
                  background: "var(--accent-secondary)",
                  opacity: 0.5
                }}
              ></div>
              <div
                style={{
                  position: "absolute",
                  top: "35px",
                  right: "46px",
                  width: "1px",
                  height: "10px",
                  background: "var(--accent-secondary)",
                  opacity: 0.5
                }}
              ></div>
              <div
                style={{
                  position: "absolute",
                  top: "22px",
                  left: "50%",
                  transform: "translateX(-50%)",
                  fontSize: "0.65rem",
                  color: "var(--text-secondary)",
                  background: "#FAF9F6",
                  padding: "0 4px",
                  fontFamily: "monospace"
                }}
              >
                W: 650mm ±5mm
              </div>

              <div
                style={{
                  position: "absolute",
                  top: "60px",
                  right: "25px",
                  bottom: "66px",
                  width: "1px",
                  background: "var(--accent-secondary)",
                  opacity: 0.5
                }}
              ></div>
              <div
                style={{
                  position: "absolute",
                  top: "60px",
                  right: "20px",
                  height: "1px",
                  width: "10px",
                  background: "var(--accent-secondary)",
                  opacity: 0.5
                }}
              ></div>
              <div
                style={{
                  position: "absolute",
                  bottom: "66px",
                  right: "20px",
                  height: "1px",
                  width: "10px",
                  background: "var(--accent-secondary)",
                  opacity: 0.5
                }}
              ></div>
              <div
                style={{
                  position: "absolute",
                  right: "8px",
                  top: "50%",
                  transform: "translateY(-50%) rotate(90deg)",
                  fontSize: "0.65rem",
                  color: "var(--text-secondary)",
                  background: "#FAF9F6",
                  padding: "0 4px",
                  fontFamily: "monospace"
                }}
              >
                H: 850mm
              </div>

              {renderChairSVG(selectedFabric, selectedLeg)}

              {/* Glowing Hotspots */}
              <div className="hotspot-marker" style={{ top: "110px", left: "100px" }}>
                <div className="hotspot-tooltip">
                  <strong>{lang === "Cn" ? "座包填充規格" : "Cushion Padding"}</strong>
                  <br />
                  {lang === "Cn"
                    ? "35kg/m³高回彈聚氨酯海綿，包裹防火無纺布，經受10萬次受壓疲勞測試。"
                    : "35kg/m³ high-resilience PU foam wrapped in fire barrier, passes 100k cycles durability."}
                </div>
              </div>

              <div className="hotspot-marker" style={{ top: "165px", left: "50px" }}>
                <div className="hotspot-tooltip">
                  <strong>{lang === "Cn" ? "椅腿工藝" : "Leg Structure"}</strong>
                  <br />
                  {lang === "Cn"
                    ? "2.5mm壁厚冷軋重碳鋼，表面 basalt 磨砂黑防指紋靜電噴塗。"
                    : "2.5mm heavy-gauge cold steel frame, matte Basalt Black fingerprint-proof electrostatic coating."}
                </div>
              </div>

              <div className="hotspot-marker" style={{ top: "70px", left: "135px" }}>
                <div className="hotspot-tooltip">
                  <strong>{lang === "Cn" ? "靠背傾角與公差" : "Back Angle"}</strong>
                  <br />
                  {lang === "Cn"
                    ? "105°人體工學黃金微傾角。框架結構製造公差嚴格控制在 ±2mm 內。"
                    : "105° ergonomic golden tilt. Frame structural welding tolerance is strictly under ±2mm."}
                </div>
              </div>

              {/* Approved Ink Signature (S04) */}
              {(signatureApproved || stageId !== "S04") && (
                <div className="signature-box">
                  <div className="signature-label">{lang === "Cn" ? "審批簽名 / Approved by" : "Review Sign-Off"}</div>
                  <span className={`signature-font ${signatureApproved || stageId !== "S04" ? "signed" : ""}`}>
                    Cho Chen
                  </span>
                </div>
              )}

              <span className="blueprint-scale-tag">SCALE 1:12 | UNIT: MM | TOLERANCE: ±2mm</span>
            </div>

            {stageId === "S04" && !signatureApproved && (
              <button
                className="btn-premium"
                style={{
                  width: "100%",
                  marginTop: "0.8rem",
                  justifyContent: "center",
                  display: "flex",
                  alignItems: "center",
                  gap: "6px"
                }}
                onClick={() => {
                  setSignatureApproved(true);
                  handleChoApproval();
                }}
              >
                <svg
                  style={{ width: "16px", height: "16px" }}
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M12 20h9M16.5 3.5a2.121 2.121 0 113 3L7 19l-4 1 1-4L16.5 3.5z" />
                </svg>
                <span>{lang === "Cn" ? "我已確認規格無誤，签字放行" : "Review Specs & Sign-Off Block"}</span>
              </button>
            )}
          </div>
        </div>
      );
    }

    // 2. S05: Crib 5 Test chamber
    if (stageId === "S05") {
      const selectedFabObj = mockData.fabrics.find((f) => f.id === selectedFabric);
      return (
        <div className="glass-card animate-fade-in" style={{ marginBottom: "1rem" }}>
          <div className="panel-header" style={{ background: "rgba(166, 132, 128, 0.03)" }}>
            <div className="panel-title">
              <svg
                style={{
                  width: "16px",
                  height: "16px",
                  display: "inline-block",
                  verticalAlign: "middle",
                  marginRight: "6px",
                  color: "var(--accent-red)"
                }}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M17.657 16.657c2.12-2.121 2.29-5.467.51-7.78L13 13l-4-4-2.28 4.28c-1.78 2.313-1.61 5.659.51 7.78a8 8 0 1010.417 0z" />
              </svg>
              {lang === "Cn" ? "英國 Crib 5 消防燃燒阻燃測試艙" : "UK Crib 5 Fire Ignition Testing Rig"}
            </div>
            <span className="logo-badge" style={{ color: "var(--accent-red)" }}>
              COMPLIANCE GATE
            </span>
          </div>
          <div className="panel-body" style={{ padding: "1rem" }}>
            <div className="crib5-rig">
              {renderChairSVG(
                selectedFabric,
                selectedLeg,
                crib5TestStatus === "running" ? { filter: "brightness(0.9) contrast(1.1)" } : {}
              )}

              {/* Flame Effect Overlay */}
              <div className={`flame-effect-layer ${crib5TestStatus === "running" ? "active" : ""}`}>
                <div className="flame-particle"></div>
                <div className="flame-inner"></div>
              </div>

              {/* Distressed Wax Stamp */}
              {crib5TestStatus === "passed" && (
                <div className="wax-stamp-overlay stamped stamp-pass">Crib 5 Passed</div>
              )}
              {crib5TestStatus === "failed" && (
                <div className="wax-stamp-overlay stamped stamp-fail">Crib 5 Blocked</div>
              )}

              {crib5TestStatus === "idle" && (
                <div
                  style={{
                    position: "absolute",
                    background: "rgba(28,27,24,0.7)",
                    color: "white",
                    padding: "0.5rem 1rem",
                    fontSize: "0.75rem",
                    borderRadius: "2px",
                    textAlign: "center"
                  }}
                >
                  {lang === "Cn" ? "待測面料: " : "Target Swatch: "}
                  <strong>{selectedFabObj.name}</strong>
                  <br />
                  <span style={{ fontSize: "0.65rem", opacity: 0.8 }}>
                    {lang === "Cn"
                      ? "點擊下方按鈕啟動 10 秒模擬火焰燃燒測試"
                      : "Click below to initiate 10s flame test"}
                  </span>
                </div>
              )}
            </div>

            <div className="fire-gauge-card">
              <div className="fire-gauge-row">
                <span>{lang === "Cn" ? "燃燒測試進度" : "Flame Test Exposure"}</span>
                <span style={{ fontFamily: "monospace" }}>{crib5Progress}%</span>
              </div>
              <div className="fire-progress-bar">
                <div
                  className="fire-progress-fill"
                  style={{
                    width: `${crib5Progress}%`,
                    background: crib5TestStatus === "failed" ? "var(--accent-red)" : "var(--accent-green)"
                  }}
                ></div>
              </div>

              <div style={{ display: "flex", gap: "0.6rem", marginTop: "0.8rem" }}>
                <button
                  className="btn-premium"
                  style={{ flex: 1, justifyContent: "center", display: "flex", alignItems: "center", gap: "6px" }}
                  onClick={handleStartCrib5Test}
                  disabled={crib5TestStatus === "running"}
                >
                  <svg
                    style={{ width: "16px", height: "16px" }}
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M4.5 16.5c-1.5 1.25-2.5 3.5-2.5 3.5s2.25-1 3.5-2.5M20 4a2 2 0 00-2.83 0L10 11.17l-1.41-1.41a1 1 0 00-1.42 0L3.5 13.5a1 1 0 000 1.42l4.24 4.24a1 1 0 001.42 0L12.92 15l1.41 1.41a1 1 0 001.42-1.42l7.17-7.17A2 2 0 0020 4z" />
                  </svg>
                  <span>{lang === "Cn" ? "執行物理燃燒校驗" : "Trigger Crib 5 Burn"}</span>
                </button>
                {crib5TestStatus === "failed" && (
                  <button
                    className="btn-secondary"
                    style={{
                      borderColor: "var(--accent-green)",
                      color: "var(--accent-green)",
                      display: "flex",
                      alignItems: "center",
                      gap: "6px"
                    }}
                    onClick={() => {
                      setSelectedFabric("FAB-02"); // auto replace with safe Linen
                      setCrib5TestStatus("idle");
                      setCrib5Progress(0);
                      addLog(
                        "Cho",
                        "檢測到絲綢硬性不合規，一鍵替換面料為：L-4410 (海軍藍亞麻)",
                        "Detected critical non-compliance on Silk. Swapped fabric to: L-4410 (Navy Classic Linen) with one click."
                      );
                    }}
                  >
                    <svg
                      style={{ width: "14px", height: "14px" }}
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M4 4v5h.582m15.356 2A8.001 8.001 0 1121.21 8H17" />
                    </svg>
                    <span>{lang === "Cn" ? "一鍵降級替換" : "Bypass with Linen"}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      );
    }

    // 3. S06, S07: RFQ Dispatched and Multi-Factory Comparisons
    if (stageId === "S06" || stageId === "S07") {
      return (
        <div className="glass-card animate-fade-in" style={{ marginBottom: "1rem" }}>
          <div className="panel-header" style={{ background: "rgba(255,159,67,0.03)" }}>
            <div className="panel-title">
              <svg
                style={{
                  width: "16px",
                  height: "16px",
                  display: "inline-block",
                  verticalAlign: "middle",
                  marginRight: "6px",
                  color: "var(--accent-orange)"
                }}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
                <polyline points="22,6 12,13 2,6" />
              </svg>
              {lang === "Cn" ? "自動化 RFQ 郵件詢價發送中心" : "Automated RFQ Mailer Daemon"}
            </div>
          </div>
          <div className="panel-body" style={{ padding: "1rem" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: "0.8rem" }}>
              <div
                style={{
                  padding: "1rem",
                  background: "#F4F2EE",
                  border: "1px solid var(--glass-border)",
                  borderRadius: "2px",
                  position: "relative"
                }}
              >
                <div
                  style={{ display: "flex", justifyContent: "space-between", fontSize: "0.8rem", fontWeight: "bold" }}
                >
                  <span>{lang === "Cn" ? "PDF 詢價規格書已就緒" : "Specs Package Compiled"}</span>
                  <span style={{ color: "var(--accent-primary)", fontSize: "0.7rem" }}>SIZE: 2.4 MB</span>
                </div>
                <div style={{ fontSize: "0.72rem", color: "var(--text-secondary)", marginTop: "4px" }}>
                  {lang === "Cn"
                    ? "附件：CRAFT-202605-01-RFQ_Specification.pdf (帶雙語規格、包裝容積要求)"
                    : "Attachment: CRAFT-202605-01-RFQ_Specification.pdf (Includes bilingual CAD & volume limits)"}
                </div>

                {rfqDispatched && (
                  <div
                    style={{
                      position: "absolute",
                      top: 0,
                      left: 0,
                      right: 0,
                      bottom: 0,
                      background: "rgba(255,255,255,0.92)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      color: "var(--accent-green)",
                      fontWeight: "bold",
                      fontSize: "0.8rem"
                    }}
                  >
                    ✓{" "}
                    {lang === "Cn"
                      ? "郵件已全數抄送：佛山金陽、東莞皇家橡樹、順德經典舒適"
                      : "RFQs Dispatched to 3 Partner Mills via SMTP"}
                  </div>
                )}
              </div>

              {!rfqDispatched ? (
                <button
                  className="btn-premium"
                  style={{ justifyContent: "center", display: "flex", alignItems: "center", gap: "6px" }}
                  onClick={() => {
                    setRfqDispatched(true);
                    addLog(
                      "Crafton Quotation Service",
                      "生成PDF規格書，全自動調用 SMTP 郵件群發至 3 家意向工廠。",
                      "Generated PDF specification sheet, automatically calling SMTP to dispatch RFQs to 3 target factories."
                    );
                  }}
                >
                  <svg
                    style={{ width: "16px", height: "16px" }}
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M4 12v8a2 2 0 002 2h12a2 2 0 002-2v-8M16 6l-4-4-4 4M12 2v13" />
                  </svg>
                  <span>{lang === "Cn" ? "自動群發詢價郵件" : "Compile & Dispatch RFQs"}</span>
                </button>
              ) : (
                <div
                  style={{
                    fontSize: "0.75rem",
                    color: "var(--text-secondary)",
                    borderTop: "1px dashed var(--glass-border)",
                    paddingTop: "0.8rem"
                  }}
                >
                  <strong style={{ color: "var(--text-primary)" }}>
                    {lang === "Cn" ? "工廠反饋監聽器狀態：" : "Factory Mail Feed Daemon:"}
                  </strong>
                  <br />
                  <div
                    style={{
                      display: "flex",
                      gap: "5px",
                      alignItems: "center",
                      marginTop: "4px",
                      color: "var(--accent-green)"
                    }}
                  >
                    <span className="stage-badge-dot dot-completed"></span>
                    {lang === "Cn"
                      ? "佛山金陽家具廠 (已回填報價：W: $195)"
                      : "Foshan Gold-Sun (Returned Quote: W: $195)"}
                  </div>
                  <div
                    style={{
                      display: "flex",
                      gap: "5px",
                      alignItems: "center",
                      marginTop: "4px",
                      color: "var(--accent-green)"
                    }}
                  >
                    <span className="stage-badge-dot dot-completed"></span>
                    {lang === "Cn"
                      ? "東莞皇家橡樹家具 (已回填報價：W: $185)"
                      : "Dongguan Royal Oak (Returned Quote: W: $185)"}
                  </div>
                  <div
                    style={{
                      display: "flex",
                      gap: "5px",
                      alignItems: "center",
                      marginTop: "4px",
                      color: "var(--accent-green)"
                    }}
                  >
                    <span className="stage-badge-dot dot-completed"></span>
                    {lang === "Cn"
                      ? "順德經典舒適家居 (已回填報價：W: $230)"
                      : "Shunde Classic Comfort (Returned Quote: W: $230)"}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      );
    }

    // 4. S08: Cho Selection Supplier layout
    if (stageId === "S08") {
      return (
        <div className="glass-card animate-fade-in" style={{ marginBottom: "1rem" }}>
          <div className="panel-header" style={{ background: "rgba(255,159,67,0.05)" }}>
            <div
              className="panel-title"
              style={{ color: "var(--accent-orange)", display: "flex", alignItems: "center", gap: "6px" }}
            >
              <svg
                style={{ width: "16px", height: "16px", flexShrink: 0 }}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <line x1="12" y1="2" x2="12" y2="22" />
                <line x1="5" y1="5" x2="19" y2="5" />
                <path d="M12 22a4 4 0 008-4H4a4 4 0 008 0z" />
                <path d="M19 5l-3 9H8l-3-9" />
              </svg>
              <span>{lang === "Cn" ? "三家合作代工厂报价分析" : "Supplier Bid Matrix & Comparison"}</span>
            </div>
          </div>
          <div className="panel-body" style={{ display: "flex", flexDirection: "column", gap: "0.8rem" }}>
            {mockData.supplierBids.map((bid, bidx) => (
              <div
                key={bidx}
                style={{
                  padding: "1rem",
                  borderRadius: "2px",
                  border:
                    selectedSupplier?.name === bid.name
                      ? "1px solid var(--text-primary)"
                      : "1px solid var(--glass-border)",
                  background: selectedSupplier?.name === bid.name ? "#ffffff" : "var(--bg-primary)",
                  cursor: "pointer",
                  transition: "all 0.3s"
                }}
                onClick={() => handleSelectSupplier(bid)}
                className="glass-card"
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontWeight: "bold",
                    fontSize: "0.85rem",
                    color: "var(--text-primary)"
                  }}
                >
                  <span>{bid.name}</span>
                  <span style={{ color: "var(--accent-primary)" }}>${bid.pricePerChair}/chair</span>
                </div>
                <div
                  style={{
                    display: "flex",
                    gap: "1rem",
                    fontSize: "0.75rem",
                    color: "var(--text-secondary)",
                    marginTop: "0.4rem"
                  }}
                >
                  <span>{lang === "Cn" ? `工期: ${bid.deliveryDays} 天` : `Lead Time: ${bid.deliveryDays} Days`}</span>
                  <span>{lang === "Cn" ? `合格率: ${bid.qualityScore}` : `QC Score: ${bid.qualityScore}`}</span>
                  <span>{lang === "Cn" ? `信譽: ${bid.reliability}` : `Reliability: ${bid.reliability}`}</span>
                </div>
                <div
                  style={{
                    fontSize: "0.72rem",
                    color: "var(--text-muted)",
                    marginTop: "0.5rem",
                    borderTop: "1px dashed var(--glass-border)",
                    paddingTop: "0.4rem"
                  }}
                >
                  评估建议: {bid.note}
                </div>
              </div>
            ))}
          </div>
        </div>
      );
    }

    // 5. S09, S10: Factory QR Link & WhatsApp Follow up
    if (stageId === "S09" || stageId === "S10") {
      return (
        <div className="glass-card animate-fade-in" style={{ marginBottom: "1rem" }}>
          <div className="panel-header" style={{ background: "rgba(124,114,103,0.03)" }}>
            <div className="panel-title" style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <svg
                style={{ width: "16px", height: "16px", flexShrink: 0, color: "var(--accent-primary)" }}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M14 22V4a2 2 0 00-2-2H4a2 2 0 00-2 2v18M20 22V8a2 2 0 00-2-2h-4" />
                <path d="M6 12h4M6 16h4M17 12h2" />
              </svg>
              <span>{lang === "Cn" ? "車間現場物料掃碼與生產實時跟進" : "Factory QR Flow & Realtime Progress"}</span>
            </div>
          </div>
          <div className="panel-body" style={{ padding: "1rem" }}>
            <div style={{ display: "flex", gap: "1rem", alignItems: "center" }}>
              <div
                style={{
                  background: "#ffffff",
                  border: "1px solid var(--glass-border)",
                  padding: "0.4rem",
                  borderRadius: "2px"
                }}
              >
                <svg viewBox="0 0 100 100" width="80" height="80">
                  <rect x="0" y="0" width="100" height="100" fill="#FAF9F6" />
                  <rect x="10" y="10" width="25" height="25" fill="#1C1B18" />
                  <rect x="15" y="15" width="15" height="15" fill="#FAF9F6" />
                  <rect x="18" y="18" width="9" height="9" fill="#1C1B18" />

                  <rect x="65" y="10" width="25" height="25" fill="#1C1B18" />
                  <rect x="70" y="15" width="15" height="15" fill="#FAF9F6" />
                  <rect x="73" y="18" width="9" height="9" fill="#1C1B18" />

                  <rect x="10" y="65" width="25" height="25" fill="#1C1B18" />
                  <rect x="15" y="70" width="15" height="15" fill="#FAF9F6" />
                  <rect x="18" y="73" width="9" height="9" fill="#1C1B18" />

                  <rect x="45" y="45" width="10" height="10" fill="#1C1B18" />
                  <rect x="55" y="65" width="15" height="10" fill="#1C1B18" />
                  <rect x="75" y="75" width="15" height="15" fill="#1C1B18" />
                </svg>
              </div>
              <div style={{ flex: 1, fontSize: "0.75rem", lineHeight: "1.4" }}>
                <strong style={{ color: "var(--text-primary)" }}>QR: CRAFT-2026-01-ITEM01</strong>
                <br />
                <span style={{ color: "var(--text-secondary)" }}>
                  {lang === "Cn"
                    ? "工廠工人用平板掃描此碼，直接調取 Supabase 對應 3D 結構工程圖，杜絕車間看錯圖紙做錯貨。"
                    : "Workers scan this tag to fetch design drawings dynamically from Supabase. Minimizes layout errors."}
                </span>
              </div>
            </div>

            <div
              style={{
                marginTop: "1rem",
                padding: "0.8rem",
                background: "#F4F2EE",
                border: "1px solid var(--glass-border)",
                borderRadius: "2px",
                fontSize: "0.75rem"
              }}
            >
              <div
                style={{
                  fontWeight: "bold",
                  color: "var(--accent-orange)",
                  display: "flex",
                  alignItems: "center",
                  gap: "6px"
                }}
              >
                <svg
                  style={{ width: "14px", height: "14px", flexShrink: 0 }}
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0zM12 9v4M12 17h.01" />
                </svg>
                <span>{lang === "Cn" ? "交期剩餘 15 天 - 黃色風險警告" : "Delivery Warning: 15 Days Remaining"}</span>
              </div>
              <div style={{ color: "var(--text-secondary)", marginTop: "2px" }}>
                {lang === "Cn"
                  ? "进度监控发现工厂未按时上传本周进度，系统已启动 WhatsApp 催询。"
                  : "Progress monitoring detected a delayed update. A WhatsApp follow-up has been triggered."}
              </div>
            </div>
          </div>
        </div>
      );
    }

    // 6. S11: AI CV Inspection
    if (stageId === "S11") {
      return (
        <div className="glass-card animate-fade-in" style={{ marginBottom: "1rem" }}>
          <div className="panel-header" style={{ background: "rgba(125, 143, 123, 0.05)" }}>
            <div
              className="panel-title"
              style={{ color: "var(--accent-green)", display: "flex", alignItems: "center", gap: "6px" }}
            >
              <svg
                style={{ width: "16px", height: "16px", flexShrink: 0 }}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                <circle cx="12" cy="12" r="3" />
              </svg>
              <span>{lang === "Cn" ? "图纸与实物重合质检" : "Photo-to-CAD Overlap Inspection"}</span>
            </div>
            <span className="logo-badge" style={{ color: "var(--accent-green)" }}>
              PASS 98.2%
            </span>
          </div>
          <div className="panel-body" style={{ padding: "1rem" }}>
            <div className="cv-container">
              <div
                className="cv-photo"
                style={{
                  backgroundImage:
                    "url('https://images.unsplash.com/photo-1567538096630-e0c55bd6374c?auto=format&fit=crop&w=600&q=80')"
                }}
              ></div>
              <div className="cv-overlay-text">LIVE PHOTO: FOSHAN GOLD-SUN ST-01</div>
              <div className="cv-grid-line"></div>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.75rem", marginTop: "0.8rem" }}>
              <span>
                {lang === "Cn" ? "幾何輪廓重合度 (CAD Overlay): " : "Feature Match: "}
                <strong style={{ color: "var(--accent-green)" }}>98.2%</strong>
              </span>
              <span>
                {lang === "Cn" ? "椅腿顏色核檢: " : "Color Swatch Match: "}
                <strong style={{ color: "var(--accent-green)" }}>Matte Black OK</strong>
              </span>
            </div>
          </div>
        </div>
      );
    }

    // 7. S12: Volumetric Container packing (3D Cargo)
    if (stageId === "S12") {
      return (
        <div className="glass-card animate-fade-in" style={{ marginBottom: "1rem" }}>
          <div className="panel-header" style={{ background: "rgba(124,114,103,0.03)" }}>
            <div className="panel-title" style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <svg
                style={{ width: "16px", height: "16px", flexShrink: 0, color: "var(--accent-primary)" }}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M21 16V8a2 2 0 00-1-1.73l-7-4a2 2 0 00-2 0l-7 4A2 2 0 003 8v8a2 2 0 001 1.73l7 4a2 2 0 002 0l7-4A2 2 0 0021 16z" />
                <path d="M3.27 6.96L12 12.01l8.73-5.05M12 22.08V12" />
              </svg>
              <span>{lang === "Cn" ? "集裝箱體積排櫃優化算法" : "3D Volumetric Container Packing Optimizer"}</span>
            </div>
          </div>
          <div className="panel-body" style={{ padding: "1rem" }}>
            <div className="cube-container">
              <div className="shipping-box-stacked" style={{ width: "130px", height: "110px" }}>
                Armchairs (24 CBM)
              </div>
              <div className="shipping-box-stacked" style={{ width: "80px", height: "110px", marginLeft: "5px" }}>
                Club Chairs (16 CBM)
              </div>
              <div
                className="shipping-box-stacked"
                style={{
                  width: "40px",
                  height: "70px",
                  marginLeft: "5px",
                  alignSelf: "flex-end",
                  background: "rgba(168,143,128,0.2)",
                  borderColor: "var(--accent-orange)"
                }}
              >
                Tables (6 CBM)
              </div>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.75rem", marginTop: "0.8rem" }}>
              <span>
                {lang === "Cn" ? "裝載箱型: " : "Container Type: "}
                <strong style={{ color: "var(--accent-cyan)" }}>40GP Container</strong>
              </span>
              <span>
                {lang === "Cn" ? "容積利用率: " : "Space Efficiency: "}
                <strong style={{ color: "var(--accent-cyan)" }}>68.6%</strong>
              </span>
            </div>
            <button
              className="btn-premium"
              style={{
                width: "100%",
                marginTop: "1rem",
                justifyContent: "center",
                display: "flex",
                alignItems: "center",
                gap: "8px"
              }}
              onClick={() => setShowVolumetricSimulation(true)}
            >
              <svg
                style={{ width: "16px", height: "16px" }}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M18 20V10M12 20V4M6 20v-6" />
              </svg>
              <span>{lang === "Cn" ? "啟動 3D 排櫃三維立體仿真" : "Launch Interactive 3D Packing Simulation"}</span>
            </button>
          </div>
        </div>
      );
    }

    // 8. S13: Customs Document stamp board
    if (stageId === "S13") {
      return (
        <div className="glass-card animate-fade-in" style={{ marginBottom: "1rem" }}>
          <div className="panel-header" style={{ background: "rgba(124,114,103,0.03)" }}>
            <div className="panel-title" style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <svg
                style={{ width: "16px", height: "16px", flexShrink: 0, color: "var(--accent-primary)" }}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M16 4h2a2 2 0 012 2v14a2 2 0 01-2 2H6a2 2 0 01-2-2V6a2 2 0 012-2h2" />
                <rect x="8" y="2" width="8" height="4" rx="1" ry="1" />
                <path d="M9 14l2 2 4-4" />
              </svg>
              <span>{lang === "Cn" ? "出港四大合規單證自動核驗" : "Customs Credentials Ledger Verification"}</span>
            </div>
            <span className="logo-badge" style={{ color: "var(--accent-orange)" }}>
              COMPLIANCE
            </span>
          </div>
          <div className="panel-body" style={{ padding: "1rem" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: "0.6rem", position: "relative" }}>
              <div
                style={{
                  padding: "0.6rem 0.8rem",
                  background: "#F4F2EE",
                  border: "1px solid var(--glass-border)",
                  borderRadius: "2px",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center"
                }}
              >
                <span style={{ fontSize: "0.75rem" }}>
                  1. {lang === "Cn" ? "實木大茶几 IPPC 熏蒸證明" : "IPPC Solid Wood Fumigation"}
                </span>
                <span
                  style={{
                    fontSize: "0.7rem",
                    fontWeight: "bold",
                    color: docAudited ? "var(--accent-green)" : "var(--accent-orange)"
                  }}
                >
                  {docAudited ? "✓ VERIFIED" : "PENDING"}
                </span>
              </div>
              <div
                style={{
                  padding: "0.6rem 0.8rem",
                  background: "#F4F2EE",
                  border: "1px solid var(--glass-border)",
                  borderRadius: "2px",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center"
                }}
              >
                <span style={{ fontSize: "0.75rem" }}>
                  2. {lang === "Cn" ? "提單、裝箱單序列號一致性" : "Bill of Lading Consistency Check"}
                </span>
                <span
                  style={{
                    fontSize: "0.7rem",
                    fontWeight: "bold",
                    color: docAudited ? "var(--accent-green)" : "var(--accent-orange)"
                  }}
                >
                  {docAudited ? "✓ VERIFIED" : "PENDING"}
                </span>
              </div>
              <div
                style={{
                  padding: "0.6rem 0.8rem",
                  background: "#F4F2EE",
                  border: "1px solid var(--glass-border)",
                  borderRadius: "2px",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center"
                }}
              >
                <span style={{ fontSize: "0.75rem" }}>
                  3. {lang === "Cn" ? "海關出境報關登記核銷" : "Customs Declaration Matching"}
                </span>
                <span
                  style={{
                    fontSize: "0.7rem",
                    fontWeight: "bold",
                    color: docAudited ? "var(--accent-green)" : "var(--accent-orange)"
                  }}
                >
                  {docAudited ? "✓ VERIFIED" : "PENDING"}
                </span>
              </div>

              {docAudited && (
                <div
                  className="wax-stamp-overlay stamped stamp-pass"
                  style={{ top: "30px", left: "100px", zIndex: 100 }}
                >
                  Docs Passed
                </div>
              )}

              {!docAudited && (
                <button
                  className="btn-premium"
                  style={{
                    width: "100%",
                    marginTop: "0.4rem",
                    justifyContent: "center",
                    display: "flex",
                    alignItems: "center",
                    gap: "6px"
                  }}
                  onClick={handleDocumentAudit}
                >
                  <svg
                    style={{ width: "16px", height: "16px" }}
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                    <path d="M9 11l2 2 4-4" />
                  </svg>
                  <span>{lang === "Cn" ? "執行四大單證自動審計" : "Audit Export Documents"}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      );
    }

    // 9. S14: Maritime Vessel Map
    if (stageId === "S14") {
      return (
        <div className="glass-card animate-fade-in" style={{ marginBottom: "1rem" }}>
          <div className="panel-header" style={{ background: "rgba(124,114,103,0.03)" }}>
            <div className="panel-title" style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <svg
                style={{ width: "16px", height: "16px", flexShrink: 0, color: "var(--accent-primary)" }}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="12" cy="12" r="10" />
                <path d="M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10 15.3 15.3 0 01-4-10 15.3 15.3 0 014-10z" />
                <path d="M2 12h20" />
              </svg>
              <span>{lang === "Cn" ? "貨船在途軌跡 (馬士基實時 API)" : "Maersk Maritime API Tracking"}</span>
            </div>
          </div>
          <div className="panel-body" style={{ padding: "0.8rem" }}>
            <div className="maritime-map">
              <svg width="100%" height="100%" viewBox="0 0 400 250">
                <path d="M10,80 L80,60 L120,90 L90,140 L40,160 Z" fill="#D3CECA" opacity="0.4" />
                <path d="M160,50 L200,40 L280,30 L260,80 L290,120 L230,160 Z" fill="#D3CECA" opacity="0.4" />
                <path d="M110,210 L160,220 L150,240 Z" fill="#D3CECA" opacity="0.4" />

                <path
                  d="M260,110 C210,130 180,180 150,160 C130,140 105,100 60,60"
                  fill="none"
                  className="ocean-vector-path"
                />

                <text x="265" y="114" fontSize="7" fill="var(--text-primary)" fontWeight="bold">
                  Nansha Port
                </text>
                <circle cx="260" cy="110" r="3" fill="var(--accent-orange)" />

                <text x="45" y="55" fontSize="7" fill="var(--text-primary)" fontWeight="bold">
                  Southampton
                </text>
                <circle cx="60" cy="60" r="3" fill="var(--accent-green)" />

                <g transform="translate(162, 160)">
                  <circle cx="0" cy="0" r="4" fill="var(--accent-primary)" />
                  <circle cx="0" cy="0" r="8" fill="none" stroke="var(--accent-primary)" strokeWidth="1">
                    <animate attributeName="r" values="4;12;4" dur="2s" repeatCount="indefinite" />
                    <animate attributeName="opacity" values="0.8;0;0.8" dur="2s" repeatCount="indefinite" />
                  </circle>
                </g>
              </svg>
            </div>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                fontSize: "0.72rem",
                color: "var(--text-secondary)",
                marginTop: "0.5rem"
              }}
            >
              <span>{lang === "Cn" ? "当前航行位置: 蘇伊士運河" : "Position: Suez Canal Transit"}</span>
              <span>
                ETA: <strong style={{ color: "var(--text-primary)" }}>2026-06-08</strong>
              </span>
            </div>
          </div>
        </div>
      );
    }

    // 10. S15: Split delivery Accounting ledger
    if (stageId === "S15") {
      return (
        <div className="glass-card animate-fade-in" style={{ marginBottom: "1rem" }}>
          <div className="panel-header" style={{ background: "rgba(166,132,128,0.03)" }}>
            <div
              className="panel-title"
              style={{ color: "var(--accent-red)", display: "flex", alignItems: "center", gap: "6px" }}
            >
              <svg
                style={{ width: "16px", height: "16px", flexShrink: 0 }}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect x="2" y="5" width="20" height="14" rx="2" ry="2" />
                <line x1="12" y1="11" x2="12" y2="13" />
                <circle cx="12" cy="12" r="3" />
              </svg>
              <span>{lang === "Cn" ? "財務自動對賬與分批到貨核銷" : "Strike-through Accounting Audit"}</span>
            </div>
          </div>
          <div className="panel-body" style={{ padding: "1rem" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: "0.8rem" }}>
              <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)", lineHeight: "1.4" }}>
                {lang === "Cn"
                  ? "客戶硬裝現場臨時變更，取消 2 把扶手椅及 1 張大茶几。會計系統將對取消項目進行劃線銷賬，實時減免退款並重算尾款。"
                  : "The site reported layout modifications. 2 Armchairs and 1 Table are canceled. recasting accounts under the strike-through policy."}
              </div>

              {!splitDeliveryActive ? (
                <button
                  className="btn-premium"
                  style={{
                    background: "var(--accent-red)",
                    color: "white",
                    justifyContent: "center",
                    display: "flex",
                    alignItems: "center",
                    gap: "6px"
                  }}
                  onClick={triggerSplitDelivery}
                >
                  <svg
                    style={{ width: "16px", height: "16px" }}
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
                  </svg>
                  <span>{lang === "Cn" ? "執行分批到貨劃線銷賬" : "Execute Split strike recalculation"}</span>
                </button>
              ) : (
                <div
                  style={{
                    padding: "0.8rem",
                    background: "rgba(125, 143, 123, 0.08)",
                    border: "1px solid var(--accent-green)",
                    borderRadius: "2px",
                    fontSize: "0.75rem",
                    color: "var(--accent-green)",
                    fontWeight: "600"
                  }}
                >
                  ✓{" "}
                  {lang === "Cn"
                    ? "劃線重算成功！合同總額減少 $870，尾款已自動核銷修正。"
                    : "Recalculation Applied: Invoice reduced by $870. Balanced updated."}
                </div>
              )}
            </div>
          </div>
        </div>
      );
    }

    // 11. S16, S17: Handover & Archive Hash
    if (stageId === "S16" || stageId === "S17") {
      return (
        <div className="glass-card animate-fade-in" style={{ marginBottom: "1rem" }}>
          <div className="panel-header" style={{ background: "rgba(124,114,103,0.03)" }}>
            <div className="panel-title" style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <svg
                style={{ width: "16px", height: "16px", flexShrink: 0, color: "var(--accent-primary)" }}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                <path d="M7 11V7a5 5 0 0110 0v4" />
              </svg>
              <span>{lang === "Cn" ? "安全歸檔與密碼學審計" : "Secure Handover & Archive Lock"}</span>
            </div>
          </div>
          <div className="panel-body" style={{ padding: "1rem" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: "0.8rem" }}>
              <div
                style={{
                  padding: "0.8rem",
                  background: "#F4F2EE",
                  border: "1px solid var(--glass-border)",
                  borderRadius: "2px",
                  fontSize: "0.72rem"
                }}
              >
                <strong style={{ color: "var(--text-primary)" }}>
                  {lang === "Cn" ? "項目證書文件包：" : "Project Dossier Compile:"}
                </strong>
                <br />
                <span style={{ color: "var(--text-secondary)" }}>
                  {lang === "Cn"
                    ? "包含中英双语规格书、变更审计日志、视觉质检合格证、燃烧及熏蒸单证、现场验收签认。"
                    : "Includes CAD specs, change logs, visual QC reports, IPPC certificates, and signed client receipts."}
                </span>
              </div>

              {archiveHashed ? (
                <div
                  style={{
                    padding: "0.8rem",
                    background: "rgba(125,143,123,0.08)",
                    border: "1px solid var(--accent-green)",
                    borderRadius: "2px"
                  }}
                >
                  <div style={{ fontSize: "0.72rem", fontWeight: "bold", color: "var(--accent-green)" }}>
                    ✓ {lang === "Cn" ? "項目已完整密封存檔" : "Dossier Encrypted & Archived"}
                  </div>
                  <div
                    style={{
                      fontSize: "0.62rem",
                      fontFamily: "monospace",
                      color: "var(--text-secondary)",
                      marginTop: "4px",
                      wordBreak: "break-all"
                    }}
                  >
                    SHA-256: 8f5c90b6a7d18721c4b2e70e17631bd4fb6029cf8e11a2f4219b16752d586b51
                  </div>
                </div>
              ) : (
                <button
                  className="btn-premium"
                  style={{ justifyContent: "center", display: "flex", alignItems: "center", gap: "6px" }}
                  onClick={handleCryptographicArchive}
                  disabled={stageId !== "S17"}
                >
                  <svg
                    style={{ width: "16px", height: "16px" }}
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                    <path d="M7 11V7a5 5 0 0110 0v4" />
                  </svg>
                  <span>{lang === "Cn" ? "密封存檔並生成加密哈希" : "Archive & Lock Ledger dossier"}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      );
    }

    return null;
  };

  // Supabase connection configuration states
  const [dbUrl, setDbUrl] = useState(savedUrl);
  const [dbKey, setDbKey] = useState(savedKey);
  const [showDbConfig, setShowDbConfig] = useState(false);
  const [dbReachable, setDbConnected] = useState(!!supabaseClient);
  // Production uses remote records and permission checks during outages as well.
  const dbConnected = isSupabaseConfiguredByEnv || dbReachable;
  const [dbLoading, setDbLoading] = useState(false);
  const [dbError, setDbError] = useState("");

  const stages = mockData.stages;
  const currentStage = stages[currentStageIndex];
  const adminProgressFlows = [
    {
      id: "intake",
      stageIndexes: [0, 1, 2, 3, 4],
      titleCn: "接收客户订单",
      titleEn: "Client Order Intake",
      descCn: "客户需求接入、规格补齐、BOM、产品数据审核与 Crib 5 合规闸口；概念图仅供参考。",
      descEn:
        "Client requirements, spec completion, BOM, item-data review and Crib 5 compliance; concept views are reference-only."
    },
    {
      id: "sourcing",
      stageIndexes: [5, 6, 7],
      titleCn: "供应商报价与最优报价",
      titleEn: "Supplier RFQ & Best Quote",
      descCn: "选择供应商发送询价，回收报价并比价，确认订单后跟进生产。",
      descEn: "Dispatch RFQs, compare supplier bids, and let Cho select the best offer."
    },
    {
      id: "production",
      stageIndexes: [8, 9, 10],
      titleCn: "生产进度",
      titleEn: "Production Progress",
      descCn: "工厂接单、二维码图纸联动、延期风险跟进与视觉质检。",
      descEn: "Factory kickoff, QR drawing linkage, delay follow-up, and visual inspection."
    },
    {
      id: "shipping",
      stageIndexes: [11, 12, 13, 14, 15, 16],
      titleCn: "出货与交付",
      titleEn: "Shipping & Handover",
      descCn: "装柜、出货合规、物流追踪、分批交付、验收与归档。",
      descEn: "Container loading, export checks, shipping, split delivery, handover, and archive."
    }
  ];
  const activeAdminFlowConfig = adminProgressFlows.find((flow) => flow.id === activeAdminFlow) || adminProgressFlows[0];
  const adminStageCopy = {
    S01: { cn: "订单需求接入", en: "Order Intake" },
    S02: { cn: "双语补齐规格", en: "Spec Completion" },
    S03: { cn: "生成技术 BOM", en: "Technical BOM" },
    S04: { cn: "Cho 技术审核", en: "Cho Technical Review" },
    S05: { cn: "Crib 5 消防拦截", en: "Crib 5 Compliance" },
    S06: { cn: "供应商询价", en: "Supplier RFQ Dispatch" },
    S07: { cn: "多厂报价比较", en: "Bid Comparison" },
    S08: { cn: "Cho 比价决策", en: "Cho Supplier Decision" },
    S09: { cn: "生产状态联动", en: "Production Kickoff" },
    S10: { cn: "延期风险跟进", en: "Delay Risk Follow-up" },
    S11: { cn: "视觉实物对比", en: "Visual Inspection" },
    S12: { cn: "集装箱装柜规划", en: "Container Loading Plan" },
    S13: { cn: "出货合规检查", en: "Export Compliance" },
    S14: { cn: "物流货运追踪", en: "Shipping Tracker" },
    S15: { cn: "分批到货核销", en: "Split Delivery Audit" },
    S16: { cn: "客户交付验收", en: "Client Handover" },
    S17: { cn: "项目审计归档", en: "Project Archive" }
  };

  // Auto scroll terminal logs
  useEffect(() => {
    if (terminalEndRef.current) {
      terminalEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [currentStageIndex, chatMessages]);

  useEffect(() => {
    const file = submittedTrackerProject?.file;
    if (!file || !file.type?.startsWith("image/")) {
      setTrackerPreviewUrl(submittedTrackerProject?.previewUrl || "");
      return undefined;
    }

    const objectUrl = URL.createObjectURL(file);
    setTrackerPreviewUrl(objectUrl);

    return () => URL.revokeObjectURL(objectUrl);
  }, [submittedTrackerProject]);

  useEffect(() => {
    if (intakeReviewJobs.length === 0) {
      setExpandedIntakeClientKey("");
      setReviewDraft(null);
      setAdminIntakePreview({ jobId: "", url: "", status: "idle", message: "" });
      return;
    }

    const selectedJob = intakeReviewJobs.find((job) => job.id === selectedReviewJobId) || intakeReviewJobs[0];
    if (selectedJob.id !== selectedReviewJobId) {
      setSelectedReviewJobId(selectedJob.id);
    }
    const projectGroups = buildProjectGroupsFromJobs(intakeReviewJobs);
    const selectedProject =
      projectGroups.find((project) => project.jobs.some((job) => job.id === selectedJob.id)) || projectGroups[0];
    const selection = `${selectedProject?.key}:${selectedJob.id}`;
    const previousSync = lastReviewSyncRef.current;
    if (
      reviewPreviewRowsRef.current === intakeReviewJobs &&
      previousSync?.version === reviewDataVersionRef.current &&
      previousSync.selection === selection
    ) {
      const refreshed = mergeNormalizedProjectJobs(selectedProject?.jobs || [], selectedJob.id, selectedProject?.key);
      setReviewDraft((draft) => mergeReviewPreviewUrls(draft, refreshed, previousSync.base));
    } else {
      syncReviewDraftFromProject(selectedProject, selectedJob.id);
      lastReviewSyncRef.current = {
        version: reviewDataVersionRef.current,
        selection,
        base: mergeNormalizedProjectJobs(selectedProject?.jobs || [], selectedJob.id, selectedProject?.key)
      };
    }
  }, [intakeReviewJobs, selectedReviewJobId]);

  const bomProjectId =
    dbConnected &&
    adminAccessStatus === "ready" &&
    currentView === "Backoffice" &&
    adminWorkspaceMode === "project" &&
    activeAdminFlow === "intake" &&
    !["approved", "rfq_ready"].includes(reviewDraft?.reviewStatus) &&
    reviewDraft?.projectId;
  const expectedBom = useMemo(
    () => (bomProjectId && reviewDraft?.items?.length ? bomSignature(reviewDraft.items.map(intakeBomSpec)) : ""),
    [bomProjectId, reviewDraft?.items]
  );
  useEffect(() => {
    if (!expectedBom || !bomProjectId) return;
    let active = true;
    const readSavedBom = async () => {
      const client = getSupabaseBrowserClient();
      const rows = [];
      const pageSize = 500;
      for (let offset = 0; active; offset += pageSize) {
        const { data, error } = await client
          .from("specifications")
          .select(bomSpecColumns)
          .eq("project_id", bomProjectId)
          .order("id")
          .range(offset, offset + pageSize - 1);
        if (error || !active) return;
        rows.push(...data);
        if (data.length < pageSize) break;
      }
      if (active && bomSignature(rows) === expectedBom)
        setVerifiedBom({ projectId: bomProjectId, signature: expectedBom });
    };
    readSavedBom().catch((err) => console.warn("Could not verify the saved intake BOM:", err.message));
    return () => {
      active = false;
    };
  }, [bomProjectId, expectedBom]);

  useEffect(() => {
    if (selectedReviewJobId) safeSetItem("crafton_admin_selected_job_id", selectedReviewJobId);
  }, [selectedReviewJobId]);

  useEffect(() => {
    safeSetItem("crafton_admin_active_flow", activeAdminFlow);
  }, [activeAdminFlow]);

  useEffect(() => {
    const selectedJob = intakeReviewJobs.find((job) => job.id === selectedReviewJobId) || intakeReviewJobs[0];
    if (!selectedJob) return;
    const clientKey = normalizeGroupingText(normalizeReviewJob(selectedJob).clientName) || "unassigned-client";
    setExpandedIntakeClientKey((currentKey) => (currentKey === clientKey ? currentKey : clientKey));
  }, [intakeReviewJobs, selectedReviewJobId]);

  useEffect(() => {
    let cancelled = false;
    const selectedJob = intakeReviewJobs.find((job) => job.id === selectedReviewJobId) || intakeReviewJobs[0];
    const sourceFile = selectedJob ? getIntakeFileFromJob(selectedJob) : null;

    const setPreview = (preview) => {
      if (!cancelled) setAdminIntakePreview(preview);
    };

    if (!selectedJob || !sourceFile) {
      setPreview({ jobId: selectedJob?.id || "", url: "", status: "idle", message: "" });
      return () => {
        cancelled = true;
      };
    }

    if (!sourceFile.mime_type?.startsWith("image/")) {
      setPreview({
        jobId: selectedJob.id,
        url: "",
        status: "unsupported",
        message: "Uploaded source file is not an image preview."
      });
      return () => {
        cancelled = true;
      };
    }

    if (!sourceFile.storage_bucket || !sourceFile.storage_path || !dbConnected) {
      setPreview({
        jobId: selectedJob.id,
        url: "",
        status: "missing",
        message: "Image metadata exists, but storage path is missing."
      });
      return () => {
        cancelled = true;
      };
    }

    setPreview({ jobId: selectedJob.id, url: "", status: "loading", message: "Loading thumbnail..." });

    const loadSignedPreview = async () => {
      try {
        const client = getSupabaseBrowserClient();
        const { data, error } = await client.storage
          .from(sourceFile.storage_bucket)
          .createSignedUrl(sourceFile.storage_path, 60 * 60);
        if (error) throw error;
        setPreview({
          jobId: selectedJob.id,
          url: data?.signedUrl || "",
          status: data?.signedUrl ? "ready" : "missing",
          message: data?.signedUrl ? "" : "Supabase did not return an image preview URL."
        });
      } catch (err) {
        console.warn("Admin intake thumbnail could not be loaded:", err.message || err);
        setPreview({
          jobId: selectedJob.id,
          url: "",
          status: "error",
          message: err.message || "Thumbnail could not be loaded from Supabase Storage."
        });
      }
    };

    loadSignedPreview();

    return () => {
      cancelled = true;
    };
  }, [dbConnected, intakeReviewJobs, selectedReviewJobId]);

  useEffect(() => {
    if (currentView === "Backoffice" && reviewDraft) {
      setOrder(buildOrderFromReviewDraft(reviewDraft));
    }
  }, [currentView, reviewDraft, lang]);

  // Fetch real-time data from Supabase if connected
  const fetchSupabaseData = (shouldThrow = false) => {
    const epoch = portalEpochRef.current;
    return portalRefreshRef.current.run(
      `legacy:${epoch}`,
      async () => {
        if (!window.supabase || !getSupabaseUrl() || !getSupabaseKey()) {
          setDbConnected(false);
          return;
        }

        setDbLoading(true);
        setDbError("");

        try {
          const url = getSupabaseUrl();
          const key = getSupabaseKey();
          const client = getSupabaseBrowserClient(url, key);
          const supabaseUser = await getVerifiedBrowserUser(client);

          if (portalEpochRef.current !== epoch) return;
          if (!supabaseUser) {
            setDbConnected(true);
            return;
          }

          const resetPortalDraftState = () => {
            setSubmittedTrackerProject(null);
            setLatestIntakeJob(null);
            setOrder((prev) => ({
              ...prev,
              id: null,
              orderId: "",
              clientName: user?.name || "",
              projectLocation: "",
              currentStageId: "S01",
              quoteStatus: null,
              items: [],
              payments: []
            }));
            setLogs([]);
            setCurrentStageIndex(0);
          };

          // 1. Fetch live Project named 'CRAFT-202605-01'
          const { data: projectsData, error: projectErr } = await client
            .from("projects")
            .select("*")
            .eq("user_id", supabaseUser.id)
            .eq("name", "CRAFT-202605-01")
            .limit(1);

          if (portalEpochRef.current !== epoch) return;
          if (projectErr) throw projectErr;

          let dbProject = null;
          let needToSeed = false;

          if (!projectsData || projectsData.length === 0) {
            resetPortalDraftState();
            setDbConnected(true);
            return;
          } else {
            dbProject = projectsData[0];

            const isSeededDemoProject =
              dbProject.name === "CRAFT-202605-01" &&
              dbProject.client_name === "Client Design Studio (UK)" &&
              dbProject.client_contact === "St Albans, UK";

            if (isSeededDemoProject) {
              resetPortalDraftState();
              setDbConnected(true);
              return;
            }

            // Robustness integrity check: Ensure all child tables are actually populated
            const { data: specsCheck, error: specsErr } = await client
              .from("specifications")
              .select("id")
              .eq("project_id", dbProject.id)
              .limit(1);

            const { data: paymentsCheck, error: paymentsErr } = await client
              .from("payments")
              .select("id")
              .eq("project_id", dbProject.id)
              .limit(1);

            if (portalEpochRef.current !== epoch) return;
            if (specsErr || paymentsErr) throw specsErr || paymentsErr;
            if (!specsCheck || specsCheck.length === 0 || !paymentsCheck || paymentsCheck.length === 0) {
              console.log(
                "Project CRAFT-202605-01 exists, but specifications or payments are empty. Skipping demo auto-seed for authenticated client."
              );
              resetPortalDraftState();
              setDbConnected(true);
              return;
            }
          }

          if (needToSeed) {
            console.log("Running client-side auto-seeding...");

            // 1. Insert default project
            const { data: newProjData, error: seedProjErr } = await client
              .from("projects")
              .insert({
                user_id: supabaseUser.id,
                name: "CRAFT-202605-01",
                client_name: "Client Design Studio (UK)",
                client_contact: "St Albans, UK",
                current_stage: 1,
                selected_fabric: "FAB-02",
                selected_leg: "matte-black",
                fabric_compatibility_test: null,
                is_crib5_blocked: false,
                selected_supplier: null,
                split_delivery_active: false
              })
              .select();

            if (seedProjErr) throw new Error("Auto-seeding Projects failed: " + seedProjErr.message);

            let insertedProj = newProjData && newProjData.length > 0 ? newProjData[0] : null;

            // Robust fallback: if insert-select returns empty (common with some RLS/triggers/SDK issues), select explicitly by name
            if (!insertedProj) {
              console.warn("Insert select returned empty, attempting fallback select by name...");
              const { data: fallbackData, error: fallbackErr } = await client
                .from("projects")
                .select("*")
                .eq("user_id", supabaseUser.id)
                .eq("name", "CRAFT-202605-01")
                .limit(1);

              if (fallbackErr) {
                throw new Error("Fallback project retrieval failed: " + fallbackErr.message);
              }
              if (fallbackData && fallbackData.length > 0) {
                insertedProj = fallbackData[0];
              }
            }

            if (insertedProj) {
              // 2. Insert standard specifications linked to the project
              const { error: seedSpecsErr } = await client.from("specifications").insert([
                {
                  project_id: insertedProj.id,
                  user_id: supabaseUser.id,
                  item_type_cn: "大堂扶手椅",
                  item_type_en: "Lobby Armchair",
                  quantity: 40,
                  material_cn: "海军蓝亚麻 (L-4410)",
                  material_en: "Navy Classic Linen (L-4410)",
                  original_unit_price: 210,
                  unit_price: 210,
                  notes_cn: "",
                  notes_en: ""
                },
                {
                  project_id: insertedProj.id,
                  item_type_cn: "贵宾单人椅",
                  item_type_en: "VIP Club Chair",
                  quantity: 20,
                  material_cn: "皇家蓝丝绒 (V-9082)",
                  material_en: "Royal Velvet (V-9082)",
                  original_unit_price: 280,
                  unit_price: 280,
                  notes_cn: "",
                  notes_en: ""
                },
                {
                  project_id: insertedProj.id,
                  item_type_cn: "定制实木大茶几",
                  item_type_en: "Custom Oak Coffee Table",
                  quantity: 5,
                  material_cn: "天然白橡木",
                  material_en: "Natural Solid White Oak",
                  original_unit_price: 450,
                  unit_price: 450,
                  notes_cn: "",
                  notes_en: ""
                }
              ]);

              if (seedSpecsErr) throw new Error("Auto-seeding Specifications failed: " + seedSpecsErr.message);

              // 3. Insert standard payment milestones
              const { error: seedPaymentsErr } = await client.from("payments").insert([
                {
                  project_id: insertedProj.id,
                  milestone_cn: "50% 首期定金 (已付)",
                  milestone_en: "50% Deposit (Paid)",
                  amount: 10450,
                  status: "Paid",
                  payment_date: "2026-05-25"
                },
                {
                  project_id: insertedProj.id,
                  milestone_cn: "40% 出货中款 (未核销)",
                  milestone_en: "40% Shipping Release (Pending)",
                  amount: 8360,
                  status: "Pending",
                  payment_date: "Pending"
                },
                {
                  project_id: insertedProj.id,
                  milestone_cn: "10% 交付尾款 (未核销)",
                  milestone_en: "10% Handover Balance (Pending)",
                  amount: 2090,
                  status: "Pending",
                  payment_date: "Pending"
                }
              ]);
              if (seedPaymentsErr) throw new Error("Auto-seeding Payments failed: " + seedPaymentsErr.message);

              // 4. Insert initial human-AI audit logs
              const { error: seedLogsErr } = await client.from("agent_logs").insert([
                {
                  project_id: insertedProj.id,
                  operator: "Crafton System",
                  action_desc_cn: "解析會員中心內置對話框需求及手稿，自動生成主訂單草稿",
                  action_desc_en: "Parsed member portal message and sketch, auto-generated project master draft."
                },
                {
                  project_id: insertedProj.id,
                  operator: "Crafton System",
                  action_desc_cn: "自動通過內置消息通道向客户追問補充椅子的金屬腿部塗裝工藝和公差",
                  action_desc_en:
                    "Automatically followed up via member portal to query metal legs coating and tolerance."
                },
                {
                  project_id: insertedProj.id,
                  operator: "Crafton System",
                  action_desc_cn: "一鍵生成中英文對照規格書，尺寸標準定義：W: 650mm, D: 600mm, H: 850mm",
                  action_desc_en:
                    "Bilingual specifications generated. Dimensions defined: W: 650mm, D: 600mm, H: 850mm."
                }
              ]);

              if (seedLogsErr) throw new Error("Auto-seeding Agent Logs failed: " + seedLogsErr.message);

              // 5. Insert detailed technical agent thought trace logs (for all 17 stages)
              const seedThoughtRows = [];
              Object.entries(mockData.agentThoughtLogs).forEach(([stageId, logList]) => {
                logList.forEach((line) => {
                  seedThoughtRows.push({
                    project_id: insertedProj.id,
                    stage_id: stageId,
                    role: line.role,
                    log_text_cn: line.text,
                    log_text_en: line.textEn || line.text
                  });
                });
              });
              if (seedThoughtRows.length > 0) {
                const { error: seedThoughtsErr } = await client.from("agent_thought_logs").insert(seedThoughtRows);
                if (seedThoughtsErr)
                  throw new Error("Auto-seeding Agent Thought Logs failed: " + seedThoughtsErr.message);
              }

              dbProject = insertedProj;
            } else {
              throw new Error("Failed to retrieve auto-seeded project.");
            }
          } else {
            dbProject = projectsData[0];
          }

          // Load specs, payments, logs and thought logs
          if (dbProject) {
            const [items, payments, logs, thoughts] = await Promise.all([
              client.from("specifications").select("*").eq("project_id", dbProject.id),
              client
                .from("payments")
                .select("*")
                .eq("project_id", dbProject.id)
                .order("created_at", { ascending: true }),
              client
                .from("agent_logs")
                .select("*")
                .eq("project_id", dbProject.id)
                .order("created_at", { ascending: false }),
              client.from("agent_thought_logs").select("*").eq("project_id", dbProject.id)
            ]);
            if (portalEpochRef.current !== epoch) return;
            for (const result of [items, payments, logs, thoughts]) if (result.error) throw result.error;
            const itemsData = items.data;
            const paymentsData = payments.data;
            const logsData = logs.data;
            const dbThoughtLogs = thoughts.data;

            // Apply dbThoughtLogs to in-memory mockData.agentThoughtLogs with English healing
            if (dbThoughtLogs && dbThoughtLogs.length > 0) {
              const newThoughtLogs = {};

              // Sort or group by stage_id, and preserve insertion order
              const sortedDbThoughtLogs = [...dbThoughtLogs].sort((a, b) => {
                if (a.stage_id !== b.stage_id) return a.stage_id.localeCompare(b.stage_id);
                return new Date(a.created_at || 0) - new Date(b.created_at || 0);
              });

              sortedDbThoughtLogs.forEach((row) => {
                if (!newThoughtLogs[row.stage_id]) {
                  newThoughtLogs[row.stage_id] = [];
                }

                const currentIdx = newThoughtLogs[row.stage_id].length;
                const localLines = mockData.agentThoughtLogs[row.stage_id];
                const localLine = localLines ? localLines[currentIdx] : null;

                let textEn = row.log_text_en || row.log_text_cn;
                // If DB English text is missing or contains Chinese, but we have a clean local English text, use local
                if (
                  localLine &&
                  localLine.textEn &&
                  (!row.log_text_en || row.log_text_en === row.log_text_cn || /[\u4e00-\u9fa5]/.test(row.log_text_en))
                ) {
                  textEn = localLine.textEn;
                }

                newThoughtLogs[row.stage_id].push({
                  role: row.role,
                  text: row.log_text_cn || row.log_text_en,
                  textEn: textEn
                });
              });

              Object.assign(mockData.agentThoughtLogs, newThoughtLogs);
            }

            const stageNum = dbProject.current_stage || 1;
            const currentStageId = "S" + String(stageNum).padStart(2, "0");

            // Sync state variables from the database to React state
            if (dbProject.selected_fabric) setSelectedFabric(dbProject.selected_fabric);
            if (dbProject.selected_leg) setSelectedLeg(dbProject.selected_leg);
            if (dbProject.fabric_compatibility_test !== undefined)
              setFabricCompatibilityTest(dbProject.fabric_compatibility_test);
            if (dbProject.is_crib5_blocked !== undefined) {
              setIsCrib5Blocked(dbProject.is_crib5_blocked);
              setConfiguratorCrib5Blocked(dbProject.is_crib5_blocked && dbProject.selected_fabric === "FAB-03");
            }
            if (dbProject.selected_supplier) setSelectedSupplier(dbProject.selected_supplier);
            if (dbProject.split_delivery_active !== undefined) setSplitDeliveryActive(dbProject.split_delivery_active);

            // Map project shape dynamically
            const mappedOrder = {
              id: dbProject.id,
              orderId: dbProject.name || "CRAFT-202605-01",
              clientName: dbProject.client_name || "Client Design Studio (UK)",
              projectLocation: dbProject.client_contact || "St Albans, UK",
              createdDate: dbProject.created_at ? dbProject.created_at.split("T")[0] : "2026-05-25",
              currentStageId: currentStageId,
              items:
                itemsData && itemsData.length > 0
                  ? itemsData.map((item) => ({
                      id: item.id,
                      typeCn: item.item_type_cn,
                      typeEn: item.item_type_en,
                      qty: item.quantity,
                      materialCn: item.material_cn,
                      materialEn: item.material_en,
                      originalUnitPrice: Number(item.original_unit_price || 0),
                      unitPrice: Number(item.unit_price || 0),
                      status: "Active",
                      note: item.notes_cn || item.notes_en || ""
                    }))
                  : JSON.parse(JSON.stringify(mockData.initialOrder.items)),
              payments:
                paymentsData && paymentsData.length > 0
                  ? paymentsData.map((p) => ({
                      id: p.id,
                      milestone: lang === "Cn" ? p.milestone_cn : p.milestone_en,
                      amount: Number(p.amount || 0),
                      date: p.payment_date,
                      status: p.status
                    }))
                  : JSON.parse(JSON.stringify(mockData.initialOrder.payments))
            };

            setOrder(mappedOrder);
            setDbConnected(true);

            // Update local stage view to match Supabase's status
            const stageIdx = stages.findIndex((s) => s.id === currentStageId);
            if (stageIdx !== -1) {
              setCurrentStageIndex(stageIdx);
            }

            if (logsData && logsData.length > 0) {
              setLogs(
                logsData.map((log) => {
                  const actionCn = log.action_desc_cn || log.action_desc_en;
                  let actionEn = log.action_desc_en || log.action_desc_cn;
                  if (!actionEn || actionEn === actionCn || /[\u4e00-\u9fa5]/.test(actionEn)) {
                    actionEn = getLogActionEn(actionCn) || actionEn;
                  }
                  return {
                    time: log.created_at ? new Date(log.created_at).toLocaleString() : "2026-05-25 10:15:20",
                    user: log.operator || "Crafton System",
                    action: actionCn,
                    actionEn: actionEn
                  };
                })
              );
            }
          }
        } catch (err) {
          console.error("Supabase load error:", err);
          if (portalEpochRef.current !== epoch) return;
          setDbError(err.message || "Failed to query. Please verify connection credentials.");
          setDbConnected(false);
          connectionNotice("read");
          if (shouldThrow) throw err;
        } finally {
          if (portalEpochRef.current === epoch) setDbLoading(false);
        }
      },
      { invalidate: true }
    );
  };

  const loadLatestSubmittedTrackerProject = () => {
    const epoch = portalEpochRef.current;
    return portalRefreshRef.current.run(
      `tracker:${epoch}`,
      async () => {
        if (!window.supabase || !getSupabaseUrl() || !getSupabaseKey()) return;

        const context = await getPortalSupabaseContext({ requireAuth: false });
        if (!context?.supabaseUser || portalEpochRef.current !== epoch) return;

        const { client, supabaseUser } = context;
        const requestedOwnerId = String(supabaseUser.id);
        const { data, error } = await client
          .from("intake_jobs")
          .select("*, intake_files(*)")
          .or(buildPortalOwnershipFilter(requestedOwnerId))
          .order("created_at", { ascending: false })
          .limit(1);

        if (portalEpochRef.current !== epoch || portalOwnerIdRef.current !== requestedOwnerId) return;

        if (error) {
          console.warn("Latest submitted tracker project was not loaded:", error.message || error);
          return;
        }

        const job = data?.[0];
        if (!job) {
          setLatestIntakeJob(null);
          setSubmittedTrackerProject(null);
          setTrackerPreviewUrl("");
          return;
        }

        const file = Array.isArray(job.intake_files) ? job.intake_files[0] : job.intake_files;
        let previewUrl = "";
        if (file?.mime_type?.startsWith("image/") && file.storage_bucket && file.storage_path) {
          previewUrl = await previewCacheRef.current.sign(client, file.storage_bucket, file.storage_path);
        }

        if (portalEpochRef.current !== epoch || portalOwnerIdRef.current !== requestedOwnerId) return;

        const quantityText = job.quantity_text || "";
        const trackerProject = {
          projectName: job.project_name || "",
          destination: job.destination || "",
          quantityText,
          file: null,
          fileName: file?.original_name || "",
          jobId: job.id,
          intakeFileId: job.intake_file_id || file?.id || null,
          quoteStatus: "pending_quote",
          submittedAt: job.created_at || new Date().toISOString(),
          previewUrl
        };

        setLatestIntakeJob(job);
        setSubmittedTrackerProject(trackerProject);
        setOrder((prev) => ({
          ...prev,
          orderId: job.project_name || prev.orderId,
          projectLocation: job.destination || prev.projectLocation,
          currentStageId: "S02",
          quoteStatus: "pending_quote",
          items: buildSubmittedOrderItems(quantityText),
          payments: [
            {
              milestone: "Supplier quotation pending",
              amount: 0,
              date: "Pending",
              status: "Pending Quote"
            }
          ]
        }));
        setCurrentStageIndex(1);
      },
      { invalidate: true }
    );
  };

  const getLocalReviewJobs = () => {
    const baseJob =
      latestIntakeJob ||
      (submittedTrackerProject
        ? {
            id: submittedTrackerProject.jobId || "LOCAL-INTAKE-DEMO",
            project_name: submittedTrackerProject.projectName,
            destination: submittedTrackerProject.destination,
            quantity_text: submittedTrackerProject.quantityText,
            status: "needs_review",
            review_status: "pending",
            rfq_status: "not_started",
            result_json: {
              ...(submittedTrackerProject.structuredBrief || {}),
              source_mode: submittedTrackerProject.structuredBrief?.source_mode || "",
              project: {
                ...(submittedTrackerProject.structuredBrief?.project || {}),
                name: submittedTrackerProject.projectName,
                client_name: user?.company || "Portal Intake Client",
                destination: submittedTrackerProject.destination,
                desired_delivery_date: submittedTrackerProject.desiredDeliveryDate || ""
              },
              items: buildSubmittedOrderItems(
                submittedTrackerProject.quantityText,
                submittedTrackerProject.structuredBrief
              ).map((item) => ({
                id: item.id,
                item_type_cn: item.typeCn,
                item_type_en: item.typeEn,
                quantity: item.qty,
                quantity_text: item.qtyDisplay,
                dimensions_text: item.dimensionsText,
                material_cn: item.materialCn,
                material_en: item.materialEn,
                finish: item.finish,
                usage_location: item.usageLocation,
                fire_standard: item.fireStandard,
                original_unit_price: Number(item.originalUnitPrice || 0),
                unit_price: Number(item.unitPrice || 0),
                currency: item.currency || "USD",
                notes_cn: item.note,
                notes_en: item.note,
                image_url: item.imageUrl || ""
              })),
              questions: submittedTrackerProject.structuredBrief?.questions || [
                "Confirm exact dimensions for each furniture type.",
                "Confirm final fabric code and Crib 5 fire requirement.",
                "Confirm target delivery date and receiving window."
              ],
              summary_en:
                submittedTrackerProject.structuredBrief?.summary_en || "Local intake draft ready for Cho review.",
              source_notes: submittedTrackerProject.fileName || "Portal intake submission"
            }
          }
        : null);

    return baseJob ? [baseJob] : [];
  };

  const isMissingSupabaseTableError = (error) => {
    return ["42P01", "PGRST205"].includes(error?.code);
  };

  const resetAdminOperationalData = () => {
    setAdminRfqBatches([]);
    setAdminSupplierQuotes([]);
    setAdminApprovals([]);
    setAdminInspectionReports([]);
    setAdminShipmentDocuments([]);
    setAdminWorkflowEvents([]);
    setAdminProjectFiles([]);
    setAdminDataStatus({ loaded: false, missingTables: [] });
  };

  const queryOptionalAdminTable = async (client, table, options = {}) => {
    const {
      select = "*",
      orderColumn = "created_at",
      ascending = false,
      limit = 50,
      projectColumn = "project_id",
      projectId = order.id
    } = options;

    try {
      let query = client.from(table).select(select);
      if (projectId && projectColumn) query = query.eq(projectColumn, projectId);
      if (orderColumn) query = query.order(orderColumn, { ascending });
      if (limit) query = query.limit(limit);
      const { data, error } = await query;
      if (error) throw error;
      return { rows: data || [], missing: false };
    } catch (error) {
      if (isMissingSupabaseTableError(error)) {
        return { rows: [], missing: true };
      }
      console.warn(`Admin table ${table} could not be loaded:`, error.message || error);
      return { rows: [], missing: false, error };
    }
  };

  const loadAdminOperationalData = (options = {}) => {
    const epoch = portalEpochRef.current;
    const projectId = order?.id || "";
    const current = () => portalEpochRef.current === epoch && operationalProjectRef.current === projectId;
    return portalRefreshRef.current.run(
      `operations:${epoch}:${projectId}`,
      async () => {
        if (!window.supabase || !getSupabaseUrl() || !getSupabaseKey()) {
          resetAdminOperationalData();
          return;
        }

        const context = await getPortalSupabaseContext({ requireAuth: false });
        if (!current()) return;
        if (!context?.client || !context?.supabaseUser) {
          resetAdminOperationalData();
          return;
        }

        const authenticatedUser = mapSupabaseUserToAppUser(context.supabaseUser);
        if (!authenticatedUser.isStaff) {
          resetAdminOperationalData();
          return;
        }

        const tableSpecs = [
          { key: "rfq_batches", setter: setAdminRfqBatches },
          { key: "supplier_quotes", setter: setAdminSupplierQuotes, select: "*, suppliers(*)" },
          { key: "approvals", setter: setAdminApprovals },
          { key: "inspection_reports", setter: setAdminInspectionReports },
          { key: "shipment_documents", setter: setAdminShipmentDocuments },
          { key: "workflow_events", setter: setAdminWorkflowEvents },
          { key: "project_files", setter: setAdminProjectFiles }
        ];

        const missingTables = [];
        const failedTables = [];
        await Promise.all(
          tableSpecs.map(async (spec) => {
            let result = await queryOptionalAdminTable(context.client, spec.key, { select: spec.select || "*" });
            if (result.error?.code === "PGRST200" && spec.select && spec.select !== "*") {
              result = await queryOptionalAdminTable(context.client, spec.key, { select: "*" });
            }
            if (current()) spec.setter(result.rows);
            if (result.missing) missingTables.push(spec.key);
            if (result.error) failedTables.push(spec.key);
          })
        );

        if (current()) {
          setAdminDataStatus({ loaded: !failedTables.length, missingTables, failedTables });
          if (failedTables.length) connectionNotice("read");
        }
      },
      { invalidate: options.invalidate !== false }
    );
  };

  const loadPrequoteWorkspace = (options = {}) => {
    const epoch = portalEpochRef.current;
    const current = () => portalEpochRef.current === epoch;
    const promise = portalRefreshRef.current.run(
      `workspace:${epoch}`,
      async () => {
        const blocking = !prequoteWorkspaceLoadedRef.current && !options.background;
        if (blocking) setClientProjectsLoading(true);
        let context;
        try {
          context = await getPortalSupabaseContext({ requireAuth: false });
        } catch (error) {
          if (current()) {
            setClientProjectsLoading(false);
            setAdminAccessStatus("error");
            interruptedWorkspaceRead.current = temporaryReadFailure(error);
            connectionNotice("read");
          }
          throw error;
        }
        if (!current()) return;
        if (!context?.client) {
          const localJobs = getLocalReviewJobs();
          setIntakeReviewJobs(localJobs);
          setClientProjectJobs(localJobs);
          setClientProjectsLoading(false);
          return;
        }
        if (!context.supabaseUser) {
          setAdminAccessStatus("unauthenticated");
          setIntakeReviewJobs([]);
          if (!user?.isDemo) setClientProjectJobs([]);
          setClientProjectsLoading(false);
          return;
        }
        const { client, supabaseUser } = context;
        const isStaff = mapSupabaseUserToAppUser(supabaseUser).isStaff;
        if (isStaff && blocking) setAdminAccessStatus("loading");
        if (!isStaff) {
          setAdminAccessStatus("forbidden");
          setIntakeReviewJobs([]);
        }
        let publishedReviewRows = null;
        let incomplete = false;
        try {
          await readPortalWorkspace({
            client,
            ownerId: String(supabaseUser.id),
            isStaff,
            previews: previewCacheRef.current,
            onClientRows: (rows) => {
              if (!current()) return;
              // Retain existing progress during a background refresh until its replacement arrives.
              setClientProjectJobs((previous) => {
                const byId = new Map(previous.map((row) => [row.id, row]));
                return rows.map((row) => {
                  const previousRow = byId.get(row.id);
                  const previousProgress =
                    previousRow?.project_id === row.project_id ? previousRow?.client_progress : {};
                  return { ...row, client_progress: { ...previousProgress, ...row.client_progress } };
                });
              });
              prequoteWorkspaceLoadedRef.current = true;
              setClientProjectsLoading(false);
            },
            onReviewRows: (rows, { previewsOnly = false } = {}) => {
              if (!current()) return;
              if (previewsOnly) {
                reviewPreviewRowsRef.current = rows;
                setIntakeReviewJobs((previous) => (previous === publishedReviewRows ? rows : previous));
              } else {
                reviewDataVersionRef.current += 1;
                reviewPreviewRowsRef.current = null;
                publishedReviewRows = rows;
                setIntakeReviewJobs(rows);
              }
              setAdminAccessStatus("ready");
            },
            onReviewError: (error) => {
              if (!current()) return;
              if (temporaryReadFailure(error)) incomplete = true;
              setAdminAccessStatus("error");
              console.warn("Review workspace could not be refreshed:", error.message || error);
            },
            onProgressError: (error) => {
              if (temporaryReadFailure(error)) incomplete = true;
              console.warn("Project progress could not be refreshed:", error.message || error);
            },
            onTiming: (phase, milliseconds) => console.info(`[Crafton performance] ${phase}: ${milliseconds} ms`),
            loadDrawings: (projectId) => callWorkflowAi(client, { action: "project_shop_drawings", projectId })
          });
          if (current()) interruptedWorkspaceRead.current = incomplete;
        } catch (error) {
          console.warn("Pre-quote workspace could not be loaded:", error.message || error);
          if (current()) {
            interruptedWorkspaceRead.current = temporaryReadFailure(error);
            connectionNotice("read");
            if (!prequoteWorkspaceLoadedRef.current) setClientProjectJobs([]);
          }
        } finally {
          if (current()) setClientProjectsLoading(false);
        }
      },
      { invalidate: options.invalidate !== false }
    );
    prequoteWorkspaceLoadRef.current = promise;
    return promise.finally(() => {
      if (prequoteWorkspaceLoadRef.current === promise) prequoteWorkspaceLoadRef.current = null;
    });
  };

  const updateLocalReviewJob = (jobId, patch) => {
    const applyPatch = (job) => {
      if (job.id !== jobId) return job;
      return typeof patch === "function" ? patch(job) : { ...job, ...patch };
    };

    setIntakeReviewJobs((prev) => prev.map(applyPatch));
    setClientProjectJobs((prev) => prev.map(applyPatch));
    if (latestIntakeJob?.id === jobId) {
      setLatestIntakeJob((prev) => (prev ? applyPatch(prev) : prev));
    }
  };

  const persistIntakeJobUpdate = async (job, updates) => {
    updateLocalReviewJob(job.id, updates);

    if (!window.supabase || !getSupabaseUrl() || !getSupabaseKey() || String(job.id).startsWith("LOCAL-")) {
      return { ...job, ...updates };
    }

    const context = await getPortalSupabaseContext({ requireAuth: false });
    if (!context?.client) return { ...job, ...updates };

    const { data, error } = await context.client.from("intake_jobs").update(updates).eq("id", job.id).select().single();
    if (error) throw error;
    updateLocalReviewJob(job.id, data);
    return data;
  };

  const persistIntakeJobsUpdate = async (jobs, updates) => {
    const targetJobs = (jobs || []).filter(Boolean);
    if (!targetJobs.length) return [];

    const liveJobs = targetJobs.filter((job) => !String(job.id).startsWith("LOCAL-"));
    if (!window.supabase || !getSupabaseUrl() || !getSupabaseKey() || !liveJobs.length) {
      const fallbackJobs = getAdminWorkspaceJobs();
      setIntakeReviewJobs((previous) => (previous.length ? previous : fallbackJobs));
      targetJobs.forEach((job) => updateLocalReviewJob(job.id, updates));
      return targetJobs.map((job) => ({ ...job, ...updates }));
    }

    const context = await getPortalSupabaseContext({ requireAuth: false });
    if (!context?.client) throw new Error("A staff connection is required to save this order.");

    const { data, error } = await context.client
      .from("intake_jobs")
      .update(updates)
      .in(
        "id",
        liveJobs.map((job) => job.id)
      )
      .select();
    if (error) throw error;
    (data || []).forEach((job) => updateLocalReviewJob(job.id, job));
    return data || [];
  };

  const buildOrderFromReviewDraft = (draft) => ({
    id: draft.projectId || null,
    orderId: draft.projectName || "S01 Intake Draft",
    clientName: draft.clientName || "Portal Intake Client",
    projectLocation: draft.destination || "Destination pending",
    createdDate: new Date().toISOString().split("T")[0],
    currentStageId: "S01",
    quoteStatus: draft.reviewStatus || "pending",
    items: (draft.items || []).map((item, idx) => ({
      id: item.id || `DRAFT-ITEM-${idx + 1}`,
      typeCn: item.typeCn || item.typeEn || "客户提交定制产品",
      itemRef: item.itemRef || "",
      customerModel: customerItemRef(item),
      sku: item.sku || "",
      typeEn: item.typeEn || item.typeCn || "Submitted Bespoke Item",
      qty: Number(item.qty || 0),
      qtyDisplay: item.qtyDisplay || String(item.qty || ""),
      dimensions: item.dimensions || {},
      dimensionsText: item.dimensionsText || "",
      tolerance: item.tolerance || "",
      materialCn: item.materialCn || "待确认",
      materialEn: item.materialEn || "To confirm",
      fabricCode: item.fabricCode || "",
      finish: item.finish || "",
      color: item.color || "",
      hardware: item.hardware || "",
      usageLocation: item.usageLocation || "",
      fireStandard: item.fireStandard || "",
      imageUrl: item.imageUrl || "",
      currency: item.currency || draft.currency || "USD",
      originalUnitPrice: Number(item.originalUnitPrice || item.unitPrice || 0),
      unitPrice: Number(item.unitPrice || item.originalUnitPrice || 0),
      status: "Draft",
      note: item.notesCn || item.notesEn || ""
    })),
    payments:
      draft.payments && draft.payments.length > 0
        ? draft.payments.map((payment) => ({
            milestone: lang === "Cn" ? payment.milestoneCn : payment.milestoneEn,
            amount: Number(payment.amount || 0),
            date: payment.date || "Pending",
            status: payment.status || "Pending"
          }))
        : [
            {
              milestone: "Draft quotation pending",
              amount: 0,
              date: "Pending",
              status: "Pending"
            }
          ]
  });

  const syncReviewDraftFromProject = (project, preferredJobId = "") => {
    const merged = mergeNormalizedProjectJobs(project?.jobs || [], preferredJobId, project?.key);
    if (!merged) return;
    setReviewDraft(merged);
    setReviewNote(merged.reviewNotes || "");
    setPrequoteNotice(
      merged.reviewStatus === "approved"
        ? "Intake draft approved. Specs are ready for RFQ package preparation."
        : merged.clarificationWorkflow?.status === "ready_for_approval"
          ? "Crafton updated the intake draft. It is ready for Cho approval."
          : ""
    );
    setIntakeBomDraftGenerated(
      Boolean(
        merged.clarificationWorkflow?.bom_draft_ready || merged.clarificationWorkflow?.status === "ready_for_approval"
      )
    );
    setIntakeBomDraftMessage("");
    setOrder(buildOrderFromReviewDraft(merged));
    setCurrentStageIndex(0);
  };

  const handleReviewItemChange = (idx, field, value) => {
    setReviewDraft((prev) => {
      if (!prev) return prev;
      const items = prev.items.map((item, itemIdx) => (itemIdx === idx ? { ...item, [field]: value } : item));
      return { ...prev, items };
    });
  };

  const ensureIntakeProject = async (job, draft, stage = 4, relatedJobs = []) => {
    if (!dbConnected) return job?.project_id || draft?.projectId || null;

    const context = await getPortalSupabaseContext({ requireAuth: true });
    if (!context?.client) throw new Error("A Supabase staff session is required to link this order to a project.");

    const { client } = context;
    const projectName = draft?.projectName || job?.project_name || `INTAKE-${String(job?.id || "").slice(0, 8)}`;
    const ownerId =
      job?.user_id || job?.requested_by || relatedJobs[0]?.user_id || relatedJobs[0]?.requested_by || null;
    let projectId =
      draft?.projectId ||
      job?.project_id ||
      relatedJobs.find((relatedJob) => relatedJob.project_id)?.project_id ||
      null;

    if (!projectId) {
      let lookup = client.from("projects").select("id,current_stage").eq("name", projectName);
      lookup = ownerId ? lookup.eq("user_id", ownerId) : lookup.is("user_id", null);
      const { data: existingProject, error: lookupError } = await lookup.maybeSingle();
      if (lookupError) throw lookupError;

      if (existingProject?.id) {
        projectId = existingProject.id;
      } else {
        const { data: createdProject, error: createError } = await client
          .from("projects")
          .insert({
            user_id: ownerId,
            name: projectName,
            client_name: draft?.clientName || "Portal Intake Client",
            client_contact: draft?.destination || job?.destination || "",
            current_stage: stage
          })
          .select("id")
          .single();
        if (createError) throw createError;
        projectId = createdProject.id;
      }
    }

    const relatedJobIds = Array.from(
      new Set([...(draft?.jobIds || []), ...relatedJobs.map((relatedJob) => relatedJob.id), job?.id].filter(Boolean))
    );
    if (relatedJobIds.length) {
      const { error: linkError } = await client
        .from("intake_jobs")
        .update({ project_id: projectId })
        .in("id", relatedJobIds);
      if (linkError) throw linkError;

      const relatedFileIds = relatedJobs.map((relatedJob) => relatedJob.intake_file_id).filter(Boolean);
      if (relatedFileIds.length) {
        const { error: fileLinkError } = await client
          .from("intake_files")
          .update({ project_id: projectId })
          .in("id", relatedFileIds);
        if (fileLinkError) throw fileLinkError;
      }
    }

    const { error: projectError } = await client
      .from("projects")
      .update({
        current_stage: stage,
        name: projectName,
        client_name: draft?.clientName || "Portal Intake Client",
        client_contact: draft?.destination || job?.destination || ""
      })
      .eq("id", projectId);
    if (projectError) throw projectError;

    relatedJobIds.forEach((jobId) => updateLocalReviewJob(jobId, { project_id: projectId }));
    setReviewDraft((previous) => (previous ? { ...previous, projectId } : previous));
    setOrder((previous) => ({ ...previous, id: projectId }));
    return projectId;
  };

  const syncProjectBomSpecifications = async (projectId, draft, ownerId = null) => {
    if (!dbConnected || !projectId) return;
    const context = await getPortalSupabaseContext({ requireAuth: true });
    if (!context?.client) throw new Error("A Supabase staff session is required to save the project BOM.");

    const { client } = context;
    const { data: existingRows, error: existingError } = await client
      .from("specifications")
      .select("id")
      .eq("project_id", projectId);
    if (existingError) throw existingError;

    const rows = (draft?.items || []).map((item) => ({
      project_id: projectId,
      user_id: ownerId,
      ...intakeBomSpec(item)
    }));

    if (rows.length) {
      const { error: insertError } = await client.from("specifications").insert(rows);
      if (insertError) throw insertError;
    }

    const existingIds = (existingRows || []).map((row) => row.id).filter(Boolean);
    if (existingIds.length) {
      const { error: deleteError } = await client.from("specifications").delete().in("id", existingIds);
      if (deleteError) throw deleteError;
    }
  };

  const handleApproveIntakeReview = async () => {
    const { selectedJob: job, draft, projectJobs } = getAdminDraftContext();
    if (approvalSavingRef.current) return;
    if (!job || !draft) {
      setPrequoteNotice("Approval is unavailable because the active project package could not be loaded.");
      return;
    }
    if (
      projectJobs.some((projectJob) =>
        ["review", "processing", "waiting"].includes(buildOrderQuestions(projectJob).stage)
      )
    ) {
      setPrequoteNotice(
        lang === "Cn"
          ? "请先在「订单问题」中完成客户回复复核，再批准订单。"
          : "Complete the client reply review in Order questions before approving the order."
      );
      return;
    }
    if (
      projectJobs.some((projectJob) =>
        projectJob.result_json?.spreadsheet_row_review?.held.some((entry) => !entry.decision)
      )
    ) {
      setPrequoteNotice(
        lang === "Cn"
          ? "请先复核暂缓进入 BOM 的来源行，再批准项目。"
          : "Review the held source rows before approving this project."
      );
      return;
    }
    const blockingQuestions = projectJobs.flatMap(
      (j) => screenClientQuestions(j, normalizeReviewJob(j).questions, projectJobs).eligible
    );
    if (blockingQuestions.length > 0) {
      setPrequoteNotice(`Approval is blocked: ${blockingQuestions.length} client clarification(s) remain.`);
      return;
    }
    const updates = {
      status: "completed",
      step: "cho_review_approved",
      review_status: "approved",
      review_notes: reviewNote || "Item identity, quantities and specifications approved for RFQ preparation.",
      reviewed_at: new Date().toISOString()
    };

    setIntakeBomDraftMessage("");
    approvalSavingRef.current = true;
    setIntakeApprovalSaving(true);
    setPrequoteNotice("Saving approval to Supabase...");
    try {
      const projectId = await ensureIntakeProject(job, draft, 4, projectJobs);
      const ownerId = job.user_id || job.requested_by || projectJobs[0]?.user_id || null;
      await syncProjectBomSpecifications(projectId, { ...draft, projectId }, ownerId);
      if (dbConnected && projectId) {
        const client = getSupabaseBrowserClient();
        const { data: authData } = await client.auth.getUser();
        const productionRequirements = factoryInstructions(projectJobs);
        const { data: existingApproval, error: approvalLookupError } = await client
          .from("approvals")
          .select("id,payload")
          .eq("project_id", projectId)
          .eq("stage_id", "S04")
          .eq("approval_type", "intake_technical_review")
          .eq("status", "approved")
          .order("reviewed_at", { ascending: false })
          .limit(1);
        if (approvalLookupError) throw approvalLookupError;

        if (!existingApproval?.length) {
          const { error: approvalError } = await client.from("approvals").insert({
            project_id: projectId,
            stage_id: "S04",
            approval_type: "intake_technical_review",
            status: "approved",
            reviewer_id: authData?.user?.id || null,
            reviewer_name: user?.name || "Cho",
            notes: updates.review_notes,
            reviewed_at: updates.reviewed_at,
            payload: {
              intake_job_id: job.id,
              intake_job_ids: draft.jobIds || projectJobs.map((projectJob) => projectJob.id),
              bom_items: draft.items?.length || 0,
              approval_scope: "item_data_for_rfq",
              production_requirements: productionRequirements,
              ai_concept_geometry_approved: false
            }
          });
          if (approvalError) throw approvalError;
        } else if (
          JSON.stringify(existingApproval[0].payload?.production_requirements || []) !==
          JSON.stringify(productionRequirements)
        ) {
          const { error } = await client
            .from("approvals")
            .update({
              payload: { ...existingApproval[0].payload, production_requirements: productionRequirements },
              reviewed_at: updates.reviewed_at,
              reviewer_id: authData?.user?.id || null,
              reviewer_name: user?.name || "Cho"
            })
            .eq("id", existingApproval[0].id);
          if (error) throw error;
        }
      }
      await persistIntakeJobsUpdate(projectJobs, updates);
      setReviewDraft((previous) =>
        previous ? { ...previous, projectId, reviewStatus: "approved", reviewNotes: updates.review_notes } : previous
      );
      setPrequoteNotice(
        "Item data approved for RFQ. Concept views remain reference-only and do not form part of the manufacturing approval."
      );
      setCurrentStageIndex(3);
      addLog("Cho", "Intake draft approved for RFQ preparation.", "Intake draft approved for RFQ preparation.");
      if (dbConnected) {
        await loadPrequoteWorkspace();
        await loadAdminOperationalData();
      }
    } catch (err) {
      console.error("Approve intake review failed:", err);
      setPrequoteNotice(`Approval could not be saved to Supabase: ${err.message || err}`);
    } finally {
      approvalSavingRef.current = false;
      setIntakeApprovalSaving(false);
    }
  };

  const handleAskClientForRevision = (event) => {
    const { selectedJob } = getAdminDraftContext();
    if (!selectedJob) return;
    replyReviewTriggerRef.current = event?.currentTarget;
    setAdminWorkspaceMode("project");
    selectAdminFlow("intake");
    setQuestionItem("");
    setReplyReviewJobId(selectedJob.id);
  };

  const handleRejectIntakeReview = async () => {
    const job = intakeReviewJobs.find((item) => item.id === selectedReviewJobId) || intakeReviewJobs[0];
    if (!job) return;

    try {
      await persistIntakeJobUpdate(job, {
        status: "failed",
        step: "cho_review_rejected",
        review_status: "rejected",
        review_notes: reviewNote || "Rejected by Cho during intake review."
      });
      setPrequoteNotice("Intake draft rejected and removed from the pre-quote path.");
      addLog("Cho", "Rejected intake draft.", "Rejected intake draft.");
      await loadPrequoteWorkspace();
      await loadAdminOperationalData();
    } catch (err) {
      console.error("Reject intake review failed:", err);
      setPrequoteNotice(`Rejection could not be saved: ${err.message || err}`);
    }
  };

  const handleCreateRfqDraft = async () => {
    const { selectedJob: job, draft, projectJobs } = getAdminDraftContext();
    if (!job || !draft || rfqDraftSavingRef.current) return;
    if (
      projectJobs.some((projectJob) =>
        projectJob.result_json?.spreadsheet_row_review?.held.some((entry) => !entry.decision)
      )
    ) {
      setPrequoteNotice(
        lang === "Cn" ? "请先核对待处理来源行，再提交询价。" : "Review the held source rows before starting an RFQ."
      );
      return;
    }

    const rfqDraft = buildRfqDraft(draft);
    rfqDraftSavingRef.current = true;
    setIntakeBomDraftMessage("");
    setIntakeApprovalSaving(true);
    try {
      const updates = {
        status: "completed",
        step: "rfq_draft_ready",
        review_status: "rfq_ready",
        rfq_status: "draft",
        rfq_draft_json: rfqDraft,
        rfq_created_at: rfqDraft.generated_at
      };
      const projectId = await ensureIntakeProject(job, draft, 6, projectJobs);
      const ownerId = job.user_id || job.requested_by || projectJobs[0]?.user_id || null;
      await syncProjectBomSpecifications(projectId, { ...draft, projectId }, ownerId);

      if (dbConnected && projectId) {
        const client = getSupabaseBrowserClient();
        const rfqCode = `RFQ-${new Date().toISOString().slice(0, 10).replaceAll("-", "")}-${String(projectId).slice(0, 6).toUpperCase()}`;
        const rfqPayload = {
          project_id: projectId,
          intake_job_id: job.id,
          rfq_code: rfqCode,
          title: `${draft.projectName || "Project"} sourcing package`,
          status: "draft",
          supplier_count: 0,
          invited_count: 0,
          supplier_ids: [],
          currency: "USD",
          payload: {
            ...rfqDraft,
            document_pending: true,
            schema_version: 2,
            intake_job_ids: draft.jobIds || projectJobs.map((projectJob) => projectJob.id)
          }
        };
        const { data: existingRfq, error: lookupError } = await client
          .from("rfq_batches")
          .select("id")
          .eq("project_id", projectId)
          .eq("status", "draft")
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (lookupError) throw lookupError;
        const rfqWrite = existingRfq
          ? client.from("rfq_batches").update(rfqPayload).eq("id", existingRfq.id)
          : client.from("rfq_batches").insert(rfqPayload);
        const { error: rfqError } = await rfqWrite;
        if (rfqError) throw rfqError;

        const { error: eventError } = await client.from("workflow_events").insert({
          project_id: projectId,
          job_id: job.id,
          stage_id: "S06",
          event_type: "rfq_drafted",
          actor: "Cho",
          message_cn: `${rfqCode} 询价包草稿已建立。`,
          message_en: `${rfqCode} RFQ package draft created.`,
          payload: { rfq_code: rfqCode }
        });
        if (eventError) throw eventError;
      }

      await persistIntakeJobsUpdate(projectJobs, updates);
      setReviewDraft((prev) =>
        prev ? { ...prev, projectId, rfqDraft, reviewStatus: "rfq_ready", rfqStatus: "draft" } : prev
      );
      setPrequoteNotice("RFQ workspace opened. The bilingual inquiry table will be generated from the approved BOM.");
      setCurrentStageIndex(5);
      addLog("Cho", "RFQ draft package created.", "RFQ draft package created.");
      if (dbConnected) {
        await loadPrequoteWorkspace();
        await loadAdminOperationalData();
      }
      selectAdminFlow("sourcing");
    } catch (err) {
      console.error("Create RFQ draft failed:", err);
      setPrequoteNotice(`RFQ draft could not be saved: ${err.message || err}`);
    } finally {
      rfqDraftSavingRef.current = false;
      setIntakeApprovalSaving(false);
    }
  };

  const updateClientAnswerDraft = (batchKey, index, value, saved) => {
    setClientAnswerDrafts((previous) => ({
      ...previous,
      [batchKey]: { ...(previous[batchKey] || saved || {}), [index]: value }
    }));
  };
  const handleSubmitClientAnswers = async (job, expectedBatchKey) => {
    const normalized = normalizeReviewJob(job);
    const key = answerBatchKey(normalized);
    if (expectedBatchKey && expectedBatchKey !== key) return false;
    const { complete, answers } = collectBatchAnswers(
      normalized,
      clientAnswerDrafts[key] || normalized.clientAnswers || {}
    );
    const notify = (status, message) => setClientAnswerSubmitState((prev) => ({ ...prev, [key]: { status, message } }));
    if (!complete) {
      notify("error", lang === "Cn" ? "请填完本批所有问题后再提交。" : "Answer every question before submitting.");
      return false;
    }
    try {
      notify("submitting", lang === "Cn" ? "正在提交全部答案…" : "Submitting all answers…");
      let response;
      const localDemo = user?.isDemo && String(job.id).startsWith("DEMO-") && !getSupabaseBrowserClient();
      if (!String(job.id).startsWith("LOCAL-") && !localDemo) {
        const context = await getPortalSupabaseContext({ requireAuth: true });
        if (!context?.client)
          throw new Error("A signed-in client session is required to submit clarification answers.");
        response = await callWorkflowAi(context.client, {
          action: "reanalyze_intake_clarifications",
          jobId: job.id,
          requestId: normalized.clarificationRequest?.id,
          answers
        });
        if (!response?.job) throw new Error("Unable to confirm submission.");
        updateLocalReviewJob(job.id, response.job);
      } else {
        const resultJson = {
          ...safeJsonObject(job.result_json, {}),
          client_answers: answers,
          clarification_request: {
            ...safeJsonObject(safeJsonObject(job.result_json, {}).clarification_request, {}),
            status: "answered",
            answered_at: new Date().toISOString()
          },
          clarification_workflow: {
            version: 2,
            status: "manual_review_required",
            submitted_at: new Date().toISOString(),
            bom_draft_ready: false,
            summary_en: "Client answers were saved locally and require Cho review.",
            summary_cn: "客户答案已在本地保存，需要 Cho 人工复核。"
          }
        };
        const localJob = await persistIntakeJobUpdate(job, {
          status: "needs_review",
          step: "client_answers_submitted",
          review_status: "pending",
          review_notes: "Client submitted clarification answers for Cho review.",
          client_answers: answers,
          result_json: resultJson
        });
        response = { job: localJob, reanalysis: resultJson.clarification_workflow, questions: normalized.questions };
      }
      const reanalysis = response?.reanalysis || {};
      const remainingCount = Number(reanalysis.remaining_question_count ?? response?.questions?.length ?? 0);
      const successMessage =
        reanalysis.status === "ready_for_approval"
          ? "Answers saved. Crafton updated the project draft; it is now waiting for Cho approval."
          : reanalysis.continue_client_clarification
            ? `Answer saved. Crafton updated the project; ${remainingCount} clarification${remainingCount === 1 ? "" : "s"} remain for you to complete.`
            : reanalysis.status === "clarification_required"
              ? `Answers saved. We checked the updated project and found ${remainingCount} item${remainingCount === 1 ? "" : "s"} for Cho to review.`
              : "Answers saved. Cho will review the project update.";
      setClientAnswerDrafts((prev) => ({ ...prev, [key]: {} }));
      notify("success", lang === "Cn" ? "全部答案已提交。" : successMessage);
      setPrequoteNotice(normalized.projectName + ": " + successMessage);
    } catch (err) {
      // Only the server can close a sent batch. A failed or stale request must never
      // overwrite newer questions or submit an incomplete draft from the browser.
      const stale = err?.status === 409;
      notify(
        "error",
        lang === "Cn"
          ? stale
            ? "这批问题已更新或已提交，请刷新订单查看最新状态。"
            : "未能确认提交。答案仍在表格中，请稍后重试。"
          : stale
            ? "This batch changed or was submitted. Refresh the order for its latest status."
            : "Could not confirm submission. Your answers are still in the form. Please try again."
      );
      return false;
    }
    await Promise.allSettled([loadPrequoteWorkspace(), loadAdminOperationalData()]);
    return true;
  };

  // Listen to postMessage from child loading-ai
  useEffect(() => {
    console.log("=== APP COMPONENT MOUNTED (EFFECT) ===");
    const handleChildMessage = (e) => {
      if (e.data && e.data.type === "CRAFTON_CHILD_LANG_CHANGE") {
        setLang(e.data.lang); // "Cn" or "En"
      }
    };
    window.addEventListener("message", handleChildMessage);
    return () => window.removeEventListener("message", handleChildMessage);
  }, []);

  useEffect(() => {
    const client = getSupabaseBrowserClient();
    if (!client) {
      setSupabaseSessionUser(null);
      setSupabaseAuthReady(true);
      return undefined;
    }

    let cancelled = false;
    setSupabaseAuthReady(false);

    const { data } = client.auth.onAuthStateChange((event, session) => {
      if (cancelled) return;
      const supabaseUser = session?.user || null;
      setSupabaseSessionUser(supabaseUser);
      setSupabaseAuthReady(true);
      if (!supabaseUser) {
        portalOwnerIdRef.current = "";
        resetClientPortalAccountData();
        setSupportConversationId(null);
        setSupportUploadedFileId(null);
        setSupportSubmittedJobId(null);
        supportConversationIdRef.current = null;
        lastProfileSyncRef.current = "";
        setUser(null);
        return;
      }

      const nextOwnerId = String(supabaseUser.id);
      if (portalOwnerIdRef.current !== nextOwnerId) {
        resetClientPortalAccountData();
        portalOwnerIdRef.current = nextOwnerId;
      }

      const appUser = mapSupabaseUserToAppUser(supabaseUser);
      setUser(appUser);
      if (appUser.isSupplier) setCurrentStageView("SupplierPortal");

      if (event === "USER_UPDATED") clearVerifiedBrowserUser(client);
    });

    return () => {
      cancelled = true;
      data?.subscription?.unsubscribe();
    };
  }, [dbUrl, dbKey]);

  useEffect(() => {
    const trackingId = getItemTrackingRequest();
    if (!trackingId) return;

    setCurrentStageView("ClientPortal");
    setClientPortalTab("Tracker");

    if (supabaseAuthReady && !supabaseSessionUser && !user && !trackingAuthPromptedRef.current) {
      trackingAuthPromptedRef.current = true;
      setAuthMode("login");
      setAuthError(
        lang === "Cn"
          ? `请登录后查看追踪项目 ${trackingId} 的 Item Passport。`
          : `Sign in to open the Item Passport for ${trackingId}.`
      );
      setShowAuthGate(true);
    }
  }, [lang, supabaseAuthReady, supabaseSessionUser, user]);

  useEffect(() => {
    if (clientPortalTab === "Support") setClientPortalTab("Intake");
  }, [clientPortalTab]);

  // Identity changes are the single entry point; changing language does not reload data.
  useEffect(() => {
    if (!supabaseAuthReady || !supabaseSessionUser) return undefined;
    const epoch = portalEpochRef.current;
    let cancelled = false;
    syncAuthenticatedUserProfile(supabaseSessionUser).catch((error) => console.warn("Profile sync failed:", error));
    if (mapSupabaseUserToAppUser(supabaseSessionUser).isSupplier) return undefined;
    const tracker = async () => {
      await fetchSupabaseData();
      if (!cancelled && portalEpochRef.current === epoch) await loadLatestSubmittedTrackerProject();
    };
    Promise.allSettled([
      tracker(),
      loadPrequoteWorkspace({ invalidate: false }),
      loadAdminOperationalData({ invalidate: false })
    ]).then((results) =>
      results.forEach((result) => {
        if (result.status === "rejected") console.warn("Portal initialization failed:", result.reason);
      })
    );
    return () => {
      cancelled = true;
    };
  }, [supabaseAuthReady, supabaseSessionUser?.id, dbUrl, dbKey]);

  // Use the latest render's loaders, but coalesce bursts into one refresh per area.
  const realtimeLoadersRef = useRef(null);
  realtimeLoadersRef.current = {
    fetchSupabaseData,
    loadLatestSubmittedTrackerProject,
    loadPrequoteWorkspace,
    loadAdminOperationalData
  };
  useEffect(() => {
    if (!supabaseSessionUser?.id) return undefined;
    let timer;
    const recoverRead = () => {
      if (!interruptedWorkspaceRead.current || timer) return;
      timer = setTimeout(() => {
        timer = null;
        if (!interruptedWorkspaceRead.current) return;
        interruptedWorkspaceRead.current = false;
        realtimeLoadersRef.current
          .loadPrequoteWorkspace({ background: true })
          .catch((error) => console.warn("Workspace reconnect read failed:", error));
      }, 0);
    };
    const authEvent = (event) => {
      if (event.detail.scope === "auth" && event.detail.resolved) recoverRead();
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") recoverRead();
    };
    window.addEventListener("online", recoverRead);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("crafton:connection", authEvent);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("online", recoverRead);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("crafton:connection", authEvent);
    };
  }, [supabaseSessionUser?.id, dbUrl, dbKey]);
  useEffect(() => {
    if (!dbConnected || !supabaseSessionUser?.id) return undefined;
    const client = getSupabaseBrowserClient();
    if (!client) return undefined;
    const epoch = portalEpochRef.current;
    let timer = null;
    const pending = new Set();
    const schedule = (...areas) => {
      areas.forEach((area) => pending.add(area));
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        if (portalEpochRef.current !== epoch) return;
        const areas = [...pending];
        pending.clear();
        const loaders = realtimeLoadersRef.current;
        const tasks = {
          legacy: () => loaders.fetchSupabaseData(),
          tracker: () => loaders.loadLatestSubmittedTrackerProject(),
          workspace: () => loaders.loadPrequoteWorkspace({ background: true }),
          operations: () => loaders.loadAdminOperationalData()
        };
        Promise.allSettled(areas.map((area) => tasks[area]())).then((results) =>
          results.forEach((result) => {
            if (result.status === "rejected") console.warn("Realtime refresh failed:", result.reason);
          })
        );
      }, 350);
    };
    let channel = client.channel(`portal-changes:${supabaseSessionUser.id}`);
    const tables = {
      projects: ["legacy", "workspace"],
      specifications: ["legacy"],
      payments: ["legacy"],
      agent_logs: ["legacy"],
      agent_thought_logs: ["legacy"],
      intake_jobs: ["tracker", "workspace"],
      workflow_events: ["workspace", "operations"],
      rfq_batches: ["workspace", "operations"],
      supplier_quotes: ["operations"],
      approvals: ["operations"],
      production_updates: ["workspace"],
      shipments: ["workspace"],
      handover_reports: ["workspace"],
      inspection_reports: ["workspace", "operations"],
      shipment_documents: ["workspace", "operations"],
      project_files: ["workspace", "operations"]
    };
    for (const [table, areas] of Object.entries(tables)) {
      const projectScoped = ["specifications", "payments", "agent_logs", "agent_thought_logs"].includes(table);
      if (projectScoped && !order?.id) continue;
      channel = channel.on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table,
          ...(projectScoped ? { filter: `project_id=eq.${order.id}` } : {})
        },
        () => schedule(...areas)
      );
    }
    channel.subscribe();
    return () => {
      if (timer) clearTimeout(timer);
      client.removeChannel(channel).catch((error) => console.warn("Realtime cleanup failed:", error));
    };
  }, [dbConnected, supabaseSessionUser?.id, dbUrl, dbKey, order?.id]);

  // Handle saving and testing Supabase configuration
  const handleSaveDbConfig = async (e) => {
    e.preventDefault();
    if (isSupabaseConfiguredByEnv) {
      setDbLoading(true);
      setDbError("");
      try {
        setDbUrl(savedUrl);
        setDbKey(savedKey);
        await fetchSupabaseData(true);
        setDbConnected(true);
        setShowDbConfig(false);
      } catch (err) {
        console.error("Environment Supabase connection failed:", err);
        setDbError(err.message || "Connection failed. Please check VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY.");
        setDbConnected(false);
      } finally {
        setDbLoading(false);
      }
      return;
    }

    if (!dbUrl.trim() || !dbKey.trim()) {
      safeRemoveItem("supabase_url");
      safeRemoveItem("supabase_key");
      setDbConnected(false);
      setShowDbConfig(false);
      return;
    }

    setDbLoading(true);
    setDbError("");

    try {
      // Test the client connection
      const testClient = getSupabaseBrowserClient(dbUrl.trim(), dbKey.trim());
      const { error } = await testClient.from("projects").select("id").limit(1);

      if (error) throw error;

      // Persist to localStorage
      safeSetItem("supabase_url", dbUrl.trim());
      safeSetItem("supabase_key", dbKey.trim());

      // Load actual data and execute the auto-seeder, letting errors propagate
      await fetchSupabaseData(true);

      // Only set success status and close the drawer on complete success!
      setDbConnected(true);
      setShowDbConfig(false);
    } catch (err) {
      console.error("Connection and seeding failed:", err);
      setDbError(err.message || "Connection failed. Please check URL / Anon Key and database tables.");
      setDbConnected(false);
    } finally {
      setDbLoading(false);
    }
  };

  const handleForceSeed = async () => {
    if (!window.supabase) {
      setDbError("Supabase client is not loaded in window.");
      return;
    }
    const url = getSupabaseUrl();
    const key = getSupabaseKey();
    if (!url || !key) {
      setDbError("Please save a valid database connection first before seeding.");
      return;
    }

    setDbLoading(true);
    setDbError("");

    try {
      const client = getSupabaseBrowserClient(url, key);
      const supabaseUser = await getVerifiedBrowserUser(client);
      if (!supabaseUser) {
        setAuthError(
          lang === "Cn" ? "请先登录，才能重建你的项目数据。" : "Please sign in before re-seeding your project data."
        );
        setShowAuthGate(true);
        return;
      }
      console.log("Force Re-seed: Clearing projects named 'CRAFT-202605-01'...");

      const { error: deleteErr } = await client
        .from("projects")
        .delete()
        .eq("user_id", supabaseUser.id)
        .eq("name", "CRAFT-202605-01");

      if (deleteErr) {
        console.warn("Delete of projects failed or returned error:", deleteErr);
      }

      console.log("Running cascading auto-seeding...");
      await fetchSupabaseData(true);
      setDbConnected(true);
      console.log("Force Re-seed completed successfully.");
    } catch (err) {
      console.error("Force Re-seed failed:", err);
      setDbError("Force Re-seed failed: " + (err.message || err));
    } finally {
      setDbLoading(false);
    }
  };

  const handleStageChange = async (index) => {
    setCurrentStageIndex(index);
    // Special trigger logic based on stage clicks to make prototype feel alive
    if (index === 4) {
      // Stage 5: Crib 5 Check
      setFabricCompatibilityTest("passed");
      setIsCrib5Blocked(false);
    } else if (index === 7) {
      // Stage 8: Cho Decision
      setIsBiddingDone(true);
    } else if (index === 14) {
      // Stage 15: Split Delivery and Strike out
      triggerSplitDelivery();
    }

    // Sync to Supabase if connected
    if (dbConnected && order.id) {
      try {
        const client = getSupabaseBrowserClient();
        const stageId = stages[index].id;
        const currentStageInt = parseInt(stageId.substring(1), 10);
        await client.from("projects").update({ current_stage: currentStageInt }).eq("id", order.id);
      } catch (err) {
        console.error("Supabase stage sync error:", err);
      }
    }
  };

  const handleLangToggle = () => {
    setLang(lang === "Cn" ? "En" : "Cn");
  };

  // Simulating user typing in chat window
  const handleSendMessage = async () => {
    if (!inputText.trim()) return;
    const newMsg = { sender: "client", text: inputText };
    setChatMessages([...chatMessages, newMsg]);
    setInputText("");

    // AI automated reply simulate
    setTimeout(async () => {
      let replyText = "";
      if (lang === "Cn") {
        replyText = "【Crafton 项目客服】：收到，我们正在根据您的需求核对项目资料。";
      } else {
        replyText = "[Crafton Concierge]: Received. We are checking your request against the project information.";
      }

      if (inputText.toLowerCase().includes("silk") || inputText.toLowerCase().includes("丝绸")) {
        // Trigger blocking scenario!
        setFabricCompatibilityTest("blocked");
        setIsCrib5Blocked(true);
        if (lang === "Cn") {
          replyText =
            "合规警报 / BANNED：检测到您选用“纯丝绸缎”。英国 (Crib 5) 防火阻燃规定禁止将丝绸进行化学防火涂层处理（会导致严重缩水与变色）。订单已自动拦截锁定。请更换为亚麻 (Linen) 或皮质 (Leather)！";
        } else {
          replyText =
            "COMPLIANCE ALERT / BANNED: You selected Pure Silk Satin. UK Crib 5 fire codes prohibit flame coating on delicate silks (causes extreme shrinkage & discoloration). Order has been BLOCKED. Please select Linen or Leather!";
        }
        // Force process stage to S05 for demonstration
        setCurrentStageIndex(4);

        if (dbConnected && order.id) {
          try {
            const client = getSupabaseBrowserClient();
            await client
              .from("projects")
              .update({
                current_stage: 5,
                selected_fabric: "FAB-03",
                is_crib5_blocked: true,
                fabric_compatibility_test: "blocked"
              })
              .eq("id", order.id);
          } catch (err) {
            console.error("Supabase silk block update error:", err);
          }
        }
      }

      setChatMessages((prev) => [...prev, { sender: "agent", text: replyText }]);
    }, 1200);
  };

  const handleTrackerAiMessage = async () => {
    const text = inputText.trim();
    if (!text) return;

    const nextMessages = [...chatMessages, { sender: "client", text }];
    setChatMessages(nextMessages);
    setInputText("");
    saveSupportMessage({ sender: "client", text }).catch(() => {});

    let replyText = "";
    const mentionsSilk = /silk|pure silk|satin|涓濈桓|绾笣/i.test(text);

    try {
      const aiMessages = nextMessages.map((message) => ({
        sender: message.sender === "client" ? "client" : "ai",
        text: message.text
      }));
      const result = await requestAiSupportReply(aiMessages);
      applySupportExtraction(result.extracted);
      replyText = result.reply || buildTrackerContextReply(text);
      saveSupportMessage({ sender: "ai", text: replyText, aiPayload: result }).catch(() => {});
    } catch (err) {
      console.warn("Tracker AI reply failed:", err.message || err);
      replyText = buildTrackerContextReply(text);
      saveSupportMessage({ sender: "ai", text: replyText }).catch(() => {});
    }

    if (mentionsSilk) {
      setFabricCompatibilityTest("blocked");
      setIsCrib5Blocked(true);
      replyText = `${replyText}\n\nCompliance alert: Pure silk/satin may be blocked for UK Crib 5 because flame-retardant coating can cause shrinkage or discoloration. Please confirm an alternative such as linen or leather.`;
      setCurrentStageIndex(4);

      if (dbConnected && order.id) {
        try {
          const client = getSupabaseBrowserClient();
          await client
            .from("projects")
            .update({
              current_stage: 5,
              selected_fabric: "FAB-03",
              is_crib5_blocked: true,
              fabric_compatibility_test: "blocked"
            })
            .eq("id", order.id);
        } catch (err) {
          console.error("Supabase silk block update error:", err);
        }
      }
    }

    setChatMessages((prev) => [...prev, { sender: "agent", text: replyText }]);
  };

  // Simulate Cho's review check-off in S04
  const handleChoApproval = async () => {
    const nextIndex = currentStageIndex + 1;
    setCurrentStageIndex(nextIndex);
    addLog(
      "Cho",
      "技术规格书與BOM審核通過，簽名發布。",
      "Technical specifications and BOM approved, signature released."
    );

    if (dbConnected && order.id) {
      try {
        const client = getSupabaseBrowserClient();
        const nextStageId = stages[nextIndex].id;
        const nextStageInt = parseInt(nextStageId.substring(1), 10);
        await client.from("projects").update({ current_stage: nextStageInt }).eq("id", order.id);
        await client.from("agent_logs").insert({
          project_id: order.id,
          operator: "Cho",
          action_desc_cn: "技术规格书與BOM審核通過，簽名發布。",
          action_desc_en: "Tech specifications and BOM approved, signed off."
        });
      } catch (err) {
        console.error("Supabase update error:", err);
      }
    }
  };

  // Simulate Crib 5 Override to bypass block
  const handleBypassCrib5 = async (fabricCode) => {
    setFabricCompatibilityTest("passed");
    setIsCrib5Blocked(false);
    setCurrentStageIndex(5); // Move to next stage S06
    addLog(
      "Cho",
      `修改物料合规：替换面料为 ${fabricCode} (海军蓝亚麻)，成功通过 Crib 5 安全拦截门禁。`,
      `Modified material compliance: Swapped fabric to ${fabricCode} (Navy Classic Linen), successfully passing the Crib 5 safety compliance gate.`
    );

    if (dbConnected && order.id) {
      try {
        const client = getSupabaseBrowserClient();
        await client
          .from("projects")
          .update({
            current_stage: 6,
            selected_fabric: "FAB-02",
            is_crib5_blocked: false,
            fabric_compatibility_test: "passed"
          })
          .eq("id", order.id);
        await client.from("agent_logs").insert({
          project_id: order.id,
          operator: "Cho",
          action_desc_cn: `修改物料合规：替换面料为 ${fabricCode} (海军蓝亚麻)，成功通过 Crib 5 安全拦截门禁。`,
          action_desc_en: `Bypassed Crib 5: Changed fabric to ${fabricCode} (Navy Classic Linen), successfully overriding gate.`
        });
      } catch (err) {
        console.error("Supabase update error:", err);
      }
    }
  };

  // Simulate Cho picking Foshan Gold-Sun in S08
  const handleSelectSupplier = async (supplier) => {
    setSelectedSupplier(supplier);
    setIsBiddingDone(true);

    // Update Master order values
    const updatedItems = order.items.map((item) => {
      if (item.typeEn === "Lobby Armchair" || item.typeEn === "VIP Club Chair") {
        return { ...item, unitPrice: supplier.pricePerChair };
      }
      return item;
    });

    const updatedPayments = order.payments.map((payment) => {
      if (payment.milestone.includes("50%")) {
        return { ...payment, amount: 9350 }; // Simulated price recalculation
      }
      return payment;
    });

    setOrder((prev) => ({ ...prev, items: updatedItems, payments: updatedPayments }));
    addLog(
      "Cho",
      `比价完成。最终选定代工厂: ${supplier.name}，大堂扶手椅单价核定为 $${supplier.pricePerChair}/把。`,
      `Bidding completed. Selected final supplier: ${supplier.name}. Lobby armchair unit price approved at $${supplier.pricePerChair}/pc.`
    );
    setCurrentStageIndex(8); // Move to production stage S09

    if (dbConnected && order.id) {
      try {
        const client = getSupabaseBrowserClient();
        await client
          .from("projects")
          .update({
            current_stage: 9,
            selected_supplier: supplier
          })
          .eq("id", order.id);

        // Update specifications in database
        await client
          .from("specifications")
          .update({ unit_price: supplier.pricePerChair })
          .eq("project_id", order.id)
          .in("item_type_en", ["Lobby Armchair", "VIP Club Chair"]);

        // Update relational payments schedule in database
        await client
          .from("payments")
          .update({ amount: 9350 })
          .eq("project_id", order.id)
          .ilike("milestone_en", "%50% Deposit%");
        await client
          .from("payments")
          .update({ amount: 7480 })
          .eq("project_id", order.id)
          .ilike("milestone_en", "%40% Shipping%");
        await client
          .from("payments")
          .update({ amount: 1870 })
          .eq("project_id", order.id)
          .ilike("milestone_en", "%10% Handover%");

        await client.from("agent_logs").insert({
          project_id: order.id,
          operator: "Cho",
          action_desc_cn: `比价完成。最终选定代工厂: ${supplier.name}，大堂扶手椅单价核定为 $${supplier.pricePerChair}/把。`,
          action_desc_en: `Supplier bidding finalized. Factory selected: ${supplier.name}. Lobby Armchair set to $${supplier.pricePerChair}/pc.`
        });
      } catch (err) {
        console.error("Supabase update error:", err);
      }
    }
  };

  // Simulate Client Split Delivery and Strike out (S15)
  const triggerSplitDelivery = async () => {
    setSplitDeliveryActive(true);
    const updatedItems = order.items.map((item) => {
      if (item.typeEn === "Lobby Armchair") {
        return { ...item, qty: 38, note: "已出港: 38 把 / ⚠️ 取消: 2 把 (现场划线核销)" };
      }
      if (item.typeEn === "Custom Oak Coffee Table") {
        return { ...item, qty: 4, note: "已到港: 4 张 / ⚠️ 取消: 1 张 (财务已退款)" };
      }
      return item;
    });

    const updatedPayments = [
      { milestone: "50% Deposit (已付)", amount: 10450, date: "2026-05-25", status: "Paid" },
      { milestone: "40% Shipping Release (出货中款)", amount: 7860, date: "2026-05-25", status: "Paid" },
      { milestone: "10% Recalculated Balance (尾款划线重算)", amount: 470, date: "Pending", status: "Pending" }
    ];

    setOrder((prev) => ({ ...prev, items: updatedItems, payments: updatedPayments }));
    addLog(
      "Client",
      "現場反饋：因客戶硬裝現場變動，取消2把扶手椅與1張茶几。啟動劃線財務自動重算，餘款已核銷更新。",
      "On-site feedback: Due to site changes, 2 armchairs and 1 coffee table were canceled. Initiated automatic strike-through financial recalculation; remaining balance updated."
    );

    if (dbConnected && order.id) {
      try {
        const client = getSupabaseBrowserClient();
        await client.from("projects").update({ split_delivery_active: true }).eq("id", order.id);

        // Update specifications quantities and notes in database
        await client
          .from("specifications")
          .update({
            quantity: 38,
            notes_cn: "已出港: 38 把 / ⚠️ 取消: 2 把 (现场划线核销)",
            notes_en: "Shipped: 38 pcs / ⚠️ Cancelled: 2 pcs (site strike-through)"
          })
          .eq("project_id", order.id)
          .eq("item_type_en", "Lobby Armchair");

        await client
          .from("specifications")
          .update({
            quantity: 4,
            notes_cn: "已到港: 4 张 / ⚠️ 取消: 1 张 (财务已退款)",
            notes_en: "Arrived: 4 pcs / ⚠️ Cancelled: 1 pc (refunded)"
          })
          .eq("project_id", order.id)
          .eq("item_type_en", "Custom Oak Coffee Table");

        // Recalculate payments directly in the database
        await client
          .from("payments")
          .update({ amount: 10450, status: "Paid", payment_date: "2026-05-25" })
          .eq("project_id", order.id)
          .ilike("milestone_en", "%50% Deposit%");
        await client
          .from("payments")
          .update({ amount: 7860, status: "Paid", payment_date: "2026-05-25" })
          .eq("project_id", order.id)
          .ilike("milestone_en", "%40% Shipping%");
        await client
          .from("payments")
          .update({
            milestone_cn: "10% 尾款划线重算 (未核销)",
            milestone_en: "10% Recalculated Balance (Pending)",
            amount: 470,
            status: "Pending"
          })
          .eq("project_id", order.id)
          .ilike("milestone_en", "%10% Handover%");

        await client.from("agent_logs").insert({
          project_id: order.id,
          operator: "Client",
          action_desc_cn:
            "現場反饋：因客戶硬裝現場變動，取消2把扶手椅與1張茶几。啟動劃線財務自動重算，餘款已核銷更新。",
          action_desc_en:
            "Site feedback: Cancelled 2 Armchairs & 1 Table due to fitout changes. Auto strike-through recalculation initiated."
        });
      } catch (err) {
        console.error("Supabase update error:", err);
      }
    }
  };

  const addLog = (user, actionCn, actionEn) => {
    const time = new Date().toLocaleTimeString();
    setLogs((prev) => [
      {
        time: `2026-05-25 ${time}`,
        user,
        action: actionCn,
        actionEn: actionEn || actionCn
      },
      ...prev
    ]);
  };

  // Calculate order total
  const getOrderTotal = () => {
    return order.items.reduce((acc, item) => acc + Number(item.unitPrice || 0) * Number(item.qty || 0), 0);
  };

  function buildSubmittedOrderItems(quantityText = "", structuredBrief = null) {
    const structuredItems = Array.isArray(structuredBrief?.items) ? structuredBrief.items : [];
    if (structuredItems.length) {
      return structuredItems.map((structuredItem) => {
        const quantity = Number(structuredItem.quantity || String(quantityText || "").match(/\d+/)?.[0] || 1);
        return {
          id: structuredItem.id || "SUBMITTED-ITEM-01",
          typeCn: structuredItem.item_type_cn || structuredItem.item_type_en || "Customer bespoke item",
          typeEn: structuredItem.item_type_en || "Submitted Bespoke Item",
          qty: quantity,
          qtyDisplay: structuredItem.quantity_text || quantityText || String(quantity),
          dimensions: structuredItem.dimensions || {},
          dimensionsText: structuredItem.dimensions_text || formatDimensionPayload(structuredItem.dimensions || {}),
          tolerance: structuredItem.tolerance || structuredBrief.tolerance || "",
          materialCn: structuredItem.material_cn || structuredItem.material_en || "To confirm",
          materialEn: structuredItem.material_en || structuredItem.material_cn || "To confirm",
          fabricCode: structuredItem.fabric_code || "",
          finish: structuredItem.finish || "",
          color: structuredItem.color || "",
          hardware: structuredItem.hardware || "",
          usageLocation: structuredItem.usage_location || "",
          fireStandard: structuredItem.fire_standard || structuredBrief.fire_standard || "",
          imageUrl: structuredItem.image_url || structuredItem.imageUrl || "",
          originalUnitPrice: Number(structuredItem.original_unit_price || structuredItem.unit_price || 0),
          unitPrice: Number(structuredItem.unit_price || structuredItem.original_unit_price || 0),
          currency: structuredItem.currency || "USD",
          status: "Pending Quote",
          quotePending: true,
          note: structuredItem.notes_en || "Client submitted a structured furniture requirement through the portal."
        };
      });
    }

    const cleanQuantityText = String(quantityText || "").trim();
    const quantity = Number(cleanQuantityText.match(/\d+/)?.[0] || 1);

    return [
      {
        id: "SUBMITTED-ITEM-01",
        typeCn: "客户提交定制产品",
        typeEn: "Submitted Bespoke Item",
        qty: quantity,
        qtyDisplay: cleanQuantityText || String(quantity),
        materialCn: "待 Crafton 顾问与供应商确认",
        materialEn: "To be confirmed by Crafton consultant and supplier",
        originalUnitPrice: null,
        unitPrice: null,
        status: "Pending Quote",
        quotePending: true,
        note: "已接收需求；供应商报价完成后将主动通知客户。"
      }
    ];
  }

  // =====================================================================
  // THE CRAFTON - PREMIUM EDITORIAL MODULES
  // =====================================================================
  const renderStatusPill = (status) => {
    const meta = REVIEW_STATUS_META[status] || REVIEW_STATUS_META.pending;
    return <span className={`review-status-pill status-${meta.tone}`}>{adminText(meta.label, lang)}</span>;
  };

  const renderAiConciergePanel = ({ embedded = false, hideHandoff = false } = {}) => {
    const overview = buildSupportProjectContext();
    const latestOrder = overview.latestOrder;

    const content = (
      <div className="ai-concierge-panel">
        <div className="panel-header ai-concierge-header">
          <div className="panel-title">
            <span className="stage-badge-dot dot-ai"></span>
            <span>{lang === "Cn" ? "Crafton 项目客服录入" : "Crafton Concierge Intake"}</span>
          </div>
          <span className="logo-badge">Live</span>
        </div>

        <div className="ai-context-strip">
          <strong>Current overview</strong>
          <span>
            {latestOrder
              ? `${latestOrder.projectName || "To confirm"} / ${latestOrder.destination || "Destination pending"} / ${
                  latestOrder.quantityText || "Quantity pending"
                }`
              : "No submitted order overview yet."}
          </span>
        </div>

        <div className="ai-concierge-messages">
          {supportMessages.map((message, idx) => (
            <div
              key={`${message.sender}-${idx}`}
              className={`chat-bubble ${message.sender === "client" ? "bubble-client" : "bubble-agent"}`}
            >
              {message.sender === "client" ? message.text : customerServiceText(message.text)}
            </div>
          ))}
          {supportIsTyping && <div className="chat-bubble bubble-agent">Crafton is updating the brief...</div>}
        </div>

        <form className="ai-concierge-input" onSubmit={handleSupportSend}>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => document.getElementById("support-file-upload").click()}
            title="Upload reference file"
          >
            +
          </button>
          <input
            id="support-file-upload"
            type="file"
            style={{ display: "none" }}
            accept=".pdf,.png,.jpg,.jpeg,.webp,.xlsx,.xls,.csv,.txt"
            onChange={handleSupportFileSelect}
          />
          <input
            className="chat-input"
            value={supportInput}
            onChange={(e) => setSupportInput(e.target.value)}
            placeholder="Tell us the requirement, change, or progress question..."
          />
          <button type="submit" className="btn-premium" disabled={!supportInput.trim() || supportIsTyping}>
            Send
          </button>
        </form>

        {supportSelectedFileName && <div className="ai-file-chip">File received: {supportSelectedFileName}</div>}

        {!hideHandoff && (
          <button
            type="button"
            className="btn-premium"
            onClick={handleSupportHandoffToIntake}
            disabled={isIntakeUploading || supportIsTyping}
            style={{ width: "100%", justifyContent: "center" }}
          >
            {supportSubmittedJobId ? "View image analysis task" : "Submit brief to Crafton"}
          </button>
        )}

        {supportStatus && <div className="ai-support-status">{supportStatus}</div>}
      </div>
    );

    return embedded ? content : <div className="glass-card">{content}</div>;
  };

  const renderClientPrequoteWorkspace = () => {
    const jobs = getOwnedClientProjectJobs();
    const projectGroups = [];
    const groupIndex = new Map();

    jobs.forEach((job) => {
      const normalized = normalizeReviewJob(job);
      const groupKey = normalized.projectKey || normalized.id;
      let group = groupIndex.get(groupKey);
      if (!group) {
        group = {
          key: groupKey,
          projectName: normalized.projectName || "To confirm",
          destination: normalized.destination || "",
          jobs: []
        };
        groupIndex.set(groupKey, group);
        projectGroups.push(group);
      }
      group.jobs.push({ job, normalized });
    });

    return (
      <div className="glass-card prequote-workspace">
        <div className="panel-header">
          <div className="panel-title">
            <span className="stage-badge-dot dot-human"></span>
            <span>{lang === "Cn" ? "报价前工作流" : "Pre-quote Workspace"}</span>
          </div>
          <span className="logo-badge">Intake Review</span>
        </div>
        <div className="panel-body prequote-client-list">
          {projectGroups.length === 0 ? (
            <div className="prequote-empty">
              {lang === "Cn"
                ? "还没有提交的 intake 项目。"
                : "No intake projects yet. Submit a brief and the review path will appear here."}
            </div>
          ) : (
            projectGroups.flatMap((group) =>
              group.jobs.map(({ job, normalized }, groupJobIndex) => {
                const key = answerBatchKey(normalized);
                const answers = clientAnswerDrafts[key] || normalized.clientAnswers || {};
                const answerSubmitState = clientAnswerSubmitState[key] || {};
                const isSubmittingAnswers = answerSubmitState.status === "submitting";
                const questions = normalized.activeQuestions;

                return (
                  <React.Fragment key={`${group.key}-${job.id}`}>
                    {groupJobIndex === 0 && (
                      <div className="prequote-project-group-header">
                        <div>
                          <div className="prequote-project-group-title">{group.projectName}</div>
                          <div className="prequote-project-group-meta">
                            {group.destination || "Destination pending"} / {group.jobs.length} order
                            {group.jobs.length > 1 ? "s" : ""}
                          </div>
                        </div>
                      </div>
                    )}
                    <div className="prequote-client-card">
                      <div className="prequote-card-topline">
                        <div>
                          <div className="prequote-project-name">{normalized.projectName}</div>
                          <div className="prequote-project-meta">
                            {normalized.destination || "Destination pending"} / Job {String(normalized.id).slice(0, 8)}
                          </div>
                        </div>
                        {renderStatusPill(normalized.reviewStatus)}
                      </div>

                      <div className="prequote-steps">
                        {["Submitted", "Cho Review", "Client Answers", "RFQ Draft"].map((step, idx) => {
                          const activeIdx =
                            normalized.reviewStatus === "rfq_ready"
                              ? 3
                              : normalized.reviewStatus === "approved"
                                ? 2
                                : normalized.reviewStatus === "revision_requested"
                                  ? 2
                                  : 1;
                          return (
                            <div key={step} className={`prequote-step ${idx <= activeIdx ? "active" : ""}`}>
                              <span></span>
                              {step}
                            </div>
                          );
                        })}
                      </div>

                      {normalized.summaryEn && <p className="prequote-summary">{normalized.summaryEn}</p>}

                      {questions.length > 0 && (
                        <div className="prequote-questions">
                          <div className="prequote-section-label">Clarification questions</div>
                          {questions.map((question, qidx) => (
                            <label key={`${job.id}-question-${qidx}`} className="prequote-answer-field">
                              <span>{question}</span>
                              <textarea
                                value={answerAt(normalized, answers, qidx)}
                                onChange={(e) =>
                                  updateClientAnswerDraft(key, qidx, e.target.value, normalized.clientAnswers)
                                }
                                maxLength={5000}
                                placeholder="Type the client answer for Cho..."
                                disabled={isSubmittingAnswers}
                              />
                            </label>
                          ))}
                          <button
                            className="btn-premium"
                            onClick={() => handleSubmitClientAnswers(job)}
                            disabled={isSubmittingAnswers || !collectBatchAnswers(normalized, answers).complete}
                            style={{
                              opacity: isSubmittingAnswers ? 0.72 : 1,
                              cursor: isSubmittingAnswers ? "wait" : "pointer"
                            }}
                          >
                            {isSubmittingAnswers
                              ? "Submitting answers..."
                              : answerSubmitState.status === "success"
                                ? "Submitted to Cho"
                                : "Submit answers to Cho"}
                          </button>
                          {answerSubmitState.message && (
                            <div
                              role="status"
                              aria-live="polite"
                              className={`client-answer-status status-${answerSubmitState.status}`}
                              style={{
                                marginTop: "0.65rem",
                                padding: "0.7rem 0.8rem",
                                borderRadius: "6px",
                                border:
                                  answerSubmitState.status === "success"
                                    ? "1px solid rgba(125, 143, 123, 0.35)"
                                    : answerSubmitState.status === "error"
                                      ? "1px solid rgba(166, 132, 128, 0.45)"
                                      : "1px solid rgba(124, 114, 103, 0.18)",
                                background:
                                  answerSubmitState.status === "success"
                                    ? "rgba(125, 143, 123, 0.08)"
                                    : answerSubmitState.status === "error"
                                      ? "rgba(166, 132, 128, 0.08)"
                                      : "rgba(124, 114, 103, 0.05)",
                                color:
                                  answerSubmitState.status === "success"
                                    ? "var(--accent-green)"
                                    : answerSubmitState.status === "error"
                                      ? "var(--accent-red)"
                                      : "var(--text-secondary)",
                                fontSize: "0.78rem",
                                lineHeight: 1.45
                              }}
                            >
                              {answerSubmitState.message}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </React.Fragment>
                );
              })
            )
          )}
        </div>
      </div>
    );
  };

  const handleClientProjectCommand = async (body) => {
    const context = await getPortalSupabaseContext();
    if (!context) {
      if (!user?.isDemo || supabaseSessionUser) throw new Error("Please sign in again to edit this project.");
      const jobs = clientProjectJobs.filter((job) => job.project_id === body.projectId);
      if (!jobs.length) throw new Error("This project is not available.");
      const linked = jobs[0].projects || {};
      const project = {
        id: body.projectId,
        name: jobs[0].project_name,
        current_stage: jobs[0].current_stage || 1,
        client_edit_revision: 0,
        ...linked
      };
      const workspace = {
        project,
        jobs,
        isDemo: true,
        requiresReview: requiresProjectReview(project, jobs),
        version: JSON.stringify(jobs.map((job) => [job.id, job.updated_at])),
        imports: [],
        documents: []
      };
      if (body.operation === "read" || body.operation === "prepare_add") return workspace;
      if (body.operation === "read_drawing") {
        const drawing = jobs.find((j) => j.id === body.jobId)?.result_json?.items?.[body.itemIndex]?.technical_drawing;
        return {
          version: workspace.version,
          parameters: drawing?.parametric_model?.parameters || [],
          limitations: ["此演示项目未运行出图 worker。 / The demo does not run the drawing worker."],
          status: drawing?.status,
          readOnly: true
        };
      }
      if (body.operation === "queue_file" || body.referenceFileId)
        throw new Error("File uploads require a signed-in project account. This is a demo project.");
      if (body.version !== workspace.version) throw new Error("Project details changed. Reload the latest details.");
      const plan = buildEditPlan(workspace, body, {
        actorId: user.id || "demo",
        requestId: window.crypto.randomUUID()
      });
      const updated = new Map(plan.patches.map((patch) => [patch.id, patch]));
      setClientProjectJobs((previous) =>
        previous.map((job) =>
          job.project_id === body.projectId
            ? {
                ...job,
                ...updated.get(job.id),
                updated_at: new Date().toISOString(),
                project_name: plan.projectPatch.name || job.project_name,
                projects: { ...project, ...plan.projectPatch, client_edit_revision: project.client_edit_revision + 1 }
              }
            : job
        )
      );
      return { ok: true, outcome: plan.outcome };
    }
    const result = await callWorkflowAi(context.client, { ...body, action: "client_project_edit" });
    if (!["read", "prepare_add", "read_drawing"].includes(body.operation)) {
      if (prequoteWorkspaceLoadRef.current) await prequoteWorkspaceLoadRef.current;
      await loadPrequoteWorkspace({ background: true });
    }
    return result;
  };

  const renderClientOrderDashboard = () => {
    const forceEmptyDashboard =
      import.meta.env.DEV && new window.URLSearchParams(window.location.search).has("empty-dashboard");
    const dashboardJobs = getOwnedClientProjectJobs();
    const jobs = forceEmptyDashboard ? [] : dashboardJobs;
    const projectGroups = buildProjectGroupsFromJobs(jobs).map((project) => ({
      ...project,
      jobs: project.jobs.map((job) =>
        trackerPreviewUrl && String(job.id) === String(latestIntakeJob?.id)
          ? { ...job, previewUrl: job.previewUrl || trackerPreviewUrl }
          : job
      )
    }));

    return (
      <ClientOrderDashboard
        lang={lang}
        clientName={user?.name || user?.company || ""}
        projectGroups={projectGroups}
        answerDrafts={clientAnswerDrafts}
        answerStates={clientAnswerSubmitState}
        loading={clientProjectsLoading}
        onNewOrder={() => setClientPortalTab("Intake")}
        onMessageProject={() => setClientPortalTab("Intake")}
        onBrowseFurniture={() => {
          setSetFurnitureProduct("");
          setMarketingTab("SetFurniture");
          setCurrentStageView("Marketing");
          window.scrollTo({ top: 0, behavior: "smooth" });
        }}
        onAnswerChange={updateClientAnswerDraft}
        onAnswerInput={(key) =>
          setClientAnswerSubmitState((prev) => (prev[key]?.status === "error" ? { ...prev, [key]: {} } : prev))
        }
        onSubmitAnswers={(jobId, key) => {
          const sourceJob = jobs.find((job) => String(job.id) === String(jobId));
          return sourceJob ? handleSubmitClientAnswers(sourceJob, key) : Promise.resolve(false);
        }}
        onReferenceImageUpload={uploadItemReferenceImage}
        onProjectCommand={handleClientProjectCommand}
        onProjectFileUpload={uploadIntakeFileRecord}
      />
    );
  };

  const renderClientFfeIntake = () => {
    const completionDemoMode =
      import.meta.env.DEV && new window.URLSearchParams(window.location.search).get("ffe-completion-demo");
    const completionDemoReady = completionDemoMode === "ready";
    const completionDemoJob = completionDemoMode
      ? {
          id: "LOCAL-FFE-COMPLETION-DEMO",
          status: "needs_review",
          step: completionDemoReady ? "ai_intake_ready_for_approval" : "client_completion",
          review_status: completionDemoReady ? "pending" : "revision_requested",
          project_name: "The Portal Outdoor Amenity",
          destination: "London, United Kingdom",
          created_at: "2026-08-22T08:00:00.000Z",
          result_json: {
            project: {
              name: "The Portal Outdoor Amenity",
              client_name: "Jenkins Contract Interior Studio",
              destination: "London, United Kingdom",
              desired_delivery_date: completionDemoReady ? "2026-11-30" : ""
            },
            items: [
              {
                id: "sofa",
                item_type_cn: "户外沙发",
                item_type_en: "Outdoor Sofa",
                quantity: 4,
                quantity_text: "4",
                dimensions_text: "2000mm × 860mm × 730mm",
                material_en: "Hand-woven rattan frame; weather-resistant fabric cushions",
                usage_location: "Level 10 Terrace",
                image_url: "/set-furniture/sofa.jpg"
              },
              {
                id: "coffee-table",
                item_type_cn: "户外咖啡桌",
                item_type_en: "Outdoor Coffee Table",
                quantity: 3,
                quantity_text: "3",
                dimensions_text: "1520mm × 690mm × 340mm",
                material_en: "Hand-woven rattan base; glass top",
                usage_location: "Level 10 Terrace",
                image_url: "/set-furniture/side-table.jpg"
              },
              {
                id: "bench",
                item_type_cn: "户外长凳",
                item_type_en: "Outdoor Bench",
                quantity: 2,
                quantity_text: "2",
                dimensions_text: "1800mm × 665mm × 920mm",
                material_en: completionDemoReady ? "Solid timber and outdoor-rated fabric" : "To confirm",
                usage_location: "Level 10 Terrace",
                image_url: "/set-furniture/armchair.jpg"
              }
            ],
            questions: completionDemoReady
              ? []
              : [
                  "Please confirm the target delivery or installation date.",
                  "Please confirm the material and construction for Outdoor Bench."
                ],
            clarification_request: completionDemoReady
              ? { id: "CC-DEMO", status: "not_required", questions: [], items: [] }
              : {
                  id: "CC-DEMO",
                  status: "sent",
                  questions: [
                    "Please confirm the target delivery or installation date.",
                    "Please confirm the material and construction for Outdoor Bench."
                  ],
                  items: [
                    {
                      id: "CC-DEMO-Q01",
                      question: "Please confirm the target delivery or installation date.",
                      scope: "project",
                      item_id: "",
                      item_index: null
                    },
                    {
                      id: "CC-DEMO-Q02",
                      question: "Please confirm the material and construction for Outdoor Bench.",
                      scope: "item",
                      item_id: "bench",
                      item_index: 2
                    }
                  ]
                },
            clarification_workflow: {
              version: 2,
              status: completionDemoReady ? "ready_for_approval" : "client_completion",
              remaining_question_count: completionDemoReady ? 0 : 2,
              continue_client_clarification: !completionDemoReady,
              summary_en: completionDemoReady
                ? "Intake check complete. The structured project draft is ready for Cho approval."
                : "Intake check complete. Two client-owned details need confirmation."
            },
            summary_en: completionDemoReady
              ? "Intake check complete. The structured project draft is ready for Cho approval."
              : "Crafton extracted three furniture lines and found two details that need client confirmation."
          }
        }
      : null;
    const rawJob =
      completionDemoJob ||
      getOwnedClientProjectJobs().find((row) => row && String(row.id) === String(ffeAnalysisJobId));
    const extractedJob = rawJob ? normalizeReviewJob(rawJob) : null;
    const batchKey = extractedJob && answerBatchKey(extractedJob);

    return (
      <ClientFfeIntake
        lang={lang}
        user={user}
        file={intakeSelectedFile}
        fileName={intakeSelectedFileName}
        uploadStatus={intakeUploadStatus}
        uploadProgress={intakeUploadProgress}
        uploaded={Boolean(intakeUploadedFileId)}
        warning={liveIntakeWarning}
        uploading={intakeFileUploading}
        analyzing={isIntakeUploading}
        confirming={ffeConfirmationSaving}
        rawJob={rawJob}
        extractedJob={extractedJob}
        answers={(batchKey && clientAnswerDrafts[batchKey]) || extractedJob?.clientAnswers || {}}
        answerState={(batchKey && clientAnswerSubmitState[batchKey]) || {}}
        projectName={intakeProjectName}
        delivery={rawJob?.result_json?.customer_delivery}
        notes={intakeAdditionalNotes}
        fileInputRef={intakeFileInputRef}
        onFileSelect={(e) => handleIntakeFileSelect(e, { selectOnly: true })}
        onUpload={(delivery) => {
          if (!readCustomerDelivery(delivery)) return;
          return intakeUploadedFileId
            ? handleFfeScheduleAnalysis({ delivery })
            : handleIntakeFileSelect({ target: { files: [intakeSelectedFile] } }, { delivery });
        }}
        onProjectNameChange={setIntakeProjectName}
        onNotesChange={setIntakeAdditionalNotes}
        onAnalyze={() =>
          handleFfeScheduleAnalysis({
            intakeFileId: rawJob?.intake_file_id || intakeUploadedFileId,
            delivery: rawJob?.result_json?.customer_delivery
          })
        }
        onAnswerChange={(index, value, saved) => batchKey && updateClientAnswerDraft(batchKey, index, value, saved)}
        onAnswerInput={() =>
          setClientAnswerSubmitState((prev) =>
            prev[batchKey]?.status === "error" ? { ...prev, [batchKey]: {} } : prev
          )
        }
        onSubmitAnswers={() => rawJob && handleSubmitClientAnswers(rawJob, batchKey)}
        onOpenProject={handleConfirmFfeExtraction}
        onBack={() => {
          setClientPortalTab("Tracker");
          window.scrollTo({ top: 0, behavior: "smooth" });
        }}
        concierge={renderAiConciergePanel({ embedded: true, hideHandoff: true })}
      />
    );
  };

  const getAdminStageLabel = (stage) => {
    const copy = adminStageCopy[stage.id];
    if (!copy) return lang === "Cn" ? stage.nameCn : stage.nameEn;
    return lang === "Cn" ? copy.cn : copy.en;
  };

  const renderAdminStatusPill = (status) => {
    if (
      ["passed", "ready", "selected", "sent", "recommended", "recalculated", "archived", "planned"].includes(status)
    ) {
      return <span className="admin-card-status status-green">{adminText(status.replaceAll("_", " "), lang)}</span>;
    }
    if (["blocked", "gate"].includes(status)) {
      return <span className="admin-card-status status-red">{adminText(status.replaceAll("_", " "), lang)}</span>;
    }
    if (
      [
        "needs_cho_review",
        "watch",
        "human_gate",
        "pending",
        "reviewing",
        "tracking",
        "in_production",
        "quoted"
      ].includes(status)
    ) {
      return <span className="admin-card-status status-orange">{adminText(status.replaceAll("_", " "), lang)}</span>;
    }
    return <span className="admin-card-status">{adminText(status.replaceAll("_", " "), lang)}</span>;
  };

  const formatAdminDate = (value) => {
    if (!value) return "-";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return date.toISOString().slice(0, 10);
  };

  const formatAdminMoney = (value, currency = "USD") => {
    const number = Number(value || 0);
    if (!number) return "-";
    return new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: 0 }).format(number);
  };

  const renderAdminEmptyState = (title, detail) => (
    <div className="admin-empty-state">
      <strong>{adminText(title, lang)}</strong>
      {detail && <span>{adminText(detail, lang)}</span>}
    </div>
  );

  const renderAdminAccessNotice = () => {
    const notices = {
      checking: {
        titleCn: "正在验证管理员会话",
        titleEn: "Verifying administrator session",
        detailCn: "正在从当前浏览器恢复 Supabase 登录状态，请稍候。",
        detailEn: "Restoring the Supabase session stored in this browser."
      },
      loading: {
        titleCn: "正在读取客户订单",
        titleEn: "Loading customer orders",
        detailCn: "管理员身份已验证，正在读取 Supabase 实时数据。",
        detailEn: "Administrator access is verified and live Supabase data is loading."
      },
      unauthenticated: {
        titleCn: "当前浏览器尚未登录 Supabase 管理员账号",
        titleEn: "This browser is not signed in to the Supabase administrator account",
        detailCn: "不同浏览器不会共享登录会话。请使用 cho@crafton.com 和管理员密码登录。",
        detailEn: "Browser sessions are not shared. Sign in with the Cho administrator account to continue."
      },
      forbidden: {
        titleCn: "当前账号没有管理员权限",
        titleEn: "This account does not have administrator access",
        detailCn: "请退出当前客户账号，并使用 @crafton.com 管理员账号重新登录。",
        detailEn: "Sign out of the client account and sign in with an @crafton.com administrator account."
      },
      error: {
        titleCn: "客户订单读取失败",
        titleEn: "Customer orders could not be loaded",
        detailCn: "管理员会话存在，但 Supabase 查询失败。请重新登录后再试。",
        detailEn: "An administrator session exists, but the Supabase query failed. Sign in again and retry."
      }
    };
    const notice = notices[adminAccessStatus] || notices.checking;
    const canSignIn = ["unauthenticated", "forbidden", "error"].includes(adminAccessStatus);

    return (
      <div className="admin-empty-state">
        <strong>{lang === "Cn" ? notice.titleCn : notice.titleEn}</strong>
        <span>{lang === "Cn" ? notice.detailCn : notice.detailEn}</span>
        {canSignIn && (
          <button
            type="button"
            className="btn-premium"
            onClick={() => {
              setSignupEmail("cho@crafton.com");
              setAuthMode("login");
              setAuthError("");
              setShowAuthGate(true);
            }}
          >
            {lang === "Cn" ? "登录 Cho 管理员账号" : "Sign in as Cho administrator"}
          </button>
        )}
      </div>
    );
  };

  const getAdminTableMissingText = (tableName) =>
    adminDataStatus.failedTables?.includes(tableName)
      ? lang === "Cn"
        ? "資料未能載入，請重新檢查連線及存取權限。"
        : "Data could not be loaded. Check your connection and access."
      : adminDataStatus.missingTables.includes(tableName)
        ? `${tableName} 表尚未创建，请先运行 Supabase migration。`
        : `${tableName} 表暂时没有当前项目记录。`;

  const getWorkflowEventsForStage = (stageId) =>
    adminWorkflowEvents.filter((event) => String(event.stage_id || event.stage || "").toUpperCase() === stageId);

  const getApprovalsForStage = (stageId) =>
    adminApprovals.filter((approval) => String(approval.stage_id || approval.stage || "").toUpperCase() === stageId);

  const getShipmentDocumentsByStage = (stageId) =>
    adminShipmentDocuments.filter(
      (document) => String(document.stage_id || document.stage || "").toUpperCase() === stageId
    );

  const renderAdminMetric = (label, value, tone = "") => (
    <div className={`admin-metric-card ${tone}`}>
      <span>{adminText(label, lang)}</span>
      <strong>{value}</strong>
    </div>
  );

  const renderAdminChecklist = (items) => (
    <div className="admin-checklist">
      {items.map((item) => (
        <div key={item.label} className={`admin-check-row ${item.state || "done"}`}>
          <span>{item.state === "blocked" ? "!" : item.state === "pending" ? "..." : "✓"}</span>
          <div>
            <strong>{adminText(item.label, lang)}</strong>
            {item.detail && <small>{adminText(item.detail, lang)}</small>}
          </div>
        </div>
      ))}
    </div>
  );

  const renderAdminMiniTable = (headers, rows) => (
    <div className="admin-table-wrap">
      <table className="admin-mini-table">
        <thead>
          <tr>
            {headers.map((header) => (
              <th key={header}>{adminText(header, lang)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={rowIndex}>
              {row.map((cell, cellIndex) => (
                <td key={`${rowIndex}-${cellIndex}`}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  const renderAdminStagePanel = ({ stageId, title, status, subtitle, children, className = "", actions = null }) => (
    <section className={`admin-stage-panel ${className}`}>
      <div className="admin-panel-topline">
        <div>
          <div className="admin-panel-kicker">{stageId}</div>
          <h4>{adminText(title, lang)}</h4>
          {subtitle && <p>{adminText(subtitle, lang)}</p>}
        </div>
        {renderAdminStatusPill(status)}
      </div>
      <div className="admin-panel-content">{children}</div>
      {actions && <div className="admin-panel-actions">{actions}</div>}
    </section>
  );

  const getAdminWorkspaceJobs = () => {
    if (intakeReviewJobs.length > 0) return intakeReviewJobs;
    if (dbConnected) return [];
    const localJobs = getLocalReviewJobs();
    if (localJobs.length > 0) return localJobs;
    if (clientProjectJobs.length > 0) return clientProjectJobs;
    return buildClientDashboardDemoJobs();
  };

  const getAdminDraftContext = () => {
    const jobs = getAdminWorkspaceJobs();
    const selectedJob = jobs.find((job) => job.id === selectedReviewJobId) || jobs[0];
    const projectGroups = buildProjectGroupsFromJobs(jobs);
    const selectedProject =
      projectGroups.find((project) => project.jobs.some((job) => job.id === selectedJob?.id)) ||
      projectGroups[0] ||
      null;
    const selectedNormalized = selectedJob ? normalizeReviewJob(selectedJob) : null;
    const mergedDraft = mergeNormalizedProjectJobs(selectedProject?.jobs || [], selectedJob?.id, selectedProject?.key);
    const selectedProjectJobIds = selectedProject?.jobs.map((job) => job.id) || [];
    const isSameDraftProject =
      reviewDraft &&
      ((reviewDraft.projectKey && reviewDraft.projectKey === selectedProject?.key) ||
        (selectedProjectJobIds.length > 0 &&
          selectedProjectJobIds.every((jobId) => (reviewDraft.jobIds || [reviewDraft.id]).includes(jobId))));
    const draft = isSameDraftProject ? reviewDraft : mergedDraft || reviewDraft || selectedNormalized;
    const projectJobIds = new Set(selectedProjectJobIds);
    const projectJobs = jobs.filter((job) => projectJobIds.has(job.id));
    const bomItems = draft ? draft.items || [] : dbConnected ? [] : order.items;
    return { jobs, selectedJob, selectedNormalized, selectedProject, projectJobs, draft, bomItems };
  };

  const renderIntakeFlowWorkspace = (context = getAdminDraftContext()) => {
    const { jobs, selectedJob, selectedProject, projectJobs, draft, bomItems } = context;
    const label = (cn, en) => (lang === "Cn" ? cn : en);
    const expectedTiming =
      customerDeliveryLabel(draft?.customerDelivery, lang === "Cn") ||
      draft?.desiredDeliveryDate ||
      draft?.deliveryWindow;
    const clientGroups = buildClientGroupsFromJobs(jobs);
    const hasActiveIntake = Boolean(draft) || (!dbConnected && Boolean(order.orderId));
    const hasVerifiedAdminAccess = !dbConnected || (supabaseAuthReady && adminAccessStatus === "ready");
    const sourceFile = selectedJob ? getIntakeFileFromJob(selectedJob) : null;
    const isSetFurnitureIntake = draft?.sourceMode === "set_furniture";
    const cataloguePreviewItem = isSetFurnitureIntake ? bomItems.find((item) => item.imageUrl || item.image_url) : null;
    const cataloguePreviewUrl = cataloguePreviewItem?.imageUrl || cataloguePreviewItem?.image_url || "";
    const orderPreviewUrl = adminIntakePreview.url || trackerPreviewUrl || cataloguePreviewUrl;
    const projectFiles = new Map();
    const addSourceFile = (file) => {
      if (!file) return;
      const id = file.id || file.storage_path || file.original_name;
      projectFiles.set(id, {
        id,
        file,
        name: file.original_name || "Uploaded source file",
        type: file.mime_type || "file",
        size: file.file_size ? `${Math.round(Number(file.file_size) / 1024)} KB` : "Saved in Supabase"
      });
    };
    addSourceFile(sourceFile);
    for (const job of projectJobs) {
      addSourceFile(getIntakeFileFromJob(job));
    }
    const uploadedAssets = [...projectFiles.values()];
    if (draft?.fileName && !uploadedAssets.some((asset) => asset.name === draft.fileName)) {
      uploadedAssets.push({
        id: draft.fileName,
        name: draft.fileName,
        type: "client reference",
        size: "Attached to intake"
      });
    }
    const downloadClient = dbConnected && hasVerifiedAdminAccess ? getSupabaseBrowserClient() : null;
    const hasUploadedEvidence = uploadedAssets.length > 0 || Boolean(orderPreviewUrl);
    const catalogueAssets = isSetFurnitureIntake
      ? bomItems.map((item, index) => ({
          id: `catalogue-${item.id || index}`,
          name: [item.id, item.typeEn || item.typeCn].filter(Boolean).join(" · "),
          type: "Set Furniture catalogue",
          size: "Product image and specifications linked"
        }))
      : [];
    const referenceAssets = [...uploadedAssets, ...catalogueAssets];
    const hasSpecificationEvidence = hasUploadedEvidence || catalogueAssets.length > 0;
    const heldReviewJobs = [
      ...new Map(
        projectJobs
          .flatMap((job) => [job, ...(job.pending_source_imports || [])])
          .filter((job) => job.result_json?.spreadsheet_row_review?.held?.some((row) => !row.decision))
          .map((job) => [job.id, job])
      ).values()
    ];
    const heldReviewTarget = heldReviewJobs.find((job) => job.id === selectedJob?.id) || heldReviewJobs[0];
    const openReviewDestination = (section, sourceJobId = heldReviewTarget?.id) => {
      if (section === "clarification") {
        openReplyReview();
        return;
      }
      setReplyReviewJobId(null);
      setIntakeDisclosure(section === "rows" ? "source" : section);
      window.requestAnimationFrame(() => {
        const target = document.getElementById(
          section === "rows" ? `intake-row-review-${sourceJobId}` : `intake-review-${section}`
        );
        if (!target) return;
        if (section === "rows") target.parentElement.open = true;
        target.focus({ preventScroll: true });
        target.scrollIntoView({ block: "center" });
      });
    };
    function openReplyReview(event, itemRecord, sourceJob) {
      const source =
        sourceJob ||
        (itemRecord
          ? questionSources.find((s) => itemRecord.item.sourceJobIds?.includes(s.job.id)) || mainQuestionSource
          : mainQuestionSource);
      if (!source) return;
      replyReviewTriggerRef.current =
        (!itemRecord && event?.currentTarget) || document.getElementById("intake-review-trigger");
      setQuestionItem(itemRecord?.item?.id || "");
      setIntakeDetailKey("");
      setReplyReviewJobId(source.job.id);
    }

    const bomRows = bomItems.map((item) => [
      item.typeEn || item.typeCn || item.item_type_en || item.item_type_cn || "-",
      item.qtyDisplay || item.qty || item.quantity || "-",
      item.dimensionsText ||
        item.dimensions_text ||
        formatDimensionPayload(item.dimensions || {}) ||
        draft?.dimensions ||
        "-",
      item.materialEn || item.materialCn || item.material_en || item.material_cn || "To confirm",
      [item.style, item.finish, item.color, item.fabricCode || item.fabric_code, item.hardware]
        .filter(Boolean)
        .join(" / ") || "Finish pending",
      item.unitPrice || item.unit_price ? formatAdminMoney(item.unitPrice || item.unit_price) : "Target pending",
      item.notesEn || item.notesCn || item.note || item.notes_en || item.notes_cn || "-"
    ]);

    const requirementRows = bomItems.map((item) => [
      item.typeEn || item.typeCn || item.item_type_en || item.item_type_cn || "Submitted item",
      item.qtyDisplay || item.qty || item.quantity || "Pending",
      item.dimensionsText || item.dimensions_text || formatDimensionPayload(item.dimensions || {}) || "Pending",
      item.materialEn || item.materialCn || item.material_en || item.material_cn || "To confirm",
      [item.usageLocation, item.fireStandard || draft?.fireStandard].filter(Boolean).join(" / ") || "Usage pending",
      item.note || item.notesEn || item.notesCn || item.notes_en || item.notes_cn || "-"
    ]);

    const approvalRows = getApprovalsForStage("S04")
      .filter(
        (approval) =>
          (draft?.projectId && approval.project_id === draft.projectId) ||
          projectJobs.some(
            (job) => job.id === approval.payload?.intake_job_id || approval.payload?.intake_job_ids?.includes(job.id)
          )
      )
      .map((approval) => [
        approval.approval_type || approval.id,
        approval.status || "pending",
        approval.reviewer_name || approval.actor || approval.created_by || "-",
        formatAdminDate(approval.reviewed_at || approval.created_at)
      ]);

    const destination = knownDeliveryLocation(
      draft?.destination,
      draft?.deliveryAddress,
      !draft && order.projectLocation
    );
    const currentDestination = destination || label("待确认", "Destination pending");
    const derivedMissingQuestions = isSetFurnitureIntake
      ? [
          bomItems.length ? null : "Furniture item, quantity, or material rows are missing.",
          bomItems.length && bomItems.every((item) => item.dimensionsText || item.dimensions_text)
            ? null
            : "Furniture dimensions are missing.",
          bomItems.length &&
          bomItems.every(
            (item) =>
              item.materialEn || item.materialCn || item.material_en || item.material_cn || item.finish || item.color
          )
            ? null
            : "Furniture item, quantity, or material rows are missing."
        ].filter(Boolean)
      : [
          draft?.clientName || order.clientName ? null : "Customer name is missing.",
          destination ? null : "Delivery destination is missing.",
          bomItems.length ? null : "Furniture item, quantity, or material rows are missing.",
          draft?.desiredDeliveryDate ||
          draft?.deliveryWindow ||
          projectJobs.some((j) => j.result_json?.customer_delivery)
            ? null
            : "Desired delivery date is missing.",
          draft?.dimensions || bomItems.some((item) => item.dimensionsText)
            ? null
            : "Furniture dimensions are missing.",
          hasUploadedEvidence ? null : "Furniture drawing, photo, or source file is missing."
        ].filter(Boolean);
    const confirmedProjectQuestions = new Set(
      projectJobs.flatMap((job) =>
        (job.result_json?.clarification_answer_reviews || [])
          .filter((review) => review.decision === "confirmed" && !review.item_id && review.scope !== "item")
          .map((review) => review.question)
      )
    );
    const rawMissingQuestions = Array.from(
      new Set([
        ...(isSetFurnitureIntake ? [] : draft?.questions || []),
        ...derivedMissingQuestions.filter((q) => !confirmedProjectQuestions.has(q))
      ])
    ).filter(isClientFacingClarification);
    const origins = new Map(
      projectJobs.map((job) => [
        job,
        new Set(normalizeClarificationQuestions(job.result_json?.questions, job.result_json?.open_questions))
      ])
    );
    const recorded = new Set([...origins.values()].flatMap((q) => [...q]));
    const remaining = new Set();
    for (const job of projectJobs.length ? projectJobs : [selectedJob || {}]) {
      const questions = rawMissingQuestions.filter(
        (q) => origins.get(job)?.has(q) || (!recorded.has(q) && (!selectedJob || selectedJob.id === job.id))
      );
      for (const row of screenClientQuestions(job, questions, projectJobs).eligible) remaining.add(row.question);
    }
    const missingQuestions = [...remaining];
    const hasMissingInfo = missingQuestions.length > 0;
    const isIntakeApproved = ["approved", "rfq_ready"].includes(draft?.reviewStatus);
    const liveRfqPackage = adminRfqBatches.find(
      (batch) =>
        (draft?.projectId && batch.project_id === draft.projectId) ||
        (draft?.jobIds || []).includes(batch.intake_job_id) ||
        batch.intake_job_id === selectedJob?.id
    );

    const completenessItems = [
      {
        label: "Customer and project",
        value: draft?.clientName || order.clientName,
        state: draft?.clientName || order.clientName ? "done" : "pending"
      },
      {
        label: "Delivery destination",
        value: destination,
        state: destination ? "done" : "pending"
      },
      {
        label: "Target delivery date",
        value: expectedTiming,
        state: expectedTiming ? "done" : "pending"
      },
      {
        label: "Furniture items and quantity",
        value: draft?.quantityText || `${bomItems.length} item rows`,
        state: bomItems.length ? "done" : "pending"
      },
      {
        label: "Dimensions and material",
        value:
          [draft?.dimensions, bomItems[0]?.materialEn || bomItems[0]?.materialCn || ""].filter(Boolean).join(" / ") ||
          "",
        state: draft?.dimensions && (bomItems[0]?.materialEn || bomItems[0]?.materialCn) ? "done" : "pending"
      },
      {
        label: "Drawings / photos / files",
        value: isSetFurnitureIntake
          ? `${catalogueAssets.length} catalogue product${catalogueAssets.length === 1 ? "" : "s"} linked`
          : hasUploadedEvidence
            ? `${uploadedAssets.length || 1} uploaded`
            : "No upload found",
        state: hasSpecificationEvidence ? "done" : "pending"
      },
      ...(String(sourceFile?.mime_type || "").startsWith("image/")
        ? [
            {
              label: "Image understanding",
              value:
                draft?.visualAnalysis?.image_summary_en ||
                (draft?.visualAnalysis?.status === "completed"
                  ? "Visual evidence extracted"
                  : "Manual image review required"),
              state: draft?.visualAnalysis?.status === "completed" ? "done" : "pending"
            }
          ]
        : []),
      {
        label: "Open clarification questions",
        value: hasMissingInfo ? `${missingQuestions.length} missing` : "No missing fields",
        state: hasMissingInfo ? "pending" : "done"
      }
    ];

    const handleGenerateBomDraft = async () => {
      if (bomSavingRef.current) return;
      if (!bomRows.length) {
        const message = "BOM/spec draft cannot be generated yet because no order item rows were parsed.";
        setIntakeBomDraftMessage(message);
        setPrequoteNotice(message);
        return;
      }

      if (hasMissingInfo) {
        const message = `BOM/spec draft is blocked: ${missingQuestions.join(" / ")}`;
        setIntakeBomDraftMessage(message);
        setPrequoteNotice(message);
        return;
      }

      bomSavingRef.current = true;
      setIntakeBomDraftSaving(true);
      setIntakeBomDraftMessage("Linking all project orders and saving the BOM to Supabase...");
      try {
        const projectId = await ensureIntakeProject(selectedJob, draft, 3, projectJobs);
        const ownerId = selectedJob?.user_id || selectedJob?.requested_by || projectJobs[0]?.user_id || null;
        await syncProjectBomSpecifications(projectId, { ...draft, projectId }, ownerId);
        setReviewDraft((previous) => (previous ? { ...previous, projectId } : previous));
        if (projectId) setVerifiedBom({ projectId, signature: bomSignature(draft.items.map(intakeBomSpec)) });
        setIntakeBomDraftGenerated(true);
        const message = `BOM and bilingual specification draft generated from ${draft?.orderCount || projectJobs.length || 1} project order${(draft?.orderCount || projectJobs.length || 1) === 1 ? "" : "s"} and ${bomRows.length} furniture item${bomRows.length === 1 ? "" : "s"}. Review S03 before approval.`;
        setIntakeBomDraftMessage(message);
        setPrequoteNotice(message);
      } catch (err) {
        console.error("Generate project BOM draft failed:", err);
        const message = `BOM/spec draft could not be saved: ${err.message || err}`;
        setIntakeBomDraftGenerated(false);
        setIntakeBomDraftMessage(message);
        setPrequoteNotice(message);
      } finally {
        bomSavingRef.current = false;
        setIntakeBomDraftSaving(false);
      }
    };

    const normalizeIntakeQuestion = (value) =>
      String(value || "")
        .toLocaleLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, " ")
        .trim();
    const questionStopWords = new Set([
      "the",
      "a",
      "an",
      "and",
      "or",
      "for",
      "of",
      "to",
      "please",
      "confirm",
      "clarify",
      "item",
      "items",
      "furniture"
    ]);
    const getQuestionMatchScore = (question, item) => {
      if (mentionsCustomerRef(question, customerItemRef(item))) return 200;
      const normalizedQuestion = normalizeIntakeQuestion(question);
      const itemNames = [
        item.typeEn,
        item.typeCn,
        item.item_type_en,
        item.item_type_cn,
        item.id,
        item.sku,
        item.skuCode
      ]
        .map(normalizeIntakeQuestion)
        .filter(Boolean);

      if (itemNames.some((name) => name.length > 1 && normalizedQuestion.includes(name))) return 100;

      return itemNames.reduce((bestScore, name) => {
        const nameTokens = name.split(" ").filter((token) => token.length > 1 && !questionStopWords.has(token));
        const questionTokens = new Set(
          normalizedQuestion.split(" ").filter((token) => token.length > 1 && !questionStopWords.has(token))
        );
        const sharedTokens = nameTokens.filter((token) => questionTokens.has(token));
        const minimumSharedTokens = nameTokens.length === 1 ? 1 : 2;
        if (sharedTokens.length < minimumSharedTokens) return bestScore;
        return Math.max(bestScore, sharedTokens.length / nameTokens.length);
      }, 0);
    };
    const parseIntakeQuantity = (item) => {
      const directQuantity = Number(item.qty || item.quantity || 0);
      if (directQuantity) return directQuantity;
      const quantityMatch = String(item.qtyDisplay || "").match(/\d+(?:\.\d+)?/);
      return quantityMatch ? Number(quantityMatch[0]) : 0;
    };
    const intakeItemRecords = bomItems.map((item, index) => {
      const drawing = item.technicalDrawing || normalizeTechnicalDrawing(item);
      const drawingUrl = isManufacturingDrawing(drawing)
        ? drawing.formalUrl || drawing.url
        : drawing.draftUrl || drawing.url;
      const model = customerItemRef(item);
      const key = JSON.stringify([item.id || item.sku || item.skuCode || index, model]);
      return { item, index, key, model, drawing, drawingUrl };
    });
    const drawingStatusLabel = (drawing) => {
      if (drawing.specificationReviewRequired)
        return label("规格已变更，请复核供应商图纸", "Specification changed · review supplier drawing");
      if (isManufacturingDrawing(drawing)) return label("供应商图纸 · 已批准", "Supplier drawing · approved");
      switch (drawing.status) {
        case "queued":
          return drawing.regenerationReason === "dimensions_changed"
            ? label("尺寸已更新 · 三视图待生成", "Dimensions updated · three-view queued")
            : label("三视图待生成", "Three-view queued");
        case "generating":
          return label("Gemini 正在生成三视图", "Gemini is generating the three-view");
        case "waiting_for_quota":
          return label("等待 Gemini 配额恢复后重试", "Waiting for Gemini quota to retry");
        case "generation_failed":
          return label("三视图生成失败，请检查参考图", "Three-view generation failed · check the reference image");
        default:
          return isAiConceptDrawing(drawing)
            ? label(`概念三视图 · ${drawing.currentRevision}`, `Concept three-view · ${drawing.currentRevision}`)
            : label("图纸待生成", "Drawing pending");
      }
    };
    const itemQuestionMap = new Map(intakeItemRecords.map((record) => [record.key, []]));

    missingQuestions.forEach((question, questionIndex) => {
      const scoredMatches = intakeItemRecords
        .map((record) => ({ record, score: getQuestionMatchScore(question, record.item) }))
        .filter(({ score }) => score > 0)
        .sort((left, right) => right.score - left.score);
      const uniqueMatch =
        scoredMatches.length > 0 && (scoredMatches.length === 1 || scoredMatches[0].score > scoredMatches[1].score)
          ? scoredMatches[0].record
          : null;
      const entry = { question, questionIndex };

      if (uniqueMatch) itemQuestionMap.set(uniqueMatch.key, [...(itemQuestionMap.get(uniqueMatch.key) || []), entry]);
    });

    const enrichedIntakeItems = intakeItemRecords.map((record) => {
      const questions = [...(itemQuestionMap.get(record.key) || [])];
      const itemName =
        record.item.typeEn ||
        record.item.typeCn ||
        record.item.item_type_en ||
        record.item.item_type_cn ||
        `Furniture item ${record.index + 1}`;
      const itemDimensions =
        record.item.dimensionsText ||
        record.item.dimensions_text ||
        formatDimensionPayload(record.item.dimensions || {});
      const itemMaterial =
        record.item.materialEn || record.item.materialCn || record.item.material_en || record.item.material_cn || "";
      const dimensionsNeedConfirmation =
        !itemDimensions || /^(to confirm|pending|tbc|待确认|待確認)$/i.test(itemDimensions.trim());
      const materialNeedsConfirmation =
        !itemMaterial || /^(to confirm|pending|tbc|待确认|待確認)$/i.test(itemMaterial.trim());

      if (dimensionsNeedConfirmation && !questions.some(({ question }) => /dimension|尺寸/i.test(question))) {
        questions.push({
          question: `Please confirm the finished dimensions for ${itemName}.`,
          questionIndex: `derived-dimensions-${record.index}`
        });
      }
      if (materialNeedsConfirmation && !questions.some(({ question }) => /material|材质|材質/i.test(question))) {
        questions.push({
          question: `Please confirm the material and construction specification for ${itemName}.`,
          questionIndex: `derived-material-${record.index}`
        });
      }
      return {
        ...record,
        questions,
        actionCount: questions.length
      };
    });
    const filteredIntakeItems = enrichedIntakeItems.filter((record) => {
      if (intakeItemFilter === "action") return record.actionCount > 0;
      if (intakeItemFilter === "ready") return record.actionCount === 0;
      return true;
    });
    const readyItemCount = enrichedIntakeItems.filter((record) => record.actionCount === 0).length;
    const totalPieces = bomItems.reduce((total, item) => total + parseIntakeQuantity(item), 0);
    const selectedIntakeItem = enrichedIntakeItems.find((record) => record.key === intakeDetailKey) || null;
    const currentProjectName =
      draft?.projectName || (!dbConnected ? order.orderId : "") || (lang === "Cn" ? "当前客户项目" : "Client project");
    const currentClientName = draft?.clientName || order.clientName || "Client pending";
    const displayItemField = (cn, en, fallback) => {
      const values = lang === "Cn" ? [cn, en] : [en, cn];
      return (
        values.find(
          (value) =>
            value &&
            !isPendingIntakeValue(value) &&
            value !== "Customer bespoke item" &&
            value !== "Submitted Bespoke Item"
        ) || fallback
      );
    };
    const itemDisplayName = (item, index) => intakeFurnitureName(item, index, lang);
    const itemDisplayMaterial = (item) =>
      displayItemField(item.materialCn || item.material_cn, item.materialEn || item.material_en, "Material to confirm");
    const questionSources = projectJobs.map((job) => {
      const orderDraft = normalizeReviewJob(job);
      const projectGaps =
        job.id === selectedJob?.id ? derivedMissingQuestions.filter((q) => missingQuestions.includes(q)) : [];
      const candidates = (
        projectJobs.length === 1 ? missingQuestions : [...new Set([...orderDraft.questions, ...projectGaps])]
      ).map((question) => ({
        question,
        required: true
      }));
      for (const record of enrichedIntakeItems) {
        if (projectJobs.length > 1 && !record.item.sourceJobIds?.includes(job.id)) continue;
        const index = orderDraft.items.findIndex(
          (item) => item.id === record.item.id && item.customerModel === record.model
        );
        if (index < 0) continue;
        for (const { question, questionIndex } of record.questions) {
          if (
            projectJobs.length > 1 &&
            !orderDraft.questions.includes(question) &&
            !String(questionIndex).startsWith("derived-")
          )
            continue;
          candidates.push({
            question,
            scope: "item",
            item_id: record.item.id,
            item_index: index,
            required: !String(questionIndex).startsWith("derived-")
          });
        }
      }
      for (const question of normalizeClarificationQuestions(
        job.result_json?.review_routing?.proposed_client_questions
      )) {
        if (!candidates.some((c) => c.question === question)) candidates.push({ question });
      }
      return {
        job,
        items: orderDraft.items,
        file: getIntakeFileFromJob(job),
        candidates,
        view: buildOrderQuestions(job, candidates, projectJobs)
      };
    });
    const mainQuestionSource =
      questionSources.find((s) => s.view.stage === "review" && pendingRequirements(s.job.result_json).length) ||
      questionSources.find((s) => s.view.stage === "review") ||
      questionSources.find((s) => s.view.stage === "ask") ||
      questionSources.find((s) => s.view.stage === "waiting" || s.view.stage === "processing") ||
      questionSources.find((s) => s.view.stage === "internal") ||
      questionSources[0];
    const activeQuestionSource = questionSources.find((s) => s.job.id === replyReviewJobId);
    const saveQuestionAction = async (job, action) => {
      const source = questionSources.find((s) => s.job.id === job.id);
      if (!source) throw new Error("stale");
      const makeUpdate = (raw, peers = projectJobs) =>
        action.type === "decide_requirement" || action.type === "flag_requirement"
          ? reviewSpecialRequirement(raw, action, user?.id || user?.name || "Cho", new Date().toISOString())
          : action.type === "send"
            ? prepareQuestionRequest(
                raw,
                source.candidates,
                action.rows,
                buildClarificationRequest({ questions: action.rows.map((r) => r.question) }),
                { sourceChecked: action.sourceChecked, projectJobs: peers }
              )
            : reviewOrderAnswer(
                raw,
                action.row,
                action.type,
                user?.id || user?.name || "Cho",
                new Date().toISOString(),
                source.candidates
              );
      if (!dbConnected) {
        const patch = makeUpdate(job);
        setIntakeReviewJobs((prev) =>
          (prev.length ? prev : jobs).map((row) => (row.id === job.id ? { ...row, ...patch } : row))
        );
        updateLocalReviewJob(job.id, patch);
        return;
      }
      const { client } = await getPortalSupabaseContext({ requireAuth: true });
      // Write against the source row, never the merged project or the signed preview projection.
      const current = await client
        .from("intake_jobs")
        .select("id,project_id,intake_file_id,destination,updated_at,review_status,client_answers,result_json")
        .eq("id", job.id)
        .single();
      if (current.error) throw current.error;
      if (current.data.updated_at !== job.updated_at) {
        await loadPrequoteWorkspace({ background: true });
        throw new Error("stale");
      }
      let peers = [];
      if (action.type === "send" && current.data.project_id) {
        const siblings = await client
          .from("intake_jobs")
          .select("id,project_id,review_status,destination,client_answers,result_json")
          .eq("project_id", current.data.project_id)
          .neq("id", job.id);
        if (siblings.error) throw siblings.error;
        peers = siblings.data;
      }
      const patch = makeUpdate(current.data, peers);
      const saved = await client
        .from("intake_jobs")
        .update(patch)
        .eq("id", job.id)
        .eq("updated_at", current.data.updated_at)
        .select("updated_at")
        .maybeSingle();
      if (saved.error) throw saved.error;
      if (!saved.data) {
        await loadPrequoteWorkspace({ background: true });
        throw new Error("stale");
      }
      updateLocalReviewJob(job.id, {
        ...patch,
        updated_at: saved.data.updated_at,
        result_json: { ...patch.result_json, items: job.result_json?.items || patch.result_json.items }
      });
    };
    const bomReady =
      intakeBomDraftGenerated ||
      Boolean(expectedBom && verifiedBom?.projectId === draft?.projectId && verifiedBom?.signature === expectedBom);
    const intakeStages = [
      { code: "S01", label: "Order brief", detail: "Source received" },
      {
        code: "S02",
        label: "Gap review",
        detail: hasMissingInfo
          ? `${missingQuestions.length} clarification${missingQuestions.length === 1 ? "" : "s"}`
          : "Review complete"
      },
      {
        code: "S03",
        label: "BOM & concept views",
        detail: bomReady || isIntakeApproved ? "Draft generated" : "Ready after review"
      },
      {
        code: "S04",
        label: lang === "Cn" ? "审批" : "Approval",
        detail: isIntakeApproved ? "Approved by Cho" : "Awaiting approval"
      },
      { code: "S05", label: "RFQ", detail: liveRfqPackage ? "Package ready" : "Not started" }
    ];
    const changesProjectId = draft?.projectId || selectedJob?.project_id;
    const failedPdf = dbConnected && projectJobs.find(canRetryPdf);
    const retryingPdf =
      dbConnected &&
      projectJobs.find(
        (job) => job.result_json?.processing?.retry_requested_at && ["queued", "processing"].includes(job.status)
      );
    const retryPdf = async () => {
      if (!failedPdf || pdfRetrySaving) return;
      setPdfRetrySaving(true);
      setIntakeBomDraftMessage("");
      try {
        await callProjectSupport({
          action: "retry_pdf_intake",
          jobId: failedPdf.id,
          projectId: failedPdf.project_id,
          fileId: failedPdf.intake_file_id,
          updatedAt: failedPdf.updated_at
        });
        setPrequoteNotice(
          label(
            "已提交原件，识别完成后请核对型号和数量。",
            "Original queued. Check references and quantities when processing finishes."
          )
        );
      } catch {
        setPrequoteNotice(
          label("未能确认重试，请刷新查看任务状态。", "Retry could not be confirmed. Refresh to check the job.")
        );
      } finally {
        setPdfRetrySaving(false);
        await loadPrequoteWorkspace({ background: true });
      }
    };
    const step = retryingPdf
      ? "pdfBusy"
      : failedPdf
        ? "pdfRetry"
        : intakeNextStep({
            changes: dbConnected && changesProjectId && selectedProject?.openChangeRequests,
            held: heldReviewJobs.length,
            questionStage: mainQuestionSource?.view.stage,
            approved: isIntakeApproved,
            rfqReady: Boolean(
              liveRfqPackage || (!dbConnected && draft?.reviewStatus === "rfq_ready" && draft.rfqDraft)
            ),
            hasItems: bomRows.length > 0,
            checkEmptySource: hasSpecificationEvidence && !draft?.questions?.length,
            missing: hasMissingInfo && Boolean(mainQuestionSource),
            bomReady
          });
    const questionStep = ["ask", "review", "waiting", "processing"].includes(step);
    const intakeProgressIndex = ["source", "pdfRetry", "pdfBusy"].includes(step)
      ? 0
      : ["rfq", "sourcing"].includes(step)
        ? 4
        : step === "approval"
          ? 3
          : ["bom", "checkBom"].includes(step)
            ? 2
            : 1;
    const reviewCount = mainQuestionSource?.view.entries.filter((q) => q.state === "answered").length || 0;
    const specialCount = pendingRequirements(mainQuestionSource?.job.result_json).length;
    const heldCount = heldReviewJobs.reduce(
      (n, job) => n + job.result_json.spreadsheet_row_review.held.filter((row) => !row.decision).length,
      0
    );
    const steps = {
      pdfRetry: [label("重新识别", "Retry extraction"), failedPdf && pdfRetryMessage(failedPdf, label), retryPdf],
      pdfBusy: [
        label("刷新进度", "Refresh status"),
        label(
          "正在核对原件，无需重复提交。完成后请核对型号和数量。",
          "Processing the original PDF. Check references and quantities when ready."
        ),
        () => loadPrequoteWorkspace({ background: true })
      ],
      review: [
        specialCount
          ? label("处理特殊要求", "Review special requirements")
          : label("复核客户回复", "Review client answers"),
        specialCount
          ? label(
              `有 ${specialCount} 条特殊要求待确认。请决定哪些要交给工厂执行。`,
              `Review ${specialCount} pending special requirement(s) and decide which instructions the factory needs.`
            )
          : label(
              `有 ${reviewCount} 条回复待复核。逐条对照原件后，确认答案或继续追问。`,
              `Review the ${reviewCount} pending client ${reviewCount === 1 ? "answer" : "answers"} against the source, then confirm or follow up.`
            ),
        openReplyReview
      ],
      ask: [
        label("整理待提问内容", "Prepare client questions"),
        label(
          "勾选仍需客户确认的内容，检查后发送。",
          "Select the outstanding details, then check and send the questions."
        ),
        openReplyReview
      ],
      waiting: [
        label("查看已发问题", "View sent questions"),
        label(
          "已发给客户，暂时无需操作。客户回复后，在这里复核。",
          "The client has the questions. Their answers will be ready to review here."
        ),
        openReplyReview
      ],
      processing: [
        label("查看回复进度", "View reply progress"),
        label(
          "客户已回复，系统正在整理。完成后再复核答案。",
          "The client has replied. Review the answers here once processing finishes."
        ),
        openReplyReview
      ],
      rows: [
        label("核对来源行", "Review source rows"),
        label(
          `有 ${heldCount} 条家具记录需要与原表核对。选中正确行，或排除重复项。`,
          `Check ${heldCount} furniture ${heldCount === 1 ? "row" : "rows"} against the source and exclude any duplicates.`
        ),
        () => openReviewDestination("rows")
      ],
      changes: [
        label("审核客户变更", "Review client changes"),
        label(
          "查看客户提出的修改及其影响，再记录处理意见。",
          "Check the proposed changes and their impact, then record your decision."
        ),
        () => openReviewDestination("changes")
      ],
      source: [
        label("查看订单原件", "View source documents"),
        label(
          "暂时没有可用的家具明细，请先查看订单原件和核对报告。",
          "No furniture lines are available yet. Check the source files and document report."
        ),
        () => openReviewDestination("source")
      ],
      checkBom: [
        label("核对原件与清单", "Check sources and line items"),
        label(
          "客户问题已处理。请对照原件检查规格，再生成物料清单。",
          "Client questions are settled. Check the specifications against the source before generating the BOM."
        ),
        () => openReviewDestination("source")
      ],
      bom: [
        label("生成物料清单", "Generate BOM"),
        label(
          "订单资料已齐。生成物料清单后，继续订单审批。",
          "The order details are ready. Generate the bill of materials to continue to approval."
        ),
        handleGenerateBomDraft
      ],
      approval: [
        label("检查并审批订单", "Review order for approval"),
        label(
          "检查物料清单，按需填写审核备注，再确认批准。",
          "Check the BOM, add a review note if needed, then confirm approval."
        ),
        () => openReviewDestination("approval")
      ],
      rfq: [
        label("创建询价包", "Create RFQ package"),
        label(
          "订单已批准，可以用已核准的规格建立供应商询价包。",
          "The order is approved. Create a supplier RFQ from its specifications."
        ),
        handleCreateRfqDraft
      ],
      sourcing: [
        label("进入供应商报价", "Open supplier quotes"),
        label("询价包已建立，下一步跟进供应商报价。", "The RFQ is ready. Continue with supplier quotes."),
        () => selectAdminFlow("sourcing")
      ]
    };
    const [actionText, guidance, act] = steps[step];
    const nextTitle =
      {
        waiting: label("等待客户回复", "Awaiting client reply"),
        pdfRetry: label("PDF 识别未完成", "PDF extraction incomplete"),
        pdfBusy: label("正在重新识别 PDF", "Reprocessing PDF"),
        processing: label("正在整理回复", "Processing answers"),
        changes: label("客户变更申请", "Client change requests"),
        rows: label("来源行待核对", "Source rows to check"),
        source: label("核对订单原件", "Check order documents"),
        bom: label("物料清单", "Bill of materials"),
        rfq: label("准备供应商询价", "Prepare supplier RFQ"),
        sourcing: label("供应商报价", "Supplier quotes"),
        checkBom: label("核对家具规格", "Check furniture specifications")
      }[step] ||
      (questionStep ? label("订单问题", "Order questions") : adminText(intakeStages[intakeProgressIndex].label, lang));
    const progressOnly = step === "waiting" || step === "processing" || step === "pdfBusy";
    const working = intakeApprovalSaving || intakeBomDraftSaving || pdfRetrySaving;
    const canApprove =
      !failedPdf &&
      !retryingPdf &&
      bomReady &&
      bomRows.length > 0 &&
      !heldCount &&
      !hasMissingInfo &&
      !questionSources.some((source) => ["ask", "review", "processing", "waiting"].includes(source.view.stage));
    const toggleSection = (section) => setIntakeDisclosure((current) => (current === section ? "" : section));
    const sectionButton = (key, title, detail) => (
      <button
        type="button"
        id={`intake-review-${key}`}
        aria-controls={`intake-panel-${key}`}
        aria-expanded={intakeDisclosure === key}
        onClick={() => toggleSection(key)}
      >
        <span>
          <strong>{title}</strong>
          <small>{detail}</small>
        </span>
        <i className="fa-solid fa-chevron-down" aria-hidden="true" />
      </button>
    );

    if (hasVerifiedAdminAccess && hasActiveIntake) {
      return (
        <div className="intake-next-workspace">
          {adminWorkspaceMode === "overview" && clientGroups.length > 0 && (
            <details className="intake-next-project-switcher">
              <summary>
                <span>
                  <small>Project directory</small>
                  <strong>{currentProjectName}</strong>
                </span>
                <span>{`${clientGroups.length} clients`}</span>
              </summary>
              <div>
                {clientGroups.flatMap((clientGroup) =>
                  clientGroup.projects.map((project) => {
                    const latestProjectJob = project.jobs[0];
                    const isActive = project.jobs.some((job) => job.id === selectedJob?.id);
                    return (
                      <button
                        type="button"
                        className={isActive ? "active" : ""}
                        key={`${clientGroup.key}-${project.key}`}
                        onClick={() => setSelectedReviewJobId(latestProjectJob.id)}
                      >
                        <span>
                          <strong>{project.projectName}</strong>
                          <small>{clientGroup.clientName}</small>
                        </span>
                        <span>{project.destination || "Destination pending"}</span>
                      </button>
                    );
                  })
                )}
              </div>
            </details>
          )}

          <section className="intake-action-card" aria-labelledby="intake-next-project-title">
            <div className="intake-order-heading">
              <div>
                <span>{label("接收客户订单", "Order intake")}</span>
                <h2 id="intake-next-project-title">{currentProjectName}</h2>
              </div>
              <small>
                {currentClientName} · {currentDestination}
              </small>
            </div>
            <div className="intake-action-body">
              <div>
                <p className="intake-action-caption">
                  {progressOnly ? label("当前进度", "Current status") : label("下一步", "Next step")}
                </p>
                <h3>{nextTitle}</h3>
                <p>{guidance}</p>
              </div>
              <button
                type="button"
                id={questionStep ? "intake-review-trigger" : undefined}
                className="intake-next-primary"
                aria-haspopup={questionStep ? "dialog" : undefined}
                onClick={act}
                disabled={working}
              >
                {working ? label("正在保存…", "Saving…") : actionText}
                <i className="fa-solid fa-arrow-right" aria-hidden="true" />
              </button>
            </div>
          </section>
          {(intakeBomDraftMessage || prequoteNotice) && (
            <div className="intake-next-notice" role="status">
              {intakeBomDraftMessage || prequoteNotice}
            </div>
          )}

          {activeQuestionSource && (
            <IntakeReplyReview
              key={activeQuestionSource.job.id}
              sources={questionSources}
              source={activeQuestionSource}
              onSource={(id) => {
                setQuestionItem("");
                setReplyReviewJobId(id);
              }}
              initialItem={questionItem}
              lang={lang}
              triggerRef={replyReviewTriggerRef}
              onClose={() => setReplyReviewJobId(null)}
              continueLabel={actionText}
              continueHint={guidance}
              onContinue={() => {
                if (questionStep) {
                  openReplyReview();
                  return;
                }
                setReplyReviewJobId(null);
                act();
              }}
              onSave={saveQuestionAction}
              downloadClient={downloadClient}
            />
          )}

          <section
            className="intake-next-disclosures intake-organized"
            aria-label={label("订单明细与记录", "Order details and records")}
          >
            {sectionButton(
              "items",
              label("家具明细与图纸", "Furniture and drawings"),
              label(
                `${bomItems.length} 款家具 · 共 ${totalPieces} 件`,
                `${bomItems.length} furniture lines · ${totalPieces} pieces`
              )
            )}
            <div id="intake-panel-items" hidden={intakeDisclosure !== "items"} className="intake-lines-panel">
              {intakeDisclosure === "items" && (
                <>
                  <div className="intake-next-item-filters" role="group" aria-label="Filter line items">
                    {[
                      ["all", `All ${enrichedIntakeItems.length}`],
                      [
                        "action",
                        label(
                          `有待核对项 ${enrichedIntakeItems.length - readyItemCount}`,
                          `To check ${enrichedIntakeItems.length - readyItemCount}`
                        )
                      ],
                      ["ready", label(`无待核对项 ${readyItemCount}`, `No checks ${readyItemCount}`)]
                    ].map(([value, label]) => (
                      <button
                        type="button"
                        className={intakeItemFilter === value ? "active" : ""}
                        aria-pressed={intakeItemFilter === value}
                        onClick={() => setIntakeItemFilter(value)}
                        key={value}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  {filteredIntakeItems.length ? (
                    <div className="intake-next-items-table">
                      <div className="intake-next-items-labels" aria-hidden="true">
                        <span>{label("客户型号 / 家具", "Client model / furniture")}</span>
                        <span>Qty</span>
                        <span>Specification</span>
                        <span>Drawing</span>
                        <span>{label("详情", "Details")}</span>
                      </div>
                      {filteredIntakeItems.map((record) => {
                        const { item, index, model, drawing, drawingUrl, actionCount } = record;
                        const itemImageUrl = item.imageUrl || item.image_url || "";
                        const itemName = itemDisplayName(item, index);
                        const material = itemDisplayMaterial(item);
                        const dimensions =
                          item.dimensionsText ||
                          item.dimensions_text ||
                          formatDimensionPayload(item.dimensions || {}) ||
                          "Dimensions pending";
                        return (
                          <article
                            className={`intake-next-item-row ${actionCount ? "needs-action" : ""}`}
                            key={record.key}
                          >
                            <div className="intake-next-item-identity">
                              <div className="intake-next-item-thumb">
                                {itemImageUrl || item.thumbnailRef ? (
                                  <PortalImage src={itemImageUrl} reference={item.thumbnailRef} alt="" />
                                ) : drawingUrl ? (
                                  <PortalImage
                                    src={drawingUrl}
                                    reference={item.technicalDrawing?.thumbnailRef}
                                    alt=""
                                  />
                                ) : (
                                  <span>{String(index + 1).padStart(2, "0")}</span>
                                )}
                              </div>
                              <div>
                                <strong>
                                  {model && (
                                    <>
                                      <bdi translate="no">{model}</bdi> ·{" "}
                                    </>
                                  )}
                                  {itemName}
                                </strong>
                                {item.sku && (
                                  <small>
                                    Crafton SKU · <bdi translate="no">{item.sku}</bdi>
                                  </small>
                                )}
                              </div>
                            </div>
                            <div className="intake-next-item-qty" data-label="Qty">
                              {item.qtyDisplay || item.qty || item.quantity || "—"}
                            </div>
                            <div className="intake-next-item-spec" data-label="Specification">
                              <strong>{material}</strong>
                              <small>{dimensions}</small>
                            </div>
                            <div className="intake-next-item-drawing" data-label="Drawing">
                              {drawingUrl ? (
                                <a
                                  href={drawingUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  title={lang === "Cn" ? `打开「${itemName}」的图纸` : `Open ${itemName} drawing`}
                                >
                                  <PortalImage
                                    src={drawingUrl}
                                    reference={item.technicalDrawing?.thumbnailRef}
                                    alt={lang === "Cn" ? `${itemName}图纸` : `${itemName} drawing`}
                                  />
                                </a>
                              ) : (
                                <span className="intake-next-drawing-placeholder">
                                  <i className="fa-regular fa-image" aria-hidden="true"></i>
                                </span>
                              )}
                              <small>{drawingStatusLabel(drawing)}</small>
                            </div>
                            <div className="intake-next-item-decision" data-label={label("详情", "Details")}>
                              <button
                                type="button"
                                className={actionCount ? "action" : "review"}
                                onClick={() => setIntakeDetailKey(record.key)}
                              >
                                {label("查看单品", "View item")}
                                <i className="fa-solid fa-chevron-right" aria-hidden="true"></i>
                              </button>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="intake-next-filter-empty">No line items match this filter.</div>
                  )}
                </>
              )}
            </div>
            {sectionButton(
              "source",
              label("订单原件与资料核对", "Source files and document checks"),
              heldCount
                ? label(`${heldCount} 条来源行待确认`, `${heldCount} source rows to check`)
                : step === "checkBom"
                  ? label("对照原件确认规格", "Check specifications against source")
                  : label("只读 · 原始文件与核对报告", "Read only · Original files and report")
            )}
            <div
              id="intake-panel-source"
              hidden={intakeDisclosure !== "source"}
              className="intake-next-disclosure-panel"
            >
              {questionSources.map((source) => (
                <IntakeEvidenceReview
                  key={source.job.id}
                  sourceName={
                    questionSources.length > 1
                      ? source.file?.original_name || source.job.project_name || source.job.id
                      : ""
                  }
                  result={safeJsonObject(source.job.result_json, {})}
                  lang={lang}
                  hasSourceFile={Boolean(downloadClient && source.file?.storage_bucket && source.file?.storage_path)}
                  hasHeldRows={heldReviewJobs.some((job) => job.id === source.job.id)}
                  hasReplyReview={true}
                  awaitingClient={source.view.stage === "waiting"}
                  approved={isIntakeApproved}
                  onNavigate={(section) =>
                    section === "clarification"
                      ? openReplyReview(null, null, source)
                      : openReviewDestination(section, source.job.id)
                  }
                />
              ))}
              {heldReviewJobs.map((job) => (
                <SpreadsheetRowReview key={job.id} job={job} command={handleClientProjectCommand} lang={lang} />
              ))}

              <div className="intake-next-source-summary">
                <div>
                  <span>Client</span>
                  <strong>{currentClientName}</strong>
                </div>
                <div>
                  <span>Destination</span>
                  <strong>{currentDestination}</strong>
                </div>
                <div>
                  <span>{label("客户期望时间", "Customer’s preferred timing")}</span>
                  <strong>{expectedTiming || label("待确认", "Pending")}</strong>
                </div>
                <div>
                  <span>Submitted</span>
                  <strong>{formatAdminDate(draft?.createdAt || selectedJob?.created_at || order.createdDate)}</strong>
                </div>
              </div>
              <div className="intake-next-document-list">
                {referenceAssets.length ? (
                  referenceAssets.map((asset) => (
                    <div key={asset.id}>
                      <span>
                        {String(asset.type || "FILE")
                          .toUpperCase()
                          .slice(0, 12)}
                      </span>
                      <IntakeSourceFilename asset={asset} client={downloadClient} lang={lang} />
                    </div>
                  ))
                ) : (
                  <p>No source file is attached to this intake yet.</p>
                )}
              </div>

              {step === "source" && mainQuestionSource && !isIntakeApproved && (
                <button type="button" className="evidence-secondary" onClick={openReplyReview}>
                  {label("需要补充原件？打开订单问题", "Need another source file? Open order questions")}
                </button>
              )}
              {step === "checkBom" && (
                <div className="intake-panel-action">
                  <button type="button" className="evidence-secondary" onClick={() => openReviewDestination("items")}>
                    {label("查看家具规格", "View furniture specifications")}
                  </button>
                  <button
                    type="button"
                    className="intake-next-primary"
                    disabled={working}
                    onClick={handleGenerateBomDraft}
                  >
                    {label("已核对，生成物料清单", "Sources checked · Generate BOM")}
                  </button>
                </div>
              )}
            </div>
            {!questionStep && mainQuestionSource && (
              <button type="button" id="intake-review-trigger" onClick={openReplyReview} aria-haspopup="dialog">
                <span>
                  <strong>{label("订单问题", "Order questions")}</strong>
                  <small>{label("提问、客户回复与复核记录", "Questions, client answers and review history")}</small>
                </span>
                <i className="fa-solid fa-arrow-right" aria-hidden="true" />
              </button>
            )}
            {changesProjectId && dbConnected && (
              <ClientChangeReview
                summaryId="intake-review-changes"
                expanded={intakeDisclosure === "changes"}
                onExpand={() => toggleSection("changes")}
                hideWhenEmpty={!selectedProject?.openChangeRequests}
                key={changesProjectId}
                lang={lang}
                projectId={changesProjectId}
                supabaseClient={getSupabaseBrowserClient()}
                onChanged={() => loadPrequoteWorkspace({ background: true })}
              />
            )}
            {sectionButton(
              "approval",
              label("订单审批", "Order approval"),
              isIntakeApproved
                ? label("已批准 · 审核记录", "Approved · Review record")
                : label("批准决定与内部备注", "Decision and internal note")
            )}
            <div
              id="intake-panel-approval"
              hidden={intakeDisclosure !== "approval"}
              className="intake-next-disclosure-panel intake-next-approval-panel"
            >
              {approvalRows.length
                ? renderAdminMiniTable(["Approval", "Status", "Reviewer", "Date"], approvalRows)
                : null}
              <label>
                <span>Internal review note</span>
                <textarea
                  value={reviewNote === draft?.reviewNotes ? adminText(reviewNote, lang) : reviewNote}
                  onChange={(event) => setReviewNote(event.target.value)}
                  disabled={intakeApprovalSaving || isIntakeApproved || !canApprove}
                  placeholder="Note item identity, quantity, material, dimensions, tolerance or RFQ readiness..."
                />
              </label>

              {!isIntakeApproved &&
                (canApprove ? (
                  <button
                    type="button"
                    className="intake-next-primary"
                    disabled={working}
                    onClick={handleApproveIntakeReview}
                  >
                    {working ? label("正在保存…", "Saving…") : label("确认批准订单", "Confirm order approval")}
                  </button>
                ) : (
                  <div>
                    <p>{guidance}</p>
                    <button type="button" className="evidence-secondary" disabled={working} onClick={act}>
                      {actionText}
                    </button>
                  </div>
                ))}
            </div>
            {sectionButton(
              "progress",
              label("订单进度", "Order progress"),
              label(
                `当前阶段 · ${adminText(intakeStages[intakeProgressIndex].label, lang)}`,
                `Current stage · ${intakeStages[intakeProgressIndex].label}`
              )
            )}
            <div
              id="intake-panel-progress"
              hidden={intakeDisclosure !== "progress"}
              className="intake-next-disclosure-panel"
            >
              <div className="intake-next-stage-track">
                {intakeStages.map((stage, index) => (
                  <div
                    className={
                      index < intakeProgressIndex ? "complete" : index === intakeProgressIndex ? "current" : "upcoming"
                    }
                    key={stage.code}
                  >
                    <span className="intake-next-stage-line"></span>
                    <small>{stage.code}</small>
                    <strong>{stage.label}</strong>
                    <p>{stage.detail}</p>
                  </div>
                ))}
              </div>

              <details className="intake-stage-settings">
                <summary>{label("手动设置项目阶段", "Set project stage manually")}</summary>
                <div className="admin-stage-chip-row">
                  {intakeStages.map((stage, i) => (
                    <button
                      type="button"
                      key={stage.code}
                      className="admin-stage-chip"
                      onClick={() => handleStageChange(i)}
                    >
                      {stage.code} · {stage.label}
                    </button>
                  ))}
                </div>
              </details>
            </div>
          </section>

          {selectedIntakeItem &&
            createAdminPortal(
              <div
                className="intake-next-sheet-backdrop"
                role="presentation"
                onMouseDown={(event) => {
                  if (event.target === event.currentTarget) setIntakeDetailKey("");
                }}
              >
                <aside
                  className="intake-next-sheet"
                  lang={lang === "Cn" ? "zh-CN" : "en"}
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="intake-next-sheet-title"
                >
                  <header>
                    <div>
                      <span className="intake-next-kicker">Line item detail</span>
                      <h2 id="intake-next-sheet-title">
                        {itemDisplayName(selectedIntakeItem.item, selectedIntakeItem.index)}
                      </h2>
                    </div>
                    <button type="button" onClick={() => setIntakeDetailKey("")} aria-label="Close detail panel">
                      <i className="fa-solid fa-xmark" aria-hidden="true"></i>
                    </button>
                  </header>

                  {selectedIntakeItem && (
                    <div className="intake-next-sheet-body">
                      <div className="intake-next-sheet-item-preview">
                        {selectedIntakeItem.drawingUrl ? (
                          <a href={selectedIntakeItem.drawingUrl} target="_blank" rel="noreferrer">
                            <img src={selectedIntakeItem.drawingUrl} alt="Open item drawing" />
                          </a>
                        ) : selectedIntakeItem.item.imageUrl || selectedIntakeItem.item.image_url ? (
                          <img src={selectedIntakeItem.item.imageUrl || selectedIntakeItem.item.image_url} alt="" />
                        ) : (
                          <span>
                            <i className="fa-regular fa-image" aria-hidden="true"></i> Drawing pending
                          </span>
                        )}
                      </div>
                      <div className="intake-next-sheet-specs">
                        <div>
                          <span>{label("客户型号", "Client model")}</span>
                          <strong>
                            {selectedIntakeItem.model ? (
                              <bdi translate="no">{selectedIntakeItem.model}</bdi>
                            ) : (
                              label("未提供", "Not provided")
                            )}
                          </strong>
                        </div>
                        {selectedIntakeItem.item.sku && (
                          <div>
                            <span>Crafton SKU</span>
                            <strong>
                              <bdi translate="no">{selectedIntakeItem.item.sku}</bdi>
                            </strong>
                          </div>
                        )}
                        <div>
                          <span>Quantity</span>
                          <strong>
                            {selectedIntakeItem.item.qtyDisplay ||
                              selectedIntakeItem.item.qty ||
                              selectedIntakeItem.item.quantity ||
                              "—"}
                          </strong>
                        </div>
                        <div>
                          <span>Dimensions</span>
                          <strong>
                            {selectedIntakeItem.item.dimensionsText ||
                              selectedIntakeItem.item.dimensions_text ||
                              "Pending"}
                          </strong>
                        </div>
                        <div>
                          <span>Material</span>
                          <strong>{itemDisplayMaterial(selectedIntakeItem.item)}</strong>
                        </div>
                        <div>
                          <span>Finish / colour</span>
                          <strong>
                            {[
                              displayItemField(
                                selectedIntakeItem.item.finishCn,
                                selectedIntakeItem.item.finishEn,
                                selectedIntakeItem.item.finish
                              ),
                              displayItemField(
                                selectedIntakeItem.item.colorCn,
                                selectedIntakeItem.item.colorEn,
                                selectedIntakeItem.item.color
                              )
                            ]
                              .filter(Boolean)
                              .join(" / ") || "Pending"}
                          </strong>
                        </div>
                      </div>

                      {selectedIntakeItem.questions.length > 0 && (
                        <button
                          type="button"
                          className="intake-next-primary"
                          onClick={(event) => openReplyReview(event, selectedIntakeItem)}
                        >
                          {lang === "Cn" ? "在订单问题中查看" : "View in order questions"}
                        </button>
                      )}

                      {projectJobs
                        .filter(
                          (source) =>
                            selectedIntakeItem.item.sourceJobIds?.includes(source.id) || projectJobs.length === 1
                        )
                        .map((source) => {
                          const idx = normalizeReviewJob(source).items.findIndex(
                            (i) => i.id === selectedIntakeItem.item.id
                          );
                          const raw = safeJsonObject(source.result_json, {}).items?.[idx];
                          return !raw ||
                            !normalizeTechnicalDrawing(raw).editableDimensions ||
                            !source.project_id ? null : (
                            <DrawingParameters
                              key={source.id + ":" + idx}
                              lang={lang}
                              projectId={source.project_id}
                              jobId={source.id}
                              itemIndex={idx}
                              itemId={selectedIntakeItem.item.id}
                              onCommand={handleClientProjectCommand}
                            />
                          );
                        })}
                      <section className="intake-next-sheet-drawing-status">
                        <div>
                          <span>{label("图纸状态", "Drawing status")}</span>
                          <strong>{drawingStatusLabel(selectedIntakeItem.drawing)}</strong>
                        </div>
                        {selectedIntakeItem.drawingUrl && isAiConceptDrawing(selectedIntakeItem.drawing) && (
                          <small>
                            Review the dimensions, quantity and specification above. Supplier CAD becomes the
                            manufacturing drawing after supplier appointment and technical approval.
                          </small>
                        )}
                      </section>
                    </div>
                  )}
                </aside>
              </div>,
              document.body,
              lang
            )}
        </div>
      );
    }

    return (
      <div className="intake-command-workspace">
        <section className="intake-command-header">
          <div>
            <span className="logo-badge">S01-S05 / Integrated intake review</span>
            <h4>
              {draft?.projectName ||
                (!dbConnected ? order.orderId : "") ||
                (!hasVerifiedAdminAccess
                  ? lang === "Cn"
                    ? "需要验证管理员身份"
                    : "Administrator verification required"
                  : lang === "Cn"
                    ? "当前没有客户订单"
                    : "No active customer order")}
            </h4>
            <p>
              Read the customer order first, then review missing fields, generate the BOM/spec draft, and approve the
              package.
            </p>
          </div>
          <div className="intake-command-status">
            {renderAdminStatusPill(
              liveRfqPackage
                ? "rfq_ready"
                : isIntakeApproved
                  ? "approved"
                  : hasMissingInfo
                    ? "reviewing"
                    : bomRows.length
                      ? "ready"
                      : "pending"
            )}
            <span>{dbConnected ? "Supabase data" : "Local preview"}</span>
          </div>
        </section>

        {adminWorkspaceMode === "overview" && clientGroups.length > 0 && (
          <section className="intake-client-project-directory" aria-label="Customer project directory">
            <div className="intake-directory-heading">
              <div>
                <span className="logo-badge">Customer directory</span>
                <h5>Customers and their order projects</h5>
                <p>Choose a customer first, then open the relevant project for review.</p>
              </div>
              <span>
                {lang === "Cn"
                  ? `${clientGroups.length} 个客户 / ${jobs.length} 条订单接入记录`
                  : `${clientGroups.length} customers / ${jobs.length} intake records`}
              </span>
            </div>

            <div className="intake-client-tree">
              {clientGroups.map((clientGroup) => {
                const isExpanded = clientGroup.key === expandedIntakeClientKey;
                const selectedProject = clientGroup.projects.find((project) =>
                  project.jobs.some((job) => job.id === selectedJob?.id)
                );

                return (
                  <div className={`intake-client-group ${isExpanded ? "expanded" : ""}`} key={clientGroup.key}>
                    <button
                      type="button"
                      className={`intake-client-toggle ${selectedProject ? "contains-active" : ""}`}
                      aria-expanded={isExpanded}
                      onClick={() => {
                        setExpandedIntakeClientKey((currentKey) =>
                          currentKey === clientGroup.key ? "" : clientGroup.key
                        );
                      }}
                    >
                      <span className="intake-client-monogram" aria-hidden="true">
                        {clientGroup.clientName.slice(0, 1).toUpperCase()}
                      </span>
                      <span className="intake-client-toggle-copy">
                        <strong>{clientGroup.clientName}</strong>
                        <small>
                          {lang === "Cn"
                            ? `${clientGroup.projects.length} 个项目${clientGroup.reviewCount ? ` / ${clientGroup.reviewCount} 个待审核` : ""}`
                            : `${clientGroup.projects.length} project${clientGroup.projects.length === 1 ? "" : "s"}${clientGroup.reviewCount ? ` / ${clientGroup.reviewCount} awaiting review` : ""}`}
                        </small>
                      </span>
                      <span className="intake-client-disclosure" aria-hidden="true">
                        {isExpanded ? "-" : "+"}
                      </span>
                    </button>

                    {isExpanded && (
                      <div className="intake-project-submenu">
                        {clientGroup.projects.map((project) => {
                          const latestProjectJob = project.jobs[0];
                          const isActive = project.jobs.some((job) => job.id === selectedJob?.id);
                          const submissionCount = project.jobs.length;
                          return (
                            <button
                              key={project.key}
                              type="button"
                              className={`intake-project-menu-item ${isActive ? "active" : ""}`}
                              onClick={() => {
                                setExpandedIntakeClientKey(clientGroup.key);
                                setSelectedReviewJobId(latestProjectJob.id);
                              }}
                            >
                              <span className="intake-project-menu-copy">
                                <strong>{project.projectName}</strong>
                                <small>
                                  {project.destination || "Destination pending"} /{" "}
                                  {formatAdminDate(latestProjectJob.createdAt)}
                                </small>
                              </span>
                              <span className="intake-project-menu-meta">
                                {submissionCount > 1 && (
                                  <small>
                                    {lang === "Cn" ? `${submissionCount} 次提交` : `${submissionCount} submissions`}
                                  </small>
                                )}
                                {renderStatusPill(latestProjectJob.reviewStatus)}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {!hasVerifiedAdminAccess ? (
          renderAdminAccessNotice()
        ) : !hasActiveIntake ? (
          renderAdminEmptyState(
            "No live intake draft",
            "When a client submits an order, intake_jobs and intake_files records will appear here as one readable review packet."
          )
        ) : (
          <>
            <div className="intake-review-grid">
              <section className="intake-order-brief-panel">
                <div className="intake-section-heading">
                  <span>S01</span>
                  <div>
                    <h5>Customer order packet</h5>
                    <p>
                      Client identity, uploaded source material, order content, drawings, photos, and files in one
                      place.
                    </p>
                  </div>
                </div>

                <div className="intake-client-strip">
                  <div>
                    <span>Client</span>
                    <strong>{draft?.clientName || order.clientName || "Pending client"}</strong>
                  </div>
                  <div>
                    <span>Destination</span>
                    <strong>{currentDestination}</strong>
                  </div>
                  <div>
                    <span>{label("客户期望时间", "Customer’s preferred timing")}</span>
                    <strong>{expectedTiming || label("待确认", "Pending")}</strong>
                  </div>
                  <div>
                    <span>Submitted</span>
                    <strong>{formatAdminDate(draft?.createdAt || selectedJob?.created_at || order.createdDate)}</strong>
                  </div>
                </div>

                <div className="intake-upload-zone">
                  <div className="intake-preview-frame">
                    {orderPreviewUrl ? (
                      <img
                        src={orderPreviewUrl}
                        alt={
                          isSetFurnitureIntake
                            ? cataloguePreviewItem?.typeEn ||
                              cataloguePreviewItem?.typeCn ||
                              "Set Furniture catalogue product"
                            : "Customer uploaded furniture reference"
                        }
                      />
                    ) : (
                      <div className="intake-preview-fallback">
                        {renderChairSVG(selectedFabric, selectedLeg)}
                        <span>{adminIntakePreview.message || "Reference thumbnail"}</span>
                      </div>
                    )}
                  </div>
                  <div className="intake-upload-list">
                    <strong>
                      {isSetFurnitureIntake
                        ? "Product references / uploaded files"
                        : "Uploaded drawings / photos / files"}
                    </strong>
                    {referenceAssets.length ? (
                      referenceAssets.map((asset) => (
                        <div className="intake-file-card" key={asset.id}>
                          <span>{asset.type}</span>
                          <IntakeSourceFilename asset={asset} client={downloadClient} lang={lang} />
                          <small>{asset.size}</small>
                        </div>
                      ))
                    ) : (
                      <div className="intake-file-card muted">
                        <span>No source file found</span>
                        <strong>Waiting for intake_files</strong>
                        <small>Customer upload will appear here after Supabase receives it.</small>
                      </div>
                    )}
                  </div>
                </div>

                {requirementRows.length
                  ? renderAdminMiniTable(
                      ["Order item", "Qty", "Dimensions", "Material request", "Usage / compliance", "Client notes"],
                      requirementRows
                    )
                  : renderAdminEmptyState(
                      "No order items",
                      "The specification service has not produced item rows yet."
                    )}
              </section>

              <section className="intake-ai-review-panel">
                <div className="intake-section-heading">
                  <span>S02</span>
                  <div>
                    <h5>Specification gap review</h5>
                    <p>Checks whether the customer brief has enough data for BOM and bilingual spec generation.</p>
                  </div>
                </div>

                <div className="intake-completeness-list">
                  {completenessItems.map((item) => (
                    <div className={`intake-completeness-row ${item.state}`} key={item.label}>
                      <span>{item.state === "done" ? "OK" : "Need"}</span>
                      <div>
                        <strong>{item.label}</strong>
                        <small>{item.value || "Pending"}</small>
                      </div>
                    </div>
                  ))}
                </div>

                <div className={`intake-ai-gap-box ${hasMissingInfo ? "needs-info" : "complete"}`}>
                  <strong>
                    {hasMissingInfo ? "Client must complete these fields" : "Review result: ready for BOM"}
                  </strong>
                  {hasMissingInfo ? (
                    <ul>
                      {missingQuestions.map((question, idx) => (
                        <li key={`${question}-${idx}`}>{question}</li>
                      ))}
                    </ul>
                  ) : (
                    <p>No blocking questions remain. Cho can generate the BOM and bilingual specification draft.</p>
                  )}
                </div>

                <div className="intake-action-stack">
                  <button className="btn-secondary" onClick={handleAskClientForRevision} disabled={!hasMissingInfo}>
                    Ask client to complete missing info
                  </button>
                  <button
                    className="btn-premium"
                    onClick={handleGenerateBomDraft}
                    disabled={!bomRows.length || intakeBomDraftSaving}
                  >
                    {intakeBomDraftSaving
                      ? "Saving project BOM..."
                      : intakeBomDraftGenerated
                        ? "BOM/spec draft generated"
                        : "Generate BOM and spec draft"}
                  </button>
                </div>
                {intakeBomDraftMessage && (
                  <div
                    className={`intake-generation-status ${intakeBomDraftGenerated ? "success" : "blocked"}`}
                    role="status"
                  >
                    {intakeBomDraftMessage}
                  </div>
                )}
              </section>
            </div>

            <section className="intake-bom-spec-panel">
              <div className="intake-section-heading">
                <span>S03</span>
                <div>
                  <h5>BOM and bilingual specification draft</h5>
                  <p>Generated draft for Cho to check: BOM rows, dimensions, tolerance, material, and thumbnail.</p>
                </div>
              </div>

              {bomRows.length ? (
                <>
                  <div className="intake-spec-summary-grid">
                    {isSetFurnitureIntake ? (
                      <div className="intake-catalogue-preview-grid">
                        {bomItems.map((item, index) => {
                          const itemImageUrl = item.imageUrl || item.image_url || "";
                          return (
                            <article
                              className="intake-catalogue-preview-card"
                              key={item.id || `${item.typeEn}-${index}`}
                            >
                              <div className="intake-catalogue-preview-image">
                                {itemImageUrl || item.thumbnailRef ? (
                                  <PortalImage
                                    reference={item.thumbnailRef}
                                    src={itemImageUrl}
                                    alt={item.typeEn || item.typeCn || "Set Furniture catalogue product"}
                                  />
                                ) : (
                                  renderChairSVG(selectedFabric, selectedLeg)
                                )}
                              </div>
                              <div>
                                <strong>{item.id || `Set Furniture ${index + 1}`}</strong>
                                <span>{item.typeEn || item.typeCn || "Catalogue product"}</span>
                                <small>{item.qtyDisplay || `${item.qty || 0} pcs`}</small>
                                <small>{item.dimensionsText || "Dimensions linked from catalogue"}</small>
                                <small>{item.materialEn || item.materialCn || "Material linked from catalogue"}</small>
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="intake-spec-thumb">
                        {orderPreviewUrl ? (
                          <PortalImage
                            src={orderPreviewUrl}
                            reference={draft?.thumbnailRef}
                            alt="Generated specification thumbnail"
                          />
                        ) : (
                          renderChairSVG(selectedFabric, selectedLeg)
                        )}
                      </div>
                    )}
                    <div className="admin-detail-block">
                      <strong>Draft status</strong>
                      <span>
                        {intakeBomDraftGenerated ? "Generated in this review" : "Available from intake/specifications"}
                      </span>
                      <span>{hasMissingInfo ? "Blocked by missing fields" : "Ready for Cho check"}</span>
                    </div>
                    <div className="admin-detail-block">
                      <strong>Dimensions and tolerance</strong>
                      <span>{draft?.dimensions || bomItems[0]?.dimensionsText || "Dimensions pending"}</span>
                      <span>{draft?.tolerance || bomItems[0]?.tolerance || "Tolerance: to be confirmed by Cho"}</span>
                    </div>
                    <div className="admin-detail-block">
                      <strong>Material basis</strong>
                      <span>
                        {[bomItems[0]?.materialEn || bomItems[0]?.materialCn, bomItems[0]?.finish, bomItems[0]?.color]
                          .filter(Boolean)
                          .join(" / ") || "Material to confirm"}
                      </span>
                      <span>
                        {draft?.fireStandard ||
                          bomItems[0]?.fireStandard ||
                          (isCrib5Blocked ? "Crib 5 blocked" : "Compliance pending")}
                      </span>
                    </div>
                    <div className="admin-detail-block">
                      <strong>Delivery and budget</strong>
                      <span>{expectedTiming || label("期望日期待确认", "Preferred date pending")}</span>
                      <span>
                        {draft?.targetBudget
                          ? `${draft.targetBudget} ${draft.currency || ""}`.trim()
                          : "Target budget pending"}
                      </span>
                    </div>
                  </div>
                  {renderAdminMiniTable(
                    ["Item", "Qty", "Dimensions", "Material", "Finish / color / hardware", "Target / Unit", "Notes"],
                    bomRows
                  )}
                  <div className="intake-drawing-review-grid">
                    {bomItems.map((item, index) => {
                      const drawing = item.technicalDrawing || normalizeTechnicalDrawing(item);
                      const drawingUrl = isManufacturingDrawing(drawing)
                        ? drawing.formalUrl || drawing.url
                        : drawing.draftUrl || drawing.url;
                      return (
                        <article className="intake-drawing-review-card" key={`drawing-${item.id || index}`}>
                          <div className="intake-drawing-review-preview">
                            {drawingUrl ? (
                              <a href={drawingUrl} target="_blank" rel="noreferrer" title="Open full-size drawing">
                                <PortalImage
                                  src={drawingUrl}
                                  reference={drawing.thumbnailRef}
                                  alt={`${item.typeEn || item.typeCn || "Furniture"} three-view`}
                                />
                              </a>
                            ) : (
                              <div>
                                <i className="fa-regular fa-image" aria-hidden="true"></i>
                                <span>
                                  {drawing.status === "generating"
                                    ? "Generating three-view"
                                    : drawing.status === "generation_failed"
                                      ? "Generation will retry"
                                      : "Waiting for drawing worker"}
                                </span>
                              </div>
                            )}
                          </div>
                          <div className="intake-drawing-review-copy">
                            <span className={`intake-drawing-status status-${drawing.status}`}>
                              {isManufacturingDrawing(drawing)
                                ? "Supplier drawing · approved for manufacture"
                                : isAiConceptDrawing(drawing)
                                  ? "Concept · reference only"
                                  : drawing.status === "generating"
                                    ? "Generating"
                                    : "Pending"}
                            </span>
                            <strong>{item.typeEn || item.typeCn || `Furniture item ${index + 1}`}</strong>
                            <small>{item.dimensionsText || "Dimensions pending"}</small>
                            <small>
                              {drawing.sourceCount ? `${drawing.sourceCount} source image(s)` : "Source image pending"}
                            </small>
                            {isAiConceptDrawing(drawing) && (
                              <small>
                                Verify item data only. Geometry will be replaced by supplier CAD after award.
                              </small>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </>
              ) : (
                renderAdminEmptyState(
                  "BOM not generated",
                  "Complete the missing customer fields first, then generate BOM and specs."
                )
              )}
            </section>

            <section className="intake-approval-panel">
              <div className="intake-section-heading">
                <span>S04-S05</span>
                <div>
                  <h5>Cho final approval</h5>
                  <p>
                    Approve after BOM, bilingual spec, material, compliance, dimensions, tolerance, and thumbnail are
                    checked.
                  </p>
                </div>
              </div>

              {approvalRows.length
                ? renderAdminMiniTable(["Approval", "Status", "Reviewer", "Date"], approvalRows)
                : null}
              {isIntakeApproved && (
                <div className="intake-approval-confirmation" role="status">
                  <strong>BOM and specifications approved</strong>
                  <span>
                    {draft?.projectId
                      ? "The order is linked to a live Supabase project and can proceed to RFQ preparation."
                      : "The intake is approved. Complete the project link before creating the RFQ package."}
                  </span>
                </div>
              )}
              {prequoteNotice && <div className="prequote-notice">{prequoteNotice}</div>}
              <textarea
                className="admin-review-textarea"
                value={adminText(reviewNote, lang)}
                onChange={(e) => setReviewNote(e.target.value)}
                disabled={intakeApprovalSaving}
                placeholder="Cho review note for drawing, BOM, material, dimensions, tolerance, and RFQ readiness..."
              />
              <div className="intake-approval-actions">
                <button className="btn-secondary" onClick={handleAskClientForRevision} disabled={!hasMissingInfo}>
                  Request clarification
                </button>
                <button
                  className={`btn-premium ${isIntakeApproved && draft?.projectId ? "approval-complete" : ""}`}
                  onClick={handleApproveIntakeReview}
                  disabled={
                    hasMissingInfo ||
                    !bomRows.length ||
                    intakeApprovalSaving ||
                    (isIntakeApproved && Boolean(draft?.projectId))
                  }
                >
                  {intakeApprovalSaving
                    ? "Saving approval..."
                    : isIntakeApproved && draft?.projectId
                      ? "Approved"
                      : isIntakeApproved
                        ? "Complete project link"
                        : "Approve checked BOM and specs"}
                </button>
                <button
                  className="btn-premium"
                  onClick={liveRfqPackage ? () => selectAdminFlow("sourcing") : handleCreateRfqDraft}
                  disabled={hasMissingInfo || !bomRows.length || !isIntakeApproved || intakeApprovalSaving}
                >
                  {liveRfqPackage ? "Open RFQ workspace" : "Create RFQ package"}
                </button>
              </div>
            </section>
          </>
        )}
      </div>
    );
  };

  const renderSourcingFlowWorkspace = () => {
    const quoteRows = adminSupplierQuotes.map((quote) => {
      const supplierName = quote.supplier_name || quote.suppliers?.name || quote.vendor_name || "Unnamed supplier";
      const unitPrice = quote.unit_price || quote.price_per_unit || quote.price_per_chair || quote.total_amount;
      const leadTime = quote.lead_time_days || quote.delivery_days || quote.lead_time || "-";
      const qualityScore = quote.quality_score || quote.score || quote.ai_score || "-";
      const verdict = quote.ai_verdict || quote.recommendation || quote.status || "Pending Cho review";
      return [
        supplierName,
        formatAdminMoney(unitPrice, quote.currency || "USD"),
        `${leadTime}${Number(leadTime) ? " days" : ""}`,
        qualityScore,
        verdict
      ];
    });

    const rfqRows = adminRfqBatches.map((batch) => [
      batch.rfq_code || batch.code || batch.id,
      batch.status || "draft",
      batch.supplier_count || batch.invited_count || adminSupplierQuotes.length || "-",
      formatAdminDate(batch.sent_at || batch.created_at),
      formatAdminDate(batch.due_at || batch.deadline_at)
    ]);

    const quoteDecisionRows = adminSupplierQuotes.map((quote) => {
      const supplierName = quote.supplier_name || quote.suppliers?.name || quote.vendor_name || "Unnamed supplier";
      return {
        id: quote.id || supplierName,
        supplier: {
          name: supplierName,
          pricePerChair: Number(quote.unit_price || quote.price_per_unit || quote.price_per_chair || 0),
          deliveryDays: Number(quote.lead_time_days || quote.delivery_days || 0),
          qualityScore: quote.quality_score || quote.score || "-",
          note: quote.notes || quote.ai_verdict || quote.recommendation || "Supabase supplier quote"
        },
        paymentTerms: quote.payment_terms || quote.terms || "-",
        status: quote.status || "quoted"
      };
    });

    return (
      <div className="admin-flow-grid sourcing-flow">
        {renderAdminStagePanel({
          stageId: "S06",
          title: "Supplier RFQ Excel and return tracking",
          status: adminRfqBatches.length ? "ready" : "pending",
          subtitle:
            "Reads Supabase RFQ batches, generated Excel files and supplier quotations to track the manual sourcing workflow.",
          className: "wide",
          children: (
            <>
              <div className="admin-metric-grid">
                {renderAdminMetric("RFQ batches", adminRfqBatches.length)}
                {renderAdminMetric(
                  "Returned quotes",
                  adminSupplierQuotes.length,
                  adminSupplierQuotes.length ? "good" : "warn"
                )}
                {renderAdminMetric("Source", dbReachable ? "Supabase" : "Disconnected", dbReachable ? "good" : "warn")}
              </div>
              {rfqRows.length
                ? renderAdminMiniTable(["RFQ", "Status", "Suppliers", "Created", "Due"], rfqRows)
                : renderAdminEmptyState("No RFQ batch records", getAdminTableMissingText("rfq_batches"))}
            </>
          )
        })}
        {renderAdminStagePanel({
          stageId: "S07",
          title: "Supplier quote comparison",
          status: adminSupplierQuotes.length ? "quoted" : "pending",
          subtitle:
            "This table reads unit price, lead time, quality score, terms, and evaluation notes from supplier_quotes.",
          className: "wide",
          children: quoteRows.length ? (
            <>
              {renderAdminMiniTable(["Supplier", "Unit / Total", "Lead", "Quality", "Evaluation"], quoteRows)}
              <div className="admin-note-box success">
                Comparison data is coming from Supabase supplier_quotes. Cho can make the S08 decision from live quote
                records.
              </div>
            </>
          ) : (
            renderAdminEmptyState("No supplier quotes yet", getAdminTableMissingText("supplier_quotes"))
          )
        })}
        {renderAdminStagePanel({
          stageId: "S08",
          title: "Cho best quote decision",
          status: selectedSupplier ? "selected" : adminSupplierQuotes.length ? "needs_cho_review" : "pending",
          subtitle:
            "Selecting a live supplier quote updates the project supplier, specification pricing, payment plan, and logs through the existing flow.",
          className: "wide",
          children: quoteDecisionRows.length ? (
            <div className="admin-supplier-decision-grid">
              {quoteDecisionRows.map((quote) => {
                const isSelected = selectedSupplier?.name === quote.supplier.name;
                return (
                  <button
                    key={quote.id}
                    type="button"
                    className={`admin-supplier-decision ${isSelected ? "selected" : ""}`}
                    onClick={() => handleSelectSupplier(quote.supplier)}
                  >
                    <strong>{quote.supplier.name}</strong>
                    <span>{formatAdminMoney(quote.supplier.pricePerChair)} / unit</span>
                    <span>
                      {quote.supplier.deliveryDays || "-"} days ? quality {quote.supplier.qualityScore}
                    </span>
                    <small>
                      {quote.paymentTerms} ? {quote.status}
                    </small>
                  </button>
                );
              })}
            </div>
          ) : (
            renderAdminEmptyState(
              "Waiting for live supplier quotes",
              "Supplier decision cards appear only after supplier_quotes records exist for this project."
            )
          )
        })}
      </div>
    );
  };

  const renderProductionFlowWorkspace = () => {
    const kickoffEvents = getWorkflowEventsForStage("S09");
    const riskEvents = getWorkflowEventsForStage("S10");
    const inspectionRows = adminInspectionReports.map((report) => [
      report.report_code || report.id,
      report.item_name || report.work_package || "-",
      report.ai_match_score ? `${report.ai_match_score}%` : report.match_score ? `${report.match_score}%` : "-",
      report.status || "pending",
      formatAdminDate(report.created_at || report.inspected_at)
    ]);

    return (
      <div className="admin-flow-grid production-flow">
        {renderAdminStagePanel({
          stageId: "S09",
          title: "Production scan-linked status",
          status: kickoffEvents.length ? "in_production" : "pending",
          subtitle: "Reads S09 workflow_events for factory scans, process starts, photo uploads, and evidence records.",
          className: "wide",
          children: kickoffEvents.length ? (
            <>
              <div className="admin-metric-grid">
                {renderAdminMetric("Production events", kickoffEvents.length, "good")}
                {renderAdminMetric("Project", order.orderId || "-")}
                {renderAdminMetric("Source", "workflow_events")}
              </div>
              {renderAdminMiniTable(
                ["Time", "Actor", "Event", "Message"],
                kickoffEvents.map((event) => [
                  formatAdminDate(event.created_at),
                  event.actor || "system",
                  event.event_type || "production_update",
                  lang === "Cn" ? event.message_cn : event.message_en
                ])
              )}
            </>
          ) : (
            renderAdminEmptyState(
              "No production scan records",
              "S09 workflow_events will appear here after the factory or worker writes real production milestones."
            )
          )
        })}
        {renderAdminStagePanel({
          stageId: "S10",
          title: "Delay risk follow-up",
          status: riskEvents.length ? "watch" : "pending",
          subtitle:
            "Reads S10 workflow_events for delay risk scoring, reminders, supplier follow-up, and missing evidence.",
          children: riskEvents.length ? (
            <>
              <div className="admin-risk-meter">
                <span>Delay risk</span>
                <strong>{riskEvents[0]?.payload?.risk_level || riskEvents[0]?.event_type || "Review"}</strong>
                <div>
                  <i style={{ width: `${Number(riskEvents[0]?.payload?.risk_score || 50)}%` }} />
                </div>
              </div>
              {renderAdminMiniTable(
                ["Time", "Owner", "Risk / Action", "Evidence"],
                riskEvents.map((event) => [
                  formatAdminDate(event.created_at),
                  event.actor || "system",
                  lang === "Cn" ? event.message_cn : event.message_en,
                  event.payload?.evidence || event.payload?.next_action || "-"
                ])
              )}
            </>
          ) : (
            renderAdminEmptyState(
              "No delay risk records",
              "S10 workflow_events will show the real reminder and escalation chain once available."
            )
          )
        })}
        {renderAdminStagePanel({
          stageId: "S11",
          title: "Visual inspection",
          status: inspectionRows.length ? "passed" : "pending",
          subtitle: "Reads inspection_reports for CAD/photo match score, issue tags, status, and Cho review results.",
          className: "wide",
          children: inspectionRows.length
            ? renderAdminMiniTable(["Report", "Item", "Match", "Status", "Date"], inspectionRows)
            : renderAdminEmptyState("No inspection reports", getAdminTableMissingText("inspection_reports")),
          actions: inspectionRows.length ? (
            <button className="btn-premium" onClick={() => setCurrentStageIndex(11)}>
              Release to packing
            </button>
          ) : null
        })}
      </div>
    );
  };

  const renderShippingFlowWorkspace = () => {
    const loadingDocs = getShipmentDocumentsByStage("S12");
    const complianceDocs = getShipmentDocumentsByStage("S13");
    const trackingEvents = getWorkflowEventsForStage("S14");
    const handoverApprovals = getApprovalsForStage("S16");
    const archiveFiles = adminProjectFiles.filter((file) =>
      ["S17", "archive", "ARCHIVE"].includes(String(file.stage_id || file.stage || file.file_group || ""))
    );
    const splitRows = order.items.map((item) => [
      item.typeEn || item.typeCn,
      item.qty,
      splitDeliveryActive ? Math.max(Number(item.qty || 0) - 1, 0) : item.qty,
      splitDeliveryActive ? formatAdminMoney(Number(item.unitPrice || 0) * -1) : formatAdminMoney(0)
    ]);

    return (
      <div className="admin-flow-grid shipping-flow">
        {renderAdminStagePanel({
          stageId: "S12",
          title: "Container loading plan",
          status: loadingDocs.length ? "planned" : "pending",
          subtitle:
            "Reads S12 shipment_documents for container plan versions, file status, volume, and loading evidence.",
          children: loadingDocs.length ? (
            <>
              <div className="admin-metric-grid">
                {renderAdminMetric("Loading docs", loadingDocs.length, "good")}
                {renderAdminMetric(
                  "Latest version",
                  loadingDocs[0]?.version || loadingDocs[0]?.document_version || "-"
                )}
                {renderAdminMetric("Status", loadingDocs[0]?.status || "-")}
              </div>
              {renderAdminMiniTable(
                ["Document", "Type", "Status", "Updated"],
                loadingDocs.map((doc) => [
                  doc.document_name || doc.file_name || doc.id,
                  doc.document_type || doc.doc_type || "loading_plan",
                  doc.status || "draft",
                  formatAdminDate(doc.updated_at || doc.created_at)
                ])
              )}
            </>
          ) : (
            renderAdminEmptyState("No loading plan records", getAdminTableMissingText("shipment_documents"))
          )
        })}
        {renderAdminStagePanel({
          stageId: "S13",
          title: "Export compliance document check",
          status: complianceDocs.length ? "gate" : "pending",
          subtitle:
            "Reads S13 shipment_documents to verify IPPC, commercial invoice, packing list, customs declaration, and bill of lading status.",
          className: "wide",
          children: complianceDocs.length
            ? renderAdminMiniTable(
                ["Document", "Type", "Status", "Check"],
                complianceDocs.map((doc) => [
                  doc.document_name || doc.file_name || doc.id,
                  doc.document_type || doc.doc_type || "compliance",
                  doc.status || "pending",
                  doc.check_result || doc.notes || "-"
                ])
              )
            : renderAdminEmptyState(
                "No export compliance documents",
                "S13 shipment_documents will appear here after real shipment documents are uploaded."
              )
        })}
        {renderAdminStagePanel({
          stageId: "S14",
          title: "Freight tracking",
          status: trackingEvents.length ? "tracking" : "pending",
          subtitle: "Reads S14 workflow_events for vessel, port, ETA, and logistics change history.",
          children: trackingEvents.length ? (
            <div className="admin-timeline-mini">
              {trackingEvents.map((event) => (
                <div key={event.id}>
                  <strong>{event.payload?.location || event.event_type || "Shipping update"}</strong>
                  <span>
                    {lang === "Cn" ? event.message_cn : event.message_en} ? {formatAdminDate(event.created_at)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            renderAdminEmptyState(
              "No freight tracking events",
              "S14 workflow_events will sync shipping status to Backoffice and the client portal."
            )
          )
        })}
        {renderAdminStagePanel({
          stageId: "S15",
          title: "Split delivery audit",
          status: splitDeliveryActive ? "recalculated" : "pending",
          subtitle:
            "Reads live project specifications and payment state to support partial cancellation, split delivery, and quantity adjustments.",
          children: splitRows.length
            ? renderAdminMiniTable(["Item", "Original", "Revised", "Financial impact"], splitRows)
            : renderAdminEmptyState(
                "No project specifications",
                "specifications rows are required before quantity audit can be shown."
              ),
          actions: splitRows.length ? (
            <button className="btn-premium" onClick={triggerSplitDelivery}>
              Apply split delivery
            </button>
          ) : null
        })}
        {renderAdminStagePanel({
          stageId: "S16",
          title: "Client handover acceptance",
          status: handoverApprovals.length ? "human_gate" : "pending",
          subtitle: "Reads S16 approvals for client sign-off, final balance, issue reports, and field-photo review.",
          children: handoverApprovals.length
            ? renderAdminMiniTable(
                ["Approval", "Status", "Reviewer", "Date"],
                handoverApprovals.map((approval) => [
                  approval.approval_type || approval.id,
                  approval.status || "pending",
                  approval.reviewer_name || approval.actor || approval.created_by || "-",
                  formatAdminDate(approval.reviewed_at || approval.created_at)
                ])
              )
            : renderAdminEmptyState("No handover approvals", getAdminTableMissingText("approvals"))
        })}
        {renderAdminStagePanel({
          stageId: "S17",
          title: "Project audit archive",
          status: archiveHashed || archiveFiles.length ? "archived" : "pending",
          subtitle:
            "Reads project_files and approvals to archive drawings, BOM, RFQ, QC, shipping documents, payments, and audit hashes.",
          className: "wide",
          children: archiveFiles.length
            ? renderAdminMiniTable(
                ["File", "Group", "Hash", "Created"],
                archiveFiles.map((file) => [
                  file.file_name || file.name || file.id,
                  file.file_group || file.stage_id || "archive",
                  file.sha256 || file.audit_hash || "-",
                  formatAdminDate(file.created_at)
                ])
              )
            : renderAdminEmptyState("No archive files", getAdminTableMissingText("project_files"))
        })}
      </div>
    );
  };

  const getAdminPortfolioStage = (job = {}) => {
    const projectId = job.projectId || job.project_id || null;
    const relatedRfqBatches = adminRfqBatches.filter(
      (batch) => (projectId && batch.project_id === projectId) || batch.intake_job_id === job.id
    );
    const relatedBatchIds = new Set(relatedRfqBatches.map((batch) => batch.id));
    const relatedQuotes = adminSupplierQuotes.filter(
      (quote) =>
        (projectId && quote.project_id === projectId) ||
        relatedBatchIds.has(quote.rfq_batch_id) ||
        relatedBatchIds.has(quote.rfq_id)
    );
    const eventStages = adminWorkflowEvents
      .filter((event) => (projectId && event.project_id === projectId) || event.intake_job_id === job.id)
      .map((event) => {
        const match = String(event.stage_id || event.to_stage || event.stage || "").match(/(\d{1,2})/);
        return match ? Number(match[1]) : 0;
      });

    let inferredStage = 1;
    if (job.items?.length) inferredStage = 3;
    if (job.reviewStatus === "revision_requested") inferredStage = 2;
    if (job.reviewStatus === "approved") inferredStage = 5;
    if (job.reviewStatus === "rfq_ready") inferredStage = 6;
    if (relatedRfqBatches.length || ["draft", "sent"].includes(job.rfqStatus)) inferredStage = 6;
    if (relatedQuotes.length) inferredStage = 7;

    const stage = Math.max(Number(job.currentStage || 0), inferredStage, ...eventStages, 1);
    return Math.min(17, Math.max(1, stage));
  };

  const getAdminPortfolioFlow = (stage) => {
    if (stage <= 5) return "intake";
    if (stage <= 8) return "sourcing";
    if (stage <= 11) return "production";
    return "shipping";
  };

  const openBackofficeOverview = () => {
    setAdminWorkspaceMode("overview");
    setAdminPortfolioClientKey("");
    setCurrentStageView("Backoffice");
    window.scrollTo({ top: 0, behavior: "smooth" });
    setTimeout(() => loadAdminOperationalData(), 0);
  };

  const openAdminProjectWorkspace = (job) => {
    const stage = getAdminPortfolioStage(job);
    setIntakeDisclosure("");
    setIntakeItemFilter("all");
    setIntakeDetailKey("");
    setReplyReviewJobId(null);
    setIntakeFlowMenuOpen(false);
    setSelectedReviewJobId(job.id);
    setActiveAdminFlow(getAdminPortfolioFlow(stage));
    setCurrentStageIndex(stage - 1);
    setAdminWorkspaceMode("project");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const buildAdminProjectLifecycleTarget = (project = {}) => {
    const latestJob = project.latestJob || project.jobs?.[0] || project;
    const normalized = normalizeReviewJob(latestJob || {});
    const latestItems = Array.isArray(latestJob?.items) ? latestJob.items : normalized.items || [];
    return {
      projectId: project.projectId || normalized.projectId,
      projectName: project.projectName || normalized.projectName || "Untitled project",
      clientName: project.clientName || normalized.clientName || "",
      destination: project.destination || normalized.destination || "",
      lifecycleStatus: normalizeProjectLifecycleStatus(project.lifecycleStatus || normalized.projectLifecycleStatus),
      lifecycleReason: project.lifecycleReason || normalized.projectLifecycleReason || "",
      jobCount: project.jobs?.length || 1,
      itemCount: latestItems.length,
      latestJob
    };
  };

  const getActiveAdminLifecycleTarget = () => {
    const { selectedProject, selectedJob, draft } = getAdminDraftContext();
    if (!selectedJob && !draft) return null;
    return buildAdminProjectLifecycleTarget({
      ...(selectedProject || {}),
      latestJob: selectedJob || draft,
      projectId: selectedProject?.projectId || draft?.projectId,
      projectName: selectedProject?.projectName || draft?.projectName,
      lifecycleStatus: draft?.projectLifecycleStatus,
      lifecycleReason: draft?.projectLifecycleReason
    });
  };

  const openAdminProjectAction = (project, action) => {
    const target = buildAdminProjectLifecycleTarget(project);
    if (!target.projectId) {
      setPrequoteNotice(
        lang === "Cn"
          ? "这个预览项目尚未连接数据库，不能改变项目状态。"
          : "This preview project is not linked to a database record."
      );
      return;
    }
    setAdminProjectActionDialog({ ...target, action });
    setAdminProjectActionReason(
      action === "restore" ? (lang === "Cn" ? "管理员恢复项目" : "Restored by administrator") : ""
    );
    setAdminProjectDeleteConfirmation("");
    setAdminProjectActionState({ saving: false, error: "" });
  };

  const closeAdminProjectAction = () => {
    if (adminProjectActionState.saving) return;
    setAdminProjectActionDialog(null);
    setAdminProjectActionReason("");
    setAdminProjectDeleteConfirmation("");
    setAdminProjectActionState({ saving: false, error: "" });
  };

  const submitAdminProjectAction = async () => {
    const dialog = adminProjectActionDialog;
    if (!dialog) return;
    const reasonRequired = ["abandon", "archive", "delete"].includes(dialog.action);
    if (reasonRequired && !adminProjectActionReason.trim()) {
      setAdminProjectActionState({
        saving: false,
        error: lang === "Cn" ? "请先填写变更原因。" : "Please record a reason first."
      });
      return;
    }
    if (dialog.action === "delete" && adminProjectDeleteConfirmation.trim() !== dialog.projectName.trim()) {
      setAdminProjectActionState({
        saving: false,
        error: lang === "Cn" ? "输入的项目名称不一致。" : "The project name confirmation does not match."
      });
      return;
    }

    setAdminProjectActionState({ saving: true, error: "" });
    try {
      const context = await getPortalSupabaseContext();
      if (!context?.client) throw new Error("A signed-in Crafton staff session is required.");
      const { data: sessionData, error: sessionError } = await context.client.auth.getSession();
      if (sessionError) throw sessionError;
      const accessToken = sessionData?.session?.access_token;
      if (!accessToken) throw new Error("Your administrator session has expired. Please sign in again.");
      const response = await fetch(AI_SUPPORT_API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`
        },
        body: JSON.stringify({
          action: "change_project_lifecycle",
          lifecycleAction: dialog.action,
          projectId: dialog.projectId,
          reason: adminProjectActionReason.trim(),
          confirmName: adminProjectDeleteConfirmation.trim()
        })
      });
      await readServiceResponse(response);

      if (dialog.action === "delete" || ["abandon", "archive"].includes(dialog.action)) {
        setAdminWorkspaceMode("overview");
        setAdminPortfolioClientKey("");
      }
      if (dialog.action === "delete") setSelectedReviewJobId("");
      setAdminPortfolioFilter(dialog.action === "restore" ? "all" : "archived");
      setPrequoteNotice(
        dialog.action === "delete"
          ? lang === "Cn"
            ? `“${dialog.projectName}”已永久删除，删除记录已写入审计日志。`
            : `“${dialog.projectName}” was permanently deleted and recorded in the audit log.`
          : lang === "Cn"
            ? `“${dialog.projectName}”的项目状态已更新。`
            : `“${dialog.projectName}” has been updated.`
      );
      setAdminProjectActionDialog(null);
      setAdminProjectActionReason("");
      setAdminProjectDeleteConfirmation("");
      setAdminProjectActionState({ saving: false, error: "" });
      await loadPrequoteWorkspace({ background: true });
    } catch (error) {
      console.error("Project lifecycle update failed:", error);
      setAdminProjectActionState({ saving: false, error: error.message || "The project could not be updated." });
    }
  };

  const renderAdminProjectLifecycleMenu = (project, placement = "row") => {
    const target = buildAdminProjectLifecycleTarget(project);
    const status = target.lifecycleStatus;
    return (
      <details className={`admin-project-lifecycle-menu ${placement === "workspace" ? "workspace" : ""}`}>
        <summary aria-label={lang === "Cn" ? `管理 ${target.projectName}` : `Manage ${target.projectName}`}>
          <span aria-hidden="true">•••</span>
        </summary>
        <div role="menu">
          <span className="admin-project-menu-heading">{lang === "Cn" ? "项目管理" : "Project management"}</span>
          {status === "active" && (
            <button type="button" role="menuitem" onClick={() => openAdminProjectAction(target, "abandon")}>
              <i className="fa-regular fa-circle-xmark" aria-hidden="true"></i>
              <span>
                <strong>{lang === "Cn" ? "标记为已放弃" : "Mark as abandoned"}</strong>
                <small>{lang === "Cn" ? "退出活跃项目与自动流程" : "Remove from live work and automation"}</small>
              </span>
            </button>
          )}
          {status !== "archived" && (
            <button type="button" role="menuitem" onClick={() => openAdminProjectAction(target, "archive")}>
              <i className="fa-solid fa-box-archive" aria-hidden="true"></i>
              <span>
                <strong>{lang === "Cn" ? "归档项目" : "Archive project"}</strong>
                <small>{lang === "Cn" ? "保留资料，之后仍可恢复" : "Keep the record available to restore"}</small>
              </span>
            </button>
          )}
          {status !== "active" && (
            <button type="button" role="menuitem" onClick={() => openAdminProjectAction(target, "restore")}>
              <i className="fa-solid fa-arrow-rotate-left" aria-hidden="true"></i>
              <span>
                <strong>{lang === "Cn" ? "恢复为进行中" : "Restore to active"}</strong>
                <small>
                  {lang === "Cn" ? "重新进入项目目录与自动流程" : "Return to the live directory and automation"}
                </small>
              </span>
            </button>
          )}
          {status === "archived" && (
            <button
              className="danger"
              type="button"
              role="menuitem"
              onClick={() => openAdminProjectAction(target, "delete")}
            >
              <i className="fa-regular fa-trash-can" aria-hidden="true"></i>
              <span>
                <strong>{lang === "Cn" ? "永久删除" : "Delete permanently"}</strong>
                <small>{lang === "Cn" ? "不可恢复，仅用于明确放弃的项目" : "Cannot be undone"}</small>
              </span>
            </button>
          )}
        </div>
      </details>
    );
  };

  const renderAdminPortfolioOverview = () => {
    const jobs = getAdminWorkspaceJobs();
    const clientGroups = buildClientGroupsFromJobs(jobs);
    const stageLabels = [
      ["订单资料接入", "Order intake"],
      ["规格缺口审核", "Specification gap review"],
      ["BOM 与规格草稿", "BOM and specification draft"],
      ["Cho 技术审批", "Cho technical approval"],
      ["合规放行", "Compliance release"],
      ["选择供应商并发送询价", "Choose suppliers and send the RFQ"],
      ["供应商回传与比价", "Supplier returns and comparison"],
      ["Cho 供应商决策", "Cho supplier decision"],
      ["生产启动", "Production kickoff"],
      ["生产风险跟进", "Production risk follow-up"],
      ["出货前质检", "Pre-shipment inspection"],
      ["装柜方案", "Container loading plan"],
      ["出口文件合规", "Export document compliance"],
      ["物流追踪", "Shipment tracking"],
      ["分批交付核对", "Split delivery audit"],
      ["客户交接验收", "Client handover"],
      ["项目归档", "Project archive"]
    ];
    const flowMeta = {
      intake: { index: 0, cn: "订单接入", en: "Order intake", range: "S01-S05" },
      sourcing: { index: 1, cn: "询价与比价", en: "RFQ and sourcing", range: "S06-S08" },
      production: { index: 2, cn: "生产执行", en: "Production", range: "S09-S11" },
      shipping: { index: 3, cn: "出货与交付", en: "Shipping and handover", range: "S12-S17" }
    };
    const nextActionCopy = (job, stage) => {
      if (job.reviewStatus === "revision_requested") {
        return lang === "Cn"
          ? "等待客户补齐规格资料，并检查回复"
          : "Await the client's missing specifications and review the reply";
      }
      if (stage <= 2)
        return lang === "Cn" ? "审核客户资料与识别出的规格缺口" : "Review the client brief and specification gaps";
      if (stage === 3)
        return lang === "Cn"
          ? "检查 BOM、双语规格、尺寸与材质"
          : "Check the BOM, bilingual specifications, dimensions and materials";
      if (stage <= 5)
        return lang === "Cn"
          ? "由 Cho 批准技术资料并放行 RFQ"
          : "Cho to approve the technical package and release it for RFQ";
      if (stage === 6)
        return lang === "Cn" ? "选择供应商并发送已审核的询价单" : "Choose suppliers and send the approved inquiry";
      if (stage === 7)
        return lang === "Cn"
          ? "把回传 Excel 录入对应供应商，再运行标准化比价"
          : "Import each returned Excel under its supplier, then run the comparison";
      if (stage === 8) return lang === "Cn" ? "由 Cho 决定中选供应商" : "Cho to select the winning supplier";
      if (stage <= 10)
        return lang === "Cn" ? "检查生产进度、证据与延期风险" : "Review production progress, evidence and delay risks";
      if (stage === 11)
        return lang === "Cn" ? "审核质检结果并决定是否放行" : "Review inspection results and decide whether to release";
      if (stage <= 14)
        return lang === "Cn"
          ? "核对装柜、出口文件与物流节点"
          : "Verify loading, export documents and shipment milestones";
      if (stage <= 16)
        return lang === "Cn"
          ? "确认到货数量、问题与客户签收"
          : "Confirm delivered quantities, issues and client sign-off";
      return lang === "Cn" ? "项目已完成，可查看审计归档" : "Project complete; audit archive is available";
    };

    const projects = clientGroups.flatMap((clientGroup) =>
      clientGroup.projects.map((project) => {
        const latestJob = mergeNormalizedProjectJobs(project.jobs, project.jobs[0]?.id, project.key) || project.jobs[0];
        const stage = getAdminPortfolioStage(latestJob);
        const flow = getAdminPortfolioFlow(stage);
        const isDecisionStage = [4, 5, 8, 11, 16].includes(stage);
        const needsAction =
          latestJob.reviewStatus === "revision_requested" ||
          (stage <= 5 && latestJob.reviewStatus === "pending") ||
          isDecisionStage;
        return {
          ...project,
          clientKey: clientGroup.key,
          clientName: clientGroup.clientName,
          latestJob,
          stage,
          flow,
          needsAction,
          lifecycleStatus: normalizeProjectLifecycleStatus(latestJob.projectLifecycleStatus),
          lifecycleReason: latestJob.projectLifecycleReason || "",
          nextAction: nextActionCopy(latestJob, stage)
        };
      })
    );
    const activeProjects = projects.filter((project) => project.stage < 17 && project.lifecycleStatus === "active");
    const retiredProjects = projects.filter((project) => project.lifecycleStatus !== "active");
    const activeClientKeys = new Set(activeProjects.map((project) => project.clientKey));
    const phaseCounts = Object.keys(flowMeta).reduce(
      (counts, flow) => ({ ...counts, [flow]: activeProjects.filter((project) => project.flow === flow).length }),
      {}
    );
    const searchTerm = adminPortfolioSearch.trim().toLowerCase();
    const filterSourceProjects = adminPortfolioFilter === "archived" ? retiredProjects : activeProjects;
    const filteredProjects = filterSourceProjects.filter((project) => {
      const matchesSearch =
        !searchTerm ||
        [project.clientName, project.projectName, project.destination, project.latestJob.quantityText]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(searchTerm));
      const matchesFilter =
        adminPortfolioFilter === "all" ||
        adminPortfolioFilter === "archived" ||
        (adminPortfolioFilter === "action" ? project.needsAction : project.flow === adminPortfolioFilter);
      return matchesSearch && matchesFilter;
    });
    const visibleClientGroups = clientGroups
      .map((clientGroup) => ({
        ...clientGroup,
        portfolioProjects: filteredProjects.filter((project) => project.clientKey === clientGroup.key)
      }))
      .filter((clientGroup) => clientGroup.portfolioProjects.length > 0);
    const needsActionCount = activeProjects.filter((project) => project.needsAction).length;
    const portfolioFilters = [
      { id: "all", cn: "全部", en: "All", count: activeProjects.length },
      { id: "action", cn: "待处理", en: "Needs action", count: needsActionCount },
      { id: "intake", cn: "订单接入", en: "Intake", count: phaseCounts.intake || 0 },
      { id: "sourcing", cn: "询价", en: "Sourcing", count: phaseCounts.sourcing || 0 },
      { id: "production", cn: "生产", en: "Production", count: phaseCounts.production || 0 },
      { id: "shipping", cn: "交付", en: "Shipping", count: phaseCounts.shipping || 0 },
      { id: "archived", cn: "已退出", en: "Retired", count: retiredProjects.length }
    ];
    const selectedClientGroup =
      visibleClientGroups.find((clientGroup) => clientGroup.key === adminPortfolioClientKey) ||
      visibleClientGroups[0] ||
      null;

    return (
      <AdminLocalized lang={lang}>
        <div className={`admin-portfolio-dashboard lang-${lang.toLowerCase()}`}>
          <header className="admin-portfolio-hero">
            <div>
              <span className="logo-badge">{lang === "Cn" ? "管理员后台" : "Backoffice control"}</span>
              <h2>{lang === "Cn" ? "订单管理总览" : "Order portfolio overview"}</h2>
              <p>
                {lang === "Cn"
                  ? "从客户进入项目；需要时再打开完整的自动化工作区。"
                  : "Move from client to project, then open the full automation workspace only when needed."}
              </p>
            </div>
            <div className="admin-portfolio-live">
              <span aria-hidden="true"></span>
              <strong>
                {dbReachable
                  ? "Supabase live"
                  : dbConnected
                    ? lang === "Cn"
                      ? "連線未確認"
                      : "Connection unconfirmed"
                    : lang === "Cn"
                      ? "本地预览资料"
                      : "Local preview data"}
              </strong>
              <small>{lang === "Cn" ? "刚刚同步" : "Synced just now"}</small>
            </div>
          </header>

          <section className="admin-portfolio-overview" aria-labelledby="admin-order-overview-title">
            <div className="admin-portfolio-section-heading">
              <div>
                <span className="admin-section-kicker">{lang === "Cn" ? "一览" : "At a glance"}</span>
                <h3 id="admin-order-overview-title">
                  {lang === "Cn" ? "今天需要关注的订单" : "What needs your attention"}
                </h3>
              </div>
              <p>
                {lang === "Cn"
                  ? `${activeClientKeys.size} 个客户 · ${activeProjects.length} 个进行中项目`
                  : `${activeClientKeys.size} clients · ${activeProjects.length} live projects`}
              </p>
            </div>

            <div className="admin-portfolio-metrics">
              <div className="admin-portfolio-metric">
                <strong>{activeProjects.length}</strong>
                <span>{lang === "Cn" ? "进行中项目" : "Live projects"}</span>
                <small>{lang === "Cn" ? "跨全部业务阶段" : "Across every workflow stage"}</small>
              </div>
              <div className={`admin-portfolio-metric ${needsActionCount ? "attention" : ""}`}>
                <strong>{needsActionCount}</strong>
                <span>{lang === "Cn" ? "需要处理" : "Needs action"}</span>
                <small>{lang === "Cn" ? "等待 Cho 或客户确认" : "Waiting on Cho or the client"}</small>
              </div>
              <div className="admin-portfolio-metric">
                <strong>{(phaseCounts.production || 0) + (phaseCounts.shipping || 0)}</strong>
                <span>{lang === "Cn" ? "生产与交付" : "Production & delivery"}</span>
                <small>{lang === "Cn" ? "S09–S17 执行中" : "Moving through S09–S17"}</small>
              </div>
            </div>
          </section>

          <section className="admin-active-clients" aria-labelledby="admin-active-clients-title">
            <div className="admin-active-clients-header">
              <div>
                <span className="admin-section-kicker">{lang === "Cn" ? "项目目录" : "Project directory"}</span>
                <h3 id="admin-active-clients-title">{lang === "Cn" ? "客户与项目" : "Clients and projects"}</h3>
                <p>
                  {lang === "Cn"
                    ? "选择客户查看项目，再进入项目工作区。"
                    : "Choose a client, review their projects, then open a workspace."}
                </p>
              </div>
              <label className="admin-portfolio-search">
                <i className="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
                <span className="sr-only">{lang === "Cn" ? "搜索" : "Search"}</span>
                <input
                  type="search"
                  value={adminPortfolioSearch}
                  onChange={(event) => setAdminPortfolioSearch(event.target.value)}
                  placeholder={lang === "Cn" ? "客户、项目或目的地" : "Client, project or destination"}
                />
              </label>
            </div>

            <div
              className="admin-portfolio-filters"
              role="tablist"
              aria-label={lang === "Cn" ? "项目筛选" : "Project filters"}
            >
              {portfolioFilters.map((filter) => (
                <button
                  key={filter.id}
                  type="button"
                  role="tab"
                  aria-selected={adminPortfolioFilter === filter.id}
                  className={adminPortfolioFilter === filter.id ? "active" : ""}
                  onClick={() => setAdminPortfolioFilter(filter.id)}
                >
                  <span>{lang === "Cn" ? filter.cn : filter.en}</span>
                  <small>{filter.count}</small>
                </button>
              ))}
            </div>

            <div className={`admin-client-browser ${adminPortfolioClientKey ? "has-selection" : ""}`}>
              {visibleClientGroups.length ? (
                <>
                  <nav className="admin-client-index" aria-label={lang === "Cn" ? "客户列表" : "Client list"}>
                    <div className="admin-client-index-heading">
                      <span>{lang === "Cn" ? "客户" : "Clients"}</span>
                      <small>{visibleClientGroups.length}</small>
                    </div>
                    {visibleClientGroups.map((clientGroup, clientIndex) => {
                      const isSelected = adminPortfolioClientKey
                        ? clientGroup.key === adminPortfolioClientKey
                        : clientIndex === 0;
                      const clientActionCount =
                        adminPortfolioFilter === "archived"
                          ? 0
                          : clientGroup.portfolioProjects.filter((project) => project.needsAction).length;
                      return (
                        <button
                          type="button"
                          className={`admin-client-menu-item ${isSelected ? "active" : ""}`}
                          aria-current={isSelected ? "true" : undefined}
                          onClick={() => setAdminPortfolioClientKey(clientGroup.key)}
                          key={clientGroup.key}
                        >
                          <span className="admin-client-monogram" aria-hidden="true">
                            {clientGroup.clientName.slice(0, 1).toUpperCase()}
                          </span>
                          <span>
                            <strong>{clientGroup.clientName}</strong>
                            <small>
                              {lang === "Cn"
                                ? `${clientGroup.portfolioProjects.length} 个项目`
                                : `${clientGroup.portfolioProjects.length} project${clientGroup.portfolioProjects.length === 1 ? "" : "s"}`}
                            </small>
                          </span>
                          {clientActionCount > 0 && (
                            <span
                              className="admin-client-action-count"
                              aria-label={`${clientActionCount} ${lang === "Cn" ? "个待处理" : "need action"}`}
                            >
                              {clientActionCount}
                            </span>
                          )}
                          <i className="fa-solid fa-chevron-right" aria-hidden="true"></i>
                        </button>
                      );
                    })}
                  </nav>

                  <section className="admin-client-project-panel" aria-live="polite">
                    {selectedClientGroup && (
                      <>
                        <header className="admin-client-project-heading">
                          <button
                            type="button"
                            className="admin-client-back"
                            onClick={() => setAdminPortfolioClientKey("")}
                          >
                            <i className="fa-solid fa-chevron-left" aria-hidden="true"></i>
                            {lang === "Cn" ? "客户" : "Clients"}
                          </button>
                          <span className="admin-client-monogram" aria-hidden="true">
                            {selectedClientGroup.clientName.slice(0, 1).toUpperCase()}
                          </span>
                          <div>
                            <span className="admin-section-kicker">
                              {lang === "Cn" ? "当前客户" : "Selected client"}
                            </span>
                            <h4>{selectedClientGroup.clientName}</h4>
                            <p>
                              {lang === "Cn"
                                ? `${selectedClientGroup.portfolioProjects.length} 个${adminPortfolioFilter === "archived" ? "已退出" : "进行中"}项目`
                                : `${selectedClientGroup.portfolioProjects.length} ${adminPortfolioFilter === "archived" ? "retired" : "live"} project${selectedClientGroup.portfolioProjects.length === 1 ? "" : "s"}`}
                            </p>
                          </div>
                        </header>

                        <div className="admin-client-project-rows">
                          {selectedClientGroup.portfolioProjects.map((project) => {
                            const flow = flowMeta[project.flow];
                            const stageLabel = stageLabels[project.stage - 1];
                            return (
                              <div className="admin-portfolio-project-row-shell" key={project.key}>
                                <button
                                  type="button"
                                  className={`admin-portfolio-project-row lifecycle-${project.lifecycleStatus}`}
                                  onClick={() => openAdminProjectWorkspace(project.latestJob)}
                                  aria-label={`${lang === "Cn" ? "打开项目" : "Open project"} ${project.projectName}`}
                                >
                                  <span className="admin-project-stage-chip">
                                    S{String(project.stage).padStart(2, "0")}
                                  </span>
                                  <span className="admin-project-identity">
                                    <span>
                                      <strong>{project.projectName}</strong>
                                      <small>
                                        {[
                                          project.destination ||
                                            (lang === "Cn" ? "目的地待确认" : "Destination pending"),
                                          project.latestJob.quantityText
                                        ]
                                          .filter(Boolean)
                                          .join(" · ")}
                                      </small>
                                    </span>
                                  </span>
                                  <span className="admin-project-stage-summary">
                                    <strong>{lang === "Cn" ? flow.cn : flow.en}</strong>
                                    <small>{lang === "Cn" ? stageLabel[0] : stageLabel[1]}</small>
                                    <span className="admin-project-phase-track" aria-hidden="true">
                                      {Object.entries(flowMeta).map(([phaseKey, phase]) => (
                                        <i
                                          key={phaseKey}
                                          className={
                                            phase.index < flow.index
                                              ? "complete"
                                              : phase.index === flow.index
                                                ? "current"
                                                : ""
                                          }
                                        ></i>
                                      ))}
                                    </span>
                                  </span>
                                  <span
                                    className={`admin-project-action-state ${project.needsAction ? "attention" : ""}`}
                                  >
                                    {project.lifecycleStatus === "archived"
                                      ? lang === "Cn"
                                        ? "已归档"
                                        : "Archived"
                                      : project.lifecycleStatus === "abandoned"
                                        ? lang === "Cn"
                                          ? "已放弃"
                                          : "Abandoned"
                                        : project.needsAction
                                          ? lang === "Cn"
                                            ? "需要处理"
                                            : "Needs action"
                                          : lang === "Cn"
                                            ? "进行中"
                                            : "In progress"}
                                  </span>
                                  <span className="admin-project-row-date">
                                    {formatAdminDate(project.latestJob.createdAt)}
                                  </span>
                                  <i className="fa-solid fa-chevron-right" aria-hidden="true"></i>
                                </button>
                                {renderAdminProjectLifecycleMenu(project)}
                              </div>
                            );
                          })}
                        </div>
                      </>
                    )}
                  </section>
                </>
              ) : (
                <div className="admin-portfolio-empty">
                  <strong>
                    {adminPortfolioFilter === "archived"
                      ? lang === "Cn"
                        ? "没有已退出的项目"
                        : "No retired projects match this view"
                      : lang === "Cn"
                        ? "没有符合条件的活跃项目"
                        : "No active projects match this view"}
                  </strong>
                  <p>{lang === "Cn" ? "调整搜索关键词或筛选条件。" : "Change the search term or project filter."}</p>
                </div>
              )}
            </div>
          </section>
        </div>
      </AdminLocalized>
    );
  };

  const getActiveAdminProject = () => {
    const { draft: selectedDraft } = getAdminDraftContext();

    if (selectedDraft?.projectId) {
      return buildOrderFromReviewDraft(selectedDraft);
    }

    return order;
  };

  const selectAdminFlow = (flowId) => {
    const flow = adminProgressFlows.find((entry) => entry.id === flowId);
    if (!flow) return;
    setIntakeFlowMenuOpen(false);
    setActiveAdminFlow(flowId);
    setCurrentStageIndex(flow.stageIndexes[0]);
    document.querySelector(".crafton-backoffice .main-content")?.scrollTo({ top: 0, behavior: "auto" });
  };

  const renderAdminProgressBoard = () => {
    const flowStageIndexes = activeAdminFlowConfig.stageIndexes;
    const flowTitle = lang === "Cn" ? activeAdminFlowConfig.titleCn : activeAdminFlowConfig.titleEn;
    const flowDesc = lang === "Cn" ? activeAdminFlowConfig.descCn : activeAdminFlowConfig.descEn;
    const intakeContext = activeAdminFlow === "intake" ? getAdminDraftContext() : null;
    const activeAdminProject = intakeContext
      ? intakeContext.draft?.projectId
        ? buildOrderFromReviewDraft(intakeContext.draft)
        : order
      : getActiveAdminProject();
    const consolidatedIntake =
      activeAdminFlow === "intake" &&
      (!dbConnected || (supabaseAuthReady && adminAccessStatus === "ready")) &&
      Boolean(intakeContext?.draft || (!dbConnected && order.orderId));
    const flowWorkspaces = {
      intake: () => renderIntakeFlowWorkspace(intakeContext),
      sourcing: () => (
        <AdminWorkflowWorkspace
          key={activeAdminProject?.id}
          flow="sourcing"
          onNavigateFlow={selectAdminFlow}
          lang={lang}
          project={activeAdminProject}
          supabaseClient={getSupabaseBrowserClient()}
          dbConnected={dbConnected}
          onProjectChanged={() => {
            loadAdminOperationalData();
            loadPrequoteWorkspace();
          }}
        />
      ),
      production: () => (
        <AdminWorkflowWorkspace
          flow="production"
          onNavigateFlow={selectAdminFlow}
          lang={lang}
          project={activeAdminProject}
          supabaseClient={getSupabaseBrowserClient()}
          dbConnected={dbConnected}
          onProjectChanged={loadAdminOperationalData}
        />
      ),
      shipping: () => (
        <AdminWorkflowWorkspace
          flow="shipping"
          lang={lang}
          project={activeAdminProject}
          supabaseClient={getSupabaseBrowserClient()}
          dbConnected={dbConnected}
          onOpenLoadingAi={({ project, specifications = [] }) => {
            const draftItems = reviewDraft?.projectId === project?.id ? reviewDraft.items : project?.items;
            const candidates = [
              { label: "Supabase BOM", result: normalizeProjectItemsForLoading(specifications) },
              { label: "Project BOM", result: normalizeProjectItemsForLoading(project?.items) },
              { label: "Intake BOM", result: normalizeProjectItemsForLoading(draftItems) }
            ];
            const selected = candidates.sort((left, right) => right.result.items.length - left.result.items.length)[0];
            setLoadingAiContext({
              projectId: project.id,
              projectName: project.orderId,
              items: selected.result.items,
              omittedItems: selected.result.omittedItems,
              sourceLabel: selected.label
            });
            setLoadingAiResult(null);
            setLoadingAiSaveStatus("");
            setShowVolumetricSimulation(true);
          }}
          onProjectChanged={loadAdminOperationalData}
        />
      )
    };
    const renderFlowWorkspace = flowWorkspaces[activeAdminFlow] || renderIntakeFlowWorkspace;

    return (
      <AdminLocalized lang={lang}>
        <div className="admin-status-board">
          {!consolidatedIntake && (
            <>
              {activeAdminFlow !== "sourcing" && (
                <div className="admin-board-heading">
                  <div>
                    <span className="logo-badge">{lang === "Cn" ? "运营工作区" : "Operations Workspace"}</span>
                    <h3>{flowTitle}</h3>
                    <p>{flowDesc}</p>
                  </div>
                  <div className="admin-stage-chip-row" aria-label="Stage shortcuts">
                    {flowStageIndexes.map((stageIndex) => {
                      const stage = stages[stageIndex];
                      return (
                        <button
                          key={stage.id}
                          type="button"
                          className={`admin-stage-chip ${currentStage.id === stage.id ? "active" : ""}`}
                          onClick={() => handleStageChange(stageIndex)}
                        >
                          {stage.id}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <ClientChangeReview
                hideWhenEmpty={activeAdminFlow === "sourcing"}
                lang={lang}
                projectId={activeAdminProject?.id}
                supabaseClient={getSupabaseBrowserClient()}
                onChanged={() => loadPrequoteWorkspace({ background: true })}
              />
            </>
          )}
          {renderFlowWorkspace()}
        </div>
      </AdminLocalized>
    );
  };

  const renderIntakeReviewWorkspace = () => {
    const jobs = intakeReviewJobs.length > 0 ? intakeReviewJobs : dbConnected ? [] : getLocalReviewJobs();
    const selectedJob = jobs.find((job) => job.id === selectedReviewJobId) || jobs[0];
    const selectedNormalized = selectedJob ? normalizeReviewJob(selectedJob) : null;
    const draft = reviewDraft || selectedNormalized;
    const draftRfq = draft?.rfqDraft || selectedNormalized?.rfqDraft;

    return (
      <div className="intake-review-shell">
        <div className="glass-card intake-review-inbox">
          <div className="panel-header">
            <div className="panel-title">
              <span className="stage-badge-dot dot-ai"></span>
              <span>{lang === "Cn" ? "Intake 审核队列" : "Intake Review Inbox"}</span>
            </div>
            <div className="panel-header-badges">
              <span className="stage-label-badge">Stage S01</span>
              <span className="logo-badge">{jobs.length} Drafts</span>
            </div>
          </div>
          <div className="panel-body review-list-body">
            {jobs.length === 0 ? (
              <div className="prequote-empty">No intake drafts are waiting for review.</div>
            ) : (
              jobs.map((job) => {
                const normalized = normalizeReviewJob(job);
                const isActive = selectedJob?.id === job.id;
                return (
                  <button
                    key={job.id}
                    type="button"
                    className={`review-list-item ${isActive ? "active" : ""}`}
                    onClick={() => setSelectedReviewJobId(job.id)}
                  >
                    <div>
                      <strong>{normalized.projectName}</strong>
                      <span>{normalized.destination || "Destination pending"}</span>
                    </div>
                    {renderStatusPill(normalized.reviewStatus)}
                  </button>
                );
              })
            )}
          </div>
        </div>

        <div className="glass-card intake-review-editor">
          <div className="panel-header">
            <div className="panel-title">
              <span className="stage-badge-dot dot-human"></span>
              <span>{lang === "Cn" ? "Cho 审核与 RFQ 准备" : "Cho Review & RFQ Prep"}</span>
            </div>
            <div className="panel-header-badges">
              <span className="stage-label-badge">Stage S04</span>
              {draft && renderStatusPill(draft.reviewStatus)}
            </div>
          </div>

          <div className="panel-body">
            {!draft ? (
              <div className="prequote-empty">Select an intake draft to review.</div>
            ) : (
              <>
                {prequoteNotice && <div className="prequote-notice">{prequoteNotice}</div>}

                <div className="review-form-grid">
                  <label>
                    Project name
                    <input
                      value={draft.projectName || ""}
                      onChange={(e) => setReviewDraft((prev) => ({ ...(prev || draft), projectName: e.target.value }))}
                    />
                  </label>
                  <label>
                    Destination
                    <input
                      value={draft.destination || ""}
                      onChange={(e) => setReviewDraft((prev) => ({ ...(prev || draft), destination: e.target.value }))}
                    />
                  </label>
                </div>

                <div className="table-container">
                  <table className="order-table review-edit-table">
                    <thead>
                      <tr>
                        <th>Item</th>
                        <th>Qty</th>
                        <th>Material</th>
                        <th>Target Price</th>
                        <th>Notes</th>
                      </tr>
                    </thead>
                    <tbody>
                      {draft.items.map((item, idx) => (
                        <tr key={item.id || idx}>
                          <td>
                            <input
                              value={item.typeEn || ""}
                              onChange={(e) => handleReviewItemChange(idx, "typeEn", e.target.value)}
                            />
                          </td>
                          <td>
                            <input
                              value={item.qty || ""}
                              onChange={(e) => handleReviewItemChange(idx, "qty", e.target.value)}
                            />
                          </td>
                          <td>
                            <input
                              value={item.materialEn || ""}
                              onChange={(e) => handleReviewItemChange(idx, "materialEn", e.target.value)}
                            />
                          </td>
                          <td>
                            <input
                              value={item.unitPrice || ""}
                              onChange={(e) => handleReviewItemChange(idx, "unitPrice", e.target.value)}
                            />
                          </td>
                          <td>
                            <input
                              value={item.notesEn || ""}
                              onChange={(e) => handleReviewItemChange(idx, "notesEn", e.target.value)}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="review-questions-grid">
                  <div>
                    <div className="prequote-section-label">Missing specification questions</div>
                    {(draft.questions || []).map((question, idx) => (
                      <div key={`${draft.id}-missing-${idx}`} className="review-question-row">
                        {question}
                      </div>
                    ))}
                    {(draft.questions || []).length === 0 && (
                      <div className="review-question-row">No missing questions detected.</div>
                    )}
                  </div>
                  <label>
                    Cho review note
                    <textarea
                      value={reviewNote}
                      onChange={(e) => setReviewNote(e.target.value)}
                      placeholder="Write a client-facing clarification or an internal approval note..."
                    />
                  </label>
                </div>

                {draft.clientAnswers && Object.keys(draft.clientAnswers).length > 0 && (
                  <div className="client-answer-summary">
                    <div className="prequote-section-label">Client answers received</div>
                    {Object.entries(draft.clientAnswers).map(([key, value]) => (
                      <div key={key}>
                        <strong>Q{Number(key) + 1}:</strong> {value}
                      </div>
                    ))}
                  </div>
                )}

                {draftRfq && (
                  <div className="rfq-draft-panel">
                    <div className="prequote-section-label">RFQ draft package</div>
                    <div className="rfq-draft-grid">
                      {draftRfq.suppliers?.map((supplier) => (
                        <div key={supplier.name} className="rfq-supplier-card">
                          <strong>{supplier.name}</strong>
                          <span>Lead time: {supplier.leadTime}</span>
                          <span>Terms: {supplier.terms}</span>
                          <span>Evaluation score: {supplier.score}/100</span>
                          <b>${Number(supplier.estimatedTotal || 0).toLocaleString()}</b>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="review-action-row">
                  <button className="btn-secondary" onClick={handleAskClientForRevision}>
                    Ask client
                  </button>
                  <button className="btn-secondary" onClick={handleRejectIntakeReview}>
                    Reject
                  </button>
                  <button className="btn-premium" onClick={handleApproveIntakeReview}>
                    Approve specs
                  </button>
                  <button className="btn-premium" onClick={handleCreateRfqDraft}>
                    Create RFQ draft
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    );
  };

  const renderAuthGate = () => {
    return (
      <div
        style={{
          position: "fixed",
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: "rgba(28, 27, 24, 0.65)",
          backdropFilter: "blur(12px)",
          zIndex: 9999,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "20px"
        }}
        className="animate-fade-in"
      >
        <div
          style={{
            width: "100%",
            maxWidth: "900px",
            background: "#FAF9F6",
            borderRadius: "16px",
            overflow: "hidden",
            boxShadow: "0 20px 40px rgba(0,0,0,0.15)",
            display: "flex",
            flexDirection: "row",
            border: "1px solid rgba(124, 114, 103, 0.15)",
            minHeight: "550px"
          }}
        >
          {/* Left Column: Premium Editorial Visuals */}
          <div
            style={{
              flex: "1",
              background: "#F3F1ED",
              padding: "40px",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              borderRight: "1px solid rgba(124, 114, 103, 0.1)",
              position: "relative"
            }}
            className="hidden-mobile"
          >
            <div>
              <div
                style={{
                  fontSize: "24px",
                  fontWeight: "600",
                  color: "#1C1B18",
                  letterSpacing: "0.05em",
                  marginBottom: "8px",
                  fontFamily: "'Outfit', 'Inter', sans-serif"
                }}
              >
                THE CRAFTON
              </div>
              <div
                style={{
                  fontSize: "12px",
                  color: "#7C7267",
                  letterSpacing: "0.1em",
                  textTransform: "uppercase",
                  marginBottom: "40px"
                }}
              >
                {lang === "Cn" ? "倫敦工作室 × 精密製造" : "London Studio × Precision Manufacturing"}
              </div>
            </div>

            <div style={{ textAlign: "center", margin: "20px 0" }}>{renderChairSVG("FAB-02", "matte-black")}</div>

            <div>
              <p
                style={{
                  fontStyle: "italic",
                  fontSize: "15px",
                  color: "#7C7267",
                  lineHeight: "1.6",
                  fontFamily: "'Georgia', serif",
                  marginBottom: "0"
                }}
              >
                {lang === "Cn"
                  ? "「您提需求，剩下的交給我們。圖紙為每件作品自動生成。」"
                  : "“You bring the requirements, we handle the rest. Blueprints auto-generate for every piece we build.”"}
              </p>
              <div
                style={{
                  fontSize: "11px",
                  color: "#9C9287",
                  marginTop: "12px",
                  letterSpacing: "0.05em"
                }}
              >
                THE CRAFTON B2B PORTAL
              </div>
            </div>
          </div>

          {/* Right Column: Dynamic Form */}
          <div
            style={{
              flex: "1.2",
              padding: "40px",
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
              position: "relative"
            }}
          >
            {/* Close Button */}
            <button
              onClick={() => setShowAuthGate(false)}
              style={{
                position: "absolute",
                top: "20px",
                right: "20px",
                background: "none",
                border: "none",
                fontSize: "24px",
                color: "#7C7267",
                cursor: "pointer",
                padding: "5px",
                lineHeight: "1"
              }}
              aria-label="Close"
            >
              ×
            </button>

            <div style={{ marginBottom: "30px" }}>
              <h3
                style={{
                  fontSize: "24px",
                  fontWeight: "600",
                  color: "#1C1B18",
                  marginBottom: "8px",
                  letterSpacing: "0.02em",
                  fontFamily: "'Outfit', 'Inter', sans-serif"
                }}
              >
                {authMode === "login"
                  ? lang === "Cn"
                    ? "尊貴會員登入"
                    : "Partner Sign In"
                  : lang === "Cn"
                    ? "註冊尊貴會員"
                    : "Partner Registration"}
              </h3>
              <p style={{ fontSize: "13px", color: "#7C7267", margin: 0, lineHeight: "1.4" }}>
                {lang === "Cn"
                  ? "由於定制圖紙、BOM及工廠報價涉及商業機密，項目中心需帳戶驗證保護。"
                  : "As drawings, BOMs & factory bids involve B2B trade secrets, access is gated to registered clients."}
              </p>
            </div>

            <form
              onSubmit={authMode === "login" ? handleAuthLogin : handleAuthSignUp}
              style={{ display: "flex", flexDirection: "column", gap: "16px" }}
            >
              {authMode === "signup" && (
                <>
                  <div>
                    <label
                      style={{
                        display: "block",
                        fontSize: "12px",
                        color: "#7C7267",
                        marginBottom: "4px",
                        fontWeight: "500"
                      }}
                    >
                      {lang === "Cn" ? "姓名" : "Your Name"}
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Sarah Jenkins"
                      value={signupName}
                      onChange={(e) => setSignupName(e.target.value)}
                      style={{
                        width: "100%",
                        padding: "10px 14px",
                        borderRadius: "8px",
                        border: "1px solid rgba(124, 114, 103, 0.2)",
                        background: "#FAF9F6",
                        fontSize: "14px",
                        color: "#1C1B18"
                      }}
                    />
                  </div>
                  <div>
                    <label
                      style={{
                        display: "block",
                        fontSize: "12px",
                        color: "#7C7267",
                        marginBottom: "4px",
                        fontWeight: "500"
                      }}
                    >
                      {lang === "Cn" ? "公司名稱" : "Company Name"}
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Jenkins Contract Interior Studio"
                      value={signupCompany}
                      onChange={(e) => setSignupCompany(e.target.value)}
                      style={{
                        width: "100%",
                        padding: "10px 14px",
                        borderRadius: "8px",
                        border: "1px solid rgba(124, 114, 103, 0.2)",
                        background: "#FAF9F6",
                        fontSize: "14px",
                        color: "#1C1B18"
                      }}
                    />
                  </div>
                </>
              )}

              <div>
                <label
                  style={{
                    display: "block",
                    fontSize: "12px",
                    color: "#7C7267",
                    marginBottom: "4px",
                    fontWeight: "500"
                  }}
                >
                  {lang === "Cn" ? "電子郵件" : "Email Address"}
                </label>
                <input
                  type="email"
                  required
                  placeholder="e.g. client@designstudio.co.uk"
                  value={signupEmail}
                  onChange={(e) => setSignupEmail(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "10px 14px",
                    borderRadius: "8px",
                    border: "1px solid rgba(124, 114, 103, 0.2)",
                    background: "#FAF9F6",
                    fontSize: "14px",
                    color: "#1C1B18"
                  }}
                />
              </div>

              <div>
                <label
                  style={{
                    display: "block",
                    fontSize: "12px",
                    color: "#7C7267",
                    marginBottom: "4px",
                    fontWeight: "500"
                  }}
                >
                  {lang === "Cn" ? "密碼" : "Password"}
                </label>
                <input
                  type="password"
                  required
                  placeholder="••••••••"
                  value={signupPassword}
                  onChange={(e) => setSignupPassword(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "10px 14px",
                    borderRadius: "8px",
                    border: "1px solid rgba(124, 114, 103, 0.2)",
                    background: "#FAF9F6",
                    fontSize: "14px",
                    color: "#1C1B18"
                  }}
                />
              </div>

              {authMode === "signup" && (
                <div style={{ display: "flex", gap: "12px" }}>
                  <div style={{ flex: "1" }}>
                    <label
                      style={{
                        display: "block",
                        fontSize: "12px",
                        color: "#7C7267",
                        marginBottom: "4px",
                        fontWeight: "500"
                      }}
                    >
                      {lang === "Cn" ? "首選即時通訊" : "Preferred Messenger"}
                    </label>
                    <select
                      value={signupMessenger}
                      onChange={(e) => setSignupCompanyMessenger(e.target.value)}
                      style={{
                        width: "100%",
                        padding: "10px 14px",
                        borderRadius: "8px",
                        border: "1px solid rgba(124, 114, 103, 0.2)",
                        background: "#FAF9F6",
                        fontSize: "14px",
                        color: "#1C1B18"
                      }}
                    >
                      <option value="WhatsApp">WhatsApp</option>
                      <option value="WeChat">WeChat (微信)</option>
                    </select>
                  </div>
                  <div style={{ flex: "1.5" }}>
                    <label
                      style={{
                        display: "block",
                        fontSize: "12px",
                        color: "#7C7267",
                        marginBottom: "4px",
                        fontWeight: "500"
                      }}
                    >
                      {lang === "Cn" ? "通訊ID / 手機號" : "Messenger ID / Number"}
                    </label>
                    <input
                      type="text"
                      required
                      placeholder={signupMessenger === "WhatsApp" ? "e.g. +44 7700 900077" : "e.g. wechat_id"}
                      value={signupMessengerId}
                      onChange={(e) => setSignupMessengerId(e.target.value)}
                      style={{
                        width: "100%",
                        padding: "10px 14px",
                        borderRadius: "8px",
                        border: "1px solid rgba(124, 114, 103, 0.2)",
                        background: "#FAF9F6",
                        fontSize: "14px",
                        color: "#1C1B18"
                      }}
                    />
                  </div>
                </div>
              )}

              {authError && (
                <div
                  style={{
                    padding: "10px 12px",
                    borderRadius: "6px",
                    border: "1px solid rgba(170, 70, 55, 0.3)",
                    background: "rgba(170, 70, 55, 0.08)",
                    color: "#8E3B2F",
                    fontSize: "12px",
                    lineHeight: "1.4"
                  }}
                >
                  {authError}
                </div>
              )}

              <button
                type="submit"
                disabled={authLoading}
                style={{
                  width: "100%",
                  padding: "12px",
                  background: "#7C7267",
                  color: "#FAF9F6",
                  border: "none",
                  borderRadius: "8px",
                  fontSize: "14px",
                  fontWeight: "600",
                  cursor: authLoading ? "wait" : "pointer",
                  letterSpacing: "0.05em",
                  transition: "background 0.3s",
                  marginTop: "10px",
                  opacity: authLoading ? 0.75 : 1
                }}
                onMouseOver={(e) => (e.target.style.background = "#63594F")}
                onMouseOut={(e) => (e.target.style.background = "#7C7267")}
              >
                {authMode === "login"
                  ? lang === "Cn"
                    ? "安全登入"
                    : "Authenticate Session"
                  : lang === "Cn"
                    ? "完成註冊並開通"
                    : "Register Partner Account"}
              </button>
            </form>

            <div
              style={{
                margin: "18px 0 8px 0",
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: "10px"
              }}
            >
              <button
                type="button"
                onClick={() => handleAuthOAuthSignIn("google")}
                disabled={authLoading}
                style={{
                  padding: "10px",
                  background: "#FFFFFF",
                  border: "1px solid rgba(124, 114, 103, 0.18)",
                  borderRadius: "8px",
                  fontSize: "12px",
                  color: "#1C1B18",
                  cursor: authLoading ? "wait" : "pointer",
                  fontWeight: "600"
                }}
              >
                Google
              </button>
              <button
                type="button"
                onClick={() => handleAuthOAuthSignIn("apple")}
                disabled={authLoading}
                style={{
                  padding: "10px",
                  background: "#1C1B18",
                  border: "1px solid #1C1B18",
                  borderRadius: "8px",
                  fontSize: "12px",
                  color: "#FFFFFF",
                  cursor: authLoading ? "wait" : "pointer",
                  fontWeight: "600"
                }}
              >
                Apple
              </button>
            </div>

            {/* Quick Demo Access Header */}
            <div
              style={{
                margin: "24px 0 12px 0",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "10px"
              }}
            >
              <div style={{ flex: "1", height: "1px", background: "rgba(124, 114, 103, 0.15)" }}></div>
              <span style={{ fontSize: "11px", color: "#9C9287", letterSpacing: "0.05em" }}>
                {lang === "Cn" ? "快捷入口" : "QUICK ACCESS"}
              </span>
              <div style={{ flex: "1", height: "1px", background: "rgba(124, 114, 103, 0.15)" }}></div>
            </div>

            {/* Quick Demo Login Buttons */}
            <div style={{ display: "flex", gap: "10px" }}>
              <button
                onClick={() => loginAsDemo("client")}
                style={{
                  flex: "1",
                  padding: "10px",
                  background: "rgba(124, 114, 103, 0.08)",
                  border: "1px solid rgba(124, 114, 103, 0.15)",
                  borderRadius: "8px",
                  fontSize: "12px",
                  color: "#7C7267",
                  cursor: "pointer",
                  transition: "all 0.2s",
                  fontWeight: "500"
                }}
                onMouseOver={(e) => {
                  e.target.style.background = "rgba(124, 114, 103, 0.12)";
                  e.target.style.borderColor = "rgba(124, 114, 103, 0.3)";
                }}
                onMouseOut={(e) => {
                  e.target.style.background = "rgba(124, 114, 103, 0.08)";
                  e.target.style.borderColor = "rgba(124, 114, 103, 0.15)";
                }}
              >
                CLIENT · {lang === "Cn" ? "Sarah Jenkins (客戶)" : "Sarah (Client View)"}
              </button>
              <button
                onClick={() => loginAsDemo("cho")}
                style={{
                  flex: "1",
                  padding: "10px",
                  background: "rgba(124, 114, 103, 0.08)",
                  border: "1px solid rgba(124, 114, 103, 0.15)",
                  borderRadius: "8px",
                  fontSize: "12px",
                  color: "#7C7267",
                  cursor: "pointer",
                  transition: "all 0.2s",
                  fontWeight: "500"
                }}
                onMouseOver={(e) => {
                  e.target.style.background = "rgba(124, 114, 103, 0.12)";
                  e.target.style.borderColor = "rgba(124, 114, 103, 0.3)";
                }}
                onMouseOut={(e) => {
                  e.target.style.background = "rgba(124, 114, 103, 0.08)";
                  e.target.style.borderColor = "rgba(124, 114, 103, 0.15)";
                }}
              >
                {lang === "Cn" ? "Cho 管理员登录" : "Cho administrator sign in"}
              </button>
            </div>

            {/* Toggle Mode */}
            <div style={{ marginTop: "20px", textAlign: "center" }}>
              <span style={{ fontSize: "13px", color: "#9C9287" }}>
                {authMode === "login"
                  ? lang === "Cn"
                    ? "還沒有帳戶？ "
                    : "New to the platform? "
                  : lang === "Cn"
                    ? "已有註冊帳戶？ "
                    : "Already have an account? "}
              </span>
              <button
                onClick={() => setAuthMode(authMode === "login" ? "signup" : "login")}
                style={{
                  background: "none",
                  border: "none",
                  fontSize: "13px",
                  color: "#7C7267",
                  fontWeight: "600",
                  textDecoration: "underline",
                  cursor: "pointer",
                  padding: 0
                }}
              >
                {authMode === "login"
                  ? lang === "Cn"
                    ? "申請加入"
                    : "Register Partner"
                  : lang === "Cn"
                    ? "登入帳戶"
                    : "Sign In"}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderHowItWorksBlock = () => {
    const steps = [
      {
        num: "01",
        titleCn: "Brief · 項目對接與手稿導入",
        titleEn: "Project Intake & Specification Review",
        descCn: "客户于会员中心上传设计手稿、几何尺寸或文字需求。系统整理规格、识别比例并导入项目数据。",
        descEn:
          "Clients upload sketch drafts, dimensions, or text briefs. The intake service extracts the files and initializes order entries."
      },
      {
        num: "02",
        titleCn: "Quote · 多廠實時比價與透明招標",
        titleEn: "B2B Bid Comparison & Sourcing",
        descCn: "系统生成双语 RFQ 技术文件，分发至三家合约代工厂，并汇总单价、工期与质量记录。",
        descEn:
          "The workflow generates RFQ packages for three contract mills and aggregates price, lead time, and quality records."
      },
      {
        num: "03",
        titleCn: "Spec · 技術圖紙與BOM自動生成",
        titleEn: "Automated CAD specs & BOMs",
        descCn: "根據確定的物料，算法自動生成幾何三視圖、公差邊界與完整的雙語 BOM 列表，提供給客戶及 Cho 審批簽發。",
        descEn:
          "Based on confirmed specifications, custom CAD elevations and bilingual BOM lists are auto-generated for sign-off."
      },
      {
        num: "04",
        titleCn: "Production · 掃碼動態監測與進度追蹤",
        titleEn: "QR Progress Scan & Tracking",
        descCn: "物料到廠粘貼唯一二維碼，工匠車間掃碼隨時查看 3D 三視圖，每日進度同步更新至客戶平台與 WhatsApp。",
        descEn:
          "Mill materials are labeled with QR codes. Craftsmen scan to view 3D assemblies, logging daily progress live."
      },
      {
        num: "05",
        titleCn: "Compliance · 英國 Crib 5 消防與CV驗證",
        titleEn: "Crib 5 Gate & CV Verification",
        descCn: "硬性防火及环保拦截门槛。通过图像与 CAD 对照验证大货照片，降低色差与尺寸偏差风险。",
        descEn: "Gated for UK Crib 5 fire resistance, with physical photos checked against CAD contours."
      },
      {
        num: "06",
        titleCn: "Delivery · 集裝箱排櫃優化與在途追踪",
        titleEn: "3D Cargo Stacking & Shipping",
        descCn:
          "根據大貨尺寸自動運算 3D 箱體容積最大化排櫃圖。實時追蹤馬士基船運 ETA 進度，直至倫敦或 St Albans 交付簽字。",
        descEn:
          "Calculates optimal 3D container stacking plans. MAERSK marine APIs track shipping positions until final site handover."
      }
    ];

    return (
      <div id="how-it-works" style={{ padding: "80px 0", borderTop: "1px solid rgba(124, 114, 103, 0.15)" }}>
        <div style={{ textAlign: "center", marginBottom: "50px" }}>
          <span style={{ fontSize: "12px", color: "#7C7267", letterSpacing: "0.2em", textTransform: "uppercase" }}>
            {lang === "Cn" ? "製造生命週期" : "MANUFACTURING LIFE-CYCLE"}
          </span>
          <h2
            style={{
              fontSize: "32px",
              color: "#1C1B18",
              fontWeight: "600",
              marginTop: "10px",
              letterSpacing: "0.05em",
              fontFamily: "'Outfit', 'Inter', sans-serif"
            }}
          >
            {lang === "Cn" ? "六大核心交付階段" : "Six Pillars of Seamless B2B Delivery"}
          </h2>
          <div style={{ width: "40px", height: "2px", background: "#7C7267", margin: "20px auto 0 auto" }}></div>
        </div>

        <div
          className="grid-3"
          style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "30px" }}
        >
          {steps.map((st, idx) => (
            <div
              key={idx}
              className="case-study-card"
              style={{
                background: "#FAF9F6",
                border: "1px solid rgba(124, 114, 103, 0.1)",
                borderRadius: "12px",
                padding: "30px",
                transition: "all 0.3s ease",
                position: "relative",
                overflow: "hidden"
              }}
            >
              <div
                style={{
                  position: "absolute",
                  top: "-10px",
                  right: "15px",
                  fontSize: "80px",
                  fontWeight: "900",
                  color: "rgba(124, 114, 103, 0.05)",
                  userSelect: "none",
                  fontFamily: "'Outfit', sans-serif"
                }}
              >
                {st.num}
              </div>

              <div
                style={{
                  width: "32px",
                  height: "32px",
                  borderRadius: "50%",
                  background: "#7C7267",
                  color: "#FAF9F6",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: "12px",
                  fontWeight: "bold",
                  marginBottom: "20px"
                }}
              >
                {st.num}
              </div>

              <h4
                style={{
                  fontSize: "18px",
                  fontWeight: "600",
                  color: "#1C1B18",
                  marginBottom: "10px",
                  fontFamily: "'Outfit', sans-serif"
                }}
              >
                {lang === "Cn" ? st.titleCn : st.titleEn}
              </h4>

              <p
                style={{
                  fontSize: "13.5px",
                  color: "#7C7267",
                  lineHeight: "1.6",
                  margin: 0
                }}
              >
                {lang === "Cn" ? st.descCn : st.descEn}
              </p>
            </div>
          ))}
        </div>
      </div>
    );
  };

  const renderOurStoryBlock = () => {
    return (
      <div style={{ padding: "60px 0" }} className="animate-fade-in">
        {/* Banner Section */}
        <div
          style={{
            background: "#F3F1ED",
            borderRadius: "16px",
            padding: "60px 40px",
            marginBottom: "60px",
            textAlign: "center",
            border: "1px solid rgba(124, 114, 103, 0.1)"
          }}
        >
          <span style={{ fontSize: "12px", color: "#7C7267", letterSpacing: "0.2em", textTransform: "uppercase" }}>
            {lang === "Cn" ? "我們的傳承" : "OUR HERITAGE"}
          </span>
          <h2
            style={{
              fontSize: "36px",
              color: "#1C1B18",
              fontWeight: "600",
              marginTop: "12px",
              marginBottom: "20px",
              fontFamily: "'Cormorant Garamond', Georgia, serif",
              letterSpacing: "0.05em"
            }}
          >
            {lang === "Cn" ? "倫敦思維與極致工藝的全球協同" : "London Design Synergized with Chinese Craftsmanship"}
          </h2>
          <p
            style={{
              maxWidth: "700px",
              margin: "0 auto",
              fontSize: "15px",
              color: "#7C7267",
              lineHeight: "1.7",
              fontFamily: "'Georgia', serif",
              fontStyle: "italic"
            }}
          >
            {lang === "Cn"
              ? "「我们在伦敦定义美学、融汇法规；我们在中国精工落地、精确量产。这不是简单的代工，而是一套连接高端设计、工程审核与制造交付的完整服务。」"
              : "“We define premium aesthetics and ensure UK/EU compliance in London; we execute custom engineering and scale production seamlessly in China. A flawless union of classic craft and multi-agent automations.”"}
          </p>
        </div>

        {/* Dual Column Synergy Details - Interlaced with Images */}
        <div style={{ display: "flex", flexDirection: "column", gap: "40px", marginBottom: "60px" }}>
          {/* Row 1: London (Text Left, Image Right) */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
              gap: "40px",
              alignItems: "center"
            }}
          >
            <div
              style={{
                background: "#FAF9F6",
                borderRadius: "12px",
                padding: "40px",
                border: "1px solid rgba(124, 114, 103, 0.1)",
                height: "100%",
                display: "flex",
                flexDirection: "column",
                justifyContent: "center"
              }}
            >
              <div
                style={{
                  fontSize: "11px",
                  color: "#7C7267",
                  letterSpacing: "0.15em",
                  textTransform: "uppercase",
                  marginBottom: "15px",
                  fontWeight: "bold",
                  display: "flex",
                  alignItems: "center",
                  gap: "6px"
                }}
              >
                <svg
                  style={{ width: "16px", height: "16px", color: "var(--accent-primary)" }}
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth="1.8"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4"
                  />
                </svg>
                <span>LONDON HEADQUARTERS</span>
              </div>
              <h3
                style={{
                  fontSize: "22px",
                  color: "#1C1B18",
                  fontWeight: "600",
                  marginBottom: "15px",
                  fontFamily: "'Cormorant Garamond', serif"
                }}
              >
                {lang === "Cn" ? "倫敦設計工作室與體驗廳" : "London Design & Client Hub"}
              </h3>
              <p style={{ fontSize: "14px", color: "#7C7267", lineHeight: "1.6", marginBottom: "20px" }}>
                {lang === "Cn"
                  ? "座落於倫敦核心設計街區，負責全球合約傢俱 (Contract Furniture) 的前期概念策劃、物料板定案及歐洲嚴苛的消防法規（如 BS 5852 Crib 5）對接。我們是客戶與製造工廠之間的靈魂紐帶。"
                  : "Located in London's premier design district, coordinates custom material selection, FF&E consulting, and stringent European fire code compliance (BS 5852 Crib 5). The creative and compliance soul linking clients with engineering."}
              </p>
              <div
                style={{
                  fontSize: "12px",
                  color: "#7C7267",
                  fontWeight: "500",
                  display: "flex",
                  alignItems: "center",
                  gap: "6px"
                }}
              >
                <svg
                  style={{ width: "14px", height: "14px", color: "var(--accent-primary)" }}
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth="1.8"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"
                  />
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
                <span>56 Clerkenwell Road, London, EC1M 5PX</span>
              </div>
            </div>
            <div
              className="hero-image-container glass-card"
              style={{ height: "380px", overflow: "hidden", borderRadius: "12px" }}
            >
              <img
                src={IMAGES.blueprintIntake}
                alt="London Design Sketch"
                loading="lazy"
                decoding="async"
                className="hero-image-zoom"
                style={{ width: "100%", height: "100%", objectFit: "cover" }}
              />
            </div>
          </div>

          {/* Row 2: China (Image Left, Text Right) */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
              gap: "40px",
              alignItems: "center"
            }}
          >
            <div
              className="hero-image-container glass-card"
              style={{
                height: "380px",
                overflow: "hidden",
                borderRadius: "12px",
                order: window.innerWidth < 768 ? 2 : 0
              }}
            >
              <img
                src={IMAGES.workflowPhases}
                alt="High Precision Manufacturing"
                loading="lazy"
                decoding="async"
                className="hero-image-zoom"
                style={{ width: "100%", height: "100%", objectFit: "cover" }}
              />
            </div>
            <div
              style={{
                background: "#FAF9F6",
                borderRadius: "12px",
                padding: "40px",
                border: "1px solid rgba(124, 114, 103, 0.1)",
                height: "100%",
                display: "flex",
                flexDirection: "column",
                justifyContent: "center"
              }}
            >
              <div
                style={{
                  fontSize: "11px",
                  color: "#7C7267",
                  letterSpacing: "0.15em",
                  textTransform: "uppercase",
                  marginBottom: "15px",
                  fontWeight: "bold",
                  display: "flex",
                  alignItems: "center",
                  gap: "6px"
                }}
              >
                <svg
                  style={{ width: "16px", height: "16px", color: "var(--accent-primary)" }}
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth="1.8"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"
                  />
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
                <span>INTELLIGENT MANUFACTURING</span>
              </div>
              <h3
                style={{
                  fontSize: "22px",
                  color: "#1C1B18",
                  fontWeight: "600",
                  marginBottom: "15px",
                  fontFamily: "'Cormorant Garamond', serif"
                }}
              >
                {lang === "Cn" ? "中國高精尖製造合作基地" : "High-Precision Manufacturing base"}
              </h3>
              <p style={{ fontSize: "14px", color: "#7C7267", lineHeight: "1.6", marginBottom: "20px" }}>
                {lang === "Cn"
                  ? "分布于广东佛山与东莞的合约家具制造基地，将老师傅的手工经验与高精密 CNC、二维码图纸定位结合，让每件成品与 CAD 图纸准确吻合。"
                  : "Our Foshan and Dongguan manufacturing base combines experienced craftsmanship with CNC production and QR-linked drawings, keeping every piece aligned with its approved CAD specification."}
              </p>
              <div
                style={{
                  fontSize: "12px",
                  color: "#7C7267",
                  fontWeight: "500",
                  display: "flex",
                  alignItems: "center",
                  gap: "6px"
                }}
              >
                <svg
                  style={{ width: "14px", height: "14px", color: "var(--accent-primary)" }}
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth="1.8"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"
                  />
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
                <span>Longjiang Furniture Hub, Shunde, Guangdong, China</span>
              </div>
            </div>
          </div>
        </div>

        {/* Values and Global Logistics Network */}
        <div
          style={{
            background: "#FAF9F6",
            borderRadius: "12px",
            padding: "40px",
            border: "1px solid rgba(124, 114, 103, 0.1)"
          }}
        >
          <h3
            style={{
              fontSize: "24px",
              color: "#1C1B18",
              fontWeight: "600",
              marginBottom: "20px",
              textAlign: "center",
              fontFamily: "'Cormorant Garamond', serif",
              letterSpacing: "1px"
            }}
          >
            {lang === "Cn" ? "我們的核心承諾" : "Our B2B Commitments"}
          </h3>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
              gap: "30px",
              marginTop: "30px"
            }}
          >
            <div style={{ textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center" }}>
              <svg
                style={{ width: "32px", height: "32px", color: "var(--accent-primary)", marginBottom: "15px" }}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="1.5"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
                />
              </svg>
              <h4 style={{ fontSize: "16px", fontWeight: "600", color: "#1C1B18", marginBottom: "8px" }}>
                {lang === "Cn" ? "商業機密安全" : "IP & Commercial Security"}
              </h4>
              <p style={{ fontSize: "13px", color: "#7C7267", margin: 0, lineHeight: "1.5" }}>
                {lang === "Cn"
                  ? "所有定製藍圖、BOM表與詢價細節受帳號 hard-gated 門檻保護，嚴防設計外洩。"
                  : "All drawings, BOMs and bids are hard-gated to prevent commercial leaks."}
              </p>
            </div>
            <div style={{ textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center" }}>
              <svg
                style={{ width: "32px", height: "32px", color: "var(--accent-primary)", marginBottom: "15px" }}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="1.5"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M17.657 18.657A8 8 0 016.343 7.343S7 9 9 10c0-2 .5-5 2.986-7C14 5 16.09 5.777 17.656 7.343A7.975 7.975 0 0120 13a7.975 7.975 0 01-2.343 5.657z"
                />
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M9.879 16.121A3 3 0 1012.01 11c0 1.11-.277 3.06-1.552 4.121z"
                />
              </svg>
              <h4 style={{ fontSize: "16px", fontWeight: "600", color: "#1C1B18", marginBottom: "8px" }}>
                {lang === "Cn" ? "100% 英國 Crib 5 合規" : "100% Crib 5 Fire Compliance"}
              </h4>
              <p style={{ fontSize: "13px", color: "#7C7267", margin: 0, lineHeight: "1.5" }}>
                {lang === "Cn"
                  ? "核對材料消防資質，全自動卡點硬阻攔不合規物料，護航商業交付。"
                  : "Automated material compliance checks prevent non-compliant materials from being shipped."}
              </p>
            </div>
            <div style={{ textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center" }}>
              <svg
                style={{ width: "32px", height: "32px", color: "var(--accent-primary)", marginBottom: "15px" }}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="1.5"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"
                />
              </svg>
              <h4 style={{ fontSize: "16px", fontWeight: "600", color: "#1C1B18", marginBottom: "8px" }}>
                {lang === "Cn" ? "自動生成圖紙" : "Auto Blueprint Generation"}
              </h4>
              <p style={{ fontSize: "13px", color: "#7C7267", margin: 0, lineHeight: "1.5" }}>
                {lang === "Cn"
                  ? "深度解析草圖，平面/立面/剖面圖紙為每一件產品自動精確生成與歸檔。"
                  : "Sketches are auto-parsed into geometric CAD specs and archived."}
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderContactBlock = () => {
    return <ContactBlock lang={lang} contactMessage={contactMessage} setContactMessage={setContactMessage} />;
  };

  const renderProjectDetailModal = () => {
    return (
      <ProjectDetailModal
        lang={lang}
        selectedProject={selectedProject}
        setSelectedProject={setSelectedProject}
        setContactMessage={setContactMessage}
        setMarketingTab={setMarketingTab}
      />
    );
  };

  const renderFooter = () => {
    return <Footer lang={lang} setCurrentStageView={setCurrentStageView} setMarketingTab={setMarketingTab} />;
  };

  console.log("=== APP RENDER STATEMENT REACHED ===");
  const appContent = (
    <div
      className={`crafton-app view-${currentView.toLowerCase()}`}
      data-view={currentView}
      lang={lang === "Cn" ? "zh-CN" : "en"}
    >
      {/* Supabase Connection Drawer */}
      {showDbConfig && import.meta.env.DEV && (
        <div
          className="animate-fade-in"
          style={{
            background: "#FFFFFF",
            borderBottom: "1px solid var(--glass-border)",
            padding: "2.5rem 2rem",
            position: "relative",
            zIndex: 1000,
            boxShadow: "0 10px 30px rgba(28,27,24,0.05)"
          }}
        >
          <div style={{ maxWidth: "800px", margin: "0 auto" }}>
            <div
              style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.5rem" }}
            >
              <h3 style={{ fontFamily: "var(--font-tech)", color: "var(--text-primary)", margin: 0 }}>
                🔌 Supabase 實時數據庫連接 (Live Database Sync)
              </h3>
              <button
                onClick={() => setShowDbConfig(false)}
                style={{
                  background: "none",
                  border: "none",
                  color: "var(--text-secondary)",
                  cursor: "pointer",
                  fontSize: "1.2rem"
                }}
              >
                ✕
              </button>
            </div>

            <p
              style={{ fontSize: "0.85rem", color: "var(--text-secondary)", marginBottom: "1.5rem", lineHeight: "1.6" }}
            >
              {lang === "Cn"
                ? "連接到您的 Supabase 實時雲數據庫。系統將直接從 projects, specifications 和 agent_logs 數據表中讀取和實時寫入數據。如果斷開，將優雅降級到本地模擬數據。"
                : "Connect to your live Supabase cloud database. The prototype will dynamically read and write records to your projects, specifications, and agent_logs tables. Falls back to local mockup data if disconnected."}
            </p>

            {isSupabaseConfiguredByEnv && (
              <p
                style={{
                  fontSize: "0.78rem",
                  color: "var(--text-secondary)",
                  marginBottom: "1.25rem",
                  lineHeight: "1.5"
                }}
              >
                Supabase is configured by deployment environment variables. Update VITE_SUPABASE_URL and
                VITE_SUPABASE_ANON_KEY on the server to change the permanent connection.
              </p>
            )}

            <form onSubmit={handleSaveDbConfig} style={{ display: "flex", flexDirection: "column", gap: "1.2rem" }}>
              <div style={{ display: "flex", flexDirection: "column", gap: "0.4rem" }}>
                <label
                  style={{
                    fontSize: "0.75rem",
                    color: "var(--accent-cyan)",
                    fontFamily: "var(--font-tech)",
                    letterSpacing: "1px"
                  }}
                >
                  SUPABASE PROJECT URL
                </label>
                <input
                  type="text"
                  className="chat-input"
                  placeholder="https://your-project-id.supabase.co"
                  value={dbUrl}
                  onChange={(e) => setDbUrl(e.target.value)}
                  readOnly={isSupabaseConfiguredByEnv}
                  style={{
                    width: "100%",
                    background: "#FFFFFF",
                    padding: "0.6rem",
                    border: "1px solid var(--glass-border)",
                    color: "var(--text-primary)",
                    borderRadius: "2px"
                  }}
                />
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "0.4rem" }}>
                <label
                  style={{
                    fontSize: "0.75rem",
                    color: "var(--accent-cyan)",
                    fontFamily: "var(--font-tech)",
                    letterSpacing: "1px"
                  }}
                >
                  SUPABASE ANON KEY
                </label>
                <input
                  type="password"
                  className="chat-input"
                  placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
                  value={dbKey}
                  onChange={(e) => setDbKey(e.target.value)}
                  readOnly={isSupabaseConfiguredByEnv}
                  style={{
                    width: "100%",
                    background: "#FFFFFF",
                    padding: "0.6rem",
                    border: "1px solid var(--glass-border)",
                    color: "var(--text-primary)",
                    borderRadius: "2px"
                  }}
                />
              </div>

              {dbError && (
                <div
                  style={{
                    color: "var(--accent-red)",
                    fontSize: "0.8rem",
                    background: "rgba(255, 76, 76, 0.08)",
                    padding: "0.8rem",
                    borderRadius: "6px",
                    border: "1px solid var(--accent-red)",
                    fontFamily: "var(--font-tech)"
                  }}
                >
                  ⚠️ ERROR: {dbError}
                </div>
              )}

              <div style={{ display: "flex", gap: "1rem", marginTop: "0.5rem" }}>
                <button type="submit" className="btn-premium" disabled={dbLoading} style={{ padding: "0.6rem 1.5rem" }}>
                  {dbLoading ? "Testing..." : "Save & Sync Live Database"}
                </button>
                {dbConnected && (
                  <>
                    <button
                      type="button"
                      className="btn-premium"
                      style={{
                        background: "linear-gradient(135deg, var(--accent-orange) 0%, #B8836C 100%)",
                        borderColor: "transparent",
                        color: "white",
                        padding: "0.6rem 1.5rem"
                      }}
                      onClick={handleForceSeed}
                      disabled={dbLoading}
                    >
                      {dbLoading
                        ? lang === "Cn"
                          ? "處理中..."
                          : "Processing..."
                        : lang === "Cn"
                          ? "⚡️ 強制重新播種數據"
                          : "⚡️ Force Re-Seed Database"}
                    </button>
                    {!isSupabaseConfiguredByEnv && (
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{
                          borderColor: "var(--accent-red)",
                          color: "var(--accent-red)",
                          padding: "0.6rem 1.5rem"
                        }}
                        onClick={() => {
                          setDbUrl("");
                          setDbKey("");
                          safeRemoveItem("supabase_url");
                          safeRemoveItem("supabase_key");
                          setDbConnected(false);
                          setOrder(JSON.parse(JSON.stringify(mockData.initialOrder)));
                          setLogs(JSON.parse(JSON.stringify(mockData.changeLogs)));
                          setCurrentStageIndex(0);
                        }}
                      >
                        Disconnect
                      </button>
                    )}
                  </>
                )}
              </div>
            </form>
          </div>
        </div>
      )}

      <SiteNavigation
        lang={lang}
        user={user}
        currentView={currentView}
        marketingTab={marketingTab}
        onLanguageToggle={handleLangToggle}
        onMarketingNavigate={(tab) => {
          setCurrentStageView("Marketing");
          setMarketingTab(tab);
        }}
        onPortalOpen={() => {
          if (isSupplierUser) {
            setCurrentStageView("SupplierPortal");
          } else {
            setCurrentStageView("ClientPortal");
            setClientPortalTab("Tracker");
          }
        }}
        onBackofficeOpen={openBackofficeOverview}
        onSignIn={() => {
          setAuthMode("login");
          setShowAuthGate(true);
        }}
        onStartProject={() => {
          setAuthMode("signup");
          setShowAuthGate(true);
        }}
        onSignOut={handleAuthLogout}
      />

      {dbError && !dbReachable && import.meta.env.DEV && (
        <div
          className="animate-fade-in"
          style={{
            background: "rgba(166, 132, 128, 0.95)",
            color: "#ffffff",
            padding: "1rem 2rem",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            fontSize: "0.85rem",
            fontFamily: "var(--font-tech)",
            borderBottom: "1px solid #FAF9F6",
            gap: "1.5rem",
            zIndex: 999,
            position: "relative"
          }}
        >
          <div>
            ⚠️{" "}
            <strong>
              {lang === "Cn" ? "Supabase 同步 / 播種錯誤 (Seeding Error):" : "Supabase Sync / Seeding Error:"}
            </strong>{" "}
            {dbError}
          </div>
          <button
            style={{
              background: "rgba(255, 255, 255, 0.15)",
              border: "1px solid #ffffff",
              color: "#ffffff",
              padding: "0.4rem 1rem",
              borderRadius: "2px",
              cursor: "pointer",
              fontSize: "0.75rem",
              textTransform: "uppercase",
              letterSpacing: "1px"
            }}
            onClick={() => setShowDbConfig(true)}
          >
            {lang === "Cn" ? "點擊排查配置 / Troubleshoot" : "Troubleshoot Config"}
          </button>
        </div>
      )}

      {/* VIEW 1: Web Marketing Portal */}
      {currentView === "Marketing" && (
        <div
          className={`crafton-marketing animate-fade-in ${marketingTab === "Overview" ? "home-reference-host" : ""}`}
          style={{ paddingBottom: "4rem" }}
        >
          {marketingTab === "Overview" && (
            <CraftonHomepage
              onStartOrder={() => {
                if (user) {
                  setCurrentStageView("ClientPortal");
                  setClientPortalTab("Intake");
                } else {
                  setAuthMode("signup");
                  setShowAuthGate(true);
                }
              }}
              onOpenCollection={(product) => {
                setSetFurnitureCategory(product?.category || "all");
                setSetFurnitureProduct(product?.id || "");
                setMarketingTab("SetFurniture");
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              onFactoryApply={() => {
                setContactMessage("I would like to apply to join The Crafton factory network.");
                setMarketingTab("Contact");
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
            />
          )}

          {marketingTab === "LegacyOverview" && (
            <>
              {/* Asymmetrical Editorial Split-Screen Magazine Hero */}
              <div
                className="crafton-hero animate-editorial-slide-up"
                style={{
                  display: "grid",
                  gridTemplateColumns: "1.2fr 1fr",
                  gap: "4rem",
                  alignItems: "center",
                  maxWidth: "1200px",
                  margin: "0 auto",
                  padding: "6rem 2rem 4rem 2rem"
                }}
              >
                {/* Left: Typography Editorial Block */}
                <div
                  className="crafton-hero-copy"
                  style={{ display: "flex", flexDirection: "column", textAlign: "left" }}
                >
                  <div
                    style={{
                      fontSize: "0.75rem",
                      fontWeight: "600",
                      letterSpacing: "2px",
                      color: "var(--accent-muted)",
                      textTransform: "uppercase",
                      marginBottom: "1rem",
                      fontFamily: "var(--font-sans)"
                    }}
                  >
                    EST. 2021 | BESPOKE B2B CONTRACT ATELIER
                  </div>

                  <img className="crafton-hero-logo" src="/thecrafton-assets/thecrafton-logo.png" alt="The Crafton" />

                  {lang === "Cn" ? (
                    <h1
                      style={{
                        fontFamily: "var(--font-tech)",
                        fontSize: "3.2rem",
                        fontWeight: "300",
                        lineHeight: "1.15",
                        color: "var(--text-primary)",
                        marginBottom: "1.8rem",
                        letterSpacing: "-0.5px"
                      }}
                    >
                      <span
                        style={{
                          fontSize: "1.8rem",
                          color: "var(--text-secondary)",
                          fontStyle: "italic",
                          fontFamily: "var(--font-tech)"
                        }}
                      >
                        意式極簡 · 專屬高端合約家具與軟裝製造
                      </span>
                    </h1>
                  ) : (
                    <h1
                      style={{
                        fontFamily: "var(--font-tech)",
                        fontSize: "3.4rem",
                        fontWeight: "300",
                        lineHeight: "1.15",
                        color: "var(--text-primary)",
                        marginBottom: "1.8rem",
                        textTransform: "uppercase",
                        letterSpacing: "-1px"
                      }}
                    >
                      <span
                        style={{
                          fontSize: "2rem",
                          textTransform: "none",
                          color: "var(--text-secondary)",
                          fontStyle: "italic",
                          fontFamily: "var(--font-tech)"
                        }}
                      >
                        Makers of High-End Contract Furniture
                      </span>
                    </h1>
                  )}

                  <p
                    style={{
                      fontSize: "1.02rem",
                      color: "var(--text-secondary)",
                      marginBottom: "2.5rem",
                      lineHeight: "1.8",
                      fontWeight: "300",
                      fontFamily: "var(--font-sans)"
                    }}
                  >
                    {lang === "Cn"
                      ? "我們為全球高端商業項目與頂奢豪宅量身定製、設計並製造 B2B 合約家具。精準圖紙與自動化工程規格書在您的專屬雲端工作坊（Client Portal）中實時同步，以匠人匠心與阻尼動效致敬意式極簡美學。"
                      : "We engineer, refine and manufacture bespoke contract furniture to your exact specifications. Autogenous engineering blueprints, real-time bid evaluations, and strict Crib 5 fire compliances sync dynamically in your digital Client Portal."}
                  </p>

                  <div style={{ display: "flex", gap: "1.2rem", justifyContent: "flex-start" }}>
                    <button
                      className="btn-premium"
                      style={{
                        padding: "0.8rem 2rem",
                        fontSize: "0.85rem",
                        fontWeight: "600",
                        letterSpacing: "1px",
                        textTransform: "uppercase"
                      }}
                      onClick={() => {
                        if (user) {
                          setCurrentStageView("ClientPortal");
                          setClientPortalTab("Intake");
                        } else {
                          setAuthMode("signup");
                          setShowAuthGate(true);
                        }
                      }}
                    >
                      {lang === "Cn" ? "启动项目并整理规格" : "Start Project & Prepare Specifications"}
                    </button>
                  </div>
                </div>

                {/* Right: Asymmetric Showroom Image Card backed by a Travertine panel */}
                <div
                  className="hero-image-container"
                  style={{
                    position: "relative",
                    paddingRight: "15px",
                    paddingBottom: "15px",
                    display: "flex",
                    justifyContent: "center"
                  }}
                >
                  {/* Travertine-stone offset background panel */}
                  <div
                    style={{
                      position: "absolute",
                      right: "0",
                      bottom: "0",
                      width: "100%",
                      height: "100%",
                      backgroundColor: "var(--bg-tertiary)",
                      zIndex: 1,
                      borderRadius: "6px",
                      transform: "translate(10px, 10px)"
                    }}
                  ></div>
                  {/* Actual image container with border and zoom */}
                  <div
                    className="glass-card"
                    style={{
                      position: "relative",
                      zIndex: 2,
                      overflow: "hidden",
                      borderRadius: "6px",
                      aspectRatio: "1/1.1",
                      width: "100%",
                      border: "1px solid var(--glass-border)",
                      boxShadow: "var(--glass-shadow)",
                      transform: "translateY(0px)"
                    }}
                  >
                    <img
                      loading="lazy"
                      decoding="async"
                      className="hero-image-zoom"
                      src="/thecrafton-assets/crafton-hero-interior.jpg"
                      alt="A curated contract furniture interior by The Crafton"
                      style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                    />
                    {/* Editorial Model Tag */}
                    <div
                      style={{
                        position: "absolute",
                        top: "20px",
                        left: "20px",
                        background: "rgba(250, 247, 242, 0.9)",
                        backdropFilter: "blur(10px)",
                        padding: "0.4rem 0.8rem",
                        fontSize: "0.65rem",
                        fontWeight: "600",
                        letterSpacing: "1.5px",
                        textTransform: "uppercase",
                        color: "var(--accent-primary)",
                        borderRadius: "2px",
                        border: "1px solid var(--glass-border)"
                      }}
                    >
                      CURATED ENVIRONMENTS
                    </div>
                    {/* Subtext info overlay at bottom of image */}
                    <div
                      style={{
                        position: "absolute",
                        bottom: "0",
                        left: "0",
                        right: "0",
                        background: "linear-gradient(to top, rgba(26,25,24,0.85) 0%, rgba(26,25,24,0) 100%)",
                        padding: "2.5rem 1.5rem 1.5rem 1.5rem",
                        color: "#ffffff",
                        textAlign: "left"
                      }}
                    >
                      <div
                        style={{
                          fontFamily: "var(--font-tech)",
                          fontSize: "1.35rem",
                          fontWeight: "400",
                          letterSpacing: "0.5px"
                        }}
                      >
                        Selected work — build-to-rent
                      </div>
                      <div
                        style={{
                          fontSize: "0.65rem",
                          opacity: "0.8",
                          marginTop: "5px",
                          letterSpacing: "1px",
                          textTransform: "uppercase",
                          fontFamily: "var(--font-sans)"
                        }}
                      >
                        Designed · made · delivered
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* SECTION: Tell Us What You Need */}
              <div
                className="animate-editorial-slide-up"
                style={{
                  maxWidth: "1200px",
                  margin: "8rem auto 4rem auto",
                  padding: "0 2rem",
                  textAlign: "center"
                }}
              >
                <h2
                  style={{
                    fontSize: "3rem",
                    fontFamily: "var(--font-tech)",
                    color: "var(--text-primary)",
                    fontWeight: "300",
                    letterSpacing: "0.01em",
                    marginBottom: "1.2rem"
                  }}
                >
                  {lang === "Cn" ? (
                    <>
                      告訴我們您的<strong>需求。</strong>
                    </>
                  ) : (
                    <>
                      Tell us <em>what you need.</em>
                    </>
                  )}
                </h2>
                <p
                  style={{
                    fontSize: "0.98rem",
                    color: "var(--text-secondary)",
                    fontFamily: "var(--font-sans)",
                    fontWeight: "300",
                    lineHeight: "1.8",
                    maxWidth: "850px",
                    margin: "0 auto 4rem auto"
                  }}
                >
                  {lang === "Cn"
                    ? "无论资料以何种文件格式存在，我们都能接手并整理成结构化项目规格书。"
                    : "However it lives in your filing system, we'll take it from there and structure it into a clear project brief."}
                </p>

                {/* 4 Cards Grid */}
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))",
                    gap: "1.5rem",
                    marginBottom: "2rem"
                  }}
                >
                  {/* Card 1 */}
                  <div
                    className="glass-card"
                    style={{
                      border: "1px dashed rgba(124, 114, 103, 0.3)",
                      padding: "2.5rem 1.5rem",
                      borderRadius: "6px",
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "space-between",
                      cursor: "pointer",
                      transition: "transform 0.3s ease, box-shadow 0.3s ease"
                    }}
                    onClick={() => {
                      if (user) {
                        setCurrentStageView("ClientPortal");
                        setClientPortalTab("Intake");
                      } else {
                        setAuthMode("signup");
                        setShowAuthGate(true);
                      }
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.transform = "translateY(-4px)";
                      e.currentTarget.style.boxShadow = "0 12px 24px rgba(124, 114, 103, 0.08)";
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.transform = "translateY(0)";
                      e.currentTarget.style.boxShadow = "none";
                    }}
                  >
                    <div>
                      <span
                        style={{
                          fontSize: "0.72rem",
                          color: "var(--accent-muted)",
                          letterSpacing: "0.1em",
                          fontFamily: "var(--font-sans)",
                          display: "block",
                          marginBottom: "1.2rem"
                        }}
                      >
                        No. 01
                      </span>
                      <div
                        style={{
                          width: "56px",
                          height: "56px",
                          borderRadius: "50%",
                          backgroundColor: "rgba(124, 114, 103, 0.05)",
                          border: "1px solid rgba(124, 114, 103, 0.15)",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          margin: "0 auto 1.5rem auto"
                        }}
                      >
                        <svg
                          style={{ width: "22px", height: "24px", stroke: "var(--accent-primary)", fill: "none" }}
                          viewBox="0 0 24 24"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
                          <polyline points="14 2 14 8 20 8" />
                          <line x1="16" y1="13" x2="8" y2="13" />
                          <line x1="16" y1="17" x2="8" y2="17" />
                        </svg>
                      </div>
                      <h4
                        style={{
                          fontFamily: "var(--font-tech)",
                          fontSize: "1.2rem",
                          fontWeight: "400",
                          color: "var(--text-primary)",
                          marginBottom: "0.8rem"
                        }}
                      >
                        {lang === "Cn" ? (
                          <>
                            上傳 <em>PDF 文件</em>
                          </>
                        ) : (
                          <>
                            Upload a <em>PDF</em>
                          </>
                        )}
                      </h4>
                      <p
                        style={{
                          fontSize: "0.82rem",
                          color: "var(--text-secondary)",
                          lineHeight: "1.6",
                          fontWeight: "300",
                          minHeight: "40px"
                        }}
                      >
                        {lang === "Cn"
                          ? "設計規格書、招標書或單頁簡報，拖拽直接導入。"
                          : "A spec sheet, a tender pack, a single-page brief. Drop it in."}
                      </p>
                    </div>

                    <div>
                      {/* Interactive Mock Form */}
                      <div
                        style={{
                          background: "#ffffff",
                          border: "1px solid rgba(124,114,103,0.12)",
                          borderRadius: "4px",
                          padding: "1rem",
                          marginTop: "1.5rem",
                          boxShadow: "0 4px 12px rgba(26,25,24,0.02)",
                          textAlign: "left"
                        }}
                      >
                        <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
                          <div
                            style={{
                              height: "6px",
                              width: "35%",
                              background: "rgba(124,114,103,0.3)",
                              borderRadius: "2px"
                            }}
                          ></div>
                          <div
                            style={{
                              height: "6px",
                              width: "75%",
                              background: "rgba(124,114,103,0.15)",
                              borderRadius: "2px"
                            }}
                          ></div>
                          <div
                            style={{
                              border: "1px solid rgba(124,114,103,0.1)",
                              borderRadius: "3px",
                              height: "22px",
                              display: "flex",
                              alignItems: "center",
                              padding: "0 0.4rem",
                              background: "#FAF7F2"
                            }}
                          >
                            <div
                              style={{
                                height: "5px",
                                width: "45%",
                                background: "rgba(124,114,103,0.2)",
                                borderRadius: "1px"
                              }}
                            ></div>
                          </div>
                          <div
                            style={{
                              border: "1px dashed var(--accent-primary)",
                              borderRadius: "3px",
                              height: "36px",
                              display: "flex",
                              flexDirection: "column",
                              alignItems: "center",
                              justifyContent: "center",
                              background: "rgba(124,114,103,0.02)"
                            }}
                          >
                            <svg
                              style={{
                                width: "12px",
                                height: "12px",
                                stroke: "var(--accent-primary)",
                                fill: "none",
                                marginBottom: "2px"
                              }}
                              viewBox="0 0 24 24"
                              strokeWidth="2"
                            >
                              <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M17 8l-5-5-5 5M12 3v12" />
                            </svg>
                            <span style={{ fontSize: "0.5rem", color: "var(--text-muted)" }}>Drop PDF Here</span>
                          </div>
                        </div>
                      </div>

                      <span
                        className="card-link"
                        style={{
                          fontFamily: "var(--font-sans)",
                          fontSize: "0.72rem",
                          fontWeight: "700",
                          letterSpacing: "1.5px",
                          textTransform: "uppercase",
                          color: "var(--accent-primary)",
                          borderBottom: "1.5px solid rgba(124, 114, 103, 0.2)",
                          paddingBottom: "4px",
                          display: "inline-block",
                          marginTop: "1.5rem",
                          transition: "all 0.3s ease"
                        }}
                      >
                        {lang === "Cn" ? "選擇檔案 →" : "CHOOSE FILE →"}
                      </span>
                    </div>
                  </div>

                  {/* Card 2 (Highlighted Dark Card) */}
                  <div
                    style={{
                      backgroundColor: "#1C1B1A",
                      color: "#FAF7F2",
                      padding: "2.5rem 1.5rem",
                      borderRadius: "6px",
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "space-between",
                      cursor: "pointer",
                      boxShadow: "0 15px 35px rgba(26, 25, 24, 0.15)",
                      transition: "transform 0.3s ease, box-shadow 0.3s ease"
                    }}
                    onClick={() => {
                      if (user) {
                        setCurrentStageView("ClientPortal");
                        setClientPortalTab("Intake");
                      } else {
                        setAuthMode("signup");
                        setShowAuthGate(true);
                      }
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.transform = "translateY(-4px)";
                      e.currentTarget.style.boxShadow = "0 20px 40px rgba(26, 25, 24, 0.25)";
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.transform = "translateY(0)";
                      e.currentTarget.style.boxShadow = "0 15px 35px rgba(26, 25, 24, 0.15)";
                    }}
                  >
                    <div>
                      <span
                        style={{
                          fontSize: "0.72rem",
                          color: "#C5B4A5",
                          opacity: "0.7",
                          letterSpacing: "0.1em",
                          fontFamily: "var(--font-sans)",
                          display: "block",
                          marginBottom: "1.2rem"
                        }}
                      >
                        No. 02
                      </span>
                      <div
                        style={{
                          width: "56px",
                          height: "56px",
                          borderRadius: "50%",
                          backgroundColor: "var(--accent-primary)",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          margin: "0 auto 1.5rem auto"
                        }}
                      >
                        <svg
                          style={{ width: "22px", height: "22px", stroke: "#ffffff", fill: "none" }}
                          viewBox="0 0 24 24"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                          <line x1="9" y1="3" x2="9" y2="21" />
                          <line x1="15" y1="3" x2="15" y2="21" />
                          <line x1="3" y1="9" x2="21" y2="9" />
                          <line x1="3" y1="15" x2="21" y2="15" />
                        </svg>
                      </div>
                      <h4
                        style={{
                          fontFamily: "var(--font-tech)",
                          fontSize: "1.2rem",
                          fontWeight: "300",
                          color: "#ffffff",
                          marginBottom: "0.8rem"
                        }}
                      >
                        {lang === "Cn" ? (
                          <>
                            Excel <em>彙總表</em>
                          </>
                        ) : (
                          <>
                            Excel <em>summary</em>
                          </>
                        )}
                      </h4>
                      <p
                        style={{
                          fontSize: "0.82rem",
                          color: "#C5B4A5",
                          opacity: "0.85",
                          lineHeight: "1.6",
                          fontWeight: "300",
                          minHeight: "40px"
                        }}
                      >
                        {lang === "Cn"
                          ? "包含產品清單、數量及規格尺寸的電子表格。"
                          : "A schedule of items, quantities and dimensions in a spreadsheet."}
                      </p>
                    </div>

                    <div>
                      {/* Interactive Dark Mock Form */}
                      <div
                        style={{
                          background: "rgba(255, 255, 255, 0.05)",
                          border: "1px solid rgba(255, 255, 255, 0.1)",
                          borderRadius: "4px",
                          padding: "1rem",
                          marginTop: "1.5rem",
                          textAlign: "left"
                        }}
                      >
                        <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
                          <div
                            style={{
                              height: "6px",
                              width: "40%",
                              background: "rgba(255, 255, 255, 0.3)",
                              borderRadius: "2px"
                            }}
                          ></div>
                          <div style={{ display: "flex", gap: "4px" }}>
                            <div
                              style={{
                                flex: 1,
                                height: "18px",
                                background: "rgba(255, 255, 255, 0.08)",
                                borderRadius: "2px",
                                border: "1px solid rgba(255, 255, 255, 0.05)"
                              }}
                            ></div>
                            <div
                              style={{
                                flex: 1,
                                height: "18px",
                                background: "rgba(255, 255, 255, 0.08)",
                                borderRadius: "2px",
                                border: "1px solid rgba(255, 255, 255, 0.05)"
                              }}
                            ></div>
                            <div
                              style={{
                                flex: 1,
                                height: "18px",
                                background: "rgba(255, 255, 255, 0.08)",
                                borderRadius: "2px",
                                border: "1px solid rgba(255, 255, 255, 0.05)"
                              }}
                            ></div>
                          </div>
                          <div
                            style={{
                              height: "18px",
                              background: "var(--accent-primary)",
                              borderRadius: "2px",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center"
                            }}
                          >
                            <div
                              style={{
                                height: "5px",
                                width: "35%",
                                background: "#ffffff",
                                opacity: 0.9,
                                borderRadius: "1px"
                              }}
                            ></div>
                          </div>
                        </div>
                      </div>

                      <span
                        className="card-link"
                        style={{
                          fontFamily: "var(--font-sans)",
                          fontSize: "0.72rem",
                          fontWeight: "700",
                          letterSpacing: "1.5px",
                          textTransform: "uppercase",
                          color: "var(--accent-secondary)",
                          borderBottom: "1.5px solid rgba(197, 180, 165, 0.4)",
                          paddingBottom: "4px",
                          display: "inline-block",
                          marginTop: "1.5rem",
                          transition: "all 0.3s ease"
                        }}
                      >
                        {lang === "Cn" ? "上傳表格 →" : "UPLOAD SHEET →"}
                      </span>
                    </div>
                  </div>

                  {/* Card 3 */}
                  <div
                    className="glass-card"
                    style={{
                      border: "1px dashed rgba(124, 114, 103, 0.3)",
                      padding: "2.5rem 1.5rem",
                      borderRadius: "6px",
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "space-between",
                      cursor: "pointer",
                      transition: "transform 0.3s ease, box-shadow 0.3s ease"
                    }}
                    onClick={() => {
                      if (user) {
                        setCurrentStageView("ClientPortal");
                        setClientPortalTab("Intake");
                      } else {
                        setAuthMode("signup");
                        setShowAuthGate(true);
                      }
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.transform = "translateY(-4px)";
                      e.currentTarget.style.boxShadow = "0 12px 24px rgba(124, 114, 103, 0.08)";
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.transform = "translateY(0)";
                      e.currentTarget.style.boxShadow = "none";
                    }}
                  >
                    <div>
                      <span
                        style={{
                          fontSize: "0.72rem",
                          color: "var(--accent-muted)",
                          letterSpacing: "0.1em",
                          fontFamily: "var(--font-sans)",
                          display: "block",
                          marginBottom: "1.2rem"
                        }}
                      >
                        No. 03
                      </span>
                      <div
                        style={{
                          width: "56px",
                          height: "56px",
                          borderRadius: "50%",
                          backgroundColor: "rgba(124, 114, 103, 0.05)",
                          border: "1px solid rgba(124, 114, 103, 0.15)",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          margin: "0 auto 1.5rem auto"
                        }}
                      >
                        <svg
                          style={{ width: "22px", height: "22px", stroke: "var(--accent-primary)", fill: "none" }}
                          viewBox="0 0 24 24"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="M12 20h9" />
                          <path d="M16.5 3.5a2.121 2.121 0 013 3L7 19l-4 1 1-4L16.5 3.5z" />
                        </svg>
                      </div>
                      <h4
                        style={{
                          fontFamily: "var(--font-tech)",
                          fontSize: "1.2rem",
                          fontWeight: "400",
                          color: "var(--text-primary)",
                          marginBottom: "0.8rem"
                        }}
                      >
                        {lang === "Cn" ? (
                          <>
                            文字<em>自由描述</em>
                          </>
                        ) : (
                          <>
                            Describe in <em>words</em>
                          </>
                        )}
                      </h4>
                      <p
                        style={{
                          fontSize: "0.82rem",
                          color: "var(--text-secondary)",
                          lineHeight: "1.6",
                          fontWeight: "300",
                          minHeight: "40px"
                        }}
                      >
                        {lang === "Cn"
                          ? "貼上電子郵件往來，直接輸入，或與我們語音交談。"
                          : "Paste an email thread, type it out, or talk us through it."}
                      </p>
                    </div>

                    <div>
                      {/* Interactive Mock Form */}
                      <div
                        style={{
                          background: "#ffffff",
                          border: "1px solid rgba(124,114,103,0.12)",
                          borderRadius: "4px",
                          padding: "1rem",
                          marginTop: "1.5rem",
                          boxShadow: "0 4px 12px rgba(26,25,24,0.02)",
                          textAlign: "left"
                        }}
                      >
                        <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
                          <div
                            style={{
                              height: "6px",
                              width: "45%",
                              background: "rgba(124,114,103,0.3)",
                              borderRadius: "2px"
                            }}
                          ></div>
                          <div
                            style={{
                              border: "1px solid rgba(124,114,103,0.1)",
                              borderRadius: "3px",
                              padding: "0.4rem",
                              background: "#FAF7F2"
                            }}
                          >
                            <div
                              style={{
                                height: "5px",
                                width: "90%",
                                background: "rgba(124,114,103,0.15)",
                                borderRadius: "1px",
                                marginBottom: "4px"
                              }}
                            ></div>
                            <div
                              style={{
                                height: "5px",
                                width: "75%",
                                background: "rgba(124,114,103,0.15)",
                                borderRadius: "1px",
                                marginBottom: "4px"
                              }}
                            ></div>
                            <div
                              style={{
                                height: "5px",
                                width: "50%",
                                background: "rgba(124,114,103,0.15)",
                                borderRadius: "1px"
                              }}
                            ></div>
                          </div>
                          <div
                            style={{
                              height: "18px",
                              background: "var(--accent-primary)",
                              borderRadius: "2px",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center"
                            }}
                          >
                            <div
                              style={{
                                height: "5px",
                                width: "35%",
                                background: "#ffffff",
                                opacity: 0.8,
                                borderRadius: "1px"
                              }}
                            ></div>
                          </div>
                        </div>
                      </div>

                      <span
                        className="card-link"
                        style={{
                          fontFamily: "var(--font-sans)",
                          fontSize: "0.72rem",
                          fontWeight: "700",
                          letterSpacing: "1.5px",
                          textTransform: "uppercase",
                          color: "var(--accent-primary)",
                          borderBottom: "1.5px solid rgba(124, 114, 103, 0.2)",
                          paddingBottom: "4px",
                          display: "inline-block",
                          marginTop: "1.5rem",
                          transition: "all 0.3s ease"
                        }}
                      >
                        {lang === "Cn" ? "打開編輯器 →" : "OPEN EDITOR →"}
                      </span>
                    </div>
                  </div>

                  {/* Card 4 */}
                  <div
                    className="glass-card"
                    style={{
                      border: "1px dashed rgba(124, 114, 103, 0.3)",
                      padding: "2.5rem 1.5rem",
                      borderRadius: "6px",
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "space-between",
                      cursor: "pointer",
                      transition: "transform 0.3s ease, box-shadow 0.3s ease"
                    }}
                    onClick={() => {
                      if (user) {
                        setCurrentStageView("ClientPortal");
                        setClientPortalTab("Intake");
                      } else {
                        setAuthMode("signup");
                        setShowAuthGate(true);
                      }
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.transform = "translateY(-4px)";
                      e.currentTarget.style.boxShadow = "0 12px 24px rgba(124, 114, 103, 0.08)";
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.transform = "translateY(0)";
                      e.currentTarget.style.boxShadow = "none";
                    }}
                  >
                    <div>
                      <span
                        style={{
                          fontSize: "0.72rem",
                          color: "var(--accent-muted)",
                          letterSpacing: "0.1em",
                          fontFamily: "var(--font-sans)",
                          display: "block",
                          marginBottom: "1.2rem"
                        }}
                      >
                        No. 04
                      </span>
                      <div
                        style={{
                          width: "56px",
                          height: "56px",
                          borderRadius: "50%",
                          backgroundColor: "rgba(124, 114, 103, 0.05)",
                          border: "1px solid rgba(124, 114, 103, 0.15)",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          margin: "0 auto 1.5rem auto"
                        }}
                      >
                        <svg
                          style={{ width: "22px", height: "22px", stroke: "var(--accent-primary)", fill: "none" }}
                          viewBox="0 0 24 24"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <circle cx="12" cy="12" r="10" />
                          <line x1="12" y1="8" x2="12" y2="16" />
                          <line x1="8" y1="12" x2="16" y2="12" />
                        </svg>
                      </div>
                      <h4
                        style={{
                          fontFamily: "var(--font-tech)",
                          fontSize: "1.2rem",
                          fontWeight: "400",
                          color: "var(--text-primary)",
                          marginBottom: "0.8rem"
                        }}
                      >
                        {lang === "Cn" ? (
                          <>
                            逐項<em>手動添加</em>
                          </>
                        ) : (
                          <>
                            Add <em>item by item</em>
                          </>
                        )}
                      </h4>
                      <p
                        style={{
                          fontSize: "0.82rem",
                          color: "var(--text-secondary)",
                          lineHeight: "1.6",
                          fontWeight: "300",
                          minHeight: "40px"
                        }}
                      >
                        {lang === "Cn"
                          ? "使用直觀的引導表單，一次建立一個產品的需求規格。"
                          : "Build the brief one product at a time using our guided form."}
                      </p>
                    </div>

                    <div>
                      {/* Interactive Mock Form */}
                      <div
                        style={{
                          background: "#ffffff",
                          border: "1px solid rgba(124,114,103,0.12)",
                          borderRadius: "4px",
                          padding: "1rem",
                          marginTop: "1.5rem",
                          boxShadow: "0 4px 12px rgba(26,25,24,0.02)",
                          textAlign: "left"
                        }}
                      >
                        <div style={{ display: "flex", flexDirection: "column", gap: "0.4rem" }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                            <div
                              style={{
                                height: "6px",
                                width: "30%",
                                background: "rgba(124,114,103,0.3)",
                                borderRadius: "2px"
                              }}
                            ></div>
                            <div
                              style={{
                                height: "10px",
                                width: "10px",
                                borderRadius: "50%",
                                background: "var(--accent-green)"
                              }}
                            ></div>
                          </div>
                          <div
                            style={{
                              height: "5px",
                              width: "85%",
                              background: "rgba(124,114,103,0.15)",
                              borderRadius: "2px"
                            }}
                          ></div>
                          <div
                            style={{
                              border: "1px solid rgba(124,114,103,0.1)",
                              borderRadius: "3px",
                              height: "18px",
                              background: "#FAF7F2"
                            }}
                          ></div>
                          <div
                            style={{
                              border: "1px solid rgba(124,114,103,0.1)",
                              borderRadius: "3px",
                              height: "18px",
                              background: "#FAF7F2"
                            }}
                          ></div>
                        </div>
                      </div>

                      <span
                        className="card-link"
                        style={{
                          fontFamily: "var(--font-sans)",
                          fontSize: "0.72rem",
                          fontWeight: "700",
                          letterSpacing: "1.5px",
                          textTransform: "uppercase",
                          color: "var(--accent-primary)",
                          borderBottom: "1.5px solid rgba(124, 114, 103, 0.2)",
                          paddingBottom: "4px",
                          display: "inline-block",
                          marginTop: "1.5rem",
                          transition: "all 0.3s ease"
                        }}
                      >
                        {lang === "Cn" ? "開始填寫 →" : "START FORM →"}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Set furniture is a standalone homepage section, not part of the intake cards. */}
              <SetFurnitureShowcase
                lang={lang}
                onSelectCategory={(categorySlug) => {
                  setSetFurnitureCategory(categorySlug);
                  setSetFurnitureProduct("");
                  setMarketingTab("SetFurniture");
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
              />

              {/* Integration: Material Studio Configurator */}
              <div style={{ maxWidth: "1200px", margin: "0 auto 4rem auto", padding: "0 2rem" }}>
                <MaterialStudio
                  lang={lang}
                  selectedFabric={selectedFabric}
                  selectedLeg={selectedLeg}
                  configuratorCrib5Blocked={configuratorCrib5Blocked}
                  handleFabricSelect={handleFabricSelect}
                  handleLegSelect={handleLegSelect}
                />
              </div>

              {/* SECTION 1: 意式高定材质微观画廊 (The Digital Swatches Studio) */}
              <div
                className="animate-editorial-slide-up"
                style={{
                  maxWidth: "1200px",
                  margin: "6rem auto 6rem auto",
                  padding: "0 2rem",
                  textAlign: "left"
                }}
              >
                <span
                  style={{
                    fontSize: "0.72rem",
                    color: "#7C7267",
                    letterSpacing: "0.2em",
                    textTransform: "uppercase",
                    fontFamily: "var(--font-sans)",
                    display: "block",
                    marginBottom: "0.6rem"
                  }}
                >
                  {lang === "Cn" ? "意式高定材質微觀畫廊" : "EXQUISITE MATERIAL ATELIER"}
                </span>
                <h2
                  style={{
                    fontSize: "2.4rem",
                    fontFamily: "var(--font-tech)",
                    color: "var(--text-primary)",
                    fontWeight: "300",
                    marginBottom: "1rem",
                    letterSpacing: "0.02em"
                  }}
                >
                  {lang === "Cn" ? "觸摸微觀細節，感知意式匠心。" : "Touch the details. Feel the craft."}
                </h2>
                <p
                  style={{
                    fontSize: "0.95rem",
                    color: "var(--text-secondary)",
                    fontFamily: "var(--font-sans)",
                    fontWeight: "300",
                    lineHeight: "1.7",
                    maxWidth: "750px",
                    marginBottom: "3rem"
                  }}
                >
                  {lang === "Cn"
                    ? "高端合約採購本質上是對材質細節與安全性的考量。我們甄選符合最高標準的可持續硬木、拉絲金屬以及 BS 5852 Crib 5 消防阻燃面料，在您的專属雲端展廳中微觀呈現。"
                    : "Contract sourcing is defined by the integrity of materials. Explore our curated library of FSC sustainable hardwoods, sand-polished metals, and Crib 5 certified textiles in high-fidelity digital macro."}
                </p>

                {/* Swatches Grid Split-screen */}
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "minmax(280px, 1fr) 1.5fr",
                    gap: "3rem",
                    alignItems: "start"
                  }}
                >
                  {/* Left Selector List */}
                  <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
                    {[
                      {
                        id: "nubuck",
                        nameCn: "意大利磨砂 Nubuck 皮革",
                        nameEn: "Tuscan Nubuck Leather",
                        color: "#B05B43",
                        subCn: "頂奢皮藝 · 消防合規",
                        subEn: "CRIB 5 FLAMMABILITY SECURED"
                      },
                      {
                        id: "linen",
                        nameCn: "比利時頂級雨露麻",
                        nameEn: "Belgian Dew-Retted Linen",
                        color: "#E5DEC9",
                        subCn: "環保面料 · 粗克重防霉",
                        subEn: "100% ORGANIC CERTIFIED"
                      },
                      {
                        id: "gold",
                        nameCn: "陽極氧化手磨香檳拉絲金",
                        nameEn: "Anodized Champagne Bronze",
                        color: "#C5B4A5",
                        subCn: "陽極氧化 · 無縫手磨拋光",
                        subEn: "FINGERPRINT-RESISTANT SUS304"
                      },
                      {
                        id: "walnut",
                        nameCn: "北美特級實心黑胡桃木",
                        nameEn: "FAS American Black Walnut",
                        color: "#5C4B40",
                        subCn: "FSC可持續硬木 · 真空窑干",
                        subEn: "8% MOISTURE WATER SECURED"
                      }
                    ].map((sw) => {
                      const isActive = activeSwatch === sw.id;
                      return (
                        <div
                          key={sw.id}
                          onClick={() => setActiveSwatch(sw.id)}
                          style={{
                            padding: "1.2rem 1.5rem",
                            background: isActive ? "var(--bg-secondary)" : "transparent",
                            border: isActive ? "1px solid var(--accent-primary)" : "1px solid var(--glass-border)",
                            borderRadius: "4px",
                            cursor: "pointer",
                            display: "flex",
                            alignItems: "center",
                            gap: "1.2rem",
                            transition: "all 0.3s cubic-bezier(0.16, 1, 0.3, 1)",
                            transform: isActive ? "translateX(10px)" : "translateX(0)",
                            boxShadow: isActive ? "var(--glass-shadow)" : "none"
                          }}
                          className="swatch-item-selector"
                        >
                          <span
                            style={{
                              width: "24px",
                              height: "24px",
                              borderRadius: "50%",
                              background: sw.color,
                              border: "1px solid rgba(26,25,24,0.1)",
                              flexShrink: 0,
                              display: "block"
                            }}
                          />
                          <div style={{ textAlign: "left" }}>
                            <div
                              style={{
                                fontFamily: "var(--font-tech)",
                                fontSize: "1.05rem",
                                fontWeight: isActive ? "500" : "400",
                                color: "var(--text-primary)"
                              }}
                            >
                              {lang === "Cn" ? sw.nameCn : sw.nameEn}
                            </div>
                            <div
                              style={{
                                fontSize: "0.68rem",
                                letterSpacing: "1px",
                                textTransform: "uppercase",
                                color: "var(--accent-muted)",
                                marginTop: "3px",
                                fontFamily: "var(--font-sans)"
                              }}
                            >
                              {lang === "Cn" ? sw.subCn : sw.subEn}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Right Detail Showcase Card */}
                  <div
                    className="glass-card"
                    style={{
                      padding: "2.5rem",
                      borderRadius: "6px",
                      background: "var(--bg-secondary)",
                      border: "1px solid var(--glass-border)",
                      boxShadow: "var(--glass-shadow)",
                      display: "grid",
                      gridTemplateColumns: "1fr 1.2fr",
                      gap: "2rem",
                      alignItems: "center",
                      minHeight: "380px"
                    }}
                  >
                    {/* Left: Swatch Image */}
                    <div
                      style={{
                        position: "relative",
                        width: "100%",
                        height: "100%",
                        aspectRatio: "1/1",
                        borderRadius: "4px",
                        overflow: "hidden",
                        border: "1px solid var(--glass-border)"
                      }}
                    >
                      <img
                        src={
                          activeSwatch === "nubuck"
                            ? "https://images.unsplash.com/photo-1581428982868-e410dd047a90?q=80&w=600&auto=format&fit=crop"
                            : activeSwatch === "linen"
                              ? "https://images.unsplash.com/photo-1598928506311-c55ded91a20c?q=80&w=600&auto=format&fit=crop"
                              : activeSwatch === "gold"
                                ? "https://images.unsplash.com/photo-1618220179428-22790b461013?q=80&w=600&auto=format&fit=crop"
                                : "https://images.unsplash.com/photo-1533090161767-e6ffed986c88?q=80&w=600&auto=format&fit=crop"
                        }
                        alt="Macro Swatch Material"
                        loading="lazy"
                        decoding="async"
                        style={{ width: "100%", height: "100%", objectFit: "cover" }}
                      />
                      <div
                        style={{
                          position: "absolute",
                          top: "12px",
                          left: "12px",
                          background: "rgba(26,25,24,0.75)",
                          backdropFilter: "blur(6px)",
                          padding: "3px 8px",
                          fontSize: "0.62rem",
                          color: "#ffffff",
                          borderRadius: "2px",
                          letterSpacing: "1px",
                          textTransform: "uppercase",
                          fontFamily: "var(--font-sans)"
                        }}
                      >
                        MACRO RENDERING
                      </div>
                    </div>

                    {/* Right: Technical Spec Text */}
                    <div style={{ textAlign: "left", display: "flex", flexDirection: "column", gap: "1rem" }}>
                      <div>
                        <span
                          style={{
                            fontSize: "0.65rem",
                            fontWeight: "600",
                            letterSpacing: "1.5px",
                            color: "var(--accent-primary)",
                            fontFamily: "var(--font-sans)",
                            textTransform: "uppercase"
                          }}
                        >
                          {activeSwatch === "nubuck"
                            ? lang === "Cn"
                              ? "頂奢合約皮藝飾面"
                              : "ANILINE LEATHER FINISH"
                            : activeSwatch === "linen"
                              ? lang === "Cn"
                                ? "生態可持續亞麻紡織"
                                : "ECOLOGICAL COMPATIBLE TEXTILE"
                              : activeSwatch === "gold"
                                ? lang === "Cn"
                                  ? "工匠手工拉絲五金"
                                  : "HAND-SHIELDED METAL ARTISTRY"
                                : lang === "Cn"
                                  ? "FSC認證工藝硬實木"
                                  : "FSC CRAFTSMAN HARDWOOD"}
                        </span>
                        <h3
                          style={{
                            fontFamily: "var(--font-tech)",
                            fontSize: "1.5rem",
                            fontWeight: "400",
                            margin: "6px 0 0 0",
                            color: "var(--text-primary)"
                          }}
                        >
                          {activeSwatch === "nubuck"
                            ? lang === "Cn"
                              ? "意大利特級 Nubuck 磨砂皮革"
                              : "Tuscan Nubuck Leather"
                            : activeSwatch === "linen"
                              ? lang === "Cn"
                                ? "比利時天然雨露退膠亞麻"
                                : "Belgian Dew-Washed Linen"
                              : activeSwatch === "gold"
                                ? lang === "Cn"
                                  ? "不留紋拉絲陽極氧化香檳金"
                                  : "Anodized Champagne Gold Steel"
                                : lang === "Cn"
                                  ? "北美阿巴拉契亞 FAS 黑胡桃木"
                                  : "FAS American Black Walnut Wood"}
                        </h3>
                      </div>

                      <p
                        style={{
                          fontSize: "0.85rem",
                          color: "var(--text-secondary)",
                          lineHeight: "1.6",
                          fontWeight: "300",
                          margin: 0
                        }}
                      >
                        {activeSwatch === "nubuck"
                          ? lang === "Cn"
                            ? "精選北歐公牛皮，經意大利托斯卡納植鞣工藝精心硝製。表面經過極細砂纸磨砂拋光，保留真皮呼吸氣孔的同時，呈現如同天鵝絨般的極致磨砂微絨觸感。手感綿密，厚實耐磨。"
                            : "Full-grain northern European bull hides, vegetable-tanned in Tuscany. Lightly sanded to create a micro-velvet nubuck texture that retains genuine breathability, forming an elegant organic patina with age."
                          : activeSwatch === "linen"
                            ? lang === "Cn"
                              ? "來自西法蘭德斯大麻產區的天然有機原麻。採用傳統雨露退膠工藝，編織出粗克重天然肌理。防霉防蟎，克重高達 450g/㎡，防縮水且具備極佳的骨架挺拔度。"
                              : "Harvested in Belgium's famous flax valleys. Retains the authentic organic linen slub fibers. Features high tensile strength, resistance to mold, weighing 450g/sqm to guarantee elegant contract tailoring."
                            : activeSwatch === "gold"
                              ? lang === "Cn"
                                ? "選用加厚 SUS304 高精不銹鋼板。表面由十年經驗工匠在拉絲轉盤上物理手工打磨。在無氧車間進行精密陽極着色，多重氟碳防油膜保護，耐酸鹼、不留指紋痕跡，金属光澤在自然光下極具厚重感。"
                                : "Thickened SUS304 stainless base, hand-brushed on polishing turns. Coated in chemical anodized chambrays and topped with Monocoat protection against fingerprints and scratch, presenting a rich architectural sheen."
                              : lang === "Cn"
                                ? "嚴選阿巴拉契亞可持續硬木森林 FAS 特等木心。採用長達 65 天的漸進式真空蒸汽窯干處理，含水率在出廠時牢牢鎖定在 8% - 12% 之間，徹底隔絕在極乾氣候（如倫敦冬日暖氣）或潮濕環境下變形、爆裂的風險。"
                                : "FAS Appalachian timber hearts, vacuum kiln-dried for 65 days. The internal moisture is calibrated to exactly 8%-12% to lock structural volume and prevent bowing, cracking, or joint fatigue when deployed in dry climates."}
                      </p>

                      <div
                        style={{
                          borderTop: "1px solid rgba(124, 114, 103, 0.15)",
                          paddingTop: "0.8rem",
                          fontSize: "0.72rem",
                          fontFamily: "var(--font-sans)",
                          color: "var(--accent-primary)",
                          fontWeight: "600",
                          letterSpacing: "1px",
                          display: "flex",
                          alignItems: "center",
                          gap: "6px"
                        }}
                      >
                        <span
                          style={{
                            width: "6px",
                            height: "6px",
                            borderRadius: "50%",
                            background: "var(--accent-primary)",
                            display: "block"
                          }}
                        />
                        {activeSwatch === "nubuck"
                          ? lang === "Cn"
                            ? "等級：A級全粒面 · 消防安全：英國 BS 5852 Crib 5 阻燃合規"
                            : "GRADE: FAS FULL GRAIN · SAFETY: BRITISH BS 5852 CRIB 5 COMPLIANT"
                          : activeSwatch === "linen"
                            ? lang === "Cn"
                              ? "成分：100% 亞麻 · 耐磨：Martindale 35,000次 · 阻燃：支持CRIB 5"
                              : "COMPOS: 100% NATURAL · MARTINDALE: 35,000 rubs · CRIB 5 COMPATIBLE"
                            : activeSwatch === "gold"
                              ? lang === "Cn"
                                ? "工藝：手工拋光 ＋ 陽極氧化 · 耐腐蝕：鹽霧測試 480 小時無變色"
                                : "PROCESS: HAND POLISHED + ANODIZED · RESISTANCE: 480H CORROSION BARRIER"
                              : lang === "Cn"
                                ? "等級：USDA-FAS 特級 · 可持續：FSC 綠色認證 · 飾面：0-VOC 天然木蠟"
                                : "GRADE: FAS SPECIAL · SUSTAINABLE: FSC CERTIFIED · COATING: 0-VOC MONOCOAT"}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* SECTION 2: 手稿 ➔ CAD 智能双子对比滑块 (Digital Twin Blueprint Slider) */}
              <div
                className="animate-editorial-slide-up"
                style={{
                  maxWidth: "1200px",
                  margin: "6rem auto 6rem auto",
                  padding: "0 2rem",
                  textAlign: "left"
                }}
              >
                <span
                  style={{
                    fontSize: "0.72rem",
                    color: "#7C7267",
                    letterSpacing: "0.2em",
                    textTransform: "uppercase",
                    fontFamily: "var(--font-sans)",
                    display: "block",
                    marginBottom: "0.6rem"
                  }}
                >
                  {lang === "Cn" ? "靈感手稿與毫米級精密 CAD 雙子比對" : "DESIGN TWIN: SKETCH TO MILLIMETER CAD"}
                </span>
                <h2
                  style={{
                    fontSize: "2.4rem",
                    fontFamily: "var(--font-tech)",
                    color: "var(--text-primary)",
                    fontWeight: "300",
                    marginBottom: "1rem",
                    letterSpacing: "0.02em"
                  }}
                >
                  {lang === "Cn"
                    ? "從粗糙靈感，到精密工程規格的平滑演變。"
                    : "From raw sketch to millimeter-precision specs."}
                </h2>
                <p
                  style={{
                    fontSize: "0.95rem",
                    color: "var(--text-secondary)",
                    fontFamily: "var(--font-sans)",
                    fontWeight: "300",
                    lineHeight: "1.7",
                    maxWidth: "750px",
                    marginBottom: "2.5rem"
                  }}
                >
                  {lang === "Cn"
                    ? "拉动对比条查看客户尺寸手稿与三视标注 CAD 工程图，核对每一处尺寸与公差。"
                    : "Drag or slide the center bronze control. On the left is the client's pencil sketch or email brief. Slide right to witness its translation into a multi-elevation manufacturing blueprint."}
                </p>

                {/* Sliding Curtain Container */}
                <div
                  style={{
                    position: "relative",
                    width: "100%",
                    height: "460px",
                    borderRadius: "6px",
                    overflow: "hidden",
                    border: "1px solid var(--glass-border)",
                    boxShadow: "var(--glass-shadow)",
                    background: "#1A1918",
                    userSelect: "none"
                  }}
                >
                  {/* Underlay layer: SKETCH (Full width) */}
                  <div
                    style={{
                      position: "absolute",
                      top: 0,
                      left: 0,
                      width: "100%",
                      height: "100%",
                      background: "#FAF7F2", // Limestone warm paper background
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "center",
                      alignItems: "center",
                      padding: "2rem"
                    }}
                  >
                    {/* Pencil hand-drawn chair drawing using responsive custom SVG */}
                    <div
                      style={{
                        width: "100%",
                        height: "100%",
                        maxWidth: "500px",
                        display: "flex",
                        flexDirection: "column",
                        justifyContent: "center"
                      }}
                    >
                      <svg
                        viewBox="0 0 400 400"
                        style={{
                          width: "100%",
                          height: "320px",
                          stroke: "#7C7267",
                          fill: "none",
                          strokeWidth: "1.2",
                          strokeLinecap: "round",
                          strokeLinejoin: "round"
                        }}
                      >
                        {/* Hand-drawn sketchy paths */}
                        <path d="M 120 280 C 130 285, 140 285, 280 280" strokeDasharray="3 3" /> {/* Floor line */}
                        <path d="M 150 280 L 158 180" /> {/* Back leg left */}
                        <path d="M 250 278 L 242 195" /> {/* Front leg right */}
                        <path d="M 175 280 L 175 190" /> {/* Front leg left */}
                        <path d="M 225 278 L 225 190" /> {/* Back leg right */}
                        {/* Seat box */}
                        <path d="M 145 190 C 145 190, 180 180, 255 190 C 255 190, 240 215, 150 210 Z" />
                        <path d="M 150 210 L 250 210" />
                        {/* Backrest cushion */}
                        <path d="M 148 190 C 142 140, 155 100, 160 85 C 165 78, 205 76, 235 85 C 240 100, 242 140, 242 190 Z" />
                        <path d="M 170 100 C 180 110, 210 110, 220 100" /> {/* stitch lines */}
                        <path d="M 175 130 C 185 140, 205 140, 215 130" />
                        {/* Dimensions and handwritten notes */}
                        <text
                          x="140"
                          y="55"
                          fontFamily="'Cormorant Garamond', serif"
                          fontSize="14"
                          fontStyle="italic"
                          fill="#B05B43"
                        >
                          Make Back comfy & thick?
                        </text>
                        <text
                          x="270"
                          y="195"
                          fontFamily="'Cormorant Garamond', serif"
                          fontSize="14"
                          fontStyle="italic"
                          fill="#7C7267"
                        >
                          H ~ 45cm
                        </text>
                        <text
                          x="180"
                          y="325"
                          fontFamily="'Cormorant Garamond', serif"
                          fontSize="14"
                          fontStyle="italic"
                          fill="#7C7267"
                        >
                          W: 65cm approx.
                        </text>
                        {/* Annotation pointers */}
                        <path d="M 190 312 L 195 295" stroke="#7C7267" strokeWidth="0.8" />
                        <path d="M 285 205 L 255 200" stroke="#7C7267" strokeWidth="0.8" />
                      </svg>

                      {/* Watermark Label */}
                      <div
                        style={{
                          position: "absolute",
                          bottom: "25px",
                          left: "25px",
                          color: "var(--accent-muted)",
                          fontFamily: "var(--font-sans)",
                          fontSize: "0.68rem",
                          fontWeight: "600",
                          letterSpacing: "1px"
                        }}
                      >
                        {lang === "Cn" ? "■ 客戶原始幾何手稿" : "■ ORIGINAL CLIENT BRIEF SKETCH"}
                      </div>
                    </div>
                  </div>

                  {/* Sliding overlay layer: HIGH-TECH CAD BLUEPRINT */}
                  <div
                    style={{
                      position: "absolute",
                      top: 0,
                      right: 0,
                      width: `${100 - blueprintSliderPos}%`,
                      height: "100%",
                      background: "#151413", // Deep CAD background slate
                      overflow: "hidden",
                      borderLeft: "2px solid var(--accent-primary)",
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "center",
                      alignItems: "center"
                    }}
                  >
                    {/* Blueprint grid offset matching layout */}
                    <div
                      style={{
                        position: "absolute",
                        top: 0,
                        right: 0,
                        width: "1000px", // Large fixed width to prevent text from squeezing during slide
                        height: "100%",
                        display: "flex",
                        flexDirection: "column",
                        justifyContent: "center",
                        alignItems: "center",
                        backgroundImage:
                          "radial-gradient(rgba(176, 91, 67, 0.12) 1px, transparent 1px), linear-gradient(rgba(124, 114, 103, 0.05) 1px, transparent 1px)",
                        backgroundSize: "24px 24px",
                        padding: "2rem"
                      }}
                    >
                      <div
                        style={{
                          width: "100%",
                          height: "100%",
                          maxWidth: "500px",
                          display: "flex",
                          flexDirection: "column",
                          justifyContent: "center",
                          position: "relative"
                        }}
                      >
                        <svg
                          viewBox="0 0 400 400"
                          style={{
                            width: "100%",
                            height: "320px",
                            stroke: "var(--accent-primary)",
                            fill: "none",
                            strokeWidth: "1.2",
                            strokeLinecap: "round",
                            strokeLinejoin: "round"
                          }}
                        >
                          {/* Precise engineering guidelines and crosshairs */}
                          <line
                            x1="30"
                            y1="200"
                            x2="370"
                            y2="200"
                            stroke="#7C7267"
                            strokeWidth="0.5"
                            strokeDasharray="5 5"
                          />
                          <line
                            x1="200"
                            y1="30"
                            x2="200"
                            y2="370"
                            stroke="#7C7267"
                            strokeWidth="0.5"
                            strokeDasharray="5 5"
                          />

                          {/* Coordinate circles */}
                          <circle cx="200" cy="200" r="140" stroke="rgba(124,114,103,0.15)" strokeWidth="0.8" />

                          {/* Solid legs with thickness */}
                          <line x1="150" y1="280" x2="158" y2="180" stroke="var(--accent-primary)" strokeWidth="2" />
                          <line x1="250" y1="278" x2="242" y2="195" stroke="var(--accent-primary)" strokeWidth="2" />
                          <line x1="175" y1="280" x2="175" y2="190" stroke="var(--accent-primary)" strokeWidth="2" />
                          <line x1="225" y1="278" x2="225" y2="190" stroke="var(--accent-primary)" strokeWidth="2" />

                          {/* Precise engineered seat pan */}
                          <path
                            d="M 145 190 L 255 190 L 245 210 L 155 210 Z"
                            stroke="var(--accent-primary)"
                            strokeWidth="1.5"
                          />

                          {/* Backrest profile with spline anchors */}
                          <path
                            d="M 148 190 Q 140 140, 160 85 Q 200 76, 235 85 Q 245 140, 242 190 Z"
                            stroke="var(--accent-primary)"
                            strokeWidth="1.5"
                          />

                          {/* Vector spline control vertices indicators */}
                          <rect x="158" y="83" width="4" height="4" fill="none" stroke="#FAF7F2" strokeWidth="0.8" />
                          <rect x="233" y="83" width="4" height="4" fill="none" stroke="#FAF7F2" strokeWidth="0.8" />
                          <rect x="146" y="188" width="4" height="4" fill="none" stroke="#FAF7F2" strokeWidth="0.8" />
                          <rect x="240" y="188" width="4" height="4" fill="none" stroke="#FAF7F2" strokeWidth="0.8" />

                          {/* Technical drawing dimension rules and arrows */}
                          {/* Width dimension */}
                          <path d="M 145 310 L 255 310" stroke="#FAF7F2" strokeWidth="0.8" />
                          <path d="M 145 307 L 145 313" stroke="#FAF7F2" strokeWidth="0.8" />
                          <path d="M 255 307 L 255 313" stroke="#FAF7F2" strokeWidth="0.8" />

                          {/* Height dimension */}
                          <path d="M 290 85 L 290 280" stroke="#FAF7F2" strokeWidth="0.8" />
                          <path d="M 287 85 L 293 85" stroke="#FAF7F2" strokeWidth="0.8" />
                          <path d="M 287 280 L 293 280" stroke="#FAF7F2" strokeWidth="0.8" />

                          {/* CAD vector labels */}
                          <text
                            x="168"
                            y="325"
                            fontFamily="var(--font-tech)"
                            fontSize="10"
                            fill="#FAF7F2"
                            letterSpacing="0.5"
                          >
                            W: 650.00 mm
                          </text>
                          <text
                            x="300"
                            y="185"
                            fontFamily="var(--font-tech)"
                            fontSize="10"
                            fill="#FAF7F2"
                            letterSpacing="0.5"
                          >
                            H: 850.00 mm
                          </text>
                          <text
                            x="180"
                            y="235"
                            fontFamily="var(--font-tech)"
                            fontSize="9"
                            fill="rgba(124,114,103,0.6)"
                            letterSpacing="0.5"
                          >
                            GRID INTERVAL: 10mm
                          </text>
                        </svg>

                        {/* Live technical info block */}
                        <div
                          style={{
                            position: "absolute",
                            top: "25px",
                            right: "25px",
                            border: "1px solid rgba(176,91,67,0.3)",
                            padding: "6px 12px",
                            background: "rgba(26,25,24,0.85)",
                            borderRadius: "2px",
                            textAlign: "left"
                          }}
                        >
                          <div
                            style={{
                              fontFamily: "var(--font-tech)",
                              fontSize: "0.62rem",
                              color: "var(--accent-primary)",
                              letterSpacing: "1px",
                              textTransform: "uppercase"
                            }}
                          >
                            VECTOR ENGINE ACTIVE
                          </div>
                          <div
                            style={{
                              fontFamily: "var(--font-tech)",
                              fontSize: "0.68rem",
                              color: "#FAF7F2",
                              marginTop: "2px"
                            }}
                          >
                            TOLERANCE: &lt; 0.15mm
                          </div>
                        </div>

                        {/* Bottom alignment caption */}
                        <div
                          style={{
                            position: "absolute",
                            bottom: "25px",
                            right: "25px",
                            color: "var(--accent-primary)",
                            fontFamily: "var(--font-sans)",
                            fontSize: "0.68rem",
                            fontWeight: "600",
                            letterSpacing: "1px"
                          }}
                        >
                          {lang === "Cn"
                            ? "■ AUTOMATIC CAD BLUEPRINT / 自動化製造圖紙"
                            : "■ AUTOMATIC MANUFACTURABLE CAD BLUEPRINT"}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Horizontal range input overlay handling drags smoothly */}
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={blueprintSliderPos}
                    onChange={(e) => setBlueprintSliderPos(Number(e.target.value))}
                    style={{
                      position: "absolute",
                      top: 0,
                      left: 0,
                      width: "100%",
                      height: "100%",
                      opacity: 0,
                      cursor: "ew-resize",
                      zIndex: 20
                    }}
                  />

                  {/* Visual slider controller handle */}
                  <div
                    style={{
                      position: "absolute",
                      top: 0,
                      left: `${blueprintSliderPos}%`,
                      width: "2px",
                      height: "100%",
                      background: "var(--accent-primary)",
                      pointerEvents: "none",
                      zIndex: 15,
                      boxShadow: "0 0 10px rgba(176, 91, 67, 0.5)"
                    }}
                  >
                    {/* Circular Handle Grab */}
                    <div
                      style={{
                        position: "absolute",
                        top: "50%",
                        left: "50%",
                        transform: "translate(-50%, -50%)",
                        width: "36px",
                        height: "36px",
                        borderRadius: "50%",
                        background: "var(--accent-primary)",
                        border: "2px solid #FAF7F2",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        boxShadow: "0 4px 15px rgba(0,0,0,0.3)",
                        color: "#FAF7F2",
                        fontSize: "0.72rem",
                        fontWeight: "700",
                        letterSpacing: "1px"
                      }}
                    >
                      ⇆
                    </div>
                  </div>
                </div>
              </div>

              {/* SECTION 3: 极简艺术字信誉看板 (Atelier Credibility Ribbon) */}
              <div
                style={{
                  width: "100%",
                  background: "var(--bg-secondary)",
                  borderTop: "1px solid rgba(124, 114, 103, 0.12)",
                  borderBottom: "1px solid rgba(124, 114, 103, 0.12)",
                  padding: "4rem 2rem",
                  margin: "6rem 0 6rem 0"
                }}
              >
                <div
                  style={{
                    maxWidth: "1200px",
                    margin: "0 auto",
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                    gap: "3rem",
                    textAlign: "left"
                  }}
                >
                  {/* Metric 1 */}
                  <div>
                    <div
                      style={{
                        fontFamily: "var(--font-tech)",
                        fontSize: "3rem",
                        fontWeight: "300",
                        color: "var(--accent-primary)",
                        lineHeight: "1"
                      }}
                    >
                      3{" "}
                      <span style={{ fontSize: "1.2rem", fontFamily: "var(--font-sans)", fontWeight: "600" }}>
                        MILLS
                      </span>
                    </div>
                    <div
                      style={{
                        fontFamily: "var(--font-tech)",
                        fontSize: "1.1rem",
                        color: "var(--text-primary)",
                        margin: "10px 0 6px 0",
                        fontWeight: "400"
                      }}
                    >
                      {lang === "Cn" ? "三家嚴選代工廠" : "Vetted Contract Mills"}
                    </div>
                    <p
                      style={{
                        fontSize: "0.8rem",
                        color: "var(--text-secondary)",
                        lineHeight: "1.5",
                        margin: 0,
                        fontWeight: "300"
                      }}
                    >
                      {lang === "Cn"
                        ? "精選佛山、惠州三大頂級合約加工廠，產線與技術完全打通，提供極致性價比與產能保障。"
                        : "Fully integrated production arrays across 3 elite Chinese manufacturing plants, ensuring quality and price."}
                    </p>
                  </div>

                  {/* Metric 2 */}
                  <div>
                    <div
                      style={{
                        fontFamily: "var(--font-tech)",
                        fontSize: "3rem",
                        fontWeight: "300",
                        color: "var(--accent-primary)",
                        lineHeight: "1"
                      }}
                    >
                      100%{" "}
                      <span style={{ fontSize: "1.2rem", fontFamily: "var(--font-sans)", fontWeight: "600" }}>
                        CRIB 5
                      </span>
                    </div>
                    <div
                      style={{
                        fontFamily: "var(--font-tech)",
                        fontSize: "1.1rem",
                        color: "var(--text-primary)",
                        margin: "10px 0 6px 0",
                        fontWeight: "400"
                      }}
                    >
                      {lang === "Cn" ? "消防安全自動攔截" : "Fire Compliance Gate"}
                    </div>
                    <p
                      style={{
                        fontSize: "0.8rem",
                        color: "var(--text-secondary)",
                        lineHeight: "1.5",
                        margin: 0,
                        fontWeight: "300"
                      }}
                    >
                      {lang === "Cn"
                        ? "所有合約家具、皮革與海綿默認符合英國 BS 5852 消防高標準，系統預審檢索，拒絕不合格品。"
                        : "All fillings and fabrics meet UK BS 5852 fire standards by default. Non-compliant elements are blocked upfront."}
                    </p>
                  </div>

                  {/* Metric 3 */}
                  <div>
                    <div
                      style={{
                        fontFamily: "var(--font-tech)",
                        fontSize: "3rem",
                        fontWeight: "300",
                        color: "var(--accent-primary)",
                        lineHeight: "1"
                      }}
                    >
                      8%-12%{" "}
                      <span style={{ fontSize: "1.2rem", fontFamily: "var(--font-sans)", fontWeight: "600" }}>H₂O</span>
                    </div>
                    <div
                      style={{
                        fontFamily: "var(--font-tech)",
                        fontSize: "1.1rem",
                        color: "var(--text-primary)",
                        margin: "10px 0 6px 0",
                        fontWeight: "400"
                      }}
                    >
                      {lang === "Cn" ? "精控實木含水率" : "Vacuum Wood Kiln-Dry"}
                    </div>
                    <p
                      style={{
                        fontSize: "0.8rem",
                        color: "var(--text-secondary)",
                        lineHeight: "1.5",
                        margin: 0,
                        fontWeight: "300"
                      }}
                    >
                      {lang === "Cn"
                        ? "實木含水率穩鎖 8%-12%，徹底消除高端家具在倫敦冬季暖氣下翹曲、開裂的宿命隱患。"
                        : "Wood components are lock-dried to 8%-12% moisture. Eliminating cracking and warping under extreme indoor heat."}
                    </p>
                  </div>

                  {/* Metric 4 */}
                  <div>
                    <div
                      style={{
                        fontFamily: "var(--font-tech)",
                        fontSize: "3rem",
                        fontWeight: "300",
                        color: "var(--accent-primary)",
                        lineHeight: "1"
                      }}
                    >
                      1.5k+{" "}
                      <span style={{ fontSize: "1.2rem", fontFamily: "var(--font-sans)", fontWeight: "600" }}>
                        ITEMS
                      </span>
                    </div>
                    <div
                      style={{
                        fontFamily: "var(--font-tech)",
                        fontSize: "1.1rem",
                        color: "var(--text-primary)",
                        margin: "10px 0 6px 0",
                        fontWeight: "400"
                      }}
                    >
                      {lang === "Cn" ? "全球合約家具交付" : "B2B Items Delivered"}
                    </div>
                    <p
                      style={{
                        fontSize: "0.8rem",
                        color: "var(--text-secondary)",
                        lineHeight: "1.5",
                        margin: 0,
                        fontWeight: "300"
                      }}
                    >
                      {lang === "Cn"
                        ? "在倫敦、赫特福德郡、聖奧爾本斯精品工裝項目均有交付案例，深受頂奢室內設計事務所信賴。"
                        : "Highly trusted by premium interior design ateliers, supplying boutique hotel and high-end residential sites."}
                    </p>
                  </div>
                </div>
              </div>

              {/* SECTION 4: 实时车间追踪微演示 (Interactive Milestone Live Demo) */}
              <div
                className="animate-editorial-slide-up"
                style={{
                  maxWidth: "1200px",
                  margin: "6rem auto 6rem auto",
                  padding: "0 2rem",
                  textAlign: "left"
                }}
              >
                <span
                  style={{
                    fontSize: "0.72rem",
                    color: "#7C7267",
                    letterSpacing: "0.2em",
                    textTransform: "uppercase",
                    fontFamily: "var(--font-sans)",
                    display: "block",
                    marginBottom: "0.6rem"
                  }}
                >
                  {lang === "Cn" ? "實時車間製造節點追蹤演示" : "CLIENT PORTAL PREVIEW: MILL PROGRESS SNEAK"}
                </span>
                <h2
                  style={{
                    fontSize: "2.4rem",
                    fontFamily: "var(--font-tech)",
                    color: "var(--text-primary)",
                    fontWeight: "300",
                    marginBottom: "1rem",
                    letterSpacing: "0.02em"
                  }}
                >
                  {lang === "Cn"
                    ? "足不出戶，車間現場動態一覽無遺。"
                    : "Watch the workshop, from anywhere in the world."}
                </h2>
                <p
                  style={{
                    fontSize: "0.95rem",
                    color: "var(--text-secondary)",
                    fontFamily: "var(--font-sans)",
                    fontWeight: "300",
                    lineHeight: "1.7",
                    maxWidth: "750px",
                    marginBottom: "3rem"
                  }}
                >
                  {lang === "Cn"
                    ? "我們為您的每個項目創建專屬的數字工作坊門戶。代工廠物料均貼有唯一二維碼，工匠在完成開料、軟包、飾面、包裝時掃碼登記。實拍大貨照即時上傳，Cho 與您共享掌控感。"
                    : "Every contract order is provisioned with a private tracking workshop. Craft mills log milestones by scanning item QR codes. Real-time site photographs and specifications sync to your dashboard."}
                </p>

                {/* Tracker Simulator Container */}
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "minmax(260px, 1fr) 1.5fr",
                    gap: "3rem",
                    alignItems: "start"
                  }}
                >
                  {/* Left workflow list selectors */}
                  <div style={{ display: "flex", flexDirection: "column", gap: "0.8rem" }}>
                    {[
                      {
                        id: "frame",
                        num: "STAGE 01",
                        nameCn: "Frame Woodwork · 木架工序",
                        nameEn: "FSC Wood Framing",
                        leadCn: "已完成 · 22 小時前",
                        leadEn: "Completed · 22h ago"
                      },
                      {
                        id: "upholstery",
                        num: "STAGE 02",
                        nameCn: "Upholstery Sew · 軟包工藝",
                        nameEn: "Stitching & Foam-Flipping",
                        leadCn: "進行中 · 正在覆蓋面料",
                        leadEn: "Active · Stitching classic swatches"
                      },
                      {
                        id: "finishing",
                        num: "STAGE 03",
                        nameCn: "Artisan Finishing · 表面拋光/噴漆",
                        nameEn: "Polishing & Anodizing",
                        leadCn: "預計 · 2 天內啟動",
                        leadEn: "Scheduled · Starts in 2 days"
                      },
                      {
                        id: "packaging",
                        num: "STAGE 04",
                        nameCn: "Protective Packaging · 木托安全打包",
                        nameEn: "Fitted Corner Protection",
                        leadCn: "預計 · 5 天內啟动",
                        leadEn: "Scheduled · Starts in 5 days"
                      }
                    ].map((ms) => {
                      const isActive = demoMilestone === ms.id;
                      return (
                        <div
                          key={ms.id}
                          onClick={() => setDemoMilestone(ms.id)}
                          style={{
                            padding: "1.2rem",
                            borderRadius: "4px",
                            cursor: "pointer",
                            background: isActive ? "rgba(176, 91, 67, 0.05)" : "var(--bg-secondary)",
                            border: isActive ? "1px solid var(--accent-primary)" : "1px solid var(--glass-border)",
                            textAlign: "left",
                            transition: "all 0.25s ease"
                          }}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                            <span
                              style={{
                                fontFamily: "var(--font-tech)",
                                fontSize: "0.65rem",
                                letterSpacing: "1px",
                                color: isActive ? "var(--accent-primary)" : "var(--accent-muted)"
                              }}
                            >
                              {ms.num}
                            </span>
                            <span
                              style={{
                                fontSize: "0.65rem",
                                color: isActive ? "var(--accent-primary)" : "var(--text-secondary)",
                                fontWeight: isActive ? "600" : "400",
                                fontFamily: "var(--font-sans)"
                              }}
                            >
                              {lang === "Cn" ? ms.leadCn : ms.leadEn}
                            </span>
                          </div>
                          <div
                            style={{
                              fontFamily: "var(--font-tech)",
                              fontSize: "1.1rem",
                              color: "var(--text-primary)",
                              marginTop: "6px",
                              fontWeight: isActive ? "500" : "400"
                            }}
                          >
                            {lang === "Cn" ? ms.nameCn : ms.nameEn}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Right live feed simulator glass card */}
                  <div
                    className="glass-card"
                    style={{
                      padding: "2rem",
                      borderRadius: "6px",
                      background: "var(--bg-secondary)",
                      border: "1px solid var(--glass-border)",
                      boxShadow: "var(--glass-shadow)",
                      textAlign: "left",
                      minHeight: "380px",
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "space-between"
                    }}
                  >
                    {/* Header line status */}
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        borderBottom: "1px solid rgba(124, 114, 103, 0.12)",
                        paddingBottom: "1rem",
                        marginBottom: "1.2rem"
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                        <span
                          style={{
                            width: "8px",
                            height: "8px",
                            borderRadius: "50%",
                            background: "#5B9F4E", // Breathing green light
                            display: "block",
                            boxShadow: "0 0 8px #5B9F4E",
                            animation: "pulse 1.5s infinite"
                          }}
                        />
                        <span
                          style={{
                            fontFamily: "var(--font-tech)",
                            fontSize: "0.72rem",
                            fontWeight: "600",
                            color: "var(--text-primary)",
                            letterSpacing: "1.5px"
                          }}
                        >
                          LIVE FEED FROM MILLS
                        </span>
                      </div>
                      <span
                        style={{ fontFamily: "var(--font-tech)", fontSize: "0.7rem", color: "var(--accent-muted)" }}
                      >
                        SYNC: 12S AGO | MILL-ID: #3_FOSHAN
                      </span>
                    </div>

                    {/* Middle grid image + spec audit */}
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "1.2fr 1fr",
                        gap: "2rem",
                        alignItems: "center",
                        flex: 1
                      }}
                    >
                      {/* Left side workshop image */}
                      <div
                        style={{
                          position: "relative",
                          width: "100%",
                          height: "100%",
                          minHeight: "220px",
                          aspectRatio: "1.4/1",
                          borderRadius: "4px",
                          overflow: "hidden",
                          border: "1px solid var(--glass-border)"
                        }}
                      >
                        <img
                          src={activeWorkshopMedia.src}
                          alt={lang === "Cn" ? activeWorkshopMedia.altCn : activeWorkshopMedia.altEn}
                          loading="lazy"
                          decoding="async"
                          style={{ width: "100%", height: "100%", objectFit: "cover" }}
                        />
                        <div
                          style={{
                            position: "absolute",
                            bottom: "10px",
                            left: "10px",
                            background: "rgba(26,25,24,0.8)",
                            padding: "3px 8px",
                            fontSize: "0.6rem",
                            color: "#FAF7F2",
                            borderRadius: "2px",
                            fontFamily: "var(--font-tech)"
                          }}
                        >
                          QC PHOTO SIGNED BY MASTER CHO
                        </div>
                      </div>

                      {/* Right side spec logs */}
                      <div style={{ display: "flex", flexDirection: "column", gap: "0.8rem" }}>
                        <div>
                          <div
                            style={{
                              fontSize: "0.62rem",
                              letterSpacing: "1px",
                              color: "var(--accent-primary)",
                              textTransform: "uppercase",
                              fontFamily: "var(--font-sans)",
                              fontWeight: "600"
                            }}
                          >
                            {lang === "Cn" ? "工藝核對與質檢報告" : "PROCESS AUDIT SPEC"}
                          </div>
                          <h4
                            style={{
                              fontFamily: "var(--font-tech)",
                              fontSize: "1.15rem",
                              color: "var(--text-primary)",
                              margin: "4px 0 0 0",
                              fontWeight: "400"
                            }}
                          >
                            {demoMilestone === "frame"
                              ? lang === "Cn"
                                ? "白橡木榫卯框架精密度校準"
                                : "Appalachian Oak Framing"
                              : demoMilestone === "upholstery"
                                ? lang === "Cn"
                                  ? "阻燃回彈高密度海綿覆布"
                                  : "High-Density Foam Wrap"
                                : demoMilestone === "finishing"
                                  ? lang === "Cn"
                                    ? "啞光防刮氟碳漆噴塗"
                                    : "Matte Fluorocarbon Spray"
                                  : lang === "Cn"
                                    ? "特厚實木托盤與防護泡沫封裝"
                                    : "Solid Wooden Pallet Wrapping"}
                          </h4>
                        </div>

                        {/* Audit log text list */}
                        <div
                          style={{
                            display: "flex",
                            flexDirection: "column",
                            gap: "5px",
                            fontSize: "0.78rem",
                            color: "var(--text-secondary)",
                            fontFamily: "var(--font-sans)",
                            fontWeight: "300"
                          }}
                        >
                          {demoMilestone === "frame" ? (
                            <>
                              <div>
                                - {lang === "Cn" ? "FSC認證可持續木心檢查：通過" : "FSC certified core check: Passed"}
                              </div>
                              <div>
                                - {lang === "Cn" ? "物理含水率傳感儀測試：9.2%" : "Digital moisture sensor test: 9.2%"}
                              </div>
                              <div>
                                -{" "}
                                {lang === "Cn" ? "榫卯咬合公差度校準：< 0.1mm" : "Mortise fit tolerance test: < 0.1mm"}
                              </div>
                            </>
                          ) : demoMilestone === "upholstery" ? (
                            <>
                              <div>
                                -{" "}
                                {lang === "Cn"
                                  ? "英國 Crib 5 阻燃底襯檢查：通過"
                                  : "British BS 5852 Crib 5 barrier: Passed"}
                              </div>
                              <div>
                                -{" "}
                                {lang === "Cn"
                                  ? "面料拼接對位度 CV 驗證：100% 重合"
                                  : "Textile contour alignment CV: 100% Match"}
                              </div>
                              <div>
                                -{" "}
                                {lang === "Cn"
                                  ? "高回彈多層冷發泡海綿：35kg/m³ 達標"
                                  : "High resilience cold-cure foam: 35kg/m³ Ok"}
                              </div>
                            </>
                          ) : demoMilestone === "finishing" ? (
                            <>
                              <div>
                                -{" "}
                                {lang === "Cn"
                                  ? "香檳暗金拉絲紋理比對：合格"
                                  : "Brushed champagne grain contrast: Passed"}
                              </div>
                              <div>
                                -{" "}
                                {lang === "Cn"
                                  ? "零 VOC 天然漆硬度測試：2H 通過"
                                  : "Zero-VOC monocoat hardness test: 2H Passed"}
                              </div>
                              <div>
                                -{" "}
                                {lang === "Cn"
                                  ? "高溫恆濕烘烤固化時間：48小時"
                                  : "Oven humidity baking period: 48 hours"}
                              </div>
                            </>
                          ) : (
                            <>
                              <div>
                                -{" "}
                                {lang === "Cn"
                                  ? "雙重防撞實木護角加固：裝配"
                                  : "Double-thick custom solid wood corner pads: Done"}
                              </div>
                              <div>
                                -{" "}
                                {lang === "Cn"
                                  ? "3D 排櫃算法最大容積圖：生成"
                                  : "3D cargo stacking plan bitmap: Auto-gen"}
                              </div>
                              <div>
                                -{" "}
                                {lang === "Cn" ? "倫敦項目在途標籤綁定：OK" : "London site transit tag matched: Ready"}
                              </div>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Append renderHowItWorksBlock() to the bottom of the overview tab content */}
              <div style={{ maxWidth: "1200px", margin: "4rem auto 0 auto", padding: "0 2rem" }} id="how-it-works">
                {renderHowItWorksBlock()}
              </div>
            </>
          )}

          {marketingTab === "CaseStudies" && (
            <div className="animate-fade-in" style={{ maxWidth: "1200px", margin: "0 auto", padding: "4rem 2rem" }}>
              {/* Case Studies Grid - Asymmetrical Editorial Layout */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(400px, 1fr))",
                  gap: "2.5rem",
                  marginBottom: "4rem"
                }}
              >
                {[
                  {
                    id: "CASE-FA-01",
                    titleCn: "吉内斯特拉别墅",
                    titleEn: "Villa Ginestre",
                    locationCn: "意大利 科莫湖",
                    locationEn: "Lake Como, Italy",
                    descCn:
                      "为座落于意大利科莫湖畔的新建奢华别墅量身定制室内布局与高奢家具。Crafton 工匠以顶级美洲黑胡桃木打造手工格栅护墙，并提供精梳亚麻全定制休闲椅。全系列合规家具均通过严苛的 Crib 5 物理阻燃测试，完美融合自然触感与意式低调奢华。",
                    descEn:
                      "Bespoke interior architecture and customized furnishings for a newly built estate on Lake Como. Our craftspeople delivered fluted timber joinery and custom-woven luxury linen loungers. Every piece of contract seating was custom-fabricated to achieve Crib 5 fire-safety standards while celebrating natural textures.",
                    detailDescCn:
                      "這座落於意大利科莫湖畔的新建奢華別墅，由 THE CRAFTON 與頂級設計師團隊協作完成。為了呼應窗外科莫湖粼粼波光與阿爾卑斯山脈的自然輪廓，我們為項目定制了全套室內實木格柵護牆及活動家具。工匠採用特級美洲黑胡桃木 (WD-01)，經過真空窯乾精準控制含水率，打造出經久不變形的手工格柵；休閒椅選用比利時進口奢級雨露麻面料 (BF-08)，展現出無與倫比的天然肌理與挺拔骨架。同時，所有填充海綿與面料均符合英國 BS 5852 Crib 5 商業消防安全標準，確保在提供極致美學和親膚觸感的同時，達到頂級別墅對公眾合約採購的最高安全合規要求。",
                    detailDescEn:
                      "Nestled on the prestigious shores of Lake Como, this newly built luxury estate represents a bespoke collaboration between THE CRAFTON and master interior architects. To mirror the shimmering lake views and the Alpine silhouette, we manufactured custom fluted American Black Walnut (WD-01) wall paneling and loose furniture. Handcrafted from vacuum kiln-dried timber to lock internal moisture, the joinery resists expansion in lakeside humidity. The accompanying lounge seating features custom-tailored Belgian Combed Linen (BF-08), presenting a sophisticated, tactile drape. Emphasizing high-end contract safety, all materials and fillings strictly comply with British BS 5852 Crib 5 flammability standards, beautifully unifying modern Italian minimalism with heritage engineering.",
                    materials: [
                      { code: "WD-01", nameCn: "FAS級美洲黑胡桃木", nameEn: "FAS American Black Walnut" },
                      { code: "BF-08", nameCn: "比利時精梳雨露亞麻", nameEn: "Belgian Combed Linen" }
                    ],
                    img: "https://fosseyarora.com/wp-content/uploads/2023/03/Villa-Ginestre-Header-Image-scaled.jpg",
                    tagCn: "顶级私宅",
                    tagEn: "Luxury Residence",
                    initials: "VG",
                    specsCn:
                      "规格: Crib 5 消防阻燃 / 木料: 顶级美洲黑胡桃 / 面料: 比利时进口奢级亚麻 / 产地: Crafton 工艺车间",
                    specsEn:
                      "Specs: Crib 5 Fire-Rated / Timber: American Black Walnut / Fabric: Belgian Premium Linen / Origin: Crafton Atelier"
                  },
                  {
                    id: "CASE-FA-02",
                    titleCn: "格里布庄园别馆",
                    titleEn: "Glebe Cottage",
                    locationCn: "英国 科茨沃尔德",
                    locationEn: "Cotswolds, UK",
                    descCn:
                      "紧邻科茨沃尔德 Chastleton 庄园的历史保护别馆的全盘修复与家具定制。Crafton 工匠将现代开放式居住体验与乡村传统美学无缝契合，手工雕琢白橡木大餐桌与配套实木靠背椅。选用橄榄绿、深红与沙色，在历史悠久的岁月质感中注入极高防燃耐久度。",
                    descEn:
                      "A complete restoration of a historic cottage bordering the Chastleton Estate. Crafton blended contemporary open-plan living with rural heritage, hand-crafting a custom dining table and solid oak chairs. Rich natural tones of olive and deep red create an authentic, layered historic patina with modern structural durability.",
                    detailDescCn:
                      "格里布莊園別館是一次對科茨沃爾德二級保護歷史建築的深情致敬與極致翻新。在與業主和當地歷史保護學會的緊密協作下，THE CRAFTON 以現代開放式人居美學無縫契合英倫鄉村傳統。我們選用最頂級的歐洲白橡木 (WD-04) 打造宏大的手作大餐桌，表面採用古老的手工天然蜂蠟塗裝，在保留木材溫潤導管孔與獨特山形紋的同時，散發出優雅的歷史歲月質感。配套餐椅融合了高強度榫卯結構，兼備卓越的結構耐用度與極致美學比例，完美適應低頻家用與高頻會客等多元場景。",
                    detailDescEn:
                      "A heartfelt restoration and custom furnishing project for a historic Grade II listed cottage in the Cotswolds. Bordering the historic Chastleton Estate, Crafton blended contemporary open-plan flow with rural British heritage. Our artisans fabricated an expansive bespoke dining table and matching backrest chairs from Premium European White Oak (WD-04). Finished with traditional, organic beeswax hand-rubbing, the surface celebrates the wood's warm natural grain and open-pore character while establishing a resilient barrier. Constructed with authentic mortise-and-tenon joinery, the collection delivers peerless heritage charm combined with robust commercial-grade structural integrity.",
                    materials: [{ code: "WD-04", nameCn: "歐洲白橡木", nameEn: "European White Oak" }],
                    img: "https://fosseyarora.com/wp-content/uploads/2023/03/Glebe-Cottage-Header-Image-1.jpg",
                    tagCn: "庄园别馆",
                    tagEn: "Historic Estate",
                    initials: "GC",
                    specsCn: "规格: BS 5852 消防标准 / 木料: 欧洲白橡木 / 涂装: 手工天然蜂蜡 / 产地: Crafton 原木工坊",
                    specsEn:
                      "Specs: BS 5852 Certified / Timber: European White Oak / Finishing: Natural Beeswax / Origin: Crafton Bespoke Mill"
                  },
                  {
                    id: "CASE-FA-03",
                    titleCn: "Chastje 艺术探索空间",
                    titleEn: "Chastje Barn",
                    locationCn: "拉脱维亚",
                    locationEn: "Latvia",
                    descCn:
                      "将一座宏大历史谷仓改造成前卫的艺术探索和启发空间。Crafton 汲取导演 Wes Anderson 的独特美学风格，特别研发全套儿童安全级几何软包游乐单椅、音乐工作室声学阻尼垫及定制科学实验室一体台。将极高安全合规性与天马行空的童趣设计完美结合。",
                    descEn:
                      "Transformation of an expansive historic barn into an avant-garde creative and educational wonderland. Inspired by Wes Anderson's cinematic narratives, Crafton manufactured highly customized, kid-safe interactive geometric play seats, soft music room acoustics, and bespoke science lab workbenches.",
                    detailDescCn:
                      "Chastje 藝術探索空間將拉脫維亞一座宏偉的歷史谷倉徹底改造為前衛、充滿靈感與童心童趣的教育與創意冒險樂園。我們深度致敬導演韋斯·安德森（Wes Anderson）的對稱美學與高飽和度色彩對抗，為空間高定開發了極具藝術感的幾何遊樂單椅與防塵防霉阻尼背板。為了保證兒童及教育空間的嚴苛安全，全系列軟包製品精選天然抗菌的有機羊毛圈圈絨 (BF-02)，觸感如同雲朵般綿密舒適，且極易清潔維護。框架及金屬點綴採用手工拉絲香檳金 (MT-02)，100% 通過歐盟 EN 71-3 玩具級無毒無害安全環保合規認證，讓藝術想像與安全防護並行不悖。",
                    detailDescEn:
                      "Transforming a massive historic agricultural barn in Latvia into an avant-garde creative and educational sanctuary. Deeply inspired by Wes Anderson's cinematic symmetry and color blocking, Crafton produced whimsical geometric play seats, soft musical acoustic dampening, and safe laboratory workstations. Prioritizing child safety and institutional longevity, we upholstered the soft seating in ultra-soft, naturally anti-microbial Organic Bouclé (BF-02), while the structural nodes feature sand-polished Anodized Champagne Gold (MT-02). Every piece is fully compliant with the European EN 71-3 child safety standards and Crib 5 regulations, keeping spaces endlessly creative yet chemically pristine.",
                    materials: [
                      { code: "BF-02", nameCn: "有機羊毛圈圈絨", nameEn: "Organic Bouclé" },
                      { code: "MT-02", nameCn: "手工拉絲香檳金", nameEn: "Hand-Brushed Champagne Gold" }
                    ],
                    img: "https://fosseyarora.com/wp-content/uploads/2023/03/Chastje-Header-Image-2.jpg",
                    tagCn: "艺术创意空间",
                    tagEn: "Creative & Educational Hub",
                    initials: "CJ",
                    specsCn: "规格: 欧盟 EN 71-3 儿童安全 / 材质: 无毒环保抗菌面料 / 产地: Crafton 研发中心",
                    specsEn:
                      "Specs: EN 71-3 (Child-Safe) & Crib 5 / Materials: Non-Toxic Eco-Textiles / Origin: Crafton Innovation Labs"
                  },
                  {
                    id: "CASE-FA-04",
                    titleCn: "罗宾逊奢华共享公寓",
                    titleEn: "The Robinson",
                    locationCn: "英国 伦敦温布利",
                    locationEn: "Wembley, London, UK",
                    descCn:
                      "一座极富英伦幽默感与张扬个性的高尚共享生活空间。Crafton 为其定制了号称“伦敦最长的”的多彩拼色沙发组、高光木质护墙板及隔音丝绒电话亭。空间融合了达米安·赫斯特的色彩冲突，在完美通过 Crib 5 高频商用消防测试的同时，打造出极致吸睛的社交地标。",
                    descEn:
                      "An unapologetic, highly eccentric co-living development. Crafton manufactured the spectacular 'longest lounge seating bank in London' for the residents' hub, alongside custom timber wall panels and velvet phone booths, balancing bold social-media-ready features with high-traffic Crib 5 safety compliance.",
                    detailDescCn:
                      "這是一次富有英倫幽默、反叛張揚個性與極高合約規格的共享生活空間實踐。為了替倫敦溫布利的 The Robinson 打造一個極具話題度的社交大堂，THE CRAFTON 為其高定製造了號稱「倫敦最長」的多彩拼色模塊沙發、高光煙熏尤加利 (WD-07) 護牆板，以及隔音私密絲絨電話亭。沙發選用頂級重磅奢級棉絨 (BF-12)，具備高達 100,000 次 Martindale 循環耐磨強度，並通過了高規格 Crib 5 商業消防安全防護測試。空間的色彩衝突與極高頻公共使用的耐候性在我們內部精密製造的閉環管控下得到了完美融合，成為倫敦新晉的網紅打卡地標。",
                    detailDescEn:
                      "A high-impact, eccentric B2B contract project designed to redefine luxury co-living in Wembley, London. Crafton manufactured the spectacular 'longest lounge seating bank in London' for the central residents' hub, alongside custom Smoked Eucalyptus (WD-07) millwork and acoustic velvet phone booths. The modular sofas are clad in our heavy-traffic Crimson Cotton Velvet (BF-12), carrying a 100k Martindale rub rate and fully certified to British Crib 5 fire-safety standards. This ambitious project showcases Crafton's capability to balance bold, social-media-ready custom aesthetics with heavy-duty commercial longevity and institutional compliance.",
                    materials: [
                      { code: "BF-12", nameCn: "重磅奢級棉絨", nameEn: "Heavyweight Cotton Velvet" },
                      { code: "WD-07", nameCn: "煙熏尤加利實木", nameEn: "Smoked Eucalyptus" }
                    ],
                    img: "https://fosseyarora.com/wp-content/uploads/2023/03/KILO-0358-0025-1-scaled.jpg",
                    tagCn: "奢华共享公寓",
                    tagEn: "Luxury Co-Living & Lifestyle",
                    initials: "TR",
                    specsCn: "规格: Crib 5 商业高合规 / 面料: 全定制高耐磨丝绒 / 产地: Crafton 制造基地",
                    specsEn:
                      "Specs: Crib 5 High-Traffic Compliant / Fabrics: Custom Velvet & Bouclé / Origin: Crafton East Factory"
                  },
                  {
                    id: "CASE-FA-05",
                    titleCn: "卡多根广场大平层",
                    titleEn: "Cadogan Square",
                    locationCn: "英国 伦敦切尔西",
                    locationEn: "Chelsea, London, UK",
                    descCn:
                      "对伦敦切尔西核心区顶级大平层的奢华家具重塑。Crafton 为其定制了直通天花板的高光珍珠色软包大床头背板、手工抛光黄铜茶几及皇家深紫丝绒单椅。精美家具与大理石壁炉优雅互衬，展现了古典建筑比例与现代工艺的完美交融。",
                    descEn:
                      "Refining the interior of an ultra-exclusive Chelsea apartment. Crafton crafted an extraordinary ceiling-height headboard, bespoke gold-finished brass coffee tables, and tailored velvet accent chairs in rich Royal Purple, demonstrating a flawless fusion of classical volume with minimalist craftsmanship.",
                    detailDescCn:
                      "座落於倫敦切爾西核心街區，這是一次對挑高頂層豪華大平層的極致改造。THE CRAFTON 秉持意式奢華設計哲學，為業主定制了高達 4.5 米、直通天花板的高光珍珠色手工軟包床頭大背板，選用頂級防污重磅棉絨 (BF-12)，在視覺與觸覺上給予業主包裹式的奢華蠶繭體驗。客廳茶幾則由大理石與手工拉絲香檳金 (MT-02) 圓管組裝而成，金屬表面經過氟碳防指紋膜塗層防護，即使在自然光照射下也絕無炫目反光。每件家具的製造均經過 Crafton 專屬高定坊工藝大師簽名認證，古典對稱比例與現代精密金工在這裡和諧共生。",
                    detailDescEn:
                      "Located in the heart of Chelsea, London, this high-end residential project is an exploration of volumetric luxury. Crafton fabricated an extraordinary 4.5-meter ceiling-height headboard, individually upholstered in Royal Crimson Cotton Velvet (BF-12) to provide a soft, enveloping 'cocoon' experience in the master suite. This is paired with custom-engineered coffee tables featuring Hand-Brushed Champagne Gold (MT-02) structural legs, treated with an active anti-fingerprint layer to retain pristine metal luster. Signed off and certified by Master Cho at the Crafton Atelier, this collection showcases the flawless synthesis of classical British volumes with high-end Italian furniture tailoring.",
                    materials: [
                      { code: "MT-02", nameCn: "手工拉絲香檳金", nameEn: "Hand-Brushed Champagne Gold" },
                      { code: "BF-12", nameCn: "重磅奢級棉絨", nameEn: "Heavyweight Cotton Velvet" }
                    ],
                    img: "https://fosseyarora.com/wp-content/uploads/2022/10/cadogan-sq-15.png",
                    tagCn: "顶级高奢公寓",
                    tagEn: "Ultra-Luxury Penthouse",
                    initials: "CS",
                    specsCn: "规格: Crib 5 消防合规 / 金属: 手工拉丝黄铜镀金 / 产地: Crafton 精工车间",
                    specsEn:
                      "Specs: Crib 5 Compliant / Metalwork: Brushed Brass & Gilded Frame / Origin: Crafton Specialist Atelier"
                  },
                  {
                    id: "CASE-FA-06",
                    titleCn: "骑士桥奢雅公馆",
                    titleEn: "Lancelot Knightsbridge",
                    locationCn: "英国 伦敦骑士桥",
                    locationEn: "Knightsbridge, London, UK",
                    descCn:
                      "座落于伦敦高档街区的触觉美学典范。Crafton 为其量身打造低重心现代极简沙发组，精选马海毛与真丝混纺面料，并配以手工对纹大理石圆茶几。深色亮漆实木收纳柜在水滴水晶吊灯的映照下，流淌出极具层次感且宁静祥和的安享氛围。",
                    descEn:
                      "A masterclass in tactile luxury within London's most exclusive district. Crafton fabricated low-profile modernist lounge seating in sumptuous mohair and silk-blend fabrics, coupled with bespoke book-matched marble coffee tables, creating an exceptionally layered and calm interior retreat.",
                    detailDescCn:
                      "這座坐落於倫敦最貴街區騎士橋的公寓，是 THE CRAFTON 將觸覺美學與自然奢石推向極致的代表作。客廳中央的主茶几選用奢華意式卡拉卡塔紫大理石 (ST-01)，工匠在車間進行了精準的手工對紋拼接，保留了大理石原生的魅惑紫色脈絡與象牙白背景的鮮明對比；低重心休閒沙發椅則選用比利時進口精梳雨露麻 (BF-08) 搭配馬海毛與真絲混紡。全系列護牆及實木收納櫃表面採用不遮蓋木紋的啞光烤漆工藝，搭配水滴形水晶瀑布吊燈的暖色光暈，在喧囂的倫敦市中心為精英業主開闢了一方極其奢雅、安寧祥和的私人安享殿堂。",
                    detailDescEn:
                      "A masterpiece of tactile luxury within London's most exclusive Knightsbridge enclave. Crafton fabricated low-profile lounge chairs finished in organic Belgian Combed Linen (BF-08), paired with custom-crafted coffee tables featuring book-matched Italian Calacatta Viola (ST-01) marble. Our stonemasons precision-cut the marble block to display its deep claret veins and cream-white breccia in seamless symmetrical harmony. Supported by rich, matte-lacquered ash cabinetry, the light reflecting from crystal waterfalls bounces softly across raw textures, creating an incredibly serene, deeply layered luxury retreat from the urban pulse.",
                    materials: [
                      { code: "ST-01", nameCn: "意大利卡拉卡塔紫大理石", nameEn: "Italian Calacatta Viola" },
                      { code: "BF-08", nameCn: "比利時精梳雨露亞麻", nameEn: "Belgian Combed Linen" }
                    ],
                    img: "https://fosseyarora.com/wp-content/uploads/2021/06/lancelot-knightsbridge-4.jpeg",
                    tagCn: "骑士桥奢雅公馆",
                    tagEn: "Premium Private Residence",
                    initials: "LK",
                    specsCn:
                      "规格: BS 5852 消防认证 / 木作: 哑光漆白蜡木 / 面料: 马海毛真丝混纺 / 产地: Crafton 高定坊",
                    specsEn:
                      "Specs: BS 5852 Certified / Timber: Bog Oak & Lacquered Ash / Fabric: Mohair & Silk Blend / Origin: Crafton Atelier"
                  },
                  {
                    id: "CASE-FA-07",
                    titleCn: "埃尼斯莫尔私人公馆",
                    titleEn: "Ennismore Townhouse",
                    locationCn: "英国 伦敦骑士桥",
                    locationEn: "Knightsbridge, London, UK",
                    descCn:
                      "埃尼斯莫尔花园之内的贵族联排别馆。Crafton 为其打造全套手工雕刻大餐桌、奢华大堂扶手椅以及私人控温酒窖的定制实木博古架。将现代都市的前卫细节融入伦敦经典的历史风貌，为业主量身缔造尊贵的英伦生活方式。",
                    descEn:
                      "Exuding sophistication in Ennismore Gardens, this historic townhouse was fitted with Crafton's premium custom seating, hand-carved dining furniture, and bespoke wood panels for the temperature-controlled private wine cellar, harmonizing ultra-chic modern details with heritage architecture.",
                    detailDescCn:
                      "位於騎士橋埃尼斯莫爾花園之內的古典貴族聯排公館，是一場古典歷史外殼與前衛奢華室內的深度對話。THE CRAFTON 為這座受歷史保護的建築定制了整套餐廳及休閒區家具。寬大的手作餐廳大餐桌以美洲黑胡桃木 (WD-01) 與沙比利紅木拼花打造，搭配選用頂級全粒面馬鞍皮 (TL-09) 手工包裹縫裝的餐椅，皮質手感細膩，邊緣走線平整如畫。私人恆溫酒窖博古架與護牆則經由我們數位化 CAD 精密測量，完美契合拱頂。全案在完美契合 Crib 5 消防標準的基礎上，為當代貴族生活方式進行了尊貴的量身定制。",
                    detailDescEn:
                      "Exuding historical elegance within Ennismore Gardens, Knightsbridge, this heritage townhouse was completely refitted with Crafton's signature joinery and custom contract seating. In the formal dining room, we installed an artisan-crafted marquetry table made of American Black Walnut (WD-01), paired with dining chairs hand-wrapped in vegetable-tanned, Full-Grain Saddle Leather (TL-09) showcasing tight double-stitching. The private temperature-controlled wine cellar shelves are engineered with millimetric CAD tolerances to match the historic brick vaults, successfully blending high-end B2B safety certifications (Crib 5) with timeless, aristocratic lifestyle design.",
                    materials: [
                      { code: "WD-01", nameCn: "FAS級美洲黑胡桃木", nameEn: "FAS American Black Walnut" },
                      { code: "TL-09", nameCn: "頂級全粒面馬鞍皮", nameEn: "Full-Grain Saddle Leather" }
                    ],
                    img: "https://fosseyarora.com/wp-content/uploads/2022/10/ennismore_fetures.png",
                    tagCn: "定制私享公馆",
                    tagEn: "Bespoke Townhouse",
                    initials: "ET",
                    specsCn:
                      "规格: Crib 5 物理合规 / 木作: 沙比利红木 / 皮革: 顶级全粒面纳帕皮 / 产地: Crafton 工艺车间",
                    specsEn:
                      "Specs: Crib 5 Compliant / Carpentry: Bespoke Sapele Mahogany / Leather: Full-Grain Nappa / Origin: Crafton Atelier"
                  },
                  {
                    id: "CASE-FA-08",
                    titleCn: "诺丁山奢雅别院",
                    titleEn: "St Lukes Mews",
                    locationCn: "英国 伦敦诺丁山",
                    locationEn: "Notting Hill, London, UK",
                    descCn:
                      "座落于经典电影取景地诺丁山，屡获殊荣的马车房革新项目。Crafton 为其专属定制了“奢华蚕茧”家具套包，包含高定防污雪尼尔现代模块化沙发、手工胡桃木床头柜，以及用于私密屋顶露台的户外级缅甸柚木躺椅，展现了极致雅致的都市生活美学。",
                    descEn:
                      "An award-winning Mews home transformation in iconic Notting Hill. Crafton developed a 'cozy cocoon' furniture package, featuring minimalist modular sofas in performance chenille, custom walnut bedside tables, and outdoor-grade teak loungers for the private rooftop terrace.",
                    detailDescCn:
                      "座落於經典電影《真愛至上》取景地諾丁山，這座屢獲殊榮的馬車房（Mews Home）翻新工程打破了常規室內佈局。設計師將生活起居空間置於頂層，以享受極致的自然採光。THE CRAFTON 為該項目量身定制了「奢華蠶繭」家具套包。客廳核心沙發選用防污、防潑水高定雪尼爾面料與比利時雨露麻 (BF-08) 混紡，並配有手工打磨的美洲黑胡桃木 (WD-01) 抽屜床頭櫃。而在屋頂花園露台，工匠則選用頂級緬甸金絲柚木，經多道手工戶外防腐油塗刷，打造出奢華的露天休閒躺椅，完美呈現都市隱逸與高奢功能主義的極致融合。",
                    detailDescEn:
                      "An award-winning carriage house (Mews) transformation located in the iconic, film-famous streets of Notting Hill. Embracing an upside-down open-plan penthouse layout to maximize skylight exposure, Crafton delivered a fully integrated 'cozy cocoon' residential package. The central lounge features modular seating upholstered in Belgian Combed Linen (BF-08) and performance chenille, paired with solid American Black Walnut (WD-01) bedside tables. On the private rooftop oasis, we deployed premium-grade Burma Teak loungers treated with marine-grade outdoor protectants, delivering an exquisite, highly functional retreat embodying London's finest urban living.",
                    materials: [
                      { code: "WD-01", nameCn: "FAS級美洲黑胡桃木", nameEn: "FAS American Black Walnut" },
                      { code: "BF-08", nameCn: "比利時精梳雨露亞麻", nameEn: "Belgian Combed Linen" }
                    ],
                    img: "https://fosseyarora.com/wp-content/uploads/2022/10/xLetC1cQ-2048x1365-1.jpeg",
                    tagCn: "诺丁山奢雅别院",
                    tagEn: "Bespoke Mews Renovation",
                    initials: "SL",
                    specsCn:
                      "规格: Crib 5 消防标准 / 木料: 缅甸柚木 & 北美黑胡桃 / 面料: 防污防泼水雪尼尔 / 产地: Crafton 户外线",
                    specsEn:
                      "Specs: Crib 5 Compliant / Timber: Burma Teak & American Walnut / Fabric: Stain-Resistant Chenille / Origin: Crafton Outdoor"
                  }
                ].map((c, idx) => (
                  <div
                    key={c.id}
                    className="case-study-card glass-card"
                    onClick={() => setSelectedProject(c)}
                    style={{
                      padding: 0,
                      overflow: "hidden",
                      display: "flex",
                      flexDirection: "column",
                      borderRadius: "8px",
                      border: "1px solid var(--glass-border)",
                      cursor: "pointer",
                      gridColumn: idx === 0 || idx === 3 ? "span 2" : "span 1"
                    }}
                  >
                    <div
                      style={{
                        height: idx === 0 || idx === 3 ? "500px" : "360px",
                        overflow: "hidden",
                        position: "relative"
                      }}
                    >
                      <img
                        src={c.img}
                        loading="lazy"
                        decoding="async"
                        style={{
                          width: "100%",
                          height: "100%",
                          objectFit: "cover"
                        }}
                        alt={c.titleEn}
                      />
                      <div
                        style={{
                          position: "absolute",
                          top: 0,
                          left: 0,
                          right: 0,
                          bottom: 0,
                          background: "linear-gradient(180deg, rgba(0,0,0,0) 40%, rgba(26,25,24,0.85) 100%)",
                          zIndex: 1
                        }}
                      ></div>
                      <div
                        style={{
                          position: "absolute",
                          left: "1.5rem",
                          bottom: "1.5rem",
                          zIndex: 2,
                          display: "flex",
                          flexDirection: "column",
                          gap: "0.3rem"
                        }}
                      >
                        <span
                          style={{
                            fontFamily: "var(--font-tech)",
                            color: "var(--accent-secondary)",
                            fontSize: "0.8rem",
                            fontWeight: "500",
                            letterSpacing: "2px",
                            textTransform: "uppercase"
                          }}
                        >
                          {c.initials} &nbsp;|&nbsp; {lang === "Cn" ? c.locationCn : c.locationEn}
                        </span>
                        <h4
                          style={{
                            margin: 0,
                            fontSize: idx === 0 || idx === 3 ? "1.6rem" : "1.3rem",
                            color: "#FAF7F2",
                            fontWeight: "300",
                            fontFamily: "var(--font-tech)",
                            letterSpacing: "1px",
                            textShadow: "0 2px 4px rgba(0,0,0,0.6)"
                          }}
                        >
                          {lang === "Cn" ? c.titleCn : c.titleEn}
                        </h4>
                      </div>
                      <span
                        style={{
                          position: "absolute",
                          top: "1rem",
                          right: "1rem",
                          background: "rgba(26, 25, 24, 0.75)",
                          color: "var(--accent-primary)",
                          padding: "0.3rem 0.6rem",
                          fontSize: "0.7rem",
                          borderRadius: "3px",
                          border: "1px solid rgba(255,255,255,0.1)",
                          zIndex: 2,
                          textTransform: "uppercase",
                          fontFamily: "var(--font-tech)"
                        }}
                      >
                        {lang === "Cn" ? c.tagCn : c.tagEn}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {marketingTab === "HowItWorks" && (
            <div
              className="animate-editorial-slide-up"
              style={{ maxWidth: "1200px", margin: "0 auto", padding: "4rem 2rem" }}
            >
              <div style={{ textAlign: "center", marginBottom: "4.5rem" }}>
                <span
                  style={{
                    fontSize: "0.72rem",
                    color: "#7C7267",
                    letterSpacing: "0.2em",
                    textTransform: "uppercase",
                    fontFamily: "var(--font-sans)",
                    display: "block",
                    marginBottom: "0.8rem"
                  }}
                >
                  {lang === "Cn" ? "合作流程" : "OUR WORKFLOW"}
                </span>
                <h2
                  style={{
                    fontSize: "2.5rem",
                    fontFamily: "var(--font-tech)",
                    color: "var(--text-primary)",
                    fontWeight: "300",
                    letterSpacing: "0.02em",
                    marginBottom: "1rem"
                  }}
                >
                  {lang === "Cn" ? "四大交付階段 ── 合作流程。" : "Four phases of seamless delivery."}
                </h2>
                <div
                  style={{
                    width: "40px",
                    height: "1.5px",
                    background: "var(--accent-primary)",
                    margin: "1.5rem auto 0 auto"
                  }}
                ></div>
              </div>

              {/* 4 columns layout connected by line */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
                  gap: "2.2rem",
                  position: "relative"
                }}
              >
                {/* Phase I */}
                <div
                  className="glass-card"
                  style={{
                    padding: "2.5rem 2rem",
                    borderRadius: "6px",
                    background: "var(--bg-secondary)",
                    border: "1px solid var(--glass-border)",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                    minHeight: "340px"
                  }}
                >
                  <div>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        marginBottom: "1.5rem"
                      }}
                    >
                      <span
                        style={{
                          fontFamily: "var(--font-sans)",
                          fontSize: "0.75rem",
                          fontWeight: "600",
                          letterSpacing: "1px",
                          textTransform: "uppercase",
                          color: "var(--accent-muted)"
                        }}
                      >
                        PHASE I
                      </span>
                      <svg
                        style={{ width: "18px", height: "18px", color: "var(--accent-primary)" }}
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth="1.5"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m.75 12h4.5m-1.5-1.5h1.5m-7.5-3h7.5M6 21.75h12a3 3 0 003-3V12a3 3 0 00-3-3H6a3 3 0 00-3 3v6.75a3 3 0 003 3z"
                        />
                      </svg>
                    </div>
                    <h3
                      style={{
                        fontFamily: "var(--font-tech)",
                        fontSize: "1.4rem",
                        fontWeight: "400",
                        color: "var(--text-primary)",
                        marginBottom: "1rem"
                      }}
                    >
                      {lang === "Cn" ? "項目對接與報價" : "Brief & Quote"}
                    </h3>
                    <p
                      style={{
                        fontSize: "0.88rem",
                        color: "var(--text-secondary)",
                        lineHeight: "1.7",
                        fontWeight: "300"
                      }}
                    >
                      {lang === "Cn"
                        ? "上傳 PDF 招標文件、粘貼 Excel 或是描述您的需求。我們將規格發送至三家受審代工廠進行比價，並並列展示供您挑選。"
                        : "Upload a PDF, paste an Excel, or describe what you need. We send to three vetted factories and lay the prices side by side. You pick."}
                    </p>
                  </div>
                  <div
                    style={{
                      borderTop: "1px solid rgba(124, 114, 103, 0.15)",
                      paddingTop: "1rem",
                      marginTop: "1.5rem",
                      fontFamily: "var(--font-sans)",
                      fontSize: "0.75rem",
                      fontWeight: "600",
                      letterSpacing: "1px",
                      color: "var(--accent-muted)"
                    }}
                  >
                    {lang === "Cn" ? "第 1-2 週" : "WEEKS 1-2"}
                  </div>
                </div>

                {/* Phase II */}
                <div
                  className="glass-card"
                  style={{
                    padding: "2.5rem 2rem",
                    borderRadius: "6px",
                    background: "var(--bg-secondary)",
                    border: "1px solid var(--glass-border)",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                    minHeight: "340px"
                  }}
                >
                  <div>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        marginBottom: "1.5rem"
                      }}
                    >
                      <span
                        style={{
                          fontFamily: "var(--font-sans)",
                          fontSize: "0.75rem",
                          fontWeight: "600",
                          letterSpacing: "1px",
                          textTransform: "uppercase",
                          color: "var(--accent-muted)"
                        }}
                      >
                        PHASE II
                      </span>
                      <svg
                        style={{ width: "18px", height: "18px", color: "var(--accent-primary)" }}
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth="1.5"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L6.832 19.82a4.5 4.5 0 01-1.897 1.13l-2.685.8.8-2.685a4.5 4.5 0 011.13-1.897L16.863 4.487zm0 0L19.5 7.125"
                        />
                      </svg>
                    </div>
                    <h3
                      style={{
                        fontFamily: "var(--font-tech)",
                        fontSize: "1.4rem",
                        fontWeight: "400",
                        color: "var(--text-primary)",
                        marginBottom: "1rem"
                      }}
                    >
                      {lang === "Cn" ? "規格定案與樣品" : "Spec & Samples"}
                    </h3>
                    <p
                      style={{
                        fontSize: "0.88rem",
                        color: "var(--text-secondary)",
                        lineHeight: "1.7",
                        fontWeight: "300"
                      }}
                    >
                      {lang === "Cn"
                        ? "系統自動生成幾何三視圖、立面與材料方案。實物樣品將快遞寄送至您的府上，一鍵審批即可正式投產。"
                        : "Drawings auto-generated from your brief — plan, elevation, section, materials. Physical samples shipped to your door. You approve in a tap."}
                    </p>
                  </div>
                  <div
                    style={{
                      borderTop: "1px solid rgba(124, 114, 103, 0.15)",
                      paddingTop: "1rem",
                      marginTop: "1.5rem",
                      fontFamily: "var(--font-sans)",
                      fontSize: "0.75rem",
                      fontWeight: "600",
                      letterSpacing: "1px",
                      color: "var(--accent-muted)"
                    }}
                  >
                    {lang === "Cn" ? "第 3-5 週" : "WEEKS 3-5"}
                  </div>
                </div>

                {/* Phase III (Burnt Terracotta Highlight) */}
                <div
                  className="glass-card"
                  style={{
                    padding: "2.5rem 2rem",
                    borderRadius: "6px",
                    background: "#B05B43", // Burnt Terracotta
                    border: "1px solid #B05B43",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                    minHeight: "340px",
                    color: "#FAF7F2",
                    boxShadow: "0 15px 35px rgba(176, 91, 67, 0.25)",
                    transform: "scale(1.03)",
                    zIndex: "5"
                  }}
                >
                  <div>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        marginBottom: "1.5rem"
                      }}
                    >
                      <span
                        style={{
                          fontFamily: "var(--font-sans)",
                          fontSize: "0.75rem",
                          fontWeight: "600",
                          letterSpacing: "1px",
                          textTransform: "uppercase",
                          color: "#EBE5DF"
                        }}
                      >
                        PHASE III
                      </span>
                      <svg
                        style={{ width: "18px", height: "18px", color: "#FAF7F2" }}
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth="1.5"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M2.036 12.322a1.012 1.012 0 010-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178z"
                        />
                        <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                      </svg>
                    </div>
                    <h3
                      style={{
                        fontFamily: "var(--font-tech)",
                        fontSize: "1.4rem",
                        fontWeight: "400",
                        color: "#FAF7F2",
                        marginBottom: "1rem"
                      }}
                    >
                      {lang === "Cn" ? "車間生產與追蹤" : "Production & Tracking"}
                    </h3>
                    <p
                      style={{
                        fontSize: "0.88rem",
                        color: "#FAF7F2",
                        opacity: "0.9",
                        lineHeight: "1.7",
                        fontWeight: "300"
                      }}
                    >
                      {lang === "Cn"
                        ? "生產節點實時更新，並配備高清車間質檢相片。覆蓋木架、軟包、油漆與包裝。工廠生產，您線上實時監看。"
                        : "Live milestone updates with photos at every stage. Frame · upholstery · finishing · packaging. The factory works. You watch."}
                    </p>
                  </div>
                  <div
                    style={{
                      borderTop: "1px solid rgba(250, 247, 242, 0.3)",
                      paddingTop: "1rem",
                      marginTop: "1.5rem",
                      fontFamily: "var(--font-sans)",
                      fontSize: "0.75rem",
                      fontWeight: "600",
                      letterSpacing: "1px",
                      color: "#FAF7F2"
                    }}
                  >
                    {lang === "Cn" ? "第 6-14 週" : "WEEKS 6-14"}
                  </div>
                </div>

                {/* Phase IV */}
                <div
                  className="glass-card"
                  style={{
                    padding: "2.5rem 2rem",
                    borderRadius: "6px",
                    background: "var(--bg-secondary)",
                    border: "1px solid var(--glass-border)",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                    minHeight: "340px"
                  }}
                >
                  <div>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        marginBottom: "1.5rem"
                      }}
                    >
                      <span
                        style={{
                          fontFamily: "var(--font-sans)",
                          fontSize: "0.75rem",
                          fontWeight: "600",
                          letterSpacing: "1px",
                          textTransform: "uppercase",
                          color: "var(--accent-muted)"
                        }}
                      >
                        PHASE IV
                      </span>
                      <svg
                        style={{ width: "18px", height: "18px", color: "var(--accent-primary)" }}
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth="1.5"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.959 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.57-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z"
                        />
                      </svg>
                    </div>
                    <h3
                      style={{
                        fontFamily: "var(--font-tech)",
                        fontSize: "1.4rem",
                        fontWeight: "400",
                        color: "var(--text-primary)",
                        marginBottom: "1rem"
                      }}
                    >
                      {lang === "Cn" ? "消防合規與交付" : "Compliance & Delivery"}
                    </h3>
                    <p
                      style={{
                        fontSize: "0.88rem",
                        color: "var(--text-secondary)",
                        lineHeight: "1.7",
                        fontWeight: "300"
                      }}
                    >
                      {lang === "Cn"
                        ? "出廠前須通過四重合規質檢關卡。單證與清關手續全託管。安全、百分百準時送達您的指定項目現場。"
                        : "Four compliance gates passed before anything ships. Documents cross-checked. Customs handled. Delivered to your site, on time."}
                    </p>
                  </div>
                  <div
                    style={{
                      borderTop: "1px solid rgba(124, 114, 103, 0.15)",
                      paddingTop: "1rem",
                      marginTop: "1.5rem",
                      fontFamily: "var(--font-sans)",
                      fontSize: "0.75rem",
                      fontWeight: "600",
                      letterSpacing: "1px",
                      color: "var(--accent-muted)"
                    }}
                  >
                    {lang === "Cn" ? "第 15-22 週" : "WEEKS 15-22"}
                  </div>
                </div>
              </div>
            </div>
          )}

          {marketingTab === "MaterialLibrary" && (
            <MaterialLibrary
              lang={lang}
              onProceedToContact={(text) => {
                setContactMessage(text);
                setMarketingTab("Contact");
                setTimeout(() => {
                  const el = document.getElementById("contact-section");
                  if (el) el.scrollIntoView({ behavior: "smooth" });
                }, 100);
              }}
            />
          )}

          {marketingTab === "BespokeFurniture" && (
            <ErrorBoundary lang={lang}>
              <div
                className="animate-editorial-slide-up"
                style={{ maxWidth: "1200px", margin: "0 auto", padding: "4rem 2rem" }}
              >
                {/* Block 1: Your order, automated. Backed by quiet, tireless AI. */}
                <div style={{ marginBottom: "5rem" }}>
                  <ClientPortalTeaser
                    lang={lang}
                    selectedFabric={selectedFabric}
                    selectedLeg={selectedLeg}
                    setActiveIntakeModal={setActiveIntakeModal}
                  />
                </div>

                {/* Block 2: AI Computer Vision QA Diagnostics */}
                <div
                  style={{ borderTop: "1px solid rgba(124, 114, 103, 0.15)", paddingTop: "5rem", marginBottom: "5rem" }}
                >
                  <CVQASimulator lang={lang} selectedFabric={selectedFabric} selectedLeg={selectedLeg} />
                </div>

                {/* Block 3: Bespoke contract furniture engineered to endure. */}
                <div style={{ borderTop: "1px solid rgba(124, 114, 103, 0.15)", paddingTop: "5rem" }}>
                  <div style={{ textAlign: "center", marginBottom: "4rem" }}>
                    <span
                      style={{
                        fontSize: "0.72rem",
                        color: "#7C7267",
                        letterSpacing: "0.2em",
                        textTransform: "uppercase",
                        fontFamily: "var(--font-sans)",
                        display: "block",
                        marginBottom: "0.8rem"
                      }}
                    >
                      {lang === "Cn" ? "高端定製" : "BESPOKE MANUFACTURING"}
                    </span>
                    <h2
                      style={{
                        fontSize: "2.5rem",
                        fontFamily: "var(--font-tech)",
                        color: "var(--text-primary)",
                        fontWeight: "300",
                        letterSpacing: "0.02em",
                        marginBottom: "1rem"
                      }}
                    >
                      {lang === "Cn"
                        ? "精雕細琢 ── 專屬合約定制系列。"
                        : "Bespoke contract furniture engineered to endure."}
                    </h2>
                    <div
                      style={{
                        width: "40px",
                        height: "1.5px",
                        background: "var(--accent-primary)",
                        margin: "1.5rem auto 0 auto"
                      }}
                    ></div>
                  </div>

                  {/* Craftsmanship Narratives Grid */}
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
                      gap: "2.5rem",
                      marginBottom: "1rem"
                    }}
                  >
                    {/* Story 1 */}
                    <div style={{ textAlign: "left" }}>
                      <h4
                        style={{
                          fontFamily: "var(--font-tech)",
                          fontSize: "1.25rem",
                          fontWeight: "400",
                          color: "var(--text-primary)",
                          marginBottom: "0.8rem"
                        }}
                      >
                        {lang === "Cn" ? "🌳 甄選可持續實木硬木" : "🌳 Premium Hardwood Selection"}
                      </h4>
                      <p
                        style={{
                          fontSize: "0.9rem",
                          color: "var(--text-secondary)",
                          lineHeight: "1.7",
                          fontWeight: "300"
                        }}
                      >
                        {lang === "Cn"
                          ? "所有框架均採用經 FSC 認證的美國黑胡桃木、白橡木與歐洲山毛櫸。木材含水率嚴格烘乾至 8% - 12%，確保在高濕或極乾氣候下均不起翹不開裂。"
                          : "We source FSC-certified American walnut, white oak, and European beech wood. Kiln-dried to 8%-12% moisture content to prevent wrapping, cracking or joint separation."}
                      </p>
                    </div>
                    {/* Story 2 */}
                    <div style={{ textAlign: "left" }}>
                      <h4
                        style={{
                          fontFamily: "var(--font-tech)",
                          fontSize: "1.25rem",
                          fontWeight: "400",
                          color: "var(--text-primary)",
                          marginBottom: "0.8rem"
                        }}
                      >
                        {lang === "Cn" ? "✨ 意式砂光金屬與表面處理" : "✨ Artisan Sand-Polished Metal Finishes"}
                      </h4>
                      <p
                        style={{
                          fontSize: "0.9rem",
                          color: "var(--text-secondary)",
                          lineHeight: "1.7",
                          fontWeight: "300"
                        }}
                      >
                        {lang === "Cn"
                          ? "配備香檳金拉絲、黑鈦拉丝與高精砂光不銹鋼。所有焊接均由十年以上匠人手工打磨、拋光，保證在自然光下展現無接縫、無瑕疵的完美過渡。"
                          : "Brushed champagne bronze, matte gunmetal, and micro-sanded stainless steel. Every joint is hand-shielded and polished by seasoned artisans to eliminate visible seams."}
                      </p>
                    </div>
                    {/* Story 3 */}
                    <div style={{ textAlign: "left" }}>
                      <h4
                        style={{
                          fontFamily: "var(--font-tech)",
                          fontSize: "1.25rem",
                          fontWeight: "400",
                          color: "var(--text-primary)",
                          marginBottom: "0.8rem"
                        }}
                      >
                        {lang === "Cn" ? "🔥 英國 BS 5852 Crib 5 消防標準" : "🔥 Strict UK BS 5852 Crib 5 Compliance"}
                      </h4>
                      <p
                        style={{
                          fontSize: "0.9rem",
                          color: "var(--text-secondary)",
                          lineHeight: "1.7",
                          fontWeight: "300"
                        }}
                      >
                        {lang === "Cn"
                          ? "專為高奢酒店、會所和公共場所設計。所有海綿和麵料均默認提供 BS 5852 阻燃測試證書，出廠前進行明火噴槍考驗，確保萬無一失。"
                          : "Engineered specifically for boutique hospitality and public spaces. All foam cores, interliners, and fabrics come fully certified to British BS 5852 fire safety requirements."}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </ErrorBoundary>
          )}

          {marketingTab === "SetFurniture" && (
            <SetFurnitureCatalog
              lang={lang}
              categorySlug={setFurnitureCategory}
              productId={setFurnitureProduct}
              onSelectCategory={(categorySlug) => {
                setSetFurnitureCategory(categorySlug);
                setSetFurnitureProduct("");
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              onSelectProduct={(productId) => {
                setSetFurnitureProduct(productId);
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              onBackToCatalog={() => {
                setSetFurnitureProduct("");
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              onRequestQuote={(selections) => {
                const selectedItems = Array.isArray(selections) ? selections : [];
                const totalQuantity = selectedItems.reduce(
                  (total, selection) => total + Number(selection.quantity || 0),
                  0
                );
                setPendingSetFurnitureSelection(selectedItems);
                setModalProjectName(
                  selectedItems.length === 1
                    ? `${selectedItems[0].product.name} Project`
                    : lang === "Cn"
                      ? "Set Furniture 家具项目"
                      : "Set Furniture Project"
                );
                setModalDestination("");
                setModalQuantity(`${totalQuantity} pcs / ${selectedItems.length} designs`);
                setModalTextBrief(
                  selectedItems
                    .map(
                      ({ product, category, quantity }) =>
                        `${quantity} × ${product.name} (${product.code}). Category: ${category.nameEn}. Price: to be quoted. Material: ${product.material || "To confirm"}. Reference dimensions: ${product.dimensions || "To confirm"}.`
                    )
                    .join("\n")
                );
                setActiveIntakeModal("item");
              }}
            />
          )}

          {marketingTab === "LegacySetFurniture" && (
            <div
              className="animate-editorial-slide-up"
              style={{ maxWidth: "1200px", margin: "0 auto", padding: "4rem 2rem" }}
            >
              <div style={{ textAlign: "center", marginBottom: "4.5rem" }}>
                <span
                  style={{
                    fontSize: "0.72rem",
                    color: "#7C7267",
                    letterSpacing: "0.2em",
                    textTransform: "uppercase",
                    fontFamily: "var(--font-sans)",
                    display: "block",
                    marginBottom: "0.8rem"
                  }}
                >
                  {lang === "Cn" ? "標準套配" : "CURATED SET COLLECTIONS"}
                </span>
                <h2
                  style={{
                    fontSize: "2.5rem",
                    fontFamily: "var(--font-tech)",
                    color: "var(--text-primary)",
                    fontWeight: "300",
                    letterSpacing: "0.02em",
                    marginBottom: "1rem"
                  }}
                >
                  {lang === "Cn" ? "標準套配系列 ── B2B 整合採購方案。" : "Curated contract furniture packages."}
                </h2>
                <div
                  style={{
                    width: "40px",
                    height: "1.5px",
                    background: "var(--accent-primary)",
                    margin: "1.5rem auto 0 auto"
                  }}
                ></div>
              </div>

              {/* Curated sets grid */}
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "5rem"
                }}
              >
                {/* Suite 1: Milano Elegance */}
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "1fr 1fr",
                    gap: "3.5rem",
                    alignItems: "center"
                  }}
                  className="hidden-mobile-grid"
                >
                  <div className="glass-card" style={{ borderRadius: "6px", overflow: "hidden", aspectRatio: "4/3" }}>
                    <img
                      src={IMAGES.setMilano}
                      alt="Milano Elegance Lobby Package"
                      loading="lazy"
                      decoding="async"
                      style={{ width: "100%", height: "100%", objectFit: "cover" }}
                    />
                  </div>
                  <div style={{ textAlign: "left" }}>
                    <span
                      style={{
                        fontSize: "0.68rem",
                        color: "#B05B43",
                        fontWeight: "600",
                        letterSpacing: "1px",
                        textTransform: "uppercase",
                        display: "block",
                        marginBottom: "0.5rem"
                      }}
                    >
                      {lang === "Cn" ? "大堂奢華系列" : "LOBBY & LOUNGE"}
                    </span>
                    <h3
                      style={{
                        fontFamily: "var(--font-tech)",
                        fontSize: "2rem",
                        fontWeight: "400",
                        color: "var(--text-primary)",
                        marginBottom: "1rem"
                      }}
                    >
                      {lang === "Cn" ? "「米蘭雅緻」大堂配套 (Milano Elegance)" : "Milano Elegance Lobby Package"}
                    </h3>
                    <p
                      style={{
                        fontSize: "0.92rem",
                        color: "var(--text-secondary)",
                        lineHeight: "1.8",
                        fontWeight: "300",
                        marginBottom: "1.8rem"
                      }}
                    >
                      {lang === "Cn"
                        ? "專為高端精品酒店及豪宅大堂設計。低矮流線的休閒沙發、天然洞石茶几與實木胡桃木邊櫃完美交融，營造優雅、內斂的意大利極簡尊貴質感。"
                        : "Low-profile lounge suites in travertine and sand-washed linen. Curated for luxury hotel receptions and elite apartment lobbies, blending rich walnut credenzas and custom sculptural brass armchairs."}
                    </p>
                    <div
                      style={{
                        background: "var(--bg-secondary)",
                        padding: "1.2rem",
                        borderRadius: "4px",
                        border: "1px solid var(--glass-border)",
                        marginBottom: "2rem"
                      }}
                    >
                      <div style={{ fontSize: "0.8rem", color: "var(--text-secondary)", lineHeight: "1.6" }}>
                        <strong>{lang === "Cn" ? "套配清單：" : "Package Includes:"}</strong>
                        <br />
                        {lang === "Cn"
                          ? "2x 大堂定制休閒沙發, 4x 洞石不規則邊几, 1x 實木胡桃木定制邊櫃, 2x 藝術雕塑單椅。"
                          : "2x Lounge Sofas, 4x Travertine Side Tables, 1x Solid Walnut Credenza, 2x Sculptural Accent Chairs."}
                      </div>
                      <div
                        style={{
                          display: "flex",
                          gap: "2rem",
                          marginTop: "1rem",
                          borderTop: "1px solid rgba(124,114,103,0.1)",
                          paddingTop: "0.8rem"
                        }}
                      >
                        <div>
                          <span style={{ fontSize: "0.65rem", color: "var(--text-muted)", display: "block" }}>
                            {lang === "Cn" ? "估算體積" : "EST. VOLUME"}
                          </span>
                          <strong style={{ fontSize: "0.9rem", color: "var(--text-primary)" }}>14.5 m³</strong>
                        </div>
                        <div>
                          <span style={{ fontSize: "0.65rem", color: "var(--text-muted)", display: "block" }}>
                            {lang === "Cn" ? "定制工期" : "PRODUCTION LEAD"}
                          </span>
                          <strong style={{ fontSize: "0.9rem", color: "var(--text-primary)" }}>
                            8 {lang === "Cn" ? "週" : "Weeks"}
                          </strong>
                        </div>
                      </div>
                    </div>
                    <button
                      className="btn-premium"
                      style={{ padding: "0.6rem 1.6rem" }}
                      onClick={() => {
                        setModalProjectName("Milano Elegance Lobby Curated Package");
                        setModalDestination("London, UK");
                        setModalQuantity("15 sets");
                        setActiveIntakeModal("item");
                      }}
                    >
                      {lang === "Cn" ? "索取本套配最優報價 →" : "Request Curated Quote →"}
                    </button>
                  </div>
                </div>

                <hr style={{ border: "none", borderTop: "1px solid rgba(124, 114, 103, 0.15)" }} />

                {/* Suite 2: Toscana Warmth */}
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "1fr 1fr",
                    gap: "3.5rem",
                    alignItems: "center"
                  }}
                  className="hidden-mobile-grid"
                >
                  <div style={{ textAlign: "left" }}>
                    <span
                      style={{
                        fontSize: "0.68rem",
                        color: "#B05B43",
                        fontWeight: "600",
                        letterSpacing: "1px",
                        textTransform: "uppercase",
                        display: "block",
                        marginBottom: "0.5rem"
                      }}
                    >
                      {lang === "Cn" ? "精品客房系列" : "SUITE & BEDROOM"}
                    </span>
                    <h3
                      style={{
                        fontFamily: "var(--font-tech)",
                        fontSize: "2rem",
                        fontWeight: "400",
                        color: "var(--text-primary)",
                        marginBottom: "1rem"
                      }}
                    >
                      {lang === "Cn" ? "「托斯卡納溫馨」客房配套 (Toscana Warmth)" : "Toscana Warmth Bedroom Suite"}
                    </h3>
                    <p
                      style={{
                        fontSize: "0.92rem",
                        color: "var(--text-secondary)",
                        lineHeight: "1.8",
                        fontWeight: "300",
                        marginBottom: "1.8rem"
                      }}
                    >
                      {lang === "Cn"
                        ? "溫暖的實木胡桃木床架、手工縫製的真皮床頭背板與暗青銅金屬配件完美匹配。為酒店住客提供沉浸式的托斯卡納莊園暖意與極致安寧體驗。"
                        : "Warm walnut bedframes, hand-stitched leather panels, and bronze fixtures. Curated to wrap guests in Tuscan serenity, creating an inviting, residential-grade feel with contract-grade durability."}
                    </p>
                    <div
                      style={{
                        background: "var(--bg-secondary)",
                        padding: "1.2rem",
                        borderRadius: "4px",
                        border: "1px solid var(--glass-border)",
                        marginBottom: "2rem"
                      }}
                    >
                      <div style={{ fontSize: "0.8rem", color: "var(--text-secondary)", lineHeight: "1.6" }}>
                        <strong>{lang === "Cn" ? "套配清單：" : "Package Includes:"}</strong>
                        <br />
                        {lang === "Cn"
                          ? "1x 奢華大床架 (真皮靠背), 2x 特製床頭櫃, 1x 全實木書桌椅, 1x 精奢客房單人沙發, 1x 一體化衣櫃。"
                          : "1x King Bedframe, 2x Integrated Nightstands, 1x Writing Desk, 1x Lounge Armchair, 1x Wardrobe."}
                      </div>
                      <div
                        style={{
                          display: "flex",
                          gap: "2rem",
                          marginTop: "1rem",
                          borderTop: "1px solid rgba(124,114,103,0.1)",
                          paddingTop: "0.8rem"
                        }}
                      >
                        <div>
                          <span style={{ fontSize: "0.65rem", color: "var(--text-muted)", display: "block" }}>
                            {lang === "Cn" ? "估算體積" : "EST. VOLUME"}
                          </span>
                          <strong style={{ fontSize: "0.9rem", color: "var(--text-primary)" }}>11.2 m³</strong>
                        </div>
                        <div>
                          <span style={{ fontSize: "0.65rem", color: "var(--text-muted)", display: "block" }}>
                            {lang === "Cn" ? "定制工期" : "PRODUCTION LEAD"}
                          </span>
                          <strong style={{ fontSize: "0.9rem", color: "var(--text-primary)" }}>
                            10 {lang === "Cn" ? "週" : "Weeks"}
                          </strong>
                        </div>
                      </div>
                    </div>
                    <button
                      className="btn-premium"
                      style={{ padding: "0.6rem 1.6rem" }}
                      onClick={() => {
                        setModalProjectName("Toscana Curated Guestrooms Suite");
                        setModalDestination("Florence, Italy");
                        setModalQuantity("40 sets");
                        setActiveIntakeModal("item");
                      }}
                    >
                      {lang === "Cn" ? "索取本套配最優報價 →" : "Request Curated Quote →"}
                    </button>
                  </div>
                  <div className="glass-card" style={{ borderRadius: "6px", overflow: "hidden", aspectRatio: "4/3" }}>
                    <img
                      src={IMAGES.setToscana}
                      alt="Toscana Curated Bed Suite"
                      loading="lazy"
                      decoding="async"
                      style={{ width: "100%", height: "100%", objectFit: "cover" }}
                    />
                  </div>
                </div>

                <hr style={{ border: "none", borderTop: "1px solid rgba(124, 114, 103, 0.15)" }} />

                {/* Suite 3: Venezia Contemporary */}
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "1fr 1fr",
                    gap: "3.5rem",
                    alignItems: "center"
                  }}
                  className="hidden-mobile-grid"
                >
                  <div className="glass-card" style={{ borderRadius: "6px", overflow: "hidden", aspectRatio: "4/3" }}>
                    <img
                      src={IMAGES.setVenezia}
                      alt="Venezia Dining Set"
                      loading="lazy"
                      decoding="async"
                      style={{ width: "100%", height: "100%", objectFit: "cover" }}
                    />
                  </div>
                  <div style={{ textAlign: "left" }}>
                    <span
                      style={{
                        fontSize: "0.68rem",
                        color: "#B05B43",
                        fontWeight: "600",
                        letterSpacing: "1px",
                        textTransform: "uppercase",
                        display: "block",
                        marginBottom: "0.5rem"
                      }}
                    >
                      {lang === "Cn" ? "精緻餐廚系列" : "FINE DINING RESTAURANT"}
                    </span>
                    <h3
                      style={{
                        fontFamily: "var(--font-tech)",
                        fontSize: "2rem",
                        fontWeight: "400",
                        color: "var(--text-primary)",
                        marginBottom: "1rem"
                      }}
                    >
                      {lang === "Cn"
                        ? "「威尼斯現代」餐廚系列 (Venezia Contemporary)"
                        : "Venezia Contemporary Dining Set"}
                    </h3>
                    <p
                      style={{
                        fontSize: "0.92rem",
                        color: "var(--text-secondary)",
                        lineHeight: "1.8",
                        fontWeight: "300",
                        marginBottom: "1.8rem"
                      }}
                    >
                      {lang === "Cn"
                        ? "雕塑般的白橡木長餐几、圓潤低背皮質餐椅與奢華大理石餐邊櫃交錯，展現極具張力的幾何美感與威尼斯運河畔的現代風韻。"
                        : "Sculptural oak dining tables and low-back dining chairs. Crafted for high-end boutique restaurants and VIP dining rooms, with brushed travertine sidings and premium contract grain leather."}
                    </p>
                    <div
                      style={{
                        background: "var(--bg-secondary)",
                        padding: "1.2rem",
                        borderRadius: "4px",
                        border: "1px solid var(--glass-border)",
                        marginBottom: "2rem"
                      }}
                    >
                      <div style={{ fontSize: "0.8rem", color: "var(--text-secondary)", lineHeight: "1.6" }}>
                        <strong>{lang === "Cn" ? "套配清單：" : "Package Includes:"}</strong>
                        <br />
                        {lang === "Cn"
                          ? "1x 雕塑白橡木長餐几 (10人座), 10x 精製低背牛皮餐椅, 1x 奢華大理石定制餐邊櫃。"
                          : "1x 10-Seater Oak Table, 10x Tailored Leather Dining Chairs, 1x Marble Sideboard."}
                      </div>
                      <div
                        style={{
                          display: "flex",
                          gap: "2rem",
                          marginTop: "1rem",
                          borderTop: "1px solid rgba(124,114,103,0.1)",
                          paddingTop: "0.8rem"
                        }}
                      >
                        <div>
                          <span style={{ fontSize: "0.65rem", color: "var(--text-muted)", display: "block" }}>
                            {lang === "Cn" ? "估算體積" : "EST. VOLUME"}
                          </span>
                          <strong style={{ fontSize: "0.9rem", color: "var(--text-primary)" }}>8.8 m³</strong>
                        </div>
                        <div>
                          <span style={{ fontSize: "0.65rem", color: "var(--text-muted)", display: "block" }}>
                            {lang === "Cn" ? "定制工期" : "PRODUCTION LEAD"}
                          </span>
                          <strong style={{ fontSize: "0.9rem", color: "var(--text-primary)" }}>
                            7 {lang === "Cn" ? "週" : "Weeks"}
                          </strong>
                        </div>
                      </div>
                    </div>
                    <button
                      className="btn-premium"
                      style={{ padding: "0.6rem 1.6rem" }}
                      onClick={() => {
                        setModalProjectName("Venezia Restaurant Sourcing Package");
                        setModalDestination("Venice, Italy");
                        setModalQuantity("10 sets");
                        setActiveIntakeModal("item");
                      }}
                    >
                      {lang === "Cn" ? "索取本套配最優報價 →" : "Request Curated Quote →"}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {marketingTab === "Contact" && (
            <div
              id="contact-section"
              className="animate-fade-in"
              style={{ maxWidth: "1200px", margin: "0 auto", padding: "0 2rem" }}
            >
              {renderContactBlock()}
            </div>
          )}

          {renderFooter()}
        </div>
      )}

      {/* VIEW 2: Supplier production portal */}
      {currentView === "SupplierPortal" && isSupplierUser && (
        <SupplierProductionPortal lang={lang} user={user} supabaseClient={getSupabaseBrowserClient()} />
      )}

      {currentView === "ClientPortal" && supabaseSessionUser?.id && (
        <ProjectSupportWidget key={supabaseSessionUser.id} api={callProjectSupport} lang={lang} />
      )}
      {/* VIEW 3: Client Portal (Member Center) */}
      {currentView === "ClientPortal" && (
        <div
          className={`crafton-client-view animate-fade-in ${clientPortalTab === "Tracker" ? "client-tracker-mode" : ""} ${clientPortalTab === "Intake" ? "client-intake-mode" : ""}`}
          style={{
            padding: ["Tracker", "Intake"].includes(clientPortalTab) ? "0" : "2rem",
            maxWidth: ["Tracker", "Intake"].includes(clientPortalTab) ? "none" : "1200px",
            margin: "0 auto"
          }}
        >
          {!user ? (
            /* Premium Hard Gated Information Screen if not logged in */
            <div
              className="glass-card"
              style={{
                maxWidth: "800px",
                margin: "4rem auto",
                padding: "4rem 3rem",
                textAlign: "center",
                background: "#FAF9F6",
                border: "1px solid rgba(124, 114, 103, 0.15)",
                borderRadius: "16px",
                boxShadow: "0 20px 40px rgba(28, 27, 24, 0.05)"
              }}
            >
              <span
                className="logo-badge"
                style={{
                  marginBottom: "1.5rem",
                  background: "rgba(124, 114, 103, 0.08)",
                  color: "var(--accent-primary)"
                }}
              >
                {lang === "Cn" ? "商業機密安全防護門檻" : "COMMERCIAL INTELLECTUAL PROPERTY SECURITY"}
              </span>
              <h2
                style={{
                  fontFamily: "'Outfit', 'Inter', sans-serif",
                  fontWeight: "600",
                  fontSize: "2.5rem",
                  letterSpacing: "-0.02em",
                  color: "#1C1B18",
                  marginBottom: "1.5rem",
                  lineHeight: "1.2"
                }}
              >
                {lang === "Cn" ? "高端合約製造圖紙與規格保護" : "Secure Gate: Drawings & Specifications"}
              </h2>
              <p
                style={{
                  fontFamily: "'Georgia', serif",
                  fontSize: "1.15rem",
                  fontStyle: "italic",
                  color: "#7C7267",
                  lineHeight: "1.8",
                  maxWidth: "600px",
                  margin: "0 auto 2.5rem auto"
                }}
              >
                {lang === "Cn"
                  ? "「為確保定製合約家具圖紙、BOM 材料清單及工廠競標數據等商業機密，我們對該客戶專區實施 RLS 加密。請登入或註冊您的 B2B 設計師帳戶以查看或導入新項目。」"
                  : "“To protect proprietary contract drawings, manufacturing BOM specifications, and competitive factory bids, this dashboard is guarded by secure RLS. Please sign in or register to access the premium project tracker or submit new briefs.”"}
              </p>
              <div style={{ display: "flex", gap: "1.5rem", justifyContent: "center" }}>
                <button
                  className="btn-premium"
                  style={{ padding: "0.8rem 2.5rem", fontSize: "1rem" }}
                  onClick={() => {
                    setAuthMode("login");
                    setShowAuthGate(true);
                  }}
                >
                  {lang === "Cn" ? "登入帳戶" : "Sign In"}
                </button>
                <button
                  className="btn-secondary"
                  style={{ padding: "0.8rem 2.5rem", fontSize: "1rem", borderColor: "rgba(124, 114, 103, 0.3)" }}
                  onClick={() => {
                    setAuthMode("signup");
                    setShowAuthGate(true);
                  }}
                >
                  {lang === "Cn" ? "註冊新帳戶" : "Create Account"}
                </button>
              </div>
            </div>
          ) : (
            /* Authenticated Client View with Dual Tab */
            <>
              <div
                className="client-portal-legacy-heading"
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: "1.5rem",
                  borderBottom: "1px solid var(--glass-border)",
                  paddingBottom: "1rem",
                  flexWrap: "wrap",
                  gap: "1rem"
                }}
              >
                <div>
                  <h2 style={{ fontFamily: "var(--font-tech)", color: "var(--accent-cyan)", marginBottom: "0.3rem" }}>
                    {lang === "Cn" ? "THE CRAFTON - 客戶專屬控制台" : "THE CRAFTON - CLIENT CONSOLE"}
                  </h2>
                  <div style={{ display: "flex", gap: "1.5rem", marginTop: "0.5rem" }}>
                    <span
                      onClick={() => setClientPortalTab("Intake")}
                      style={{
                        fontSize: "1rem",
                        fontFamily: "var(--font-tech)",
                        fontWeight: "600",
                        color: clientPortalTab === "Intake" ? "var(--accent-primary)" : "var(--text-secondary)",
                        borderBottom: clientPortalTab === "Intake" ? "2px solid var(--accent-primary)" : "none",
                        paddingBottom: "0.4rem",
                        cursor: "pointer",
                        transition: "all 0.2s ease"
                      }}
                    >
                      <svg
                        style={{ width: "16px", height: "16px", marginRight: "6px" }}
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z" />
                      </svg>
                      <span>{lang === "Cn" ? "需求詳情錄入 (Project Intake)" : "Project Intake (New Sketch)"}</span>
                    </span>
                    <span
                      onClick={() => setClientPortalTab("Support")}
                      style={{
                        fontSize: "1rem",
                        fontFamily: "var(--font-tech)",
                        fontWeight: "600",
                        color: clientPortalTab === "Support" ? "var(--accent-primary)" : "var(--text-secondary)",
                        borderBottom: clientPortalTab === "Support" ? "2px solid var(--accent-primary)" : "none",
                        paddingBottom: "0.4rem",
                        cursor: "pointer",
                        transition: "all 0.2s ease",
                        display: "none",
                        alignItems: "center"
                      }}
                    >
                      <svg
                        style={{ width: "16px", height: "16px", marginRight: "6px" }}
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M21 15a4 4 0 01-4 4H8l-5 3V7a4 4 0 014-4h10a4 4 0 014 4z" />
                        <path d="M8 9h8M8 13h5" />
                      </svg>
                      <span>{lang === "Cn" ? "项目客服接待" : "Project Concierge"}</span>
                    </span>
                    <span
                      onClick={() => setClientPortalTab("Tracker")}
                      style={{
                        fontSize: "1rem",
                        fontFamily: "var(--font-tech)",
                        fontWeight: "600",
                        color: clientPortalTab === "Tracker" ? "var(--accent-primary)" : "var(--text-secondary)",
                        borderBottom: clientPortalTab === "Tracker" ? "2px solid var(--accent-primary)" : "none",
                        paddingBottom: "0.4rem",
                        cursor: "pointer",
                        transition: "all 0.2s ease",
                        display: "inline-flex",
                        alignItems: "center"
                      }}
                    >
                      <svg
                        style={{ width: "16px", height: "16px", marginRight: "6px" }}
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M18 20V10M12 20V4M6 20v-6" />
                      </svg>
                      <span>
                        {lang === "Cn" ? "進度跟蹤看板 (Interactive Tracker)" : "Interactive Tracker & Specs"}
                      </span>
                    </span>
                  </div>
                </div>
                <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "0.3rem" }}>
                  <div
                    style={{
                      background: "rgba(124, 114, 103, 0.08)",
                      padding: "0.4rem 1rem",
                      borderRadius: "2px",
                      border: "1px solid var(--glass-border)",
                      fontSize: "0.85rem"
                    }}
                  >
                    <strong
                      style={{ color: "var(--accent-primary)", fontFamily: "var(--font-tech)", fontWeight: "bold" }}
                    >
                      {lang === "Cn" ? "項目與訂單總覽" : "Projects & Orders Overview"}
                    </strong>
                  </div>
                  <span style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                    {lang === "Cn"
                      ? `設計師: ${user.name} | 公司: ${user.company}`
                      : `Designer: ${user.name} | Co: ${user.company}`}
                  </span>
                </div>
              </div>

              {clientPortalTab === "Support" && (
                <div
                  className="dashboard-panels animate-fade-in"
                  style={{ display: "grid", gridTemplateColumns: "1.2fr 0.8fr", gap: "2rem", marginTop: "1.5rem" }}
                >
                  <div
                    className="glass-card"
                    style={{ padding: "1.5rem", display: "flex", flexDirection: "column", minHeight: "620px" }}
                  >
                    <div
                      className="panel-header"
                      style={{
                        marginBottom: "1rem",
                        borderBottom: "1px solid rgba(124, 114, 103, 0.1)",
                        paddingBottom: "1rem"
                      }}
                    >
                      <div
                        className="panel-title"
                        style={{
                          fontFamily: "var(--font-tech)",
                          fontSize: "1.05rem",
                          display: "flex",
                          alignItems: "center",
                          gap: "8px"
                        }}
                      >
                        <svg
                          style={{ width: "18px", height: "18px", color: "var(--accent-primary)" }}
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="M21 15a4 4 0 01-4 4H8l-5 3V7a4 4 0 014-4h10a4 4 0 014 4z" />
                          <path d="M8 9h8M8 13h5" />
                        </svg>
                        <span>{lang === "Cn" ? "Crafton 项目客服" : "Crafton Concierge"}</span>
                      </div>
                      <p
                        style={{
                          margin: "0.5rem 0 0",
                          fontSize: "0.8rem",
                          color: "var(--text-muted)",
                          lineHeight: "1.5"
                        }}
                      >
                        {lang === "Cn"
                          ? "请直接描述您的项目需求，也可以上传图纸、图片、PDF 或 Excel 清单。我们会整理成项目资料并安排专人跟进。"
                          : "Describe your project brief or upload drawings, images, PDFs, or Excel lists. We will organize the materials and follow up with a project draft."}
                      </p>
                    </div>

                    <div
                      style={{
                        flex: 1,
                        overflowY: "auto",
                        display: "flex",
                        flexDirection: "column",
                        gap: "0.75rem",
                        padding: "0.5rem",
                        background: "rgba(124, 114, 103, 0.025)",
                        border: "1px solid rgba(124, 114, 103, 0.12)",
                        borderRadius: "4px"
                      }}
                    >
                      {supportMessages.map((message, idx) => (
                        <div
                          key={`${message.sender}-${idx}`}
                          style={{
                            alignSelf: message.sender === "client" ? "flex-end" : "flex-start",
                            maxWidth: "78%",
                            padding: "0.75rem 0.85rem",
                            borderRadius: "4px",
                            background: message.sender === "client" ? "rgba(74, 61, 51, 0.92)" : "#FFFFFF",
                            color: message.sender === "client" ? "#FFFFFF" : "var(--text-primary)",
                            border:
                              message.sender === "client"
                                ? "1px solid rgba(74, 61, 51, 0.2)"
                                : "1px solid rgba(124, 114, 103, 0.16)",
                            boxShadow: "0 8px 24px rgba(0,0,0,0.04)",
                            fontSize: "0.86rem",
                            lineHeight: "1.55",
                            whiteSpace: "pre-wrap"
                          }}
                        >
                          {message.sender === "client" ? message.text : customerServiceText(message.text)}
                        </div>
                      ))}
                      {supportIsTyping && (
                        <div
                          style={{
                            alignSelf: "flex-start",
                            padding: "0.65rem 0.8rem",
                            borderRadius: "4px",
                            background: "#FFFFFF",
                            border: "1px solid rgba(124, 114, 103, 0.16)",
                            color: "var(--text-muted)",
                            fontSize: "0.82rem"
                          }}
                        >
                          {lang === "Cn" ? "项目客服正在整理回复..." : "Crafton concierge is drafting..."}
                        </div>
                      )}
                    </div>

                    <form
                      onSubmit={handleSupportSend}
                      style={{ marginTop: "1rem", display: "flex", gap: "0.65rem", alignItems: "stretch" }}
                    >
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => document.getElementById("support-file-upload").click()}
                        title={lang === "Cn" ? "上传客户文件" : "Upload client file"}
                        style={{ width: "44px", minWidth: "44px", padding: 0, display: "grid", placeItems: "center" }}
                      >
                        <svg
                          style={{ width: "17px", height: "17px" }}
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="M21.44 11.05l-8.49 8.49a6 6 0 01-8.49-8.49l9.19-9.19a4 4 0 015.66 5.66l-9.2 9.19a2 2 0 01-2.83-2.83l8.49-8.48" />
                        </svg>
                      </button>
                      <input
                        id="support-file-upload"
                        type="file"
                        style={{ display: "none" }}
                        accept=".pdf,.png,.jpg,.jpeg,.webp,.xlsx,.xls,.csv,.txt"
                        onChange={handleSupportFileSelect}
                      />
                      <input
                        className="chat-input"
                        value={supportInput}
                        onChange={(e) => setSupportInput(e.target.value)}
                        placeholder={
                          lang === "Cn"
                            ? "描述需求，例如：40把大堂扶手椅，伦敦酒店，海军蓝亚麻，需要 Crib 5..."
                            : "Describe the brief, e.g. 40 lobby armchairs, London hotel, navy linen, Crib 5..."
                        }
                        style={{
                          flex: 1,
                          background: "#FFFFFF",
                          border: "1px solid var(--glass-border)",
                          color: "var(--text-primary)",
                          borderRadius: "2px",
                          padding: "0.75rem"
                        }}
                      />
                      <button
                        type="submit"
                        className="btn-premium"
                        disabled={!supportInput.trim() || supportIsTyping}
                        style={{ padding: "0 1rem" }}
                      >
                        {lang === "Cn" ? "发送" : "Send"}
                      </button>
                    </form>

                    {supportSelectedFileName && (
                      <div
                        style={{
                          marginTop: "0.6rem",
                          fontSize: "0.78rem",
                          color: "var(--accent-primary)",
                          wordBreak: "break-word"
                        }}
                      >
                        {lang === "Cn" ? "已接收文件：" : "Received file: "}
                        {supportSelectedFileName}
                      </div>
                    )}
                  </div>

                  <div
                    className="glass-card"
                    style={{ padding: "1.5rem", display: "flex", flexDirection: "column", gap: "1rem" }}
                  >
                    <div>
                      <h3
                        style={{
                          fontFamily: "var(--font-tech)",
                          color: "var(--text-primary)",
                          fontSize: "1rem",
                          marginBottom: "0.4rem"
                        }}
                      >
                        {lang === "Cn" ? "服务流程" : "Service Flow"}
                      </h3>
                      <p style={{ color: "var(--text-muted)", fontSize: "0.84rem", lineHeight: "1.65", margin: 0 }}>
                        {lang === "Cn"
                          ? "我会先帮您把零散需求整理清楚，包括数量、交付地、材质、防火要求、参考图纸和预算。资料齐全后，Crafton 团队会生成项目草稿并交由 Cho 审核。"
                          : "We first organize your quantities, destination, materials, fire-safety needs, references, and budget. Once ready, the Crafton team prepares a project draft for Cho's review."}
                      </p>
                    </div>

                    <div
                      style={{
                        border: "1px solid rgba(124, 114, 103, 0.14)",
                        background: "rgba(255,255,255,0.55)",
                        borderRadius: "4px",
                        padding: "1rem",
                        display: "flex",
                        flexDirection: "column",
                        gap: "0.75rem"
                      }}
                    >
                      <div
                        style={{
                          fontSize: "0.78rem",
                          color: "var(--text-muted)",
                          textTransform: "uppercase",
                          letterSpacing: "0.08em"
                        }}
                      >
                        {lang === "Cn" ? "当前项目摘要" : "Current Project Summary"}
                      </div>
                      <div style={{ fontSize: "0.84rem", color: "var(--text-primary)", lineHeight: "1.6" }}>
                        <strong>{lang === "Cn" ? "项目：" : "Project: "}</strong>
                        {intakeProjectName || "-"}
                        <br />
                        <strong>{lang === "Cn" ? "目的地：" : "Destination: "}</strong>
                        {intakeDestination || "-"}
                        <br />
                        <strong>{lang === "Cn" ? "数量：" : "Quantity: "}</strong>
                        {intakeQuantity || "-"}
                        <br />
                        <strong>{lang === "Cn" ? "附件：" : "File: "}</strong>
                        {supportSelectedFileName ||
                          (lang === "Cn" ? "将生成对话摘要 TXT" : "Chat transcript TXT will be generated")}
                      </div>
                    </div>

                    <button
                      type="button"
                      className="btn-premium"
                      onClick={handleSupportHandoffToIntake}
                      disabled={isIntakeUploading || supportIsTyping}
                      style={{
                        width: "100%",
                        padding: "0.85rem",
                        display: "flex",
                        justifyContent: "center",
                        alignItems: "center",
                        gap: "0.5rem"
                      }}
                    >
                      <svg
                        style={{ width: "16px", height: "16px" }}
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M5 12h14M13 5l7 7-7 7" />
                      </svg>
                      <span>
                        {supportSubmittedJobId
                          ? lang === "Cn"
                            ? "查看图片解析任务"
                            : "View Image Analysis Task"
                          : lang === "Cn"
                            ? "提交项目需求"
                            : "Submit Project Brief"}
                      </span>
                    </button>

                    {supportStatus && (
                      <div
                        style={{
                          padding: "0.75rem",
                          border: "1px solid rgba(122, 135, 117, 0.35)",
                          background: "rgba(122, 135, 117, 0.08)",
                          color: "var(--text-secondary)",
                          fontSize: "0.8rem",
                          lineHeight: "1.5",
                          borderRadius: "3px",
                          wordBreak: "break-word"
                        }}
                      >
                        {supportStatus}
                      </div>
                    )}

                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => setClientPortalTab("Intake")}
                      style={{ width: "100%", padding: "0.75rem" }}
                    >
                      {lang === "Cn" ? "打开完整需求表单" : "Open Full Intake Form"}
                    </button>
                  </div>
                </div>
              )}

              {clientPortalTab === "Intake" && renderClientFfeIntake()}

              {clientPortalTab === "LegacyIntake" && (
                <div
                  className="dashboard-panels animate-fade-in"
                  style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "2rem", marginTop: "1.5rem" }}
                >
                  {/* Left Form: B2B Project Intake Form */}
                  <div className="glass-card" style={{ padding: "2rem" }}>
                    <div
                      className="panel-header"
                      style={{ marginBottom: "1.5rem", borderBottom: "1px solid rgba(124, 114, 103, 0.1)" }}
                    >
                      <div
                        className="panel-title"
                        style={{
                          fontFamily: "var(--font-tech)",
                          fontSize: "1.1rem",
                          display: "flex",
                          alignItems: "center",
                          gap: "6px"
                        }}
                      >
                        <svg
                          style={{ width: "16px", height: "16px", color: "var(--accent-primary)" }}
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7" />
                          <path d="M18.5 2.5a2.121 2.121 0 113 3L12 15l-4 1 1-4 9.5-9.5z" />
                        </svg>
                        <span>{lang === "Cn" ? "項目設計與製造詳情" : "Bespoke Project Briefing Specifications"}</span>
                      </div>
                    </div>
                    <form
                      onSubmit={handleIntakeSubmit}
                      style={{ display: "flex", flexDirection: "column", gap: "1.2rem" }}
                    >
                      <div style={{ display: "flex", flexDirection: "column", gap: "0.4rem" }}>
                        <label style={{ fontSize: "0.8rem", fontWeight: "bold", color: "var(--text-secondary)" }}>
                          {lang === "Cn" ? "項目名稱" : "PROJECT NAME"}
                        </label>
                        <input
                          type="text"
                          className="chat-input"
                          value={intakeProjectName}
                          onChange={(e) => setIntakeProjectName(e.target.value)}
                          placeholder={
                            lang === "Cn" ? "例如：St Albans 精品酒店大堂" : "e.g. St Albans Boutique Hotel Lobby"
                          }
                          style={{
                            width: "100%",
                            background: "#FFFFFF",
                            padding: "0.6rem",
                            border: "1px solid var(--glass-border)",
                            color: "var(--text-primary)",
                            borderRadius: "2px"
                          }}
                          required
                        />
                      </div>

                      <div className="intake-form-section">
                        <div className="intake-form-section-title">
                          <span>00</span>
                          <strong>Order overview</strong>
                        </div>
                        <div className="intake-form-grid">
                          <label className="intake-field">
                            <span>Delivery destination</span>
                            <input
                              type="text"
                              className="chat-input"
                              value={intakeDestination}
                              onChange={(e) => setIntakeDestination(e.target.value)}
                              placeholder="e.g. London, UK"
                              required
                            />
                          </label>
                          <label className="intake-field">
                            <span>Quantity and style mix</span>
                            <input
                              type="text"
                              className="chat-input"
                              value={intakeQuantity}
                              onChange={(e) => setIntakeQuantity(e.target.value)}
                              placeholder="e.g. 40 lobby armchairs, 20 club chairs"
                              required
                            />
                          </label>
                        </div>
                      </div>

                      <div className="intake-form-section">
                        <div className="intake-form-section-title">
                          <span>01</span>
                          <strong>Furniture specification</strong>
                        </div>
                        <div className="intake-form-grid">
                          <label className="intake-field">
                            <span>Furniture type</span>
                            <input
                              type="text"
                              className="chat-input"
                              value={intakeItemType}
                              onChange={(e) => setIntakeItemType(e.target.value)}
                              placeholder="Lobby chair, sofa, dining table, cabinet..."
                              required
                            />
                          </label>
                          <label className="intake-field">
                            <span>Use location</span>
                            <input
                              type="text"
                              className="chat-input"
                              value={intakeUsageLocation}
                              onChange={(e) => setIntakeUsageLocation(e.target.value)}
                              placeholder="Hotel lobby, restaurant, suite, outdoor terrace..."
                            />
                          </label>
                          <label className="intake-field">
                            <span>Length</span>
                            <input
                              type="number"
                              className="chat-input"
                              min="0"
                              value={intakeLength}
                              onChange={(e) => setIntakeLength(e.target.value)}
                              placeholder="650"
                              required
                            />
                          </label>
                          <label className="intake-field">
                            <span>Width / depth</span>
                            <input
                              type="number"
                              className="chat-input"
                              min="0"
                              value={intakeWidth}
                              onChange={(e) => setIntakeWidth(e.target.value)}
                              placeholder="600"
                              required
                            />
                          </label>
                          <label className="intake-field">
                            <span>Height</span>
                            <input
                              type="number"
                              className="chat-input"
                              min="0"
                              value={intakeHeight}
                              onChange={(e) => setIntakeHeight(e.target.value)}
                              placeholder="850"
                              required
                            />
                          </label>
                          <label className="intake-field">
                            <span>Unit</span>
                            <select
                              className="chat-input"
                              value={intakeDimensionUnit}
                              onChange={(e) => setIntakeDimensionUnit(e.target.value)}
                            >
                              <option value="mm">mm</option>
                              <option value="cm">cm</option>
                              <option value="inch">inch</option>
                            </select>
                          </label>
                          <label className="intake-field">
                            <span>Tolerance</span>
                            <input
                              type="text"
                              className="chat-input"
                              value={intakeTolerance}
                              onChange={(e) => setIntakeTolerance(e.target.value)}
                              placeholder="+/-5mm"
                            />
                          </label>
                        </div>
                      </div>

                      <div className="intake-form-section">
                        <div className="intake-form-section-title">
                          <span>02</span>
                          <strong>Material, finish and compliance</strong>
                        </div>
                        <div className="intake-form-grid">
                          <label className="intake-field">
                            <span>Main material</span>
                            <input
                              type="text"
                              className="chat-input"
                              value={intakeMaterial}
                              onChange={(e) => setIntakeMaterial(e.target.value)}
                              placeholder="Oak veneer, stainless steel, linen upholstery..."
                              required
                            />
                          </label>
                          <label className="intake-field">
                            <span>Fabric / leather code</span>
                            <input
                              type="text"
                              className="chat-input"
                              value={intakeFabricCode}
                              onChange={(e) => setIntakeFabricCode(e.target.value)}
                              placeholder="L-4410, V-9082, customer supplied..."
                            />
                          </label>
                          <label className="intake-field">
                            <span>Finish</span>
                            <input
                              type="text"
                              className="chat-input"
                              value={intakeFinish}
                              onChange={(e) => setIntakeFinish(e.target.value)}
                              placeholder="Matt lacquer, brushed brass, natural oil..."
                            />
                          </label>
                          <label className="intake-field">
                            <span>Colour</span>
                            <input
                              type="text"
                              className="chat-input"
                              value={intakeColor}
                              onChange={(e) => setIntakeColor(e.target.value)}
                              placeholder="Navy, walnut, champagne gold..."
                            />
                          </label>
                          <label className="intake-field">
                            <span>Hardware / base</span>
                            <input
                              type="text"
                              className="chat-input"
                              value={intakeHardware}
                              onChange={(e) => setIntakeHardware(e.target.value)}
                              placeholder="Black metal legs, brass handles, soft-close runners..."
                            />
                          </label>
                          <label className="intake-field">
                            <span>Fire / safety standard</span>
                            <select
                              className="chat-input"
                              value={intakeFireStandard}
                              onChange={(e) => setIntakeFireStandard(e.target.value)}
                            >
                              <optgroup label="United Kingdom">
                                <option value="UK Furniture and Furnishings (Fire) (Safety) Regulations 1988">
                                  UK Furniture and Furnishings (Fire) (Safety) Regulations 1988
                                </option>
                                <option value="UK BS 5852 - Source 0/1 (cigarette and match)">
                                  UK BS 5852 - Source 0/1 (cigarette and match)
                                </option>
                                <option value="UK BS 5852 - Source 5 (Crib 5)">UK BS 5852 - Source 5 (Crib 5)</option>
                                <option value="UK BS EN 1021-1 (smouldering cigarette)">
                                  UK BS EN 1021-1 (smouldering cigarette)
                                </option>
                                <option value="UK BS EN 1021-2 (match flame)">UK BS EN 1021-2 (match flame)</option>
                              </optgroup>
                              <optgroup label="United States">
                                <option value="US 16 CFR Part 1640 / TB 117-2013">
                                  US 16 CFR Part 1640 / TB 117-2013
                                </option>
                                <option value="US CAL TB 117-2013 (smoulder resistance)">
                                  US CAL TB 117-2013 (smoulder resistance)
                                </option>
                                <option value="US CAL TB 133 (public-occupancy seating)">
                                  US CAL TB 133 (public-occupancy seating)
                                </option>
                                <option value="US NFPA 260 (cigarette ignition resistance)">
                                  US NFPA 260 (cigarette ignition resistance)
                                </option>
                              </optgroup>
                              <optgroup label="European Union">
                                <option value="EU EN 1021-1 (smouldering cigarette)">
                                  EU EN 1021-1 (smouldering cigarette)
                                </option>
                                <option value="EU EN 1021-2 (match flame)">EU EN 1021-2 (match flame)</option>
                                <option value="EU EN 597-1 (mattress / upholstered bed base - cigarette)">
                                  EU EN 597-1 (mattress / upholstered bed base - cigarette)
                                </option>
                                <option value="EU EN 597-2 (mattress / upholstered bed base - match flame)">
                                  EU EN 597-2 (mattress / upholstered bed base - match flame)
                                </option>
                              </optgroup>
                              <optgroup label="Australia / New Zealand">
                                <option value="AU/NZ AS/NZS 4088.1 (domestic upholstery - smouldering)">
                                  AU/NZ AS/NZS 4088.1 (domestic upholstery - smouldering)
                                </option>
                              </optgroup>
                              <option value="Not required">Not required</option>
                              <option value="To confirm">To confirm</option>
                            </select>
                          </label>
                        </div>
                      </div>

                      <div className="intake-form-section">
                        <div className="intake-form-section-title">
                          <span>03</span>
                          <strong>Delivery and commercial details</strong>
                        </div>
                        <div className="intake-form-grid">
                          <label className="intake-field">
                            <span>Desired delivery date</span>
                            <input
                              type="date"
                              className="chat-input"
                              value={intakeDesiredDeliveryDate}
                              onChange={(e) => setIntakeDesiredDeliveryDate(e.target.value)}
                              required
                            />
                          </label>
                          <label className="intake-field">
                            <span>Delivery window</span>
                            <input
                              type="text"
                              className="chat-input"
                              value={intakeDeliveryWindow}
                              onChange={(e) => setIntakeDeliveryWindow(e.target.value)}
                              placeholder="Before grand opening, phased delivery, urgent..."
                            />
                          </label>
                          <label className="intake-field">
                            <span>Target budget / unit price</span>
                            <input
                              type="text"
                              className="chat-input"
                              value={intakeTargetBudget}
                              onChange={(e) => setIntakeTargetBudget(e.target.value)}
                              placeholder="e.g. 280 per chair, total budget 12000"
                            />
                          </label>
                          <label className="intake-field">
                            <span>Currency</span>
                            <select
                              className="chat-input"
                              value={intakeCurrency}
                              onChange={(e) => setIntakeCurrency(e.target.value)}
                            >
                              <option value="USD">USD</option>
                              <option value="GBP">GBP</option>
                              <option value="EUR">EUR</option>
                              <option value="HKD">HKD</option>
                              <option value="CNY">CNY</option>
                            </select>
                          </label>
                          <label className="intake-field full">
                            <span>Full delivery address / site notes</span>
                            <input
                              type="text"
                              className="chat-input"
                              value={intakeDeliveryAddress}
                              onChange={(e) => setIntakeDeliveryAddress(e.target.value)}
                              placeholder="Hotel name, loading bay, floor, lift size, contact person..."
                            />
                          </label>
                          <label className="intake-field">
                            <span>Packaging requirement</span>
                            <input
                              type="text"
                              className="chat-input"
                              value={intakePackaging}
                              onChange={(e) => setIntakePackaging(e.target.value)}
                              placeholder="Export carton, pallet, individual wrapping..."
                            />
                          </label>
                          <label className="intake-field">
                            <span>Site access / installation</span>
                            <input
                              type="text"
                              className="chat-input"
                              value={intakeSiteAccess}
                              onChange={(e) => setIntakeSiteAccess(e.target.value)}
                              placeholder="Lift access, stair carry, assembly on site..."
                            />
                          </label>
                          <label className="intake-field full">
                            <span>Additional order notes</span>
                            <textarea
                              className="chat-input"
                              value={intakeAdditionalNotes}
                              onChange={(e) => setIntakeAdditionalNotes(e.target.value)}
                              rows={4}
                              placeholder="Special requirements, sample approval, matching existing furniture, warranty, sustainability certificates..."
                            />
                          </label>
                        </div>
                      </div>

                      <div style={{ display: "none" }}>
                        <label style={{ fontSize: "0.8rem", fontWeight: "bold", color: "var(--text-secondary)" }}>
                          {lang === "Cn" ? "交付目的地" : "DELIVERY DESTINATION"}
                        </label>
                        <input
                          type="text"
                          className="chat-input"
                          value={intakeDestination}
                          onChange={(e) => setIntakeDestination(e.target.value)}
                          placeholder={lang === "Cn" ? "例如：英國倫敦" : "e.g. London, UK"}
                          style={{
                            width: "100%",
                            background: "#FFFFFF",
                            padding: "0.6rem",
                            border: "1px solid var(--glass-border)",
                            color: "var(--text-primary)",
                            borderRadius: "2px"
                          }}
                        />
                      </div>

                      <div style={{ display: "none" }}>
                        <label style={{ fontSize: "0.8rem", fontWeight: "bold", color: "var(--text-secondary)" }}>
                          {lang === "Cn" ? "預估定製數量 (及款式)" : "ESTIMATED BESPOKE QUANTITIES"}
                        </label>
                        <input
                          type="text"
                          className="chat-input"
                          value={intakeQuantity}
                          onChange={(e) => setIntakeQuantity(e.target.value)}
                          placeholder={
                            lang === "Cn"
                              ? "例如：40 把大堂單人椅, 20 把休閒沙發"
                              : "e.g. 40 Lobby Armchairs, 20 VIP Club Chairs"
                          }
                          style={{
                            width: "100%",
                            background: "#FFFFFF",
                            padding: "0.6rem",
                            border: "1px solid var(--glass-border)",
                            color: "var(--text-primary)",
                            borderRadius: "2px"
                          }}
                        />
                      </div>

                      <div style={{ display: "flex", flexDirection: "column", gap: "0.4rem" }}>
                        <label style={{ fontSize: "0.8rem", fontWeight: "bold", color: "var(--text-secondary)" }}>
                          {lang === "Cn" ? "設計草圖 / 藍圖上傳" : "DESIGN SKETCH / BLUEPRINT UPLOAD"}
                        </label>
                        <div
                          style={{
                            border: "2px dashed rgba(124, 114, 103, 0.3)",
                            borderRadius: "4px",
                            padding: "2.5rem 1.5rem",
                            textAlign: "center",
                            background: "rgba(124, 114, 103, 0.02)",
                            cursor: "pointer",
                            transition: "background 0.2s",
                            position: "relative"
                          }}
                        >
                          <input
                            ref={intakeFileInputRef}
                            id="intake-file-upload"
                            type="file"
                            aria-label="Upload reference images, PDFs, spreadsheets, CSV, or TXT files"
                            style={{
                              position: "absolute",
                              inset: 0,
                              width: "100%",
                              height: "100%",
                              opacity: 0,
                              cursor: "pointer",
                              zIndex: 2
                            }}
                            accept=".pdf,.png,.jpg,.jpeg,.jfif,.webp,.heic,.heif,.avif,.xlsx,.xls,.csv,.txt,.doc,.docx"
                            onClick={(event) => {
                              event.currentTarget.value = "";
                            }}
                            onChange={handleIntakeFileSelect}
                          />
                          <svg
                            style={{
                              width: "40px",
                              height: "40px",
                              display: "block",
                              margin: "0 auto 0.5rem auto",
                              color: "var(--accent-primary)"
                            }}
                            fill="none"
                            viewBox="0 0 24 24"
                            stroke="currentColor"
                            strokeWidth="1.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <path d="M22 22L2 2v20h20z" />
                            <path d="M18 18L6 6v12h12z" />
                          </svg>
                          <span style={{ fontSize: "0.85rem", color: "var(--text-secondary)", display: "block" }}>
                            {lang === "Cn"
                              ? "Upload reference images, PDFs, spreadsheets, CSV, or TXT files"
                              : "Upload reference images, PDFs, spreadsheets, CSV, or TXT files"}
                          </span>
                          {intakeSelectedFileName && (
                            <span
                              style={{
                                display: "block",
                                marginTop: "0.5rem",
                                fontSize: "0.78rem",
                                color: "var(--accent-primary)",
                                wordBreak: "break-word"
                              }}
                            >
                              {lang === "Cn" ? "已選文件：" : "Selected file: "}
                              {intakeSelectedFileName}
                            </span>
                          )}
                          {intakeUploadStatus && (
                            <span
                              style={{
                                display: "block",
                                marginTop: "0.35rem",
                                fontSize: "0.75rem",
                                color: "var(--accent-green)",
                                wordBreak: "break-word"
                              }}
                            >
                              {intakeUploadStatus}
                            </span>
                          )}
                        </div>
                      </div>

                      {latestIntakeJob && (
                        <div
                          style={{
                            padding: "0.65rem 0.75rem",
                            border: "1px solid rgba(122, 135, 117, 0.35)",
                            background: "rgba(122, 135, 117, 0.08)",
                            color: "var(--text-secondary)",
                            fontSize: "0.78rem",
                            borderRadius: "3px"
                          }}
                        >
                          {lang === "Cn" ? "后台任务已创建：" : "Background job created: "}
                          <span style={{ color: "var(--accent-primary)", fontFamily: "var(--font-tech)" }}>
                            {latestIntakeJob.id}
                          </span>
                        </div>
                      )}

                      {liveIntakeWarning && (
                        <div
                          style={{
                            padding: "0.65rem 0.75rem",
                            border: "1px solid rgba(169, 124, 115, 0.35)",
                            background: "rgba(169, 124, 115, 0.08)",
                            color: "var(--accent-red)",
                            fontSize: "0.78rem",
                            borderRadius: "3px"
                          }}
                        >
                          {lang === "Cn" ? "实时后台暂未接通，已使用本地演示解析：" : "Live backend fallback: "}
                          {liveIntakeWarning}
                        </div>
                      )}

                      <button
                        type="submit"
                        className="btn-premium"
                        style={{
                          width: "100%",
                          padding: "0.8rem",
                          marginTop: "0.5rem",
                          display: "flex",
                          justifyContent: "center",
                          alignItems: "center",
                          gap: "0.5rem"
                        }}
                        disabled={isIntakeUploading || intakeFileUploading}
                      >
                        {intakeFileUploading ? (
                          <>
                            <svg
                              style={{ width: "16px", height: "16px" }}
                              className="animate-spin"
                              fill="none"
                              viewBox="0 0 24 24"
                              stroke="currentColor"
                              strokeWidth="1.8"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            >
                              <path d="M4 4v5h.582m15.356 2A8.001 8.001 0 1121.21 8H17" />
                            </svg>
                            <span>{lang === "Cn" ? "正在保存文件到 Supabase..." : "Saving file to Supabase..."}</span>
                          </>
                        ) : isIntakeUploading ? (
                          <>
                            <svg
                              style={{ width: "16px", height: "16px" }}
                              className="animate-spin"
                              fill="none"
                              viewBox="0 0 24 24"
                              stroke="currentColor"
                              strokeWidth="1.8"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            >
                              <path d="M4 4v5h.582m15.356 2A8.001 8.001 0 1121.21 8H17" />
                            </svg>
                            <span>
                              {lang === "Cn" ? "正在整理项目规格..." : "Processing project specifications..."}
                            </span>
                          </>
                        ) : (
                          <>
                            <svg
                              style={{ width: "16px", height: "16px" }}
                              fill="none"
                              viewBox="0 0 24 24"
                              stroke="currentColor"
                              strokeWidth="1.8"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            >
                              <path d="M4.5 16.5c-1.5 1.25-2.5 3.5-2.5 3.5s2.25-1 3.5-2.5M20 4a2 2 0 00-2.83 0L10 11.17l-1.41-1.41a1 1 0 00-1.42 0L3.5 13.5a1 1 0 000 1.42l4.24 4.24a1 1 0 001.42 0L12.92 15l1.41 1.41a1 1 0 001.42-1.42l7.17-7.17A2 2 0 0020 4z" />
                            </svg>
                            <span>
                              {lang === "Cn" ? "提交项目详情并整理图纸规格" : "Submit Brief & Process Specifications"}
                            </span>
                          </>
                        )}
                      </button>
                    </form>
                  </div>

                  {/* Right: Premium Preview or Live Log terminal console */}
                  <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
                    {renderAiConciergePanel()}
                    <div
                      className="glass-card"
                      style={{
                        padding: "2rem",
                        flex: 1,
                        display: "flex",
                        flexDirection: "column",
                        justifyContent: "center",
                        alignItems: "center",
                        textAlign: "center",
                        background: "rgba(124, 114, 103, 0.01)"
                      }}
                    >
                      {!isIntakeUploading ? (
                        <>
                          <div style={{ width: "120px", margin: "0 auto 1.5rem auto" }}>
                            {renderChairSVG("FAB-02", "matte-black", { opacity: 0.5 })}
                          </div>
                          <h4
                            style={{
                              fontFamily: "var(--font-tech)",
                              fontSize: "1rem",
                              color: "var(--text-primary)",
                              marginBottom: "0.5rem"
                            }}
                          >
                            {lang === "Cn" ? "實時 CAD & 消防合規預審" : "Real-time CAD & Flammability Pre-Audit"}
                          </h4>
                          <p
                            style={{
                              fontSize: "0.85rem",
                              color: "var(--text-muted)",
                              maxWidth: "350px",
                              lineHeight: "1.6"
                            }}
                          >
                            {lang === "Cn"
                              ? "提交草图后，系统将比对英国 Crib 5 阻燃要求、核对几何公差并整理三视图。完成后可在进度看板查看项目图纸。"
                              : "Once submitted, the workflow checks Crib 5 requirements and geometric tolerances, then prepares orthogonal CAD drawings for the project tracker."}
                          </p>
                        </>
                      ) : (
                        <div
                          style={{
                            width: "100%",
                            textAlign: "left",
                            background: "#1C1B18",
                            color: "#E8E5E0",
                            fontFamily: "var(--font-tech)",
                            padding: "1.5rem",
                            borderRadius: "4px",
                            border: "1px solid var(--glass-border)",
                            boxShadow: "0 10px 30px rgba(0,0,0,0.2)",
                            display: "flex",
                            flexDirection: "column",
                            minHeight: "320px"
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                              borderBottom: "1px solid rgba(255,255,255,0.1)",
                              paddingBottom: "0.8rem",
                              marginBottom: "1rem"
                            }}
                          >
                            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                              <span
                                className="stage-badge-dot dot-ai animate-pulse"
                                style={{ background: "var(--accent-cyan)" }}
                              ></span>
                              <strong style={{ fontSize: "0.85rem", letterSpacing: "1px" }}>
                                CRAFTON SPECIFICATION SERVICE
                              </strong>
                            </div>
                            <span style={{ fontSize: "0.75rem", color: "#BAC2B9" }}>RUNNING</span>
                          </div>
                          <div
                            style={{
                              display: "flex",
                              flexDirection: "column",
                              gap: "0.6rem",
                              flex: 1,
                              overflowY: "auto"
                            }}
                          >
                            {parsingLogs.map((log, lidx) => (
                              <div key={lidx} style={{ fontSize: "0.8rem", lineHeight: "1.5", color: "#FAF9F6" }}>
                                <span style={{ color: "var(--accent-green)" }}>[Crafton]</span>{" "}
                                {lang === "Cn" ? log.cn : log.en}
                              </div>
                            ))}
                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                gap: "0.5rem",
                                color: "#BAC2B9",
                                fontSize: "0.8rem",
                                marginTop: "0.5rem"
                              }}
                            >
                              <span className="animate-pulse">⏳</span>
                              <span>
                                {lang === "Cn"
                                  ? "项目规格正在处理中..."
                                  : "Project specifications are being processed..."}
                              </span>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {clientPortalTab === "Tracker" && (
                <div className="dashboard-panels animate-fade-in">
                  {/* Left Column: Member Order Dashboard */}
                  <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
                    {renderClientOrderDashboard()}
                    {clientPortalTab === "LegacyTracker" && (
                      <>
                        {renderClientPrequoteWorkspace()}
                        <div className="glass-card">
                          <div className="panel-header">
                            <div className="panel-title" style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                              <svg
                                style={{ width: "16px", height: "16px", flexShrink: 0, color: "var(--accent-primary)" }}
                                fill="none"
                                viewBox="0 0 24 24"
                                stroke="currentColor"
                                strokeWidth="1.8"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              >
                                <path d="M21 16V8a2 2 0 00-1-1.73l-7-4a2 2 0 00-2 0l-7 4A2 2 0 003 8v8a2 2 0 001 1.73l7 4a2 2 0 002 0l7-4A2 2 0 0021 16z" />
                                <path d="M3.27 6.96L12 12.01l8.73-5.05M12 22.08V12" />
                              </svg>
                              <span>{lang === "Cn" ? "在单定制规格与进度" : "Bespoke Items & Specs"}</span>
                            </div>
                            <span
                              style={{
                                fontSize: "0.8rem",
                                color: "var(--accent-green)",
                                fontFamily: "var(--font-tech)"
                              }}
                            >
                              {order.quoteStatus === "pending_quote"
                                ? lang === "Cn"
                                  ? "报价待定"
                                  : "Quote pending"
                                : `Total: $${getOrderTotal().toLocaleString()}`}
                            </span>
                          </div>
                          <div className="panel-body">
                            <table className="order-table">
                              <thead>
                                <tr>
                                  <th>{lang === "Cn" ? "项目类型" : "Item"}</th>
                                  <th>{lang === "Cn" ? "数量" : "Qty"}</th>
                                  <th>{lang === "Cn" ? "预选材质" : "Material Specs"}</th>
                                  <th>{lang === "Cn" ? "单价" : "Price"}</th>
                                  <th>{lang === "Cn" ? "小计" : "Subtotal"}</th>
                                </tr>
                              </thead>
                              <tbody>
                                {order.items.map((item) => (
                                  <tr
                                    key={item.id}
                                    className={
                                      splitDeliveryActive && (item.qty === 38 || item.qty === 4) ? "strike-row" : ""
                                    }
                                  >
                                    <td style={{ fontWeight: "500" }}>{lang === "Cn" ? item.typeCn : item.typeEn}</td>
                                    <td>
                                      {splitDeliveryActive && item.id === "ITEM-01" ? (
                                        <span>
                                          <span style={{ textDecoration: "line-through", color: "var(--accent-red)" }}>
                                            40
                                          </span>{" "}
                                          <strong style={{ color: "var(--accent-green)" }}>38</strong>
                                        </span>
                                      ) : splitDeliveryActive && item.id === "ITEM-03" ? (
                                        <span>
                                          <span style={{ textDecoration: "line-through", color: "var(--accent-red)" }}>
                                            5
                                          </span>{" "}
                                          <strong style={{ color: "var(--accent-green)" }}>4</strong>
                                        </span>
                                      ) : (
                                        item.qtyDisplay || item.qty
                                      )}
                                    </td>
                                    <td style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>
                                      {lang === "Cn" ? item.materialCn : item.materialEn}
                                      {item.note && (
                                        <div
                                          style={{
                                            color: "var(--accent-orange)",
                                            fontSize: "0.75rem",
                                            marginTop: "3px"
                                          }}
                                        >
                                          {item.note}
                                        </div>
                                      )}
                                    </td>
                                    <td>
                                      {item.quotePending || order.quoteStatus === "pending_quote"
                                        ? lang === "Cn"
                                          ? "待报价"
                                          : "Pending quote"
                                        : `$${item.unitPrice}`}
                                    </td>
                                    <td style={{ fontWeight: "bold" }}>
                                      {item.quotePending || order.quoteStatus === "pending_quote"
                                        ? lang === "Cn"
                                          ? "待报价"
                                          : "Pending quote"
                                        : `$${(item.unitPrice * item.qty).toLocaleString()}`}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                            {order.quoteStatus === "pending_quote" && (
                              <div
                                style={{
                                  marginTop: "0.9rem",
                                  padding: "0.75rem 0.85rem",
                                  background: "rgba(122, 135, 117, 0.08)",
                                  border: "1px solid rgba(122, 135, 117, 0.28)",
                                  borderRadius: "4px",
                                  color: "var(--text-secondary)",
                                  fontSize: "0.82rem",
                                  lineHeight: "1.55"
                                }}
                              >
                                {lang === "Cn"
                                  ? "报价状态：待供应商报价。Crafton 团队已接收您的产品资料与附件；供应商价格、交期和可行性确认后，我们会主动通知您。"
                                  : "Quote status: supplier quotation pending. The Crafton team has received your product details and attachment; we will notify you once pricing, timing, and feasibility are confirmed."}
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Step bar inside member portal */}
                        <div className="glass-card" style={{ padding: "1.2rem" }}>
                          <h4
                            style={{
                              fontFamily: "var(--font-tech)",
                              fontSize: "0.85rem",
                              marginBottom: "1rem",
                              color: "var(--accent-cyan)",
                              display: "flex",
                              alignItems: "center",
                              gap: "6px"
                            }}
                          >
                            <svg
                              style={{ width: "16px", height: "16px", flexShrink: 0 }}
                              fill="none"
                              viewBox="0 0 24 24"
                              stroke="currentColor"
                              strokeWidth="1.8"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            >
                              <path d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                              <path d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                            </svg>
                            <span>
                              {lang === "Cn" ? "製造與合規進度追蹤" : "Production & Compliance Progress Tracker"}
                            </span>
                          </h4>
                          <div
                            style={{
                              display: "grid",
                              gridTemplateColumns: "repeat(17, 1fr)",
                              gap: "4px",
                              height: "10px",
                              background: "var(--bg-tertiary)",
                              borderRadius: "5px",
                              overflow: "hidden"
                            }}
                          >
                            {stages.map((st, sidx) => {
                              let bg = "var(--bg-tertiary)";
                              if (sidx < currentStageIndex) bg = "var(--accent-green)";
                              if (sidx === currentStageIndex) bg = "var(--accent-cyan)";
                              return (
                                <div
                                  key={st.id}
                                  title={`${st.id} - ${lang === "Cn" ? st.nameCn : st.nameEn}`}
                                  style={{ background: bg, transition: "background 0.3s" }}
                                ></div>
                              );
                            })}
                          </div>
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              fontSize: "0.75rem",
                              color: "var(--text-muted)",
                              marginTop: "0.5rem"
                            }}
                          >
                            <span>{lang === "Cn" ? "項目登錄" : "Intake Specs"}</span>
                            <span>{lang === "Cn" ? "Crib 5 消防驗證" : "Crib 5 Gate"}</span>
                            <span>{lang === "Cn" ? "视觉质检" : "Visual Inspection"}</span>
                            <span>{lang === "Cn" ? "交付完成" : "Delivery Complete"}</span>
                          </div>
                        </div>
                      </>
                    )}
                  </div>

                  {/* Right Column: OpenClaw Web chat for member to talk directly to AI Agent */}
                  <div className="glass-card">
                    <div className="panel-header" style={{ background: "rgba(124, 114, 103, 0.04)" }}>
                      <div className="panel-title">
                        <span className="stage-badge-dot dot-ai" style={{ background: "var(--accent-primary)" }}></span>
                        {lang === "Cn" ? "与 Crafton 选品顾问对话" : "Crafton Design & Swatch Concierge"}
                      </div>
                      <span className="logo-badge">Live Chat</span>
                    </div>
                    <div className="panel-body chat-window">
                      <div className="chat-messages">
                        {chatMessages.map((msg, midx) => (
                          <div
                            key={midx}
                            className={`chat-bubble ${msg.sender === "client" ? "bubble-client" : "bubble-agent"}`}
                          >
                            {msg.sender === "client" ? msg.text : customerServiceText(msg.text)}
                          </div>
                        ))}
                      </div>

                      {/* Simulated SWATCH selectors for easier demoing */}
                      <div
                        style={{
                          padding: "0.8rem",
                          background: "var(--bg-secondary)",
                          borderTop: "1px solid var(--glass-border)",
                          display: "flex",
                          gap: "0.5rem",
                          flexWrap: "wrap"
                        }}
                      >
                        <span style={{ fontSize: "0.7rem", color: "var(--text-muted)", width: "100%" }}>
                          {lang === "Cn"
                            ? "快捷选品面料测试（点击发送模拟检测）："
                            : "Fabric swatches shortcut (click to simulate):"}
                        </span>
                        <button
                          className="btn-secondary"
                          style={{ padding: "0.2rem 0.5rem", fontSize: "0.7rem" }}
                          onClick={() => {
                            setInputText("I want to check FAB-01 Royal Velvet (皇家蓝丝绒) compatibility");
                            setTimeout(handleSendMessage, 100);
                          }}
                        >
                          Royal Velvet (Crib 5 Ok)
                        </button>
                        <button
                          className="btn-secondary"
                          style={{ padding: "0.2rem 0.5rem", fontSize: "0.7rem", borderColor: "var(--accent-red)" }}
                          onClick={() => {
                            setInputText("I select FAB-03 Pure Silk Satin (纯丝绸缎)");
                            setTimeout(handleSendMessage, 100);
                          }}
                        >
                          Pure Silk Satin (NON-COMPLIANT)
                        </button>
                      </div>

                      <div className="chat-input-area">
                        <input
                          type="text"
                          className="chat-input"
                          placeholder={
                            lang === "Cn" ? "询问或变更面料..." : "Ask about swatches or change material codes..."
                          }
                          value={inputText}
                          onChange={(e) => setInputText(e.target.value)}
                          onKeyDown={(e) => e.key === "Enter" && handleTrackerAiMessage()}
                        />
                        <button className="btn-premium" onClick={handleTrackerAiMessage}>
                          Send
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* VIEW 4: Internal Backoffice (Cho / Client View) */}
      {currentView === "Backoffice" && !isStaffUser && (
        <div
          className="crafton-backoffice-gate glass-card"
          style={{ maxWidth: "760px", margin: "4rem auto", padding: "3rem", textAlign: "center" }}
        >
          <span className="logo-badge">{lang === "Cn" ? "STAFF ONLY" : "STAFF ONLY"}</span>
          <h2 style={{ fontFamily: "var(--font-tech)", margin: "1rem 0", color: "var(--text-primary)" }}>
            {lang === "Cn" ? "请使用 Crafton 管理员账号登录" : "Sign in with a Crafton staff account"}
          </h2>
          <p style={{ color: "var(--text-secondary)", lineHeight: 1.7, marginBottom: "1.8rem" }}>
            {lang === "Cn"
              ? "Backoffice 会显示客户文件、订单草稿、BOM 和 Cho 审核动作，需要 @crafton.com 员工账号权限。"
              : "Backoffice shows client files, order drafts, BOM rows, and Cho review actions. It requires a @crafton.com staff account."}
          </p>
          <button
            className="btn-premium"
            onClick={() => {
              setAuthMode("login");
              setShowAuthGate(true);
            }}
          >
            {lang === "Cn" ? "登录管理员账号" : "Staff Sign In"}
          </button>
        </div>
      )}
      {currentView === "Backoffice" && isStaffUser && (
        <div className={`crafton-backoffice dashboard-grid animate-fade-in admin-${adminWorkspaceMode}-mode`}>
          {/* Sidebar Left: Order progress controller */}
          {adminWorkspaceMode === "project" && (
            <div className={activeAdminFlow === "intake" ? "sidebar intake-flow-menu" : "sidebar"}>
              <h3 className="sidebar-title">{lang === "Cn" ? "项目流程菜单" : "Project Workflow"}</h3>
              {activeAdminFlow === "intake" && (
                <button
                  type="button"
                  className="intake-mobile-flow-toggle"
                  aria-controls="project-flow-menu"
                  aria-expanded={intakeFlowMenuOpen}
                  onClick={() => setIntakeFlowMenuOpen((open) => !open)}
                >
                  <span>{lang === "Cn" ? "切换项目流程" : "Switch workflow"}</span>
                  <strong>{lang === "Cn" ? activeAdminFlowConfig.titleCn : activeAdminFlowConfig.titleEn}</strong>
                  <i aria-hidden="true" className="fa-solid fa-chevron-down" />
                </button>
              )}
              <div id="project-flow-menu" className="admin-progress-menu">
                {adminProgressFlows.map((flow, flowIndex) => {
                  const isActive = activeAdminFlow === flow.id;
                  const firstStage = stages[flow.stageIndexes[0]];
                  const lastStage = stages[flow.stageIndexes[flow.stageIndexes.length - 1]];
                  return (
                    <button
                      key={flow.id}
                      type="button"
                      className={`admin-progress-button ${isActive ? "active" : ""}`}
                      onClick={() => selectAdminFlow(flow.id)}
                    >
                      <span className="admin-progress-index">0{flowIndex + 1}</span>
                      <span className="admin-progress-copy">
                        <strong>{lang === "Cn" ? flow.titleCn : flow.titleEn}</strong>
                        <small>
                          {firstStage.id}-{lastStage.id}
                        </small>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Right Main Admin Area */}
          <div className="main-content">
            <div className="support-admin-tabs">
              <button aria-pressed={!showSupportReview} onClick={() => setShowSupportReview(false)}>
                {lang === "Cn" ? "項目工作台" : "Projects"}
              </button>
              <button aria-pressed={showSupportReview} onClick={() => setShowSupportReview(true)}>
                {lang === "Cn" ? "AI 客服復查" : "AI support review"}
              </button>
            </div>
            {showSupportReview ? (
              <SupportReviewWorkspace key={supabaseSessionUser?.id || "guest"} api={callProjectSupport} lang={lang} />
            ) : adminWorkspaceMode === "overview" ? (
              renderAdminPortfolioOverview()
            ) : (
              <>
                <div
                  className={
                    activeAdminFlow === "intake"
                      ? "admin-project-workspace-nav intake-nav"
                      : "admin-project-workspace-nav"
                  }
                >
                  <button type="button" onClick={() => setAdminWorkspaceMode("overview")}>
                    <span aria-hidden="true">&larr;</span>
                    {lang === "Cn" ? "返回全部客户项目" : "Back to all client projects"}
                  </button>
                  {activeAdminFlow !== "intake" && (
                    <div className="admin-project-workspace-project">
                      <span>{lang === "Cn" ? "当前项目工作区" : "Current project workspace"}</span>
                      <strong>{reviewDraft?.projectName || getActiveAdminProject()?.orderId || "-"}</strong>
                    </div>
                  )}
                  <section className="admin-project-workspace-actions">
                    {getActiveAdminLifecycleTarget() &&
                      renderAdminProjectLifecycleMenu(getActiveAdminLifecycleTarget(), "workspace")}
                  </section>
                </div>
                {renderAdminProgressBoard()}
              </>
            )}
          </div>
        </div>
      )}

      {adminProjectActionDialog && (
        <div className="admin-project-action-overlay" role="presentation" onMouseDown={closeAdminProjectAction}>
          <section
            className={`admin-project-action-dialog ${adminProjectActionDialog.action === "delete" ? "danger" : ""}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-project-action-title"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <header>
              <span className="admin-section-kicker">
                {adminProjectActionDialog.action === "delete"
                  ? lang === "Cn"
                    ? "不可恢复操作"
                    : "Irreversible action"
                  : lang === "Cn"
                    ? "项目生命周期"
                    : "Project lifecycle"}
              </span>
              <h3 id="admin-project-action-title">
                {adminProjectActionDialog.action === "abandon"
                  ? lang === "Cn"
                    ? "将项目标记为已放弃？"
                    : "Mark this project as abandoned?"
                  : adminProjectActionDialog.action === "archive"
                    ? lang === "Cn"
                      ? "归档这个项目？"
                      : "Archive this project?"
                    : adminProjectActionDialog.action === "restore"
                      ? lang === "Cn"
                        ? "恢复这个项目？"
                        : "Restore this project?"
                      : lang === "Cn"
                        ? "永久删除这个项目？"
                        : "Permanently delete this project?"}
              </h3>
              <p>
                <strong>{adminProjectActionDialog.projectName}</strong>
                {adminProjectActionDialog.clientName ? ` · ${adminProjectActionDialog.clientName}` : ""}
              </p>
            </header>

            <div className="admin-project-action-impact">
              <div>
                <span>{lang === "Cn" ? "关联工作包" : "Linked intake jobs"}</span>
                <strong>{adminProjectActionDialog.jobCount}</strong>
              </div>
              <div>
                <span>{lang === "Cn" ? "家具明细" : "Furniture lines"}</span>
                <strong>{adminProjectActionDialog.itemCount}</strong>
              </div>
              <p>
                {adminProjectActionDialog.action === "delete"
                  ? lang === "Cn"
                    ? "项目、工作包、相关业务记录与私有文件将被清理；仅保留不含项目内容的删除审计。"
                    : "The project, jobs, related workflow data and private files will be removed. Only the deletion audit is retained."
                  : adminProjectActionDialog.action === "restore"
                    ? lang === "Cn"
                      ? "项目会重新进入活跃目录、统计与自动工作流程。"
                      : "The project returns to the live directory, metrics and automation."
                    : lang === "Cn"
                      ? "项目会退出活跃目录与统计，自动 Worker 也会停止处理；资料仍然保留，可在“已退出”中恢复。"
                      : "The project leaves live lists and metrics, and automated workers stop processing it. Records remain restorable under Retired."}
              </p>
            </div>

            <label className="admin-project-action-field">
              <span>
                {adminProjectActionDialog.action === "restore"
                  ? lang === "Cn"
                    ? "恢复备注"
                    : "Restore note"
                  : lang === "Cn"
                    ? "原因（必填）"
                    : "Reason (required)"}
              </span>
              <textarea
                rows="3"
                value={adminProjectActionReason}
                onChange={(event) => setAdminProjectActionReason(event.target.value)}
                placeholder={
                  lang === "Cn"
                    ? "例如：客户已书面确认取消项目。"
                    : "For example: Client confirmed cancellation in writing."
                }
              ></textarea>
            </label>

            {adminProjectActionDialog.action === "delete" && (
              <label className="admin-project-action-field confirm-delete">
                <span>{lang === "Cn" ? "输入完整项目名称以确认" : "Type the full project name to confirm"}</span>
                <code>{adminProjectActionDialog.projectName}</code>
                <input
                  type="text"
                  value={adminProjectDeleteConfirmation}
                  onChange={(event) => setAdminProjectDeleteConfirmation(event.target.value)}
                  autoComplete="off"
                />
              </label>
            )}

            {adminProjectActionState.error && (
              <p className="admin-project-action-error" role="alert">
                {adminProjectActionState.error}
              </p>
            )}

            <footer>
              <button
                type="button"
                className="btn-secondary"
                onClick={closeAdminProjectAction}
                disabled={adminProjectActionState.saving}
              >
                {lang === "Cn" ? "取消" : "Cancel"}
              </button>
              <button
                type="button"
                className={
                  adminProjectActionDialog.action === "delete" ? "admin-project-delete-confirm" : "btn-primary"
                }
                onClick={submitAdminProjectAction}
                disabled={adminProjectActionState.saving}
              >
                {adminProjectActionState.saving
                  ? lang === "Cn"
                    ? "正在更新…"
                    : "Updating…"
                  : adminProjectActionDialog.action === "abandon"
                    ? lang === "Cn"
                      ? "标记为已放弃"
                      : "Mark as abandoned"
                    : adminProjectActionDialog.action === "archive"
                      ? lang === "Cn"
                        ? "归档项目"
                        : "Archive project"
                      : adminProjectActionDialog.action === "restore"
                        ? lang === "Cn"
                          ? "恢复项目"
                          : "Restore project"
                        : lang === "Cn"
                          ? "永久删除项目"
                          : "Delete permanently"}
              </button>
            </footer>
          </section>
        </div>
      )}

      {/* High-End Glassmorphism Volumetric 3D Packing Simulation Modal */}
      {showVolumetricSimulation && (
        <div className="volumetric-modal-overlay">
          <div className="volumetric-modal-card">
            {/* Modal Header */}
            <div className="volumetric-modal-header">
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <svg
                  style={{ width: "22px", height: "22px", color: "var(--accent-primary)", flexShrink: 0 }}
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M21 16V8a2 2 0 00-1-1.73l-7-4a2 2 0 00-2 0l-7 4A2 2 0 003 8v8a2 2 0 001 1.73l7 4a2 2 0 002 0l7-4A2 2 0 0021 16z" />
                  <path d="M3.27 6.96L12 12.01l8.73-5.05M12 22.08V12" />
                </svg>
                <div>
                  <h3
                    style={{
                      margin: 0,
                      fontSize: "1.1rem",
                      fontFamily: "var(--font-tech)",
                      color: "var(--text-primary)",
                      fontWeight: "600",
                      letterSpacing: "0.5px"
                    }}
                  >
                    {lang === "Cn"
                      ? "3D 集裝箱排櫃優化仿真模型 (Live Volumetric Packing Simulation)"
                      : "3D Volumetric Container Packing Simulation Console"}
                  </h3>
                  <p style={{ margin: "2px 0 0 0", fontSize: "0.72rem", color: "var(--text-secondary)" }}>
                    {lang === "Cn"
                      ? "正在運行於 Bluehost VPS 服务器：129.121.98.185 | 實時三維渲染與堆疊算法"
                      : "Live executing on Bluehost VPS: 129.121.98.185 | Realtime WebGL Render & Heuristics"}
                  </p>
                </div>
              </div>

              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "12px",
                  flexWrap: "wrap",
                  justifyContent: "center"
                }}
              >
                {/* Open in New Tab Button */}
                <button
                  onClick={openLoadingAiPopup}
                  style={{
                    background: "none",
                    border: "1px solid var(--text-primary)",
                    color: "var(--text-primary)",
                    padding: "0.4rem 0.8rem",
                    fontSize: "0.75rem",
                    fontFamily: "var(--font-tech)",
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: "5px",
                    borderRadius: "2px",
                    transition: "all 0.2s"
                  }}
                  onMouseEnter={(e) => {
                    e.target.style.backgroundColor = "var(--text-primary)";
                    e.target.style.color = "#ffffff";
                  }}
                  onMouseLeave={(e) => {
                    e.target.style.backgroundColor = "transparent";
                    e.target.style.color = "var(--text-primary)";
                  }}
                >
                  <span style={{ fontSize: "0.85rem" }}>↗</span>{" "}
                  {lang === "Cn" ? "在新分頁中全屏運行" : "Open Fullscreen in New Tab"}
                </button>

                {/* Close Button */}
                <button
                  onClick={() => setShowVolumetricSimulation(false)}
                  style={{
                    background: "none",
                    border: "none",
                    color: "var(--text-primary)",
                    cursor: "pointer",
                    fontSize: "1.4rem",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    width: "32px",
                    height: "32px",
                    borderRadius: "50%",
                    transition: "background-color 0.2s",
                    lineHeight: "1"
                  }}
                  onMouseEnter={(e) => (e.target.style.backgroundColor = "rgba(28,27,24,0.08)")}
                  onMouseLeave={(e) => (e.target.style.backgroundColor = "transparent")}
                >
                  ✕
                </button>
              </div>
            </div>

            {/* Modal Body / Iframe Container (Perfect 100% Height Fill) */}
            <div className="volumetric-modal-body">
              <iframe
                ref={loadingAiFrameRef}
                src={`/loading-ai/index.html?lang=${lang === "Cn" ? "cn" : "en"}&projectId=${encodeURIComponent(loadingAiContext?.projectId || "")}`}
                onLoad={sendLoadingAiContext}
                style={{
                  width: "100%",
                  height: "100%",
                  flex: 1,
                  border: "1px solid var(--glass-border)",
                  background: "#FFFFFF",
                  borderRadius: "2px",
                  boxShadow: "inset 0 2px 10px rgba(0,0,0,0.02)",
                  display: "block"
                }}
                title="3D Container Loading Simulation"
              />
            </div>

            {/* Modal Footer */}
            <div className="volumetric-modal-footer">
              <span style={{ fontSize: "0.72rem", color: "var(--text-secondary)" }}>
                {loadingAiResult
                  ? `${loadingAiResult.totalContainers || 0} containers · ${loadingAiResult.utilizationPercent || 0}% utilization · ${loadingAiResult.unpackedCount || 0} unpacked`
                  : lang === "Cn"
                    ? "装柜结果计算完成后，可保存到当前项目的 Supabase 记录。"
                    : "Save the computed loading result to the current project when it is ready."}
                {loadingAiSaveStatus ? ` · ${loadingAiSaveStatus}` : ""}
              </span>
              <button
                className="btn-premium"
                style={{ padding: "0.5rem 1.5rem" }}
                disabled={!loadingAiResult || loadingAiSaveStatus === "Saving packing plan..."}
                onClick={saveLoadingAiPlan}
              >
                {lang === "Cn" ? "保存装柜方案" : "Save packing plan"}
              </button>
              <button
                className="btn-premium"
                style={{ padding: "0.5rem 1.5rem" }}
                onClick={() => setShowVolumetricSimulation(false)}
              >
                {lang === "Cn" ? "關閉主控台" : "Close Simulation"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Shared project intake / quote modal */}
      {renderIntakeModal()}

      {/* Interactive Case Studies Detail Modal Overlay */}
      {selectedProject && renderProjectDetailModal()}

      {/* Premium Auth Gate Overlay */}
      {showAuthGate && renderAuthGate()}
    </div>
  );
  return (
    <PortalImageProvider
      key={supabaseSessionUser?.id || "demo"}
      request={(body, options) => callWorkflowAi(getSupabaseBrowserClient(), body, options)}
    >
      {appContent}
    </PortalImageProvider>
  );
}

export default App;
