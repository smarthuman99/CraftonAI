import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { inferNativeDrawing } from "./nativeCurveInference.mjs";
import { renderNative, verifyNative, parseNativeSvg } from "./nativeCurveDrawing.mjs";
import { editDrawingParameters } from "../../shared/parametricDrawing.mjs";
const view = (n) =>
  '<g id="' +
  n +
  '"><g data-part="body"><rect width="100" height="100" fill="white"/></g><g data-part="panel"><path d="M30 20 Q50 13 70 20 L70 60 H30Z" fill="none" stroke="black"/></g></g>';
const svg = "<svg>" + ["front", "side", "plan"].map(view).join("") + "</svg>";
test("native curves survive editing, unsupported photo checks remain visible and independently read back", async () => {
  const img = await sharp({ create: { width: 110, height: 110, channels: 3, background: "white" } })
    .png()
    .toBuffer();
  const ask = async (p) =>
    p.startsWith("Draw")
      ? {
          svg,
          features: [{ key: "panel_width", label: "Panel width", axis: "width", primary: "front", part: "panel" }]
        }
      : { checks: [] };
  const m = await inferNativeDrawing({ dimensions_text: "100 x 100 x 100" }, { buffer: img }, ask);
  assert.equal(m.photo_audit[0].status, "review");
  const edited = editDrawingParameters(m, { panel_width: 48 }, "a", "now");
  const s = renderNative(edited);
  assert.equal(verifyNative(s, edited).projected_outlines, 6);
  assert.notEqual(s, renderNative(m));
  assert.match(s, /Q50 13/);
  assert.throws(() => verifyNative(s.replace("Q50 13 70 20 L70 60", "Q50 13 80 20 L80 60"), edited));
  assert.throws(() => parseNativeSvg(svg.replace('fill="white"', 'onload="unsafe"')));
});
