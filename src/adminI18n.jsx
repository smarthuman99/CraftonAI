import React from "react";
import { createPortal } from "react-dom";

const ADMIN_ZH = {
  Answered: "已回复",
  Resolved: "已解决",
  Remaining: "待处理",
  "No client answer was submitted.": "客户尚未回复。",
  "Draft updates": "草稿更新",
  "Approval & review note": "审批与审核备注",
  "Cho review pending": "待 Cho 审核",
  "Internal review note": "内部审核备注",
  "Note item identity, quantity, material, dimensions, tolerance or RFQ readiness...":
    "填写品项、数量、材质、尺寸、公差或询价准备情况……",
  "Client answers & re-analysis": "客户回复与复核结果",
  "Ready for Cho approval": "待 Cho 审批",
  "Client answer re-analysis status": "客户回复复核状态",
  "Update ready for Cho approval": "更新已完成，待 Cho 审批",
  "We are re-analysing the client answers": "正在复核客户回复",
  "Update needs Cho review": "更新内容待 Cho 审核",
  "Client answers need manual review": "客户回复需要人工审核",
  "Client answers and the latest project draft are available for review.": "可查看客户回复和最新项目草稿。",
  "Review update": "查看复核结果",
  Review: "复核",
  "Approve checked package": "批准已核对的订单资料",
  "Order brief": "订单资料",
  "Source received": "已收到资料",
  "Gap review": "缺失资料检查",
  "Review complete": "已完成检查",
  "BOM & concept views": "物料清单与概念图",
  "Draft generated": "已生成草稿",
  "Ready after review": "审核后可生成",
  "Approved by Cho": "Cho 已批准",
  "Awaiting approval": "待审批",
  "Package ready": "询价包已就绪",
  "Sending request...": "正在发送补件请求……",
  "Waiting for parsed items": "等待读取单品明细",
  "Saving project BOM...": "正在保存项目物料清单……",
  "Generate BOM & spec": "生成物料清单与规格书",
  "Project directory": "项目目录",
  "Active project · S01–S05": "当前项目 · S01–S05",
  "Client pending": "客户待确认",
  "Ready for next step": "可进入下一步",
  "Project summary": "项目概况",
  Pieces: "总件数",
  "Line items": "单品明细",
  "Brief complete": "资料完整度",
  "Need action": "待处理",
  Workflow: "工作流程",
  "Project stage": "项目阶段",
  "Project-level actions": "项目待办",
  "Project information needs attention": "项目资料待确认",
  "Review project action": "查看项目待办",
  "Order workspace": "订单工作区",
  "Specifications, drawings and outstanding decisions are organised on the product they belong to.":
    "按单品查看规格、图纸及待确认事项。",
  "Filter line items": "筛选单品",
  Specification: "规格",
  Drawing: "图纸",
  Decision: "处理事项",
  "Supplier approved": "供应商已批准",
  Concept: "概念图",
  Generating: "生成中",
  "View details": "查看详情",
  "No line items match this filter.": "没有符合筛选条件的单品。",
  "Secondary project information": "项目补充信息",
  "Source order & documents": "原始订单与文件",
  "No source file is attached to this intake yet.": "此订单尚无源文件。",
  "BOM & concept references": "物料清单与概念图",
  "Supplier drawing · approved": "供应商图纸 · 已批准",
  "Concept · reference only": "概念图 · 仅供参考",
  "Drawing pending": "图纸待提供",
  "Project action": "项目待办",
  "Line item detail": "单品详情",
  "Close detail panel": "关闭详情",
  "These decisions affect the order as a whole, so they stay at project level instead of being repeated on every item.":
    "以下问题适用于整份订单，统一在项目中确认。",
  "Send clarification request": "发送补件请求",
  "Furniture item": "家具单品",
  Quantity: "数量",
  "Finish / colour": "饰面 / 颜色",
  "Clarifications for this item": "此单品待确认的问题",
  "Request item clarification": "请客户补充此单品资料",
  "Drawing status": "图纸状态",
  "Supplier shop drawing · approved for manufacture": "供应商深化图 · 已批准投产",
  "Concept reference · not for manufacture": "概念参考图 · 不用于生产",
  "Review the dimensions, quantity and specification above. Supplier CAD becomes the manufacturing drawing after supplier appointment and technical approval.":
    "请核对以上尺寸、数量和规格。供应商确定并通过技术审批后，其 CAD 图纸才可用于生产。",
  "Client answers were saved. Unresolved source evidence still requires internal review.":
    "客户回复已保存，原始资料仍需内部核对。",
  "Re-analysis complete. Source documents require internal review.": "客户回复已分析，原件资料待内部核对。",
  "Client answers were saved, but re-analysis failed. Manual review is required.":
    "客户回复已保存，重新分析失败，请人工核对。",
  "Client answers were incorporated and the updated intake draft is ready for Cho approval.":
    "已根据客户回复更新订单草稿，待 Cho 审批。",
  "Crafton updated the intake draft. It is ready for Cho approval.": "订单草稿已更新，待 Cho 审批。",
  "Intake draft approved. Specs are ready for RFQ package preparation.": "订单草稿已批准，可根据规格准备询价包。",
  "Approval is not ready: generate the project BOM before approving the package.":
    "请先生成项目物料清单，再批准订单资料。",
  "Please confirm the target delivery or installation date.": "请确认期望到货日期或安装日期。",
  "Please confirm your target delivery date or required delivery window.": "请确认期望到货日期或收货时间范围。",
  "Please confirm the customer or company name.": "请确认客户或公司名称。",
  "Please confirm the delivery destination and full receiving address.": "请确认交付地点和完整收货地址。",
  "Please confirm the delivery destination and receiving address.": "请确认交付地点和收货地址。",
  "Please confirm the furniture items and quantities required for this project.": "请确认此项目所需的家具品项和数量。",
  "Please confirm the width, depth, and height required for each furniture item.": "请确认每件家具的宽、深和高。",
  "Please upload or confirm the furniture drawing, photo, or source file.": "请上传或确认家具图纸、照片或源文件。",
  "Please confirm the required quantity for each furniture item.": "请确认每种家具的所需数量。",
  "Please confirm the required material or fabric specification for each furniture item.":
    "请确认每种家具的材质或面料规格。",
  "Please confirm the outstanding specification requested by the Crafton project team.":
    "请确认项目团队列出的待补充规格。",
  "Confirm exact dimensions for each furniture type.": "请确认每种家具的具体尺寸。",
  "Confirm final fabric code and Crib 5 fire requirement.": "请确认最终面料编号及 Crib 5 阻燃要求。",
  "Confirm target delivery date and receiving window.": "请确认期望到货日期和收货时间范围。",
  "Customer bespoke item": "客户定制单品",
  "Submitted Bespoke Item": "已提交的定制单品",
  "Client submitted clarification answers.": "客户已提交补件回复。",
  "Please confirm the delivery address.": "请确认收货地址。",
  "Please confirm the target delivery date.": "请确认期望到货日期。",
  "Requested client clarification before RFQ.": "已在询价前向客户提出补件请求。",
  "RFQ Excel preparation": "RFQ Excel 准备",
  "Generate and approve a bilingual RFQ, then download the supplier-fillable Excel file for sending from your own mailbox.":
    "生成并批准双语 RFQ，再下载供应商可填写的 Excel 文件，并使用你自己的邮箱发送。",
  "Supplier return intake and comparison": "供应商回传录入与比价",
  "Import each supplier's returned RFQ Excel into the correct supplier slot, review the extracted values, then run comparison.":
    "将每家供应商回传的 RFQ Excel 录入对应供应商栏位，核对系统读取的报价后再运行比价。",
  "Generate a bilingual supplier RFQ from verified Supabase order data, review it, retain every version and dispatch it after Cho approval.":
    "根据 Supabase 已核实订单资料生成双语供应商询价单，审核后保留每个版本，并在 Cho 批准后发送。",
  "30% deposit, 70% before shipment": "30% 订金，70% 出货前付清",
  "Accepted quantity": "验收数量",
  "Add document": "新增文件",
  "Add supplier": "新增供应商",
  "Add tracking": "新增运输记录",
  "Add update": "新增进度",
  "Apply adjustment": "应用调整",
  "Approve after BOM, bilingual spec, material, compliance, dimensions, tolerance, and thumbnail are checked.":
    "确认 BOM、双语规格书、材质、合规要求、尺寸、公差和缩略图均已检查后再批准。",
  "Approve & release": "批准并放行",
  "Approve supplier": "批准供应商",
  "Approve checked BOM and specs": "批准已核对的 BOM 与规格",
  Approved: "已批准",
  Approval: "审批类型",
  Assembly: "组装",
  "At least one quote is required before Cho can approve a supplier.":
    "至少需要录入一份供应商报价，Cho 才能批准供应商。",
  "Ask client to complete missing info": "要求客户补齐缺失资料",
  "Attached to intake": "已附加到订单接入资料",
  "Audit archive": "审计归档",
  "Available from intake/specifications": "来自订单接入与规格资料",
  "BOM and bilingual specification draft": "BOM 与双语规格书草稿",
  "BOM and bilingual specification draft generated. Review S03 dimensions, tolerance, material, thumbnail, and BOM rows before approval.":
    "BOM 与双语规格书草稿已生成。批准前请检查 S03 的尺寸、公差、材质、缩略图和 BOM 明细。",
  "BOM and specifications approved": "BOM 与规格书已批准",
  "BOM not generated": "尚未生成 BOM",
  "BOM/spec draft cannot be generated yet because no order item rows were parsed.":
    "尚未解析出订单明细，暂时无法生成 BOM 与规格书草稿。",
  "BOM/spec draft generated": "BOM 与规格书草稿已生成",
  "Blocked by missing fields": "因资料缺失而阻塞",
  "Build a project RFQ, choose invited suppliers, set a due date and record dispatch.":
    "建立项目 RFQ、选择受邀供应商、设置报价截止日期并记录发送情况。",
  Capabilities: "生产能力",
  Carrier: "承运商",
  "Carrier / vessel": "承运商 / 船名",
  Category: "供应类别",
  "Check result": "检查结果",
  "Check status": "检查状态",
  "Checks whether the customer brief has enough data for BOM and bilingual spec generation.":
    "检查客户资料是否足以生成 BOM 与双语规格书。",
  "Cho final approval": "Cho 最终审批",
  "Cho review note for drawing, BOM, material, dimensions, tolerance, and RFQ readiness...":
    "填写 Cho 对图纸、BOM、材质、尺寸、公差及 RFQ 准备情况的审核意见……",
  "Cho supplier decision": "Cho 供应商决策",
  "Choose a customer first, then open the relevant project for review.": "请先选择客户，再打开相应项目进行审核。",
  Client: "客户",
  "Client handover": "客户交接验收",
  "Client identity, uploaded source material, order content, drawings, photos, and files in one place.":
    "集中查看客户身份、上传资料、订单内容、图纸、照片及附件。",
  "Client must complete these fields": "客户需要补齐以下资料",
  "Client answers needed": "需要客户补充资料",
  "Client submitted through portal intake form.": "客户通过专属控制台提交订单表单。",
  "Client notes": "客户备注",
  "Colour score": "颜色评分",
  "Complete project link": "完成项目关联",
  "Complete the missing customer fields first, then generate BOM and specs.": "请先补齐客户资料，再生成 BOM 与规格书。",
  "Compliance pending": "合规信息待确认",
  Contact: "联系人",
  Container: "集装箱",
  "Container loading plan": "装柜方案",
  "Container type / count": "柜型 / 数量",
  Count: "数量",
  "Country / city": "国家 / 城市",
  "Create RFQ package": "创建 RFQ 询价包",
  Created: "创建时间",
  Currency: "币种",
  "Current location": "当前位置",
  "Customer and project": "客户与项目",
  "Customer directory": "客户目录",
  "Customer name is missing.": "缺少客户名称。",
  "Customer order packet": "客户订单资料包",
  "Customer project directory": "客户项目目录",
  "Customer upload will appear here after Supabase receives it.": "Supabase 收到客户上传文件后会显示在这里。",
  "Customer uploaded furniture reference": "客户上传的家具参考资料",
  "Customers and their order projects": "客户及其订单项目",
  Date: "日期",
  "Delay risk control": "延期风险控制",
  "Delivery and budget": "交付与预算",
  "Delivery date pending": "交付日期待确认",
  "Delivery destination": "交付目的地",
  "Delivery destination is missing.": "缺少交付目的地。",
  "Demo staff login is read-only. Sign in with a Supabase staff email and password to create RFQs, quotes, suppliers, production records and shipping records.":
    "当前员工演示登录仅可查看。请使用 Supabase 员工邮箱和密码登录，才能创建 RFQ、报价、供应商、生产及出货记录。",
  Destination: "目的地",
  "Destination pending": "目的地待确认",
  "Desired delivery date is missing.": "尚未填写期望到货日期。",
  Dimensions: "尺寸",
  "Dimensions and material": "尺寸与材质",
  "Dimensions and tolerance": "尺寸与公差",
  "Dimensions pending": "尺寸待确认",
  Document: "文件",
  "Document name": "文件名称",
  "Document type": "文件类型",
  "Draft status": "草稿状态",
  "Drawings / photos / files": "图纸 / 照片 / 文件",
  Due: "截止日期",
  Email: "电子邮箱",
  Engine: "计算引擎",
  "Escalation view generated from real production risk records.": "根据真实生产风险记录生成升级处理视图。",
  Expected: "预计完成",
  "Expected completion": "预计完成时间",
  "Export document compliance": "出口文件合规检查",
  "Finish / color / hardware": "饰面 / 颜色 / 五金",
  "Finish pending": "饰面待确认",
  Finishing: "表面处理",
  "Follow-up required": "需要跟进",
  "Frame production": "框架生产",
  "Furniture dimensions are missing.": "缺少家具尺寸。",
  "Furniture drawing, photo, or source file is missing.": "缺少家具图纸、照片或源文件。",
  "Furniture item, quantity, or material rows are missing.": "缺少家具品项、数量或材质明细。",
  "Furniture items and quantity": "家具品项与数量",
  "Generate BOM and spec draft": "生成 BOM 与规格书草稿",
  "Generate a manifest of project records and save a SHA-256 audit hash.":
    "生成项目记录清单并保存 SHA-256 审计哈希值。",
  "Generate archive": "生成归档",
  "Generated draft for Cho to check: BOM rows, dimensions, tolerance, material, and thumbnail.":
    "供 Cho 审核的草稿，包括 BOM 明细、尺寸、公差、材质和缩略图。",
  "Generated in this review": "本次审核中生成",
  "Generated specification thumbnail": "规格书缩略图",
  "Geometry score": "几何尺寸评分",
  "Handover report and approval saved.": "交接验收报告与审批已保存。",
  "Human gate: review normalized terms and approve the winning supplier.":
    "人工审核闸口：检查标准化报价条件并批准中选供应商。",
  "Inspection approved and project released to packing.": "质检已批准，项目已放行进入包装阶段。",
  "Inspection report saved.": "质检报告已保存。",
  "Integrated intake review": "整合订单接入审核",
  "Invite suppliers": "邀请供应商",
  "Issue summary": "问题摘要",
  "Issue tags": "问题标签",
  Issues: "问题",
  Item: "品项",
  "Item / package": "品项 / 工作包",
  "Lead / MOQ": "交期 / 最低起订量",
  "Lead time (days)": "交期（天）",
  "Local preview": "本地预览",
  "Maintain booking reference, carrier, vessel, ports, ETD/ETA and current location.":
    "维护订舱编号、承运商、船名、港口、ETD/ETA 和当前位置。",
  Manifest: "归档清单",
  "Match / colour / geometry": "匹配度 / 颜色 / 几何尺寸",
  "Match score": "匹配评分",
  Material: "材质",
  "Material basis": "材质依据",
  "Material confirmation": "材质确认",
  "Material procurement": "物料采购",
  "Material request": "材质要求",
  "Material to confirm": "材质待确认",
  "Missing Supabase tables:": "缺少 Supabase 数据表：",
  "New RFQ": "新建 RFQ",
  "New adjustment": "新增数量调整",
  "New report": "新增质检报告",
  "No RFQ batches recorded for this project.": "当前项目尚无 RFQ 批次记录。",
  "No active customer order": "当前没有客户订单",
  "No audit archive generated.": "尚未生成审计归档。",
  "No blocking questions remain. Cho can generate the BOM and bilingual specification draft.":
    "没有阻塞问题，Cho 可以生成 BOM 与双语规格书草稿。",
  "No client handover record.": "尚无客户交接验收记录。",
  "No export documents recorded.": "尚无出口文件记录。",
  "No inspection reports yet.": "尚无质检报告。",
  "No live intake draft": "没有实时订单草稿",
  "No medium or high production risks are currently recorded.": "当前没有中等或高等级生产风险。",
  "No missing fields": "没有缺失字段",
  "No order items": "没有订单品项",
  "No production records for this project.": "当前项目尚无生产记录。",
  "No quantity adjustments.": "尚无数量调整记录。",
  "No quotes recorded. Add supplier quotations to enable comparison.": "尚无报价，请录入供应商报价后进行比较。",
  "No saved loading plan. Open Loading Planner and save a computed result.":
    "尚无已保存的装柜方案，请打开 Loading Planner 计算并保存结果。",
  "No shipment tracking record.": "尚无运输跟踪记录。",
  "No source file found": "未找到源文件",
  "No suppliers yet. Add the first supplier before creating an RFQ.": "尚无供应商，请先新增供应商再创建 RFQ。",
  "No upload found": "未找到上传文件",
  Notes: "备注",
  "Notes / evidence": "备注 / 凭证",
  "Open Loading Planner": "打开 Loading Planner 装柜工具",
  "Open Loading Planner with this project's BOM dimensions and save its packing result back to Supabase.":
    "使用当前项目的 BOM 尺寸打开 Loading Planner，并将装柜结果保存回 Supabase。",
  "Open RFQ workspace": "打开 RFQ 工作区",
  "Open clarification questions": "待澄清问题",
  "Order item": "订单品项",
  Origin: "起运地",
  "Original quantity": "原数量",
  "Payment terms": "付款条款",
  Pending: "待处理",
  "Pending client": "客户待确认",
  Phone: "电话",
  "Pre-shipment QC": "出货前质检",
  Process: "生产工序",
  "Production progress": "生产进度",
  "Production update saved.": "生产进度已保存。",
  Progress: "进度",
  "Progress %": "完成百分比",
  Project: "项目",
  "Project archive manifest generated with SHA-256 hash.": "项目归档清单及 SHA-256 哈希值已生成。",
  Quality: "质量评分",
  "Quality / reliability": "质量 / 可靠性",
  "Quality score": "质量评分",
  "Quantity and financial adjustment recorded.": "数量及金额调整已记录。",
  Qty: "数量",
  "Quote code": "报价编号",
  "Quote due": "报价截止日期",
  "Quote intake and normalized comparison": "供应商报价录入与标准化比较",
  "RFQ batch": "RFQ 批次",
  "RFQ draft saved.": "RFQ 草稿已保存。",
  "RFQ draft ready": "RFQ 草稿已就绪",
  "RFQ preparation and dispatch": "RFQ 准备与发送",
  "RFQ sent and recorded.": "RFQ 已发送并记录。",
  "RFQ title": "RFQ 标题",
  "Read the customer order first, then review missing fields, generate the BOM/spec draft, and approve the package.":
    "先查看客户订单，再审核缺失资料、生成 BOM 与规格书草稿并批准资料包。",
  "Ready for Cho check": "可供 Cho 审核",
  Reason: "调整原因",
  "Record CAD/photo match, colour and geometry scores, defects and Cho release.":
    "记录 CAD/照片匹配度、颜色和几何尺寸评分、缺陷及 Cho 放行结果。",
  "Record accepted quantity, issues and client sign-off.": "记录验收数量、问题及客户签收。",
  "Record approved quantity changes and calculate their commercial impact.": "记录已批准的数量变更并计算金额影响。",
  "Record commercial terms and compare price, lead time, quality and supplier reliability.":
    "录入商业条款，并比较价格、交期、质量和供应商可靠性。",
  "Record dispatch": "记录并发送",
  "Record handover": "记录交接验收",
  "Record quote": "录入报价",
  "Record work package progress, expected dates, risks and supplier evidence.":
    "记录工作包进度、预计日期、风险及供应商凭证。",
  Reference: "运输编号",
  "Reference thumbnail": "参考缩略图",
  "Refresh data": "刷新数据",
  "Register invoice, packing list, customs, IPPC and bill of lading checks.":
    "登记发票、装箱单、报关、IPPC 及提单的检查结果。",
  Reliability: "可靠性评分",
  Report: "报告",
  Reported: "报告时间",
  "Request clarification": "要求客户补充资料",
  Result: "结果",
  "Reusable supplier contacts, capability tags and performance scores.":
    "集中管理可重复使用的供应商联系人、能力标签及绩效评分。",
  "Review result: ready for BOM": "审核结果：可以生成 BOM",
  Reviewer: "审核人",
  "Reviewer notes": "审核备注",
  "Revised quantity": "调整后数量",
  Risk: "风险等级",
  "Risk notes": "风险备注",
  Route: "运输路线",
  "S01-S05 / Integrated intake review": "S01-S05 / 整合订单接入审核",
  "Save document check": "保存文件检查",
  "Save draft": "保存草稿",
  "Save handover": "保存交接验收",
  "Save inspection": "保存质检报告",
  "Save quote": "保存报价",
  "Save supplier": "保存供应商",
  "Save tracking update": "保存运输更新",
  "Save update": "保存进度",
  "Saved in Supabase": "已保存到 Supabase",
  "Saving approval...": "正在保存审批……",
  Score: "综合评分",
  "Select RFQ": "选择 RFQ",
  "Select a customer project with a real Supabase project ID before entering operational data.":
    "请先选择已关联真实 Supabase 项目 ID 的客户项目，再录入运营数据。",
  "Select a live Supabase project first.": "请先选择实时 Supabase 项目。",
  "Select supplier": "选择供应商",
  Selected: "已选定",
  Shipment: "运输记录",
  "Shipment and freight tracking": "出货与物流跟踪",
  "Shipment document record saved.": "出货文件记录已保存。",
  "Shipment tracking record saved.": "运输跟踪记录已保存。",
  "Sign in with a Supabase staff account before saving operational data.":
    "保存运营数据前，请使用 Supabase 员工账号登录。",
  "Signed at": "签收时间",
  "Signed by": "签收人",
  "Specification gap review": "规格缺失检查",
  "Specs approved": "规格已批准",
  "Split delivery and quantity audit": "分批交付与数量审计",
  "Stage shortcuts": "阶段快捷入口",
  Status: "状态",
  "Status / location": "状态 / 位置",
  Submitted: "提交时间",
  "Submitted item": "已提交品项",
  Supplier: "供应商",
  "Supplier code": "供应商编号",
  "Supplier directory": "供应商目录",
  "Supplier name": "供应商名称",
  "Supplier quote recorded and comparison refreshed.": "供应商报价已记录，比较结果已刷新。",
  "Supplier saved to Supabase.": "供应商已保存到 Supabase。",
  Suppliers: "受邀供应商",
  "Supabase data": "Supabase 实时数据",
  "Supabase is not connected. Configure the live database before testing this workspace.":
    "Supabase 尚未连接，请配置实时数据库后再测试此工作区。",
  "Target / Unit": "目标价 / 单位",
  "Target budget pending": "目标预算待确认",
  "Target delivery": "期望到货日期",
  "Target delivery date": "期望到货日期",
  "Target pending": "目标价待确认",
  "The intake is approved. Complete the project link before creating the RFQ package.":
    "订单接入已批准，请先完成项目关联再创建 RFQ 询价包。",
  "The order is linked to a live Supabase project and can proceed to RFQ preparation.":
    "订单已关联实时 Supabase 项目，可以进入 RFQ 准备阶段。",
  "The specification service has not produced item rows yet.": "规格服务尚未生成订单品项明细。",
  Title: "标题",
  "To confirm": "待确认",
  "Tolerance: to be confirmed by Cho": "公差：待 Cho 确认",
  "Total amount": "总金额",
  "Tracking URL": "跟踪网址",
  Type: "类型",
  "Unit / total": "单价 / 总价",
  "Unit price": "单价",
  Unpacked: "未装柜数量",
  Updated: "更新时间",
  "Uploaded drawings / photos / files": "已上传图纸 / 照片 / 文件",
  "Uploaded source file": "已上传源文件",
  Upholstery: "软包制作",
  "Usage / compliance": "使用场景 / 合规要求",
  "Usage pending": "使用场景待确认",
  Utilization: "空间利用率",
  "Valid until": "报价有效期",
  Vessel: "船名",
  "Visual quality inspection": "视觉质量检查",
  "Waiting for intake_files": "等待 intake_files 数据",
  "When a client submits an order, intake_jobs and intake_files records will appear here as one readable review packet.":
    "客户提交订单后，intake_jobs 与 intake_files 数据会在这里整合成可阅读的审核资料包。",
  ". Apply the latest migrations before testing.": "。请先执行最新数据库迁移再测试。",
  "/ unit": "/ 件",
  "accepted ·": "已验收 ·",
  bill_of_lading: "提单",
  commercial_invoice: "商业发票",
  customs_declaration: "报关单",
  "days · score": "天 · 评分",
  insurance: "保险单",
  ippc_certificate: "IPPC 证书",
  packing_list: "装箱单",
  quality_release: "质量放行",
  "Rank #": "排名 #",
  supplier_selection: "供应商选择",
  SUPPLIERS: "供应商",
  intake_technical_review: "订单技术审核",
  "Approved for RFQ preparation.": "已批准进入 RFQ 准备阶段。",
  OK: "完整",
  Need: "缺失",
  "UK Crib 5 required": "要求符合英国 Crib 5",
  unsigned: "未签署",
  "· impact": "· 金额影响"
};

const STATUS_ZH = {
  answered: "已回复",
  no_answer: "未回复",
  manual_review_required: "需要人工审核",
  analyzing: "正在复核",
  clarification_required: "仍需补充资料",
  ready_for_approval: "待审批",
  client_completion: "待客户补充",
  awaiting_client: "等待客户回复",
  accepted: "已验收",
  accepted_with_issues: "有条件验收",
  active: "启用",
  ai_checking: "检查中",
  approved: "已批准",
  archived: "已归档",
  blocked: "已阻塞",
  booking: "订舱中",
  clear: "无风险",
  completed: "已完成",
  customs: "清关中",
  delayed: "已延误",
  delivered: "已交付",
  departed: "已离港",
  draft: "草稿",
  failed: "未通过",
  gate: "合规闸口",
  high: "高",
  in_progress: "进行中",
  in_production: "生产中",
  in_transit: "运输中",
  human_gate: "人工审核",
  loaded: "已装船",
  low: "低",
  medium: "中",
  needs_action: "需要处理",
  needs_cho_review: "待 Cho 审核",
  "needs review": "待审核",
  not_selected: "未选中",
  not_started: "未开始",
  passed: "已通过",
  pending: "待处理",
  pending_review: "待审核",
  planned: "已规划",
  quoted: "已报价",
  ready: "已就绪",
  recalculated: "已重新计算",
  recommended: "推荐方案",
  rejected: "已拒绝",
  revision_requested: "需要客户补充资料",
  revision_required: "需要修改",
  reviewing: "审核中",
  rework_required: "需要返工",
  selected: "已选定",
  sent: "已发送",
  rfq_ready: "RFQ 已就绪",
  tracking: "跟踪中",
  watch: "需关注",
  generated: "已生成"
};

export function adminText(value, lang) {
  if (lang !== "Cn" || typeof value !== "string") return value;

  const text = value.trim();
  if (!text) return value;
  if (Object.hasOwn(ADMIN_ZH, text)) return ADMIN_ZH[text];
  if (Object.hasOwn(STATUS_ZH, text)) return STATUS_ZH[text];

  const normalizedStatus = text.toLowerCase().replaceAll(" ", "_");
  if (Object.hasOwn(STATUS_ZH, normalizedStatus)) return STATUS_ZH[normalizedStatus];

  let match = text.match(/^(\d+) active$/);
  if (match) return `${match[1]} 家启用`;
  match = text.match(/^(\d+) clarification(?:s|\(s\))?( remain)?$/);
  if (match) return `${match[2] ? "仍有 " : ""}${match[1]} 项待确认`;
  match = text.match(/^(\d+) clarification item\(s\) remain after re-analysis\.$/);
  if (match) return `复核后仍有 ${match[1]} 项待确认。`;
  match = text.match(
    /^(\d+) (clients?|orders?|attached references?|open project questions?|actions? needed|concept views? · not for manufacture)$/
  );
  if (match) {
    const [, n, unit] = match;
    if (unit.startsWith("client")) return `${n} 位客户`;
    if (unit.startsWith("order")) return `${n} 笔订单`;
    if (unit.startsWith("attached")) return `${n} 份参考附件`;
    if (unit.startsWith("open")) return `${n} 个项目问题待确认`;
    if (unit.startsWith("concept")) return `${n} 张概念参考图，仅供参考`;
    return `${n} 项待处理`;
  }
  match = text.match(/^(All|Ready|Need action)(?: ·)? (\d+)$/);
  if (match) return `${{ All: "全部", Ready: "已就绪", "Need action": "待处理" }[match[1]]} ${match[2]}`;
  match = text.match(/^Review (\d+) actions?$/);
  if (match) return `核对 ${match[1]} 项待办`;
  match = text.match(/^Furniture item (\d+)$/);
  if (match) return `家具单品 ${match[1]}`;
  match = text.match(
    /^(?:Approval is not ready\. Required before approval: |Required before approval: |Complete )(?:(\d+) client clarifications?)?(?: and )?(a generated BOM)?(?: first)?\.$/
  );
  if (match && (match[1] || match[2])) {
    const steps = [match[1] && `核对 ${match[1]} 项客户补件`, match[2] && "生成项目物料清单"].filter(Boolean);
    return `审批前请先${steps.join("并")}。`;
  }
  match = text.match(/^(\d+) clarification questions? sent to the client portal\.$/);
  if (match) return `已向客户门户发送 ${match[1]} 个补件问题。`;
  match = text.match(/^(\d+) quotes?$/);
  if (match) return `${match[1]} 份报价`;
  match = text.match(/^(\d+) risks?$/);
  if (match) return `${match[1]} 项风险`;
  match = text.match(/^(\d+) item rows?$/);
  if (match) return `${match[1]} 项明细`;
  match = text.match(/^(\d+) uploaded$/);
  if (match) return `已上传 ${match[1]} 个文件`;
  match = text.match(/^(\d+) missing$/);
  if (match) return `缺少 ${match[1]} 项`;
  match = text.match(/^(\d+) submissions?$/);
  if (match) return `${match[1]} 次提交`;
  match = text.match(/^(\d+) projects?(?: \/ (\d+) awaiting review)?$/);
  if (match) return `${match[1]} 个项目${match[2] ? ` / ${match[2]} 个待审核` : ""}`;
  match = text.match(/^(\d+) customers \/ (\d+) intake records$/);
  if (match) return `${match[1]} 个客户 / ${match[2]} 条订单接入记录`;
  match = text.match(/^Rank #(\d+)$/);
  if (match) return `排名 #${match[1]}`;
  match = text.match(/^(\d+) days · score (.+)$/);
  if (match) return `${match[1]} 天 · 评分 ${match[2]}`;
  match = text.match(/^(\d+) days$/);
  if (match) return `${match[1]} 天`;
  match = text.match(/^(.+) approved as selected supplier\.$/);
  if (match) return `已批准 ${match[1]} 为中选供应商。`;
  if (/ sourcing package$/i.test(text)) return text.replace(/ sourcing package$/i, " 询价包");

  return value;
}

const INTAKE_FIELDS_ZH = {
  name: "项目名称",
  client_name: "客户名称",
  destination: "交付地点",
  delivery_address: "收货地址",
  desired_delivery_date: "期望到货日期",
  delivery_window: "收货时间范围",
  target_budget: "目标预算",
  currency: "币种",
  item_type_cn: "中文品名",
  item_type_en: "英文品名",
  quantity: "数量",
  quantity_text: "数量说明",
  dimensions_text: "尺寸",
  tolerance: "公差",
  material_cn: "中文材质说明",
  material_en: "英文材质说明",
  fabric_code: "面料编号",
  finish: "饰面",
  finish_cn: "中文饰面说明",
  finish_en: "英文饰面说明",
  color: "颜色",
  color_cn: "中文颜色说明",
  color_en: "英文颜色说明",
  hardware: "五金",
  usage_location: "使用位置",
  fire_standard: "阻燃标准",
  original_unit_price: "原单价",
  unit_price: "单价",
  notes_cn: "中文备注",
  notes_en: "英文备注"
};

// Keep the stored question as the identity for answers and requests. Localize only its display.
export function intakeReviewText(value, lang, translations = []) {
  if (typeof value !== "string" || !value.trim()) return value;
  const text = value.trim();
  const pair = Array.isArray(translations) && translations.find((entry) => entry?.en === text || entry?.cn === text);
  if (lang !== "Cn") return pair?.en || value;
  const known = adminText(text, lang);
  if (known !== text) return known;
  const fieldChange = text.match(/^(Project|Item (\d+)):\s*(\w+) updated\.?$/i);
  if (fieldChange && Object.hasOwn(INTAKE_FIELDS_ZH, fieldChange[3])) {
    const scope = fieldChange[2] ? `单品 ${fieldChange[2]} ` : "项目";
    return `${scope}的${INTAKE_FIELDS_ZH[fieldChange[3]]}已更新。`;
  }
  const dateChange = text.match(/^Set desired delivery date to (\d{4}[-/]\d{1,2}[-/]\d{1,2}) per client answer\.?$/i);
  if (dateChange) return `已根据客户回复将期望到货日期设为 ${dateChange[1]}。`;
  if (pair?.cn) return pair.cn;
  const mismatch = text.match(
    /^(?:(.+?): )?(product|quantity|dimensions|material|optional): draft "(.*?)" differs from source "(.*?)" at source unit (\d+); internal review required\.$/
  );
  if (mismatch) {
    const [, ref, field, draft, source, page] = mismatch;
    const name = { product: "品名", quantity: "数量", dimensions: "尺寸", material: "材质", optional: "可选属性" }[
      field
    ];
    return `${ref ? ref + " · " : ""}${name}在草稿中为「${draft}」，原文件第 ${page} 页或单元记为「${source}」。`;
  }
  const itemQuestion = text.match(
    /^Please confirm the (finished dimensions|dimensions|quantity|material and construction specification|material) for (.+)\.$/
  );
  if (itemQuestion) {
    const field = {
      "finished dimensions": "成品尺寸",
      dimensions: "尺寸",
      quantity: "数量",
      "material and construction specification": "材质和结构规格",
      material: "材质"
    }[itemQuestion[1]];
    return `请确认「${adminText(itemQuestion[2], lang)}」的${field}。`;
  }
  return /[a-zA-Z]/.test(text) && !/\p{Script=Han}/u.test(text) ? `原文：${value}` : value;
}

const LOCALIZED_PROPS = [
  "title",
  "description",
  "status",
  "stage",
  "label",
  "placeholder",
  "aria-label",
  "alt",
  "data-label"
];

function localizeNode(node, lang) {
  if (typeof node === "string") return adminText(node, lang);
  if (Array.isArray(node)) return node.map((child) => localizeNode(child, lang));
  if (!React.isValidElement(node) || node.props.translate === "no") return node;

  const nextProps = {};
  LOCALIZED_PROPS.forEach((propName) => {
    if (typeof node.props[propName] === "string") nextProps[propName] = adminText(node.props[propName], lang);
  });

  if (node.type === "option" && node.props.value == null && typeof node.props.children === "string") {
    nextProps.value = node.props.children;
  }

  if (node.props.children !== undefined) {
    nextProps.children = React.Children.map(node.props.children, (child) => localizeNode(child, lang));
  }
  if (node.props.actions !== undefined) nextProps.actions = localizeNode(node.props.actions, lang);

  return React.cloneElement(node, nextProps);
}

export function AdminLocalized({ lang, children }) {
  return localizeNode(children, lang);
}

export function createAdminPortal(children, container, lang) {
  return createPortal(localizeNode(children, lang), container);
}
