/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {seatWithPlayer} from './player-seat.mjs';
import {planPassage,contact,ticketTime,skirtPlayer} from './passage.mjs';
import {gardenKind,groundPose} from './garden-life.mjs';
import {manualQuietSeconds,manualDeadline} from './home-state.mjs';
import {itinerary,follow,pendingStops,onSharedSofa} from './resident.mjs';
import {awake,everyActive} from './home-runtime.mjs';
import {track,gaitFor} from './resident-stride.mjs';
import {navigator} from './resident-nav.mjs';
import {roomAt,furnishingsForResident} from './resident-path.mjs';
import {activityTarget,seatTarget} from './resident-activity.mjs';
import {itemPlan,syncActivity,plannedSofa} from './routine-items.mjs';
import {closets,cabinetStop,shelves,names,shoeProtectionSeconds} from './wardrobe.mjs';
import {windowTarget,houseCapabilities} from './resident-agenda.mjs';
import {homeHour,periodOf} from './home-period.mjs';
import {stageDressing,finishDressing} from './closet-rules.mjs';
import {distance,physical,present,refuge,sweptDistance,slot} from './roommates.mjs';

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
// With a first-person obstacle, only advance() has swept the path up to
// last. Reads between frames (HUD, network, interaction) must not extrapolate
// past that point and make a stopped resident enter the player's space.
export const pairTime=(now,last,committed=false)=>last?Math.min(now,last+(committed?0:.12)):now;
// A camera at eye level occupies a real foothold, even without a body
// model. Honour the same two 28 cm radii in both directions. A resident
// who is already close may still retreat; never move the player's camera.
export function playerBlocks(player,from,to){
 if(!player||!from||!to)return false;
 return sweptDistance(from,to,player,player)<Math.min(.58,distance(from,player)-1e-7);
}
import {syncLooks} from './closet-rules.mjs';
export function household(primary,update){
 let cfg,layout,objects,cabs,nav,available=[],plan,trip,pose,order,interrupted,remaining=0,last=0,nextCheck=0;
 let companion=false;
 let error='',busy=false,working=false,modelReady=false,modelError='',retry=0,editing=false,controller=new AbortController();
 const now=()=>Date.now()/1000;
 const visible=()=>!!cfg&&(cfg.mode==='home'||cfg.visit!=='away');
 const radius=()=>.466+.466*(cfg?.scale||.87);
 const baseWear=()=>({outfit:cfg.outfit,shoe:cfg.shoe});
 let playerSeat=null;
 let playerPoint=null;
 const waitingForPlayer=[0,0],tried=[null,null];
 let stationary;
 function aroundPlayer(i,t,neighbor){
  if(!stationary||t-stationary.since<.24||t-waitingForPlayer[i]<.10)return;
  const actor=i?{trip,pose,ticket:!!order?.ticket,elapsed:trip?.elapsed||0,scale:cfg.scale,gait:gaitFor(cfg,true),
   extend(s){trip.length+=s;if(order?.holdUntil)order.holdUntil+=s*1000;remember()}}:primary.passage?.();
  if(!actor?.trip)return;
  const last=tried[i];
  // Failed checks are retried only when there is new space to consider.
  if(last&&last.trip===actor.trip&&distance(last,playerPoint)<.11&&
     (!neighbor&&!last.peer||neighbor&&last.peer&&distance(last.peer,neighbor)<.35))return;
  tried[i]={trip:actor.trip,x:playerPoint.x,z:playerPoint.z,peer:neighbor&&{x:neighbor.x,z:neighbor.z}};
  if(skirtPlayer(nav,actor,playerPoint,neighbor,follow))waitingForPlayer[i]=0;
 }
 function setPlayerPoint(p){
  playerPoint=p&&!p.stage?p:null;
  if(!playerPoint){stationary=null;waitingForPlayer.fill(0);tried.fill(null)}
  else if(!stationary||distance(stationary,p)>.06)stationary={x:p.x,z:p.z,since:now()};
 }
 const others=()=>[primary.preview(),...primary.reservations()].filter(present);
 const stops=()=>[pose,...pendingStops(trip,trip?.elapsed)];
 const member={id:'roommate',name:'同住者',sample:()=>visible()?paused(1,pose):null,scale:()=>cfg?.scale??.87,ready:()=>{modelReady=true},status:v=>{modelError=v;update()}};
 const members=new Map([['primaryResident',{id:'primaryResident',name:'主住户',sample:primary.preview}],['roommate',member]]);
 const isSolo=()=>!visible()||!pose||!!modelError;
 let queue=null,nextPass=0;
 // Keep the route for a stationary blocker. Replanning the same closed
 // doorway every few seconds cannot make it wider. Wake on movement.
 const holds=[null,null];
 function held(i,target,blocker,t){
  const last=holds[i];
  if(last&&last.target===target&&distance(last,blocker)<.15)return false;
  holds[i]={x:blocker.x,z:blocker.z,target,since:t};
  return true;
 }
 function paused(i,p){
  if(waitingForPlayer[i]&&now()-waitingForPlayer[i]>.28&&p?.motion==='walk'){
   return {...p,motion:'idle',pose:'idle',kind:'blocked',label:'等你让一让',place:'',
    waitingForPlayer:true,pace:0,effort:0,vx:0,vz:0,angular:0,blocked:true};
  }
  if(!holds[i]||now()-holds[i].since<.32||p?.motion!=='walk'||p.yielding)return p;
  return {...p,motion:'idle',pose:'idle',kind:'blocked',room:roomAt(p.x,p.z)||'garden',
   label:'等通道让开',place:'',pace:0,effort:0,vx:0,vz:0,angular:0,blocked:true};
 }
 const privateBusy=list=>list.some(p=>present(p)&&(slot(p)==='private:bath'||roomAt(physical(p).x,physical(p).z)==='bath'));
 function waitOutside(i,cmd){
  if(queue?.cmd!==cmd)queue={i,cmd,expires:now()+120};
  return {...living(10.9,5.35,'在门外等卫生间'),queue:true,kind:'blocked'};
 }
 function cancelQueue(i){
  if(!i){primary.interrupt();return}
  // Drop the saved waiting leg too, otherwise follow() revives the
  // waiting label forever if autonomy is paused or the page reopens.
  order=trip=null;remaining=0;
  pose={...living(pose.x,pose.z,'等你安排'),kind:'idle',motion:'idle',place:'',wear:pose.wear,yaw:pose.yaw};
  remember();void pulse();
 }
 function checkDoor(t){
  if(!queue)return;
  const {i,cmd,expires}=queue;
  const waiting=i?trip?.legs.at(-1)?.target.queue:primary.destination()?.queue;
  if(!waiting){
   queue=null;error='已按新指令取消卫生间排队。';update();return;
  }
  if(t>expires){
   queue=null;error='卫生间等候超时，已取消排队。';
   cancelQueue(i);
   update();return;
  }
  if(privateBusy(i?others():stops()))return;
  queue=null;
  const resumed=i?start(cmd):primary.retryDoor();
  if(!resumed){error='卫生间通道不可达，已取消排队。';cancelQueue(i)}
  update();
 }
 primary.coordinate({
  waiting:()=>queue?.i===0,
  shown:p=>paused(0,p),
  gait:()=>gaitFor(cfg),closetBusy:()=>busy,commitDressing,
  // Status polls and pointer handlers may sample between animation frames.
  // Do not expose a future pose that the pair solver has not accepted yet.
  sampleTime(t){return last&&(playerPoint||modelReady&&!isSolo())&&!editing&&awake()&&!document.hidden?pairTime(t,last,!!playerPoint):t},
  target(g,life,all,cmd){
   if(isSolo()&&!playerSeat)return g;
   const other=isSolo()?[]:stops();
   if(cmd?.room==='bath'&&privateBusy(other))return waitOutside(0,cmd);
   const target=seatWithPlayer('primaryResident',g,life,all,other,playerSeat);
   if(target)return target;
   return {...living(10.9,5.35,'等同住者离开后再用'),blocked:true,kind:'blocked'};
  },
  avoid(goal,origin){
   if(isSolo())return null;
   if(onSharedSofa(origin)&&present(pose))return {...physical(pose),radius:radius()+.055};
   const seat=stops().find(s=>s.sharedSeat&&s.support);
   if(seat)return {...seat,radius:.816};
   if(pose.motion==='walk')return null;
   return {...physical(pose),radius:radius()+.055};
  }
 });
 const tripIdentity=c=>JSON.stringify([c.path,c.avatar,c.mode,c.visit,c.leaveAt,c.outfit,c.shoe,c.exterior,c.scale,c.primaryScale]);
 function remember(){
  if(order?.ticket)return;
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
  trip=pose=order=interrupted=null;remaining=0;last=0;nextCheck=0;nextPass=0;queue=null;
  holds.fill(null);waitingForPlayer.fill(0);previousA=null;if(!visible()||!nav)return;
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
  const next=furnishingsForResident(doc);
  const same=layout&&JSON.stringify(objects)===JSON.stringify(next);
  layout=doc;
  if(!same){objects=next;nav=navigator(objects);cabs=closets(objects)}

  cabs[0]=objects.find(o=>/衣柜|衣橱/.test(o.name)&&roomAt(o.x,o.z)==='guest')||cabs[0];
  available=houseCapabilities(doc,cabs,primary.apertures?.()||[],objects).available.filter(k=>k!=='phoneChat');
  if(!objects.some(o=>roomAt(o.x,o.z)==='guest'&&/笔记本电脑|电脑显示器|电脑桌|书桌/.test(o.name)))available=available.filter(k=>k!=='desk');
  if(same||order?.outing)return;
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
  if(!same&&(!order?.outing||cfg.mode==='visit'))reset();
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
  if(kind==='seat')return seatWithPlayer('roommate',seatTarget(objects,cmd.seatId),{},objects,others(),playerSeat);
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
  const life={activityKind:kind,activity:title,sofaMode:cmd.auto?plannedSofa(cmd):undefined,waitMeal:cmd.waitMeal,activityToken:token||kind,customId:cmd.customId,motionId:cmd.motionId,bedroom:'guest',sleep:kind==='sleep'?'asleep':'awake'};
  const local=kind==='desk'?objects.filter(o=>roomAt(o.x,o.z)==='guest'):objects;
  const dest=activityTarget(life,local);
  dest.dwell=cmd.duration;
  if(kind==='window')windowTarget(dest,primary.apertures?.()||[],true);
  if(kind==='shoes')dest.wearPlan=cmd.wearPlan||itemPlan(kind,title,pose?.wear?.shoe);
  if((['meal','sofa','tv','desk','sleep','nap'].includes(kind)&&!dest.support)||kind==='tv'&&primary.media().state!=='playing')return;
  return seatWithPlayer('roommate',dest,life,objects,others(),playerSeat);
 }
 function start(cmd,repath=false){
  if(!visible()||!pose||!nav)return false;
  const queued=cmd.manual&&(cmd.kind==='bathroom'||cmd.kind==='groom'||cmd.point?.room==='bath')&&privateBusy(others());
  const dest=queued?waitOutside(1,cmd):actionGoal(cmd);
  if(!dest||slot(dest)&&others().some(o=>slot(o)===slot(dest)))return false;
  const wearing=pose.wear||baseWear();
  const startAt=pose;
  const want={...wearing};
  if(cmd.kind==='wear'||cmd.kind==='wardrobe'){
   if(cmd.shelf===2)want.shoe=cmd.item;
   else want.outfit=cmd.item??(dest.wearPlan?.action==='wear'?dest.wearPlan.item:wearing.outfit);
  }else if(cmd.kind==='sleep')want.outfit=10;
  else if(cmd.kind!=='seat'&&cmd.kind!=='tv'&&wearing.outfit===10&&cfg.outfit!==10)want.outfit=cfg.outfit;
  const peer=primary.preview(),seat=others().find(s=>s.sharedSeat&&s.support);
  const avoid=onSharedSofa(startAt)&&present(peer)?{...physical(peer),radius:radius()+.04}:
   seat?{...seat,radius:.816}:present(peer)&&!dest.sharedSeat?{...physical(peer),radius:radius()+.04}:null;
  let legs=itinerary(startAt,dest,objects,cabs,want,.80,false,avoid,cfg.scale,gaitFor(cfg,true));
  const failed=()=>!legs.length||legs.some(l=>l.target.blocked);
  if(failed()&&avoid&&!repath&&!onSharedSofa(startAt))legs=itinerary(startAt,dest,objects,cabs,want,.80,false,null,cfg.scale,gaitFor(cfg,true));
  if(failed()){if(queued)queue=null;return false}
  if(legs.some(l=>slot(l.target)&&others().some(o=>slot(l.target)===slot(o))))return false;
  if(cmd.visit==='shoesIn'&&Math.hypot(startAt.x-entry.x,startAt.z-entry.z)<.18)legs.unshift(doorstep(startAt,wearing,true,cfg));
  if(cmd.visit==='door'){
   const point=legs.at(-1).path.at(-1);
   if(Math.hypot(point.x-entry.x,point.z-entry.z)>.25)return false;
   legs.push(doorstep(point,wearing,false,cfg));
  }
  if(cmd.kind==='seat'&&(legs.at(-1).target.support?.id!==cmd.seatId||legs.at(-1).target.pose!=='sit'))return false;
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
  if(order?.ticket)return;
  if(companion||!plan?.active||!pose||editing||order?.manual||order?.visit||interrupted||cfg.visit==='leaving'||cfg.visit==='arriving')return;
  const a=plan.active;
  if(cfg.mode==='visit'&&['sleep','nap','wardrobe'].includes(a.kind))return;
  if(a.kind==='tvPick'&&requestedFilm!==a.token&&primary.info?.().autonomous&&awake()&&!document.hidden){
   requestedFilm=a.token;
   document.dispatchEvent(new CustomEvent('home:choose-film',{detail:{guest:true,token:a.token,video:a.video,event:a.forEvent}}));
  }
  if(order?.token===a.token){
   Object.assign(order,{title:a.title,endsAt:a.endsAt,duration:a.duration,waitMeal:a.waitMeal});
   syncActivity(pose,a);syncActivity(trip?.legs.at(-1)?.target,a);
   return;
  }
  if(!start({kind:a.kind,title:a.title,waitMeal:a.waitMeal,token:a.token,wearPlan:a.wearPlan,duration:a.duration,customId:a.customId,motionId:a.motionId,endsAt:a.endsAt,auto:true})){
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
   const pending=interrupted;interrupted=null;order=null;
   if(!pending){remember();void pulse()}
   else if(!start(pending)){interrupted=pending;remaining=1}
   return;
  }
  order=null;remember();void pulse();
 }
 function retarget(cmd){
  const old=pose;
  pose={x:old.x,z:old.z,yaw:old.yaw,wear:old.wear};
  if(!start(cmd,true))pose=old;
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
  const paired=pose&&visible()&&modelReady;
  if((!paired&&!playerPoint)||!nav||!awake()||document.hidden||editing)return;
  // Give both walkers the same clock budget *before* predicting a swept crossing.
  if(elapsed>dt)primary.delay(elapsed-dt);
  // Freeze only the obstructed step. A solo walker and a pair use the
  // same check; no ticket or agenda task is cancelled by a blocked gate.
  let playerStopsMain=false;
  if(playerPoint&&dt){
   const next=primary.preview();
   playerStopsMain=next?.motion==='walk'&&distance(next,playerPoint)<1.2&&
    playerBlocks(playerPoint,contact(nav,primary.preview(-dt)),contact(nav,next));
   waitingForPlayer[0]=playerStopsMain?waitingForPlayer[0]||t:0;
   if(playerStopsMain){
    primary.delay(dt);
    aroundPlayer(0,t,paired&&present(pose)?contact(nav,pose):null);
   }else tried[0]=null;
  }
  if(!paired)return;
  // The pause expires even while walking back from a courtesy sidestep.
  if(interrupted?.manual&&interrupted.holdUntil<=t*1000){
   interrupted=null;
   if(!order)void pulse();
  }
  if(order?.manual&&order.holdUntil<=t*1000&&!companion&&trip&&trip.elapsed<trip.length)void finish();
  checkDoor(t);
  if(!order&&interrupted&&t>nextCheck){nextCheck=t+1;if(start(interrupted))interrupted=null}
  if(!order&&!interrupted&&['arriving','leaving'].includes(cfg.visit)&&t>=retry&&!busy)visitLeg();
  if(companion&&primary.media().state!=='playing'&&primary.media().state!=='waiting')companion=false;
  if(!companion&&order?.kind==='tv'&&primary.media().state!=='playing'){pose.watchTV=false;order=null;void pulse()}
  let p=primary.preview(),a=present(p)?contact(nav,p):null,b=contact(nav,pose);
  if(a&&present(pose)&&t>=nextPass&&distance(a,b)<4.9){
   nextPass=t+.32;
   const main=primary.passage();
   const guest={trip,ticket:!!order?.ticket,elapsed:trip?.elapsed||0,pose,scale:cfg.scale,gait:gaitFor(cfg,true),extend(s){
    trip.length+=s;if(order?.holdUntil)order.holdUntil+=s*1000;remember();
   }};
   planPassage(nav,[main,guest],follow,radius());
  }
  let step=dt,haltA=false,haltB=false;
  if(playerPoint&&dt){
   const next=trip&&trip.elapsed<trip.length&&distance(b,playerPoint)<1.2&&follow(trip,trip.elapsed+dt);
   if(next&&(pose.motion==='walk'||next.motion==='walk')&&playerBlocks(playerPoint,b,contact(nav,next))){
    waitingForPlayer[1]||=t;
    aroundPlayer(1,t,a);
    step=0;
    if(order?.holdUntil)order.holdUntil+=dt*1000;
   }else {waitingForPlayer[1]=0;tried[1]=null}
  }
  if(present(pose)&&a&&distance(a,b)<3.10){
   // A seated person's head is lower than a walking neighbour's. Use the
   // smaller seated envelope on the approach, never stack the seat contacts.
   const seated=[p,pose].some(q=>q.motion==='sit'&&q.transfer>=.98&&!q.leaving);
   const atSofa=seated&&(p.sharedSeat&&p.motion==='sit'||pose.sharedSeat&&pose.motion==='sit');
   const bench=(p.support?.id==='garden-bench'||pose.support?.id==='garden-bench');
   const threshold=atSofa?.69:bench?Math.min(.82,radius()):radius()-(seated?.075:0),gap=distance(a,b);
   const next=trip?contact(nav,follow(trip,trip.elapsed+step)):b,prior=previousA||a;
   const pad=Math.max(.566,threshold);
   // Never trade the swept hard guard for a predicted reservation.
   if(sweptDistance(prior,a,b,next)<pad){
    if(!playerStopsMain&&distance(prior,b)>gap+1e-8){
     primary.delay(dt);p=primary.preview();a=contact(nav,p);
     haltA=p.motion==='walk'&&!p.yielding&&!p.leaving;
    }
    if(sweptDistance(a,a,b,next)<Math.min(distance(a,b)-1e-7,pad)||distance(a,next)<.566){
     step=0;haltB=pose.motion==='walk'&&!pose.yielding&&!pose.leaving;
    }
    if(haltA&&pose.motion!=='walk'&&!pose.leaving&&!pose.yielding&&(!trip||trip.elapsed>=trip.length)){
     if(held(0,primary.destination(),b,t))primary.detour({...b,radius:radius()+.06});
    }else haltA=false;
    if(haltB&&p.motion!=='walk'&&!p.leaving&&!p.yielding&&!pose.support&&order&&!primary.reservations().some(d=>d!==p&&d.room!==p.room)){
     if(held(1,order,a,t)&&!order.ticket)retarget(order);
    }else haltB=false;
   }
  }
  if(!haltA)holds[0]=null;
  if(!haltB)holds[1]=null;
  previousA=a;
  if(trip){
   const arriving=trip.elapsed<trip.length;
   trip.elapsed+=step;
   pose=follow(trip,trip.elapsed);
   if(order?.kind==='meet'&&pose?.motion==='idle'&&!pose.yielding&&!pose.queue)pose.greeting=true;
   if(order&&!order.ticket&&trip.elapsed>=trip.length&&queue?.i!==1){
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
  if(order?.outing)return false;
  if(editing||busy||!visible()||['arriving','leaving'].includes(cfg?.visit))return false;
  companion=false;interrupted=null;
  const ok=start({kind,point,manual:true,title:titles[kind]||point?.label||'在屋里走走'});
  if(ok)document.dispatchEvent(new Event('home:pose-control'));
  error=ok?'':kind==='tv'?'请先在客厅电视播放节目。':'这个位置正被占用或无法到达，请选其他活动。';update();return ok;
 }
 function sitOn(id){
  if(order?.outing||editing||busy||!visible()||modelError||!present(pose)||['arriving','leaving'].includes(cfg.visit))return false;
  if(!start({kind:'seat',seatId:id,manual:true,title:'坐下休息'}))return false;
  companion=false;interrupted=null;error='';
  document.dispatchEvent(new Event('home:pose-control'));update();return true;
 }
 async function wear(shelf,item,claim){
  if(order?.outing||!cabs?.[shelf]||!present(pose)||modelError)return false;
  if(!shelves[shelf].items.includes(item)||!visible()||editing||busy||['arriving','leaving'].includes(cfg.visit))return false;
  companion=false;
  if(!start({kind:'wear',manual:true,title:'换上'+names[item],shelf,item,claim})){error='衣柜正在使用，请稍后再试。';return false}
  document.dispatchEvent(new Event('home:pose-control'));
  interrupted=null;if(claim){remember();update();return true}
  const ok=await save({op:'wear',item});if(!ok)reset();remember();update();return ok;
 }
 async function mode(value){
  if(order?.outing){error='请先叫住户回家。';update();return}
  if(editing||!await save({op:'mode',mode:value}))return;
  localStorage.removeItem(storeKey);reset();remember();update();void pulse();
 }
 async function visit(minutes=0){
  if(editing||busy||cfg?.mode!=='visit'||cfg.visit==='leaving')return;
  const entering=cfg.visit==='away';
  const host=primary.preview();
  if(entering&&host&&Math.hypot(host.x-12.18,host.z-12.83)<1.5){error='玄关正在通行，请稍后再邀请。';update();return}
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
  if(order?.outing)return false;
  if(!visible()||editing||busy||!pose||modelError||primary.media().state!=='playing'||['arriving','leaving'].includes(cfg.visit))return false;
  if(pose.kind==='sofa'&&pose.motion==='sit'&&!pose.leaving)companion=true;
  else if(invite)companion=act('tv');
  return companion;
 }
 function rejoin(r,revision){
  if(order?.ticket&&r?.legs?.length)order=null;
  if(!visible()||editing||busy||companion||order?.visit||cfg.visit==='arriving'||cfg.visit==='leaving'||
    layout?.revision!==revision||!r?.legs?.length||!r.active||order?.manual&&!order.restored&&!r.manual)return;
  const a=r.active;if(r.agenda&&(!plan||plan.date!==r.agenda.date||plan.revision<=r.agenda.revision))plan=r.agenda;
  trip={legs:r.legs,elapsed:r.elapsed,began:0,length:total(r.legs)};
  order=r.manual?{manual:true,kind:r.legs.at(-1).target.kind,holdUntil:r.manualUntil||Date.now()+Math.min(manualQuietSeconds,r.manual)*1000}:{auto:true,kind:a.kind,title:a.title,token:a.token,duration:a.duration,customId:a.customId,motionId:a.motionId,endsAt:a.endsAt,notified:r.arrived!=null};
  remaining=r.manual||Math.max(.01,holdTime(order)-(r.arrived||0));
  last=0;previousA=null;interrupted=null;retry=0;pose=follow(trip,trip.elapsed);
 }
 let lastReset='';
 function remote(r){
  if(!r||editing||busy||companion||!visible()||order?.visit)return;
  if(r.reset){
   if(lastReset===r.reset)return;
   lastReset=r.reset;order=null;interrupted=null;trip=null;remaining=0;
   try{localStorage.removeItem(storeKey)}catch{}
   void pulse();update();return;
  }
  if(order?.ticket===r.id)return;
  document.dispatchEvent(new Event('home:pose-control'));
  trip={legs:r.legs,elapsed:r.elapsed,began:0,length:total(r.legs)};
  order={manual:true,ticket:r.id,outing:r.kind==='outing',kind:r.kind,title:r.title,holdUntil:Date.now()+86400000};
  remaining=0;last=0;previousA=null;interrupted=null;retry=0;pose=follow(trip,trip.elapsed);update();
 }
 const ticket=()=>({id:order?.ticket,elapsed:ticketTime(trip,trip?.elapsed||0),reset:lastReset});
 return {setPlayerPoint,playerSeat:()=>playerSeat,setPlayerSeat(seat){
   if(playerSeat===seat)return;
   playerSeat=seat;document.dispatchEvent(new Event('home:player-seat'));
  },
  sofaReservedByPlayer:()=>playerSeat?.kind==='sofa'&&playerSeat.room==='living',
  seatClaims:()=>[...others(),...(isSolo()?[]:stops())].filter(s=>present(s)&&s.support),
  sync,remote,ticket,rejoin,joinTV,watchingTV:()=>companion&&visible()&&!editing&&!modelError,
  leaveTV(){
   companion=false;
   if(pose?.companion){pose.companion=false;pose.watchTV=false}
   if(order?.kind==='tv'&&order.manual){order=null;trip=null;remaining=0;remember();void pulse()}
  },availableToChat:()=>!editing&&!busy&&!companion&&modelReady&&!order?.visit&&!order?.yielding,
  // Orders are cleared when an activity ends. The final sampled sitting
  // pose may linger until the next agenda pulse and is not an active viewer.
  tvReserved:()=>visible()&&modelReady&&!modelError&&(order?.kind==='tv'||interrupted?.kind==='tv'),
  members,member,ready,setup,advance,act,sitOn,wear,mode,visit,edit(v){editing=v;last=0},sample:member.sample,
  state:()=>({cfg,plan,order,cabs,manual:manualOrder(order,interrupted),trip,busy,error:modelError||error,editing,visible:visible()}),get modelError(){return modelError}};
}
