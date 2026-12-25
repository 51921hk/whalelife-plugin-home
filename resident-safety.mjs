/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {distance,physical,present,refuge,reserve,sweptDistance} from './web/roommates.mjs';
import {activityTarget} from './web/resident-activity.mjs';
import {coreRadius} from './web/resident-space.mjs';
import {navigator} from './web/resident-nav.mjs';
import {roomAt} from './web/resident-path.mjs';
import {track} from './web/resident-stride.mjs';
import {follow} from './web/resident.mjs';
import {cabinetStop} from './web/wardrobe.mjs';

const hard=2*coreRadius+.006;
// Old interrupted departures could save an idle point inside the sofa.
// Reconnect only the matching slot on the unchanged layout, without moving it.
export function restoreSofaContact(p,owner,objects){
 if(p?.kind!=='blocked'||p.motion!=='idle'||p.support)return p;
 const life={activityKind:'sofa',sleep:'awake'};
 const seat=reserve(owner,activityTarget(life,objects),life,objects,[]);
 if(!seat?.sharedSeat||distance(p,seat)>.002)return p;
 const stand=navigator(objects).poses(seat)[0]?.anchor;
 if(!stand)return p;
 return {...p,support:seat.support,sharedSeat:seat.sharedSeat,stand,pose:'sit',motion:'sit',transfer:1};
}
export function separateSeats(goal,other){
 return goal?.sharedSeat&&other?.sharedSeat&&goal.sharedSeat!==other.sharedSeat&&
  goal.support?.id&&goal.support.id===other.support?.id&&distance(goal,other)>=.82;
}
// Use the interpolated contact point, not a future seat centre. A resident
// already inside the buffer may wait or move out, never keep moving inward.
export function mayAdvance(previous,next,neighbor){
 if(!present(next)||!present(neighbor))return true;
 const b=physical(neighbor),to=physical(next),gap=distance(b,to);
 const safe=.8;
 if(!present(previous))return gap>=safe;
 const from=physical(previous),was=distance(from,b);
 if(distance(from,to)<1e-7)return was>=hard;
 const nearest=sweptDistance(from,to,b,b);
 if(was<safe)return gap>was+1e-7&&nearest>=was-1e-6;
 return gap>=safe&&nearest>=Math.min(was,hard);
}
export function waiting(p,wear){
 const {x,z}=physical(p);
 return {x,z,room:roomAt(x,z)||'passage',yaw:p.yaw||0,place:'',label:'等通道让开',
  kind:'blocked',motion:'idle',pose:'idle',blocked:true,wear:p.wear||wear};
}
function step(start,end,wear,label,kind,scale){
 const path=[{x:start.x,z:start.z},{x:end.x,z:end.z}];
 const yaw=Math.atan2(end.x-start.x,end.z-start.z);
 const keys=track(path,start.yaw??yaw,yaw,.65,null,null,null,scale);
 return {path,keys,pause:0,wear,next:wear,duration:keys.at(-1).t,
  target:{...path[1],room:roomAt(end.x,end.z)||'foyer',yaw,kind,label,pose:'idle',place:''}};
}
export function yieldRoute(a,peer,objects,scale,now){
 if(!a.pose||!present(peer.pose))return;
 const nav=navigator(objects),here=physical(a.pose),other=physical(peer.pose);
 if(nav.margin(here)<coreRadius)return;
 const future=[];
 if(peer.trip)for(const dt of [0,.5,1,1.5,2])future.push(physical(follow(peer.trip,now/1000+dt)));
 const point=refuge(nav,here,other,future,.8);
 if(!point)return;
 return {legs:[step(here,point,a.pose.wear,'让出通道','yield',scale)],began:now/1000,detour:true};
}
const inside={x:12.18,z:11.9,room:'foyer',yaw:Math.PI};
const outside={x:12.18,z:12.83,room:'foyer',yaw:Math.PI};
export function visitRoute(cfg,pose,cabs,plan){
 const enter=cfg.visit==='arriving';
 const wear=pose?.wear||{outfit:cfg.outfit,shoe:enter?cfg.exterior:1};
 const legs=[];
 let start=pose;
 if(enter&&(!pose||pose.z>12.36)){
  legs.push(step(pose||outside,inside,wear,'进门','doorstep',cfg.scale));
  start={...inside,wear};
 }
 const goal={...cabinetStop(cabs,2,enter?'进门换拖鞋':'换好外出鞋'),dressShelf:2};
 const next={...wear,shoe:enter?1:cfg.exterior};
 const shoes=plan(start||{...inside,wear},goal,next);
 if(!shoes)return;
 legs.push(...shoes);
 if(!enter){
  const at=legs.at(-1).path.at(-1);
  const toDoor=plan({...at,wear:next},{...inside,kind:'doorstep',pose:'idle',label:'走到玄关',place:''},next);
  if(!toDoor)return;
  const last=toDoor.at(-1).path.at(-1);
  if(distance(last,inside)>.26)return;
  legs.push(...toDoor,step(last,outside,next,'回家','doorstep',cfg.scale));
 }
 return legs;
}
