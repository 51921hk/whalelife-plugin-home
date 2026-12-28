/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {blank,optionsFor,validate,itemOf,setClock} from '../web/routine-config.mjs';
import {residentLabels,reschedule} from './agenda.mjs';
export function store(dir){
 const file=path.join(dir,'rhythm-v1.json');
 let doc=fs.existsSync(file)?validate(JSON.parse(fs.readFileSync(file,'utf8'))):blank();
 const listeners=[];
 function save(input){
  if(input?.revision!==doc.revision)throw Object.assign(Error('其他窗口已修改日程设置，请重新载入。'),{status:409});
  const next=validate(input);
  next.revision++;
  fs.writeFileSync(file+'.tmp',JSON.stringify(next),'utf8');
  fs.renameSync(file+'.tmp',file);
  const previous=doc;doc=next;
  for(const [id,fn] of listeners){
   const before=optionsFor(previous,id),after=optionsFor(doc,id);
   if(JSON.stringify(before)!==JSON.stringify(after))fn(before,after);
  }
  return doc;
 }
 function route(ctx,guest){
  const url='/plugins/home/life/rhythm';
  const handle=async(req,res)=>{
   const send=(code,value)=>{
    if(res.destroyed)return;
    res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
    res.end(JSON.stringify(value));
   };
   try{
    if(req.method==='POST'){
     if(!/^application\/json(?:;|$)/.test(req.headers['content-type']||''))return send(415,{error:'需要 JSON'});
     let n=0;const parts=[];
     for await(const b of req){if((n+=b.length)>98304)return send(413,{error:'日程设置过大'});parts.push(Buffer.from(b))}
     save(JSON.parse(Buffer.concat(parts).toString('utf8')));
    }else if(req.method!=='GET')return send(405,{error:'不支持的请求'});
    // Editing an expired row uses the host's day, not the phone's time zone.
    send(200,{doc,labels:residentLabels,guest:guest(),clock:new Date().toTimeString().slice(0,5)});
   }catch(e){
    if(e.status===409)return send(req.headers['x-home-conflict']==='snapshot'?200:409,
     {conflict:true,error:e.message,doc,labels:residentLabels,guest:guest()});
    send(e.status||400,{error:e.code?'暂时无法保存日程设置。':e.message})}
  };
  ctx.web.api(url,handle);ctx.web.page(url,handle);
 }
 return {get:id=>optionsFor(doc,id),doc:()=>doc,save,route,listen:(id,fn)=>listeners.push([id,fn])};
}
// Reconcile only open rows. Never regenerate yesterday, completed events or
// personal edits on a preference change. A custom id always denotes a template.
export function reconcile(p,before,after,now=new Date()){
 let edit=false;
 const changed=a=>{
  const row=itemOf(after,a),prev=itemOf(before,a);
  if(a.customId){
   if(!row?.enabled)return 'remove';
   if(row.kind!==a.kind||a.motionId!==row.motionId||prev?.title!==row.title||prev?.note!==row.note||String(row.periods)!==String(prev?.periods)){
    // Earlier saves only knew whether the row was edited. A different title
    // is a per-day override, while moving the time still follows the template.
    if(a.edited&&a.title!==prev?.title)a.ownTitle=true;
    Object.assign(a,{kind:row.kind,motionId:row.motionId,title:a.ownTitle?a.title:row.title,thought:row.note,periods:row.periods});
    return 'replace';
   }
  }else if((row?.enabled===false||a.kind==='tvPick'&&!after.items.tv.enabled)&&!a.edited)return 'remove';
 };
 for(const e of p.events){
  if(!['pending','doing'].includes(e.state))continue;
  const effect=changed(e);
  if(!effect)continue;
  if(e.id===p.active?.event)p.active=null;
  e.state=effect==='remove'?'cancelled':'pending';
  if(e.state==='pending')reschedule(e,now);
  if(p.first===e.id)delete p.first;
  edit=true;
 }
 const a=p.active;
 if(a){
  const manual=a.event&&p.events.find(e=>e.id===a.event)?.edited;
  const effect=manual&&!a.customId?null:changed(a);
  if(effect==='remove')p.active=null;
  else{
   if(effect==='replace'){a.token=randomUUID();a.since=Date.now();delete a.beganAt;delete a.endsAt}
   // An interrupted activity stores only its remaining seconds. Do not
   // give it another full duration when editing weights or unrelated rows.
   const prev=itemOf(before,a),row=itemOf(after,a);
   if(effect==='replace'||!a.duration||before.tempo!==after.tempo||prev?.min!==row?.min||prev?.max!==row?.max)setClock(a,after);
  }
 }
 if(edit){p.events.sort((a,b)=>a.at.localeCompare(b.at));p.editVersion=(p.editVersion||1)+1}
 p.revision++;
}
