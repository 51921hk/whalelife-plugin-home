/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {starterLayout} from '../web/starter.mjs';
import {movementKey} from '../web/first-person.mjs';
import {walkSpace,walkMotion,roomName} from '../web/first-walk.mjs';
import {streetLoop} from '../web/street-map.mjs';
import {household} from '../web/household.mjs';
import {resident} from '../web/resident.mjs';
import {switchRuntime} from '../web/home-runtime.mjs';
import {track} from '../web/resident-stride.mjs';

const near=(a,b,epsilon=1e-6)=>assert.ok(Math.abs(a-b)<epsilon,a+' vs '+b);
const gatePoint=z=>({x:12.18,z});
test('院门双向互锁，门扇移开后玄关到对面街区再回家，只有斑马线可以过街',()=>{
 const layout=starterLayout(),before=JSON.stringify(layout),gate={fraction:0},space=walkSpace(layout,gate);
 let p=space.start([]);
 assert.equal(roomName(p),'玄关');
 assert.equal(space.safe(p,gatePoint(24),[]),false);
 p=space.move(p,0,16,[]);
 assert.ok(p.z>17.70&&p.z<=17.74);
 gate.fraction=.95;
 assert.deepEqual(space.move(p,0,4,[]),p);
 gate.fraction=1;
 p=space.move(p,0,19.72-p.z,[]);
 assert.equal(roomName(p),'南街人行道');
 const side=space.move(p,-3,0,[]);
 assert.ok(side.x<10);
 assert.ok(space.move(side,0,-6,[]).z>18.17);
 assert.ok(space.move(side,0,6,[]).z<21.97);
 p=space.move(p,0,25-p.z,[]);
 assert.equal(roomName(p),'南街斑马线');
 near(space.floor(p.x,p.z),-.22);
 p=space.move(p,0,31-p.z,[]);
 assert.equal(roomName(p),'南街人行道');
 near(space.floor(p.x,p.z),-.122);
 gate.fraction=0;
 p=space.move(p,0,-16,[]);
 assert.ok(p.z>=18.88&&p.z<18.91);
 gate.fraction=1;
 p=space.move(p,0,10.52-p.z,[]);
 near(p.z,10.52);assert.equal(roomName(p),'玄关');
 assert.equal(JSON.stringify(layout),before);
});
test('第一视角顺走、逆走住户街区全环线，站定住户 56 cm 保护与闭门恢复',()=>{
 const gate={fraction:1},space=walkSpace(starterLayout(),gate);
 for(const d of [1,-1]){
  const [origin,...route]=streetLoop(d);
  let p=origin;
  for(const q of route){
   p=space.move(p,q.x-p.x,q.z-p.z,[]);
   near(p.x,q.x);near(p.z,q.z);
  }
 }
 const person=gatePoint(20.0),blocked=space.move(gatePoint(15.12),0,8,[person]);
 assert.ok(person.z-blocked.z>=.56&&person.z-blocked.z<.59);
 assert.ok(space.move(gatePoint(19.6),0,-.2,[person]).z<19.6);
 assert.deepEqual(space.move(gatePoint(19.6),0,.2,[person]),gatePoint(19.6));
 gate.fraction=0;
 for(const z of [18.03,18.25,18.42,18.44,18.499,18.501,18.65]){
  const q=space.start([],gatePoint(z));
  assert.ok(z<18.50?q.z<=17.74:q.z>=18.88);
  near(q.x,12.18,.65);
 }
 const crowd=[gatePoint(17.71),gatePoint(17.09)];
 const inside=space.start(crowd,gatePoint(18.42));
 assert.ok(inside.z<17.74&&space.free(inside,crowd));
});
test('90 Hz 第一视角按键穿门，退出重回保留街区位置，室外不能越墙坐室内椅',()=>{
 assert.ok(movementKey({code:'KeyF'}));
 assert.equal(movementKey({code:'KeyF',ctrlKey:true}),false);
 assert.equal(movementKey({code:'KeyF',target:{closest:s=>s.includes('input')}}),false);
 const layout=starterLayout(),gate={fraction:0},walk=walkMotion(undefined,undefined,gate);
 assert.ok(walk.enter(layout,[]));
 walk.look(Math.PI-.49,0);
 const run=n=>{for(let i=0;i<n;i++)walk.step(1/90,{forward:1},[])};
 run(515);assert.ok(walk.position.z>17.70&&walk.position.z<=17.74);
 gate.fraction=1;run(95);
 const p=walk.position;
 assert.equal(roomName(p),'南街人行道');
 assert.match(walk.sit('any'),/院门/);
 walk.leave();assert.ok(walk.enter(layout,[]));assert.deepEqual(walk.position,p);
 walk.leave();assert.ok(walk.enter(layout,[],true));assert.equal(roomName(walk.position),'玄关');
});
test('站定玩家阻挡院门时，独居、双人双方均保留真实外出轨迹，玩家离开即恢复',async()=>{
 const original={window:globalThis.window,document:globalThis.document,localStorage:globalThis.localStorage,fetch:globalThis.fetch};
 const now=Date.now;
 let ms=now();
 Date.now=()=>ms;
 try{
  for(const who of ['solo','primary','guest']){
   globalThis.window=new EventTarget();globalThis.document=new EventTarget();
   document.getElementById=()=>({value:'afternoon'});
   globalThis.localStorage={getItem:()=>null,setItem(){},removeItem(){}};
   globalThis.fetch=async url=>Response.json(url.endsWith('household')?
    {scale:.87,mode:who==='solo'?'visit':'home',visit:'away',outfit:7,shoe:1}:url.endsWith('presence')?
    {sleep:'awake',location:'主卧',activity:'休息'}:{events:[],revision:1});
   switchRuntime(true);
   const main=resident(()=>{}),home=household(main,()=>{});
   try{
    const layout=starterLayout(),route=who==='guest'?home:main;
    await Promise.all([main.initial,home.ready]);
    main.layout(layout);home.setup(layout);home.member.ready();
    const path=[gatePoint(17.26),gatePoint(19.72)],keys=track(path,0,0,.82);
    const leg={path,keys,wear:{outfit:7,shoe:1},target:{...path[1],kind:'outing',outing:true,pose:'idle'},duration:keys.at(-1).t,pause:0};
    route.remote({kind:'outing',id:'gate',elapsed:0,legs:[leg]});
    const player=gatePoint(18.34);
    home.setPlayerPoint(player);home.advance();
    for(let i=0;i<360;i++){
     ms+=11;home.advance();
     const p=route.sample();
     assert.ok(Math.hypot(p.x-player.x,p.z-player.z)>=.56,who+' overlap');
    }
    assert.ok(route.sample().waitingForPlayer,who);
    assert.equal(route.ticket().id,'gate');
    assert.ok(route.ticket().elapsed<leg.duration);
    home.setPlayerPoint(null);
    for(let i=0;i<360;i++){ms+=11;home.advance()}
    near(route.sample().z,19.72);
    assert.ok(!route.sample().waitingForPlayer);
   }finally{switchRuntime(false)}
  }
 }finally{
  Date.now=now;
  for(const [key,value] of Object.entries(original))if(value===undefined)delete globalThis[key];else globalThis[key]=value;
 }
});

test('Expanded grounds · the player can circle the unchanged exterior and walk the west and east lawns',()=>{
 const layout=starterLayout(),before=JSON.stringify(layout),space=walkSpace(layout,{fraction:1});
 let p=space.start([]);
 for(const [x,z] of [[12.18,15.98],[-1.88,15.98],[-1.88,9.44],[-1.88,-.98],[21.8,-.98],[21.8,15.92],[12.18,15.92]]){
  const q=space.move(p,x-p.x,z-p.z,[]);
  near(q.x,x);near(q.z,z);assert.equal(roomName(q),'庭院');
  near(space.floor(q.x,q.z),z===9.44?-.09:x===12.18?-.185:-.2);
  p=q;
 }
 for(const q of [{x:-4.19,z:-1.03},{x:24.02,z:15.76},{x:-4.18,z:14.85},{x:-.19,z:7.21},{x:20,z:6.1}])assert(!space.free(q,[]));
 const foot={x:-2.55,z:9.88},resume=space.start([foot],foot);
 assert.ok(resume&&resume.x<-.18&&space.free(resume,[foot]));
 const cross=space.move(p,0,31.44-p.z,[]);
 for(const x of [-9.5,29.7]){
  const q=space.move(cross,x-cross.x,0,[]);
  near(q.x,x);near(q.z,31.44);assert.equal(roomName(q),'南街人行道');
 }
 assert.equal(JSON.stringify(layout),before);
});

test('Expanded grounds · boundary feedback is local to the blocked edge and rate limited',()=>{
 const messages=[],walk=walkMotion(undefined,msg=>messages.push(msg),{fraction:1});
 walk.enter(starterLayout(),[]);walk.look(Math.PI-.49,0);
 // Walk straight along the crossing and stop at the outer garden wall.
 for(let i=0;i<1600;i++)walk.step(1/90,{forward:1},[]);
 assert.equal(messages.length,1);assert.match(messages[0],/院墙/);
 assert(walk.position.z>32&&walk.position.z<32.97);
});
