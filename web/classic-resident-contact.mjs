/*! SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import * as T from './vendor/three.mjs';
const clamp=T.MathUtils.clamp;
const difference=new T.Vector3();

// Signed distance to a saved, oriented footprint extruded to its actual height.
export function boxDistance(p,b,normal){
 const x=p.x-b.x,z=p.z-b.z,u=x*b.c+z*b.s,v=z*b.c-x*b.s;
 const y=p.y-b.y-b.h*.5,du=Math.abs(u)-b.w*.5,dv=Math.abs(v)-b.d*.5,dy=Math.abs(y)-b.h*.5;
 const dx=Math.max(0,du),dz=Math.max(0,dv),dh=Math.max(0,dy);
 const outside=Math.hypot(dx,dz,dh);
 if(outside){
  if(normal)normal.set(dx*Math.sign(u)*b.c-dz*Math.sign(v)*b.s,dh*Math.sign(y),dx*Math.sign(u)*b.s+dz*Math.sign(v)*b.c).multiplyScalar(1/outside);
  return outside;
 }
 const d=Math.max(du,dv,dy);
 if(normal){
  if(d===dy)normal.set(0,y>=0?1:-1,0);
  else if(d===du)normal.set(b.c,0,b.s).multiplyScalar(u>=0?1:-1);
  else normal.set(-b.s,0,b.c).multiplyScalar(v>=0?1:-1);
 }
 return d;
}
export function nearestFurniture(p,nearby,radius,normal,ignore){
 let nearest=radius;
 for(const b of nearby||[]){
  if(b.id===ignore||!Number.isFinite(b.h)||p.y<b.y-radius||p.y>b.y+b.h+radius)continue;
  const d=boxDistance(p,b,difference);
  if(d<nearest){nearest=d;normal.copy(difference)}
 }
 return nearest;
}

export function armGuard(template){
 const normal=new T.Vector3(),wrist=new T.Vector3(),elbow=new T.Vector3(),mid=new T.Vector3();
 const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),q=new T.Quaternion(),frame=new T.Quaternion(),inverse=new T.Quaternion(),limited=new T.Quaternion();
 const arms=['Left','Right'].map(side=>({upper:template.getObjectByName(side+'Arm'),fore:template.getObjectByName(side+'ForeArm'),hand:template.getObjectByName(side+'Hand'),push:new T.Vector3(),target:new T.Vector3()}));
 const mesh=template.getObjectByProperty('isSkinnedMesh',true);
 for(const [i,arm] of arms.entries()){
  // The kimono's low outer hem is weighted to the forearm, below the palm.
  arm.cuff=arm.fore.worldToLocal(mesh.localToWorld(new T.Vector3(i?-.191:.191,.305,.086)));
 }
 const regular=[.12,.78,1.30],wide=[.12,.78,1.30,-1];
 function rotate(bone,end,offset,gain,limit){
  bone.getWorldPosition(a);end.getWorldPosition(b).sub(a);c.copy(b).addScaledVector(offset,gain);
  if(c.lengthSq()<1e-8||b.lengthSq()<1e-8)return;
  q.setFromUnitVectors(b.normalize(),c.normalize());
  const angle=2*Math.acos(clamp(q.w,-1,1));
  if(angle>limit)q.copy(limited.identity().rotateTowards(q,limit));
  bone.parent.getWorldQuaternion(frame);bone.quaternion.premultiply(q.premultiply(inverse.copy(frame).invert()).multiply(frame));
 }
 return (sample,dt)=>{
  for(const arm of arms){
   const {upper,fore,hand,push,target}=arm;
   target.set(0,0,0);
   if(dt>.22||sample.motion==='lie'){push.set(0,0,0);continue}
   fore.getWorldPosition(elbow);hand.getWorldPosition(wrist);
   // Also sample the cuff and palm beyond the wrist joint. A box top and
   // its upright edge may need different correction directions.
   let depth=0;
   for(const f of sample.wear?.outfit===12?wide:regular){
    if(f<0)mid.copy(arm.cuff).applyMatrix4(fore.matrixWorld);else mid.lerpVectors(elbow,wrist,f);
    const radius=f<0?.118:f<.2?.105:.14;
    const gap=nearestFurniture(mid,sample.nearby,radius,normal,sample.support?.id);
    if(gap<radius&&radius-gap>depth){
     depth=radius-gap;target.copy(normal).multiplyScalar(Math.min(.135,depth)*1.16);
     target.y=Math.max(target.y,Math.min(.048,depth*.48));
    }
   }
   push.lerp(target,1-Math.exp(-Math.max(0,dt)*(target.lengthSq()>push.lengthSq()?20:9)));
   if(push.lengthSq()<1e-8)continue;
   // The upper arm already carries the wrist. Spend a single lateral
   // budget, then lift in the sagittal plane instead of folding in twice.
   rotate(upper,fore,push,.44,.105);
   upper.parent.getWorldQuaternion(frame);
   a.set(1,0,0).applyQuaternion(frame);
   const lift=Math.min(.32,Math.max(0,push.y)*3.2+Math.abs(push.dot(a))*1.45);
   if(lift>0){
    upper.getWorldQuaternion(inverse).invert();
    fore.quaternion.premultiply(q.setFromAxisAngle(a.applyQuaternion(inverse),-lift));
   }
  }
 };
}
