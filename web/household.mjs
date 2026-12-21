/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {gardenKind,groundPose} from './garden-life.mjs';
import {manualQuietSeconds,manualDeadline} from './home-state.mjs';
import {itinerary,follow,pendingStops} from './resident.mjs';
import {awake,everyActive} from './home-runtime.mjs';
import {track,gaitFor} from './resident-stride.mjs';
import {navigator} from './resident-nav.mjs';
import {roomAt,furnishingsForResident} from './resident-path.mjs';
import {activityTarget} from './resident-activity.mjs';
import {itemPlan} from './routine-items.mjs';
import {closets,cabinetStop,shelves,names,shoeProtectionSeconds} from './wardrobe.mjs';
import {windowTarget,houseCapabilities} from './resident-agenda.mjs';
import {homeHour,periodOf} from './home-period.mjs';
import {stageDressing,finishDressing} from './closet-rules.mjs';
import {distance,physical,present,reserve,refuge,sweptDistance,slot} from './roommates.mjs';

const storeKey='whalelife-home-roommate-v1';
const entry={x:12.18,z:11.90,yaw:Math.PI,room:'foyer'};
// Short visitor greetings use the same threshold as the longer garden routes.
function doorstep(inside,wear,enter,cfg){
 const path=[{x:entry.x,z:12.83},{x:inside.x,z:inside.z}];
 if(!enter)path.reverse();
 const yaw=enter?Math.PI:0;
 const keys=track(path,yaw,yaw,.64,null,null,null,cfg.scale,gaitFor(cfg,true));
 return {wear,next:wear,path,keys,pause:0,duration:keys.at(-1).t,target:{...path.at(-1),kind:'doorstep',room:'foyer',place:'玄关',pose:'idle',yaw,label:enter?'进门':'回家'}};
}
const titles={garden:'在庭院散步',terrace:'坐在露台长凳上休息',sofa:'在沙发上休息',tv:'看客厅电视',meal:'在餐桌用餐',desk:'坐在电脑前',sleep:'回客房睡觉',groom:'照镜子',bathroom:'去卫生间',stroll:'在屋里走走',wash:'洗漱',meet:'找主住户玩'};
function householdChannel(){
 if(typeof location==='undefined'||typeof window==='undefined'||typeof BroadcastChannel!=='function')return;
 try{return new BroadcastChannel('whalelife-home-household-v1')}catch{} // Storage partition may disallow it.
}
export function notifyHousehold(revision){
 const channel=householdChannel();
 try{channel?.postMessage({revision})}catch{/* A missed notification is recovered on 409. */}finally{channel?.close()}
}
export async function request(url,cmd,signal){
 const r=await fetch('./'+url,{cache:'no-store',signal:signal?AbortSignal.any([signal,AbortSignal.timeout(7000)]):AbortSignal.timeout(7000),
  ...(!cmd?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(cmd)})});
 const d=await r.json();
 if(r.ok)return d;
 if(url==='household'&&cmd&&r.status===409&&Number.isSafeInteger(d.current?.revision)){
  throw Object.assign(Error('另一窗口已修改住户设置，已同步最新设置，请确认后重试。'),{status:409,current:d.current});
 }
 throw Error(d.error||'暂时无法读取住户信息');
}
function idle(point,wear,label='在客房休息'){
 return {...point,kind:'idle',motion:'idle',pose:'idle',place:roomAt(point.x,point.z)==='guest'?'客房':'玄关',wear,age:3,label,yaw:point.yaw??0};
}
const living=(x,z,label)=>({x,z,yaw:0,pose:'idle',kind:'living',room:roomAt(x,z)||'living',place:'屋内',label});
const total=legs=>legs.reduce((t,l)=>t+l.duration+l.pause,0);
export const holdingSeat=(companion,order,pose)=>!!(companion&&!order?.yielding&&pose?.kind==='sofa'&&pose.motion==='sit'&&!pose.leaving);
export function manualOrder(order,interrupted){
 return order?.manual?order:interrupted?.manual?interrupted:null;
}
export function stayRemaining(job,ms){
 job.holdUntil??=Math.round(ms+manualQuietSeconds*1000);
 return Math.max(0,(job.holdUntil-ms)/1000);
}
export const pairTime=(now,last)=>last?Math.min(now,last+.12):now;
import {syncLooks} from './closet-rules.mjs';
export function household(primary,update){
 let cfg,layout,objects,cabs,nav,available=[],plan,trip,pose,order,interrupted,remaining=0,last=0,rate=1,nextCheck=0;
 let companion=false;
 let error='',busy=false,working=false,modelReady=false,modelError='',retry=0,editing=false,controller=new AbortController();
 const now=()=>Date.now()/1000;
 const visible=()=>!!cfg&&(cfg.mode==='home'||cfg.visit!=='away');
 const radius=()=>.466+.466*(cfg?.scale||.87);
 const baseWear=()=>({outfit:cfg.outfit,shoe:cfg.shoe});
 const others=()=>[primary.preview(),...primary.reservations()].filter(present);
 const stops=()=>[pose,...pendingStops(trip,trip?.elapsed)];
 const member={id:'roommate',name:'同住者',sample:()=>visible()?pose:null,scale:()=>cfg?.scale??.87,ready:()=>{modelReady=true},status:v=>{modelError=v;update()}};
 const members=new Map([['primaryResident',{id:'primaryResident',name:'主住户',sample:primary.preview}],['roommate',member]]);
 const isSolo=()=>!visible()||!pose||!!modelError;
 primary.coordinate({
  gait:()=>gaitFor(cfg),closetBusy:()=>busy,commitDressing,
  // Status polls and pointer handlers may sample between animation frames.
  // Do not expose a future pose that the pair solver has not accepted yet.
  sampleTime(t){return last&&modelReady&&!isSolo()&&!editing&&awake()&&!document.hidden?pairTime(t,last):t},
  target(g,life,all){
   if(isSolo())return g;
   const other=stops();
   const target=reserve('primaryResident',g,life,all,other);
   if(target)return target;
   return {...living(10.9,5.35,'等同住者离开后再用'),blocked:true,kind:'blocked'};
  },
  avoid(goal){
   if(isSolo())return null;
   const seat=stops().find(s=>s.sharedSeat&&s.support);
   if(seat)return {...seat,radius:.717};
   if(pose.motion==='walk')return null;
   return {...physical(pose),radius:radius()+.055};
  }
 });
 const tripIdentity=c=>JSON.stringify([c.path,c.avatar,c.mode,c.visit,c.leaveAt,c.outfit,c.shoe,c.exterior,c.scale,c.primaryScale]);
 function remember(){
  if(!cfg||!layout||!pose||!visible())return;
  try{localStorage.setItem(storeKey,JSON.stringify({rev:cfg.revision,identity:tripIdentity(cfg),layout:layout.revision,trip,order,interrupted,remaining,
   point:{x:pose.x,z:pose.z,yaw:pose.yaw,wear:pose.wear}}))}catch{}
 }
 function restore(){
  try{
   const s=JSON.parse(localStorage.getItem(storeKey));
   if((s?.identity?s.identity!==tripIdentity(cfg):s?.rev!==cfg.revision)||s.layout!==layout.revision||!Number.isFinite(s.point.x+s.point.z))return false;
   const candidate=s.trip?follow(s.trip,s.trip.elapsed):idle(s.point,s.point.wear);
   if(!candidate||!Number.isFinite(candidate.x+candidate.z))return false;
   pose=candidate;order=s.order;interrupted=s.interrupted;trip=s.trip;remaining=s.remaining||0;
   if(order?.manual)order.restored=true;
   if(order?.manual&&trip&&trip.elapsed>=trip.length){
    const t=Date.now();
    // Upgrade old countdowns from the time already spent at the destination.
    const left=Math.min(remaining||manualQuietSeconds,manualQuietSeconds-Math.max(0,trip.elapsed-trip.length));
    order.holdUntil=manualDeadline(order.holdUntil||t+1000*left,t);
    remaining=Math.max(0,(order.holdUntil-t)/1000);
    if(!remaining)order=null;
   }
   return true;
  }catch{return false}
 }
 function reset(){
  companion=false;
  trip=pose=order=interrupted=null;remaining=0;last=0;rate=1;nextCheck=0;
  previousA=null;if(!visible()||!nav)return;
  if(restore())return;
  const visiting=cfg.mode==='visit';
  let point=visiting?entry:{x:16.38,z:9.25,room:'guest',yaw:0};
  const orig=primary.preview();
  const route=nav.route(null,point);point={...point,...route?.at(-1)};
  if(present(orig)&&distance(physical(orig),point)<radius()){
   const free=refuge(nav,point,physical(orig),[physical(orig)],radius());
   if(free)point={...point,...free};
  }
  pose=idle(point,{...baseWear(),shoe:cfg.visit==='arriving'?cfg.exterior:visiting?1:cfg.shoe},visiting?'在玄关':'在客房休息');
  if(cfg.visit==='arriving'||cfg.visit==='leaving')visitLeg();
  else if(plan?.active&&cfg.mode==='home')automatic();
 }
 function setup(doc){
  if(!doc)return;
  if(layout?.revision===doc.revision)return;
  layout=doc;objects=furnishingsForResident(doc);nav=navigator(objects);cabs=closets(objects);
  cabs[0]=objects.find(o=>/衣柜|衣橱/.test(o.name)&&roomAt(o.x,o.z)==='guest')||cabs[0];
  available=houseCapabilities(doc,cabs,primary.apertures?.()||[],objects).available.filter(k=>k!=='phoneChat');
  if(!objects.some(o=>roomAt(o.x,o.z)==='guest'&&/笔记本电脑|电脑显示器|电脑桌|书桌/.test(o.name)))available=available.filter(k=>k!=='desk');
  if(!pose)reset();
  else if(order){
   const prior=order;trip=null;order=null;
   if(!start(prior))reset();
  }else if(pose.support&&pose.support.id!=='garden-bench'&&!objects.some(o=>o.id===pose.support.id)||!pose.support&&nav.margin(pose)<.28)reset();
 }
 function adopt(value,message){
  if(cfg&&value.revision<cfg.revision)return;
  const changed=cfg&&(cfg.path!==value.path||cfg.avatar!==value.avatar||cfg.scale!==value.scale||cfg.primaryScale!==value.primaryScale);
  const same=cfg&&!changed&&['mode','visit','leaveAt','outfit','shoe','exterior'].every(k=>cfg[k]===value[k]);
  const updated=cfg?.revision!==value.revision;
  cfg=value;syncLooks(value);error=message;
  if(updated&&typeof document!=='undefined'&&typeof CustomEvent!=='undefined')
   document.dispatchEvent?.(new CustomEvent('home:household-updated',{detail:value}));
  if(changed&&awake()&&typeof location!=='undefined'){location.reload();return}
  if(!same)reset();
  if(layout&&!busy)update();
 }
 async function sync(){
  const {signal}=controller;
  try{
   const [value,book]=await Promise.all([request('household',null,signal),request('guest-agenda',null,signal).catch(()=>null)]);
   if(signal.aborted||!awake()||cfg&&value.revision<cfg.revision)return;
   plan=book;
   adopt(value,plan?'':'同住者的日程暂时无法读取，可手动安排活动。');
  }catch(e){if(!signal.aborted)error=e.message}
 }
 let channel;
 function listen(){
  if(channel||!awake())return;
  channel=householdChannel();
  if(channel)channel.onmessage=({data})=>{
   if(awake()&&Number.isSafeInteger(data?.revision)&&(!cfg||data.revision>cfg.revision))void sync();
  };
 }
 function disconnect(){channel?.close();channel=null}
 listen();
 const ready=sync();
 async function commitDressing({item,...claim}){
  const ok=await save({op:'wear',item,claim});
  if(ok){
   const key=claim.guest?'guestOriginal':'mainOriginal';
   document.documentElement.dataset[key]='0';
   try{localStorage.setItem('home-'+key,'0')}catch{}
   notifyHousehold(cfg.revision);
  }
  return ok;
 }
 async function save(op){
  if(!cfg||busy||!awake())return false;
  const {signal}=controller;
  busy=true;
  try{
   const value=await request('household',{...op,revision:cfg.revision},signal);
   if(signal.aborted||!awake()||value.revision<cfg.revision)return false;
   cfg=value;syncLooks(value);error='';return true;
  }catch(e){
   if(!signal.aborted&&awake()){
    if(e.status===409)adopt(e.current,e.message);
    else error=e.message;
   }
   return false;
  }finally{busy=false;if(error&&layout&&awake())update()}
 }
 function actionGoal(cmd){
  const {kind,title,token}=cmd;
  if(cmd.point)return {...living(cmd.point.x,cmd.point.z,title),yaw:cmd.point.yaw??0,room:cmd.point.room||roomAt(cmd.point.x,cmd.point.z)};
  if(kind==='meet'){
   const p=primary.preview();
   if(!present(p))return living(4.5,9.9,'在客厅等主住户');
   if(p.z>12.36||gardenKind(p.kind))return actionGoal({kind:p.kind==='terrace'?'terrace':'garden',title:'一起去庭院'});
   if(p.kind==='sofa'&&p.motion==='sit')return actionGoal({kind:'sofa',title:'陪主住户坐一会儿'});
   for(let j=0;j<12;j++){
    const a=p.yaw+j*Math.PI/6,x=p.x+1.18*Math.sin(a),z=p.z+1.18*Math.cos(a);
    if(nav.margin({x,z})>.37&&roomAt(x,z)===roomAt(p.x,p.z))return {...living(x,z,title),lookAt:{x:p.x,z:p.z}};
   }
   return living(4.5,9.9,'在客厅等主住户');
  }
  if(kind==='wear'||kind==='wardrobe'){
   const plan=kind==='wardrobe'?(cmd.wearPlan||itemPlan(kind,title)):undefined;
   const shelf=cmd.shelf??plan?.shelf??0;
   return {...cabinetStop(cabs,cabs[shelf]?shelf:0,title),activityToken:token,dressShelf:shelf,wearPlan:plan};
  }
  const life={activityKind:kind,activity:title,activityToken:token||kind,customId:cmd.customId,bedroom:'guest',sleep:kind==='sleep'?'asleep':'awake'};
  const local=kind==='desk'?objects.filter(o=>roomAt(o.x,o.z)==='guest'):objects;
  const dest=activityTarget(life,local);
  dest.dwell=cmd.duration;
  if(kind==='window')windowTarget(dest,primary.apertures?.()||[],true);
  if(kind==='shoes')dest.wearPlan=cmd.wearPlan||itemPlan(kind,title,pose?.wear?.shoe);
  if((['meal','sofa','tv','desk','sleep','nap'].includes(kind)&&!dest.support)||kind==='tv'&&primary.media().state!=='playing')return;
  return reserve('roommate',dest,life,objects,others());
 }
 function start(cmd){
  if(!visible()||!pose||!nav)return false;
  const dest=actionGoal(cmd);
  if(!dest||slot(dest)&&others().some(o=>slot(o)===slot(dest)))return false;
  const wearing=pose.wear||baseWear();
  const startAt=pose;
  const want={...wearing};
  if(cmd.kind==='wear'||cmd.kind==='wardrobe'){
   if(cmd.shelf===2)want.shoe=cmd.item;
   else want.outfit=cmd.item??(dest.wearPlan?.action==='wear'?dest.wearPlan.item:wearing.outfit);
  }else if(cmd.kind==='sleep')want.outfit=10;
  else if(cmd.kind!=='tv'&&wearing.outfit===10&&cfg.outfit!==10)want.outfit=cfg.outfit;
  const peer=primary.preview(),seat=others().find(s=>s.sharedSeat&&s.support);
  const avoid=seat?{...seat,radius:.717}:present(peer)&&!dest.sharedSeat?{...physical(peer),radius:radius()+.04}:null;
  let legs=itinerary(startAt,dest,objects,cabs,want,.80,false,avoid,cfg.scale,gaitFor(cfg,true));
  const failed=()=>!legs.length||legs.some(l=>l.target.blocked);
  if(failed()&&avoid)legs=itinerary(startAt,dest,objects,cabs,want,.80,false,null,cfg.scale,gaitFor(cfg,true));
  if(failed())return false;
  if(legs.some(l=>slot(l.target)&&others().some(o=>slot(l.target)===slot(o))))return false;
  if(cmd.visit==='shoesIn'&&Math.hypot(startAt.x-entry.x,startAt.z-entry.z)<.18)legs.unshift(doorstep(startAt,wearing,true,cfg));
  if(cmd.visit==='door'){
   const point=legs.at(-1).path.at(-1);
   if(Math.hypot(point.x-entry.x,point.z-entry.z)>.25)return false;
   legs.push(doorstep(point,wearing,false,cfg));
  }
  if(cmd.kind==='wear'&&cmd.item!==undefined&&legs.at(-1).next[cmd.shelf===2?'shoe':'outfit']!==cmd.item)return false;
  if(cmd.claim&&(!cabs[cmd.shelf]||!stageDressing(legs.at(-1),cmd.claim,cmd.item)))return false;
  if(cmd.manual&&cmd.shelf===2)legs.at(-1).next.shoeUntil=now()+total(legs)+shoeProtectionSeconds;
  // A yield resumes the same order: never restart its elapsed stay.
  if(cmd.manual)delete cmd.restored;
  order=cmd;trip={legs,began:0,elapsed:0,length:total(legs)};remaining=0;retry=0;
  pose=follow(trip,0);remember();return true;
 }
 function visitLeg(){
  const enter=cfg.visit==='arriving';
  const cmd={kind:'wear',item:enter?1:cfg.exterior,shelf:2,title:enter?'进门换拖鞋':'换好外出鞋',visit:enter?'shoesIn':'shoesOut'};
  if(!start(cmd)){retry=now()+2;error='正在等鞋柜前的通道空出来。'}else error='';
 }
 const blockedUntil=new Map();
 let requestedFilm='';
 function automatic(){
  if(companion||!plan?.active||!pose||editing||order?.manual||order?.visit||interrupted||cfg.visit==='leaving'||cfg.visit==='arriving')return;
  const a=plan.active;
  if(cfg.mode==='visit'&&['sleep','nap','wardrobe'].includes(a.kind))return;
  if(a.kind==='tvPick'&&requestedFilm!==a.token&&primary.info?.().autonomous&&awake()&&!document.hidden){
   requestedFilm=a.token;
   document.dispatchEvent(new CustomEvent('home:choose-film',{detail:{guest:true,token:a.token,video:a.video,event:a.forEvent}}));
  }
  if(order?.token===a.token){order.endsAt=a.endsAt;order.duration=a.duration;return}
  if(!start({kind:a.kind,title:a.title,token:a.token,wearPlan:a.wearPlan,duration:a.duration,customId:a.customId,endsAt:a.endsAt,auto:true})){
   if(!order)start({kind:'meet',title:'找主住户玩',fallback:true});
   blockedUntil.set(a.kind,now()+45);retry=now()+1;
  }
  update();
 }
 document.addEventListener?.('home:rhythm',()=>void pulse());
 async function pulse(){
  if(companion||!visible()||!pose||!modelReady||!layout||!plan||working||busy||!awake()||document.hidden||editing)return;
  if(cfg.visit==='leaving'||cfg.visit==='arriving'||order?.visit||order?.manual||interrupted)return;
  working=true;
  try{
   const blocked=others().some(p=>slot(p)==='private:bath'||roomAt(p.x,p.z)==='bath');
   const canChoose=primary.info?.().autonomous&&(primary.available?.().includes('tvPick')||
    plan.events?.some(e=>e.kind==='tv'&&e.video&&e.state==='pending'));
   const list=available.filter(k=>k!=='window');
   if(primary.apertures?.().length)list.push('window');
   const caps=list.filter(k=>(blockedUntil.get(k)||0)<=now()&&(k!=='tvPick'||canChoose)&&!(k==='shoes'&&pose.wear?.shoeUntil>now())&&!(cfg.mode==='visit'&&['sleep','nap','wardrobe'].includes(k))&&!(blocked&&['wash','groom','bathroom','entryMirror'].includes(k)));
   const mode=document.getElementById('home-period').value,phase=periodOf(homeHour(mode));
   const next=await request('guest-agenda',{op:'pulse',engaged:true,date:plan.date,revision:plan.revision,available:caps,phase,
    arrival:order?.auto&&trip?.elapsed>=trip?.length&&pose.motion!=='walk'&&!pose.leaving&&(!pose.support||pose.transfer>=1)?
     {token:order.token,room:pose.place,spent:pose.spent}:undefined,preview:mode!=='real',tv:primary.media()},controller.signal);
   if(!awake()||!visible()||!next)return;
   plan=next;
   if(now()>=retry&&next.active)automatic();
  }catch(e){if(awake())error=e.message}finally{working=false}
 }
 async function finish(){
  const job=order;if(!job||busy)return;
  if(job.visit==='shoesOut'){
   if(!start({kind:'exit',title:'走到玄关，准备回家',point:{...entry,yaw:0},visit:'door'})){remaining=2;error='玄关通道暂时被挡住。'}
   return;
  }
  if(job.visit){
   const leaving=job.visit==='door';
   if(await save({op:'visit',visit:leaving?'away':'inside'})){
    document.dispatchEvent(new CustomEvent('home:guest-event',{detail:{op:'visit',revision:cfg.revision}}));
    order=trip=null;
    if(leaving){pose=null;localStorage.removeItem(storeKey)}
    else {pose=idle(pose,pose.wear,'刚换好拖鞋');start({kind:'meet',title:'找主住户玩',manual:true})}
    update();
   }else remaining=2;
   return;
  }
  if(job.yielding){
   const main=primary.preview();
   if(job.gate&&main?.motion==='walk'&&gapToGate(main)<5.6&&
    (job.gate==='in'?main.z>10.95:main.z<14.22)){remaining=.38;return}
   const pending=interrupted;interrupted=null;order=null;
   if(!pending){remember();void pulse()}
   else if(!start(pending)){interrupted=pending;remaining=1}
   return;
  }
  order=null;remember();void pulse();
 }
 // The front stairs only have one walking lane. Reserve the crossing before
 // the pair get within shoulder range; wait off the axis, then resume the job.
 function gatePriority(p,t){
  if(!order||order.yielding||pose.support||pose.motion!=='walk'||p?.motion!=='walk'||t<gateCheck)return;
  if(gardenKind(p.kind)===gardenKind(pose.kind))return;
  if(p.z<8.8||pose.z<8.8||Math.abs(p.x-12.18)>5.5||Math.abs(pose.x-12.18)>4)return;
  gateCheck=t+.25;
  const leaving=gardenKind(pose.kind);
  if(leaving?(p.z<=12.15||pose.z>13.95):(p.z>13.95||pose.z<12.15))return;
  // Confirm both timelines will actually use the door (some walks stay outdoors).
  const reaches=point=>point&&Math.abs(point.x-12.18)<.45&&point.z>11.24&&point.z<14.33;
  let one=reaches(p),two=reaches(pose);
  for(let i=1;i<=10&&!(one&&two);i++){
   one||=reaches(primary.preview(i));two||=reaches(follow(trip,trip.elapsed+i));
  }
  if(!one||!two)return;
  let line;
  if(leaving){
   const outside=pose.z>12.07;
   const start=outside?{x:12.18,z:10.94}:pose;
   const goal={x:11.04,z:9.66,room:'foyer'};
   const path=nav.route(start,goal);
   if(path&&path.at(-1).x<11.46)line=outside?[{x:pose.x,z:pose.z},{x:12.18,z:11.90},...path]:path;
  }else{
   const sign=pose.x<12.18?-1:1;
   const edge={x:12.18+sign*2.78,z:14.52};
   const pocket={x:edge.x,z:13.17};
   const from={x:pose.x,z:pose.z};
   line=[from,...(pose.z<14.18&&Math.abs(pose.x-12.18)<.4?[{x:12.18,z:14.22}]:[]),edge,pocket];
   if(!line.every((v,i)=>!i||nav.safe(line[i-1],v)))return;
  }
  if(!line||gapToGate(line.at(-1))<1)return;
  const goal=line.at(-1);
  interrupted=order;
  order={kind:'yield',title:'在门边等候',point:goal,yielding:true,gate:leaving?'in':'out'};
  const keys=track(line,pose.yaw,leaving?0:Math.PI,.76,nav.speedAt,null,null,cfg.scale,gaitFor(cfg,true));
  const duration=keys.at(-1).t;
  trip={legs:[{target:{...living(goal.x,goal.z,order.title),yaw:keys.at(-1).yaw},keys,path:line,wear:pose.wear,next:pose.wear,duration,pause:0}],began:0,elapsed:0,length:duration};
  remaining=0;rate=1;remember();
 }
 let gateCheck=0;
 const gapToGate=v=>Math.hypot(v.x-12.18,v.z-12.45);
 function retreat(p,at,t){
  // At the end of a shared outing let the leader pivot and sit. A side
  // step here can swap the order of the two reserved seats.
  if(gardenKind(pose.kind)&&p?.kind===pose.kind&&pose.z>10.5&&!p.leaving)return;
  if(pose.kind==='doorstep'||order?.yielding||!present(p)||pose.support||pose.leaving||t<nextCheck)return;
  nextCheck=t+.48;
  const path=[.28,.65,1,1.4,1.9,2.5,3.2].map(dt=>physical(primary.preview(dt))).filter(Boolean);
  if(!path.length)return;
  const goal=refuge(nav,at,physical(p),path,radius())||refuge(nav,at,physical(p),path.slice(0,2),radius());
  if(!goal)return;
  // The pocket already passed a continuous sweep. Snapping it back to a
  // grid cell or braking towards the other person can obstruct this exit.
  interrupted=order;
  order={kind:'yield',title:'侧身让路',point:goal,yielding:true};
  const yaw=Math.atan2(goal.x-at.x,goal.z-at.z),line=[{x:at.x,z:at.z},{x:goal.x,z:goal.z}];
  const keys=track(line,pose.yaw,yaw,.68,nav.speedAt,null,null,cfg.scale,gaitFor(cfg,true)),duration=keys.at(-1).t;
  const target={...living(goal.x,goal.z,order.title),yaw};
  trip={legs:[{target,keys,path:line,wear:pose.wear,next:pose.wear,duration,pause:0}],began:0,elapsed:0,length:duration};
  remaining=0;rate=1;remember();
 }
 function retarget(cmd){
  const old=pose;
  pose={x:old.x,z:old.z,yaw:old.yaw,wear:old.wear};
  if(!start(cmd))pose=old;
 }
 let previousA=null;
 function holdTime(job){
  if(job.yielding)return .7;
  if(job.visit)return job.visit==='door'?.2:.35;
  if(job.manual)return manualQuietSeconds;
  // An automatic order stays mounted until the server changes the token.
  return job.auto?Infinity:manualQuietSeconds;
 }
 function advance(){
  const t=now(),elapsed=last?Math.max(0,t-last):0,dt=last?Math.max(0,pairTime(t,last)-last):0;last=t;
  if(!pose||!visible()||!nav||!awake()||document.hidden||editing||!modelReady)return;
  // Give both walkers the same clock budget *before* predicting a swept crossing.
  if(elapsed>dt)primary.delay(elapsed-dt);
  // The pause expires even while walking back from a courtesy sidestep.
  if(interrupted?.manual&&interrupted.holdUntil<=t*1000){
   interrupted=null;
   if(!order)void pulse();
  }
  if(order?.manual&&order.holdUntil<=t*1000&&!companion&&trip&&trip.elapsed<trip.length)void finish();
  if(!order&&interrupted&&t>nextCheck){nextCheck=t+1;if(start(interrupted))interrupted=null}
  if(!order&&!interrupted&&['arriving','leaving'].includes(cfg.visit)&&t>=retry&&!busy)visitLeg();
  if(companion&&primary.media().state!=='playing'&&primary.media().state!=='waiting')companion=false;
  if(!companion&&order?.kind==='tv'&&primary.media().state!=='playing'){pose.watchTV=false;order=null;void pulse()}
  let p=primary.preview(),a=present(p)?physical(p):null,b=physical(pose);
  gatePriority(p,t);
  let step=dt;
  if(a&&distance(a,b)<3.10){
   // A seated person's head is lower than a walking neighbour's. Use the
   // smaller seated envelope on the approach, never stack the seat contacts.
   const seated=[p,pose].some(q=>q.motion==='sit'&&q.transfer>=.98&&!q.leaving);
   const atSofa=seated&&(p.sharedSeat&&p.motion==='sit'||pose.sharedSeat&&pose.motion==='sit');
   const bench=(p.support?.id==='garden-bench'||pose.support?.id==='garden-bench');
   const threshold=atSofa?.69:bench?Math.min(.82,radius()):radius()-(seated?.075:0),gap=distance(a,b);
   const near=physical(primary.preview(.98)),future=trip?physical(follow(trip,trip.elapsed+.98)):b;
   const closing=sweptDistance(a,near,b,future)<gap-.015;
   if(closing&&sweptDistance(a,near,b,future)<threshold+.43&&p.motion==='walk')retreat(p,b,t);
   const ahead=pose.z>9.5&&((b.x-a.x)*pose.vx+(b.z-a.z)*pose.vz>0||
    gardenKind(pose.kind)&&pose.kind===p.kind&&(b.x-a.x)*p.vx+(b.z-a.z)*p.vz>0);
   const limit=closing&&!ahead&&!order?.yielding?Math.min(1,Math.max(.08,(gap-threshold)/.58)):1;
   rate+=(limit-rate)*Math.min(1,dt*8);step*=rate;
   const next=trip?physical(follow(trip,trip.elapsed+step)):b,prior=previousA||a;
   const yielding=order?.yielding&&trip.elapsed<trip.length;
   const corridor=yielding&&!order.gate?sweptDistance(b,order.point,a,a):Infinity;
   if(sweptDistance(prior,a,b,next)<threshold||corridor<threshold+.035){
    if((p.motion==='walk'||p.support&&p.transfer<1)&&
      (distance(prior,b)>gap+1e-8||yielding&&corridor<sweptDistance(b,order.point,prior,prior)-1e-8)){
     primary.delay(dt);p=primary.preview();a=physical(p);
    }
    // A pivot has zero translation. It must be able to finish even if a
    // transfer or a late frame already placed the pair just inside the pad.
    if(distance(a,next)<Math.min(distance(a,b)-1e-7,threshold)){
     step=0;
     if(t>nextCheck&&!pose.support&&order){
      if(yielding){
       const priorTrip=trip,priorOrder=order,pending=interrupted;
       order=pending;interrupted=null;retreat(p,b,t);
       if(trip===priorTrip){order=priorOrder;interrupted=pending}
      }
      else if(p.motion!=='walk'){nextCheck=t+1.25;retarget(order)}
     }
    }
   }
   if(gap<threshold+.15&&p.motion==='walk'&&!order?.yielding)retreat(p,b,t);
  }else rate=1;
  previousA=a;
  if(trip){
   const arriving=trip.elapsed<trip.length;
   trip.elapsed+=step;
   pose=follow(trip,trip.elapsed);
   if(order?.kind==='meet'&&pose?.motion==='idle')pose.greeting=true;
   if(pose.feet&&rate<1)pose.pace*=rate;
   if(order&&trip.elapsed>=trip.length){
    const end=trip.legs.at(-1);
    if(end.swap){
     if(!busy){
      const journey=trip;
      void finishDressing(end,pose.age,commitDressing).then(()=>{
       if(trip===journey&&!end.swap){pose=follow(trip,trip.elapsed);remember();update()}
      });
     }
     return;
    }
    if(arriving||remaining===0)remaining=holdTime(order);
    if(order.auto&&!order.notified&&modelReady&&awake()&&!document.hidden){
     order.notified=true;
     document.dispatchEvent(new CustomEvent('home:guest-event',{detail:{op:'life',token:order.token}}));
    }
    // A detour is still timed. Only hold a completed seat for the screening.
    if(!order.auto){
     if(!holdingSeat(companion,order,pose)){
      if(order.manual){
       remaining=stayRemaining(order,t*1000);
      }else remaining-=dt;
     }
     if(remaining<=0)void finish();
    }else if(order.endsAt&&t*1000>=order.endsAt&&!order.checked&&!companion){
     order.checked=true;void pulse();
    }
   }
  }
  if(pose){
   if(companion&&pose.kind==='sofa'&&pose.motion==='sit'&&!pose.leaving&&primary.media().state==='playing'){
    pose.handset=null;pose.watchTV=true;pose.companion=true;pose.label='一起看电视';
   }
   if(pose.watchTV&&primary.media().state!=='playing'){pose.watchTV=false;pose.label='等待电视播放'}
   groundPose(pose,nav);
  }
 }
 function act(kind,point){
  if(editing||busy||!visible()||['arriving','leaving'].includes(cfg?.visit))return false;
  companion=false;interrupted=null;
  const ok=start({kind,point,manual:true,title:titles[kind]||point?.label||'在屋里走走'});
  error=ok?'':kind==='tv'?'请先在客厅电视播放节目。':'这个位置正被占用或无法到达，请选其他活动。';update();return ok;
 }
 async function wear(shelf,item,claim){
  if(!shelves[shelf].items.includes(item)||!visible()||editing||busy||['arriving','leaving'].includes(cfg.visit))return false;
  companion=false;
  if(!start({kind:'wear',manual:true,title:'换上'+names[item],shelf,item,claim})){error='衣柜正在使用，请稍后再试。';return false}
  interrupted=null;if(claim){remember();update();return true}
  const ok=await save({op:'wear',item});if(!ok)reset();remember();update();return ok;
 }
 async function mode(value){
  if(editing||!await save({op:'mode',mode:value}))return;
  localStorage.removeItem(storeKey);reset();remember();update();void pulse();
 }
 async function visit(minutes=0){
  if(editing||busy||cfg?.mode!=='visit'||cfg.visit==='leaving')return;
  const entering=cfg.visit==='away';
  if(!await save({op:'visit',minutes,visit:entering?'arriving':'leaving'}))return;
  companion=false;interrupted=null;if(entering)reset();else{order=null;visitLeg()}
  remember();update();
 }
 function resume(){controller=new AbortController();listen();void sync()}
 window.addEventListener('home:suspend',()=>{last=0;remember();disconnect();controller.abort()});
 window.addEventListener('pagehide',()=>{remember();disconnect()});
 window.addEventListener('pageshow',e=>{if(e.persisted&&awake()){listen();void sync()}});
 window.addEventListener('home:resume',resume);
 everyActive(()=>{
  if(!visible()||!awake()||document.hidden)return;
  remember();
  if(!plan&&!working){working=true;request('guest-agenda',null,controller.signal).then(book=>{plan=book;error=''}).catch(()=>{}).finally(()=>{working=false});return}
  if(cfg.mode==='visit'&&cfg.visit==='inside'&&cfg.leaveAt&&Date.now()>=cfg.leaveAt)void visit();
  else void pulse();
 },4200);
 function joinTV(invite){
  if(!visible()||editing||busy||!pose||modelError||primary.media().state!=='playing'||['arriving','leaving'].includes(cfg.visit))return false;
  if(pose.kind==='sofa'&&pose.motion==='sit'&&!pose.leaving)companion=true;
  else if(invite)companion=act('tv');
  return companion;
 }
 function rejoin(r,revision){
  if(!visible()||editing||busy||companion||order?.visit||cfg.visit==='arriving'||cfg.visit==='leaving'||
    layout?.revision!==revision||!r?.legs?.length||!r.active||order?.manual&&!order.restored&&!r.manual)return;
  const a=r.active;if(r.agenda&&(!plan||plan.date!==r.agenda.date||plan.revision<=r.agenda.revision))plan=r.agenda;
  trip={legs:r.legs,elapsed:r.elapsed,began:0,length:total(r.legs)};
  order=r.manual?{manual:true,kind:r.legs.at(-1).target.kind,holdUntil:r.manualUntil||Date.now()+Math.min(manualQuietSeconds,r.manual)*1000}:{auto:true,kind:a.kind,title:a.title,token:a.token,duration:a.duration,customId:a.customId,endsAt:a.endsAt,notified:r.arrived!=null};
  remaining=r.manual||Math.max(.01,holdTime(order)-(r.arrived||0));
  last=0;previousA=null;interrupted=null;retry=0;pose=follow(trip,trip.elapsed);
 }
 return {sync,rejoin,joinTV,watchingTV:()=>companion&&visible()&&!editing&&!modelError,
  leaveTV(){
   companion=false;
   if(pose?.companion){pose.companion=false;pose.watchTV=false}
   if(order?.kind==='tv'&&order.manual){order=null;trip=null;remaining=0;remember();void pulse()}
  },availableToChat:()=>!editing&&!busy&&!companion&&modelReady&&!order?.visit&&!order?.yielding,
  // Orders are cleared when an activity ends. The final sampled sitting
  // pose may linger until the next agenda pulse and is not an active viewer.
  tvReserved:()=>visible()&&modelReady&&!modelError&&(order?.kind==='tv'||interrupted?.kind==='tv'),
  members,member,ready,setup,advance,act,wear,mode,visit,edit(v){editing=v;last=0},sample:member.sample,
  state:()=>({cfg,plan,order,manual:manualOrder(order,interrupted),trip,busy,error:modelError||error,editing,visible:visible()}),get modelError(){return modelError}};
}
