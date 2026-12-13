// All witness points are in millimetres in the orthographic view, before sheet layout.
export function projectedBox(n, view, H, D) {
  const [x, y, z] = n.pos,
    [w, d, h] = n.size;
  return view === "front" ? [x, H - z - h, w, h] : view === "side" ? [y, H - z - h, d, h] : [x, D - y - d, w, d];
}
const isRepeated = (n) => Boolean(n.part.repeat?.length);
const center = (a, b) => a.map((v, i) => (v + b[i]) / 2);

// Return a real tangent or corner on the visible outline at the requested extremum.
function boundaryPoint(n, view, H, D, axis, far, crossFar) {
  const [x, y, w, h] = projectedBox(n, view, H, D),
    origin = [x, y],
    size = [w, h],
    cross = 1 - axis;
  let fraction = crossFar ? 1 : 0;
  if (
    n.part.kind === "ellipsoid" ||
    (view === "plan" && n.part.kind === "cylinder") ||
    (view === "front" && n.part.kind === "front_disc")
  )
    fraction = 0.5;
  else if (n.part.kind === "profile") {
    const edge = n.part.profiles[view].filter((p) => p[axis] === (far ? 1 : 0)).map((p) => p[cross]);
    fraction = crossFar ? Math.max(...edge) : Math.min(...edge);
  } else if (n.part.kind === "arch" && view === "front") {
    if (axis === 0 && !crossFar) fraction = n.arch[0] / h;
    if (axis === 1 && !far) fraction = crossFar ? 1 - n.arch[0] / w : n.arch[0] / w;
  }
  const point = origin.slice();
  point[axis] += (far ? 1 : 0) * size[axis];
  point[cross] += fraction * size[cross];
  return point;
}

export function drawingAnnotations(model, { instances, D, H, gaps }) {
  const parameters = new Map(model.parameters.map((p) => [p.key, p])),
    found = new Map(),
    result = [];
  function offer(key, priority, description) {
    if (
      !parameters.has(key) ||
      ["width", "depth", "height"].includes(key) ||
      priority <= (found.get(key)?.priority ?? -1)
    )
      return;
    found.set(key, { priority, ...description });
  }
  function span(n, view, axis, far = false) {
    return {
      axis,
      a: boundaryPoint(n, view, H, D, axis, false, far),
      b: boundaryPoint(n, view, H, D, axis, true, far)
    };
  }
  function overall(key, view, placement) {
    const axis = placement === "outside" ? 1 : 0,
      cross = 1 - axis,
      crossFar = placement === "bottom";
    const extremum = (far) => {
      const points = instances.map((n) => boundaryPoint(n, view, H, D, axis, far, crossFar));
      points.sort((a, b) => (far ? -1 : 1) * (a[axis] - b[axis]) || (crossFar ? -1 : 1) * (a[cross] - b[cross]));
      return points[0];
    };
    result.push({
      key,
      view,
      a: extremum(false),
      b: extremum(true),
      placement,
      kind: "length",
      parameter: parameters.get(key)
    });
  }
  overall("width", "front", "bottom");
  overall("height", "front", "outside");
  overall("depth", "side", "bottom");
  overall("width", "plan", "top");
  overall("depth", "plan", "outside");
  // Prefer the right-hand instance for leaders and one front-most representative of repeated parts.
  const representatives = new Map();
  for (const n of instances) {
    const old = representatives.get(n.part.id);
    if (!old || n.pos[0] > old.pos[0] || (n.pos[0] === old.pos[0] && n.pos[1] < old.pos[1]))
      representatives.set(n.part.id, n);
  }
  for (const n of representatives.values()) {
    const {
      part,
      pos: [x, y, z],
      size: [w, d, h]
    } = n;
    const partId = part.id,
      top = H - z - h;
    function feature(key, priority, view, points, placement = "leader", kind = "length", extra = {}) {
      offer(key, priority, { key, partId, view, ...points, placement, kind, ...extra });
    }
    for (let axis = 0; axis < 3; axis++) {
      const key = part.size[axis],
        view = ["front", "plan", "side"][axis];
      if (part.fitArch && axis === 0 && Math.abs(parameters.get(key)?.value - w) > 0.01) {
        result.push({
          key: "fitted." + part.id,
          partId,
          view,
          ...span(n, view, axis),
          placement: "leader",
          kind: "length",
          parameter: { value: w, label: "拱内层板宽", source: "derived", precision: 1 }
        });
        continue;
      }
      // On front views the rightmost column and on plan the exposed front face are good witnesses.
      feature(key, 30, view, span(n, view, axis === 0 ? 0 : 1, axis !== 0));
    }
    if (part.kind === "arch") {
      feature(part.size[0], 65, "front", { a: [x, top + n.arch[0]], b: [x + w, top + n.arch[0]] }, "top");
      feature(part.size[2], 65, "front", span(n, "front", 1), "chain");
      const [outer, inner, stile, cap] = n.arch;
      for (const [key, r, dx, dy] of [
        [part.outer_radius, outer, 0, 0],
        [part.inner_radius, inner, stile, cap]
      ]) {
        const a = [x + w - dx - r, top + dy + r],
          b = [a[0] + r * Math.SQRT1_2, a[1] - r * Math.SQRT1_2];
        feature(key, 100, "front", { a, b }, "leader", "radius");
      }
      feature(part.side, 85, "front", { a: [x + w - stile, H - z - h * 0.3], b: [x + w, H - z - h * 0.3] });
      feature(part.cap, 75, "front", { a: [x + w * 0.6, top], b: [x + w * 0.6, top + cap] });
    }
    if (part.kind === "taper")
      feature(
        part.narrow,
        90,
        "front",
        { a: [x + (w - n.narrow) / 2, top], b: [x + (w + n.narrow) / 2, top] },
        "leader",
        "diameter"
      );
    if (part.kind === "front_disc" || part.kind === "cylinder" || part.kind === "taper") {
      const view = part.kind === "front_disc" ? "front" : "plan",
        [sx, sy, sw, sh] = projectedBox(n, view, H, D);
      const cx = sx + sw / 2,
        cy = sy + sh / 2,
        dx = (sw / 2) * Math.SQRT1_2,
        dy = (sh / 2) * Math.SQRT1_2;
      feature(part.size[0], 95, view, { a: [cx - dx, cy + dy], b: [cx + dx, cy - dy] }, "leader", "diameter");
    }
    // An elevation from the floor is measurable when it drives a bottom face or the
    // expression z = top_elevation - thickness. Do not infer a binding by equal numbers.
    const key = part.origin[2];
    const hasTop =
      Array.isArray(key) &&
      key[0] === "-" &&
      typeof key[1] === "string" &&
      JSON.stringify(key[2]) === JSON.stringify(part.size[2]);
    if (hasTop && !isRepeated(n)) {
      const shelf = /shelf/.test(part.id) || part.role === "shelf";
      const [xx, yy] = projectedBox(n, shelf ? "side" : "front", H, D);
      feature(key[1], 80, shelf ? "side" : "front", { a: [xx, yy], b: [xx, H] }, shelf ? "datum" : "chain");
    } else if (typeof key === "string" && !isRepeated(n)) {
      feature(key, 15, "side", { a: [y, H - z], b: [y, H] }, "datum");
    }
    const [fx, fy, fw, fh] = projectedBox(n, "front", H, D);
    if (n.rib) feature(part.rib, 90, "front", { a: [fx + fw, fy], b: [fx + fw, fy + n.rib] });
    if (model.adaptive && part.kind === "front_disc") {
      const c = [fx + fw / 2, fy + fh / 2];
      for (const [i, key] of ["pitch_x", "pitch_z"].entries()) {
        const step = parameters.get(key)?.value;
        if (!step) continue;
        feature(key, 95, "front", { a: c, b: i ? [c[0], c[1] + step] : [c[0] - step, c[1]] }, "leader", "pitch");
      }
    }
    if (
      model.adaptive &&
      part.id === "door_0" &&
      parameters.has("door_gap") &&
      instances.some((t) => t.part.id === "door_1")
    ) {
      feature("door_gap", 95, "front", { a: [fx + fw, fy], b: [fx + fw + parameters.get("door_gap").value, fy] });
    }
    if (model.adaptive && part.id === "plinth") {
      // Measure at the right return, keeping the leader off the overall width label below the cabinet.
      const insetY = fy + fh / 2;
      feature("plinth_inset", 80, "front", { a: [fx + fw, insetY], b: [fx + fw + fx, insetY] });
    }
    if (model.adaptive && part.id === "leg" && !parameters.has("sphere_diameter"))
      feature("leg_inset", 80, "front", {
        a: [fx + fw, fy],
        b: [Math.max(...instances.map((t) => t.pos[0] + t.size[0])), fy]
      });
    for (const rep of part.repeat || []) {
      const axis = rep.step.findIndex((s) => s !== 0);
      const dir = ["列", "进深方向", "行"][axis] || "件";
      feature(
        rep.count,
        90,
        axis === 1 ? "plan" : "front",
        axis === 1 ? span(n, "plan", 1, true) : { a: [fx + fw / 2, fy + fh / 2], b: [fx + fw / 2, fy + fh / 2] },
        "leader",
        "count",
        { dir }
      );
    }
  }
  for (const p of model.parameters) if (found.has(p.key)) result.push({ ...found.get(p.key), parameter: p });
  for (const gap of gaps) {
    const lower = representatives.get(gap.from),
      upper = representatives.get(gap.to);
    const x0 = Math.max(lower.pos[0], upper.pos[0]),
      x1 = Math.min(lower.pos[0] + lower.size[0], upper.pos[0] + upper.size[0]);
    const x = x0 + (x1 - x0) * 0.55;
    result.push({
      key: "gap." + gap.from + "." + gap.to,
      kind: "clearance",
      partId: upper.part.id,
      view: "front",
      a: [x, H - lower.pos[2] - lower.size[2]],
      b: [x, H - upper.pos[2]],
      placement: "gap",
      parameter: { value: gap.value, label: "净空", source: "derived" }
    });
  }
  return result;
}

export const calloutNumber = (p) =>
  (["estimated", "proposed"].includes(p.source) ? "≈" : "") + Number(p.value.toFixed(p.precision ?? 3));
export function calloutLabel(d) {
  const number = calloutNumber(d.parameter);
  if (d.kind === "count") return d.parameter.value + " " + d.dir;
  if (d.kind === "diameter" || d.kind === "radius")
    return number.replace(/[\d.]+$/, (n) => (d.kind === "radius" ? "R" : "Ø") + n);
  return number;
}

const round = (n) => Number(n.toFixed(3));
const point = (p) => p.map(round).join(" ");
const xml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]);
const ink = "#30453f",
  thin = "#68776e";
function line(a, b, stroke = ink, more = "") {
  return (
    '<path d="M' +
    point(a) +
    " L" +
    point(b) +
    '" fill="none" stroke="' +
    stroke +
    '" stroke-width="1.1" ' +
    more +
    "/>"
  );
}
function arrow(tip, along, length = 6) {
  const norm = Math.hypot(...along);
  if (!norm) return "";
  const u = along.map((n) => n / norm),
    base = tip.map((v, i) => v + length * u[i]),
    r = length * 0.28;
  return (
    '<path d="M' +
    point(tip) +
    " L" +
    point([base[0] - u[1] * r, base[1] + u[0] * r]) +
    " L" +
    point([base[0] + u[1] * r, base[1] - u[0] * r]) +
    ' Z" fill="' +
    ink +
    '"/>'
  );
}
const text = (x, y, content, attrs = "") =>
  '<text x="' + round(x) + '" y="' + round(y) + '" ' + attrs + ">" + content + "</text>";
const halo = 'paint-order="stroke fill" stroke="white" stroke-width="4" stroke-linejoin="round"';
function valueSpan(d) {
  return '<tspan data-callout-value="' + d.key + '">' + calloutLabel(d) + "</tspan>";
}
function group(d, content) {
  return (
    '<g data-callout="' +
    d.key +
    '" data-view="' +
    d.view +
    '" data-kind="' +
    d.kind +
    '" data-witness-a="' +
    point(d.a) +
    '" data-witness-b="' +
    point(d.b) +
    '"' +
    (d.partId ? ' data-feature="' + d.partId + '"' : "") +
    ">" +
    content +
    "</g>"
  );
}
function dimensionLine(a, b) {
  const v = [b[0] - a[0], b[1] - a[1]],
    len = Math.hypot(...v);
  if (len < 0.001) return line(a, b, ink, 'data-dim-line="true"');
  const head = Math.min(6, Math.max(2, len / 4));
  return line(a, b, ink, 'data-dim-line="true"') + arrow(a, v, head) + arrow(b, [-v[0], -v[1]], head);
}
function measured(d, a, b, offset, vertical) {
  const u = vertical ? [offset, a[1]] : [a[0], offset],
    v = vertical ? [offset, b[1]] : [b[0], offset];
  function witness(from, to) {
    const i = vertical ? 0 : 1,
      sign = Math.sign(to[i] - from[i]);
    if (!sign) return "";
    const start = from.slice(),
      end = to.slice();
    start[i] += 2 * sign;
    end[i] += 5 * sign;
    return line(start, end, thin);
  }
  const [mx, my] = center(u, v);
  const space = Math.hypot(u[0] - v[0], u[1] - v[1]);
  const named = d.partId && space > d.parameter.label.length * 14 + 68;
  const label = (named ? xml(d.parameter.label) + " " : "") + valueSpan(d);
  return group(
    d,
    witness(a, u) +
      witness(b, v) +
      dimensionLine(u, v) +
      (vertical
        ? text(
            mx - 5,
            my,
            label,
            'text-anchor="middle" transform="rotate(-90 ' + round(mx - 5) + " " + round(my) + ')" ' + halo
          )
        : text(mx, my - 6, label, 'text-anchor="middle" ' + halo))
  );
}

// Layout is in paper units: lineweights, arrows and text keep a constant size when furniture dimensions change.
export function renderAnnotations(list, layout) {
  const { x, y, s, h, rail, left, railWidth } = layout;
  const toPage = (p) => [x + p[0] * s, y + p[1] * s],
    result = [];
  const leaders = [],
    chains = [],
    above = [];
  for (const d of list) {
    const a = toPage(d.a),
      b = toPage(d.b);
    if (d.placement === "outside") {
      result.push(measured(d, a, b, left + 10, true));
      continue;
    }
    if (d.placement === "bottom") {
      result.push(measured(d, a, b, y + h * s + 29, false));
      continue;
    }
    if (d.placement === "top") {
      above.push({ d, a, b });
      continue;
    }
    if (d.placement === "chain") {
      chains.push({ d, a, b });
      continue;
    }
    if (d.placement === "gap" && Math.abs(a[1] - b[1]) >= 21) {
      result.push(group(d, dimensionLine(a, b) + text(a[0] + 6, (a[1] + b[1]) / 2 + 4, "净 " + valueSpan(d), halo)));
      continue;
    }
    leaders.push({ d, a, b });
  }
  // Overlapping chains get another lane when possible; otherwise use the label rail.
  const spans = [];
  for (const item of chains) {
    const { d, a, b } = item;
    const lo = Math.min(a[1], b[1]),
      hi = Math.max(a[1], b[1]);
    if (hi - lo < 24 || spans.some(([u, v]) => lo < v - 0.1 && hi > u + 0.1)) {
      leaders.push(item);
      continue;
    }
    spans.push([lo, hi]);
    result.push(measured(d, a, b, x - 25, true));
  }
  above.forEach(({ d, a, b }, i) => {
    if (i > 1) leaders.push({ d, a, b });
    else result.push(measured(d, a, b, y - 20 - i * 22, false));
  });
  const groups = [];
  for (const item of leaders) {
    if (item.d.kind === "count") {
      const match = leaders.find((o) => o.d.partId === item.d.partId && o.d.kind === "diameter");
      if (match) {
        (match.counts ??= []).push(item);
        continue;
      }
    }
    groups.push(item);
  }
  for (const o of groups) {
    const { d, a, b } = o;
    o.anchor = d.placement === "datum" ? a : ["diameter", "radius"].includes(d.kind) ? b : center(a, b);
  }
  groups.sort((a, b) => a.anchor[1] - b.anchor[1]);
  const first = y + 5,
    last = Math.max(y + h * s, y + layout.railHeight - 12);
  let prev = first - 28;
  for (const o of groups) {
    o.row = Math.max(first, o.anchor[1], prev + 28);
    prev = o.row + (o.counts?.length ? 15 : 0);
  }
  let next = last + 28;
  for (const o of [...groups].reverse()) {
    o.row = Math.min(o.row, next - 28 - (o.counts?.length ? 15 : 0));
    next = o.row;
  }
  for (const o of groups) {
    const { d, a, b, anchor, row } = o;
    let glyph = "";
    if (d.kind === "diameter" || d.placement === "gap") glyph = dimensionLine(a, b);
    else if (d.kind === "radius")
      glyph = line(a, b, ink, 'data-dim-line="true"') + arrow(b, [a[0] - b[0], a[1] - b[1]]);
    else if (d.placement === "datum")
      glyph = '<path data-datum="true" d="M' + point(a) + ' l7 -4 v8 Z" fill="' + ink + '"/>';
    else if (d.kind !== "count") {
      const horizontal = d.axis === undefined ? Math.abs(a[0] - b[0]) >= Math.abs(a[1] - b[1]) : d.axis === 0;
      const tick = (p) =>
        horizontal ? line([p[0], p[1] - 3], [p[0], p[1] + 3]) : line([p[0] - 3, p[1]], [p[0] + 3, p[1]]);
      const u = a.slice(),
        v = b.slice(),
        cross = horizontal ? 1 : 0;
      u[cross] = v[cross] = (a[cross] + b[cross]) / 2;
      glyph = line(a, u, thin) + line(b, v, thin) + dimensionLine(u, v) + tick(u) + tick(v);
    }
    const knee = [rail - 12, row];
    const numberText = (d.placement === "datum" ? "+" : "") + calloutLabel(d);
    const widthOf = (ch) => (/[\u2e80-\uffef]/u.test(ch) ? 15 : 8.5);
    const room = railWidth - 12 - [...numberText].reduce((n, ch) => n + widthOf(ch), 0);
    let name = "",
      occupied = 0;
    for (const ch of d.parameter.label) {
      if (occupied + widthOf(ch) > room) {
        name = name.slice(0, -1) + "…";
        break;
      }
      name += ch;
      occupied += widthOf(ch);
    }
    const val = (d.placement === "datum" ? "+" : "") + valueSpan(d);

    // Count values are text spans in the same labelled note, with one leader for the entire pattern.
    const counts = (o.counts || []).map((c) => valueSpan(c.d)).join(" × ");
    const label = text(rail + 3, row - 3, xml(name) + " " + val, 'font-size="15" ' + halo);
    const extra = counts ? text(rail + 3, row + 13, counts, 'font-size="14" ' + halo) : "";
    result.push(
      group(
        d,
        "<title>" +
          xml(d.parameter.label) +
          "</title>" +
          glyph +
          line(anchor, knee, thin) +
          line(knee, [rail, row], thin) +
          label +
          extra
      )
    );
  }
  return '<g fill="' + ink + '" font-size="14">' + result.join("") + "</g>";
}
