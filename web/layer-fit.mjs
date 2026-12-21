/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import * as T from './vendor/three.mjs';

// Each garment has 15 weighted slots. Map the garment A-pose into the
// built-in Mixamo neutral pose, then let the resident animate both skins.
export function outfitFit(template,bones,guest){
 const body=template.getObjectByProperty('isSkinnedMesh',true);
 const joints=[],inverse=[];
 function slot(name,x,y,z,angle=0){
  const b=bones.get(name);
  const m=new T.Matrix4().makeRotationZ(angle);
  m.multiply(new T.Matrix4().makeTranslation(-x,-y,-z));
  joints.push(b);inverse.push(m);
 }
 slot('Hips',0,.329,.072);slot('Spine',0,.370,.070);slot('Head',0,.590,.068);
 for(const [prefix,s] of [['Left',1],['Right',-1]]){
  slot(prefix+'Thigh',s*.058,.314,.074);
  slot(prefix+'Calf',s*.069,.183,.074);
  slot(prefix+'Foot',s*.075,.057,.074);
  slot(prefix+'Arm',s*.074,.530,.069,-s*.82);
  slot(prefix+'ForeArm',s*.144,.467,.072,-s*.85);
  slot(prefix+'Hand',s*.216,.413,.072,-s*.88);
 }
 // Skin the uniform with the live joints, not with an animated clone.
 const skeleton=new T.Skeleton(joints,inverse);
 const base={skeleton,parent:template,bindMatrix:new T.Matrix4(),material:body.material};
 // The native GLB carries its complete original costume. Only mask it
 // when a wardrobe set is ready. Keep original hair and finger weights.
 const g=body.geometry,{position:p,skinIndex:idx,skinWeight:w}=g.attributes;
 // Signed cut in the wrist's own neutral frame. Positive projection
 // points down the fingers. Hair behind a sleeve must remain visible.
 const wrist=body.skeleton.bones.map(b=>/Hand/.test(b.name));
 const arm=body.skeleton.bones.map(b=>/(?:ForeArm|Arm|Hand.*)$/.test(b.name));
 const frames=[1,-1].map(sign=>{
  const n=body.skeleton.bones.findIndex(b=>b.name===(sign>0?'LeftHand':'RightHand'));
  return body.skeleton.boneInverses[n].clone().multiply(body.bindMatrix);
 });
 const local=new T.Vector3(),keep=new Float32Array(p.count),cover=new Float32Array(p.count);
 for(let i=0;i<p.count;i++){
  let palmWeight=0,limb=0;
  for(let j=0;j<4;j++){
   const b=idx.getComponent(i,j),u=w.getComponent(i,j);
   if(wrist[b])palmWeight+=u;
   if(arm[b])limb+=u;
  }
  const x=Math.abs(p.getX(i)),y=p.getY(i),z=p.getZ(i);
  local.fromBufferAttribute(p,i).applyMatrix4(frames[p.getX(i)>0?0:1]);
  const palm=x>.185&&z>.016&&y<.47&&local.y<.004&&Math.hypot(local.x,local.z)<.085&&palmWeight>.24;
  const fringe=guest?y>.465&&y<.60&&z<-.036:y>.205&&z<-.051;
  const covered=limb>.18&&x>.074&&y<.557&&z>-.012&&!palm;
  cover[i]=covered?1:0;
  keep[i]=palm||!covered&&(fringe||y>(guest?.600:.588))?1:0;
 }
 g.setAttribute('_wear_keep',new T.BufferAttribute(keep,1));
 g.setAttribute('_sleeve_cut',new T.BufferAttribute(cover,1));
 const install=dressed=>{
  const mat=body.material,compile=mat.onBeforeCompile,key=mat.customProgramCacheKey();
  mat.customProgramCacheKey=()=>key+'/native-sleeve-2-'+Number(guest);
  mat.onBeforeCompile=function(shader,...args){
   compile.call(this,shader,...args);
   shader.uniforms.outfitActive=dressed;
   shader.vertexShader='attribute float _wear_keep; attribute float _sleeve_cut; varying vec2 clothCut;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nclothCut=vec2(_wear_keep,_sleeve_cut);');
   shader.fragmentShader='uniform bool outfitActive; varying vec2 clothCut;\n'+shader.fragmentShader.replace('float eyelid=0.;',`
    if(outfitActive&&clothCut.y>.45)discard;
    if(outfitActive&&clothCut.x<.5){
     // Keep only warm hair strands here. An exposed cuff, neck or
     // shoulder cannot be inferred from the brightness of the texel.
     bool curl=restFace.y>${guest?'.472':'.391'} && abs(restFace.x)>.081 &&
       diffuseColor.g-diffuseColor.b>.136 && diffuseColor.g>diffuseColor.r*.695 &&
       diffuseColor.g-diffuseColor.b>1.16*(diffuseColor.r-diffuseColor.g);
     if(!curl)discard;
    }
    float eyelid=0.;`);
  };
 };
 const neck=new T.Mesh(new T.CylinderGeometry(.032,.035,.083,24),new T.MeshStandardMaterial({color:0xffdfd0,roughness:.92}));
 bones.get('Spine2').add(neck);neck.position.set(0,.079,-.008);neck.visible=false;
 return {base,install,neck};
}

// Express the rest mesh in metres for the existing blink and hair shaders.
// Counter-transform the skin bind; never bake a pose into a vertex or weight.
export function canonicalMesh(template){
 template.updateMatrixWorld(true);
 const m=template.getObjectByProperty('isSkinnedMesh',true);
 const frame=m.matrixWorld.clone();
 m.geometry.applyMatrix4(frame);
 m.bindMatrix.multiply(frame.invert());
 template.add(m);m.position.set(0,0,0);m.quaternion.identity();m.scale.setScalar(1);
 m.frustumCulled=false;m.updateMatrixWorld(true);
 m.material.roughness=.87;m.material.metalness=0;
 return m;
}
