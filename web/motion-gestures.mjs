/*! SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {readsBook} from './routine-items.mjs';
import * as T from './vendor/three.mjs';
import {usingPhone} from './resident-phone.mjs';
const {smoothstep,clamp}=T.MathUtils;
const pulse=(u,a,b,c,d)=>smoothstep(u,a,b)*(1-smoothstep(u,c,d));
const timing={cook:3.6,meal:5.3,groom:4.5,shoes:3.8,entryMirror:3.2,phone:4.2,wash:2.8,desk:1.5,wardrobe:3.2,wave:1.7,stretch:6.8,speak:3.2,read:4.7};
// One rhythm per actor, with independent approach, hold, variation and return.
// Work in the neutral, down-arm basis. Never offset sockets to reach a prop.
export function gestures(template,random=Math.random){
 const spine=template.getObjectByName('Spine');
 const joints=['Right','Left'].flatMap(s=>['Arm','ForeArm','Hand'].map(n=>template.getObjectByName(s+n)));
 const targets=joints.map(()=>new T.Quaternion()),smoothed=targets.map(q=>q.clone());
 const probe=new T.Vector3(),tip=new T.Vector3(),adjust=new T.Quaternion(),axis=new T.Vector3(1,0,0);
 let clearance=[0,0],workLean=0;
 // Solve lateral wrist spacing in the actor frame rather than assuming
 // identical shoulder widths on the two rigs. Leave the swipe and pitch free.
 const up=new T.Vector3(0,1,0),armSpace=new T.Quaternion(),wristAxis=new T.Vector3();
 function gripSpan(actor,span){
  const reach=span??.135; // half phone width plus the distance from cuff to finger pad
  for(let i=0;i<2;i++){
   const shoulder=joints[3*i],hand=joints[3*i+2],sign=i?1:-1;
   actor.worldToLocal(shoulder.getWorldPosition(probe));
   actor.worldToLocal(hand.getWorldPosition(tip));tip.sub(probe);
   const radius=Math.hypot(tip.x,tip.z);
   if(radius<.07||tip.z<.05)continue;
   const desired=Math.asin(clamp((sign*reach-probe.x)/radius,-.95,.95));
   const yaw=clamp(desired-Math.atan2(tip.x,tip.z),-.32,.32)*smoothstep(weight,.35,.92);
   shoulder.parent.getWorldQuaternion(armSpace).invert().multiply(actor.quaternion);
   wristAxis.copy(up).applyQuaternion(armSpace);
   shoulder.quaternion.premultiply(adjust.setFromAxisAngle(wristAxis,yaw));
  }
 }
 function counter(p,dt){
  // Calibrate to the actual counter top, including shorter visitors.
  for(let i=0;i<2;i++){
   const upper=joints[3*i],hand=joints[3*i+2];
   let target=0;
   if(p.worktop&&mode==='cook'&&p.motion==='idle'){
    upper.getWorldPosition(probe);tip.set(0,-.038,.006);hand.localToWorld(tip);
    const height=p.worktop.y+p.worktop.h+.167;
    const reach=Math.max(.12,Math.hypot(tip.z-probe.z,tip.x-probe.x));
    target=clamp(Math.atan2(height-tip.y,reach),-.26,.48)*weight;
   }
   clearance[i]+=(target-clearance[i])*(1-Math.exp(-dt*16));
   if(Math.abs(clearance[i])>.0001)upper.quaternion.premultiply(adjust.setFromAxisAngle(axis,-clearance[i]));
  }
 }
 const euler=new T.Euler(0,0,0,'ZYX'),q=new T.Quaternion();
 let mode='',clock=0,period=0,variance=0,side=0,weight=0,previous,lean=0,tilt=0;
 function pick(){
  variance=random();side=random()<.33?-1:1;
  period=(timing[mode]||4)*(.89+random()*.30);
 }
 function arm(i,x,y,z,flex,twist=0,roll=0,wrist=0,deviation=.10){
  const sign=i?1:-1;
  targets[3*i].setFromEuler(euler.set(x,sign*y,sign*z,'ZYX'));
  targets[3*i+1].setFromEuler(euler.set(-flex,sign*twist,sign*roll,'ZYX'));
  targets[3*i+2].setFromEuler(euler.set(wrist,0,-sign*deviation,'ZYX'));
 }
 return {get amount(){return weight},apply(p,actor,time,capture=null,span){
  const dt=previous==null?0:clamp(time-previous,0,.12);previous=time;
  let next=usingPhone(p)?'phone':p.entryAction||p.kind;
  if(p.motion==='walk'||p.motion==='lie')next='';
  else if(p.waitMeal||p.motionId)next='';
  else if(p.watchTV&&capture?.requested==='talk'&&!p.handset)next='speak';
  else if(capture?.slot==='procedural'&&['stretch','wave'].includes(capture.requested))next=capture.requested;
  else if(readsBook(p)&&(next==='desk'||!timing[next]))next='read';
  else if(!timing[next]&&/洗澡|洗脸|化妆/.test(p.label))next='wash';
  else if(!timing[next]&&/红茶|喝茶|吃.*饭/.test(p.label))next='meal';
  if(mode!==next){mode=next;clock=0;pick()}
  clock+=dt;
  if(clock>=period){clock-=period;pick()}
  const u=clock/period,v=variance-.5,reach=pulse(u,.028,.26,.54,.88);
  const fine=pulse(u,.26,.34,.56,.70),turn=Math.sin(6.283*u);
  let label='',pitch=0,roll=0;
  for(let i=0;i<2;i++)arm(i,-.06,-.04,.19,.17);
  switch(mode){
   case 'cook':{
    label='料理';pitch=.033+.039*reach;
    const stir=turn*reach,cut=variance>.58?fine*Math.sin(36*u):0;
    arm(0,-.53-.14*reach+.052*cut,-.12+.20*stir,.24+.06*stir,1.23+.075*stir,.02,-.04,.13+.08*cut);
    arm(1,-.72-.09*reach,-.12,.24,.94+.061*turn+.04*v,0,0,.11);break;
   }
   case 'meal':{
    label='进食饮茶';
    const scoop=pulse(u,0,.11,.17,.26),lift=pulse(u,.17,.39,.56,.84);
    pitch=.035+.06*scoop+.024*lift;roll=.022*lift;
    const broad=p.wear?.outfit===12?.16:0;
    arm(0,-.47-.19*scoop-.16*lift,-.12-.055*lift,.34+broad+.07*lift,1.14+.62*lift-.09*scoop,-.02,-.03,.23*lift);
    arm(1,-.37-.08*reach,-.10,.32+broad,1.04+.095*turn,0,-.01,.11);break;
   }
   case 'groom':{
    const brush=pulse(u,.035,.27,.56,.90),sweep=smoothstep(u,.25,.65);
    label='对镜理发';roll=.042*brush*side;pitch=.032*sweep*brush;
    // Keep the resting arm in the hem-safe frame through the whole
    // stroke. A change of side is allowed only between complete strokes.
    const lift=side>0?0:1;
    arm(1-lift,.072,-.06,.52,.392,0,-.14);
    arm(lift,-.07-(1.55-.112*sweep)*brush,.06+.626*brush,.63-.827*brush,
     .18+(1.38+.075*turn)*brush,.025,-.15+.298*brush,.08*brush);
    break;
   }
   case 'shoes':{
    label=p.adjustShoes?'整理鞋履':'换鞋';
    const tug=fine*Math.sin(31*u);pitch=(p.adjustShoes?.064:.105)*reach;roll=.046*side*reach;
    for(let i=0;i<2;i++)arm(i,-.18-.46*reach+.044*tug,-.08+.19*side*reach,.22,.29+.22*reach+.08*tug);break;
   }
   case 'phone':{
    label=({phoneRead:'滑动翻页',phoneChat:'看群消息',phoneBili:'浏览视频'})[p.handset]||'查看手机';
    const swipe=p.handset==='phoneChat'?fine*Math.sin(43*u):pulse(u,.27,.41,.44,.57);
    for(let i=0;i<2;i++)arm(i,-.51-.025*turn,-.19,.58,1.28+.045*turn+i*.046*swipe,.01,-.185,.205+i*.105*swipe,.316);
    break;
   }
   case 'entryMirror':case 'wash':{
    label=mode==='entryMirror'?'整理衣领':'洗漱';pitch=.08*reach;
    for(let i=0;i<2;i++)arm(i,-.30-.29*reach,-.38,.24,1.09+.74*reach+.09*(i?1:-1)*turn,-.1,-.14);break;
   }
   case 'desk':
    label='使用电脑';for(let i=0;i<2;i++)arm(i,-.69,-.03,.17,.95+.044*Math.sin(24*u+i*3),0,-.06,.27);break;
   case 'read':
    label='阅读书写';pitch=.046;
    for(let i=0;i<2;i++)arm(i,-.52,-.13,.33,1.31+.054*turn,0,-.125,.12);break;
   case 'speak':{
    label='陪看接话';roll=.077*reach;pitch=-.046*fine;
    arm(0,-.37-.57*reach,.11,.31+.30*reach,1.02+.78*reach,.04,-.09,.15*turn);
    arm(1,-.31,-.05,.28,.96,0,-.08);break;
   }
   case 'wardrobe':
    label='整理';pitch=.044+.148*reach;
    arm(0,-.29-.79*reach,-.067,.21,1.37-.43*reach,.014,-.04,.13);
    arm(1,-.28-.40*reach,-.075,.24,1.23+.12*turn,0,-.042,.16);break;
   case 'wave':label='挥手';arm(0,-1.14,.22,.90+.15*turn,1.26,0,.10);break;
   case 'stretch':{
    label='伸展';const lift=pulse(u,.015,.35,.62,.96);
    for(let i=0;i<2;i++)arm(i,-.055-.73*lift,.63*lift,.21+.85*lift,.24+.83*lift,.02,.028,.10*lift);
    pitch=-.043*lift;break;
   }
   case 'bathroom':label='短暂停留';break;
  }
  const settled=p.motion==='sit'?smoothstep(p.transfer??1,.53,.97):1;
  const gain=(label&&mode!=='bathroom'?settled:0)*(mode==='desk'?1-.08*(capture?.typing??0):1);
  const ease=1-Math.exp(-dt*9);
  if(weight<.001&&gain>0)for(let i=0;i<joints.length;i++)smoothed[i].copy(joints[i].quaternion);
  weight+=(gain-weight)*ease;lean+=(pitch*gain-lean)*ease;tilt+=(roll*gain-tilt)*ease;
  if(weight>.001){
   for(let i=0;i<joints.length;i++){
    if(gain)smoothed[i].slerp(targets[i],ease);
    joints[i].quaternion.slerp(smoothed[i],weight);
   }
   spine.quaternion.multiply(q.setFromEuler(euler.set(lean,0,tilt,'ZYX')));
  }
  workLean+=((mode==='desk'?settled*.032:0)-workLean)*ease;
  if(workLean>.001)spine.quaternion.multiply(q.setFromAxisAngle(axis,workLean));
  if(mode==='phone')gripSpan(actor,span);
  counter(p,dt);
  return label;
 }};
}
