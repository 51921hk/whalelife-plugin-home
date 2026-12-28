/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {avatarUrl} from './model-rules.mjs';

// The orbit camera stays the same distance from the house. Its short-edge
// world span measures apparent size in portrait and landscape alike. At eye
// level use the distance at a 70 degree vertical field of view instead.
export function eyeRange(distance,fov){
 return distance*Math.tan(fov*Math.PI/360)/Math.tan(70*Math.PI/360);
}
export function precisionBand(span,eye,last){
 const close=eye?2.65:10.8,far=eye?7:22;
 // Keep the existing band when a step, sway or pinch straddles the boundary.
 if(span<=close*(last==='near'?1.12:last==='middle'?.94:1))return 'near';
 if(span>=far*(last==='far'?.88:last==='middle'?1.06:1))return 'far';
 return 'middle';
}

export function precisionUrls(row){
 const urls=[avatarUrl(row,0)];
 for(let i=1;i<=3;i++)urls.push(/^[a-f0-9]{64}$/.test(row.lods?.[i]?.hash)?avatarUrl(row,i):null);
 return urls;
}
export function bestLevel(band,duo,urls,failed){
 // Never choose a more distant tier to fill a gap in a closer view.
 for(let i=band==='near'?0:band==='far'?3:duo?2:1;i>0;i--){
  if(urls[i]&&!failed?.has(urls[i]))return i;
 }
 return 0;
}

export function switchDelay(from,to){
 // Return to full detail immediately. Give transient wider views time to settle.
 return to===0?0:to<from?150:600;
}

// A shared character still has two independent skeletons and wardrobes.
// Share only overlapping reads of the same immutable URL. Neither actor
// keeps the file bytes alive after decoding, or cancels the other's read.
export function sharedLodReads(read){
 const jobs=new Map();
 return async (url,signal)=>{
  signal.throwIfAborted();
  let task=jobs.get(url);
  if(!task){
   const controller=new AbortController();
   task={controller,readers:0,promise:read(url,controller.signal)};
   jobs.set(url,task);
  }
  task.readers++;
  const leave=()=>{
   if(--task.readers)return;
   jobs.delete(url);
   if(signal.aborted)task.controller.abort();
  };
  signal.addEventListener('abort',leave,{once:true});
  try{
   const bytes=await task.promise;
   signal.throwIfAborted();
   return bytes;
  }finally{
   signal.removeEventListener('abort',leave);
   if(!signal.aborted)leave();
  }
 };
}
