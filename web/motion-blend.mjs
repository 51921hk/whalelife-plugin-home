/*! SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {talking} from './watch-gesture.mjs';
import * as T from './vendor/three.mjs';
const {clamp,smoothstep}=T.MathUtils, tau=2*Math.PI;
const slots=['idle','walk','down','up','sit','talk','type','sleep','wave','stretch'];
const names=['Hips','Spine','Head',...['Left','Right'].flatMap(s=>['Shoulder','Arm','ForeArm','Hand','Thigh','Calf','Foot'].map(n=>s+n))];
let bank;
export function motionBank(){
 return bank??=fetch('./motion-bank.json',{signal:AbortSignal.timeout(6000)})
  .then(r=>r.ok?r.json():null).then(decodeBank).catch(()=>new Map());
}
// An isolated sampling skeleton prevents the mixer from writing into the
// constrained output pose, or saving last frame's gaze as the next rest pose.
export function decodeBank(data){
 const clips=new Map();
 if(data?.schema!==1||data.fps!==30||!Array.isArray(data.joints)||data.joints.join('/')!==names.join('/'))return clips;
 for(const slot of slots){
  const record=data.clips?.[slot],n=record?.samples;
  if(!Number.isInteger(n)||n<2||n>5400||typeof record.frames!=='string'||record.frames.length>1000000)continue;
  try{
   const stride=1+4*names.length,raw=atob(record.frames);
   if(raw.length!==n*stride*2)continue;
   const bytes=new Uint8Array(raw.length);
   for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
   const view=new DataView(bytes.buffer);
   const read=i=>view.getInt16(2*i,true)/32767;
   const times=Float32Array.from({length:n},(_,i)=>i/30);
   const tracks=[new T.NumberKeyframeTrack('Hips.position[y]',times,times.map((_,i)=>clamp(read(i*stride),-.3,.3)))];
   const q=new T.Quaternion(),e=new T.Euler(0,0,0,'ZYX');
   for(const [j,name] of names.entries()){
    const v=new Float32Array(n*4),s=name.startsWith('Right')?-1:1;
    for(let k=0;k<n;k++){
     const i=k*stride+1+4*j;
     q.set(read(i),read(i+1),read(i+2),read(i+3));
     if(Math.abs(q.lengthSq()-1)>.002)throw Error('invalid quaternion');
     q.normalize();e.setFromQuaternion(q,'ZYX');
     // Normalize once in the local down-arm basis. Preserve motion phase,
     // but suppress captured protraction and twist on the short clothing rig.
     const gait=slot==='walk'||slot==='idle',seat=['down','up','sit','talk','type'].includes(slot);
     if(name.endsWith('Shoulder')){
      e.x=clamp(e.x*.10,-.034,.034);e.y=clamp(e.y*.085,-.035,.035);e.z=s*clamp(e.z*s*.12,-.047,.002);
     }else if(/^(Left|Right)Arm$/.test(name)){
      if(gait){
       e.z=s*clamp(.218+s*e.z*.035,.214,.266);
       e.y=clamp(e.y*.045,-.072,.072);
       e.x=clamp(e.x*.50-.028,-.28,.25);
      }else if(seat){
       e.x=clamp(.24*e.x-.21,-.57,-.12);
       e.z=s*clamp(.24+s*e.z*.09,.20,.34);e.y=clamp(e.y*.08,-.14,.14);
      }
     }else if(name.endsWith('ForeArm')&&gait){
      e.x=clamp(.25*e.x-.178,-.306,-.21);e.z=s*.009;e.y=clamp(e.y*.09,-.05,.05);
     }else if(name.endsWith('ForeArm')&&seat){e.x=clamp(e.x,-1.22,-.36);e.y*=.09;e.z*=.12}
     else if(name.endsWith('Hand')){e.x*=.29;e.y*=.09;e.z*=.13}
     else if(name==='Spine'){e.x=clamp(e.x*(seat?.09:.24),-.058,.056);e.y*=gait?.21:.46;e.z*=gait?.094:.40}
     else if(name==='Head'){e.x=clamp(e.x*.19,-.063,.07);e.y*=.26;e.z*=.30}
     else if(name==='Hips'){e.x=clamp(e.x*.14,-.042,.035);e.y*=gait?.16:.48;e.z*=gait?.084:.32}
     else if(slot==='walk'&&/Thigh|Calf/.test(name)){e.x*=.42;e.y*=.46;e.z*=.36}
     q.setFromEuler(e).toArray(v,k*4);
    }
    tracks.push(new T.QuaternionKeyframeTrack(name+'.quaternion',times,v));
   }
   clips.set(slot,new T.AnimationClip(slot,-1,tracks));
  }catch{/* A damaged clip never disables its neighbours. */}
 }
 return clips;
}
export function motionSlot(p,talk=false){
 if(p.motion==='lie')return 'sleep';
 if(p.motion==='walk')return 'walk';
 if(p.motion==='sit'){
  if(p.leaving)return 'up';
  if((p.transfer??1)<.999)return 'down';
  if(p.watchTV&&talk)return 'talk';
  if(p.kind==='desk'&&/电脑|游戏|galgame/i.test(p.label))return 'type';
  return 'sit';
 }
 if((p.kind==='meet'||p.greeting)&&(p.age??0)<2.25)return 'wave';
 if(!p.handset&&!p.worktop&&['idle','living','rest','stroll','relax','wait','sofa','room',undefined].includes(p.kind)&&p.age>22&&p.age%63>=23&&p.age%63<31.7)return 'stretch';
 return 'idle';
}
export function createMotion(anatomy,clips,scale,guest=false){
 const root=new T.Group(),mixer=new T.AnimationMixer(root),bones=anatomy.bones;
 const bindings=names.map(name=>{
  const target=bones.get(name),proxy=new T.Bone();proxy.name=name;root.add(proxy);
  return {target,proxy,name,leg:/Thigh|Calf|Foot/.test(name),side:name.startsWith('Right')?1:0};
 });
 const length=bones.get('LeftCalf').position.length()+bones.get('LeftFoot').position.length();
 const hip=bindings[0].proxy,players=new Map();
 for(const [slot,clip] of clips)players.set(slot,mixer.clipAction(clip));
 let previous='',active=null,weight=0,mode='',walkRate=1,at=0,previousPhase;
 
 const vertical={weight:0,dy:0,q:hip.quaternion};
 function sample(p,time,dt,reduced=false){
  mode=motionSlot(p,!reduced&&talking(guest,time));
  if(reduced&&['wave','stretch'].includes(mode))mode='idle';
  // Use the safe two-arm stretch for all rigs, even with the optional bank.
  const next=mode==='stretch'?null:players.get(mode);
  const seconds=clamp(dt,0,.10),change=mode!==previous;
  if(change){
   if(next){
    next.reset().setEffectiveTimeScale(1).setEffectiveWeight(1);
    const transfer=mode==='up'||mode==='down';
    next.setLoop(transfer?T.LoopOnce:T.LoopRepeat,transfer?1:Infinity);
    next.clampWhenFinished=transfer;
    if(mode==='talk')next.time=(at%(Math.max(.1,next.getClip().duration-4)));
    if(active&&active!==next)active.crossFadeTo(next,.32,false);
    next.play();
   }
   if(active&&!next)active.fadeOut(.30);
   active=next;previous=mode;
  }
  if(active){
   const duration=active.getClip().duration;
   if(mode==='walk'){
    // Sample on the same clock as the two ankle contacts, even on turns,
    // a redirected route or an interrupted frame. The mixer still fades.
    if(Number.isFinite(p.phase)){
     const phase=p.phase/tau+.5;
     if(!change&&dt>0&&dt<=.25&&Number.isFinite(previousPhase))walkRate=clamp((phase-previousPhase)*duration/dt,0,3);
     previousPhase=phase;
     active.paused=true;
     active.time=(phase-Math.floor(phase))*duration;
    }else{
     active.paused=false;
     const speed=Math.hypot(p.pace??0,.60*(p.angular??0));
     previousPhase=undefined;
     walkRate=active.timeScale=clamp(speed*duration/Math.max(.18,length*scale*.94),.08,2.45);
    }
   }else if(mode==='up'||mode==='down'){
    active.paused=true;
    active.time=duration*clamp(mode==='up'?1-(p.transfer??1):p.transfer??1,0,1);
   }else if(mode==='wave')active.timeScale=.78;
  }
  // A missing slot fades to procedural motion. Keep the proxy at the last
  // sampled pose while fading out instead of fading through a T-pose.
  const fading=weight>0;
  weight=clamp(weight+(active?1:-1)*(dt>.4?1:seconds/.30),0,1);
  if(active)mixer.update(seconds);
  if(!active&&fading&&weight===0)mixer.stopAllAction();
  if(mode==='talk')at+=seconds;
  vertical.weight=weight;vertical.dy=clamp(hip.position.y*length,-.035,.035);
  return vertical;
 }
 function overlay(p){
  if(weight<.0001){
   // The two optional clavicles are outside rig.restore()'s 15 joints.
   bones.get('LeftShoulder')?.quaternion.identity();
   bones.get('RightShoulder')?.quaternion.identity();
   return;
  }
  const walk=p.motion==='walk'&&p.feet?.length===2;
  const seated=p.motion==='sit',sleep=p.motion==='lie';
  const t=smoothstep(p.transfer??1,0,1);
  for(const {target,proxy,name,leg,side} of bindings){
   if(!target)continue;
   let w=weight;
   if(leg){
    // The fully planted foot is owned by two-bone IK. Only the free leg
    // follows the captured swing, attenuated further at stairs and pivots.
    if(walk)w*=.24*(p.feet[side].swing||0)*clamp(p.pace/.58,0,1)*(Math.abs(p.angular)>.32||Math.abs((p.feet[side].floor??0)-(p.floor??0))>.001 ? .22:1);
    else if(seated)w*=.18*t;
    else if(sleep)w*=.32*t;
    else continue;
   }else if(name==='Hips'){
    if(walk||!seated&&!sleep)continue;
    w*=.34*t;
   }else if(name==='Spine'||name==='Head')w*=name==='Head'?.58:.88;
   else if(name.endsWith('Shoulder'))target.quaternion.identity();
   else if(sleep)w*=.40;
   else if(walk)w*=.42;
   else if(seated)w*=mode==='talk'?.22*t:.105*t;
   else if(mode==='idle')w*=.29;
   else if(p.handset||['cook','meal','shoes','wash','groom','entryMirror','wardrobe'].includes(p.kind))w*=.22;
   target.quaternion.slerp(proxy.quaternion,w);
  }
  if(!walk){
   const hips=bones.get('Hips');
   hips.position.y+=weight*(seated||sleep?vertical.dy*.19:clamp(vertical.dy,-.002,.002));
  }
 }
 return {sample,overlay,get requested(){return mode},get slot(){return active?mode:'procedural'},get rate(){return walkRate},get weight(){return weight},get typing(){return mode==='type'&&active?weight:0}};
}
