/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {inspectGlb,maxModelBytes} from './glb-format.mjs';
export const jointNames=['Hips','Spine','Head',...['Left','Right'].flatMap(s=>['Arm','ForeArm','Hand','UpLeg','Leg','Foot'].map(b=>s+b))];
export const formatError='请选择单个 .glb 文件，使用 glTF 2.0 二进制格式。';
export function checkResident(bytes){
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
   const name=String(n.name||'').replace(/^mixamorig[:_]?/i,'').replace(/^(Left|Right)Thigh$/,'$1UpLeg').replace(/^(Left|Right)Calf$/,'$1Leg');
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
 return {triangles,joints:bones.size,materials:g.materials?.length||0,images:g.images?.length||0};
}
