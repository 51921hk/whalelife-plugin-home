/*! SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import assert from 'node:assert/strict';
import * as T from '../web/vendor/three.mjs';
import {blinkClock,residentExpression} from '../web/resident-expression.mjs';
import {navigator} from '../web/resident-nav.mjs';
import {track,stride,turnLimit} from '../web/resident-stride.mjs';

let seed=142;
const blinks=blinkClock(()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296));
blinks.reset(0);
const onsets=[];let last=0,peak=0;
for(let i=0;i<90*100;i++){
 const t=i/100,v=blinks.sample(t);
 assert(v>=0&&v<=1);
 if(v>0&&last===0)onsets.push(t);
 peak=Math.max(peak,v);last=v;
}
assert.equal(peak,1);
assert(onsets.length>12&&onsets.length<42);
assert(new Set(onsets.slice(1).map((t,i)=>Math.round((t-onsets[i])*10))).size>6);
blinks.reset(3600);assert.equal(blinks.sample(3600),0);

const table={id:'table',name:'木桌',x:3,z:2.7,w:1.4,d:.8,c:1,s:0,h:.8,y:0};
const nav=navigator([table]),at={x:3.981,z:2.58};
const to=nav.retreat(at);assert(to&&Math.abs(to.x-at.x-.02)<1e-8&&to.z===at.z);
assert.equal(nav.retreat({x:5,z:2.58}),null);
const keys=track([at,{x:at.x,z:3.0}],Math.PI,Math.PI/2,.5,nav.speedAt,nav.retreat);
let lead=false,turn=false;
for(let t=0;t<keys.at(-1).t;t+=1/120){
 const p=stride(keys,t);
 assert(nav.margin(p)>=.28&&Math.abs(p.angular)<=turnLimit);
 if(Math.abs(p.lookYaw-p.yaw)>.02)lead=true;
 if(Math.abs(p.angular)>.015&&p.z<at.z+.001){
  assert(Math.abs(p.x-to.x)<1e-6);
  if(Math.abs(Math.cos(p.yaw))<.1){turn=true;assert(Math.sin(p.yaw)<0)}
 }
}
assert(lead&&turn);
const exit={x:at.x,z:at.z+.42};
const pass=nav.passingPoint(at,to,exit);
assert(pass&&nav.safe(to,pass)&&nav.safe(pass,exit));
const passing=track([at,exit],Math.PI,Math.PI/2,.5,nav.speedAt,nav.retreat,nav.passingPoint);
assert.equal(passing.at(-1).x,exit.x);assert.equal(passing.at(-1).z,exit.z);
assert(Math.max(...passing.map(k=>k.x))>to.x+.035);
const wall={...table,id:'cabinet',w:.4,x:at.x+.49};
const narrow=navigator([table,wall]);
assert.equal(narrow.retreat(at),null);
console.log('Irregular blink envelope, look-ahead, 2 cm pre-turn step, sweep direction and blocked retreat passed.');


// Exercise overlays on fresh animator samples, including activity changes,
// a seated transfer and the sleep/reduced-motion reset.
const template=new T.Group();
for(const name of ['Head','Spine','LeftArm','LeftForeArm']){
 const bone=new T.Bone();bone.name=name;template.add(bone);
}
let eye;
const expression=residentExpression(template,(blink,x,y)=>{eye={blink,x,y}});
function pose(p,frames,view,reduced=false){
 let peakElbow=0,peakLean=0,minPitch=Infinity,maxPitch=-Infinity,peakBreath=1;
 for(let i=0;i<frames;i++){
  for(const b of template.children)b.quaternion.identity();
  expression.restore();expression.step(p,1/60,0,view,reduced);
  const get=n=>template.getObjectByName(n);
  peakElbow=Math.max(peakElbow,Math.abs(get('LeftForeArm').rotation.x));
  peakLean=Math.max(peakLean,Math.abs(get('Spine').rotation.z));
  peakBreath=Math.max(peakBreath,get('Spine').scale.y);
  const pitch=get('Head').rotation.x;minPitch=Math.min(minPitch,pitch);maxPitch=Math.max(maxPitch,pitch);
 }
 return {peakElbow,peakLean,minPitch,maxPitch,peakBreath};
}
const desk={motion:'sit',kind:'desk',label:'用电脑',transfer:1};
assert(pose(desk,60).peakElbow<.001);
assert(pose(desk,17*60).peakElbow>.25);
const base={x:2,z:2,yaw:0,motion:'idle',kind:'main',label:'休息'};
const idle=pose(base,18*60);
assert(idle.peakLean>.035&&idle.peakBreath>1.005);
assert(pose({...base,kind:'wardrobe',inspectAge:1.25},90).maxPitch>.24);
const cook=pose({...base,kind:'cook'},600);
assert(cook.maxPitch-cook.minPitch>.15);
pose(base,100,{active:true,az:.6,el:.35});
assert(eye.x>.1&&eye.y>.1);
pose({...base,motion:'lie',sleeping:true},2);
assert.equal(eye.blink,1);assert.equal(template.getObjectByName('Spine').scale.y,1);
pose(base,2,{active:true,az:.6,el:.35},true);
assert.equal(eye.blink,0);assert.equal(template.getObjectByName('Head').quaternion.w,1);
console.log('Dressing inspection, seated adjustment, cooking glance, standing shift, gaze, breath and sleep/reduced-motion transitions passed.');

import {stockEyelids} from '../web/resident-eyes.mjs';
import {tailPose} from '../web/mixamo.mjs';
import {groundBounce} from '../web/resident-ground.mjs';

// Exercise the material hook chain used for two residents sharing one asset.
function residentFace(){
 const root=new T.Group(),mesh=new T.SkinnedMesh(new T.BufferGeometry(),new T.MeshStandardMaterial({map:new T.Texture()}));
 root.add(mesh);
 const tail=tailPose(root),draw=stockEyelids(root);
 groundBounce(mesh.material);
 const shader={uniforms:{},vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader};
 mesh.material.onBeforeCompile(shader);
 assert.equal(shader.uniforms.finPose.value,tail);
 assert.match(shader.vertexShader,/faceRest=position/);
 assert.match(shader.fragmentShader,/float applyLids/);
 assert.match(shader.fragmentShader,/lidMask=applyLids/);
 assert.match(shader.fragmentShader,/contactHeight/);
 return {draw,pose:shader.uniforms.lidPose.value};
}
const first=residentFace(),second=residentFace();
assert.equal(stockEyelids(new T.Group()),null);
const animator=residentExpression(template,first.draw);
function sample(change,reduced=false){
 animator.restore();animator.step({...base,...change},1/60,0,null,reduced);
 return first.pose.toArray();
}
const rest={motion:'lie',sleeping:true};
assert.deepEqual(sample({...rest,transfer:.25}),[0,0]);
const closing=sample({...rest,transfer:.84})[0];
assert(closing>0&&closing<1);
assert.deepEqual(sample(rest),[1,0]);
assert.deepEqual(sample(rest,true),[1,0]);
assert.deepEqual(sample({...rest,transfer:.55,leaving:true}),[0,0]);
assert.deepEqual(sample({motion:'lie',sleeping:false}),[0,0]);
assert.deepEqual(sample({touch:{kind:'pat',side:1},touchAge:.65}),[1,1]);
assert.deepEqual(second.pose.toArray(),[0,0]);
animator.reset();
assert.deepEqual(first.pose.toArray(),[0,0]);
assert.deepEqual(sample({motion:'sit',touch:{kind:'cheek',side:-1},touchAge:.14}),[1,0]);
assert.deepEqual(sample({motion:'sit',touch:{kind:'cheek',side:-1},touchAge:.5}),[0,0]);
console.log('Stock eyelids: seated touch, sleep, waking, reset, independent residents and material hook composition passed.');
