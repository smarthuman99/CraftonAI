import assert from "node:assert/strict";
import test from "node:test";

import {
  applyClarificationAnalysis,
  normalizeClarificationRequest,
  validateUpdatedDraft
} from "./intakeClarificationReanalysis.mjs";

const baseResult = () => ({
  project: {
    name: "Portal Outdoor Amenity",
    client_name: "Fossey Arora",
    destination: "London",
    delivery_address: "To confirm",
    desired_delivery_date: "To confirm"
  },
  items: [
    {
      id: "ITEM-SOFA",
      sku: "CRF-SOFA-01",
      item_type_en: "Outdoor Sofa",
      quantity: 4,
      dimensions_text: "2000mm x 860mm x 730mm",
      material_en: "Hand-woven rattan",
      finish: "To confirm",
      technical_drawing: { status: "system_generated", drawing_storage_path: "drawings/sofa.png" }
    }
  ],
  questions: [
    "Please confirm the delivery address.",
    "Please confirm the target delivery date.",
    "Please confirm the finish for Outdoor Sofa."
  ],
  open_questions: [
    "Please confirm the delivery address.",
    "Please confirm the target delivery date.",
    "Please confirm the finish for Outdoor Sofa."
  ],
  clarification_request: {
    id: "CLR-1",
    status: "sent",
    questions: [
      "Please confirm the delivery address.",
      "Please confirm the target delivery date.",
      "Please confirm the finish for Outdoor Sofa."
    ],
    items: [
      { id: "Q1", question: "Please confirm the delivery address.", scope: "project" },
      { id: "Q2", question: "Please confirm the target delivery date.", scope: "project" },
      {
        id: "Q3",
        question: "Please confirm the finish for Outdoor Sofa.",
        scope: "item",
        item_id: "ITEM-SOFA",
        item_index: 0
      }
    ]
  }
});

test("customer replies cannot clear an unresolved source evidence gate", () => {
  const result = baseResult();
  result.review_routing = { route: "internal_review" };
  const request = normalizeClarificationRequest(result, { id: "JOB-1" });
  const applied = applyClarificationAnalysis({
    result,
    request,
    answeredQuestions: request.items.map((item) => ({ ...item, answer: "Confirmed" })),
    modelResult: {
      resolved_question_ids: request.items.map((i) => i.id),
      remaining_questions: [],
      new_questions: [],
      summary_en: "All ready"
    }
  });
  assert.equal(applied.workflow.bom_draft_ready, false);
  assert.equal(applied.workflow.status, "manual_review_required");
  assert.equal(applied.workflow.continue_client_clarification, false);
  assert.match(applied.workflow.summary_en, /internal review/);
});

test("a revised dimension in a client reply queues only that concept, preserving the old sheet", () => {
  const base = baseResult();
  base.items.push({ id: "other", dimensions_text: "W 300 mm" });
  const update = (result, dimensions_text) =>
    applyClarificationAnalysis({
      result,
      request: normalizeClarificationRequest(result, { id: "job" }),
      answeredQuestions: [{ id: "Q3", item_id: base.items[0].id, answer: dimensions_text }],
      modelResult: { item_patches: [{ item_index: 0, patch: { dimensions_text } }] }
    }).result;
  const revised = update(base, "W 2480 x D 855 x H 1150 mm");
  const drawing = revised.items[0].technical_drawing;
  assert.equal(drawing.status, "queued");
  assert.equal(drawing.regeneration_reason, "dimensions_changed");
  assert.equal(drawing.draft_storage_path, undefined);
  assert.equal(drawing.revisions[0].storage_path, "drawings/sofa.png");
  assert.deepEqual(base.items[1], revised.items[1]);
  revised.items[0].technical_drawing = { ...drawing, status: "generating", attempts: 1 };
  const again = update(revised, "H 115 x W 248 x D 85.5 cm");
  assert.deepEqual(again.items[0].technical_drawing, revised.items[0].technical_drawing);
  base.items[0].technical_drawing = { status: "formal", formal_storage_path: "supplier/approved.pdf" };
  const supplier = update(base, "W 2480 D 855 H 1150 mm").items[0].technical_drawing;
  assert.equal(supplier.status, "formal");
  assert.equal(supplier.formal_storage_path, "supplier/approved.pdf");
  assert.equal(supplier.specification_review_required, true);
});

test("applies client-supported patches, replaces resolved questions and preserves drawing metadata", () => {
  const result = baseResult();
  const request = normalizeClarificationRequest(result, { id: "JOB-1" });
  const answeredQuestions = request.items.map((item, index) => ({
    ...item,
    answer: ["Level 10 Terrace, 1 Portal Road, London", "2026-10-20", "Natural rattan, clear matte coat"][index]
  }));
  const applied = applyClarificationAnalysis({
    result,
    request,
    answeredQuestions,
    analyzedAt: "2026-08-22T10:00:00.000Z",
    modelResult: {
      project_patch: {
        delivery_address: "Level 10 Terrace, 1 Portal Road, London",
        desired_delivery_date: "2026-10-20"
      },
      item_patches: [{ item_index: 0, patch: { finish: "Natural rattan, clear matte coat" } }],
      resolved_question_ids: ["Q1", "Q2", "Q3"],
      remaining_questions: [],
      new_questions: [],
      change_summary: ["Delivery address, date and sofa finish confirmed."],
      text_translations: [
        { en: "Please confirm the finish for Outdoor Sofa.", cn: "请确认户外沙发的饰面。" },
        { en: "Unrelated comment", cn: "无关备注" }
      ],
      confidence: 0.96
    }
  });

  assert.equal(applied.workflow.status, "ready_for_approval");
  assert.equal(applied.workflow.bom_draft_ready, true);
  assert.deepEqual(applied.questions, []);
  assert.equal(applied.result.project.desired_delivery_date, "2026-10-20");
  assert.equal(applied.result.items[0].finish, "Natural rattan, clear matte coat");
  assert.equal(applied.result.items[0].technical_drawing.drawing_storage_path, "drawings/sofa.png");
  assert.equal(applied.result.clarification_history.length, 1);
  const history = applied.result.clarification_history[0];
  assert.deepEqual(applied.workflow.text_translations, [
    { en: "Please confirm the finish for Outdoor Sofa.", cn: "请确认户外沙发的饰面。" }
  ]);
  assert.deepEqual(history.text_translations, applied.workflow.text_translations);
  assert.equal(history.answers[2].answer, answeredQuestions[2].answer);
  assert.deepEqual(applied.result.clarification_history[0].applied_patch.project.desired_delivery_date, {
    from: "To confirm",
    to: "2026-10-20"
  });
});

test("keeps unanswered and ambiguous questions instead of approving automatically", () => {
  const result = baseResult();
  const request = normalizeClarificationRequest(result, { id: "JOB-1" });
  const answeredQuestions = request.items.map((item, index) => ({
    ...item,
    answer: index === 0 ? "Level 10 Terrace, London" : ""
  }));
  const applied = applyClarificationAnalysis({
    result,
    request,
    answeredQuestions,
    modelResult: {
      project_patch: { delivery_address: "Level 10 Terrace, London" },
      resolved_question_ids: ["Q1", "Q2"],
      remaining_questions: ["Please confirm the target delivery date."],
      new_questions: [],
      confidence: 0.7
    }
  });

  assert.equal(applied.workflow.status, "clarification_required");
  assert.equal(applied.workflow.resolved_question_count, 1);
  assert.equal(applied.workflow.continue_client_clarification, true);
  assert.deepEqual(applied.result.clarification_request.questions, [
    "Please confirm the target delivery date.",
    "Please confirm the finish for Outdoor Sofa."
  ]);
  assert.deepEqual(applied.result.client_answers, {});
  assert.ok(applied.questions.includes("Please confirm the target delivery date."));
  assert.ok(applied.questions.includes("Please confirm the finish for Outdoor Sofa."));
});

test("deterministic validation blocks incomplete structured fields", () => {
  assert.deepEqual(
    validateUpdatedDraft({
      project: { client_name: "Fossey Arora", destination: "London", desired_delivery_date: "2026-10-20" },
      items: [{ item_type_en: "Outdoor Bench", quantity: 0, dimensions_text: "To confirm", material_en: "Pending" }]
    }),
    [
      "Please confirm the quantity for Outdoor Bench.",
      "Please confirm the dimensions for Outdoor Bench.",
      "Please confirm the material for Outdoor Bench."
    ]
  );
});

test("does not resolve a question from a TBC-style answer even if the model requests it", () => {
  const result = baseResult();
  const request = normalizeClarificationRequest(result, { id: "JOB-1" });
  const answeredQuestions = request.items.map((item, index) => ({
    ...item,
    answer: index === 2 ? "TBC" : ""
  }));
  const applied = applyClarificationAnalysis({
    result,
    request,
    answeredQuestions,
    modelResult: { resolved_question_ids: ["Q3"], remaining_questions: [], confidence: 0.9 }
  });

  assert.equal(applied.workflow.resolved_question_count, 0);
  assert.ok(applied.questions.includes("Please confirm the finish for Outdoor Sofa."));
});
