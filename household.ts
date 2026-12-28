/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import type {Context} from 'whalelife';
import {fileURLToPath} from 'node:url';
import {mkdirSync} from 'node:fs';
import {maxModelBytes} from './web/glb-format.mjs';
import {modelStore,assignModel,editModel} from './model-store.ts';
import {garmentStore,editGarment,dropClosets,finishWear} from './closet-store.ts';
import {activityView} from './web/routine-items.mjs';
import {agendaService} from './life/agenda-service.mjs';

const root='/plugins/home/';
import {companionClock} from './life/body-clock.mjs';
export function household(ctx:Context,rhythm?:any,library=modelStore(ctx)){
 const dir=fileURLToPath(new URL('./data/life/roommate/',import.meta.url));
 mkdirSync(dir,{recursive:true});
 // A separate ledger. Only the scene or the shared background clock can advance it.
 const plan=agendaService(dir,'companion',rhythm,'companion');
 const vitals=companionClock(dir,plan);
 plan.route(ctx,vitals,root+'guest-agenda');
 const finishVisit=registerHouseholdRoutes(ctx,library);
 return Object.assign(()=>activityView(plan.current().active),{plan,read:library.read,vitals,finishVisit,selected:library.selected,look:library.look});
}
// Every household mutation, including background visit completion, uses this queue.
export function registerHouseholdRoutes(ctx:Context,library:ReturnType<typeof modelStore>){
 let queue=Promise.resolve();
 const read=library.read;
 const json=(res,status,value)=>{res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});res.end(JSON.stringify(value))};
 const clothing=garmentStore(library);
 ctx.web.page(root+'garment',async(req,res,{signal})=>{
  try{await clothing.serve(req,res,signal)}catch{if(!signal.aborted&&!res.headersSent)json(res,404,{error:'本机衣鞋不可用，请重新导入。'})}
 });
 ctx.web.page(root+'household',async(_,res)=>json(res,200,await read()));
 ctx.web.page(root+'avatar',async(req,res,{signal})=>{
  try{await library.serve(req,res,signal)}catch{if(!signal.aborted&&!res.headersSent)json(res,404,{error:'模型损坏或文件已移走，请重新导入。'})}
 });
 for(const route of ['avatar','garment'])ctx.web.api(root+route,async(req,res,{signal})=>{
  try{
   if(req.headers['content-type']!=='model/gltf-binary')throw Error('请选择 GLB 文件。');
   const params=new URL(req.url||'/','http://localhost').searchParams;
   const n=Number(params.get('meta')||0);
   if(!Number.isSafeInteger(n)||n<0||n>24000)throw Error('角色信息过大。');
   const chunks=[];let size=0;
   for await(const part of req){size+=part.length;if(size>maxModelBytes+n)throw Error('角色文件超过 64 MiB。');chunks.push(part)}
   const blob=Buffer.concat(chunks),bytes=blob.subarray(n);
   const save=queue.then(async()=>{
    const c=await read();
    if(params.has('revision')&&Number(params.get('revision'))!==c.revision)return json(res,409,{error:'另一窗口已更新模型库，请重试。',current:c});
    const info=n?JSON.parse(blob.toString('utf8',0,n)):{name:params.get('name'),note:params.get('note'),role:params.get('role'),persona:params.get('persona'),
     height:params.has('height')?Number(params.get('height')):undefined};
    signal.throwIfAborted();
    if(route==='garment'){
     if(!n||!params.has('revision'))throw Error('请先检查版型并试穿。');
     await clothing.upload(c,info,bytes);
    }else{
     if(info?.op==='lod-add'&&params.get('revision')!==String(c.revision))throw Error('请刷新模型库后重新添加精度档。');
     await library.upload(c,bytes,info,signal);
    }
    json(res,200,c);
   });
   queue=save.catch(()=>{});await save;
  }catch(e:any){if(!signal.aborted)json(res,400,{error:e?.code?'本机模型目录无法写入，请检查空间与权限。':e?.message||'无法导入模型。'})}
 });
 ctx.web.api(root+'household',async(req,res,{signal})=>{
  if(!req.headers['content-type']?.startsWith('application/json'))return json(res,415,{error:'请使用 JSON。'});
  let body='',cmd;
  try{for await(const part of req){body+=Buffer.from(part).toString('binary');if(body.length>28000)throw Error()}cmd=JSON.parse(Buffer.from(body,'binary').toString())}
  catch{return json(res,400,{error:'设置格式无效。'})}
  const work=queue.then(async()=>{
   const c=await read();
   if(c.revision!==cmd?.revision)return json(res,409,{error:'另一窗口已修改住户设置，请刷新后重试。',current:c});
   const removed:string[]=[];
   if(cmd.op==='garment'){
    const id=editGarment(c,cmd.change);if(id)removed.push(id);
   }else if(cmd.op==='begin'){
    if(cmd.useDefault&&c.avatar)assignModel(c,'','primary');
    if(cmd.useDefault)await library.commit(c);
    await library.complete();return json(res,200,c);
   }else if(cmd.op==='model'){
    assignModel(c,cmd.path,cmd.primary===true?'primary':'companion',cmd.scale);
   }else if(['lod-select','lod-remove','lod-auto'].includes(cmd.op)){
    await library.changeLod(c,cmd,signal);
    return json(res,200,c);
   }else if(['delete','enable','edit'].includes(cmd.op)){
    editModel(c,cmd);
    if(cmd.op==='delete')removed.push(...dropClosets(c,cmd.id));
   }else if(cmd.op==='mode'&&['home','visit'].includes(cmd.mode)){
    c.mode=cmd.mode;c.visit='away';c.leaveAt=0;
   }else if(cmd.op==='visit'&&c.mode==='visit'&&['arriving','inside','leaving','away'].includes(cmd.visit)){
    const allowed={away:'arriving',arriving:'inside',inside:'leaving',leaving:'away'};
    if(cmd.visit!==allowed[c.visit]&&!(c.visit==='arriving'&&cmd.visit==='leaving'))throw Error('当前做客状态已变化。');
    if(cmd.visit==='arriving')c.leaveAt=[30,60,120].includes(cmd.minutes)?Date.now()+cmd.minutes*60000:0;
    if(cmd.visit==='away')c.leaveAt=0;
    c.visit=cmd.visit;
   }else if(cmd.op==='wear'&&Number.isInteger(cmd.item)&&cmd.item>=0&&cmd.item<=16){
    finishWear(c,cmd);
   }else throw Error('无效的住户设置。');
   signal.throwIfAborted();await library.commit(c);
   for(const id of removed)await clothing.drop(id);
   if(cmd.op==='delete')await library.drop(cmd.id).catch(()=>{throw Error('已移出列表，但本机文件清理未完成，请检查目录权限。')});
   json(res,200,c);
  });
  queue=work.catch(()=>{});
  try{await work}catch(error){if(!signal.aborted)json(res,400,{error:error instanceof Error?error.message:'保存失败。'})}
 });
 // The unattended clock and the browser use the same write queue. A late
 // doorway completion must never overwrite a newer visit or wardrobe edit.
 function finishVisit(revision:number,from:string,to:string){
  const work=queue.then(async()=>{
   const c=await read();
   if(c.revision!==revision||c.mode!=='visit'||c.visit!==from)return c;
   if(!((from==='arriving'&&to==='inside')||(['inside','arriving'].includes(from)&&to==='leaving')||
    (from==='leaving'&&to==='away')))return c;
   ctx.signal.throwIfAborted();
   c.visit=to;
   if(to==='away')c.leaveAt=0;
   await library.commit(c);return c;
  });
  queue=work.then(()=>{},()=>{});return work;
 }
 return finishVisit;
}
