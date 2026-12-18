import { drawingAnnotations, projectedBox, renderAnnotations } from "./drawingAnnotations.mjs";
import { componentVersion, validateComponents } from "./componentViews.mjs";
import { usesCurveLayout, refreshNativeAudit } from "./nativeCurveDimensions.mjs";

const views = ["front", "side", "plan"];
export const axes = ["width", "depth", "height"];
const identifiers = /^[a-z][a-z0-9_]{0,39}$/;
export const modelVersion = "single-view-v1";
const invalid = (message) => {
  throw Object.assign(new Error(message), { statusCode: 422 });
};
const finite = (v) => typeof v === "number" && Number.isFinite(v);
const xml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]);
const num = (v) => Number(v.toFixed(3));
const kinds = new Set(["box", "cylinder", "ellipsoid", "front_disc", "arch", "profile", "taper"]);
function scalar(expr, values, used, level = 0) {
  if (finite(expr)) return expr;
  if (typeof expr === "string" && Object.hasOwn(values, expr)) {
    used.add(expr);
    return values[expr];
  }
  if (!Array.isArray(expr) || expr.length !== 3 || level >= 10) invalid("Invalid part dimension expression.");
  const a = scalar(expr[1], values, used, level + 1),
    b = scalar(expr[2], values, used, level + 1);
  const op = expr[0];
  const result =
    op === "+"
      ? a + b
      : op === "-"
        ? a - b
        : op === "*"
          ? a * b
          : op === "/"
            ? a / b
            : op === "min"
              ? Math.min(a, b)
              : op === "max"
                ? Math.max(a, b)
                : NaN;
  if (!finite(result) || Math.abs(result) > 1e9) invalid("Invalid dimension arithmetic.");
  return result;
}
function triple(v, resolve) {
  if (!Array.isArray(v) || v.length !== 3) invalid("A part needs three coordinates.");
  return v.map(resolve);
}
function evaluate(model) {
  if (
    model?.version !== modelVersion ||
    !Array.isArray(model.parameters) ||
    model.parameters.length > 48 ||
    !Array.isArray(model.parts) ||
    !model.parts.length ||
    model.parts.length > 90
  )
    invalid("Invalid furniture drawing model.");
  const values = Object.create(null),
    used = new Set();
  for (const p of model.parameters) {
    if (
      typeof p.key !== "string" ||
      !identifiers.test(p.key) ||
      Object.hasOwn(values, p.key) ||
      typeof p.label !== "string" ||
      !p.label.trim() ||
      p.label.length > 80 ||
      !["mm", "count"].includes(p.unit) ||
      !finite(p.value) ||
      p.value <= 0 ||
      p.value > 100000 ||
      (p.unit === "count" && (!Number.isInteger(p.value) || p.value > 150))
    )
      invalid("Invalid drawing parameter.");
    values[p.key] = p.value;
  }
  const [W, D, H] = axes.map((k) => values[k]);
  if (!axes.every((k) => finite(values[k]) && model.parameters.find((p) => p.key === k).unit === "mm"))
    invalid("Missing overall dimensions.");
  const r = (e) => scalar(e, values, used),
    ids = new Set(),
    instances = [];
  for (const part of model.parts) {
    if (typeof part.id !== "string" || !identifiers.test(part.id) || ids.has(part.id) || !kinds.has(part.kind))
      invalid("Invalid or repeated furniture part.");
    ids.add(part.id);
    const origin = triple(part.origin, r),
      size = triple(part.size, r);
    if (model.adaptive && part.fitArch) {
      const rise = Math.max(0, origin[2] + size[2] - (H - values.outer_radius)),
        radius = values.inner_radius;
      if (rise >= radius) invalid("Shelf intersects the frame cap.");
      const offset = radius - Math.sqrt(radius * radius - rise * rise);
      origin[0] += offset;
      size[0] -= 2 * offset;
    }
    if (size.some((v) => v <= 0)) invalid("Part dimensions must be positive: " + part.id);
    if (
      (part.kind === "cylinder" && Math.abs(size[0] - size[1]) > 0.05) ||
      (part.kind === "front_disc" && Math.abs(size[0] - size[2]) > 0.05)
    )
      invalid("Circular part has unequal diameters: " + part.id);
    let arch;
    if (part.kind === "arch") {
      arch = ["outer_radius", "inner_radius", "side", "cap"].map((k) => r(part[k]));
      const [ro, ri, side, cap] = arch;
      if (
        Math.min(...arch) <= 0 ||
        ro > Math.min(size[0] / 2, size[2]) ||
        ri > Math.min(size[0] / 2 - side, size[2] - cap)
      )
        invalid("Arch does not fit the frame.");
    }
    if (part.kind === "profile") {
      for (const view of views) {
        const poly = part.profiles?.[view];
        if (
          !Array.isArray(poly) ||
          poly.length < 3 ||
          poly.length > 96 ||
          poly.some(
            (pair) => !Array.isArray(pair) || pair.length !== 2 || pair.some((n) => !finite(n) || n < 0 || n > 1)
          )
        )
          invalid("Invalid profile: " + view);
        for (const axis of [0, 1]) {
          const coords = poly.map((pt) => pt[axis]);
          if (Math.min(...coords) !== 0 || Math.max(...coords) !== 1) invalid("Profile must span its part envelope.");
        }
      }
    }
    let offsets = [[0, 0, 0]];
    if (part.repeat !== undefined && (!Array.isArray(part.repeat) || part.repeat.length > 2))
      invalid("Invalid repetition.");
    for (const rep of part.repeat || []) {
      const count = r(rep.count),
        shift = triple(rep.step, r);
      if (!Number.isInteger(count) || count < 1 || count > 150 || offsets.length * count > 300)
        invalid("Invalid part count.");
      offsets = offsets.flatMap((o) => Array.from({ length: count }, (_, i) => o.map((v, j) => v + i * shift[j])));
    }
    if (instances.length + offsets.length > 500) invalid("Drawing contains too many parts.");
    for (const offset of offsets) {
      const pos = origin.map((v, i) => v + offset[i]);
      // Each panel retains its original group centre. Changing pitch must not move hinges or door seams.
      if (model.adaptive && part.panelGroups && part.kind === "front_disc") {
        const col = Math.round(offset[0] / values.pitch_x);
        let first = 0;
        for (const count of part.panelGroups) {
          if (col < first + count) {
            pos[0] += (first + (count - values.disc_columns) / 2) * (part.initialPitch - values.pitch_x);
            break;
          }
          first += count;
        }
      }
      if (pos.some((v, i) => v < -0.05 || v + size[i] > [W, D, H][i] + 0.05))
        invalid("Part is outside the overall dimensions: " + part.id);
      const rib = part.rib ? r(part.rib) : null;
      if (rib !== null && (rib <= 0 || size[2] / rib > 200 || rib >= size[2])) invalid("Invalid rib spacing.");
      const narrow = part.kind === "taper" ? r(part.narrow) : undefined;
      if (narrow !== undefined && (narrow <= 0 || narrow >= size[0] || size[0] !== size[1]))
        invalid("Invalid taper dimensions.");
      instances.push({ part, pos, size, arch, rib, narrow });
    }
  }
  for (const k of Object.keys(values)) if (!axes.includes(k) && !used.has(k)) invalid("Unbound dimension: " + k);
  for (const [i, key] of axes.entries()) {
    const near = Math.min(...instances.map((n) => n.pos[i])),
      far = Math.max(...instances.map((n) => n.pos[i] + n.size[i]));
    if (near > 0.1 || Math.abs(far - values[key]) > 0.1) invalid("Parts do not span the specified " + key + ".");
  }
  const gaps = [];
  if (model.clearances && (!Array.isArray(model.clearances) || model.clearances.length > 20))
    invalid("Invalid clearance definitions.");
  for (const pair of model.clearances || []) {
    const a = instances.filter((n) => n.part.id === pair.from),
      b = instances.filter((n) => n.part.id === pair.to);
    if (a.length !== 1 || b.length !== 1) invalid("Clearance needs two unique surfaces.");
    const from = a[0],
      to = b[0],
      distance = to.pos[2] - (from.pos[2] + from.size[2]);
    if (
      distance < -0.05 ||
      [0, 1].some(
        (i) => Math.min(from.pos[i] + from.size[i], to.pos[i] + to.size[i]) <= Math.max(from.pos[i], to.pos[i])
      )
    )
      invalid("Shelf clearance conflict: " + pair.from + " / " + pair.to);
    gaps.push({ ...pair, value: num(Math.max(0, distance)) });
  }
  if (model.adaptive) {
    const p = values;
    if (
      p.pitch_x &&
      (p.pitch_x < p.disc_diameter + (p.door_gap || 0) ||
        p.pitch_z < p.disc_diameter ||
        (p.disc_rows - 1) * p.pitch_z + p.disc_diameter > p.door_height + 0.01)
    )
      invalid("Decorations overlap or cross a panel boundary.");
    if (p.shelf_depth > p.frame_depth) invalid("Shelf depth exceeds upper frame.");
    if (p.upper_height && instances.some((n) => n.part.role === "shelf" && n.pos[2] + n.size[2] > H - p.stile))
      invalid("Shelf intersects the frame cap.");
    if (p.leg_width && 2 * ((p.sphere_diameter || p.leg_width) + p.leg_inset) >= Math.min(W, D))
      invalid("Leg layout conflict.");
    if (p.outer_radius && p.inner_radius && Math.abs(p.outer_radius - p.inner_radius - p.stile) > 0.01)
      invalid("Invalid concentric frame.");
    if (model.inkDetail && p.shelf_1_height - p.shelf_thickness - p.countertop_height < model.inkDetail.height)
      invalid("Accessory clearance conflict.");
    const panels = instances.filter((x) => x.part.id.startsWith("door_"));
    for (const n of instances.filter((o) => o.part.kind === "front_disc")) {
      if (
        panels.length &&
        !panels.some((q) => n.pos[0] >= q.pos[0] - 0.05 && n.pos[0] + n.size[0] <= q.pos[0] + q.size[0] + 0.05)
      )
        invalid("Disc overlaps door seam.");
    }
  }
  return { instances, W, D, H, gaps };
}
// A single upper section flush with the outside envelope consumes the remaining height.
export function bindEnvelopeDimensions(model) {
  const values = Object.fromEntries(model.parameters.map((p) => [p.key, p.value]));
  const rules = new Map();
  for (const part of model.parts) {
    if (part.repeat?.length) continue;
    for (const [i, axis] of axes.entries()) {
      const k = part.size[i],
        from = part.origin[i];
      if (
        typeof k !== "string" ||
        axes.includes(k) ||
        typeof from !== "string" ||
        from === k ||
        !Object.hasOwn(values, from)
      )
        continue;
      if (
        Math.abs(values[from] + values[k] - values[axis]) <= 0.05 &&
        model.parameters.find((p) => p.key === k)?.source !== "ffe"
      ) {
        const formula = ["-", axis, from];
        if (!rules.has(k)) rules.set(k, formula);
        else if (JSON.stringify(rules.get(k)) !== JSON.stringify(formula)) rules.set(k, null);
      }
    }
  }
  const surfaces = evaluate(model)
    .instances.filter(
      (n) =>
        !n.part.repeat?.length &&
        (["shelf", "worktop"].includes(n.part.role) || /(shelf|worktop|countertop|tabletop)/.test(n.part.id))
    )
    .sort((a, b) => a.pos[2] - b.pos[2]);
  const clearances = [];
  for (let i = 1; i < surfaces.length; i++) {
    const from = surfaces[i - 1],
      to = surfaces[i];
    if (
      to.pos[2] >= from.pos[2] + from.size[2] &&
      [0, 1].every(
        (k) => Math.min(from.pos[k] + from.size[k], to.pos[k] + to.size[k]) > Math.max(from.pos[k], to.pos[k])
      )
    )
      clearances.push({ from: from.part.id, to: to.part.id });
  }
  return {
    ...model,
    clearances,
    parameters: model.parameters.map((p) =>
      rules.get(p.key) && !rules.has(rules.get(p.key)[2]) ? { ...p, formula: rules.get(p.key) } : p
    )
  };
}
export function editDrawingParameters(model, changes, by, at) {
  if (!changes || typeof changes !== "object" || Array.isArray(changes) || !Object.keys(changes).length)
    invalid("Choose a dimension to change.");
  const known = new Set(model.parameters.map((p) => p.key));
  if (Object.keys(changes).some((k) => !known.has(k))) invalid("Unknown drawing dimension.");
  if (model.parameters.some((p) => p.locked && Object.hasOwn(changes, p.key)))
    invalid("Confirmed dimensions must be revised at the source.");
  const parameters = model.parameters.map((p) =>
    Object.hasOwn(changes, p.key) ? { ...p, value: changes[p.key], source: "edited", edited_by: by, edited_at: at } : p
  );
  const values = Object.fromEntries(parameters.map((p) => [p.key, p.value]));
  for (const p of parameters.filter((p) => p.formula)) {
    if (Object.hasOwn(changes, p.key)) invalid("This dimension follows " + p.formula.slice(1).join(" − ") + ".");
    const i = parameters.indexOf(p);
    parameters[i] = { ...p, value: num(scalar(p.formula, values, new Set())), source: "derived" };
    values[p.key] = parameters[i].value;
  }
  const next = { ...model, parameters };
  if(next.version===componentVersion) return validateComponents(next);
  if (usesCurveLayout(next)) {
    refreshNativeAudit(next);
    if (next.trace_baseline) {
      const warning = "软包或未分类轮廓改尺幅度较大，请复核曲线及相邻部件";
      next.limitations = next.limitations.filter((s) => s !== warning);
      if (parameters.some((p) => Math.abs(p.value - next.trace_baseline[p.key]) > next.trace_baseline[p.key] * 0.2))
        next.limitations.push(warning);
    }
  } else {
    evaluate(next);
    if (next.adaptive && values.pitch_x) {
      const audit = next.photo_audit?.find((a) => a.method === "circle_grid");
      const note = "圆饰比例与原照有差异，优先保证外形尺寸、圆形和门扇边界";
      if (audit) {
        next.limitations = next.limitations.filter((s) => s !== note);
        if (
          Math.abs(values.disc_diameter / values.pitch_x - audit.photo_horizontal) > 0.06 ||
          Math.abs(values.disc_diameter / values.pitch_z - audit.photo_vertical) > 0.06
        )
          next.limitations.unshift(note);
        if (Object.hasOwn(changes, "pitch_x") || Object.hasOwn(changes, "pitch_z"))
          next.limitations = [...new Set([...next.limitations, "圆饰以各门扇原有中心为基准，跨门处及上下边距需复核"])];
      }
    }
  }
  return next;
}
export const validateDrawingModel = (model) => {
  if(model?.version===componentVersion) return validateComponents(model);
  evaluate(model);
  return model;
};
export { evaluate as drawingGeometry };

export function drawingInstances(model) {
  return evaluate(model).instances;
}
function projection(node, view, H, D, hidden = false) {
  const { part, arch } = node;
  const [left, top, b, hg] = projectedBox(node, view, H, D);
  const ellipse =
    part.kind === "ellipsoid" ||
    (["cylinder", "taper"].includes(part.kind) && view === "plan") ||
    (part.kind === "front_disc" && view === "front");
  let shape;
  if (ellipse)
    shape =
      '<ellipse cx="' + num(b / 2) + '" cy="' + num(hg / 2) + '" rx="' + num(b / 2) + '" ry="' + num(hg / 2) + '"/>';
  else if (part.kind === "taper") {
    const inset = (b - node.narrow) / 2;
    shape =
      '<polygon points="' +
      [
        [0, hg],
        [inset, 0],
        [b - inset, 0],
        [b, hg]
      ]
        .map((pair) => pair.map(num).join(","))
        .join(" ") +
      '"/>';
  } else if (part.kind === "arch" && view === "front") {
    const [ro, ri, s, c] = arch;
    shape =
      '<path d="M0 ' +
      hg +
      " V" +
      ro +
      " A" +
      ro +
      " " +
      ro +
      " 0 0 1 " +
      ro +
      " 0 H" +
      (b - ro) +
      " A" +
      ro +
      " " +
      ro +
      " 0 0 1 " +
      b +
      " " +
      ro +
      " V" +
      hg +
      " H" +
      (b - s) +
      " V" +
      (c + ri) +
      " A" +
      ri +
      " " +
      ri +
      " 0 0 0 " +
      (b - s - ri) +
      " " +
      c +
      " H" +
      (s + ri) +
      " A" +
      ri +
      " " +
      ri +
      " 0 0 0 " +
      s +
      " " +
      (c + ri) +
      " V" +
      hg +
      ' Z"/>';
  } else if (part.kind === "profile")
    shape = '<polygon points="' + part.profiles[view].map(([u, v]) => num(u * b) + "," + num(v * hg)).join(" ") + '"/>';
  else shape = '<rect width="' + num(b) + '" height="' + num(hg) + '"/>';
  return (
    '<g data-part="' +
    part.id +
    '" ' +
    (hidden ? 'fill="none" stroke-dasharray="8 6" ' : "") +
    'transform="translate(' +
    num(left) +
    " " +
    num(top) +
    ')">' +
    shape +
    "</g>"
  );
}
export function renderDrawingSvg(model, title = "Furniture") {
  const geometry = evaluate(model),
    { instances, W, D, H } = geometry;
  const annotations = drawingAnnotations(model, geometry);
  const values = Object.fromEntries(model.parameters.map((p) => [p.key, p.value]));
  const railHeight = (view, min) => Math.max(min, annotations.filter((d) => d.view === view).length * 28 + 30);
  const elevationHeight = Math.max(395, railHeight("side", 320), railHeight("front", 320));
  const commonScale = Math.min(445 / W, 389 / D, 395 / H);
  const planHeight = Math.max(railHeight("plan", 220), model.adaptive ? Math.ceil(D * commonScale) : 0);
  const lowerY = 161 + elevationHeight + 80;
  const cells = [
    { left: 38, x: 112, y: 161, w: W, h: H, boxW: 455, boxH: 395, railRight: 782, railHeight: elevationHeight },
    { left: 812, x: 860, y: 161, w: D, h: H, boxW: 389, boxH: 395, railRight: 1490, railHeight: elevationHeight },
    { left: 38, x: 109, y: lowerY + 72, w: W, h: D, boxW: 445, boxH: 274, railRight: 782, railHeight: planHeight }
  ];
  const escTitle = xml(String(title).slice(0, 110)),
    lines = [];
  const txt = (x, y, s, n = 15) => '<text x="' + x + '" y="' + y + '" font-size="' + n + '">' + xml(s) + "</text>";
  const display = (p) => (["estimated", "proposed"].includes(p.source) ? "≈ " : "") + num(p.value);
  for (const [i, v] of views.entries()) {
    const cell = cells[i],
      { left, x, y, w, h } = cell,
      s = model.adaptive ? commonScale : Math.min(cell.boxW / w, cell.boxH / h);
    const rail = x + w * s + 33;
    const sorted = [...instances].sort((a, b) =>
      v === "front" ? b.pos[1] - a.pos[1] : v === "side" ? a.pos[0] - b.pos[0] : a.pos[2] - b.pos[2]
    );
    const hidden = [],
      visible = [];
    const depthAxis = v === "plan" ? 2 : v === "side" ? 0 : 1,
      plane = [0, 1, 2].filter((i) => i !== depthAxis);
    for (const part of sorted) {
      const obscured =
        (model.adaptive &&
          v === "plan" &&
          ["post", "neck", "collar", "foot", "leg", "feet", "turned_leg", "apron"].includes(part.part.id)) ||
        ((part.part.role === "shelf" || part.part.id.includes("shelf")) &&
          sorted.some(
            (other) =>
              other !== part &&
              (other.part.kind === "box" || (other.part.kind === "arch" && v !== "front")) &&
              (v === "front"
                ? other.pos[1] < part.pos[1]
                : other.pos[depthAxis] + other.size[depthAxis] > part.pos[depthAxis] + part.size[depthAxis]) &&
              plane.every(
                (i) =>
                  other.pos[i] <= part.pos[i] + 0.01 &&
                  other.pos[i] + other.size[i] >= part.pos[i] + part.size[i] - 0.01
              )
          ));
      (obscured ? hidden : visible).push(projection(part, v, H, D, obscured));
      if (model.adaptive) {
        const [px, py, b, hg] = projectedBox(part, v, H, D);
        if (part.rib && v !== "plan") {
          for (let at = part.rib; at < hg; at += part.rib)
            visible.push(
              '<path d="M' +
                num(px) +
                " " +
                num(py + at) +
                "h" +
                num(b) +
                '" stroke-width="' +
                0.62 / s +
                '" stroke="#708179"/>'
            );
        }
        if (v === "front" && part.part.kind === "front_disc" && model.ringRatio > 0 && model.ringRatio < 1) {
          visible.push(
            '<circle cx="' +
              num(px + b / 2) +
              '" cy="' +
              num(py + hg / 2) +
              '" r="' +
              num((b * model.ringRatio) / 2) +
              '" fill="none" stroke-width="' +
              0.6 / s +
              '"/>'
          );
        }
      }
    }
    if (model.adaptive && model.inkDetail && v === "front") {
      const q = model.inkDetail;
      if (!/^[MmZzLlHhVvCcSsQqTtAaEe\d\s.+,-]+$/.test(q.path)) invalid("Invalid accessory outline.");
      visible.push(
        '<g data-detail="accessory" transform="translate(' +
          num(q.left * W) +
          " " +
          num(H - values.countertop_height - q.height) +
          ") scale(" +
          num(q.scale) +
          ')" fill="#38463e" fill-rule="evenodd" stroke="none"><path d="' +
          q.path +
          '"/></g>'
      );
    }
    lines.push(
      txt(left, i === 2 ? lowerY + 13 : 100, ["正立面 / FRONT", "右侧面 / RIGHT", "俯视 / PLAN"][i], 21),
      '<g id="' +
        v +
        '" transform="translate(' +
        x +
        " " +
        y +
        ") scale(" +
        s +
        ')" stroke="#293a34" stroke-width="' +
        1.45 / s +
        '" fill="#f5f4ef">' +
        visible.concat(hidden).join("") +
        "</g>",
      renderAnnotations(
        annotations.filter((d) => d.view === v),
        { ...cell, s, rail, railWidth: cell.railRight - rail }
      )
    );
  }
  const status = { ffe: "FF&E", estimated: "照片估算", proposed: "待确认", edited: "人工修改", derived: "联动计算" };
  const schedule = model.parameters.map((p, i) => {
    const col = i % 2,
      row = Math.floor(i / 2),
      x = 812 + col * 352,
      y = lowerY + 55 + row * 35;
    return (
      '<text x="' +
      x +
      '" y="' +
      y +
      '" font-size="14">' +
      xml(String(p.label).slice(0, 13)) +
      '   <tspan font-weight="600" data-parameter="' +
      p.key +
      '">' +
      display(p) +
      "</tspan>" +
      (p.unit === "mm" ? " mm" : "") +
      "</text>" +
      txt(x, y + 14, p.locked && p.source === "edited" ? "项目确认" : status[p.source] || "待确认", 11)
    );
  });
  const notes = model.adaptive
    ? [...model.limitations.slice(0, 8), "外观尺寸提案，隐蔽结构及连接由工厂确认。制图单位 mm，三视图同一比例。"]
    : [];
  const height = Math.ceil(
    Math.max(
      lowerY + 84 + Math.ceil(model.parameters.length / 2) * 35,
      lowerY + 108 + Math.max(planHeight, Math.min(445 / W, 274 / D) * D)
    ) +
      notes.length * 22
  );
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="1530" height="' +
    height +
    '" viewBox="0 0 1530 ' +
    height +
    '"><title>' +
    escTitle +
    '</title><rect width="100%" height="100%" fill="white"/><g fill="#233930" font-family="Noto Sans CJK SC,Microsoft YaHei,Arial,sans-serif">' +
    txt(38, 39, title, 26) +
    txt(812, 36, "单位 mm　　≈ 照片估算或设计提案　　+ 标高自地面起算", 16) +
    '<path d="M38 62H1490 M38 ' +
    (lowerY - 25) +
    'H1490" fill="none" stroke="#b4bfb8"/>' +
    lines.join("") +
    txt(812, lowerY + 13, "尺寸来源 / DIMENSION REGISTER", 18) +
    schedule.join("") +
    notes
      .map((note, index) => txt(38, height - 18 - 22 * (notes.length - index - 1), String(note).slice(0, 85), 15))
      .join("") +
    "</g></svg>"
  );
}
