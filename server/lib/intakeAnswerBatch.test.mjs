import test from "node:test";
import assert from "node:assert/strict";
import { reanalyzeIntakeClarifications, normalizeClarificationRequest } from "./intakeClarificationReanalysis.mjs";
import { prepareQuestionRequest, buildOrderQuestions } from "../../src/intakeReplyReview.mjs";
import { answerBatchKey, collectBatchAnswers } from "../../src/intakeAnswerBatch.mjs";

const rows = [
  { question: "Confirm finish", scope: "item", item_id: "DH-08", item_index: 0 },
  { question: "Confirm finish", scope: "item", item_id: "DH-06A", item_index: 1 },
  { question: "Who will sign off the samples?", scope: "project" },
  { question: "Which room should we prioritize?", scope: "project" }
];

function setup(questions = rows) {
  const base = {
    id: "job",
    user_id: "client",
    updated_at: "initial",
    result_json: {
      items: [{ id: "DH-08" }, { id: "DH-06A" }],
      clarification_open_items: questions
    }
  };
  let job = {
    ...base,
    ...prepareQuestionRequest(base, questions, questions, { id: "round", status: "sent" }, { sourceChecked: true })
  };
  const events = [];
  const supabase = {
    from(table) {
      if (table === "workflow_events")
        return {
          insert(event) {
            events.push(event);
          }
        };
      let patch;
      const filters = {};
      return {
        select() {
          return this;
        },
        eq(key, value) {
          filters[key] = value;
          return this;
        },
        update(value) {
          patch = value;
          return this;
        },
        maybeSingle() {
          if (!Object.entries(filters).every(([key, value]) => job[key] === value)) return { data: null };
          if (patch) job = { ...job, ...patch };
          return { data: structuredClone(job) };
        }
      };
    }
  };
  const submit = (
    answers,
    requestId = "round",
    modelRunner = async ({ request }) => ({
      resolved_question_ids: request.items.map((q) => q.id)
    })
  ) =>
    reanalyzeIntakeClarifications({ supabase, user: { id: "client" }, jobId: job.id, answers, requestId, modelRunner });
  return { submit, events, read: () => job };
}

test("four sent questions arrive for review together, with no write or notification after a partial submission", async () => {
  const db = setup();
  const before = db.read();
  const request = before.result_json.clarification_request;
  const client = { id: before.id, clarificationRequest: request, activeQuestions: request.questions };
  assert.equal(request.items.length, 4);
  assert.notEqual(
    answerBatchKey(client),
    answerBatchKey({ ...client, clarificationRequest: { ...request, id: "another" } })
  );
  const partial = collectBatchAnswers(client, { 0: "Oak", 1: "   ", extra: "other file" });
  assert.equal(partial.complete, false);
  assert.equal(partial.count, 1);
  await assert.rejects(db.submit(partial.answers), { statusCode: 400 });
  assert.equal(db.read(), before);
  assert.equal(db.events.length, 0);
  assert.equal(buildOrderQuestions(db.read()).entries.filter((r) => r.state === "waiting").length, 4);
  const all = collectBatchAnswers(client, { 0: "Oak", 1: "Walnut", 2: "Designer", 3: "Lobby" });
  assert.equal(all.complete, true);
  await assert.rejects(db.submit(all.answers, "stale"), { statusCode: 409 });
  assert.equal(db.read(), before);
  await db.submit(all.answers);
  const result = buildOrderQuestions(db.read());
  assert.equal(result.stage, "review");
  const reviewed = result.entries.filter((q) => q.state === "answered");
  assert.deepEqual(
    reviewed.map((q) => [q.item_id, q.answer]),
    [
      ["DH-08", "Oak"],
      ["DH-06A", "Walnut"],
      ["", "Designer"],
      ["", "Lobby"]
    ]
  );
  assert.equal(result.entries.filter((q) => q.state === "draft" && request.questions.includes(q.question)).length, 0);
  await assert.rejects(db.submit(all.answers), { statusCode: 409 });
  assert.equal(db.events.length, 1);
});

test("model failure still hands all four submitted answers to staff in one round", async () => {
  const db = setup();
  await db.submit({ 0: "A", 1: "B", 2: "C", 3: "D" }, "round", async () => {
    throw new Error("Unavailable");
  });
  assert.equal(buildOrderQuestions(db.read()).entries.filter((r) => r.state === "answered").length, 4);
  assert.equal(db.events.length, 1);
  assert.equal(db.read().step, "ai_reanalysis_failed");
  assert.equal(db.events[0].event_type, "intake_ai_reanalysis_failed");
  assert.match(db.events[0].message_cn, /重新分析失败/);
});

test("a successful address reply with unresolved source evidence is recorded as manual review", async () => {
  const db = setup([...rows.slice(0, 3), { question: "Confirm the project delivery destination.", scope: "project" }]);
  db.read().result_json.evidence_gate = { final: { status: "internal_review_required" } };
  const response = await db.submit(
    { 0: "Oak", 1: "Walnut", 2: "Designer", 3: "London Waterloo station" },
    "round",
    async ({ request }) => ({
      project_patch: { delivery_address: "London Waterloo station" },
      resolved_question_ids: request.items.map((q) => q.id)
    })
  );
  assert.equal(response.job.result_json.project.delivery_address, "London Waterloo station");
  assert.equal(response.reanalysis.bom_draft_ready, false);
  assert.equal(response.job.review_status, "pending");
  assert.equal(response.job.step, "ai_reanalysis_manual_review_required");
  assert.match(response.job.review_notes, /Source documents require internal review/);
  assert.equal(db.events[0].event_type, "intake_ai_reanalysis_manual_review_required");
  assert.equal(db.events[0].payload.status, "manual_review_required");
  assert.match(db.events[0].message_cn, /原件资料待内部核对/);
});

test("legacy text-only requests do not require extra unsent order questions", () => {
  const result = { clarification_request: { id: "old", questions: ["Sent?"] }, questions: ["Sent?", "Not sent?"] };
  assert.deepEqual(
    normalizeClarificationRequest(result).items.map((q) => q.question),
    ["Sent?"]
  );
});

test("an older order without a structured packet keeps the same indices as the client form", () => {
  const result = { open_questions: ["Confirm finish"], questions: ["Confirm finish", "Confirm fabric"] };
  const job = { review_status: "revision_requested", review_notes: "1. Confirm room" };
  assert.deepEqual(
    normalizeClarificationRequest(result, job).items.map((row) => row.question),
    ["Confirm room", "Confirm finish", "Confirm fabric"]
  );
});
