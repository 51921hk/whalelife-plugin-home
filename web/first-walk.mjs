/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {clampPitch} from './first-controls.mjs';
import {navigator as indoorMap,clearance} from './resident-nav.mjs';
import {furnishingsForResident,roomAt} from './resident-path.mjs';
import {rooms,walls} from './house.mjs';
import {isTelevision} from './device.mjs';
import {offerable} from './drink-menu.mjs';
import {fixtureNear} from './vending.mjs';
import {seatPlan,seatTrip} from './player-seat.mjs';
import {physical,present,sweptDistance} from './roommates.mjs';
import {streetHint,southGate,streetArea,streetFree,streetFloor,streetName} from './street-map.mjs';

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
 const street=streetName(p);
 if(street)return street;
 const id=roomAt(p.x,p.z);
 return rooms.find(r=>r.id===id)?.name||(p.z>12.36||p.x<-.18||p.x>19.98||p.z<-.18?'庭院':'过道');
}
// Resolve the small list once per layout revision, not on every camera tick.
export function interactions(layout){
 const items=new Map(layout.items.map(i=>[i.id,i]));
 return furnishingsForResident(layout).flatMap(o=>{
  const type=isTelevision(items.get(o.id),o)?'tv':/衣柜|衣橱|衣帽柜|鞋.*柜|换鞋凳/.test(o.name)?'closet':'';
  if(!type)return [];
  return [{...o,type,room:roomAt(o.x,o.z)}];
 });
}
export function nearAction(p,people,objects,carrying,nearGate){
 if(!p||p.stage&&p.stage!=='seated')return null;
 const fixture=fixtureNear(p);
 if(fixture)return {type:fixture==='mailbox'?'mail':fixture};
 if(nearGate)return {type:'gate'};
 const room=roomAt(p.x,p.z);
 if(!room)return null;
 let min=Infinity,result=null;
 if(carrying){
  for(const [index,resident] of people.entries()){
   if(!offerable(resident))continue;
   const q=physical(resident),d=distance(p,q);
   if(d<=2.35&&d<min&&roomAt(q.x,q.z)===room){
    min=d;result={type:'give',other:index===1};
   }
  }
  if(result)return result;
 }
 for(const o of objects){
  if(room!==o.room||p.stage&&o.type!=='tv')continue;
  const x=p.x-o.x,z=p.z-o.z;
  const u=Math.abs(x*o.c+z*o.s)-o.w/2,v=Math.abs(z*o.c-x*o.s)-o.d/2;
  const d=Math.hypot(Math.max(0,u),Math.max(0,v));
  if(d<min&&d<=1.65){
   min=d;result={type:o.type,id:o.id,other:room==='guest'};
  }
 }
 return result;
}

// The player shares scene reservations, never the residents’ saved agenda.
export function walkSpace(layout,gate){
 const objects=furnishingsForResident(layout);
 // The standing camera can be taller than the two residents.
 const leaves=doors.map(d=>{
  const x=d.axis==='x',mid=d.swing*d.length/2;
  return {id:'leaf/'+d.id,name:'门',x:x?d.hinge:d.x+mid,z:x?d.z+mid:d.hinge,y:0,w:x?.082:d.length+.082,d:x?d.length+.082:.082,h:2,c:1,s:0};
 });
 const nav=indoorMap([...objects.map(o=>o.y>=1.55&&o.y<1.92?{...o,y:1.54}:o),...leaves]);
 // The gate slides outside the fence. Reserve the whole moving leaf until
 // the gap is wide enough for both shoulders, in either direction.
 function streetPass(p){
  if(p.z>southGate.inside&&p.z<southGate.outside&&Math.abs(p.x-southGate.x)<southGate.halfWidth&&!(gate?.fraction>=.96))return false;
  return streetFree(p,stepRadius);
 }
 function free(p,people){
  return Number.isFinite(p.x+p.z)&&(streetArea(p)?streetPass(p):nav.safe(p,p,stepRadius))&&
   doors.every(d=>leafGap(d,p)>=stepRadius+.041)&&people.every(q=>distance(p,q)>.58);
 }
 function start(people,saved){
  if(saved&&free(saved,people))return {x:saved.x,z:saved.z};
  // Returning from overhead while someone occupies the previous foothold
  // must not teleport a walker across the fence or through a closed gate.
  if(saved&&streetArea(saved)){
   const inside=saved.z<southGate.z,passage=inside&&saved.z>=southGate.apron&&Math.abs(saved.x-southGate.x)<=.65;
   for(let i=1;i<=24;i++)for(let j=0;j<16;j++){
    const p={x:saved.x+.12*i*Math.sin(j*Math.PI/8),z:saved.z+.12*i*Math.cos(j*Math.PI/8)};
    if((p.z<southGate.z)!==inside)continue;
    // If both residents occupy the threshold, look farther back along the
    // garden walk. Never fall through to the indoor spawn from the street.
    if(passage?Math.abs(p.x-southGate.x)>.65:!streetArea(p))continue;
    if(free(p,people))return p;
   }
   return null;
  }
  if(saved&&roomName(saved)==='庭院'){
   // A resident may have stepped onto the west deck while this camera
   // was inactive. Stay on this side of the house and the same gate.
   for(let i=1;i<=20;i++)for(let j=0;j<16;j++){
    const p={x:saved.x+.12*i*Math.sin(j*Math.PI/8),z:saved.z+.12*i*Math.cos(j*Math.PI/8)};
    if(!streetArea(p)&&roomName(p)==='庭院'&&free(p,people)&&nav.safe(saved,p,stepRadius))return p;
   }
   return null;
  }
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
  if(streetArea(a)||streetArea(b)){
   // Both maps include the last few centimetres of the garden walk.
   // Sample both ways so even an unusually long step cannot skip a rail.
   const count=Math.max(1,Math.ceil(distance(a,b)/.025001));
   for(let i=1;i<=count;i++){
    const q=i===count?b:{x:a.x+(b.x-a.x)*i/count,z:a.z+(b.z-a.z)*i/count};
    if(streetArea(q)?!streetPass(q):!nav.safe(q,q,stepRadius))return false;
   }
  }else if(!nav.safe(a,b,stepRadius))return false;
  for(const q of people){
   const d=distance(a,q);
   if(d<.56&&distance(b,q)<=d)return false;
   if(sweptDistance(a,b,q,q)<(d<.56?d-1e-8:.56))return false;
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
 function floor(x,z){
  const p={x,z};
  return streetArea(p)?streetFloor(p):nav.floorAt(x,z);
 }
 return {start,move,free,safe,nav,objects,floor};
}
const clamp=(a,l,h)=>Math.min(h,Math.max(l,a));
const mix=(a,b,rate,t)=>b+(a-b)*Math.exp(-rate*t);
export function walkMotion(onSeat=()=>{},feedback=()=>{},gate){
 let journey=null,hintCooldown=0;
 function sit(id,claims=[],surface){
  if(journey)return '请先起身或取消当前入座。';
  if(streetArea(point))return '请先从院门回到庭院，再选择屋里的座位。';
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
  clearSeat(true);space=walkSpace(layout,gate);
  people=poses.filter(present).map(physical);
  const p=space.start(people,!reset&&point);
  if(!p)return false;
  if(reset||!point||distance(point,p)>.01){yaw=.49;pitch=-.112}
  point=p;floor=space.floor(point.x,point.z);stop();return true;
 }
 // Changes to the selected channel, annotations and locks advance the
 // layout revision too. Only a physical change invalidates a planned transfer.
 function sync(layout,poses){
  if(space&&JSON.stringify(space.objects)===JSON.stringify(furnishingsForResident(layout)))return true;
  return enter(layout,poses);
 }
 // This is an explicit player jump. It never moves either resident, releases
 // their seat, or places the player in the private room or in a crossing.
 function find(index,poses){
  const resident=poses[index];
  if(!present(resident))return '这位住户暂时不在附近。';
  const target=physical(resident),room=roomName(target);
  if(room==='卫生间'||resident.kind==='bathroom')return '住户需要一点私人空间，稍后再来吧。';
  const occupied=poses.filter(present).map(physical);
  const angle=resident.yaw??0;
  for(const r of [1.72,1.36,1.02,2.13,2.56]){
   for(let i=0;i<20;i++){
    const a=angle+(i%2?1:-1)*Math.ceil(i/2)*Math.PI/10;
    const q={x:target.x+Math.sin(a)*r,z:target.z+Math.cos(a)*r};
    if(roomName(q)!==room||room.includes('斑马线')||!space.free(q,occupied))continue;
    if(Math.abs(q.x-southGate.x)<1.15&&Math.abs(q.z-southGate.z)<.85)continue;
    clearSeat(false);stop();point=q;floor=space.floor(q.x,q.z);
    yaw=Math.atan2(q.x-target.x,q.z-target.z);pitch=-.30;
    return '';
   }
  }
  return '附近没有合适的落脚点，请稍后再试。';
 }
 function look(dx,dy){yaw+=dx;pitch=clampPitch(pitch+dy)}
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
  hintCooldown=Math.max(0,hintCooldown-dt);
  if(!seated&&!hintCooldown&&(f||r)&&d<dt*Math.hypot(vx,vz)*.55){
   const hint=streetHint(point);
   if(hint){feedback(hint);hintCooldown=5}
  }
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
 return {enter,sync,step,look,stop,sit,rise,find,leave:()=>clearSeat(true),get position(){return point},get floorAt(){return space.floor}};
}
