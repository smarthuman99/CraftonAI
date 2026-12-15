import { isPortalInvite, externalText, partnerDocument, portalAccountEligible } from "../../shared/partnerSpec.mjs";
import {
  result,
  reject,
  personalize,
  archivePartnerSheet,
  parsePartnerQuote,
  storeFile,
  productionFile,
  xlsxType,
  digest,
  inspectXlsx
} from "./partnerFiles.mjs";
import {
  createSupplierPortalAccount,
  supplierIdentity,
  productionFrameworkTasks,
  sortProductionTasks,
  safeRfq,
  shopDrawingApprovalGate,
  analyzeProductionTask,
  productionEvidenceReviewState,
  productionPlanState,
  latestEvidenceEntry,
  submitSupplierProductionPlan,
  submitSupplierProductionEvidence,
  submitSupplierShopDrawing
} from "./supplierProductionPortal.mjs";

export function publicOrigin(value = process.env.PARTNER_PUBLIC_ORIGIN) {
  if (!value) return "";
  try {
    const u = new URL(value);
    if (
      u.protocol !== "https:" ||
      u.username ||
      u.password ||
      u.pathname !== "/" ||
      u.search ||
      u.hash ||
      /crafton/i.test(u.hostname)
    )
      return "";
    return u.origin;
  } catch {
    return "";
  }
}

export async function companyByName(db, name) {
  const clean = String(name || "").trim();
  if (!clean || clean.length > 160) return null;
  const rows = await result(db.from("suppliers").select("*").eq("name", clean).limit(2));
  return rows.length === 1 && portalAccountEligible(rows[0]) ? rows[0] : null;
}

export async function provisionPartners(db, body) {
  const origin = publicOrigin();
  if (!origin) reject("独立入口尚未启用。", 409);
  const { projectId, rfqBatchId, workbookId, reset = false } = body;
  const ids = [...new Set(body.supplierIds || [])];
  if (!ids.length || ids.length > 20 || (reset && ids.length !== 1)) reject("请选择 1 至 20 家供应商。");
  const batch = await result(
    db.from("rfq_batches").select("*").eq("project_id", projectId).eq("id", rfqBatchId).single()
  );
  const project = await result(
    db.from("projects").select("id,current_stage,selected_supplier,lifecycle_status").eq("id", projectId).single()
  );
  if (
    (project.lifecycle_status || "active") !== "active" ||
    !["approved", "sent"].includes(batch.status) ||
    project.current_stage < 6 ||
    project.current_stage > 8 ||
    project.selected_supplier
  )
    reject("项目未处于询价阶段。", 409);
  if (typeof reset !== "boolean") reject("请求格式错误。");
  if (reset) {
    if (!isPortalInvite(batch, ids[0])) reject("该供应商尚未受邀。", 403);
  } else {
    if (!(Date.parse(batch.due_at) > Date.now())) reject("请核对报价截止时间。");
    if (!batch.payload?.document?.items?.length || !batch.payload.version || body.version !== batch.payload.version)
      reject("询价版本已变更，请刷新。", 409);
    inspectXlsx(await archivePartnerSheet(db, batch, workbookId), { outbound: true });
  }
  const suppliers = await result(db.from("suppliers").select("*").in("id", ids));
  if (suppliers.length !== ids.length) reject("供应商资料已变更。");
  for (const s of suppliers) {
    if ((await companyByName(db, s.name))?.id !== s.id) reject("公司名称重复或账号已停用，请检查 " + s.name);
  }
  const accounts = [];
  for (const s of suppliers) {
    const { account } = await createSupplierPortalAccount({ supabase: db, supplierId: s.id, reuse: !reset });
    accounts.push({ id: s.id, name: s.name, temporaryPassword: account.temporaryPassword });
  }
  return { origin, accounts };
}

export async function resolveAccess(db, user) {
  const id = supplierIdentity(user)?.supplierId;
  if (!id) reject("请重新登录。", 401);
  const supplier = await result(db.from("suppliers").select("*").eq("id", id).maybeSingle());
  if (!portalAccountEligible(supplier)) reject("账号已停用，请联系采购方。", 401);
  const [batches, quotes] = await Promise.all([
    result(
      db
        .from("rfq_batches")
        .select("*")
        .contains("supplier_ids", [id])
        .eq("status", "sent")
        .order("created_at", { ascending: false })
    ),
    result(
      db
        .from("supplier_quotes")
        .select("id,project_id,rfq_batch_id,status,updated_at,received_at,total_amount,currency,lead_time_days,payload")
        .eq("supplier_id", id)
        .order("updated_at", { ascending: false })
    )
  ]);
  const candidates = batches.filter((b) => isPortalInvite(b, id));
  const winners = quotes.filter((q) => q.status === "selected" && q.rfq_batch_id);
  const missing = winners.filter((q) => !candidates.some((b) => b.id === q.rfq_batch_id)).map((q) => q.rfq_batch_id);
  if (missing.length) candidates.push(...(await result(db.from("rfq_batches").select("*").in("id", missing))));
  const ids = [...new Set(candidates.map((b) => b.project_id))];
  if (!ids.length) return { supplier, orders: [] };
  const projects = await result(
    db.from("projects").select("id,name,client_name,current_stage,selected_supplier,lifecycle_status").in("id", ids)
  );
  const orders = [];
  for (const batch of candidates) {
    const project = projects.find((p) => p.id === batch.project_id);
    if (
      !project ||
      (project.lifecycle_status || "active") !== "active" ||
      project.current_stage < 6 ||
      project.current_stage >= 17
    )
      continue;
    const winner = winners.find((q) => q.project_id === project.id && q.rfq_batch_id === batch.id);
    const production =
      project.current_stage >= 9 &&
      winner &&
      (!project.selected_supplier?.id || project.selected_supplier.id === winner.id);
    if (!production && (project.current_stage >= 9 || project.selected_supplier || !isPortalInvite(batch, id)))
      continue;
    const quote = winner || quotes.find((q) => q.rfq_batch_id === batch.id);
    const invitation = batch.payload.dispatch?.recipients?.find(
      (r) =>
        r.supplierId === id &&
        r.method === "portal" &&
        r.status === "sent" &&
        r.workbookId &&
        Number(r.version) === Number(batch.payload.version)
    );
    orders.push({ batch, project, production: Boolean(production), invitation, quote });
  }
  return { supplier, orders };
}

const clean = (value, project) => externalText(value, [project.name, project.client_name]);
export async function productionView(db, order, supplier) {
  const { project, batch } = order;
  const [updates, drawings] = await Promise.all([
    result(db.from("production_updates").select("*").eq("project_id", project.id).eq("supplier_id", supplier.id)),
    result(
      db
        .from("project_files")
        .select("id,project_id,payload,created_at")
        .eq("project_id", project.id)
        .eq("file_group", "supplier_shop_drawing")
        .order("created_at", { ascending: false })
    )
  ]);
  const tasks = sortProductionTasks(productionFrameworkTasks(updates));
  const gate = shopDrawingApprovalGate({
    specification: safeRfq(batch),
    files: drawings.filter((f) => f.payload?.supplier_id === supplier.id)
  });
  const plan = productionPlanState(tasks);
  return {
    allowed: gate.allowed,
    plan,
    drawings: gate.rows.map((row, i) => ({
      index: i,
      status: row.status,
      revision: row.drawing?.revision,
      note: clean(row.drawing?.reviewNote, project)
    })),
    tasks: tasks.map((t) => {
      const evidence = productionEvidenceReviewState(t),
        analysis = analyzeProductionTask(t);
      const submission = latestEvidenceEntry(t, "supplier_plan"),
        review = latestEvidenceEntry(t, "ai_plan_review");
      const pics = (t.evidence || []).filter(
        (e) => e.type === "supplier_upload" && e.path?.startsWith(e.uploaded_by + "/supplier-production/")
      );
      const issues = (review?.issues || []).filter((issue) => issue.severity === "high");
      return {
        id: t.id,
        name: clean(t.process_name, project),
        state: evidence.status,
        feedback: clean(evidence.latestReview?.note, project),
        issues: issues.map((issue) => clean(issue.messageCn || issue.message, project)),
        issuesEn: issues.map((issue) => clean(issue.message || issue.messageCn, project)),
        progress: t.progress_percent || 0,
        startsAt: submission?.starts_at,
        expectedAt: submission?.expected_at,
        materialReadyAt: submission?.material_ready_at,
        capacitySlot: clean(submission?.capacity_slot, project),
        updateFrequency: submission?.update_frequency,
        dependencies: clean(submission?.dependencies, project),
        constraints: clean(submission?.constraints, project),
        required: analysis.requiredEvidence.map((v) => clean(v, project)),
        missing: analysis.missingEvidence.map((v) => clean(v, project)),
        photos: pics.filter((p) => p.mime_type === "image/jpeg").map((p) => ({ at: p.uploaded_at, hash: p.sha256 })),
        lastUpload: evidence.latestUploadAt
      };
    })
  };
}

export async function getWorkspace(db, access) {
  const orders = await Promise.all(
    access.orders.map(async (order) => {
      const { project, batch, quote, production, invitation } = order;
      const spec = partnerDocument(batch.payload.document || batch.payload, {
        clientName: project.client_name,
        projectName: project.name
      });
      return {
        id: batch.id,
        code: externalText(batch.rfq_code),
        currency: batch.currency,
        due: batch.due_at,
        version: batch.payload.version,
        downloadable: Boolean(invitation),
        items: spec.items,
        terms: spec.commercialRequirements,
        quote: quote && {
          amount: quote.total_amount,
          at: quote.received_at,
          updated: quote.updated_at,
          days: quote.lead_time_days
        },
        closed: !production && !(Date.parse(batch.due_at) > Date.now()),
        production: production ? await productionView(db, order, access.supplier) : null
      };
    })
  );
  return { company: externalText(access.supplier.name), orders };
}

export async function orderAction({ db, access, user, id, action, input = {}, bytes }) {
  const order = access.orders.find((o) => o.batch.id === id);
  if (!order) reject("订单不可用，请刷新列表。", 404);
  const { project, production, batch, quote, invitation } = order,
    { supplier } = access;
  if (action === "download") {
    if (!invitation) reject("未开放下载。", 403);
    const raw = await archivePartnerSheet(db, batch, invitation.workbookId);
    return { bytes: await personalize(raw, batch, supplier, invitation.workbookId), type: xlsxType };
  }
  if (action === "quote") {
    if (production || !invitation || !(Date.parse(batch.due_at) > Date.now())) reject("报价已关闭。", 409);
    if ((quote?.updated_at || null) !== (input.previous || null)) reject("报价已更新，请刷新再核对。", 409);
    const offer = await parsePartnerQuote(bytes, batch, supplier, invitation.workbookId, {
      clientName: project.client_name,
      projectName: project.name
    });
    if (quote?.payload?.supplier_quote_file?.sha256 === digest(bytes)) return {};
    const file = await storeFile(db, user, project.id, "supplier-quotes", bytes, xlsxType, "xlsx");
    file.name = "Quote-" + batch.rfq_code + "-" + supplier.name + ".xlsx";
    const { error } = await db.rpc("receive_partner_quote", {
      p_project: project.id,
      p_batch: id,
      p_supplier: supplier.id,
      p_workbook: invitation.workbookId,
      p_version: batch.payload.version,
      p_quote: offer,
      p_file: file,
      p_previous: quote?.updated_at || null
    });
    if (error) {
      if (error.code === "P0001") await db.storage.from(file.bucket).remove([file.path]);
      reject("未能登记报价，请刷新订单核对报价状态。", 409);
    }
    return {};
  }
  if (!production) reject("无权操作此工序。", 403);
  const view = await productionView(db, order, supplier);
  if (action === "plan") {
    if (
      !view.tasks.length ||
      !Array.isArray(input.rows) ||
      view.tasks.length !== input.rows.length ||
      view.tasks.some(
        (t) =>
          !input.rows.some((r) => r.productionUpdateId === t.id && r.startsAt && r.expectedAt && r.capacitySlot?.trim())
      ) ||
      view.plan.version !== input.version
    )
      reject("请刷新并填写所有工序的排期。", 409);
    if (view.plan.version > 0 && !input.reason?.trim()) reject("请填写调整排期的原因。");
    await submitSupplierProductionPlan({
      supabase: db,
      user,
      body: { projectId: project.id, planTasks: input.rows, changeReason: input.reason }
    });
  } else if (action === "drawing") {
    const row = view.drawings.find((d) => String(d.index) === input.item);
    if (!row || !["missing", "changes_required"].includes(row.status)) reject("该图纸暂时无需提交。", 409);
    const itemCode = safeRfq(batch).items[row.index].code;
    const file = await storeFile(
      db,
      user,
      project.id,
      "supplier-shop-drawings",
      ...(await productionFile(bytes, true))
    );
    await submitSupplierShopDrawing({
      supabase: db,
      user,
      body: { projectId: project.id, itemCode, file, note: input.note }
    });
  } else if (action === "evidence" || action === "photo") {
    const task = view.tasks.find((t) => t.id === input.task);
    if (!task) reject("无权操作该工序。", 403);
    const row = await result(
      db
        .from("production_updates")
        .select("*")
        .eq("id", task.id)
        .eq("project_id", project.id)
        .eq("supplier_id", supplier.id)
        .single()
    );
    if (action === "photo") {
      const photo = (row.evidence || []).find(
        (e) =>
          e.type === "supplier_upload" &&
          e.mime_type === "image/jpeg" &&
          e.sha256 === input.photo &&
          e.path?.startsWith(e.uploaded_by + "/supplier-production/") &&
          !e.path.includes("..")
      );
      if (!photo) reject("照片不可用。", 404);
      const data = await result(db.storage.from("intake-files").download(photo.path));
      return { bytes: Buffer.from(await data.arrayBuffer()), type: "image/jpeg" };
    }
    if (!view.allowed || task.state === "approved" || !task.expectedAt || view.plan.status !== "approved")
      reject("请先完成排期与施工图审核。", 409);
    const progress = Number(input.progress);
    if (!Number.isInteger(progress) || progress < 0 || progress > 100) reject("请填写 0 至 100 的进度。");
    const requirements = analyzeProductionTask(row).requiredEvidence;
    const requirement = requirements[Number(input.requirement)];
    if (requirements.length && !requirement) reject("请选择照片对应的上报要求。");
    const file = await storeFile(db, user, project.id, "supplier-production", ...(await productionFile(bytes, false)));
    await submitSupplierProductionEvidence({
      supabase: db,
      user,
      body: { productionUpdateId: task.id, file, requirement, progressPercent: progress, note: input.note }
    });
  } else reject("请求无效。", 404);
  return {};
}
