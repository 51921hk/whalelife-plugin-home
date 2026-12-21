/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {createHash,randomUUID} from 'node:crypto';
import {join,dirname} from 'node:path';
import {mkdir,writeFile,readFile,unlink} from 'node:fs/promises';
import {maxModelBytes} from './web/glb-format.mjs';
import {closetKey,locker,fitting,inspectCloth,isShoe,owner} from './web/closet-rules.mjs';

const idOk=(id:any)=>typeof id==='string'&&/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/.test(id);
const sha=(bytes:Buffer)=>createHash('sha256').update(bytes).digest('hex');
function label(value:any){
 const s=typeof value==='string'?value.replace(/[\x00-\x1f]/g,' ').trim():'';
 if(!s||s.length>32)throw Error('请填写 1 到 32 个字符的名称。');
 return s;
}
function open(c:any,key:string){
 if(typeof key!=='string'||!/^[ab]:(?:default|[a-f0-9]{64})$/.test(key))throw Error('衣柜标识无效。');
 const id=key.slice(2);
 if(id!=='default'&&!c.models.some((m:any)=>m.id===id&&m.enabled))throw Error('该角色已被停用或移除。');
 // A stale editor must never write a previous model’s item onto its replacement.
 const active=key[0]==='b'?c.path:c.avatar;
 if((active||'default')!==id)throw Error('住户造型已切换，请重新打开对应衣柜。');
 c.closets??={};
 return c.closets[key]??=locker(c,key);
}
// Pin release and companion slot selection share a single revision and write.
export function finishWear(c:any,cmd:any){
 const {item,claim}=cmd,shoe=isShoe(item);
 if(!Number.isInteger(item)||item<0||item>16)throw Error('衣鞋编号无效。');
 if(claim){
  const key=owner(c,claim.guest===true),kind=shoe?'shoe':'outfit';
  if(claim.owner!==key||open(c,key)[kind]!==claim.id)throw Error('穿搭已经改变，请重新选择。');
  editGarment(c,{op:'release',owner:key,id:claim.id});
  if(!claim.guest)return;
 }
 if(!shoe)c.outfit=item;
 else{c.shoe=item;if(item!==1)c.exterior=item}
}
export function editGarment(c:any,d:any){
 const list=open(c,d.owner);
 const item=list.items.find((v:any)=>v.id===d.id);
 if(!item||!idOk(d.id))throw Error('这件衣鞋已不在当前衣柜。');
 const {kind,id}=item;
 switch(d.op){
  case 'pick':
   if(!item.enabled)throw Error('请先启用这件衣鞋。');
   list[kind]=id;break;
  case 'release':
   if(list[kind]===id)list[kind]='';break;
  case 'adjust':
   if(item.kind!==d.kind)throw Error('不能跨分类修改衣鞋。');
   Object.assign(item,fitting(d),{name:label(d.name),version:item.version+1});
   if(d.equip&&item.enabled)list[kind]=id;
   break;
  case 'toggle':
   if(typeof d.enabled!=='boolean')throw Error('请指定启用状态。');
   item.enabled=d.enabled;
   if(!item.enabled&&list[kind]===id)list[kind]='';
   break;
  case 'remove':
   if(list[kind]===id)list[kind]='';
   list.items=list.items.filter((v:any)=>v!==item);
   return id;
  default:throw Error('未知衣柜操作。');
 }
}
export function dropClosets(c:any,modelId:string){
 const removed:string[]=[];
 for(const guest of [false,true]){
  const key=closetKey(modelId,guest);
  if(!c.closets?.[key])continue;
  for(const item of c.closets[key].items)removed.push(item.id);
  delete c.closets[key];
 }
 return removed;
}
export function garmentStore(library:any){
 async function file(id:string){
  if(!idOk(id))throw Error('衣鞋标识无效。');
  return join(dirname(await library.bank()),'wardrobe',id+'.glb');
 }
 async function drop(id:string){
  await unlink(await file(id)).catch(e=>{if(e.code!=='ENOENT')throw e});
 }
 async function upload(c:any,meta:any,b:Buffer){
  if(!b?.length||b.length>maxModelBytes)throw Error('请选择不超过 64 MiB 的 GLB。');
  const list=open(c,meta.owner);
  const name=label(meta.name),fit=fitting(meta),stats=inspectCloth(b,meta.kind,fit.pair);
  if(list.items.length>=96)throw Error('每个衣柜最多保存 96 件自定义衣鞋。');
  const hash=sha(b);
  if(list.items.some((it:any)=>it.hash===hash&&it.kind===meta.kind))throw Error('本衣柜已有该文件，可以直接选择或调整。');
  const id=randomUUID(),dest=await file(id);
  const next={...fit,id,name,hash,stats,version:1,enabled:true};
  list.items.push(next);
  if(meta.equip===true)list[meta.kind]=id;
  await mkdir(dirname(dest),{recursive:true,mode:0o700});
  await writeFile(dest,b,{flag:'wx',mode:0o600});
  try{await library.commit(c)}catch(e){await drop(id);throw e}
 }
 async function serve(req:any,res:any,signal:AbortSignal){
  const id=new URL(req.url,'http://localhost').searchParams.get('id');
  if(!idOk(id))throw Error();
  const c=await library.read();
  const v=(Object.values(c.closets||{}) as any[]).flatMap(s=>s.items).find(o=>o.id===id&&o.enabled);
  if(!v)throw Error();
  const b=await readFile(await file(id!),{signal});
  if(sha(b)!==v.hash)throw Error();
  res.writeHead(200,{'Content-Type':'model/gltf-binary','Cache-Control':'private, no-store','Content-Length':b.length,'X-Content-Type-Options':'nosniff'});
  res.end(b);
 }
 return {upload,serve,drop};
}
