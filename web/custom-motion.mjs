/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {Quaternion,Vector3,MathUtils} from './vendor/three.mjs';
import {motionTarget,motionJoint} from './motion-file.mjs';

const channel='whalelife-home-motions-v1',cache=new Map();
let bus;
function invalidate(){
 for(const entry of cache.values())entry.controller?.abort();
 cache.clear();
}
function listen(){
 if(!bus&&typeof window!=='undefined'&&typeof document!=='undefined'&&typeof BroadcastChannel==='function'){
  try{bus=new BroadcastChannel(channel);bus.onmessage=invalidate}catch{} // Storage partition may forbid a channel.
 }
}
if(typeof window!=='undefined'&&typeof document!=='undefined'){
 window.addEventListener('home:suspend',()=>{bus?.close();bus=null;invalidate()});
 window.addEventListener('home:resume',invalidate);
 // Also cover other browser profiles and clients of the registration API.
 let revision;
 document.addEventListener('home:environment',e=>{
  const next=e.detail.motionRevision;
  if(Number.isSafeInteger(next)){
   if(revision!==undefined&&next!==revision)invalidate();
   revision=next;
  }
 });
}
export function notifyMotions(){
 invalidate();
 if(typeof window!=='undefined'&&typeof BroadcastChannel==='function'){
  try{const out=new BroadcastChannel(channel);out.postMessage('change');out.close()}catch{}
 }
}

// Reject corrupted or incompatible local entries before changing any joint.
export function validateMotionRig(clip,bones){
 if(!Number.isFinite(clip?.duration)||clip.duration<.099999||clip.duration>180||!Array.isArray(clip.tracks)||!clip.tracks.length||clip.tracks.length>11)
  throw Error('动作片段无效，请重新导入。');
 const missing=[],seen=new Set();
 for(const {joint,times,rotations} of clip.tracks){
  if(!joint||motionJoint(joint)!==joint||seen.has(joint)||!Array.isArray(times)||!Array.isArray(rotations)||!times.length||times.length>12000||
   rotations.length!==times.length*4||!times.every((v,i)=>Number.isFinite(v)&&v>=0&&v<=clip.duration&&(!i||v>times[i-1]))||!rotations.every(Number.isFinite))
   throw Error('动作轨道不完整，请重新导入。');
  for(let i=0;i<rotations.length;i+=4)if(Math.abs(Math.hypot(rotations[i],rotations[i+1],rotations[i+2],rotations[i+3])-1)>.001)
   throw Error('动作包含无效的骨骼旋转，请重新导入。');
  seen.add(joint);
  const name=motionTarget(joint);
  if(!bones?.get(name)?.quaternion)missing.push(name);
 }
 if(missing.length)throw Error('当前住户缺少动作所需骨骼：'+[...new Set(missing)].join('、')+'。');
 return true;
}

// The classic rig's A pose is kept intact. Invert the source normalization
// around each segment when the target was not processed by prepareRig.
export function classicMotionRig(root){
 const bones=new Map(),bind=new Map(),down=new Vector3(0,-1,0);
 root.updateWorldMatrix(true,true);
 root.traverse(node=>{
  if(!node.isBone)return;
  const key=motionJoint(node.name);
  if(!key||bones.has(key)&&node.name!==key)return;
  bones.set(key,node);
 });
 const frames=new Map();
 for(const [key,bone] of bones){
  const child=bones.get(key.replace(/(Left|Right)(Arm|ForeArm)$/,(_,side,n)=>side+(n==='Arm'?'ForeArm':'Hand')));
  if(!child||child===bone)continue;
  const axis=child.getWorldPosition(new Vector3()).sub(bone.getWorldPosition(new Vector3())).normalize();
  frames.set(bone,new Quaternion().setFromUnitVectors(axis,down));
 }
 for(const [key,bone] of bones){
  const before=bone.parent.getWorldQuaternion(new Quaternion()).invert();
  if(frames.has(bone.parent))before.multiply(frames.get(bone.parent).clone().invert());
  const after=bone.getWorldQuaternion(new Quaternion());
  const correct=key.endsWith('Hand')?frames.get(bone.parent):frames.get(bone);
  if(correct)after.premultiply(correct);
  bind.set(key,{before,after});
 }
 return {bones,bind};
}

export function bindMotion(clip,rig){
 validateMotionRig(clip,rig.bones);
 const prepared=new Map(),q=new Quaternion(),next=new Quaternion();
 for(const track of clip.tracks){
  const name=motionTarget(track.joint);
  if(!prepared.has(name))prepared.set(name,{bone:rig.bones.get(name),tracks:[],bind:rig.bind?.get(name)});
  prepared.get(name).tracks.push(track);
 }
 const entries=[...prepared.values()],target=new Quaternion();
 function sample(track,t){
  const {times,rotations,step}=track;
  let lo=0,hi=times.length;
  while(lo+1<hi){
   const mid=(lo+hi)>>1;
   if(times[mid]<=t)lo=mid;else hi=mid;
  }
  q.fromArray(rotations,4*lo);
  if(!step&&hi<times.length&&t>times[lo])q.slerp(next.fromArray(rotations,4*hi),(t-times[lo])/(times[hi]-times[lo]));
  return q;
 }
 return (age,loop=true,preview=false)=>{
  const length=clip.duration;
  if(!Number.isFinite(age)||age<0||!loop&&!preview&&age>=length)return false;
  const t=loop?age%length:Math.min(age,length);
  const edge=Math.min(length*.2,.22);
  let blend=preview?1:MathUtils.smoothstep(age,0,edge);
  if(!loop&&!preview)blend*=MathUtils.smoothstep(length-age,0,edge);
  // Dissolve the seam of clips that were not authored as perfect loops.
  const wrap=loop&&t>length-edge?MathUtils.smoothstep(t,length-edge,length):0;
  for(const {bone,tracks,bind} of entries){
   target.identity();
   for(const track of tracks){
    sample(track,t);
    if(wrap)q.slerp(next.fromArray(track.rotations),wrap);
    target.multiply(q);
   }
   if(bind)target.premultiply(bind.before).multiply(bind.after);
   bone.quaternion.slerp(target,blend);
  }
  return true;
 };
}

function request(id,redraw){
 const existing=cache.get(id);
 if(existing&&(!existing.retry||existing.retry>performance.now()))return existing;
 listen();
 const controller=new AbortController(),entry={controller};
 if(cache.size>=8)cache.delete(cache.keys().next().value);
 cache.set(id,entry);
 fetch('./motions?id='+encodeURIComponent(id),{cache:'no-store',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(12000)])})
  .then(r=>r.ok?r.json():Promise.reject()).then(d=>{
   if(d?.item?.id===id&&d.clip)entry.data=d;
  }).catch(()=>{entry.retry=performance.now()+15000}).finally(()=>{
   entry.controller=null;if(cache.get(id)===entry)redraw();
  });
 return entry;
}

// One independent clock per actor. A brief manual interruption cannot make
// a one-shot restart every frame. The normal pose still owns feet and limits.
export function motionPlayer(rig,stage,redraw){
 let prior,play,clock;
 function reset(keepClock=false){
  if(!keepClock)clock=null;
  if(prior){delete stage.dataset.customMotion;prior=null;play=null}
  return false;
 }
 return (p,time)=>{
  if(!p?.motionId||p.leaving||p.handset||!(p.motion==='idle'||p.motion==='sit'&&(p.transfer??1)>=1))return reset();
  const token=p.activityToken||p.motionId;
  if(clock&&(p.motionId!==clock.id||token!==clock.token))reset();
  const entry=request(p.motionId,redraw);
  // Any library edit invalidates the shared cache. Drop the old binding
  // while reloading but keep elapsed time for this actor's current activity.
  if(!entry.data)return reset(true);
  const {item,clip}=entry.data;
  if((item.category==='leisure')!==(p.motion==='sit'))return reset();
  if(entry!==prior){
   prior=entry;
   if(!clock||clock.loop!==item.loop||clock.category!==item.category){
    clock={id:item.id,token,loop:item.loop,category:item.category,start:time};
   }
   try{play=bindMotion(clip,rig)}
   catch{play=null}
  }
  const active=!!play?.((time-clock.start)/1000,item.loop);
  if(active){if(stage.dataset.customMotion!==item.id)stage.dataset.customMotion=item.id}
  else if(stage.dataset.customMotion)delete stage.dataset.customMotion;
  return active;
 };
}
