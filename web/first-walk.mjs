/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {navigator as indoorMap,clearance} from './resident-nav.mjs';
import {furnishingsForResident,roomAt} from './resident-path.mjs';
import {rooms,walls} from './house.mjs';
import {seatPlan,seatTrip} from './player-seat.mjs';
import {physical,present} from './roommates.mjs';

const distance=(p,q)=>Math.hypot(p.x-q.x,p.z-q.z);
const doors=walls.flatMap(w=>w.holes.filter(h=>h.kind==='door').map(h=>{
 const x=w.axis==='x',center=(h.a+h.b)/2,hinge=h.hinge==='low'?h.a+.038:h.b-.038;
 return {id:h.id,x:x?center:w.at,z:x?w.at:center,axis:w.axis,hinge,swing:h.swing,length:h.b-h.a-.083};
}));
// Same hinge and jamb inset as the open door in scene.mjs. Use the
// capsule's end caps too, so a head-on approach to its tip cannot slip in.
function leafGap(door,p){
 const h=door.axis==='x',across=(h?p.x:p.z)-door.hinge;
 const along=((h?p.z:p.x)-(h?door.z:door.x))*door.swing;
 return Math.hypot(across,Math.max(0,-along,along-door.length));
}
export const stepRadius=clearance;
export function roomName(p){
 const id=roomAt(p.x,p.z);
 return rooms.find(r=>r.id===id)?.name||(p.z>12.36?'庭院':'过道');
}
// The player shares scene reservations, never the residents’ saved agenda.
export function walkSpace(layout){
 const objects=furnishingsForResident(layout);
 // The standing camera can be taller than the two residents.
 const leaves=doors.map(d=>{
  const x=d.axis==='x',mid=d.swing*d.length/2;
  return {id:'leaf/'+d.id,name:'门',x:x?d.hinge:d.x+mid,z:x?d.z+mid:d.hinge,y:0,w:x?.082:d.length+.082,d:x?d.length+.082:.082,h:2,c:1,s:0};
 });
 const nav=indoorMap([...objects.map(o=>o.y>=1.55&&o.y<1.92?{...o,y:1.54}:o),...leaves]);
 function free(p,people){
  return Number.isFinite(p.x+p.z)&&nav.safe(p,p,stepRadius)&&doors.every(d=>leafGap(d,p)>=stepRadius+.041)&&people.every(q=>distance(p,q)>.58);
 }
 function start(people,saved){
  if(saved&&free(saved,people))return {x:saved.x,z:saved.z};
  const entry={x:12.18,z:10.52};
  for(const area of ['foyer','dining','living','kitchen','main','guest']){
   const [minX,minZ,maxX,maxZ]=rooms.find(r=>r.id===area).bounds;
   let best=null,score=Infinity;
   if(area==='foyer'&&free(entry,people))return entry;
   for(let z=minZ+.32;z<maxZ-.3;z+=.18)for(let x=minX+.32;x<maxX-.3;x+=.18){
    const p={x,z},value=distance(p,entry)-Math.min(nav.margin(p),.65);
    if(value<score&&free(p,people)){score=value;best=p}
   }
   if(best)return best;
  }
  return null;
 }
 function safe(a,b,people){
  if(!nav.safe(a,b,stepRadius))return false;
  for(const q of people){
   const d=distance(a,q);
   if(d<.56?distance(b,q)<=d:distance(b,q)<.56)return false;
  }
  // Respect the open leaf inside each jamb, including the entrance.
  for(const door of doors){
   if(distance(b,door)>1.65)continue;
   const gap=leafGap(door,b);
   if(gap<stepRadius+.041&&gap<=leafGap(door,a))return false;
  }
  return true;
 }
 function move(p,dx,dz,people){
  const count=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.025));
  dx/=count;dz/=count;
  for(let i=0;i<count;i++){
   let next={x:p.x+dx,z:p.z+dz};
   if(!safe(p,next,people)){
    const x={x:p.x+dx,z:p.z},z={x:p.x,z:p.z+dz};
    next=Math.abs(dx)>Math.abs(dz)?(dx&&safe(p,x,people)?x:z):(dz&&safe(p,z,people)?z:x);
    if(!safe(p,next,people))break;
   }
   p=next;
  }
  return p;
 }
 return {start,move,free,safe,nav,objects,floor:nav.floorAt};
}
const clamp=(a,l,h)=>Math.min(h,Math.max(l,a));
const mix=(a,b,rate,t)=>b+(a-b)*Math.exp(-rate*t);
export function walkMotion(onSeat=()=>{},feedback=()=>{}){
 let journey=null;
 function sit(id,claims=[],surface){
  if(journey)return '请先起身或取消当前入座。';
  const plan=seatPlan(space,point,id,people,claims,surface);
  if(plan.error)return plan.error;
  journey=seatTrip(plan);stop();onSeat(plan.target);return '';
 }
 function clearSeat(reset){
  if(!journey)return;
  if(reset&&journey.stage!=='approach')point=journey.anchor;
  journey=null;onSeat(null);stop();
 }
 function rise(){
  journey?.rise();
  if(journey?.stage==='done')clearSeat(false);
 }
 let space,point,people=[],vx=0,vz=0,floor=0,phase=0,amount=0,yaw=.49,pitch=-.112,side=0,advance=0;
 function stop(){vx=vz=side=advance=amount=0}
 function enter(layout,poses,reset=false){
  clearSeat(true);space=walkSpace(layout);
  people=poses.filter(present).map(physical);
  const p=space.start(people,!reset&&point);
  if(!p)return false;
  if(reset||!point||distance(point,p)>.01){yaw=.49;pitch=-.112}
  point=p;floor=space.floor(point.x,point.z);stop();return true;
 }
 function look(dx,dy){yaw+=dx;pitch=clamp(pitch+dy,-1.445,1.30)}
 function step(seconds,keys,poses,bob=true){
  const dt=clamp(seconds,0,.055);
  people=poses.filter(present).map(physical);
  look((keys.turn||0)*dt*1.78,0);
  const f=keys.forward||0,r=keys.right||0;
  if(f||r)rise();
  const p=point;
  let seated;
  if(journey){
   const result=journey.step(dt,p,yaw,pitch,people,space);
   ({point,yaw,pitch}=result);
   if(result.message)feedback(result.message);
   if(result.stage==='done')clearSeat(false);
   else seated={seatMix:result.seatMix,seatY:result.seatY,seatYaw:result.seatYaw,stage:result.stage,seatSingle:!journey.target.sharedSeat,seat:journey.target.support.id};
  }
  const s=Math.sin(yaw),c=Math.cos(yaw);
  const speed=(keys.fast?2.36:1.48)/Math.max(1,Math.hypot(f,r));
  if(!seated){
   vx=mix(vx,(-f*s+r*c)*speed,16,dt);
   vz=mix(vz,(-f*c-r*s)*speed,16,dt);
   if(Math.abs(vx)+Math.abs(vz)<.006)vx=vz=0;
   if(vx||vz)point=space.move(point,vx*dt,vz*dt,people);
  }
  const dx=point.x-p.x,dz=point.z-p.z,d=Math.hypot(dx,dz);
  // Follow the actual distance travelled, not held keys or the frame rate.
  const intensity=seated&&seated.stage!=='approach'?0:clamp(d/Math.max(dt,.0001)/1.45,0,1.18);
  phase=(phase+d*Math.PI/.65)%(2*Math.PI);
  amount=mix(amount,intensity,18,dt);
  if(amount<.002)amount=0;
  if(d>1e-6){
   side=mix(side,(dx*c-dz*s)/d,22,dt);
   advance=mix(advance,(-dx*s-dz*c)/d,22,dt);
  }
  const ground=space.floor(point.x,point.z);
  floor=mix(floor,ground,23,dt);
  if(Math.abs(floor-ground)<.0001)floor=ground;
  const k=bob?amount:0,sway=Math.sin(phase)*k;
  return {...point,...seated,yaw,pitch,phase,amount,floor,ground,side,advance,
   roll:.006*sway,bounce:-.021*Math.cos(phase*2)*k,
   sway:.019*sway,active:!!(seated&&seated.stage!=='seated'||vx||vz||amount||keys.turn||floor!==ground||f||r)};
 }
 return {enter,step,look,stop,sit,rise,leave:()=>clearSeat(true),get position(){return point},get floorAt(){return space.floor}};
}
