import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { routeFurniture, drawingInputs } from "./furnitureRouting.mjs";
import { buildSolids } from "./furnitureSolids.mjs";
import { gridHoldout } from "./photoGeometry.mjs";
import { checkDesign, inferAdaptiveDrawing } from "./adaptiveDrawing.mjs";
import { renderDrawingSvg, editDrawingParameters, drawingGeometry } from "../../shared/parametricDrawing.mjs";
import { verifyProjectedDrawing } from "./parametricDrawingVerification.mjs";
import { renderNative, verifyNative } from "./nativeCurveDrawing.mjs";
import { makeTraceModel } from "./pngTraceDrawing.mjs";
import { exportDrawingCad } from "./drawingCad.mjs";
import { buildTechnicalDrawingSvg } from "./technicalDrawing.mjs";
import { drawingAnnotations } from "../../shared/drawingAnnotations.mjs";

const obs = {
  parts: [{ id: "body", label: "主体" }],
  family: "casework",
  confidence: 0.92,
  arched: true,
  counts: { shelves: 2, rows: 4, columns: 11, doors: 3 },
  parameters: []
};
const raw = {
  dimensions_text: "1501 x 600 x 900 top section 600",
  drawing_design_intent: {
    overall_height_mm: 1500,
    upper_frame_height_mm: 600,
    countertop_height_mm: 900,
    front_disc_columns: 11,
    front_disc_rows: 4,
    shelf_count: 2
  }
};
function cabinet() {
  const routing = routeFurniture(obs, raw.drawing_design_intent);
  return buildSolids(
    { routing, provider: "test" },
    {
      ...drawingInputs(raw),
      limits: [],
      audit: [],
      measurements: {},
      cv: { evidence: {} },
      values: {},
      proposed: {
        top_thickness: 32,
        plinth_height: 88,
        shelf_1_height: 1140,
        shelf_2_height: 1298,
        shelf_thickness: 25,
        frame_width: 1330,
        frame_depth: 280,
        shelf_depth: 220,
        outer_radius: 260,
        stile: 90,
        disc_diameter: 115
      }
    }
  );
}
const edit = (m, c) => editDrawingParameters(m, c, "test", "now");
test("title block uses checked design height only and the inset leader exits to the right", () => {
  const m = cabinet(), vectorSvg = renderDrawingSvg(m);
  const sheet = (item,checkedHeight) => buildTechnicalDrawingSvg({item,generatedImage:{vectorSvg,checkedHeight}});
  const approved = sheet(raw, 1500);
  assert.match(approved, /W 1501 x D 600 x H 1500 mm/);
  assert.doesNotMatch(approved, /H TO CONFIRM/);
  assert.match(sheet(raw, 1499), /H TO CONFIRM/);
  assert.match(sheet({dimensions_text:"1300 x 650 x"}, 750), /H TO CONFIRM/);
  const inset = drawingAnnotations(m,drawingGeometry(m)).find(d=>d.parameter?.key==="plinth_inset");
  assert.equal(inset.b[0],1501);
  assert.ok(inset.a[0]>1400 && inset.b[1]<1500);
});
test("photo family dispatch is bounded and conflicting data never selects a model", () => {
  assert.equal(routeFurniture(obs).mode, "hybrid");
  assert.equal(routeFurniture({ ...obs, family: "upholstery", counts: {} }).mode, "trace");
  assert.equal(routeFurniture({ ...obs, family: "other" }).mode, "review");
  assert.throws(() => routeFurniture({ ...obs, family: "script" }));
  assert.throws(() => routeFurniture({ ...obs, counts: { shelves: 200 } }));
  assert.throws(() => routeFurniture({ ...obs, family: "pedestal", round_top: true }));
  assert.throws(() =>
    drawingInputs({ ...raw, drawing_design_intent: { ...raw.drawing_design_intent, upper_frame_height_mm: 601 } })
  );
});
test("cupboard elevations move the same parts in both views without scaling adjacent shelves", () => {
  const m = cabinet(),
    b = edit(m, { shelf_1_height: 1180 }),
    a = drawingGeometry(m),
    z = drawingGeometry(b);
  assert.deepEqual(
    a.gaps.map((g) => g.value),
    [215, 133]
  );
  assert.deepEqual(
    z.gaps.map((g) => g.value),
    [255, 93]
  );
  for (const [i, n] of a.instances.entries()) {
    const other = z.instances[i];
    assert.deepEqual(other.size, n.size);
    assert.equal(other.pos[2] - n.pos[2], n.part.id === "shelf_1" ? 40 : 0);
  }
  assert.equal(checkDesign(b, raw).discs, 44);
  const svg = renderDrawingSvg(b);
  assert.ok(svg.includes('data-kind="radius"') && svg.includes('data-kind="pitch"'));
  assert.equal(verifyProjectedDrawing(svg, b).views, 3);
  assert.throws(() =>
    verifyProjectedDrawing(svg.replace(/(<tspan data-callout-value="shelf_1_height">)[^<]+/, "$1wrong"), b)
  );
  assert.throws(() => edit(m, { shelf_1_height: 1290 }));
  assert.throws(() => edit(m, { disc_diameter: 180 }));
  assert.throws(() => edit(m, { width: 1400 }));
  assert.throws(() => edit(m, { disc_columns: 10 }));
  const doors = (s) => drawingGeometry(s).instances.filter((q) => q.part.id.startsWith("door_"));
  const narrower = edit(m, { pitch_x: 121 });
  assert.deepEqual(doors(narrower), doors(m));
  assert.equal(verifyProjectedDrawing(renderDrawingSvg(narrower), narrower).views, 3);
  assert.throws(() => edit(m, { inner_radius: 70 }));
  assert.throws(() => edit(m, { outer_radius: 20 }));
  const updated = edit(m, { outer_radius: 255 });
  assert.equal(updated.parameters.find((p) => p.key === "inner_radius").value, 165);
  assert.equal(verifyProjectedDrawing(renderDrawingSvg(updated), updated).views, 3);
});
test("simple geometry bypasses image generation and ignores invented overall values", async () => {
  const buffer = await sharp({ create: { width: 100, height: 90, channels: 3, background: "white" } })
    .png()
    .toBuffer();
  const data = {
    ...obs,
    family: "pedestal",
    round_top: true,
    counts: {},
    parameters: [
      { key: "width", value: 1000, label: "bad" },
      { key: "post_diameter", value: 110, label: "柱径" },
      { key: "foot_diameter", value: 400, label: "盘径" },
      { key: "foot_thickness", value: 20, label: "盘厚" }
    ]
  };
  const m = await inferAdaptiveDrawing(
    { dimensions_text: "600 x 600 x 750" },
    { buffer },
    () => assert.fail(),
    async () => data
  );
  assert.equal(drawingGeometry(m).W, 600);
  assert.equal(m.routing.mode, "solid");
  assert.equal(verifyProjectedDrawing(renderDrawingSvg(m), m).views, 3);
});
test("holdout uses four independent anchors and detects an interior outlier", () => {
  const grid = Array.from({ length: 4 }, (_, i) =>
    Array.from({ length: 9 }, (_, j) => [(j * 12) / (1 + 0.02 * i), (i * 11) / (1 + 0.02 * i), 4])
  );
  assert.equal(gridHoldout(grid).n, 32);
  assert.ok(gridHoldout(grid).max_px < 0.001);
  grid[1][2][0] += 10;
  assert.ok(Math.abs(gridHoldout(grid).max_px - 10) < 0.001);
});
test("trace verification rejects mismatched labels on a valid line", async () => {
  const dataBase64 = (
    await sharp(
      Buffer.from(
        '<svg width="200" height="200"><rect x="2" y="2" width="196" height="196" stroke="black" fill="white"/><path stroke="black" stroke-width="3" d="M1 100H199"/></svg>'
      )
    )
      .png()
      .toBuffer()
  ).toString("base64");
  const views = { top: { dataBase64 }, front: { dataBase64 }, side: { dataBase64 } };
  const m = await makeTraceModel(
    views,
    { values: { width: 800, height: 800, depth: 800 } },
    {
      boundaries: [{ key: "seat_height", label: "座高", axis: "height", front: [500, 50, 950], side: [500, 50, 950] }]
    },
    "test",
    { width: 200, height: 200 }
  );
  const svg = renderNative(m);
  assert.equal(verifyNative(svg, m).views, 3);
  assert.throws(() => verifyNative(svg.replace(/座高 [0-9.]+/, "座高 9999"), m), /dimension text/);
  assert.throws(() => verifyNative(svg.replace(/(data-register-key="width"[^>]*>)[^<]+/, "$1wrong"), m));
});
test(
  "CAD round-trip checks envelope and number of bodies",
  { skip: process.env.DRAWING_CAD_EXPORT !== "1" },
  async () => {
    const cad = await exportDrawingCad(cabinet());
    assert.ok(cad.step.length > 10000 && cad.dxf.toString().includes("CIRCLE"));
  }
);
