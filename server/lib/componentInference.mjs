import {execFile} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {componentRequest} from './componentPrompt.mjs';
import {requestDrawingJson} from './parametricInference.mjs';
import {partViews,componentAxes,cleanMm,componentVersion,validateComponents} from '../../shared/componentViews.mjs';
import {reviewError} from './furnitureRouting.mjs';

function guard(ok,reason){if(!ok)throw reviewError(reason)}
const unique=a=>[...new Set(a)];
const title=x=>String(x||"").trim().replace(/[<>\x00-\x1f]/g,"").slice(0,46);
function vector(s,detail=false){
  if(!s)return "";
  guard(typeof s==="string" && s.length<=12500,"Invalid component path length");
  s=s.trim();
  if(!detail&&/^(rect|ellipse|stadium|round:\d+(?:\.\d+)?)$/.test(s))return s;
  guard(/^M[MLHVQCSTAZmlhvqcstaz0-9 .,+\-\s]*$/.test(s)&&!/[\d.]{13}/.test(s)&&
    (s.match(/-?\d*\.?\d+/g)||[]).every(n=>Math.abs(Number(n))<=200000),"Unexpected drawing commands");
  return s;
}
function stadiumMembers(parts) {
  const by=role=>parts.filter(p=>p.role===role);
  const top=by("top")[0],apron=by("apron")[0],drawer_front=by("drawer")[0],base_frame=by("base")[0];
  if(top?.plan!=="stadium"||!apron||by("drawer").length!==1||!base_frame||by("leg").length!==4)return null;
  const sorted=by("leg").sort((a,b)=>b.box[1]-a.box[1]),left=(a,b)=>a.box[0]-b.box[0];
  const [fl,fr]=sorted.slice(0,2).sort(left),[rl,rr]=sorted.slice(2).sort(left);
  if(!sorted.every(p=>p.section==="round"&&p.box[3]===fl.box[3]&&p.box[4]===fl.box[3]))return null;
  if(Math.abs(drawer_front.box[0]*2+drawer_front.box[3]-top.box[3])>1 || Math.abs(fl.box[0]-rl.box[0])>2 ||
    Math.abs(fr.box[0]-rr.box[0])>2 || Math.abs(fl.box[0]+fr.box[0]+fl.box[3]-top.box[3])>2)return null;
  return {top,apron,drawer_front,base_frame,fl,fr,rl,rr};
}
async function measure(data){
  return new Promise((resolve,reject)=>{
    const p=execFile(process.env.DRAWING_PYTHON||(process.platform==="win32"?"python":"python3"),
      ["-I",fileURLToPath(new URL("../geometry/component_measure.py",import.meta.url))],
      {windowsHide:true,timeout:35000,maxBuffer:1e6},(e,s)=>{
        try{if(e)throw e;resolve(JSON.parse(s))}catch{reject(reviewError("OpenCV geometry verification failed"))}
      });
    p.stdin.on("error",()=>{});
    p.stdin.end(JSON.stringify(data));
  });
}
export async function inferComponents(item,ref,ask=requestDrawingJson){
 const {prompt,spec,photo}=await componentRequest(item,ref);
 const provider=process.env.PARAMETRIC_DRAWING_MODEL||"gemini-4-neon";
 const png=photo.toString("base64"), raw=await ask(prompt,png,provider,ref.buffer);
 guard(Array.isArray(raw?.parts)&&raw.parts.length>=1&&raw.parts.length<=40&&Array.isArray(raw.overall)&&raw.overall.length===3,"Invalid component inventory");
 guard(raw.overall.every(n=>Number.isFinite(n)&&n>0&&n<=100000),"Invalid product size");
 const {known,text,edits,intent}=spec;
 const dims=componentAxes.map((k,i)=>cleanMm(known[k]||raw.overall[i]));
 const relative=!Object.keys(known).length && (!/\d+/.test(text)||/confirm|待定|待确认/i.test(text));
 const [W,D,H]=dims;
 const parts=raw.parts.map((p,i)=>{
    guard(typeof p?.id==="string"&&/^[a-zA-Z][a-zA-Z0-9_-]{0,54}$/.test(p.id)&&Array.isArray(p.box)&&p.box.length===6&&
      p.box.every(n=>Number.isFinite(n)&&Math.abs(n)<=100000),"Invalid part coordinates");
    const box=p.box.map((n,j)=>cleanMm(n*dims[j%3]/raw.overall[j%3]));
    const info={id:p.id,label:title(p.label)||"部件 "+(i+1),role:title(p.role),group:title(p.group),section:title(p.section),box,
      bindings:[null,null,null],detail:{},strokeOnly:partViews.filter(v=>Array.isArray(p.strokeOnly)&&p.strokeOnly.includes(v)),
      photo:p.photo,outline:p.outline};
    for (const v of partViews){info[v]=vector(p[v]);info.detail[v]=vector(p.detail?.[v],true)}
    guard(partViews.some(v=>info[v]),"Empty component");
    return info;
 });
 const ids=parts.map(p=>p.id);
 guard(unique(ids).length===ids.length&&partViews.every(v=>parts.some(p=>p[v])),"Duplicate part identifier or missing projection");
 const order=Object.fromEntries(partViews.map(v=>[v,unique([...(Array.isArray(raw.order?.[v])?raw.order[v].filter(id=>ids.includes(id)):[]),...ids])]));
 const desk=stadiumMembers(parts);
 // Drawer edges belong to the movable panel. Remove duplicate seams baked into a backing face.
 const fronts=parts.filter(p=>p.role==="drawer");
 for(const p of parts.filter(q=>q.role==="apron"&&q.detail.front&&fronts.length)){
   const seams=[...p.detail.front.matchAll(/M\s*([\d.]+)[ ,]+[\d.]+\s*V\s*[\d.]+/gi)];
   if(seams.length && seams.map(m=>m[0]).join("").replace(/\s/g,"")===p.detail.front.replace(/\s/g,"") &&
     seams.every(m=>fronts.some(q=>[q.box[0],q.box[0]+q.box[3]].some(x=>Math.abs(x-p.box[0]-Number(m[1]))<1))))p.detail.front="";
 }
 const audit=await measure({parts:parts.map(({id,photo,outline})=>({id,photo,outline})),png,dims,stadium:desk});
 const checks=audit.checks;
 const limits=[];
 const params=[];
 const add=(key,label,value,source="proposed",locked=false,extra={})=>{
   guard(Number.isFinite(value)&&value>0,"Missing valid "+key);
   params.push({key,label,value:cleanMm(value),source,locked,unit:"mm",...extra});return key;
 };
 const isSet=/low.*medium.*high/i.test(text);
 const fixed=new Map();
 const mattress=text.match(/(\d+)\s*[×x]\s*(\d+)\s*mm\s*mattress/i);
 const headboard=text.match(/headboard\s+(\d+)\s*mm/i);
 if(headboard)guard(H===Number(headboard[1]),"Headboard height differs from schedule");
 if(mattress){
   const bed=parts.find(p=>/床垫|mattress/i.test(p.label+" "+p.id));
   guard(bed&&bed.box[3]===Number(mattress[1])&&bed.box[4]===Number(mattress[2]),"Mattress must match schedule");
   fixed.set(bed.id,[0,1]);
   limits.push("床垫 "+mattress[1]+" × "+mattress[2]+"，外框尺寸需确认");
 }
 if(isSet){
   const set=[...text.matchAll(/(low|medium|high)\s+(\d+)\s*[×x]\s*(\d+)\s*[×x]\s*(\d+)/gi)];
   for(const [,name,w,d,h] of set){
     const member=parts.find(p=>p.role==="top"&&p.box[3]===Number(w)&&p.box[4]===Number(d)&&H-p.box[2]===Number(h));
     guard(member,"Set member dimensions differ from schedule");
     fixed.set(member.id,[0,1]);
     limits.push(name+"   "+w+" × "+d+" × "+h+" mm   FF&E");
   }
 }
 const estimatedOverall=componentAxes.filter(k=>!known[k]);
 if(relative)limits.push("无实物尺度，三视图仅示比例，补齐规格后再定尺寸");
 else {
   componentAxes.forEach((k,i)=>add(k,(isSet?"排布":"总")+"宽深高"[i],dims[i],(known[k]&&!spec.approximate||i===2&&headboard)?"ffe":"proposed",true));
   if(isSet)limits.push("组合家具分开排布，排布尺寸包含示意间隙，单件以规格为准");
   if(spec.approximate)limits.push("原始数据为近似值，需复核灯体与吊线范围");
   if(estimatedOverall.length&&!isSet)limits.push("部分外形尺寸缺少依据，图中约数需确认");
 }
 const seats=parts.filter(p=>p.role==="seat"&&p.box[2]>0);
 const seat=edits.seat_height??known.seatHeight;
 if(seat&&seats.length){
   for(const p of seats){
     const bottom=p.box[2]+p.box[5];
     p.box[2]=cleanMm(H-seat);p.box[5]=cleanMm(bottom-p.box[2]);p.seatDatum=true;
   }
   add("seat_height","座面高",seat,edits.seat_height?"edited":"ffe",!edits.seat_height);
   if(edits.seat_height&&known.seatHeight&&edits.seat_height!==known.seatHeight)
     limits.push("保留人工座高 "+seat+"，原规格为 "+known.seatHeight+"，请核对");
 }else if(seat)limits.push("座面与靠背无独立边界，座高 "+seat+" 未绑定");
 if (desk){
   const cv=audit.stadium||{};
   const measureKey=(k,label,old,limit)=>{
     const a=cv[k],val=a&&limit(a.value)?a.value:old;
     return add(k,label,val,val===old?"proposed":"estimated",false,{measurement:{method:"stadium_fit",plane:"原照透视拟合",...a}});
   };
   const dia=desk.fl.box[3];
   const span=desk.fr.box[0]-desk.fl.box[0];
   measureKey("post_span","左右柱中心距",span,n=>n+dia<=W);
   const spacing=params.at(-1).value;
   add("leg_diameter","立柱直径",dia);
   for(const [k,p] of Object.entries(desk))if(["fl","fr","rl","rr"].includes(k)){
     p.deskLeg=k[1]==="l"?-1:1;
     p.bindings[0]=p.bindings[1]="leg_diameter";
   }
   desk.base_frame.bindings[0]=measureKey("base_width","底架外宽",Math.max(spacing+dia,desk.base_frame.box[3]),n=>n>=spacing+dia&&n<=W);
   desk.drawer_front.bindings[0]=measureKey("drawer_width","抽屉面宽",Math.min(W-D,desk.drawer_front.box[3]),n=>n<=W-D);
   limits.push("圆弧按两端半圆拟合，底脚近阴影，底架及抽屉尺寸需复核");
 }
 const repeated=new Map();
 const rank=["top","apron","drawer","base","seat","leg","door","arm","back","frame","shade"];
 const priority=p=>rank.includes(p.role)?rank.indexOf(p.role):99;
 const sorted=[...parts].sort((a,b)=>priority(a)-priority(b));
 for (const axisList of [[2,0],[1]]) for (const p of sorted){
   if(relative)continue;
   for(const i of axisList){
     if(p.bindings[i]||p.box[i+3]>=dims[i]-.02||(i===2&&(p.seatDatum||p.deskLeg))||p.box[i+3]<1)continue;
     if(i===2&&p.role==="leg"&&parts.some(q=>q.role==="top"&&q.box[2]===0&&Math.abs(p.box[2]-q.box[5])<.01))continue;
     const round=p.section==="round"&&p.role==="leg"&&i===0&&Math.abs(p.box[3]-p.box[4])<.001;
     const size=p.box[i+3],sig=[p.group||p.id,p.role,i,size,round].join("/");
     if(!repeated.has(sig)){
       if(params.length>=38)continue;
       const key="c"+ids.indexOf(p.id)+"_"+["w","d","h"][i];
       const label=(p.label.slice(0,10))+(round?"直径":i===2&&["top","base"].includes(p.role)?"厚":"宽深高"[i]);
       let rate=1;
       // Accept local corrections only for an isolated inset with both parallel edges
       // and no flush joints. Never calibrate depths by measuring the frontal plane.
       const check=checks[p.id];
       if (i===0&&!p.group&&["drawer","panel"].includes(p.role)&&check?.width&&
           p.box[i]>size*.02&&p.box[i]+size*1.08<dims[i]&&
           !parts.some(q=>q!==p&&q.role===p.role))rate=check.width;
       const sourced=fixed.get(p.id)?.includes(i);
       add(key,label,rate===1?size:Math.round(rate*size*10)/10,sourced?"ffe":rate===1?"proposed":"estimated",!!sourced,rate===1?{}:{measurement:{method:"edge",plane:"可见平行边",ratio:rate}});
       repeated.set(sig,key);
     }
     p.bindings[i]=repeated.get(sig);
     if(round)p.bindings[1]=p.bindings[0];
   }
 }
 for(const p of parts){
   if(p.role==="leg"&&!p.bindings[2]){
     const top=parts.find(q=>q.role==="top"&&q.bindings[2]&&q.box[2]===0&&Math.abs(p.box[2]-q.box[5])<.01);
     if(top){p.underTop=top.bindings[2];p.nominalThickness=top.box[5]}
   }
   delete p.photo;delete p.outline;
 }
 const matches=Object.values(checks).filter(c=>c.status==="matched").length;
 limits.push("原照边缘匹配 "+matches+" / "+parts.length+" 件，遮挡和隐藏结构需复核");
 if(Array.isArray(raw.notes)&&!relative)limits.push(...raw.notes.slice(0,3).map(title));
 if(spec.intent.scope)limits.push(title(spec.intent.scope));
 const model={version:componentVersion,provider,components:parts,order,extent:dims,relative,seatBaseline:seat||null,source_dimensions:known,source_text:text,
   category:title(raw.category),parameters:params,limitations:limits,photo_audit:[audit],matched:matches};
 for(const [key,value] of Object.entries(edits)){
   const p=params.find(p=>p.key===key);
   guard(p&&Math.abs(p.value-value)<.001,"Preserve manual adjustment before redraw: "+key);
 }
 return validateComponents(model);
}
