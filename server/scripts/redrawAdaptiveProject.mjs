// Explicit, revision-pinned batch. The background queue never sees a half-generated revision.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createSupabaseAdmin } from "../lib/supabaseAdmin.mjs";
import { drawingRoutes } from "../lib/drawingRollout.mjs";
import { generateIntakeDrawing, drawingGeometryInputKey } from "../lib/technicalDrawing.mjs";
import { isJobAutomationActive } from "../lib/projectLifecycle.mjs";
import { protectedItem } from "../../shared/clientProjectEditing.mjs";

const [jobId, projectId, baseline] = process.argv.slice(2);
const digest = (v) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
const log = (...args) => console.log("ADAPTIVE", ...args);
const db = createSupabaseAdmin();

async function read() {
  const { data, error } = await db.from("intake_jobs").select("*,intake_files(*),projects(*)")
    .eq("id",jobId).eq("project_id",projectId).single();
  if (error || !isJobAutomationActive(data)) throw Error("Project is unavailable or inactive");
  return data;
}

async function run() {
  const job = await read(), result = job.result_json;
  const stamp = digest([projectId,jobId,job.updated_at,result.items.map(({ technical_drawing: d }) =>
    [d.current_revision,d.svg_storage_path,d.geometry_input_key,d.revisions.length])]);
  if (!baseline) return log("Read-only baseline",stamp,"lines",result.items.length);
  assert(stamp === baseline && process.env.INTAKE_CURVE_ENGINE === "adaptive","Baseline or engine changed");
  const userId = job.user_id || job.requested_by;
  assert(userId && result.items.length > 0 && result.items.length <= 80);
  const routes = await drawingRoutes(db,[job]);
  const file = Array.isArray(job.intake_files) ? job.intake_files[0] : job.intake_files;
  const queue = [];
  for (const [i,item] of result.items.entries()) {
    const d = item.technical_drawing;
    assert(!protectedItem(item) && item.spreadsheet_review_status !== "held" && routes(job.id,item,i) === "parametric",
      "Not enrolled for automatic generation");
    assert(d.status === "ai_concept" && d.review_status === "reference_only" && !d.formal_storage_path);
    assert(d.revisions.at(-1)?.svg_storage_path === d.svg_storage_path && d.revisions.at(-1)?.revision === d.current_revision);
    assert(d.geometry_input_key === drawingGeometryInputKey(item,file),"Source changed");
    const adaptive = d.revisions.at(-1)?.drawing_method?.startsWith("adaptive-v1/");
    const refresh = adaptive && d.drawing_family === "casework" && d.parametric_model?.adaptive &&
      (d.sheet_layout_version ?? 1) < 2;
    if (!adaptive || refresh) queue.push({i,refresh});
  }
  const ready = new Map(), failures = [];
  const task = async () => {
    while (queue.length) {
      const {i,refresh} = queue.shift(), item = result.items[i], old = item.technical_drawing;
      try {
        // Reuse only the unannotated image from the same source. Classification and bindings run again.
        const copy = { ...item, technical_drawing: { ...old, regeneration_reason: refresh ? "layout_refresh" : "adaptive_redraw",
          diagnostic_geometry_key: old.geometry_input_key, diagnostic_geometry_path: old.source_linework_path } };
        const next = await generateIntakeDrawing({supabase:db,job,result,item:copy,itemIndex:i,userId});
        assert(next.parametric_verification?.views === 3 && next.parametric_model?.adaptive);
        if (refresh) assert.deepEqual(next.parametric_model,old.parametric_model);
        assert(next.svg_storage_path !== old.svg_storage_path && next.geometry_input_key === old.geometry_input_key);
        assert(next.revisions.length === old.revisions.length+1 && !old.revisions.some(r=>r.revision===next.current_revision));
        assert(digest(next.revisions.slice(0,-1)) === digest(old.revisions));
        for (const k of ["svg_storage_path","draft_storage_path",...(next.step_storage_path?["step_storage_path","dxf_storage_path"]:[])]) {
          const {data,error} = await db.storage.from(next.storage_bucket).download(next[k]);
          assert(!error && data.size>100, "Artifact read-back failed");
        }
        ready.set(i,next);
        log("verified",i+1,next.current_revision,next.drawing_family,next.drawing_route,next.parametric_model.parameters.length,
          next.source_linework_path === old.source_linework_path && old.source_linework_path ? "source-retained" : "new");
      } catch(e) {
        failures.push(i+1);
        const msg = String(e.message || "");
        const reason = /^(Invalid |Unexpected |Unresolved |Cannot |Ambiguous |Missing |Unable to export|Could not store drawing|FF&E |Conflicting |No |Furniture |Confirmed |Source |Insufficient |Unsupported |Check |Verify |Low |Drawing |.*layout review)/i.test(msg) && !/https?:|token|secret|key=|authorization/i.test(msg)
          ? msg.slice(0,105).replace(/[^a-zA-Z0-9 ._-]/g," ") : "needs review";
        log("unchanged",i+1,String(e.code||"error").replace(/[^A-Z0-9_]/g,""),reason);
      }
    }
  };
  await Promise.all([task(),task()]);
  if (ready.size) {
    const fresh=await read();
    const route=await drawingRoutes(db,[fresh]);
    assert(fresh.updated_at===job.updated_at && digest(fresh.result_json)===digest(result),"Project edited during generation");
    const items = result.items.map((it,i)=>{
      if (!ready.has(i)) return it;
      assert(route(job.id,it,i)==="parametric");
      return {...it,technical_drawing:ready.get(i)};
    });
    const {data,error}=await db.from("intake_jobs").update({result_json:{...result,items},updated_at:new Date().toISOString()})
      .eq("id",jobId).eq("project_id",projectId).eq("updated_at",job.updated_at).select("id").maybeSingle();
    assert(!error && data,"Concurrent edit or publication failed");
    const saved = (await read()).result_json.items;
    for (const [i,d] of ready) assert(saved[i].technical_drawing.svg_storage_path===d.svg_storage_path);
  }
  log("published",ready.size,"unchanged lines needing review",failures.join(",")||"none");
  if (failures.length) process.exitCode=1;
}
run().catch(e=>{
  log("stopped",e.name,e.code==="ERR_ASSERTION" ? String(e.message).split("\n")[0].slice(0,90) : "check project and service");
  process.exitCode=1;
});
