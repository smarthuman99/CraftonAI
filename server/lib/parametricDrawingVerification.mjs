import { SaxesParser } from "saxes";
import { Path2D } from "@napi-rs/canvas";
import { drawingGeometry } from "../../shared/parametricDrawing.mjs";
import { drawingAnnotations, calloutLabel } from "../../shared/drawingAnnotations.mjs";

// Read the saved vector coordinates in each view's own millimetre system. Sheet transforms are for printing.
export function verifyProjectedDrawing(svg, model) {
  const parser = new SaxesParser(),
    stack = [],
    records = { front: new Map(), side: new Map(), plan: new Map() };
  const dimensionLabels = new Map(),
    inlineLabels = new Map(),
    marks = new Map(),
    transforms = new Map();
  parser.on("opentag", ({ name, attributes: a }) => {
    let scope = stack.at(-1) || {};
    if (name === "tspan" && a["data-parameter"]) {
      const key = a["data-parameter"];
      if (dimensionLabels.has(key)) throw new Error("Duplicate exported dimension: " + key);
      dimensionLabels.set(key, "");
      scope = { ...scope, label: key };
    }
    if (a["data-callout"]) {
      const id = a["data-view"] + "/" + a["data-callout"];
      if (marks.has(id)) throw new Error("Duplicate drawing annotation: " + id);
      const mark = { a: a["data-witness-a"], b: a["data-witness-b"], part: a["data-feature"], kind: a["data-kind"] };
      marks.set(id, mark);
      scope = { ...scope, annotationView: a["data-view"], mark };
    }
    if (a["data-callout-value"]) {
      const id = scope.annotationView + "/" + a["data-callout-value"];
      if (inlineLabels.has(id)) throw new Error("Duplicate inline dimension: " + id);
      inlineLabels.set(id, "");
      scope = { ...scope, inline: id };
    }
    if (scope.mark && (a["data-dim-line"] || a["data-datum"])) scope.mark.path = a.d;
    if (Object.hasOwn(records, a.id)) {
      const viewport = /^translate\(([-.\d]+) ([-.\d]+)\) scale\(([^)]+)\)$/.exec(a.transform);
      if (!viewport) throw new Error("Invalid exported drawing view.");
      transforms.set(a.id, viewport.slice(1).map(Number));
      scope = { view: a.id };
    } else if (scope.view && a["data-part"]) {
      const match = /^translate\(([-.\d]+) ([-.\d]+)\)$/.exec(a.transform);
      if (!match) throw new Error("Invalid exported part transform.");
      scope = { ...scope, id: a["data-part"], x: Number(match[1]), y: Number(match[2]) };
    } else if (scope.id) {
      let b;
      if (
        model.adaptive &&
        name === "path" &&
        model.parts.find((p) => p.id === scope.id)?.kind === "arch" &&
        scope.view === "front"
      ) {
        const arcs = [...a.d.matchAll(/A([\d.]+) ([\d.]+)/g)];
        const { arch } = drawingGeometry(model).instances.find((n) => n.part.id === scope.id);
        if (
          arcs.length !== 4 ||
          arcs.some((m, i) => Math.abs(Number(m[1]) - arch[i < 2 ? 0 : 1]) > 0.01 || m[1] !== m[2])
        )
          throw new Error("Altered arch curvature.");
      }
      if (name === "ellipse") b = [+a.cx - a.rx, +a.cy - a.ry, +a.cx + Number(a.rx), +a.cy + Number(a.ry)];
      if (name === "rect") b = [0, 0, +a.width, +a.height];
      if (name === "path") b = new Path2D(a.d).computeTightBounds();
      if (name === "polygon") {
        const pts = a.points.split(" ").map((p) => p.split(",").map(Number));
        b = [0, 1]
          .map((i) => Math.min(...pts.map((p) => p[i])))
          .concat([0, 1].map((i) => Math.max(...pts.map((p) => p[i]))));
      }
      if (!b) throw new Error("Unknown exported part outline.");
      const map = records[scope.view],
        list = map.get(scope.id) || [];
      list.push([scope.x + b[0], scope.y + b[1], b[2] - b[0], b[3] - b[1]]);
      map.set(scope.id, list);
    }
    stack.push(scope);
  });
  parser.on("text", (value) => {
    const key = stack.at(-1)?.label;
    if (key) dimensionLabels.set(key, dimensionLabels.get(key) + value);
    const id = stack.at(-1)?.inline;
    if (id) inlineLabels.set(id, inlineLabels.get(id) + value);
  });
  parser.on("closetag", () => stack.pop());
  parser.write(svg).close();
  if (model.adaptive && (transforms.size !== 3 || new Set([...transforms.values()].map((m) => m[2])).size !== 1))
    throw new Error("Inconsistent view scales.");
  if (dimensionLabels.size !== model.parameters.length) throw new Error("Incomplete exported dimension table.");
  for (const p of model.parameters) {
    const expected = (["estimated", "proposed"].includes(p.source) ? "≈ " : "") + Number(p.value.toFixed(3));
    if (dimensionLabels.get(p.key) !== expected) throw new Error("Exported dimension differs from its model: " + p.key);
  }
  const p = Object.fromEntries(model.parameters.map((v) => [v.key, v.value]));
  const geometry = drawingGeometry(model),
    { instances } = geometry,
    annotations = drawingAnnotations(model, geometry);
  if (inlineLabels.size !== annotations.length) throw new Error("Missing or unexpected inline dimensions.");
  for (const d of annotations) {
    const id = d.view + "/" + d.key,
      mark = marks.get(id);
    if (inlineLabels.get(id) !== calloutLabel(d)) throw new Error("Incorrect inline dimension: " + id);
    // Repetition counts can share the leader for the repeated part's diameter.
    if (d.kind === "count" && !mark) continue;
    const close = (a, b, tol) => a?.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= tol);
    if (
      !mark ||
      mark.part !== d.partId ||
      mark.kind !== d.kind ||
      ![
        ["a", d.a],
        ["b", d.b]
      ].every(([k, v]) => close(mark[k]?.split(" ").map(Number), v, 0.001))
    )
      throw new Error("Incorrect annotation witness: " + id);
    if (d.kind === "count" || (d.kind === "clearance" && d.parameter.value === 0)) continue;
    const mm = d.parameter.value,
      [tx, ty, scale] = transforms.get(d.view),
      xy = [tx, ty];
    const nums = (mark.path || "").match(/-?\d+(?:\.\d+)?/g)?.map(Number) || [];
    const a = nums.slice(0, 2).map((n, i) => (n - xy[i]) / scale),
      b = nums.slice(2, 4).map((n, i) => (n - xy[i]) / scale);
    const tol = 0.003 / scale + 0.01;
    if (d.placement === "datum") {
      if (!close(a, d.a, tol) || Math.abs(geometry.H - d.a[1] - mm) > tol)
        throw new Error("Incorrect elevation marker: " + id);
    } else {
      const radial = ["radius", "diameter"].includes(d.kind);
      const axis =
        d.placement === "outside" || d.placement === "chain" || d.placement === "gap"
          ? 1
          : ["top", "bottom"].includes(d.placement)
            ? 0
            : (d.axis ?? (Math.abs(d.a[0] - d.b[0]) > Math.abs(d.a[1] - d.b[1]) ? 0 : 1));
      const agrees = radial
        ? close(a, d.a, tol) && close(b, d.b, tol)
        : Math.abs(a[axis] - d.a[axis]) <= tol &&
          Math.abs(b[axis] - d.b[axis]) <= tol &&
          Math.abs(a[1 - axis] - b[1 - axis]) <= tol;
      if (!agrees || Math.abs(Math.hypot(b[0] - a[0], b[1] - a[1]) - mm) > tol)
        throw new Error("Incorrect dimension line: " + id);
    }
  }
  let checked = 0;
  for (const n of instances) {
    const [x, y, z] = n.pos,
      [w, d, h] = n.size;
    const expected = {
      front: [x, p.height - z - h, w, h],
      side: [y, p.height - z - h, d, h],
      plan: [x, p.depth - y - d, w, d]
    };
    for (const [view, bounds] of Object.entries(expected)) {
      const list = records[view].get(n.part.id) || [];
      const i = list.findIndex((b) => b.every((v, j) => Math.abs(v - bounds[j]) <= 0.08));
      if (i < 0) throw new Error("Exported " + view + " outline differs from its model: " + n.part.id);
      list.splice(i, 1);
      checked++;
    }
  }
  if (Object.values(records).some((map) => [...map.values()].some((list) => list.length)))
    throw new Error("Unexpected exported parts.");
  return {
    views: 3,
    instances: instances.length,
    projected_outlines: checked,
    dimension_labels: dimensionLabels.size,
    inline_dimension_labels: inlineLabels.size,
    comparison_tolerance_mm: 0.08
  };
}
