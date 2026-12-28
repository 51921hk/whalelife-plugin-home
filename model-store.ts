/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import type {Context} from 'whalelife';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {existsSync} from 'node:fs';
import {mkdir,writeFile,readFile,rename,unlink,lstat} from 'node:fs/promises';
import {randomUUID,createHash} from 'node:crypto';
import {maxModelBytes} from './web/glb-format.mjs';
import {followModel,selections,owner} from './web/closet-rules.mjs';
import {checkResident,checkResidentLod} from './web/model-rules.mjs';

const valid=(id:string)=>typeof id==='string'&&/^[a-f0-9]{64}$/.test(id);
const sha=(v:Buffer)=>createHash('sha256').update(v).digest('hex');
const lodLevels=[1,2,3];
function lodTarget(c:any,{id,level,op}:any){
 const m=valid(id)&&c.models.find((x:any)=>x.id===id);
 if(!m)throw Error('内置角色受保护，或该模型已移除。');
 if(op!=='lod-remove'&&(m.enabled===false||m.missing))throw Error('请先启用可用的原版模型。');
 if(op!=='lod-auto'&&!lodLevels.includes(level)&&!(op==='lod-select'&&level===0))throw Error('请选择有效的模型精度。');
 return m;
}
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
 // A later explicit choice always wins over a pending automatic fallback.
 for(const model of c.models)if(model.recovery)delete model.recovery[primary?'primaryScale':'scale'];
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
  for(const record of old?.models||[]){
   if(!valid(record?.id))continue;
   const m={enabled:true,...record};
   if(!existsSync(file(m.id))){
    try{
     const bytes=await readFile(new URL('./data/avatars/'+m.id+'.glb',import.meta.url));
     if(sha(bytes)!==m.id)throw Error();
     checkResident(bytes);await put(m.id,bytes);
    }catch{
     // Remember both assignments without moving either resident's wardrobe.
     // A fallback can itself be saved by an unrelated household edit.
     const recovery=m.recovery??={enabled:m.missing||m.enabled!==false};
     if(c.avatar===m.id){recovery.primaryScale=c.primaryScale;c.avatar='';c.primaryScale=1}
     if(c.path===m.id){recovery.scale=c.scale;c.path='';c.scale=.87}
     m.enabled=false;m.missing=true;
    }
   }
   c.models.push(m);
  }
  for(const field of ['avatar','path'])if(c[field]&&!c.models.some((m:any)=>m.id===c[field]&&m.enabled))assignModel(c,'',field==='avatar'?'primary':'companion');
  // Recover a previously stranded single-owner closet in memory on upgrade.
  followModel(c,false,c.avatar);followModel(c,true,c.path);
  current=c;
 })();
 function file(id:string,ext='.glb'){if(!valid(id))throw Error('无效模型标识。');return join(dir,id+ext)}
 // Precision files belong to the original import. Even identical bytes used by
 // another avatar must survive removing a level or deleting that avatar.
 function modelFile(id:string,level:number){
  if(level===0)return file(id);
  if(!lodLevels.includes(level))throw Error('无效的模型精度。');
  return file(id,'.lod'+level+'.glb');
 }
 async function checkedFile(id:string,level:number,hash:string,signal?:AbortSignal){
  if(!valid(hash))throw Error('这个精度档尚未添加。');
  const bytes=await readFile(modelFile(id,level),{signal}).catch(()=>null);
  signal?.throwIfAborted();
  if(!bytes||sha(bytes)!==hash)throw Error(level?'精度档缺失或损坏，请移除后重新添加。':'原版模型缺失或损坏，请重新导入。');
  return bytes;
 }
 async function put(id:string,bytes:Buffer,level=0,hash=id){
  await mkdir(dir,{recursive:true,mode:0o700});
  const dest=modelFile(id,level);
  if(existsSync(dest)&&sha(await readFile(dest))===hash)return false;
  const tmp=dest+'.'+randomUUID()+'.tmp';
  try{await writeFile(tmp,bytes,{flag:'wx',mode:0o600});await rename(tmp,dest)}finally{await unlink(tmp).catch(()=>{})}
  return true;
 }
 async function read(){await init;return structuredClone(current)}
 async function commit(c:any){
  c.revision++;await ctx.config.save(joinKey,c);current=c;
 }
 async function complete(){
  await init;
  if(intro){await ctx.config.save(folderKey,{...await ctx.config.read(folderKey),complete:true});intro=false}
 }
 async function removeFile(path:string){
  await unlink(path).catch(e=>{if(e.code!=='ENOENT')throw e});
 }
 async function drop(id:string){
  // Never delete an original import outside this library.
  for(const level of [0,...lodLevels])await removeFile(modelFile(id,level));
  await removeFile(file(id,'.display'));
 }
 async function addLod(c:any,bytes:Buffer,info:any,signal?:AbortSignal){
  const m=lodTarget(c,info),level=info.level;
  if(m.lods?.[level])throw Error('这个精度档已添加，请先移除原档。');
  const hash=sha(bytes);
  if(hash===m.id||lodLevels.some(i=>m.lods?.[i]?.hash===hash))throw Error('文件与原版或已添加的精度档相同。');
  const original=await checkedFile(m.id,0,m.id,signal);
  const stats=checkResidentLod(original,bytes);
  const created=await put(m.id,bytes,level,hash);
  try{
   signal?.throwIfAborted();
   (m.lods??={})[level]={hash,stats};
   await commit(c);
  }catch(e){
   if(created)await removeFile(modelFile(m.id,level));
   throw e;
  }
 }
 async function requireVariant(m:any,signal:AbortSignal){
  // Check only until the first usable file. A missing slot must not block the others.
  const levels=lodLevels.filter(i=>m.lods?.[i]);
  if(!levels.length)throw Error('请先添加至少一个精度档。');
  for(const i of levels){
   try{await checkedFile(m.id,i,m.lods[i].hash,signal);return}
   catch{signal.throwIfAborted()}
  }
  throw Error('精度档缺失或损坏，请移除后重新添加。');
 }
 async function changeLod(c:any,cmd:any,signal:AbortSignal){
  const m=lodTarget(c,cmd),level=cmd.level;
  if(cmd.op==='lod-auto'){
   // Camera decisions stay local to each viewer. Keep the previous manual choice.
   if(typeof cmd.enabled!=='boolean')throw Error('请选择是否启用自动精度。');
   if(cmd.enabled){
    await requireVariant(m,signal);
    m.lodAuto=true;
   }else delete m.lodAuto;
  }else if(cmd.op==='lod-select'){
   await checkedFile(m.id,level,level?m.lods?.[level]?.hash:m.id,signal);
   m.lod=level;
   delete m.lodAuto;
  }else if(cmd.op==='lod-remove'){
   if(!m.lods?.[level])throw Error('这个精度档尚未添加。');
   delete m.lods[level];
   if(m.lod===level)m.lod=0;
   if(!Object.keys(m.lods).length){delete m.lods;delete m.lodAuto}
  }else throw Error('无效的模型精度操作。');
  signal.throwIfAborted();
  await commit(c);
  if(cmd.op==='lod-remove')await removeFile(modelFile(m.id,level)).catch(()=>{throw Error('精度档已移除，但本机文件清理未完成，请检查目录权限。')});
 }
 async function repair(c:any,m:any,bytes:Buffer,signal?:AbortSignal){
  // Only called for an exact content ID match. Never accept a replacement
  // path, a different avatar, or new metadata from the import form.
  const path=file(m.id);
  const stat=await lstat(path).catch(e=>{if(e.code!=='ENOENT')throw e;return null});
  if(stat&&!stat.isFile())throw Error('原版文件位置异常，请检查模型库。');
  const intact=stat?.size===bytes.length&&sha(await readFile(path,{signal}))===m.id;
  if(intact&&!m.missing)throw Error('这个模型已在库中，请直接选择或编辑。');
  if(m.missing){
   const restore=m.recovery;
   m.enabled=restore?.enabled!==false;
   if(m.enabled&&restore){
    if(!c.avatar&&restore.primaryScale!==undefined){c.avatar=m.id;c.primaryScale=restore.primaryScale}
    if(!c.path&&restore.scale!==undefined){c.path=m.id;c.scale=restore.scale}
   }
   delete m.recovery;m.missing=false;
  }
  signal?.throwIfAborted();
  const backup=stat&&!intact?path+'.'+randomUUID()+'.tmp':null;
  if(backup)await rename(path,backup);
  let written=false;
  try{
   if(!intact)written=await put(m.id,bytes);
   signal?.throwIfAborted();
   await commit(c);
  }catch(e){
   if(backup)await rename(backup,path);
   else if(written)await removeFile(path);
   throw e;
  }
  if(backup)await removeFile(backup).catch(()=>{});
 }
 async function upload(c:any,bytes:Buffer,info:any,signal?:AbortSignal){
  if(bytes.length>maxModelBytes)throw Error('文件超过 64 MiB。');
  if(info?.op==='lod-add')return addLod(c,bytes,info,signal);
  const stats=checkResident(bytes),id=sha(bytes),meta=fields(info);
  const old=c.models.find((x:any)=>x.id===id);
  if(old)return repair(c,old,bytes,signal);
  if(c.models.length>=64)throw Error('本机模型库已满，请移除不用的模型。');
  const item={id,...meta,enabled:true,missing:false,stats,height:ratio(info.height??(info.role==='companion'?.87:1))};
  c.models.push(item);
  if(info.role)assignModel(c,id,info.role,item.height);
  await put(id,bytes);
  try{await commit(c)}catch(e){await drop(id);throw e}
 }
 async function serve(req:any,res:any,signal:AbortSignal){
  await init;
  const params=new URL(req.url,'http://localhost').searchParams,id=params.get('id')||'';
  const m=current.models.find((x:any)=>x.id===id&&x.enabled!==false);
  if(!m||!valid(id)){res.writeHead(404);res.end();return}
  const lod=params.get('lod');
  let bytes:Buffer;
  if(lod!==null){
   const level=Number(lod),hash=m.lods?.[level]?.hash;
   if(!lodLevels.includes(level)||String(level)!==lod||!valid(hash)||hash!==params.get('hash')){
    res.writeHead(404);res.end();return;
   }
   bytes=await checkedFile(id,level,hash,signal);
  }else bytes=await checkedFile(id,0,id,signal);
  if(lod===null&&params.get('render')==='1'&&valid(m.display)){
   const small=await readFile(file(id,'.display'),{signal}).catch(()=>null);
   if(small&&sha(small)===m.display){bytes=small;res.setHeader('X-Home-Fit',m.display)}
  }
  res.writeHead(200,{'Content-Type':'model/gltf-binary','Content-Length':bytes.length,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});res.end(bytes);
 }
 return {read,commit,complete,upload,changeLod,drop,serve,
  state:async()=>{await init;return {intro,custom:!!(current.useLibrary||current.avatar||current.path)}},
  bank:async()=>{await init;return join(dir,'motion-bank.json')},
  look:(guest=false)=>selections(current,owner(current,guest)),
  selected:(guest=false)=>current?.models.find((m:any)=>m.id===current[guest?'path':'avatar'])};
}
