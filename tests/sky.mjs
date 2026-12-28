/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../web/vendor/three.mjs';
import {sampleSky,skyMotion,starVisibility} from '../web/sky.mjs';
import {celestial} from '../web/celestial.mjs';
import {solarLighting} from '../web/home-light.mjs';
import {createVista} from '../web/vista.mjs';

test('Solar key follows the local sun and warms at both ends of the day',()=>{
 for(const month of [2,5,8,11]){
  const date=new Date(2026,month,21,12);
  assert.deepEqual(sampleSky(date,'real',0),celestial(date));
  const colors=[];
  for(const mode of ['dawn','real','dusk']){
   const state=sampleSky(date,mode,12),v=solarLighting(12,state,'auto','sun',true);
   if(mode!=='real')assert.ok(Math.abs(state.sun[1]-.159)<.001);
   assert.deepEqual(v.slice(0,3),state.sun);
   colors.push(v[11]/v[9]);
  }
  assert.ok(colors[1]>colors[0]&&colors[1]>colors[2]);
 }
});
test('Rocky moon and atmosphere reuse a single texture through weather changes, with no daytime stars',()=>{
 const u={cloud:{value:0}},sky=skyMotion(u);
 const state=celestial(new Date(2026,8,19,22));
 const map=u.atmosphere.value;let released=0;
 map.addEventListener('dispose',()=>released++);
 const weights=[0,.71,.88,1].map(cloud=>{
  u.cloud.value=cloud;sky.set(state);return u.starlight.value;
 });
 assert.ok(weights[0]>.95&&weights[1]<.09&&weights[1]>weights[2]&&weights[2]>weights[3]);
 assert.equal(weights[3],0);
 assert.equal(starVisibility(.5,0),0);
 assert.equal(u.moonLit.value,state.illumination);
 assert.equal(map,u.atmosphere.value);
 sky.dispose();assert.equal(released,1);
});
test('Meteor gaps respect 60–180s of visible clear night and motion preferences',()=>{
 for(const r of [0,.5,1]){
  const u={cloud:{value:0}},sky=skyMotion(u,()=>r),eye={yaw:1.13};
  u.starlight.value=1;
  for(let i=0;i<240+480*r;i++)sky.tick(i/4,eye,false);
  assert.equal(u.streak.value.w,-1);
  sky.tick(60+120*r,eye,false);
  assert.equal(u.streak.value.w,0);assert.ok(u.streak.value.y>.45);
  sky.tick(60.1+120*r,eye,true);
  assert.equal(u.windClock.value,0);assert.equal(u.streak.value.w,-1);
  sky.dispose();
 }
});
test('First-person air stays in one non-pickable batch, weather gates smoke and insects; no overhead dome',()=>{
 const sc=new T.Scene(),vista=createVista(sc);
 const land=sc.children[0],air=land.getObjectByName('Garden air'),dome=land.getObjectByName('Valley sky');
 assert.ok(air.material.forceSinglePass&&dome.userData.movingSky);
 for(const [time,w,kind] of [[12,'sun',1],[23,'sun',2],[19,'rain',0],[23,'snow',0],[23,'rain',-1]]){
  vista.update(true,time>=19?.09:1,time,w);
  vista.tick(220,{yaw:0},false);
  assert.equal(air.visible,kind>=0);
  if(kind>=0)assert.ok(air.material.uniforms.amount.value.getComponent(kind)>0);
  assert.equal(dome.material.uniforms.windClock.value,220);
 }
 vista.update(false);vista.tick(230,null,false);
 assert.equal(land.visible,false);assert.equal(dome.material.uniforms.windClock.value,0);
 vista.dispose();assert.equal(sc.children.length,0);
});

