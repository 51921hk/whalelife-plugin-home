/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as T from '../web/vendor/three.mjs';
import {gaitFor,track,stride} from '../web/resident-stride.mjs';
import {rigControl,limitsFor} from '../web/resident-rig.mjs';
import {motionFixture} from './helpers/rig-fixture.mjs';
import {soleHeight} from '../web/motion-fit.mjs';

const profile={avatar:'imported',path:''};
assert.equal(gaitFor(profile),'custom');
assert.equal(gaitFor(profile,true),'fish');
assert.equal(gaitFor({path:'imported'}),'fish');
assert.equal(gaitFor({path:'imported'},true),'custom');
const buf=fs.readFileSync(new URL('../web/models/大肥鱼.glb',import.meta.url));
const gltf=JSON.parse(buf.toString('utf8',20,20+buf.readUInt32LE(12)));
const line=[{x:4,z:1},{x:4,z:9}];
const route=(points,ratio,kind,speed=.84,yaw=0)=>track(points,0,yaw,speed,null,null,null,ratio,kind);
const old=route(line,1,false);
assert.deepEqual(route(line,1,'custom'),old);
assert.deepEqual(route(line,1,'classic'),route(line,1,true));
assert.equal(stride(old,1).fishStep,0);
for(const size of [.72,.87,1,1.04]){
 const walk=route(line,size,'fish'),slow=route(line,size,'fish',.37);
 assert.deepEqual(stride(JSON.parse(JSON.stringify(walk)),1),stride(walk,1));
 const start=stride(walk,2),end=stride(walk,7);
 const cadence=(end.phase-start.phase)/(Math.PI*5),pitch=(end.z-start.z)/(5*cadence);
 assert(pitch>.300*size&&pitch<=.321*size);
 assert(cadence>2.05&&cadence<2.60);
 assert(start.pace>.66*Math.sqrt(size));
 assert(slow.at(-1).g>walk.at(-1).g);
 const turn=route([line[0]],size,'fish',.84,Math.PI);
 for(let t=0;t<turn.at(-1).t;t+=.02)assert.equal(stride(turn,t).fishStep,0);
 const porch=route([{x:12.18,z:11.8},{x:12.18,z:14.7}],size,'fish');
 let onRiser=0;
 for(let t=0;t<porch.at(-1).t;t+=.02){
  const p=stride(porch,t);
  if(p.z>13.26&&p.z<14.04){assert.equal(p.fishStep,0);onRiser++}
 }
 assert(onRiser>0);
 const {actor,template,anatomy}=motionFixture(gltf);
 const scale=1.48*size/.981018;
 template.scale.setScalar(scale);
 const rig=rigControl(template,anatomy.ankle),pos=new T.Vector3(),e=new T.Euler();
 let up=0,down=0,drift=0,tilt=0,gap=Infinity;
 const joints=[...anatomy.bones].map(([name,b])=>[b,limitsFor(name)]).filter(([,lim])=>lim);
 assert.equal(joints.length,15);
 for(let t=0;t<walk.at(-1).t;t+=1/90){
  const p=stride(walk,t);
  p.motion='walk';p.age=t;
  actor.position.set(p.x,.003,p.z);
  rig.restore();rig.walk(p,actor);rig.finish(false,p,'',1/90);
  for(const [bone,lim] of joints){
   e.setFromQuaternion(bone.quaternion,'ZYX');
   for(let i=0;i<3;i++){
    const v=i===0?e.x:i===1?e.y:e.z;
    assert(v>=lim[i][0]-1e-6&&v<=lim[i][1]+1e-6,bone.name);
   }
  }
  for(let i=0;i<2;i++){
   const f=p.feet[i],foot=anatomy.bones.get(i?'RightFoot':'LeftFoot');
   foot.getWorldPosition(pos);
   const m=foot.matrixWorld.elements;
   gap=Math.min(gap,soleHeight(foot.matrixWorld,anatomy.ankle));
   if(!f.swing){
    drift=Math.max(drift,Math.hypot(pos.x-f.x,pos.y-.003-anatomy.ankle*scale,pos.z-f.z));
    tilt=Math.max(tilt,Math.acos(Math.min(1,m[5]/scale)));
   }else{
    up=Math.max(up,m[9]/scale);down=Math.min(down,m[9]/scale);
   }
  }
 }
 assert(drift<.0005&&tilt<3*Math.PI/180,'stance slip or tilt');
 assert(gap>=-.001,'sole below clearance allowance before floor correction');
 assert(up>.06&&down<-.06&&Math.max(up,-down)<.14,'missing or excessive swing pitch');
}

