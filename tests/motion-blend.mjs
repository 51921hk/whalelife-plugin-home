/*! SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as T from '../web/vendor/three.mjs';
import {decodeBank,createMotion,motionSlot} from '../web/motion-blend.mjs';
import {motionFixture} from './helpers/rig-fixture.mjs';
import {rigControl,limitsFor} from '../web/resident-rig.mjs';
import {track,stride} from '../web/resident-stride.mjs';
import {gestures} from '../web/motion-gestures.mjs';
const glb=fs.readFileSync(new URL('../web/models/大肥鱼.glb',import.meta.url));
const json=JSON.parse(glb.toString('utf8',20,20+glb.readUInt32LE(12)));
const {anatomy,actor,template}=motionFixture(json);
const rig=rigControl(template,anatomy.ankle);
const poses=gestures(template,()=>.43);
const path=new URL('../web/motion-bank.json',import.meta.url);
const joints=['Hips','Spine','Head',...['Left','Right'].flatMap(s=>['Shoulder','Arm','ForeArm','Hand','Thigh','Calf','Foot'].map(n=>s+n))];
const sample=Buffer.alloc(2*(1+4*joints.length)*31);
for(let f=0;f<31;f++)for(let j=0;j<joints.length;j++)sample.writeInt16LE(32767,(f*(joints.length*4+1)+4*(j+1))*2);
const raw={schema:1,fps:30,joints,clips:{walk:{samples:31,frames:sample.toString('base64')},idle:{samples:2,frames:'!'}}};
const test=decodeBank(raw);
assert.deepEqual([...test.keys()],['walk']);
// A partial library must return optional collar bones to bind on fallback.
const partial=createMotion(anatomy,test,1.48);
partial.sample({motion:'walk',pace:.8},500,.5);
const clavicle=anatomy.bones.get('LeftShoulder');
if(clavicle)clavicle.rotation.z=.04;
partial.sample({motion:'idle'},1000,.5);
partial.overlay({motion:'idle'});
assert.equal(partial.slot,'procedural');
assert.equal(partial.weight,0);
if(clavicle)assert(clavicle.quaternion.angleTo(new T.Quaternion())<1e-7);
const loaded=fs.existsSync(path),clips=loaded?decodeBank(JSON.parse(fs.readFileSync(path))):test;
if(loaded)assert(clips.size>0&&clips.size<=10);
for(const c of clips.values()){
 assert.equal(c.tracks.length,18);
 assert.deepEqual(c.tracks.filter(t=>!t.name.endsWith('.quaternion')).map(t=>t.name),['Hips.position[y]']);
 assert(c.validate());
}
assert.equal(motionSlot({motion:'sit',watchTV:true},true),'talk');
assert.equal(motionSlot({motion:'idle',greeting:true,age:.6}),'wave');
assert.equal(motionSlot({motion:'sit',transfer:.5,leaving:true}),'up');
assert.equal(motionSlot({motion:'sit',kind:'desk',label:'电脑'}),'type');
assert.equal(motionSlot({motion:'idle',age:25}),'stretch');
const cap=createMotion(anatomy,clips,1.48),key=track([{x:5,z:2},{x:5,z:6},{x:6,z:6}],0,1.57,.8);
const bind=new Map([...anatomy.bones].map(([n,b])=>[n,b.position.clone()]));
let time=0,peak=0;
const vec=new T.Vector3(),e=new T.Euler();
function check(p){
 time+=1000/90;
 actor.position.set(p.x||0,.003,p.z||0);actor.rotation.y=p.yaw||0;
 rig.restore();const sampled=cap.sample(p,time,1/90);
 if(p.feet)rig.walk(p,actor,sampled);else rig.relax(p);
 cap.overlay(p);poses.apply(p,actor,time/1000,cap);rig.finish(!p.feet&&p.motion!=='sit');
 for(const [n,b] of anatomy.bones){
  if(n!=='Hips')assert(b.position.equals(bind.get(n)),n);
  const lim=limitsFor(n);if(!lim)continue;
  e.setFromQuaternion(b.quaternion,'ZYX');
  for(const [i,r] of lim.entries())assert([e.x,e.y,e.z][i]>=r[0]-1e-6&&[e.x,e.y,e.z][i]<=r[1]+1e-6,n);
 }
 p.feet?.forEach((foot,i)=>{
  if(foot.swing)return;
  anatomy.bones.get(i?'RightFoot':'LeftFoot').getWorldPosition(vec);
  peak=Math.max(peak,Math.hypot(vec.x-foot.x,vec.z-foot.z,vec.y-.003-anatomy.ankle*1.48));
 });
}
for(let t=0;t<key.at(-1).t;t+=1/90)check({motion:'walk',...stride(key,t)});
assert(peak<.002,'planted foot drift '+peak);
for(const kind of ['idle','down','sofa','talk','desk','meal','phoneRead','up','cook','shoes','groom','sleep','meet','rest']){
 for(let i=0;i<160;i++){
  const sit=['down','sofa','talk','desk','meal','phoneRead','up'].includes(kind);
  const p={kind,motion:sit?'sit':kind==='sleep'?'lie':'idle',label:kind==='desk'?'电脑':'',handset:kind==='phoneRead'?kind:'',leaving:kind==='up',transfer:kind==='up'?1-i/160:kind==='down'?i/160:1,watchTV:kind==='talk',age:i/90+(kind==='rest'?24:0)};
  check(p);
 }
}
console.log('Motion clips',clips.size,'maximum support ankle error (m)',peak,'slot',cap.slot);

import {cueTalk,clearTalk,talking} from '../web/watch-gesture.mjs';
cueTalk([{speaker:'guest',line:'Hi'},{line:'Hello'}],'guest',100);
assert(talking(true,150)&&!talking(false,150));
assert(talking(false,2900)&&!talking(true,2900));
clearTalk();assert(!talking(false,2900));
