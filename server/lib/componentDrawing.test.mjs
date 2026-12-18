import {test} from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import {editDrawingParameters} from "../../shared/parametricDrawing.mjs";
import {componentVersion,partViews,resolveComponents} from "../../shared/componentViews.mjs";
import {renderComponents,verifyComponents} from "./componentDrawing.mjs";
import {inferComponents} from "./componentInference.mjs";
import {baseline} from "../scripts/redrawComponents.mjs";

function example(){
  const extent=[1200,500,760];
  const make=(id,role,box,plan,bindings)=>({id,role,box,plan,bindings,label:id,front:"rect",side:"rect",detail:{},strokeOnly:[]});
  const components=[make("pillar","leg",[580,230,20,40,40,740],"ellipse",["dia","dia",null]),
    make("surface","top",[0,0,0,1200,500,20],"stadium",[null,null,null])];
  const parameters=["width","depth","height","dia"].map((key,i)=>({key,label:key,value:extent[i]||40,source:i===3?"proposed":"ffe",locked:i!==3}));
  return {version:componentVersion,components,parameters,extent,limitations:[],order:Object.fromEntries(partViews.map(v=>[v,["pillar","surface"]]))};
}
test("Shared part dimensions update three planes while keeping the stadium profile and confirmed envelope",()=>{
  const m=example(),next=editDrawingParameters(m,{dia:32},"tester","date");
  const orig=resolveComponents(m),parts=resolveComponents(next);
  assert.deepEqual(orig[1],parts[1]);
  assert.deepEqual(parts[0].box,[584,234,20,32,32,740]);
  assert.equal(orig[0].box[3],40);
  const svg=renderComponents(next,"Desk & table");
  assert.equal(verifyComponents(svg,next).projected_outlines,6);
  assert.match(svg,/端部 ≈R250/);
  assert.throws(()=>verifyComponents(svg.replace("dia 32","dia 33"),next));
  assert.throws(()=>verifyComponents(svg.replace('d="M0 0H32','d="M0 0H35'),next));
  assert.throws(()=>editDrawingParameters(m,{height:620}));
  assert.throws(()=>editDrawingParameters(m,{dia:501}));
});
test("Reject invalid paths and missing projections before running the geometry process",async()=>{
  const m=example(),ref={buffer:await sharp({create:{width:20,height:20,channels:3,background:"white"}}).png().toBuffer()};
  const draw=()=>inferComponents({dimensions_text:"1200 x 500 x 760 mm"},ref,()=>({overall:m.extent,parts:m.components}));
  m.components[0].front='M0 0"/> <script>';
  await assert.rejects(draw,/drawing commands/i);
  m.components.forEach(p=>p.front="");
  await assert.rejects(draw,/projection/i);
});
test("Review snapshot invalidates on a concurrent change",()=>{
  const job={id:"job",project_id:"scope",updated_at:"a",result_json:{items:[{}]}};
  const k=baseline(job);
  assert.notEqual(k,baseline({...job,updated_at:"b"}));
  job.result_json.items[0].technical_drawing={current_revision:"R01"};
  assert.notEqual(k,baseline(job));
});
test("OpenCV checks source edges and leaves unscaled references without mm labels",{skip:!process.env.DRAWING_PYTHON},async()=>{
  const buffer=await sharp(Buffer.from('<svg width="220" height="160"><rect width="220" height="160" fill="white"/><rect x="20" y="20" width="180" height="120"/></svg>')).png().toBuffer();
  const answer={overall:[900,600,8],parts:[{id:"rug",role:"panel",box:[0,0,0,900,600,8],front:"rect",side:"rect",plan:"rect",
    outline:[[20,20],[200,20],[200,140],[20,140]]}]};
  const model=await inferComponents({dimensions_text:"Size to be confirmed",item_type_en:"Rug"},{buffer},()=>answer);
  assert.equal(model.matched,1);
  assert.equal(model.relative,true);
  assert.equal(verifyComponents(renderComponents(model,"Rug"),model).inline_dimension_labels,0);
  assert.equal(model.parameters.length,0);
});
