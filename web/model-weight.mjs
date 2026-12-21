/*! SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
export const highFaceCount=100000;
const observed=new Map();

export function gltfTriangles(doc){
 const meshes=(doc.meshes||[]).map(mesh=>(mesh.primitives||[]).reduce((sum,primitive)=>{
  const index=primitive.indices??primitive.attributes?.POSITION;
  const count=doc.accessors?.[index]?.count||0;
  switch(primitive.mode??4){
   case 4:return sum+Math.floor(count/3);
   case 5:case 6:return sum+Math.max(0,count-2);
   default:return sum;
  }
 },0));
 const roots=doc.scenes?.[doc.scene??0]?.nodes;
 if(!roots)return meshes.reduce((sum,count)=>sum+count,0);
 const pending=[...roots],visited=new Set();
 let total=0;
 while(pending.length){
  const id=pending.pop(),node=doc.nodes?.[id];
  if(!node||visited.has(id))continue;
  visited.add(id);
  const attr=node.extensions?.EXT_mesh_gpu_instancing?.attributes;
  const instances=attr?doc.accessors?.[Object.values(attr)[0]]?.count??1:1;
  total+=(meshes[node.mesh]||0)*instances;
  for(const child of node.children||[])pending.push(child);
 }
 return total;
}
export function measureLoaded(hash,root){
 if(observed.has(hash))return;
 let faces=0;
 root.traverse(mesh=>{
  if(!mesh.isMesh)return;
  const count=mesh.geometry.index?.count??mesh.geometry.attributes.position?.count??0;
  faces+=Math.floor(count/3)*(mesh.isInstancedMesh?mesh.count:1);
 });
 observed.set(hash,faces);
 document.dispatchEvent(new CustomEvent('home:model-weight',{detail:hash}));
}
export const triangleCount=model=>model?.triangles??observed.get(model?.hash);
export function weightHint(model){
 const count=triangleCount(model);
 if(!Number.isFinite(count))return '';
 const text=count.toLocaleString('zh-CN')+' 个三角面';
 return count>=highFaceCount?text+' · 面数较高，多次摆放前可先在建模软件中减面。':text;
}
