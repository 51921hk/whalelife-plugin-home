/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {extents,radians} from './layout.mjs';

// Upright oriented prisms use the projected dimensions of tilted pieces.
function volume(asset,item){
 const {w,d,h}=extents(asset,item.size,item.pitch,item.roll),a=radians(item.rotation??0);
 return {x:item.x,z:item.z,y:item.y??0,h,w:w/2,d:d/2,c:Math.cos(a),s:Math.sin(a)};
}
function radius(box,x,z){return box.w*Math.abs(x*box.c+z*box.s)+box.d*Math.abs(z*box.c-x*box.s)}
const skin=.008;
function overlap(a,b){
 const h=Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y);
 if(h<=skin)return 0;
 const dx=a.x-b.x,dz=a.z-b.z;
 let area=Infinity;
 for(const box of [a,b]){
  const sx=box.c,sz=box.s;
  const intersect=(axisX,axisZ)=>{
   const l=radius(a,axisX,axisZ),r=radius(b,axisX,axisZ);
   return Math.min(2*l,2*r,l+r-Math.abs(dx*axisX+dz*axisZ));
  };
  const w=intersect(sx,sz),d=intersect(-sz,sx);
  if(w<=skin||d<=skin)return 0;
  area=Math.min(area,w*d);
 }
 return area*h;
}
export function restsOn(top,base){
 const dx=top.x-base.x,dz=top.z-base.z;
 return top.y>=base.y-.001&&top.y<=base.y+base.h+.025&&
  Math.abs(dx*base.c+dz*base.s)<=base.w+skin&&Math.abs(dz*base.c-dx*base.s)<=base.d+skin;
}
export function canAttach(layout,item,id){
 const seen=new Set([item.id]);let current=id;
 while(current){
  if(seen.has(current))return false;
  seen.add(current);const parent=layout.items.find(i=>i.id===current);
  if(!parent)return false;
  current=parent.supportId;
 }
 return !!id;
}
export function validSupport(layout,item,id){
 if(!canAttach(layout,item,id))return false;
 const support=layout.items.find(i=>i.id===id);
 const asset=layout.assets.find(a=>a.id===support.assetId),own=layout.assets.find(a=>a.id===item.assetId);
 return !!(own&&asset&&restsOn(volume(own,item),volume(asset,support)));
}
// The receiver and its supports (e.g. vase, mat, table) can have overlapping solid bounds.
function supports(layout,item){
 const chain=new Set();
 while(item?.supportId&&!chain.has(item.supportId)&&validSupport(layout,item,item.supportId)){
  chain.add(item.supportId);item=layout.items.find(i=>i.id===item.supportId);
 }
 return chain;
}
export function insertionPoint(layout,item,id){
 if(!canAttach(layout,item,id))return null;
 const base=layout.items.find(i=>i.id===id),asset=layout.assets.find(a=>a.id===base.assetId),own=layout.assets.find(a=>a.id===item.assetId);
 if(!asset||!own)return null;
 const receiver=volume(asset,base),insert=volume(own,item);
 const depth=Math.min(receiver.h*.8,insert.h*.48);
 return {x:base.x,z:base.z,y:receiver.y+receiver.h-depth};
}
export function obstruction(layout,item,previous){
 const assets=new Map(layout.assets.map(a=>[a.id,a])),own=assets.get(item.assetId);
 const next=volume(own,item),old=previous&&volume(own,previous),chain=supports(layout,item);
 for(const other of layout.items){
  if(other.id===item.id)continue;
  const asset=assets.get(other.assetId),fixed=volume(asset,other);
  if(previous?.supportId===other.id&&next.y<fixed.y-.001&&old.y>=fixed.y-.001&&restsOn({...next,y:fixed.y},fixed))return asset.name;
  if(chain.has(other.id))continue;
  const depth=overlap(next,fixed);
  // Existing fitted assemblies may touch or interlock. Allow moving out of them.
  if(depth>0&&(!old||depth>overlap(old,fixed)+.000001))return asset.name;
 }
 return '';
}
// Continuous separating-axis intervals catch translations across thin obstacles between pointer events.
export function sweepFraction(layout,item,dest){
 const assets=new Map(layout.assets.map(a=>[a.id,a])),start=volume(assets.get(item.assetId),item);
 const chain=supports(layout,item);
 let fraction=1;
 const dx=dest.x-item.x,dz=dest.z-item.z,dy=(dest.y??0)-(item.y??0);
 for(const other of layout.items){
  if(item.id===other.id)continue;
  const fixed=volume(assets.get(other.assetId),other);
  if(chain.has(other.id)){
   if(other.id===item.supportId&&dy<0&&dest.y<fixed.y&&restsOn({...start,x:dest.x,z:dest.z,y:fixed.y},fixed)){
    fraction=Math.min(fraction,Math.max(0,(fixed.y-start.y)/dy));
   }
   continue;
  }
  if(overlap(start,fixed)>0)continue;
  let enter=0,leave=1;
  function clip(offset,velocity,reach){
   if(reach<=0){leave=-1;return}
   if(Math.abs(velocity)<1e-10){if(Math.abs(offset)>=reach)leave=-1;return}
   const a=(-reach-offset)/velocity,b=(reach-offset)/velocity;
   enter=Math.max(enter,Math.min(a,b));leave=Math.min(leave,Math.max(a,b));
  }
  clip(start.y+start.h/2-fixed.y-fixed.h/2,dy,(start.h+fixed.h)/2-skin);
  for(const box of [start,fixed])for(const [x,z] of [[box.c,box.s],[-box.s,box.c]]){
   clip((start.x-fixed.x)*x+(start.z-fixed.z)*z,dx*x+dz*z,radius(start,x,z)+radius(fixed,x,z)-skin);
  }
  if(enter<leave)fraction=Math.min(fraction,Math.max(0,enter-.001/Math.max(.001,Math.hypot(dx,dy,dz))));
 }
 return fraction;
}
