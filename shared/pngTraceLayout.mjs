export const pngTraceVersion = "png-trace-ffe-v1";
export const traceAxes = { front: ["width", "height"], side: ["depth", "height"], plan: ["width", "depth"] };

const invalid = (message) => {
  throw Object.assign(new Error(message), { statusCode: 422 });
};

// Each cut is a shared physical plane. Source positions belong to each PNG projection,
// while destinations are resolved once, in mm, for all three views.
export function pngTraceLayout(model) {
  const values = Object.fromEntries(model.parameters.map((p) => [p.key, p.value]));
  if (Object.values(values).some((v) => !Number.isFinite(v) || v <= 0 || v > 100000))
    invalid("Invalid drawing dimension.");
  const locations = {};
  for (const b of model.bindings) {
    const full = values[b.axis];
    const ref = b.from === "min" ? 0 : b.from === "max" ? full : locations[b.from];
    const pos = ref + b.sign * values[b.key];
    if (!Number.isFinite(pos) || pos <= 0 || pos >= full) invalid("Dimension exceeds its projection: " + b.key);
    locations[b.key] = pos;
  }
  const result = {};
  for (const [view, axes] of Object.entries(traceAxes)) {
    const raw = model.trace_frames[view],
      size = axes.map((k) => values[k]);
    const grid = axes.map((axis, i) => {
      const reverse = axis === "height";
      const edges = model.bindings
        .filter((b) => b.axis === axis)
        .map((b) => ({
          key: b.key,
          px: b.positions[view],
          mm: reverse ? size[i] - locations[b.key] : locations[b.key]
        }))
        .sort((a, b) => a.px - b.px);
      edges.unshift({ px: raw[i], mm: 0 });
      edges.push({ px: raw[i + 2], mm: size[i] });
      if (edges.some((p, j) => j && (p.px <= edges[j - 1].px || p.mm <= edges[j - 1].mm + 0.01)))
        invalid("Component boundaries intersect in " + view + ".");
      return edges;
    });
    const parts = model.views[view].map((p) => {
      const m = p.cell.map((j, i) => {
        const a = grid[i][j],
          b = grid[i][j + 1],
          scale = (b.mm - a.mm) / (b.px - a.px);
        return [scale, a.mm - scale * a.px];
      });
      const box = p.bounds.map((n, i) => n * m[i % 2][0] + m[i % 2][1]);
      return { ...p, box, matrix: [m[0][0], m[1][0], m[0][1], m[1][1]] };
    });
    const marks = model.bindings
      .filter((b) => axes.includes(b.axis))
      .map((b) => {
        const i = axes.indexOf(b.axis),
          rev = b.axis === "height";
        const hi = locations[b.key],
          lo = hi - b.sign * values[b.key];
        const toPage = (n) => (rev ? size[i] - n : n);
        return {
          key: b.key,
          axis: i,
          lo: Math.min(toPage(lo), toPage(hi)),
          hi: Math.max(toPage(lo), toPage(hi)),
          edge: 0
        };
      });
    result[view] = { size, parts, marks };
  }
  return result;
}
