/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {Quaternion,Vector3,Matrix4} from './vendor/three.mjs';

// Parse data, never instantiate an imported model or resolve a URL. This is
// shared by the local preview and the server, which checks the upload again.
export const maxMotionBytes=32*1024*1024;
const validIndex=i=>Number.isSafeInteger(i)&&i>=0;
function check(ok,msg){if(!ok)throw Error(msg)}
function container(input){
 const bytes=input instanceof ArrayBuffer?new Uint8Array(input):input;
 check(bytes instanceof Uint8Array&&bytes.byteLength>=28,'GLB 动作文件不完整。');
 check(bytes.byteLength<=maxMotionBytes,'动作文件不能超过 32 MiB。');
 const data=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),uint=i=>data.getUint32(i,true);
 check(uint(0)===0x46546c67&&uint(4)===2&&uint(8)===bytes.length,'请使用 glTF 2.0 二进制动画（.glb）。');
 const end=20+uint(12);
 check(uint(16)===0x4e4f534a&&end%4===0&&end+8<=bytes.length&&end<=8*1024*1024,'GLB 的 JSON 描述不完整或过大。');
 let doc;
 try{doc=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(20,end)))}catch{throw Error('无法读取 GLB 动作索引。')}
 check(doc?.asset?.version==='2.0'&&Array.isArray(doc.animations)&&doc.animations.length,'没有动画片段，请在导出时勾选动画。');
 check(doc.animations.length<=256&&Array.isArray(doc.nodes)&&doc.nodes.length<=4096,'动画片段或节点过多，请拆分导出。');
 const len=uint(end),size=doc.buffers?.[0]?.byteLength;
 check(uint(end+4)===0x004e4942&&len%4===0&&end+8+len===bytes.length&&validIndex(size)&&size<=len&&len-size<4&&
  doc.buffers.length===1&&doc.buffers[0].uri==null,'请将动画数据完整嵌入 GLB 的二进制数据块。');
 const clips=doc.animations.map((a,index)=>({index,name:typeof a?.name==='string'&&a.name.trim()?a.name.trim().slice(0,80):'片段 '+(index+1)}));
 return {doc,clips,bin:new DataView(bytes.buffer,bytes.byteOffset+end+8,size)};
}
export function listMotionClips(bytes){return container(bytes).clips}

const recognized=['Spine','Spine1','Spine2','Neck','Head','LeftArm','LeftForeArm','LeftHand','RightArm','RightForeArm','RightHand'];
export function motionJoint(name){
 if(typeof name!=='string')return '';
 const key=name.replace(/^mixamorig\d*[:_]?/i,'').replace(/UpperArm$/i,'Arm').replace(/LowerArm$/i,'ForeArm').toLowerCase();
 return recognized.find(n=>n.toLowerCase()===key)||'';
}
export function motionTarget(joint){return joint==='Neck'?'Head':/^Spine/.test(joint)?'Spine':joint}

function skeleton(nodes){
 const parents=new Int32Array(nodes.length).fill(-1),world=[],identity=new Quaternion();
 const tuple=(v,len)=>Array.isArray(v)&&v.length===len&&v.every(Number.isFinite);
 for(const [i,n] of nodes.entries()){
  check(n&&typeof n==='object'&&(!n.children||Array.isArray(n.children)),'骨骼节点格式无效。');
  for(const j of n.children||[]){
   check(validIndex(j)&&j<nodes.length&&parents[j]===-1,'骨骼层级出现无效或重复的子节点。');
   parents[j]=i;
  }
 }
 function visit(i,depth=0){
  check(depth<=128,'骨骼层级过深或存在循环。');
  if(world[i])return world[i];
  const n=nodes[i],parent=parents[i]<0?null:visit(parents[i],depth+1),matrix=new Matrix4();
  if(n.matrix){
   check(tuple(n.matrix,16),'骨骼静息矩阵无效。');matrix.fromArray(n.matrix);
  }else{
   const {translation:t=[0,0,0],rotation:r=[0,0,0,1],scale:s=[1,1,1]}=n;
   check(tuple(t,3)&&tuple(r,4)&&tuple(s,3)&&Math.abs(Math.hypot(...r)-1)<.02,'请检查骨骼静息旋转与缩放。');
   matrix.compose(new Vector3(...t),new Quaternion(...r).normalize(),new Vector3(...s));
  }
  if(parent)matrix.premultiply(parent.matrix);
  const position=new Vector3(),rotation=new Quaternion(),scale=new Vector3();
  matrix.decompose(position,rotation,scale);
  check(matrix.elements.every(Number.isFinite)&&Number.isFinite(rotation.lengthSq())&&rotation.lengthSq()>.5,'骨骼静息变换无效，请检查模型缩放。');
  return world[i]={name:motionJoint(n.name),parent,matrix,position,rotation:rotation.normalize(),correction:identity};
 }
 for(let i=0;i<nodes.length;i++)visit(i);
 // Match prepareRig's neutral down-arm axes at each joint. Animated positions,
 // including root motion, are intentionally never copied into the resident.
 const down=new Vector3(0,-1,0);
 for(const [i,b] of world.entries()){
  const next=b.name.replace(/(Left|Right)(Arm|ForeArm)$/,(_,side,key)=>side+(key==='Arm'?'ForeArm':'Hand'));
  if(next===b.name)continue;
  const id=nodes[i].children?.find(k=>world[k].name===next);
  if(id==null)continue;
  const axis=world[id].position.clone().sub(b.position);
  if(axis.lengthSq()>1e-12)b.correction=new Quaternion().setFromUnitVectors(axis.normalize(),down);
 }
 for(const b of world)if(b.name.endsWith('Hand'))b.correction=b.parent?.correction||identity;
 return world;
}

function accessor(doc,bin,id,dim){
 const a=validIndex(id)&&doc.accessors?.[id],v=validIndex(a?.bufferView)&&doc.bufferViews?.[a.bufferView];
 check(v&&v.buffer===0&&!v.extensions?.EXT_meshopt_compression&&!a.sparse&&a.componentType===5126&&!a.normalized&&a.type===(dim===1?'SCALAR':'VEC4'),
  '时间与旋转须为未压缩的 FLOAT 标量和 VEC4 四元数，不支持稀疏轨道。');
 const offset=a.byteOffset??0,base=v.byteOffset??0,stride=v.byteStride??4*dim;
 check(validIndex(a.count)&&a.count>=1&&a.count<=12000,'单条轨道须含 1–12000 个关键帧。');
 check([offset,base,stride,v.byteLength].every(validIndex)&&stride>=4*dim&&stride<=252&&!(stride%4||offset%4||base%4)&&
  base+v.byteLength<=bin.byteLength&&offset+(a.count-1)*stride+4*dim<=v.byteLength,'动画轨道长度、步长或偏移无效。');
 return {count:a.count,at:(i,k=0)=>bin.getFloat32(base+offset+stride*i+4*k,true)};
}

export function readMotion(bytes,index=0){
 const {doc,clips,bin}=container(bytes);
 check(validIndex(index)&&index<clips.length,'请选择有效动画片段。');
 const animation=doc.animations[index];
 check(Array.isArray(animation?.channels)&&animation.channels.length<=4096&&Array.isArray(animation.samplers),'动画片段缺少有效轨道。');
 const bones=skeleton(doc.nodes),tracks=[],seen=new Set(),q=new Quaternion(),first=new Quaternion();
 let start=Infinity,end=-Infinity,frames=0,moving=false;
 for(const channel of animation.channels){
  if(channel?.target?.path!=='rotation')continue;
  const node=channel.target.node,b=validIndex(node)&&bones[node];
  check(b,'动画引用了不存在的骨骼节点。');
  if(!b.name)continue;
  check(!seen.has(b.name),'同一骨骼有多条旋转轨道：'+b.name+'。请只导出一套骨架。');seen.add(b.name);
  const sampler=validIndex(channel.sampler)&&animation.samplers[channel.sampler];
  check(sampler&&['LINEAR','STEP'].includes(sampler.interpolation??'LINEAR'),'请将 '+b.name+' 动画烘焙为线性或阶梯插值。');
  const input=accessor(doc,bin,sampler.input,1),output=accessor(doc,bin,sampler.output,4);
  frames+=input.count;
  check(input.count===output.count&&frames<=90000,'关键帧数量不匹配或超过 90000 帧。');
  const left=new Quaternion(),right=b.rotation.clone().invert().multiply(b.correction.clone().invert());
  if(b.parent)left.copy(b.parent.correction).multiply(b.parent.rotation);
  const times=[],rotations=[];
  for(let i=0;i<input.count;i++){
   const t=input.at(i);
   check(Number.isFinite(t)&&t>=0&&(!i||t>times[i-1]),b.name+' 时间必须递增且非负。');
   times.push(t);
   q.set(output.at(i),output.at(i,1),output.at(i,2),output.at(i,3));
   check(Math.abs(q.lengthSq()-1)<.04,b.name+' 存在非单位旋转或无效数值。');
   q.premultiply(left).multiply(right).normalize();
   if(!i)first.copy(q);else if(Math.abs(first.dot(q))<.99999999)moving=true;
   q.toArray(rotations,4*i);
  }
  start=Math.min(start,times[0]);end=Math.max(end,times.at(-1));
  tracks.push({joint:b.name,times,rotations,step:sampler.interpolation==='STEP'});
 }
 check(tracks.length,'未找到兼容的上半身旋转轨道，请检查 Spine、Head 或左右 Arm / ForeArm / Hand。');
 check(moving,'该片段只有静止姿势，请选择含上半身旋转变化的动画。');
 const duration=end-start;
 check(duration>=.099999&&duration<=180,'所选动作时长须在 0.1–180 秒之间。');
 for(const track of tracks)for(let i=0;i<track.times.length;i++)track.times[i]-=start;
 tracks.sort((a,b)=>recognized.indexOf(a.joint)-recognized.indexOf(b.joint));
 return {clip:{duration,tracks},clips,duration,tracks:tracks.length};
}
