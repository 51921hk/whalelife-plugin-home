/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {checkpoint} from './home-runtime.mjs';
// Furniture identifiers are SHA-256 hashes. Bundled files also require a
// matching server ETag, even if the plugin version has not changed.
const bucket='whalelife-home-glb-v2',setting='whalelife-home-hd-v1';
const retryKey='whalelife-home-retry-small-v1';
// Only a lost context during startup may request one conservative reload.
// The preference for full-resolution originals is never changed.
export function takeRecovery(storage){
 try{
  if(storage.getItem(retryKey)!=='1')return false;
  storage.removeItem(retryKey);return true;
 }catch{return false}
}
const retry=(()=>{try{return takeRecovery(sessionStorage)}catch{return false}})();
const hd=(()=>{try{return localStorage.getItem(setting)==='1'}catch{return false}})();
// Retain requested quality even after an interrupted startup. Only the
// number of jobs in flight changes on the original-resolution retry.
export const serialOriginal=retry&&hd;
export const recovery=retry&&!hd;
export const original=hd;
export let conserve=retry||(globalThis.navigator?.deviceMemory||8)<=4;
export function checkQueue(response){
 if(response.headers.get('X-Home-Queue')==='limited')conserve=true;
}
export function requestRecovery(storage){
 if(retry)return false;
 try{storage.setItem(retryKey,'1');return true}catch{return false}
}
export function textureSetting(){
 const button=document.getElementById('home-hd');button.checked=hd;
 if(serialOriginal)button.title='本次启动逐项载入原图，贴图和阴影精度不变。';
 if(recovery)button.title='本次启动因显存不足临时使用轻量贴图，原图偏好已保留。';
 button.onchange=()=>{
  try{localStorage.setItem(setting,button.checked?'1':'0');location.reload()}
  catch{button.checked=hd;document.getElementById('message').textContent='浏览器未允许保存画质设置。'}
 };
}
export function validBuffer(b){
 if(b.byteLength<20)return false;
 const h=new DataView(b);
 return h.getUint32(0,true)===0x46546c67&&h.getUint32(4,true)===2&&h.getUint32(8,true)===b.byteLength;
}
let cache;
// Do not let a burst of GLBs clone an entire room into pending Cache API
// writes. Skip the optional write under pressure; the decoded model is valid.
let outstanding=0;
export function writeBuffer(store,key,b,headers){
 const n=b.byteLength;
 if(recovery||outstanding+n>(conserve?16:48)*1024*1024)return;
 outstanding+=n;
 return Promise.resolve().then(()=>store.put(key,new Response(b,{headers})))
  .catch(()=>{}).finally(()=>{outstanding-=n});
}
export const stats={hits:0,misses:0,downsized:0};
function resize(buffer,resident,signal){
 if(!globalThis.Worker||!globalThis.OffscreenCanvas)return buffer;
 let worker;
 try{worker=new Worker('./display-worker.mjs',{type:'module'})}catch{return buffer}
 return new Promise((ok,no)=>{
  function finish(){worker.terminate();signal?.removeEventListener('abort',abort)}
  function abort(){finish();no(signal.reason)}
  signal?.addEventListener('abort',abort,{once:true});
  worker.onmessage=e=>{finish();ok(e.data)};
  worker.onerror=worker.onmessageerror=()=>{finish();no(Error('处理模型贴图失败'))};
  try{worker.postMessage({buffer,resident},[buffer])}catch{finish();ok(buffer)}
 });
}
// Only retry an interrupted GET/body read. An abort, 404 or format
// error is not a reason to resubmit. Never fan out a second wave of retries.
let retryTail=Promise.resolve();
export async function readBuffer(request,signal,conditional){
 async function read(first){
  signal?.throwIfAborted();
  const res=first||await request();if(!res.ok)throw Error('读取模型失败（'+res.status+'）');
  return {res,b:await res.arrayBuffer()};
 }
 try{return await read(conditional)}
 catch(error){
  signal?.throwIfAborted();
  if(!(error instanceof TypeError||error?.name==='NetworkError'))throw error;
  const job=retryTail.then(async()=>{
   await new Promise(done=>setTimeout(done,100));signal?.throwIfAborted();
   return read();
  });
  retryTail=job.then(()=>{},()=>{});return job;
 }
}
const measured={"619aafd68ed833ce3bf238f57eb33eb5b2a8dc2ead0eda48691cba43b126602a":[-0.2835693142727452,1.045221749683219e-08,-0.2980346359837156,0.2835692969627414,0.9810180605131991,0.29803462738772224]};
const waiting=new Map();
export function warmModel(url,resident=true){
 if(waiting.has(url))return;
 const pending=readModel(url,{resident,signal:AbortSignal.timeout(30000)});
 waiting.set(url,pending);
 const forget=()=>{if(waiting.get(url)===pending)waiting.delete(url)};
 pending.then(()=>setTimeout(forget,8000),forget);
}
export function modelBytes(url,options){
 const job=waiting.get(url);
 if(job){if(options?.resident)waiting.delete(url);return job}
 return readModel(url,options);
}
async function readModel(url,{hash='',resident=false,signal}={}){
 const bundled=!hash;
 if(!original&&resident&&bundled)url+=(url.includes('?')?'&':'?')+'render=1';
 const kind=original&&resident?'original':'2048';
 const key=new URL(url,location.href);key.searchParams.set('home-format',kind);
 let store,hit;
 try{
  if(!url.startsWith('./avatar?')&&(!resident||original||hash)){
   cache??=caches.open(bucket);store=await cache;hit=await store.match(key);
  }
 }catch{}
 const tag=hit?.headers.get('X-Source-ETag');
 signal?.throwIfAborted();
 const request=()=>fetch(url,{signal,priority:resident?'high':'auto',cache:'no-store'});
 let res;
 if(hit&&bundled&&tag)try{
  res=await fetch(url,{signal,cache:'no-store',headers:{'If-None-Match':tag}});
 }catch{signal?.throwIfAborted();hit=null}
 if(hit&&(!bundled||res?.status===304)){
  try{
   const b=await hit.arrayBuffer();
   if(validBuffer(b)){stats.hits++;return b}
  }catch{}
  void store.delete(key).catch(()=>{});res=null;
 }
 stats.misses++;
 let b;
 ({res,b}=await readBuffer(request,signal,res));
 signal?.throwIfAborted();
 const fit=res.headers.get('X-Home-Fit');
 if(!original&&resident&&bundled&&Object.hasOwn(measured,fit))b.homePose=measured[fit];
 if(!original&&resident&&!b.homePose){
  const size=b.byteLength;
  try{b=await resize(b,resident,signal)}catch(error){
   signal?.throwIfAborted();
   const fallback=await request();if(!fallback.ok)throw error;b=await fallback.arrayBuffer();
  }
  if(b.byteLength<size)stats.downsized++;
 }
 if(!validBuffer(b))throw Error('GLB 数据不完整');
 const etag=res.headers.get('ETag');
 if(store&&(!bundled||etag)&&b.byteLength<=64*1024*1024){
  const headers={'Content-Type':'model/gltf-binary','X-Source-ETag':etag||hash};
  void writeBuffer(store,key,b,headers);
 }
 await checkpoint();return b;
}
export async function limitTextures(root,resident){
 if(original&&resident)return;
 const sources=new Set(),sized=new Map();
 root.traverse(node=>{if(node.isMesh)for(const mat of [].concat(node.material))
  for(const t of Object.values(mat))if(t?.isTexture&&Math.max(t.image?.width,t.image?.height)>2048)sources.add(t.source)});
 for(const src of sources){
  const image=src.data;if(image.data||!image.width)continue;
  if(!sized.has(image)){
   const scale=2048/Math.max(image.width,image.height),width=Math.max(1,Math.round(image.width*scale)),height=Math.max(1,Math.round(image.height*scale));
   let small;
   try{small=await createImageBitmap(image,{resizeWidth:width,resizeHeight:height,resizeQuality:'high',colorSpaceConversion:'none',premultiplyAlpha:'none'})}
   catch{small=document.createElement('canvas');small.width=width;small.height=height;small.getContext('2d').drawImage(image,0,0,width,height)}
   sized.set(image,small);stats.downsized++;
  }
  src.data=sized.get(image);src.needsUpdate=true;
 }
 for(const image of sized.keys())image.close?.();
}

// Only immutable, fully uploaded mesh textures are eligible. Source and
// backing store may be shared by multiple samplers in one asset. Preserve
// the dimensions for cloning, and free each complete allocation only once.
export function retireUploads(renderer,textures){
 if(renderer.getContext().isContextLost())return false;
 const sources=new Set(),pending=new Set(),buffers=new Set(),images=new Set();
 for(const tex of textures){
  const source=tex.source,image=source?.data;
  if(!image?.width||tex.isVideoTexture||tex.isRenderTargetTexture||
     !renderer.properties.get(tex).__webglTexture){
   pending.add(image);pending.add(image?.data?.buffer);continue;
  }
  if((tex.isDataTexture&&image.data)||typeof image.close==='function')sources.add(source);
 }
 for(const source of sources){
  const image=source.data;
  if(pending.has(image)||image.data&&pending.has(image.data.buffer))continue;
  source.data={width:image.width,height:image.height};
  if(image.data)buffers.add(image.data.buffer);
  images.add(image);
 }
 for(const image of images)image.close?.();
 for(const b of buffers)if(b.byteLength&&b.transfer)b.transfer(0);
 return images.size>0;
}
