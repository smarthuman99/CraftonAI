export const nativeCurveVersion = "native-curves-photo-v1";
export const projectionAxes = { front: ["width", "height"], side: ["depth", "height"], plan: ["width", "depth"] };
export const boxUnion = (boxes) => [0, 1, 2, 3].map((i) => (i < 2 ? Math.min : Math.max)(...boxes.map((b) => b[i])));
const invalid = (text) => {
  throw Object.assign(new Error(text), { statusCode: 422 });
};
export function nativeLayout(model) {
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
      for (const binding of model.bindings.filter((b) => b.axis === axis || b.extraAxes?.includes(axis))) {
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
