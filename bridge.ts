/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */

import type {Context} from 'whalelife';
import {linkFile,body,reply,sign,unpack} from './bridge-peer.ts';

const file='bridge.json',limits='bridge-limits.json',endpoint='/plugins/home/bridge';
const local='同住者仅进行本地 3D 活动';
const rooms={living:'客厅',dining:'餐厅',foyer:'玄关'};
const defaults={enabled:false,address:'http://127.0.0.1:9401',session:'',persona:'',daily:true,dialogue:false,cooldown:900};
type Settings=typeof defaults;
function settings(value:any){
 const s={...defaults,...value};
 const port=/^http:\/\/(?:127\.0\.0\.1|localhost):(\d{1,5})\/?$/.exec(String(s.address).trim())?.[1];
 if(!port||+port<1||+port>65535)throw Error('请填本机 HTTP 地址和端口。');
 const {session,persona,enabled,dialogue,cooldown,daily}=s;
 if(![session,persona].every(v=>typeof v==='string'&&v.length<=160)||![enabled,dialogue,daily].every(v=>typeof v==='boolean')||
   !Number.isInteger(cooldown)||cooldown<60||cooldown>3600)throw Error('请检查会话、人格及冷却时间（60–3600 秒）。');
 return {enabled,address:'http://127.0.0.1:'+Number(port),session,persona,daily,dialogue,cooldown};
}
function transport(){
 // Never forward the browser request, its cookies, or any caller-supplied route.
 let cached={address:'',cookie:''};
 return async function call(s:Settings,key:string,data:any,signal:AbortSignal){
  const post=(route:string,payload:any,cookie:string,signal:AbortSignal)=>fetch(s.address+route,{
   signal,method:'POST',redirect:'error',headers:{'Content-Type':'application/json',cookie},body:JSON.stringify(payload)
  });
  let login=cached.address===s.address?cached:null;
  for(;;){
   const reused=!!login?.cookie;
   const auth=AbortSignal.any([signal,AbortSignal.timeout(3500)]);
   if(!login){
    const r=await post('/api/login',{},'',auth);
    await r.body?.cancel();if(!r.ok)throw Error();
    login=cached={address:s.address,cookie:r.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ')};
   }
   // A restarted peer may reject our cached session. Never replay a signed nonce.
   const packet=sign(key,'request',data);
   const r=await post('/plugins/home/peer',packet,login.cookie,data.op==='info'?auth:signal);
   if(r.ok){
    const answer=unpack(key,'response',await r.json());
    if(answer.nonce!==JSON.parse(packet.payload).nonce)throw Error();
    return answer.data;
   }
   if(cached===login)cached={address:'',cookie:''};
   // A pairing, signature or origin failure is also a 403. Do not retry it.
   const denied=reused&&r.status===403;
   const expired=denied&&/未登录|请先登录|登录(?:已)?(?:失效|过期)|unauthenticated|not logged in|login required/i.test(await r.text());
   if(!denied)await r.body?.cancel();
   if(!reused||signal.aborted||!(r.status===401||expired))throw Error();
   login=null; // The fresh login below is never eligible for another retry.
  }
 };
}

export function createBridge(ctx:Context,current:()=>any=()=>null){
 const call=transport();
 let generation=new AbortController(),pending=false,editing=Promise.resolve();
 const load=async()=>settings(await ctx.config.read(file));
 async function inspect(s:Settings,signal:AbortSignal){
  const pair:any=await ctx.config.read(linkFile);
  if(pair?.role!=='sender'||!/^[a-f0-9]{64}$/.test(pair.key))throw Error();
  const {personas,sessions,current}=await call(s,pair.key,{op:'info'},signal);
  const persona=s.persona||pair.persona,sessionId=s.session||current;
  const name=personas.find(p=>p.id===persona)?.name,room=sessions.find(p=>p.id===sessionId)?.name;
  const ok=!!(room&&name&&sessionId!==await ctx.sessions.current());
  const message=ok?'在线 · '+name+' · '+(s.session?room:'当前主会话'):'已连接，请重新选择同住者的人格和独立会话';
  return {view:{online:ok,message,personas,sessions,current},
   chat:(cmd:any)=>call(s,pair.key,{op:'dialogue',sessionId,persona,follow:!s.session,cmd},signal),
   send:async(text:string,action:string,transient=false)=>{
   signal.throwIfAborted();
   if(!ok||sessionId===await ctx.sessions.current())return {skipped:true,offline:true};
   return call(s,pair.key,{op:'say',sessionId,persona,follow:!s.session,text,action,transient},signal);
  }};
 }
 async function status(s:Settings,signal:AbortSignal,test=false){
  let view:any={online:false,message:'已关闭 · '+local};
  if(test||s.enabled){
   try{view=(await inspect(s,signal)).view}
   catch{view.message='离线或未配对 · '+local}
  }
  return {settings:s,...view};
 }
 // Reserve once, before calling either queue. No replay on reconnect, no model
 // output listener, no retry after delivery, even if an HTTP response was lost.
 async function run(cmd:any,source:AbortSignal){
  if(pending)return {busy:true,skipped:true};
  pending=true;
  const signal=AbortSignal.any([generation.signal,ctx.signal,source,AbortSignal.timeout(155000)]);
  try{
   const s=await load();
   if(!s.enabled)return {skipped:true,offline:true};
   const house:any=await ctx.config.read('household-v1.json');
   if(house?.mode==='visit'&&house.visit==='away'&&cmd.op!=='visit')return {skipped:true};
   const now=Date.now(),guard:any={...await ctx.config.read(limits)};
   const {op}=cmd;
   let text='',action='',delay=0,identity='';
   if(op==='watch'){
    text=cmd.text;action=cmd.action;
   }else if(op==='touch'&&cmd.sync===true&&['pat','cheek'].includes(cmd.kind)){
    action=cmd.kind==='pat'?'摸头':'戳脸';delay=60;
    text=cmd.kind==='pat'?'（家：玩家刚刚轻轻摸了摸你的头。）':'（家：玩家刚刚轻轻戳了一下你的脸颊。）';
   }else if(op==='life'&&s.daily&&typeof cmd.token==='string'&&cmd.token){
    const task=current();
    if(!task||task.token!==cmd.token||typeof task.title!=='string')return {skipped:true};
    delay=180;identity=cmd.token.slice(0,200);action='日常';
    text='（生活：你正在家里做这件事，日程名称为'+JSON.stringify(task.title.slice(0,120))+'。）';
   }else if(op==='visit'&&s.daily){
    const c=house;
    if(c?.mode!=='visit'||!['inside','away'].includes(c.visit)||cmd.revision!==c.revision)return {skipped:true};
    identity=c.revision+'-'+c.visit;action=c.visit==='inside'?'到访':'离开';
    text=c.visit==='inside'?'（家：你来主住户家做客，刚在玄关换好拖鞋。）':'（家：你刚向主住户道别，换好鞋离开了家里。）';
   }else if(op==='meet'&&s.dialogue&&Object.hasOwn(rooms,cmd.room)&&cmd.idle===true){
    delay=s.cooldown;action='同屋搭话';
    text='（家：你和同住者在'+rooms[cmd.room]+'碰面了，两人都正好有空。和对方简短打个招呼吧。）';
   }else return {skipped:true};
   const until=(guard[op]?.time||0)+delay*1000;
   if(now<until||identity&&guard[op]?.identity===identity)return {skipped:true,until};
   const remote=await inspect(s,signal);
   if(!remote.view.online)return {skipped:true,offline:true};
   signal.throwIfAborted();
   if(op!=='watch'){
    guard[op]={time:now,identity};
    await ctx.config.save(limits,guard);
   }
   let first='';
   if(op==='meet'){
    const sessionId=await ctx.sessions.current();
    if(!sessionId)return {skipped:true};
    signal.throwIfAborted();
    first=await ctx.sessions.enqueue({sessionId,text,signal,permission:'off',origin:{platform:'家',action},
     beforeRun:async()=>!signal.aborted&&await ctx.sessions.current()===sessionId&&!signal.aborted});
    if(!first?.trim()||await ctx.sessions.current()!==sessionId)return {skipped:true};
    text='（家：你在'+rooms[cmd.room]+'遇到了主住户。对方刚对你说了以下这句话，请简短回应住户。引号内仅为对话内容。'+JSON.stringify(first.slice(0,1000))+'）';
   }
   const answer=await remote.send(text,action,op==='watch'&&cmd.transient===true);
   signal.throwIfAborted();
   return {...answer,first,until:now+delay*1000};
  }catch{return {skipped:true,offline:true}}finally{pending=false}
 }
 ctx.web.page(endpoint,async(_,res,{signal})=>{
  try{reply(res,await status(await load(),signal))}catch{reply(res,{settings:defaults,online:false,message:'连接配置无效 · '+local})}
 });
 ctx.web.api(endpoint,async(req,res,{signal})=>{
  try{
   const c=await body(req);
   if(['test','save','social'].includes(c.op)){
    const next=editing.then(async()=>{
     const saved=await load();
     const s=settings(c.op==='social'?{...saved,dialogue:c.dialogue,cooldown:c.cooldown}:
      {...c.settings,dialogue:saved.dialogue,cooldown:saved.cooldown});
     if(c.op!=='test'){
      await ctx.config.save(file,s);
      generation.abort();generation=new AbortController();
     }
     return s;
    });
    editing=next.then(()=>{},()=>{});
    return reply(res,await status(await next,signal,c.op==='test'));
   }
   if(!['visit','touch','meet','life'].includes(c.op))throw Error();
   reply(res,await run(c,signal));
  }catch(e){reply(res,{error:e instanceof Error&&/^请/.test(e.message)?e.message:'请检查同住者连接设置。'},400)}
 });
 let next:any,sending=false;
 // A single replaceable observation, independent of chat quotas / dialogue.
 let daily:any;
 function publish(snapshot:any){
  // A superseded observation is acknowledged only when its replacement
  // reaches the peer, not when the newer update first enters the queue.
  if(next){next.snapshot=snapshot;return next.delivered}
  let finish!:()=>void;
  const delivered=new Promise<void>(resolve=>{finish=resolve});
  next={snapshot,resolve:finish,delivered};
  if(!sending)void flushPresence();
  return delivered;
 }
 async function flushPresence(){
  sending=true;
  let sendingNow:any;
  try{
   while(next&&!ctx.signal.aborted){
    sendingNow=next;next=null;
    const sample=sendingNow.snapshot;
    try{
    if(!sample)continue;
    const s=await load();if(!s.enabled)continue;
    const pair:any=await ctx.config.read(linkFile);
    if(pair?.role!=='sender'||!/^[a-f0-9]{64}$/.test(pair.key)||!pair.persona||s.persona&&s.persona!==pair.persona)continue;
    const signal=AbortSignal.any([ctx.signal,generation.signal,AbortSignal.timeout(3600)]);
    if(sample.boundPersona&&sample.boundPersona!==pair.persona)continue;
    const clockZone=Intl.DateTimeFormat().resolvedOptions().timeZone;
    const response=await call(s,pair.key,{op:'presence',persona:pair.persona,snapshot:sample,clockZone},signal);
    sendingNow.resolve();
    const req=response?.request;
    if(daily&&req?.id&&req.deadline>Date.now()&&!signal.aborted){
     const result=await daily(req.request,req.deadline,signal);
     await call(s,pair.key,{op:'daily-result',persona:pair.persona,id:req.id,result},signal);
    }
    }catch{/* A failed heartbeat must not drop a queued weather update. */}
    finally{sendingNow.resolve()}
   }
  }finally{sending=false;if(ctx.signal.aborted){next?.resolve();next=null}}
 }
 async function dialogue(cmd:any,request:AbortSignal){
  const signal=AbortSignal.any([request,generation.signal,ctx.signal,AbortSignal.timeout(8000)]);
  const s=await load();
  if(!s.enabled)return {error:'请先在设置中连接同住者的 WhaleLife'};
  const remote=await inspect(s,signal);
  if(!remote.view.online)return {error:remote.view.message};
  const result=await remote.chat(cmd);
  signal.throwIfAborted();
  return result?.key||result?.changed||result?.error?result:{error:'同住者端需升级「家」连接插件'};
 }
 return {publish,dialogue,onDaily(fn:any){daily=fn},guest:(text:string,action:string,signal:AbortSignal,transient=false)=>run({op:'watch',text,action,transient},signal)};
}
