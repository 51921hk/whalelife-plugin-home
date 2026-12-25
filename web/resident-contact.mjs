/*! SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import * as T from './vendor/three.mjs';
const clamp=T.MathUtils.clamp;
const difference=new T.Vector3();

// Signed distance to a saved, oriented footprint extruded to its actual height.
export function boxDistance(p,b,normal){
 const x=p.x-b.x,z=p.z-b.z,u=x*b.c+z*b.s,v=z*b.c-x*b.s;
 const y=p.y-b.y-b.h*.5,du=Math.abs(u)-b.w*.5,dv=Math.abs(v)-b.d*.5,dy=Math.abs(y)-b.h*.5;
 const dx=Math.max(0,du),dz=Math.max(0,dv),dh=Math.max(0,dy);
 const outside=Math.hypot(dx,dz,dh);
 if(outside){
  if(normal)normal.set(dx*Math.sign(u)*b.c-dz*Math.sign(v)*b.s,dh*Math.sign(y),dx*Math.sign(u)*b.s+dz*Math.sign(v)*b.c).multiplyScalar(1/outside);
  return outside;
 }
 const d=Math.max(du,dv,dy);
 if(normal){
  if(d===dy)normal.set(0,y>=0?1:-1,0);
  else if(d===du)normal.set(b.c,0,b.s).multiplyScalar(u>=0?1:-1);
  else normal.set(-b.s,0,b.c).multiplyScalar(v>=0?1:-1);
 }
 return d;
}
export function nearestFurniture(p,nearby,radius,normal,ignore){
 let nearest=radius;
 for(const b of nearby||[]){
  if(b.id===ignore||!Number.isFinite(b.h)||p.y<b.y-radius||p.y>b.y+b.h+radius)continue;
  const d=boxDistance(p,b,difference);
  if(d<nearest){nearest=d;normal.copy(difference)}
 }
 return nearest;
}

export function armGuard(template){
 const normal=new T.Vector3(),wrist=new T.Vector3(),elbow=new T.Vector3(),mid=new T.Vector3();
 const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),q=new T.Quaternion(),frame=new T.Quaternion(),inverse=new T.Quaternion(),limited=new T.Quaternion();
 const arms=['Left','Right'].map(side=>({upper:template.getObjectByName(side+'Arm'),fore:template.getObjectByName(side+'ForeArm'),hand:template.getObjectByName(side+'Hand'),push:new T.Vector3(),target:new T.Vector3()}));
 const probes=[.12,.78,1.30];
 function rotate(bone,end,offset,gain,limit){
  bone.getWorldPosition(a);end.getWorldPosition(b).sub(a);c.copy(b).addScaledVector(offset,gain);
  if(c.lengthSq()<1e-8||b.lengthSq()<1e-8)return;
  q.setFromUnitVectors(b.normalize(),c.normalize());
  const angle=2*Math.acos(clamp(q.w,-1,1));
  if(angle>limit)q.copy(limited.identity().rotateTowards(q,limit));
  bone.parent.getWorldQuaternion(frame);bone.quaternion.premultiply(q.premultiply(inverse.copy(frame).invert()).multiply(frame));
 }
 return (sample,dt)=>{
  for(const arm of arms){
   const {upper,fore,hand,push,target}=arm;
   target.set(0,0,0);
   if(dt>.22||sample.motion==='lie'){push.set(0,0,0);continue}
   fore.getWorldPosition(elbow);hand.getWorldPosition(wrist);
   // Also sample the cuff and palm beyond the wrist joint. A box top and
   // its upright edge may need different correction directions.
   let depth=0;
   for(const f of probes){
    mid.lerpVectors(elbow,wrist,f);
    const radius=f<.2?.105:.14;
    const gap=nearestFurniture(mid,sample.nearby,radius,normal,sample.support?.id);
    if(gap<radius&&radius-gap>depth){
     depth=radius-gap;target.copy(normal).multiplyScalar(Math.min(.135,depth)*1.16);
     target.y=Math.max(target.y,Math.min(.048,depth*.48));
    }
   }
   push.lerp(target,1-Math.exp(-Math.max(0,dt)*(target.lengthSq()>push.lengthSq()?20:9)));
   if(push.lengthSq()<1e-8)continue;
   // The upper arm already carries the wrist. Spend a single lateral
   // budget, then lift in the sagittal plane instead of folding in twice.
   rotate(upper,fore,push,.44,.105);
   upper.parent.getWorldQuaternion(frame);
   a.set(1,0,0).applyQuaternion(frame);
   const lift=Math.min(.32,Math.max(0,push.y)*3.2+Math.abs(push.dot(a))*1.45);
   if(lift>0){
    upper.getWorldQuaternion(inverse).invert();
    fore.quaternion.premultiply(q.setFromAxisAngle(a.applyQuaternion(inverse),-lift));
   }
  }
 };
}

// Seated contact and the backrest envelope.
const smoothstep=T.MathUtils.smoothstep;
// Only probe the occupied instance, once on docking or when the support changes.
// Use its local forward axis, including chairs turned slightly away from the table.
export function seatContact(p,base,furniture,leg){
 const s=p.support;
 if(!s||s.id==='garden-bench')return null;
 const forward=new T.Vector3(Math.sin(p.yaw),0,Math.cos(p.yaw));
 const axis=new T.Vector3(Math.sin(s.yaw),0,Math.cos(s.yaw));
 if(axis.dot(forward)<0)axis.negate();
 if(axis.dot(forward)<.70)axis.copy(forward);
 const root=furniture.instance?.(s.id)?.root;
 const ray=new T.Raycaster(),dir=new T.Vector3(),origin=new T.Vector3();
 const limit=Math.min(2.4,Math.max(.5,s.d*1.12));
 const along=(p.x-s.x)*axis.x+(p.z-s.z)*axis.z;
 function probe(y,from,side=0){
  if(!root)return null;
  origin.set(p.x+side*axis.z,y,p.z-side*axis.x).addScaledVector(axis,from);
  ray.set(origin,dir.copy(axis).negate());ray.far=from+limit;
  const hit=ray.intersectObject(root,true)[0];
  return hit?from-hit.distance:null;
 }
 const sofa=p.kind==='sofa'&&/沙发/.test(s.name);
 let advance=0,lift=0,shin=0;
 const dining=p.kind==='meal'&&/椅|餐凳/.test(s.name)||p.kind==='seat'&&/餐椅|餐凳|dining/i.test(s.name);
 if(dining){
  // Measure the lip rather than the chair back. Keep the seat stable
  // throughout the transfer and let the short shin clear the front.
  advance=.060;lift=.021;
  const lip=probe(base-.045,limit)??leg*.51+.10;
  shin=clamp(Math.atan2(lip+.051-(leg*.51+.05+advance),leg*.49),.11,.37);
 }else if(sofa){
  // A curved seat is deeper at its centre than at the two end positions.
  const rim=probe(base-.17,limit);
  const edge=rim??s.d*.49-along;
  const thigh=leg*.51;
  const slack=edge-thigh;
  advance=clamp(slack+.008,.052,.080);
  // Allow a small extra shift on unusually deep cushions only.
  advance+=clamp(slack-advance-.016,0,.035);
  lift=.027;
  shin=clamp(Math.asin(clamp((slack-advance+.073)/(leg*.49),.15,.48)),.17,.48);
 }
 const top=s.y+s.h;
 const back=top-base>.085?probe(base+.105,.015):null;
 let plane=null;
 if(back!=null&&back<.005&&back>-limit&&along+back<.045){
  const point=new T.Vector3(p.x,0,p.z).addScaledVector(axis,back+.024);
  plane=new T.Plane().setFromNormalAndCoplanarPoint(axis,point);
 }
 return {sofa,dining,advance,lift,shin,plane,top,base};
}
// Lock the tibia in the sagittal plane after sampling either the seated idle
// or talking clip. Preserve residual ankle motion and never change bone length.
export function settleLegs(bones,fit,mix){
 if(!fit?.sofa&&!fit?.dining)return;
 const w=smoothstep(mix,.40,.96);if(!w)return;
 for(const side of ['Left','Right']){
  const thigh=bones.get(side+'Thigh'),calf=bones.get(side+'Calf'),foot=bones.get(side+'Foot');
  const angle=clamp(-thigh.rotation.x-fit.shin,1.06,1.59);
  calf.rotation.x+=(angle-calf.rotation.x)*w;
  foot.rotation.x+=(fit.shin*.78-foot.rotation.x)*w;
 }
}
// Both the spring links and the back envelope use the same finite-height plane.
export function constrainLock(pos,fit,w,radius=.032){
 if(!fit?.plane||!w)return;
 const distance=fit.plane.distanceToPoint(pos);
 const k=w*(1-smoothstep(pos.y,fit.top,fit.top+.12));
 if(distance<radius)pos.addScaledVector(fit.plane.normal,(radius-distance)*k);
}

// The links handle inertia. A final envelope after skinning catches the long
// tips between links, including the opposite ponytail during a head turn.
export function hairEnvelope(template){
 template.updateWorldMatrix(true,true);
 const plane={value:new T.Vector4()},bounds={value:new T.Vector2()};
 const attached=new Set();
 template.traverse(o=>{
  if(!o.isSkinnedMesh)return;
  for(const mat of [].concat(o.material)){
   if(attached.has(mat))continue;
   attached.add(mat);
   const basis={value:o.matrixWorld.clone()};
   const old=mat.onBeforeCompile,key=mat.customProgramCacheKey();
   mat.customProgramCacheKey=()=>key+'/seat-envelope';
   mat.onBeforeCompile=function(shader,...args){
    old.call(this,shader,...args);
    Object.assign(shader.uniforms,{seatPlane:plane,seatRange:bounds,seatRest:basis});
    shader.vertexShader='uniform vec4 seatPlane; uniform vec2 seatRange; uniform mat4 seatRest;\n'+shader.vertexShader.replace('#include <project_vertex>',`
     if(seatRange.y>0.){
      vec3 st=(seatRest*vec4(position,1.)).xyz;
      // Keep the neck, palms and face out of the constraint in the bind pose.
      float rear=1.-smoothstep(-.035,.012,st.z);
      float lock=rear*smoothstep(.18,.26,st.y)*(1.-smoothstep(.73,.86,st.y));
      if(lock>0.){
       vec3 wp=(modelMatrix*vec4(transformed,1.)).xyz;
       float d=dot(vec4(wp,1.),seatPlane);
       float push=max(0.,.008-d)*(1.-smoothstep(seatRange.x,seatRange.x+.12,wp.y))*lock*seatRange.y;
       vec3 slide=vec3(seatPlane.z,0.,-seatPlane.x)*(.26*clamp(st.x*10.,-1.,1.));
       vec3 shift=push*(seatPlane.xyz+slide);
       mat3 m=mat3(modelMatrix);
       transformed+=(shift*m)/max(vec3(.000001),vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2])));
      }
     }
     #include <project_vertex>`);
   };
  }
 });
 return (fit,mix)=>{
  bounds.value.y=fit?.plane?smoothstep(mix,.3,.86):0;
  if(bounds.value.y>0){
   bounds.value.x=fit.top;
   const n=fit.plane.normal;plane.value.set(n.x,n.y,n.z,fit.plane.constant);
  }
 };
}
