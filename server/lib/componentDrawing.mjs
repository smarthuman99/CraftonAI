import {Path2D} from "@napi-rs/canvas";
import {SaxesParser} from "saxes";
import {resolveComponents,projectBox,partViews} from "../../shared/componentViews.mjs";
import {reviewError} from "./furnitureRouting.mjs";

const xml=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"})[c]);
const n=x=>+x.toFixed(6);
const paint="#213932",soft="#627970";
const txt=(x,y,s,size=16,anchor="start",attr="")=>`<text x="${n(x)}" y="${n(y)}" text-anchor="${anchor}" font-size="${size}" ${attr}>${xml(s)}</text>`;
const line=(x,y,u,v,style="")=>`<path d="M${n(x)} ${n(y)}L${n(u)} ${n(v)}" fill="none" stroke="${soft}" stroke-width="1.1" ${style}/>`;
const value=p=>(["proposed","estimated"].includes(p.source)?"≈":"")+p.value;
function geom(p,view,depth) {
 const [x,y,w,h]=projectBox(p.box,view,depth);
 const raw=p[view];
 if(!raw)return null;
 let d=raw;
 if(raw==="rect")d=`M0 0H${w}V${h}H0Z`;
 if(raw==="ellipse")d=`M0 ${h/2}A${w/2} ${h/2} 0 1 0 ${w} ${h/2}A${w/2} ${h/2} 0 1 0 0 ${h/2}Z`;
 if(raw==="stadium"||raw.startsWith("round:")){
   const r=Math.min(w/2,h/2,raw==="stadium"?Infinity:Number(raw.slice(6)));
   d=`M${r} 0H${w-r}A${r} ${r} 0 0 1 ${w} ${r}V${h-r}A${r} ${r} 0 0 1 ${w-r} ${h}H${r}A${r} ${r} 0 0 1 0 ${h-r}V${r}A${r} ${r} 0 0 1 ${r} 0Z`;
 }
 if(!/^M[MLHVQCSTAZmlhvqcstaz0-9 .,+\-\s]*$/.test(d))throw reviewError("Unsafe part");
 const [l,t,r,b]=new Path2D(d).computeTightBounds();
 const sx=r-l>.001?w/(r-l):1, sy=b-t>.001?h/(b-t):1;
 if(![l,t,sx,sy].every(Number.isFinite)||Math.max(sx,sy)>10000||r-l<.001&&b-t<.001)throw reviewError("Invalid local path "+p.id);
 return {d,mat:[sx,0,0,sy,x-l*sx,y-t*sy].map(n),size:[x,y,w,h]};
}
function outline(p,view,D,scale,hidden=false){
 const g=geom(p,view,D);if(!g)return "";
 const {d,mat}=g,sw=n((hidden?1:1.65)/(scale*Math.sqrt(mat[0]*mat[3])));
 const key=hidden?'data-hidden':'data-component';
 const details=p.detail[view], [,,w,h]=projectBox(p.box,view,D);
 const base=p.localSize||p.box.slice(3),orig=view==="front"?[base[0],base[2]]:view==="plan"?[base[0],base[1]]:[base[1],base[2]];
 const detailScale=p[view][0]==="M"?"":` transform="scale(${n(w/orig[0])} ${n(h/orig[1])})"`;
 const attrs=hidden?`stroke-dasharray="${sw*5} ${sw*4}" stroke="#82918b" fill="none"`:`stroke="#1a2c28" fill="${p.strokeOnly.includes(view)?"none":"white"}"`;
 return `<g ${key}="${p.id}" data-plane="${view}" transform="matrix(${mat.join(" ")})" stroke-width="${sw}" ${attrs}><title>${xml(p.label)}</title><path fill-rule="evenodd" d="${xml(d)}"/>${!hidden&&details?`<path d="${xml(details)}"${detailScale} fill="none" stroke-width="${sw*.69}"/>`:""}</g>`;
}
const tick=(x,y)=>line(x-3.5,y+3.5,x+3.5,y-3.5);
function dimension(x,y,u,v,s,vertical,key){
 const a=(x+u)/2,b=(y+v)/2;
 const body=vertical?txt(a-7,b,s,16,"middle",`transform="rotate(-90 ${n(a-7)} ${n(b)})"`):txt(a,b-7,s,16,"middle");
 return `<g data-measure="${key}">${line(x,y,u,v)+tick(x,y)+tick(u,v)+body}</g>`;
}
function plot(model,parts,view,left,top,title,scale){
 const [W,D,H]=model.extent;
 const width=view==="side"?D:W, height=view==="plan"?D:H;
 const x=left+75+(454-width*scale)/2,y=top+72+(300-height*scale)/2;
 const right=x+width*scale,bottom=y+height*scale;
 const params=new Map(model.parameters.map(p=>[p.key,p]));
 const shapes=model.order[view].map(id=>parts.find(p=>p.id===id));
 let ink=shapes.map(p=>outline(p,view,D,scale)).join("");
 if(view==="plan"&&parts.some(p=>p.role==="top")){
   for(const p of parts.filter(p=>["leg","base"].includes(p.role)))ink+=outline(p,view,D,scale,true);
 }
 let out=txt(left+10,top+15,title,18,"start",'font-weight="bold"')+
  `<g data-projection="${view}" transform="translate(${n(x)} ${n(y)}) scale(${n(scale)})" stroke-linejoin="round" stroke-linecap="round">${ink}</g>`;
 if(model.relative)return {out,marks:0};
 const a=view==="side"?"depth":"width",b=view==="plan"?"depth":"height";
 const hw=key=>value(params.get(key));
 out+=line(x,y-3,x,y-31)+line(right,y-3,right,y-31)+dimension(x,y-24,right,y-24,hw(a),false,a);
 out+=line(x-4,y,x-36,y)+line(x-4,bottom,x-36,bottom)+dimension(x-30,y,x-30,bottom,hw(b),true,b);
 let marks=2;
 if(view==="front" && params.has("post_span")){
   const v=params.get("post_span").value, x1=x+(W-v)*scale/2,x2=x1+v*scale;
   out+=line(x1,bottom+2,x1,bottom+38)+line(x2,bottom+2,x2,bottom+38)+dimension(x1,bottom+33,x2,bottom+33,"柱距 "+hw("post_span"),false,"post_span");
   marks++;
 }
 if(view!=="plan"&&params.has("seat_height")){
   const yy=bottom-params.get("seat_height").value*scale;
   out+=line(x-3,yy,x-60,yy)+line(x-39,bottom,x-60,bottom)+dimension(x-54,yy,x-54,bottom,"SH "+hw("seat_height"),true,"seat_height");
   marks++;
 }
 const notes=[];
 const stadium=parts.find(p=>p.role==="top"&&p.plan==="stadium");
 if(view==="plan"&&stadium){
   const [px,py,,w,d]=stadium.box,r=Math.min(w,d)/2,offset=r*(1-Math.SQRT1_2);
   notes.push({xx:x+(px+w-offset)*scale,yy:y+(py+offset)*scale,label:"端部 ≈R"+n(r),key:"end_radius"});
 }
 const used=new Set();
 for(const k of model.parameters){
   if(notes.length>=6)break;
   const p=parts.filter(p=>p[view]&&p.bindings.includes(k.key)).sort((a,b)=>b.box[0]-a.box[0])[0];
   if(!p||used.has(p.id))continue;
   const axis=p.bindings.indexOf(k.key);
   if(view==="plan"&&axis===2 ||view==="side"&&axis===0 ||view==="front"&&axis===1)continue;
   const [px,py,w,h]=projectBox(p.box,view,D);
   const label=k.label.slice(0,7)+" "+value(k);
   const base=view==="plan"&&p.role==="base"&&params.has("post_span");
   notes.push({xx:x+scale*(px+(axis===2?w:w*.8)),yy:y+scale*(py+(base?Math.min(h*.5,20):h*.5)),key:k.key,label});
   used.add(p.id);
 }
 const rail=left+562;
 let last=top+45;
 notes.sort((a,b)=>a.yy-b.yy).forEach((q,i)=>{
   const row=Math.min(Math.max(last+34,q.yy),top+387-(notes.length-1-i)*34);
   last=row;
   out+=`<g data-leader="${q.key}"><circle cx="${n(q.xx)}" cy="${n(q.yy)}" r="2.1"/>`+
     line(q.xx,q.yy,rail-15,row)+line(rail-15,row,rail,row)+txt(rail+4,row+5,q.label,14)+"</g>";
 });
 return {out,marks:marks+notes.length};
}
export function renderComponents(model,title){
 const parts=resolveComponents(model),[W,D,H]=model.extent;
 const s=Math.min(454/Math.max(W,D),300/Math.max(D,H));
 const views=[plot(model,parts,"front",0,77,"01   正立面   /   FRONT",s),plot(model,parts,"side",768,77,"02   右侧面   /   RIGHT",s),plot(model,parts,"plan",0,540,"03   俯视图   /   PLAN",s)];
 const offset=605;
 let register=txt(778,555,model.relative?"部件清单   /   无比例尺":"尺寸依据   /   mm",18,"start",'font-weight="bold"');
 const items=model.relative?parts.map(p=>({label:p.label,source:"relative"})):model.parameters;
 const length=Math.ceil(items.length/2);
 const start=Math.max(990,offset+length*37);
 for(const [i,p] of items.entries()){
   const x=778+(i>=length?375:0),y=offset+(i%length)*37;
   const state={ffe:"FF&E",proposed:"待确认",estimated:"照片拟合",edited:"已改",relative:"比例示意"}[p.source];
   register+=line(x,y+10,x+345,y+10,'opacity=".24"')+txt(x,y,p.label.slice(0,12),15)+
       txt(x+252,y,model.relative?"":value(p),16,"end",`data-register="${p.key||"relative"}" font-weight="bold"`)+txt(x+344,y,state,13,"end",'fill="#697872"');
 }
 const notes=model.limitations.slice(0,10);
 const height=start+56+notes.length*23;
 const tag=model.relative?"仅示意比例 · 待确认外形尺寸":"单位 mm    /    ≈ 估算或提案    /    仅供外观确认";
 return `<svg width="1530" height="${height}" viewBox="0 0 1530 ${height}" xmlns="http://www.w3.org/2000/svg"><g font-family="Noto Sans CJK SC,Microsoft YaHei,sans-serif" fill="${paint}">`+
  txt(10,30,String(title).slice(0,50),24,"start",'font-weight="bold"')+txt(1512,30,tag,16,"end")+line(10,49,1514,49)+line(10,513,1514,513)+
  views.map(v=>v.out).join("")+register+line(10,start-14,1514,start-14)+
  notes.map((b,i)=>txt(12,start+15+i*23,b.slice(0,90),15)).join("")+"</g></svg>";
}

export function verifyComponents(svg,model){
 const parts=resolveComponents(model),expected=new Map(),register=new Map(),parser=new SaxesParser();
 for(const p of parts)for(const v of partViews)if(p[v])expected.set(v+"/"+p.id,geom(p,v,model.extent[1]));
 let current=null,label=null,marks=0,annotation=null;
 const values=new Map(model.parameters.map(p=>[p.key,value(p)]));
 const stadium=parts.find(p=>p.role==="top"&&p.plan==="stadium");
 if(stadium)values.set("end_radius","≈R"+n(Math.min(stadium.box[3],stadium.box[4])/2));
 const fail=()=>{throw reviewError("Saved SVG differs from independent part geometry")};
 parser.on("opentag",({name,attributes:a})=>{
   if(a["data-measure"]||a["data-leader"]){
     annotation=a["data-measure"]||a["data-leader"];
     if(!values.has(annotation))fail();
     marks++;
   }
   if(a["data-register"])label=a["data-register"];
   if(a["data-component"]){
      const key=a["data-plane"]+"/"+a["data-component"],g=expected.get(key);
      if(!g||a.transform!=="matrix("+g.mat.join(" ")+")")fail();
      current=g;expected.delete(key);
   }
   if(name==="path"&&current){
     if(a.d!==current.d)fail();
     const [l,t,r,b]=new Path2D(a.d).computeTightBounds(),[sx,,,sy,x,y]=current.mat;
     const measured=[x+l*sx,y+t*sy,(r-l)*sx,(b-t)*sy];
     if(measured.some((n,i)=>Math.abs(n-current.size[i])>.1 && (i<2 || measured[i]>.001)))fail();
     current=null;
   }
 });
 parser.on("text",s=>{
   if(label)register.set(label,s);
   if(annotation){
     if(s.split(" ").at(-1)!==values.get(annotation))fail();
     annotation=null;
   }
 });
 parser.on("closetag",({name})=>{if(name==="text")label=null;if(name==="g"&&(current||annotation))fail()});
 parser.write(svg).close();
 if(expected.size||model.parameters.some(p=>register.get(p.key)!==value(p))||partViews.some(v=>!svg.includes('data-projection="'+v+'"')))fail();
 return {views:3,instances:parts.length,projected_outlines:parts.reduce((a,p)=>a+partViews.filter(v=>p[v]).length,0),inline_dimension_labels:marks,dimension_labels:model.parameters.length,matched:model.matched,reference_only:true};
}
