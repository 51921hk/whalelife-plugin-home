/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../web/vendor/three.mjs';
import {createVista} from '../web/vista.mjs';
import {walkMotion} from '../web/first-walk.mjs';
import {starterLayout} from '../web/starter.mjs';

function setup(t){
 const scene=new T.Scene(),feedback=[],vista=createVista(scene,()=>{},s=>feedback.push(s));
 const pair=scene.getObjectByName('Courtyard gate'),gate=vista.gate;
 const eye={x:12.18,z:17.0};
 let time=0,released=0;
 pair.geometry.addEventListener('dispose',()=>released++);
 t.after(()=>{vista.dispose();assert.equal(released,1)});
 const advance=(a,b)=>{for(let i=0;i<40;i++)gate.step(time+=1000/90,eye,a,b)};
 return {pair,gate,eye,advance,feedback};
}

test('Two sliding panels share one village material, move off the path and remain clickable from either side',t=>{
 const {pair,gate,eye,advance}=setup(t);
 assert.ok(pair.userData.movingDoor&&!pair.castShadow);
 assert.equal(pair.material,pair.parent.material);
 const staticVersion=pair.parent.geometry.attributes.position.version;
 const pos=pair.geometry.attributes.position,closed=pos.array.slice();
 assert.ok(pos.count>0&&Math.max(...pair.geometry.index.array)<pos.count);
 const ray=(x,z)=>new T.Ray(new T.Vector3(x,.45,z),new T.Vector3(0,0,Math.sign(18.50-z)));
 assert.equal(gate.fraction,0);assert.equal(gate.open,false);
 assert.ok(gate.near(eye)&&!gate.near({x:12.18,z:10.1}));
 for(const z of [17.0,19.8])assert.ok(Number.isFinite(gate.hit(ray(12.34,z))));
 gate.toggle();
 gate.step(55,eye);assert.ok(gate.fraction>0&&gate.fraction<.5);
 advance();assert.equal(gate.fraction,1);
 for(const z of [17.0,19.8]){
  assert.equal(gate.hit(ray(12.34,z)),Infinity);
  assert.ok(Number.isFinite(gate.hit(ray(13.37,z))));
 }
 for(let i=0;i<pos.count;i++)assert.ok(Math.abs(pos.getX(i)-12.18)>.74);
 const v=pos.version;
 advance();assert.equal(pos.version,v);
 gate.toggle();advance();
 assert.deepEqual(pos.array,closed);assert.equal(pair.parent.geometry.attributes.position.version,staticVersion);
});

test('04 | anti-pinch then overhead closes the gate, returning on the original side of the actual leaves',t=>{
 const {gate,eye,advance,feedback}=setup(t),layout=starterLayout();
 for(const stop of [18.05,18.25,18.42,18.65]){
  const walk=walkMotion(undefined,undefined,gate);
  assert.ok(walk.enter(layout,[]));
  walk.look(Math.PI-.49,0);
  eye.z=17.0;gate.toggle();advance();
  for(let i=0;i<610&&walk.position.z<stop;i++)walk.step(1/90,{forward:1},[]);
  eye.z=walk.position.z;
  assert.ok(eye.z>=stop&&eye.z<stop+.02);
  advance();gate.toggle();advance();assert.equal(gate.fraction,1);
  walk.leave();gate.step(10000,null);
  assert.equal(gate.fraction,0);
  assert.ok(walk.enter(layout,[]));
  assert.ok(stop<18.50?walk.position.z<=17.74:walk.position.z>=18.88);
  assert.ok(Math.abs(walk.position.z-stop)<1);
 }
 assert.equal(feedback.length,4);
});

test('Gate holds for the player and both residents, then automatically closes after the last crossing',t=>{
 const {gate,eye,advance,feedback}=setup(t);
 gate.toggle();advance();
 eye.z=17.96;advance();gate.toggle();advance();
 assert.equal(feedback.length,1);assert.equal(gate.fraction,1);
 eye.z=19.4;
 const a={x:12.2,z:18.61,motion:'idle'},b={x:12.12,z:17.94,motion:'walk'};
 advance(a,b);advance(null,b);assert.equal(gate.fraction,1);
 advance();assert.equal(gate.fraction,0);
 for(const z of [17.25,19.62]){
  advance(null,{x:12.18,z,motion:'walk'});assert.equal(gate.fraction,1);
  advance(null,{x:12.18,z:18.52,motion:'away'});assert.equal(gate.fraction,0);
 }
 advance({x:12.18,z:17.25,motion:'idle'});assert.equal(gate.open,false);
});
