/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import * as T from './vendor/three.mjs';
import {avatarChannels} from './avatar-channels.mjs';
import {prepareRig} from './mixamo.mjs';
import {loadModel,disposeModel} from './glb-model.mjs';
import {soleContacts} from './resident-ground.mjs';
import {rigControl} from './resident-rig.mjs';
import {checkResident,avatarUrl,modelLevel} from './model-rules.mjs';

// Cut only this private render instance. A close near-plane by itself would
// leave hair, eyes and the inside of a single-mesh head in front of the lens.
export function trimHead(mesh,ceiling){
 const g=mesh.geometry,positions=g.attributes.position;
 if(!positions||!mesh.isMesh)return;
 const point=new T.Vector3(),joint=g.attributes.skinIndex,weight=g.attributes.skinWeight;
 const hidden=mesh.skeleton?.bones.map(b=>{
  for(let n=b;n;n=n.parent)if(n.isBone&&/^(Head|Neck)|hair|bangs/i.test(n.name))return true;
  return false;
 });
 const mask=new Uint8Array(positions.count);
 for(let i=0;i<positions.count;i++){
  let sum=0;
  if(hidden&&weight&&joint)for(let k=0;k<4;k++)if(hidden[joint.getComponent(i,k)])sum+=weight.getComponent(i,k);
  mesh.getVertexPosition(i,point).applyMatrix4(mesh.matrixWorld);
  mask[i]=+(sum>.30||point.y>ceiling);
 }
 const count=g.index?.count??positions.count,idx=i=>g.index?g.index.getX(i):i;
 const indices=[],groups=g.groups.length?g.groups:[{start:0,count,materialIndex:0}];
 const copy=g.clone();copy.clearGroups();
 for(const group of groups){
  const start=indices.length;
  for(let i=group.start;i+2<Math.min(count,group.start+group.count);i+=3){
   const a=idx(i),b=idx(i+1),c=idx(i+2);
   if(!mask[a]&&!mask[b]&&!mask[c])indices.push(a,b,c);
  }
  if(indices.length>start)copy.addGroup(start,indices.length-start,group.materialIndex);
 }
 copy.setIndex(indices);copy.setDrawRange(0,indices.length);
 mesh.geometry=copy;mesh.castShadow=false;mesh.frustumCulled=false;
}
export async function playerBody(id,signal,row){
 const level=row?.id===id?modelLevel(row):0;
 if(level)try{
  return await buildBody(id,signal,avatarUrl(row),level);
 }catch(e){signal.throwIfAborted()}
 return buildBody(id,signal,id==='default'?'./models/default.glb':avatarUrl({id}),0);
}
async function buildBody(id,signal,url,level){
 const reply=await fetch(url,{cache:'no-store',signal});
 if(!reply.ok)throw Error('这个模型暂时不可用，请在「设置 → 住户造型」中检查。');
 const bytes=await reply.arrayBuffer();signal.throwIfAborted();
 checkResident(new Uint8Array(bytes));
 const {template,dimensions}=await loadModel(bytes,{bundledResident:true});
 const actor=new T.Group();actor.add(template);actor.userData.playerBody=true;
 try{
  signal.throwIfAborted();
  const unit=1/dimensions.height;
  if(!Number.isFinite(unit)||unit<=0)throw Error('模型高度异常。');
  for(const child of template.children){child.position.multiplyScalar(unit);child.scale.multiplyScalar(unit)}
  const rig=prepareRig(template),bones=rig.bones;
  if(!(rig.head>rig.hip&&rig.hip>rig.ankle&&rig.head<1.1))throw Error('请使用直立的 Y 轴向上人形模型。');
  const eye=Math.min(.948,Math.max(.76,rig.head+(1-rig.head)*.40));
  const cut=Math.min(eye-.087,rig.head-.018);
  template.traverse(m=>{if(m.isMesh)trimHead(m,cut)});
  const solver=rigControl(template,rig.ankle),shadows=soleContacts(actor);
  const feet=['LeftFoot','RightFoot'].map(k=>bones.get(k));
  const point=new T.Vector3();
  const dynamics=id==='default'?null:avatarChannels(template).body;
  const reduced=dynamics&&matchMedia('(prefers-reduced-motion: reduce)');
  let lastVisible;
  const bind=feet.map(b=>b.getWorldPosition(point).clone());
  const stride=Math.min(.19,(rig.hip-rig.ankle)*.41);
  function move(p,height,time,dt,floorAt,fov,lean){
   const scale=height/eye;
   template.scale.setScalar(scale);
   // Looking down, the eyes sit in front of the sternum. Frame the collar
   // below the viewport even on a tall screen, without moving the camera
   // through a wall. The displacement only applies to this body rendering.
   const down=T.MathUtils.smoothstep(-p.pitch,.52,1.48);
   const sitting=p.seatMix||0;
   const back=(1-sitting)*down*Math.max(0,scale*(.252+.004*(fov-69))-lean);
   actor.position.set(p.x+Math.sin(p.yaw)*back,p.ground,p.z+Math.cos(p.yaw)*back);
   if(sitting)actor.position.y+=(p.seatY+.085-rig.hip*scale-p.ground)*sitting;
   actor.rotation.y=(sitting?p.seatYaw:p.yaw)+Math.PI;
   actor.updateMatrixWorld(true);solver.restore();
   const effort=Math.min(1,p.amount),pose={phase:p.phase,effort,age:time*.001,motion:'walk',
    acceleration:0,angular:0,floor:p.ground,floorAt,feet:[]};
   for(let i=0;i<2;i++){
    const t=p.phase+i*Math.PI,extent=Math.cos(t)*stride*effort;
    const swing=Math.max(0,-Math.sin(t));
    const foot=point.copy(bind[i]);
    // The character's +X is camera left. Keep the feet apart on strafes.
    foot.x-=extent*p.side*.37;
    foot.z+=extent*p.advance;
    foot.applyMatrix4(template.matrixWorld);
    const floor=floorAt(foot.x,foot.z);
    pose.feet.push({x:foot.x,z:foot.z,yaw:actor.rotation.y,lift:swing*swing*.083*effort,floor:Math.abs(floor-p.ground)<.14?floor:p.ground});
   }
   if(sitting){
    pose.motion='sit';pose.transfer=sitting;solver.relax(pose);
   }else solver.walk(pose,actor);
   solver.finish(false,pose,'',dt);solver.fingers(pose,dt);
   if(dynamics){
    pose.x=p.x;pose.z=p.z;
    dynamics(pose,reduced.matches||time-lastVisible>200?-1:dt,actor.rotation.y);
    lastVisible=time;
   }
   shadows(pose,feet,rig.ankle*scale);
  }
  return {actor,move,level,dispose(){actor.removeFromParent();actor.traverse(o=>{if(o.isInstancedMesh)o.dispose()});disposeModel(actor)}};
 }catch(e){disposeModel(actor);throw e}
}
