import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { detectDiscGrid } from "./nativeDiscGrid.mjs";
import { resolveDrawingEvidence } from "./parametricInference.mjs";
import { drawingInputs } from "./furnitureRouting.mjs";

// Fit only the four corner centres. None of the remaining centres participate
// in this projective fit. It measures repeat regularity, not absolute scale.
export function gridHoldout(grid) {
  const rows = grid.length,
    cols = grid[0].length;
  const [a, b, c, d] = [grid[0][0], grid[0].at(-1), grid.at(-1).at(-1), grid.at(-1)[0]];
  const sub = (p, q) => [p[0] - q[0], p[1] - q[1]],
    cross = (p, q) => p[0] * q[1] - p[1] * q[0];
  const u = sub(b, c),
    v = sub(d, c),
    k = sub(sub(a, b), sub(d, c)),
    den = cross(u, v);
  if (Math.abs(den) < 1) return null;
  const g = cross(k, v) / den,
    h = cross(u, k) / den,
    points = [];
  for (const [i, row] of grid.entries())
    for (const [j, p] of row.entries()) {
      if ((!i || i === rows - 1) && (!j || j === cols - 1)) continue;
      const x = j / (cols - 1),
        y = i / (rows - 1),
        z = 1 + g * x + h * y;
      if (z <= 0) return null;
      const q = [0, 1].map((t) => (a[t] + (b[t] * (1 + g) - a[t]) * x + (d[t] * (1 + h) - a[t]) * y) / z);
      points.push({ observed: p.slice(0, 2), projected: q, error: Math.hypot(...sub(p, q)) });
    }
  if (!points.length) return null;
  return {
    n: points.length,
    rms_px: Math.sqrt(points.reduce((s, p) => s + p.error ** 2, 0) / points.length),
    max_px: Math.max(...points.map((p) => p.error)),
    points
  };
}

const worker = fileURLToPath(new URL("../geometry/photo_measure.py", import.meta.url));
function computerVision(req) {
  return new Promise((resolve) => {
    const p = execFile(
      process.env.DRAWING_PYTHON || (process.platform === "win32" ? "python" : "python3"),
      ["-I", worker],
      { timeout: 20000, windowsHide: true, maxBuffer: 1000000 },
      (err, s) => {
        try {
          if (!err) return resolve(JSON.parse(s));
        } catch {}
        resolve({ values: {}, evidence: {}, unavailable: true });
      }
    );
    p.stdin.on("error", () => {});
    p.stdin.end(JSON.stringify(req));
  });
}
export async function measureFurniture(item, analysis) {
  const { known, dims, intent } = drawingInputs(item),
    { routing, observation: obs, photo, data } = analysis;
  const limits = [],
    values = {},
    measurements = {},
    audit = [];
  const parameters = obs.parameters.filter(
    (p) =>
      p &&
      /^[a-z][a-z0-9_]{0,39}$/.test(p.key) &&
      typeof p.label === "string" &&
      Number.isFinite(p.value) &&
      p.value > 0 &&
      p.value <= 100000
  );
  const proposed = Object.fromEntries(parameters.map((p) => [p.key, p.value]));
  for (const p of parameters) {
    if (!p.measurement || known[p.key]) continue;
    try {
      // Only FF&E lengths (or explicit design intent) may be used as rulers.
      const m = p.measurement;
      if ((m.rectangle ? m.rectangle.axes : [m.reference]).some((k) => !known[k])) continue;
      const tmp = resolveDrawingEvidence(
        {
          parameters: [
            { ...p, unit: "mm" },
            ...["width", "height", "depth"]
              .filter((k) => !known[k] && k !== p.key)
              .map((key) => ({ key, label: key, value: proposed[key], unit: "mm" }))
          ]
        },
        { values: known },
        photo
      )[0];
      if (tmp.source === "estimated" && Math.abs(tmp.value / p.value - 1) < 0.25) {
        values[p.key] = tmp.value;
        measurements[p.key] = tmp.measurement;
      }
    } catch {
      limits.push(p.label.slice(0, 25) + "缺少有效参照");
    }
  }
  const cv = await computerVision({ routing, known, intent, facade: obs.facade, png: data.toString("base64") });
  if (cv.unavailable) limits.push("OpenCV 量测不可用，未核实曲线和边缘");
  for (const [k, v] of Object.entries(cv.values)) {
    const e = cv.evidence[k];
    if (e.axis_ratio && Math.abs(e.axis_ratio - 1) > 0.12) {
      limits.push("拱肩横纵比例有冲突，R 值为造型建议，需确认");
      continue;
    }
    if (proposed[k] && Math.abs(v / proposed[k] - 1) > 0.3) {
      limits.push((parameters.find((p) => p.key === k)?.label || k) + " 原照与提案有分歧");
      continue;
    }
    values[k] = v;
    measurements[k] = { ...e, plane: "原照可见轮廓" };
  }
  const { columns, rows } = routing.counts;
  let grid;
  if (columns && rows) {
    grid = await detectDiscGrid(data, columns, rows);
    if (!grid) limits.push("圆饰未能在原照中独立定位，请核对直径及间距");
    else {
      const gx = grid.horizontal,
        gz = grid.vertical;
      audit.push({
        method: "circle_grid",
        photo_horizontal: gx,
        photo_vertical: gz,
        rows,
        columns,
        thresholds: grid.thresholds,
        holdout: gridHoldout(grid.circles),
        photo: grid.photo,
        summary: "原照圆饰直径与中心距之比 " + gx.toFixed(3) + " / " + gz.toFixed(3)
      });
    }
  }
  for (const [key, v] of Object.entries(values))
    audit.push({
      key,
      observed_mm: v,
      method: measurements[key].method,
      summary: (parameters.find((p) => p.key === key)?.label || key) + " 原照估算 " + v + " mm"
    });
  if (!audit.length) limits.push("缺少独立量测，部件尺寸为设计提案");
  return {
    known,
    dims,
    intent,
    values,
    measurements,
    proposed,
    limits,
    audit,
    cv,
    grid: grid && { x: grid.horizontal, z: grid.vertical }
  };
}
