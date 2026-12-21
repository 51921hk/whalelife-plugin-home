/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import * as T from './vendor/three.mjs';
import {terrain} from './garden-life.mjs';
const {clamp,smoothstep:s,lerp}=T.MathUtils, vec=()=>new T.Vector3();
const upright=new T.Vector3(0,1,0);
export function shoeLift(phase){
 const u=clamp(phase,0,1);
 // Switch at the highest point. Use the same curve in both directions.
 return s(u,.12,.48)*(1-s(u,.54,.88));
}
export function bedPhase(t){
 return {sit:s(t,.035,.36),turn:s(t,.32,.68),recline:s(t,.43,.825),cover:s(t,.76,.985)};
}
// Hand the same seat over before either actor samples its support. The
// previous owner can be drawn second or be culled on this frame.
const deskOwners=new WeakMap();
// Coordinates are metre offsets in the actor's forward frame. Cache the
// keyboard sample for this chair. No ray casts during a key stroke.
export function keyboardFit(p,furniture,scale){
 const chair=p.support&&furniture.instance?.(p.support.id)?.root;
 if(chair)deskOwners.get(chair)?.();
 const k=p.keyboard;if(!k||p.kind!=='desk')return null;
 const dz=(k.x-p.x)*Math.sin(p.yaw)+(k.z-p.z)*Math.cos(p.yaw);
 if(dz<.15||dz>1.50)return null;
 const across=clamp((k.x-p.x)*Math.cos(p.yaw)-(k.z-p.z)*Math.sin(p.yaw),-.195,.195);
 // If there is empty tabletop in front of the laptop, draw it a little
 // closer. The scene instance moves, never the saved furnishing or its bounds.
 const root=furniture.instance?.(k.id)?.root, sn=Math.sin(p.yaw),cs=Math.cos(p.yaw);
 let pull=0;
 if(root&&dz>.59&&Math.hypot(root.position.x-k.x,root.position.z-k.z)<.01){
  const edge=.5*k.d+.017;
  const free=d=>[-1,0,1].every(side=>{
   const x=k.x-sn*(d+edge)+cs*side*k.d*.42;
   const z=k.z-cs*(d+edge)-sn*side*k.d*.42;
   const support=furniture.surfaceAt?.(x,z,k.id);
   return support&&/桌|台/.test(support.name)&&Math.abs(support.y-(k.y-.033))<.022;
  });
  for(const d of [.096,.068,.04])if(free(d)){pull=d;break}
 }
 const depth=dz-clamp(k.d*.132,.052,.095);
 const h=furniture.surfaceAt?.(p.x+sn*depth+across*cs,p.z+cs*depth-across*sn,undefined,k.id)?.y;
 const height=Number.isFinite(h)&&Math.abs(h-k.y)<.08?h:k.y;
 // Keep a copy only for the duration of a desk action. Slide the chair
 // under the sitter, with the same edit guard and invalidation as the laptop.
 const reach=clamp(depth-pull-.32*scale,.025,.277);
 const slide=chair&&Math.hypot(chair.position.x-p.x,chair.position.z-p.z)<.20?clamp(reach-.084,0,.196):0;
 let origin=slide?chair.position.clone():null,motion=0;
 function followSeat(amount,refresh){
  if(!origin)return;
  const x=origin.x+sn*motion,z=origin.z+cs*motion;
  if(Math.hypot(chair.position.x-x,chair.position.z-z)>.001){
   origin=null;delete chair.userData.typingOffset;refresh();return;
  }
  const next=slide*s(amount,.09,.63);
  if(Math.abs(next-motion)<1e-6)return;
  chair.position.x=origin.x+sn*next;chair.position.z=origin.z+cs*next;
  chair.updateMatrix();chair.updateWorldMatrix?.(true,true);
  if(!motion||!next||next===slide||motion===slide){
   if(next>0&&next<slide)chair.userData.typingOffset=true;
   else delete chair.userData.typingOffset;
   refresh();
  }
  motion=next;
 }
 let moved=0;
 const move=(amount,refresh)=>{
  followSeat(amount,refresh);
  if(!pull)return;
  const x=k.x-sn*moved,z=k.z-cs*moved;
  if(Math.hypot(root.position.x-x,root.position.z-z)>.001){
   // The editor has taken over. Never restore stale coordinates.
   if(root.userData.typingOffset){delete root.userData.typingOffset;refresh()}
   pull=0;return;
  }
  const next=pull*s(amount,.39,.84);
  if(Math.abs(next-moved)<1e-6)return;
  root.position.x=k.x-sn*next;root.position.z=k.z-cs*next;
  root.updateMatrix();root.updateWorldMatrix?.(true,true);
  if(!moved||!next||next===pull||moved===pull){
   if(next>0&&next<pull)root.userData.typingOffset=true;
   else delete root.userData.typingOffset;
   refresh();
  }
  moved=next;
 };
 let retired=false,update;
 function restore(){
  if(retired)return;
  if(update)move(0,update);
  if(chair&&deskOwners.get(chair)===restore)deskOwners.delete(chair);
  retired=true;
 }
 function draw(amount,refresh){
  if(retired)return;
  if(amount>0){
   if(chair)deskOwners.set(chair,restore);
   update=refresh;
  }else if(chair&&deskOwners.get(chair)===restore)deskOwners.delete(chair);
  move(amount,refresh);
 }
 return {height,depth:depth-pull,across,advance:reach,draw};
}
// Clamp the world-space support of the shoe, not just the ankle joint.
// Tilt of the heel/toe matters during an interrupted transfer.
export function soleHeight(matrix,ankle,toe=.105,heel=.052,width=.052){
 const m=matrix.elements;
 return m[13]-ankle*m[5]-Math.abs(m[1])*width+Math.min(-heel*m[9],toe*m[9]);
}
// Pronation is axial roll, independent of the elbow's flexion and the
// limited radial bend of the wrist. Carry the whole finger chain in the
// palm bind frame. Do not wind up the sleeve or modify imported data.
export function palmRoll(mesh,stock=false){
 const parts=[];
 const sk=mesh?.skeleton;
 if(sk)for(const side of ['Left','Right']){
  const name=side+'Hand',id=sk.bones.findIndex(b=>b.name===name);
  if(id<0)continue;
  const hand=sk.boneInverses[id].clone(),neutral=hand.clone().invert(),nodes=[];
  for(let i=0;i<sk.bones.length;i++)if(sk.bones[i].name.startsWith(name)){
   const live=sk.boneInverses[i];
   nodes.push({live,rest:live.clone(),opposed:stock&&sk.bones[i].name.includes('Thumb')});
  }
  parts.push({hand,neutral,nodes,angle:(side==='Left'?-1:1)*1.475});
 }
 let last=0;
 const rot=new T.Matrix4(),oppose=new T.Matrix4(),pitch=new T.Matrix4();
 return amount=>{
  const w=clamp(amount,0,1);
  if(last===w)return;
  last=w;
  for(const {hand,neutral,nodes,angle} of parts){
   if(w){
    rot.makeRotationY(w*angle);
    // Account for the bundled model's raised fingers and opposing thumb
    // in its palm frame. Leave the forearm, sleeve and custom rigs alone.
    if(stock){
     oppose.copy(rot).premultiply(pitch.makeRotationX((stock==='compact'?-.052:-.22)*w)).premultiply(neutral).multiply(hand);
     rot.premultiply(pitch.makeRotationX((stock==='compact'?.126:.455)*w));
    }
    rot.premultiply(neutral).multiply(hand);
   }
   for(const {live,rest,opposed} of nodes){live.copy(rest);if(w)live.multiply(opposed?oppose:rot)}
  }
 };
}
export function motionFit(anatomy,scale,baseMesh,stock=false){
 const pronate=palmRoll(baseMesh,stock);
 const {bones,ankle,hip}=anatomy, size=scale/1.51;
 const v=vec(),w=vec(),u=vec(),aQ=new T.Quaternion(),bQ=new T.Quaternion(),tmp=new T.Quaternion();
 const euler=new T.Euler(0,0,0,'ZYX');
 const sides=['Left','Right'].map((prefix,i)=>{
  const get=n=>bones.get(prefix+n);
  return {arm:get('Arm'),fore:get('ForeArm'),palm:get('Hand'),thigh:get('Thigh'),shin:get('Calf'),foot:get('Foot'),side:i?-1:1};
 });
 function aim(b,x,y,z,t){
  b.quaternion.slerp(tmp.setFromEuler(euler.set(x,y,z,'ZYX')),t);
 }
 function shoePose(p){
  if(p.motion!=='idle'||(p.entryAction||p.kind)!=='shoes')return;
  const phase=p.shoePhase??((p.age||0)%4)/4;
  const first=p.adjustShoes?0:shoeLift(clamp((phase-.26)*2,0,1));
  const last=p.adjustShoes?shoeLift(phase):shoeLift(clamp((phase-.565)*2.36,0,1));
  const a=Math.max(first,last);
  const h=bones.get('Hips');h.position.y-=.005*a;h.position.x-=.013*(first-last);
  for(const l of sides){
   const lift=l.side===1?first:last;
   const bend=.34*a+.38*lift;
   aim(l.thigh,-.17-.36*lift/(a||1),0,l.side*(.035+.05*lift),a);
   aim(l.shin,bend,0,0,1);aim(l.foot,-.18*lift,0,0,1);
  }
 }
 function chairPose(p,t){
  const move=1-Math.abs(t*2-1);
  const sofa=p.kind==='sofa';
  const atRest=sofa&&!p.handset;
  for(const l of sides){
   // The furniture fixes final contact. A one-shot captured lean must
   // not continue pulling the upper body after the cushion takes weight.
   if(atRest){
    const busy=p.watchTV?.055:.026;
    const drift=busy*Math.sin(2.7*(p.age||0)+l.side);
    aim(l.arm,-.34+drift,-l.side*.048,l.side*.27,t*.76);
    aim(l.fore,-.94+drift,0,-.065*l.side,t*.78);
    aim(l.palm,.11,0,-l.side*.12,t*.72);
   }
   if(move>0)aim(l.foot,.08*t,0,0,move*.8);
  }
 }
 // Select a small set of hand samples once per avatar. The last few
 // millimetres of a key press depend on palm thickness and finger curl.
 let handPads;
 function fingertipStop(arm,side,top,weight){
  if(!baseMesh?.isSkinnedMesh||weight<=0)return;
  if(!handPads){
   const {skinIndex:idx,skinWeight:weights}=baseMesh.geometry.attributes;
   handPads=[[],[]];
   const joint=baseMesh.skeleton.bones.map(b=>/^(Left|Right)Hand/.test(b.name)?(b.name.startsWith('Left')?0:1):-1);
   const seen=[0,0];
   for(let i=0;i<idx.count;i++){
    const j=joint[idx.getX(i)];if(!(j>=0)||seen[j]++%3!==0)continue;
    // A few automatic weights bridge a thumb to the hem at bind time.
    // These are clothing, not useful contact samples.
    let hand=true;
    for(let h=1;h<4;h++)if(weights.getComponent(i,h)>.04&&/Thigh|Hips|Calf/.test(baseMesh.skeleton.bones[idx.getComponent(i,h)].name))hand=false;
    if(hand)handPads[j].push(i);
   }
  }
  const pad=handPads[side===1?0:1];if(!pad.length)return;
  arm.updateWorldMatrix(true,true);baseMesh.updateWorldMatrix(true,false);
  let low=Infinity;
  for(const j of pad){
   baseMesh.getVertexPosition(j,u).applyMatrix4(baseMesh.matrixWorld);
   if(u.y<low){low=u.y;w.copy(u)}
  }
  arm.getWorldPosition(v);
  // Evaluate *after* finger curl and the soft limits. Apply a small
  // correction about the shoulder hinge using the measured vertical Jacobian.
  if(!Number.isFinite(low))return;
  u.set(1,0,0).applyQuaternion(arm.getWorldQuaternion(aQ));
  const dY=u.z*(w.x-v.x)-u.x*(w.z-v.z);
  if(Math.abs(dY)<.105)return;
  euler.setFromQuaternion(arm.quaternion,'ZYX');
  euler.x=clamp(euler.x+weight*clamp((top-low)/dY,-.19,.19),-1.45,.59);
  arm.quaternion.setFromEuler(euler);
 }
 // At the desk solve the hinge in the sagittal plane, then yaw the
 // shoulder toward its own half of the keyboard. Bone lengths never change.
 function pressKeys(key,time,t){
  if(!key||!Number.isFinite(key.height)||t<=.78)return;
  for(const {arm,side} of sides){
   const tap=.0018*(1+Math.sin(time*14+side*1.9));
   fingertipStop(arm,side,key.height+.0016+tap,s(t,.78,.97));
  }
 }
 function type(p,actor,key,time,t){
  if(!key||!Number.isFinite(key.height)||t<=0)return;
  const weight=s(t,.38,.96);
  actor.updateWorldMatrix(true,false);
  for(const {arm,fore,palm,side} of sides){
   const beat=Math.sin(time*14+side*1.9),tap=.0021*(1+beat);
   arm.getWorldPosition(v);actor.worldToLocal(v);
   const height=key.height-actor.position.y+.044*size+tap;
   const dx=clamp(key.across+side*.082*size-v.x,-.038,.038);
   const dz=key.depth+(stock===true?.015:-.023)*size-v.z+.005*Math.sin(time*4.1+side);
   const a=fore.position.length()*scale,b=palm.position.length()*scale;
   const down=v.y-height,r=Math.hypot(dx,dz);
   const bend=Math.acos(clamp((r*r+down*down-a*a-b*b)/(2*a*b),-.47,.89));
   const pitch=Math.atan2(r,down)-Math.atan2(b*Math.sin(bend),a+b*Math.cos(bend));
   arm.parent.getWorldQuaternion(aQ).invert().multiply(actor.quaternion);
   bQ.setFromEuler(euler.set(-pitch,clamp(Math.atan2(dx,Math.max(.05,dz)),-.26,.26),side*.083,'YXZ'));
   arm.quaternion.slerp(aQ.multiply(bQ),weight);
   aim(fore,-bend,0,-.04*side,weight);
   aim(palm,.52+.018*beat,0,-.065*side,weight);
  }
 }
 let xLane=0,zLane=0;
 function lane(p,actor,dt){
  if(p.motion!=='walk'&&p.motion!=='idle'){
   xLane=zLane=0;return;
  }
  const f=dt>0&&dt<.18?1-Math.exp(-dt*25):1;
  xLane+=((p.lane?.dx??0)-xLane)*f;zLane+=((p.lane?.dz??0)-zLane)*f;
  actor.position.x+=xLane;actor.position.z+=zLane;
 }
 function feetAboveFloor(p,actor,body){
  if(p.motion==='lie'&&(!p.stand||p.transfer>.46))return;
  let raise=0;
  for(const {foot} of sides){
   const m=foot.matrixWorld,el=m.elements,x=el[12],z=el[14];
   const base=p.floor??0;
   let floor=p.floorAt?.(x,z)??base;
   // Don't attach an idle avatar to a neighbouring tall carpet.
   if((p.motion==='idle'||p.motion==='walk'&&z<12.36)&&floor>base+.12)floor=base;
   if(z>11.12&&z<12.58&&Math.abs(x-12.18)<.82&&p.floorAt&&p.motion==='walk'){
    for(const d of [-.048,.093])floor=Math.max(floor,p.floorAt(x+d*el[8],z+d*el[10]));
   }
   if(z>12.53&&z<15.3){
    for(const d of [-.052,.105]){
     const tx=x+d*el[8],tz=z+d*el[10];
     floor=Math.max(floor,terrain(tx,tz));
    }
   }
   const low=soleHeight(m,ankle);
   raise=Math.max(raise,floor+.001-low);
  }
  if(raise>.00005){
   body.position.y+=raise;
   bones.get('Hips').updateWorldMatrix(true,true);
  }
 }
 // Reach the free edge first. Rotate about the hips, bringing up the
 // knees before reclining. Running this function backwards dismounts.
 function bed(p,actor,body){
  const start=p.stand,bed=p.support;if(!start||!bed)return;
  const t=clamp(p.transfer??1,0,1),{sit,turn,recline,cover}=bedPhase(t);
  const y=hip*scale,angle=body.rotation.x;
  const finishScale=body.scale.x;
  // Target hip, in world space, before changing the actor frame.
  w.set(0,y*finishScale,0).applyQuaternion(body.quaternion).add(body.position).applyQuaternion(actor.quaternion).add(actor.position);
  const dx=start.x-bed.x,dz=start.z-bed.z;
  const yaw=p.yaw,cs=Math.cos(yaw),sn=Math.sin(yaw);
  const half=Math.min(bed.w,bed.d)/2,along=Math.max(bed.w,bed.d)/2;
  const x=dx*cs-dz*sn,z=dx*sn+dz*cs;
  const edgeX=clamp(x,-half+.108,half-.108),edgeZ=clamp(z,-along+.14,along-.14);
  const edgeY=bed.y+Math.min(.79,Math.max(.34,bed.h*.555))+.114*size;
  v.set(bed.x+edgeX*cs+edgeZ*sn,edgeY,bed.z-edgeX*sn+edgeZ*cs);
  const out=Math.atan2(start.x-v.x,start.z-v.z);
  const floor=p.floorAt?.(start.x,start.z)??0;
  u.set(start.x,floor+y+.003,start.z);
  u.x=lerp(u.x,v.x,s(t,.115,.365));u.z=lerp(u.z,v.z,s(t,.115,.365));
  u.y=lerp(u.y,v.y,s(t,.02,.28))+.053*Math.sin(sit*Math.PI);
  u.x=lerp(u.x,w.x,turn);u.z=lerp(u.z,w.z,turn);
  const clear=s(t,.32,.54)*(1-s(t,.755,.95));
  u.y=lerp(u.y,w.y,s(t,.748,.992))+.102*clear;
  bQ.setFromAxisAngle(upright,out);
  actor.quaternion.slerp(bQ,s(t,0,.25)*(1-turn));
  body.scale.setScalar(lerp(1,finishScale,turn));
  body.rotation.x=angle*recline;
  // Anchor the torso to the moving pelvis (not to a pivot at the feet).
  body.position.set(0,-y*body.scale.y,0).applyQuaternion(body.quaternion);
  actor.position.copy(u);
  for(const l of sides){
   const bend=sit*(1-recline);
   const gather=s(t,.30,.50)*(1-s(t,.5,.79));
   // Unfold the shins before crossing the mattress edge. Compensate
   // for the rotating torso so the shins are already above the sheet.
   const raise=s(t,.305,.477),extend=s(t,.333,.533);
   const thigh=lerp(-1.48*sit,-1.715-angle*recline,raise);
   aim(l.thigh,thigh,0,l.side*(.048*bend+.09*gather),1-cover);
   aim(l.shin,1.43*sit*(1-extend)+.17*extend,0,0,1-cover);
   aim(l.foot,.04*bend,0,0,1-cover);
   aim(l.arm,-.23+.39*gather,0,l.side*(.21+.18*gather),1-cover);
   aim(l.fore,-.24-.72*gather,0,0,1-cover);
  }
  aim(bones.get('Spine'),.097*sit*(1-recline),0,.062*Math.sin(turn*Math.PI),1-cover);
  aim(bones.get('Head'),-.034+.124*Math.sin(recline*Math.PI),0,0,1-cover);
 }
 return {pronate,type,pressKeys,chairPose,shoePose,feetAboveFloor,bed,lane};
}
