/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {precinct,southGate,streetArea,streetName,streetFloor,streetMargin,streetSafe} from './street-map.mjs';
// All dimensions are in metres. The mesh, floor sampler and outdoor routes share the same survey.
const {cx,cz,halfWidth,halfDepth}=precinct;
export const yard={x:cx-halfWidth+.37,z:cz-halfDepth+.37,w:2*halfWidth-.74,d:2*halfDepth-.74,r:1.40,y:-.20};
export const beds=[[-4.19,-1.03,1.07,1.03,true],[24.05,-1.00,1.12,.95,false],
 [24.02,15.76,1.09,1.17,true],[-3.52,16.65,1.21,.66,false]];
export const porch=[
 [11.05,12.48,2.30,.92,-.012,.055],
 [11.05,13.40,2.30,.52,-.105,.052],
 [11.67,14.015,.96,.355,-.185,.085],
 [11.82,14.475,.88,.345,-.185,.092],
 [11.62,14.925,1.02,.337,-.185,.089],
 [11.76,15.375,.90,.345,-.185,.092],
 [11.67,15.825,.96,.355,-.185,.085],
 [11.70,16.275,1.02,.337,-.185,.089],
 [11.67,16.725,.96,.355,-.185,.085],
 [11.62,17.175,1.02,.337,-.185,.089]
];
export const deck=[[-4.45,6.8,4.27,5.74],[-4.45,12.54,10,2.66]];
export const posts=[[10.77,13.63,-.2],[13.63,13.63,-.2],[-4.18,14.85,-.09]];

export const bench={id:'garden-bench',name:'露台长凳',x:.24,z:13.24,y:-.09,w:1.62,d:.452,h:.44,yaw:0,c:1,s:0,seatY:.35};
const alongWall=(x,z)=>x<-.18||x>19.98||z<-.18;
export const outdoors=p=>!!p&&(p.z>12.07||alongWall(p.x,p.z)||streetArea(p));
export const gardenKind=k=>k==='garden'||k==='terrace';
const pt=(x,z)=>({x,z}),gap=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const portal=pt(12.18,11.90),inside=pt(12.18,10.94);
const clamp=t=>Math.max(0,Math.min(1,t));
const smooth=t=>clamp(t)**2*(3-2*clamp(t));
export function gardenTarget(kind,title,guest=false){
 const base={kind,label:title,room:'garden',yaw:0,pose:'idle'};
 if(kind==='terrace'){
  const side=guest?1:-1,x=bench.x+.458*side;
  return {...base,x,z:bench.z+.063,anchor:pt(x,14.15),place:'露台长凳',pose:'sit',support:bench,sharedSeat:side};
 }
 return {...base,x:guest?22.33:20.94,z:13.12,place:'庭院',yaw:guest?1.16:1.36};
}

// Point samples for IK and contact shadows. A board seam isn't a hole under a sole.
export function terrain(x,z){
 if(streetArea({x,z}))return streetFloor({x,z});
 if(z<12.5&&!alongWall(x,z))return 0;
 if(x>=-4.45&&x<=5.55&&z>=6.8&&z<=15.20&&(x<=-.18||z>=12.54))return -.09;
 if(z<12.5)return yard.y;
 if(x>=11.05&&x<=13.35&&z<=13.92)return z<=13.4?porch[0][4]:porch[1][4];
 if(z>=14&&x>11.5&&x<12.8)for(let i=2;i<porch.length;i++){
  const [u,v,w,d,h,r]=porch[i];
  if(Math.hypot(Math.max(0,Math.abs(x-u-w/2)-w/2+r),Math.max(0,Math.abs(z-v-d/2)-d/2+r))<=r)return h;
 }
 return yard.y;
}
export function pathFloor(indoors){
 return (x,z)=>z>=12.5||alongWall(x,z)?terrain(x,z):indoors(x,z);
}
// Blend the pelvis over a stride, keeping planted ankles on the actual flat treads.
export function groundPose(p,nav){
 const floor=nav.floorAt;
 p.floorAt=floor;p.nearby=nav.nearby(p.x,p.z);
 p.floor=floor(p.x,p.z);
 // Reservation paths already start at the offset foot contact.
 p.lane=p.yielding?null:nav.lane?.(p,nav.margin)??null;
 if(streetName(p)){p.room='street';p.lane=null}
 else if(p.z>12.36||alongWall(p.x,p.z)){
  p.room='garden';
  if(p.motion==='walk'){
   const x=p.x,z=p.z;
   if(x>=11.05&&x<=13.35&&z>12.36&&z<14.08){
    p.floor=-.012*smooth((z-12.37)/.26)-.093*smooth((z-13.24)/.32)-.095*smooth((z-13.76)/.32);
   }else if(x<6&&z<15.5&&z>6.6){
    p.floor=yard.y+.11*smooth((5.72-x)/.34)*smooth((15.37-z)/.34)*smooth((x+4.62)/.34)*smooth((z-6.63)/.34);
   }
  }
 }
 if(p.feet)for(const foot of p.feet){
  const local=floor(foot.x,foot.z);
  // Stay on the current floor when one foot only grazes the long
  // edge of a thick furnishing. A real crossing has height ahead.
  if(foot.z<12.36&&local>p.floor+.12){
   const dx=.21*Math.sin(p.yaw),dz=.21*Math.cos(p.yaw);
   foot.floor=Math.max(floor(p.x+dx,p.z+dz),floor(p.x-dx,p.z-dz))>=local?local:p.floor;
  }else foot.floor=local;
  // Each foot owns the support of its sole. Never lift both hips to
  // anticipate a rug that only the swinging toe is about to cross.
  if(p.motion==='walk'&&foot.z>11.12&&foot.z<12.50&&Math.abs(foot.x-12.18)<.82){
   const angle=foot.yaw??p.yaw,side=Math.sin(angle),ahead=Math.cos(angle);
   for(const d of [-.068,.137]){
    const contact=floor(foot.x+side*d,foot.z+ahead*d);
    if(contact>local+.020&&contact<=local+.12)foot.floor=Math.max(foot.floor,contact);
   }
  }
 }
}
// Keep a planted sole clear of the vertical edge of a riser. Offset only
// the step anchor, so the foot stays stationary over its entire stance.
export function tread(p){
 // The longest toe extends 16 cm beyond the ankle. Bias a landing
 // away from the low side only, leaving enough room on narrow treads.
 const shift=(v,r,sign,dir)=>{
  const side=v<r?-1:1;
  const reach=side===sign?.095+.075*Math.max(0,-side*dir):.085;
  return r+side*Math.max(Math.abs(v-r),reach);
 };
 if(p.x>=11.12&&p.x<=13.28)p.z=shift(shift(p.z,13.40,1,Math.cos(p.yaw)),13.92,1,Math.cos(p.yaw));
 if(p.z>12.64&&p.z<15.20)p.x=shift(p.x,5.55,1,Math.sin(p.yaw));
 return p;
}
// A foot crossing a riser first clears its top, then eases onto the next tread.
// Use a smooth arc on both ascent and descent, without lifting the planted foot.
export function stepOver(a,b,u,h,lift){
 const low=terrain(a.x,a.z),high=terrain(b.x,b.z);
 if(low===high&&Math.max(a.z,b.z)<13.2)return lift;
 const x=a.x+(b.x-a.x)*h,z=a.z+(b.z-a.z)*h;
 const diff=high-low;
 // The ankle must clear the edge before the toe passes it, in either direction.
 const blend=Math.abs(diff)>.04?(diff>0?smooth(u/.24):smooth((u-.76)/.24)):h;
 let y=low+diff*blend;
 const on=terrain(x,z);
 // A crossing toe has to clear the higher tread even before the ankle.
 const yaw=a.yaw+Math.atan2(Math.sin(b.yaw-a.yaw),Math.cos(b.yaw-a.yaw))*h;
 const dx=Math.sin(yaw),dz=Math.cos(yaw);
 y=Math.max(y,on,terrain(x+.156*dx,z+.156*dz),terrain(x-.077*dx,z-.077*dz));
 return Math.max(0,y-on)+lift;
}
const outlet=pt(12.18,14.16);
const west=[pt(11.98,14.39),pt(11.62,14.56),pt(11.11,14.64),pt(10.4,14.64),
 pt(8.9,14.26),pt(6.5,13.97),pt(5.16,13.97),pt(3.65,14.07),pt(1.62,14.17)];
const east=[pt(12.38,14.39),pt(12.74,14.56),pt(13.25,14.64),pt(13.96,14.64),
 pt(16.33,15.31),pt(18.69,15.53),pt(21.48,15.24),pt(22.92,14.76),pt(23.35,14.26),
 pt(23.42,13.92),pt(23.33,13.58),pt(23.02,13.28),pt(22.88,13.12)];
const stairs=[portal,pt(12.18,12.83),pt(12.18,13.26),pt(12.18,13.67),outlet];
const rectGap=(p,x,z,w,d)=>Math.hypot(Math.max(0,Math.abs(p.x-x)-w/2),Math.max(0,Math.abs(p.z-z)-d/2));
function eastward(goal){
 if(goal.kind==='terrace')return west;
 // Two overlooks: pass behind the near visitor, never through their stop.
 return goal.x>22?east:[...east.slice(0,-5),pt(21.90,14.15),pt(21.28,13.87),pt(20.98,13.61)];
}
function outbound(goal){
 if(goal.kind!=='garden'||!goal.dwell)return eastward(goal);
 // Follow the surveyed paths only. Visit the deck, the east bend and
 // optionally the southern lawn overlooks, then return to the reserved end.
 const count=2+((parseInt(goal.activityToken?.slice(0,4),16)||0)%3);
 const deckPath=[...west.slice(0,8),pt(2.44,14.55),pt(-.8,14.81),pt(-2.12,14.27),pt(-2.55,12.26),pt(-2.55,9.88)];
 const extra=count===2?[]:count===3?[pt(-1.4,11.65),pt(-1.51,14.67),pt(2.62,15.99),pt(9.18,15.57)]:
  [pt(-3.21,11.75),pt(-2.05,14.85),pt(3.18,16.45),pt(8.15,16.75),pt(9.95,15.50)];
 const via=extra.length&&[deckPath.at(-1),...extra,west[3]].every((p,i,a)=>!i||safe(a[i-1],p))?
  [...extra,west[3],west[2],west[1],west[0]]:deckPath.slice(0,-1).reverse();
 return [...deckPath,...via,outlet,...eastward(goal)];
}
function clearance(p){
 // Maintain the original portal into the house, but let walkers circle
 // the whole exterior. Keep the actual lawn edge and rounded corners.
 if(p.z<12.91&&p.z>11.45&&Math.abs(p.x-12.18)<.8)return Math.min(.52-Math.abs(p.x-12.18),p.z-11.48);
 const dx=Math.abs(p.x-cx)-yard.w*.5+yard.r,dz=Math.abs(p.z-cz)-yard.d*.5+yard.r;
 const border=yard.r-Math.hypot(Math.max(dx,0),Math.max(dz,0))-Math.min(0,Math.max(dx,dz));
 let gap=Math.min(border-.10,rectGap(p,9.9,6.18,20.16,12.72),rectGap(p,bench.x,bench.z,bench.w,bench.d));
 for(const [x,z,w,d] of beds)gap=Math.min(gap,(Math.hypot((p.x-x)/w,(p.z-z)/d)-1)*Math.min(w,d));
 for(const [x,z] of posts)gap=Math.min(gap,Math.hypot(p.x-x,p.z-z)-.145);
 return gap;
}
function safe(a,b,r=.28){
 const n=Math.ceil(gap(a,b)/.045)||1;
 for(let i=0;i<=n;i++){
  const p=pt(a.x+(b.x-a.x)*i/n,a.z+(b.z-a.z)*i/n);
  if(clearance(p)<r+.003)return false;
  // Access to the two risers is from the front only.
  if(p.z>11.45&&p.z<14.06&&p.x>10.76&&p.x<13.64&&Math.abs(p.x-12.18)>.21)return false;
 }
 return true;
}
// Rejoin a known lane after an interruption. Never project an exterior point
// onto the indoor grid or draw a diagonal segment through the facade.
function returnPath(start){
 const side=start.x<12.18?west:east;
 const spine=[...stairs,...side];
 if(start.x<0&&start.z<14.83)spine.push(pt(-.8,14.81),pt(-2.12,14.27),pt(-2.55,12.26),pt(-2.55,9.88));
 const path=[];
 if(start.x>14.42&&start.z<13.69)path.push(pt(start.x-.40,13.85),pt(start.x-.88,14.25));
 const a=path.at(-1)||start;
 let best=Infinity,at=-1;
 for(let i=0;i<spine.length;i++){
  const d=gap(a,spine[i]);
  if(d<best&&safe(a,spine[i])){best=d;at=i}
 }
 if(at<0)return null;
 return [start,...path,...spine.slice(0,at+1).reverse()];
}

export function gardenRoute(start,goal,indoor,person,stroll){
 const going=gardenKind(goal.kind),from=outdoors(start);
 if(!going&&!from)return stroll?stroll(start):indoor.route(start,goal,person);
 if(going&&!start)start=inside;
 const anchor=pt(inside.x,inside.z),gateway={...inside,room:'foyer',anchor};
 if(!indoor.safe(inside,portal))return null;
 if(from){
  // On the single-file steps the nearest survey point may be behind
  // the walker by a few millimetres. Never ask for two 180° pivots
  // there when resuming after yielding. Keep every tread ahead.
  if(Math.abs(start.x-portal.x)<.20&&start.z<=outlet.z){
   if(going)return [start,...stairs.filter(p=>p.z>start.z+.001),...outbound(goal),goal.anchor||goal];
   const tail=stroll?stroll(inside):indoor.route(inside,goal,person);
   return tail&&[start,...stairs.filter(p=>p.z<start.z-.001).reverse(),inside,...tail];
  }
  const back=returnPath(start);
  if(!back)return null;
  if(!going){
   const tail=stroll?stroll(inside):indoor.route(inside,goal,person);
   if(!tail)return null;
   return [...back,inside,...tail];
  }
  const path=outbound(goal);
  // Trim the common segment when changing plans outside.
  const forward=[...stairs,...path,goal.anchor||goal];
  while(back.length>1&&forward.length>1&&gap(back.at(-2),forward[1])<.001){back.pop();forward.shift()}
  return [...back,...forward.slice(1)];
 }
 const near=Math.abs(start.x-portal.x)<.20&&start.z>=inside.z&&indoor.safe(start,portal);
 const head=near?[start]:indoor.route(start,gateway,person);
 if(!head)return null;
 return [...head,...stairs,...outbound(goal),goal.anchor||goal];
}
// Leave the existing indoor occupancy grid intact. The few fixed outdoor
// obstacles are sampled only when planning a route, braking or yielding.
export function withGarden(nav){
 return {...nav,
  floorAt:pathFloor(nav.floorAt),
  margin(p){return streetArea(p)?streetMargin(p):outdoors(p)?clearance(p):nav.margin(p)},
  safe(a,b,r,ignore){
   if(streetArea(a)||streetArea(b)){
    if(streetArea(a)&&streetArea(b))return streetSafe(a,b,r);
    const [outer,inner]=streetArea(a)?[a,b]:[b,a];
    if(inner.z<12.54||outer.z<southGate.apron||Math.abs(outer.x-12.18)>.65)return false;
    const join={x:12.18,z:17.26};
    const k=(join.z-inner.z)/(outer.z-inner.z);
    if(k>=0&&k<=1)join.x=inner.x+(outer.x-inner.x)*k;
    else return outer.z<=17.5&&safe(inner,outer,r);
    return Math.abs(join.x-12.18)<.38&&safe(inner,join,r)&&streetSafe(join,outer,r);
   }
   if(!outdoors(a)&&!outdoors(b))return nav.safe(a,b,r,ignore);
   if((!outdoors(a)||!outdoors(b))&&Math.min(a.z,b.z)<portal.z-.001)return false;
   return safe(a,b,r);
  },
  speedAt(p,pad){
   if(streetArea(p))return .82;
   if(!outdoors(p))return nav.speedAt(p,pad);
   if(Math.abs(p.x-12.18)<.43&&p.z<14.2||Math.abs(p.x-5.55)<.36)return .44;
   return .72;
  },
  poses:g=>gardenKind(g.kind)?[g]:nav.poses(g)
 };
}
