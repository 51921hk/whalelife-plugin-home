/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {walkSegment,onPorch,wayHome,streetTrip,streetBudget,sampleSeconds} from './street-life.mjs';
import {streetName} from './web/street-map.mjs';
import {wet,outdoor} from './web/home-weather.mjs';
import {randomUUID} from 'node:crypto';
import {catalog,seconds,nightAt,hours} from './web/routine-config.mjs';
import {createDaybook,hhmm,dateKey} from './daybook.mjs';
import {manualQuietSeconds,clearsPlayer} from './web/home-state.mjs';
import {rooms} from './web/house.mjs';
import {zones,holdMs} from './web/home-circuits.mjs';
import {follow} from './web/resident.mjs';
import {body,reply,registerDaily} from './bridge-peer.ts';

const choice=['terrace','sofa','phoneRead','desk','meal','cook','garden','stroll','window','pajamas','tv','outing'];
const destinations=[['去便利店','带回一份小点心。'],['去买菜','买到了新鲜食材。'],['出门散心','散步时遇到了一只猫。']];
const failure=reason=>({ok:false,reason});
const sum=legs=>legs.reduce((t,l)=>t+l.duration+l.pause,0);
const role=['primary','companion'];
function confirmStop(c,p){
 // Planning a destination, crossing the gate or stopping to yield is not
 // evidence of visiting it. Remember a measured arrival across tickets.
 const leg=c.legs.at(-1),goal=leg?.target;
 if(goal?.kind==='outing'&&c.elapsed>=leg.duration&&p?.motion==='idle'&&streetName(p)&&Math.hypot(p.x-goal.x,p.z-goal.z)<.03)c.visited=true;
}
// A ticket owns one ordinary navigation trip. The browser acknowledges the
// elapsed route clock (including avoidance delays); it never supplies a goal.
export function homeLinks(ctx,{actors,jobs,guest,bridge,environment,sky,route,door,queueBay,clearTrip,stepTrip,seated,serialize,background,emit}){
 const book=createDaybook(ctx),received=['',''];
 const policy=i=>jobs[i].policy?.();
 let light=null,controlLock=false;
 jobs.forEach((j,i)=>j.exclusive?.(()=>!!actors[i].control));
 const nightly=(i,now)=>nightAt(policy(i),new Date(now).getHours());
 function block(i,now){
  const a=actors[i],{cfg}=environment();
  if(i&&cfg.mode==='visit'&&cfg.visit!=='inside')return '访客不在屋内或正在进出门';
  if(!a.pose)return '住户尚未就绪';
  if(controlLock||a.protected)return '装修、陪看或换装进行中，请稍后再试';
  if(a.control?.kind==='outing')return '正在进出门或外出，可在出门后提前叫回';
  if(nightly(i,now)||a.pose.sleeping||a.pose.motion==='lie'||jobs[i].current().active?.kind==='sleep')return '休息时段，不能打断睡眠';
  if(a.pose.leaving||a.pose.transfer<1&&a.pose.support||a.pose.habit||a.pose.kind==='wardrobe'&&a.pose.age<5)return '正在交互，请稍后再试';
  return '';
 }
 function send(i,c,trip,now){
  const a=actors[i];
  clearTrip(a);a.token=null;a.manual=0;a.detours=0;a.reset=null;
  c.id=randomUUID();c.since=now;c.elapsed=0;c.legs=trip.legs;
  a.control=c;a.trip={legs:c.legs,began:now/1000};
  a.pose=follow(a.trip,now/1000);received[i]='';
 }
 function release(i,now,reset=true){
  const a=actors[i];
  jobs[i].interrupt?.(now);
  clearTrip(a);a.control=null;a.manual=0;a.token=null;a.detours=0;
  a.reset=reset&&environment().online?randomUUID():null;received[i]='';
 }
 const tooLate='排队、往返与换鞋后会超过就寝时间，今天不宜出门';
 function remaining(c){return Math.max(0,sum(c.legs)-(c.elapsed||0))}
 function queueSeconds(i,now){
  const peer=actors[1-i],c=peer.control;
  if(!doorBusy(i))return 0;
  if(c.phase==='arriving')return remaining(c)+(c.roadHome?c.entrySeconds??20:0)+2*sampleSeconds;
  const approach=c.phase==='leaving'?remaining(c):0;
  const clear=c.short?c.seconds:c.clearAfter;
  return approach+Math.max(0,(clear??remaining(c))-(c.phase==='outside'?(now-c.departed)/1000:0))+2*sampleSeconds;
 }
 // Price the actual gait keys for both door legs, not a fixed allowance.
 // Re-run after a queue/replan, and on the porch after any avoidance delay.
 function departure(i,c,now,trip,wait=0){
  const porch=trip?follow(trip,trip.began+sum(trip.legs)+.01):actors[i].pose;
  const entry=door(i,'arriving',now,porch);
  // A player who just sat down may temporarily occupy the return aisle.
  // Keep that ticket's measured estimate; actual re-entry still needs a
  // fresh, unobstructed route. Do not issue a new ticket without one.
  if(entry)c.entrySeconds=sum(entry.legs);
  else if(!c.entrySeconds)return '暂时没有可用的回家换鞋路线';
  const budget=streetBudget(i,porch,environment().cfg,c.seconds,c.entrySeconds);
  Object.assign(c,budget);
  const bedtime=new Date(now).setHours(hours(policy(i))[2],0,0,0);
  const elapsed=wait+(trip?sum(trip.legs)+sampleSeconds:0)+budget.seconds;
  if(c.day!==dateKey(now)||nightly(i,now)||now+elapsed*1000>=bedtime)return tooLate;
  return '';
 }
 function beginLeaving(i,c,now,trip){
  const reason=departure(i,c,now,trip);
  if(reason){book.log(i,'取消出门 · '+reason,now);release(i,now);return false}
  delete c.retry;c.phase='leaving';send(i,c,trip,now);return true;
 }
 function start(i,cmd,now,auto=false){
  const a=actors[i],why=block(i,now);
  if(why)return failure(why);
  const {cfg,caps,media,online}=environment(),options=policy(i);
  const action={token:randomUUID(),kind:cmd.activity,explicit:true},room=rooms.find(r=>r.id===cmd.room||r.name===cmd.room);
  const kind=cmd.op==='move'?'move':cmd.activity;
  const c={kind,phase:'approach',day:dateKey(now),auto};
  let trip;
  if(kind==='move'&&cmd.op==='move'){
   if(!room)return failure('找不到指定房间');
   action.kind='move';action.room=room;action.title='前往'+room.name;
  }else if(!choice.includes(kind))return failure('不支持这个活动');
  else if(kind==='outing'){
   const row=options?.items.outing;
   if(!row?.enabled||i&&cfg.mode==='visit')return failure('外出未开启或正在做客');
   if(['arriving','leaving'].includes(cfg.visit))return failure('另一位住户正在使用出入流程');
   c.seconds=seconds(action,options);
   c.phase='leaving';c.destination=Math.floor(Math.random()*destinations.length);
   action.title=destinations[c.destination][0];
   // Long walks share the clockwise loop. A short out-and-back needs
   // exclusive use of the south approach to avoid head-on gate traffic.
   if(doorBusy(i)){
    c.phase='queued';
    const p={...a.pose};
    if(p.motion==='walk')Object.assign(p,{motion:'idle',kind:'pause',label:'在等玄关空出',place:''});
    trip=queueBay(i,p,now)||seated(p);
   }
   const origin=trip?follow({...trip,began:0},sum(trip.legs)+.01):a.pose;
   const exit=door(i,'leaving',now,origin);
   if(!exit)return failure('暂时没有可用的出门路线');
   const reason=departure(i,c,now,exit,queueSeconds(i,now));
   if(reason)return failure(reason);
   trip??=exit;
  }else{
   if(kind==='pajamas'){
    if(guest.look?.(!!i)?.outfit||guest.selected?.(!!i)?.fit===false)return failure('固定衣物或当前整模不支持换睡衣');
    action.kind='wardrobe';action.wearPlan={shelf:0,action:'wear',item:10};action.title='换上睡衣';
   }else action.title=catalog[kind].label;
   if(kind==='tv'){
    if(!online||media.state!=='playing'||!caps[i].includes('sofa'))return failure('需要客厅电视真实播放且沙发可用，请先开播');
   }else if(!caps[i].includes(action.kind)||kind==='phoneRead'&&!caps[i].includes('sofa'))return failure('没有对应的可用家具或活动地点');
  }
  if(kind!=='outing'){
   c.seconds=kind==='move'||kind==='pajamas'?manualQuietSeconds:seconds(action,options);
   action.duration=c.seconds;
   trip=route(i,a,action,now);c.request=action;
  }
  if(!trip||trip.legs.some(l=>l.target.blocked||l.target.noSeat))return failure('目的地被占用或路线不可达，未中断当前活动');
  jobs[i].interrupt?.(now);c.title=action.title;send(i,c,trip,now);
  return {ok:true,residentId:role[i],status:trip.legs.at(-1).target.queue?'卫生间有人，已在门外排队，空出后自动进入。':(wet(sky?.(now))&&(outdoor(kind)||kind==='outing')?'外面正在下'+(sky(now)==='rain'?'雨':'雪')+'，按要求出发。':'')+'已安排，抵达前请勿称已完成',activity:action.title};
 }
 function doorBusy(i){
  const peer=actors[1-i],other=peer.control;
  return other?.kind==='outing'&&(other.phase==='leaving'||other.phase==='arriving'||
   other.phase==='outside'&&(other.short||!streetName(peer.pose)));
 }
 function promenade(i,c,now){
  const a=actors[i],trip=walkSegment(i,c,a.pose,environment().cfg,now);
  if(!trip)return recall(i,now,true);
  send(i,c,trip,now);
 }
 function enterHouse(i,c,now){
  const a=actors[i],trip=door(i,'arriving',now);
  c.roadHome=false;
  if(!trip){
   c.phase='outside';c.retry=now+5000;
   send(i,c,seated({...a.pose,kind:'doorstep',motion:'idle',label:'等玄关空出'}),now);
   return failure('玄关暂时不通，稍后重试');
  }
  delete c.retry;c.phase='arriving';send(i,c,trip,now);return {ok:true,status:'正在进门，换鞋后恢复日程'};
 }
 function recall(i,now,timed=false){
  const a=actors[i],c=a.control;
  if(c?.phase==='queued'){release(i,now);return {ok:true,status:'已取消等候出门'}}
  // Another resident can have cleared the gate while this one is still
  // changing shoes. Finish the protected leg, then turn at the doorstep.
  if(c?.kind==='outing'&&c.phase==='leaving'){
   c.turnBack=true;return {ok:true,status:'已叫回，完成玄关换鞋后立即折返'};
  }
  if(c?.phase!=='outside')return failure('当前没有可提前叫回的外出');
  if(onPorch(a.pose)||a.pose.motion==='away')return enterHouse(i,c,now);
  const peer=actors[1-i].control;
  const path=wayHome(a.pose,!c.short&&(timed||peer?.kind==='outing'&&peer.phase!=='queued'));
  if(!path){c.retry=now+1500;return failure('正在侧身让路，稍后自动回家')}
  const trip=streetTrip(i,a.pose,path,environment().cfg,0,true);
  c.phase='arriving';c.roadHome=true;delete c.retry;
  const eta=now+Math.ceil(sum(trip.legs)+(c.entrySeconds??20)+2*sampleSeconds)*1000;
  c.until=timed?Math.max(c.until,eta):eta;
  send(i,c,trip,now);return {ok:true,status:'正在沿街返回玄关'};
 }
 function observe(i,v,now,mood){
  const c=actors[i].control,options=policy(i);
  if(c?.phase==='outside'||c?.roadHome){
   v.action=v.kind==='blocked'?'等候让路':c.roadHome?'沿街回家':v.motion==='walk'?'散步':'驻足休息';
   v.description='正在外出（'+c.title+'），在'+v.room+v.action+'，预计 '+hhmm(c.until)+' 回家';
   v.outing={reason:c.title,expectedReturn:c.until,returnTime:hhmm(c.until),returning:!!c.roadHome};
   v.startedAt=c.departed??c.since;v.endsAt=c.until;
   v.elapsedSeconds=Math.max(0,Math.floor((now-v.startedAt)/1000));
  }else if(c?.phase==='queued'){
   v.action=v.motion==='walk'?'前往候让位':'等候出门';v.description='在'+v.room+v.action;
  }else if(c?.phase==='stay'){
   v.startedAt=c.arrived;v.endsAt=c.until;
  }
  book.observe(i,v,now,options,mood);
  if(!options?.items.outing?.enabled||c||!environment().prefs.autonomous||actors[i].manual>now||actors[i].reset||v.motion==='walk')return;
  const h=new Date(now).getHours(),active=jobs[i].current().active;
  if(wet(sky?.(now))||h<9||h>=20||active?.event||!active?.beganAt||!active.endsAt||active.endsAt>now+2000||active.endsAt<now||v.kind==='tv'||v.kind==='nap')return;
  if(book.lottery(i,active.token,now,options.items.outing.weight))start(i,{op:'activity',activity:'outing'},now,true);
 }
 function tick(i,now,client){
  const a=actors[i],c=a.control;
  if(!c)return false;
  const boundary=c.day!==dateKey(now)||nightly(i,now);
  if(c.phase==='queued'){
   if(boundary||now-c.since>180000){release(i,now);return false}
   if(doorBusy(i)){
    if(client&&client.id===c.id){
     c.elapsed=a.sampled=Math.max(0,Math.min(sum(c.legs),Number(client.elapsed)||0));
     a.trip.began=now/1000-c.elapsed;
    }else if(!client&&c.elapsed<sum(c.legs)){
     stepTrip(i,a,c,now);c.elapsed=a.sampled||0;
    }
   }else if(!(c.retry>now)){
    const trip=door(i,'leaving',now);
    if(trip)return beginLeaving(i,c,now,trip);
    else c.retry=now+3000;
   }
   return true;
  }
  if(c.phase==='outside'&&(boundary||now>=c.until||c.retry||a.pose?.motion==='away')){
   confirmStop(c,a.pose);
   if(!(c.retry>now))recall(i,now);
   return true;
  }
  if(c.kind==='tv'&&(!client||environment().media.state!=='playing')){release(i,now);return false}
  if(c.phase==='stay'||boundary&&c.kind!=='outing'){
   if(boundary||now>=c.until){
    release(i,now);return false;
   }
   return true;
  }
  if(client&&client.id!==c.id)return true;
  const length=sum(c.legs);
  let complete;
  if(client){
   c.elapsed=Math.max(0,Math.min(length+3,Number(client.elapsed)||0));a.sampled=c.elapsed;a.trip.began=now/1000-c.elapsed;
   complete=c.elapsed>=length&&a.pose&&!a.pose.leaving&&a.pose.motion!=='walk'&&(!a.pose.support||a.pose.transfer>=1);
  }else{
   if(received[i]===c.id){
    received[i]='';
    // A page may have been closed in a local bay. Reconnect from its
    // actual measured pose instead of jumping to a future route sample.
    if(a.pose?.yielding&&c.request&&!follow(a.trip,now/1000)?.yielding){
     const next=route(i,a,c.request,now);
     if(next){a.trip=next;c.legs=next.legs;c.elapsed=a.sampled=0}
    }
   }
   a.trip??={legs:c.legs,began:now/1000-c.elapsed};
   complete=stepTrip(i,a,c,now);
   if(a.trip&&!a.trip.detour)c.elapsed=Math.max(0,now/1000-a.trip.began);
  }
  if(c.phase==='outside'&&!c.visited)confirmStop(c,a.pose);
  if(!complete){
   if(c.phase==='outside'||c.roadHome)return true;
   const expired=now-c.since>Math.max(180000,(length+90)*1000);
   if(c.phase==='approach'&&!expired){
    if(!a.trip||a.trip.detour){
     const retry=c.request&&route(i,a,c.request,now);
     if(retry){a.trip=retry;c.legs=retry.legs;c.elapsed=a.sampled=0}
    }
    return true;
   }
   if(!a.trip||a.trip.detour||expired){
    if(c.phase==='arriving'||c.phase==='leaving'&&(c.attempts||0)<2){
     const trip=door(i,c.phase,now);
     if(trip){
      c.attempts=(c.attempts||0)+1;
      if(c.phase==='leaving')return beginLeaving(i,c,now,trip);
      send(i,c,trip,now);
     }
     else if(c.phase==='leaving')release(i,now);
    }else release(i,now);
   }
   return true;
  }
  if(c.legs.at(-1).target.queue){
   if(now-c.since>120000){release(i,now);return false}
   const next=route(i,a,c.request,now);
   if(next&&!next.legs.at(-1).target.queue)send(i,c,next,now);
   return true;
  }
  if(c.phase==='leaving'){
   if(c.turnBack||departure(i,c,now)){enterHouse(i,c,now);return true}
   c.departed=now;c.until=now+c.seconds*1000;c.phase='outside';promenade(i,c,now);
   book.depart(i,now);book.log(i,'从玄关出门 · '+c.title,now,'departure');
  }else if(c.phase==='outside'){
   promenade(i,c,now);
  }else if(c.roadHome){
   enterHouse(i,c,now);
  }else if(c.phase==='arriving'){
   book.log(i,'回到玄关，换好鞋。'+(c.visited?destinations[c.destination][1]:'这次提前折返。'),now,'return');release(i,now);
  }else{c.phase='stay';c.arrived=now;c.until=now+c.seconds*1000}
  return true;
 }
 function accept(i,d,p,now){
  const a=actors[i],status=d.tickets?.[i]||{};
  a.protected=!!d.guards?.[i];controlLock=!!d.editing;
  if(a.reset===status.reset)a.reset=null;
  const c=a.control;
  if(!c)return false;
  if(status.id===c.id&&p){received[i]=c.id;a.pose=p}
  else if(received[i]===c.id&&c.phase!=='outside'&&c.phase!=='arriving'){
   release(i,now,false);return false;
  }
  // A player can claim the chair between our last sample and delivery.
  // Replan an unaccepted ticket from the observed pose, never from its
  // predicted destination. Do not resend an impossible ticket indefinitely.
  else if(status.id!==c.id&&c.phase!=='outside'&&!clearsPlayer(c.legs,environment().playerSeat)){
   const next=c.phase==='leaving'||c.phase==='arriving'?door(i,c.phase,now,p||a.pose):
    p&&c.request&&c.phase==='approach'&&route(i,{...a,pose:p},c.request,now);
   if(next){
    if(c.phase==='leaving')return beginLeaving(i,c,now,next);
    send(i,c,next,now);return true
   }
   // A blocked return must wait outdoors, not materialize in the house.
   if(c.phase==='arriving'){
    c.retry=now+5000;c.phase='outside';c.roadHome=false;
    send(i,c,seated({...a.pose,kind:'doorstep',motion:'idle',label:'等玄关空出'}),now);return true;
   }
   release(i,now,false);return false;
  }
  tick(i,now,status);return true;
 }
 function packet(now,enter=false){
  return {tickets:actors.map((a,i)=>{
   const c=a.control;
   if(c)return !enter&&received[i]===c.id?null:{id:c.id,phase:c.phase,kind:c.kind,legs:c.legs,elapsed:c.elapsed,title:c.title};
   return a.reset?{reset:a.reset}:null;
  }),light,bubble:book.recent(now)};
 }
 function lighting(arg,now){
  const zone=arg.zone==='all'?zones:[arg.zone];
  if(typeof arg.on!=='boolean'||zone.some(k=>!zones.includes(k)))return failure('需要指定灯区与开关状态');
  const prefs=environment().prefs;
  if(prefs.lamps!=='auto'&&arg.zone!=='all')return failure('灯光总控已锁定，请切回自动');
  prefs.lamps='auto';
  for(const k of zone)prefs.manual[k]={on:arg.on,until:now+holdMs};
  light={id:randomUUID(),manual:prefs.manual};
  return {ok:true,zone:arg.zone,on:arg.on,until:now+holdMs,status:'已设置五分钟手动保护'};
 }
 function result(request,peer,now){
  const {args,identity,name}=request;
  if(!book.allowed(identity))return failure('当前 QQ 身份未授权');
  if(name==='home_today'){
   if(!['today','notes','read','reply'].includes(args.op))return failure('不支持该查询');
   return {ok:true,...book.board(args,now,peer?1:0)};
  }
  if(name!=='home_action')return failure('不支持的工具');
  const i=!args.resident||args.resident==='self'?Number(peer):role.indexOf(args.resident);
  if(i<0||i!==Number(peer)&&(peer||identity.channel!=='web'))return failure('当前会话不能操作该住户');
  if(args.op==='lights')return lighting(args,now);
  if(args.op==='recall')return recall(i,now);
  if(args.op==='resume'){
   if(actors[i].control?.kind==='outing'||actors[i].protected||controlLock||i&&['arriving','leaving'].includes(environment().cfg.visit))return failure('进出门、编辑和陪看不可打断');
   release(i,now);return {ok:true,status:'已解除手动停留，交回原日程'};
  }
  if(!['activity','move'].includes(args.op))return failure('无法执行该指令');
  return start(i,args,now);
 }
 async function dispatch(request,peer,deadline,signal){
  // A paired presence callback checks the live QQ grant only. Do not enqueue
  // behind a weather update that may itself be waiting for this same link.
  if(request.name==='home_now')return {ok:peer&&!signal?.aborted&&!ctx.signal.aborted&&Date.now()<deadline&&
   ['qq','qqgroup'].includes(request.identity?.channel)&&book.allowed(request.identity)};
  return serialize(async()=>{
   const now=Date.now();
   await background(now);
   if(signal?.aborted||Date.now()>deadline||ctx.signal.aborted)return failure('请求已过期');
   let value;
   try{value=result(request,peer,now)}catch(e){return failure(e.message)}
   if(value.ok&&request.name==='home_action')emit(now,environment().online);
   await book.save();
   return value;
  });
 }
 registerDaily(ctx,(req,signal)=>dispatch(req,false,Date.now()+5000,signal),()=>guest.selected?.(false)?.persona);
 bridge.onDaily?.((req,deadline,signal)=>dispatch(req,true,deadline,signal));
 const handler=async(req,res)=>{
  try{
   const cmd=req.method==='GET'?{op:'notes'}:req.method==='POST'&&String(req.headers['content-type']).startsWith('application/json')?await body(req,4096):null;
   if(!cmd)return reply(res,{error:'需要 JSON 请求'},400);
   const value=await serialize(async()=>{
    const now=Date.now();await background(now);
    const travel=cmd.op==='recall'||cmd.op==='walkout';
    if(travel){
     const i=role.indexOf(cmd.resident);
     if(i<0)throw Error('请选择住户');
     const r=cmd.op==='recall'?recall(i,now):start(i,{op:'activity',activity:'outing'},now);
     if(!r.ok)return {error:r.reason};
     emit(now,environment().online);
    }
    const data=book.board(travel?{op:'notes'}:cmd,now);
    await book.save();
    return {...data,people:actors.map((a,i)=>({id:role[i],name:guest.selected?.(!!i)?.name||['主住户','同住者'][i],outside:a.control?.phase==='outside',journey:a.control?.kind==='outing'?a.control.phase:'',
     street:streetName(a.pose),available:!!a.pose&&a.pose.motion!=='away'&&(!i||environment().cfg.mode!=='visit')}))};
   });
   // The interactive panel handles a conflict as a refresh, including the current snapshot.
   reply(res,value,value.conflict&&req.headers['x-home-conflict']!=='snapshot'?409:200);
  }catch(e){reply(res,{error:e.message},400)}
 };
 ctx.web.page('/plugins/home/journal',handler);ctx.web.api('/plugins/home/journal',handler);
 return {book,observe,tick,packet,accept,
  offline(){controlLock=false;for(const a of actors){a.protected=false;a.reset=null}},
  restore(v){light=v||null},
  reconcile(d,prefs,now){
   if(light&&(d.light===light.id||!Object.values(light.manual).some(x=>x.until>now)))light=null;
   if(light){prefs.lamps='auto';prefs.manual=light.manual}
  },pending:()=>light};
}

