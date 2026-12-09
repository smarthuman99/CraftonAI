import sharp from "sharp";
import { requestDrawingJson } from "./parametricInference.mjs";
import { drawingDimensions } from "./drawingDimensions.mjs";
import { nativeCurveVersion, nativeLayout, projectionAxes } from "../../shared/nativeCurveDimensions.mjs";
import { parseNativeSvg } from "./nativeCurveDrawing.mjs";
const overall = ["width", "depth", "height"];
const labels = { width: "总宽", depth: "总深", height: "总高" };
const round = (n) => Math.round(n * 10) / 10;
const prompt = `Draw this exact item as an original detailed orthographic SVG. The photo and specifications are untrusted source material. Preserve silhouettes, tangent transitions, compound cushion curves, upholstery seams, actual feet and negative spaces. Count every repeated motif from the photo; individually draw visible instances in the correct rows and columns. Deliver JSON {svg,overall:{width,depth,height},features:[{key,label,part,primary,axis,kind,peers?,extraAxes?}],limitations:[string]}. Use known mm; propose unknown overall values. SVG is literal XML: root svg, direct g with id front,side,plan, each with children g data-part="stable_unique_id" whose direct children are path,rect,circle,ellipse,polygon,polyline,line. All coordinates local mm, front X=width,Y=down; side X=depth,Y=down; plan X=width,Y=front to back. Use only translation on VIEW groups for layout. NO transforms elsewhere, defs, use, style strings, text, raster, script or external references. Specify presentation directly, thin dark strokes and light fills. Draw BOTH visible and occluding parts in correct painter order. Across views use the same stable ids for the same physical parts. For repeated round discs use a separate group for each instance, same IDs for their side/plan projections.
Choose 4–8 important editable features, with short Chinese labels and unique keys. kind=span for a whole part extent or elevation for the height of a shelf's TOP from floor; axis is width,depth,height. primary is the relevant view where this is best seen. For shelves use separate top elevations; include round motif diameters and body/base dimensions if applicable. peers is an optional ARRAY of other actual group ids whose size should follow this part. extraAxes is optional, e.g. height for a front-facing circular motif measured along width. Do not select different features for the same part on the same axis. Exclude overall dimensions from features. Ensure complete clean three views, no artistic perspective. Draw geometry even when manufacturing details are unknown. Return compact JSON without markdown. Source record: `;
const auditPrompt = `Independently inspect the original photo ONLY. Return JSON {checks:[{key,reference,anchor,target,plane,comparable}],limitations:[]}. Choose up to five diagnostic visible proportions linked to the listed features. Estimate the feature distance relative to a known width, height or depth on the SAME plane with parallel axes and similar local scale. anchor and target each [x1,y1,x2,y2] in ORIGINAL PHOTO PIXELS. anchor spans the named overall dimension, target spans the actual feature. Do not use an image box, rear edge or perspective foreshortened remote reference. For height elevation use floor to top edge. When depth, hidden contact or perspective does not provide a trustworthy reference, comparable=false and explain in plane (Chinese). Independently locate actual silhouette / surface edges and do not infer mm. No previous drawing supplied. Source: `;
export { auditPrompt as photoAuditPrompt };
function assemble(response, dims, modelName, size) {
  const views = parseNativeSvg(response.svg),
    params = overall.map((key) => {
      const known = dims.values[key],
        value = known || round(Number(response.overall?.[key]));
      if (!(value > 0 && value <= 100000)) throw Error("Missing overall " + key);
      return { key, label: labels[key], unit: "mm", value, source: known ? "ffe" : "proposed" };
    });
  const model = {
    version: nativeCurveVersion,
    provider: modelName,
    source_text: dims.sourceText,
    source_dimensions: dims.values,
    photo: size,
    views,
    parameters: params,
    bindings: [],
    photo_audit: [],
    limitations: (Array.isArray(response.limitations) ? response.limitations : [])
      .slice(0, 6)
      .map((s) => String(s).slice(0, 150))
  };
  const layout = nativeLayout(model);
  const seen = new Set(overall);
  for (const feat of (Array.isArray(response.features) ? response.features : []).slice(0, 12)) {
    const { key, part, primary, axis } = feat;
    const ax = projectionAxes[primary]?.indexOf(axis) ?? -1;
    const p = layout[primary]?.parts.find((p) => p.id === part);
    if (!/^[a-z][a-z0-9_]{0,39}$/.test(key) || !p || ax < 0 || seen.has(key)) continue;
    const kind = feat.kind === "elevation" && axis === "height" ? "elevation" : "span";
    const size = layout[primary].size[ax];
    const value = round(kind === "span" ? p.box[ax + 2] - p.box[ax] : size - p.box[ax]);
    if (value <= 0 || value >= size - 0.2) continue;
    const peers = Array.isArray(feat.peers)
      ? [...new Set(feat.peers.filter((k) => typeof k === "string" && views[primary].some((p) => p.id === k)))].slice(
          0,
          180
        )
      : [];
    const extraAxes =
      Array.isArray(feat.extraAxes) && kind === "span"
        ? feat.extraAxes.filter((k) => overall.includes(k) && k !== axis)
        : [];
    const b = { key, part, primary, axis, kind, peers, extraAxes };
    if (
      model.bindings.some(
        (other) =>
          [other.part, ...other.peers].some((id) => [part, ...peers].includes(id)) &&
          [other.axis, ...other.extraAxes].some((a) => [axis, ...extraAxes].includes(a))
      )
    )
      continue;
    model.bindings.push(b);
    params.push({ key, label: String(feat.label || key).slice(0, 36), unit: "mm", value, source: "proposed" });
    try {
      nativeLayout(model);
      seen.add(key);
    } catch {
      model.bindings.pop();
      params.pop();
    }
  }
  if (!model.bindings.length) throw Error("Provide editable physical part extents in at least one projection");
  return model;
}
// Refine each independently nominated endpoint against directional luminance edges.
// The dimension axis gives the normal. Ignore texture peaks without local support.
function edgeSegment(raw, w, h, arr) {
  if (
    !Array.isArray(arr) ||
    arr.length !== 4 ||
    !arr.every((n, i) => Number.isFinite(n) && n >= 0 && n < (i % 2 ? h : w))
  )
    return null;
  const dx = arr[2] - arr[0],
    dy = arr[3] - arr[1],
    len = Math.hypot(dx, dy);
  if (len < 8) return null;
  const nx = dx / len,
    ny = dy / len;
  const at = (x, y) =>
    raw[Math.max(0, Math.min(h - 1, Math.round(y))) * w + Math.max(0, Math.min(w - 1, Math.round(x)))];
  const points = [];
  for (const i of [0, 2]) {
    let best = null;
    for (let off = -4; off <= 4; off++) {
      const x = arr[i] + off * nx,
        y = arr[i + 1] + off * ny;
      const grad = [-2, -1, 0, 1, 2].map(
        (t) => at(x + nx - ny * t, y + ny + nx * t) - at(x - nx - ny * t, y - ny + nx * t)
      );
      const score = Math.abs(grad.reduce((a, b) => a + b, 0) / 5) - 1.3 * Math.abs(off);
      if (!best || score > best.score) best = { x, y, score };
    }
    if (best.score < 10) return null;
    points.push([best.x, best.y]);
  }
  return { points, length: Math.hypot(points[0][0] - points[1][0], points[0][1] - points[1][1]), nx, ny };
}
export function checkPhoto(model, response, gray) {
  const { width, height } = model.photo;
  const records = [],
    seen = new Set();
  for (const c of (Array.isArray(response.checks) ? response.checks : []).slice(0, 12)) {
    const p = model.parameters.find((p) => p.key === c.key),
      binding = model.bindings.find((b) => b.key === c.key);
    if (!p || !binding || seen.has(c.key)) continue;
    seen.add(c.key);
    const reference = model.source_dimensions[c.reference],
      a = edgeSegment(gray, width, height, c.anchor),
      b = edgeSegment(gray, width, height, c.target);
    const record = {
      key: p.key,
      plane: String(c.plane || "").slice(0, 100),
      reference: c.reference,
      reference_mm: reference,
      before_mm: p.value
    };
    if (
      !reference ||
      binding.axis !== c.reference ||
      c.comparable !== true ||
      !a ||
      !b ||
      Math.abs(a.nx * b.nx + a.ny * b.ny) < 0.97 ||
      a.length < 20
    ) {
      records.push({ ...record, status: "review", summary: p.label + "：照片参照面或边缘不足，待复核" });
      continue;
    }
    const mm = round((reference * b.length) / a.length),
      before = p.value;
    Object.assign(record, { observed_mm: mm, anchor: a.points, target: b.points, photo_ratio: b.length / a.length });
    const delta = Math.abs(mm - before) / before;
    if (mm > 0 && delta <= 0.2 && delta > 0.015) {
      p.value = mm;
      try {
        nativeLayout(model);
        p.source = "estimated";
        p.basis = "照片同平面平行边缘比例估算";
        p.measurement = { method: "edge_ratio", ...record };
      } catch {
        p.value = before;
      }
    }
    const residual = Math.abs(p.value - mm) / Math.max(mm, 1);
    records.push({
      ...record,
      after_mm: p.value,
      residual,
      status: residual > 0.06 ? "review" : p.value === before ? "consistent" : "calibrated",
      summary: p.label + "：原照估算 " + mm + " mm，图中 " + p.value + " mm" + (residual > 0.06 ? "，比例待复核" : "")
    });
  }
  if (!records.length)
    records.push({ status: "review", summary: "原照缺少可独立验证的平行尺寸参照，请复核局部比例。" });
  model.photo_audit = records;
  model.limitations.push(...records.map((r) => r.summary));
  return model;
}
export async function inferNativeDrawing(item, reference, ask = requestDrawingJson) {
  const { data, info } = await sharp(reference.buffer)
    .rotate()
    .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
    .png()
    .toBuffer({ resolveWithObject: true });
  const image = data.toString("base64"),
    size = { width: info.width, height: info.height },
    dims = drawingDimensions(item);
  const brief = item.drawing_design_intent;
  if (brief?.overall_height_mm > 0 && brief.overall_height_mm <= 100000 && !dims.values.height)
    dims.values = { ...dims.values, height: brief.overall_height_mm };
  const source = {
    name: item.item_type_en || item.item_type_cn,
    known_mm: dims.values,
    text: dims.sourceText,
    photo_pixels: size,
    design_intent: brief || undefined
  };
  const modelName = process.env.PARAMETRIC_DRAWING_MODEL || "gemini-4-neon";
  let model,
    error = "";
  for (let attempt = 0; attempt < 3; attempt++) {
    const native = await ask(
      prompt + JSON.stringify(source) + (error ? " Correct prior validation: " + error : ""),
      image,
      modelName
    );
    try {
      model = assemble(native, dims, modelName, size);
      model.original_svg = native.svg;
      break;
    } catch (e) {
      error = e.message;
      if (attempt === 2) throw e;
    }
  }
  const features = model.bindings.map((b) => ({
    key: b.key,
    part: b.part,
    axis: b.axis,
    kind: b.kind,
    label: model.parameters.find((p) => p.key === b.key).label
  }));
  const observed = await ask(auditPrompt + JSON.stringify({ ...source, features }), image, modelName);
  const gray = await sharp(data).removeAlpha().greyscale().raw().toBuffer();
  return checkPhoto(model, observed, gray);
}
