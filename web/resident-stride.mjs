/*! SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
// The same distance/time profile drives the plan, body and foot contacts.
// Units are metres, radians and seconds, including turns in place.
import {deck,porch,stepOver,tread} from './garden-life.mjs';
export const turnLimit=2.35,acceleration=1.65,braking=1.95;
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v)),angle=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
const dir=(a,b)=>Math.atan2(b.x-a.x,b.z-a.z),lerp=(a,b,t)=>a+(b-a)*t;
// Capture the rig per route. Two residents can have different bind poses
// even at the same scale and a saved brake leg must retain its original offsets.
export function classicGait(guest=false){
 const preset=globalThis.document?.documentElement?.dataset?.classic;
 return preset==='pair'||(!guest&&preset==='primary');
}
// Capture only the rig kind on the route. Neither the other resident nor
// a wardrobe toggle should change the stride of an already planted foot.
export function gaitFor(profile,guest=false){
 if(classicGait(guest))return 'classic';
 return (guest?profile?.path:profile?.avatar)?'custom':'fish';
}
export const soleOffsets=keys=>keys[0].classic?classicSole:mixamoSole;
const classicSole={side:.075,fore:.074},mixamoSole={side:.057,fore:0};
// The step edges use the same geometry as terrain() and tread().
const [porchX,porchZ,porchWidth,porchDepth]=porch[1], [deckX,deckZ,deckWidth,deckDepth]=deck[1];
function atRiser({x,z}){
 return (x>porchX&&x<porchX+porchWidth&&z>porchZ-.45&&z<porchZ+porchDepth+.38)||
  (z>deckZ&&z<deckZ+deckDepth+.06&&Math.abs(x-(deckX+deckWidth))<.39);
}
export function track(path,initial,final,speed,speedAt,retreat,passingPoint,ratio=1,gait=false){
 // Metres per footfall, not per two-foot cycle. Shorter residents take
 // slightly more time to cover the same distance instead of racing the clip.
 const fish=gait==='fish';
 const length=(fish ? .320 : .295)*ratio,cadence=(fish ? 2.17 : 2.44)/Math.sqrt(ratio);
 const points=path.filter((p,i)=>!i||Math.hypot(p.x-path[i-1].x,p.z-path[i-1].z)>.00001);
 const first=points[0],dir0=points.length>1?dir(first,points[1]):final;
 const keys=[{x:first.x,z:first.z,yaw:initial??dir0,q:0,g:0,t:0,v:0}];
 if(ratio!==1)keys[0].ratio=ratio;
 // Older callers pass true for the optional classic skeleton.
 if(gait===true||gait==='classic')keys[0].classic=true;
 if(fish)keys[0].fish=true;
 function add(p,yaw,stop=false,turn,speedLimit=speed){
  const a=keys.at(-1),dy=turn??angle(a.yaw,yaw),ds=Math.hypot(a.x-p.x,a.z-p.z),dq=Math.max(ds,.66*Math.abs(dy));
  if(dq<1e-6){if(stop)a.stop=true;return}
  // Subdivide long runs so the forward/backward acceleration passes
  // can accelerate, cruise and brake even on a single straight line.
  const n=Math.max(2,Math.ceil(dq/.12));
  for(let i=1;i<=n;i++){
   const f=i/n,mid=(i-.5)/n;
   const midpoint={x:lerp(a.x,p.x,mid),z:lerp(a.z,p.z,mid)};
   const localSpeed=speedAt?Math.min(speedLimit,speedAt(midpoint,ds/(2*n))):speedLimit;
   // Count turning and forward travel together. Keep short contacts close
   // to risers, including when a long straight chord crosses several treads.
   // The longer stock step is for open runs only. Approaching a corner,
   // slowing at a narrow gap or moving into a worktop shortens the reach.
   let pitch=length;
   if(atRiser(midpoint))pitch=.17*ratio;
   else if(fish){
    const open=clamp((localSpeed-.36)/.30,0,1)*clamp(1-.76*Math.abs(dy)/dq,0,1);
    pitch=lerp(.265*ratio,length,open);
   }
   const cost=Math.hypot(ds/pitch,dy/.60)/n;
   keys.push({x:lerp(a.x,p.x,f),z:lerp(a.z,p.z,f),yaw:a.yaw+dy*f,q:a.q+f*dq,g:keys.at(-1).g+cost,t:0,
    cap:Math.min(localSpeed,Math.abs(dy)>1e-6?turnLimit*dq/Math.abs(dy):speed,
      ds>.001&&Math.abs(dy)>.001?Math.sqrt(1.45*ds/Math.abs(dy))*dq/ds:speed),
    stop:stop&&i===n});
  }
 }
 function pivotAt(point,heading,exit){
  const old=keys.at(-1).yaw;
  const step=Math.abs(angle(old,heading))>1.90&&retreat?.(point);
  let turn=angle(old,heading);
  if(step){
   add(step,old,true,undefined,.12);
   // At a near half-turn either direction takes essentially the same time.
   // Face the table in mid-turn so the trailing locks sweep into free space.
   const mid=old+turn*.5;
   if(Math.abs(turn)>Math.PI-.12&&
      Math.sin(mid)*(step.x-point.x)+Math.cos(mid)*(step.z-point.z)>0){
    turn-=Math.sign(turn)*2*Math.PI;
   }
  }
  add(step||point,heading,true,turn);
  const pass=step&&exit&&passingPoint?.(point,step,exit);
  if(step&&!pass)add(point,heading,true);
  return pass;
 }
 let pass=pivotAt(first,dir0,points[1]);
 for(let i=1;i<points.length;i++){
  const prev=points[i-1],p=points[i],incoming=dir(prev,p),out=points[i+1]?dir(p,points[i+1]):incoming;
  const delta=angle(incoming,out);
  const pivot=Math.abs(delta)>.75;
  add(pass||p,incoming+(pivot?0:delta*.5),pivot||i===points.length-1||!!pass);
  if(pass){
   const heading=i===points.length-1?final:out;
   pivotAt(pass,heading);add(p,heading,true,undefined,.115);pass=null;
  }else if(pivot)pass=pivotAt(p,out,points[i+1]);
 }
 pivotAt(points.at(-1),final);
 // Fit a whole number of steps to the route. Apply the rounding to speed
 // as well, including very short approaches and the heel-to-heel stop.
 const total=keys.at(-1).g,unit=total/stepsFor(total);
 let launch=acceleration,stop=braking;
 for(let i=1;i<keys.length;i++){
  const a=keys[i-1],k=keys[i];
  const pitch=unit*(k.q-a.q)/(k.g-a.g);
  k.cap=Math.min(k.cap,cadence*pitch);
  if(i===1)launch=Math.min(acceleration,cadence**2*pitch);
  if(i===keys.length-1)stop=Math.min(braking,cadence**2*pitch);
 }
 for(let i=1;i<keys.length;i++){
  const a=keys[i-1],k=keys[i],dq=k.q-a.q;
  k.v=k.stop?0:Math.min(k.cap,keys[i+1]?.cap??0,Math.sqrt(a.v*a.v+2*launch*dq));
 }
 for(let i=keys.length-2;i>=0;i--){
  const k=keys[i],b=keys[i+1],dq=b.q-k.q;
  k.v=Math.min(k.v,Math.sqrt(b.v*b.v+2*stop*dq));
 }
 for(let i=1;i<keys.length;i++){
  const a=keys[i-1],b=keys[i];b.t=a.t+2*(b.q-a.q)/Math.max(.00001,a.v+b.v);
 }
 return keys;
}
const stepsFor=total=>Math.max(1,Math.ceil(total-1e-7));
function segment(keys,v,key){
 let lo=0,hi=keys.length-1;
 while(lo+1<hi){const i=(lo+hi)>>1;if(keys[i][key]<=v)lo=i;else hi=i}
 return Math.min(lo,keys.length-2);
}
function at(keys,g){
 const i=segment(keys,g,'g'),a=keys[i],b=keys[i+1],f=clamp((g-a.g)/(b.g-a.g),0,1);
 return {x:lerp(a.x,b.x,f),z:lerp(a.z,b.z,f),yaw:lerp(a.yaw,b.yaw,f)};
}
function swingProgress(u,ramp){
 const divisor=2*ramp*(1-ramp);
 if(u<ramp)return u*u/divisor;
 if(u>1-ramp)return 1-(1-u)**2/divisor;
 return (u-ramp*.5)/(1-ramp);
}
export function stride(keys,t){
 const i=segment(keys,t,'t'),a=keys[i],b=keys[i+1],dt=clamp(t-a.t,0,b.t-a.t);
 const dq=b.q-a.q,acc=(b.v-a.v)/(b.t-a.t),v=a.v+dt*acc;
 const q=clamp(a.q+dt*(a.v+.5*dt*acc),a.q,b.q),f=(q-a.q)/dq;
 const total=keys.at(-1).g,span=stepsFor(total),count=span+1;
 // A half-stride of travel to launch and another to gather both feet.
 // The inverse in sAt must match, or a stance ankle will slide on braking.
 const travelled=clamp(lerp(a.g,b.g,f)/total*span,0,span);
 const phaseAt=travelled<.5?Math.sqrt(2*travelled):travelled>span-.5?count-Math.sqrt(2*(span-travelled)):travelled+.5;
 const progress=Math.min(count-1e-9,phaseAt),j=Math.floor(progress),u=progress-j;
 const x=lerp(a.x,b.x,f),z=lerp(a.z,b.z,f),yaw=lerp(a.yaw,b.yaw,f);
 const sAt=step=>{
  const distance=step<1?step*step/2:step>count-1?span-(count-step)**2/2:step-.5;
  return at(keys,clamp(distance/span*total,0,total));
 };
 // Restrict the longer roll-through to level, forward motion. In-place
 // pivots and steps over the risers keep the flat contact solution.
 const pace=v*Math.hypot(b.x-a.x,b.z-a.z)/dq,angular=v*(b.yaw-a.yaw)/dq;
 let fishStep=0;
 if(keys[0].fish){
  // Sample a continuous window around this step, rather than toggling
  // ankle or hip angles at the instant a path segment changes.
  const g=lerp(a.g,b.g,f),half=.5*total/span;
  const from=at(keys,Math.max(0,g-half)),to=at(keys,Math.min(total,g+half));
  const reach=Math.hypot(to.x-from.x,to.z-from.z)/(keys[0].ratio??1);
  fishStep=clamp((reach-.18)/.11,0,1)*clamp(1-2*Math.abs(angle(from.yaw,to.yaw)),0,1);
 }
 function foot(side){
  const swinging=j%2===(side===1?0:1);
  const sole=soleOffsets(keys);
  const height=1.48*(keys[0].ratio??1);
  const anchor=k=>{const p=sAt(k),off=side*sole.side*height,z0=sole.fore*height;
   return tread({x:p.x+Math.cos(p.yaw)*off+Math.sin(p.yaw)*z0,z:p.z-Math.sin(p.yaw)*off+Math.cos(p.yaw)*z0,yaw:p.yaw})};
  const last=j===0?0:j===count-1?count:j+.5;
  if(!swinging)return {...anchor(last),lift:0,swing:0};
  const old=anchor(j<=1?0:j-.5),next=anchor(j>=count-2?count:j+1.5);
  // Ease out of toe-off and into contact without holding the toe
  // behind the hip, then flinging it forward in the middle of the swing.
  const arc=Math.sin(Math.PI*u)**2;
  // Delay the forward reach slightly until the trailing knee unloads.
  const late=clamp((u-.48)/.32,0,1);
  const h=swingProgress(u,.12-.052*fishStep)-.058*fishStep*arc*late*late*(3-2*late);
  const heightLimit=(.026+.009*fishStep)*(keys[0].ratio??1);
  const lift=Math.min(heightLimit,.054*Math.hypot(next.x-old.x,next.z-old.z)+.004)*arc*(1.35-.85*u);
  return {x:lerp(old.x,next.x,h),z:lerp(old.z,next.z,h),yaw:old.yaw+angle(old.yaw,next.yaw)*h,
   lift:Math.max(old.z,next.z)>12.49?stepOver(old,next,u,h,lift):lift,swing:arc};
 }
 // Sample the planned heading slightly ahead, including stationary pivots.
 const ahead=t+.52,k=segment(keys,ahead,'t'),lo=keys[k],hi=keys[k+1];
 const sec=clamp(ahead-lo.t,0,hi.t-lo.t);
 const portion=clamp(sec*(lo.v+.5*sec*(hi.v-lo.v)/(hi.t-lo.t))/(hi.q-lo.q),0,1);
 const lookYaw=lerp(lo.yaw,hi.yaw,portion);
 return {x,z,yaw,lookYaw,pace,angular,fishStep,
  vx:v*(b.x-a.x)/dq,vz:v*(b.z-a.z)/dq,acceleration:acc*Math.hypot(b.x-a.x,b.z-a.z)/dq,phase:progress*Math.PI,
  effort:clamp(v/.65,0,1),feet:[foot(1),foot(-1)]};
}
