/*! SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../web/vendor/three.mjs';
import {supportedSwitch} from '../web/zone-light.mjs';
import {seatContact,settleLegs,constrainLock,hairEnvelope} from '../web/resident-contact.mjs';

test('A cut hides a whole raised switch, preserves low controls and the far facade',()=>{
 const inner={axis:'z',start:0,end:12,at:13.02,t:.12,cap:.78};
 const far={axis:'x',start:0,end:20,at:12.45,t:.18,cap:2.8};
 const s={x:13.1,z:5.97,y:1,h:.20};
 assert(!supportedSwitch(s,[inner,far]));
 assert(!supportedSwitch({...s,y:.71},[inner,far]));
 assert(supportedSwitch({...s,y:.55},[inner,far]));
 assert(supportedSwitch(s,[{...inner,cap:2.8}]));
 assert(supportedSwitch({...s,x:12.8,z:12.35},[inner,far]));
 assert(!supportedSwitch({...s,x:12.8,z:12.35},[inner,{...far,cap:.39}]));
});

test('Seat probes use the occupied cushion, rotated back and separate dual slots',()=>{
 const root=new T.Group();
 function part(w,h,d,y,z){
  const block=new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshBasicMaterial());
  block.position.set(0,y,z);root.add(block);
 }
 part(3,.46,1.5,.23,0);part(3,.58,.14,.75,-.57);
 const furniture={instance:id=>{assert.equal(id,'A');return {root}}};
 for(const yaw of [0,-Math.PI/2,.83]){
  root.position.set(5,0,3);root.rotation.y=yaw;root.updateMatrixWorld(true);
  const seat={x:5,z:3,y:0,w:3,d:1.5,h:1.04,id:'A',name:'沙发',yaw};
  for(const [side,len] of [[0,.39],[-.56,.34],[.56,.39]]){
   const point=root.localToWorld(new T.Vector3(side,0,side?.60:.45));
   const p={...point,kind:'sofa',support:seat,yaw};
   const fit=seatContact(p,.46,furniture,len);
   assert(fit.lift>=.02&&fit.lift<=.04);
   assert(fit.advance>=.05&&fit.advance<=.115);
   assert(fit.plane);
   const lock=root.localToWorld(new T.Vector3(side,.75,-.58));
   constrainLock(lock,fit,1);
   assert(fit.plane.distanceToPoint(lock)>.031);
   const high=lock.clone().setY(1.39),old=high.clone();constrainLock(high,fit,1);
   assert(old.equals(high));
   const chair=seatContact({...p,kind:'meal'},.46,furniture,len);
   assert.equal(chair.advance,0);assert.equal(chair.lift,0);
   assert.equal(seatContact({...p,support:{id:'garden-bench'}},.46,furniture,len),null);
  }
 }
});

test('Only seated shin and ankle rotate, the contact envelope releases on exit',()=>{
 const bones=new Map(),root=new T.Group();
 for(const side of ['Left','Right'])for(const n of ['Thigh','Calf','Foot']){
  const b=new T.Bone();bones.set(side+n,b);b.position.set(0,-.12,0);
  b.rotation.x=n==='Thigh'?-1.5:n==='Calf'?1.55:0;
 }
 const fit={sofa:true,shin:.25,plane:new T.Plane(new T.Vector3(0,0,1),.2),top:1};
 settleLegs(bones,fit,0);assert.equal(bones.get('LeftCalf').rotation.x,1.55);
 settleLegs(bones,fit,1);
 for(const side of ['Left','Right']){
  assert.equal(bones.get(side+'Calf').rotation.x,1.25);
  assert.equal(bones.get(side+'Foot').position.y,-.12);
 }
 const mesh=new T.SkinnedMesh(new T.BufferGeometry(),new T.MeshStandardMaterial());root.add(mesh);
 const update=hairEnvelope(root);
 const shader={vertexShader:T.ShaderLib.standard.vertexShader,uniforms:{}};
 mesh.material.onBeforeCompile(shader);update(fit,1);
 assert.equal(shader.uniforms.seatRange.value.y,1);
 assert(shader.vertexShader.indexOf('float push=')>shader.vertexShader.indexOf('#include <skinning_vertex>'));
 update(null,1);assert.equal(shader.uniforms.seatRange.value.y,0);
});

import {gestures} from '../web/motion-gestures.mjs';
test('Wrist spacing converges on the handset without translating the arm bones',()=>{
 const actor=new T.Group(),root=new T.Group(),spine=new T.Bone();
 spine.name='Spine';actor.add(root);root.add(spine);root.scale.setScalar(1.5);
 const ends=[];
 for(const [s,prefix] of [[1,'Left'],[-1,'Right']]){
  let parent=spine;
  for(const [part,x,y] of [['Arm',s*.06,0],['ForeArm',0,-.12],['Hand',0,-.11]]){
   const b=new T.Bone();b.name=prefix+part;b.position.set(x,y,0);parent.add(b);parent=b;
  }
  ends.push(parent);
 }
 const pose=gestures(root,()=>.5);
 for(let i=0;i<170;i++){
  root.traverse(o=>o.quaternion.identity());
  pose.apply({handset:'phoneRead',kind:'sofa',motion:'sit',transfer:1},actor,i/90);
 }
 const x=ends.map(b=>b.getWorldPosition(new T.Vector3()).x);
 assert(x[0]-x[1]>.264&&x[0]-x[1]<.276);
 assert(ends.every(b=>b.position.y===-.11));
});
import {outfitFit} from '../web/outfit-fit.mjs';
test('Only a dressed resident hides the original fin, with independent wardrobe states',()=>{
 const models=[false,true].map(value=>{
  const t=new T.Group(),mesh=new T.SkinnedMesh(new T.BufferGeometry(),new T.MeshStandardMaterial());
  t.add(mesh);
  const bones=new Map(['Hips','Spine','Spine2','Head',...['Left','Right'].flatMap(s=>['Thigh','Calf','Foot','Arm','ForeArm','Hand'].map(n=>s+n))].map(n=>[n,new T.Bone()]));
  const active={value};outfitFit(t,bones).install(active);
  const sh={vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader,uniforms:{}};
  mesh.material.onBeforeCompile(sh);
  assert.match(sh.fragmentShader,/if\(outfitActive\)\{[^}]+if\(fin\|\|/);
  assert.equal(sh.uniforms.outfitActive,active);return active;
 });
 models[0].value=true;models[1].value=false;
 assert.notEqual(models[0].value,models[1].value);
});

import {bezelFit} from '../web/resident-phone.mjs';
test('Fingertip guard moves the handset between the palms without changing the rig',()=>{
 const root=new T.Group(),grip=new T.Group(),g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute([0,.38,.225,0,.38,-.225],3));
 g.setAttribute('skinIndex',new T.Uint16BufferAttribute([0,0,0,0,0,0,0,0],4));
 g.setAttribute('skinWeight',new T.Float32BufferAttribute([1,0,0,0,1,0,0,0],4));
 const body=new T.SkinnedMesh(g,new T.MeshBasicMaterial());
 root.add(body,grip);body.skeleton={bones:Array.from({length:50},()=>({name:'LeftHand'}))};
 body.getVertexPosition=(i,v)=>v.set(i?.058:-.026,.036,0);
 const fit=bezelFit(root);
 fit(grip);
 assert(grip.position.x>=.013&&grip.position.x<=.014);
 assert.equal(grip.position.y,0);
 assert.equal(body.position.x,0);
});
