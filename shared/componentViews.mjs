// Local outlines remain immutable. All three projections read one set of part extents in mm.
export const componentVersion = "component-views-v1";
export const componentAxes = ["width","depth","height"];
export const partViews = ["front","side","plan"];
export const cleanMm = n => Math.round(n*1000)/1000;
function check(ok,msg){ if(!ok) throw Object.assign(new Error(msg),{statusCode:422,code:"DRAWING_LAYOUT_REVIEW"}); }
export function projectBox(box,view,depth) {
  const [x,y,z,w,d,h] = box;
  return view==="front"?[x,z,w,h]:view==="side"?[depth-y-d,z,d,h]:[x,y,w,d];
}
export function resolveComponents(model) {
  check(model.version===componentVersion && model.components.length>0 && model.components.length<=40,"Invalid independent components");
  const values=new Map(model.parameters.map(p=>[p.key,p.value]));
  check(values.size===model.parameters.length && [...values.values()].every(n=>Number.isFinite(n)&&n>=0.001&&n<=100000),"Invalid component dimensions");
  const dims=model.extent;
  const instances=model.components.map(p=>{
    const box=p.box.slice();
    for (const [i,key] of p.bindings.entries()){
      if(!key)continue;
      const size=values.get(key),old=box[i+3];
      if (box[i]>0.001) box[i]+= (old-size)*(Math.abs(box[i]+old-dims[i])<.001 ? 1 : .5);
      box[i+3]=size;
    }
    if (p.deskLeg) box[0]=(dims[0]+p.deskLeg*values.get("post_span")-box[3])/2;
    if (p.seatDatum) {
      const bottom=p.box[2]+p.box[5];
      box[2]=dims[2]-values.get("seat_height");
      box[5]=bottom-box[2];
    }
    if (p.followSeat) {
      const delta=values.get("seat_height")-model.seatBaseline;
      box[2]-=delta;
      if(p.followSeat==="bottom")box[5]+=delta;
    }
    if(p.underTop){
      const delta=values.get(p.underTop)-p.nominalThickness;
      box[2]+=delta;box[5]-=delta;
    }
    check(box.every(Number.isFinite)&&dims.every((d,i)=>box[i]>=-.01&&box[i+3]>.001&&box[i]+box[i+3]<=d+.01),"Part outside the specified envelope: "+p.label);
    return {...p,localSize:p.box.slice(3),box:box.map(cleanMm)};
  });
  for(let i=0;i<3;i++){
    check(Math.abs(Math.min(...instances.map(p=>p.box[i])))<.02 && Math.abs(Math.max(...instances.map(p=>p.box[i]+p.box[i+3]))-dims[i])<.02,"Changing this part would change the overall size");
  }
  if (values.has("post_span")) {
    const d=values.get("leg_diameter"), span=values.get("post_span");
    check(span>d && values.get("base_width")>=span+d-.01,"The posts must fit on the base.");
    check(values.get("drawer_width")<=dims[0]-dims[1]+.01,"Drawer crosses the straight section of the rim.");
  }
  return instances;
}
export function validateComponents(model) {
  resolveComponents(model);
  return model;
}
