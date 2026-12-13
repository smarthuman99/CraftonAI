import { Path2D, PathOp, FillType, DOMMatrix } from "@napi-rs/canvas";
import { classifyFurniture, reviewError } from "./furnitureRouting.mjs";
import { measureFurniture } from "./photoGeometry.mjs";
import { buildSolids } from "./furnitureSolids.mjs";
import { inferPngTrace, splitAdaptiveViews, traceView } from "./pngTraceDrawing.mjs";
import { drawingGeometry, validateDrawingModel } from "../../shared/parametricDrawing.mjs";
import { nativeLayout } from "../../shared/nativeCurveDimensions.mjs";
import { drawingDimensions, drawingViewDimensions } from "./drawingDimensions.mjs";
const val = (m) => Object.fromEntries(m.parameters.map((p) => [p.key, p.value]));
const median = (xs) => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)];
// Extract only nonstructural linework. Never use generated text or linework as an FF&E ruler.
export async function addInkDetail(model, image, analysis, m) {
  const views = await splitAdaptiveViews(image, m.dims);
  const { shape, w, h, pad, data } = await traceView(views.front),
    p = val(model);
  if (p.disc_columns) {
    const outlines = shape.toSVGString().match(/M[^M]+/g) || [];
    const rings = [];
    for (const contour of outlines) {
      const [x, y, u, v] = new Path2D(contour).computeTightBounds();
      if (
        u - x < (w * 0.52) / p.disc_columns ||
        u - x > (w * 1.13) / p.disc_columns ||
        (v - y) / (u - x) < 0.62 ||
        (v - y) / (u - x) > 1.5
      )
        continue;
      let group = rings.find((g) => Math.abs(x + u - g.x) + Math.abs(y + v - g.y) < (u - x) * 0.12);
      if (!group) {
        group = { x: x + u, y: y + v, ds: [] };
        rings.push(group);
      }
      group.ds.push(u - x);
    }
    const doubles = rings.filter((g) => g.ds.length >= 3);
    if (doubles.length >= p.disc_columns * p.disc_rows * 0.7) {
      const ratio = median(
        doubles.map((g) => {
          const ds = g.ds.sort((a, b) => a - b);
          return (ds[0] + ds[1]) / (ds.at(-1) + ds.at(-2));
        })
      );
      if (ratio > 0.72 && ratio < 0.99) model.ringRatio = ratio;
    }
    model.linework_grid = {
      detected: rings.filter((g) => g.ds.length >= 2).length,
      expected: p.disc_columns * p.disc_rows
    };
    if (model.linework_grid.detected !== model.linework_grid.expected)
      model.limitations.push("AI 线稿圆饰数量有分歧，使用设计阵列");
  }
  if (
    !p.shelf_1_height ||
    !Array.isArray(analysis.observation.details) ||
    !analysis.observation.details.some((q) => /faucet|tap|水龙头/i.test(String(q?.id) + q?.label))
  )
    return;
  const coverage = (y) => {
    let s = 0;
    for (let x = 0; x < w; x++) if (data[y * w + x] < 185) s++;
    return s / w;
  };
  const rows = Array.from({ length: h }, (_, i) => i);
  const counter = rows.find((y) => y > h * 0.17 && y < h * 0.82 && coverage(y) > 0.94);
  if (!counter) return;
  const lower = rows.filter((y) => y < counter - h * 0.11 && coverage(y) > 0.52).at(-1);
  if (!lower || counter - lower < 20) return;
  const top = lower + 4,
    bottom = counter - 2;
  const active = [];
  for (let x = Math.floor(0.15 * w); x < w * 0.85; x++) {
    let n = 0;
    for (let y = top; y < bottom; y++) if (data[y * w + x] < 175) n++;
    if (n > (bottom - top) * 0.1 && n < (bottom - top) * 0.94) active.push(x);
  }
  if (active.length < 4) return;
  const x = active[0] - 4,
    right = active.at(-1) + 4;
  if (right - x > w * 0.23) return;
  const box = new Path2D();
  box.rect(x + pad, top + pad, right - x, bottom - top);
  const ink = new Path2D(shape);
  ink.setFillType(FillType.EvenOdd);
  ink.op(box, PathOp.Intersect);
  const [l, t, u, b] = ink.computeTightBounds();
  if (b - t < 10 || u - l < 4) return;
  ink.transform(new DOMMatrix([1, 0, 0, 1, -l, -t]));
  const path = ink.toSVGString();
  if (!path || path.length > 60000) return;
  const scale = Math.min(p.width / w, ((p.shelf_1_height - p.shelf_thickness - p.countertop_height) * 0.86) / (b - t));
  model.inkDetail = { path, left: l / w, scale, height: (b - t) * scale };
  model.limitations.push("配件线稿仅为造型参考，开孔与安装尺寸待确认");
}

export async function designFurniture(item, ref, analysis, measurement, generated, ask) {
  const { routing: r } = analysis;
  if (r.mode === "review" && r.confidence < 0.72)
    throw reviewError("Low confidence furniture category. Review the source photo.");
  if (["trace", "review"].includes(r.mode)) {
    const model = await inferPngTrace(item, ref, generated, ask, analysis);
    model.routing = r;
    model.adaptive = true;
    for (const p of model.parameters) {
      if (["ffe", "edited"].includes(p.source)) {
        p.locked = true;
        continue;
      }
      const k = p.key,
        x = measurement.values[k];
      if (!x || Math.abs(x / p.value - 1) > 0.15) continue;
      const before = p.value;
      p.value = x;
      try {
        nativeLayout(model);
      } catch {
        p.value = before;
        continue;
      }
      p.source = "estimated";
      p.measurement = measurement.measurements[k];
    }
    const keys = new Set(model.parameters.map((p) => p.key));
    model.photo_audit = measurement.audit.filter((b) => keys.has(b.key));
    model.unbound = analysis.observation.parameters
      .filter((p) => p && !keys.has(p.key))
      .map((p) => String(p.label).slice(0, 24))
      .slice(0, 25);
    model.limitations.push(...measurement.limits);
    if (model.unbound.length) model.limitations.push("缺少跨视图依据，未绑定：" + model.unbound.join("、"));
    if (r.mode === "review") model.limitations.push("未匹配家具类别，轮廓需人工复核");
    model.trace_baseline = val(model);
    if (measurement.known.seatHeight && !keys.has("seat_height"))
      model.limitations.push("FF&E 座高未匹配到两个可见边界，请确认");
    if (!measurement.known.height) {
      model.limitations.push("总高度为模型提案，需确认");
    }
    nativeLayout(model);
    return model;
  }
  const solid = buildSolids(analysis, measurement);
  if (r.mode === "hybrid" && generated) {
    try {
      await addInkDetail(solid, generated, analysis, measurement);
    } catch (error) {
      if (error.code !== "DRAWING_LAYOUT_REVIEW") throw error;
      solid.limitations.push("装饰线稿无法可靠分离，仅输出部件模型");
    }
  }
  const keys = new Set(solid.parameters.map((p) => p.key));
  solid.unbound = analysis.observation.parameters
    .filter((p) => p && !keys.has(p.key))
    .map((p) => String(p.label).slice(0, 24));
  if (solid.unbound.length) solid.limitations.push("未绑定：" + solid.unbound.join("、"));
  if (measurement.grid) {
    const v = val(solid);
    for (const [key, ratio] of [
      ["pitch_x", measurement.grid.x],
      ["pitch_z", measurement.grid.z]
    ]) {
      const best = Math.round((v.disc_diameter / ratio) * 10) / 10;
      if (
        Math.abs(v.disc_diameter / v[key] - ratio) <= 0.06 ||
        best >= v[key] ||
        best < v.disc_diameter + (v.door_gap || 0)
      )
        continue;
      const candidate = structuredClone(solid);
      candidate.parameters.find((p) => p.key === key).value = best;
      try {
        validateDrawingModel(candidate);
      } catch {
        continue;
      }
      solid.parameters.find((p) => p.key === key).photo_option = { pitch: best, diameter: v.disc_diameter };
    }
    if (
      Math.abs(v.disc_diameter / v.pitch_x - measurement.grid.x) > 0.06 ||
      Math.abs(v.disc_diameter / v.pitch_z - measurement.grid.z) > 0.06
    )
      solid.limitations.unshift("圆饰比例与原照有差异，优先保证外形尺寸、圆形和门扇边界");
  }
  return validateDrawingModel(solid);
}

export async function inferAdaptiveDrawing(item, reference, getLinework, ask) {
  const analysis = await classifyFurniture(item, reference, ask);
  if (analysis.routing.confidence < 0.72) throw reviewError("Furniture identity needs review.");
  const m = await measureFurniture(item, analysis);
  const image = analysis.routing.mode === "solid" ? null : await getLinework(analysis.routing);
  return designFurniture(item, reference, analysis, m, image, ask);
}

export function checkDesign(model, item) {
  const dims = drawingViewDimensions(drawingDimensions(item)),
    p = val(model),
    report = { route: model.routing.mode, family: model.routing.family, review: [], checks: [] };
  if (dims.issues?.length) throw reviewError("Conflicting source dimensions");
  const intent = item.drawing_design_intent || {};
  for (const [k, source] of Object.entries({
    countertop_height: "countertop_height_mm",
    plinth_height: "plinth_height_mm",
    height: "overall_height_mm",
    disc_columns: "front_disc_columns",
    disc_rows: "front_disc_rows",
    upper_height: "upper_frame_height_mm"
  })) {
    if (intent[source] && intent[source] !== p[k]) throw reviewError("Confirmed feature mismatch: " + k);
  }
  for (const k of ["width", "height", "depth"]) {
    if (dims.values[k] && Math.abs(dims.values[k] - p[k]) > 0.01) throw reviewError("FF&E conflict " + k);
    if (!dims.values[k] && model.parameters.find((x) => x.key === k)?.source === "proposed") report.review.push(k);
  }
  if (model.parts) {
    const { instances, gaps } = drawingGeometry(model);
    report.clearances = gaps;
    const discs = instances.filter((n) => n.part.kind === "front_disc");
    if (discs.length !== model.routing.counts.columns * model.routing.counts.rows)
      throw reviewError("Unexpected ornament count");
    if (instances.filter((n) => n.part.role === "shelf").length !== model.routing.counts.shelves)
      throw reviewError("Unexpected shelf count");
    if (instances.filter((n) => n.part.id.startsWith("door_")).length !== model.routing.counts.doors)
      throw reviewError("Unexpected door count");
    report.discs = discs.length;
  }
  for (const a of model.photo_audit || []) {
    if (a.method === "circle_grid" && p.disc_diameter) {
      if (a.holdout) report.grid_holdout = { n: a.holdout.n, rms_px: a.holdout.rms_px, max_px: a.holdout.max_px };
      for (const [pitch, ratio] of [
        ["pitch_x", a.photo_horizontal],
        ["pitch_z", a.photo_vertical]
      ]) {
        const drawn = p.disc_diameter / p[pitch];
        report.checks.push({ pitch, photo: ratio, drawn });
        if (Math.abs(drawn - ratio) > 0.06) report.review.push(pitch);
      }
    } else if (p[a.key] && a.observed_mm) {
      report.checks.push({ key: a.key, observed: a.observed_mm, drawn: p[a.key] });
      if (Math.abs(p[a.key] / a.observed_mm - 1) > 0.06) report.review.push(a.key);
    }
  }
  report.review.push(...model.limitations);
  report.reference_only = true;
  return report;
}
