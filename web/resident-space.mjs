/*! SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {width,depth} from './house.mjs';

// Bin padding makes point queries allocation-free, including the margin
// needed to grade walking speed. Exact checks still use the oriented shape.
export const coreRadius=.28;
export const comfortRadius=.46;
export const marginRange=.80;
export const isRug=object=>/地毯|地垫|垫毯|门垫/.test(object.name);
// Outward normal of the nearest waist-height edge. Use the existing cell's
// candidates. Architecture and low rugs do not prompt a shoulder adjustment.
export function tableEdge(p,boxes,range,result){
 let nearest=range;result.x=result.z=0;
 for(const b of boxes||[]){
  if(!b.id||b.y+b.h<.49||b.y+b.h>1.40)continue;
  const dx=p.x-b.x,dz=p.z-b.z,u=dx*b.c+dz*b.s,v=dz*b.c-dx*b.s;
  const du=u-Math.max(-b.w/2,Math.min(b.w/2,u)),dv=v-Math.max(-b.d/2,Math.min(b.d/2,v));
  const gap=Math.hypot(du,dv);
  if(gap<.001||gap>=nearest)continue;
  nearest=gap;result.x=(du*b.c-dv*b.s)/gap;result.z=(du*b.s+dv*b.c)/gap;
 }
 return nearest;
}
const cellSize=1,columns=Math.ceil(width/cellSize),rows=Math.ceil(depth/cellSize);
const column=x=>Math.max(0,Math.min(columns-1,Math.floor(x/cellSize)));
const row=z=>Math.max(0,Math.min(rows-1,Math.floor(z/cellSize)));

export function spatialBins(objects,padding){
 const cells=Array.from({length:columns*rows},()=>[]);
 for(const object of objects){
  const halfX=(Math.abs(object.c)*object.w+Math.abs(object.s)*object.d)/2+padding;
  const halfZ=(Math.abs(object.s)*object.w+Math.abs(object.c)*object.d)/2+padding;
  for(let j=row(object.z-halfZ);j<=row(object.z+halfZ);j++){
   for(let i=column(object.x-halfX);i<=column(object.x+halfX);i++)cells[j*columns+i].push(object);
  }
 }
 function at(x,z){return cells[row(z)*columns+column(x)]}
 function along(a,b){
  const left=column(Math.min(a.x,b.x)),right=column(Math.max(a.x,b.x));
  const low=row(Math.min(a.z,b.z)),high=row(Math.max(a.z,b.z));
  if(left===right&&low===high)return cells[low*columns+left];
  const candidates=new Set();
  for(let j=low;j<=high;j++){
   for(let i=left;i<=right;i++)for(const o of cells[j*columns+i])candidates.add(o);
  }
  return candidates;
 }
 return {at,along};
}
// Allow a whole shoe beside a high, parallel rug edge. Fade around the
// two corners instead of snapping the ankle onto the adjacent upper floor.
export function rugLane(objects){
 const edges=spatialBins(objects.filter(o=>isRug(o)&&o.h>.12),.6);
 return (p,margin)=>{
  if(p.motion!=='walk'&&p.motion!=='idle'||p.support||p.floor>.05)return null;
  const si=Math.sin(p.yaw),co=Math.cos(p.yaw);
  for(const r of edges.at(p.x,p.z)){
   const x=(p.x-r.x)*r.c+(p.z-r.z)*r.s,z=(p.z-r.z)*r.c-(p.x-r.x)*r.s;
   const alongX=Math.abs(si*r.c+co*r.s)>.84;
   const normal=alongX?z:x;
   const gap=Math.abs(normal)-(alongX?r.d:r.w)*.5;
   const end=Math.abs(alongX?x:z)-(alongX?r.w:r.d)*.5;
   if(gap<0||gap>.16||end>.55)continue;
   if(!alongX&&Math.abs(co*r.c-si*r.s)<.84)continue;
   const u=Math.min(1,Math.max(0,(end-.10)/.45));
   const shift=Math.sign(normal)*(.16-gap)*(1-u*u*(3-2*u));
   const dx=shift*(alongX?-r.s:r.c),dz=shift*(alongX?r.c:r.s);
   if(margin({x:p.x+dx,z:p.z+dz})>=.31)return {dx,dz};
  }
  return null;
 };
}
export function rugHeightSampler(objects){
 const rugs=spatialBins(objects.filter(isRug),0);
 return (x,z)=>{
  let height=0;
  for(const rug of rugs.at(x,z)){
   const dx=x-rug.x,dz=z-rug.z;
   if(Math.abs(dx*rug.c+dz*rug.s)<=rug.w/2&&Math.abs(dz*rug.c-dx*rug.s)<=rug.d/2)
    height=Math.max(height,rug.y+rug.h);
  }
  return height;
 };
}
