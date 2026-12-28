/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {inspectGlb} from '../web/glb-format.mjs';
import {checkResidentLod} from '../web/model-rules.mjs';
import {packLod} from '../web/lod-pack.mjs';

function fixture(patch=()=>{}){
 const bin=Buffer.alloc(212);
 for(let i=0;i<6;i++){
  for(let j=0;j<3;j++){
   bin.writeFloatLE(i*3+j,i*16+j*4);
   bin[i*16+12+j]=60+i+j;
   bin.writeFloatLE(j-i,96+i*12+j*4);
  }
  bin.writeUInt16LE(i,168+i*2);
  bin.writeFloatLE(i,188+i*4);
 }
 bin.writeFloatLE(1,184);
 const primitive={attributes:{POSITION:0,COLOR_0:1},targets:[{POSITION:2}],indices:3};
 const g={
  asset:{version:'2.0'},buffers:[{byteLength:bin.length}],nodes:[{mesh:0}],
  meshes:[{primitives:[primitive,structuredClone(primitive)],extras:{targetNames:['Smile']}}],
  bufferViews:[{buffer:0,byteLength:96,byteStride:16},{buffer:0,byteOffset:96,byteLength:72},
   {buffer:0,byteOffset:168,byteLength:12},{buffer:0,byteOffset:180,byteLength:8},{buffer:0,byteOffset:188,byteLength:24}],
  accessors:[
   {bufferView:0,componentType:5126,type:'VEC3',count:6,min:[0,1,2],max:[15,16,17]},
   {bufferView:0,byteOffset:12,componentType:5121,type:'VEC3',count:6,normalized:true,min:[60,61,62],max:[65,66,67]},
   {bufferView:1,componentType:5126,type:'VEC3',count:6,min:[-5,-4,-3],max:[0,1,2]},
   {bufferView:2,componentType:5123,type:'SCALAR',count:6},
   {bufferView:3,componentType:5126,type:'SCALAR',count:2,min:[0],max:[1]},
   {bufferView:4,componentType:5126,type:'VEC3',count:2}],
  animations:[{samplers:[{input:4,output:5}],channels:[{sampler:0,target:{node:0,path:'translation'}}]}]
 };
 patch(g,primitive);
 const json=Buffer.from(JSON.stringify(g));
 const padded=Math.ceil(json.length/4)*4;
 // Deliberately give the GLB an odd byteOffset in the caller's backing store.
 const source=Buffer.alloc(3+28+padded+bin.length,32).subarray(3);
 [0x46546c67,2,source.length,padded,0x4e4f534a].forEach((v,i)=>source.writeUInt32LE(v,4*i));
 json.copy(source,20);
 source.writeUInt32LE(bin.length,20+padded);source.writeUInt32LE(0x004e4942,24+padded);
 bin.copy(source,28+padded);
 return source;
}
function parse(source){
 const g=inspectGlb(source);
 const data=Buffer.from(source.buffer,source.byteOffset,source.length),start=28+data.readUInt32LE(12);
 const block=id=>{
  const v=g.bufferViews[id],at=start+(v.byteOffset??0);
  return data.subarray(at,at+v.byteLength);
 };
 const indices=p=>{
  const a=g.accessors[p.indices],bytes=block(a.bufferView);
  return Array.from({length:a.count},(_,i)=>bytes.readUInt16LE((a.byteOffset??0)+2*i));
 };
 return {g,primitives:g.meshes[0].primitives,block,indices};
}

test('Shared interleaved attributes and morph targets use one compacted vertex domain',()=>{
 const source=fixture(),before=Buffer.from(source),{g,primitives:[a,b]}=parse(source);
 const {block,g:original}=parse(before);
 const out=packLod(source,g,new Map([[a,Uint32Array.of(4,1,2)],[b,Uint32Array.of(1,4,3)]]));
 const result=parse(out),{g:next,primitives:[x,y],indices}=result;
 assert.deepEqual(source,before);
 for(const v of next.bufferViews){
  assert.equal(v.byteOffset%4,0);
  assert(v.byteOffset+v.byteLength<=next.buffers[0].byteLength);
 }
 assert.deepEqual(indices(x),[3,0,1]);assert.deepEqual(indices(y),[0,3,2]);
 assert.deepEqual(x.attributes,y.attributes);
 assert.deepEqual(next.meshes[0].extras.targetNames,['Smile']);
 const [position,color,morph]=next.accessors;
 assert.equal(position.count,4);assert.equal(color.count,4);assert.equal(morph.count,4);
 assert.deepEqual(position.min,[3,4,5]);assert.deepEqual(position.max,[12,13,14]);
 assert.deepEqual(color.max,[64,65,66]);assert.equal(color.normalized,true);
 assert.equal(next.bufferViews[color.bufferView].byteStride,4);
 assert.deepEqual([...result.block(color.bufferView).subarray(4,8)],[62,63,64,0]);
 assert.equal(result.block(morph.bufferView).readFloatLE(12),-2);
 assert.deepEqual(morph.min,[-4,-3,-2]);assert.deepEqual(morph.max,[-1,0,1]);
 assert.deepEqual(next.animations,original.animations);
 assert.deepEqual(result.block(3),block(3));assert.deepEqual(result.block(4),block(4));
});
test('An unchanged primitive keeps shared indices and attributes, even with a changed neighbor',()=>{
 const source=fixture(),{g,primitives:[a]}=parse(source);
 const {indices,primitives:[x,y],g:next}=parse(packLod(source,g,new Map([[a,Uint32Array.of(5,1,3)]])));
 assert.equal(next.accessors[0].count,6);
 assert.deepEqual(indices(x),[5,1,3]);assert.deepEqual(indices(y),[0,1,2,3,4,5]);
 assert.equal(y.indices,3);assert.notEqual(x.indices,y.indices);
});
test('Non-indexed triangles acquire their own accessor without shifting animation data',()=>{
 const source=fixture((g,p)=>{g.meshes[0].primitives=[p];delete p.indices});
 const {g,primitives:[p]}=parse(source),old=parse(source);
 const next=parse(packLod(source,g,new Map([[p,Uint32Array.of(4,5,0)]])));
 assert.deepEqual(next.indices(next.primitives[0]),[1,2,0]);
 assert.equal(next.g.accessors[0].count,3);
 assert.deepEqual(next.block(4),old.block(4));
});
test('A position stream shared with an animation is never compacted',()=>{
 const source=fixture((g,p)=>{
  g.meshes[0].primitives=[p];g.animations[0].samplers[0]={input:4,output:0,interpolation:'CUBICSPLINE'};
 });
 const {g,primitives:[p]}=parse(source),old=parse(source);
 const next=parse(packLod(source,g,new Map([[p,Uint32Array.of(4,5,0)]])));
 assert.deepEqual(next.block(0),old.block(0));assert.equal(next.g.accessors[0].count,6);
 assert.deepEqual(next.indices(next.primitives[0]),[4,5,0]);
});
test('Repacking refuses invalid faces, truncated vertex streams and unknown primitives',()=>{
 const source=fixture(),{g,primitives:[p,q]}=parse(source);
 for(const list of [[],[1,2],[0,1,6],[0,1,2,3,4,5,0,1,2]]){
  assert.throws(()=>packLod(source,g,new Map([[p,Uint32Array.from(list)]])));
 }
 assert.throws(()=>packLod(source,g,new Map([[{},Uint32Array.of(1,2,3)]])));
 g.bufferViews[0].byteLength=48;
 const data=Uint32Array.of(1,2,3);
 assert.throws(()=>packLod(source,g,new Map([[p,data],[q,data]])));
});

test('The bundled example keeps original image bytes, skin matrices and valid weights',()=>{
 const source=readFileSync(new URL('../web/models/大肥鱼.glb',import.meta.url));
 const before=parse(source),{g,primitives:[p]}=parse(source),a=g.accessors[p.indices];
 const index=before.block(a.bufferView);
 const faces=Uint32Array.from({length:300},(_,i)=>index.readUIntLE((a.byteOffset??0)+i*(a.componentType===5125?4:2),a.componentType===5125?4:2));
 const out=packLod(source,g,new Map([[p,faces]])),next=parse(out);
 assert(out.length<source.length);
 const stats=checkResidentLod(source,out);
 assert.equal(stats.triangles,100);assert.equal(stats.images,before.g.images.length);
 for(const {bufferView} of before.g.images)assert.deepEqual(next.block(bufferView),before.block(bufferView));
 for(const skin of before.g.skins){
  const v=before.g.accessors[skin.inverseBindMatrices].bufferView;
  assert.deepEqual(next.block(v),before.block(v));
 }
 assert(next.g.accessors[p.attributes.POSITION].count<=300);
});
