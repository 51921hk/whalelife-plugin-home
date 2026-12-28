/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {inspectGlb} from './glb-format.mjs';
import {imageSize,packDisplay} from './display-glb.mjs';

// Only extensions whose addresses remain valid when whole views move.
const allowed=new Set([
 'FB_ngon_encoding','KHR_mesh_quantization','KHR_texture_transform','KHR_lights_punctual',
 'EXT_mesh_gpu_instancing','EXT_texture_webp','EXT_texture_avif','EXT_materials_bump',
 ...['clearcoat','ior','sheen','specular','transmission','iridescence','anisotropy','unlit',
     'volume','emissive_strength','pbrSpecularGlossiness','variants'].map(s=>'KHR_materials_'+s)
]);
const valid=n=>Number.isSafeInteger(n)&&n>=0;

// A JPEG/PNG decoder can allocate the full source even for a small destination.
function inspectImage(bytes,mime){
 const size=imageSize(bytes,mime);
 if(!size||Math.min(...size)<1||Math.max(...size)>8192)return null;
 let alpha=false;
 if(mime==='image/png'){
  // Canvas output cannot preserve high-bit-depth or animated frames.
  const data=new DataView(bytes.buffer,bytes.byteOffset,bytes.length);
  if(bytes.length<45||data.getUint32(8)!==13||bytes[24]>8)return null;
  alpha=bytes[25]===4||bytes[25]===6;
  let payload=false;
  for(let at=8;at+12<=bytes.length;){
   const length=data.getUint32(at),type=data.getUint32(at+4);
   if(at+12+length>bytes.length||type===0x6163544c)return null; // acTL
   if(type===0x74524e53)alpha=true; // tRNS
   if(type===0x49444154&&length)payload=true; // IDAT
   if(type===0x49454e44)return payload&&!length?{size,alpha}:null; // IEND
   at+=12+length;
  }
  return null;
 }
 if(bytes.at(-2)!==255||bytes.at(-1)!==217)return null;
 return {size,alpha};
}

function partsFor(bytes,g){
 const header=new DataView(bytes.buffer,bytes.byteOffset,bytes.length);
 const bin=28+header.getUint32(12,true),length=g.buffers?.[0]?.byteLength;
 if(g.buffers?.length!==1||g.buffers[0].uri!==undefined||!valid(length)||!Array.isArray(g.bufferViews)||
    bin>bytes.length||header.getUint32(bin-4,true)!==0x004e4942||
    bin+header.getUint32(bin-8,true)!==bytes.length||bin+Math.ceil(length/4)*4!==bytes.length||
    [...g.extensionsUsed||[],...g.extensionsRequired||[]].some(name=>!allowed.has(name)))return null;
 const parts=[];
 for(const view of g.bufferViews){
  const start=view.byteOffset??0,end=start+view.byteLength;
  if(view.buffer!==0||view.extensions||!valid(start)||!valid(view.byteLength)||!view.byteLength||end>length)return null;
  parts.push(bytes.subarray(bin+start,bin+end));
 }
 // Duplicating partially overlapping storage could grow a file without bound.
 const sorted=parts.slice().sort((a,b)=>a.byteOffset-b.byteOffset);
 for(let i=1;i<sorted.length;i++)
  if(sorted[i].byteOffset<sorted[i-1].byteOffset+sorted[i-1].length)return null;
 return parts;
}

// Resolve the role across every image and texture alias, not just texture 0.
// Renormalizing a vector map must never change a colour or packed scalar map.
function roles(g){
 const result=new Map();
 function scan(slot){
  for(const [name,info] of Object.entries(slot||{})){
   if(!name.endsWith('Texture')||!valid(info?.index))continue;
   const tex=g.textures?.[info.index],view=g.images?.[tex?.source]?.bufferView;
   const role=/normalTexture$/i.test(name)?2:1;
   result.set(view,(result.get(view)||0)|role);
  }
 }
 for(const m of g.materials||[]){
  scan(m);scan(m.pbrMetallicRoughness);
  for(const ext of Object.values(m.extensions||{}))scan(ext);
 }
 return result;
}

export async function shrinkTextures(bytes,edge,resize,progress=()=>{}){
 if(![512,1024,2048].includes(edge))throw Error('贴图尺寸档位无效。');
 const json=inspectGlb(bytes),total=json.images?.length||0;
 const parts=partsFor(bytes,json);
 if(!parts||!total)return {bytes,changed:0,skipped:total,total};
 const usage=roles(json),blocked=new Set(),groups=new Map();
 for(const a of json.accessors||[]){
  blocked.add(a.bufferView);blocked.add(a.sparse?.indices?.bufferView);blocked.add(a.sparse?.values?.bufferView);
 }
 let skipped=0,changed=0;
 for(const img of json.images){
  const i=img.bufferView;
  if(!valid(i)||!parts[i]){skipped++;continue}
  const item=groups.get(i)||{count:0,mime:img.mimeType};
  item.count++;groups.set(i,item);
  if(item.mime!==img.mimeType||img.uri!==undefined||img.extensions)blocked.add(i);
 }
 const candidates=[];
 for(const [i,{count,mime}] of groups){
  const view=json.bufferViews[i],role=usage.get(i);
  const src=inspectImage(parts[i],mime);
  if(!src||blocked.has(i)||role===3||view.byteStride!==undefined||view.target!==undefined){skipped+=count;continue}
  const [sourceWidth,sourceHeight]=src.size,ratio=edge/Math.max(...src.size);
  if(ratio>=1)continue;
  const width=Math.max(1,Math.round(sourceWidth*ratio)),height=Math.max(1,Math.round(sourceHeight*ratio));
  candidates.push({i,count,alpha:src.alpha,job:{mime,width,height,sourceWidth,sourceHeight,normal:role===2}});
 }
 // One decoder and one destination at a time. Keep only smaller, verified outputs.
 const jobs=new Map(),images=new Map();
 let done=0;
 progress(0,candidates.length);
 for(const {i,count,alpha,job} of candidates){
  try{
   const data=await resize(new Uint8Array(parts[i]),{...job});
   const out=data instanceof Uint8Array&&data.length<parts[i].length&&inspectImage(data,job.mime);
   if(out&&(!alpha||out.alpha)&&out.size[0]===job.width&&out.size[1]===job.height){
    jobs.set(i,job);images.set(i,data);changed+=count;
   }else skipped+=count;
  }catch(e){
   if(e?.name==='AbortError')throw e;
   skipped+=count;
  }
  progress(++done,candidates.length);
 }
 if(changed){
  // A smaller image can still lose to alignment or a larger JSON header.
  // Fall back if re-encoding would exceed the original 64 MiB file limit.
  try{
   const packed=packDisplay({json,parts,jobs},images);
   if(packed.length<bytes.length)return {bytes:packed,changed,skipped,total};
  }catch{ /* Keep the valid input if a complete replacement cannot be built. */ }
 }
 return {bytes,changed:0,skipped:skipped+changed,total};
}

