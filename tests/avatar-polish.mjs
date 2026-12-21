/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../web/vendor/three.mjs';
import * as fitAPI from '../web/outfit-fit.mjs';
import {outfitFit} from '../web/outfit-fit.mjs';
import {palmRoll} from '../web/motion-fit.mjs';
import {seatContact,settleLegs} from '../web/resident-contact.mjs';
import {lidPalette} from '../web/resident-rest.mjs';
const vec=(...v)=>new T.Vector3(...v);
function fixture(){
 const group=new T.Group(),bones=new Map();
 const add=(name,x,y,z)=>{
  const b=new T.Bone();group.add(b);b.name=name;b.position.set(x,y,z);bones.set(name,b);
 };
 for(const id of ['Spine','Spine2','Head','Hips'])add(id,0,.45,0);
 for(const [side,s] of [['Left',1],['Right',-1]]){
  for(const id of ['Foot','Calf','Thigh','Arm','ForeArm','Hand','HandIndex1'])
   add(side+id,s*.23,id==='Hand'?.41:.465,-s*.21);
 }
 group.updateMatrixWorld(true);
 const joints=[...bones.values()],skin=new T.Skeleton(joints);
 const g=new T.BufferGeometry(),mesh=new T.SkinnedMesh(g,new T.MeshBasicMaterial());
 // Different weight orders on the two sides. A wrist and a forearm may
 // have the same clothing colour but must be treated differently.
 const attr=(key,v,size=3)=>g.setAttribute(key,new T.Float32BufferAttribute(v,size));
 attr('position',[.23,.383,-.21,-.23,.383,.21,.23,.427,-.21,-.23,.427,.21]);
 const index=id=>joints.indexOf(bones.get(id));
 attr('skinIndex',['Left','Right','Left','Right'].flatMap(s=>[index(s+'Hand'),index(s+'ForeArm'),0,0]),4);
 attr('skinWeight',[.93,.07,0,0,.87,.13,0,0,.45,.55,0,0,.4,.6,0,0],4);
 group.add(mesh);mesh.bind(skin);
 return {bones,group,skin,mesh};
}
test('The fitted garment shares live arm bones, and the cuff cuts skin beyond the wrist',()=>{
 const {group,bones,mesh}=fixture();
 // Use the actual plugin's neutral mesh axes.
 const stock=mesh.geometry.attributes.position;
 if('canonicalMesh' in fitAPI){
  for(const i of [0,2])stock.setZ(i,.22);
  for(const name of ['LeftHand','LeftForeArm'])bones.get(name).position.z=.22;
  group.updateMatrixWorld(true);mesh.skeleton.calculateInverses();
 }
 const {base}=outfitFit(group,bones,false);
 for(const n of ['LeftArm','RightForeArm','RightHand'])
  assert.ok(base.skeleton.bones.includes(bones.get(n)));
 const a=mesh.geometry.attributes;
 assert.deepEqual([...(a._wrist??a._wear_keep).array],[1,1,0,0]);
});
test('Typing rolls both palms toward the keys with opposite signs; reset is exact and the sleeve stays fixed',()=>{
 const {mesh,skin,bones}=fixture(),apply=palmRoll(mesh);
 const matrices=skin.boneInverses,initial=matrices.map(m=>m.clone());
 const id=n=>skin.bones.indexOf(bones.get(n));
 const delta=n=>initial[id(n)].clone().invert().multiply(matrices[id(n)]);
 apply(.5);apply(1);apply(1);
 for(const side of ['Left','Right']){
  const hand=delta(side+'Hand');
  const normal=vec(side==='Left'?1:-1,0,0).transformDirection(hand);
  assert.ok(normal.z>.96);
  assert.ok(bones.get(side+'Hand').position.clone().applyMatrix4(hand).distanceTo(bones.get(side+'Hand').position)<1e-7);
  assert.ok(hand.elements.every((x,i)=>Math.abs(x-delta(side+'HandIndex1').elements[i])<1e-8));
  assert.deepEqual(matrices[id(side+'ForeArm')],initial[id(side+'ForeArm')]);
 }
 for(let i=0;i<10;i++){apply(.3);apply(.9);apply(0)}
 assert.deepEqual(matrices,initial);
});
test('The dining lip moves the torso and unfolds both shins, leaving other seats unchanged',()=>{
 const {bones}=fixture();
 const p={x:0,z:0,yaw:0,kind:'meal',support:{id:'chair',name:'餐椅',x:0,z:0,y:0,h:.95,d:.5,yaw:0}};
 const fit=seatContact(p,.46,{},.40);
 assert.equal(fit.advance,.060);assert.equal(fit.lift,.021);
 for(const side of ['Left','Right'])bones.get(side+'Thigh').rotation.x=-1.5;
 settleLegs(bones,fit,0);assert.equal(bones.get('LeftCalf').rotation.x,0);
 settleLegs(bones,fit,1);
 for(const side of ['Left','Right'])assert.ok(bones.get(side+'Calf').rotation.x<1.5&&bones.get(side+'Calf').rotation.x>1.05);
 assert.equal(seatContact({...p,kind:'desk'},.46,{},.40).advance,0);
});
test('Each eyelid samples its own UV island, with linear material tint and a safe missing-map fallback',()=>{
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(Array.from({length:12},(_,i)=>[i<6?-.072:.072,.638,.13]).flat(),3));
 g.setAttribute('uv',new T.Float32BufferAttribute(Array.from({length:12},(_,i)=>[i<6?.25:.75,.25]).flat(),2));
 const img=new Uint8ClampedArray(512*512*4);
 img.set([245,224,215,255],4*(128*512+128));img.set([227,201,191,255],4*(128*512+384));
 const prev=globalThis.document;
 try{
  globalThis.document={createElement:()=>({getContext:()=>({drawImage(){},getImageData:()=>({data:img})})})};
  const material={color:new T.Color(.8,.72,.74),map:{image:{},transformUv:v=>v}};
  const [a,b]=lidPalette({material,geometry:g});
  assert.ok(a.r>b.r&&a.g>b.g);
  assert.ok(Math.abs(a.r-new T.Color(0xf5e0d7).r*.8)<1e-7);
  assert.ok(Math.abs(b.g-new T.Color(0xe3c9bf).g*.72)<1e-7);
  assert.ok(lidPalette({material:{},geometry:g}).every(c=>c.isColor));
 }finally{if(prev===undefined)delete globalThis.document;else globalThis.document=prev}
});
