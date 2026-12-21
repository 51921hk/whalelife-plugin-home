/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {stockChannels,combineOpaque} from './display-glb.mjs';
import {inspectGlb} from './glb-format.mjs';

// Keep the planes on their shared transfer buffer. The original index and
// SHA-256 still describe the entire unpacked asset before rearranging it.
export function linearPlanes({model,maps}){
 if(maps.length!==3||maps[1].width!==maps[2].width||maps[1].height!==maps[2].height)return;
 if(!stockChannels(inspectGlb(new Uint8Array(model))))return;
 const packed=combineOpaque(maps[1].data,maps[2].data);
 if(!packed)return;
 const metal=maps[1];
 metal.data=metal.data.subarray(0,packed.length);
 metal.data.set(packed);metal.metal=true;
}
// Mesh followed by lossless delta-coded RGBA planes. Only signed-off HD
// layouts may replace the middle plane with one byte per metalness pixel.
export async function unpack(buffer,[limit,meshLength,planes,digest,,,packed]){
 if(packed!==undefined&&buffer.byteLength!==packed)throw Error('Invalid archive size');
 const size=planes.reduce((n,[w,h,length],index)=>{
  const single=packed>0&&index===1&&planes.length===3&&limit===2048&&length===w*h;
  if(w>limit||h>limit||w<1||h<1||!single&&w*h*4!==length)throw Error('Invalid starter dimensions');
  return n+length;
 },meshLength);
 const sha=await crypto.subtle.digest('SHA-256',buffer);
 if(Array.from(new Uint8Array(sha),v=>v.toString(16).padStart(2,'0')).join('')!==digest)throw Error('Invalid starter checksum');
 const stream=new ReadableStream({start(c){c.enqueue(new Uint8Array(buffer));c.close()}}).pipeThrough(new DecompressionStream('deflate-raw'));
 const reader=stream.getReader(),bytes=new Uint8Array(size);
 let offset=0;
 for(;;){
  const {value,done}=await reader.read();if(done)break;
  bytes.set(value,offset);offset+=value.length;
  // The stream owns each output chunk. Retire it as soon as its bytes
  // enter the final transfer buffer, even if this lane has not run GC.
  if(packed&&value.byteLength===value.buffer.byteLength)value.buffer.transfer?.(0);
 }
 if(offset!==size)throw Error('Invalid starter length');
 const model=bytes.buffer.slice(0,meshLength),maps=[];
 offset=meshLength;
 for(const [width,height,n] of planes){
  if(n===width*height){
   const data=bytes.subarray(offset,offset+n);
   for(let i=1,p=data[0];i<n;i++)data[i]=p=(p+data[i])&255;
   maps.push({width,height,data,metal:true});offset+=n;
   continue;
  }
  const pixels=new Uint32Array(bytes.buffer,offset,width*height);
  for(let i=1,p=pixels[0];i<pixels.length;i++)pixels[i]=p=(p+pixels[i])|0;
  maps.push({width,height,data:bytes.subarray(offset,offset+n)});offset+=n;
 }
 return {model,maps};
}
if(typeof WorkerGlobalScope!=='undefined'&&self instanceof WorkerGlobalScope){
 let chain=Promise.resolve();
 self.onmessage=({data:[hash,spec,id]})=>{
  // Overlap I/O within a bounded lane, but only inflate one asset at a time.
  const hd=spec[6]>0;
  const name=hd?'hd-'+spec[3]:hash;
  const pending=fetch('./starter/'+name+'.bin?v='+spec[3].slice(0,16),{priority:hd?'auto':'low'}).then(r=>r.ok?r.arrayBuffer():null).catch(()=>null);
  chain=chain.then(async()=>{
   try{
    const response=await pending;
    if(!response)throw Error('Starter not installed');
    const result=await unpack(response,spec);
    if(hd)response.transfer?.(0);else linearPlanes(result);
    result.bounds=spec[4];
    self.postMessage({id,result},[result.model,result.maps[0].data.buffer]);
   }catch{self.postMessage({id})}
  });
 };
}
