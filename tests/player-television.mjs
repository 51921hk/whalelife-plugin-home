/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from '../web/vendor/three.mjs';
import {walkMotion} from '../web/first-walk.mjs';
import {screenView} from '../web/first-person.mjs';
import {starterLayout} from '../web/starter.mjs';
import {playerAudience,viewingPolicy} from '../web/television.mjs';
import {changeRoom} from '../room.ts';

const sofa='default-sofa-0',id='default-tv-2',session='d'.repeat(32);
test('A channel change preserves the approach, transfer, seat and eye position but removing the sofa releases it',()=>{
 const layout=starterLayout(),claims=[],m=walkMotion(claim=>claims.push(claim));
 assert(m.enter(layout,[]));assert.equal(m.sit(sofa),'');
 changeRoom(layout,{type:'tv-open',id,session});
 const phases=new Set();
 for(let i=0;i<1800;i++){
  const p=m.step(1/90,{},[]);
  assert.equal(p.seat,sofa);
  if(phases.has(p.stage))continue;
  phases.add(p.stage);
  const video='local-video:'+String(phases.size).repeat(36);
  changeRoom(layout,{type:'tv-tune',id,session,video});
  assert(m.sync(layout,[]));
  const next=m.step(0,{},[]);
  assert.equal(next.stage,p.stage);assert.equal(next.seat,sofa);
  assert.equal(next.seatY,p.seatY);
  assert(Math.hypot(next.x-p.x,next.z-p.z)<.001);
  assert.equal(claims.length,1);
  if(p.stage==='seated')break;
 }
 assert.deepEqual([...phases],['approach','sitting','seated']);
 layout.items=layout.items.filter(x=>x.id!==sofa);
 assert(m.sync(layout,[]));assert.equal(claims.at(-1),null);
 assert.equal(m.step(0,{},[]).seat,undefined);
});
test('A seated player alone keeps the screen on until standing, without protecting a remote TV',()=>{
 const layout=starterLayout(),policy=viewingPolicy();
 policy.set(session,true);
 let now=0;
 for(const stage of ['approach','sitting','seated']){
  const watching=playerAudience({seat:sofa,stage},layout,id);
  assert(watching);
  for(let i=0;i<20;i++)assert(!policy.due('playing',watching,false,now+=1000));
 }
 for(const p of [null,{seat:sofa,stage:'rising'},{seat:'default-seat-15',stage:'seated'},{seat:'unknown',stage:'seated'}]){
  assert(!playerAudience(p,layout,id));
 }
 for(let i=0;i<6;i++)assert(!policy.due('playing',false,false,now+=1000));
 assert(policy.due('playing',false,false,now+1000));
});
test('Screen framing uses the seated eye, fits portrait and landscape, and rejects the back face',()=>{
 const eye={x:1,y:1.2,z:9},screen={center:new Vector3(6,1.52,9),normal:new Vector3(-1,0,0),right:new Vector3(0,0,1.33),up:new Vector3(0,.75,0)};
 const wide=screenView(eye,screen,1.55),tall=screenView(eye,screen,.48);
 assert.equal(wide.yaw,-Math.PI/2);assert(wide.pitch>0&&wide.pitch<.1);
 assert(wide.fov>=22&&wide.fov<tall.fov&&tall.fov<=79);
 assert.deepEqual(eye,{x:1,y:1.2,z:9});
 assert.equal(screenView({...eye,x:7},screen,1.55),null);
 // A custom wall-mounted screen almost overhead must not chase an unreachable pitch.
 assert.equal(screenView({...eye,x:5.99},screen,1.55).pitch,1.30);
});
