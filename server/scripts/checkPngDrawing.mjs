import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createSupabaseAdmin } from "../lib/supabaseAdmin.mjs";
import { generateIntakeDrawing } from "../lib/technicalDrawing.mjs";
import { editDrawingParameters } from "../../shared/parametricDrawing.mjs";
import { pngTraceVersion } from "../../shared/pngTraceLayout.mjs";

const [jobId, itemNumber] = process.argv.slice(2);
assert(/^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(jobId), "Expected a job UUID");
const index = Number(itemNumber) - 1;
assert(Number.isInteger(index) && index >= 0, "Expected a one-based item number");
const admin = createSupabaseAdmin();
const { data: job, error } = await admin
  .from("intake_jobs")
  .select("id,user_id,requested_by,result_json,intake_files(*)")
  .eq("id", jobId)
  .single();
if (error) throw new Error("Could not read the selected FF&E job.");
const src = job.result_json?.items?.[index];
assert(src, "Unknown furniture line");
const userId = job.user_id || job.requested_by;
const item = { ...src, technical_drawing: {} };
const files = new Map();
// Real private reference downloads and real Gemini calls; every trial write is in memory.
const store = {
  storage: {
    from: (bucket) => ({
      download: (p) => admin.storage.from(bucket).download(p),
      upload: async (p, b) => {
        assert(!files.has(p));
        files.set(p, Buffer.from(b));
        return { error: null };
      },
      remove: async (paths) => {
        for (const p of paths) files.delete(p);
        return { error: null };
      }
    })
  }
};
process.env.INTAKE_CURVE_ENGINE = "png_trace";
const options = { supabase: store, job: { ...job, id: randomUUID() }, result: {}, userId, itemIndex: index, item };
const first = await generateIntakeDrawing(options);
assert.equal(first.parametric_model.version, pngTraceVersion);
assert(files.get(first.source_linework_path)?.subarray(1, 4).equals(Buffer.from("PNG")));
const m = first.parametric_model,
  now = new Date().toISOString();
let change, changed;
for (const b of m.bindings) {
  const p = m.parameters.find((v) => v.key === b.key);
  const delta = Math.min(40, Math.max(1, Math.round(p.value * 0.1)));
  for (const sign of [1, -1]) {
    try {
      changed = editDrawingParameters(m, { [p.key]: p.value + sign * delta }, "release-smoke", now);
      change = { key: p.key, before: p.value, after: p.value + sign * delta };
      break;
    } catch {}
  }
  if (changed) break;
}
assert(changed, "No editable component found");
const second = await generateIntakeDrawing({
  ...options,
  item: {
    ...item,
    technical_drawing: {
      revisions: first.revisions,
      regeneration_reason: "parameter_edit",
      parametric_model: changed
    }
  }
});
assert.equal(second.source_linework_path, first.source_linework_path);
assert.equal(second.current_revision, "R01");
assert.equal(second.parametric_verification.views, 3);
const paths = (svg) => [...svg.matchAll(/data-native-part="([^"]+)" transform="([^"]+)"/g)].map((m) => m[2]);
const a = paths(files.get(first.svg_storage_path).toString()),
  b = paths(files.get(second.svg_storage_path).toString());
assert(a.length === b.length && a.some((p, i) => p !== b[i]), "Expected a geometry change");
assert.equal([...files.keys()].filter((k) => k.endsWith("-source.png")).length, 1);
assert.notEqual(change.after, change.before);
console.log(
  JSON.stringify({
    engine: m.version,
    views: 3,
    component_dimensions: m.bindings.length,
    shape_and_labels_verified: true,
    readback_tolerance_mm: second.parametric_verification.comparison_tolerance_mm,
    source_png_reused: true,
    project_writes: 0
  })
);
