// One approved snapshot of a single job. New objects are private and immutable.
// Re-read every stored sheet before one optimistic journal update. Nothing queues a second draw.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {fileURLToPath} from "node:url";
import {resolve} from "node:path";
import {createSupabaseAdmin} from "../lib/supabaseAdmin.mjs";
import {drawingRoutes} from "../lib/drawingRollout.mjs";
import {generateIntakeDrawing,drawingGeometryInputKey} from "../lib/technicalDrawing.mjs";
import {isJobAutomationActive} from "../lib/projectLifecycle.mjs";
import {protectedItem} from "../../shared/clientProjectEditing.mjs";
import {componentVersion} from "../../shared/componentViews.mjs";
import {verifyComponents} from "../lib/componentDrawing.mjs";
const sha=data=>createHash("sha256").update(data).digest("hex");
const log=(...a)=>console.log("ADAPTIVE",...a);
export function baseline(job){
  return sha(JSON.stringify([job.project_id,job.id,job.updated_at,job.result_json.items.map(it=>it.technical_drawing?.current_revision||null)]));
}
export async function readBatch(db,id,project){
  const {data,error}=await db.from("intake_jobs").select("*,intake_files(*),projects(*)").eq("id",id).eq("project_id",project).single();
  if(error || !isJobAutomationActive(data))throw Error("Inactive job");
  return data;
}
export const manifestPath=(job,key)=>(job.user_id||job.requested_by)+"/derived/"+job.id+"/technical-drawings/components-"+key+".bin";
export async function generateBatch(db,job,batch,onSheet){
  const userId=job.user_id||job.requested_by;
  const result=job.result_json;
  assert(userId && batch.job===job.id && batch.project===job.project_id && batch.baseline===baseline(job),"Stale revision");
  assert(process.env.INTAKE_CURVE_ENGINE==="components" && batch.rows.length===result.items.length && batch.rows.length<=80 && batch.rows.length>0,"Unexpected batch");
  const route=await drawingRoutes(db,[job]);
  const file=Array.isArray(job.intake_files)?job.intake_files[0]:job.intake_files,items=[];
  for(const [i,item] of result.items.entries()){
    const d=item.technical_drawing||{},rec=batch.rows[i];
    assert(!protectedItem(item)&&item.spreadsheet_review_status!=="held"&&route(job.id,item,i)==="parametric","Review lock");
    assert(d.status==="ai_concept"&&d.review_status==="reference_only"||d.status==="generation_failed","Ineligible revision");
    assert(!d.formal_storage_path&&!d.revisions?.some(r=>r.kind==="supplier_shop_drawing"));
    assert(rec.ref===item.item_ref && rec.inputKey===drawingGeometryInputKey(item,file),"Input changed");
    if(d.status==="ai_concept")assert(d.revisions.at(-1).svg_storage_path===d.svg_storage_path && d.revisions.at(-1).revision===d.current_revision);
  }
  for (const [i,item] of result.items.entries()){
    const rec=batch.rows[i],old=item.technical_drawing||{};
    try{
      const next=await generateIntakeDrawing({supabase:db,job,result,userId,itemIndex:i,
        item:{...item,technical_drawing:{...old,regeneration_reason:"component_redraw"}},
        componentAsk:async(prompt,png,provider,original)=>{
          assert(rec.provider===provider && rec.prompt===sha(prompt) && rec.source===sha(original),"Recognition input changed");
          return rec.answer;
        }});
      assert(next.parametric_model?.version===componentVersion&&next.parametric_verification.views===3);
      assert.deepEqual(next.revisions.slice(0,-1),old.revisions||[]);
      assert(!old.revisions?.some(r=>r.revision===next.current_revision));
      assert(next.svg_storage_path!==old.svg_storage_path && next.geometry_input_key===rec.inputKey);
      if(rec.approved){
        const fingerprint=next.parametric_model.parameters.map(p=>[p.key,p.value]);
        assert(fingerprint.length===rec.approved.length && fingerprint.every(([key,val],j)=>key===rec.approved[j][0]&&Math.abs(val-rec.approved[j][1])<=.5),"Server geometry outside reviewed tolerance");
      }
      for(const k of ["svg_storage_path","draft_storage_path"]){
        const {data,error}=await db.storage.from(next.storage_bucket).download(next[k]);
        assert(!error&&data.size>300,"Read-back failed");
        if(k==="svg_storage_path")verifyComponents(await data.text(),next.parametric_model);
      }
      await onSheet?.(i,next);
      items.push({...item,technical_drawing:next});
      log("verified",i+1,next.current_revision,next.parametric_model.components.length,next.parametric_model.parameters.length);
    }catch(e){
      log("halted at row",i+1,String(e.code||e.name).slice(0,32));
      throw e;
    }
  }
  return items;
}
async function publish(){
  const [id,project,key]=process.argv.slice(2);
  assert(/^[0-9a-f]{64}$/.test(key));
  const db=createSupabaseAdmin(),job=await readBatch(db,id,project);
  const {data,error}=await db.storage.from("intake-files").download(manifestPath(job,key));
  assert(!error && data.size<12000000);
  const blob=Buffer.from(await data.arrayBuffer());assert(sha(blob)===key);
  const batch=JSON.parse(blob.toString("utf8"));
  assert(batch.rows.every(r=>r.approved&&r.provider==="gemini-4-neon"));
  const items=await generateBatch(db,job,batch);
  const fresh=await readBatch(db,id,project);
  assert(baseline(fresh)===batch.baseline);
  assert.deepEqual(fresh.result_json,job.result_json);
  const routes=await drawingRoutes(db,[fresh]);
  assert(items.every((it,i)=>routes(id,it,i)==="parametric"));
  const write=await db.from("intake_jobs").update({result_json:{...job.result_json,items},updated_at:new Date().toISOString()})
    .eq("id",id).eq("updated_at",job.updated_at).eq("project_id",project).select("id").maybeSingle();
  assert(!write.error&&write.data,"Concurrent edit");
  const saved=(await readBatch(db,id,project)).result_json.items;
  for(const [i,it] of saved.entries())assert.equal(items[i].technical_drawing.svg_storage_path,it.technical_drawing.svg_storage_path);
  log("published",items.length);
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))publish().catch(e=>{
  log("batch failed",e.name, String(e.message).match(/^[a-zA-Z -]{1,65}$/)?.[0]||"check input and eligibility");process.exitCode=1;
});
