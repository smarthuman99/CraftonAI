import { modelVersion, validateDrawingModel } from "../../shared/parametricDrawing.mjs";
import { reviewError } from "./furnitureRouting.mjs";
const sub = (a, b) => ["-", a, b],
  add = (a, b) => ["+", a, b],
  mul = (a, b) => ["*", a, b],
  half = (a) => ["/", a, 2],
  mid = (w, d) => half(sub(w, d));
const W = "width",
  D = "depth",
  H = "height";
const round = (n) => Math.round(n * 10) / 10;
export function buildSolids(a, m) {
  const { known, dims, intent, values, measurements } = m;
  const proposed = { ...m.proposed };
  const { routing: r } = a,
    { columns, rows, shelves, doors } = r.counts;
  const parameters = [],
    parts = [],
    clearances = [],
    limitations = [...m.limits],
    v = {};
  function value(key, label, fallback, override, unit = "mm") {
    const raw = override ?? (unit === "count" ? fallback : (values[key] ?? proposed[key] ?? fallback));
    if (!(raw > 0 && Number.isFinite(raw))) throw reviewError("Missing " + key);
    const confirmed = override !== undefined,
      measured = !confirmed && values[key] !== undefined;
    const p = {
      key,
      label,
      value: confirmed ? raw : round(raw),
      unit,
      source: confirmed ? (dims.values[key] ? "ffe" : "edited") : measured ? "estimated" : "proposed"
    };
    if (measured) p.measurement = measurements[key];
    if (confirmed) p.locked = true;
    if (unit === "count") p.locked = true;
    parameters.push(p);
    v[key] = p.value;
    return key;
  }
  function derived(key, label, formula, num) {
    parameters.push({ key, label, formula, value: Math.round(num * 1000) / 1000, source: "derived", unit: "mm" });
    v[key] = num;
    return key;
  }
  function part(id, kind, origin, size, other = {}) {
    parts.push({ id, kind, origin, size, ...other });
  }
  for (const [k, label] of [
    [W, "总宽"],
    [D, "总深"],
    [H, "总高"]
  ])
    value(k, label, null, known[k]);
  if (dims.scope === "single_section") parameters[0].label = "单段宽";
  if (dims.scope === "per_piece") limitations.push("按单件尺寸绘制，数量 " + dims.pieceCount + " 件");
  const w = v.width,
    d = v.depth,
    h = v.height;
  if (r.family === "four_leg_table" && r.round_top)
    throw reviewError("Round four-leg table requires a specific leg layout.");
  if (!known.height) limitations.push("高度未在 FF&E 中提供，待确认");
  const cylinder = (id, diam, z, ht, extra = {}) =>
    part(id, "cylinder", [mid(W, diam), mid(D, diam), z], [diam, diam, ht], extra);
  const arch = (id, width, depth, z, height) => {
    const stile = value("stile", "边框宽", Math.round(v[width] * 0.06));
    const ro = value("outer_radius", "拱肩外圆角", Math.round(v[width] * 0.22));
    const ri = derived("inner_radius", "内圆角", sub(ro, stile), v[ro] - v[stile]);
    part(id, "arch", [mid(W, width), sub(D, depth), z], [width, depth, height], {
      outer_radius: ro,
      inner_radius: ri,
      side: stile,
      cap: stile
    });
    limitations.push("内外拱按等厚同心圆弧设计，异形弧线须确认");
  };
  if (r.family === "pedestal") {
    if (r.round_top && Math.abs(w - d) > 0.05) throw reviewError("Round tabletop requires equal FF&E axes.");
    const top = value("top_thickness", "桌面厚", 30),
      foot = value("foot_diameter", "底盘直径", null),
      ft = value("foot_thickness", "底盘边厚", null);
    const post = value("post_diameter", "立柱直径", null);
    cylinder("foot", foot, 0, ft);
    const end = sub(H, top);
    if (proposed.collar_diameter) {
      const dia = value("collar_diameter", "饰环直径"),
        ht = value("collar_height", "饰环高"),
        bottom = value("collar_bottom", "饰环下缘标高");
      const neck = value("neck_diameter", "上柱直径", v[post]);
      cylinder("post", post, ft, sub(bottom, ft));
      part("collar", "ellipsoid", [mid(W, dia), mid(D, dia), bottom], [dia, dia, ht]);
      cylinder("neck", neck, add(bottom, ht), sub(end, add(bottom, ht)));
    } else {
      const neck = proposed.neck_height ? value("neck_height", "下柱高") : 0;
      if (neck) cylinder("neck", value("neck_diameter", "下柱直径", v[post]), ft, neck);
      const rib = proposed.rib_pitch ? value("rib_pitch", "环纹节距") : null;
      cylinder("post", post, add(ft, neck), sub(end, add(ft, neck)), rib ? { rib } : {});
    }
    part("top", r.round_top ? "cylinder" : "box", [0, 0, end], [W, D, top]);
  } else if (r.family === "four_leg_table") {
    const top = value("top_thickness", "桌面厚", 25),
      leg = value("leg_width", "腿宽"),
      inset = value("leg_inset", "腿内缩", 10);
    const z = sub(H, top),
      reach = (u) => sub(sub(u, mul(2, inset)), leg);
    const sphere = proposed.sphere_diameter ? value("sphere_diameter", "球脚直径") : 0;
    const offset = sphere ? add(inset, half(sub(sphere, leg))) : inset;
    const step = (u) => (sphere ? sub(sub(u, mul(2, inset)), sphere) : reach(u));
    const repeat = [
      { count: 2, step: [step(W), 0, 0] },
      { count: 2, step: [0, step(D), 0] }
    ];
    let bottom = 0;
    if (sphere) {
      const ruler = measurements.sphere_diameter,
        span = ruler?.anchor,
        target = ruler?.target;
      const fraction =
        span && target && Math.abs(span[3] - span[1]) > 20
          ? (Math.max(span[3], span[1]) - Math.max(target[1], target[3])) / Math.abs(span[3] - span[1])
          : 0.48;
      const ht = value(
        "lower_leg_height",
        "下腿高",
        Math.round(h * (fraction > 0.12 && fraction < 0.74 ? fraction : 0.48))
      );
      const lower = value("lower_leg_diameter", "下腿底径", Math.round(v[sphere] * 0.74));
      const narrow = value("taper_diameter", "下腿顶径", Math.round(v[lower] * 0.55));
      const dx = add(inset, half(sub(sphere, lower)));
      part("turned_leg", "taper", [dx, dx, 0], [lower, lower, ht], { repeat, narrow });
      part("feet", "ellipsoid", [inset, inset, ht], [sphere, sphere, sphere], { repeat });
      bottom = add(ht, sphere);
      limitations.push("车木腿和球饰按分段轮廓建模，接合与锥度待确认");
    }
    part("leg", sphere ? "cylinder" : "box", [offset, offset, bottom], [leg, leg, sub(z, bottom)], { repeat });
    if (proposed.apron_height) {
      const apron = value("apron_height", "围板高");
      part("apron", "box", [add(offset, leg), offset, sub(z, apron)], [sub(step(W), leg), leg, apron], {
        repeat: [{ count: 2, step: [0, step(D), 0] }]
      });
    }
    part("top", "box", [0, 0, z], [W, D, top]);
  } else if (r.family === "arch_frame") {
    arch("frame", W, D, 0, H);
    part("bottom_rail", "box", ["stile", 0, 0], [sub(W, mul(2, "stile")), D, "stile"]);
    limitations.push("框架示意，玻璃与背板安装方式待确认");
  } else if (r.family === "casework") {
    const upper = !!(shelves || r.arched || intent.countertop_height_mm);
    const counter = upper ? value("countertop_height", "台面标高", null, intent.countertop_height_mm) : H;
    const top = value("top_thickness", "顶板厚", 25),
      pl = value("plinth_height", "踢脚高", 70, intent.plinth_height_mm);
    const baseInset = value("plinth_inset", "踢脚内缩", Math.round(Math.min(w, d) * 0.08));
    const discDepth = columns ? value("disc_depth", "圆饰凸出", 18) : 0;
    const doorDepth = doors ? value("door_thickness", "门板厚", 20) : 0;
    const bodyY = add(discDepth, doorDepth);
    const doorH = derived("door_height", "立面高", sub(sub(counter, top), pl), v[counter] - v[top] - v[pl]);
    part("plinth", "box", [baseInset, baseInset, 0], [sub(W, mul(2, baseInset)), sub(D, mul(2, baseInset)), pl]);
    part("carcass", "box", [0, bodyY, pl], [W, sub(D, bodyY), doorH]);
    part("countertop", "box", [0, 0, sub(counter, top)], [W, D, top]);
    let pitchX, pitchZ, diam, cKey, rKey;
    if (columns) {
      if (rows < 2 || columns < 2 || columns < doors) throw reviewError("Invalid disc array");
      cKey = value("disc_columns", "圆饰列数", columns, intent.front_disc_columns, "count");
      rKey = value("disc_rows", "圆饰行数", rows, intent.front_disc_rows, "count");
      const sx = w / columns,
        sz = v[doorH] / rows;
      const gx = Math.min(0.98, m.grid?.x || 0.93),
        gz = Math.min(0.98, m.grid?.z || 0.93);
      const maxD = Math.min(sx * gx, sz * gz);
      // Keep the photo diameter/pitch ratio on faces that can accommodate it.
      const diameter = Math.floor(
        Math.min(m.grid ? maxD : Math.min(maxD, proposed.disc_diameter || maxD), sx - (proposed.door_gap || 3) - 1)
      );
      function constrained(key, label, n) {
        const k = key;
        parameters.push({ key, label, value: n, unit: "mm", source: "proposed" });
        v[key] = n;
        const p = parameters.at(-1);
        if (m.grid) {
          p.basis = "原照直径与中心距比例，按可用立面排布";
          p.source = "proposed";
        }
        return k;
      }
      diam = constrained("disc_diameter", "圆饰直径", diameter);
      pitchX = constrained(
        "pitch_x",
        "横向中心距",
        round(Math.min(sx, Math.max(sx * 0.96, diameter / gx, diameter + (proposed.door_gap || 3))))
      );
      pitchZ = constrained("pitch_z", "竖向中心距", round(Math.min(sz, Math.max(sz * 0.94, diameter / gz))));
      if (m.grid?.x >= 1 || m.grid?.z >= 1) limitations.push("照片中圆饰边缘相接，提案留出装配间隙");
    }
    const gap = doors ? value("door_gap", "门缝", 3) : 0;
    if (doors && intent.door_count == null) limitations.push("门扇分割为照片推断，须确认门数及开启方式");
    const count = Math.max(1, doors);
    const groups = Array(count).fill(Math.floor(columns / count));
    for (let i = 0; i < columns % count; i++) groups[i % 2 ? count - 1 - (i >> 1) : i >> 1]++;
    const origin = columns ? half(sub(W, mul(sub(cKey, 1), pitchX))) : 0;
    let offset = 0;
    for (let i = 0; i < count; i++) {
      const border = (n, idx) =>
        !idx
          ? 0
          : idx === count
            ? W
            : columns
              ? mul(W, 0.5 + ((n - columns / 2) * v[pitchX]) / w)
              : mul(W, idx / count);
      const l = border(offset, i),
        u = border(offset + groups[i], i + 1);
      if (doors) {
        const x = add(l, half(gap)),
          wd = sub(sub(u, l), gap);
        part("door_" + i, "box", [x, discDepth, pl], [wd, doorDepth, doorH]);
      }
      offset += groups[i];
    }
    if (columns) {
      const z = add(pl, half(sub(doorH, add(diam, mul(sub(rKey, 1), pitchZ)))));
      part("discs", "front_disc", [sub(origin, half(diam)), 0, z], [diam, discDepth, diam], {
        panelGroups: groups,
        initialPitch: v[pitchX],
        repeat: [
          { count: cKey, step: [pitchX, 0, 0] },
          { count: rKey, step: [0, 0, pitchZ] }
        ]
      });
    }
    if (upper) {
      const fw = value("frame_width", "上架外宽", w),
        fd = value("frame_depth", "上架深", Math.round(d * 0.46));
      const height = derived("upper_height", "上架高度", sub(H, counter), h - v[counter]);
      if (r.arched) arch("arch", fw, fd, counter, height);
      else {
        const side = value("stile", "立框宽", 35);
        part("stiles", "box", [mid(W, fw), sub(D, fd), counter], [side, fd, height], {
          repeat: [{ count: 2, step: [sub(fw, side), 0, 0] }]
        });
        part("cap", "box", [add(mid(W, fw), side), sub(D, fd), sub(H, side)], [sub(fw, mul(2, side)), fd, side]);
      }
      if (shelves) {
        const th = value("shelf_thickness", "层板厚", 25),
          sd = value("shelf_depth", "层板深", v[fd]);
        const sw = derived("shelf_width", "层板净宽", sub(fw, mul(2, "stile")), v[fw] - 2 * v.stile);
        let prev = "countertop";
        for (let i = 1; i <= shelves; i++) {
          const id = "shelf_" + i,
            key = value(id + "_height", "层板 " + i + " 顶面标高", null);
          part(id, "box", [mid(W, sw), sub(D, sd), sub(key, th)], [sw, sd, th], { role: "shelf", fitArch: r.arched });
          clearances.push({ from: prev, to: id });
          prev = id;
        }
      }
    }
  } else throw reviewError("No solid model for the classified item");
  const model = {
    version: modelVersion,
    adaptive: true,
    provider: a.provider,
    routing: r,
    parameters,
    parts,
    clearances,
    source_text: dims.sourceText,
    source_dimensions: dims.values,
    photo: a.photo,
    photo_audit: m.audit,
    evidence: m.cv.evidence,
    view_scope: dims.scope || "overall",
    limitations
  };
  return validateDrawingModel(model);
}
