/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import * as T from './vendor/three.mjs';
import {limitsFor} from './resident-rig.mjs';

export function jointName(name){
 return (name||'').replace(/^mixamorig[:_]?/i,'').replace(/^(Left|Right)UpLeg$/,'$1Thigh').replace(/^(Left|Right)Leg$/,'$1Calf');
}

// Change joint coordinate frames in memory, never the source file. Retain
// the bind deformation B * inverseBind for every vertex, including fingers.
// The motion solver expects +Y up, +Z forward and unit-length world axes.
export function prepareRig(template){
 template.updateMatrixWorld(true);
 const nodes=[],skins=new Set(),bones=new Map(),original=new Map();
 template.traverse(b=>{
  if(b.isSkinnedMesh)skins.add(b.skeleton);
  if(!b.isBone)return;
  b.name=jointName(b.name);
  nodes.push(b);bones.set(b.name,b);original.set(b,b.matrixWorld.clone());
 });
 const active=nodes.filter(b=>limitsFor(b.name));
 if(active.length!==15||new Set(active.map(b=>b.name)).size!==15)throw Error('请使用单套完整的 Mixamo 人形骨架。');
 const pos=b=>new T.Vector3().setFromMatrixPosition(original.get(b));
 const hip=bones.get('Hips'),center=pos(hip),frame=new T.Group();
 // Bake parent-axis rotations above the hips into a static carrier.
 hip.parent.add(frame);frame.updateWorldMatrix(true,false);
 frame.attach(hip);template.attach(frame);
 frame.position.set(0,0,0);frame.quaternion.identity();frame.scale.setScalar(1);
 const correction=new Map(),down=new T.Vector3(0,-1,0);
 for(const side of ['Left','Right']){
  const get=id=>bones.get(side+id);
  for(const [from,to] of [['Arm','ForeArm'],['ForeArm','Hand'],['Thigh','Calf'],['Calf','Foot']]){
   const axis=pos(get(to)).sub(pos(get(from))).normalize();
   correction.set(get(from),new T.Quaternion().setFromUnitVectors(axis,down));
  }
 }
 for(const b of nodes){
  const parent=b.parent;
  parent.updateWorldMatrix(true,false);
  b.position.copy(parent.worldToLocal(pos(b)));b.quaternion.identity();b.scale.setScalar(1);
  b.updateMatrixWorld(true);
 }
 // Rest arms are now anatomical rather than A-pose. Apply each segment's
 // correction around its proximal end and carry its children along.
 for(const b of nodes){
  const parent=b.parent,rotation=correction.get(parent);
  if(rotation)b.position.applyQuaternion(rotation);
  if(!correction.has(b)&&rotation&&!b.name.endsWith("Foot"))correction.set(b,rotation);
 }
 template.updateMatrixWorld(true);
 for(const skin of skins){
  // SkeletonUtils may share inverse matrices between clones.
  skin.boneInverses=skin.boneInverses.map((inv,i)=>{
   const b=skin.bones[i],m=original.get(b);
   if(!m)return inv.clone();
   const rot=new T.Matrix4().makeRotationFromQuaternion(correction.get(b)||new T.Quaternion());
   return rot.multiply(new T.Matrix4().makeTranslation(...pos(b).negate().toArray())).multiply(m).multiply(inv);
  });
 }
 frame.position.set(-center.x,0,-center.z);
 template.updateMatrixWorld(true);
 return {bones,ankle:posAt(bones.get('LeftFoot')).y,hip:hip.position.y,head:posAt(bones.get('Head')).y};
}
function posAt(b){return b.getWorldPosition(new T.Vector3())}


// The supplied resident has an unarticulated fin behind the hips. In the
// normalized body frame, curl the end over a seat or to one side of the bed.
// Only the bundled mesh uses this offset. Each instance owns its uniforms.
export function tailPose(template){
 const pose=new T.Vector2();
 const mesh=template.getObjectByProperty('isSkinnedMesh',true);
 if(!mesh||Array.isArray(mesh.material))return pose;
 const material=mesh.material=mesh.material.clone();
 const frame=mesh.matrixWorld.clone();
 material.customProgramCacheKey=()=> 'fitted-fin-v2';
 material.onBeforeCompile=shader=>{
  shader.uniforms.finPose={value:pose};
  shader.uniforms.toBody={value:frame};
  shader.uniforms.toMesh={value:frame.clone().invert()};
  shader.vertexShader='uniform vec2 finPose;uniform mat4 toBody,toMesh;\n'+shader.vertexShader.replace(
   '#include <skinning_vertex>',`#include <skinning_vertex>
   if(finPose.x+finPose.y>0.0){
    vec3 p=(toBody*vec4(transformed,1.0)).xyz;
    // The fin was weighted to the thighs. Sample its bind coordinates
    // before the seated thigh rotation can sweep it through the chair.
    vec3 rest=(toBody*vec4(position,1.)).xyz;
    rest.z-=.1245;
    float rear=smoothstep(.068,.17,-rest.z)*(1.-smoothstep(.33,.39,rest.y));
    // This rig has no tail joint. Bend around the root along a lateral
    // arc instead of folding the tip back through the chair.
    float u=max(0.,-rest.z-.077);
    float theta=1.55*smoothstep(.0,.17,u);
    vec3 curled=vec3(.94*u*sin(theta)+rest.x*cos(theta),
     .329+.64*(rest.y-.17)+.048*smoothstep(.03,.22,u),
     -.043-.038*sin(7.*u)+rest.x*sin(theta)*.58);
    p=mix(p,curled,finPose.x*rear);
    if(rest.z<-.038 && rest.y<.38)
     p.y=mix(p.y,max(p.y,.314),finPose.x*smoothstep(.038,.08,-rest.z));
    float a=finPose.y*rear*1.54;
    vec2 q=vec2(p.x,p.z+.065);
    p.x=(cos(a)*q.x-sin(a)*q.y)*(1.-.43*finPose.y*rear);
    p.z=mix(sin(a)*q.x+cos(a)*q.y-.065,-.07,finPose.y*rear*.72);
    transformed=(toMesh*vec4(p,1.)).xyz;
   }`);
 };
 return pose;
}
