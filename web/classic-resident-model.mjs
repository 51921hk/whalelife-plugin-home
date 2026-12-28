/*! SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {motionPlayer,classicMotionRig} from './custom-motion.mjs';
import * as T from './vendor/three.mjs';
import {springRig} from './resident-spring.mjs';
import {armGuard} from './classic-resident-contact.mjs';
import {soleContacts,groundBounce} from './resident-ground.mjs';
import {residentExpression} from './resident-expression.mjs';
import {rigControl} from './classic-resident-rig.mjs';
import {turnLimit} from './classic-resident-stride.mjs';
import {dresser} from './wear.mjs';
import {bedRest,eyelids} from './resident-rest.mjs';
import {quiltBed} from './resident-activity.mjs';
import {handheld,usingPhone} from './resident-phone.mjs';
import {modelBytes} from './model-cache.mjs';
import {slice} from './home-runtime.mjs';
import {loadModel} from './glb-model.mjs';

// Layer gestures over the current arm pose. rig.restore() owns all 15
// channels, including both palms. Never translate a shoulder to reach a prop.
export function gestures(template){
 const bones=['RightArm','RightForeArm','LeftArm','LeftForeArm'].map(name=>template.getObjectByName(name));
 const axis=new T.Vector3(),inverse=new T.Quaternion(),orientation=new T.Quaternion(),turn=new T.Quaternion();
 const palms=['RightHand','LeftHand'].map(n=>template.getObjectByName(n));
 const relaxed=[0,0,0,0],pose=[0,0,0,0];
 const phoneRotation=new T.Quaternion(),euler=new T.Euler(0,0,0,'ZYX');
 let previousTime=0,gripWeight=0,groomWeight=0,collarWeight=0;
 return {
  apply(p,actor,time){
   const dt=time-previousTime;previousTime=time;
   if(p.motion==='lie'){pose.fill(0);gripWeight=groomWeight=collarWeight=0;return ''}
   const wave=Math.sin(time*2.3),tap=Math.sin(time*5),sip=(1-Math.cos(time*.95))*.5;
   let angles,gesture;
   const phone=usingPhone(p);
   if(phone){gesture=({phoneRead:'滑动翻页',phoneChat:'看群消息',phoneBili:'浏览视频'})[p.handset];angles=relaxed}
   else if(p.motion==='walk'||p.motionId)angles=relaxed;
   else if(p.kind==='groom'){gesture='对镜理发';angles=[-.93-.17*wave,-1.30-.10*wave,-.33,-.55]}
   else if(p.kind==='shoes'||p.entryAction==='shoes'){gesture=p.adjustShoes?'整理鞋履':'换鞋';angles=p.adjustShoes?[-.31-.05*wave,-.19,-.29+.04*wave,-.19]:[-.47-.10*wave,-.27,-.45+.09*wave,-.26]}
   else if(p.kind==='entryMirror'||p.entryAction==='entryMirror'){gesture='整理衣领';angles=[-.40,-1.45-.12*wave,-.42,-1.42+.12*wave]}
   else if(p.kind==='wash'){gesture='洗漱';angles=[-.73-.12*wave,-.95-.12*wave,-.70+.12*wave,-.97+.10*wave]}
   else if(p.kind==='bathroom'){gesture='短暂停留';angles=relaxed}
   else if(p.kind!=='wardrobe'&&/洗澡|洗脸|化妆/.test(p.label)){gesture='洗漱';angles=[-.98-.17*wave,-1.12,-.85+.2*wave,-1.25]}
   else if(p.kind==='cook'){gesture='料理';angles=[-.66-.14*wave,-.72-.23*tap,-.48,-.72]}
   else if(p.kind==='meal'&&!p.waitMeal||/红茶|喝茶|吃.*饭/.test(p.label)){gesture='进食饮茶';angles=[-.33-.65*sip,-.7-.65*sip,-.17,-.28]}
   else if(/读书|看书|小说|日记/.test(p.label)){gesture='阅读书写';angles=[-.35,-.83-.08*wave,-.33,-.82]}
   else if(p.kind==='desk'&&/电脑|游戏|galgame/i.test(p.label)){gesture='使用电脑';angles=[-.84,.31-.075*tap,-.83,.32+.068*tap]}
   else if(p.kind==='wardrobe'){gesture='整理';angles=[-.62-.33*wave,-.64,-.65+.3*wave,-.55]}
   else angles=relaxed;
   const approach=1-Math.exp(-Math.max(0,dt)*9);
   gripWeight+=((phone?1:0)-gripWeight)*approach;
   groomWeight+=((gesture==='对镜理发'?1:0)-groomWeight)*approach;
   collarWeight+=((gesture==='整理衣领'?1:0)-collarWeight)*approach;
   if(groomWeight+collarWeight+gripWeight<.001&&angles===relaxed&&pose.every(v=>Math.abs(v)<.001))return gesture||'';
   for(let i=0;i<4;i++)pose[i]+=(angles[i]-pose[i])*approach;
   actor.getWorldQuaternion(orientation);
   bones.forEach((bone,i)=>{
    if(!bone)return;
    bone.parent.getWorldQuaternion(inverse).invert();
    axis.set(1,0,0).applyQuaternion(orientation).applyQuaternion(inverse);
    bone.quaternion.premultiply(turn.setFromAxisAngle(axis,pose[i]));
    // Reach up beside the temple, then trace the lock down to the ear.
    // Offsets are in the rig's rest axes, before clearance and soft stops.
    if(groomWeight>.001&&i<2){
     if(i===0)euler.set(-.70-.13*wave,.25,-.57+.085*wave,'ZYX');
     else euler.set(-1.68-.12*wave,.24,-.035,'ZYX');
     bone.quaternion.slerp(phoneRotation.setFromEuler(euler),groomWeight);
    }
    if(collarWeight>.001){
     const side=i<2?1:-1;
     if(i%2===0)euler.set(-.34+side*.06*wave,side*.70,-side*.035,'ZYX');
     else euler.set(-1.68+side*.13*wave,side*.24,-side*.15,'ZYX');
     bone.quaternion.slerp(phoneRotation.setFromEuler(euler),collarWeight);
    }
    if(gripWeight>.001){
     const tapping=p.handset==='phoneChat'?tap:wave;
     const side=i<2?1:-1,swipe=i===3?.025*tapping:0;
     if(i%2===0)euler.set(-.44+.014*wave,side*.704,side*.375,'ZYX');
     else euler.set(-1.13+swipe,side*.245,side*.243,'ZYX');
     bone.quaternion.slerp(phoneRotation.setFromEuler(euler),gripWeight);
    }
   });
   for(let i=0;i<2;i++){
    const sign=i?-1:1;
    palms[i].quaternion.slerp(phoneRotation.setFromEuler(euler.set(.45,sign*.225,sign*.37,'ZYX')),gripWeight);
   }
   return gesture||'';
  }
 };
}

export function residentModel(scene,stage,redraw,furniture,refreshShadows,profile={}){
 const guest=!!profile.guest;
 const rest=bedRest(furniture,refreshShadows);let expression,change;
 const actor=new T.Group(),body=new T.Group();actor.name=guest?'同住者':'主住户';actor.visible=false;actor.add(body);scene.add(actor);
 const contact=soleContacts(actor);
 let custom,spring,guard,feet,phone,head,headY,headZ,neck;
 let reaction=null;
 const localHit=new T.Vector3();
 // Reuse the local smile and nod, without creating a touch chat turn.
 document.addEventListener('home:gift',e=>{
  if(!actor.visible||guest!==(e.detail.resident==='companion'))return;
  reaction={kind:'pat',side:guest?-1:1,at:performance.now()};redraw();
 });
 function touch(ray,time){
  const volume=pickVolumes[0];if(!head||!volume||!actor.visible)return;
  pickSphere.center.copy(volume.point).applyMatrix4(head.matrixWorld);pickSphere.radius=volume.r;
  if(!ray.intersectSphere(pickSphere,localHit))return;
  head.worldToLocal(localHit).sub(volume.point);
  const {x,y,z}=localHit;
  // Coordinates relative to the animated skull, not fixed screen rectangles.
  const cheek=z>.082&&((Math.abs(x)-.084)/.075)**2+((y+.106)/.057)**2<=1;
  if(!cheek&&y<-.063)return;
  const kind=cheek?'cheek':'pat';
  reaction={kind,side:x>0?1:-1,at:time};return kind;
 }
 const pickVolumes=[],pickSphere=new T.Sphere(),pickHit=new T.Vector3();
 let rig,mixer,clips,hands,playing='',retriedAt=0,loading=false,height,scale=1,seatHip,base=0,contactKey='',contactReady=false,lastTime=0;
 let notice=false,facing;
 const from=new T.Vector3(),upright=new T.Quaternion(),flat=new T.Quaternion(),origin=new T.Vector3();
 const jointBlend=[],hipBlend=new T.Vector3();
 let hipJoint,blendAt=-1e9,wasWalking=false;
 const seatOffset=new T.Vector3(),seatTarget=new T.Vector3();
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 async function load(){
  if(mixer||loading||performance.now()<retriedAt)return;
  loading=true;
  try{
   const model=guest?await profile.source.fit():await loadModel(await modelBytes('./models/primary.glb',{resident:true,signal:AbortSignal.timeout(60000)}),{bundledResident:true});
   if(!guest)profile.source?.publish(model);
   const {template,dimensions,animations}=model;
   await slice();
   mixer=new T.AnimationMixer(template);clips=new Map(animations.map(c=>[c.name,c]));height=dimensions.height;
   scale=1.48*(guest?profile.scale():1)/height;body.add(template);template.scale.setScalar(scale);hands=gestures(template);expression=residentExpression(template,eyelids(template));spring=springRig(template);guard=armGuard(template);
   await slice();
   feet=['LeftFoot','RightFoot'].map(n=>template.getObjectByName(n));
   head=template.getObjectByName('Head');headY=head.position.y;headZ=head.position.z;
   neck=new T.Mesh(new T.LatheGeometry([new T.Vector2(.044,-.049),new T.Vector2(.034,-.026),new T.Vector2(.033,.003),new T.Vector2(.038,.024),new T.Vector2(.040,.040)],24),new T.MeshStandardMaterial({color:0xffdcca,roughness:.88}));
   neck.name='颈部衔接';neck.position.set(0,headY-.003,.006);neck.scale.z=.92;groundBounce(neck.material);head.parent.add(neck);
   phone=handheld(actor,template,profile.phoneStage||stage,redraw);
   change=dresser(template,stage,redraw,spring);
   const mesh=template.getObjectByProperty('isSkinnedMesh',true);spring.bind(mesh.geometry,mesh.material,'body');groundBounce(mesh.material);
   await slice();
   // Small bone-local picking volumes follow seated and moving bodies.
   // Avoid raycasting the animated 8K character mesh on pointer move.
   for(const [bone,y,z,r] of [['Head',.754,.035,.199],['Spine',.49,.056,.145],['Hips',.31,.06,.122]]){
    const joint=template.getObjectByName(bone);
    const point=joint.worldToLocal(mesh.localToWorld(new T.Vector3(0,y,z)));
    pickVolumes.push({joint,point,r:r*scale});
   }
   // Sample the actual sitter's pelvis. Its rest height differs from a human-proportioned rig.
   custom=motionPlayer(classicMotionRig(template),stage,redraw);
   rig=rigControl(template);template.traverse(b=>{if(b.isBone)jointBlend.push([b,new T.Quaternion()])});
   const hip=hipJoint=template.getObjectByName('Hips');
   if(hip&&clips.has('sit_idle')){
    const a=mixer.clipAction(clips.get('sit_idle'));a.play();mixer.update(0);template.updateWorldMatrix(true,true);
    seatHip=template.parent.worldToLocal(hip.getWorldPosition(new T.Vector3()));a.stop();
   }
   template.traverse(o=>{if(o.isMesh)o.castShadow=false});
   if(guest)profile.status('');else if(notice){document.getElementById('resident-model-status').textContent='';notice=false}
   stage.dataset.residentLoaded='true';
  }catch(error){
   if(!guest)profile.source?.publish(null);
   mixer=null;retriedAt=performance.now()+15000;notice=true;
   if(guest){profile.status('同住者模型载入失败，请在设置里检查路径与格式。');console.warn('家 · 同住者',error);return}
   document.getElementById('resident-model-status').textContent='主住户的模型暂时无法载入，正在重试。';
  }finally{loading=false;redraw()}
 }
 function step(p,time,view){
  if(p?.motion!=='lie')rest.clear();
  actor.visible=!!p&&p.motion!=='away'&&!!mixer;
  if(!p||p.motion==='away'){custom?.(null,time);phone?.pose(null);if(p&&spring)spring.step(p,0,true);if(facing!==undefined)expression?.reset();facing=undefined;delete stage.dataset.residentMotion;delete stage.dataset.residentGesture;return false}
  if(loading){actor.visible=false;return false}
  if(!mixer){void load();return false}
  change(p.wear);
  // On a cold invitation the model and the shared clothes arrive separately.
  if(guest&&!stage.dataset.residentWear){actor.visible=false;return false}
  if(guest)profile.ready();
  const sit=p.motion==='sit',lie=p.motion==='lie',s=p.support;
  const name=lie?'lie':p.motion==='walk'?'walk':sit?(p.leaving||p.age<clips.get('sit_down').duration?'sit_down':'sit_idle'):'idle';
  const dt=Math.max(0,(time-lastTime)/1000);
  if(facing===undefined)facing=p.yaw;
  else{
   const angle=Math.atan2(Math.sin(p.yaw-facing),Math.cos(p.yaw-facing));
   facing+=T.MathUtils.clamp(angle,-turnLimit*dt,turnLimit*dt);
  }
  const walking=name==='walk'&&p.feet?.length===2;
  if(wasWalking&&!walking){
   for(const [bone,q] of jointBlend)q.copy(bone.quaternion);
   hipBlend.copy(hipJoint.position);blendAt=time;
  }
  wasWalking=walking;
  // Restore the sampled pose before changing actions: stopping an action
  // restores unanimated channels, including the straight legs of the bed pose.
  rig.restore();expression.restore();
  if(playing!==name){
   const old=clips.get(playing),action=mixer.clipAction(clips.get(name));action.reset();
   if(name==='sit_down'){action.setLoop(T.LoopOnce,1);action.clampWhenFinished=true;action.time=p.age}
   if(lie||playing==='lie'){mixer.stopAllAction();action.reset();action.paused=lie}
   else if(old){mixer.clipAction(old).fadeOut(.24);action.fadeIn(.24)}
   action.play();playing=name;
  }
  if(name==='walk'){
   const a=mixer.clipAction(clips.get(name));a.paused=!!walking;
   if(walking)a.time=(p.phase/(2*Math.PI)%1)*clips.get(name).duration;
  }
  if(sit&&name==='sit_down'){
   const a=mixer.clipAction(clips.get(name));a.paused=true;a.time=(p.transfer??1)*clips.get(name).duration;
  }
  mixer.update(Math.min(.15,Math.max(0,(time-lastTime)/1000)));rig.capture();lastTime=time;
  stage.dataset.residentMotion=p.motion;
  const key=s?[s.id,p.x,p.z,s.y,s.h,s.yaw].join('/'):'';
  if(key!==contactKey){contactKey=key;contactReady=false}
  if(s&&(sit||lie&&s.model!==quiltBed)&&!contactReady){
   const hit=s.id==='garden-bench'?{y:s.seatY}:furniture.surfaceAt(p.x,p.z,undefined,s.id);
   base=hit?.y??s.y+s.h*(lie?.63:.48);contactReady=!!hit;
  }
  actor.position.set(p.x,.003,p.z);actor.rotation.set(0,facing,0);body.scale.setScalar(1);
  body.position.set(0,p.floor||0,0);body.rotation.x=0;
  const mix=T.MathUtils.smoothstep(p.transfer??1,0,1);
  if(sit&&s){
   const hip=seatHip||{x:0,y:.34,z:-.22};
   seatTarget.set(-hip.x,base+.095-hip.y-(p.floor||0),-hip.z).multiplyScalar(mix);
   if(p.companion&&!p.sharedSeat)seatTarget.x+=Math.min(.24,s.w*.12)*mix;
  }else if(lie){
   if(!rest.place(actor,body,s,p.sleeping,guest?profile.scale():1)){
    // Wait for the bed instead of floating above its temporary preview.
    actor.visible=s?.model!==quiltBed;
    body.rotation.x=-Math.PI/2+.14;
    body.position.set(0,(s?base:p.floor||0)+.015,height*scale*.47);
   }
  }
  if(!sit||!s)seatTarget.set(0,0,0);
  if(lie)seatOffset.set(0,0,0);
  else{
   seatOffset.lerp(seatTarget,dt>.55?1:1-Math.exp(-8*dt));
   body.position.add(seatOffset);
  }
  if(p.stand&&(sit||lie)&&mix<1){
   // Leave the floor route at the docking point before mounting the support.
   from.set(p.stand.x,.003,p.stand.z);upright.setFromAxisAngle(origin.set(0,1,0),facing);
   const traverse=T.MathUtils.smoothstep(mix,.19,.90);
   actor.position.lerpVectors(from,actor.position,traverse);
   const lift=lie?Math.max(.24,(s?.h??.55)*.66):.07;
   actor.position.y+=lift*Math.sin(Math.PI*mix);
   actor.quaternion.slerp(upright,1-traverse);
   body.quaternion.slerp(flat,1-mix);
   if(lie)body.position.multiplyScalar(mix);
  }
  // Head height follows the pose. Fit clothing to the body in wear.mjs so
  // changing an outfit never stretches the neck or moves the gaze pivot.
  const nod=usingPhone(p) ? 1 : ['cook','desk','wardrobe'].includes(p.kind) ? .55 : 0;
  // Give back 17% of the previous collar correction. Ease the skull
  // towards the spine, preserving the pillow and handheld targets.
  const lift=lie?0:-.040*.83+nod*.0142;
  const ease=dt>.5?1:1-Math.exp(-14*dt);
  head.position.y=T.MathUtils.lerp(head.position.y,headY+lift,ease);
  head.position.z=T.MathUtils.lerp(head.position.z,headZ-(lie?0:.014*(1-nod)),ease);
  neck.visible=!lie;neck.scale.y=.86+(head.position.y-headY)*6;
  if(walking)rig.walk(p,actor);else if(!lie)rig.relax(p);
  stage.dataset.residentGesture=hands.apply(p,actor,time/1000);
  if(!walking&&time-blendAt<200){
   const t=T.MathUtils.smoothstep(time-blendAt,0,200);
   for(const [b,q] of jointBlend)b.quaternion.slerp(q,1-t);
   hipJoint.position.lerpVectors(hipBlend,hipJoint.position,t);
  }
  if(usingPhone(p))p.phoneAim=phone.aim();
  if(reaction&&(time-reaction.at>1950||lie))reaction=null;
  if(reaction){p.touch=reaction;p.touchAge=(time-reaction.at)*.001;stage.dataset.reaction=reaction.kind}
  else if(stage.dataset.reaction){delete stage.dataset.reaction;delete p.touch;delete p.touchAge}
  if(custom(p,time))stage.dataset.residentGesture='custom';
  expression.step(p,dt,facing,view,reduced.matches);
  guard(p,dt);rig.finish(!walking);rig.fingers(p,dt);
  hipJoint.updateWorldMatrix(true,true);phone.pose(p);
  spring.step(p,dt,reduced.matches);contact(p,feet);
  return true;
 }
 function rayDistance(ray){
  if(!actor.visible)return Infinity;
  let distance=Infinity;
  for(const {joint,point,r} of pickVolumes){
   pickSphere.center.copy(point).applyMatrix4(joint.matrixWorld);pickSphere.radius=r;
   if(ray.intersectSphere(pickSphere,pickHit))distance=Math.min(distance,ray.origin.distanceTo(pickHit));
  }
  return distance;
 }
 async function dress(p,arrival){
  if(!mixer||!p?.wear)return;
  await change(p.wear);return change.prime(arrival);
 }
 return {load,dress,step,actor,touch,rayDistance,projectPhone(camera){if(actor.visible)phone?.project(camera);else phone?.stop()},hidePhone(){phone?.stop()}};
}
