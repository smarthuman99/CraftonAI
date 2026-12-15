// UI copy is separate from order and company data. Only the UI language is persisted.
export const languageKey = "supplier-portal.language";
export const chineseLanguage = (language) => (/^zh-(CN|Hans|SG)/i.test(language) ? "zh-CN" : "zh-TW");

export function readLanguage(storage, fallback) {
  try {
    const saved = storage.getItem(languageKey);
    if (["en", "zh-CN", "zh-TW"].includes(saved)) return saved;
  } catch {
    /* Private browsing may block storage. */
  }
  return fallback;
}

// Simplified Chinese, Traditional Chinese, English.
export const messages = {
  portal: ["供应商工作台", "供應商工作台", "Supplier Portal"],
  intro: ["从询价到交付", "從詢價到交付", "From quote to delivery"],
  lead: [
    "在这里回复询价、安排生产，并向采购方上报进度。",
    "在這裡回覆詢價、安排生產，並向採購方回報進度。",
    "Send quotes, plan production and share progress with your buyer."
  ],
  quoteStep: ["报价", "報價", "Quote"],
  planStep: ["排期", "排程", "Schedule"],
  production: ["生产", "生產", "Production"],
  signIn: ["公司登录", "公司登入", "Company sign-in"],
  signInHelp: [
    "请使用采购方提供的公司全称和密码。",
    "請使用採購方提供的公司全名和密碼。",
    "Use the company name and password provided by your buyer."
  ],
  resetTitle: ["设置新密码", "設定新密碼", "Set a new password"],
  resetHelp: [
    "首次登录，请更换初始密码后继续。",
    "首次登入，請先更換初始密碼。",
    "Replace your temporary password before continuing."
  ],
  company: ["公司名称", "公司名稱", "Company name"],
  companyPlaceholder: ["输入公司全称", "輸入公司全名", "Enter your full company name"],
  password: ["登录密码", "登入密碼", "Password"],
  newPassword: ["新密码", "新密碼", "New password"],
  confirmPassword: ["确认新密码", "確認新密碼", "Confirm new password"],
  passHint: [
    "至少 12 位，含字母和数字",
    "至少 12 碼，含英文字母和數字",
    "At least 12 characters, including letters and numbers"
  ],
  passPlaceholder: ["输入密码", "輸入密碼", "Enter your password"],
  showPassword: ["显示密码", "顯示密碼", "Show password"],
  hidePassword: ["隐藏密码", "隱藏密碼", "Hide password"],
  wait: ["请稍候…", "請稍候…", "Please wait…"],
  savePassword: ["保存并进入工作台", "儲存並進入工作台", "Save and continue"],
  login: ["登录", "登入", "Sign in"],
  logout: ["退出", "登出", "Sign out"],
  help: ["无法登录？", "無法登入？", "Trouble signing in?"],
  helpText: [
    "请核对公司全称。忘记密码或账号未开通时，请联系采购方。",
    "請核對公司全名。若忘記密碼或尚未開通帳號，請聯絡採購方。",
    "Check your company name. Contact your buyer if you need a password reset or an account."
  ],
  orders: ["我的订单", "我的訂單", "My orders"],
  allOrders: ["全部订单", "全部訂單", "All orders"],
  search: ["搜索订单", "搜尋訂單", "Search orders"],
  searchHint: ["搜索编号或品名", "搜尋編號或品名", "Search by number or item"],
  all: ["全部", "全部", "All"],
  inquiries: ["询价", "詢價", "RFQs"],
  filters: ["筛选订单", "篩選訂單", "Filter orders"],
  noResults: ["暂无匹配的订单", "沒有符合的訂單", "No matching orders"],
  clear: ["清除筛选", "清除篩選", "Clear filters"],
  noOrders: ["暂无可处理的订单", "目前沒有待處理的訂單", "No orders yet"],
  noOrdersHelp: [
    "收到询价或确认订单后，任务会自动出现在这里。",
    "收到詢價或確認訂單後，任務會自動出現在這裡。",
    "New requests for quotes and confirmed orders will appear here."
  ],
  refresh: ["刷新", "重新整理", "Refresh"],
  refreshOrder: ["刷新订单", "重新整理訂單", "Refresh order"],
  retry: ["重新加载", "重新載入", "Try again"],
  loading: ["正在加载…", "正在載入…", "Loading…"],
  processing: ["正在处理，请稍候…", "正在處理，請稍候…", "Processing…"],
  close: ["关闭提示", "關閉提示", "Dismiss"],
  next: ["下一步", "下一步", "Next step"],
  due: ["截止", "截止", "Due"],
  deadline: ["报价截止", "報價截止", "Quote deadline"],
  currency: ["币种", "幣別", "Currency"],
  inProduction: ["生产跟进", "生產追蹤", "Production"],
  quoted: ["已报价", "已報價", "Quote sent"],
  closed: ["报价结束", "報價結束", "Closed"],
  waiting: ["待报价", "待報價", "To quote"],
  awarded: ["已中选", "已獲選", "Order confirmed"],
  leadTime: ["交期", "交期", "Lead time"],
  noDate: ["待定", "待定", "To be confirmed"],
  customOrder: ["定制订单", "訂製訂單", "Custom order"],
  itemsTitle: ["{name} 等 {count} 项", "{name} 等 {count} 項", "{name} + {more} more"],
  download: ["下载询价单", "下載詢價單", "Download RFQ"],
  goQuote: ["回传报价", "回傳報價", "Upload quote"],
  seeQuote: ["查看报价", "查看報價", "View quote"],
  details: ["订单明细", "訂單明細", "Order details"],
  altName: ["英文品名", "英文品名", "Chinese name"],
  material: ["材质", "材質", "Material"],
  finish: ["饰面", "飾面", "Finish"],
  hardware: ["五金", "五金", "Hardware"],
  fabric: ["面料", "布料", "Fabric"],
  tolerance: ["公差", "公差", "Tolerance"],
  requirements: ["要求", "要求", "Requirements"],
  notes: ["备注", "備註", "Notes"],
  terms: ["商务与交付要求", "商務與交付要求", "Commercial and delivery terms"],
  receipt: ["我的报价", "我的報價", "Your quote"],
  uploadQuote: ["回传报价表", "回傳報價表", "Upload your quote"],
  sent: ["已回传", "已回傳", "Submitted"],
  revision: [
    "截止前可以更新报价，采购方将以最新提交的报价为准。",
    "截止前可更新報價，採購方將以最後提交的報價為準。",
    "You can update your quote until the deadline. Your latest submission replaces the previous one."
  ],
  quoteHelp: [
    "请填写 Excel 黄色区域的单价、生产天数和商务条款，再上传原表。",
    "請在 Excel 黃色欄位填寫單價、生產天數和商務條款，再上傳原表。",
    "Fill in the yellow cells for unit prices, lead time and terms, then upload the original workbook."
  ],
  quotePicker: ["选择或拖入报价表", "選擇或拖入報價表", "Choose or drop your quote here"],
  workbook: ["Excel 工作簿 .xlsx", "Excel 活頁簿 .xlsx", "Excel workbook (.xlsx)"],
  limit: ["15 MB 以内", "上限 15 MB", "Up to 15 MB"],
  replaceFile: ["点击重新选择", "點選重新選擇", "Choose a different file"],
  replaceQuote: [
    "确认用本次报价替换上一份报价？",
    "確定要用本次報價取代上一份報價嗎？",
    "Replace your previous quote with this one?"
  ],
  quoteSent: [
    "报价已回传，采购方可直接查看。",
    "報價已回傳，採購方可以查看。",
    "Quote submitted. Your buyer can now view it."
  ],
  updateQuote: ["更新报价", "更新報價", "Update quote"],
  submitQuote: ["提交报价", "提交報價", "Submit quote"],
  closedHelp: [
    "报价已截止，暂时不能修改。",
    "報價已截止，目前無法修改。",
    "The deadline has passed. This quote is now closed."
  ],
  planLater: [
    "采购方下达工序后即可填写排期。现在可先核对明细和提交施工图。",
    "採購方下達工序後即可填寫排程。現在可以先核對明細並提交施工圖。",
    "Check the order details and submit shop drawings. You can schedule production once the buyer assigns the steps."
  ],
  schedule: ["工厂排期", "工廠排程", "Production schedule"],
  scheduleHelp: [
    "按工厂所在地时间填写。提交后，采购方会核对各道工序的交期。",
    "請依工廠當地時間填寫。提交後，採購方會核對各工序的交期。",
    "Use the factory’s local time. Your buyer will review the dates for each step."
  ],
  scheduleSent: ["已提交排期，请查看审核状态。", "已提交排程，請查看審核狀態。", "Schedule submitted for review."],
  start: ["开始时间", "開始時間", "Start time"],
  end: ["完成时间", "完成時間", "Finish time"],
  station: ["生产线 / 工位", "生產線 / 工位", "Production line or station"],
  stationHint: ["如 一车间 2 线", "例如 第一車間 2 線", "e.g. Workshop 1, line 2"],
  frequency: ["上报频率", "回報頻率", "Update frequency"],
  daily: ["每天", "每天", "Daily"],
  every_2_days: ["每两天", "每兩天", "Every two days"],
  twice_weekly: ["每周两次", "每週兩次", "Twice a week"],
  weekly: ["每周一次", "每週一次", "Weekly"],
  materialsReady: ["物料到齐时间", "物料到齊時間", "Materials ready by"],
  optionalNotes: ["备注（选填）", "備註（選填）", "Notes (optional)"],
  reason: ["调整原因", "調整原因", "Reason for changes"],
  revise: ["提交调整", "提交調整", "Submit changes"],
  submitPlan: ["提交排期", "提交排程", "Submit schedule"],
  revisePlan: ["修订排期", "修訂排程", "Revise schedule"],
  fillPlan: ["填写排期", "填寫排程", "Set schedule"],
  seePlan: ["查看排期", "查看排程", "View schedule"],
  checkDrawings: ["核对施工图", "核對施工圖", "Check drawings"],
  seeTasks: ["查看工序", "查看工序", "View progress"],
  drawings: ["施工图审核", "施工圖審核", "Shop drawings"],
  drawingsHelp: [
    "排期和全部施工图通过审核后，即可按工序上报照片。",
    "排程和全部施工圖通過審核後，即可依工序上傳照片。",
    "Upload progress photos once your schedule and all drawings are approved."
  ],
  drawingSent: ["施工图已提交，请等待审核。", "施工圖已提交，請等待審核。", "Drawing submitted for review."],
  progressSent: [
    "进度已上报，照片已交采购方复核。",
    "已回報進度，照片已交採購方複核。",
    "Progress updated. Your buyer can now review the photo."
  ],
  scheduleNeeded: ["待填写排期", "待填寫排程", "Not scheduled"],
  overdue: ["待补报", "待補報", "Update overdue"],
  nextUpdate: ["下次上报", "下次回報", "Next update"],
  drawingsPending: ["待图纸放行", "待圖紙核准", "Awaiting drawings"],
  planPending: ["待排期确认", "待排程確認", "Awaiting schedule"],
  collapse: ["收起", "收合", "Collapse"],
  uploadDrawing: ["上传图纸", "上傳圖紙", "Upload drawing"],
  report: ["上报进度", "回報進度", "Update progress"],
  stepProgress: ["工序进度", "工序進度", "Step progress"],
  progressPhoto: ["{date} 的进度照片", "{date} 的進度照片", "Progress photo from {date}"],
  percent: ["完成比例（%）", "完成比例（%）", "Completion (%)"],
  photoType: ["照片对应的要求", "照片對應的要求", "Photo requirement"],
  drawingPicker: ["选择施工图", "選擇施工圖", "Choose a shop drawing"],
  photoPicker: ["拍照或选择进度照片", "拍照或選擇進度照片", "Take or select a progress photo"],
  drawingTypes: ["PDF 或图片", "PDF 或圖片", "PDF or image"],
  photoTypes: ["JPG、PNG 或 WebP", "JPG、PNG 或 WebP", "JPG, PNG or WebP"],
  description: ["说明（选填）", "說明（選填）", "Comment (optional)"],
  submitDrawing: ["提交图纸", "提交圖紙", "Submit drawing"],
  submitProgress: ["提交进度", "提交進度", "Submit progress"],
  progress: ["生产进度", "生產進度", "Production progress"],
  inspected: ["道已验收", "道已驗收", "approved"],
  material_procurement: ["物料采购", "物料採購", "Material procurement"],
  frame_production: ["框架制作", "框架製作", "Frame production"],
  upholstery: ["软包制作", "軟包製作", "Upholstery"],
  finishing: ["表面处理", "表面處理", "Finishing"],
  assembly: ["组装", "組裝", "Assembly"],
  pre_shipment_qc: ["出货前质检", "出貨前品檢", "Pre-shipment inspection"],
  missing: ["待上传", "待上傳", "Upload needed"],
  pending_review: ["审核中", "審核中", "In review"],
  changes_required: ["需修改", "需修改", "Changes requested"],
  approved: ["已通过", "已通過", "Approved"],
  awaiting_framework: ["等待工序下达", "等待工序下達", "Awaiting instructions"],
  awaiting_supplier_plan: ["待排期", "待排程", "Schedule needed"],
  awaiting_cho_approval: ["待确认", "待確認", "In review"],
  revision_pending_cho: ["调整待确认", "調整待確認", "Changes in review"],
  ai_review: ["核对中", "核對中", "Checking"],
  failure: [
    "暂时无法处理，请稍后再试或联系采购方。",
    "暫時無法處理，請稍後再試或聯絡採購方。",
    "Please try again later or contact your buyer."
  ],
  offline: ["连接失败，请检查网络后重试。", "連線失敗，請檢查網路後重試。", "Check your connection and try again."],
  invalidPrice: ["请填写第 {n} 项的有效单价。", "請填寫第 {n} 項的有效單價。", "Enter a valid unit price for item {n}."]
};

// Keep the API's original validation text as an identifier so a visible
// error can also change languages without resubmitting the request.
const errors = [
  ["登录失败。", "登入失敗。", "Sign-in failed. Contact your buyer."],
  ["请从工作台提交。", "請從工作台提交。", "Open the supplier portal to submit your files."],
  ["订单编号无效。", "訂單編號無效。", "Invalid order number."],
  ["订单不存在。", "訂單不存在。", "Order not found."],
  ["当前操作不可用。", "目前無法操作。", "This action is unavailable."],
  ["无权操作此工序。", "無權操作此工序。", "You do not have access to this step."],
  ["无权操作该工序。", "無權操作該工序。", "You do not have access to this step."],
  ["照片不可用。", "照片無法存取。", "This photo is unavailable."],
  ["模板版本不符。", "範本版本不符。", "Download the current workbook and try again."],
  ["文件校验失败。", "檔案驗證失敗。", "Could not verify the file. Contact your buyer."],
  ["两次输入的密码不一致。", "兩次輸入的密碼不一致。", "The passwords do not match."],
  ["退出失败，请重试。", "登出失敗，請重試。", "Could not sign out. Please try again."],
  [
    "公司名称或密码不正确，请核对登录资料。",
    "公司名稱或密碼不正確，請核對登入資料。",
    "Check your company name and password and try again."
  ],
  ["账号已停用，请联系采购方。", "帳號已停用，請聯絡採購方。", "Your account is inactive. Contact your buyer."],
  ["请重新登录。", "請重新登入。", "Please sign in again."],
  ["当前密码不正确。", "目前的密碼不正確。", "Your current password is incorrect."],
  [
    "密码不符合要求，请使用至少 12 位的字母和数字组合。",
    "請使用至少 12 碼的英文字母和數字組合。",
    "Use at least 12 characters with letters and numbers."
  ],
  [
    "新密码须为 12 至 128 位，并包含字母与数字。",
    "新密碼須為 12 至 128 碼，並包含英文字母與數字。",
    "Use 12 to 128 characters, including letters and numbers."
  ],
  ["新密码应与初始密码不同。", "新密碼應與初始密碼不同。", "Choose a password different from your temporary one."],
  ["请先更换初始密码。", "請先更換初始密碼。", "Change your temporary password first."],
  ["尝试过于频繁，请稍后再试。", "嘗試次數過多，請稍後再試。", "Too many attempts. Please wait and try again."],
  [
    "上一次提交尚未完成，请稍后重试。",
    "上一筆資料仍在處理，請稍後重試。",
    "Your last submission is still processing. Please wait."
  ],
  ["资料已变动，请刷新后重试。", "資料已變動，請重新整理後再試。", "Details have changed. Refresh and try again."],
  ["文件过大，单份不能超过 15 MB。", "每個檔案不可超過 15 MB。", "Each file must be 15 MB or smaller."],
  ["请选择文件。", "請選擇檔案。", "Choose a file first."],
  ["订单不可用，请刷新列表。", "訂單無法存取，請重新整理清單。", "This order is unavailable. Refresh the list."],
  ["未开放下载。", "尚未開放下載。", "Download is unavailable."],
  ["报价已关闭。", "報價已關閉。", "This request for quotes is closed."],
  ["报价已更新，请刷新再核对。", "報價已更新，請重新整理後核對。", "The quote has changed. Refresh before submitting."],
  [
    "未能登记报价，请刷新订单核对报价状态。",
    "無法登記報價，請重新整理訂單並確認報價狀態。",
    "Could not record the quote. Refresh the order and check its status."
  ],
  [
    "询价文件已更新，请重新发布。",
    "詢價檔案已更新，請聯絡採購方重新發佈。",
    "The RFQ has changed. Ask your buyer to reissue it."
  ],
  [
    "请上传本订单下载的有效 .xlsx 原表，勿添加外部链接、宏或附件。",
    "請上傳從本訂單下載的 .xlsx 原表，勿加入外部連結、巨集或附件。",
    "Upload the original .xlsx for this order without external links, macros or attachments."
  ],
  [
    "报价表无法读取，请使用本页下载的原表。",
    "無法讀取報價表，請使用本頁下載的原表。",
    "Could not read this file. Use the workbook downloaded here."
  ],
  [
    "这份表格的供应商、订单或版本不符，请重新下载。",
    "表格的供應商、訂單或版本不符，請重新下載。",
    "The supplier, order or version does not match. Download the workbook again."
  ],
  ["报价币种需与询价单一致。", "報價幣別須與詢價單一致。", "Use the currency shown in the RFQ."],
  ["请保留表内的供应商名称。", "請保留表內的供應商名稱。", "Keep the original supplier name in the workbook."],
  [
    "请在 RFQ 页填写有效的生产天数。",
    "請在 RFQ 頁填寫有效的生產天數。",
    "Enter a valid lead time in days on the RFQ sheet."
  ],
  ["请填写有效的起订量。", "請填寫有效的最低訂購量。", "Enter a valid minimum order quantity."],
  ["请保留完整报价明细。", "請保留完整報價明細。", "Keep all line items in the workbook."],
  [
    "请保留原始品号、数量及顺序。",
    "請保留原始品號、數量及順序。",
    "Keep the original item numbers, quantities and order."
  ],
  ["请填写有效的逐项起订量。", "請逐項填寫有效的最低訂購量。", "Enter a valid minimum quantity for each item."],
  ["请检查逐项生产天数。", "請逐項檢查生產天數。", "Check the lead time for each item."],
  ["图纸 PDF 不完整。", "圖紙 PDF 不完整。", "The drawing PDF is incomplete."],
  [
    "请上传 PDF 或 JPG、PNG、WebP 图纸。",
    "請上傳 PDF 或 JPG、PNG、WebP 圖紙。",
    "Upload a PDF, JPG, PNG or WebP drawing."
  ],
  [
    "请上传有效的 JPG、PNG 或 WebP 照片。",
    "請上傳有效的 JPG、PNG 或 WebP 照片。",
    "Upload a valid JPG, PNG or WebP photo."
  ],
  ["请刷新并填写所有工序的排期。", "請重新整理並填寫所有工序的排程。", "Refresh and schedule every production step."],
  ["请填写调整排期的原因。", "請填寫調整排程的原因。", "Enter a reason for changing the schedule."],
  ["该图纸暂时无需提交。", "目前無須提交此圖紙。", "This drawing does not need to be submitted now."],
  ["请先完成排期与施工图审核。", "請先完成排程與施工圖審核。", "Wait for schedule and drawing approval first."],
  ["请填写 0 至 100 的进度。", "請填寫 0 至 100 的進度。", "Enter a percentage between 0 and 100."],
  ["请选择照片对应的上报要求。", "請選擇照片對應的回報要求。", "Select the requirement this photo covers."],
  ["完成时间应晚于开始时间。", "完成時間應晚於開始時間。", "Finish time must be after start time."],
  ["这张照片已提交。", "這張照片已提交。", "This photo has already been submitted."]
];

const evidenceLabels = [
  ["采购单或收料单", "採購單或收料單", "Purchase order or material receipt"],
  ["材料与颜色确认", "材料與顏色確認", "Material/color approval"],
  ["带日期的框架照片", "附日期的框架照片", "Dated frame photos"],
  ["关键尺寸测量", "關鍵尺寸測量", "Key dimension measurements"],
  ["海绵和面料标签", "泡棉與布料標籤", "Foam and fabric labels"],
  ["带日期的软包照片", "附日期的軟包照片", "Dated upholstery photos"],
  ["中性光下的颜色及饰面照片", "中性光下的顏色及飾面照片", "Colour/finish photo under neutral light"],
  ["表面缺陷检查", "表面瑕疵檢查", "Surface defect check"],
  ["组装照片", "組裝照片", "Assembly photos"],
  ["稳定性与五金检查表", "穩定性與五金檢查表", "Stability and hardware checklist"],
  ["产品四面照片", "產品四面照片", "Four-angle product photos"],
  ["尺寸报告", "尺寸報告", "Dimension report"],
  ["合规证明", "合規證明", "Compliance evidence"],
  ["木料全景", "木料全景", "Full view of the timber"],
  ["桌架组装全景", "桌架組裝全景", "Assembled table frame"],
  ["表面饰面细节", "表面飾面細節", "Close-up of the finish"],
  ["整批包装全景", "整批包裝全景", "All packaged items"]
];

export function createLocale(lang) {
  const en = lang === "en";
  const index = en ? 2 : lang === "zh-TW" ? 1 : 0;
  const format = en ? "en-GB" : lang;
  const t = (key, values = {}) =>
    Object.hasOwn(messages, key) ? messages[key][index].replace(/\{(\w+)\}/g, (_, k) => values[k] ?? "") : key;
  const field = (row, key) => row?.[key + (en ? "En" : "Cn")] || row?.[key] || row?.[key + (en ? "Cn" : "En")] || "";
  const status = (o) => t(o.production ? "inProduction" : o.closed ? "closed" : o.quote ? "quoted" : "waiting");
  const orderTitle = (o) => {
    const name = field(o.items[0], "name") || t("customOrder");
    const count = o.items.length;
    return count > 1 ? t("itemsTitle", { name, count, more: count - 1 }) : name;
  };
  const dates = ["full", "short", "long"].map(
    (style) =>
      new Intl.DateTimeFormat(format, {
        day: "2-digit",
        month: en ? "short" : "2-digit",
        ...(style === "short" ? {} : { year: "numeric" }),
        ...(style === "full" ? {} : { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      })
  );
  const date = (value, clock = false, year = false) =>
    value ? dates[clock ? (year ? 2 : 1) : 0].format(new Date(value)) : t("noDate");
  const amount = new Intl.NumberFormat(format, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const count = (n, unit) => {
    const units = { step: "道工序", item: index === 1 ? "項" : "项", day: "天", pc: "件" };
    return n + " " + (en ? unit + (Number(n) === 1 ? "" : "s") : units[unit]);
  };
  const error = (text) => {
    const match = /^请填写第 (\d+) 项的有效单价。$/.exec(text);
    if (match) return t("invalidPrice", { n: match[1] });
    if (text === "offline") return t(text);
    return errors.find(([id]) => id === text)?.[index] || t("failure");
  };
  return {
    t,
    en,
    date,
    field,
    status,
    orderTitle,
    count,
    error,
    evidence: (v) => evidenceLabels.find((row) => row.includes(v))?.[index] || v,
    money: (o) => o.currency + " " + amount.format(o.quote.amount)
  };
}
