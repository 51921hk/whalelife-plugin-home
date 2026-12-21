/*! SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import * as T from './vendor/three.mjs';
import {nearestFurniture,constrainLock} from './resident-contact.mjs';
const v=()=>new T.Vector3(),smooth=T.MathUtils.smoothstep,clamp=T.MathUtils.clamp;

// Read the existing base-colour map once to distinguish blond tips from the
// skin and the blue/dark butterfly from the scalp on this single mesh.
function colours(material){
 try{
  const image=material.map.image,c=document.createElement('canvas');c.width=c.height=384;
  const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0,384,384);
  return ctx.getImageData(0,0,384,384).data;
 }catch{return null}
}
function binding(geometry,material,part,outfit){
 const {position:p,uv,skinIndex,skinWeight}=geometry.attributes;
 const data=new Float32Array(p.count*4),rgb=part==='body'?colours(material):null;
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i),ax=Math.abs(x),j=i*4;
  if(part==='body'){
   const pixel=4*(Math.min(383,Math.max(0,Math.floor(uv.getY(i)*384)))*384+Math.min(383,Math.max(0,Math.floor(uv.getX(i)*384))));
   const r=rgb?.[pixel],g=rgb?.[pixel+1],b=rgb?.[pixel+2];
   const wingZ=geometry.hasAttribute('_wear_keep')?.081:0;
   if(x>.151&&y>.768&&y<.975&&z>wingZ-.09&&z<wingZ+.10){
    const wing=rgb?Math.max(smooth(b-r,8,35),1-smooth(Math.max(r,g,b),72,145)):smooth(x,.178,.205);
    data[j]=8;data[j+1]=2*smooth(Math.hypot(x-.193,y-.875,z-wingZ-.005),.009,.084);data[j+2]=wing;
   }else if(y>.205&&y<.70){
    const silhouette=Math.max(1-smooth(z,-.014,.023),smooth(ax,.094,.17)*smooth(y,.36,.51));
    data[j+1]=clamp((.69-y)/.45*3,0,3);data[j+2]=silhouette*(rgb?smooth(g-b,15,41):1);
    data[j+3]=1-smooth(x,-.065,.065);
   }
  }else{
   let influence=0;
   for(let k=0;k<4;k++){const id=skinIndex.getComponent(i,k);if([6,7,8,12,13,14].includes(id))influence+=skinWeight.getComponent(i,k)}
   const long=outfit===12;
   data[j]=x>0?12:16;
   data[j+1]=2*clamp(Math.max((ax-.123)/.11,long?(.47-y)/.16:0),0,1);
   data[j+2]=influence*smooth(ax,.089,.166)*(long?1:[5,8,10,11].includes(outfit)?.80:.38);
  }
 }
 geometry.setAttribute('springBinding',new T.BufferAttribute(data,4));
}
export function springRig(template){
 const base=template.getObjectByProperty('isSkinnedMesh',true);
 const bones=Object.fromEntries(base.skeleton.bones.map(b=>[b.name,b]));
 template.updateWorldMatrix(true,true);
 // The reference for each particle follows the bone that carries that region
 // in the authored pose (including sitting). Dynamics are additive on top.
 const reference=(bone,x,y,z)=>{
  const b=bones[bone],point=v().set(x,y,z);base.localToWorld(point);b.worldToLocal(point);
  return {b,point,goal:v(),pos:v(),previous:v(),velocity:v()};
 };
 const hair=side=>[reference('Head',side*.12,.69,-.105),reference('Spine',side*.15,.54,-.154),
  reference('Spine',side*.151,.402,-.139),reference('Hips',side*.074,.252,-.13)];
 const sleeve=(side,prefix)=>[reference(prefix+'Arm',side*.132,.493,.071),reference(prefix+'ForeArm',side*.186,.432,.070),reference(prefix+'Hand',side*.212,.386,.061)];
 const wingZ=base.geometry.hasAttribute('_wear_keep')?.081:0;
 const chains=[hair(1),hair(-1),[reference('Head',.193,.875,wingZ+.005),reference('Head',.207,.91,wingZ+.023),reference('Head',.226,.949,wingZ+.047)],sleeve(1,'Left'),sleeve(-1,'Right')];
 // The kimono hem hangs considerably lower than a hoodie cuff.
 const looseSleeves=['Left','Right'].map((side,i)=>{
  const s=i?-1:1;
  return [reference(side+'Arm',s*.132,.493,.071),reference(side+'ForeArm',s*.181,.413,.069),reference(side+'ForeArm',s*.191,.305,.086)];
 });
 const shortSleeves=chains.slice(3);
 // Shoulder and front locks are not all represented by the two back
 // chains. Constrain the intermediate skinned vertices to this envelope.
 const front={value:[v(),v(),v(),v()]},radius={value:0};
 const anchors=['Spine','Spine2','LeftArm','RightArm'].map(n=>template.getObjectByName(n));
 const offsets=Array.from({length:20},v),uniform={value:offsets};
 const head=reference('Head',0,.756,.042),chest=reference('Spine',0,.509,.066),hips=reference('Hips',0,.332,.070);
 // The broad back curtain extends farther from its centreline than a side
 // lock. Use three outer-envelope probes per side on their original bones.
 const hairBack=[1,-1].map(a=>[null,reference('Spine',a*.136,.554,-.235),
  reference('Hips',a*.104,.390,-.249),reference('Hips',a*.069,.265,-.188)]);
 const centerBack=[null,reference('Spine',0,.554,-.237),reference('Hips',0,.390,-.242),reference('Hips',0,.265,-.165)];
 const probes=[head,chest,hips,...hairBack.flatMap(side=>side.slice(1)),...centerBack.slice(1)],caps=[[head,head,.196],[hips,chest,.104]];
 for(const [name,side] of [['Left',1],['Right',-1]]){
  const upper=reference(name+'Arm',side*.087,.536,.066),elbow=reference(name+'ForeArm',side*.153,.480,.070),hand=reference(name+'Hand',side*.229,.422,.070);
  const clavicle=reference('Spine2',side*.049,.542,.064);
  const bust=reference('Spine',side*.053,.461,.094);
  probes.push(upper,elbow,hand,clavicle,bust);
  caps.push([upper,elbow,.047],[elbow,hand,.039],[clavicle,upper,.063],[clavicle,bust,.075]);
 }
 const normal=v(),axis=v(),closest=v(),delta=v(),local=new T.Matrix3(),inv=new T.Matrix4(),last=v();
 const tight=[.052,.052,.012,.040,.040],particleRadius=[.039,.039,.010,.037,.037];
 let ready=false,lastWear='',lastPose='',amplitude=0;
 function capsuleDistance(point,a,b){
  axis.subVectors(b,a);
  const factor=axis.lengthSq()>1e-9?clamp(delta.subVectors(point,a).dot(axis)/axis.lengthSq(),0,1):0;
  closest.copy(a).addScaledVector(axis,factor);normal.subVectors(point,closest);const length=normal.length();
  if(length>1e-8)normal.multiplyScalar(1/length);else normal.set(0,0,-1);
  return length;
 }
 function step(p,dt,reduced,seat=null,mix=1){
  const rest=reduced||p.motion==='lie'||p.motion==='away',wear=p.wear?.outfit;
  radius.value=p.motion==='sit'||p.kind==='groom'||p.handset?.length ? 1 : 0;
  if(radius.value)for(let i=0;i<4;i++)front.value[i].setFromMatrixPosition(anchors[i].matrixWorld);
  if(rest){if(ready||amplitude)for(const o of offsets)o.set(0,0,0);ready=false;amplitude=0;return}
  base.updateWorldMatrix(true,false);local.setFromMatrix4(inv.copy(base.matrixWorld).invert());
  for(const node of probes)node.goal.copy(node.point).applyMatrix4(node.b.matrixWorld);
  const pos=probes[2].goal;
  const reset=!ready||dt<=0||dt>.16||pos.distanceToSquared(last)>.45**2||wear!==lastWear||lastPose!==p.motion&&p.motion==='sit';
  ready=true;last.copy(pos);lastWear=wear;lastPose=p.motion;
  const count=Math.min(4,Math.max(1,Math.ceil(dt*100))),h=reset?0:dt/count;
  amplitude=0;
  for(let c=0;c<chains.length;c++){
   const chain=c<3?chains[c]:(wear===12?looseSleeves:shortSleeves)[c-3],start=c*4;
   for(const node of chain){
    node.goal.copy(node.point).applyMatrix4(node.b.matrixWorld);
    if(reset){node.pos.copy(node.goal);node.velocity.set(0,0,0)}
   }
   chain[0].pos.copy(chain[0].goal);
   if(!reset)for(let k=0;k<count;k++)for(let i=1;i<chain.length;i++){
    const n=chain[i],parent=chain[i-1],reach=tight[c]*(.5+.5*i/(chain.length-1));
    n.previous.copy(n.pos);
    delta.subVectors(n.goal,n.pos).addScaledVector(axis.subVectors(parent.pos,parent.goal),.6);
    n.velocity.addScaledVector(delta,(c===2?310:190)*h).multiplyScalar(Math.exp(-(c===2?17:13)*h));
    n.pos.addScaledVector(n.velocity,h);
    // Keep link length, then constrain its small excursion and proxy contacts.
    axis.subVectors(n.pos,parent.pos);const length=parent.goal.distanceTo(n.goal);
    if(axis.lengthSq()>1e-10)n.pos.copy(parent.pos).addScaledVector(axis.normalize(),length);
    for(const [a,b,radius] of caps){
     // Allow authored overlaps at the attachment, resist additional overlap.
     const contact=Math.min(radius+particleRadius[c],capsuleDistance(n.goal,a.goal,b.goal));
     const d=capsuleDistance(n.pos,a.goal,b.goal);
     if(d<contact)n.pos.addScaledVector(normal,contact-d);
    }
    // Inertia is limited more tightly than a contact deflection. Release an
    // already deflected strand progressively as it clears the tabletop.
    const release=Math.max(reach,n.previous.distanceTo(n.goal)-.55*h);
    delta.subVectors(n.pos,n.goal).clampLength(0,release);n.pos.copy(n.goal).add(delta);
    const r=c<2&&i===2?.102:c>=3&&wear===12?.084:particleRadius[c],gap=nearestFurniture(n.pos,p.nearby,r,normal,p.support?.id);
    if(gap<r)n.pos.addScaledVector(normal,r-gap);
    if(c<2){
     // Both sides skin the centre seam. Keep it clear when the outer lock
     // already lies beyond the short end of the table.
     for(let probe=0;probe<2;probe++){
      closest.subVectors(n.pos,n.goal).add((probe?centerBack:hairBack[c])[i].goal);
      const fur=.058,backGap=nearestFurniture(closest,p.nearby,fur,normal,p.support?.id);
      if(backGap<fur)n.pos.addScaledVector(normal,fur-backGap);
     }
    }
    const maximum=c<2?.15:c===2?.016:(wear===12?.031:.022);
    delta.subVectors(n.pos,n.goal).clampLength(0,maximum);n.pos.copy(n.goal).add(delta);
    n.velocity.subVectors(n.pos,n.previous).multiplyScalar(1/h).clampLength(0,.9);
   }
   for(let i=1;i<chain.length;i++){
    if(c>=3&&wear===12){
     // Keep a hanging cuff outside the sash while turning.
     const n=chain[i],d=capsuleDistance(n.pos,hips.goal,chest.goal);
     if(d<.186)n.pos.addScaledVector(normal,Math.min(.040,.186-d));
    }
    if(c<2&&seat?.plane)constrainLock(chain[i].pos,seat,smooth(mix,.30,.86));
    const n=chain[i],d=offsets[start+i].subVectors(n.pos,n.goal);
    amplitude=Math.max(amplitude,d.length());d.applyMatrix3(local);
   }
  }
 }
 function bind(g,mat,part,outfit){
  binding(g,mat,part,outfit);
  const previous=mat.onBeforeCompile,key=mat.customProgramCacheKey();
  mat.onBeforeCompile=function(shader,...args){
   previous.call(this,shader,...args);shader.uniforms.springOffset=uniform;
   shader.vertexShader='attribute vec4 springBinding; uniform vec3 springOffset[20];\n'+shader.vertexShader;
   if(part==='body'){
    Object.assign(shader.uniforms,{frontBones:front,frontWeight:radius});
    shader.vertexShader=`uniform vec3 frontBones[4];
    uniform float frontWeight;
    vec3 hairContact(vec3 p,vec3 a,vec3 b,float radius){
     vec3 axis=b-a;
     vec3 d=p-a-axis*clamp(dot(p-a,axis)/max(dot(axis,axis),.000001),0.,1.);
     float len=length(d);
     return d*(max(0.,radius-len)/max(len,.0001));
    }
    `+shader.vertexShader;
   }
   // Apply after the outfit's original skin and seated-skirt correction.
   shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>',`
    int baseId=int(springBinding.x);float along=springBinding.y;
    int link=int(min(floor(along),2.));float blend=along-float(link);
    vec3 shift=mix(springOffset[baseId+link],springOffset[baseId+link+1],blend);
    if(springBinding.w>0.)shift=mix(shift,mix(springOffset[4+link],springOffset[5+link],blend),springBinding.w);
    transformed+=shift*springBinding.z;
    ${part==='body'?`
    if(frontWeight>0. && springBinding.x<1. && springBinding.z>.035 && position.y>.36 && position.y<.65){
     vec3 hp=(modelMatrix*vec4(transformed,1.)).xyz;
     mat3 basis=mat3(modelMatrix);float unit=length(basis[0]);
     vec3 shoulder=position.x>0.?frontBones[2]:frontBones[3];
     vec3 stem=frontBones[1]+basis[2]*.014;
     vec3 collar=hairContact(hp,stem,shoulder,.068*unit);
     vec3 chest=hairContact(hp+collar,frontBones[0]+basis[2]*.023,stem,.102*unit);
     vec3 deflect=collar+chest;
     transformed+=(deflect*basis)/(unit*unit)*min(1.,.060/max(.0001,length(deflect)))
         *smoothstep(.035,.46,springBinding.z)*smoothstep(.36,.425,position.y)*(1.-smoothstep(.606,.65,position.y));
    }`:''}
    #include <project_vertex>`);
  };mat.customProgramCacheKey=()=>key+'/spring';
 }
 return {step,bind,offsets};
}
