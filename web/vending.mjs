/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {southGate} from './street-map.mjs';

// The collision survey, cabinet and server all use the same south frontage.
// The counter faces north. Never offer a purchase across the carriageway.
export const dispenser=Object.freeze({x:southGate.x-2.13,z:southGate.fence+14.07});
const post={x:southGate.x-1.438,z:southGate.fence-.235};
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
function accessible(p){
 return p.z<=dispenser.z-.37&&distance(p,dispenser)<=2.76;
}
export function fixtureNear(p){
 if(!p)return '';
 if(accessible(p))return 'vending';
 const d=distance(p,post);
 return d<=2.08&&d<distance(p,southGate)?'mailbox':'';
}

// A ray/AABB test avoids making the huge street mesh pickable. Mail can
// also be clicked explicitly from the hinge side when F operates the gate.
function hits(ray,q,x,y,Y,z){
 let near=0,far=Infinity;
 for(const [k,low,high] of [['x',q.x-x,q.x+x],['y',y,Y],['z',q.z-z,q.z+z]]){
  const o=ray.origin[k],d=ray.direction[k];
  if(!Number.isFinite(o+d))return false;
  if(Math.abs(d)<1e-8){if(o<low||o>high)return false;continue}
  const a=(low-o)/d,b=(high-o)/d;
  near=Math.max(near,Math.min(a,b));far=Math.min(far,Math.max(a,b));
 }
 return near<=far&&far>0&&near<3.6;
}
export function fixtureHit(p,ray){
 if(!p||!ray?.origin||!ray.direction)return '';
 if(accessible(p)&&hits(ray,dispenser,.604,-.122,1.97,.483))return 'vending';
 return distance(p,post)<=2.08&&hits(ray,post,.24,.56,1.14,.198)?'mailbox':'';
}
