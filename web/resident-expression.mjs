/*! SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import * as T from './vendor/three.mjs';

import {tableEdge} from './resident-space.mjs';

const {clamp,smoothstep}=T.MathUtils;
const angle=a=>Math.atan2(Math.sin(a),Math.cos(a));
const ease=(dt,rate)=>1-Math.exp(-dt*rate);
const envelope=t=>t<=0||t>=1?0:Math.sin(Math.PI*t)**2;

// A blink closes faster than it opens. Schedule from the current visible
// time so returning from a background tab never plays a backlog of blinks.
export function blinkClock(random=Math.random){
 let start=Infinity,next=0,duration=.22,double=false;
 const gap=()=>2.15+4.25*random();
 return {
  reset(t){start=Infinity;next=t+gap();double=false},
  sample(t){
   if(t>=next){
    start=t;duration=.19+.065*random();
    double=!double&&random()<.11;
    next=t+duration+(double?.075+.08*random():gap());
   }
   const u=(t-start)/duration;
   if(u<0||u>=1)return 0;
   if(u<.36)return smoothstep(u,0,.36);
   return 1-smoothstep(u,.44,1);
  }
 };
}

// All angle offsets are applied to this frame's sampled animation BEFORE
// the existing arm clearance and joint envelopes. Never integrate bone pose.
export function residentExpression(template,face=null){
 const head=template.getObjectByName('Head'),spine=template.getObjectByName('Spine');
 const arm=template.getObjectByName('LeftArm'),fore=template.getObjectByName('LeftForeArm');
 const bindScale=spine.scale.clone(),rot=new T.Quaternion(),axes=new T.Euler(0,0,0,'ZYX');
 const edge={x:0,z:0};let lateral=0,forward=0;
 const blink=blinkClock(),seed=Math.random()*Math.PI*2;
 let state='',clock=0,nextHabit=0,habitAt=-100,habitSide=1;
 let headYaw=0,headPitch=0,tilt=0,eyeX=0,eyeY=0,attention=0,chest=0,lean=0,reach=0;
 function rotate(bone,x,y,z){bone.quaternion.multiply(rot.setFromEuler(axes.set(x,y,z,'ZYX')))}
 function reset(){
  state='';clock=0;lateral=forward=0;headYaw=headPitch=tilt=eyeX=eyeY=attention=chest=lean=reach=0;
  spine.scale.copy(bindScale);blink.reset(0);face?.(0,0,0);
 }
 reset();
 function step(p,dt,facing,view,reduced){
  if(p.motion==='lie'||reduced){
   if(state!=='rest'){reset();state='rest'}
   const sleep=p.motion==='lie'&&p.sleeping;
   // Follow the bed transfer in both directions, including interrupted rest.
   const closure=sleep?(reduced?1:smoothstep(p.transfer??1,.70,.98)):0;
   face?.(closure,0,0);return;
  }
  dt=Math.min(dt,.08);clock+=dt;
  const walking=p.motion==='walk',work=p.motion==='sit'&&p.kind==='desk'&&/电脑|游戏|galgame/i.test(p.label);
  const mode=walking?'walk':work?'computer':p.motion==='idle'?p.kind:p.motion;
  if(mode!==state){
   state=mode;habitAt=-100;nextHabit=clock+(work?5:7)+Math.random()*4;
  }
  if(clock>=nextHabit){
   habitAt=clock;habitSide=-habitSide;nextHabit=clock+9+Math.random()*10;
  }
  const habit=envelope((clock-habitAt)/(work?3.4:4.2));
  const steady=p.leaving?0:p.motion==='sit'?smoothstep(p.transfer??1,.7,1):1;
  const inspect=p.inspectAge===undefined?0:envelope(p.inspectAge/2.55);
  const cook=!walking&&p.kind==='cook';
  const shift=work?habit*steady:!walking&&p.motion==='idle'&&!cook&&p.kind!=='wardrobe'?habit:0;
  const pan=walking?angle((p.lookYaw??p.yaw)-facing):0;
  let yaw=clamp(pan*.68,-.34,.34),pitch=0,roll=0;
  const target=p.lookAt||p.support;
  if(walking&&target){
   const dx=target.x-p.x,dz=target.z-p.z,d=Math.hypot(dx,dz);
   if(d>.05&&d<1.7)yaw+=clamp(angle(Math.atan2(dx,dz)-facing),-.33,.33)*(1-smoothstep(d,.4,1.7));
  }
  if(p.watchTV&&!walking){pitch=-.045+.012*Math.sin(clock*.7);yaw=.018*Math.sin(clock*.84);roll=.018*habit}
  if(cook)pitch=.110+.078*Math.sin(clock*.85+seed);
  if(p.handset&&!walking&&!p.leaving){pitch=clamp((p.phoneAim?.pitch??.8)*.28,.16,.278);yaw=clamp(p.phoneAim?.yaw??0,-.23,.23);roll=.012}
  if(work)pitch=.065+.04*habit;
  pitch+=inspect*.29;roll+=inspect*.075+shift*habitSide*.055;
  let cameraYaw=view?angle(view.az-facing):0;
  if(Math.abs(cameraYaw)>2.65&&Math.abs(headYaw)>.12)cameraYaw=Math.sign(headYaw)*Math.abs(cameraYaw);
  // A camera behind her elicits a glance to the side, never a neck reversal.
  const interest=view?.active?(walking||work||cook?.32:1):0;
  attention+=(interest-attention)*ease(dt,interest?4.6:2.7);
  const look=(p.watchTV?(p.companion?Math.max(0,1-(p.age||0)/3)*.9+.28*habit:0):attention)*(p.handset&&!walking?0:1)*(1-.14*(.5+.5*Math.sin(clock*1.8+seed)));
  yaw=T.MathUtils.lerp(yaw,clamp(cameraYaw,-.69,.69),look);
  pitch=T.MathUtils.lerp(pitch,-clamp(view?.el??0,0,.49),look);
  roll+=look*.082;
  if(p.peerLook&&!p.touch&&(!walking||p.passing)&&!p.handset&&!p.watchTV){
   const target=angle(Math.atan2(p.peerLook.x-p.x,p.peerLook.z-p.z)-facing);
   yaw=walking?clamp(target,-.32,.32):clamp(target,-.62,.62);pitch=p.peerLook.pitch;roll=.035*Math.sign(target);
  }
  const age=p.touchAge??0;
  const response=p.touch?smoothstep(age,0,.24)*(1-smoothstep(age,.98,1.92)):0;
  const pat=p.touch?.kind==='pat'?response:0,poke=response-pat;
  const chore=walking?'':p.entryAction||p.kind;
  const bend=chore==='shoes'?.074:chore==='wash'?.14:0;
  if(chore==='groom'||chore==='entryMirror'){yaw=.09*Math.sin(clock*1.7);roll=.06*Math.sin(clock*2.1);pitch=.02}
  if(bend)pitch=bend*.81+.035*Math.sin(clock*2.2);
  if(p.touch){
   pitch=T.MathUtils.lerp(pitch,.045+.029*Math.sin(age*6.1),pat);
   roll+=p.touch.side*(pat*.16-poke*.16);
   yaw=T.MathUtils.lerp(yaw,clamp(cameraYaw,-.52,.52)-.19*p.touch.side,poke);
   pitch=T.MathUtils.lerp(pitch,-.08,poke);
  }
  eyeX+=(clamp((yaw-headYaw)*1.9+yaw*.42,-1,1)-eyeX)*ease(dt,16);
  eyeY+=(clamp(p.phoneAim?-(p.phoneAim.pitch-headPitch)*1.5:(headPitch-pitch)*2-pitch*.67,-1,1)-eyeY)*ease(dt,15);
  headYaw+=(yaw-headYaw)*ease(dt,5.5);headPitch+=(pitch-headPitch)*ease(dt,5.2);tilt+=(roll-tilt)*ease(dt,4.5);
  // Without expression channels, a blink becomes a small relaxed nod.
  const blinkAmount=blink.sample(clock);
  rotate(head,headPitch+(face&&face.canBlink!==false?0:.028*blinkAmount),headYaw,tilt);
  const breathing=walking?0:steady*(.5-.5*Math.cos(clock*1.43+seed+.19*Math.sin(clock*.36+seed)));
  chest+=(breathing-chest)*ease(dt,7);
  lean+=(shift*habitSide-lean)*ease(dt,4);
  reach+=((work?habit*steady:0)-reach)*ease(dt,5);
  spine.scale.set(bindScale.x,bindScale.y*(1+.0055*chest),bindScale.z*(1+.009*chest));
  // Ease the shoulders toward a close table, keeping the trailing hair on
  // the open side. Feet and the spring particles retain their own motion.
  const gap=(walking||p.motion==='idle'&&!p.worktop)?tableEdge(p,p.nearby,.40,edge):.40;
  const weight=1-smoothstep(gap,.30,.40),cs=Math.cos(facing),sn=Math.sin(facing);
  lateral+=(weight*(edge.x*cs-edge.z*sn)-lateral)*ease(dt,6);
  forward+=(weight*(edge.x*sn+edge.z*cs)-forward)*ease(dt,6);
  rotate(spine,bend*(.76+.14*Math.sin(clock*2.3))-.012*chest+.036*inspect+.14*forward,-.065*lean-.32*lateral,.043*lean-(walking?.044:.15)*lateral);
  if(reach>.001){rotate(arm,-.025*reach,.012*reach,.008*reach);rotate(fore,-.27*reach,0,0)}
  const flinch=p.touch?.kind==='cheek'?smoothstep(age,0,.105)*(1-smoothstep(age,.15,.33)):0;
  face?.(Math.max(blinkAmount,pat,flinch),eyeX,eyeY,pat,poke,p,dt,facing,headYaw,tilt,headPitch);
 }
 return {step,reset,restore(){spine.scale.copy(bindScale)}};
}

