/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {inspectGlb} from './glb-format.mjs';
import {checkResident,checkResidentLod} from './model-rules.mjs';
import {packLod} from './lod-pack.mjs';

const fraction=[1,.70,.45,.25],maxError=[0,.003,.008,.018];
const valid=n=>Number.isSafeInteger(n)&&n>=0;
const format='请用标准内嵌的三角网格 GLB，关闭压缩和稀疏导出，或手动添加精度档。';
const bad='模型顶点或索引数据无效，无法安全减面。';
const large='当前网格过于复杂，请先拆分或精简模型，再试自动减面。';
const getters={5120:'getInt8',5121:'getUint8',5122:'getInt16',5123:'getUint16',5125:'getUint32',5126:'getFloat32'};
const widths={SCALAR:1,VEC2:2,VEC3:3,VEC4:4};
function streams(g,bytes){
 const data=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 const start=28+data.getUint32(12,true),buffer=g.buffers?.[0];
 if(g.buffers?.length!==1||buffer.uri!==undefined||!valid(buffer.byteLength)||start>bytes.length||
    data.getUint32(start-4,true)!==0x004e4942||data.getUint32(start-8,true)+start!==bytes.length||
    buffer.byteLength>bytes.length-start||g.accessors.some(a=>a.sparse)||
    g.bufferViews.some(v=>v.extensions?.EXT_meshopt_compression||v.extensions?.KHR_meshopt_compression))
  throw Error(format);
 let scanned=0;
 return (id,type,count)=>{
  const a=g.accessors[id],v=g.bufferViews[a?.bufferView];
  if(!valid(id)||!a||!valid(a.bufferView)||v?.buffer!==0||a.type!==type||a.count!==count)throw Error(bad);
  const t=a.componentType,size=t<=5121?1:t<=5123?2:4,stride=v.byteStride??widths[type]*size;
  const base=v.byteOffset??0,offset=a.byteOffset??0;
  if(![5120,5121,5122,5123,5125,5126].includes(t)||![base,offset,stride,v.byteLength].every(valid)||
     stride<widths[type]*size||stride%size||(base+offset)%size||base+v.byteLength>buffer.byteLength||
     offset+(count-1)*stride+widths[type]*size>v.byteLength)throw Error(bad);
  if((scanned+=count*widths[type])>48000000)throw Error(large);
  const read=data[getters[t]].bind(data),at=start+base+offset;
  const divisor=a.normalized?({5120:127,5121:255,5122:32767,5123:65535})[t]:1;
  if(!divisor)throw Error(bad);
  return (i,k=0)=>{
   const value=read(at+i*stride+k*size,true);
   if(!Number.isFinite(value)||Math.abs(value)>1e12)throw Error(bad);
   return a.normalized?Math.max(-1,value/divisor):value;
  };
 };
}

function geometry(g,part,read){
 if((part.mode??4)!==4||part.extensions?.KHR_draco_mesh_compression)throw Error(format);
 const a=part.attributes,n=g.accessors[a.POSITION]?.count;
 if(!n||!valid(n))throw Error(bad);
 const indexed=part.indices!==undefined,id=part.indices;
 const total=indexed?g.accessors[id]?.count:n;
 if(!total||!valid(total)||total%3||indexed&&(![5121,5123,5125].includes(g.accessors[id].componentType)||g.accessors[id].normalized))throw Error(bad);
 // The 64 MiB input may expand into several dense float streams and a WASM
 // working set. Limit the peak per draw, not the total across all materials.
 if(n>500000||total>3000000)throw Error(large);
 const index=indexed?read(id,'SCALAR',total):i=>i;
 const indices=new Uint32Array(total);
 for(let i=0;i<total;i++){
  const j=index(i);if(j>=n)throw Error(bad);
  indices[i]=j;
 }
 const pos=read(a.POSITION,'VEC3',n),positions=new Float32Array(n*3);
 for(let i=0;i<n;i++)for(let k=0;k<3;k++)positions[3*i+k]=pos(i,k);
 const locked=new Uint8Array(n);
 // Do not discard the moving part of a smile, blink or other authored shape.
 for(const target of part.targets||[]){
  if(target.POSITION===undefined)continue;
  const delta=read(target.POSITION,'VEC3',n);
  for(let i=0;i<n;i++)if(delta(i)||delta(i,1)||delta(i,2))locked[i]=1;
 }
 const channels=[],weights=[];
 for(const [semantic,type,weight] of [['NORMAL','VEC3',.20],['TEXCOORD_0','VEC2',.55],['TEXCOORD_1','VEC2',.35]]){
  if(a[semantic]===undefined)continue;
  const value=read(a[semantic],type,n);
  for(let k=0;k<widths[type];k++){channels.push(i=>value(i,k));weights.push(weight)}
 }
 // The four joint slots can occur in any order. Measure actual joint influence
 // changes along an edge instead of comparing the slot numbers as coordinates.
 if(a.JOINTS_0!==undefined&&a.WEIGHTS_0!==undefined){
  const joint=read(a.JOINTS_0,'VEC4',n),weight=read(a.WEIGHTS_0,'VEC4',n);
  const dominant=new Uint32Array(n),strength=new Float32Array(n);
  for(let i=0;i<n;i++)for(let k=0;k<4;k++){
   const w=weight(i,k);
   if(w<0||w>1.0001)throw Error(bad);
   if(w>strength[i]){strength[i]=w;dominant[i]=joint(i,k)}
  }
  for(let e=0;e<total;e++){
   const i=indices[e],j=indices[e%3===2?e-2:e+1];
   if(dominant[i]!==dominant[j]&&strength[i]+strength[j]>1.42)locked[i]=locked[j]=1;
  }
  channels.push(i=>strength[i]);weights.push(.15);
 }
 const stride=weights.length,attributes=new Float32Array(n*stride);
 for(let i=0;i<n;i++)for(let k=0;k<stride;k++)attributes[i*stride+k]=channels[k](i);
 return {indices,positions,attributes,weights,locked};
}

export async function reduceLod(source,level,progress=()=>{}){
 if(![1,2,3].includes(level))throw Error('请选择有效的精度档。');
 const input=source instanceof Uint8Array?source:new Uint8Array(source);
 const originalStats=checkResident(input),g=inspectGlb(input);
 const read=streams(g,input);
 progress(14,'检查原版网格…');
 const {MeshoptSimplifier:engine}=await import('./vendor/meshopt_simplifier.mjs');
 if(!engine.supported)throw Error('浏览器不支持本机减面，请手动添加 GLB 文件。');
 await engine.ready;
 const changes=new Map();
 let done=0,last=0;
 for(const m of g.meshes)for(const part of m.primitives){
  const {indices,positions,attributes,weights,locked}=geometry(g,part,read);
  const faces=indices.length/3;
  const percent=20+Math.floor(55*done/originalStats.triangles);
  if(percent!==last){progress(percent,'保留轮廓和表情，正在减面…');last=percent}
  done+=faces;
  // Keep small details and do not collapse open edges between materials.
  if(faces<96)continue;
  const target=3*Math.max(64,Math.round(faces*fraction[level]));
  const [reduced]=engine.simplifyWithAttributes(indices,positions,3,attributes,weights.length,weights,locked,target,maxError[level],['LockBorder']);
  if(reduced.length>=3&&reduced.length<indices.length)changes.set(part,reduced);
 }
 if(!changes.size)throw Error('原版已经很精简，或没有可安全合并的面。请手动添加 GLB 文件。');
 // This optional exporter hint encodes polygon membership in triangle order.
 // It is no longer true once edge collapse has changed the index stream.
 for(const key of ['extensionsUsed','extensionsRequired'])if(g[key]?.includes('FB_ngon_encoding')){
  g[key]=g[key].filter(name=>name!=='FB_ngon_encoding');
  if(!g[key].length)delete g[key];
 }
 for(const m of g.meshes)for(const p of m.primitives)if(p.extensions?.FB_ngon_encoding){
  delete p.extensions.FB_ngon_encoding;
  if(!Object.keys(p.extensions).length)delete p.extensions;
 }
 progress(80,'整理顶点和贴图…');
 const bytes=packLod(input,g,changes);
 progress(93,'核对骨骼、蒙皮和表情…');
 const stats=checkResidentLod(input,bytes);
 if(stats.triangles>=originalStats.triangles)throw Error('面数没有减少，请手动添加 GLB 文件。');
 return {bytes,stats,originalStats};
}
