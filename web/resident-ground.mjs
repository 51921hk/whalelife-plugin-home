/*! SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import * as T from './vendor/three.mjs';
const shaded=new WeakSet();
// Gently grade indirect diffuse near the floor after existing material hooks.
// One material program, no screen-space buffer or extra light.
export function groundBounce(material){
 if(!material?.isMeshStandardMaterial||shaded.has(material))return;
 shaded.add(material);const compile=material.onBeforeCompile,key=material.customProgramCacheKey();
 material.onBeforeCompile=function(shader,...args){
  compile.call(this,shader,...args);
  shader.vertexShader='varying float contactHeight;\n'+shader.vertexShader.replace('#include <project_vertex>',
   '#include <project_vertex>\ncontactHeight=(modelMatrix*vec4(transformed,1.)).y;');
  shader.fragmentShader='varying float contactHeight;\n'+shader.fragmentShader.replace('#include <lights_fragment_end>',
   '#include <lights_fragment_end>\nreflectedLight.indirectDiffuse*=mix(vec3(.969,.958,.947),vec3(1.,1.,1.),smoothstep(.015,.48,contactHeight));');
 };material.customProgramCacheKey=()=>key+'/ground';
}
export function soleContacts(actor){
 const pad=document.createElement('canvas');pad.width=pad.height=64;
 const brush=pad.getContext('2d'),fade=brush.createRadialGradient(32,32,0,32,32,32);
 fade.addColorStop(0,'rgba(255,255,255,.90)');fade.addColorStop(.35,'rgba(255,255,255,.72)');
 fade.addColorStop(.72,'rgba(255,255,255,.17)');fade.addColorStop(1,'rgba(255,255,255,0)');
 brush.fillStyle=fade;brush.fillRect(0,0,64,64);
 const geo=new T.PlaneGeometry(1,1).rotateX(-Math.PI/2);
 const opacity=new T.InstancedBufferAttribute(new Float32Array(3),1);
 geo.setAttribute('soleOpacity',opacity);
 const mat=new T.MeshBasicMaterial({color:0x594737,map:new T.CanvasTexture(pad),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
 mat.onBeforeCompile=s=>{
  s.vertexShader='attribute float soleOpacity; varying float contactAlpha;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ncontactAlpha=soleOpacity;');
  s.fragmentShader='varying float contactAlpha;\n'+s.fragmentShader.replace('#include <map_fragment>','#include <map_fragment>\ndiffuseColor.a*=contactAlpha;');
 };
 const mesh=new T.InstancedMesh(geo,mat,3);mesh.name='双脚接触阴影';mesh.frustumCulled=false;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
 actor.add(mesh);
 const footWorld=new T.Vector3(),dir=new T.Vector3(),q=new T.Quaternion(),m=new T.Object3D();
 function stamp(i,x,z,y,yaw,w,d,alpha){
  m.position.set(x,y,z);m.rotation.set(0,yaw,0);m.scale.set(w,1,d);m.updateMatrix();
  mesh.setMatrixAt(i,m.matrix);opacity.setX(i,alpha);
 }
 return (p,feet,sole=.091)=>{
  mesh.visible=p.motion!=='lie'&&p.motion!=='away'&&!!feet;
  if(!mesh.visible)return;
  stamp(2,0,0,(p.floor||0)+.004-actor.position.y,0,.65,.55,p.motion==='sit'?0:.145);
  for(let i=0;i<2;i++){
   const foot=feet[i];foot.getWorldPosition(footWorld);foot.getWorldQuaternion(q);
   dir.set(0,0,1).applyQuaternion(q);const yaw=Math.atan2(dir.x,dir.z);
   footWorld.x+=Math.sin(yaw)*.021;footWorld.z+=Math.cos(yaw)*.021;
   // At a rug edge an adjacent higher layer must not project a
   // contact disc through the calf. Match the actual ankle support.
   const sampled=p.floorAt?.(footWorld.x,footWorld.z)??p.floor??0;
   const ground=sampled>footWorld.y-sole+.022?Math.min(p.floor??0,footWorld.y-sole-.004):sampled;
   const lift=Math.max(0,p.feet?.[i]?.lift??(footWorld.y-ground-sole));
   actor.worldToLocal(footWorld);
   const air=T.MathUtils.smoothstep(lift,0,.075);
   stamp(i,footWorld.x,footWorld.z,ground+.004-actor.position.y,yaw-actor.rotation.y,.18+.070*air,.253+.086*air,.57*(1-air)+.055*(1-T.MathUtils.smoothstep(lift,.07,.16)));
  }
  mesh.instanceMatrix.needsUpdate=true;opacity.needsUpdate=true;
 };
}
