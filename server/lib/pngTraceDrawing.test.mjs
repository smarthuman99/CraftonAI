import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { makeTraceModel } from "./pngTraceDrawing.mjs";
import { drawingDimensions, drawingViewDimensions } from "./drawingDimensions.mjs";
import { renderNative, verifyNative } from "./nativeCurveDrawing.mjs";
import { pngTraceLayout } from "../../shared/pngTraceLayout.mjs";
import { editDrawingParameters } from "../../shared/parametricDrawing.mjs";
const dimensions = drawingViewDimensions(
  drawingDimensions({ dimensions_text: "1600 x 400 x 600 2 sections 800 x 400 x 600" })
);
async function view(w, h) {
  const bytes = await sharp(
    Buffer.from(
      `<svg width="${w}" height="${h}"><rect width="100%" height="100%" fill="white"/><g fill="none" stroke="black" stroke-width="2"><rect x="2" y="2" width="${w - 4}" height="${h - 4}" rx="8"/><path d="M2 ${h * 0.32}H${w - 2} M2 ${h * 0.7}H${w - 2} M13 26Q32 12 65 22"/></g></svg>`
    )
  )
    .png()
    .toBuffer();
  return { dataBase64: bytes.toString("base64") };
}
const images = { front: await view(400, 300), side: await view(200, 300), top: await view(400, 200) };
const boundary = (key, y) => ({
  key,
  label: key,
  axis: "height",
  from: "min",
  front: [y, 40, 840],
  side: [y, 80, 930]
});
const generate = (boundaries, dims = dimensions) =>
  makeTraceModel(images, dims, { boundaries }, "drawing-image", { width: 400, height: 300 });
test("saved PNG ink follows its shared component plane in both elevations, with section scope intact", async () => {
  const m = await generate([boundary("base_height", 700), boundary("upper_shelf", 320)]);
  const previous = pngTraceLayout(m),
    p = m.parameters.find((p) => p.key === "base_height");
  assert.equal(m.parameters[0].value, 800);
  assert.equal(m.section_count, 2);
  const next = editDrawingParameters(m, { base_height: p.value + 35 }, "admin", "now"),
    layout = pngTraceLayout(next);
  assert.deepEqual(layout.plan, previous.plan);
  for (const k of ["front", "side"]) {
    assert.deepEqual(layout[k].size, previous[k].size);
    const marker = layout[k].marks.find((q) => q.key === "base_height");
    assert.ok(Math.abs(marker.hi - marker.lo - p.value - 35) < 0.001);
    assert.notDeepEqual(
      layout[k].parts.map((q) => q.matrix),
      previous[k].parts.map((q) => q.matrix)
    );
    assert.deepEqual(
      layout[k].parts.map((q) => q.shapes),
      previous[k].parts.map((q) => q.shapes)
    );
  }
  const svg = renderNative(next);
  assert.match(svg, /单段/);
  assert.doesNotMatch(svg, /<image/);
  assert.equal(verifyNative(svg, next).inline_dimension_labels, 2);
  assert.throws(() => verifyNative(svg.replace('data-native-mark="base_height"', 'data-removed="base_height"'), next));
  assert.throws(() => editDrawingParameters(m, { base_height: 550 }, "admin", "now"), /intersect/);
});
test("inconsistent section aspect and uncorroborated component measurements go to review", async () => {
  await assert.rejects(
    generate([boundary("base_height", 700)], { ...dimensions, values: { width: 1600, depth: 400, height: 600 } }),
    { code: "DRAWING_LAYOUT_REVIEW" }
  );
  await assert.rejects(generate([{ ...boundary("missing", 700), side: [505, 40, 840] }]), {
    code: "DRAWING_LAYOUT_REVIEW"
  });
});
