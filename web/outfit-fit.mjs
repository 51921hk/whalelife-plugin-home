/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import * as T from './vendor/three.mjs';

// Each garment has 15 weighted slots. Map the garment A-pose into the
// built-in Mixamo neutral pose, then let the resident animate both skins.
export function outfitFit(template,bones,generic=false){
 const body=template.getObjectByProperty('isSkinnedMesh',true);
 const joints=[],inverse=[];
 function slot(name,x,y,z,angle=0){
  const b=bones.get(name);
  const m=new T.Matrix4().makeRotationZ(angle);
  m.multiply(new T.Matrix4().makeTranslation(-x,-y,-z));
  joints.push(b);inverse.push(m);
 }
 slot('Hips',0,.336,.074);slot('Spine',0,.362,.072);slot('Head',0,.590,.068);
 for(const [prefix,s] of [['Left',1],['Right',-1]]){
  slot(prefix+'Thigh',s*.058,.314,.074);
  slot(prefix+'Calf',s*.069,.183,.074);
  slot(prefix+'Foot',s*.075,.055,.074);
  slot(prefix+'Arm',s*.087,.536,.066,-s*.87);
  slot(prefix+'ForeArm',s*.150,.471,.082,-s*.87);
  slot(prefix+'Hand',s*.218,.408,.094,-s*.87);
 }
 // Skin the uniform with the live joints, not with an animated clone.
 const skeleton=new T.Skeleton(joints,inverse);
 const base={skeleton,parent:template,bindMatrix:new T.Matrix4(),material:body.material};
 if(generic)return genericFit(base);
 const wristCut=new Float32Array(body.geometry.attributes.position?.count??0);
 const a=body.geometry.attributes,v=new T.Vector3();
 if(wristCut.length&&body.skeleton&&a.skinIndex&&a.skinWeight){
 const refs=['LeftHand','RightHand'].map(name=>{
  const i=body.skeleton.bones.findIndex(b=>b.name===name);
  return i<0?null:body.skeleton.boneInverses[i].clone().multiply(body.bindMatrix);
 });
 // Resolve handedness from the weights. The source mesh may face +X
 // and its left hand may be on -Z, unlike a character facing +Z.
 const hands=body.skeleton.bones.map(b=>/^LeftHand/.test(b.name)?0:/^RightHand/.test(b.name)?1:-1);
 for(let i=0;i<wristCut.length;i++){
  let left=0,right=0;
  for(let j=0;j<4;j++){
   const k=hands[a.skinIndex.getComponent(i,j)];
   if(k===0)left+=a.skinWeight.getComponent(i,j);
   if(k===1)right+=a.skinWeight.getComponent(i,j);
  }
  const ref=refs[left>right?0:1];
  if(left+right<.26||!ref)continue;
  v.fromBufferAttribute(a.position,i).applyMatrix4(ref);
  if(v.y<.004&&Math.hypot(v.x,v.z)<.095)wristCut[i]=1;
 }
 }
 body.geometry.setAttribute('_wrist',new T.BufferAttribute(wristCut,1));
 const install=dressed=>{
  const mat=body.material,compile=mat.onBeforeCompile,key=mat.customProgramCacheKey();
  mat.customProgramCacheKey=()=>key+'/wardrobe';
  mat.onBeforeCompile=function(shader,...args){
   compile.call(this,shader,...args);
   shader.uniforms.outfitActive=dressed;
   shader.vertexShader='attribute float _wrist;uniform bool outfitActive;varying float handSkin;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
    handSkin=_wrist;`);
   shader.fragmentShader='varying float handSkin;uniform bool outfitActive;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
    #include <map_fragment>
    if(outfitActive){
     bool hair=faceRest.y>538. && diffuseColor.b>diffuseColor.r*1.55 &&
      (abs(faceRest.x)>110. || faceRest.z<55.);
     bool face=faceRest.y>586. || (faceRest.y>569. && faceRest.z>181. && abs(faceRest.x)<98.);
     bool fin=faceRest.z<1. && faceRest.y<374. && vMapUv.x>.314 && vMapUv.x<.576 && vMapUv.y>.077 && vMapUv.y<.373;
     // A few navy fabric islands also carry hand weights. Keep the
     // fingers and their neutral highlights, discard saturated blue cuffs.
     bool blue=diffuseColor.b>diffuseColor.r*1.48 && diffuseColor.b>diffuseColor.g*1.17;
     bool hand=abs(faceRest.x)>184. && handSkin>.52 && faceRest.y<440. && !blue;
     if(fin||!(face||hair||hand)) discard;
    }`);
  };
 };
 // A narrow neck overlaps the neckline and chin, even when looking down.
 const neck=new T.Mesh(new T.CylinderGeometry(.031,.036,.076,24),new T.MeshStandardMaterial({color:0xffdfd0,roughness:.92}));
 const spine=bones.get('Spine2');spine.add(neck);neck.position.set(0,.076,-.008);neck.visible=false;
 return {base,install,neck};
}

// Custom characters have no common UV layout. Mask by the original rig weights.
function genericFit(base){
 const onlyShoes={value:false},neck=new T.Group();
 let worn;
 function install(active,model=base.parent){
  worn=active;
  const mats=new Set();
  model.traverse(m=>{
   if(!m.isSkinnedMesh)return;
   const {skinIndex:i,skinWeight:w}=m.geometry.attributes;
   const attr=new T.BufferAttribute(new Float32Array(i.count*2),2);
   const slots=m.skeleton.bones.map(b=>/Hand|Neck|Head|Eye|Hair/.test(b.name)?1:/Foot|Toe/.test(b.name)?2:0);
   for(let j=0;j<i.count;j++){
    let keep=0,foot=0;
    for(let t=0;t<4;t++){
     const group=slots[i.getComponent(j,t)],weight=w.getComponent(j,t);
     if(group===1)keep+=weight;
     if(group===2)foot+=weight;
    }
    attr.setXY(j,keep,foot);
   }
   m.geometry.setAttribute('garmentZone',attr);
   for(const mat of [].concat(m.material))mats.add(mat);
  });
  for(const mat of mats){
   const prior=mat.onBeforeCompile,tag=mat.customProgramCacheKey();
   mat.customProgramCacheKey=()=>tag+'/fitted';
   mat.onBeforeCompile=function(s,r){
    prior.call(this,s,r);Object.assign(s.uniforms,{garmentOn:active,shoesOnly:onlyShoes});
    s.vertexShader='attribute vec2 garmentZone; varying vec2 zoneMask;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nzoneMask=garmentZone;');
    s.fragmentShader='uniform bool garmentOn,shoesOnly; varying vec2 zoneMask;\n'+s.fragmentShader.replace('#include <clipping_planes_fragment>',
      '#include <clipping_planes_fragment>\nif(garmentOn && (shoesOnly ? zoneMask.y>.38 : zoneMask.x<.38))discard;');
   };
  }
 }
 return {base,install,neck,onlyShoes,generic:true,bindSkin:model=>install(worn,model)};
}
