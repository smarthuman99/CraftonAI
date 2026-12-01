import { questionOwner, screenClientQuestions } from "../shared/intakeQuestionCheck.mjs";
import { queueConceptRevision } from "../shared/clientProjectEditing.mjs";
import { captureRequirements, decideRequirement, pendingRequirements } from "../shared/intakeSpecialRequirements.mjs";
const list = (value) => (Array.isArray(value) ? value : []);
const textOf = (entry) => (typeof entry === "string" ? entry : entry?.question || entry?.text || entry?.message || "");
const normalized = (s) =>
  String(s || "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
const scopeOf = (row) =>
  row?.item_id || (row?.scope !== "project" && Number.isInteger(row?.item_index) ? "#" + row.item_index : "");
export const isClientFacingClarification = (question) => questionOwner(question) === "client";
export const questionKey = (row) => JSON.stringify([normalized(textOf(row)), scopeOf(row)]);
const sameAnswer = (a, b) =>
  (a.id && b.id ? a.id === b.id : questionKey(a) === questionKey(b)) && a.answer === b.answer;

export function buildOrderQuestions(job, candidates = [], projectJobs = []) {
  const result = job.result_json || {};
  const workflow = result.clarification_workflow || {};
  const request = result.clarification_request || {};
  const history = list(result.clarification_history);
  const requestId = workflow.request_id || request.id;
  const processing = workflow.status === "analyzing";
  const waiting =
    !processing &&
    (workflow.status === "awaiting_client" ||
      workflow.continue_client_clarification === true ||
      (job.review_status === "revision_requested" &&
        !["failed", "manual_review_required", "ready_for_approval"].includes(workflow.status)));
  const record = (requestId ? history.findLast((r) => r.request_id === requestId) : history.at(-1)) || {};
  const roundId = requestId || record.request_id || record.analyzed_at || "legacy";
  const approved = ["approved", "rfq_ready"].includes(job.review_status);
  const reviews = list(result.clarification_answer_reviews);
  const items = list(request.items).length ? request.items : list(request.questions);
  const requested =
    items.length || !waiting
      ? items
      : list(result.open_questions).length
        ? result.open_questions
        : list(result.questions);
  const saved = { ...result.client_answers, ...job.client_answers };
  const legacyQuestions = requested.length ? requested : list(result.questions);
  const replies = Array.isArray(record.answers)
    ? record.answers
    : !waiting && !processing
      ? legacyQuestions
          .map((q, i) => ({
            ...(typeof q === "object" ? q : {}),
            question: textOf(q),
            answer: saved[q?.id] || saved[i] || ""
          }))
          .filter((q) => q.answer)
      : [];

  const rows = new Map();
  const add = (input, state, extra = {}) => {
    const row = typeof input === "string" ? { question: input } : { ...input, question: textOf(input) };
    if (!row.question.trim()) return;
    const key = questionKey(row);
    rows.set(key, { ...rows.get(key), ...row, ...extra, key, state });
  };
  // Preserve scope when an old result also lists the same question as plain text.
  const known = [...list(result.clarification_open_items), ...list(record.questions), ...replies, ...requested].filter(
    (entry) => scopeOf(entry)
  );
  const addOpen = (entry) => {
    if (!isClientFacingClarification(entry)) return;
    if (scopeOf(entry)) return add(entry, "draft");
    const sameText = (row) => scopeOf(row) && normalized(textOf(row)) === normalized(textOf(entry));
    const stored = known.filter(sameText);
    const matches = stored.length ? stored : candidates.filter(sameText);
    if (matches.length) matches.forEach((row) => add(row, "draft"));
    else add(entry, "draft");
  };
  [
    ...list(result.clarification_open_items),
    ...list(result.open_questions),
    ...list(result.questions),
    ...(Array.isArray(result.open_questions) ? [] : list(record.remaining_questions))
  ].forEach(addOpen);
  const recordedKeys = new Set(rows.keys());
  candidates
    .filter((c) => !reviews.some((r) => r.decision === "confirmed" && questionKey(r) === questionKey(c)))
    .forEach(addOpen);
  if (!processing) {
    const roundReviews = reviews.filter((r) => r.round_id === roundId);
    for (const answer of replies) {
      if (!answer.answer) {
        if (!waiting && !rows.has(questionKey(answer))) add(answer, "draft");
        recordedKeys.add(questionKey(answer));
        continue;
      }
      const scopedMatches = [
        ...new Map(
          [...rows.values(), ...roundReviews.filter((r) => r.answer === answer.answer)]
            .filter((r) => scopeOf(r) && normalized(r.question) === normalized(answer.question))
            .map((r) => [questionKey(r), r])
        ).values()
      ];
      const matched =
        answer.scope !== "project" && !scopeOf(answer) && scopedMatches.length === 1
          ? {
              ...scopedMatches[0],
              ...answer,
              item_id: scopedMatches[0].item_id,
              item_index: scopedMatches[0].item_index
            }
          : answer;
      const verdict = roundReviews.findLast((r) => sameAnswer(r, matched));
      add(matched, verdict ? (verdict.decision === "follow_up" ? "draft" : "confirmed") : "answered");
    }
  }
  if (waiting || processing)
    requested.forEach((item) => add(item, processing ? "processing" : "waiting", { answer: undefined }));
  const previousAnswers = new Map();
  for (const round of history) {
    if (round === record) continue;
    for (const answer of list(round.answers))
      if (answer.answer) previousAnswers.set(questionKey(answer), answer.answer);
  }
  const internalRows = [
    ...new Set(
      [...list(result.questions), ...list(result.open_questions), ...candidates]
        .filter((q) => !isClientFacingClarification(q))
        .map(textOf)
    )
  ];
  const checked = screenClientQuestions(
    job,
    [...rows.values()].filter((r) => r.state === "draft").concat(internalRows),
    projectJobs
  );
  const entries = [...[...rows.values()].filter((r) => r.state !== "draft"), ...checked.eligible].map((r) => ({
    ...r,
    suggested: r.state === "draft" && !r.answer && !r.required && !recordedKeys.has(r.key),
    previousAnswer: previousAnswers.get(r.key)
  }));
  const sourceReview =
    checked.excluded.some((r) => r.reason === "internal") ||
    workflow.status === "manual_review_required" ||
    result.review_routing?.route === "internal_review" ||
    result.evidence_gate?.final?.status === "internal_review_required";
  const stage = approved
    ? "done"
    : processing
      ? "processing"
      : waiting
        ? "waiting"
        : entries.some((r) => r.state === "answered") || pendingRequirements(result).length > 0
          ? "review"
          : entries.some((r) => r.state === "draft" && !r.suggested)
            ? "ask"
            : sourceReview
              ? "internal"
              : "done";
  return {
    entries,
    excluded: checked.excluded,
    stage,
    approved,
    sourceReview,
    roundId,
    record,
    history,
    reviews,
    workflow,
    translations: [...list(record.text_translations), ...list(workflow.text_translations)],
    changes: list(workflow.change_summary ?? record.change_summary)
  };
}

export function reviewSpecialRequirement(job, action, reviewer, at) {
  if (["approved", "rfq_ready"].includes(job.review_status)) throw new Error("stale");
  const result = job.result_json || {};
  if (action.type === "flag_requirement") {
    const view = buildOrderQuestions(job);
    const source = view.entries.find(
      (r) => r.state === "answered" && r.key === action.row?.key && r.answer === action.row.answer
    );
    if (!source) throw new Error("stale");
    const id = source.id || source.key;
    return {
      result_json: {
        ...result,
        special_requirements: captureRequirements(
          result,
          view.roundId,
          [{ ...source, id }],
          [{ question_id: id, quote: source.answer }]
        )
      }
    };
  }
  return {
    result_json: decideRequirement(result, action.id, action.decision, action.note, action.target, reviewer, at)
  };
}

export function prepareQuestionRequest(
  job,
  candidates,
  selected,
  newRequest,
  { sourceChecked = false, projectJobs = [] } = {}
) {
  const view = buildOrderQuestions(job, candidates, projectJobs);
  if (view.approved || !["ask", "internal", "done"].includes(view.stage)) throw new Error("stale");
  const { eligible: items, excluded } = screenClientQuestions(job, selected, projectJobs);
  if (!items.length)
    throw new Error(excluded.some((r) => ["internal", "factory"].includes(r.reason)) ? "internal" : "empty");
  if (items.some((row) => row.needsSourceCheck) && !sourceChecked) throw new Error("source_check");
  const request = {
    ...newRequest,
    requires_admin_review: true,
    ...(sourceChecked ? { source_checked_at: newRequest.sent_at } : {}),
    scope: items.every((r) => scopeOf(r) && scopeOf(r) === scopeOf(items[0])) ? "item" : "project",
    questions: items.map((r) => textOf(r).trim()),
    items: items.map((r, i) => ({
      id: `${newRequest.id}-Q${String(i + 1).padStart(2, "0")}`,
      question: textOf(r).trim(),
      ...(r.follow_up_note?.trim() ? { follow_up_note: r.follow_up_note.trim() } : {}),
      scope: scopeOf(r) ? "item" : "project",
      item_id: r.item_id || "",
      item_index: r.item_index ?? null
    }))
  };
  const outstanding = [...view.entries.filter((r) => r.state === "draft" && !r.suggested), ...items];
  const internalNotes = [...list(job.result_json?.questions), ...list(job.result_json?.open_questions)]
    .filter((q) => !isClientFacingClarification(q))
    .map(textOf);
  const open = [...new Set([...outstanding.map(textOf), ...internalNotes])];
  return {
    status: "needs_review",
    step: "client_clarification_requested",
    review_status: "revision_requested",
    review_notes: request.questions[0],
    client_answers: {},
    result_json: {
      ...job.result_json,
      questions: open,
      open_questions: open,
      clarification_open_items: [
        ...new Map(
          outstanding.map((r) => [
            questionKey(r),
            {
              question: textOf(r),
              scope: scopeOf(r) ? "item" : "project",
              item_id: r.item_id || "",
              item_index: r.item_index ?? null
            }
          ])
        ).values()
      ],
      client_answers: {},
      clarification_request: request,
      clarification_workflow: {
        version: 2,
        status: "awaiting_client",
        request_id: request.id,
        sent_at: request.sent_at,
        sent_question_count: items.length,
        open_question_count: open.length,
        bom_draft_ready: false
      }
    }
  };
}

// A human verdict applies to this exact answer in this round. Source evidence and order approval keep their own gates.
export function reviewOrderAnswer(job, row, decision, reviewer, reviewedAt, candidates = []) {
  const view = buildOrderQuestions(job, candidates);
  const current = view.entries.find((item) => item.state === "answered" && sameAnswer(item, row));
  if (view.stage !== "review" || !current || !["confirmed", "follow_up"].includes(decision)) throw new Error("stale");
  const result = job.result_json;
  const remainingSameText = view.entries.some(
    (item) =>
      item.key !== current.key &&
      item.state !== "confirmed" &&
      normalized(item.question) === normalized(current.question)
  );
  const next = {
    ...result,
    clarification_answer_reviews: [
      ...view.reviews,
      {
        round_id: view.roundId,
        decision,
        id: current.id || "",
        question: current.question,
        scope: current.scope || "project",
        item_id: current.item_id || "",
        item_index: current.item_index ?? null,
        answer: current.answer,
        reviewed_by: reviewer,
        reviewed_at: reviewedAt
      }
    ]
  };
  if (!Array.isArray(view.record.answers))
    next.clarification_history = [
      ...view.history,
      {
        request_id: view.roundId,
        answers: view.entries
          .filter((r) => r.answer)
          .map(({ id, question, answer, scope, item_id, item_index }) => ({
            id,
            question,
            answer,
            scope,
            item_id,
            item_index
          }))
      }
    ];
  if (decision === "follow_up") {
    next.open_questions = [...new Set([...list(result.open_questions), current.question])];
    return { result_json: next };
  }
  // Older reply analyses updated the dimensions without queuing a drawing. Only recover
  // a sheet whose recorded source is the old value of this same item's audited change.
  const index = current.item_index;
  const item = result.items?.[index];
  if (Number.isInteger(index) && item?.id && item.id === current.item_id) {
    const drawing = item.technical_drawing;
    const delta = list(view.record.applied_patch?.items).findLast(
      (p) => p.item_index === index && p.patch?.dimensions_text
    )?.patch.dimensions_text;
    if (
      delta?.from &&
      delta.to === item.dimensions_text &&
      delta.from !== delta.to &&
      ["system_generated", "ai_concept"].includes(drawing?.status) &&
      drawing.dimension_annotations?.sourceText === delta.from
    ) {
      next.items = [...result.items];
      next.items[index] = queueConceptRevision(item, "dimensions_changed", reviewedAt);
    }
  }
  for (const field of [
    "questions",
    "open_questions",
    "client_questions",
    "clarification_questions",
    "clarification_open_items"
  ]) {
    if (Array.isArray(result[field]))
      next[field] = result[field].filter(
        (q) =>
          normalized(textOf(q)) !== normalized(current.question) ||
          (scopeOf(q) ? scopeOf(q) !== scopeOf(current) : remainingSameText)
      );
  }
  return { result_json: next };
}
