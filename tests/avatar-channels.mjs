/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../web/vendor/three.mjs';
import {channelName,avatarChannels} from '../web/avatar-channels.mjs';
import {residentExpression} from '../web/resident-expression.mjs';
import {jointNames,checkResident,checkResidentLod} from '../web/model-rules.mjs';

function rig(...groups){
 const root=new T.Group();
 for(const name of ['Head','Spine','LeftArm','LeftForeArm']){
  const b=new T.Bone();b.name=name;root.add(b);
 }
 const parts=groups.map(names=>{
  const m=new T.Mesh();
  m.morphTargetDictionary=Object.fromEntries(names.map((n,i)=>[n,i]));
  m.morphTargetInfluences=names.map(()=>0);root.add(m);
  return m;
 });
 const read=(name,j=0)=>parts[j].morphTargetInfluences[parts[j].morphTargetDictionary[name]];
 return {root,parts,read};
}
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,[a,b].join(' vs '));
const idle={x:2,z:2,motion:'idle',yaw:0};
const interact=(a,p,blink=0,x=0,y=0,smile=0,poke=0)=>a.face(blink,x,y,smile,poke,p,1/90,0,0,0);
const fabric=['Hair_Sway','HemSway','Drawstring.L','Drawstring.R'];

test('自定义 · 分件键顺序不一致时保持眉眼、嘴和配件同步，未知键保留',()=>{
 const {root,parts,read}=rig(['Blink','Smile','Worry','Extra'],['Worry','Smile','Blink']);
 parts[0].morphTargetInfluences[3]=.61;
 const a=avatarChannels(root);
 for(const [key,n] of [['blink','Blink'],['smile','Smile'],['worry','Worry']]){
  a.preview(key);close(read(n),1);close(read(n,1),1);
 }
 a.reset();close(read('Extra'),.61);close(read('Smile',1),0);
 assert.equal(channelName('record'),undefined);
 assert.equal(channelName('my:Cord_R'),'cordR');
 assert.equal(channelName('company_CordL'),'cordL');
 assert.equal(channelName('眨眼'),'blink');
 assert.equal(channelName('Blink.Left'),'blinkL');
});
test('自定义 · 单个可用通道无需眨眼，空白模型与无效索引安全回退',()=>{
 const {root,parts,read}=rig(['mouthSmileRight']);
 parts[0].morphTargetDictionary.Blink=34;
 const a=avatarChannels(root);assert.equal(a.face.canBlink,false);
 interact(a,idle,0,0,0,.83);close(read('mouthSmileRight'),.83);
 assert.equal(parts[0].morphTargetInfluences.length,1);
 assert.equal(avatarChannels(rig(['unknown']).root).face,null);
 assert.equal(avatarChannels(rig().root).body,null);
});
test('自定义 · 左右注视及上下看与眼睑互斥，单眼眨眼不叠加超限',()=>{
 const {root,read}=rig(['LookL','LookR','LookUp','LookDown','Blink','Wink','Star']);
 const a=avatarChannels(root);
 interact(a,idle,0,.9,-.9);
 assert.ok(read('LookL')>.6&&read('LookDown')>.6);close(read('LookR'),0);close(read('LookUp'),0);
 interact(a,idle,0,-1,1);assert.ok(read('LookR')>.6&&read('LookUp')>.6);close(read('LookL'),0);
 for(let i=0;i<51;i++)interact(a,{...idle,hello:true},.4,1,1);
 close(read('Wink'),.6);close(read('Blink'),.4);close(read('LookL'),0);
 a.face(1,0,0);close(read('Blink'),1);close(read('Wink'),0);close(read('Star'),0);
});
test('自定义 · 双眼独立内外转和左右眼睑命名',()=>{
 const {root,read}=rig(['eyeLookInLeft','eyeLookOutLeft','eyeLookOutRight','eyeLookInRight','EyeBlinkLeft','EyeBlinkRight']);
 const a=avatarChannels(root);a.preview('wink');close(read('EyeBlinkLeft'),1);close(read('EyeBlinkRight'),0);
 interact(a,idle,0,.5);
 close(read('eyeLookInRight'),.39);close(read('eyeLookOutLeft'),.39);close(read('eyeLookInLeft'),0);close(read('eyeLookOutRight'),0);
});
test('自定义 · 有眼骨时补齐缺少的视线轴，无累积旋转',()=>{
 const {root}=rig(['LookL','LookR']);
 const eye=new T.Bone();eye.name='Eye.L';root.add(eye);
 const a=avatarChannels(root);
 for(let i=0;i<180;i++)interact(a,idle,0,1,1);
 close(eye.rotation.y,0);close(eye.rotation.x,-.76*.22);
 a.reset();close(eye.rotation.x,0);
});
test('自定义 · 戳脸、等开饭、打招呼和礼物均能触发匹配表情',()=>{
 const {root,read}=rig(['Surprised','Stern','Worried','Star','Smile','Blink','Wink']);
 const a=avatarChannels(root);
 interact(a,{...idle,touchAge:.42},0,0,0,0,.9);close(read('Surprised'),1);
 interact(a,{...idle,touchAge:1.1},0,0,0,0,1);close(read('Stern'),.6);close(read('Surprised'),0);
 interact(a,{...idle,motion:'sit',age:2.6,waitMeal:true});close(read('Worried'),.55);
 interact(a,{...idle,touchAge:.5,touch:{gift:true}},1,0,0,1);
 close(read('Star'),1);close(read('Blink'),0);assert.ok(read('Smile')>0);
 interact(a,idle);close(read('Star'),0);
});
test('自定义 · 走路、转身和停步回弹有界，两侧绳不同相，同侧配件一致',()=>{
 for(const fps of [30,60,90,144]){
  const {root,read}=rig(fabric,['Drawstring.R','Drawstring.L']);
  const a=avatarChannels(root);
  const peak=[0,0,0,0],residual=[0,0,0,0];let split=0;
  for(let i=0;i<4*fps;i++){
   const t=i/fps,active=t<2;
   a.body({...idle,motion:active?'walk':'idle',phase:13*t,effort:1},1/fps,Math.min(t,2));
   close(read('Drawstring.L'),read('Drawstring.L',1));close(read('Drawstring.R'),read('Drawstring.R',1));
   split=Math.max(split,Math.abs(read('Drawstring.L')-read('Drawstring.R')));
   fabric.forEach((name,k)=>{
    const val=Math.abs(read(name));assert.ok(val<.85);
    if(active)peak[k]=Math.max(peak[k],val);else residual[k]=Math.max(residual[k],val);
   });
  }
  assert.ok(peak.every(v=>v>.15)&&residual.every(v=>v>.015)&&split>.03);
  for(const n of fabric)assert.ok(Math.abs(read(n))<.0001);
 }
});
test('自定义 · 两个住户或第一视角不串值，切视角、位移突跳、长帧不残留',()=>{
 const x=rig(fabric),y=rig(fabric),a=avatarChannels(x.root),b=avatarChannels(y.root);
 for(const jump of ['reset','teleport','gap']){
  for(let j=0;j<12;j++)a.body({...idle,motion:'walk',phase:1,effort:1},1/60,1);
  assert.ok(Math.abs(x.read(fabric[0]))>.1);close(y.read(fabric[0]),0);
  if(jump==='reset')a.reset();else a.body({...idle,x:jump==='teleport'?12:2},jump==='gap'?.7:.016,1);
  for(const key of fabric)close(x.read(key),0);
 }
 assert.notEqual(a.body,b.body);
});
test('自定义 · 接入原有相机追踪、闭眼微笑与睡眠，减少动态时清除形变',()=>{
 const {root,read}=rig(['Blink','Smile','LookL','LookR','Sway','Breeze','Cord']);
 const a=avatarChannels(root),expr=residentExpression(root,a.face);
 const pose=(p,reduced=false)=>{expr.restore();expr.step(p,1/90,0,{az:.60,el:.2,active:true},reduced)};
 let high=0;
 for(let i=0;i<80;i++){
  pose(idle);high=Math.max(high,read('LookL'));
 }
 assert.ok(high>.1);
 pose({...idle,touch:{kind:'pat',side:1},touchAge:.6});close(read('Smile'),1);close(read('Blink'),1);
 for(let i=0;i<20;i++)pose({...idle,motion:'walk',phase:1,effort:1});
 assert.ok(Math.abs(read('Breeze'))>.1);
 pose(idle,true);close(read('Breeze'),0);close(read('Smile'),0);
 pose({...idle,motion:'lie',sleeping:true});close(read('Blink'),1);
 expr.reset();close(read('Blink'),0);
});

test('自定义 · 微小视线漂移不会使静止发梢或衣绳抖动，抬头仍可带动发梢',()=>{
 const {root,read}=rig(['Sway','Cord','LookL']);
 const a=avatarChannels(root);
 for(let i=0;i<210;i++){
  a.face(0,.65,0,0,0,idle,1/90,0,.04*Math.sin(i/50),0,0);
  close(read('Sway'),0);close(read('Cord'),0);
 }
 assert.ok(read('LookL')>.4);
 for(let i=0;i<17;i++)a.face(0,0,0,0,0,idle,1/90,0,0,0,-.018*i);
 assert.ok(Math.abs(read('Sway'))>.05);
});

// A self-contained, synthetic skinned triangle. Repartitioning the meshes
// and changing joint order must not change the identity of the bindings.
function lodSample(edit=()=>{}){
 const nodes=jointNames.map(name=>({name,children:[]}));
 for(const chain of [[0,1,2],[1,3,4,5],[0,6,7,8],[1,9,10,11],[0,12,13,14]]){
  for(let i=1;i<chain.length;i++)nodes[chain[i-1]].children.push(chain[i]);
 }
 const skin={joints:nodes.map((_,i)=>i),inverseBindMatrices:3};
 nodes.push({mesh:0,skin:0});
 const primitive={attributes:{POSITION:0,JOINTS_0:1,WEIGHTS_0:2},targets:[{POSITION:4}]};
 const mesh={extras:{targetNames:['Blink']},primitives:[primitive]};
 const bin=Buffer.alloc(132+64*skin.joints.length);
 const accessors=[],bufferViews=[];
 function add(byteOffset,byteLength,componentType,type,count=3){
  accessors.push({bufferView:bufferViews.length,type,count,componentType});
  bufferViews.push({buffer:0,byteOffset,byteLength});
 }
 add(0,36,5126,'VEC3');add(36,12,5121,'VEC4');add(48,48,5126,'VEC4');
 add(96,64*skin.joints.length,5126,'MAT4',skin.joints.length);add(bin.length-36,36,5126,'VEC3');
 bin.writeFloatLE(1,12);bin.writeFloatLE(1,28);
 for(let i=0;i<3;i++)bin.writeFloatLE(1,48+i*16);
 const matrix=new T.Matrix4().toArray();
 for(const i of skin.joints){
  for(const [j,x] of matrix.entries())bin.writeFloatLE(x,96+64*i+4*j);
  bin.writeFloatLE(i,96+64*i+48);
 }
 const doc={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0,nodes.length-1]}],meshes:[mesh],nodes,
  skins:[skin],accessors,bufferViews,buffers:[{byteLength:bin.length}]};
 edit(doc,bin);
 const json=Buffer.from(JSON.stringify(doc)),size=Math.ceil(json.length/4)*4;
 const file=Buffer.alloc(28+size+bin.length,32);
 for(const [i,k] of [0x46546c67,2,file.length,size,0x4e4f534a].entries())file.writeUInt32LE(k,i*4);
 json.copy(file,20);file.writeUInt32LE(bin.length,20+size);file.writeUInt32LE(0x004e4942,24+size);bin.copy(file,28+size);
 return file;
}
test('精度档按骨骼与形态键名称匹配，支持重排关节、拆分网格和微小导出误差',()=>{
 const split=lodSample((doc,bin)=>{
  doc.meshes.push(structuredClone(doc.meshes[0]));
  doc.scenes[0].nodes.push(doc.nodes.length);doc.nodes.push({mesh:1,skin:0});
  doc.nodes[0].matrix=new T.Matrix4().makeTranslation(.000001,0,0).toArray();
  doc.nodes[1].name='mixamorig:Spine';
  doc.skins[0].joints.splice(0,2,1,0);
  for(let i=0;i<3;i++)bin[36+i*4]=1;
  bin.writeFloatLE(1,96+48);bin.writeFloatLE(.000001,96+64+48);
 });
 const reduced=lodSample();
 const slice=Buffer.concat([Buffer.from([7]),reduced]).subarray(1);
 assert.deepEqual(checkResidentLod(split.buffer,new Uint8Array(slice.buffer,slice.byteOffset,slice.length)),checkResident(reduced));
 assert.equal(checkResidentLod(reduced,split).triangles,2);
});
test('精度档拒绝父级、静置姿势、逆绑定矩阵或表情不匹配，指出具体原因',()=>{
 const original=lodSample();
 for(const [mutate,reason] of [
  [d=>{d.nodes[1].children.shift();d.nodes[3].children.push(2)},/Head.*父级/],
  [d=>Object.assign(d.nodes[2],{matrix:new T.Matrix4().toArray(),translation:[0,1,0]}),/同时使用矩阵/],
  [d=>{d.nodes[2].rotation=[0,1,0,0]},/Head.*静置姿势/],
  [(d,b)=>b.writeFloatLE(4,96+48),/Hips.*逆绑定矩阵/],
  [d=>d.meshes[0].extras.targetNames=['Smile'],/缺少形态键.*Blink/],
  [d=>d.meshes[0].extras.targetNames=[],/形态键名称/],
  [d=>d.nodes[2].name='Other',/缺少关节.*Head/]
 ])assert.throws(()=>checkResidentLod(original,lodSample(mutate)),reason);
});
test('精度档验证实际蒙皮数据，两份文件的错误均会阻止绑定',()=>{
 const original=lodSample();
 for(const [mutate,reason] of [
  [(d,b)=>b[36]=100,/不存在的关节/],
  [(d,b)=>b.writeFloatLE(NaN,48),/蒙皮权重/],
  [(d,b)=>b.writeFloatLE(0,48),/未绑定/],
  [d=>d.accessors[3].byteOffset=4,/逆绑定矩阵/],
  [d=>d.accessors[1].type='VEC3',/关节索引/],
  [d=>d.bufferViews[2].byteStride=8,/蒙皮权重/],
  [d=>d.images=[{uri:'external.png'}],/嵌入贴图/]
 ]){
  const malformed=lodSample(mutate);
  assert.throws(()=>checkResidentLod(original,malformed),reason);
  assert.throws(()=>checkResidentLod(malformed,original),reason);
 }
});

test('精度档支持交错存储的归一化权重，骨架父容器可改名但不可缩放',()=>{
 const withWrapper=(name,scale,packed)=>lodSample((d,bin)=>{
  d.scenes[0].nodes[0]=d.nodes.length;
  d.nodes.push({name,scale:[scale,scale,scale],children:[0]});
  if(!packed)return;
  Object.assign(d.accessors[2],{componentType:5121,normalized:true,byteOffset:4});
  d.bufferViews[2].byteStride=12;
  bin.fill(0,48,96);
  for(let i=0;i<3;i++)bin[48+12*i+4]=255;
 });
 const base=withWrapper('Original',1,false);
 assert.equal(checkResidentLod(base,withWrapper('Daily',1,true)).joints,15);
 assert.throws(()=>checkResidentLod(base,withWrapper('Daily',2,true)),/父级变换/);
});
