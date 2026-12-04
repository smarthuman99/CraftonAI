import test from "node:test";
import assert from "node:assert/strict";
import {
  applyCustomerDelivery,
  readCustomerDelivery,
  intakeDestination,
  projectDisplayDestination
} from "../../shared/intakeDelivery.mjs";
import { screenClientQuestions } from "../../shared/intakeQuestionCheck.mjs";
import { prepareInitialClientCompletion } from "./intakeClientCompletion.mjs";
import { buildOrderQuestions, prepareQuestionRequest } from "../../src/intakeReplyReview.mjs";

const place = { city: "Taipei", country: "Taiwan" };
const input = { ...place, kind: "arrival", start: "2027-03-12" };
test("the intake workspace uses the recorded address when a destination is missing, including on multi-file orders", () => {
  const result = { project: { destination: "To confirm", delivery_address: "London Waterloo station" } };
  const job = { destination: "待確認", result_json: result };
  assert.equal(intakeDestination(job), "London Waterloo station");
  assert.equal(intakeDestination({ ...job, destination: "London, UK" }), "London, UK");
  assert.equal(intakeDestination(job, { ...result, customer_delivery: place }), "Taipei, Taiwan");
  assert.equal(intakeDestination({}, { project: { delivery_address: "N/A" } }, " To confirm "), "");
  const added = { sourceMode: "client_furniture", destination: "" };
  const main = { destination: intakeDestination(job) };
  assert.equal(projectDisplayDestination([added, main], added), main.destination);
  assert.equal(projectDisplayDestination([added]), "");
});
test("a verified FF&E gap stays in the admin queue until explicitly sent", () => {
  const question = "Please confirm the overall height of B-01.";
  const parsed = applyCustomerDelivery(
    {
      items: [{ item_ref: "B-01" }],
      questions: [question],
      review_routing: {
        route: "client_clarification",
        confirmed_source_gaps: [
          {
            field: "dimensions",
            item_index: 0,
            item_ref: "B-01",
            explanation: "Height missing.",
            full_source_checked: true
          }
        ]
      }
    },
    input
  );
  const prepared = prepareInitialClientCompletion({ result: parsed });
  assert.equal(prepared.jobState.reviewStatus, "pending");
  assert.equal(prepared.readyForApproval, false);
  assert.deepEqual(prepared.result.clarification_request.items, []);
  const job = { result_json: prepared.result, review_status: "pending" };
  const view = buildOrderQuestions(job);
  assert.equal(view.stage, "ask");
  const saved = prepareQuestionRequest(
    job,
    [],
    view.entries.filter((r) => r.state === "draft"),
    { id: "send", sent_at: "now", status: "sent" }
  );
  assert.deepEqual(saved.result_json.clarification_request.questions, [question]);
});
test("upload choices survive parsing and never create a factory commitment", () => {
  assert.equal(readCustomerDelivery({ ...input, city: " " }), null);
  assert.equal(readCustomerDelivery({ ...input, start: "2027-02-30" }), null);
  assert.equal(readCustomerDelivery({ ...input, end: "2027-03-01" }), null);
  const result = {
    items: [{ item_ref: "X" }],
    questions: [
      "Delivery destination?",
      "Desired delivery date is missing.",
      "Please confirm the factory dispatch date."
    ]
  };
  const draft = applyCustomerDelivery(result, { ...input, end: "2027-03-15" });
  assert.equal(draft.project.delivery_window, "2027-03-12 – 2027-03-15");
  assert.equal(applyCustomerDelivery(result, input).project.desired_delivery_date, input.start);
  assert.equal(draft.project.destination, "Taipei, Taiwan");
  assert.equal(draft.project.delivery_date, undefined);
  const undecided = applyCustomerDelivery(result, { ...input, kind: "undecided" });
  assert.deepEqual(undecided.customer_delivery, { ...place, kind: "undecided" });
  for (const r of [draft, undecided]) {
    const c = prepareInitialClientCompletion({ result: r });
    assert.equal(c.clientItems.length, 0);
    assert.equal(c.craftonTasks.length, 1);
  }
  const install = applyCustomerDelivery(result, { ...input, kind: "installation" });
  assert.equal(install.project.desired_delivery_date, "");
  assert.equal(screenClientQuestions({ result_json: install }, ["Confirm the installation date."]).eligible.length, 0);
  assert.equal(
    screenClientQuestions({ result_json: install }, ["Confirm the required arrival date."]).eligible.length,
    1
  );
});

test("same send gate removes an old answer, duplicate address, verified total and internal instruction", () => {
  const r = {
    items: [{ item_ref: "B-01" }],
    completeness_review: { status: "passed" },
    source_manifest: {
      rows: [{ sheet: "order", row: 2, quantity: 4 }],
      totals: [{ sheet: "order", start_row: 2, row: 3, stated_quantity: 4 }]
    },
    clarification_history: [
      {
        request_id: "previous",
        answers: [{ question: "Please confirm the target delivery or installation date.", answer: "2027-03-12" }]
      }
    ],
    clarification_answer_reviews: [
      {
        round_id: "previous",
        question: "Please confirm the target delivery or installation date.",
        answer: "2027-03-12",
        decision: "confirmed"
      }
    ],
    review_routing: {
      confirmed_source_gaps: [
        { item_index: 0, field: "dimensions", full_source_checked: true, explanation: "Height missing from source" }
      ]
    }
  };
  const rows = [
    "Crafton must review the item references.",
    "Please confirm the overall height of B-01.",
    "Please confirm the correct quantity total.",
    "Please confirm the revised dimensions for B-01.",
    "Please confirm the dimension unit.",
    "Delivery address?",
    "Please confirm the delivery destination and receiving address.",
    "Desired delivery date is missing."
  ];
  const job = { result_json: r, intake_file_id: "file" };
  const { eligible, excluded } = screenClientQuestions(job, rows);
  assert.deepEqual(
    excluded.map((r) => r.reason),
    ["internal", "source", "duplicate", "answered"]
  );
  assert.deepEqual(
    eligible.map((r) => r.needsSourceCheck),
    [false, true, true, true]
  );
  assert.throws(() => prepareQuestionRequest(job, [], eligible, { id: "request" }), /source_check/);
  const sent = prepareQuestionRequest(job, [], rows, { id: "request", sent_at: "now" }, { sourceChecked: true });
  assert.deepEqual(
    sent.result_json.clarification_request.questions,
    eligible.map((r) => r.question)
  );
  assert.throws(() => prepareQuestionRequest(job, [], [rows[7]], { id: "request" }), /empty/);
  const mismatch = {
    ...r,
    source_manifest: { ...r.source_manifest, totals: [{ sheet: "order", start_row: 2, row: 3, stated_quantity: 9 }] }
  };
  assert.equal(screenClientQuestions({ result_json: mismatch }, [rows[2]]).excluded[0].reason, "internal");
});

test("scope, source evidence and prior replies remain independent", () => {
  const a = { question: "Confirm material", item_id: "A", item_index: 0 };
  const b = { ...a, item_id: "B", item_index: 1 };
  const job = {
    id: "j1",
    project_id: "p",
    result_json: {
      items: [{ id: "A", source_row_id: "r" }, { id: "B" }],
      completeness_review: { status: "passed" },
      source_manifest: { rows: [{ id: "r", cells: [{ role: "material", value: "Oak" }] }] },
      clarification_history: [{ answers: [{ ...a, answer: "Oak" }] }]
    }
  };
  const peers = [{ id: "j2", project_id: "p", result_json: { project: { delivery_address: "Example Street" } } }];
  const rows = [
    a,
    b,
    { ...a, question: "Please confirm the material for chair A." },
    "Delivery address?",
    "Delivery address and contact phone?",
    "Installation date for phase two?",
    "Actual delivery date?"
  ];
  const checked = screenClientQuestions(job, rows, peers);
  assert.deepEqual(
    checked.excluded.map((r) => r.reason),
    ["answered", "source", "known", "factory"]
  );
  assert.equal(checked.eligible.length, 3);
  assert.equal(
    screenClientQuestions(job, ["Delivery address?"], [{ ...peers[0], project_id: "other" }]).eligible.length,
    1
  );
  assert.equal(
    screenClientQuestions(job, ["Which address should we use instead of the original delivery address?"], peers)
      .eligible.length,
    1
  );
  const sibling = {
    id: "j3",
    project_id: "p",
    review_status: "revision_requested",
    result_json: {
      clarification_request: { status: "sent", questions: ["Delivery address?", "Confirm the dimension unit."] }
    }
  };
  const repeated = screenClientQuestions(job, ["收货地址？", "请确认尺寸单位。", "请确认工厂交期。"], [sibling]);
  assert.deepEqual(
    repeated.excluded.map((r) => r.reason),
    ["waiting", "factory"]
  );
  assert.deepEqual(
    repeated.eligible.map((r) => r.question),
    ["请确认尺寸单位。"]
  );
});
