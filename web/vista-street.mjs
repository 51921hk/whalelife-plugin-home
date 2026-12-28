/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
// Everything below lives outside the player survey. Each facade uses a local
// frame with +v facing home. Its right-hand corner owns the entire quarter turn.
import {precinct} from './street-map.mjs';
export function streets(kit,sides){
 const {box,quad,rod,crown,tree,light,shade}=kit;
 const asphalt=-.22,walk=-.122,stone=0xb7ae9f,paving=0xb9b1a3,road=0x686b70;
 const iron=0x414843,brass=0xa68357,paint=0xe8e2cb,{inner,outer,verge,stripe}=precinct;
 const half=Math.PI/2;
 let seed=8937691;
 const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 // Coarse geometry carries the falloff from the lamps. Texture seams, grout
 // and rain on the camber are all evaluated by the shared landscape shader.
 function surface(at,a,b,c,d,y,tint,mat=0,shade=1){
  quad(at(a,y,c),at(b,y,c),at(b,y,d),at(a,y,d),tint,mat,0,shade);
 }
 const cornerSteps=20;
 function pave(at,start,end,arc,cross){
  const runs=arc?cornerSteps:Math.ceil((end-start)/.72);
  const u=k=>start+(end-start)*k/runs;
  for(let i=0;i<runs;i++){
   const a=u(i),b=u(i+1);
   for(const [l,r,y,col,mat] of [[.0,inner-.21,walk,paving,7],[inner-.21,inner,walk,stone,2],
    [inner,inner+.26,asphalt,0x565960,6],[inner+.26,outer-.26,asphalt,road,6],[outer-.26,outer,asphalt,0x565960,6],
    [outer,outer+.21,walk,stone,2],[outer+.21,verge,walk,paving,7]]){
    const n=Math.ceil((r-l)/.69);
    for(let j=0;j<n;j++){
     const d=l+(r-l)*j/n,e=l+(r-l)*(j+1)/n;
     surface(at,a,b,d,e,y,col,mat);
    }
   }
   for(const d of [inner,outer])quad(at(a,asphalt,d),at(b,asphalt,d),at(b,walk,d),at(a,walk,d),0x8f897f,2);
   for(const d of [inner+.32,outer-.32])surface(at,a,b,d-.031,d+.031,asphalt+.004,0xcac7b9);
   if(arc||i%6<3&&Math.abs((a+b)/2-cross)>1.28)surface(at,a,b,7.367,7.433,asphalt+.005,arc?0xd9c8a2:paint);
  }
  // Individual rounded-over curb stones. The strip underneath closes up
  // the joints even at the inside of the bend.
  for(const d of [inner-.099,outer+.099]){
   const n=Math.ceil((end-start)*(arc?d:1)/.81);
   for(let i=0;i<n;i++){
    const x=start+(end-start)*i/n,w=(end-start)/n;
    const a=x+.009*w,b=x+.991*w,tone=i%5===2?0xafa997:0xcdc6b4;
    const r=d-.10,s=d+.10;
    surface(at,a,b,r+.014,s-.014,walk+.017,tone,2);
    for(const [p,q] of [[r,r+.014],[s,s-.014]]){
     quad(at(a,walk,p),at(b,walk,p),at(b,walk+.017,q),at(a,walk+.017,q),tone,2,0,.87);
    }
   }
  }
 }
 function crossing(at,x){
  for(let j=0;j<11;j++){
   const d=4.35+j*.58;
   surface(at,x-stripe,x+stripe,d,d+.32,asphalt+.006,paint,0,.92);
  }
  for(const d of [3.18,11.32]){
   surface(at,x-1.22,x+1.22,d,d+.30,walk+.003,0xcdab6f,7);
   for(let n=0;n<16;n++)surface(at,x-1.15+.15*n,x-1.10+.15*n,d+.045,d+.248,walk+.005,0xebce8e);
  }
 }
 function grate(at,x,d){
  surface(at,x-.32,x+.32,d-.108,d+.108,asphalt+.004,0x3e4244);
  for(let k=-4;k<=4;k++)surface(at,x+k*.068-.013,x+k*.068+.013,d-.10,d+.10,asphalt+.007,0x81817a);
 }
 function lantern(f,x,near){
  const v=near?-3.38:-11.45,dir=near?-1:1;
  const p=(h,a=0)=>f(x,h,v+dir*a);
  function turn(y,t,r,color=iron,r2=r,glow=0,a=0){
   rod(p(y,a),p(t,a),r,color,glow?10:0,glow,10,r2);
  }
  box(f,x,walk,v,.40,.065,.40,0x928c80,2);
  shade(p(walk),.55,.55,.84);
  turn(walk+.065,.048,.167,iron,.154);
  turn(.048,.088,.16,brass,.128);
  turn(.088,.52,.122,iron,.087);turn(.52,.57,.095,brass,.092);
  turn(.57,3.02,.077,iron,.05);
  turn(2.78,2.85,.081);turn(2.85,2.88,.077,brass);
  // Curved gooseneck and a finer diagonal stay with a bronze tie collar.
  let prev=p(3.02);
  for(let j=1;j<=11;j++){
   const a=j*Math.PI/11,q=p(3.02+.525*Math.sin(a),.605*(1-Math.cos(a)));
   rod(prev,q,.041,iron,0,0,6);prev=q;
  }
  rod(p(2.84),p(3.46,.895),.019,iron);
  const a=1.21;
  turn(2.95,3.035,.076,brass,.063,0,a);
  turn(2.821,2.96,.319,iron,.102,0,a);
  turn(2.79,2.823,.329,brass,.331,0,a);
  turn(2.775,2.79,.27,0xffd79b,.27,.95,a);
  turn(2.63,2.782,.124,0xffe0ad,.218,1,a);
  turn(2.602,2.634,.123,0x786955,.136,0,a);
  turn(2.56,2.606,.044,brass,.082,0,a);
  light(p(2.686,a),3.85);
 }
 function rail(f,x,w,v){
  for(const off of [-w/2,0,w/2]){
   shade(f(x+off,walk,v),.23,.23);
   box(f,x+off,walk,v,.167,.074,.164,0x787c71);
   box(f,x+off,walk+.074,v,.077,.60,.073,iron);
   box(f,x+off,.457,v,.084,.054,.086,0xe5b473,10,.13);
  }
  for(const y of [.18,.5])rod(f(x-w*.5-.06,y,v),f(x+w*.5+.06,y,v),.035,0x5b685f,0,0,6);
 }
 function bollard(f,x){
  const p=y=>f(x,y,-3.39);
  shade(p(walk),.24,.24);
  rod(p(walk),p(.009),.094,0x796d58);
  rod(p(.009),p(.582),.062,0x644d45);
  for(const y of [.41,.5])rod(p(y),p(y+.045),.065,0xffd394,10,.18);
  rod(p(.582),p(.623),.065,brass,0,0,8,.035);
 }
 function planter(f,x,w,v){
  for(let i=0;i<5;i++)shade(f(x+(i-2)*w*.21,walk,v),.62,.62,.78);
  box(f,x,walk,v,w,.172,.65,0xaf9270,5);
  box(f,x,.044,v,w+.038,.064,.691,0xcdbb99,2);
  box(f,x,.102,v,w-.113,.014,.53,0x5b5040);
  const count=Math.ceil(w/.41);
  for(let i=0;i<count;i++){
   const u=x+w*((i+.5)/count-.5),h=.155+.17*rand(),z=v+rand()*.125-.061;
   crown(f(u,.131+h*.42,z),.305,h,.288,[0x566b52,0x798867,0x677953][i%3],true);
   if(i%3===1)crown(f(u+.105,.133+h*.9,z+.09),.156,h*.67,.19,0x8a996c);
  }
 }
 function noticeBoard(f,x){
  const z=-14.22;
  for(const k of [-1,1]){
   box(f,x+k*.81,walk,z,.096,1.854,.102,0x634935,1);
   box(f,x+k*.81,walk,z,.17,.204,.19,iron);
  }
  box(f,x,.53,z,1.59,1.028,.15,0x644b3a,1);
  box(f,x,.594,z+.081,1.44,.884,.034,0x416357);
  for(let i=0;i<4;i++){
   const u=x-.503+.334*i,y=.81+.063*(i%3);
   box(f,u,y,z+.108,.274,.39,.01,[0xffdbbc,0xf5ecdb,0xb5d3df,0xffcd95][i],10,.17);
   for(let j=0;j<4;j++)box(f,u,y+.25-j*.048,z+.116,.197,j?.011:.026,.007,iron);
  }
  box(f,x,1.49,z+.13,1.553,.042,.061,0xffd499,10,.94);
  box(f,x,1.52,z,1.95,.119,.465,0x695244,1);
  for(const k of [-1,1])quad(f(x-1,1.61,z+k*.336),f(x+1,1.61,z+k*.336),f(x+1,1.81,z),f(x-1,1.81,z),0x86503c,4);
  light(f(x,1.3,z+.215),1.29);
 }
 function machine(f,x){
  // The animated cabinet has its own opaque batch and instanced display.
  // Keep its plinth, pavement occlusion and warm light on the street plate.
  const v=-14.07;
  shade(f(x,walk,v),1.19,1.19,.79);
  box(f,x,walk,v,1.25,.07,.921,0x969387,2);
  light(f(x,1.18,v+.49),1.45);
 }
 const poles=[];
 function cable(a,b,sag){
  let prev=a;
  for(let j=1;j<=24;j++){
   const t=j/24;
   const p=[a[0]+(b[0]-a[0])*t,5.641-sag*t*(1-t),a[2]+(b[2]-a[2])*t];
   rod(prev,p,.011,0x3c3940,0,0,4);prev=p;
  }
 }
 function powerLine(f,a,b){
  const v=-13.90;
  for(const x of [a,b]){
   const p=y=>f(x,y,v);
   shade(p(walk),.48,.48);
   rod(p(walk),p(5.94),.111,0x877969,1,0,8,.076);
   rod(p(walk),p(.756),.131,0x676b65,2,0,8,.125);
   for(const y of [.44,.65,4.96,5.36])rod(p(y),p(y+.048),.135,iron);
   box(f,x,5.40,v,.088,.088,1.29,iron);
   for(const j of [-1,1]){
    const z=v+j*.545;
    rod(f(x,4.99,v),f(x,5.44,z),.021,iron);
    rod(f(x,5.482,z),f(x,5.659,z),.042,0xa6b3a2);
    for(const y of [5.55,5.61])rod(f(x,y,z),f(x,y+.028,z),.071,0xd0caba);
   }
   box(f,x,3.92,v+.152,.254,.443,.21,0x737871);
   box(f,x,4.31,v+.16,.28,.051,.24,0x444944);
  }
  poles.push([a,b].map(u=>[-1,1].map(i=>f(u,5.641,v+i*.545))));
 }
 for(const {f,length,side} of sides){
  const end=length/2,wide=length>21,front=side==='south';
  const strip=(x,y,d)=>f(x,y,-d);
  const cross=front?-2.28:wide?-6.92:end-1.79;
  pave(strip,-end,end,false,cross);
  quad(f(-end,asphalt,-verge),f(end,asphalt,-verge),f(end,walk,-verge),f(-end,walk,-verge),stone,2);
  const bend=(t,y,d)=>f(end+d*Math.sin(t),y,-d*Math.cos(t));
  pave(bend,0,half,true);
  // Fill the outer corner behind the curved sidewalk with a tree verge.
  const border=t=>verge/Math.max(Math.sin(t),Math.cos(t));
  for(let i=0;i<cornerSteps;i++){
   const a=i*half/cornerSteps,b=(i+1)*half/cornerSteps;
   quad(bend(a,walk,verge),bend(a,walk,border(a)),bend(b,walk,border(b)),bend(b,walk,verge),0x889272,11);
   quad(bend(a,asphalt,border(a)),bend(b,asphalt,border(b)),bend(b,walk,border(b)),bend(a,walk,border(a)),stone,2);
  }
  // Low guard rails delimit the curved flower verge at the end of each
  // block. The straight outer edge is bounded by the neighbours' walls.
  for(let i=0;i<=10;i++){
   const a=i*half/10;
   rod(bend(a,walk,verge),bend(a,.49,verge),.04,iron,0,0,5);
   rod(bend(a,.41,verge),bend(a,.48,verge),.045,0xf6cb82,10,.15,5);
   if(i)for(const y of [.12,.38])rod(bend(a-half/10,y,verge),bend(a,y,verge),.027,iron,0,0,5);
  }
  tree(f,end+11.75,-11.78,2.92);
  // Staggered villas leave sight lines between houses. Close their rear
  // gardens with a low brick wall and stone coping, including the corner.
  const rear=25.42;
  for(const [panel,span,n] of [[(t,y,d)=>strip(2*end*t-end,y,d),1,Math.ceil(length/4)],[bend,half,12]]){
   for(let i=0;i<n;i++){
    const a=span*i/n,b=span*(i+1)/n;
    quad(panel(a,asphalt,rear),panel(b,asphalt,rear),panel(b,1.82,rear),panel(a,1.82,rear),0x937c67,5);
    quad(panel(a,1.82,rear),panel(b,1.82,rear),panel(b,1.93,rear),panel(a,1.93,rear),stone,2);
   }
  }
  planter(f,-end+1.95,2.65,-2.77);
  // Leave the two short-street zebra landings and the sliding garden
  // gate clear, including space for a pedestrian to pass the open leaf.
  planter(f,end-(wide?2.10:5.14),2.72,-11.86);
  planter(f,front?-5.62:wide?-4.08:-1.64,2.33,-2.94);
  crossing(strip,cross);
  for(const d of [3.935,10.866])for(const j of [-1,1])grate(strip,j*(end-1.04),d);
  rail(f,wide?.46:-5.96,2.74,-3.536);
  for(const x of [cross-1.48,cross+1.48])bollard(f,x);
  if(wide){
   lantern(f,-8.85,true);
   lantern(f,side==='north'?2.23:3.54,false);
   lantern(f,11.75,true);
   if(front)machine(f,-.15);
   else noticeBoard(f,4.57);
  }else{
   lantern(f,-5.56,false);
   lantern(f,3.42,true);
  }
  powerLine(f,-end+.94,end-.42);
 }
 // Wire the terminal insulators to those of the closest adjoining pole,
 // independent of the order in which the four facades were generated.
 for(const [a,b] of poles){
  const dist=p=>Math.hypot(p[0][0]-b[0][0],p[0][2]-b[0][2]);
  const next=poles.map(pair=>pair[0]).filter(p=>p!==a).sort((u,v)=>dist(u)-dist(v))[0];
  for(const j of [0,1]){
   cable(a[j],b[j],2.29+j*.25);
   if(next)cable(b[j],next[j],1.38+j*.23);
  }
 }
}
