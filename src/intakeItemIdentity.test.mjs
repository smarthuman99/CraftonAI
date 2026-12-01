import assert from "node:assert/strict";
import test from "node:test";
import { customerItemRef, intakeFurnitureName, questionItemIndex } from "./intakeItemIdentity.mjs";

const stool = { id: "DRAFT-ITEM-9", item_ref: "DH-08", sku: "CRF-STOOL", item_type_cn: "凳子", item_type_en: "Stool" };
const seat = { ...stool, id: "DRAFT-ITEM-6", item_ref: "DH-06A", sku: "CRF-SEAT" };

test("shows the printed FF&E model verbatim, including on older rows, and keeps internal identifiers separate", () => {
  assert.equal(customerItemRef({ ...stool, source_item_code: " dh-008A " }), "dh-008A");
  assert.equal(customerItemRef({ ...stool, source_fields: [{ role: "code", value: "008" }] }), "008");
  assert.equal(customerItemRef({ ...stool, item_ref: "REVIEW-ITEM-9" }), "");
  assert.equal(customerItemRef({ id: stool.id, sku: stool.sku }), "");
  assert.equal(customerItemRef({ itemRef: "DH-08" }), "DH-08");
  assert.equal(customerItemRef({ customerModel: "DH-08", itemRef: "legacy-key" }), "DH-08");
  assert.equal(
    customerItemRef({
      ...stool,
      source_fields: [null, { role: "code", value: "DH-08" }, { role: "code", value: "DH-09" }]
    }),
    ""
  );
  assert.equal(intakeFurnitureName(stool, 0, "Cn"), "凳子");
  assert.equal(intakeFurnitureName(stool, 0, "En"), "Stool");
});

test("resolves item-scoped questions within the selected source; project questions stay unlabelled", () => {
  const lines = [seat, stool];
  assert.equal(questionItemIndex({ item_id: stool.id, item_index: 1 }, lines), 1);
  assert.equal(questionItemIndex({ item_id: stool.id, item_index: 0 }, lines), 1);
  assert.equal(questionItemIndex({ item_id: "unknown", item_index: 1 }, lines), -1);
  assert.equal(questionItemIndex({ scope: "item", item_index: 0 }, lines), 0);
  assert.equal(questionItemIndex({ scope: "project", question: "DH-08" }, lines), -1);
  assert.equal(questionItemIndex({ item_id: stool.id }, [seat]), -1);
});

test("recognizes unscoped legacy model mentions only when the complete code identifies one line", () => {
  for (const code of ["DH-08", "DH08", "dh 08", "DH‑08"]) {
    assert.equal(questionItemIndex({ question: `请确认${code}的尺寸。` }, [seat, stool]), 1);
  }
  for (const question of ["DH-080", "DH-08A", "DH-08-A", "DH-08 / DH-06A", "height 08 mm"]) {
    assert.equal(questionItemIndex({ question }, [seat, stool]), -1);
  }
  assert.equal(questionItemIndex({ question: "DH08?" }, [stool, { ...stool, id: "other" }]), -1);
});
