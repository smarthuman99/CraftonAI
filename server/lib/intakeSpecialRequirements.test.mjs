import test from "node:test";
import assert from "node:assert/strict";
import { applyClarificationAnalysis } from "./intakeClarificationReanalysis.mjs";
import { buildOrderQuestions, reviewOrderAnswer, reviewSpecialRequirement } from "../../src/intakeReplyReview.mjs";
import {
  captureRequirements,
  factoryInstructions,
  pendingRequirements
} from "../../shared/intakeSpecialRequirements.mjs";
import { loadSupplierProductionWorkspace } from "./supplierProductionPortal.mjs";

const quote = "Send a sample to the designer before production.";
const answer = {
  id: "q1",
  scope: "item",
  item_id: "row",
  item_index: 0,
  question: "Confirm width?",
  answer: "610 mm. " + quote
};
const suggestion = { question_id: "q1", quote };
const base = { items: [{ id: "row", item_ref: "DH-08", item_type_cn: "凳子", notes_en: "Existing note" }] };
function analyzed(suggestions, proposedNote = quote) {
  return applyClarificationAnalysis({
    result: base,
    request: { id: "round", items: [answer], raw: { requires_admin_review: true } },
    answeredQuestions: [answer],
    modelResult: {
      resolved_question_ids: ["q1"],
      special_requirements: suggestions,
      item_patches: [{ item_index: 0, patch: { dimensions_text: "W 610 mm", notes_en: proposedNote } }]
    }
  }).result;
}

test("a mixed answer updates the width and keeps the extra instruction pending beyond ordinary answer confirmation", () => {
  const job = { result_json: analyzed([suggestion, suggestion, { ...suggestion, question_id: "not-sent" }]) };
  assert.equal(job.result_json.items[0].dimensions_text, "W 610 mm");
  assert.equal(job.result_json.items[0].notes_en, "Existing note");
  const [pending] = pendingRequirements(job.result_json);
  assert.equal(job.result_json.special_requirements.length, 1);
  assert.equal(pending.quote, quote);
  assert.equal(pending.answer, answer.answer);
  assert.deepEqual(factoryInstructions([job]), []);
  const row = buildOrderQuestions(job).entries.find((r) => r.state === "answered");
  Object.assign(job, reviewOrderAnswer(job, row, "confirmed", "manager", "today"));
  assert.equal(buildOrderQuestions(job).stage, "review");
  const action = {
    type: "decide_requirement",
    id: pending.id,
    decision: "production",
    note: "Obtain sample approval before production.",
    target: 0
  };
  assert.throws(() => reviewSpecialRequirement(job, { ...action, target: 2 }, "staff", "now"), /scope/);
  Object.assign(job, reviewSpecialRequirement(job, action, "staff", "now"));
  assert.equal(pendingRequirements(job.result_json).length, 0);
  assert.deepEqual(factoryInstructions([job]), [{ target: "DH-08 · 凳子", instruction: action.note }]);
  assert.throws(() => reviewSpecialRequirement(job, action, "staff", "later"), /stale/);
  assert.equal(captureRequirements(job.result_json, "round", [answer], [suggestion]).length, 1);
});

test("a reviewer can flag an overlooked answer and retain an internal decision without adding a factory instruction", () => {
  const job = { result_json: analyzed([], "") };
  assert.equal(pendingRequirements(job.result_json).length, 0);
  const row = buildOrderQuestions(job).entries.find((r) => r.state === "answered");
  Object.assign(job, reviewSpecialRequirement(job, { type: "flag_requirement", row }, "staff", "now"));
  const [pending] = pendingRequirements(job.result_json);
  assert.equal(pending.quote, answer.answer);
  const action = {
    type: "decide_requirement",
    id: pending.id,
    decision: "internal",
    note: "Client services will call the designer."
  };
  Object.assign(job, reviewSpecialRequirement(job, action, "staff", "later"));
  assert.equal(job.result_json.special_requirements[0].instruction, action.note);
  assert.deepEqual(factoryInstructions([job]), []);
  assert.equal(
    captureRequirements(base, "round", [answer], [{ ...suggestion, quote: "Unverified wording" }])[0].quote,
    answer.answer
  );
});

test("a note-only model suggestion queues the source answer without leaking it into the item's notes", () => {
  const result = analyzed([]);
  assert.equal(pendingRequirements(result)[0].quote, answer.answer);
  assert.equal(result.items[0].notes_en, base.items[0].notes_en);
});

test("supplier production workspace reads the approved instructions of awarded projects and returns only scope and instruction", async () => {
  const calls = [];
  const fixtures = {
    suppliers: { id: "factory", status: "active" },
    supplier_quotes: [{ project_id: "p" }],
    projects: [{ id: "p" }],
    approvals: [
      { project_id: "p", requirements: [{ target: "DH-08", instruction: quote, answer: "Private original reply" }] }
    ]
  };
  const supabase = {
    from(table) {
      const query = {
        select(...args) {
          calls.push([table, "select", ...args]);
          return this;
        },
        in(...args) {
          calls.push([table, "in", ...args]);
          return this;
        },
        eq(...args) {
          calls.push([table, "eq", ...args]);
          return this;
        },
        order() {
          return this;
        },
        maybeSingle() {
          return this;
        },
        then(resolve) {
          resolve({ data: fixtures[table] ?? [], error: null });
        }
      };
      return query;
    }
  };
  const { projects } = await loadSupplierProductionWorkspace({
    supabase,
    user: { id: "supplier", app_metadata: { role: "supplier", supplier_id: "factory" } }
  });
  assert.deepEqual(projects[0].productionRequirements, [{ target: "DH-08", instruction: quote }]);
  for (const filter of [
    ["in", "project_id", ["p"]],
    ["eq", "status", "approved"],
    ["eq", "stage_id", "S04"],
    ["eq", "approval_type", "intake_technical_review"]
  ])
    assert.ok(calls.some((c) => JSON.stringify(c) === JSON.stringify(["approvals", ...filter])));
});
