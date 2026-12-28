/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
// Shared by the headless outing clock, the resident gait and the eye-level
// camera. Coordinates match the four local frames of vista-street.mjs.
// u increases clockwise. d is outward distance from the garden fence.
// Shared survey: the lawn stops 37 cm short of the fence, both pavements
// extend 3.8 m, and all four zebra landings have 2.56 m of clear width.
export const precinct=Object.freeze({cx:9.90,cz:7.70,halfWidth:16.07,halfDepth:10.47,inner:3.80,outer:11,verge:14.80,stripe:1.28});
const {cx,cz,halfWidth,halfDepth,inner,outer,verge,stripe}=precinct;
const gateX=12.18,gateZ=cz+halfDepth;
// The street map begins at the fence, but the sliding leaves sit 33 cm
// farther out. Restoration, anti-pinch and hit testing share this plane.
export const southGate=Object.freeze({x:gateX,z:18.50,inside:17.74,outside:18.88,fence:gateZ,apron:17.20,halfWidth:1.04});
const lot=[
 {label:'南街',x:cx,z:gateZ,ux:-1,uz:0,end:halfWidth,cross:-2.28},
 {label:'西街',x:cx-halfWidth,z:cz,ux:0,uz:-1,end:halfDepth,cross:halfDepth-1.79},
 {label:'北街',x:cx,z:-2.77,ux:1,uz:0,end:halfWidth,cross:-6.92},
 {label:'东街',x:cx+halfWidth,z:cz,ux:0,uz:1,end:halfDepth,cross:halfDepth-1.79}
];
function point(f,u,d){
 return {x:f.x+u*f.ux+d*f.uz,z:f.z+u*f.uz-d*f.ux};
}
function side(p){
 return Math.abs(p.z-cz)-halfDepth>Math.abs(p.x-cx)-halfWidth?
  lot[p.z>cz?0:2]:lot[p.x<cx?1:3];
}
function offset(p){
 // Signed distance. A circular quadrant, not a square diagonal, at corners.
 const dx=Math.abs(p.x-cx)-halfWidth,dz=Math.abs(p.z-cz)-halfDepth;
 return dx>0&&dz>0?Math.hypot(dx,dz):Math.max(dx,dz);
}
function crossing(p,f){
 return Math.abs((p.x-f.x)*f.ux+(p.z-f.z)*f.uz-f.cross);
}
// State capture accepts the complete surveyed block, including the outer
// sidewalks. This is a bounds check, not a collision or movement grant.
export function withinMap(p){
 return !!p&&Number.isFinite(p.x)&&Number.isFinite(p.z)&&offset(p)<=verge;
}
export function streetArea(p){
 return !!p&&((p.z>=southGate.apron&&Math.abs(p.x-gateX)<=.65)||Math.abs(p.x-cx)>=halfWidth||Math.abs(p.z-cz)>=halfDepth);
}
export function streetName(p){
 if(!streetArea(p))return '';
 const d=offset(p);
 if(d<-.00001||d>verge)return '';
 const f=side(p);
 return f.label+(d>inner&&d<outer&&crossing(p,f)<=stripe?'斑马线':'人行道');
}
export function streetFloor(p){
 const d=offset(p);
 if(d<0){
  if(p.z>=gateZ-.49&&Math.abs(p.x-gateX)<.71)return -.183+.062*Math.max(0,1+d/.20);
  return p.z>=17.175&&p.z<=17.512&&Math.abs(p.x-12.13)<.51?-.185:-.20;
 }
 if(d>inner&&d<outer)return -.22;
 return (d>=inner-.201&&d<=inner||d>=outer&&d<=outer+.201)?-.105:-.122;
}

// Static street furniture. Bin once; exact disc-to-rectangle distances
// remain cheap even for the camera's 25 mm collision microsteps.
const bins=new Map(),tile=2,cap=1.2;
function bin(x,z){return Math.floor(x/tile)*128+Math.floor(z/tile)}
function fixture(f,u,d,w,h){
 const {x,z}=point(f,u,d),a=(f.ux?w:h)/2,b=(f.ux?h:w)/2;
 const box={x,z,a,b};
 for(let i=Math.floor((x-a-cap)/tile);i<=Math.floor((x+a+cap)/tile);i++)
  for(let j=Math.floor((z-b-cap)/tile);j<=Math.floor((z+b+cap)/tile);j++){
   const key=i*128+j;
   if(!bins.has(key))bins.set(key,[]);
   bins.get(key).push(box);
  }
}
for(const f of lot){
 const {end,cross}=f,wide=end>12;
 const box=(...args)=>fixture(f,...args);
 // The square stone cap protrudes farther from the corner diagonally.
 box(-end,0,.38,.38);
 box(-end+1.95,2.77,2.86,.77);
 box(end-(wide?2.10:5.14),11.86,2.94,.77);
 box(f===lot[0]?-5.62:wide?-4.08:-1.64,2.94,2.54,.77);
 box(wide?.46:-5.96,3.536,2.95,.17);
 for(const k of [-1,1])box(cross+k*1.48,3.39,.192,.192);
 for(const u of [-end+.94,end-.42])box(u,13.90,.286,.286);
 if(wide){
  for(const u of [-8.85,11.75])box(u,3.38,.40,.40);
  box(f===lot[2]?2.23:3.54,11.45,.40,.40);
  if(f===lot[0])box(-.15,14.07,1.25,.985);
  else box(4.57,14.22,2,.68);
 }else{
  box(-5.56,11.45,.40,.40);
  box(3.42,3.38,.40,.40);
 }
}
// Reserve the full depth of the sliding leaves behind the gate posts.
// The moving section across the centre is interlocked by the gate controller.
for(const k of [-1,1])fixture(lot[0],-2.28+k*1.11,.33,.84,.24);

export function streetMargin(p){
 if(!streetArea(p)||!Number.isFinite(p.x+p.z))return -1;
 const d=offset(p),f=side(p),opening=Math.abs(p.x-gateX);
 let room=Math.min(cap,verge-.05-d);
 if(f===lot[0]&&opening<=.69){
  room=Math.min(room,Math.hypot(.69-opening,Math.max(0,Math.abs(d)-.22)));
 }else room=Math.min(room,d-.19);
 // Outside a marked crossing keep both feet on the sidewalk. Permit a
 // partial stride over the raised lip, but never a shortcut across asphalt.
 const lane=Math.max(0,stripe-crossing(p,f)),bank=Math.max(0,inner-d,d-outer);
 room=Math.min(room,Math.hypot(lane,bank));
 const obstacles=bins.get(bin(p.x,p.z));
 if(obstacles)for(const o of obstacles){
  const x=Math.abs(p.x-o.x)-o.a,z=Math.abs(p.z-o.z)-o.b;
  if(x>=room||z>=room)continue;
  room=Math.min(room,x<=0?Math.max(z,0):z<=0?x:Math.hypot(x,z));
 }
 return room;
}
export function streetHint(p){
 if(!streetArea(p))return '';
 const d=offset(p);
 if(d>verge-.75)return '前面是邻居的院墙，沿人行道转个弯吧。';
 if(d>inner-.65&&d<outer+.65&&crossing(p,side(p))>stripe-.29)return '过街请走白色斑马线。';
 return '';
}
export function streetFree(p,r=.28){return streetMargin(p)>=Math.max(.28,r)}
export function streetSafe(a,b,r=.28){
 if(!streetFree(a,r)||!streetFree(b,r))return false;
 const n=Math.ceil(Math.hypot(b.x-a.x,b.z-a.z)/.024);
 for(let i=1;i<n;i++){
  const u=i/n;
  if(!streetFree({x:a.x+(b.x-a.x)*u,z:a.z+(b.z-a.z)*u},r))return false;
 }
 return true;
}

// Enter once, tour the four garden-side sidewalks and return to the same
// junction. Never send an offscreen resident backwards through a planter.
const lane=1.55,bays=[],loop=[{x:gateX,z:17.26},{x:gateX,z:19.72}];
function straight(f,a,b){
 // Keep the first outing spur short and include small samples for a
 // smooth hand-off when resuming a walk after an interrupted session.
 const n=Math.ceil((b-a)/2);
 for(let i=1;i<=n;i++)loop.push(point(f,a+(b-a)*i/n,lane));
}
for(const f of lot){
 const {end}=f,rest=end>12?4.40:.92;
 straight(f,f===lot[0]?f.cross:-end,rest);
 bays.push({index:loop.length-1,...point(f,rest,2.65)});
 straight(f,rest,end);
 for(let i=1;i<=8;i++){
  const angle=i*Math.PI/16;
  loop.push(point(f,end+lane*Math.sin(angle),lane*Math.cos(angle)));
 }
}
straight(lot[0],-halfWidth,lot[0].cross);
loop[loop.length-1]=loop[1];loop.push(loop[0]);
export function streetLoop(direction=1){
 const path=loop.map(({x,z})=>({x,z}));
 return direction<0?path.reverse():path;
}
// Off-line rest points leave both the through route and curb clear.
export function streetBays(direction=1){
 const result=bays.map(({index,x,z})=>({index:direction<0?loop.length-1-index:index,x,z}));
 return direction<0?result.reverse():result;
}
