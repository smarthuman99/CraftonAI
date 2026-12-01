const GENERIC_CLARIFICATION_MESSAGES = new Set(
  [
    "Please answer the missing specification questions before RFQ.",
    "Please provide the missing specification details.",
    "Requested client clarification before RFQ.",
    "Client submitted clarification answers.",
    "请补充缺少的规格资料。",
    "请在询价前回答缺失的规格问题。"
  ].map((message) => message.toLowerCase())
);

export const normalizeClarificationQuestions = (...sources) => {
  const questions = sources
    .flatMap((source) => (Array.isArray(source) ? source : [source]))
    .flatMap((entry) => {
      const value =
        entry && typeof entry === "object" ? entry.question || entry.text || entry.message || "" : String(entry || "");
      return value.split(/\r?\n+/);
    })
    .map((question) =>
      question
        .replace(/^\s*(?:[-*\u2022]|\d+[.)])\s*/, "")
        .replace(/\s+/g, " ")
        .trim()
    )
    .filter((question) => question && !GENERIC_CLARIFICATION_MESSAGES.has(question.toLowerCase()));

  return Array.from(new Set(questions));
};

const buildSpecificClarificationFallback = ({ job = {}, project = {}, result = {}, items = [] } = {}) => {
  if (
    !result.customer_delivery &&
    !project.desired_delivery_date &&
    !result.desired_delivery_date &&
    !project.delivery_window &&
    !result.delivery_window
  ) {
    return "Please confirm your target delivery date or required delivery window.";
  }

  if (!job.destination && !project.destination && !project.delivery_address && !result.delivery_address) {
    return "Please confirm the delivery destination and full receiving address.";
  }

  if (!job.quantity_text && !items.some((item) => Number(item.quantity || item.qty || 0) > 0)) {
    return "Please confirm the required quantity for each furniture item.";
  }

  if (
    items.some(
      (item) =>
        !item.dimensions_text &&
        !(typeof item.dimensions === "string" && item.dimensions.trim()) &&
        !(item.dimensions && typeof item.dimensions === "object" && Object.keys(item.dimensions).length)
    )
  ) {
    return "Please confirm the width, depth, and height required for each furniture item.";
  }

  if (items.some((item) => !item.material_en && !item.material_cn && !item.fabric_code)) {
    return "Please confirm the required material or fabric specification for each furniture item.";
  }

  return "Please confirm the outstanding specification requested by the Crafton project team.";
};

// Older orders did not store the sent item list. The client and server must reconstruct
// the same question order to keep their index-based answers attached to the correct text.
export function legacyClarificationQuestions(result, job) {
  const reviewStatus = job.review_status;
  const savedQuestions = normalizeClarificationQuestions(
    result.open_questions,
    result.questions,
    result.client_questions,
    result.clarification_questions
  );
  const reviewNoteQuestions =
    reviewStatus === "revision_requested" ? normalizeClarificationQuestions(job.review_notes) : [];
  const questions = Array.from(new Set([...reviewNoteQuestions, ...savedQuestions]));
  if (reviewStatus === "revision_requested" && questions.length === 0) {
    questions.push(
      buildSpecificClarificationFallback({
        job,
        project: result.project || {},
        result,
        items: Array.isArray(result.items) ? result.items : []
      })
    );
  }
  return questions;
}
