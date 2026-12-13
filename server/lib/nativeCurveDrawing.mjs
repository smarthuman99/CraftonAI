import { SaxesParser } from "saxes";
import { Path2D } from "@napi-rs/canvas";
import { boxUnion, nativeLayout, projectionAxes } from "../../shared/nativeCurveDimensions.mjs";
export const xml = (value) =>
  String(value).replace(
    /[<>&"']/g,
    (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]
  );
const attrs = (a) =>
  Object.entries(a)
    .map(([k, v]) => k + '="' + xml(v) + '"')
    .join(" ");
const tags = new Set("path rect circle ellipse polygon polyline line".split(" "));
const shapeFields = new Set("d points x y width height r rx ry cx cy x1 x2 y1 y2".split(" "));
const styles = new Set(
  "fill stroke stroke-width stroke-linejoin stroke-linecap stroke-dasharray fill-rule opacity stroke-opacity fill-opacity".split(
    " "
  )
);
const assert = (ok, text) => {
  if (!ok) throw new Error(text);
};
function presentation(a) {
  return Object.fromEntries(
    Object.entries(a).filter(([k, v]) => styles.has(k) && /^[#a-zA-Z0-9.,%\s-]{1,64}$/.test(v) && !/^url/i.test(v))
  );
}
export function shapeBounds({ tag, a }) {
  const f = (k) => Number(a[k] || 0);
  if (tag === "path") {
    assert(
      typeof a.d === "string" && a.d.length <= 500000 && /^[MmZzLlHhVvCcSsQqTtAaEe\d\s.+,-]+$/.test(a.d),
      "Invalid SVG path"
    );
    return [...new Path2D(a.d).computeTightBounds()];
  }
  if (tag === "circle" || tag === "ellipse") {
    const rx = f(tag === "circle" ? "r" : "rx"),
      ry = f(tag === "circle" ? "r" : "ry");
    return [f("cx") - rx, f("cy") - ry, f("cx") + rx, f("cy") + ry];
  }
  if (tag === "rect") return [f("x"), f("y"), f("x") + f("width"), f("y") + f("height")];
  const pts =
    tag === "line"
      ? [f("x1"), f("y1"), f("x2"), f("y2")]
      : String(a.points)
          .trim()
          .split(/[\s,]+/)
          .map(Number);
  assert(pts.length >= 4 && pts.length % 2 === 0, "Invalid polygon");
  const x = pts.filter((_, i) => !(i % 2)),
    y = pts.filter((_, i) => i % 2);
  return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)];
}
export function parseNativeSvg(raw) {
  assert(typeof raw === "string" && raw.length > 100 && raw.length < 380000, "Missing or oversized native SVG");
  const parser = new SaxesParser(),
    views = {},
    stack = [];
  let shapes = 0;
  parser.on("doctype", () => {
    throw Error("Unsupported SVG declaration");
  });
  parser.on("processinginstruction", () => {
    throw Error("Unsupported processing instruction");
  });
  parser.on("opentag", ({ name, attributes: a }) => {
    for (const [key, value] of Object.entries(a)) {
      assert(!/^on|href$|^style$|^xml:base$/i.test(key) && !/url\s*\(/i.test(value), "Unsupported SVG attribute");
    }
    const parent = stack.at(-1) || {},
      style = { ...parent.style, ...presentation(a) };
    let ctx = { ...parent, style };
    if (!stack.length) assert(name === "svg", "Expected SVG root");
    else if (!parent.view) {
      assert(
        name === "g" && Object.hasOwn(projectionAxes, a.id) && !views[a.id],
        "Expected front, side and plan groups"
      );
      views[a.id] = [];
      ctx.view = a.id;
    } else if (!parent.part) {
      const id = a["data-part"];
      assert(
        name === "g" && /^[a-zA-Z][\w-]{0,64}$/.test(id) && !a.transform,
        "Expected a named part without local transform"
      );
      assert(!views[parent.view].some((p) => p.id === id), "Duplicate part id: " + id);
      ctx.part = { id, shapes: [] };
      views[parent.view].push(ctx.part);
    } else {
      assert(tags.has(name) && !a.transform && !parent.leaf, "Unsupported native shape: " + name);
      const geometry = Object.fromEntries(Object.entries(a).filter(([k]) => shapeFields.has(k)));
      const shape = { tag: name, a: { ...style, ...geometry } };
      const b = shapeBounds(shape);
      assert(
        b.every(Number.isFinite) && b.every((n) => Math.abs(n) < 1e6) && b[2] >= b[0] && b[3] >= b[1],
        "Invalid outline bounds"
      );
      ctx.part.shapes.push(shape);
      ctx.leaf = true;
      assert(++shapes <= 3500, "Too many outlines");
    }
    stack.push(ctx);
  });
  parser.on("closetag", () => stack.pop());
  parser.write(raw).close();
  for (const name of Object.keys(projectionAxes)) {
    assert(views[name]?.length && views[name].length <= 350, "Missing or excessive parts: " + name);
    for (const p of views[name]) {
      assert(p.shapes.length, "Empty part");
      p.bounds = boxUnion(p.shapes.map(shapeBounds));
    }
    const b = boxUnion(views[name].map((p) => p.bounds));
    assert(b[2] > b[0] && b[3] > b[1], "Empty view");
  }
  return views;
}
const f = (x) => Number(x.toFixed(7));
const text = (x, y, t, s = 16, color = "#25352e") =>
  '<text x="' + x + '" y="' + y + '" font-size="' + s + '" fill="' + color + '">' + xml(t) + "</text>";
const line = (x, y, u, v, color = "#68786e", extra = "") =>
  '<line x1="' +
  f(x) +
  '" y1="' +
  f(y) +
  '" x2="' +
  f(u) +
  '" y2="' +
  f(v) +
  '" stroke="' +
  color +
  '" ' +
  extra +
  "/>";
const viewLabel = { front: "正视图 / FRONT", side: "右侧视图 / RIGHT", plan: "俯视图 / PLAN" };
function traceSpacing(model, layout) {
  const count = (axis) =>
    Math.max(...Object.values(layout).map((v) => v.marks?.filter((m) => m.axis === axis).length || 0));
  const dx = model.adaptive ? Math.max(0, count(1) * 23 - 48) : 0;
  const dy = model.adaptive ? Math.max(0, count(0) * 24 - 14) : 0;
  const scale = Math.min(...Object.values(layout).flatMap((v) => [(557 - dx) / v.size[0], 326 / v.size[1]]));
  return { dx, dy, scale };
}
export function renderNative(model) {
  const layout = nativeLayout(model),
    names = Object.keys(projectionAxes),
    verified = {};
  const { dx, dy, scale } = traceSpacing(model, layout);
  const positions = [
    [30, 45],
    [790, 45],
    [30, 480 + dy]
  ];
  const ph = 430,
    pw = 712;
  let body = "";
  for (const [i, name] of names.entries()) {
    const v = layout[name],
      [x, y] = positions[i],
      w = v.size[0] * scale,
      h = v.size[1] * scale,
      ox = x + 65 + (pw - 155 - dx - w) / 2,
      oy = y + 48 + (ph - 104 - h) / 2;
    body += text(
      x,
      y,
      viewLabel[name] +
        (model.view_scope === "single_section" ? " · 单段" : model.view_scope === "per_piece" ? " · 单件" : ""),
      21
    );
    body +=
      '<g data-native-view="' + name + '" transform="translate(' + f(ox) + " " + f(oy) + ") scale(" + f(scale) + ')">';
    for (const p of v.parts) {
      const [a, d, tx, ty] = p.matrix;
      body +=
        '<g data-native-part="' + xml(p.id) + '" transform="matrix(' + [a, 0, 0, d, tx, ty].map(f).join(" ") + ')">';
      for (const q of p.shapes) body += "<" + q.tag + " " + attrs(q.a) + "/>";
      body += "</g>";
    }
    body += "</g>";
    const marks = [
      {
        axis: 0,
        lo: 0,
        hi: v.size[0],
        edge: 0,
        label: (projectionAxes[name][0] === "depth" ? "D " : "W ") + v.size[0]
      },
      { axis: 1, lo: 0, hi: v.size[1], edge: 0, label: (name === "plan" ? "D " : "H ") + v.size[1] }
    ];
    for (const m of v.marks || []) {
      const p = model.parameters.find((p) => p.key === m.key);
      marks.push({
        ...m,
        label:
          String(p.label).slice(0, 12) +
          " " +
          (model.adaptive && ["proposed", "estimated"].includes(p.source) ? "≈" : "") +
          f(p.value)
      });
    }
    const extra = v.marks ? [] : model.bindings.filter((b) => b.primary === name);
    for (const b of extra) {
      const p = v.parts.find((p) => p.id === b.part),
        ax = projectionAxes[name].indexOf(b.axis);
      const other = b.neighbor && v.parts.find((q) => q.id === b.neighbor);
      const lo = other ? (p.box[ax] + p.box[ax + 2]) / 2 : p.box[ax],
        hi = other ? (other.box[ax] + other.box[ax + 2]) / 2 : b.kind === "elevation" ? v.size[ax] : p.box[ax + 2];
      const prm = model.parameters.find((q) => q.key === b.key);
      marks.push({ axis: ax, lo, hi, edge: p.box[1 - ax], label: prm.label + " " + f(prm.value), key: b.key });
    }
    let nh = 0,
      nv = 0;
    verified[name] = v.parts.length;
    for (const [j, m] of marks.entries()) {
      const horizontal = m.axis === 0;
      const pos = horizontal ? (j < 2 ? oy - 12 : oy + h + 21 + 23 * nh++) : j < 2 ? ox - 12 : ox + w + 20 + 22 * nv++;
      const a = (horizontal ? ox : oy) + m.lo * scale,
        b = (horizontal ? ox : oy) + m.hi * scale;
      const col = j < 2 ? "#607569" : "#146252";
      const l = horizontal ? [a, pos, b, pos] : [pos, a, pos, b];
      body += line(...l, col, m.key ? 'data-native-mark="' + xml(m.key) + '" data-mark-view="' + name + '"' : "");
      for (const z of [a, b]) {
        body += horizontal ? line(z - 3, pos + 3, z + 3, pos - 3, col) : line(pos - 3, z + 3, pos + 3, z - 3, col);
      }
      if (j >= 2) {
        const edge = (horizontal ? oy : ox) + m.edge * scale;
        for (const z of [a, b])
          body += horizontal
            ? line(z, edge, z, pos, col, 'stroke-dasharray="3 4" opacity=".4"')
            : line(edge, z, pos, z, col, 'stroke-dasharray="3 4" opacity=".4"');
      }
      const center = (a + b) / 2,
        pad = Math.min(120, m.label.length * 6);
      const labelCenter = horizontal
        ? Math.max(x + pad, Math.min(x + pw - pad, center))
        : Math.max(y + 24 + pad, Math.min(y + ph - pad, center));
      const keyAttr = m.key
        ? ' data-inline-key="' + xml(m.key) + '" data-inline-view="' + name + '"'
        : ' data-envelope="' + projectionAxes[name][m.axis] + '" data-envelope-view="' + name + '"';
      if (horizontal)
        body +=
          '<text x="' +
          f(labelCenter) +
          '" y="' +
          f(pos - 4) +
          '" text-anchor="middle" font-size="15" fill="' +
          col +
          '"' +
          keyAttr +
          ">" +
          xml(m.label) +
          "</text>";
      else
        body +=
          '<text transform="translate(' +
          f(pos - 4) +
          " " +
          f(labelCenter) +
          ') rotate(-90)" text-anchor="middle" font-size="15" fill="' +
          col +
          '"' +
          keyAttr +
          ">" +
          xml(m.label) +
          "</text>";
    }
  }
  body += text(790, 480 + dy, "尺寸与原照复核 / mm", 22);
  const rows = model.parameters;
  for (const [i, p] of rows.entries()) {
    const y = 520 + dy + i * 31;
    body +=
      text(790, y, p.label, 16) +
      text(1070, y, (["proposed", "estimated"].includes(p.source) ? "≈ " : "") + p.value, 17).replace(
        "<text ",
        '<text data-register-key="' + xml(p.key) + '" '
      ) +
      text(
        1210,
        y,
        { ffe: "FF&E", edited: "已修改", estimated: "原照估算", proposed: "轮廓提案" }[p.source] || p.source,
        15
      );
  }
  let y = Math.max(935 + dy * 2, 540 + dy + rows.length * 31);
  if (model.scope_note) {
    body += text(40, y, model.scope_note, 17);
    y += 28;
  }
  const levels = model.bindings
    .filter((b) => b.kind === "elevation" && /shelf|countertop|worktop/.test(b.part))
    .map((b) => ({ b, p: layout.front.parts.find((p) => p.id === b.part) }))
    .filter((e) => e.p)
    .sort((a, b) => a.p.box[1] - b.p.box[1]);
  for (let j = 1; j < levels.length; j++) {
    const a = levels[j - 1],
      b = levels[j],
      gap = b.p.box[1] - a.p.box[3];
    if (gap >= 0) {
      const label = (e) => model.parameters.find((p) => p.key === e.b.key).label.replace(/离地|高度|标高|顶面/g, "");
      body += text(40, y, label(b) + " 至 " + label(a) + "底面净空   " + Number(gap.toFixed(1)) + " mm", 16);
      y += 25;
    }
  }
  for (const a of model.photo_audit || []) {
    body += text(40, y, a.summary, 16);
    y += 25;
  }
  if (model.adaptive)
    for (const note of model.limitations.filter(
      (s) => s !== model.scope_note && !model.photo_audit.some((a) => a.summary === s)
    )) {
      body += text(40, y, String(note).slice(0, 83), 16);
      y += 25;
    }
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="1530" height="' +
    (y + 18) +
    '" viewBox="0 0 1530 ' +
    (y + 18) +
    '" font-family="Noto Sans CJK SC, sans-serif">' +
    body +
    "</svg>"
  );
}
export function verifyNative(svg, model) {
  const layout = nativeLayout(model),
    parser = new SaxesParser(),
    stack = [],
    seen = new Set(),
    marks = new Set(),
    viewMarks = new Set(),
    counts = {};
  let checked = 0;
  const register = new Set(),
    inline = new Set(),
    envelope = new Set();
  parser.on("opentag", ({ name, attributes: a }) => {
    const c = { ...stack.at(-1) };
    if (a["data-native-view"]) {
      c.view = a["data-native-view"];
      c.scale = Number(a.transform.match(/scale\(([^)]+)\)/)[1]);
      counts[c.view] = 0;
    }
    if (a["data-native-part"]) {
      c.id = a["data-native-part"];
      c.m = a.transform.slice(7, -1).split(" ").map(Number);
      c.bounds = [];
      c.group = true;
    } else c.group = false;
    if (c.id && tags.has(name)) {
      const b = shapeBounds({ tag: name, a });
      const [sx, , , sy, tx, ty] = c.m;
      c.bounds.push([b[0] * sx + tx, b[1] * sy + ty, b[2] * sx + tx, b[3] * sy + ty]);
    }
    if (a["data-native-mark"]) {
      const key = a["data-native-mark"],
        binding = model.bindings.find((b) => b.key === key);
      assert(binding, "Unexpected dimension line");
      const val = model.parameters.find((p) => p.key === key).value;
      const sc = traceSpacing(model, layout).scale;
      assert(Math.abs(Math.hypot(a.x2 - a.x1, a.y2 - a.y1) / sc - val) < 0.12, "Dimension line mismatch: " + key);
      marks.add(key);
      const id = a["data-mark-view"] + "/" + key;
      assert(!viewMarks.has(id), "Duplicate dimension line");
      viewMarks.add(id);
    }
    if (name === "text" && (a["data-register-key"] || a["data-inline-key"])) {
      c.field = { key: a["data-register-key"] || a["data-inline-key"], view: a["data-inline-view"], text: "" };
    }
    if (name === "text" && a["data-envelope"]) {
      c.field = { key: a["data-envelope"], view: a["data-envelope-view"], text: "", overall: true };
    }
    stack.push(c);
  });
  parser.on("text", (s) => {
    if (stack.at(-1)?.field) stack.at(-1).field.text += s;
  });
  parser.on("closetag", ({ name }) => {
    const c = stack.pop();
    if (name === "text" && c.field) {
      const { key, view, text } = c.field;
      const p = model.parameters.find((p) => p.key === key);
      const id = view ? view + "/" + key : key,
        seen = c.field.overall ? envelope : view ? inline : register;
      assert(
        p && !seen.has(id) && Number(text.match(/[0-9]+(?:\.[0-9]+)?$/)?.[0]) === f(p.value),
        "Incorrect dimension text: " + id
      );
      seen.add(id);
    }
    if (!c.group) return;
    const expected = layout[c.view].parts.find((p) => p.id === c.id);
    assert(
      expected && c.bounds.length && boxUnion(c.bounds).every((n, i) => Math.abs(n - expected.box[i]) < 0.12),
      "Exported outline mismatch: " + c.id
    );
    assert(!seen.has(c.view + "/" + c.id), "Duplicate outline");
    seen.add(c.view + "/" + c.id);
    counts[c.view]++;
    checked++;
  });
  parser.write(svg).close();
  assert(
    Object.entries(projectionAxes).every(([name, axes]) => axes.every((k) => envelope.has(name + "/" + k))),
    "Missing overall dimension text"
  );
  assert(
    register.size === model.parameters.length &&
      inline.size === viewMarks.size &&
      [...viewMarks].every((id) => inline.has(id)),
    "Missing dimension text"
  );
  assert(
    Object.keys(projectionAxes).every(
      (v) =>
        counts[v] === layout[v].parts.length && (layout[v].marks || []).every((m) => viewMarks.has(v + "/" + m.key))
    ) && marks.size === model.bindings.length,
    "Incomplete export"
  );
  return {
    views: 3,
    projected_outlines: checked,
    inline_dimension_labels: marks.size,
    comparison_tolerance_mm: 0.12,
    photo_audit: model.photo_audit
  };
}
