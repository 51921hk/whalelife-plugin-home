/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {width,depth,ceiling,wallsWith,defaultWindows} from './house.mjs';
import {villaRoof} from './villa-roof.mjs';

// All offsets measured from the finished outside face. Only the glass,
// door leaf and the interior reveals belong to the editable room geometry.
const plaster=0xefd9b6,stone=0xc3aa88,sand=0xead5b2,iron=0x3e3933,brass=0xc89759;
const oak=0x985b38,walnut=0x643d2e,deep=0x412f2a,sage=0x60776b;
const entry=12.18;
function trim(kit,f,h,left,right){
 const {box,rod}=kit,{a,b,sill,top}=h,w=b-a,u=(a+b)/2,H=top-sill;
 const room=Math.min(.097,(ceiling-top)*.94),span=Math.min(.106,left*.47,right*.47);
 const shoe=Math.min(.106,sill+.035);
 const ledge=(y,y1,gap,t,d,c,m)=>box(f,u,y,gap,w+t*2,y1,d,c,m);
 // A stepped architrave, dark glazing stop, two returns and a pitched
 // limestone drip course. Narrow clearances are shared by adjacent windows.
 for(const s of [-1,1]){
  const x=s<0?a:b;
  const stile=(offset,size,v,z,c,m)=>box(f,x+s*span*offset,sill,v,span*size,H,z,c,m);
  stile(.50,1,.021,.034,stone,2);
  stile(.35,.71,.051,.06,oak,1);
  stile(.12,.32,.077,.029,walnut,1);
  stile(.71,.126,.063,.023,sand,1);
  stile(.97,.06,.024,.025,0xab8660,2);
  box(f,x-s*.011,sill,-.018,.022,H,.106,deep,1);
 }
 ledge(top,room*.71,.038,span,.093,walnut,1);
 ledge(top+room*.55,room*.21,.049,span*1.01,.104,oak,1);
 ledge(top+room*.76,room*.24,.060,span*1.026,.128,sand,2);
 ledge(sill-shoe,shoe*.6,.048,span*.91,.089,stone,2);
 ledge(sill-shoe*.7,shoe*.49,.071,span,.14,sand,2);
 ledge(sill-shoe*.21,shoe*.21,.084,span*1.036,.167,0xe6cdae,2);
 // Put the divided lights above the usual eye line so the view stays open.
 if(w>=1.45&&H>1.13){
  const y=top-.265;
  box(f,u,y,-.027,w,.032,.043,oak,1);
  box(f,u,sill,-.023,.043,H,.047,walnut,1);
  for(const s of [-1,1])box(f,u+s*w/4,y+.032,-.029,.019,top-y-.032,.031,oak,1);
 }
 // A corner window can have only one shutter folded open.
 if(w<1.32||H<1||sill<.25)return;
 const W=Math.min(.465,w*.18);
 for(const s of [-1,1]){
  if((s<0?left:right)<1.22)continue;
  const x=u+s*(w/2+.11+W/2);
  const board=(du,y,v,b,h,d,c,m=1)=>box(f,x+du,sill+y,v,b,h,d,c,m);
  board(0,.012,.039,W,H-.024,.039,0x374840);
  for(const k of [-1,1])board(k*(W-.049)/2,.004,.062,.049,H-.008,.052,sage);
  for(const y of [.01,H*.43,H-.081])board(0,y,.065,W-.055,.07,.053,0x708777);
  for(const [start,stop] of [[.083,H*.43],[H*.43+.072,H-.081]]){
   const n=Math.floor((stop-start)/.061);
   for(let i=0;i<n;i++){
    const y=sill+start+(stop-start)*i/n;
    const l=x-W/2+.025,r=x+W/2-.025;
    kit.quad(f(l,y,.087),f(r,y,.087),f(r,y+.054,.062),f(l,y+.054,.062),i%3?0x758977:0x809381,12);
   }
  }
  for(const y of [.082,H-.103]){
   board(-s*.035,y,.096,W*.72,.022,.013,iron,0);
   rod(f(x-s*W*.49,sill+y-.036,.1),f(x-s*W*.49,sill+y+.055,.1),.016,iron);
   for(const k of [-1,1])rod(f(x+k*.072,sill+y+.011,.096),f(x+k*.072,sill+y+.011,.108),.007,brass);
  }
 }
}

function entrance(kit,f,h,left,right){
 const {quad,box,rod}=kit,u=entry,finish=0x57746a;
 // Standing seam copper hood, mitred hips, a coffered timber underside
 // and curved brackets. All supports above the route or against the jambs.
 const at=(x,y,z)=>f(u+x,y,z);
 const b=(x,y,z,w,h,d,c,m=0,e=0)=>box(f,u+x,y,z,w,h,d,c,m,e);
 const pipe=(a,B,r,c,m=0,n=6,R=r)=>rod(at(...a),at(...B),r,c,m,0,n,R);
 const hw=Math.min(1.29,.52+Math.min(left,right)*.84);
 const H=2.342,s=hw*.68;
 const ridge=x=>at(x,2.672,.007),lip=x=>at(x,H,1.016);
 quad(ridge(-s),ridge(s),lip(hw),lip(-hw),finish,21);
 for(const side of [-1,1]){
  const under=at(side*hw,H,.009);
  kit.tri(...[ridge(side*s),under,lip(side*hw)].map(p=>kit.vertex(p,0x415854,21)));
  pipe([side*s,2.67,.011],[side*hw,H,1.018],.022,0x42594e);
  b(side*(hw-.034),2.249,.52,.064,.093,1.02,walnut,1);
  b(side*hw,2.311,.52,.039,.044,1.047,finish);
 }
 for(let k=-4;k<=4;k++)pipe([s*k/4.65,2.675,.011],[s*k/4.65,H,1.015],.012,0x7c8e7d);
 b(0,2.294,.49,hw*2,.049,.98,oak,1);
 for(let j=0;j<10;j++)b(0,2.285,.05+j*.096,hw*2-.084,.013,.092,j%3?0xb58254:0xb8865b,1);
 b(0,2.239,.984,hw*2,.074,.077,walnut,1);
 b(0,2.297,1.036,hw*2+.05,.053,.049,finish);
 b(0,2.34,1.059,hw*2+.058,.014,.02,brass);
 for(const k of [-1,1]){
  const x=k*Math.min(hw-.055,.692);
  b(x,2.184,.44,.074,.101,.874,oak,1);
  b(x,2.19,.892,.063,.076,.069,walnut,1);
  const free=k<0?left:right;
  if(free>.36){
   b(x,1.745,.055,.099,.456,.081,oak,1);
   for(let i=0;i<7;i++){
    const a=i=>[x,1.796+.376*Math.sin(i*Math.PI/14),.094+.555*(1-Math.cos(i*Math.PI/14))];
    pipe(a(i),a(i+1),.031,walnut,1,8);
   }
   pipe([x,1.905,.106],[x,2.17,.51],.019,brass);
  }
  const post=k*.553;
  b(post,.002,.039,.068,2.172,.075,walnut,1);
  b(post+k*.026,.014,.082,.012,2.146,.013,oak,1);
  b(post,.0,.053,.085,.177,.1,stone,2);
  // If the user added a full-height window directly next to the entry,
  // hang this lamp beneath the hood instead of mounting it on glass.
  const hung=free<.73,l=k*(hung?hw-.134:.97),z=hung?.812:.204;
  if(hung)pipe([l,2.057,z],[l,2.27,z],.013,iron);
  else{
   b(l,1.538,.036,.145,.411,.054,iron);
   b(l,1.555,.068,.117,.373,.022,brass);
   b(l,1.567,.08,.101,.35,.015,walnut);
   pipe([l,1.595,.07],[l,1.605,z],.027,iron);
  }
  const ring=(y,r,c,v=.017)=>b(l,y,z,r,v,r,c);
  ring(1.593,.236,iron,.044);ring(1.636,.199,brass,.021);
  b(l,1.657,z,.17,.219,.17,0xffdda1,10,1);
  for(const a of [-1,1])for(const t of [-1,1])b(l+a*.092,1.65,z+t*.092,.014,.235,.014,iron);
  ring(1.845,.198,brass,.011);ring(1.88,.239,iron,.027);
  for(const a of [-1,1]){
   const edge=(x,y,r)=>at(l+x,y,z+a*r);
   quad(edge(-.134,1.905,.134),edge(.134,1.905,.134),edge(.043,1.99,.043),edge(-.043,1.99,.043),walnut);
   const flank=(r,y,v)=>at(l+a*r,y,z+v);
   quad(flank(.134,1.905,-.134),flank(.134,1.905,.134),flank(.043,1.99,.043),flank(.043,1.99,-.043),iron);
  }
  ring(1.987,.095,brass,.022);pipe([l,2.007,z],[l,2.064,z],.031,iron,0,8,.012);
 }
 b(0,2.133,.038,1.177,.058,.073,walnut,1);
 b(0,2.191,.051,1.20,.037,.099,sand,2);
 // A little cast brass house number and envelope slot. Number 12 refers
 // to the centreline of the entrance on the plan, never to user data.
 if(right>1.15){
  const x=1.345;
  b(x,1.274,.047,.348,.223,.059,brass);
  b(x,1.289,.079,.319,.193,.016,0x344b47);
  for(const k of [-1,1])pipe([x+k*.134,1.387,.089],[x+k*.134,1.387,.101],.009,brass);
  for(const line of [[[-.087,.034],[-.05,.063],[-.05,-.058]],[[-.086,-.058],[-.02,-.058]],[[.004,.033],[.014,.054],[.04,.065],[.068,.06],[.083,.039],[.078,.012],[.005,-.058],[.083,-.058],[.083,-.036]]]){
   for(let i=1;i<line.length;i++){
    const pos=([a,y])=>[x+a,y+1.386,.098];pipe(pos(line[i-1]),pos(line[i]),.008,0xf3cc86);
   }
  }
  b(x,.795,.09,.386,.336,.151,0x405952);
  b(x,.825,.177,.346,.261,.035,finish);
  b(x,.992,.197,.282,.034,.01,0x241f1a);
  b(x,1.026,.204,.288,.009,.036,brass);
  b(x,1.131,.106,.417,.035,.208,0x35453e);
  pipe([x,.889,.192],[x,.889,.211],.021,brass);
 }
}

// A shallow espalier on the long south return. Real slats cast a narrow
// painted shade. The climbing stems and little ivory blossoms sit in relief.
function espalier({box,quad,rod},f,x){
 const p=(u,y,v=.098)=>f(x+u,y,v);
 const plank=(u,y,v,w,h,d,c)=>box(f,x+u,y,v,w,h,d,c,1);
 for(let j=-6;j<=6;j++)plank(j*.192,.472,.048,.027,1.585,.029,0x866447);
 for(let j=0;j<7;j++)plank(0,.525+.244*j,.071,2.398,.03,.027,0xa77f5d);
 for(const s of [-1,1])plank(s*1.23,.426,.054,.067,1.717,.083,oak);
 plank(0,2.1,.068,2.64,.056,.128,walnut);
 let seed=1656;
 const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 for(let j=0;j<8;j++){
  let last;
  const height=1.05+rnd()*.72;
  for(let i=0;i<21;i++){
   const u=(j-3.5)*.294+.077*Math.sin(i*.64+j*3),y=.412+height*i/20,v=.112+rnd()*.026;
   const a=p(u,y,v);
   if(last)rod(last,a,.007,0x615035,1,0,4);
   last=a;
   for(let k=0;k<3;k++){
    const t=rnd()*4.65-.72,r=.075+.091*rnd(),x=Math.cos(t)*r,h=Math.sin(t)*r;
    const flat=(b,c)=>p(u+b*x-c*h,y+b*h+c*x,v+.054*b);
    const tip=flat(1,0),fold=flat(.54,0);fold[2]+=.026;
    const leafy=[0x73865b,0x5c7149,0x839559,0x667a48][~~(rnd()*4)];
    quad(a,flat(.45,.31),tip,fold,leafy,8);
    quad(a,flat(.46,-.28),tip,fold,leafy,8,0,.78);
   }
   if(i>6&&rnd()<.21){
    for(let k=0;k<5;k++){
     const t=k*1.257,X=.05*Math.cos(t),Y=.05*Math.sin(t);
     const b=(l,w)=>p(u+l*X-w*Y,y+l*Y+w*X,.18+.027*l);
     quad(b(0,0),b(.64,.36),b(1,0),b(.64,-.36),0xffe3b9,8);
    }
   }
  }
 }
 plank(0,.174,.089,2.451,.245,.158,0x936c51);
 plank(0,.399,.109,2.48,.039,.18,0xc49872);
}

export function villa(kit,windows=defaultWindows()){
 const {box,quad}=kit;
 for(const wall of wallsWith(windows)){
  if(!wall.outer)continue;
  const horizontal=wall.axis==='x',sign=wall.at<0?-1:1;
  const at=wall.at+sign*wall.t/2;
  const f=horizontal?(u,y,v)=>[u,y,at+sign*v]:(u,y,v)=>[at+sign*v,y,u];
  const lo=-.18,hi=(horizontal?width:depth)+.18;
  const band=(a,b,y,Y,v,c,m)=>{if(b>a&&Y>y)quad(f(a,y,v),f(b,y,v),f(b,Y,v),f(a,Y,v),c,m)};
  const panel=(a,b,y,Y)=>{
   if(b<=a||Y<=y)return;
   band(a,b,y,Math.min(.347,Y),.017,0x987d66,20);
   band(a,b,Math.max(.347,y),Y,.008,plaster,18);
   for(const [start,stop,offset,c] of [[.32,.354,.025,walnut],[.354,.405,.036,sand],[.405,.418,.028,stone],[2.532,2.558,.022,stone],[2.558,2.613,.027,sand],[2.613,2.7,.031,walnut]]){
    const z=Math.max(y,start),h=Math.min(stop,Y)-z;
    if(h>.0001)box(f,(a+b)/2,z,offset*.5,b-a,h,offset,c,start>2.60?1:2);
   }
  };
  let cursor=lo;
  for(const [i,h] of wall.holes.entries()){
   const left=h.a-cursor,right=(wall.holes[i+1]?.a??hi)-h.b;
   panel(cursor,h.a,-.212,ceiling);
   if(h.kind==='window'){
    panel(h.a,h.b,-.212,h.sill);trim(kit,f,h,left,right);
   }else entrance(kit,f,h,left,right);
   panel(h.a,h.b,h.top,ceiling);
   cursor=h.b;
  }
  panel(cursor,hi,-.212,ceiling);
  for(const [x,s] of [[lo,1],[hi,-1]]){
   for(let j=0;j<10;j++){
    const w=j%2?.229:.19;
    box(f,x+s*(w/2-.017),-.19+j*.282,.019,w,.274,.027,j%2?0xc5ab8e:0xdac09c,2);
   }
  }
  if(wall.outer==='south'&&wall.holes.every(h=>h.b<5.43||h.a>9.82))espalier(kit,f,7.64);
 }
 villaRoof(kit);
}

// Localised colour bounce on the exterior only. The porch lanterns and
// the return of the eaves have no influence on any adjoining indoor zone.
export const facadePaint=`
 if(kind<30. && p.y<2.714){
  vec3 across=vec3(abs(p.x-12.18)-.97,(p.y-1.77)*.81,p.z-12.718);
  float r=dot(across,across);
  float amber=.66*exp(-3.47*r)+.37*exp(-.44*r);
  float south=step(12.53,p.z);
  float seam=abs(p.y-.387);
  float trimShade=.14*exp(-19.*seam);
  float overhang=1.-.38*smoothstep(2.08,2.72,p.y);
  float sideWash=.5+.5*sin(1.1*p.x+.85*p.z);
  float canopy=1.-south*.33*(1.-smoothstep(.91,1.65,abs(p.x-12.18)))*smoothstep(1.4,2.43,p.y);
  if(kind==18.||kind==20.){
   float sandy=texture2D(grain,plane*.135).a;
   float trowel=.055*(sandy-.5)+.035*s+.046*f+.058*g;
   if(kind==18.){
    float frameAO=1.-.27*south*(1.-smoothstep(1.12,1.44,abs(p.x-7.64)))*smoothstep(.2,.56,p.y)*(1.-smoothstep(2.,2.2,p.y));
    lit*=frameAO*(1.+trowel)/albedo;
   }else{
    vec3 rock=masonry(plane/vec2(.385,.156),min(.15,2.*aa),.5);
    lit*=max(.35,rock.x+.16*rock.y+trowel*1.7);
   }
   lit*=(1.-trimShade)*(.81+.19*smoothstep(-.19,.51,p.y));
   lit+=base*vec3(.053,.061,.078)*lanterns;
  }
  if(kind==18.){
   lit*=1.-.16*south*(1.-smoothstep(1.22,1.64,abs(p.x-12.18)))*smoothstep(1.55,1.98,p.y);
  }
  if(kind==21.)lit=mix(lit,vec3(.65,.747,.84),snowCap*.89);
  if(emit<.1){
   lit*=canopy*overhang;
   lit+=vec3(1.,.565,.216)*(base*.79+.22)*lanterns*(amber+.105*sideWash+.065*ground);
  }
 }
`;
