/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {inspectGlb} from '../web/glb-format.mjs';
import {checkResidentLod} from '../web/model-rules.mjs';
import {reduceLod} from '../web/lod-reduce.mjs';
import {generateLod} from '../web/generate-lod.mjs';

const source=readFileSync(new URL('../web/models/大肥鱼.glb',import.meta.url));
function sample(edit){
 const g=inspectGlb(source),p=g.meshes[0].primitives[0];
 const binary=Buffer.from(source.subarray(28+source.readUInt32LE(12)));
 edit(g,p,binary);
 const json=Buffer.from(JSON.stringify(g)),size=Math.ceil(json.length/4)*4;
 const head=Buffer.alloc(size+28,32);source.copy(head,0,0,20);
 head.writeUInt32LE(head.length+binary.length,8);head.writeUInt32LE(size,12);json.copy(head,20);
 head.writeUInt32LE(binary.length,20+size);head.writeUInt32LE(0x004e4942,24+size);
 return Buffer.concat([head,binary]);
}
test('The three generated tiers progressively reduce faces and vertices without rewriting the library original',async()=>{
 const snapshot=Buffer.from(source);
 let last=Infinity;
 const g=inspectGlb(source);
 for(const level of [1,2,3]){
  const seen=[];
  const {bytes,originalStats,stats}=await reduceLod(source,level,k=>seen.push(k));
  assert.deepEqual(source,snapshot);
  assert.deepEqual(checkResidentLod(snapshot,bytes),stats);
  assert(stats.triangles<last&&stats.triangles>0);
  assert(Math.abs(stats.triangles/originalStats.triangles-[0,.7,.45,.25][level])<.03);
  assert(bytes.length<source.length);
  last=stats.triangles;
  const after=inspectGlb(bytes);
  assert.deepEqual(after.nodes,g.nodes);assert.deepEqual(after.materials,g.materials);
  assert.deepEqual(after.skins,g.skins);
  assert(after.accessors[after.meshes[0].primitives[0].attributes.POSITION].count<g.accessors[g.meshes[0].primitives[0].attributes.POSITION].count);
  assert(!after.extensionsUsed?.includes('FB_ngon_encoding'));
  assert(seen.length>=4&&seen.every((p,i)=>p>=0&&p<=100&&(!i||p>=seen[i-1])));
 }
});
test('Unsupported precision levels or occupied slots cannot start generation',async()=>{
 const row={id:'a'.repeat(64),lods:{2:{hash:'b'.repeat(64)}}};
 for(const level of [0,-1,4,1.5,'2'])await assert.rejects(reduceLod(source,level),/精度档/);
 await assert.rejects(generateLod(row,2),/空档/);
 await assert.rejects(generateLod({id:''},1),/自定义/);
 await assert.rejects(generateLod({...row,enabled:false},1),/启用/);
 await assert.rejects(generateLod(row,1,{signal:AbortSignal.abort()}),{name:'AbortError'});
});
test('Reject malformed or out-of-range indices before the simplifier sees them',async()=>{
 const broken=sample((g,p,bin)=>bin.writeUInt32LE(0xffffffff,g.bufferViews[g.accessors[p.indices].bufferView].byteOffset));
 await assert.rejects(reduceLod(broken,1),/索引/);
 await assert.rejects(reduceLod(sample((g,p)=>g.accessors[p.indices].count--),2),/索引/);
 await assert.rejects(reduceLod(sample((g,p)=>g.accessors[p.attributes.POSITION].byteOffset=30000000),1),/顶点/);
 await assert.rejects(reduceLod(sample((g,p,bin)=>bin.writeFloatLE(NaN,g.bufferViews[g.accessors[p.attributes.POSITION].bufferView].byteOffset)),1),/顶点/);
});
test('No silent conversion of compressed, sparse or non-triangle primitives',async()=>{
 for(const edit of [
  (g,p)=>p.extensions={KHR_draco_mesh_compression:{}},
  (g,p)=>g.bufferViews[g.accessors[p.indices].bufferView].extensions={EXT_meshopt_compression:{}},
  (g,p)=>g.accessors[p.attributes.POSITION].sparse={count:1},
  (g,p)=>p.mode=5,
 ])await assert.rejects(reduceLod(sample(edit),1),/三角网格/);
});
test('No unchanged copy is offered for a mesh made only of tiny parts',async()=>{
 await assert.rejects(reduceLod(sample((g,p)=>g.accessors[p.indices].count=30),3),/精简/);
});
