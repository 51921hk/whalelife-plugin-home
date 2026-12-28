/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import type {Context} from 'whalelife';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {mkdir,readFile,writeFile,unlink} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {maxMotionBytes,readMotion} from './web/motion-file.mjs';

const key='motion-library.json',route='/plugins/home/motions';
const uuid=(id:any)=>typeof id==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id);
const missing={item:null,clip:null};
function metadata(cmd:any){
 const name=typeof cmd?.name==='string'?cmd.name.trim():'';
 if(!name||name.length>32||/[\u0000-\u001f\u007f]/.test(name))throw Error('动作名称须为 1–32 个字符。');
 if(!['standing','leisure'].includes(cmd.category)||typeof cmd.loop!=='boolean')throw Error('请选择站姿或坐姿，以及循环或单次播放。');
 return {name,category:cmd.category,loop:cmd.loop};
}

// Store only normalized rotations. No mesh, skins, textures, source paths,
// filenames, or non-motion GLB chunks are retained by this library.
export function motionLibrary(ctx:Context,base=join(homedir(),'WhaleLife','home-motions')){
 let catalog:any,queue=Promise.resolve();
 async function load(){
  if(!catalog){
   const raw:any=await ctx.config.read(key);
   const data=raw&&Object.keys(raw).length?raw:null; // WhaleLife returns {} if no index exists yet.
   if(data&&(!uuid(data.id)||!Number.isSafeInteger(data.revision)||!Array.isArray(data.items)||!data.items.every((x:any)=>uuid(x?.id))))throw Error('本机动作库索引无效。');
   catalog=data||{id:randomUUID(),revision:0,items:[]};
  }
  return catalog;
 }
 function run<T>(fn:()=>Promise<T>){
  const task=queue.then(fn);queue=task.then(()=>{},()=>{});return task;
 }
 const view=(c:any)=>structuredClone({revision:c.revision,items:c.items});
 const file=(c:any,id:string)=>join(base,c.id,id+'.json');
 const list=()=>run(async()=>view(await load()));
 const get=(id:string)=>run(async()=>{
  const c=await load(),item=uuid(id)&&c.items.find((x:any)=>x.id===id);
  if(!item)return {...missing};
  try{
   const clip=JSON.parse(await readFile(file(c,id),'utf8'));
   if(clip.duration!==item.duration||clip.tracks?.length!==item.tracks)throw Error();
   return {item:structuredClone(item),clip};
  }catch{return {...missing}}
 });
 function mutate(op:string,cmd:any,bytes?:Uint8Array,signal?:AbortSignal){
  return run(async()=>{
   const c=await load();
   if(cmd?.revision!==c.revision)throw Object.assign(Error('另一窗口已修改动作库，请刷新后重试。'),{current:view(c)});
   signal?.throwIfAborted();
   const next={...c,revision:c.revision+1,items:c.items.slice()};
   let added='',removed='';
   if(op==='import'&&bytes){
    if(c.items.length>=128)throw Error('本机动作库最多保存 128 项。');
    const attrs=metadata(cmd);
    const {clip,tracks,duration}=readMotion(bytes,cmd.clip??0),id=randomUUID();
    next.items.push({id,...attrs,tracks,duration});
    await mkdir(join(base,c.id),{recursive:true,mode:0o700});
    added=file(c,id);
    try{await writeFile(added,JSON.stringify(clip),{mode:0o600,flag:'wx',signal})}
    catch(e:any){if(e?.code!=='EEXIST')await unlink(added).catch(()=>{});throw e}
   }else{
    const i=c.items.findIndex((x:any)=>x.id===cmd.id);
    if(i<0)throw Error('找不到该动作，请刷新后重试。');
    if(op==='edit')next.items[i]={...c.items[i],...metadata({...c.items[i],...cmd})};
    else if(op==='delete'){next.items.splice(i,1);removed=file(c,cmd.id)}
    else throw Error('不支持的动作操作。');
   }
   try{signal?.throwIfAborted();await ctx.config.save(key,next)}
   catch(e){if(added)await unlink(added).catch(()=>{});throw e}
   catalog=next;
   if(removed)await unlink(removed).catch(()=>{});
   return view(next);
  });
 }
 return {list,get,revision:()=>catalog?.revision,register:(bytes:Uint8Array,meta:any,signal?:AbortSignal)=>mutate('import',meta,bytes,signal),
  edit:(cmd:any,signal?:AbortSignal)=>mutate('edit',cmd,undefined,signal),remove:(cmd:any,signal?:AbortSignal)=>mutate('delete',cmd,undefined,signal)};
}

export function installMotions(ctx:Context){
 const library=motionLibrary(ctx);
 function reply(res:any,status:number,value:any){
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});
  res.end(JSON.stringify(value));
 }
 ctx.web.page(route,async(req,res,{signal})=>{
  try{
   const id=new URL(req.url||'/','http://localhost').searchParams.get('id');
   const data=await(id===null?library.list():library.get(id));
   if(!signal.aborted)reply(res,200,data);
  }catch{if(!signal.aborted)reply(res,500,{error:'无法读取本机动作库。'})}
 });
 ctx.web.api(route,async(req,res,{signal})=>{
  try{
   const op=new URL(req.url||'/','http://localhost').searchParams.get('op');
   const importing=op==='import',mime=req.headers['content-type']?.split(';')[0].trim().toLowerCase();
   if(mime!==(importing?'model/gltf-binary':'application/json'))return reply(res,415,{error:'请检查动作文件或请求格式。'});
   const max=importing?maxMotionBytes:8192,chunks=[];let size=0;
   for await(const part of req){size+=part.length;if(size>max)throw Error(importing?'动作文件不能超过 32 MiB。':'编辑内容过长。');chunks.push(part)}
   const bytes=Buffer.concat(chunks);
   let cmd;
   try{cmd=JSON.parse(importing?decodeURIComponent(String(req.headers['x-home-motion']||'')):bytes.toString('utf8'))}
   catch{throw Error('动作信息格式无效。')}
   let data;
   if(importing)data=await library.register(bytes,cmd,signal);
   else if(cmd?.op==='edit')data=await library.edit(cmd,signal);
   else if(cmd?.op==='delete')data=await library.remove(cmd,signal);
   else throw Error('不支持的动作操作。');
   if(!signal.aborted)reply(res,200,data);
  }catch(e:any){
   if(signal.aborted)return;
   if(e?.current)return reply(res,409,{error:e.message,current:e.current});
   reply(res,400,{error:e?.code?'无法写入本机动作库，请检查空间和权限。':e?.message||'动作保存失败。'});
  }
 });
 return library;
}
