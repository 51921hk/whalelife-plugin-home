/*! SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {duration as dwellSeconds,manualQuietSeconds,planPoint} from './home-state.mjs';
import {awake} from './home-runtime.mjs';
import {itemPlan,syncActivity} from './routine-items.mjs';
import {habitStops,habitNames} from './home-habits.mjs';
import {windowTarget,agendaClient,activityPresence,houseCapabilities,televisionWitness} from './resident-agenda.mjs';
import {routineLife,homeHour,periodOf,quietSeconds,phaseName} from './home-period.mjs';
import {rooms,center} from "./house.mjs";
import {furnishingsForResident,roomAt} from './resident-path.mjs';
import {activityTarget,seatTarget} from './resident-activity.mjs';
import {distance,sweptDistance} from './roommates.mjs';

import {stageDressing,finishDressing} from './closet-rules.mjs';
import {closets,cabinetStop,desired,dressingStops,shelves,names,shoeProtectionSeconds} from './wardrobe.mjs';

import {track,stride,classicGait,soleOffsets} from './resident-stride.mjs';
import {coreRadius} from './resident-space.mjs';
import {passageSample,ticketTime} from './passage.mjs';
import {navigator} from './resident-nav.mjs';

import {gardenKind,gardenTarget,gardenRoute,groundPose} from './garden-life.mjs';
import {strollPath} from './resident-stroll.mjs';
const continuing=Symbol('current walk');
import {streetName} from './street-map.mjs';
function walking(target,wear,keys,t,effort=1){
 const p={...target,...stride(keys,t),motion:'walk',support:null,wear,age:t};
 if(target.outing){p.room=streetName(p)?'street':'garden';p.place=''}
 if(target.kind==='stroll')p.room=roomAt(p.x,p.z)||target.room;
 p.pace*=effort;p.vx*=effort;p.vz*=effort;p.angular*=effort;p.effort*=effort;
 p[continuing]={keys,t};return p;
}
// A change of activity should not reverse the character mid-stride. Brake on
// the existing checked curve, then bring the trailing foot underneath her.
function brakeLeg(here,nav){
 const src=here?.[continuing];if(!src||!here.wear)return;
 const T=Math.min(.46,Math.max(.18,here.pace/1.95),2*(src.keys.at(-1).t-src.t));
 if(T<.03)return;
 let a=here;
 for(let i=1;i<=12;i++){
  const b=stride(src.keys,src.t+.5*T*i/12);
  if(!nav.safe(a,b))return;
  a=b;
 }
 return {wear:here.wear,next:here.wear,path:[{x:a.x,z:a.z}],keys:[],pause:0,duration:T+.60,
  brake:{...src,T},target:{kind:here.kind,room:here.room,place:here.place,label:here.label,pose:'idle',yaw:a.yaw}};
}
function slow(leg,t){
 const {keys,t:start,T}=leg.brake,u=Math.min(t/T,1);
 const p=walking(leg.target,leg.wear,keys,start+u*(1-u*.5)*T,1-u);
 if(t<=T)return p;
 delete p[continuing];
 const first=p.feet[0].lift>=p.feet[1].lift?0:1;
 for(let i=0;i<2;i++){
  const f=p.feet[i],v=Math.min(1,Math.max(0,(t-T)/.30-(i===first?0:1))),k=v*v*(3-2*v);
  const height=1.48*(keys[0].ratio??1),sign=i?-1:1,sole=soleOffsets(keys),side=sign*sole.side*height,fore=sole.fore*height;
  const x=p.x+side*Math.cos(p.yaw)+fore*Math.sin(p.yaw),z=p.z-side*Math.sin(p.yaw)+fore*Math.cos(p.yaw);
  const lift=Math.min(.035,.22*Math.hypot(x-f.x,z-f.z));
  f.x+=(x-f.x)*k;f.z+=(z-f.z)*k;f.yaw+=Math.atan2(Math.sin(p.yaw-f.yaw),Math.cos(p.yaw-f.yaw))*k;
  f.lift=f.lift*(1-k)+lift*Math.sin(v*Math.PI)**2;f.swing=f.lift>1e-7?1:0;
 }
 return p;
}
export const onSharedSofa=p=>!!(p?.sharedSeat&&p.support&&p.support.id!=='garden-bench'&&
 (p.kind==='sofa'||p.kind==='blocked')&&p.motion==='sit'&&!p.leaving&&(p.transfer??1)>=1);

// Validate the transfer AND the onward journey before giving up a seat.
// The arrival dock may now be on the wrong side of a seated neighbour.
export function itinerary(here,dest,objects,cabs,want,speed,autoIndoor=true,avoid=null,ratio=1,gait=classicGait()){
 const nav=navigator(objects);
 const plan=origin=>planLegs(origin,dest,nav,cabs,want,speed,autoIndoor,avoid,ratio,gait);
 if(!onSharedSofa(here)||!avoid)return plan(here);
 const stands=nav.poses({...here,pose:'sit'}).map(g=>g.anchor);
 // Prefer a short diagonal step off the front to sliding along the cushion
 // towards an armrest. Work in sofa coordinates, including rotated layouts.
 const s=here.support,dx=here.x-s.x,dz=here.z-s.z;
 const u=dx*s.c+dz*s.s,v=dz*s.c-dx*s.s;
 for(const offset of [.6,1.12]){
  const side=Math.sign(u)*Math.min(offset,Math.max(0,s.w/2+.04-Math.abs(u)));
  const out=Math.sign(v)*(s.d/2+coreRadius+.055)-v;
  if(side&&out)stands.push({x:here.x+side*s.c-out*s.s,z:here.z+side*s.s+out*s.c});
 }
 stands.sort((a,b)=>distance(here,a)-distance(here,b));
 if(here.stand)stands.unshift(here.stand);
 const gap=distance(here,avoid),buffer=Math.max(.8,avoid.radius??0);
 for(const [i,stand] of stands.entries()){
  if(!stand||stands.slice(0,i).some(p=>distance(stand,p)<.001))continue;
  if(!nav.safe(stand,stand)||!nav.safe(here,stand,coreRadius,here.support.id))continue;
  if(distance(stand,avoid)<buffer||sweptDistance(here,stand,avoid,avoid)<Math.min(gap,buffer)-1e-7)continue;
  const legs=plan({...here,stand});
  if(legs.length&&!legs.some(leg=>leg.target.blocked))return legs;
 }
 return [];
}

// A shared timeline includes both walks and pauses. Reopening during a
// change resumes the same gesture; an elapsed timeline stays at its end.
function planLegs(here,dest,nav,cabs,want,speed,autoIndoor,avoid,ratio,gait){
 let start=here&&(!here.worktop&&here.stand||{x:here.x,z:here.z}),heading=here?.yaw;
 const legs=[];
 const braking=brakeLeg(here,nav);
 if(braking){legs.push(braking);start=braking.path[0];heading=braking.target.yaw}
 for(const step of dest.habit?habitStops(dest,here?.wear||want):dressingStops(cabs,here,dest,want,autoIndoor)){
  let g=step.target,route;
  if(g.kind==='stroll'){
   route=gardenRoute(start,g,nav,avoid,at=>strollPath(at,nav,g.activityToken,onSharedSofa(here)?avoid:null));
   if(route){const end=route.at(-1),prev=route.at(-2);g={...g,...end,place:'',room:roomAt(end.x,end.z)||g.room,yaw:Math.atan2(end.x-prev.x,end.z-prev.z)}}
  }else for(const candidate of nav.poses(g)){
   // Washing and grooming share the same standing point at the vanity.
   if(candidate.mirror&&start&&Math.hypot(start.x-candidate.x,start.z-candidate.z)<.001){
    route=[start];g=candidate;break;
   }
   route=gardenRoute(start,candidate,nav,avoid);
   if(route){g=candidate;break}
  }
  const end=route?.at(-1);
  // Bed and chair contacts are explicit mount/dismount poses. No walking
  // segment is allowed inside the supporting piece of furniture.
  const distant=end&&Math.hypot(end.x-g.x,end.z-g.z);
  const far=g.support?Math.hypot(g.support.w,g.support.d)*.5+.85:g.kind==='wardrobe'?1.2:2.5;
  if(!route||distant>far){
   const safe=start&&nav.margin(start)>coreRadius?start:nav.route(null,start?{...start,room:roomAt(start.x,start.z)}:{...g,support:null})?.[0];
   if(!safe)break;
   legs.push({...step,target:{...g,blocked:true,pose:'idle',kind:'blocked',support:null,label:'通道被家具挡住',place:roomAt(safe.x,safe.z)?'屋内':'玄关'},
    path:[safe],keys:[],duration:0,pause:0,next:step.wear});break;
  }
  const final=g.worktop?g.yaw:g.lookAt?Math.atan2(g.lookAt.x-end.x,g.lookAt.z-end.z):g.yaw;
  const path=start||g.kind==='stroll'||gardenKind(g.kind)?route:[end];
  let cruise=speed;
  if(g.dwell&&(g.kind==='stroll'||g.kind==='garden')){
   const metres=path.reduce((m,p,i)=>i?m+Math.hypot(p.x-path[i-1].x,p.z-path[i-1].z):0,0);
   cruise=Math.max(.36,Math.min(speed,metres/54));
  }
  const keys=track(path,heading??final,final,cruise,nav.speedAt,nav.retreat,nav.passingPoint,ratio,gait);
  const leave=!legs.length&&here?.support&&here.stand&&['sit','lie'].includes(here.motion)?{
   target:{...here},seconds:here.motion==='lie'?2.65:onSharedSofa(here)?Math.max(1.2,distance(here,here.stand)*1.5):1.2}:null;
  if(leave){delete leave.target.feet;delete leave.target.leaving}
  const align=g.worktop?track([end,{x:g.x,z:g.z}],final,final,.32,null,null,null,ratio,gait):null;
  const duration=keys.at(-1).t+(leave?.seconds??0)+(align?.at(-1).t??0);
  legs.push({...step,target:g,path,keys,align,leave,duration});start=g.worktop?{x:g.x,z:g.z}:end;heading=final;
 }
 return legs;
}
export function pendingStops(trip,t){
 if(!trip?.legs.length)return [];
 let elapsed=t-trip.began;
 const result=[];
 for(const leg of trip.legs){
  elapsed-=leg.duration+leg.pause;
  if(elapsed<0||leg===trip.legs.at(-1))result.push(leg.target);
 }
 return result;
}
export function follow(trip,t){
 if(!trip?.legs.length)return null;
 let elapsed=Math.max(0,t-trip.began);
 for(const leg of trip.legs){
  const {path,keys,leave,target,wear,next,pause}=leg;
  let duration=leg.duration;
  if(leg!==trip.legs.at(-1)&&elapsed>=duration+pause){elapsed-=duration+pause;continue}
  if(leg.passes){
   for(let i=leg.passes.length-1;i>=0;i--){
    const pass=leg.passes[i];
    const added=pass.duration-(pass.skip||0);
    duration-=added;
    if(elapsed<pass.at)continue;
    if(elapsed>=pass.at+pass.duration){elapsed-=added;continue}
    if(pass.skip)return walking(target,wear,pass.keys,elapsed-pass.at);
    if(pass.keys||!leave||pass.at>=leave.seconds)return passageSample(pass,elapsed-pass.at,wear);
    elapsed=pass.at;
   }
  }
  if(leg.brake&&elapsed<duration)return slow(leg,elapsed);
  if(leave&&elapsed<leave.seconds){
   return {...leave.target,transfer:(leave.target.transfer??1)*(1-elapsed/leave.seconds),leaving:true,wear:leave.target.wear};
  }
  const alignmentAt=(leave?.seconds??0)+(keys.at(-1)?.t??0);
  if(leg.align?.length>1&&elapsed>=alignmentAt&&elapsed<duration){
   return walking(target,wear,leg.align,elapsed-alignmentAt);
  }
  if(elapsed<duration&&keys.length>1){
   return walking(target,wear,keys,elapsed-(leave?.seconds??0));
  }
  const end=leg.align?{x:target.x,z:target.z}:path.at(-1),age=Math.max(0,elapsed-duration);
  const yaw=keys.at(-1)?.yaw??target.yaw;
  const mounted=target.support&&['lie','sit'].includes(target.pose);
  return {...target,x:mounted?target.x:end.x,z:mounted?target.z:end.z,stand:end,yaw,motion:target.pose,
   transfer:leg.staySeated?1:mounted?Math.min(1,age/(target.pose==='lie'?2.65:1.2)):0,
   shoePhase:target.kind==='shoes'&&pause?Math.min(1,age/pause):undefined,
   inspectAge:target.kind==='wardrobe'&&wear.outfit!==next.outfit&&age>=pause*.5?age-pause*.5:undefined,
   // Also ignore stale arrival snapshots in journeys saved before 0.32.
   wear:leg.swap||age<pause*.5||(!pause&&target.pose!=='lie')?wear:next,age};
 }
}

export function resident(update){
 let neighbors=null;
 let apertures=[],space=null,cabs=[],life=null,objects=null,layoutKey='',trip=null,connected=false,loading=true;
 const now=()=>Date.now()/1000;
 const agenda=agendaClient();
 let layoutDoc,features={available:[],televisions:[]},blocked=new Map(),pulseBusy=false,again=false,connectionEpoch=0,driverSignal=new AbortController();
 let tvId='',hasPlanner=false;
 let bufferUntil=0;
 const keepingSeat=()=>media.read().state==='playing'||media.read().state==='waiting'&&performance.now()<bufferUntil;
 const media=televisionWitness(()=>{
  // A change on the shared TV must not restart an unrelated activity timer.
  if(['tv','tvPick'].includes(agenda.book()?.active?.kind))
  if(intent?.type==='watch'){
   if(media.read().state==='waiting')bufferUntil=performance.now()+5000;
   if(!keepingSeat())interrupt();
  }
  requestPulse();
 });
 document.addEventListener('home:tv-playback',e=>media.report(e.detail));
 function capabilities(){
  if(!layoutDoc)return;
  features=houseCapabilities(layoutDoc,cabs,apertures,objects);blocked.clear();
 }
 let socialOK=false,shelfOK=false;
 function available(){return features.available.filter(k=>(k!=='shoes'||!(sample()?.wear?.shoeUntil>now()))&&(!Object.hasOwn(habitNames,k)||agenda.book()?.kinds?.includes(k))&&(k!=='phoneChat'||socialOK)&&(k!=='tvPick'||features.lastChannel||shelfOK||agenda.book()?.events.some(e=>e.kind==='tv'&&e.video&&e.state==='pending'))&&(blocked.get(k)||0)<=now())}
 function canAct(a){
  if(!a||!available().includes(a.kind))return false;
  const tv=media.read();
  return a.kind!=='tv'||features.televisions.includes(tvId)&&tv.state==='playing'&&(!a.video||a.video===tv.video);
 }
 function idleGate(){return !editing&&intent?.type!=='watch'&&(intent?.type==='auto'||now()>=until)}
 function applyDecision(){
  if(!hasPlanner||!autonomous||!idleGate()||!objects||intent?.type==='watch')return;
  const a=agenda.book()?.active;
  if(!canAct(a)){
   if(intent?.type==='auto'){const p=sample();intent={type:'hold'};until=now();pauseHere(p)}
   return;
  }
  if(intent?.action?.token===a.token){
   syncActivity(trip?.legs.at(-1)?.target,a);
   intent.action=a;
  }else{
   intent={type:'auto',phase:periodOf(homeHour(mode)),seq:0,action:a};relocate();update();
   if(a.kind==='tvPick')document.dispatchEvent(new CustomEvent('home:choose-film',{detail:{token:a.token,video:a.video,event:a.forEvent}}));
  }
 }
 function progress(a){
  if(!a||editing||!canAct(a)||intent&&intent.action?.token!==a.token||!trip||!layoutDoc)return;
  const p=sample(),last=trip.legs.at(-1)?.target;
  if(last?.blocked||last?.noSeat){blocked.set(a.kind,now()+150);return}
  if(!p||p.motion==='walk'||p.leaving||p.kind!==last?.kind||p.habit&&!p.habitKind||last?.label!==p.label||p.label!==a.title&&!(a.kind==='sleep'&&p.sleeping)||p.transfer>0&&p.transfer<1)return;
  const room=p.room==='garden'?'庭院':rooms.find(r=>r.id===p.room)?.name;
  return {arrival:{token:a.token,room,spent:p.spent}};
 }
 async function requestPulse(){
  if(!awake()||!hasPlanner||!objects||document.hidden||driverSignal.signal.aborted)return;
  if(pulseBusy){again=true;return}
  pulseBusy=true;const epoch=connectionEpoch;
  try{
   const engaged=autonomous&&idleGate(),hold=editing||!!intent&&intent.type!=='auto'&&!engaged||autonomous&&!engaged;
   const a=agenda.book()?.active,activity=hold?null:progress(a);
   await agenda.send({op:'pulse',preview:autonomous&&mode!=='real',phase:periodOf(homeHour(autonomous?mode:'real')),available:available(),tv:media.read(),engaged,hold,...activity},driverSignal.signal);
   if(epoch===connectionEpoch){applyDecision();if(!intent&&life)relocate();update()}
  }catch{}finally{pulseBusy=false;if(again){again=false;void requestPulse()}}
 }
 const transitKey='whalelife-home-resident-transit-v4';
 const sampleTime=()=>{const t=now();return neighbors?.sampleTime?.(t)??t};
 const sample=()=>follow(trip,sampleTime());
 const localKey='whalelife-home-routine-trip-v1';
 let restoredIntent=null;
 let autonomous=false,mode='real',editing=false,intent=null,until=now()+quietSeconds,restored=false;
 function previous(key=transitKey){
  try{
   const saved=JSON.parse(localStorage.getItem(key));
   // Do not resume a pre-0.29.1 trip aimed at the removed wall decoration.
   if(saved?.legs?.some(l=>['groom','entryMirror'].includes(l.target?.kind)&&!l.target.mirror))return;
   const outfit=w=>Number.isInteger(w?.outfit)&&w.outfit>=5&&w.outfit<=14&&[-1,0,1,2,3,4,15,16].includes(w.shoe);
   const validKeys=keys=>Array.isArray(keys)&&keys.length<7500&&keys.every(k=>[k.x,k.z,k.yaw,k.q,k.g,k.v,k.t].every(Number.isFinite));
   if(typeof saved?.key==='string'&&Number.isFinite(saved.began)&&saved.began<=now()&&saved.speed>0&&saved.speed<=2&&
      saved.legs?.length>0&&saved.legs.length<=5&&saved.legs.every(l=>outfit(l.wear)&&outfit(l.next)&&l.target&&
       validKeys(l.keys)&&(!l.align||validKeys(l.align))&&(!l.brake||validKeys(l.brake.keys)&&l.brake.keys.length>1&&l.brake.T>0&&Number.isFinite(l.brake.t))&&
       l.duration>=0&&l.duration<=420&&l.pause>=0&&l.pause<10&&l.path.length&&l.path.length<1000&&
       l.path.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.z))))return saved;
  }catch{}
 }
 function relocate(local=intent){
  if(local?.outing&&local.ticket)return;
  if(!objects||!local&&!life)return;
  const t=now(),here=sample();
  if(local?.type==='hold'){if(trip?.layout!==layoutKey)pauseHere(here);return}
  const phase=local?.phase;
  const a=local?.type==='watch'?{kind:'tv',title:'和你一起看电视',token:'watch-'+tvId}:local?.action||(!local&&hasPlanner?agenda.book()?.active:null);
  if(trip?.joined&&trip.layout===layoutKey&&a?.token===trip.joined&&
   (!local||local.type==='auto')&&!life?.movedDuringActivity&&canAct(a))return;
  const using=a&&canAct(a)&&!(!local&&(life?.movedDuringActivity||life?.sleep==='asleep'));
  const presence=using?{...activityPresence(a,life),televisionId:tvId}:local?.type==='auto'&&!hasPlanner?routineLife(phase,local.seq,t):(!local&&hasPlanner&&life&&!life.movedDuringActivity?{...life,activity:'',activityKind:undefined}:life)||{sleep:'awake',activity:'休息',location:'玄关'};
  let dest=activityTarget(presence,objects);
  if(local?.type==='go'){
   const room=rooms.find(o=>o.id===local.room);if(!room)return;
   const [x,z]=center(room);dest={x,z,room:room.id,kind:room.id,place:room.name,label:'前往'+room.name,pose:'idle',yaw:local.yaw??0};
  }
  if(local?.seatId){
   dest=seatTarget(objects,local.seatId,tvId);
   if(!dest||!here||here.motion==='away'||dest.room!==local.room)return false;
  }
  if(local?.type==='go'&&gardenKind(local.activity))dest=gardenTarget(local.activity,local.activity==='garden'?'在庭院散步':'坐在露台长凳上休息');
  if(local?.type==='go'&&['sofa','meal'].includes(local.activity))dest=activityTarget({activityKind:local.activity,activity:local.activity==='sofa'?'坐沙发':'用餐',sleep:'awake',activityToken:'duo-'+local.activity},objects);
  if(local?.type==='wear'){
   dest={...cabinetStop(cabs,local.shelf,'换上'+names[local.item]),dressShelf:local.shelf};
  }
  if(dest.kind==='window')windowTarget(dest,apertures);
  if(using)dest.dwell=a.duration;
  const plan=using&&(a.wearPlan||itemPlan(a.kind,a.title,here?.wear?.shoe));
  if(dest.kind==='wardrobe'&&local?.type!=='wear'){
   const shelf=plan?.shelf??0;
   dest={...cabinetStop(cabs,cabs[shelf]?shelf:0,dest.label),activityToken:dest.activityToken||a?.token};
   if(plan){dest.dressShelf=shelf;dest.wearPlan=plan}
  }
  if(dest.kind==='shoes'&&plan)dest.wearPlan=plan;
  if(neighbors)dest=neighbors.target(dest,presence,objects,local);
  if(local?.type==='watch'&&(!dest.support||!dest.watchTV||dest.blocked||dest.noSeat))return false;
  if(local?.seatId&&dest.support?.id!==local.seatId)return false;
  if(local?.type==='wear'&&dest.kind!=='wardrobe')return false;
  let want=desired(presence,dest);
  if(dest.kind==='wardrobe'&&plan)want={...(here?.wear||want),...(plan.action==='wear'?{outfit:plan.item}:{})};
  if(dest.kind==='bed'&&a?.kind==='sleep'||local?.type==='auto'&&!hasPlanner&&phase==='night')want={outfit:10,shoe:-1};
  if(local?.type==='wear'||local?.type==='go'||local?.type==='watch')want={...(here?.wear||want)};
  if(local?.type==='wear')want[local.shelf===2?'shoe':'outfit']=local.item;
  const key=JSON.stringify([dest.kind,dest.room,dest.pose,dest.x,dest.z,dest.yaw,dest.support?.id,want,layoutKey,...(local?[local]:using?[a.token]:[])]);
  if(trip?.key!==key){
   const saved=!trip?previous():null;
   if(!local&&saved?.key===key)trip=saved;
   else{
    // If a whole activity happened while closed, don't replay the trip
    // outside or to bed. Restore daytime clothes for the next transition.
    const resume=dest.pose!=='away'&&dest.pose!=='lie'&&saved?.layout===layoutKey;
    const start=here||(resume?follow(saved,t):null);
    const speed=presence.sleep==='sleepy'?.62:.84;
    // An invitation on the same sofa should not force a stand-up / sit-down cycle.
    const seated=(dest.watchTV||local?.activity==='sofa'||local?.seatId)&&here?.motion==='sit'&&here.transfer>=.99&&!here.leaving&&here.support?.id===dest.support?.id&&here.stand;
    const autoIndoor=(!local||local.type==='auto')&&!presence.movedDuringActivity;
    const gait=neighbors?.gait?.();
    let legs=seated?[{target:dest,path:[here.stand],keys:[],wear:here.wear,next:here.wear,duration:0,pause:0,staySeated:true}]:itinerary(start,dest,objects,cabs,want,speed,autoIndoor,neighbors?.avoid(dest,start),1,gait);
    if(!legs.length&&onSharedSofa(start)){
     if(local?.type==='auto')intent=null;
     return false;
    }
    if(neighbors&&(!legs.length||legs.at(-1)?.target.blocked))legs=itinerary(start,dest,objects,cabs,want,speed,autoIndoor,null,1,gait);
    const finalLeg=legs.at(-1);
    if(local?.type==='watch'&&(!finalLeg?.target.watchTV||legs.some(l=>l.target.blocked)))return false;
    if(local?.seatId&&(!finalLeg||legs.some(l=>l.target.blocked)||finalLeg.target.support?.id!==local.seatId||finalLeg.target.pose!=='sit'))return false;
    if(local?.type==='wear'&&(!finalLeg||finalLeg.target.blocked||finalLeg.target.kind!=='wardrobe'||
       finalLeg.next[local.shelf===2?'shoe':'outfit']!==local.item||!stageDressing(finalLeg,local.claim,local.item)))return false;
    if(finalLeg?.target.kind==='shoes'&&finalLeg.wear.shoe!==finalLeg.next.shoe)
     finalLeg.next.indoorUntil=t+legs.reduce((sum,l)=>sum+l.duration+l.pause,0)+shoeProtectionSeconds;
    trip={key,legs,layout:layoutKey,began:now()-(!here&&legs.length===1&&!gardenKind(dest.kind)&&dest.kind!=='stroll'?10:0),speed};
    if(local){
     const end=trip.began+legs.reduce((sum,l)=>sum+l.duration+l.pause,0);
     // Protection is committed with the new pair, never while walking to the cabinet.
     const last=legs.at(-1);
     if(local.type==='wear'&&local.shelf===2&&last?.target.kind==='wardrobe')
      last.next.shoeUntil=end+shoeProtectionSeconds;
     until=Math.max(t,end)+(local.type!=='auto'?manualQuietSeconds:dwellSeconds(a||{kind:dest.kind,token:dest.activityToken}));saveLocal();
    }else try{localStorage.setItem(transitKey,JSON.stringify(trip))}catch{}
   }
  }
  const last=trip.legs.at(-1)?.target;
  if(last&&!last.blocked&&!last.noSeat){last.label=dest.label;last.sleeping=dest.sleeping}
 }
 function saveLocal(){
  if(!trip||!intent||intent.ticket)return;
  try{localStorage.setItem(localKey,JSON.stringify({...trip,intent,until}))}catch{}
 }
 function pauseHere(here){
  if(!here)return;
  const t=now(),brake=brakeLeg(here,space);
  const stand=(!here.worktop&&here.stand)||here,placed=here.support&&['sit','lie'].includes(here.motion);
  const end=brake?.path[0]||{x:placed?stand.x:here.x,z:placed?stand.z:here.z};
  const target={...end,room:roomAt(end.x,end.z)||'foyer',place:'',label:'等你安排',kind:'pause',
   pose:here.motion==='away'?'away':'idle',yaw:brake?.target.yaw??here.yaw};
  const leave=placed?{target:{...here},seconds:Math.max(.08,(here.transfer??1)*(here.motion==='lie'?2.65:1.2))}:null;
  if(leave){delete leave.target.nearby;delete leave.target.feet}
  const hold={target,wear:here.wear,next:here.wear,path:[end],keys:[],duration:leave?.seconds||0,leave,pause:0};
  trip={key:'manual-hold',began:t,layout:layoutKey,speed:.84,legs:brake?[brake,hold]:[hold]};
  saveLocal();
 }
 function interrupt(){
  if(intent?.outing)return;
  if(intent?.ticket)intent=null;
  document.dispatchEvent(new Event('home:manual-control'));
  until=now()+manualQuietSeconds;
  if(intent?.type!=='hold'&&sample()){
   const here=sample();intent={type:'hold'};pauseHere(here);
  }else if(intent)saveLocal();
  update();
 }
 function validIntent(i){
  switch(i?.type){
   case 'hold':return true;
   case 'auto':return Object.hasOwn(phaseName,i.phase)&&Number.isSafeInteger(i.seq)&&i.seq>=0;
   case 'go':return rooms.some(r=>r.id===i.room)&&(i.yaw===undefined||Number.isFinite(i.yaw));
   case 'wear':return Number.isInteger(i.shelf)&&!!shelves[i.shelf]?.items.includes(i.item);
   default:return false;
  }
 }
 function restoreLocal(){
  const saved=previous(localKey);
  if(!saved||saved.layout!==layoutKey||!validIntent(saved.intent)||!Number.isFinite(saved.until))return false;
  if(saved.intent.type==='auto'&&!autonomous||saved.intent.type!=='auto'&&saved.until<=now()){
   if(!trip&&follow(saved,now())?.wear?.shoeUntil>now())trip=saved;
   return false;
  }
  intent=restoredIntent=saved.intent;trip=saved;until=saved.until;return true;
 }
 function advance(){
  if(intent?.ticket)return;
  if(hasPlanner&&autonomous&&intent?.type==='auto')applyDecision();
  if(!objects||document.hidden)return;
  if(!restored){restored=true;restoreLocal()}
  const t=now(),phase=periodOf(homeHour(mode));
  if(intent?.type==='wear'&&trip?.legs.at(-1)?.swap&&!editing){
   const journey=trip,last=trip.legs.at(-1),p=sample();
   if(p?.kind==='wardrobe'&&p.motion==='idle'&&p.age>=last.pause&&neighbors&&!neighbors.closetBusy()){
    void finishDressing(last,p.age,neighbors.commitDressing).then(()=>{
     if(journey===trip){saveLocal();update()}
    });
   }
   return;
  }
  if(intent?.room==='bath'&&trip?.legs.at(-1).target.queue&&neighbors?.waiting?.())return;
  if(intent?.type==='watch'&&keepingSeat())return;
  if(intent?.type==='watch')interrupt();
  if(editing){
   if(intent?.type==='hold'&&until-t<2){until=t+quietSeconds;saveLocal()}
   return;
  }
  const auto=intent?.type==='auto';
  // Manual protection belongs to this resident, not to the last seat occupied.
  if(t<until&&!(auto&&intent.phase!==phase))return;
  if(autonomous&&hasPlanner){applyDecision();return}
  if(autonomous){
   if(auto&&intent.phase===phase&&phase==='night')return;
   intent={type:'auto',phase,seq:auto&&intent.phase===phase?intent.seq+1:0};
   relocate();update();
  }else if(intent&&life){releaseLocal();update()}
 }
 function releaseLocal(){
  intent=null;relocate();
  try{localStorage.removeItem(localKey)}catch{}
 }
 function configure(period,enabled){
  const off=autonomous&&!enabled;autonomous=enabled;mode=period;
  if(off&&intent?.type==='auto'){
   if(life)releaseLocal();else interrupt();
  }
  advance();update();void requestPulse();
 }
 function command(i){
  if(intent?.outing||editing||!objects||!validIntent(i))return false;
  const current=sample();
  if(i.type==='go')i.yaw=current?.yaw??0;
  if(i.type==='wear'&&(!cabs[i.shelf]||!current||current.motion==='away'))return false;
  const before=intent;
  intent=i;
  if(relocate()===false){intent=before;return false}
  document.dispatchEvent(new Event('home:manual-control'));
  update();return true;
 }
 window.addEventListener('storage',e=>{
  if(!awake()||e.key!==localKey||editing||!objects)return;
  if(e.newValue){if(restoreLocal())update()}
  else if(intent&&life){intent=null;until=now()+quietSeconds;relocate();update()}
 });
 document.addEventListener('home:rhythm',()=>{if(awake()&&!document.hidden)void requestPulse()});
 let pulse=setInterval(advance,1000);
 let timer,request,started;
 const initial=new Promise(resolve=>started=resolve);
 async function sync(){
  if(!awake()||document.hidden||request)return;
  const controller=new AbortController();request=controller;
  const timeout=setTimeout(()=>controller.abort(),5500);
  try{
   const response=await fetch('/plugins/home/life/presence',{cache:'no-store',signal:controller.signal});
   if(response.status===404||response.status===410){life=null;if(!intent)trip=null}
   if(!response.ok){hasPlanner=false;throw Error()}
   const next=await response.json();
   if(typeof next.location!=='string'||typeof next.activity!=='string'||!['awake','asleep','sleepy'].includes(next.sleep))throw Error();
   const manualMove=life&&next.movedDuringActivity&&(next.location!==life.location||!life.movedDuringActivity);
   hasPlanner=!!next.agenda;agenda.accept(next.agenda);
   const moved=next.moveAt&&life&&next.moveAt!==life.moveAt;
   life=next;connected=true;
   if((manualMove||moved)&&intent?.type==='auto'&&!editing){
    releaseLocal();until=Math.max(now(),trip.began+trip.legs.reduce((sum,l)=>sum+l.duration+l.pause,0))+manualQuietSeconds;
   }else if(!intent)relocate();
   if(hasPlanner){applyDecision();void requestPulse()}
  }catch{connected=false}
  finally{
   clearTimeout(timeout);loading=false;request=null;started();update();
   if(!document.hidden)schedule(connected?2000:5000);
  }
 }
 function schedule(delay){clearTimeout(timer);if(awake())timer=setTimeout(sync,delay)}
 document.addEventListener('visibilitychange',()=>{clearTimeout(timer);if(!document.hidden)schedule(0)});
 function suspend(){
  clearTimeout(timer);clearInterval(pulse);connectionEpoch++;driverSignal.abort();request?.abort();
 }
 function resume(){
  if(!awake())return;
  if(driverSignal.signal.aborted){
   driverSignal=new AbortController();
   if(!editing&&objects&&!restoreLocal()&&intent&&intent.type!=='hold'){intent=null;relocate()}
  }
  clearInterval(pulse);pulse=setInterval(advance,1000);schedule(0);
 }
 window.addEventListener('home:suspend',suspend);
 window.addEventListener('home:resume',resume);
 if(awake())schedule(0);else suspend();
 function snapshot(){
  const p=sample();if(!p)return null;
  groundPose(p,space);
  p.companion=intent?.type==='watch'&&p.watchTV&&media.read().state==='playing';if(p.watchTV&&media.read().state!=='playing'){p.watchTV=false;p.label='等待电视播放'}
  return neighbors?.shown?.(p)??p;
 }
 function rejoin(r,revision){
  if(editing||layoutDoc?.revision!==revision||!r?.legs?.length||!r.active)return;
  if(intent?.ticket){intent=null;until=0}
  if(intent&&intent.type!=='auto'&&until>now()&&!r.manual&&intent!==restoredIntent)return;
  if(!r.manual&&!canAct(r.active))return;
  const t=now();
  if(r.agenda)agenda.accept(r.agenda);
  trip={legs:r.legs,began:t-r.elapsed,layout:layoutKey,joined:r.active.token,key:'rejoin',speed:.84};
  intent=r.manual?{type:'hold'}:autonomous?{type:'auto',phase:periodOf(homeHour(mode)),seq:0,action:r.active}:null;
  until=r.manual?(r.manualUntil/1000||t+Math.min(manualQuietSeconds,r.manual)):t;
  restored=true;
 }
 let lastReset='';
 function remote(r){
  if(!r||editing||intent?.type==='watch')return;
  if(r.reset){
   if(lastReset===r.reset)return;
   lastReset=r.reset;
   const here=sample();intent=null;until=0;
   if(here)pauseHere(here);
   try{localStorage.removeItem(localKey)}catch{}
   if(life)relocate();
   void requestPulse();update();return;
  }
  if(intent?.ticket===r.id)return;
  document.dispatchEvent(new Event('home:pose-control'));
  trip={legs:r.legs,began:now()-r.elapsed,layout:layoutKey,key:'chat',speed:.84};
  intent={type:'hold',ticket:r.id,outing:r.kind==='outing'};
  until=now()+86400;restored=true;update();
 }
 function ticket(){
  return {id:intent?.ticket,elapsed:intent?.ticket?ticketTime(trip,sampleTime()-trip.began):0,reset:lastReset};
 }
 return {initial,remote,ticket,rejoin,revision:()=>layoutDoc?.revision,coordinate(api){neighbors=api},
 passage(){return {trip,ticket:!!intent?.ticket,gait:neighbors?.gait?.(),elapsed:trip?sampleTime()-trip.began:0,pose:sample(),extend(seconds){
  if(intent)until+=seconds;
  saveLocal();
 }}},
 detour(other){
  const p=sample(),last=trip?.legs.at(-1);
  if(!last||!p||p.motion!=='walk'||p.yielding||intent?.ticket||last.target.habit||last.target.kind==='stroll'||gardenKind(last.target.kind))return;
  const start={x:p.x,z:p.z,yaw:p.yaw,wear:p.wear};
  const legs=itinerary(start,last.target,objects,cabs,last.next,trip.speed||.84,false,other,1,neighbors?.gait?.());
  if(!legs.length||legs.some(l=>l.target.blocked))return;
  if(last.swap)legs.at(-1).swap=last.swap;
  trip={...trip,legs,began:now()};
  if(intent)until=Math.max(until,trip.began+legs.reduce((v,l)=>v+l.duration+l.pause,0)+manualQuietSeconds);
  saveLocal();
 },
 retryDoor(){
  if(intent?.room!=='bath'||!trip?.legs.at(-1).target.queue)return false;
  return relocate()!==false&&!trip?.legs.at(-1).target.blocked;
 },
 preview(seconds=0){return follow(trip,sampleTime()+seconds)},
 delay(seconds){
  if(!trip||!(seconds>0))return;
  const t=now(),held=Math.min(seconds,Math.max(0,t-trip.began));
  trip.began+=held;
  if(intent&&(intent.type==='auto'||t<until-manualQuietSeconds))until+=held;
 },
 destination:()=>trip?.legs.at(-1)?.target,
 reservations:()=>pendingStops(trip,sampleTime()),
 arrivalWear(){
  const next=trip?.legs.at(-1)?.next;
  // Opening on a sleeping resident otherwise warms only the pajamas. Prepare
  // the everyday outfit for the first walk, without changing what she wears.
  if(next?.outfit===10&&next.shoe===-1&&sample()?.wear?.outfit===10)
   return desired(life,{kind:'stroll',pose:'idle'});
  return next;
 },configure,interrupt,
 sitOn(id){
  const goal=objects&&seatTarget(objects,id,tvId);
  return !!goal&&command({type:'go',room:goal.room,seatId:id});
 },
 leaveTV(){
  if(intent?.type!=='watch')return;
  until=0;releaseLocal();advance();update();void requestPulse();
 },
 mediaAvailable(group,films){socialOK=group;shelfOK=films},joinTV(){if(intent?.outing||editing||media.read().state!=='playing'||!features.televisions.includes(tvId)||!available().includes('tv'))return false;
   const before=intent;
   intent={type:'watch'};
   if(relocate()===false){intent=before;return false}
   document.dispatchEvent(new Event('home:manual-control'));update();return true
  },agenda:()=>hasPlanner?agenda.book():null,media:()=>media.read(),available,
  async change(command){await agenda.send(command,driverSignal.signal);await requestPulse();applyDecision();update()},
  television(tv){tvId=tv?.id||'';media.room(tv);if(hasPlanner)applyDecision()},go:room=>command(gardenKind(room)?{type:'go',room:'foyer',activity:room}:{type:'go',room}),sitSofa:()=>command({type:'go',room:'living',activity:'sofa'}),dine:()=>command({type:'go',room:'dining',activity:'meal'}),wear:(shelf,item,claim)=>command({type:'wear',shelf,item,claim}),
  edit(value){editing=value;interrupt()},
  windows(next){if(apertures!==next){apertures=next;capabilities();relocate()}},apertures:()=>apertures,sample:snapshot,info:()=>({life,connected,loading,cabs,intent,editing,autonomous,until}),layout(layout){
  layoutDoc=layout;const next=furnishingsForResident(layout),key=JSON.stringify(next);
  if(key===layoutKey){capabilities();return}layoutKey=key;objects=next;cabs=closets(next);space=navigator(next);capabilities();
  const resume=!restored&&restoreLocal();restored=true;
  if(!resume&&relocate()===false&&intent?.seatId)interrupt();
  update();
 }};
}

export function drawResidentOnPlan(host,p,guest=false,locating=false){
 const marker=guest?'guest-marker':'resident-marker';
 const svg=host.querySelector('svg');if(!svg)return;
 let g=svg.querySelector('.'+marker);
 const point=planPoint(p);
 // A deliberate phone close-up may be centred outside the floor plan.
 const outside=point&&(point.z>12.54||point.z<-.18||point.x<-.18||point.x>19.98||streetName(point));
 if(!point||outside&&!locating){g?.remove();return}
 if(!g){
  const ns='http://www.w3.org/2000/svg';g=document.createElementNS(ns,'g');g.setAttribute('class',marker);g.setAttribute('pointer-events','none');
  const dot=document.createElementNS(ns,'circle');dot.setAttribute('r','.18');dot.setAttribute('fill',guest?'#ad574d':'#327d88');dot.setAttribute('stroke','#fff4d9');dot.setAttribute('stroke-width','.055');g.append(dot);
  const label=document.createElementNS(ns,'text');label.setAttribute('y','-.3');label.setAttribute('text-anchor','middle');label.setAttribute('font-size','.33');label.setAttribute('fill','#25494f');label.setAttribute('stroke','#fffaf0');label.setAttribute('stroke-width','.085');label.setAttribute('paint-order','stroke');label.textContent=guest?'同住者':'主住户';g.append(label);
 }
 if(!g.isConnected)svg.append(g);
 g.setAttribute('transform','translate('+point.x+' '+point.z+')');
}
