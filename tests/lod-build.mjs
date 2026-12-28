/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {crc32,deflateSync} from 'node:zlib';
import {readFileSync} from 'node:fs';
import {buildLod} from '../web/lod-build.mjs';
import {generateLod} from '../web/generate-lod.mjs';
import {checkResidentLod} from '../web/model-rules.mjs';
import {inspectGlb} from '../web/glb-format.mjs';
import {imageSize} from '../web/display-glb.mjs';

const input=readFileSync(new URL('../web/models/大肥鱼.glb',import.meta.url));
function streams(data){
 const g=inspectGlb(data),start=28+new DataView(data.buffer,data.byteOffset).getUint32(12,true);
 const views=g.bufferViews.map(v=>{
  const begin=start+(v.byteOffset??0);
  return Buffer.from(data.subarray(begin,begin+v.byteLength));
 });
 return {images:g.images.map(i=>views[i.bufferView]),geometry:g.accessors.map(a=>views[a.bufferView])};
}
// Only replace the normal texture; the two JPEGs simulate unavailable codecs.
function normalImage(width,height){
 function chunk(name,data){
  const buf=Buffer.alloc(data.length+12);
  buf.writeUInt32BE(data.length);buf.write(name,4);data.copy(buf,8);
  buf.writeUInt32BE(crc32(buf.subarray(4,-4)),buf.length-4);
  return buf;
 }
 const h=Buffer.alloc(13);h.writeUInt32BE(width);h.writeUInt32BE(height,4);h[8]=8;h[9]=2;
 const scan=Buffer.alloc((1+3*width)*height);
 for(let y=0;y<height;y++)scan.fill(Buffer.from([128,128,255]),y*(1+width*3)+1,(y+1)*(1+width*3));
 return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',h),chunk('IDAT',deflateSync(scan)),chunk('IEND',Buffer.alloc(0))]);
}
function partial(bytes,job){
 if(!job.normal)throw Error('No JPEG encoder');
 return normalImage(job.width,job.height);
}
test('The original mesh-only default preserves all embedded images and reports accurate byte sizes',async()=>{
 const {bytes,stats,originalStats,summary}=await buildLod(input,1);
 assert.deepEqual(streams(bytes).images,streams(input).images);
 assert(stats.triangles<originalStats.triangles);
 assert.deepEqual(summary,{originalBytes:input.length,bytes:bytes.length,edge:0,changed:0,skipped:0,total:3});
});
test('Texture-only output retains all geometry, bindings and original triangles, including with partial codec support',async()=>{
 const before=Buffer.from(input);
 const {bytes,stats,originalStats,summary}=await buildLod(input,3,'texture',()=>{},partial);
 const a=streams(input),b=streams(bytes);
 assert.deepEqual(a.geometry,b.geometry);assert.deepEqual(a.images.slice(0,2),b.images.slice(0,2));
 assert.deepEqual(imageSize(b.images[2],'image/png'),[512,512]);
 assert.deepEqual(checkResidentLod(input,bytes),stats);assert.deepEqual(stats,originalStats);
 assert.deepEqual(summary,{originalBytes:input.length,bytes:bytes.length,edge:512,changed:1,skipped:2,total:3});
 assert.deepEqual(input,before);
});
test('Combined mode applies the tier cap, rechecks the final GLB and reports monotonic progress',async()=>{
 const marks=[];
 const {bytes,stats,originalStats,summary}=await buildLod(input,2,'both',n=>marks.push(n),partial);
 assert.deepEqual(imageSize(streams(bytes).images[2],'image/png'),[1024,1024]);
 assert.deepEqual(checkResidentLod(input,bytes),stats);
 assert(stats.triangles<originalStats.triangles&&summary.changed===1&&summary.skipped===2);
 assert.equal(summary.bytes,bytes.length);
 assert(marks.length>6&&marks.every((v,i)=>v>=0&&v<=100&&(!i||marks[i-1]<=v)));
});
test('Texture-only cannot create a duplicate when no image shrinks; combined mode still retains the reduced mesh',async()=>{
 const fail=()=>{throw Error('No image codec')};
 await assert.rejects(buildLod(input,3,'texture',()=>{},fail),/贴图/);
 const {summary,stats,originalStats}=await buildLod(input,1,'both',()=>{},fail);
 assert.equal(summary.changed,0);assert.equal(summary.skipped,3);assert.equal(summary.edge,2048);
 assert(stats.triangles<originalStats.triangles);
});
test('Invalid modes cannot start a build or fetch the original',async()=>{
 await assert.rejects(generateLod({id:'a'.repeat(64)},1,{mode:'wrong'}),/生成方式/);
 await assert.rejects(buildLod(input,0,'texture'),/档位/);
 await assert.rejects(buildLod(input,1,'other'),/生成方式/);
});
