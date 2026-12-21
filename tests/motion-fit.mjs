/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {Matrix4,Euler,Vector3} from '../web/vendor/three.mjs';
import {shoeLift,bedPhase,keyboardFit,soleHeight} from '../web/motion-fit.mjs';
import {rugLane} from '../web/resident-space.mjs';
import {groundPose,pathFloor} from '../web/garden-life.mjs';

test('perch precedes recline, duvet closes last, reversal retraces all phases',()=>{
 const samples=Array.from({length:121},(_,j)=>bedPhase(j/120));
 for(const key of ['sit','turn','recline','cover']){
  assert.equal(samples[0][key],0);
  assert.equal(samples.at(-1)[key],1);
  for(let j=1;j<=120;j++)assert(samples[j][key]>=samples[j-1][key]&&samples[j][key]-samples[j-1][key]<.06);
 }
 assert.equal(bedPhase(.40).sit,1);
 assert.equal(bedPhase(.40).recline,0);
 assert.equal(bedPhase(.74).cover,0);
 assert.equal(shoeLift(0),0);assert.equal(shoeLift(.5),1);assert.equal(shoeLift(1),0);
});
test('shoe support includes the rolled sides, raised toe and tilted heel',()=>{
 for(const x of [-.64,0,.22,.53])for(const z of [-.27,0,.33]){
  const m=new Matrix4().makeRotationFromEuler(new Euler(x,.62,z)).scale(new Vector3(.86,.86,.86)).setPosition(3,.11,2);
  const points=[];
  for(const dx of [-.052,.052])for(const dz of [-.052,.105])points.push(new Vector3(dx,-.078,dz).applyMatrix4(m).y);
  assert(Math.abs(Math.min(...points)-soleHeight(m,.078))<1e-7);
 }
});
test('keyboard sampling follows the chair, excludes the screen and adapts reach',()=>{
 const p={kind:'desk',x:3,z:2,yaw:Math.PI/2,keyboard:{x:3.55,z:2.01,d:.4,y:.81,id:'keys'}};
 let n=0;
 const furniture={surfaceAt:(x,z,side,id)=>{n++;assert.equal(id,'keys');assert(Math.abs(x-3.4972)<1e-6);return {y:n===1?.826:1.19}}};
 const a=keyboardFit(p,furniture,1),b=keyboardFit(p,furniture,.84);
 assert(a.advance<b.advance&&a.advance>0);
 assert.equal(a.height,.826);assert.equal(b.height,.81);
 assert.equal(keyboardFit({...p,yaw:0},furniture,1),null);assert.equal(n,2);
});
test('standing on one side of a raised carpet does not lift the other ankle',()=>{
 const p={x:0,z:2,yaw:0,motion:'walk',feet:[{x:.09,z:2},{x:-.09,z:2}]};
 groundPose(p,{nearby:()=>[],floorAt:pathFloor(x=>x>.05?.269:0)});
 assert.equal(p.feet[0].floor,0);
 assert.equal(p.feet[1].floor,0);
});

test('a laptop slides only over supported desk space, then yields to edits',()=>{
 const p={kind:'desk',x:0,z:0,yaw:0,keyboard:{x:0,z:.75,d:.48,y:.82,id:'keys'}};
 const root={position:{x:0,z:.75},userData:{},updateMatrix(){}};
 const f={instance:()=>({root}),surfaceAt:(x,z,id)=>id?{name:'书桌',y:.79}:{y:.82}};
 const k=keyboardFit(p,f,1),redraw=()=>{};
 k.draw(.66,redraw);assert(root.position.z<.75);assert(root.userData.typingOffset);
 k.draw(1,redraw);assert(Math.abs(root.position.z-.654)<1e-6);
 k.draw(0,redraw);assert.equal(root.position.z,.75);assert(!root.userData.typingOffset);
 k.draw(.7,redraw);root.position.z=.94;k.draw(0,redraw);assert.equal(root.position.z,.94);
 root.position.z=.75;f.surfaceAt=()=>null;keyboardFit(p,f,1).draw(1,redraw);assert.equal(root.position.z,.75);
});

test('a parallel pass clears thick carpet edges and respects the opposite wall',()=>{
 const lane=rugLane([{x:9.873,z:7.612,c:0,s:1,w:2.7,d:3.03,h:.269,name:'地毯'}]);
 const p={motion:'walk',x:11.39,z:8,yaw:0,floor:0};
 assert(lane(p,()=>.42).dx>.15);
 assert.equal(lane(p,()=>.2),null);
 assert.equal(lane({...p,yaw:Math.PI/2},()=>.42),null);
 assert.equal(lane({...p,z:9.6},()=>.42),null);
});
