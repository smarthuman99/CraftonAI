const list = (v) => (Array.isArray(v) ? v : []);
const text = (v) => (typeof v === "string" ? v : v?.question || v?.text || "");
const normal = (v) =>
  String(v || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
const filled = (v) =>
  Boolean(normal(v)) &&
  !/^(?:unknown|tbd|tbc|to confirm|to be confirmed|pending|n a|not (?:specified|provided|stated)|待确认|待定|未知|未提供|未注明)$/i.test(
    normal(v)
  );

export function questionOwner(row) {
  const q = text(row);
  if (
    /internal review|manual (?:image |document )?(?:review|check)|(?:crafton|cho|admin(?:istrator)?) (?:must|should|needs? to) (?:review|check|verify)|confirm as formal drawing|system[- ]generated drawing|内部[复核审]|管理员.{0,5}(?:核对|复核)|待内部核对/i.test(
      q
    )
  )
    return "internal";
  if (
    /\blead[- ]time\b|(?:actual|confirmed|guaranteed|promised) (?:delivery|dispatch|ship(?:ping)?) date|production (?:schedule|completion date)|factory.{0,20}(?:schedule|dispatch|completion|tolerance|price)|manufacturing method|(?:实际|承诺|确认的?)(?:交期|交货期|出货日)|工厂.{0,8}(?:交期|排产|出货|报价)|生产周期|生产排期|出厂价/i.test(
      q
    )
  )
    return "factory";
  if (
    /\b(?:unit pric(?:e|ing)|supplier (?:price|quotation)|factory quote)\b/i.test(q) &&
    !/target (?:price|budget|unit price)|预算/i.test(q)
  )
    return "factory";
  if (
    /交[货貨]期|交期|貨期|货期|when can (?:the factory|you) (?:ship|deliver)|ex[- ]factory date/i.test(q) &&
    !/期望|希望|目标|目標|preferred|desired|target/i.test(q)
  )
    return "factory";
  return "client";
}

function topicOf(q) {
  if (/dimension unit|measurement unit|unit of measur|尺寸单位|计量单位/i.test(q)) return "units";
  if (/quantity total|total quantity|total row|total number of (?:pieces|units)|数量合计|总数量|数量总计/i.test(q))
    return "total";
  if (/revised dimensions|which (?:drawing|dimension|version)|新旧尺寸|尺寸版本/i.test(q)) return "revision";
  if (/(?:customer|client|company)(?: or company)? name|客户名称|公司名称/i.test(q)) return "company";
  if (/address|地址/i.test(q)) return "address";
  if (/destination|delivery location|交付地点|目的地/i.test(q)) return "destination";
  if (
    /delivery date|arrival date|on.site date|installation date|delivery window|delivery or installation|到[货貨](?:日期|时间|時間)|交付日期|交付时间|(?:期望|希望|目标)交[货貨]?(?:期|日期)|安装日期|安装时间/i.test(
      q
    )
  ) {
    if (/install|安装/i.test(q) && !/arriv|deliver|到货|交付/i.test(q)) return "install";
    return "arrival";
  }
  if (/overall height|total height|总高|整体高度/i.test(q)) return "height";
  if (/dimension|尺寸/i.test(q)) return "dimensions";
  if (/material|材质|材質/i.test(q)) return "material";
  if (/quantity|数量/i.test(q)) return "quantity";
  return "";
}

function orderWide(row, topic) {
  return (
    ["arrival", "install", "destination", "address", "total", "units", "company"].includes(topic) &&
    !row.item_id &&
    !Number.isInteger(row.item_index) &&
    !/\b(?:phase|building|floor|room|batch|zone|lot|warehouse|billing|invoice|pickup|collection|site [a-z0-9]\b)\b|分批|楼层|账单|仓库|收货人|联系人/i.test(
      text(row)
    )
  );
}

// Collapse paraphrases only for the same order-wide fact. Other questions keep their full wording and line identity.
function factKey(row) {
  const q = text(row),
    topic = topicOf(q);
  const scope = [row.item_id || "", Number.isInteger(row.item_index) ? row.item_index : ""].join("/");
  const qualified =
    /(?:phone|contact|postcode|postal|access|instructions|and (?:the )?(?:budget|quantity|date|material)|联系电话|邮编|以及|预算)/i.test(
      q
    ) ||
    (/address|地址/i.test(q) && /date|日期|时间/i.test(q)) ||
    (["arrival", "install", "address", "destination", "company"].includes(topic) &&
      /which (?:of|address|location|date)|choose between|instead of|rather than|revised|alternative|new address|changed|二选一|改到|改为|变更|哪一个|哪个|哪天/i.test(
        q
      ));
  if (
    !qualified &&
    scope !== "/" &&
    ["material", "quantity", "dimensions", "height"].includes(topic) &&
    /^(?:please )?(?:confirm|provide|what (?:is|are)) (?:the )?(?:finished |overall )?(?:material|quantity|dimensions|height)(?: for (?:this (?:item|piece)|it))?[?.! ]*$/i.test(
      q
    )
  )
    return scope + ":" + topic;
  return !qualified && orderWide(row, topic) ? topic : scope + ":" + normal(q);
}

function sourceTotalMatches(result) {
  const rows = list(result.source_manifest?.rows),
    totals = list(result.source_manifest?.totals);
  if (!rows.length || !totals.length || result.completeness_review?.status !== "passed") return false;
  const covered = new Set();
  for (const total of totals) {
    const group = rows.filter((r) => r.sheet === total.sheet && r.row >= total.start_row && r.row < total.row);
    if (
      !group.length ||
      !Number.isFinite(total.stated_quantity) ||
      group.some((r) => !Number.isFinite(r.quantity) || covered.has(r))
    )
      return false;
    if (group.reduce((sum, r) => sum + r.quantity, 0) !== total.stated_quantity) return false;
    group.forEach((r) => covered.add(r));
  }
  return covered.size === rows.length;
}

function itemIndex(row, result) {
  if (Number.isInteger(row.item_index)) return row.item_index;
  const key = normal(row.item_id);
  const matches = list(result.items)
    .map((item, index) => ({ item, index }))
    .filter(({ item }) =>
      [item.id, item.item_ref, item.sku].some(
        (ref) => ref && (key ? normal(ref) === key : (" " + normal(text(row)) + " ").includes(" " + normal(ref) + " "))
      )
    );
  return matches.length === 1 ? matches[0].index : -1;
}

function sourceStatus(row, result, job, topic) {
  const p = result.project || {},
    pref = result.customer_delivery;
  if (orderWide(row, topic) && factKey(row) === topic) {
    if (topic === "company" && filled(p.client_name) && !/portal intake client|customer pending/i.test(p.client_name))
      return "known";
    const either = /delivery or installation|arrival or installation|到货或安装/i.test(text(row));
    if (
      topic === "arrival" &&
      ((pref && (pref.kind !== "installation" || either)) ||
        filled(p.desired_delivery_date) ||
        filled(p.delivery_window))
    )
      return "known";
    if (topic === "install" && (pref?.kind === "installation" || pref?.kind === "undecided")) return "known";
    if (topic === "address" && (filled(p.delivery_address) || filled(result.delivery_address))) return "known";
    if (
      topic === "address" &&
      pref?.country &&
      pref?.city &&
      !/freight|shipping quote|finaliz|dispatch|logistics|运费|发运|安排物流/i.test(text(row))
    )
      return "later";
    if (
      topic === "destination" &&
      (pref || filled(p.destination) || filled(job.destination) || filled(p.delivery_address))
    )
      return "known";
    if (topic === "total") return sourceTotalMatches(result) ? "source" : "internal";
    if (topic === "units" && result.completeness_review?.status === "passed") {
      const dims = list(result.source_manifest?.rows).map((r) => list(r.cells).find((c) => c.role === "dimensions"));
      const units = dims.map(
        (c) =>
          normal((c?.header || "") + " " + (c?.value || "")).match(
            /(?<![a-z])(?:mm|cm|inch(?:es)?)(?![a-z])|毫米|厘米|英寸/g
          ) || []
      );
      if (units.length && units.every((row) => row.length) && new Set(units.flat()).size === 1) return "source";
    }
  }
  const field = topic === "height" ? "dimensions" : topic;
  if (!["dimensions", "quantity", "material"].includes(field)) return "";
  const index = itemIndex(row, result);
  if (index < 0) return "";
  const item = result.items?.[index];
  if (!item) return "";
  const gaps = list(result.review_routing?.confirmed_source_gaps).filter(
    (g) =>
      g.item_index === index &&
      (!g.item_ref || !item.item_ref || item.item_ref === g.item_ref) &&
      g.field === field &&
      g.full_source_checked
  );
  if (gaps.some((g) => (topic === "height" ? /height|高度/i.test(g.explanation || "") : field === topic))) return "gap";
  const gate = list(result.evidence_gate?.final?.items).find(
    (r) => r.item_index === index && (!r.item_ref || !item.item_ref || r.item_ref === item.item_ref)
  );
  // A verified general material/dimension does not answer a question about a finish, component, measurement detail or alternative.
  const q = text(row);
  const generic =
    /^(?:(?:please )?(?:confirm|provide)|what (?:is|are)) (?:the )?(?:finished )?(?:dimensions|material|quantity)\b|^(?:请确认|请提供)(?:此款|这款|该项)?(?:家具)?(?:尺寸|材质|数量)/i.test(
      q
    ) &&
    !/including|whether|\bor\b| and |revision|colou?r|height|unit|\bfinish\b|pattern|frame|top|seat|width|depth|厚度|颜色|版本|表面|是否|或|扶手/i.test(
      q
    );
  if (generic) {
    const sourceRow = list(result.source_manifest?.rows).find((r) => item.source_row_id && r.id === item.source_row_id);
    const value = list(sourceRow?.cells).find((c) => c.role === field)?.value;
    const native =
      result.completeness_review?.status === "passed" &&
      filled(value) &&
      (field === "dimensions"
        ? /\d+\s*[x×]\s*\d+\s*[x×]\s*\d+/i.test(value)
        : field === "quantity"
          ? Number(value) > 0 && Number(value) === Number(item.quantity)
          : true);
    const supported = list(gate?.fields).some((f) => f.field === field && f.status === "supported");
    const conflict =
      list(item.review_conflicts).length ||
      list(item.variant_options).length > 1 ||
      list(result.evidence_gate?.final?.unresolved_risks).some((r) => r.item_index === index && r.field === field);
    if (!conflict && (native || supported)) return "source";
  }
  return "";
}

export function screenClientQuestions(job, rows, projectJobs = []) {
  const result = job.result_json || {};
  const peers = projectJobs.filter(
    (j) => j.id !== job.id && j.review_status !== "rejected" && job.project_id && j.project_id === job.project_id
  );
  const results = [job, ...peers];
  const decisions = new Map();
  const answers = new Set();
  const awaiting = new Set();
  for (const entry of results) {
    const r = entry.result_json || {};
    const relevant = (row) =>
      entry === job || ["arrival", "install", "address", "destination", "company"].includes(factKey(row));
    for (const round of list(r.clarification_history))
      for (const answer of list(round.answers))
        if (String(answer.answer || "").trim() && relevant(answer)) answers.add(factKey(answer));
    const req = r.clarification_request || {};
    const prompts = list(req.items).length ? req.items : list(req.questions).length ? req.questions : r.questions;
    const saved = { ...r.client_answers, ...entry.client_answers };
    for (const [i, original] of list(prompts).entries()) {
      const row = typeof original === "string" ? { question: original } : original;
      if (!row) continue;
      if (String(saved[row.id] || saved[i] || "").trim() && relevant(row)) answers.add(factKey(row));
      else if (entry !== job && relevant(row) && req.status === "sent" && entry.review_status === "revision_requested")
        awaiting.add(factKey(row));
    }
    for (const review of list(r.clarification_answer_reviews))
      if (relevant(review)) decisions.set(factKey(review), review.decision);
  }
  const eligible = [],
    excluded = [],
    seen = new Set();
  for (const original of rows) {
    const row = typeof original === "string" ? { question: original } : original;
    if (!text(row).trim()) continue;
    const topic = topicOf(text(row)),
      key = factKey(row),
      verdict = decisions.get(key);
    let reason = questionOwner(row);
    if (list(result.crafton_tasks).some((r) => normal(text(r)) === normal(text(row)))) reason = "factory";
    if (reason === "client") {
      const own = sourceStatus(row, result, job, topic);
      const siblingKnown =
        orderWide(row, topic) && peers.some((j) => sourceStatus(row, j.result_json || {}, j, topic) === "known");
      if (seen.has(key)) reason = "duplicate";
      else if (verdict === "confirmed" || (answers.has(key) && verdict !== "follow_up")) reason = "answered";
      else if (awaiting.has(key)) reason = "waiting";
      else if (own === "internal" || own === "source" || own === "later") reason = own;
      else if (verdict !== "follow_up" && (own === "known" || siblingKnown)) reason = "known";
      else {
        seen.add(key);
        eligible.push({
          ...row,
          needsSourceCheck:
            verdict !== "follow_up" &&
            own !== "gap" &&
            Boolean(
              job.intake_file_id ||
              result.source_manifest ||
              result.evidence_gate ||
              result.review_routing ||
              result.customer_delivery
            )
        });
        continue;
      }
    }
    excluded.push({ ...row, reason });
  }
  return { eligible, excluded };
}
