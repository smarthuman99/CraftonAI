import { pngTraceLayout, pngTraceVersion } from "./pngTraceLayout.mjs";
export const nativeCurveVersion = "native-curves-photo-v1";
export const usesCurveLayout = (model) => [nativeCurveVersion, pngTraceVersion].includes(model?.version);
export const projectionAxes = { front: ["width", "height"], side: ["depth", "height"], plan: ["width", "depth"] };
export const boxUnion = (boxes) => [0, 1, 2, 3].map((i) => (i < 2 ? Math.min : Math.max)(...boxes.map((b) => b[i])));
const invalid = (text) => {
  throw Object.assign(new Error(text), { statusCode: 422 });
};
export function refreshNativeAudit(model) {
  const notes = new Set(model.photo_audit.map((r) => r.summary));
  const front = nativeLayout(model).front,
    params = new Map(model.parameters.map((p) => [p.key, p]));
  model.photo_audit = model.photo_audit.map((r) => {
    if (r.method === "circle_grid" && model.disc_grid) {
      const g = model.disc_grid,
        boxes = new Map(front.parts.map((p) => [p.id, p.box])),
        h = [],
        v = [];
      for (const [i, id] of g.ids.entries()) {
        const p = boxes.get(id);
        for (const [j, dest, axis] of [
          [i % g.cols ? i - 1 : -1, h, 0],
          [i - g.cols, v, 1]
        ])
          if (j >= 0) {
            const q = boxes.get(g.ids[j]);
            dest.push(
              (p[axis + 2] - p[axis] + (q[axis + 2] - q[axis])) /
                Math.abs(p[axis] + p[axis + 2] - q[axis] - q[axis + 2])
            );
          }
      }
      const mid = (a) => {
        a.sort((l, r) => l - r);
        return (a[Math.floor(a.length / 2)] + a[Math.floor((a.length - 1) / 2)]) / 2;
      };
      const after = { horizontal: mid(h), vertical: mid(v) },
        status =
          Math.max(Math.abs(after.horizontal - r.photo_horizontal), Math.abs(after.vertical - r.photo_vertical)) > 0.06
            ? "review"
            : "consistent";
      return {
        ...r,
        after,
        status,
        summary:
          "圆饰 " +
          g.cols +
          "×" +
          g.rows +
          "；直径/水平中心距：照片 " +
          r.photo_horizontal.toFixed(3) +
          "，图纸 " +
          after.horizontal.toFixed(3) +
          (status === "review" ? "，间距待复核" : "")
      };
    }
    const p = params.get(r.key);
    if (!p || !r.observed_mm || r.after_mm === p.value) return r;
    const residual = Math.abs(p.value - r.observed_mm) / r.observed_mm;
    return {
      ...r,
      after_mm: p.value,
      residual,
      status: residual > 0.06 ? "review" : "consistent",
      summary:
        p.label +
        "：原照估算 " +
        r.observed_mm +
        " mm，图中 " +
        p.value +
        " mm" +
        (residual > 0.06 ? "，比例待复核" : "")
    };
  });
  model.limitations = [...model.limitations.filter((s) => !notes.has(s)), ...model.photo_audit.map((r) => r.summary)];
}
export function nativeLayout(model) {
  if (model.version === pngTraceVersion) return pngTraceLayout(model);
  const vals = Object.fromEntries(model.parameters.map((p) => [p.key, p.value]));
  if (Object.values(vals).some((x) => !Number.isFinite(x) || x <= 0 || x > 100000))
    invalid("Dimension outside supported range.");
  const views = {};
  for (const [view, axes] of Object.entries(projectionAxes)) {
    const list = model.views[view],
      size = axes.map((k) => vals[k]);
    if (!list?.length || size.some((x) => !Number.isFinite(x))) invalid("Missing native projection.");
    const env = boxUnion(list.map((p) => p.bounds));
    const mapping = axes.map((k, i) => size[i] / (env[i + 2] - env[i]));
    const placed = list.map((p) => {
      const box = p.bounds.map((n, i) => (n - env[i % 2]) * mapping[i % 2]);
      return { ...p, box, original: box.slice() };
    });
    for (const [axisIndex, axis] of axes.entries()) {
      const limits = size[axisIndex],
        hi = axisIndex + 2;
      // Adjacent components that touch an edited shelf or plinth follow the contact plane.
      const contacts = [];
      for (const binding of model.bindings.filter((b) => !b.grid && (b.axis === axis || b.extraAxes?.includes(axis)))) {
        for (const part of placed.filter((p) => p.id === binding.part || binding.peers?.includes(p.id))) {
          const from = part.original[axisIndex],
            to = part.original[hi],
            span = to - from;
          const val = vals[binding.key];
          if (binding.kind === "elevation") {
            const top = limits - val;
            part.box[axisIndex] = top;
            part.box[hi] = top + span;
          } else {
            const center = (from + to) / 2;
            const next = from < 0.1 ? 0 : limits - to < 0.1 ? limits - val : center - val / 2;
            part.box[axisIndex] = next;
            part.box[hi] = next + val;
          }
          if (part.box[axisIndex] < -0.08 || part.box[hi] > limits + 0.08)
            invalid("Component exceeds the " + view + " envelope: " + binding.key);
          for (const i of [axisIndex, hi])
            if (Math.abs(part.box[i] - part.original[i]) > 0.01)
              contacts.push([part.id, part.original[i], part.box[i]]);
        }
      }
      for (const p of placed)
        for (const i of [axisIndex, hi]) {
          if (p.box[i] !== p.original[i] || p.original[i] < 0.1 || limits - p.original[i] < 0.1) continue;
          if (
            model.bindings.some(
              (b) => (b.axis === axis || b.extraAxes?.includes(axis)) && (b.part === p.id || b.peers?.includes(p.id))
            )
          )
            continue;
          const hit = contacts.find(([id, old]) => id !== p.id && Math.abs(old - p.original[i]) < 0.08);
          if (hit) p.box[i] = hit[2];
        }
    }
    if (model.disc_grid) {
      const pattern = model.disc_grid,
        diameter = vals[pattern.diameter],
        px = vals[pattern.pitchX],
        py = vals[pattern.pitchY];
      if (Math.min(px, py) < diameter) invalid("Repeating discs would overlap.");
      for (const p of placed) {
        const index = pattern.ids.indexOf(p.id);
        if (index < 0) continue;
        const col = index % pattern.cols,
          row = Math.floor(index / pattern.cols),
          cell = pattern.columns[col];
        const front = view === "front" ? placed : views.front.parts;
        const seed = cell.origin * vals.width,
          mid = pattern.centerY * vals.height;
        const carrier = front
          .filter(
            (q) =>
              /door|cabinet_body|carcass|facade|front_panel/i.test(q.id) &&
              q.original[0] < seed &&
              q.original[2] > seed &&
              q.original[1] < mid &&
              q.original[3] > mid
          )
          .sort((a, b) => a.original[2] - a.original[0] - (b.original[2] - b.original[0]))[0];
        const halfStack = (diameter + (pattern.rows - 1) * py) / 2;
        const centerY = carrier ? Math.max(carrier.box[1] + halfStack, Math.min(mid, carrier.box[3] - halfStack)) : mid;
        const x = cell.origin * vals.width + cell.offset * px,
          y = centerY + (row - (pattern.rows - 1) / 2) * py;
        const bounds = [
          cell.lo * vals.width,
          pattern.top * vals.height,
          cell.hi * vals.width,
          pattern.bottom * vals.height
        ];
        if (carrier) {
          for (const axis of [0, 1]) {
            bounds[axis] = Math.max(bounds[axis], carrier.box[axis]);
            bounds[axis + 2] = Math.min(bounds[axis + 2], carrier.box[axis + 2]);
          }
        }
        if (
          x - diameter / 2 < bounds[0] - 0.1 ||
          x + diameter / 2 > bounds[2] + 0.1 ||
          y - diameter / 2 < bounds[1] - 0.1 ||
          y + diameter / 2 > bounds[3] + 0.1
        )
          invalid("Circular pattern exceeds its panel.");
        for (const [i, axis] of axes.entries())
          if (axis === "width" || axis === "height") {
            const center = axis === "width" ? x : y;
            p.box[i] = center - diameter / 2;
            p.box[i + 2] = center + diameter / 2;
          }
      }
    }
    for (const p of placed) {
      const b = p.bounds,
        q = p.box;
      if (q[2] < q[0] || q[3] < q[1]) invalid("An edit inverted a component.");
      const sx = b[2] === b[0] ? mapping[0] : (q[2] - q[0]) / (b[2] - b[0]);
      const sy = b[3] === b[1] ? mapping[1] : (q[3] - q[1]) / (b[3] - b[1]);
      p.matrix = [sx, sy, q[0] - sx * b[0], q[1] - sy * b[1]];
    }
    if (boxUnion(placed.map((p) => p.box)).some((x, i) => Math.abs(x - [0, 0, ...size][i]) > 0.12))
      invalid("Edit would change the specified overall " + view + " dimensions.");
    views[view] = { size, parts: placed };
  }
  return views;
}
