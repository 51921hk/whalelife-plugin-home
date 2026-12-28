/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {jointNames,checkResidentLod} from '../web/model-rules.mjs';
import {inspectGlb} from '../web/glb-format.mjs';
import {reduceLod} from '../web/lod-reduce.mjs';

// A regular skinned patch with two small interior expression regions. The
// original vertex number can be recovered from XY even after reindexing.
const side=32,row=side+1;
const expressions=[[10,21],[22,9]];
function patch(){
 const nodes=jointNames.map(name=>({name}));
 for(const chain of [[0,1,2],[1,3,4,5],[0,6,7,8],[1,9,10,11],[0,12,13,14]]){
  for(let i=1;i<chain.length;i++)(nodes[chain[i-1]].children??=[]).push(chain[i]);
 }
 const skin={joints:nodes.map((_,i)=>i)};
 nodes.push({mesh:0,skin:0});
 const pos=[],uv=[],joints=[],weights=[],indices=[],deltas=expressions.map(()=>[]);
 for(let y=0;y<=side;y++)for(let x=0;x<=side;x++){
  const i=y*row+x,w=Math.round(255*y/side);
  pos.push(x/side,y/side,0);uv.push(x/side,1-y/side);
  joints.push(0,x<side/2?1:2,0,0);weights.push(255-w,w,0,0);
  expressions.forEach(([u,v],k)=>deltas[k].push(0,0,Math.max(Math.abs(x-u),Math.abs(y-v))<=1?(k+1)/128:0));
  if(x<side&&y<side)indices.push(i,i+1,i+row,i+1,i+row+1,i+row);
 }
 const accessors=[],bufferViews=[],chunks=[];
 let length=0;
 function add(values,type,componentType,extra={}){
  const ArrayType=({5121:Uint8Array,5123:Uint16Array,5126:Float32Array})[componentType];
  const data=Buffer.from(new ArrayType(values).buffer);
  assert.equal(length%4,0);
  const bufferView=bufferViews.push({buffer:0,byteOffset:length,byteLength:data.length})-1;
  chunks.push(data);length+=data.length;
  return accessors.push({bufferView,type,componentType,count:type==='SCALAR'?values.length:row*row,...extra})-1;
 }
 const attributes={
  POSITION:add(pos,'VEC3',5126,{min:[0,0,0],max:[1,1,0]}),TEXCOORD_0:add(uv,'VEC2',5126),
  JOINTS_0:add(joints,'VEC4',5121),WEIGHTS_0:add(weights,'VEC4',5121,{normalized:true})
 };
 const targets=deltas.map((delta,k)=>({POSITION:add(delta,'VEC3',5126,{min:[0,0,0],max:[0,0,(k+1)/128]})}));
 const primitive={indices:add(indices,'SCALAR',5123),material:0,attributes,targets};
 const mesh={extras:{targetNames:['Blink','Smile']},weights:[0,.25],primitives:[primitive]};
 const materials=[{name:'Patch',doubleSided:true,pbrMetallicRoughness:{baseColorFactor:[.3,.8,.9,1],metallicFactor:.1}}];
 const doc={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0,nodes.length-1]}],nodes,skins:[skin],meshes:[mesh],
  materials,accessors,bufferViews,buffers:[{byteLength:length}]};
 const json=Buffer.from(JSON.stringify(doc)),size=Math.ceil(json.length/4)*4;
 const head=Buffer.alloc(28+size,32);
 [0x46546c67,2,head.length+length,size,0x4e4f534a].forEach((n,i)=>head.writeUInt32LE(n,i*4));
 json.copy(head,20);head.writeUInt32LE(length,20+size);head.writeUInt32LE(0x004e4942,24+size);
 return new Uint8Array(Buffer.concat([head,...chunks]));
}

// Decode independently, allowing both interleaved attributes and compact indices.
function rows(bytes,g,index){
 const a=g.accessors[index],v=g.bufferViews[a.bufferView];
 const data=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 const start=28+data.getUint32(12,true)+(v.byteOffset??0)+(a.byteOffset??0);
 const [size,reader]=({5121:[1,'getUint8'],5123:[2,'getUint16'],5125:[4,'getUint32'],5126:[4,'getFloat32']})[a.componentType];
 const width=({SCALAR:1,VEC2:2,VEC3:3,VEC4:4})[a.type];
 return Array.from({length:a.count},(_,i)=>Array.from({length:width},(_,j)=>
  data[reader](start+i*(v.byteStride??size*width)+j*size,true)));
}
for(const level of [1,2,3])test('自动减面 · 第 '+level+' 档保留实际表情顶点、蒙皮、UV 和材质',async()=>{
 const source=patch(),copy=source.slice(),before=inspectGlb(source);
 const {bytes,originalStats,stats}=await reduceLod(source,level);
 assert.deepEqual(source,copy);
 assert.deepEqual(checkResidentLod(source,bytes),stats);
 assert.equal(originalStats.triangles,2*side*side);
 assert.ok(stats.triangles>0&&stats.triangles<originalStats.triangles);
 const g=inspectGlb(bytes),mesh=g.meshes[0],p=mesh.primitives[0],a=p.attributes;
 assert.deepEqual(g.materials,before.materials);assert.equal(p.material,0);
 assert.deepEqual(mesh.weights,before.meshes[0].weights);
 assert.deepEqual(mesh.extras.targetNames,['Blink','Smile']);
 assert.equal(g.accessors[a.WEIGHTS_0].normalized,true);
 const xyz=rows(bytes,g,a.POSITION),indices=rows(bytes,g,p.indices).flat();
 assert.equal(indices.length,stats.triangles*3);
 const used=new Set(indices);
 for(const i of used)assert.ok(i>=0&&i<xyz.length);
 for(let i=0;i<indices.length;i+=3){
  const [x,y]=xyz[indices[i]],[u,v]=xyz[indices[i+1]],[s,t]=xyz[indices[i+2]];
  assert.ok((u-x)*(t-y)>(v-y)*(s-x),'triangles keep their winding and nonzero area');
 }
 const sourceIndex=xyz.map(([x,y])=>y*side*row+x*side);
 const channels=primitive=>({...primitive.attributes,...primitive.targets.map(t=>t.POSITION)});
 const old=channels(before.meshes[0].primitives[0]),next=channels(p);
 for(const [key,accessor] of Object.entries(old)){
  const want=rows(source,before,accessor),got=rows(bytes,g,next[key]);
  assert.deepEqual(got,sourceIndex.map(i=>want[i]),key);
 }
 const live=new Set(Array.from(used,i=>sourceIndex[i]));
 for(const [x,y] of expressions)for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)
  assert.ok(live.has((y+dy)*row+x+dx),'morph displacement must remain attached to a visible triangle');
});
