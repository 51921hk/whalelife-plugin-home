/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../web/vendor/three.mjs';
import {starterLayout} from '../web/starter.mjs';
import {movementKey,walkPreferences} from '../web/first-person.mjs';
import {escapeHold,escapeDuration,lookDelta,lockedLook} from '../web/first-controls.mjs';
import {walkMotion,walkSpace,roomName,stepRadius,nearAction,interactions} from '../web/first-walk.mjs';
import {trimHead} from '../web/first-body.mjs';
import {projectScreen} from '../web/tv-panel.mjs';

const layout=starterLayout(),space=walkSpace(layout);
const near=(a,b,tolerance=1e-6)=>assert.ok(Math.abs(a-b)<tolerance,a+' vs '+b);
test('第一视角默认无模型，只保存模型库 ID 与有限的视线高度',()=>{
 assert.deepEqual(walkPreferences(),{model:'',bob:true,height:1.56});
 assert.equal(walkPreferences({model:'../my-avatar.glb',height:NaN}).model,'');
 assert.equal(walkPreferences({model:'default'}).model,'default');
 const id='1c'.repeat(32);
 assert.deepEqual(walkPreferences({model:id,bob:false,height:10}),{model:id,bob:false,height:1.86});
 assert.equal(walkPreferences({height:-2}).height,1);
});
test('聊天、输入法、快捷键和弹窗不会带动行走',()=>{
 assert.ok(movementKey({code:'KeyW'}));
 assert.ok(movementKey({code:'ArrowUp'}));
 for(const opt of [{ctrlKey:true},{metaKey:true},{altKey:true},{isComposing:true},{defaultPrevented:true},{code:'KeyZ'}])
  assert.equal(movementKey({code:'KeyW',...opt}),false);
 for(const name of ['#home-chat','textarea','input','select','dialog','[contenteditable]']){
  assert.equal(movementKey({code:'KeyA',target:{closest:s=>s.split(',').includes(name)}}),false);
 }
});
test('第一视角从玄关出门下台阶再进屋，站位跟随地面且无存档写入',()=>{
 const before=JSON.stringify(layout),p=space.start([]);
 assert.equal(roomName(p),'玄关');
 const outside=space.move(p,0,4.1,[]);
 assert.ok(outside.z>14.4);
 assert.equal(roomName(outside),'庭院');
 assert.ok(space.floor(outside.x,outside.z)<-.1);
 assert.ok(space.floor(12.18,12.83)>-.025);
 const back=space.move(outside,0,-4.1,[]);
 near(back.x,p.x);near(back.z,p.z);
 assert.equal(JSON.stringify(layout),before);
});
test('长步不能穿餐桌、墙或推开的门扇尖端，门中线可以通过',()=>{
 assert.ok(stepRadius>=.28);
 const wall=space.move({x:12,z:7},4,0,[]);
 assert.ok(wall.x<12.7&&wall.x>12);
 assert.equal(roomName(space.move({x:12,z:5.35},4,0,[])),'主卧');
 const table=space.move({x:12,z:6.67},-5,0,[]);
 assert.ok(table.x>10&&table.x<12);
 const leaf=space.move({x:11.698,z:10.46},0,3,[]);
 assert.ok(leaf.z>10.5&&leaf.z<11.2);
 assert.ok(space.move(leaf,0,-.15,[]).z<leaf.z);
});
test('与住户留出间距，起点被占自动找空位，可从过近位置退出',()=>{
 const p=space.start([]),q={x:p.x,z:p.z-1};
 const hit=space.move(p,0,-3,[q]);
 assert.ok(hit.z-q.z>=.56&&hit.z<p.z);
 const saved=space.start([p],p);
 assert.ok(Math.hypot(saved.x-p.x,saved.z-p.z)>.58);
 const close={x:p.x,z:p.z-.36};
 assert.equal(space.move(p,0,-.2,[close]).z,p.z);
 assert.ok(space.move(p,0,.2,[close]).z>p.z);
});
test('抬头低头角度有界，起步有轻晃，停止或减少动态效果立即稳定',()=>{
 const m=walkMotion();assert.ok(m.enter(layout,[null,{motion:'away',x:12.18,z:10.52}]));
 m.look(-.49,-10);const start=m.step(0,{},[]);
 near(start.pitch,-1.445);
 const frames=Array.from({length:90},()=>m.step(1/90,{forward:1},[]));
 assert.ok(frames.some(p=>Math.abs(p.bounce)>.018&&Math.abs(p.sway)>.01));
 near(frames.at(-1).x,start.x);assert.ok(start.z-frames.at(-1).z>1.34);
 const still=m.step(1/90,{forward:1},[],false);
 assert.ok(!still.roll&&!still.bounce&&!still.sway);
 m.stop();m.look(0,20);
 const end=m.step(1/90,{},[]);
 near(end.pitch,1.3);near(end.z,still.z);
 assert.ok(!end.active&&!end.amount);
 assert.ok(m.enter(layout,[]));near(m.position.z,end.z);
 assert.ok(m.enter(layout,[],true));near(m.position.z,start.z);
});
test('身体只在私有实例裁掉遮挡镜头的网格，原始几何体不变',()=>{
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute([0,0,0,1,0,0,0,.1,0,1,1,0],3));
 g.setIndex([0,1,2,2,1,3]);
 const player=new T.Mesh(g),resident=new T.Mesh(g);
 trimHead(player,.8);
 assert.notEqual(resident.geometry,player.geometry);
 assert.deepEqual([...player.geometry.index.array],[0,1,2]);
 assert.deepEqual([...resident.geometry.index.array],[0,1,2,2,1,3]);
});
test('侧看电视时，透视投影四角均落在屏幕，背面不可见',()=>{
 const camera=new T.PerspectiveCamera(69,1.5,.038,64),stage={clientWidth:1200,clientHeight:800};
 camera.position.set(1.4,1.6,2.8);camera.lookAt(0,1,0);camera.updateMatrixWorld();
 const pose={center:new T.Vector3(0,1,0),right:new T.Vector3(1,0,0),up:new T.Vector3(0,.6,0),normal:new T.Vector3(0,0,1)};
 const {w,h,transform}=projectScreen(pose,camera,stage,()=>false);
 const matrix=new T.Matrix4().fromArray(transform.slice('matrix3d('.length,-1).split(',').map(Number));
 for(const x of [0,w])for(const y of [0,h]){
  const pt=new T.Vector3(x,y,0).applyMatrix4(matrix);
  const screen=new T.Vector3(x?1:-1,1+(y?-.6:.6),0).project(camera);
  near(pt.x,(1+screen.x)*600);near(pt.y,(1-screen.y)*400);
 }
 pose.normal.negate();assert.equal(projectScreen(pose,camera,stage,()=>false),null);
});

test('收起氛围面板后焦点留在 summary 也能立即开门或行走',()=>{
 for(const code of ['KeyW','KeyF']){
  const panel=open=>({closest:s=>s.split(',').some(k=>k==='#home-atmosphere'||open&&k==='#home-atmosphere[open]')});
  assert(movementKey({code,target:panel(false)}));
  assert(!movementKey({code,target:panel(true)}));
 }
});

test('第一视角 · 短按、焦点丢失均撤销退出，长按只退出一次',()=>{
 let callback,ms,progress=0,exits=0;
 const timer={setTimeout(f,n){callback=f;ms=n;return 0},clearTimeout(id){assert.equal(id,0);callback=null}};
 const hold=escapeHold(()=>exits++,on=>{progress+=on?1:-1},timer);
 hold.start();hold.start();assert.equal(progress,1);assert.equal(ms,escapeDuration);
 assert.ok(ms>=800&&ms<=1000);
 hold.cancel();hold.cancel();assert.equal(callback,null);assert.equal(progress,0);assert.equal(exits,0);
 hold.start();callback();hold.cancel();assert.equal(progress,0);assert.equal(exits,1);
});

test('第一视角 · 鼠标直控用相对位移，平滑后方向不受帧率影响',()=>{
 for(const fps of [30,60,90,144]){
  let x=250,y=-130,yaw=0,pitch=0;
  for(let frame=0;frame<fps;frame++){
   const d=lookDelta(x,y,1/fps);
   if(frame===0)assert.ok(d.x>0&&d.x<250&&d.y<0);
   x=d.x;y=d.y;yaw+=d.yaw;pitch+=d.pitch;
  }
  near(yaw,-.65);near(pitch,.299);
 }
 assert.equal(lookDelta(250,0,0,true).x,0);
});

test('第一视角 · 快捷找人落点保持同房及安全间距，隐私空间和缺席不瞬移',()=>{
 const w=walkMotion(),q={x:12.18,z:10.52,yaw:Math.PI,motion:'idle'};
 assert.ok(w.enter(layout,[q]));
 assert.equal(w.find(0,[q]),'');
 const p=w.step(0,{},[q]);
 assert.equal(roomName(p),roomName(q));assert.ok(Math.hypot(p.x-q.x,p.z-q.z)>.58);
 near(Math.atan2(Math.sin(p.yaw),Math.cos(p.yaw)),Math.atan2(p.x-q.x,p.z-q.z));
 for(const absent of [{...q,motion:'away'},null,{...q,x:8,z:1}]){
  assert.ok(w.find(0,[absent]));near(w.position.x,p.x);near(w.position.z,p.z);
 }
});

test('第一视角 · F 键按实际位置区分信箱、院门与对面饮品机',()=>{
 const at=(x,z,gate=false)=>nearAction({x,z},[],[],false,gate)?.type;
 assert.equal(at(10.74,17.2,true),'mail');
 assert.equal(at(12.18,17.2,true),'gate');
 assert.equal(at(10,31),'vending');
 assert.equal(at(10,21.2),undefined);
 assert.equal(at(12,26.5),undefined);
});

test('第一视角 · 同室递饮品，未携带、隔墙、远处、睡觉不提示；家具按表面距离检测',()=>{
 const p={x:12.4,z:5},a={x:13.2,z:5},b={x:10.5,z:5};
 assert.equal(nearAction(p,[a,b],[],false,false),null);
 assert.deepEqual(nearAction(p,[a,b],[],true,false),{type:'give',other:true});
 for(const q of [a,{...b,x:9.95},{...b,motion:'lie'},{...b,motion:'away'},{...b,kind:'wardrobe'},{...b,kind:'shoes'},{...b,outing:true},{...b,kind:'bathroom'}])assert.equal(nearAction(p,[q],[],true,false),null);
 const item={...layout.items[0],id:'t',x:11,z:5,rotation:0,device:'tv'};
 const targets=interactions({...layout,items:[item]});
 assert.equal(nearAction(p,[],targets,false,false)?.type,'tv');
 assert.equal(nearAction(a,[],targets,false,false),null);
});

test('锁鼠上下限 · 不接收单次回中尖峰，回转和水平环顾仍即时生效',()=>{
 for(const fps of [30,60,90,144])for(const sign of [-1,1])for(const instant of [false,true]){
  const mouse=lockedLook(),limit=sign<0?1.3:-1.445;
  let pitch=limit,yaw=0;
  function frame(){
   const v=mouse.take(1/fps,instant,pitch);
   if(v){pitch+=v.pitch;yaw+=v.yaw}
  }
  mouse.push(0,sign*20,0,pitch);frame();
  assert.equal(mouse.push(0,-sign*440,9,pitch),false);frame();
  mouse.push(5,sign*20,17,pitch);
  for(let i=0;i<fps;i++)frame();
  near(pitch,limit);assert.ok(Math.abs(yaw+.013)<.0001);
  mouse.push(0,-sign*3,35,pitch);frame();
  assert.ok((pitch-limit)*sign>0,'反向微调第一帧就应移动');
 }
});
test('锁鼠上下限 · 保留连续快速反向输入，解锁后不继承待确认位移',()=>{
 for(const sign of [-1,1]){
  const mouse=lockedLook(),p=sign<0?1.30:-1.445;
  mouse.push(0,sign*12,0,p);mouse.take(.016,true,p);
  mouse.push(0,-sign*144,10,p);
  mouse.push(0,-sign*86,24,p);
  near(mouse.take(.016,true,p).pitch,sign*230*.0023);
  mouse.push(0,sign*16,110,p);
  mouse.push(0,-sign*180,121,p);
  mouse.reset();
  assert.equal(mouse.take(.016,false,p),null);
  mouse.push(0,-sign*104,131,p);
  near(mouse.take(.016,true,p).pitch,sign*104*.0023);
 }
});
test('锁鼠 · 中段快速转头不受边界过滤影响，同一帧已到顶也可识别反向尖峰',()=>{
 const mouse=lockedLook();
 mouse.push(0,10,0,0);mouse.push(0,-250,8,0);
 near(mouse.take(1/90,true,0).pitch,240*.0023);
 mouse.reset();
 mouse.push(0,-50,110,1.20);mouse.push(0,362,119,1.20);
 near(mouse.take(1/90,true,1.20).pitch,.10);
});

test('锁鼠 · 先猛后缓的斜向甩鼠保留两轴完整行程，四档帧率一致',()=>{
 for(const fps of [30,60,90,144])for(const sign of [-1,1]){
  const start=sign<0?1.3:-1.445,mouse=lockedLook();
  let yaw=0,pitch=start,t=0;
  const events=[[0,0,12],[8,200,-144],[16,64,-35],[24,25,-18],[32,7,-7]];
  for(let f=0;f<fps;f++){
   while(events.length&&events[0][0]<=t){
    const [at,x,y]=events.shift();mouse.push(x,sign*y,at,pitch);
   }
   const v=mouse.take(1/fps,false,pitch);
   if(v){yaw+=v.yaw;pitch+=v.pitch}
   t+=1000/fps;
  }
  near(yaw,-296*.0026);near(pitch,start+sign*204*.0023);
 }
});
test('锁鼠 · 上下限同一帧先越界再回调，不积压上一方向的移动',()=>{
 for(const sign of [-1,1])for(const instant of [true,false]){
  const p=sign<0?1.30:-1.445,mouse=lockedLook();
  mouse.push(0,145*sign,1,p);
  mouse.push(0,-15*sign,4,p);
  const v=mouse.take(1/90,instant,p);
  assert.ok(v.pitch*sign>0);
  if(instant)near(v.pitch,15*sign*.0023);
 }
});
test('锁鼠 · 限位反向尖峰后继续向边界推动，或暂停后正常甩动',()=>{
 for(const sign of [-1,1]){
  const p=sign<0?1.30:-1.445,mouse=lockedLook();
  mouse.push(0,sign*19,0,p);
  mouse.push(124,-sign*440,5,p);
  mouse.push(0,sign*19,11,p);
  assert.equal(mouse.take(.01,false,p),null);
  mouse.push(320,-sign*208,220,p);
  const v=mouse.take(.01,true,p);
  near(v.pitch,sign*208*.0023);near(v.yaw,-320*.0026);
 }
});
