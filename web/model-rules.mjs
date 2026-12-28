/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {inspectGlb,maxModelBytes} from './glb-format.mjs';
export const jointNames=['Hips','Spine','Head',...['Left','Right'].flatMap(s=>['Arm','ForeArm','Hand','UpLeg','Leg','Foot'].map(b=>s+b))];
export const formatError='请选择单个 .glb 文件，使用 glTF 2.0 二进制格式。';
const canonical=name=>String(name||'').replace(/^mixamorig[:_]?/i,'').replace(/^(Left|Right)Thigh$/,'$1UpLeg').replace(/^(Left|Right)Calf$/,'$1Leg');
// The library ID always identifies the original, including when a lighter
// mesh is selected. Keep display URLs distinct across removals and reimports.
export function modelLevel(row){
 const n=row?.lod;
 return Number.isInteger(n)&&n>=1&&n<=3&&/^[a-f0-9]{64}$/.test(row.lods?.[n]?.hash)?n:0;
}
export function avatarUrl(row,level=modelLevel(row)){
 const url='./avatar?id='+encodeURIComponent(row.id);
 return level?url+'&lod='+level+'&hash='+encodeURIComponent(row.lods[level].hash):url;
}
export function checkResident(bytes){return residentInfo(bytes).stats}
function residentInfo(bytes){
 if(bytes.byteLength>maxModelBytes)throw Error('角色文件超过 64 MiB，请精简网格或贴图。');
 let g;
 try{g=inspectGlb(bytes)}catch(e){throw Error(e.message.replace('家具网格','角色网格'))}
 const fail=s=>{throw Error(s)};
 const nodes=g.nodes||[],bound=nodes.filter(n=>n.mesh!=null&&n.skin!=null);
 if(!bound.length||!g.skins?.length)fail('缺少蒙皮网格，请把人形骨架与角色绑定后一起导出。');
 const bones=new Set(),unique=new Map();
 for(const node of bound){
  const skin=g.skins[node.skin];
  if(!skin?.joints?.length)fail('蒙皮没有关联关节。');
  for(const i of skin.joints){
   const n=nodes[i];
   if(!n)fail('骨架包含失效的节点。');
   const name=canonical(n.name);
   if(jointNames.includes(name)&&unique.has(name)&&unique.get(name)!==i)fail('重复关节 '+name+'，请只保留一套人形骨架。');
   bones.add(name);unique.set(name,i);
  }
  if(!g.meshes[node.mesh]?.primitives?.length)fail('蒙皮没有可用的网格。');
  for(const p of g.meshes[node.mesh].primitives){
   const count=g.accessors?.[p.attributes?.POSITION]?.count;
   if(!count||['JOINTS_0','WEIGHTS_0'].some(k=>g.accessors[p.attributes?.[k]]?.count!==count))fail('缺少有效的 POSITION、JOINTS_0 或 WEIGHTS_0，需重新绑定蒙皮。');
  }
 }
 const missing=jointNames.filter(n=>!bones.has(n));
 if(missing.length)fail('缺少关节 '+missing.join('、')+'。可保留 mixamorig: 前缀。');
 const parent=new Map();
 if(nodes.length>10000)fail('节点太多，请精简模型。');
 for(const [i,node] of nodes.entries())for(const c of node.children||[]){
  if(!nodes[c]||parent.has(c))fail('节点层级无效，存在多重父节点或无效索引。');
  parent.set(c,i);
 }
 for(let n=0;n<nodes.length;n++){
  let v=n,depth=0;
  while(parent.has(v)){if(++depth>160)fail('节点循环或层级过深。');v=parent.get(v)}
 }
 for(const chain of [['Hips','Spine','Head'],...['Left','Right'].flatMap(s=>[['Spine',s+'Arm',s+'ForeArm',s+'Hand'],['Hips',s+'UpLeg',s+'Leg',s+'Foot']])]){
  for(let i=1;i<chain.length;i++){
   let v=unique.get(chain[i]);const target=unique.get(chain[i-1]);
   while(parent.has(v)&&v!==target)v=parent.get(v);
   if(v!==target)fail('骨骼层级不匹配，'+chain[i]+' 需位于 '+chain[i-1]+' 下方。');
  }
 }
 let triangles=0;
 for(const m of g.meshes)for(const p of m.primitives){
  const a=g.accessors?.[p.indices??p.attributes?.POSITION];
  if(!Number.isSafeInteger(a?.count)||a.count<1)fail('缺少有效的几何数据。');
  triangles+=Math.floor(a.count/3);
 }
 if(!triangles||triangles>1500000)fail('网格为空或超过 150 万三角面，请先精简。');
 for(const v of g.bufferViews||[])if(!g.buffers?.[v.buffer]||v.byteLength<1||(v.byteOffset??0)<0||(v.byteOffset??0)+v.byteLength>g.buffers[v.buffer].byteLength)fail('模型数据范围异常，请重新导出。');
 for(const a of g.accessors||[])if(!Number.isSafeInteger(a.count)||a.count>5000000||a.count<1)fail('顶点或动画数据量异常。');
 return {g,parent,bound,stats:{triangles,joints:bones.size,materials:g.materials?.length||0,images:g.images?.length||0}};
}

// A detail variant may repartition or simplify meshes. Compare the actual skin
// bindings by joint name, never by mesh count, accessor number or joint order.
const unitMatrix=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
const near=(a,b)=>a.every((x,i)=>Math.abs(x-b[i])<=1e-5*Math.max(1,Math.abs(x),Math.abs(b[i])));
const vector=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(Number.isFinite);
function localPose(node){
 const {matrix,translation:t=[0,0,0],rotation:q=[0,0,0,1],scale:s=[1,1,1]}=node;
 if(matrix!==undefined&&vector(matrix,16)){
  if(['translation','rotation','scale'].some(k=>node[k]!==undefined))throw Error('骨架不能同时使用矩阵和独立变换，请重新导出。');
  return matrix;
 }
 if(matrix!==undefined||!vector(t,3)||!vector(q,4)||!vector(s,3)||Math.abs(Math.hypot(...q)-1)>.001)
  throw Error('骨架静置变换无效，请重新导出。');
 // glTF column-major T * R * S. q and -q represent the same rotation.
 const [x,y,z,w]=q,[a,b,c]=s;
 return [
  a*(1-2*(y*y+z*z)),a*2*(x*y+z*w),a*2*(x*z-y*w),0,
  b*2*(x*y-z*w),b*(1-2*(x*x+z*z)),b*2*(y*z+x*w),0,
  c*2*(x*z+y*w),c*2*(y*z-x*w),c*(1-2*(x*x+y*y)),0,...t,1
 ];
}

// Only the skin streams need decoding. Read little-endian values directly
// from the caller's byte range, including interleaved vertex attributes.
function skinReader(bytes,g){
 const raw=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 const start=28+raw.getUint32(12,true);
 return (index,key,count)=>{
  const a=g.accessors?.[index],v=g.bufferViews?.[a?.bufferView];
  const matrix=key==='逆绑定矩阵',joints=key==='关节索引';
  const type=a?.componentType,integer=type===5121||type===5123;
  const float=type===5126&&!a.normalized;
  const validType=joints?integer&&!a.normalized:float||(!matrix&&integer&&a.normalized===true);
  const size=type===5121?1:type===5123?2:4,width=matrix?16:4;
  const offset=a?.byteOffset??0,base=v?.byteOffset??0,stride=v?.byteStride??size*width;
  if(a?.sparse||v?.extensions?.EXT_meshopt_compression||v?.buffer!==0||g.buffers?.[0]?.uri||
     start>bytes.length||raw.getUint32(start-4,true)!==0x004e4942)
   throw Error(key+'需要标准内嵌数据，请关闭压缩和稀疏导出后重试。');
  if(!Number.isSafeInteger(index)||!validType||a.type!==(matrix?'MAT4':'VEC4')||a.count!==count||
     ![base,offset,stride,v.byteLength,g.buffers[0].byteLength].every(n=>Number.isSafeInteger(n)&&n>=0)||
     stride<size*width||stride%size||offset+(count-1)*stride+width*size>v.byteLength||
     base+v.byteLength>Math.min(raw.getUint32(start-8,true),bytes.length-start))
   throw Error(key+'数据类型或范围无效，请检查蒙皮。');
  return (row,col)=>{
   const at=start+base+offset+row*stride+col*size;
   if(!integer)return raw.getFloat32(at,true);
   const value=size===1?raw.getUint8(at):raw.getUint16(at,true);
   return joints?value:value/(size===1?255:65535);
  };
 };
}
function lodRig(input){
 const bytes=input instanceof ArrayBuffer?new Uint8Array(input):input;
 const {g,parent,bound,stats}=residentInfo(bytes);
 const read=skinReader(bytes,g),bones=new Map(),namesByNode=new Map(),skins=new Set(),targets=new Set(),seen=new Set();
 for(const s of new Set(bound.map(n=>n.skin))){
  const {joints,inverseBindMatrices:ib}=g.skins[s];
  const inverse=ib===undefined?null:read(ib,'逆绑定矩阵',joints.length);
  const names=new Set();
  for(const [i,node] of joints.entries()){
   const name=canonical(g.nodes[node].name);
   if(!name.trim()||names.has(name))throw Error('精度档的关节需要唯一名称，请检查骨架。');
   const bind=inverse?unitMatrix.map((_,j)=>inverse(i,j)):unitMatrix;
   const old=bones.get(name);
   if(!bind.every(Number.isFinite)||old&&(old.node!==node||!near(old.bind,bind)))
    throw Error(name+' 的蒙皮关节或逆绑定矩阵冲突。');
   names.add(name);bones.set(name,{node,bind});namesByNode.set(node,name);
  }
  skins.add(JSON.stringify([...names].sort()));
 }
 for(const node of bound)for(const p of g.meshes[node.mesh].primitives){
  const attrs=p.attributes,n=g.accessors[attrs.POSITION].count,max=g.skins[node.skin].joints.length;
  const key=[attrs.JOINTS_0,attrs.WEIGHTS_0,max,n].join('/');
  if(seen.has(key))continue;
  seen.add(key);
  const index=read(attrs.JOINTS_0,'关节索引',n),weight=read(attrs.WEIGHTS_0,'蒙皮权重',n);
  for(let i=0;i<n;i++){
   let sum=0;
   for(let k=0;k<4;k++){
    if(index(i,k)>=max)throw Error('蒙皮指向不存在的关节，请重新绑定。');
    const w=weight(i,k);
    if(!(w>=0&&w<=1.0001))throw Error('蒙皮权重无效，请重新导出。');
    sum+=w;
   }
   if(!sum)throw Error('存在未绑定的顶点，请检查蒙皮权重。');
  }
 }
 for(const mesh of g.meshes){
  const names=mesh.extras?.targetNames??[];
  if(!Array.isArray(names)||names.some(n=>typeof n!=='string'||!n.trim())||new Set(names).size!==names.length||
     mesh.primitives.some(p=>(p.targets?.length??0)!==names.length))
   throw Error('形态键名称不完整，请连同表情名称一起导出。');
  for(const name of names)targets.add(name);
 }
 return {bones,namesByNode,skins,targets,parent,nodes:g.nodes,stats};
}
export function checkResidentLod(originalBytes,variantBytes){
 const original=lodRig(originalBytes),variant=lodRig(variantBytes);
 function compare(key,label){
  for(const name of original[key].keys())if(!variant[key].has(name))throw Error('此档缺少'+label+'「'+name+'」。');
  for(const name of variant[key].keys())if(!original[key].has(name))throw Error('此档比原版多出'+label+'「'+name+'」。');
 }
 compare('bones','关节');compare('targets','形态键');
 if(original.skins.size!==variant.skins.size||[...original.skins].some(s=>!variant.skins.has(s)))
  throw Error('各蒙皮使用的关节集合与原版不一致。');
 const checked=new Map();
 for(const [name,bone] of original.bones){
  const other=variant.bones.get(name);
  if(!near(bone.bind,other.bind))throw Error(name+' 的逆绑定矩阵与原版不一致。');
  let i=bone.node,j=other.node;
  while(i!==undefined||j!==undefined){
   // Exporters can rename wrapper objects. Their transforms still matter.
   if(i===undefined||j===undefined||original.namesByNode.get(i)!==variant.namesByNode.get(j))
    throw Error(name+' 的骨骼父级与原版不一致。');
   if(checked.get(i)===j)break;
   if(!near(localPose(original.nodes[i]),localPose(variant.nodes[j])))
    throw Error(name+' 的静置姿势或父级变换与原版不一致。');
   checked.set(i,j);i=original.parent.get(i);j=variant.parent.get(j);
  }
 }
 return variant.stats;
}
