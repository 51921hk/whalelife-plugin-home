/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import type {Context} from "whalelife";
import type {ServerResponse} from "node:http";
import {mkdir,open,readdir,readFile,writeFile,rename,rm,stat} from "node:fs/promises";
import {createReadStream} from "node:fs";
import {hdIndex} from './web/hd-index.mjs';
import {freemem} from 'node:os';
import {pipeline} from "node:stream/promises";
import {gltfTriangles} from "./web/model-weight.mjs";
import {inspectGlb,maxModelBytes} from "./web/glb-format.mjs";
import {displaySource,packDisplay} from "./web/display-glb.mjs";
import {createHash,randomUUID} from "node:crypto";
import {fitItem,sides,maxItemSize,degrees,tiltDegrees} from "./web/layout.mjs";

import {changeRoom,roomOf,type Room,type Changed} from "./room.ts";
import {insertionPoint,obstruction,validSupport} from "./web/collision.mjs";
import {isTelevision,videoSource} from "./web/device.mjs";

type View={hash:string,aspect:number};
// Keep the bundled library immutable. User edits still go through the host.
const stockDir=new URL("./library/furniture/",import.meta.url);
const stockLayout=JSON.parse(await readFile(new URL("./library/layout.json",import.meta.url),"utf8"));
const modelDir=new URL("./data/furniture-models/",import.meta.url);
const displayDir=new URL("./data/furniture-display-v1/",import.meta.url);
const existing=(path:URL)=>stat(path).catch((error:NodeJS.ErrnoException)=>{if(error.code!=="ENOENT")throw error;return null});
async function openModel(path:URL){
 const file=await open(path,"r");
 try{
  const info=await file.stat();
  if(!info.isFile()||!info.size)throw Error("模型文件不可读。");
  return {file,size:info.size};
 }catch(error){await file.close();throw error}
}
type Asset={model?:{hash:string,width:number,height:number,depth:number,triangles?:number},id:string,name:string,category:string,views:{front:View}&Partial<Record<string,View>>};
type Item={id:string,assetId:string,x:number,z:number,y?:number,size:number,rotation?:number,pitch?:number,roll?:number,locked?:boolean,supportId?:string,device?:"tv"|"none",video?:string};
type Layout={roomOps?:string[],room?:Room,version:number,revision:number,categories:{id:string,name:string}[],assets:Asset[],items:Item[]};
type Input=Record<string,unknown>;
class Invalid extends Error {}
function requireValue(value:unknown,reason:string):asserts value{if(!value)throw new Invalid(reason)}
function title(value:unknown){
 requireValue(typeof value==="string"&&value.trim().length>0&&value.trim().length<=60,"名称请填写 1 至 60 个字符。");
 return value.trim();
}
function newId(value:unknown,rows:{id:string}[]){
 requireValue(typeof value==="string"&&/^[a-z0-9-]{8,64}$/i.test(value)&&!rows.some(r=>r.id===value),"记录编号无效或已存在。");return value;
}
function record(value:unknown):value is Input{return !!value&&typeof value==="object"&&!Array.isArray(value)}
function number(value:unknown){requireValue(typeof value==="number"&&Number.isFinite(value),"位置和尺寸须为有效数字。");return value}
function reply(res:ServerResponse,status:number,data:unknown){res.writeHead(status,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});res.end(JSON.stringify(data))}

// The derivative filename identifies its parent, not its own contents.
// Check its digest with bounded reads. Any unknown derivative keeps the
// original display route and the user's own pixels.
async function stockVariants(room:Layout,placed:Set<string>,ready:Set<string>){
 const selected=new Set<string>();
 for(const a of room.assets){
  const h=a.model?.hash;
  if(h&&placed.has(a.id)&&Object.hasOwn(hdIndex,h))selected.add(h);
  if(selected.size>=128)break;
 }
 const variants:string[]=[],pending:string[]=[];
 for(const h of selected){
  if(!ready.has(h+".glb"))variants.push(h);
  else if(Object.hasOwn(hdIndex,"fit-"+h))pending.push(h);
 }
 async function check(){
  while(pending.length){
   const h=pending.pop()!,spec=hdIndex["fit-"+h],file=new URL(h+".glb",displayDir);
   try{
    if(!spec[7]||(await existing(file))?.size!==spec[5])continue;
    const hash=createHash("sha256");
    for await(const part of createReadStream(file,{highWaterMark:256*1024}))hash.update(part);
    if(hash.digest("hex")===spec[7])variants.push("+"+h);
   }catch{/* A file replaced during startup is a cache miss. */}
  }
 }
 await Promise.all(Array.from({length:Math.min(3,pending.length)},check));
 return variants.join(",");
}
export function furnitureRoutes(ctx:Context,changed:Changed){
 const base="/plugins/home/", file="furniture-layout.json";
 async function read():Promise<Layout>{
  const current=await ctx.config.read<Layout>(file);
  if(!current||!Object.keys(current).length)return structuredClone(stockLayout) as Layout;
  if(current.version!==1||!Number.isSafeInteger(current.revision)||!Array.isArray(current.items)||!Array.isArray(current.assets)||!Array.isArray(current.categories))throw Error("无法读取家具存档。");
  return current;
 }
 ctx.web.page(base+"furniture",async(req,res)=>{
  const room=await read();
  // A loopback browser and this server usually share RAM. Only expose
  // a coarse queue hint, never memory measurements or machine identifiers.
  if(req.url?.endsWith("?original=1")||req.url?.endsWith("?preflight=1")){
   if(freemem()<4*1024**3)res.setHeader("X-Home-Queue","limited");
  }
  if(req.url?.endsWith("?original=1")){
   // A scheduling hint for this response only. No changes to the saved layout.
   const ready=new Set(await readdir(displayDir).catch(()=>[]));
   const placed=new Set(room.items.map(i=>i.assetId));
   const raw=room.assets.filter(a=>placed.has(a.id)&&a.model&&/^[a-f0-9]{64}$/.test(a.model.hash)&&
    !ready.has(a.model.hash+".glb")).map(a=>a.model!.hash.slice(0,16));
   if(raw.length)res.setHeader("X-Home-Raw",raw.slice(0,240).join(","));
   res.setHeader("X-Home-Stock",await stockVariants(room,placed,ready));
  }
  reply(res,200,room);
 });
 ctx.web.page(base+"furniture-image",async(req,res)=>{
  const hash=new URL(req.url||"/","http://localhost").searchParams.get("id")||"";
  if(!/^[a-f0-9]{64}$/.test(hash))return reply(res,400,{error:"图片编号无效。"});
  const data=await ctx.config.read<{webp?:string}>("furniture-images/"+hash+".json");
  if(!data?.webp){
   const preview=await readFile(new URL("./library/previews/"+hash+".webp",import.meta.url)).catch(()=>null);
   if(preview){res.writeHead(200,{"Content-Type":"image/webp","Cache-Control":"private, max-age=31536000, immutable","X-Content-Type-Options":"nosniff"});res.end(preview);return}
  }
  if(!data?.webp)return reply(res,404,{error:"找不到图片。"});
  res.writeHead(200,{"Content-Type":"image/webp","Cache-Control":"private, max-age=31536000, immutable","X-Content-Type-Options":"nosniff"});
  res.end(Buffer.from(data.webp,"base64"));
 });
 ctx.web.page(base+"furniture-model",async(req,res,{signal})=>{
  const params=new URL(req.url||"/","http://localhost").searchParams,hash=params.get("id")||"";
  if(!/^[a-f0-9]{64}$/.test(hash))return reply(res,400,{error:"模型编号无效。"});
  const display=params.get("display")==="1",derived=new URL(hash+".glb",displayDir);
  const cached=display?await openModel(derived).catch(()=>null):null;
  try{
   const model=cached??await openModel(new URL(hash+".glb",modelDir)).catch(()=>openModel(new URL(hash+".glb",stockDir)));
   try{
    if(display)res.setHeader("X-Home-Display",cached?"cached":"source");
    res.writeHead(200,{"Content-Type":"model/gltf-binary","Content-Length":model.size,"Cache-Control":display&&!cached?"no-store":"private, max-age=31536000, immutable","X-Content-Type-Options":"nosniff"});
    await pipeline(model.file.createReadStream({highWaterMark:512*1024}),res,{signal});
   }finally{await model.file.close()}
  }catch(error){
   if(signal.aborted||res.destroyed)return;
   if(res.headersSent){res.destroy();return}
   const missing=(error as NodeJS.ErrnoException).code==="ENOENT";
   reply(res,missing?404:503,{error:missing?"找不到 GLB 模型文件。":"模型文件暂时无法读取。"});
  }
 });
 const writingCache=new Set<string>();
 ctx.web.api(base+"furniture-render-cache",async(req,res,{signal})=>{
  const hash=new URL(req.url||"/","http://localhost").searchParams.get("id")||"";
  const type=String(req.headers["content-type"]||"");
  if(!/^[a-f0-9]{64}$/.test(hash)||!type.startsWith("multipart/form-data;"))return reply(res,400,{error:"无效的贴图缓存。"});
  // Other windows already have a local display buffer and need not publish a second copy.
  const owner=!writingCache.has(hash);
  if(owner)writingCache.add(hash);
  try{
   const dest=new URL(hash+".glb",displayDir),local=new URL(hash+".glb",modelDir);
   const original=await existing(local)?local:new URL(hash+".glb",stockDir);
   const cached=(await existing(dest))?.isFile();
   const chunks:Buffer[]=[];let length=0;
   // Finish the upload before replying so the host can reuse its forwarding connection.
   for await(const part of req){
    length+=part.length;if(length>maxModelBytes)return reply(res,413,{error:"贴图缓存过大。"});
    if(owner&&!cached)chunks.push(Buffer.from(part));
   }
   if(cached)return reply(res,200,{cached:true});
   if(!owner)return reply(res,202,{cached:false,pending:true});
   if(!await existing(original))return reply(res,404,{error:"找不到原始模型。"});
   const source=displaySource(await readFile(original,{signal}));if(!source)return reply(res,400,{error:"模型无需转换。"});
   let model:Uint8Array;
   try{
    const form=await new Response(Buffer.concat(chunks),{headers:{"Content-Type":type}}).formData();
    const images=new Map<number,Uint8Array>();
    for(const [index,job] of source.jobs){
     const blob=form.get(String(index));
     if(!(blob instanceof Blob)||blob.type!==job.mime)throw Error();
     images.set(index,new Uint8Array(await blob.arrayBuffer()));
    }
    model=packDisplay(source,images);
   }catch{return reply(res,400,{error:"显示贴图格式或尺寸无效。"})}
   await mkdir(displayDir,{recursive:true});const tmp=new URL(randomUUID()+".tmp",displayDir);
   try{await writeFile(tmp,model,{flag:"wx",signal});signal.throwIfAborted();await rename(tmp,dest)}
   finally{await rm(tmp,{force:true})}
   reply(res,200,{cached:true});
  }catch{
   // Cache persistence is optional. A locked file or a disconnected client must not remove the room.
   if(!signal.aborted&&!res.destroyed&&!res.headersSent)reply(res,503,{cached:false,error:"显示缓存暂时无法写入，可继续使用当前模型。"});
  }finally{if(owner)writingCache.delete(hash)}
 });
 async function apply(state:Layout,c:Input,signal:AbortSignal,binary?:Buffer){
  const category=state.categories.find(r=>r.id===c.category);
  const asset=state.assets.find(r=>r.id===c.assetId);
  const item=state.items.find(r=>r.id===c.id);
  switch(c.type){
   case "category-add":
   case "category-rename":{
    const name=title(c.name);
    requireValue(!state.categories.some(r=>r.name===name&&(c.type==="category-add"||r.id!==c.category)),"分类名称已存在。");
    if(c.type==="category-add")state.categories.push({id:newId(c.id,state.categories),name});
    else {requireValue(category&&category.id!=="general","请选择自定义分类。");category.name=name}
    break;
   }
   case "category-remove":{
    requireValue(category&&category.id!=="general","请选择自定义分类。");
    state.categories=state.categories.filter(r=>r!==category);
    for(const a of state.assets)if(a.category===category.id)a.category="general";break;
   }
   case "import-model":
   case "import":{
    requireValue(category,"请选择已有分类。");const id=newId(c.id,state.assets),name=title(c.name);
    const isModel=c.type==="import-model";
    let model:Asset["model"];
    if(isModel){
     requireValue(binary&&binary.length<=maxModelBytes&&record(c.dimensions),"缺少 GLB 文件或模型尺寸。");
     let triangles:number;
     try{triangles=gltfTriangles(inspectGlb(binary))}catch(e){throw new Invalid(e instanceof Error?e.message:"GLB 文件无效。")}
     const width=number(c.dimensions.width),height=number(c.dimensions.height),depth=number(c.dimensions.depth);
     requireValue(width>0&&height>=0&&depth>=0&&Number.isFinite(depth/width),"模型尺寸无效。");
     model={hash:createHash("sha256").update(binary).digest("hex"),width,height,depth,triangles};
     requireValue(maxItemSize({model})>=.1,"模型过于细长，无法按当前宽度摆入户型。");
    }
    const allowed=isModel?["front","top"]:sides;
    requireValue(record(c.views)&&record(c.views.front)&&(!isModel||record(c.views.top))&&Object.keys(c.views).every(k=>allowed.includes(k)),"家具预览图无效。");
    const views:Record<string,View>={};
    const images=new Map<string,string>();
    for(const [key,v] of Object.entries(c.views)){
     requireValue(record(v)&&typeof v.webp==="string"&&v.webp.length<=3200000&&/^[A-Za-z0-9+/]+={0,2}$/.test(v.webp),"图片内容无效或过大。");
     const data=Buffer.from(v.webp,"base64"),aspect=number(v.aspect);
     requireValue(data.toString("ascii",0,4)==="RIFF"&&data.toString("ascii",8,12)==="WEBP"&&data.length>=20&&data.readUInt32LE(4)+8===data.length&&aspect>0&&aspect<=1024,"图片格式无效。");
     const hash=createHash("sha256").update(data).digest("hex");images.set(hash,v.webp);views[key]={hash,aspect};
    }
    if(model&&binary){
     signal.throwIfAborted();await mkdir(modelDir,{recursive:true});
     const dest=new URL(model.hash+".glb",modelDir);
     const exists=await stat(dest).catch((error:NodeJS.ErrnoException)=>{if(error.code!=="ENOENT")throw error;return null});
     if(exists?.size!==binary.length){
      const temp=new URL(randomUUID()+".tmp",modelDir);
      try{await writeFile(temp,binary,{flag:"wx",signal});signal.throwIfAborted();await rename(temp,dest)}
      finally{await rm(temp,{force:true})}
     }
    }
    for(const [hash,webp] of images){signal.throwIfAborted();await ctx.config.save("furniture-images/"+hash+".json",{webp})}
    state.assets.push({id,name,category:category.id,...(model?{model}:{}),views:views as Asset["views"]});break;
   }
   case "reclassify":requireValue(asset&&category,"素材或分类已移除。");asset.category=category.id;break;
   case "asset-remove":requireValue(asset,"素材已移除。");requireValue(!state.items.some(i=>i.assetId===asset.id),"请先移除屋内摆放的这件家具。");state.assets=state.assets.filter(a=>a!==asset);break;
   case "place":
   case "transform":{
    const source=c.type==="place"?asset:state.assets.find(a=>a.id===item?.assetId);
    requireValue(source,"找不到这件家具。");
    if(c.type==="transform")requireValue(!item?.locked,"请先解锁这件家具。");
    const rotation=degrees(c.rotation===undefined?(item?.rotation??0):number(c.rotation));
    const pitch=c.pitch===undefined?(item?.pitch??0):tiltDegrees(number(c.pitch));
    const roll=c.roll===undefined?(item?.roll??0):tiltDegrees(number(c.roll));
    requireValue(source.model||(!pitch&&!roll),"立体倾斜需要 GLB 模型。");
    const x=number(c.x),z=number(c.z),size=number(c.size);requireValue(size>=.1&&size<=maxItemSize(source,rotation,pitch,roll),"宽度超过可摆放范围。");
    const id=c.type==="place"?newId(c.id,state.items):item!.id;
    const y=c.y===undefined?(item?.y??0):number(c.y);
    const pose={id,assetId:source.id,x,y,z,size,rotation,pitch,roll};
    let next:Item=fitItem(source,pose);
    if(c.insertId!==undefined){
     requireValue(typeof c.insertId==="string","请选择组合对象。");
     const position=insertionPoint(state,pose,c.insertId);requireValue(position,"不能与自身或下属物件组合。");
     next=fitItem(source,{...pose,...position});requireValue(validSupport(state,next,c.insertId),"组合位置超出可摆放范围。");
     next.supportId=c.insertId;
    }else if(c.surfaceId!==undefined){
     requireValue(typeof c.surfaceId==="string"&&validSupport(state,next,c.surfaceId),"承托家具已移动，请重新选择表面。");
     next.supportId=c.surfaceId;
    }else if(item?.supportId&&validSupport(state,next,item.supportId))next.supportId=item.supportId;
    const blocked=obstruction(state,next,item);
    requireValue(!blocked,"与「"+blocked+"」相碰，请换个位置或调整高度。");
    if(c.type==="place")state.items.push(next);
    else{
     if(!next.supportId)delete item!.supportId;
     Object.assign(item!,next);
     for(const child of state.items)if(child.supportId===id&&!validSupport(state,child,id))delete child.supportId;
    }
    break;
   }
   case "set-device":
    requireValue(item&&(c.device==="tv"||c.device==="none"),"请选择有效的家具互动。");
    item.device=c.device;if(item.device==="none")delete item.video;break;
   case "set-video":{
    requireValue(item&&isTelevision(item,state.assets.find(a=>a.id===item.assetId)),"请先将这件家具设为电视。");
    const source=videoSource(c.video);requireValue(source,"请输入 BV 号、av 号或完整的 B 站视频地址。");
    item.video=source.page;break;
   }
   case "set-lock":
    requireValue(item&&typeof c.locked==="boolean","家具或锁定状态无效。");
    item.locked=c.locked;break;
   case "remove":requireValue(item,"家具已经移除。");requireValue(!item.locked,"请先解锁这件家具。");state.items=state.items.filter(i=>i!==item);for(const child of state.items)if(child.supportId===item.id)delete child.supportId;break;
   default:throw new Invalid("无法识别家具操作。");
  }
 }
 let tail=Promise.resolve();
 ctx.web.page(base+"room-state",async(_,res)=>reply(res,200,{...roomOf(await read()),serverNow:Date.now()}));
 ctx.web.api(base+"room-state",async(req,res,{signal})=>{
  let input:unknown;
  try{
   const chunks:Buffer[]=[];let n=0;
   for await(const part of req){n+=part.length;if(n>32768)return reply(res,413,{error:"房间操作过大。"});chunks.push(Buffer.from(part))}
   input=JSON.parse(Buffer.concat(chunks).toString("utf8"));
  }catch{return reply(res,400,{error:"操作格式无效。"})}
  const commands:unknown[]=Array.isArray(input)?input:[input];
  if(!commands.length||commands.length>48||!commands.every(record))return reply(res,400,{error:"房间操作无效。"});
  const work=tail.then(async()=>{
   signal.throwIfAborted();const state=await read(),prior=roomOf(state).revision,furnitureRev=state.revision;
   const seen=new Set(state.roomOps),aliases=new Map<unknown,string>();let dirty=false;
   // A departing window can resend all pending commands, including the one already in flight.
   for(const command of commands){
    const op=command.op;if(typeof op!=="string"||!/^[a-f0-9]{32}$/.test(op))return reply(res,400,{error:"房间操作编号无效。"});
    if(!seen.has(op)){
     const session=aliases.get(command.session)??command.session;
     try{changeRoom(state,{...command,session})}catch(e){return reply(res,400,{error:e instanceof Error?e.message:"房间操作无效。"})}
     seen.add(op);dirty=true;
    }
    const tv=state.room?.tv;
    if(command.type==="tv-open"&&tv&&tv.id===command.id)aliases.set(command.session,tv.session);
   }
   const room=roomOf(state);
   if(dirty){
    state.roomOps=[...seen].slice(-128);
    signal.throwIfAborted();await ctx.config.save(file,state);
    if(room.revision!==prior)changed("room",room.revision);
    if(state.revision!==furnitureRev)changed("furniture",state.revision);
   }
   reply(res,200,{...room,serverNow:Date.now()});
  });tail=work.catch(()=>{});await work;
 });
 ctx.web.api(base+"furniture",async(req,res,{signal})=>{
  const contentType=String(req.headers["content-type"]||""),format=contentType.split(";")[0].trim().toLowerCase(),multipart=format==="multipart/form-data";
  if(!multipart&&format!=="application/json")return reply(res,415,{error:"请选择图片或 GLB 文件。"});
  const limit=multipart?maxModelBytes+1024*1024:10*1024*1024;
  let bytes=0;const chunks:Buffer[]=[];
  for await(const part of req){const chunk=Buffer.from(part);bytes+=chunk.length;if(bytes>limit)return reply(res,413,{error:multipart?"模型超过 64 MiB。":"这一组图片太大，请缩小后重试。"});chunks.push(chunk)}
  let command:unknown,binary:Buffer|undefined;
  try{
   const body=Buffer.concat(chunks);chunks.length=0;
   if(multipart){
    const form=await new Response(body,{headers:{"Content-Type":contentType}}).formData();
    const model=form.get("model"),metadata=form.get("command");
    if(!(model instanceof Blob)||typeof metadata!=="string"||model.size>maxModelBytes)throw Error();
    command=JSON.parse(metadata);if(!record(command)||command.type!=="import-model")throw Error();
    binary=Buffer.from(await model.arrayBuffer());
   }else command=JSON.parse(body.toString("utf8"));
  }catch{return reply(res,400,{error:"无效的家具文件或操作。"})}
  if(!record(command)||!Number.isSafeInteger(command.revision))return reply(res,400,{error:"缺少存档版本。"});
  if(command.editing!==true)return reply(res,403,{error:"请刷新页面，在侧栏开启编辑后再操作。"});
  const input=command;
  const work=tail.then(async()=>{
   signal.throwIfAborted();const state=await read();
   if(state.revision!==input.revision)return reply(res,409,{error:"另一窗口已保存更改，请在最新布局上重试。"});
   try{await apply(state,input,signal,binary)}catch(e){if(e instanceof Invalid)return reply(res,400,{error:e.message});throw e}
   const room=state.room,tv=room?.tv;let roomChanged=false;
   if(room&&tv){
    const item=state.items.find(i=>i.id===tv.id),asset=state.assets.find(a=>a.id===item?.assetId);
    if(!item||!asset||!isTelevision(item,asset)){room.tv=null;roomChanged=true}
    // A TV browsing from standby intentionally has no live source even if
    // the furniture remembers its last programme.
    else if(input.type==="set-video"&&input.id===tv.id&&tv.video!==item.video){
     tv.video=item.video||"";tv.startedAt=Date.now();roomChanged=true;
    }
    if(roomChanged)room.revision++;
   }
   state.revision++;signal.throwIfAborted();await ctx.config.save(file,state);changed("furniture",state.revision);
   if(roomChanged&&room)changed("room",room.revision);reply(res,200,state);
  });tail=work.catch(()=>{});await work;
 });
 return read;
}
