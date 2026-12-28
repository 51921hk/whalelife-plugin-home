/*! SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import * as T from './vendor/three.mjs';
import {prepareRig,tailPose} from './mixamo.mjs';
import {armGuard,seatContact,settleLegs,hairEnvelope} from './resident-contact.mjs';
import {soleContacts,groundBounce} from './resident-ground.mjs';
import {springRig,safeSpring} from './resident-spring.mjs';
import {eyelids,bedRest} from './resident-rest.mjs';
import {quiltBed} from './resident-activity.mjs';
import {outfitFit as layeredOutfit,canonicalMesh} from './layer-fit.mjs';
import {springRig as layeredSpring} from './layer-spring.mjs';
import {outfitFit} from './outfit-fit.mjs';
import {currentLook} from './closet-rules.mjs';
import {dresser} from './wear.mjs';
import {stockEyelids} from './resident-eyes.mjs';
import {avatarChannels} from './avatar-channels.mjs';
import {residentExpression} from './resident-expression.mjs';
import {rigControl} from './resident-rig.mjs';
import {turnLimit} from './resident-stride.mjs';
import {handheld,usingPhone} from './resident-phone.mjs';
import {motionPlayer} from './custom-motion.mjs';
import {slice} from './home-runtime.mjs';

import {watchPrecision} from './resident-lod.mjs';
import {motionFit,keyboardFit} from './motion-fit.mjs';
import {motionBank,createMotion} from './motion-blend.mjs';
import {activityProps} from './motion-props.mjs';
import {gestures} from './motion-gestures.mjs';
export {gestures};

// A light drape for the two starter beds. Keep user-imported furniture intact.
function sleepingCover(actor){
 const geometry=new T.PlaneGeometry(1.16,1.34,40,42).rotateX(-Math.PI/2);
 const points=geometry.attributes.position,tints=[],c=new T.Color();
 for(let i=0;i<points.count;i++){
  const x=points.getX(i),z=points.getZ(i)+.383;
  const side=1-T.MathUtils.smoothstep(Math.abs(x),.23,.57);
  const foot=1-T.MathUtils.smoothstep(z,.59,1.04);
  const hem=1-T.MathUtils.smoothstep(z,-.24,-.155);
  const ridge=.008*Math.cos(19*z+.48*Math.cos(8*x));
  const loft=.464-.155*z-.15*(1-T.MathUtils.smoothstep(z,-.28,-.024));
  const y=(loft+ridge)*side*foot-.016;
  points.setXYZ(i,x,y,z);
  c.set(hem>.52?0xffeed1:0xffcf92);tints.push(c.r,c.g,c.b);
 }
 geometry.setAttribute('color',new T.Float32BufferAttribute(tints,3));
 geometry.computeVertexNormals();
 const mesh=new T.Mesh(geometry,new T.MeshStandardMaterial({side:T.DoubleSide,vertexColors:true,roughness:.98}));
 mesh.name='轻被';actor.add(mesh);return mesh;
}

export function residentModel(scene,stage,redraw,furniture,refreshShadows,profile={}){
 const guest=!!profile.guest;
 const rest=bedRest(furniture,refreshShadows);
 let generic=false,expression,anatomy,tail,change,spring,neutralHead,layered=false,compact=false,ratio=1;
 const pinned=()=>currentLook(guest).outfit||currentLook(guest).shoe;
 const original=()=>!layered&&!pinned()&&(generic||document.documentElement.dataset[guest?'guestOriginal':'mainOriginal']==='1');
 const actor=new T.Group(),body=new T.Group();actor.name=guest?'同住者':'主住户';actor.visible=false;actor.add(body);scene.add(actor);
 const contact=soleContacts(actor);
 let guard,feet,phone,head,visual;
 let reaction=null,cover;
 const localHit=new T.Vector3();
 // Reuse the local smile and nod, without creating a touch chat turn.
 document.addEventListener('home:gift',e=>{
  if(!actor.visible||guest!==(e.detail.resident==='companion'))return;
  reaction={kind:'pat',gift:true,side:guest?-1:1,at:performance.now()};redraw();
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
 let custom,capture,rig,ready,hands,props,retriedAt=0,loading=false,height,scale=1,seatHip,base=0,contactKey='',contactReady=false,lastTime=0;
 let notice=false,facing;
 const from=new T.Vector3();
 const jointBlend=[],hipBlend=new T.Vector3();
 let hipJoint,blendAt=-1e9,wasWalking=false,seat=null,leg=0,backrest,fitMotion,keyFit;
 const seatTarget=new T.Vector3();
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 async function load(){
  if(ready||loading||performance.now()<retriedAt)return;
  loading=true;
  try{
   const clips=motionBank();
   const {template,dimensions,stock,fit,relative,row,level,fault}=await profile.source.fit(guest);
   layered=fit==='layered'||fit==='compact';compact=fit==='compact';
   ratio=relative||(guest?profile.scale():1);
   await slice();
   const unit=.981018/dimensions.height;
   const baseMesh=layered?canonicalMesh(template):null;
   if(!stock&&!layered)for(const root of template.children){root.position.multiplyScalar(unit);root.scale.multiplyScalar(unit)}
   anatomy=prepareRig(template);custom=motionPlayer(anatomy,stage,redraw);
   if(stock)tail=tailPose(template);
   height=stock||layered?dimensions.height:.981018;scale=1.48*ratio/height;
   rig=rigControl(template,anatomy.ankle);props=activityProps(actor,anatomy.bones,furniture);hands=gestures(template);expression=residentExpression(template,stock?stockEyelids(template):layered?eyelids(template):avatarChannels(template).face);guard=armGuard(template);
   let clothing;
   if(layered){
    spring=safeSpring(template,layeredSpring);
    const clothes=layeredOutfit(template,anatomy.bones,compact);
    change=dresser(template,stage,redraw,spring,clothes,true);
    spring.bind(baseMesh.geometry,baseMesh.material,'body');groundBounce(clothes.neck.material);
   }else if(stock){
    spring=springRig(template,template);
    change=dresser(template,stage,redraw,spring,outfitFit(template,anatomy.bones));
   }else{
    generic=true;
    clothing=outfitFit(template,anatomy.bones,true);
    change=dresser(template,stage,redraw,null,clothing);
   }
   feet=['LeftFoot','RightFoot'].map(n=>anatomy.bones.get(n));
   head=anatomy.bones.get('Head');neutralHead=head.position.y;hipJoint=anatomy.bones.get('Hips');
   seatHip={x:0,y:anatomy.hip*scale,z:0};
   template.traverse(b=>{if(b.isBone)jointBlend.push([b,new T.Quaternion()]);if(b.isMesh)for(const m of [].concat(b.material))groundBounce(m)});
   for(const [name,y,z,r] of [['Head',.141,.012,.197],['Spine',.087,.0,.146],['Hips',0,0,.125]]){
    pickVolumes.push({joint:anatomy.bones.get(name),point:new T.Vector3(0,y,z),r:r*scale});
   }
   backrest=hairEnvelope(template);
   template.scale.setScalar(scale);body.add(template);
   phone=handheld(actor,template,profile.phoneStage||stage,redraw);
   leg=scale*(anatomy.bones.get('LeftCalf').position.length()+anatomy.bones.get('LeftFoot').position.length());
   fitMotion=motionFit(anatomy,scale,template.getObjectByProperty('isSkinnedMesh',true),compact?'compact':stock);
   capture=createMotion(anatomy,await clips,scale,guest);
   ready=true;if(!layered)stage.dataset.residentWear='avatar';
   template.traverse(o=>{if(o.isMesh)o.castShadow=false});
   if(guest)profile.status('');else if(notice){document.getElementById('resident-model-status').textContent='';notice=false}
   if(clothing&&row){
    visual=watchPrecision({row,level,fault,guest,template,anatomy,clothing,unit,stage:profile.phoneStage||stage,
     current:profile.source.current,redraw,refreshShadows});
   }
   stage.dataset.residentLoaded='true';
  }catch(error){
    ready=false;retriedAt=performance.now()+15000;notice=true;
   if(guest){profile.status('同住者模型载入失败，请检查衣柜中的模型。');console.warn('家 · 同住者',error);return}
   document.getElementById('resident-model-status').textContent='模型暂时无法载入，正在重试。可在衣柜切回大肥鱼。';
  }finally{loading=false;redraw()}
 }
 function step(p,time,view){
  if(p?.motion!=='lie')rest.clear();
  if(keyFit&&p?.motion!=='sit'){keyFit.draw(0,refreshShadows);keyFit=null;contactKey=''}
  actor.visible=!!p&&p.motion!=='away'&&!!ready;
  if(!p||p.motion==='away'){custom?.(null,time);change?.animate(null,0);props?.(null,0);phone?.pose(null);if(facing!==undefined)expression?.reset();facing=undefined;delete stage.dataset.residentMotion;delete stage.dataset.residentGesture;return false}
  if(loading){actor.visible=false;return false}
   if(!ready){void load();return false}
   if(change){
    const look=currentLook(guest,p.wear);
    if(original())change.original();else change(p.wear,p,look);
    if(look.outfit||look.shoe)p={...p,wear:{outfit:look.outfit?.slot??p.wear?.outfit,shoe:look.shoe?.slot??p.wear?.shoe}};
   }
   if(guest)profile.ready();
  const sit=p.motion==='sit',lie=p.motion==='lie',s=p.support;
   const name=p.motion;
  const dt=Math.max(0,(time-lastTime)/1000);
  change?.animate(p,dt);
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
   rig.restore();expression.restore();lastTime=time;
  stage.dataset.residentMotion=p.motion;
  const key=s?[s.id,p.x,p.z,s.x,s.z,s.y,s.h,s.w,s.d,s.yaw,s.model,sit,p.sharedSeat,p.kind,p.keyboard?.id,p.keyboard?.x,p.keyboard?.z,p.keyboard?.y].join('/'):'';
  if(key!==contactKey){keyFit?.draw(0,refreshShadows);contactKey=key;contactReady=false;seat=null;keyFit=sit?keyboardFit(p,furniture,scale/1.51):null}
  if(s&&(sit||lie&&s.model!==quiltBed)&&!contactReady){
   const hit=s.id==='garden-bench'?{y:s.seatY}:furniture.surfaceAt(p.x,p.z,undefined,s.id);
   base=hit?.y??s.y+s.h*(lie?.63:.48);contactReady=!!hit;
   if(sit&&contactReady)seat=seatContact(p,base,furniture,leg);
  }
  actor.position.set(p.x,.003,p.z);actor.rotation.set(0,facing,0);body.scale.setScalar(1);
  body.position.set(0,p.floor||0,0);body.rotation.x=0;
  const mix=T.MathUtils.smoothstep(p.transfer??1,0,1);
  backrest(sit?seat:null,mix);
  keyFit?.draw(/电脑|游戏|galgame/i.test(p.label)?mix:0,refreshShadows);
  tail?.set(sit?mix:0,lie?mix:0);
  const tucked=lie&&p.sleeping&&['builtin-bed','builtin-single'].includes(s?.model)&&mix>.86;
  if(tucked){
   cover??=sleepingCover(actor);cover.position.y=base;
   const size=height*scale/1.48;
   cover.scale.set(size,size*T.MathUtils.smoothstep(mix,.86,1),size);
  }
  if(cover)cover.visible=!!tucked;
  if(sit&&s){
   const hip=seatHip||{x:0,y:.34,z:-.22};
   seatTarget.set(-hip.x,base+(layered?.095:.077*scale)-hip.y-(p.floor||0),-hip.z).multiplyScalar(mix);
   if(seat?.sofa||seat?.dining){seatTarget.z+=seat.advance*mix;seatTarget.y+=seat.lift*mix}
   if(p.kind==='meal')seatTarget.z+=.050*mix;
   if(keyFit)seatTarget.x+=keyFit.across*mix;
   if(p.kind==='desk'&&/电脑|游戏|galgame/i.test(p.label))seatTarget.z+=(keyFit?.advance??.094)*mix;
   if(p.companion&&!p.sharedSeat)seatTarget.x+=Math.min(.24,s.w*.12)*mix;
  }else if(lie){
    if(!rest.place(actor,body,s,p.sleeping,ratio,p.transfer??1)){
     actor.visible=s?.model!==quiltBed;
     body.rotation.x=-Math.PI/2+.212;
     body.position.set(0,(s?base:p.floor||0)+.037*scale,height*scale*.37);
    }else if(change&&!generic&&!layered){body.rotation.x+=.092;body.position.z=.051*body.scale.x}
   }
   if(sit&&s){
   body.position.add(seatTarget);
   if(p.stand&&mix<1){
    from.set(p.stand.x,.003,p.stand.z);
    const traverse=T.MathUtils.smoothstep(mix,.19,.90);
    actor.position.lerpVectors(from,actor.position,traverse);
    const floor=p.floorAt?.(p.stand.x,p.stand.z)??p.floor??0;
    body.position.y+=(floor-(p.floor||0))*(1-mix);
    actor.position.y+=.058*Math.sin(Math.PI*mix);
   }
  }
  const pelvis=capture.sample(p,time,dt,reduced.matches);
  if(walking)rig.walk(p,actor,pelvis);else rig.relax(p);
  capture.overlay(p);
  if(sit){
   settleLegs(anatomy.bones,seat,mix);
   fitMotion.chairPose(p,mix);
  }
  if(lie){
   const anchor=actor.position.y;
   fitMotion.bed(p,actor,body);
   if(tucked)cover.position.y+=anchor-actor.position.y;
  }
  fitMotion.shoePose(p);
  if(stage.dataset.motionClip!==capture.slot)stage.dataset.motionClip=capture.slot;
  stage.dataset.residentGesture=hands.apply(p,actor,time/1000,capture,phone.span);
  if(!walking&&time-blendAt<300){
   const t=T.MathUtils.smoothstep(time-blendAt,0,300);
   for(const [b,q] of jointBlend)b.quaternion.slerp(q,1-t);
   hipJoint.position.lerpVectors(hipBlend,hipJoint.position,t);
  }
  if(change&&!generic&&!layered)head.position.y=neutralHead;
  if(usingPhone(p)&&phone.aim)p.phoneAim=phone.aim();
  if(reaction&&(time-reaction.at>1950||lie))reaction=null;
  if(reaction){p.touch=reaction;p.touchAge=(time-reaction.at)*.001;stage.dataset.reaction=reaction.kind}
  else if(stage.dataset.reaction){delete stage.dataset.reaction;delete p.touch;delete p.touchAge}
  if(custom(p,time))stage.dataset.residentGesture='custom';
  expression.step(p,dt,facing,view,reduced.matches);
  const atKeyboard=sit&&p.kind==='desk'&&/电脑|游戏|galgame/i.test(p.label);
  fitMotion.pronate(atKeyboard?(layered&&!compact?.764:1)*T.MathUtils.smoothstep(mix,.42,.92):0);
  if(atKeyboard&&keyFit){
   fitMotion.type(p,actor,keyFit,time/1000,mix);
  }
  const avoid=!sit&&!lie&&!['cook','wardrobe','groom'].includes(p.kind);
  rig.finish(!walking&&!usingPhone(p)&&!sit&&!lie,p,stage.dataset.residentGesture||(capture.slot==='wave'?'wave':''),dt,avoid?guard:null);rig.fingers(p,dt,!!tail);
  if(atKeyboard&&keyFit)fitMotion.pressKeys(keyFit,time/1000,mix);
  fitMotion.lane(p,actor,dt);hipJoint.updateWorldMatrix(true,true);fitMotion.feetAboveFloor(p,actor,body);phone.pose(p);props(p,hands.amount);
  if(spring&&!original())spring.step(p,dt,reduced.matches,sit?seat:null,mix);
  visual?.pose(sit?seat:null,mix);
  contact(p,feet,anatomy.ankle*scale);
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
  await load();
  if(change&&!original()&&p?.wear){await change(p.wear,p,currentLook(guest,p.wear));if(!pinned())return change.prime(arrival)}
 }
 return {load,dress,step,actor,touch,rayDistance,
  get precision(){return visual?.automatic?visual:null},get stature(){return ratio},
  projectPhone(camera){if(actor.visible)phone?.project(camera);else phone?.stop()},hidePhone(){phone?.stop()}};
}
