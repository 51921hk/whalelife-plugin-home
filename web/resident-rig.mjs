/*! SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import * as T from './vendor/three.mjs';
const rad=Math.PI/180,clamp=T.MathUtils.clamp,order='ZYX';
const axes=new T.Euler(0,0,0,order),delta=new T.Quaternion(),v3=()=>new T.Vector3();
const pair=(a,b)=>[a*rad,b*rad];
// Deliberately conservative animation envelopes in the bind frame of this
// chibi mesh. Head includes the neck; there is only one articulated spine.
const spec={
 Hips:[[-9,12],[-12,12],[-8,8]],Spine:[[-16,28],[-22,22],[-12,12]],
 Head:[[-28,34],[-52,52],[-21,21]],Arm:[[-94,42],[-42,42],[-50,61]],
 ForeArm:[[-128,0],[-15,15],[-15,14]],Hand:[[-28,36],[-14,14],[-22,22]],
 Thigh:[[-103,30],[-24,24],[-15,38]],Calf:[[0,128],[0,0],[0,0]],
 Foot:[[-34,29],[-18,18],[-13,13]]
};
export function limitsFor(name){
 const type=name.replace(/^(Left|Right)/,''),ranges=spec[type];
 if(!ranges)return null;
 return ranges.map(([lo,hi],i)=>i===2&&name.startsWith('Right')?pair(-hi,-lo):pair(lo,hi));
}
// Ease through the last eighth of the range. The response has unit
// slope at entry and tends to zero slope at the stop. Preserve neutral
// extension at one-sided hinges without introducing a resting bend.
export function softAngle(value,lo,hi){
 if(value===0)return 0;
 if(lo===hi)return lo;
 const width=(hi-lo)*.125;
 if(value<lo+width){
  if(lo===0){const x=clamp(value/width,0,1);return width*x*(1-(1-x)**12)}
  const t=(lo+width-value)/width;
  return Math.max(lo,lo+width*(1-t/(1+t**5)**.2));
 }
 if(value>hi-width){
  if(hi===0){const x=clamp(-value/width,0,1);return -width*x*(1-(1-x)**12)}
  const t=(value-hi+width)/width;
  return Math.min(hi,hi-width*(1-t/(1+t**5)**.2));
 }
 return value;
}
// Finger axes belong to the embedded hand rig. Derive each hinge in
// its parent frame, then sample absolute bind-relative curls. Do not
// accumulate rotations or fold the fingertips into a held phone.
function fingerRest(template){
 const entries=[],axis=v3(),frame=new T.Quaternion(),inv=new T.Quaternion();
 const strength={Index:1,Middle:1.22,Ring:1.40,Pinky:1.55};
 template.traverse(b=>{
  const m=b.isBone&&b.name.match(/(Left|Right)Hand(Index|Middle|Ring|Pinky|Thumb)([123])$/);
  if(!m)return;
  const hand=template.getObjectByName(m[1]+'Hand');if(!hand)return;
  hand.getWorldQuaternion(frame);b.parent.getWorldQuaternion(inv).invert();
  const thumb=m[2]==='Thumb',side=m[1]==='Left'?1:-1;
  axis.set(thumb?1:0,0,thumb?0:m[1]==='Left'?-1:1).applyQuaternion(frame).applyQuaternion(inv).normalize();
  const bind=b.quaternion.clone(),angle=thumb?[0,.18,.14,.08][+m[3]]:[0,9,12,6][+m[3]]*strength[m[2]]*rad;
  entries.push({b,bind,thumb,side,phase:Object.keys(strength).indexOf(m[2])*1.9+.19*m[3],curled:new T.Quaternion().setFromAxisAngle(axis,angle).multiply(bind)});
 });
 // Independent finger timing. Thumb sweep is about the hand's lateral
 // axis, separate from the index/middle finger hinges on the keyboard.
 let weight=1,keys=0,scroll=0,brush=0;
 return (p,dt,stock=false)=>{
  const t=p.age||0,rate=1-Math.exp(-14*dt);
  const typing=p.kind==='desk'&&p.motion==='sit'&&!p.handset&&/电脑|游戏|galgame/i.test(p.label);
  keys+=((typing?1:0)-keys)*rate;
  brush+=((p.kind==='groom'&&p.motion==='idle'?1:0)-brush)*rate;
  scroll+=((p.handset?1:0)-scroll)*rate;
  const target=p.handset||p.motion==='lie'?0:p.motion==='walk'?1:p.kind==='groom'||p.kind==='desk'?.38:.88;
  weight+=(target-weight)*rate;
  for(const f of entries){
   const beat=Math.sin(t*(11+f.phase*.27)+f.phase+f.side*1.35);
   const tap=Math.max(0,beat)**3;
   const stroke=.5+.5*Math.sin(t*2.7+f.phase*.11);
   const amount=f.thumb?scroll*(f.side>0?.14+.86*stroke**3:.16+.12*stroke)
    :weight+keys*(tap*.46+(stock?.25:1.20))+brush*(.25-.6*stroke)+scroll*(.16+.07*beat);
   f.b.quaternion.slerpQuaternions(f.bind,f.curled,Math.max(0,amount));
  }
 };
}
export function rigControl(template,ankle=.059){
 const fingers=fingerRest(template);
 const bones={},rules=[];
 template.traverse(b=>{
  const bounds=b.isBone&&limitsFor(b.name);if(!bounds)return;
  const bind=b.quaternion.clone(),r={b,bind,inv:bind.clone().invert(),bounds};
  rules.push(r);bones[b.name]=b;
 });
 const hip=bones.Hips;
 const rest=hip.position.clone(),axis=v3(),knee=v3(),hand=v3(),elbow=v3(),test=v3();
 const point=[v3(),v3()],local=[v3(),v3()],scale=v3(),footWorld=new T.Quaternion(),parent=new T.Quaternion();
 function set(b,x,y,z){b.quaternion.setFromEuler(axes.set(x,y,z,order))}
 function limit(r,soft=true){
  delta.copy(r.inv).multiply(r.b.quaternion);
  if(!Number.isFinite(delta.lengthSq())||delta.lengthSq()<1e-10){r.b.quaternion.copy(r.bind);return}
  axes.setFromQuaternion(delta.normalize(),order);
  const bound=soft?softAngle:clamp;
  let x=bound(axes.x,...r.bounds[0]),y=bound(axes.y,...r.bounds[1]),z=bound(axes.z,...r.bounds[2]);
  // Couple turn and side bend at the neck/spine near the ends of travel.
  if(r.b===bones.Spine||r.b===bones.Head){
   const coupled=Math.hypot(y/(y<0?r.bounds[1][0]:r.bounds[1][1]),z/(z<0?r.bounds[2][0]:r.bounds[2][1]));
   if(coupled>1){y/=coupled;z/=coupled}
  }
  r.b.quaternion.copy(r.bind).multiply(delta.setFromEuler(axes.set(x,y,z,order))).normalize();
 }
  const resting=[-3,-3,11.7,-8,-3,6,1,2,-9];
  const forward=[-17,-3,14,-18,-2,-1,1,2,-6];
  const backward=[14,1,14,-12,-2,-1,1,0,-5];
  const seated=[-29,-5,15,-54,-5,-4,6,4,-4];
  const poseQ=new T.Quaternion();
 function restRotation(side,i){
  return new T.Quaternion().setFromEuler(axes.set(resting[i]*rad,side*resting[i+1]*rad,side*resting[i+2]*rad,order));
 }
 const limbs=['Left','Right'].map((prefix,i)=>{
  const get=s=>bones[prefix+s],thigh=get('Thigh'),calf=get('Calf'),foot=get('Foot'),arm=get('Arm'),fore=get('ForeArm'),palm=get('Hand');
  return {side:i?-1:1,thigh,calf,foot,arm,fore,palm,armRule:rules.find(r=>r.b===arm),foreRule:rules.find(r=>r.b===fore),
   a:-calf.position.y,b:-foot.position.y,dx:calf.position.x+foot.position.x,
   neutral:restRotation(i?-1:1,0),foreNeutral:restRotation(i?-1:1,3)};
 });
 function blend(b,side,to,t,i){
  set(b,resting[i]*rad,side*resting[i+1]*rad,side*resting[i+2]*rad);
  if(t>0)b.quaternion.slerp(poseQ.setFromEuler(axes.set(to[i]*rad,to[i+1]*side*rad,to[i+2]*side*rad,order)),t);
 }
 function armPose(l,to,t){
  blend(l.arm,l.side,to,t,0);blend(l.fore,l.side,to,t,3);blend(l.palm,l.side,to,t,6);
 }
 function relax(p){
  const t=p.motion==='sit'?T.MathUtils.smoothstep(p.transfer??1,0,1):0;
  for(const l of limbs){
   armPose(l,seated,t);
   // Close the stance at rest without rolling the soles. Walking and
   // seat transfers keep the original planted-foot solution.
   if(t>0){
    set(l.thigh,-1.53*t,0,.055*t*l.side);set(l.calf,1.52*t,0,0);set(l.foot,.01*t,0,0);
   }else if(p.motion==='idle'){
    delta.setFromAxisAngle(axis.set(0,0,1),-.012*l.side);
    l.thigh.quaternion.premultiply(delta);
    l.foot.quaternion.premultiply(delta.invert());
   }
  }
 }
 function walk(p,actor,capture){
  const phase=p.phase,s=Math.sin(phase),c=Math.cos(phase),e=p.effort;
  const turn=clamp(p.angular/2.35,-1,1)*e;
  hip.position.copy(rest);
  // Swing left => transfer onto the right leg, and vice versa.
  // On the stock rig a small pelvic turn brings the leading hip forward.
  // Counter-rotate the spine so the face stays level through a long step.
  const roll=(p.fishStep||0)*e,reach=.102*c*roll;
  hip.position.x-=(.0031*e+.0013*roll)*s;
  hip.position.y-=.001+e*(.001+.0015*c*c);
  set(hip,.004*e,.024*c*e+reach,-.006*s*e+.005*turn);
  set(bones.Spine,-.019*e+.018*clamp(p.acceleration/1.95,-1,1)*e,-.047*c*e-reach,.009*s*e-.019*turn);
  set(bones.Head,-.016*e,.115*turn+.026*c*e,-.008*s*e);
  if(capture?.weight){
   hip.position.y+=clamp(capture.dy,-.0025,.0025)*capture.weight*e;
   hip.quaternion.slerp(capture.q,capture.weight*.14*e);
  }
  template.getWorldScale(scale);
  hip.updateWorldMatrix(true,false);
  // Convert the planted/swing ankle from world space before solving the two
  // bone leg. Lower the pelvis if either leg would be stretched straight.
  let lower=0;
  for(let i=0;i<2;i++){
   const f=p.feet[i],l=limbs[i];
   point[i].set(f.x,(f.floor??p.floor??0)+.003+scale.y*ankle+f.lift,f.z);
   local[i].copy(point[i]);hip.worldToLocal(local[i]).sub(l.thigh.position);
   const v=local[i],length=l.a+l.b-.0011;
   const maxDown=Math.sqrt(Math.max(.005,length*length+l.dx*l.dx-v.x*v.x-v.z*v.z));
   // Ease between the two reach constraints at weight transfer. Stay on
   // the safe side of the exact maximum so neither knee overextends.
   const required=-v.y-maxDown;
   const width=.006,overlap=Math.max(0,width-Math.abs(lower-required));
   lower=Math.max(lower,required)+overlap*overlap/(4*width);
  }
  hip.position.y-=Math.min(lower,.074);
  for(let i=0;i<2;i++){
   const f=p.feet[i],l=limbs[i],v=local[i].copy(point[i]);hip.worldToLocal(v).sub(l.thigh.position);
   const heading=f.yaw-actor.rotation.y;
   const hipTurn=clamp(.54*Math.atan2(Math.sin(heading),Math.cos(heading)),-.22,.22);
   v.applyAxisAngle(axis.set(0,1,0),-hipTurn);
   const r=Math.max(.0001,Math.hypot(v.x,v.y)),down=Math.sqrt(Math.max(.0001,r*r-l.dx*l.dx));
   const abduction=Math.atan2(v.x,-v.y)-Math.asin(clamp(l.dx/r,-1,1));
   const bend=Math.acos(clamp((down*down+v.z*v.z-l.a*l.a-l.b*l.b)/(2*l.a*l.b),-1,1));
   // Keep the knee and ankle from the same solve. Clamping just the
   // thigh again here pulls a swinging shoe down before heel strike.
   const flex=-Math.atan2(v.z,down)-Math.atan2(l.b*Math.sin(bend),l.a+l.b*Math.cos(bend));
   set(l.thigh,flex,0,abduction);l.thigh.quaternion.premultiply(delta.setFromAxisAngle(axis,hipTurn));set(l.calf,bend,0,0);
   // A planted sole keeps its world heading and stays flat through a turn.
   l.calf.getWorldQuaternion(parent).invert();
   footWorld.setFromAxisAngle(axis.set(0,1,0),f.yaw);
   if(roll&&f.swing&&f.lift>0){
    // Heel first off the floor, then a small toe-up before contact. Limit
    // pitch by the available air gap at the longest toe or heel.
    const pitch=.336*s*c*f.swing*roll;
    const room=.84*f.lift/scale.y;
    footWorld.multiply(delta.setFromAxisAngle(axis.set(1,0,0),clamp(pitch,-room/.074,room/.134)));
   }
   l.foot.quaternion.copy(parent).multiply(footWorld);
   const swing=l.side*c*e;
   armPose(l,swing>0?forward:backward,Math.min(1,Math.abs(swing)));
  }
 }
 function overlaps(l){
  const spine=bones.Spine;
  // Test the elbow, hand and forearm shaft in chest space. Include the
  // thighs in seated poses. Keep hair and loose clothing out of this test.
  spine.worldToLocal(l.fore.getWorldPosition(elbow));spine.worldToLocal(l.palm.getWorldPosition(hand));
  const thigh=l.thigh;spine.worldToLocal(thigh.getWorldPosition(axis));spine.worldToLocal(l.calf.getWorldPosition(knee));
  knee.sub(axis);const leg2=Math.max(.001,knee.lengthSq());
  for(let j=0;j<=4;j++){
   test.lerpVectors(elbow,hand,j*.25);
   if((test.x/.076)**2+((test.y-.08)/.12)**2+(test.z/.064)**2<1)return true;
   if((test.x/.152)**2+((test.y-.34)/.128)**2+((test.z-.027)/.124)**2<1)return true;
   const u=clamp(((test.x-axis.x)*knee.x+(test.y-axis.y)*knee.y+(test.z-axis.z)*knee.z)/leg2,0,1);
   if((test.x-axis.x-u*knee.x)**2+(test.y-axis.y-u*knee.y)**2+(test.z-axis.z-u*knee.z)**2<.047**2)return true;
  }
  return false;
 }
 // In the spine frame +Z is forward. Keep the elbow outside its
 // shoulder even after blending a hand target and the near-table offset.
 // With an oblique bind, clamping local angles alone cannot guarantee it.
 function guide(l,free=false){
  const upper=l.arm.quaternion;
  elbow.copy(l.fore.position).applyQuaternion(upper);
  const lateral=l.side*elbow.x;
  if(lateral<.010&&elbow.y<-.015){
   const tilt=Math.atan2(lateral,-elbow.y);
   const target=Math.asin(Math.min(1,.010/Math.hypot(elbow.x,elbow.y)));
   upper.premultiply(delta.setFromAxisAngle(axis.set(0,0,l.side),target-tilt));
   limit(l.armRule,false);
   elbow.copy(l.fore.position).applyQuaternion(upper);
  }
  // Steer a reaching forearm by rolling around the upper-arm shaft.
  // This keeps its elbow stationary and leaves wrist flexion untouched.
  hand.copy(l.palm.position).applyQuaternion(l.fore.quaternion).applyQuaternion(upper);
  // A mixed reach can be straight in local X but hyperextended in
  // the sagittal plane. Maintain a small positive hinge angle there.
  const cross=elbow.z*hand.y-elbow.y*hand.z,dot=elbow.y*hand.y+elbow.z*hand.z;
  if(dot>0&&cross<.07*dot&&elbow.y<-.035){
   axis.set(1,0,0).applyQuaternion(parent.copy(upper).invert());
   l.fore.quaternion.premultiply(delta.setFromAxisAngle(axis,Math.atan2(cross,dot)-.07));
   limit(l.foreRule,false);
   hand.copy(l.palm.position).applyQuaternion(l.fore.quaternion).applyQuaternion(upper);
  }
  const excess=l.side*hand.x-.019;
  if(!free&&excess>0&&hand.z>.025&&elbow.y<-.035){
   axis.copy(elbow).normalize();
   const leverage=axis.z*hand.y-axis.y*hand.z;
   if(leverage>.012){
    upper.premultiply(delta.setFromAxisAngle(axis,l.side*Math.min(.52,excess/leverage)));
    limit(l.armRule,false);
   }
  }
 }
 // Work from the captured swing in the neutral down-arm frame. Test the
 // soft silhouette at elbow, cuff and palm. Solve only the lateral shortfall
 // by turning the upper arm about Z. The hinge and the wrist stay independent.
 const targetQ=new T.Quaternion(),lowerQ=new T.Quaternion(),palmQ=new T.Quaternion();
 let drape=1;
 function clearance(v,socket,side,radius,depth){
  const r=Math.hypot(v.x,v.y);
  if(r<.018||v.y>=0)return 0;
  const margin=radius*Math.sqrt(1-.58*clamp((v.z/depth)**2,0,1));
  const need=margin-socket;
  return need>v.x*side?Math.asin(clamp(need/r,0,.85))-Math.atan2(side*v.x,-v.y):0;
 }
 function drapeArms(p,activity,dt){
  if(!p)return;
  const walking=p.motion==='walk',free=walking||(!activity&&p.motion==='idle');
  if(!free&&p.motion!=='idle'){drape=0;for(const l of limbs)l.clearance=0;return}
  drape+=((free?1:0)-drape)*(1-Math.exp(-Math.max(dt,0)*13));
  if(drape<.002){drape=0;return}
  if(drape>.998)drape=1;
  const id=p.wear?.outfit,wide=id===12;
  const hem=wide?.173:id===7?.163:id===14?.158:[5,6,8,11,13].includes(id)?.145:.122;
  const effort=walking?clamp(p.effort??1,0,1):0,phase=p.phase||0;
  for(const l of limbs){
   const s=l.side,breath=Math.sin((p.age||0)*1.74+s*.52);
   const swing=s*Math.cos(phase-.32)*effort,follow=s*Math.cos(phase-.83)*effort;
   const socket=Math.abs(l.arm.position.x)+Math.abs(l.arm.parent.position.x);
   axes.setFromQuaternion(l.arm.quaternion,order);
   const pitch=.114+.54*clamp(axes.x,-.38,.31)-.096*swing+.014*breath;
   const out=.207+.018*breath+.028*effort;
   targetQ.setFromEuler(axes.set(pitch,clamp(axes.y,-.085,.085)-.063*s,s*out,order));
   const bend=.414+.045*effort+.143*swing+.027*breath;
   lowerQ.setFromEuler(axes.set(-bend,-.031*s,-s*(.126+.042*follow+.014*breath),order));
   palmQ.setFromEuler(axes.set(.074+.062*follow,-s*.028,-s*(.113+.031*breath+.043*follow),order));
   elbow.copy(l.fore.position).applyQuaternion(targetQ);
   hand.copy(l.palm.position).applyQuaternion(lowerQ).applyQuaternion(targetQ).add(elbow);
   test.set(0,-.042,0).applyQuaternion(palmQ).applyQuaternion(lowerQ).applyQuaternion(targetQ).add(hand);
   const gap=Math.max(0,clearance(elbow,socket,s,wide?.104:.091,.152),
    clearance(hand,socket,s,hem-.008,.20),clearance(test,socket,s,hem,.208));
   // Contact is immediate. Release gradually, without locking the forearm.
   const extra=Math.min(gap,.54);
   l.clearance=Math.max(extra,(l.clearance||0)*Math.exp(-dt*9));
   targetQ.premultiply(delta.setFromAxisAngle(axis.set(0,0,s),l.clearance));
   l.arm.quaternion.slerp(targetQ,drape);
   l.fore.quaternion.slerp(lowerQ,drape);
   l.palm.quaternion.slerp(palmQ,drape);
  }
 }
 function finish(checkArms=true,p,activity='',dt=1/60,guard){
  drapeArms(p,activity,dt);
  guard?.(p,dt);
  for(const r of rules)limit(r);
  const free=p&&(p.motion==='walk'||p.motion==='idle'&&(!activity||p.kind==='groom'));
  for(const l of limbs)guide(l,free);

  if(checkArms)for(const l of limbs)if(overlaps(l)){
   for(let i=0;i<6;i++){
    l.arm.quaternion.slerp(l.neutral,.38);l.fore.quaternion.slerp(l.foreNeutral,.38);
    if(!overlaps(l))break;
   }
   // Slerp is not closed over a box of local angles.
   for(const r of rules)if(r.b===l.arm||r.b===l.fore)limit(r,false);
  }
 }
 const clean=rules.map(r=>r.b.quaternion.clone()),cleanHip=hip.position.clone();
 return {walk,relax,finish,fingers,
  restore(){for(let i=0;i<rules.length;i++)rules[i].b.quaternion.copy(clean[i]);hip.position.copy(cleanHip)},
  capture(){for(let i=0;i<rules.length;i++)clean[i].copy(rules[i].b.quaternion);cleanHip.copy(hip.position)}
 };
}
