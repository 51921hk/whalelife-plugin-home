/*! SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {springRig} from '../web/resident-spring.mjs';
import assert from 'node:assert/strict';
import * as T from '../web/vendor/three.mjs';
import {softAngle,limitsFor} from '../web/resident-rig.mjs';
import {boxDistance,nearestFurniture} from '../web/resident-contact.mjs';
for(const name of ['Hips','Spine','Head',...['Left','Right'].flatMap(prefix=>['Arm','ForeArm','Hand','Thigh','Calf','Foot'].map(s=>prefix+s))]){
 for(const [lo,hi] of limitsFor(name)){
  assert.equal(softAngle(0,lo,hi),0);
  let last=-Infinity;
  for(let i=0;i<=1200;i++){
   const wanted=lo+(hi-lo)*(i/400-1),angle=softAngle(wanted,lo,hi);
   assert(angle>=lo-1e-10&&angle<=hi+1e-10&&angle>=last-1e-10);last=angle;
  }
  if(hi===lo)continue;
  // Verify continuous velocity at the entrance to the damping region.
  const width=(hi-lo)*.125,e=width*1e-4;
  for(const boundary of [lo+width,hi-width]){
   const slope=(softAngle(boundary+e,lo,hi)-softAngle(boundary-e,lo,hi))/(2*e);
   assert(Math.abs(slope-1)<.001);
  }
 }
}
const p=new T.Vector3(),n=new T.Vector3(),phi=.72;
const cabinet={id:'wood',x:3,z:2,y:.15,h:.78,w:2,d:.6,c:Math.cos(phi),s:Math.sin(phi)};
p.set(3+cabinet.c*1.04,.6,2+cabinet.s*1.04);
assert(Math.abs(boxDistance(p,cabinet,n)-.04)<1e-8);
assert(n.distanceTo(new T.Vector3(cabinet.c,0,cabinet.s))<1e-8);
p.set(3,.91,2);
assert(Math.abs(nearestFurniture(p,[cabinet],.2,n)+.02)<1e-8);assert.equal(n.y,1);
assert.equal(nearestFurniture(p,[cabinet],.2,n,'wood'),.2);
p.y=1.4;assert.equal(nearestFurniture(p,[cabinet],.2,n),.2);
console.log('15 joint envelopes, continuous damping, rotated furniture side, top and support exclusion passed.');

import {motionFixture} from './helpers/rig-fixture.mjs';
const bytes=fs.readFileSync(new URL('../web/models/大肥鱼.glb',import.meta.url));
assert.equal(createHash('sha256').update(bytes).digest('hex'),'e7ed74aa1ceb7f50e397ed5ba421d694bf96cba7c1ecd68adca6dc1ef970cedc');
const doc=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)));
assert.equal(doc.skins[0].joints.length,50);
assert.equal(doc.meshes.flatMap(m=>m.primitives).flatMap(p=>p.targets||[]).length,0);
assert(!doc.animations?.length);
const {template}=motionFixture(doc);
for(const hz of [30,60,90]){
 template.position.set(0,0,0);template.rotation.set(0,0,0);template.updateMatrixWorld(true);
 const rig=springRig(template),p={motion:'walk',wear:{outfit:12},nearby:[]};let peak=0;
 const adjacent={id:'edge',x:-1.28,z:.45,y:0,w:2,d:2,h:.81,c:1,s:0};
 for(let i=0;i<hz*3;i++){
  const t=i/hz;template.position.z=.16*t;template.rotation.y=.8*Math.sin(1.9*t);template.updateMatrixWorld(true);
  p.nearby=t>1?[adjacent]:[];rig.step(p,1/hz,false);
  for(const [j,v] of rig.offsets.entries()){
   const d=v.length()*1.48;assert(Number.isFinite(d)&&d<=([.15,.15,.016,.055,.055][j>>2])+.00001);peak=Math.max(peak,d);
  }
 }
 assert(peak>.003);rig.step({...p,motion:'lie'},1/hz,false);assert(rig.offsets.every(v=>v.lengthSq()===0));
 rig.step(p,1/hz,false);rig.step(p,1,true);assert(rig.offsets.every(v=>v.lengthSq()===0));
}
console.log('Real rig spring excursion and sleep/reduced-motion resets passed at 30/60/90 Hz.');
