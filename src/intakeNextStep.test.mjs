import assert from "node:assert/strict";
import test from "node:test";
import { intakeNextStep, intakeBomSpec, bomSignature } from "./intakeNextStep.mjs";

const next = (input) => intakeNextStep({ hasItems: true, ...input });

test("show the actual next owner even when a BOM is ready", () => {
  for (const stage of ["review", "ask", "waiting", "processing"]) {
    assert.equal(next({ questionStage: stage, bomReady: true }), stage);
  }
  assert.equal(next({ questionStage: "review", held: 2 }), "rows");
  assert.equal(next({ approved: true, held: 1 }), "rows");
  assert.equal(next({ approved: true, changes: 1 }), "changes");
});

test("guide empty, checked, approved and sourced orders to their working destination", () => {
  assert.equal(next({ hasItems: false, bomReady: true }), "source");
  assert.equal(next({ hasItems: false, checkEmptySource: true, questionStage: "ask" }), "source");
  assert.equal(next({ hasItems: false, checkEmptySource: true, questionStage: "review" }), "review");
  assert.equal(next({ approved: true, hasItems: false }), "source");
  assert.equal(next({ missing: true, bomReady: true }), "ask");
  assert.equal(next({ questionStage: "internal" }), "checkBom");
  assert.equal(next({ questionStage: "done" }), "bom");
  assert.equal(next({ questionStage: "internal", bomReady: true }), "approval");
  assert.equal(next({ approved: true }), "rfq");
  assert.equal(next({ approved: true, rfqReady: true }), "sourcing");
});

test("saved BOM identification ignores row order and tracks quantities and specifications", () => {
  const chair = intakeBomSpec({ typeEn: "Chair", qty: 2, materialEn: "Oak" });
  const desk = intakeBomSpec({ typeEn: "Desk", qty: 1 });
  const expected = bomSignature([chair, desk]);
  assert.equal(bomSignature([desk, { ...chair, id: "stored-row" }]), expected);
  assert.notEqual(bomSignature([desk, { ...chair, quantity: 3 }]), expected);
  assert.notEqual(bomSignature([desk, { ...chair, material_en: "Ash" }]), expected);
});
