/*! SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {coreRadius,comfortRadius} from './resident-space.mjs';

function localPoint(object,point){
 const dx=point.x-object.x,dz=point.z-object.z;
 return {u:dx*object.c+dz*object.s,v:dz*object.c-dx*object.s};
}
function worldPoint(object,u,v){
 return {x:object.x+u*object.c-v*object.s,z:object.z+u*object.s+v*object.c};
}
const clamp=(value,limit)=>Math.max(-limit,Math.min(limit,value));
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);

// A hob or sink can sit on top of another imported cabinet. Approach its
// supporting countertop from an exposed edge, keeping the fixture as aim.
export function workSurface(fixture,objects){
 const supporting=objects.filter(o=>{
  if(o===fixture||o.y>=fixture.y||Math.abs(o.y+o.h-fixture.y)>.25)return false;
  const p=localPoint(o,fixture);
  return Math.abs(p.u)<=o.w/2+.04&&Math.abs(p.v)<=o.d/2+.04;
 });
 supporting.sort((a,b)=>Math.abs(a.y+a.h-fixture.y)-Math.abs(b.y+b.h-fixture.y));
 return supporting[0]||fixture;
}
function seatPoints(goal){
 const s=goal.support;
 if(goal.sharedSeat||goal.pose!=='sit')return [goal];
 const points=[goal],side=Math.max(0,s.w/2-.20),front=Math.max(0,s.d/2-.18);
 for(const x of [0,-.55,.55,-1,1])for(const z of [0,-.75,.75]){
  points.push(worldPoint(s,x*side,z*front));
 }
 // A compact stool may have a safe side approach even if its centre
 // lies inside a neighbour's clearance margin. Stay on the seat surface.
 if(goal.kind==='seat'&&Math.min(s.w,s.d)<.5){
  const r=Math.min(.10,Math.min(s.w,s.d)*.28);
  for(const u of [-r,0,r])for(const v of [-r,0,r])points.push(worldPoint(s,u,v));
 }
 return points;
}
export function interactionPoses(goal,safe){
 const surface=goal.worktop,object=surface||goal.support;
 if(!object)return [goal];
 const results=[],seen=new Set();
 for(const seat of seatPoints(goal)){
  const aim=localPoint(object,surface?goal.lookAt:seat);
  for(const [axis,sign] of [['v',1],['v',-1],['u',1],['u',-1]]){
   if(goal.mirror&&(axis!=='v'||sign!==1))continue;
   const alongWidth=axis==='v';
   const tangent=alongWidth?aim.u:aim.v;
   const half=(alongWidth?object.w:object.d)/2;
   const normalHalf=(alongWidth?object.d:object.w)/2;
   for(const offset of surface?[0,-.30,.30]:[0]){
    const along=clamp(tangent+offset,Math.max(0,half-.10));
    const edgeAt=gap=>alongWidth?worldPoint(object,along,sign*(normalHalf+gap)):worldPoint(object,sign*(normalHalf+gap),along);
    const spacing=goal.mirror?.413:goal.kind==='shoes'?.422:goal.kind==='wash'?.413:goal.habit?.40:coreRadius+.018;
    const contact=surface?edgeAt(spacing):seat;
    // Only the owned seat/bed volume may overlap the resident during
    // transfer. A counter and all third-party objects retain the hard core.
    const owned=surface?undefined:object.id;
    if(!safe(contact,contact,coreRadius,owned))continue;
    for(const gap of goal.habit?[spacing+.12,spacing]:[comfortRadius+.065,coreRadius+.055]){
     const anchor=edgeAt(gap);
     if(!safe(anchor,anchor)||!safe(anchor,contact,coreRadius,owned))continue;
     const reach=distance(contact,anchor);
     if(!surface&&reach>(goal.pose==='lie'?1.85:1.45))continue;
     const id=[anchor.x,anchor.z,contact.x,contact.z].map(v=>v.toFixed(3)).join('/');
     if(!seen.has(id)){
      seen.add(id);
      const angle=surface?Math.atan2(goal.lookAt.x-contact.x,goal.lookAt.z-contact.z):goal.yaw;
      const facePreference=goal.pose==='sit'?1-Math.cos(Math.atan2(anchor.x-contact.x,anchor.z-contact.z)-angle):0;
      const bias=gap<comfortRadius?.30:0;
      const score=surface?distance(contact,goal.lookAt)+bias:reach+1.25*distance(contact,goal)+facePreference*.16+bias;
      results.push({score,pose:{...goal,x:contact.x,z:contact.z,yaw:angle,anchor}});
     }
     break;
    }
   }
  }
 }
 results.sort((a,b)=>a.score-b.score);
 return results.map(result=>result.pose);
}
