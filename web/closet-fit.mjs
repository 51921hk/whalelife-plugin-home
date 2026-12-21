/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import * as T from './vendor/three.mjs';
import {loadModel,disposeModel} from './glb-model.mjs';
import {modelBytes} from './model-cache.mjs';
import {inspectCloth,jointSlot,isShoe,fitting} from './closet-rules.mjs';

// Approximate static binding can squash an entire shoe into a shirt. Keep
// unusual silhouettes usable and never second-guess an exact topology match.
export function categoryNotice(kind,stats,filename=''){
 if(stats?.binding!=='static'||stats.same)return '';
 const shoe=kind==='shoe',ratio=stats.depthToHeight;
 const wrong=shoe?(/衣|服|洋装|裙|外套|夹克|和服|dress|shirt|coat|skirt/i.test(filename)||ratio<.7):
  (/鞋|靴|shoe|boot|sneaker|slipper/i.test(filename)||ratio>1.08);
 return wrong?'这件无骨骼模型看起来更像'+(shoe?'衣服':'鞋子')+'，当前按'+(shoe?'鞋子':'衣服')+'试穿。请检查分类和朝向。':'';
}
export async function privateBytes(id){
 const r=await fetch('./garment?id='+encodeURIComponent(id),{cache:'no-store',signal:AbortSignal.timeout(45000)});
 if(!r.ok)throw Error('衣鞋文件已移除或停用。');
 return r.arrayBuffer();
}
const align=(x,a,b,c,d)=>c+(x-a)*(d-c)/(b-a);
const valid=v=>Number.isFinite(v)&&Math.abs(v)<1e5;
function bounds(g){
 g.computeBoundingBox();
 const b=g.boundingBox;
 if(![...b.min.toArray(),...b.max.toArray()].every(valid))throw Error('衣鞋顶点含异常数值。');
 return b;
}
function checkSkin(mesh,home,shoe,pair,used){
 const g=mesh.geometry,src=g.getAttribute(home?'_bones':'skinIndex'),inf=g.getAttribute(home?'_influence':'skinWeight');
 if(!src||!inf||src.itemSize!==4||inf.itemSize!==4)throw Error('请选择有效的四权重蒙皮。');
 const slots=mesh.skeleton?.bones.map(b=>jointSlot(b.name));
 const idx=new Uint8Array(4*src.count),w=new Float32Array(idx.length);
 for(let j=0;j<src.count;j++){
  let total=0;
  for(let k=0;k<4;k++){
   const f=inf.getComponent(j,k),i=src.getComponent(j,k);
   if(!Number.isFinite(f)||f<0||f>1.001)throw Error('权重数值异常，请先归一化。');
   if(f<.00001)continue;
   let slot=home?i:slots?.[i];
   if(!Number.isInteger(slot)||slot<0||slot>14)throw Error('无法映射受力关节 '+(mesh.skeleton?.bones[i]?.name||i)+'。请将权重转给标准人形骨。');
   if(shoe&&![3,4,5,9,10,11].includes(slot))throw Error('鞋子必须只绑定腿和脚。');
   if(shoe&&!pair&&slot>=9)slot-=6;
   if(!shoe&&slot===2&&f>.2)throw Error('检测到头部权重，请只导出衣服，不要包含人物本体。');
   idx[4*j+k]=slot;w[4*j+k]=f;total+=f;if(f>.02)used.add(slot);
  }
  if(total<.8||total>1.2)throw Error('存在没有绑定的顶点或未归一化的权重。');
  for(let k=0;k<4;k++)w[4*j+k]/=total;
 }
 g.setAttribute('skinIndex',new T.BufferAttribute(idx,4));g.setAttribute('skinWeight',new T.BufferAttribute(w,4));
 g.deleteAttribute('_bones');g.deleteAttribute('_influence');
}
// Transfer from a small, bounded field in the template bind space. Empty cells
// inherit the closest occupied wavefront, so a raised hem never gets hip-only weights.
function field(ref,box){
 const r=ref.attributes.position,idx=ref.attributes._bones,w=ref.attributes._influence;
 const nx=52,ny=52,nz=32,N=nx*ny*nz,src=new Int32Array(N).fill(-1),queue=new Int32Array(N),best=new Float32Array(N).fill(5);
 let end=0,at=0;
 const cell=(x,y,z)=>x+nx*(y+ny*z);
 const size=box.getSize(new T.Vector3()),step=new T.Vector3(nx-1,ny-1,nz-1).divide(size);
 const v=new T.Vector3();
 for(let i=0;i<r.count;i++){
  v.fromBufferAttribute(r,i).sub(box.min).multiply(step);
  const x=Math.round(v.x),y=Math.round(v.y),z=Math.round(v.z),k=cell(x,y,z);
  const d=(v.x-x)**2+(v.y-y)**2+(v.z-z)**2;
  if(src[k]<0)queue[end++]=k;
  if(d<best[k]){best[k]=d;src[k]=i}
 }
 function visit(j,i){if(src[j]<0){src[j]=i;queue[end++]=j}}
 while(at<end){
  const k=queue[at++],x=k%nx,y=Math.floor(k/nx)%ny,i=src[k];
  if(x)visit(k-1,i);if(x<nx-1)visit(k+1,i);
  if(y)visit(k-nx,i);if(y<ny-1)visit(k+nx,i);
  if(k>=nx*ny)visit(k-nx*ny,i);if(k<N-nx*ny)visit(k+nx*ny,i);
 }
 const scores=new Float32Array(15);
 return (p,side,I,W,off)=>{
  v.copy(p).sub(box.min).multiply(step);
  const x=Math.min(nx-2,Math.max(0,Math.floor(v.x))),y=Math.min(ny-2,Math.max(0,Math.floor(v.y))),z=Math.min(nz-2,Math.max(0,Math.floor(v.z)));
  const a=T.MathUtils.clamp(v.x-x,0,1),b=T.MathUtils.clamp(v.y-y,0,1),c=T.MathUtils.clamp(v.z-z,0,1);
  scores.fill(0);
  for(let j=0;j<8;j++){
   const index=src[cell(x+(j&1),y+((j>>1)&1),z+(j>>2))],f=(j&1?a:1-a)*(j&2?b:1-b)*(j&4?c:1-c);
   for(let k=0;k<4;k++)scores[idx.getComponent(index,k)]+=f*w.getComponent(index,k);
  }
  let sum=0;
  for(let j=0;j<4;j++){
   let b=0;for(let i=1;i<15;i++)if(scores[i]>scores[b])b=i;
   I[off+j]=side&&b>=3&&b<=5?b+6:b;W[off+j]=scores[b];sum+=scores[b];scores[b]=0;
  }
  for(let j=0;j<4;j++)W[off+j]/=sum;
 };
}
function matchTopology(g,r){
 if(!g.index||!r.index||g.index.count!==r.index.count||g.attributes.position.count!==r.attributes.position.count)return false;
 for(let i=0;i<r.index.count;i++)if(g.index.getX(i)!==r.index.getX(i))return false;
 return true;
}
export async function prepareCloth(buffer,entry){
 const fit=fitting(entry),stats=inspectCloth(new Uint8Array(buffer),fit.kind,fit.pair);
 const native=stats.binding==='home',raw=stats.binding==='static',shoe=isShoe(fit.slot);
 const {template}=await loadModel(buffer);
 let ref,fieldAt;
 try{
  ref=(await loadModel(await modelBytes('./wardrobe/'+fit.slot+'.glb',{signal:AbortSignal.timeout(30000)}))).template;
  const pattern=ref.getObjectByProperty('isMesh',true).geometry,to=bounds(pattern).clone();
  const nodes=[],from=new T.Box3(),parts=[],used=new Set(),materials=new Set();
  template.updateMatrixWorld(true);
  template.traverse(m=>{
   if(!m.isMesh)return;
   if(m.isInstancedMesh||Array.isArray(m.material)||!m.material)throw Error('请将实例和材质分组展开为独立网格。');
   if(materials.has(m.material))m.material=m.material.clone();
   materials.add(m.material);
   const g=m.geometry=m.geometry.clone();
   const position=g.attributes.position;
   if(g.index)for(let j=0;j<g.index.count;j++){
    if(g.index.getX(j)>=position.count)throw Error('网格包含越界顶点索引。');
   }
   if(!native){
    g.applyMatrix4(m.matrixWorld);
    if(m.matrixWorld.determinant()<0){
     if(!g.index)g.setIndex(Array.from({length:position.count},(_,j)=>j));
     const ix=g.index.array;for(let j=0;j<ix.length;j+=3)[ix[j+1],ix[j+2]]=[ix[j+2],ix[j+1]];
    }
   }
   if(fit.turn)g.rotateY(Math.PI);
   from.union(bounds(g));nodes.push(m);
   if(!raw)checkSkin(m,native,shoe,fit.pair,used);
  });
  if(!nodes.length)throw Error('当前场景没有可穿戴的网格。');
  if(!raw&&shoe&&(!used.has(5)&&!used.has(11)||fit.pair&&!(used.has(5)&&used.has(11))))throw Error('左右脚权重与所选的单只或成双模式不符。');
  if(!raw&&!shoe&&(!used.has(0)&&!used.has(1)))throw Error('衣服缺少躯干实际蒙皮权重。');
  if(stats.binding==='mixamo'&&!shoe&&(!used.has(6)||!used.has(12)))throw Error('套装的左右手臂必须都有蒙皮，请保留 LeftArm 和 RightArm。');
  const dim=from.getSize(new T.Vector3()),size=to.getSize(new T.Vector3()),center=to.getCenter(new T.Vector3());
  if(Math.min(...dim.toArray())<1e-6||dim.z<dim.y*.12||dim.x<dim.z*.15||dim.z/dim.y>6||dim.x/dim.y>6||!shoe&&(dim.x/dim.y<.30||dim.z/dim.y>1.4))throw Error('外形比例与所选版型不符，请检查衣鞋分类及 Y 轴方向。');
  if(shoe&&fit.pair&&dim.x/dim.z<.76)throw Error('看起来只有一只鞋，请选择单只镜像。');
  const point=new T.Vector3(),same=raw&&nodes.length===1&&!fit.turn&&!fit.pair&&matchTopology(nodes[0].geometry,pattern);
  const left=new T.Box3(),right=new T.Box3(),middle=(from.min.x+from.max.x)/2;
  if(fit.pair)for(const m of nodes){
   const p=m.geometry.attributes.position;
   for(let i=0;i<p.count;i++){point.fromBufferAttribute(p,i);(point.x<middle?right:left).expandByPoint(point)}
  }
  if(fit.pair&&[left,right].some(b=>b.max.x-b.min.x<dim.x*.1))throw Error('没有识别到分开的两只鞋。');
  const corner=shoe?to.min.y:to.max.y;
  for(const mesh of nodes){
   const g=mesh.geometry,p=g.attributes.position;
   const I=new Uint8Array(p.count*4),W=new Float32Array(I.length);
   for(let i=0;i<p.count;i++){
    point.fromBufferAttribute(p,i);
    if(!valid(point.x)||!valid(point.y)||!valid(point.z))throw Error('衣鞋坐标不合法。');
    const mirror=fit.pair&&point.x<middle;
    const origin=fit.pair?(mirror?right:left):from;
    if(same){
     // Keep edited vertex positions. Transfer only the authored weights.
     for(let j=0;j<4;j++){I[4*i+j]=pattern.attributes._bones.getComponent(i,j);W[4*i+j]=pattern.attributes._influence.getComponent(i,j)}
    }
    if(!native){
     point.set(align(point.x,origin.min.x,origin.max.x,to.min.x,to.max.x),
      align(point.y,from.min.y,from.max.y,to.min.y,to.max.y),align(point.z,from.min.z,from.max.z,to.min.z,to.max.z));
     if(mirror)point.x=to.max.x+to.min.x-point.x;
     if(raw&&!same){fieldAt??=field(pattern,to);fieldAt(point,mirror,I,W,i*4)}
    }else if(mirror)point.x=-point.x;
    point.x=center.x+(point.x-center.x)*fit.width/100;
    point.z=center.z+(point.z-center.z)*fit.depth/100+fit.front/1000;
    point.y=corner+(point.y-corner)*fit.length/100+fit.rise/1000;
    if(mirror)point.x=-point.x;
    p.setXYZ(i,point.x,point.y,point.z);
   }
   if(raw){g.setAttribute('skinIndex',new T.BufferAttribute(I,4));g.setAttribute('skinWeight',new T.BufferAttribute(W,4))}
   if(!g.index)g.setIndex(Array.from({length:p.count},(_,i)=>i));
   g.computeVertexNormals();g.computeBoundingBox();g.computeBoundingSphere();
   parts.push({g,material:mesh.material});
  }
  return {template,parts,stats:{...stats,same,depthToHeight:dim.z/dim.y},pair:fit.pair};
 }catch(e){disposeModel(template);throw e}
 finally{if(ref)disposeModel(ref)}
}
