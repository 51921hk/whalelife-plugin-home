/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../web/vendor/three.mjs';
import {starterLayout} from '../web/starter.mjs';
import {movementKey,walkPreferences} from '../web/first-person.mjs';
import {walkMotion,walkSpace,roomName,stepRadius} from '../web/first-walk.mjs';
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
