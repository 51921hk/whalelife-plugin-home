/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as T from '../web/vendor/three.mjs';
import {motionFixture} from './helpers/rig-fixture.mjs';
import {rigControl,limitsFor} from '../web/resident-rig.mjs';
import {keyboardFit,motionFit} from '../web/motion-fit.mjs';
import {groundPose} from '../web/garden-life.mjs';
import {activityProps,propFor} from '../web/motion-props.mjs';
import {changeLayers} from '../web/wear.mjs';
import {gestures} from '../web/motion-gestures.mjs';

const bytes=fs.readFileSync(new URL('../web/models/大肥鱼.glb',import.meta.url));
const glb=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)));
function fixture(){
 const f=motionFixture(glb);return {...f,ctrl:rigControl(f.template,f.anatomy.ankle),bone:n=>f.anatomy.bones.get(n)};
}
const angles=b=>new T.Euler().setFromQuaternion(b.quaternion,'ZYX');
const deg=T.MathUtils.radToDeg;
test('Sleeve avoidance keeps the shoulder socket, elbow hinge and delayed wrist independent',()=>{
 const {ctrl,actor,bone,bones}=fixture();
 const socket=bone('LeftArm').position.clone(),anglesAtRest=[];
 for(const outfit of [9,14,7,12]){
  const p={motion:'idle',wear:{outfit}};
  for(let i=0;i<75;i++){
   p.age=i/30;ctrl.restore();ctrl.relax(p);ctrl.finish(true,p,'',1/30);
   for(const side of ['Left','Right']){
    const elbow=-deg(angles(bone(side+'ForeArm')).x);
    assert(elbow>19&&elbow<30);
    const sign=side==='Left'?1:-1;
    assert(sign*angles(bone(side+'Arm')).z>0);
    assert(sign*angles(bone(side+'ForeArm')).z<0);
   }
  }
  anglesAtRest.push(angles(bone('LeftArm')).z);
 }
 assert(anglesAtRest[0]<anglesAtRest[1]&&anglesAtRest[1]<anglesAtRest[3]);
 const flex=[],wrist=[];
 for(let j=0;j<120;j++){
  const phase=j*Math.PI/30;
  const p={motion:'walk',phase,effort:1,angular:0,age:j/30,acceleration:0,wear:{outfit:14},
   feet:[1,-1].map(s=>({x:s*.09,z:s*.044*Math.cos(phase),lift:0,yaw:0,swing:0}))};
  ctrl.restore();ctrl.walk(p,actor);ctrl.finish(false,p,'',1/30);
  flex.push(-deg(angles(bone('LeftForeArm')).x));wrist.push(deg(angles(bone('RightHand')).z));
  for(const b of bones){
   const bounds=limitsFor(b.name);if(!bounds)continue;
   const {x,y,z}=angles(b);
   [x,y,z].forEach((v,k)=>assert(v>=bounds[k][0]-1e-6&&v<=bounds[k][1]+1e-6,b.name));
  }
 }
 assert(Math.min(...flex)>12&&Math.max(...flex)-Math.min(...flex)>14);
 assert(Math.max(...wrist)-Math.min(...wrist)>4);
 assert(bone('LeftArm').position.equals(socket));
});
test('Wave owns the arms and the return to free posture takes multiple frames',()=>{
 const {ctrl,bone}=fixture(),p={motion:'idle',wear:{outfit:7}};
 const b=bone('RightArm');
 for(let i=0;i<30;i++){
  ctrl.restore();ctrl.relax(p);b.quaternion.setFromEuler(new T.Euler(-1.22,0,-.63,'ZYX'));
  ctrl.finish(false,p,'wave',1/60);
 }
 assert(angles(b).x< -1.18);
 const before=b.quaternion.clone();
 ctrl.finish(false,p,'',1/60);
 assert(b.quaternion.angleTo(before)<.36);
});
test('Desk chair follows the keyboard without moving the saved furniture or overriding edits',()=>{
 const root=new T.Group(),f={instance:id=>id==='seat'?{root}:null};
 const p={kind:'desk',x:0,z:0,yaw:0,support:{id:'seat'},keyboard:{id:'keys',x:0,z:.8,y:.81,d:.4}};
 const fit=keyboardFit(p,f,.87),render=()=>{};
 fit.draw(1,render);assert(root.position.z>.1&&root.position.z<.22);
 fit.draw(0,render);assert.equal(root.position.z,0);
 fit.draw(.42,render);root.position.z=-.23;fit.draw(0,render);
 assert.equal(root.position.z,-.23);assert.equal(p.z,0);
});
test('Threshold samples each shoe separately, with no phantom 10 cm rug beyond the heel',()=>{
 const nav={nearby:()=>[],floorAt:(x,z)=>z>=12.50?-.012:z>11.54&&z<12.26?.104:0};
 const p={motion:'walk',x:12.18,z:12.39,yaw:0,feet:[12.34,12.36].map(z=>({x:12.18,z}))};
 groundPose(p,nav);assert.deepEqual(p.feet.map(f=>f.floor),[0,0]);
 p.feet[0].z=12.28;p.feet[1].z=12.51;groundPose(p,nav);
 assert.deepEqual(p.feet.map(f=>f.floor),[.104,-.012]);
});
test('Two shoe lifts, then a stable return to both feet',()=>{
 const {anatomy,ctrl,bone}=fixture(),fit=motionFit(anatomy,1.48);
 for(const [phase,sign] of [[.5,1],[.78,-1],[1,0]]){
  ctrl.restore();fit.shoePose({kind:'shoes',motion:'idle',shoePhase:phase});
  const difference=angles(bone('LeftCalf')).x-angles(bone('RightCalf')).x;
  assert.equal(Math.sign(difference),sign);
 }
});
test('Keys and thumb move independently, speaker cues release, props never follow a walk',()=>{
 const {actor,template,ctrl,anatomy}=fixture(),get=n=>template.getObjectByName(n);
 const hands=gestures(template,()=>.5),props=activityProps(actor,anatomy.bones,{});
 const p={motion:'sit',kind:'desk',label:'电脑',transfer:1};
 for(const [kind,finger] of [['','RightHandIndex1'],['phoneRead','LeftHandThumb1']]){
  const bone=get(finger);assert(bone);p.handset=kind;
  for(let i=0;i<30;i++)ctrl.fingers(p,1/30);
  const first=bone.quaternion.clone();let max=0;
  for(let i=0;i<69;i++){p.age=i/30;ctrl.fingers(p,1/30);max=Math.max(max,bone.quaternion.angleTo(first))}
  assert(max>.05);
 }
 const watch={motion:'sit',kind:'sofa',watchTV:true};
 assert.equal(hands.apply(watch,actor,1,{requested:'talk'}),'陪看接话');
 assert.equal(hands.apply(watch,actor,1.3,{requested:'sit'}),'');
 for(const [label,key] of [['读书','book'],['红茶','cup'],['吃饭','bowl']]){
  const s={label,motion:'sit',kind:key==='bowl'?'meal':'desk'};
  assert.equal(propFor(s),key);props(s,1);assert(actor.getObjectByName('pose-'+key).visible);
  props({...s,motion:'walk'},1);assert(!actor.getObjectByName('pose-'+key).visible);
 }
});

test('An unchanged pair of shoes or an unchanged top is never included in a wardrobe wipe',()=>{
 const shirt={},pants={},shoes={},boots={};
 const group=(...materials)=>({children:materials.map(material=>({material,visible:true}))});
 for(const [a,b,oldPiece,newPiece] of [
  [group(shirt,shoes,shoes),group(pants,shoes,shoes),shirt,pants],
  [group(shirt,shoes,shoes),group(shirt,boots,boots),shoes,boots]]){
  const {remove,add}=changeLayers(a,b);
  assert.deepEqual(remove,[oldPiece]);assert.deepEqual(add,[newPiece]);
  assert.equal(remove[0],oldPiece);assert.equal(add[0],newPiece);
  assert(b.children.every(x=>x.visible));
  assert(a.children.every(x=>x.visible===(x.material===oldPiece)));
 }
});

test('Direct desk handoff restores the chair before probing, even with reversed actor render order',()=>{
 const chair=new T.Group(),laptop=new T.Group();laptop.position.z=.75;
 const furniture={instance:id=>({root:id==='seat'?chair:laptop}),
  surfaceAt:(x,z,id)=>id?{name:'书桌',y:.79}:{y:.82}};
 const p={kind:'desk',x:0,z:0,yaw:0,keyboard:{id:'keys',x:0,z:.75,y:.82,d:.48},support:{id:'seat'}};
 const repaint=()=>{};
 for(let i=0;i<6;i++){
  const a=keyboardFit(p,furniture,.87);a.draw(1,repaint);
  const b=keyboardFit(p,furniture,1);
  assert.equal(chair.position.z,0);assert.equal(laptop.position.z,.75);
  b.draw(1,repaint);const distance=chair.position.z;
  assert(distance>.1&&distance<=.196);a.draw(0,repaint);
  assert.equal(chair.position.z,distance);assert(laptop.position.z<.75);
  keyboardFit({...p,keyboard:null},furniture,1);
  assert.equal(chair.position.z,0);assert.equal(laptop.position.z,.75);
 }
});
