/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {walkMotion,walkSpace} from '../web/first-walk.mjs';
import {playerTable,seatPlan,seatWithPlayer,clearTransfer} from '../web/player-seat.mjs';
import {greeting,withinReach} from '../web/player-talk.mjs';
import {seatTarget} from '../web/resident-activity.mjs';
import {starterLayout} from '../web/starter.mjs';
import {distance,reserve} from '../web/roommates.mjs';
const layout=starterLayout(),space=walkSpace(layout),{objects}=space,start=space.start([]);
const plan=(id,claims=[],people=[])=>seatPlan(space,start,id,people,claims);
const table='default-dining-9',chair='default-chair-30',sofa='default-sofa-0';
const tick=(m,keys={},people=[])=>m.step(1/90,keys,people);
function arrive(m){
 let p;
 for(let i=0;i<1800;i++){
  const last=m.position;p=tick(m);
  assert(distance(last,p)<.032,'no discontinuous jump to furniture');
  if(p.stage==='seated')return p;
 }
 assert.fail('failed to sit');
}
test('桌边只找同房间空座，直接点椅子不换到别的座位',()=>{
 for(const name of ['圆角茶几','书桌','电脑桌','dining table','餐台'])assert(playerTable(name));
 for(const name of ['桌垫','椅子','书桌座椅','台灯','桌旗','桌面摆件'])assert(!playerTable(name));
 const occupied=plan(table).target;
 assert.equal(occupied.support.id,chair);
 const next=plan(table,[occupied]).target;
 assert.notEqual(next.support.id,occupied.support.id);
 assert.equal(next.room,'dining');
 assert.match(plan(chair,[occupied]).error,/有人/);
 const claims=objects.filter(o=>o.name.includes('餐椅')).map(o=>seatTarget(objects,o.id));
 assert.match(plan(table,claims).error,/空座/);
 assert.equal(plan('default-desk-14').target.support.id,'default-seat-15');
});
test('玩家预留座位时住户不能抢座，沙发可用另一个空位',()=>{
 const g=seatTarget(objects,chair),target=plan(chair).target;
 for(const owner of ['roommate','primaryResident']){
  assert(!seatWithPlayer(owner,g,{},objects,[],target));
  const one=plan(sofa).target,two=seatWithPlayer(owner,seatTarget(objects,sofa),{},objects,[],one);
  assert(two&&two.sharedSeat!==one.sharedSeat&&distance(one,two)>=.56);
  assert(plan(sofa,[one,two]).error);
 }
 const main=reserve('primary',seatTarget(objects,sofa),{},objects,[]);
 assert.notEqual(plan(sofa,[main],[main]).target.sharedSeat,main.sharedSeat);
});
test('走近、坐下、环顾和起身连续，座高来自实际表面，布局未写入',()=>{
 const before=JSON.stringify(layout),claims=[];
 const m=walkMotion(s=>claims.push(s));m.enter(layout,[]);
 assert.equal(m.sit(chair,[],()=>({y:.418})), '');
 const p=arrive(m);
 assert.equal(p.seatY,.418);assert.equal(p.seatMix,1);
 assert.equal(p.seat,chair);assert.equal(p.active,false);
 m.look(.85,.15);const q=tick(m);
 assert.equal(q.seatYaw,p.seatYaw);assert.equal(q.yaw,p.yaw+.85);
 assert.equal(distance(q,p),0);assert(m.sit(table));
 const anchor=claims[0].anchor;
 m.rise();for(let i=0;i<90;i++)tick(m);
 assert(distance(m.position,anchor)<.0001);
 assert.equal(claims.length,2);assert.equal(claims[1],null);
 assert(space.free(m.position,[]));assert.equal(JSON.stringify(layout),before);
});
test('按键可取消行程并起身，切换视图和布局都会释放座位',()=>{
 let claim;const m=walkMotion(s=>claim=s);m.enter(layout,[]);
 m.sit(sofa);tick(m);tick(m,{right:1});assert(!claim);
 assert.equal(m.sit(chair),'');arrive(m);tick(m,{forward:1});
 for(let i=0;i<90;i++)tick(m);
 assert(!claim);assert.equal(m.sit(chair),'');arrive(m);m.leave();
 assert(!claim&&space.free(m.position,[]));
 m.sit(table);assert(claim);m.enter(layout,[],true);assert(!claim);
});
test('途中遇到住户堵路时停在安全位置，不穿越或强占',()=>{
 assert(!clearTransfer({x:0,z:0},{x:1,z:0},[{x:.48,z:.52}]));
 const msg=[];let claim;const m=walkMotion(s=>claim=s,line=>msg.push(line));m.enter(layout,[]);
 m.sit(chair);
 const blocker={...claim.anchor,motion:'idle'};
 for(let i=0;i<1400&&claim;i++){
  const p=tick(m,{},[blocker]);
  assert(distance(p,blocker)>=.56);
 }
 assert(!claim);assert.match(msg[0],/挡住/);
});
test('附近问候避开休息、离家、洗漱和换装，同桌时识别坐姿',()=>{
 const eye={x:9,z:8,stage:'seated'},p={x:9.8,z:7,motion:'sit'};
 assert(withinReach(eye,p));assert.match(greeting(eye,p),/坐/);
 for(const extra of [{x:15},{x:9,z:3},{motion:'lie'},{motion:'away'},{kind:'wardrobe'},{sleeping:true},{outing:true}]){
  assert(!withinReach(eye,{...p,...extra}));
 }
});
