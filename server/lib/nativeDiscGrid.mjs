import sharp from "sharp";
import { nativeLayout } from "../../shared/nativeCurveDimensions.mjs";
const median = (a) => {
  const v = [...a].sort((x, y) => x - y),
    m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
};
const gaps = (a) => a.slice(1).map((x, i) => x - a[i]);
function coherentRows(points, cols, rows, pitch) {
  const choices = [];
  for (const p of points) {
    const band = points.filter((q) => Math.abs(q[1] - p[1]) < pitch * 0.24).sort((a, b) => a[0] - b[0]);
    for (let i = 0; i <= band.length - cols; i++) {
      const row = band.slice(i, i + cols),
        steps = gaps(row.map((q) => q[0])),
        step = median(steps);
      if (step < pitch * 0.6 || step > pitch * 1.18 || steps.some((n) => Math.abs(n - step) > step * 0.42)) continue;
      const y = median(row.map((q) => q[1]));
      if (choices.every((r) => Math.abs(r.y - y) > pitch * 0.3)) choices.push({ y, row });
    }
  }
  choices.sort((a, b) => a.y - b.y);
  for (let i = 0; i <= choices.length - rows; i++) {
    const group = choices.slice(i, i + rows),
      dy = gaps(group.map((q) => q.y)),
      step = median(dy);
    if (step < pitch * 0.45 || step > pitch * 1.18 || dy.some((n) => Math.abs(n - step) > step * 0.25)) continue;
    if (group.some((q) => Math.abs(q.row[0][0] - group[0].row[0][0]) > pitch * 0.55)) continue;
    return group.map((r) => r.row);
  }
  return null;
}
function ratios(grid) {
  const hs = [],
    vs = [];
  for (const [r, row] of grid.entries())
    for (const [j, p] of row.entries()) {
      for (const [q, acc] of [
        [row[j - 1], hs],
        [grid[r - 1]?.[j], vs]
      ])
        if (q) acc.push((q[2] + p[2]) / Math.hypot(p[0] - q[0], p[1] - q[1]));
    }
  return { horizontal: median(hs), vertical: median(vs) };
}
export async function detectDiscGrid(buffer, cols, rows) {
  if (cols < 3 || rows < 2 || cols * rows > 140) return null;
  // Lazy WASM load: most furniture never needs a repeated-circle detector.
  const cv = await (await import("@techstark/opencv-js")).default;
  const {
    data,
    info: { width: w, height: h }
  } = await sharp(buffer)
    .rotate()
    .resize({ width: 850, height: 850, fit: "inside", withoutEnlargement: true })
    .removeAlpha()
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const mat = cv.matFromArray(h, w, cv.CV_8UC1, data),
    smooth = new cv.Mat(),
    circles = new cv.Mat();
  try {
    cv.GaussianBlur(mat, smooth, new cv.Size(5, 5), 1.1, 1.1, cv.BORDER_DEFAULT);
    const pitch = w / cols,
      passes = [];
    for (const threshold of [24, 22, 20, 18, 16, 14, 12]) {
      cv.HoughCircles(
        smooth,
        circles,
        cv.HOUGH_GRADIENT,
        1,
        Math.round(pitch * 0.6),
        65,
        threshold,
        Math.max(3, Math.round(pitch * 0.26)),
        Math.ceil(pitch * 0.54)
      );
      const p = circles.data32F,
        points = [];
      for (let i = 0; i < p.length; i += 3) points.push([p[i], p[i + 1], p[i + 2]]);
      const grid = coherentRows(points, cols, rows, pitch);
      if (grid) passes.push({ grid, threshold, ...ratios(grid) });
    }
    if (passes.length < 2) return null;
    const h0 = median(passes.map((p) => p.horizontal)),
      v0 = median(passes.map((p) => p.vertical));
    const stable = passes.filter((p) => Math.abs(p.horizontal - h0) < 0.055 && Math.abs(p.vertical - v0) < 0.06);
    if (stable.length < 2) return null;
    const best = stable.sort(
      (a, b) =>
        Math.abs(a.horizontal - h0) +
        Math.abs(a.vertical - v0) -
        Math.abs(b.horizontal - h0) -
        Math.abs(b.vertical - v0)
    )[0];
    return {
      cols,
      rows,
      photo: { width: w, height: h },
      circles: best.grid,
      horizontal: best.horizontal,
      vertical: best.vertical,
      thresholds: stable.map((p) => p.threshold)
    };
  } finally {
    mat.delete();
    smooth.delete();
    circles.delete();
  }
}
function gridParts(model, front) {
  const eligible = front.parts.filter((p) => {
    const [x, y, u, v] = p.box,
      r = (u - x) / (v - y);
    return (
      r > 0.65 &&
      r < 1.5 &&
      (p.shapes.some((q) => q.tag === "circle" || q.tag === "ellipse") ||
        /disc|disk|medallion|rosette|roundel|applique|ornament|motif/i.test(p.id))
    );
  });
  for (const start of eligible) {
    const d = start.box[2] - start.box[0],
      parts = eligible.filter((p) => Math.abs(p.box[2] - p.box[0] - d) < d * 0.15);
    if (parts.length < 8) continue;
    const bands = [];
    for (const p of parts.sort((a, b) => a.box[1] + a.box[3] - (b.box[1] + b.box[3]))) {
      const y = (p.box[1] + p.box[3]) / 2;
      let band = bands.find((b) => Math.abs(b.y - y) < d * 0.38);
      if (!band) {
        band = { y, parts: [] };
        bands.push(band);
      }
      band.parts.push(p);
    }
    if (bands.length < 2 || bands[0].parts.length < 3 || bands.some((b) => b.parts.length !== bands[0].parts.length))
      continue;
    return bands.map((b) => b.parts.sort((a, b) => a.box[0] - b.box[0]));
  }
  return null;
}
const asCircles = (g) =>
  g.map((row) => row.map(({ box: b }) => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2, (b[2] - b[0]) / 2]));
export function applyDrawingIntent(model, intent = {}) {
  const binding = (pattern) => model.bindings.find((b) => pattern.test(b.part) && b.axis === "height");
  const set = (b, n) => {
    const p = model.parameters.find((p) => p.key === b?.key);
    if (p && n > 0) {
      p.value = n;
      p.source = "edited";
      p.basis = "项目已确认的设计尺寸";
    }
    return p;
  };
  set(binding(/countertop|worktop/), intent.countertop_height_mm);
  const base = binding(/plinth|toe_kick/);
  const support = set(base, intent.plinth_height_mm);
  if (support) {
    const scene = nativeLayout(model).front;
    const b = scene.parts.find((p) => p.id === base.part);
    const bodyBinding = binding(/^(carcass|cabinet_body|case_body)$/);
    const body = scene.parts.find((p) => p.id === bodyBinding?.part);
    if (
      body &&
      b &&
      Math.abs(body.original[3] - b.original[1]) < 0.2 &&
      body.original[1] < 0.2 &&
      Math.abs(b.original[3] - scene.size[1]) < 0.2
    ) {
      const param = model.parameters.find((p) => p.key === bodyBinding.key);
      param.value = scene.size[1] - support.value;
      param.source = "derived";
      param.formula = ["-", "height", support.key];
    }
  }
}
async function reviewShelfLevels(model, photo, detected, intent) {
  const levels = model.bindings.filter((b) => b.kind === "elevation" && /shelf/.test(b.part));
  const top = intent.upper_frame_height_mm,
    counter = intent.countertop_height_mm;
  if (!top || !counter || !levels.length || levels.length !== intent.shelf_count) return;
  const { width: w, height: h } = detected.photo;
  const g = await sharp(photo).rotate().resize(w, h, { fit: "fill" }).removeAlpha().greyscale().raw().toBuffer();
  const row = detected.circles[0],
    left = Math.round(row[0][0]),
    right = Math.round(row.at(-1)[0]),
    xs = [];
  for (let x = left; x <= right; x += 2) xs.push(x);
  const level = (y) => median(xs.map((x) => g[y * w + x])),
    bg = level(0);
  const topY = Array.from({ length: h - 2 }, (_, i) => i + 1).find((y) => bg - level(y) > 32 && bg - level(y + 1) > 32);
  if (!topY) return;
  const ry = median(row.map((p) => p[1])),
    rad = median(row.map((p) => p[2]));
  const grad = (y) => median(xs.map((x) => g[(y + 1) * w + x] - g[(y - 1) * w + x]));
  const rangeY = (a, b) =>
    Array.from({ length: Math.max(0, Math.floor(b) - Math.ceil(a) + 1) }, (_, i) => i + Math.ceil(a)).filter(
      (y) => y > 1 && y < h - 2
    );
  const edge = rangeY(ry - 1.9 * rad, ry - 0.75 * rad).sort((a, b) => Math.abs(grad(b)) - Math.abs(grad(a)))[0];
  if (!edge || Math.abs(grad(edge)) < 9 || edge - topY < 40) return;
  const span = edge - topY,
    candidates = [];
  for (const y of rangeY(topY + span * 0.15, edge - span * 0.16)) {
    const enter = -grad(y);
    if (enter < 8) continue;
    const exit = Math.max(...rangeY(y + 2, y + span * 0.082).map(grad));
    if (exit < 8) continue;
    candidates.push({ y, score: Math.min(enter, exit) });
  }
  const peaks = [];
  for (const p of candidates.sort((a, b) => b.score - a.score))
    if (peaks.every((q) => Math.abs(q.y - p.y) > span * 0.12)) peaks.push(p);
  if (peaks.length < levels.length) return;
  const select = peaks.slice(0, levels.length).sort((a, b) => a.y - b.y);
  const params = levels.map((b) => model.parameters.find((p) => p.key === b.key)).sort((a, b) => b.value - a.value);
  const saved = params.map((p) => ({ ...p })),
    audit = [];
  for (const [i, p] of params.entries()) {
    const value = Math.round(counter + (top * (edge - select[i].y)) / span);
    if (p.source === "edited") continue;
    p.value = value;
    p.source = "estimated";
    p.basis = "已知上架高度与照片层板横边比例";
    p.measurement = {
      method: "parallel_ratio",
      plane: "上架正面",
      reference_mm: top,
      anchor: [topY, edge],
      target: select[i].y
    };
    audit.push({
      method: "shelf_edge",
      key: p.key,
      reference: "upper_frame_height",
      before_mm: saved[i].value,
      observed_mm: value,
      after_mm: value,
      status: "calibrated",
      residual: 0,
      edge_y_px: select[i].y,
      top_y_px: topY,
      counter_y_px: edge,
      summary: p.label + "：上架原照横边复核 " + value + " mm"
    });
  }
  try {
    nativeLayout(model);
  } catch {
    params.forEach((p, i) => Object.assign(p, saved[i]));
    return;
  }
  const superseded = model.photo_audit.filter((r) => audit.some((q) => q.key === r.key));
  model.photo_audit = model.photo_audit.filter((r) => !superseded.includes(r)).concat(audit);
  model.limitations = model.limitations
    .filter((s) => !superseded.some((r) => r.summary === s))
    .concat(audit.map((r) => r.summary));
}
export async function auditDiscGrid(model, photo, intent = {}) {
  const layout = nativeLayout(model),
    grid = gridParts(model, layout.front);
  if (!grid && !intent.front_disc_columns) return false;
  const cols = intent.front_disc_columns || grid[0].length,
    rows = intent.front_disc_rows || grid?.length;
  if (!Number.isInteger(cols) || !Number.isInteger(rows)) return false;
  const detected = await detectDiscGrid(photo, cols, rows);
  const record = { method: "circle_grid", key: "circle_grid", status: "review", rows, cols };
  if (!grid || grid.length !== rows || grid[0].length !== cols || !detected) {
    record.summary = "圆饰排布 " + cols + "×" + rows + "：原照或矢量圆阵未能完整对应，须复核。";
  } else {
    const before = ratios(asCircles(grid));
    const cx = grid[0].map((p) => (p.box[0] + p.box[2]) / 2),
      cy = grid.map((row) => (row[0].box[1] + row[0].box[3]) / 2);
    const pitchX = median(gaps(cx)),
      pitchY = median(gaps(cy));
    const ids = grid.flat().map((p) => p.id);
    const W = layout.front.size[0],
      H = layout.front.size[1];
    const parents = layout.front.parts.filter(
      (p) => !ids.includes(p.id) && /door|cabinet_body|carcass|panel|facade/i.test(p.id)
    );
    const upper = cy[0],
      lower = cy.at(-1);
    const carriers = cx.map(
      (x) =>
        parents
          .filter((p) => p.box[0] < x && x < p.box[2] && p.box[1] < upper && p.box[3] > lower)
          .sort((a, b) => a.box[2] - a.box[0] - (b.box[2] - b.box[0]))[0]
    );
    const top = Math.max(0, upper - pitchY / 2, ...carriers.filter(Boolean).map((p) => p.box[1]));
    const bottom = Math.min(H, lower + pitchY / 2, ...carriers.filter(Boolean).map((p) => p.box[3]));
    const vy = Math.min(0.98, detected.vertical),
      hx = Math.min(0.98, detected.horizontal);
    const dia = Math.floor(Math.min((bottom - top - 2) / (1 + (rows - 1) / vy), pitchY * vy, pitchX * hx));
    const columns = cx.map((x, i) => {
      const group = cx.map((_, j) => j).filter((j) => carriers[j] === carriers[i]);
      const center = (cx[group[0]] + cx[group.at(-1)]) / 2;
      return {
        origin: center / W,
        offset: group.indexOf(i) - (group.length - 1) / 2,
        lo: (carriers[i]?.box[0] || 0) / W,
        hi: (carriers[i]?.box[2] || W) / W
      };
    });
    const maxPitch = Math.min(
      ...columns
        .filter((c) => c.offset !== 0)
        .map(
          (c) => (c.offset > 0 ? (c.hi - c.origin) * W - dia / 2 : (c.origin - c.lo) * W - dia / 2) / Math.abs(c.offset)
        )
    );
    const sx = Math.floor(Math.min(maxPitch, (pitchX * 2 + dia / hx) / 3) * 10) / 10,
      sy = Math.floor((dia / vy) * 10) / 10;
    const saved = { bindings: model.bindings, parameters: model.parameters };
    const obsolete = model.bindings.filter((b) => ids.includes(b.part) && ["width", "height"].includes(b.axis));
    const replaced = new Set(obsolete.map((b) => b.key));
    const diameter = obsolete.find((b) => b.axis === "width")?.key || "photo_grid_diameter",
      pitchXKey = "photo_grid_pitch_x",
      pitchYKey = "photo_grid_pitch_y";
    const keys = [diameter, pitchXKey, pitchYKey];
    if (
      dia > 0 &&
      sx >= dia &&
      sy >= dia &&
      !saved.parameters.some((p) => keys.includes(p.key) && !replaced.has(p.key))
    ) {
      model.disc_grid = {
        ids,
        cols,
        rows,
        columns,
        diameter,
        pitchX: pitchXKey,
        pitchY: pitchYKey,
        centerY: (top + bottom) / (2 * H),
        top: top / H,
        bottom: bottom / H
      };
      const first = grid[0][0].id;
      const pairs = [
        { key: diameter, label: "圆饰直径", value: dia, axis: "width" },
        { key: pitchXKey, label: "圆饰水平中心距", value: sx, axis: "width", neighbor: grid[0][1].id },
        { key: pitchYKey, label: "圆饰竖向中心距", value: sy, axis: "height", neighbor: grid[1][0].id }
      ];
      model.parameters = [
        ...saved.parameters.filter((p) => !replaced.has(p.key)),
        ...pairs.map(({ key, label, value }) => ({
          key,
          label,
          value,
          unit: "mm",
          source: "estimated",
          basis: "原照圆阵及门面净空约束"
        }))
      ];
      model.bindings = [
        ...saved.bindings.filter((b) => !replaced.has(b.key)),
        ...pairs.map(({ key, axis, neighbor }) => ({
          key,
          axis,
          primary: "front",
          part: first,
          kind: neighbor ? "pitch" : "span",
          grid: true,
          neighbor
        }))
      ];
      try {
        nativeLayout(model);
      } catch {
        delete model.disc_grid;
        Object.assign(model, saved);
      }
    }
    const after = ratios(asCircles(gridParts(model, nativeLayout(model).front)));
    Object.assign(record, {
      photo_horizontal: detected.horizontal,
      photo_vertical: detected.vertical,
      before,
      after,
      thresholds: detected.thresholds,
      photo: detected.photo,
      circles: detected.circles
    });
    record.status =
      Math.max(Math.abs(after.horizontal - detected.horizontal), Math.abs(after.vertical - detected.vertical)) > 0.06
        ? "review"
        : "consistent";
    record.summary =
      "圆饰 " +
      cols +
      "×" +
      rows +
      "；直径/水平中心距：照片 " +
      detected.horizontal.toFixed(3) +
      "，图纸 " +
      after.horizontal.toFixed(3) +
      (record.status === "review" ? "，间距待复核" : "");
  }
  model.photo_audit.push(record);
  model.limitations.push(record.summary);
  if (detected) await reviewShelfLevels(model, photo, detected, intent);
  return true;
}
