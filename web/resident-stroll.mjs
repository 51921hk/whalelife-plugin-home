/*! SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {rooms} from './house.mjs';
import {roomAt} from './resident-path.mjs';

const waypoints=[['living',.60,.72],['dining',.35,.52],['foyer',.74,.43],['kitchen',.54,.72],['guest',.36,.66]];
function point(id,u,v){
 const [x,z,right,bottom]=rooms.find(r=>r.id===id).bounds;
 return {room:id,x:x+(right-x)*u,z:z+(bottom-z)*v};
}
// Plan once per outing. Every leg uses the same cached navigation and clearance
// tests as a commanded walk, including the fallback when a doorway is blocked.
export function strollPath(start,nav,token='',avoid=null){
 const offset=parseInt(token.slice(0,4),16)||0;
 const path=[],order=waypoints.map((_,i)=>waypoints[(offset+i)%waypoints.length]);
 let at=start||nav.route(null,point('living',.5,.5))?.[0];
 if(!at)return null;
 const room=roomAt(at.x,at.z)||'living';
 order.push([room,.22,.22],[room,.76,.65],[room,.24,.83]);
 const count=2+(offset%3);let stops=0;
 while(order.length){
  // Visit opposite sides first. A local fallback is still allowed if a
  // doorway is blocked or a nearby user placement obstructs the far stop.
  order.sort((a,b)=>Math.hypot(at.x-point(...b).x,at.z-point(...b).z)-Math.hypot(at.x-point(...a).x,at.z-point(...a).z));
  const goal=point(...order.splice(count===4&&stops>=2?Math.min(1,order.length-1):order.length>4?(offset+stops)%2:0,1)[0]);
  if(Math.hypot(at.x-goal.x,at.z-goal.z)<1.45)continue;
  const leg=nav.route(at,goal,avoid),end=leg?.at(-1);
  if(!end||Math.hypot(end.x-at.x,end.z-at.z)<1.4)continue;
  path.push(...(stops?leg.slice(1):leg));at=end;
  if(++stops===count)break;
 }
 return stops>=2?path:null;
}
