/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {inspectGlb,maxModelBytes} from './glb-format.mjs';

// Dimensions can be read without allocating decoded pixels, including on the host.
export function imageSize(bytes,mime){
 const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 if(mime==='image/png'&&bytes.length>=24&&d.getUint32(0)===0x89504e47&&d.getUint32(4)===0x0d0a1a0a&&d.getUint32(12)===0x49484452)return [d.getUint32(16),d.getUint32(20)];
 if(mime!=='image/jpeg'||bytes[0]!==255||bytes[1]!==216)return null;
 for(let i=2;i+8<bytes.length&&bytes[i]===255;){
  while(bytes[i]===255)i++;
  const marker=bytes[i++];if(marker===0xda||marker===0xd9||i+7>bytes.length)break;
  const length=d.getUint16(i);if(length<2||i+length>bytes.length)break;
  if(marker>=0xc0&&marker<=0xcf&&![0xc4,0xc8,0xcc].includes(marker))return [d.getUint16(i+5),d.getUint16(i+3)];
  i+=length;
 }
 return null;
}

export function displaySource(bytes,limit=maxModelBytes){
 const json=inspectGlb(bytes,limit),header=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 const bin=20+header.getUint32(12,true);
 // Extensions can address data outside bufferViews. Keep their native layout intact.
 if(json.extensionsUsed?.some(ext=>!ext.startsWith('KHR_materials_')&&!['FB_ngon_encoding','KHR_texture_transform','KHR_mesh_quantization','KHR_draco_mesh_compression','KHR_lights_punctual'].includes(ext))||
    json.buffers?.length!==1||json.buffers[0].uri||!json.bufferViews?.length||bin+8>bytes.length||
    header.getUint32(bin+4,true)!==0x004e4942||bin+8+header.getUint32(bin,true)!==bytes.length)return null;
 const binary=bytes.subarray(bin+8),parts=[];
 for(const view of json.bufferViews){
  const start=view.byteOffset??0,length=view.byteLength;
  if(view.buffer!==0||!Number.isSafeInteger(start)||!Number.isSafeInteger(length)||start<0||length<0||start+length>binary.length)return null;
  parts.push(binary.subarray(start,start+length));
 }
 const jobs=new Map();
 for(const image of json.images??[]){
  const index=image.bufferView;if(!parts[index]||jobs.has(index))continue;
  const size=imageSize(parts[index],image.mimeType);if(!size||Math.max(...size)<=2048||Math.min(...size)<1)continue;
  const scale=2048/Math.max(...size);
  jobs.set(index,{mime:image.mimeType,width:Math.max(1,Math.round(size[0]*scale)),height:Math.max(1,Math.round(size[1]*scale))});
 }
 return jobs.size?{json,parts,jobs}:null;
}

// Only image payloads change. Accessors, UVs, materials, animations and mesh bytes retain their indices.
export function packDisplay(source,images){
 const {json,parts,jobs}=source;
 if(images.size!==jobs.size)throw Error('贴图数量不匹配。');
 const align=n=>Math.ceil(n/4)*4,views=[],chunks=[];let size=0;
 for(const [i,original] of parts.entries()){
  const job=jobs.get(i),data=job?images.get(i):original;
  if(job){
   const dims=data&&imageSize(data,job.mime);
   if(dims?.[0]!==job.width||dims[1]!==job.height)throw Error('显示贴图尺寸无效。');
  }
  views.push({...json.bufferViews[i],byteOffset:size,byteLength:data.length});chunks.push(data);size+=align(data.length);
 }
 const metadata=new TextEncoder().encode(JSON.stringify({...json,bufferViews:views,buffers:[{...json.buffers[0],byteLength:size}]}));
 const jsonSize=align(metadata.length),offset=28+jsonSize,total=offset+size;
 if(total>maxModelBytes)throw Error('显示模型超过尺寸上限。');
 const out=new Uint8Array(total),d=new DataView(out.buffer);
 d.setUint32(0,0x46546c67,true);d.setUint32(4,2,true);d.setUint32(8,total,true);
 d.setUint32(12,jsonSize,true);d.setUint32(16,0x4e4f534a,true);
 out.fill(32,20,20+jsonSize);out.set(metadata,20);
 d.setUint32(offset-8,size,true);d.setUint32(offset-4,0x004e4942,true);
 chunks.forEach((chunk,i)=>out.set(chunk,offset+views[i].byteOffset));return out;
}

// A tightly constrained fast path for the opaque, single-material display
// meshes. Never reinterpret alpha, transforms, imported samplers or rig maps.
export function stockChannels(json){
 const m=json.materials?.[0],p=m?.pbrMetallicRoughness;
 if(!p||json.materials.length!==1||json.images?.length!==3||json.textures?.length!==3||
    json.buffers?.length!==1||json.buffers[0].uri||json.skins||json.animations||
    m.extensions||p.extensions||m.alphaMode&&m.alphaMode!=='OPAQUE'||m.emissiveTexture||m.occlusionTexture||
    json.extensionsUsed?.some(e=>!['KHR_materials_volume','FB_ngon_encoding'].includes(e)))return false;
 return [p.baseColorTexture,p.metallicRoughnessTexture,m.normalTexture].every((map,i)=>{
  const t=json.textures[i],img=json.images[i];
  return map?.index===i&&!map.texCoord&&!map.extensions&&t?.source===i&&!t.extensions&&
   (t.sampler===undefined||json.samplers?.[t.sampler]&&Object.keys(json.samplers[t.sampler]).length===0)&&
   !img?.uri&&Number.isInteger(img?.bufferView)&&['image/jpeg','image/png'].includes(img.mimeType);
 });
}
export function combineOpaque(mr,normal){
 if(!mr.length||mr.length%4||mr.length!==normal.length)return null;
 for(let a=3;a<mr.length;a+=4)if(mr[a]!==255||normal[a]!==255)return null;
 const red=new Uint8Array(mr.length/4);
 for(let i=0,a=3;a<mr.length;a+=4,i++){red[i]=mr[a-1];normal[a]=mr[a-2]}
 return red;
}
