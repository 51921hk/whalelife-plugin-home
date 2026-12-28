/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {maxModelBytes} from './glb-format.mjs';

const align=n=>Math.ceil(n/4)*4;
const valid=n=>Number.isSafeInteger(n)&&n>=0;
const bytesPerComponent={5120:1,5121:1,5122:2,5123:2,5125:4,5126:4};
const lanes={SCALAR:1,VEC2:2,VEC3:3,VEC4:4};
const getters={5120:'getInt8',5121:'getUint8',5122:'getInt16',5123:'getUint16',5125:'getUint32',5126:'getFloat32'};
function check(ok){
 if(!ok)throw Error('模型数据格式或范围无效，无法安全减面。');
}
function limit(n){
 if(n>maxModelBytes)throw Error('减面副本超过 64 MiB，请先精简模型。');
}
function binary(source,g){
 check(source instanceof Uint8Array&&source.length>=28);
 limit(source.length);
 const header=new DataView(source.buffer,source.byteOffset,source.byteLength);
 const at=28+header.getUint32(12,true),buffer=g.buffers?.[0];
 check(header.getUint32(0,true)===0x46546c67&&header.getUint32(4,true)===2&&header.getUint32(8,true)===source.length&&
  header.getUint32(16,true)===0x4e4f534a&&at%4===0&&at<=source.length&&header.getUint32(at-4,true)===0x004e4942&&
  g.buffers?.length===1&&buffer?.uri===undefined&&valid(buffer.byteLength)&&
  header.getUint32(at-8,true)===align(buffer.byteLength)&&at+align(buffer.byteLength)===source.length);
 return source.subarray(at,at+buffer.byteLength);
}

function encode(g,blocks){
 let length=0;
 for(const [i,bytes] of blocks.entries()){
  const v=g.bufferViews[i];
  v.byteOffset=length;v.byteLength=bytes.length;
  length+=align(bytes.length);
  limit(length);
 }
 g.buffers[0].byteLength=length;
 const json=new TextEncoder().encode(JSON.stringify(g)),size=align(json.length),start=28+size;
 limit(start+length);
 const out=new Uint8Array(start+length),header=new DataView(out.buffer);
 header.setUint32(0,0x46546c67,true);header.setUint32(4,2,true);header.setUint32(8,out.length,true);
 header.setUint32(12,size,true);header.setUint32(16,0x4e4f534a,true);
 out.set(json,20);out.fill(32,20+json.length,20+size);
 header.setUint32(start-8,length,true);header.setUint32(start-4,0x004e4942,true);
 for(const [i,bytes] of blocks.entries())out.set(bytes,start+g.bufferViews[i].byteOffset);
 return out;
}

// Exactly the same source rows must survive in positions, weights, UV sets,
// custom channels and every morph target. Copy raw components (not decoded
// floats) so normalized and quantized values remain bit-for-bit identical.
function vertexStream(a,v,bytes,map,kept,allocate){
 const size=bytesPerComponent[a.componentType],width=lanes[a.type],packed=size*width;
 const offset=a.byteOffset??0,stride=v.byteStride??packed,step=align(packed);
 check(valid(size)&&valid(width)&&valid(stride)&&stride>=packed&&stride<=252&&valid(offset)&&
  stride%size===0&&offset%size===0&&offset+(a.count-1)*stride+packed<=bytes.length);
 const out=allocate(kept*step);
 const data=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 const min=Array(width).fill(Infinity),max=Array(width).fill(-Infinity);
 for(let i=0;i<map.length;i++){
  if(map[i]<0)continue;
  const from=offset+i*stride,to=map[i]*step;
  for(let k=0;k<packed;k++)out[to+k]=bytes[from+k];
  for(let k=0;k<width;k++){
   const n=data[getters[a.componentType]](from+k*size,true);
   check(Number.isFinite(n));
   if(n<min[k])min[k]=n;
   if(n>max[k])max[k]=n;
  }
 }
 a.count=kept;a.byteOffset=0;
 if(a.min||a.type==='VEC3')a.min=min;
 if(a.max||a.type==='VEC3')a.max=max;
 return {out,view:{buffer:0,target:34962,...(step===packed?{}:{byteStride:step})}};
}

function indexStream(indices,map,allocate){
 let min=Infinity,max=-1;
 for(const old of indices){
  const index=map?map[old]:old;
  if(index>max)max=index;
  if(index<min)min=index;
 }
 // 65535 is reserved for primitive restart with UNSIGNED_SHORT.
 const wide=max>=65535,size=wide?4:2;
 const out=allocate(indices.length*size),data=new DataView(out.buffer);
 let at=0;
 for(const old of indices){
  const index=map?map[old]:old;
  if(wide)data.setUint32(at,index,true);else data.setUint16(at,index,true);
  at+=size;
 }
 return {out,view:{buffer:0,target:34963},accessor:{componentType:wide?5125:5123,
  type:'SCALAR',count:indices.length,byteOffset:0,min:[min],max:[max]}};
}

// g is a disposable JSON description of source. Keep accessor/view numbers
// stable, including references from animation samplers, skins and images.
export function packLod(source,g,changes){
 const bin=binary(source,g),views=g.bufferViews,acc=g.accessors;
 check(Array.isArray(views)&&Array.isArray(acc)&&changes instanceof Map&&changes.size>0);
 const blocks=views.map(v=>{
  const start=v.byteOffset??0;
  check(v.buffer===0&&valid(start)&&valid(v.byteLength)&&v.byteLength>0&&start+v.byteLength<=bin.length&&
   !v.extensions?.EXT_meshopt_compression);
  return bin.subarray(start,start+v.byteLength);
 });
 const users=new Uint32Array(views.length),refs=new Uint32Array(acc.length);
 function useView(id){check(valid(id)&&id<views.length);users[id]++}
 for(const a of acc){
  check(!a.sparse&&valid(a.count)&&a.count>0&&a.count<=5000000);
  if(a.bufferView!==undefined)useView(a.bufferView);
 }
 for(const image of g.images||[])if(image.bufferView!==undefined)useView(image.bufferView);
 let allocated=0;
 function allocate(n){limit(allocated+=n);return new Uint8Array(n)}
 function install(id,{out,view}){
  const a=acc[id],old=a.bufferView;
  // Split interleaved data without disturbing any untouched user of a view.
  const index=old!==undefined&&--users[old]===0?old:views.length;
  if(index===old){
   if(views[old].name!==undefined)view.name=views[old].name;
   if(views[old].extras!==undefined)view.extras=views[old].extras;
  }
  a.bufferView=index;views[index]=view;blocks[index]=out;
 }
 const groups=new Map(),owner=new Map(),fixed=new Set();
 function protect(id){if(id!==undefined)fixed.add(id)}
 for(const skin of g.skins||[])protect(skin.inverseBindMatrices);
 for(const animation of g.animations||[])for(const s of animation.samplers){protect(s.input);protect(s.output)}
 for(const node of g.nodes||[])for(const id of Object.values(node.extensions?.EXT_mesh_gpu_instancing?.attributes||{}))protect(id);
 let total=0,matched=0;
 for(const mesh of g.meshes)for(const p of mesh.primitives){
  const pos=p.attributes?.POSITION,n=acc[pos]?.count;
  check(valid(pos)&&n&&!p.extensions?.KHR_draco_mesh_compression);
  if(!groups.has(pos))groups.set(pos,{n,attrs:new Set(),items:[],locked:false});
  const group=groups.get(pos);
  for(const attrs of [p.attributes,...p.targets||[]])for(const id of Object.values(attrs)){
   const a=acc[id];
   check(valid(id)&&a?.count===n);
   if(owner.has(id)&&owner.get(id)!==pos)fixed.add(id);
   owner.set(id,pos);group.attrs.add(id);
   if(a.bufferView===undefined||!Object.hasOwn(lanes,a.type)||a.extensions||views[a.bufferView]?.extensions)group.locked=true;
  }
  if(p.indices!==undefined){
   check(valid(p.indices)&&acc[p.indices]?.type==='SCALAR');
   refs[p.indices]++;
  }
  if(!changes.has(p)){group.locked=true;continue}
  const indices=changes.get(p);
  check((p.mode??4)===4&&indices instanceof Uint32Array&&indices.length>0&&indices.length%3===0&&
   indices.length<=acc[p.indices??pos].count&&(total+=indices.length)<=4500000);
  for(const index of indices)check(index<n);
  group.items.push({p,indices});matched++;
 }
 check(matched===changes.size);
 let scanned=0;
 for(const {n,attrs,items,locked} of groups.values()){
  if(!items.length)continue;
  // A changed part can share a stream with an untouched part or the same
  // UV/weight accessor with a different position domain. Preserve those
  // rows rather than changing what another draw or animation will read.
  let map;
  if(!locked&&![...attrs].some(id=>fixed.has(id)||refs[id])&&(scanned+=n*attrs.size)<=maxModelBytes){
   map=new Int32Array(n).fill(-1);
   for(const {indices} of items)for(const index of indices)map[index]=0;
   let kept=0;
   for(let i=0;i<n;i++)if(map[i]===0)map[i]=kept++;
   if(kept===n)map=null;
   else for(const id of attrs){
    const a=acc[id],v=a.bufferView;
    install(id,vertexStream(a,views[v],blocks[v],map,kept,allocate));
   }
  }
  for(const {p,indices} of items){
   const stream=indexStream(indices,map,allocate),old=p.indices;
   if(old!==undefined&&--refs[old]===0&&!owner.has(old)&&!fixed.has(old)&&!acc[old].extensions&&!views[acc[old].bufferView]?.extensions){
    Object.assign(acc[old],stream.accessor);delete acc[old].normalized;
   }else{p.indices=acc.length;acc.push(stream.accessor)}
   install(p.indices,stream);
  }
 }
 return encode(g,blocks);
}
