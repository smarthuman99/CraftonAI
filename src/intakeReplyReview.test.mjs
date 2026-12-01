import test from "node:test";
import assert from "node:assert/strict";
import { buildOrderQuestions, reviewOrderAnswer, prepareQuestionRequest } from "./intakeReplyReview.mjs";
import {
  applyClarificationAnalysis,
  normalizeClarificationRequest
} from "../server/lib/intakeClarificationReanalysis.mjs";
const request = { id: "round-2", sent_at: "2026-11-30", version: 2, status: "sent" };
const chair = { question: "Confirm finish", scope: "item", item_id: "DH-08", item_index: 0 };
const table = { ...chair, item_id: "DH-05", item_index: 1 };
const reply = { ...chair, id: "q1", answer: "Oak" };
const replied = () => ({
  id: "job",
  review_status: "pending",
  result_json: {
    open_questions: [chair.question],
    items: [{ id: "DH-08" }],
    evidence_gate: { final: { status: "internal_review_required" } },
    clarification_workflow: { status: "manual_review_required", request_id: "first" },
    clarification_history: [
      { request_id: "first", answers: [reply], resolved_question_ids: ["q1"], remaining_questions: [chair.question] },
      { request_id: "different", answers: [{ id: "q1", question: "Wrong", answer: "Do not use" }] }
    ]
  }
});
test("confirming a pre-upgrade correction requeues only a sheet that demonstrably uses the old dimensions", () => {
  const job = replied();
  const old = "1300 x 650 x",
    revised = "W 2480 D 855 H 1150 mm";
  const item = job.result_json.items[0];
  Object.assign(item, {
    dimensions_text: revised,
    technical_drawing: {
      status: "ai_concept",
      drawing_storage_path: "old.png",
      dimension_annotations: { sourceText: old }
    }
  });
  job.result_json.clarification_history[0].applied_patch = {
    items: [{ item_index: 0, patch: { dimensions_text: { from: old, to: revised } } }]
  };
  const confirm = () =>
    reviewOrderAnswer(job, reply, "confirmed", "staff", "now").result_json.items[0].technical_drawing;
  assert.equal(confirm().status, "queued");
  item.technical_drawing.dimension_annotations.sourceText = revised;
  assert.equal(confirm().status, "ai_concept");
});
test("the same current question keeps its raw answer, scope and review decision in one row", () => {
  const job = replied(),
    view = buildOrderQuestions(job, [chair]);
  assert.equal(view.entries.length, 1);
  assert.equal(view.stage, "review");
  assert.equal(view.entries[0].answer, "Oak");
  const patch = reviewOrderAnswer(job, view.entries[0], "confirmed", "manager", "now", [chair]);
  const saved = { ...job, ...patch };
  const after = buildOrderQuestions(saved, [chair]);
  assert.equal(after.entries.length, 1);
  assert.equal(after.entries[0].state, "confirmed");
  assert.equal(after.stage, "internal");
  assert.deepEqual(saved.result_json.open_questions, []);
  assert.deepEqual(saved.result_json.items, job.result_json.items);
  assert.equal(saved.review_status, "pending");
  assert.throws(() => reviewOrderAnswer(saved, reply, "confirmed", "manager", "later"), /stale/);
});
test("follow-up stays unsent until selected, then only that scope is sent and the earlier answers remain", () => {
  const job = replied();
  const follow = { ...job, ...reviewOrderAnswer(job, reply, "follow_up", "staff", "now") };
  const view = buildOrderQuestions(follow, [chair, table]);
  assert.equal(view.stage, "ask");
  const sent = { ...follow, ...prepareQuestionRequest(follow, [chair, table], [chair], request) };
  const pending = buildOrderQuestions(sent, [chair, table]);
  assert.equal(pending.stage, "waiting");
  assert.equal(pending.entries.filter((r) => r.state === "waiting").length, 1);
  assert.equal(pending.entries.find((r) => r.state === "waiting").item_id, "DH-08");
  assert.equal(pending.entries.find((r) => r.state === "draft").item_id, "DH-05");
  assert.equal(pending.entries.find((r) => r.state === "waiting").answer, undefined);
  assert.deepEqual(sent.result_json.clarification_history, job.result_json.clarification_history);
  assert.throws(() => prepareQuestionRequest(sent, [], [chair], request), /stale/);
});
test("legacy answers survive review, unrelated history cannot answer a new round, processing and approved orders are read-only", () => {
  const old = { id: "j", client_answers: { 0: "2026-12-31" }, result_json: { questions: ["Requested arrival date?"] } };
  const v = buildOrderQuestions(old);
  assert.equal(v.stage, "review");
  const saved = { ...old, ...reviewOrderAnswer(old, v.entries[0], "confirmed", "staff", "now") };
  assert.equal(buildOrderQuestions(saved).entries[0].state, "confirmed");
  const other = replied();
  other.result_json.clarification_workflow = { status: "analyzing", request_id: "new" };
  assert.equal(buildOrderQuestions(other).stage, "processing");
  assert(!buildOrderQuestions(other).entries.some((r) => r.answer));
  other.review_status = "approved";
  assert.equal(buildOrderQuestions(other).stage, "done");
  assert.throws(() => reviewOrderAnswer(other, reply, "confirmed", "staff", "now"), /stale/);
});
test("a newly written question can start the first round without altering source items", () => {
  const job = { result_json: { items: [{ id: "DH-01" }] } };
  const patch = prepareQuestionRequest(job, [], [{ question: "Which finish?", scope: "project" }], request);
  assert.equal(patch.result_json.clarification_request.items[0].question, "Which finish?");
  assert.strictEqual(patch.result_json.items, job.result_json.items);
});

test("a legacy unscoped reply retains the reviewed item after the active question is closed", () => {
  const job = {
    result_json: {
      questions: [chair.question],
      clarification_history: [{ request_id: "old", answers: [{ question: chair.question, answer: "Oak" }] }]
    }
  };
  const row = buildOrderQuestions(job, [chair]).entries.find((r) => r.state === "answered");
  const saved = { ...job, ...reviewOrderAnswer(job, row, "confirmed", "admin", "now", [chair]) };
  assert.equal(buildOrderQuestions(saved).entries.find((r) => r.item_id === chair.item_id).state, "confirmed");
});

test("selecting a suggestion never sends or saves unrelated suggestions and retains internal notes", () => {
  const internal = "Manual image review required.";
  const job = { result_json: { questions: [internal, "Delivery address?"] } };
  const view = buildOrderQuestions(job, [chair, table]);
  assert.equal(view.entries.filter((r) => r.suggested).length, 2);
  assert.equal(
    view.entries.some((r) => r.question === internal),
    false
  );
  const sent = prepareQuestionRequest(job, [chair, table], [chair], request);
  assert.deepEqual(sent.result_json.open_questions.sort(), [chair.question, internal, "Delivery address?"].sort());
  assert.equal(
    sent.result_json.clarification_open_items.some((r) => r.item_id === table.item_id),
    false
  );
  assert.deepEqual(sent.result_json.clarification_request.questions, [chair.question]);
  assert.throws(() => prepareQuestionRequest(job, [], [{ question: internal }], request), /internal/);
});

test("a client reply to an admin request returns to the same question before another round can be sent", () => {
  const base = {
    id: "job",
    result_json: {
      items: [{ id: chair.item_id }, { id: table.item_id }],
      clarification_open_items: [chair, table],
      questions: [chair.question]
    }
  };
  const first = prepareQuestionRequest(base, [], [chair], { ...request, id: "first" });
  function submit(sentJob, answer, resolved) {
    const current = normalizeClarificationRequest(sentJob.result_json, base);
    const applied = applyClarificationAnalysis({
      result: sentJob.result_json,
      request: current,
      answeredQuestions: current.items.map((q) => ({ ...q, answer })),
      modelResult: {
        resolved_question_ids: resolved ? current.items.map((q) => q.id) : [],
        remaining_questions: resolved ? [] : [chair.question]
      }
    });
    assert.equal(applied.workflow.continue_client_clarification, false);
    return { ...base, review_status: "pending", result_json: applied.result };
  }
  const answered = submit(first, "Wood", false);
  const row = buildOrderQuestions(answered).entries.find((r) => r.state === "answered");
  assert.deepEqual([row.item_id, row.answer], [chair.item_id, "Wood"]);
  const follow = { ...answered, ...reviewOrderAnswer(answered, row, "follow_up", "admin", "now") };
  const note = "Which wood species?";
  const sent = prepareQuestionRequest(follow, [], [{ ...row, follow_up_note: note }], request);
  const second = submit(sent, "Natural oak", true);
  const latest = buildOrderQuestions(second);
  const newAnswer = latest.entries.find((r) => r.state === "answered");
  assert.deepEqual(
    [newAnswer.previousAnswer, newAnswer.follow_up_note, newAnswer.answer],
    ["Wood", note, "Natural oak"]
  );
  const closed = { ...second, ...reviewOrderAnswer(second, newAnswer, "confirmed", "admin", "later") };
  assert.equal(buildOrderQuestions(closed).entries.find((r) => r.item_id === table.item_id).state, "draft");
  assert.equal(buildOrderQuestions(closed).entries.find((r) => r.item_id === chair.item_id).state, "confirmed");
});
