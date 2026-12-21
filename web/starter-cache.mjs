/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {hdIndex} from './hd-index.mjs';
import {starterIndex} from './starter-index.mjs';
import {original,recovery,warmModel,checkQueue,conserve} from './model-cache.mjs';
import {awake} from './home-runtime.mjs';

export function matchingStarter(hash,span,hd=original,low=recovery){
 const spec=Object.hasOwn(starterIndex,hash)&&starterIndex[hash];
 return spec&&!hd&&!low&&span>0&&spec[0]===(span<=.65?512:span<1.6?1024:2048)?spec:null;
}

const variants=new Set();
export function hdStarter(hash,available){
 if(!Object.hasOwn(hdIndex,hash)||hash.length!==64)return null;
 if(available.has('+'+hash))return hdIndex['fit-'+hash]||null;
 return available.has(hash)?hdIndex[hash]:null;
}
function choose(hash,span){
 if(original)return hdStarter(hash,variants);
 return matchingStarter(hash,span);
}
// Keep several reads queued off-thread. Bound unclaimed results by bytes,
// so one stalled main-thread upload cannot accumulate a second room in memory.
const jobs=new Map(),lanes=[],queue=[];
let settings,initial,unclaimed=0,cleanup,sequence=0;
const capable=()=>globalThis.Worker&&globalThis.DecompressionStream&&globalThis.crypto?.subtle;
const large=(globalThis.navigator?.hardwareConcurrency||4)>=8&&(globalThis.navigator?.deviceMemory||8)>=8;
export function startupBudget(desktop,low){
 return low?{limit:2,depth:1,budget:48*1024*1024}:
  desktop?{limit:5,depth:3,budget:180*1024*1024}:{limit:2,depth:1,budget:48*1024*1024};
}

export async function firstSettings(){
 const pending=settings;settings=null;
 return (pending&&await pending)||fetch('./settings',{cache:'no-store'});
}
function release(){
 clearTimeout(cleanup);
 for(const lane of lanes){
  lane.worker.terminate();
  for(const job of lane.pending.values()){clearTimeout(job.timer);job.ok(null)}
 }
 for(const job of queue)job.ok(null);
 lanes.length=0;queue.length=0;jobs.clear();unclaimed=0;
}
function createLane(){
 const worker=new Worker(new URL('./starter-worker.mjs',import.meta.url),{type:'module'});
 const lane={worker,pending:new Map()};
 worker.onmessage=({data:{id,result}})=>{
  const job=lane.pending.get(id);
  if(!job)return;
  lane.pending.delete(id);clearTimeout(job.timer);job.ok(result);
  // The last few uploads can be large. Do not wait for the slowest model
  // before freeing the completed workers and their decompressor state.
  if(original&&!queue.length&&!lane.pending.size){
   const i=lanes.indexOf(lane);
   if(i>=0){lanes.splice(i,1);worker.terminate()}
  }
  drain();
 };
 worker.onmessageerror=worker.onerror=e=>{e.preventDefault();release()};
 lanes.push(lane);return lane;
}
function drain(){
 if(!awake())return;
 clearTimeout(cleanup);
 const {limit,depth,budget}=original&&large&&!conserve?
  {limit:5,depth:2,budget:108*1024*1024}:startupBudget(large,conserve);
 while(queue.length){
  const job=queue[0];
  if(!job.claimed&&unclaimed&&unclaimed+job.weight>budget)break;
  let lane=lanes.reduce((a,b)=>!a||a.pending.size>b.pending.size?b:a,null);
  if(!lane||lane.pending.size&&lanes.length<limit){
   try{lane=createLane()}catch{release();return}
  }
  if(lane.pending.size>=depth)break;
  queue.shift();
  if(!job.claimed)unclaimed+=job.weight;
  job.started=true;
  lane.pending.set(job.id,job);
  job.timer=setTimeout(release,15000);
  try{lane.worker.postMessage([job.hash,job.spec,job.id])}catch{release();return}
 }
 if(lanes.every(l=>!l.pending.size)){
  if(!queue.length&&!jobs.size)release();
  else cleanup=setTimeout(release,3500);
 }
}
function enqueue(hash,spec){
 const weight=spec[1]+spec[2].reduce((n,[,,size])=>n+size,0);
 const job={hash,spec,weight,id:++sequence};
 job.result=new Promise(resolve=>job.ok=resolve);
 jobs.set(hash,job);queue.push(job);return job;
}
export function beginRoom(){
 if(initial)return;
 if(!recovery){
  // Open the resident requests before the smaller furniture queue.
  // An absent visitor must not allocate a second rig.
  fetch('./household',{cache:'no-store',signal:AbortSignal.timeout(5000)}).then(r=>r.ok?r.json():null).then(profile=>{
   if(!profile||!awake())return;
   const present=profile.mode==='home'||profile.visit!=='away';
   if(!profile.avatar||present&&!profile.path)warmModel('./models/default.glb');
   if((!original||!conserve)&&present&&document.documentElement.dataset.guestOriginal!=='1')for(const id of [profile.outfit,profile.shoe])
    if(Number.isInteger(id)&&id>=0&&id<=16)warmModel('./wardrobe/'+id+'.glb',false);
  }).catch(()=>{});
 }
 settings=fetch('./settings',{cache:'no-store'}).catch(()=>null);
 initial=fetch(original?'./furniture?original=1':'./furniture?preflight=1',{cache:'no-store'}).then(async response=>{
  checkQueue(response);
  if(!response.ok)return response;
  if(!recovery&&capable()){
   if(original)for(const k of response.headers.get('X-Home-Stock')?.split(',')||[])variants.add(k);
   const {items,assets}=await response.clone().json();
   const index=new Map(assets.map(a=>[a.id,a.model])),sizes=new Map();
   for(const item of items){
    const m=index.get(item.assetId);if(!m||m.builtin)continue;
    const span=item.size*Math.max(1,m.height/m.width,m.depth/m.width);
    sizes.set(m.hash,Math.max(span,sizes.get(m.hash)||0));
   }
   for(const [h,span] of sizes){
    const spec=choose(h,span);if(spec&&!jobs.has(h))enqueue(h,spec);
   }
   // Give the heaviest remaining records a head start while the first
   // furniture instances are being prepared. On-demand work still wins.
   if(!original&&large&&queue.length>16){
    const tail=queue.splice(12).sort((a,b)=>b.weight-a.weight);
    queue.push(...tail);
   }
   drain();
  }
  return response;
 }).catch(()=>null);
}
export async function initialRoom(){
 const pending=initial;initial=null;
 return (pending&&await pending)||fetch('./furniture',{cache:'no-store'});
}
if(typeof window!=='undefined'){
 window.addEventListener('home:resume',drain);
 window.addEventListener('home:suspend',release);
 window.addEventListener('pagehide',release);
}
export async function readStarter(hash,span,signal){
 const spec=choose(hash,span);
 if(!spec||!capable())return;
 const job=jobs.get(hash)||enqueue(hash,spec);
 jobs.delete(hash);job.claimed=true;
 if(job.started)unclaimed-=job.weight;
 else if(queue[0]!==job){queue.splice(queue.indexOf(job),1);queue.unshift(job)}
 drain();
 const value=await job.result;
 signal.throwIfAborted();
 return value;
}
