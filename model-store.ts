/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import type {Context} from 'whalelife';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {existsSync} from 'node:fs';
import {mkdir,writeFile,readFile,rename,unlink} from 'node:fs/promises';
import {randomUUID,createHash} from 'node:crypto';
import {maxModelBytes} from './web/glb-format.mjs';
import {followModel,selections,owner} from './web/closet-rules.mjs';
import {checkResident} from './web/model-rules.mjs';

const valid=(id:string)=>typeof id==='string'&&/^[a-f0-9]{64}$/.test(id);
const sha=(v:Buffer)=>createHash('sha256').update(v).digest('hex');
const folderKey='local-library.json';
const joinKey='household-v1.json';
const defaultProfile={revision:0,path:'',avatar:'',models:[],scale:.87,primaryScale:1,mode:'visit',visit:'away',leaveAt:0,outfit:7,shoe:1,exterior:0};
const text=(s:any,max:number)=>typeof s==='string'?s.replace(/[\u0000-\u001f]/g,' ').trim().slice(0,max):'';
function fields(d:any){
 const name=text(d.name,32),note=text(d.note,140),persona=text(d.persona,96);
 if(!name)throw Error('请填写角色名称。');
 if(persona&&!/^[\p{L}\p{N}._-]+$/u.test(persona))throw Error('人格标识只能含文字、数字、点、下划线和短横线。');
 const portrait=d.portrait||'';
 if(portrait&&!(typeof portrait==='string'&&portrait.length<=18000&&/^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/.test(portrait)))throw Error('请重新选择头像。');
 return {name,note,persona,portrait};
}
function ratio(v:any){
 if(!Number.isFinite(v)||v<.72||v>1.04)throw Error('身高比例范围为 72% 至 104%。');
 return Math.round(v*100)/100;
}
export function assignModel(c:any,id:string,role:string,scale?:number){
 if(!['primary','companion'].includes(role))throw Error('请选择住户。');
 const primary=role==='primary';
 const m=c.models.find((x:any)=>x.id===id);
 if(id!==''&&(!m||m.enabled===false))throw Error('请先启用已导入的模型。');
 const height=ratio(scale??m?.height??(primary?1:.87));
 const prior=c[primary?'avatar':'path'];
 c.useLibrary=true;
 c[primary?'avatar':'path']=id;
 // A shared model may only inherit the other slot once that slot is free.
 followModel(c,!primary,id);
 if(prior&&prior!==id&&prior===c[primary?'path':'avatar'])followModel(c,primary,prior);
 c[primary?'primaryScale':'scale']=height;
}
export function editModel(c:any,cmd:any){
 const m=c.models.find((x:any)=>x.id===cmd.id);
 if(!valid(cmd.id)||!m)throw Error('内置角色受保护，或该模型已移除。');
 if(cmd.op==='edit'){
  Object.assign(m,fields(cmd),{height:ratio(cmd.height)});
  if(m.id===c.avatar)c.primaryScale=m.height;
  if(m.id===c.path)c.scale=m.height;
  return;
 }
 if(cmd.op==='enable'&&m.missing&&cmd.enabled)throw Error('模型副本缺失，请重新导入。');
 if(cmd.op==='enable'&&typeof cmd.enabled==='boolean')m.enabled=cmd.enabled;
 else if(cmd.op==='delete')c.models=c.models.filter((x:any)=>x!==m);
 else throw Error('无效的模型操作。');
 if(cmd.op==='delete'||!m.enabled){
  if(c.path===m.id)assignModel(c,'','companion');
  if(c.avatar===m.id)assignModel(c,'','primary');
 }
}
export function modelStore(ctx:Context){
 // Determine whether this is an upgrade before the scheduler creates its first files.
 const previous=['house.json','household-v1.json','furniture-layout.json','life/agenda-v1.json','residents-v1.json'].some(p=>existsSync(new URL('./data/'+p,import.meta.url)));
 let dir='',intro=false,current:any;
 const init=(async()=>{
  let meta:any=await ctx.config.read(folderKey);
  if(!meta?.id){
   meta={id:randomUUID(),complete:previous};
   await ctx.config.save(folderKey,meta);
  }
  if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(meta.id))throw Error('模型库索引无效。');
  dir=join(homedir(),'WhaleLife','home-models',meta.id);
  intro=!meta.complete;
  // Upgrade older imports by content, never by following a user-supplied file path.
  const old:any=await ctx.config.read(joinKey);
  const c:any={...defaultProfile,...old,models:[]};
  for(const m of old?.models||[]){
   if(!valid(m?.id))continue;
   if(!existsSync(file(m.id))){
    try{
     const bytes=await readFile(new URL('./data/avatars/'+m.id+'.glb',import.meta.url));
     if(sha(bytes)!==m.id)throw Error();
     checkResident(bytes);await put(m.id,bytes);
    }catch{m.enabled=false;m.missing=true}
   }
   c.models.push({enabled:true,...m});
  }
  for(const field of ['avatar','path'])if(c[field]&&!c.models.some((m:any)=>m.id===c[field]&&m.enabled))assignModel(c,'',field==='avatar'?'primary':'companion');
  // Recover a previously stranded single-owner closet in memory on upgrade.
  followModel(c,false,c.avatar);followModel(c,true,c.path);
  current=c;
 })();
 function file(id:string,ext='.glb'){if(!valid(id))throw Error('无效模型标识。');return join(dir,id+ext)}
 async function put(id:string,bytes:Buffer){
  await mkdir(dir,{recursive:true,mode:0o700});
  const dest=file(id);
  if(existsSync(dest)&&sha(await readFile(dest))===id)return;
  const tmp=dest+'.'+randomUUID()+'.tmp';
  try{await writeFile(tmp,bytes,{flag:'wx',mode:0o600});await rename(tmp,dest)}finally{await unlink(tmp).catch(()=>{})}
 }
 async function read(){await init;return structuredClone(current)}
 async function commit(c:any){
  c.revision++;await ctx.config.save(joinKey,c);current=c;
 }
 async function complete(){
  await init;
  if(intro){await ctx.config.save(folderKey,{...await ctx.config.read(folderKey),complete:true});intro=false}
 }
 async function drop(id:string){
  for(const ext of ['.glb','.display'])await unlink(file(id,ext)).catch(e=>{if(e.code!=='ENOENT')throw e});
  // Never delete an original import outside this library.
 }
 async function upload(c:any,bytes:Buffer,info:any){
  if(bytes.length>maxModelBytes)throw Error('文件超过 64 MiB。');
  const stats=checkResident(bytes),id=sha(bytes),meta=fields(info);
  const old=c.models.find((x:any)=>x.id===id);
  if(old&&!old.missing)throw Error('这个模型已在库中，请直接选择或编辑。');
  if(!old&&c.models.length>=64)throw Error('本机模型库已满，请移除不用的模型。');
  const item={...old,id,...meta,enabled:true,missing:false,stats,height:ratio(info.height??(info.role==='companion'?.87:1))};
  if(old)Object.assign(old,item);else c.models.push(item);
  if(info.role)assignModel(c,id,info.role,item.height);
  await put(id,bytes);
  try{await commit(c)}catch(e){if(!old)await drop(id);throw e}
 }
 async function serve(req:any,res:any,signal:AbortSignal){
  await init;
  const params=new URL(req.url,'http://localhost').searchParams,id=params.get('id')||'';
  const m=current.models.find((x:any)=>x.id===id&&x.enabled!==false);
  if(!m||!valid(id)){res.writeHead(404);res.end();return}
  let bytes=await readFile(file(id),{signal});
  if(sha(bytes)!==id)throw Error('本地模型校验失败。');
  if(params.get('render')==='1'&&valid(m.display)){
   const small=await readFile(file(id,'.display'),{signal}).catch(()=>null);
   if(small&&sha(small)===m.display){bytes=small;res.setHeader('X-Home-Fit',m.display)}
  }
  res.writeHead(200,{'Content-Type':'model/gltf-binary','Content-Length':bytes.length,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});res.end(bytes);
 }
 return {read,commit,complete,upload,drop,serve,
  state:async()=>{await init;return {intro,custom:!!(current.useLibrary||current.avatar||current.path)}},
  bank:async()=>{await init;return join(dir,'motion-bank.json')},
  look:(guest=false)=>selections(current,owner(current,guest)),
  selected:(guest=false)=>current?.models.find((m:any)=>m.id===current[guest?'path':'avatar'])};
}
