const list = (value) => (Array.isArray(value) ? value : []);
const normalized = (value) =>
  String(value || "")
    .trim()
    .replace(/\s+/g, " ");

export function pendingRequirements(result) {
  return list(result?.special_requirements).filter((r) => r.status === "pending");
}

// A suggestion must cite words from a real answer. Its scope comes from the
// sent question, never from an item number invented by the model.
export function captureRequirements(result, roundId, answers, suggestions) {
  const rows = [...list(result.special_requirements)];
  for (const suggestion of list(suggestions)) {
    const source = answers.find((a) => a.id && a.id === suggestion?.question_id);
    if (!source || !normalized(source.answer)) continue;
    const cited = normalized(suggestion?.quote);
    const answer = normalized(source.answer);
    const quote = cited && answer.includes(cited) ? cited : answer;
    const id = JSON.stringify([roundId, source.id, quote]);
    if (rows.some((r) => r.id === id)) continue;
    rows.push({
      id,
      round_id: roundId,
      question_id: source.id,
      question: source.question,
      answer: source.answer,
      quote,
      item_id: source.item_id || "",
      item_index: source.item_index ?? null,
      status: "pending"
    });
  }
  return rows;
}

export function decideRequirement(result, id, decision, note, target, reviewer, at) {
  const records = list(result.special_requirements);
  const row = records.find((r) => r.id === id);
  if (row?.status !== "pending" || !["production", "internal"].includes(decision)) throw new Error("stale");
  const instruction = String(note || "").trim();
  if (!instruction || instruction.length > 2000) throw new Error("instruction");
  const item = decision === "production" && target !== "project" ? result.items?.[target] : null;
  if (decision === "production" && target !== "project" && (!Number.isInteger(target) || !item))
    throw new Error("scope");
  const label =
    item &&
    [
      item.source_item_code || item.item_ref || item.sku || item.id,
      item.item_type_cn || item.item_type_en || item.typeCn || item.typeEn
    ]
      .filter(Boolean)
      .join(" · ");
  if (item && !label) throw new Error("scope");
  return {
    ...result,
    special_requirements: records.map((r) =>
      r.id !== id
        ? r
        : {
            ...r,
            status: decision,
            instruction,
            target_label: label || "",
            reviewed_by: reviewer,
            reviewed_at: at
          }
    )
  };
}

// The factory gets only the instruction signed off by staff, never the internal
// decision trail, customer conversation or an unreviewed model suggestion.
export function factoryInstructions(jobs) {
  return jobs.flatMap((job) =>
    list(job.result_json?.special_requirements)
      .filter((r) => r.status === "production" && r.instruction?.trim())
      .map((r) => ({ target: r.target_label || "", instruction: r.instruction }))
  );
}
