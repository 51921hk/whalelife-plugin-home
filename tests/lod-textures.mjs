/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {crc32,deflateSync} from 'node:zlib';
import {readFileSync} from 'node:fs';
import {inspectGlb} from '../web/glb-format.mjs';
import {imageSize,packDisplay} from '../web/display-glb.mjs';
import {checkResidentLod} from '../web/model-rules.mjs';
import {shrinkTextures} from '../web/lod-textures.mjs';

function png(width,height,alpha=true,pad=0){
 function chunk(name,data){
  const out=Buffer.alloc(data.length+12);
  out.writeUInt32BE(data.length);out.write(name,4);data.copy(out,8);
  out.writeUInt32BE(crc32(out.subarray(4,-4)),out.length-4);
  return out;
 }
 const hdr=Buffer.alloc(13);
 hdr.writeUInt32BE(width);hdr.writeUInt32BE(height,4);hdr[8]=8;hdr[9]=alpha?6:2;
 const pixels=Buffer.alloc(height*(1+width*(alpha?4:3)));
 return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',hdr),
  chunk('tEXt',Buffer.from('note\0'+'P'.repeat(pad))),chunk('IDAT',deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))]);
}
const big=png(1024,256,true,128),small=png(64,64),mesh=Buffer.from([1,2,3,4,5,6,7,8,9,10,11,12]);
function sample(images,edit=()=>{}){
 const parts=[mesh,...images];
 const json={asset:{version:'2.0'},buffers:[{byteLength:0}],bufferViews:parts.map(()=>({buffer:0})),
  accessors:[{bufferView:0,componentType:5126,type:'VEC3',count:1}],
  meshes:[{primitives:[{attributes:{POSITION:0}}]}],
  images:images.map((_,i)=>({mimeType:'image/png',bufferView:i+1})),textures:images.map((_,source)=>({source})),
  materials:[{pbrMetallicRoughness:{baseColorTexture:{index:0}}}]};
 edit(json);
 return packDisplay({json,parts,jobs:new Map()},new Map());
}
function view(bytes,i){
 const v=inspectGlb(bytes).bufferViews[i],at=28+new DataView(bytes.buffer,bytes.byteOffset).getUint32(12,true)+(v.byteOffset||0);
 return bytes.subarray(at,at+v.byteLength);
}
const resize=(data,{width,height})=>png(width,height);
const tally=({changed,skipped,total})=>[changed,skipped,total];
test('Texture tiers resize serially, respect aspect ratio, and preserve small images and geometry',async()=>{
 const bytes=sample([big,small,png(3,1025,true,500)],g=>g.materials[0].normalTexture={index:2});
 const seen=[],progress=[];
 let active=0,peak=0;
 const reduced=await shrinkTextures(bytes,512,async (data,job)=>{
  peak=Math.max(peak,++active);seen.push(job);await Promise.resolve();active--;
  return resize(data,job);
 },(done,total)=>progress.push([done,total]));
 assert.equal(peak,1);
 assert.deepEqual(seen.map(o=>[o.width,o.height,o.normal]),[[512,128,false],[1,512,true]]);
 assert.deepEqual(progress,[[0,2],[1,2],[2,2]]);
 assert.deepEqual(tally(reduced),[2,0,3]);
 assert(reduced.bytes.length<bytes.length);
 assert.deepEqual(view(reduced.bytes,0),view(bytes,0));assert.deepEqual(view(reduced.bytes,2),view(bytes,2));
 for(const v of inspectGlb(reduced.bytes).bufferViews)assert.equal(v.byteOffset%4,0);
});
test('Aliases of the same embedded image are resized once, with normal semantics shared across materials',async()=>{
 const bytes=sample([big],g=>{
  g.images.push({...g.images[0]});g.textures.push({source:1});
  g.materials=[{normalTexture:{index:0}},{extensions:{KHR_materials_clearcoat:{clearcoatNormalTexture:{index:1}}}}];
 });
 const calls=[];
 const reduced=await shrinkTextures(bytes,512,(data,opts)=>{calls.push(opts.normal);return resize(data,opts)});
 assert.deepEqual(calls,[true]);assert.deepEqual(tally(reduced),[2,0,2]);
 assert.deepEqual(inspectGlb(reduced.bytes).images,inspectGlb(bytes).images);
});
test('A shared colour/normal view, accessor data and unsupported layouts are left alone',async()=>{
 for(const edit of [
  g=>g.materials.push({normalTexture:{index:0}}),
  g=>g.accessors[0].bufferView=1,
  g=>g.accessors[0].sparse={indices:{bufferView:1}},
  g=>g.extensionsUsed=['unknown_binary_offsets'],
  g=>g.bufferViews[1].extensions={EXT_meshopt_compression:{}},
  g=>g.images[0].mimeType='image/jpeg'
 ]){
  const bytes=sample([big],edit);
  let calls=0;
  const r=await shrinkTextures(bytes,512,()=>{calls++});
  assert.equal(calls,0);assert.equal(r.bytes,bytes);assert.deepEqual(tally(r),[0,1,1]);
 }
});
test('Failed decodes, changing alpha, wrong sizes and larger outputs do not discard other successes',async()=>{
 const bytes=sample([big,big,big,big,big,big]),snapshot=bytes.slice();
 let calls=0;
 const r=await shrinkTextures(bytes,512,(data,job)=>{
  data.fill(0);
  switch(calls++){
   case 0:throw Error('decoder failed');
   case 1:return png(512,128,false);
   case 2:return png(128,512);
   case 3:return png(512,128,true,4000);
   case 4:return Buffer.from('not a png');
   default:return resize(data,job);
  }
 });
 assert.deepEqual(tally(r),[1,5,6]);assert.deepEqual(bytes,snapshot);
 for(let i=1;i<=5;i++)assert.deepEqual(view(r.bytes,i),view(bytes,i));
 assert.deepEqual(imageSize(view(r.bytes,6),'image/png'),[512,128]);
});
test('Unsupported or oversized sources, truncated images and already small textures require no decode',async()=>{
 const bomb=Buffer.from(big);bomb.writeUInt32BE(100000,16);
 const bytes=sample([bomb,big.subarray(0,40),small]);
 let calls=0;
 const r=await shrinkTextures(bytes,512,()=>{calls++});
 assert.equal(calls,0);assert.equal(r.bytes,bytes);assert.deepEqual(tally(r),[0,2,3]);
 await assert.rejects(shrinkTextures(bytes,256,resize),/贴图/);
});
test('The public sample keeps its skin, materials, animation data and all unmodified image bytes',async()=>{
 const source=readFileSync(new URL('../web/models/大肥鱼.glb',import.meta.url)),snapshot=Buffer.from(source);
 const jobs=[];
 const r=await shrinkTextures(source,512,(data,job)=>{
  jobs.push([job.mime,job.width,job.height,job.normal]);
  return job.normal?png(512,512,false):data;
 });
 assert.deepEqual(jobs,[['image/jpeg',512,512,false],['image/jpeg',512,512,false],['image/png',512,512,true]]);
 assert.deepEqual(tally(r),[1,2,3]);assert.deepEqual(source,snapshot);
 const before=inspectGlb(source),after=inspectGlb(r.bytes);
 // JSON.stringify canonicalizes signed zero in accessor metadata. Verify
 // the actual bone, vertex and index bytes below without any coercion.
 for(const key of ['nodes','skins','accessors','meshes','materials','animations','images','textures'])assert.equal(JSON.stringify(after[key]),JSON.stringify(before[key]));
 for(let i=0;i<before.bufferViews.length;i++)if(i!==2)assert(Buffer.from(view(r.bytes,i)).equals(view(source,i)));
 checkResidentLod(source,r.bytes);
});

test('Overlapping and out-of-range views cannot be mistaken for separate image payloads',async()=>{
 const base=sample([big,small]);
 const size=new DataView(base.buffer).getUint32(12,true);
 for(const offset of [0,999999]){
  const bytes=base.slice(),g=inspectGlb(bytes);
  g.bufferViews[2].byteOffset=offset;
  delete g.materials;
  const raw=new TextEncoder().encode(JSON.stringify(g));
  assert(raw.length<=size);
  bytes.fill(32,20,20+size);bytes.set(raw,20);
  let calls=0;
  const r=await shrinkTextures(bytes,512,()=>{calls++});
  assert.equal(r.bytes,bytes);assert.equal(calls,0);assert.deepEqual(tally(r),[0,2,2]);
 }
});
test('Abort during a resize never commits or starts another image',async()=>{
 const bytes=sample([big,big]),snapshot=bytes.slice();
 let calls=0;
 await assert.rejects(shrinkTextures(bytes,512,()=>{
  calls++;throw new DOMException('cancelled','AbortError');
 }),{name:'AbortError'});
 assert.equal(calls,1);assert.deepEqual(bytes,snapshot);
});

