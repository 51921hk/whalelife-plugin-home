/*! Copyright (c) 2026 WhaleLife contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {markArrived,setClock} from '../web/routine-config.mjs';
import {store,reconcile} from './rhythm.mjs';
import fs from 'node:fs';
import path from 'node:path';
import {openDay,drive,editAgenda,publicAgenda,refreshWindow,watchEnded} from './agenda.mjs';

import {activityView} from '../web/routine-items.mjs';
const capabilities=['desk','sofa','sleep','nap','cook','meal','wardrobe','tv','window','tidy','stroll','phoneRead','phoneBili','phoneChat','tvPick','wash','groom','bathroom','shoes','entryMirror','garden','terrace'];
const phases=['dawn','afternoon','dusk','night'];
export function agendaService(dir,role='primary',rhythm=store(dir),id='primary'){
 const file=path.join(dir,'agenda-v1.json');let data,seenHome=0;
 const policy=()=>rhythm.get(id);
 rhythm.listen(id,(before,after)=>{
  const p=structuredClone(current());reconcile(p,before,after);save(p);
 });
 function arrived(token,now=Date.now()){
  const a=current().active;
  if(!a||a.token!==token||a.beganAt||a.kind==='sleep')return;
  const p=structuredClone(data);
  if(markArrived(p.active,token,now)){p.revision++;save(p)}
 }
 function save(next){
  const temp=file+'.tmp';fs.writeFileSync(temp,JSON.stringify(next),'utf8');fs.renameSync(temp,file);data=next;
 }
 function current(){
  if(!data&&fs.existsSync(file)){
   const saved=JSON.parse(fs.readFileSync(file,'utf8'));
   if(saved.version!==1||!Array.isArray(saved.history)||!Array.isArray(saved.events))throw Error('无法读取重要事件存档。');
   data=saved;
  }
  const p=openDay(data,new Date(),Math.random,role,policy());
  if(p.active&&p.active.kind!=='sleep'&&!p.active.duration){setClock(p.active,policy());p.revision++;save(p)}
  else if(p!==data)save(p);
  return p;
 }
 // A manual takeover or absence ends the witnessed stretch. Preserve
 // remaining work, but do not restart its clock until the next real arrival.
 function interrupt(now=Date.now()){
  const a=current().active;
  if(!a?.beganAt||a.kind==='sleep')return;
  const p=structuredClone(data),v=p.active;
  v.duration=Math.max(1,Math.min(v.duration,Math.ceil((v.endsAt-now)/1000)));
  delete v.beganAt;delete v.endsAt;
  p.revision++;save(p);
 }
 let locked=()=>false,pins=()=>null,conditions=()=>({});
 function advance(c,life){
  if(locked())return current();
  const before=current(),p=structuredClone(before);
  const now=Date.now(),a=p.active;
  // Only a witnessed arrival starts the one server clock. Ignore client
  // completion flags, including old tabs with a 42 / 65 second counter.
  const spent=a?.kind==='bathroom'?a.duration:a?.kind==='wash'&&c.arrival?.spent?Math.round(a.duration*.58):0;
  const started=markArrived(a,c.arrival?.token,now-spent*1000);
  if(started)p.revision++;
  const witnessed=!managed||c.arrival?.token===a?.token||c.completed===a?.token;
  const finished=witnessed&&a?.endsAt&&now>=a.endsAt;
  // A timer alone cannot establish that a requested programme ended.
  const needsEnd=a?.kind==='tv'&&(a.video||c.tv?.state==='playing');
  const completed=watchEnded(p,c.tv)||finished&&!needsEnd?a.token:undefined;
  let changed=drive(p,{...c,...conditions(now),pins:pins(),completed},life,new Date(now),Math.random,role,policy())||started;
  if(c.fromHome){
   const known=[...new Set(c.available)].sort();
   if(JSON.stringify(known)!==JSON.stringify(p.homeAvailable)){p.homeAvailable=known;changed=true}
   if(p.active&&c.arrival?.token===p.active.token&&['客厅','主卧','厨房','餐厅','客房','玄关','卫生间','家政间','盥洗室','庭院'].includes(c.arrival.room)&&p.active.where!==c.arrival.room){
    p.active.where=c.arrival.room;p.revision++;changed=true;
   }
  }
  if(changed)save(p);return current();
 }
 function project(s){
  let p=current();
  if(!managed&&s.sleep==='asleep'&&!p.active?.resting){
   const next=structuredClone(p);
   if(drive(next,{available:p.homeAvailable||[],realClock:true},s,new Date(),Math.random,role,policy()))save(next);
   p=current();
  }
  s.schedule=p.events.filter(e=>e.state!=='cancelled'&&e.state!=='expired').map(activityView).map(({id,at,title,state,kind})=>({id,at,title,state,kind}));
  return p;
 }
 let managed=false;
 function tick(life){
  if(managed)return;
  // Standalone hosts without a resident observer still use the same timer.
  if(Date.now()-seenHome<30000)return;
  const p=current(),action=p.active,t=new Date(),hour=t.getHours();
  const c={realClock:true,available:(p.homeAvailable||['window','tidy']).filter(k=>!['tvPick','phoneChat'].includes(k)),phase:hour<5||hour>=20?'night':hour<10?'dawn':hour<17?'afternoon':'dusk'};
  if(action&&!['tv','sleep'].includes(action.kind))c.arrival={token:action.token};
  advance(c,life);
 }
 function pulse(cmd,life){
  const p=current();
  if(cmd.date!==p.date||cmd.revision!==p.revision)return p;
  if(!Array.isArray(cmd.available)||cmd.available.length>32||!phases.includes(cmd.phase))throw Error('房间状态格式有误。');
  const c={fromHome:true,realClock:cmd.preview!==true,arrival:cmd.arrival,phase:cmd.phase,available:cmd.available.filter(k=>capabilities.includes(k)),tv:null};
  if(cmd.tv&&typeof cmd.tv==='object')c.tv={power:cmd.tv.power===true,state:cmd.tv.state,video:String(cmd.tv.video||'').slice(0,20)};
  if(!cmd.engaged)c.available=c.available.filter(k=>k!=='tvPick');
  if(id==='companion')c.available=c.available.filter(k=>k!=='phoneChat');
  if(cmd.engaged!==true){
   // While the player is giving orders, discard no task or elapsed action.
   if(cmd.hold===true){seenHome=Date.now();interrupt();return current()}
   // Native Life follow still observes the home's actual furniture and TV.
  }
  seenHome=Date.now();return advance(c,life);
 }
 function route(ctx,load,url='/plugins/home/life/agenda'){
  const handle=async(req,res,params)=>{
   const reply=(status,body)=>{if(params?.signal?.aborted||res.destroyed)return;res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(body))};
   try{
    if(req.method==='GET')return reply(200,publicAgenda(current()));
    if(req.method!=='POST')return reply(405,{error:'不支持的请求。'});
    if(!String(req.headers['content-type']||'').startsWith('application/json'))return reply(415,{error:'请使用 JSON。'});
    let n=0;const chunks=[];
    for await(const part of req){n+=part.length;if(n>6000)return reply(413,{error:'日程请求过大。'});chunks.push(Buffer.from(part))}
    if(params?.signal?.aborted)return;
    const cmd=JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if(cmd.op==='pulse')return reply(200,publicAgenda(pulse(cmd,load())));
    const p=structuredClone(current());
    if(editAgenda(p,cmd,new Date(),Math.random,role,policy()))save(p);
    return reply(200,publicAgenda(p));
   }catch(e){reply(e.status||400,{error:e.message,...(e.status===409?{agenda:publicAgenda(current())}:{})})}
  };
  ctx.web.page(url,handle);
  ctx.web.api(url,handle);
 }
 function weatherChanged(weather){
  const p=current();
  if(p.active?.kind!=='window')return;
  const changed=structuredClone(p);
  if(refreshWindow(changed,weather,role))save(changed);
 }
 return {policy,weatherChanged,environment(fn){conditions=fn},exclusive(fn){locked=fn},rhythm,arrived,current,project,tick,route,advance,interrupt,manage(readPins){managed=true;if(readPins)pins=readPins}};
}
