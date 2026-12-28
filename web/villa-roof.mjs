/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {width,depth,ceiling} from './house.mjs';

// Compiled into the street paint shader. The bulk of the roof uses a
// continuous barrel profile; only the silhouette, laps at the verge and
// ridge caps need actual geometry. All colours here are display-referred.
export const roofPaint=`
 if(kind==30.){
  float crossSlope=axis.x>axis.z?p.z:p.x;
  vec2 tile=vec2(crossSlope/.201, p.y/.149);
  vec2 t=fract(tile);
  float clay=cell(floor(tile))-.5;
  float fine=1.-smoothstep(.05,.19,aa);
  float barrel=cos(6.283185*t.x);
  float lip=smoothstep(.72,.98,t.y);
  float lap=1.-smoothstep(.015,.175,t.y);
  float relief=barrel*.105+.061*sin(6.283185*t.x)-lip*.23+lap*.095;
  lit*=vec3(.994,.992,.982)+fine*(relief+clay*vec3(.29,.32,.313));
  lit+=vec3(.12,.17,.21)*wetRoad*glancing*(.6+.34*barrel+.27*s);
  vec2 d=max(vec2(0.),abs(p.xz-vec2(8.02,9.36))-vec2(.369,.304));
  lit*=.68+.32*smoothstep(.0,.46,length(d));
  float drift=smoothstep(.1,.86,n.y+g*.32+s*.23+barrel*.14+.21*(grit.a-.5));
  vec3 powder=mix(vec3(.49,.58,.72),vec3(.91,.945,.99),lightness);
  lit=mix(lit,powder*(.97+.47*relief*fine+.055*s),snow*drift*.95);
 }else if(kind==31.){
  float board=(axis.x>axis.z?p.z:p.x)*6.22;
  float knot=grit.w*6.+grit.y*1.83;
  float joint=1.-smoothstep(.0,.048+aa,abs(fract(board)-.5));
  float slat=.17*(cell(vec2(floor(board),1.))-.5);
  lit*=1.+slat+(.074*sin(30.*board+knot)-.46*joint)*(1.-smoothstep(.01,.09,aa));
  lit+=tint.rgb*vec3(.22,.12,.047)*lanterns;
 }else if(kind==32.){
  lit+=vec3(.122,.124,.132)*pow(edge,2.)+vec3(.075,.055,.038)*facing;
  lit+=vec3(.21,.255,.31)*snowCap;
 }else if(kind==33.){
  // The two projecting attic bays are shaded by the eaves. Warm spill
  // belongs to the transom and the two arched lights, not to the sky.
  float r=min(length(p.xy-vec2(12.18,3.44)),length(p.xy-vec2(3.08,3.57))*.77);
  lit+=vec3(.33,.171,.059)*lanterns*(1.-smoothstep(.14,1.42,r));
  lit*=.94+.085*grit.a;
  if(n.y<-.96)lit+=vec3(.20,.15,.095)*(1.-lightness);
 }
`;

const clay=30,lining=31,metal=32,plaster=33;
const tile=0xaf6248,cap=0xbd7556,walnut=0x704738,oak=0xb37d52,bronze=0x584e48;
const cream=0xe8cfaa,shade=0x463832,ash=0x908376;
const eave=ceiling+.245,soffit=ceiling+.002;

// All members stay in the eye-level village batch. No new lights, shadow
// passes, runtime texture uploads or links to the wall / furniture picker.
export function villaRoof(kit){
 const {frame,quad,box,rod,vertex,tri}=kit;
 const xyz=frame(0,0,1,0);
 const face=(a,b,c,color,surface,emit=0)=>tri(vertex(a,color,surface,emit),vertex(b,color,surface,emit),vertex(c,color,surface,emit));
 const corner=.87,x1=-corner,x2=width+corner,z1=-corner,z2=depth+corner;
 const rise=6.034,hip=3.49,mid=depth/2;
 const bays=[[3.08,3.174,2.218,14.006,gallery],[12.18,2.656,1.827,13.648,oculus]];
 const edges=[x1,...bays.flatMap(([x,w])=>[x-w,x+w]),x2];
 const returns=[[edges[0],edges[1]],[edges[2],edges[3]],[edges[4],edges[5]]];
 const ends=[[hip,rise,mid],[width-hip,rise,mid]];
 const high=(x,z)=>[x,eave,z];
 const capRun=(a,b,r=.099)=>{
  rod(a,b,r,cap,4,0,9);
  const count=Math.ceil(Math.hypot(...b.map((q,i)=>q-a[i]))/.412);
  const at=u=>b.map((q,i)=>a[i]+(q-a[i])*u/count);
  for(let j=0;j<count;j++)rod(at(j),at(j+.103),r+.011,0xd28c67,4,0,6);
 };
 // Hipped main volume. The ceiling already fitted on the room side has
 // its own light response, 16 mm below this opaque attic floor.
 quad([-.18,soffit,-.18],[width+.18,soffit,-.18],[width+.18,soffit,depth+.18],[-.18,soffit,depth+.18],0xf7e6cf,plaster);
 quad(high(x1,z1),high(x2,z1),ends[1],ends[0],tile,clay);
 // Cut back the southern courses behind each gable, otherwise they
 // intersect the lower sashes and show through below the attic windows.
 const cut=depth+.126,t=(z2-cut)/(z2-mid),inset=(hip-x1)*t;
 const back=x=>[x,eave+t*(rise-eave),cut];
 quad(back(x1+inset),back(x2-inset),ends[1],ends[0],tile,clay);
 for(const [l,r] of returns){
  quad(high(l,z2),high(r,z2),back(r===x2?r-inset:r+.57),back(l===x1?l+inset:l-.57),tile,clay);
 }
 for(const z of [z1,z2])for(const [i,x] of [x1,x2].entries())capRun(high(x,z),ends[i],.091);
 for(const [i,x] of [x1,x2].entries())face(high(x,z1),high(x,z2),ends[i],0xa95b47,clay);
 capRun(...ends,.127);

 // A folded copper trough and rolled lip, with the brackets sharing
 // the timber fascia. Local axis u runs along the rim; +v points out.
 function gutter(f,l,r,y,v=0){
  const w=r-l,c=(l+r)/2;
  box(f,c,y-.093,v+.061,w,.08,.115,bronze,metal);
  rod(f(l,y-.017,v+.124),f(r,y-.017,v+.124),.019,ash,metal);
  const n=Math.ceil(w/1.06);
  for(let j=0;j<n;j++)box(f,l+(j+.5)*w/n,y-.117,v+.058,.031,.116,.154,0x564037,metal);
 }
 function fascia(f,l,r){
  const c=(l+r)/2,w=r-l;
  box(f,c,soffit,-.039,w,.197,.091,walnut,1);
  box(f,c,eave-.056,-.031,w,.058,.123,0xca855b,1);
  box(f,c,soffit+.016,.012,w,.036,.021,oak,1);
  gutter(f,l,r,eave-.041);
  // Only profile the exposed end tiles. The shaded trough separates
  // the sand-coloured timber bead from the line of semicircular rolls.
  const count=Math.round(w/.201);
  for(let j=0;j<count;j++){
   const u=l+(j+.5)*w/count;
   rod(f(u,eave-.018,-.046),f(u,eave-.04,.056),.055,cap,4,0,6);
  }
 }
 const south=frame(0,z2,1,0),north=frame(0,z1,-1,0);
 const west=frame(x1,0,0,1),east=frame(x2,0,0,-1);
 // Panelled soffits return to the wall plate. Keep their four corners
 // disjoint and set them above the wall, clear of editable window heads.
 for(const [f,l,r] of [...returns.map(([l,r])=>[south,l,r]),[north,-x2,-x1],[west,-.18,depth+.18],[east,-depth-.18,.18]]){
  quad(f(l,soffit),f(r,soffit),f(r,soffit,-.69),f(l,soffit,-.69),oak,lining);
  const count=Math.ceil((r-l)/.672);
  for(let j=0;j<count;j++)box(f,l+(j+.5)*(r-l)/count,soffit-.036,-.348,.069,.048,.607,walnut,1);
 }
 fascia(north,-x2,-x1);fascia(west,z1,z2);fascia(east,-z2,-z1);
 for(const [a,b] of returns)fascia(south,a,b);

 // Keep the curved shoes flush with the outside face of the stone quoins.
 for(const s of [-1,1])for(const x of [-.024,width+.024]){
  const wall=s===1?depth+.18:-.18,f=frame(x,wall,s,0);
  const at=(y,d=.111)=>f(0,y,d);
  const elbow=[at(2.864,.744),at(2.701,.744),at(2.453),at(.136),at(.036,.235)];
  for(let i=1;i<elbow.length;i++)rod(elbow[i-1],elbow[i],.049,bronze,metal,0,10);
  for(const y of [.24,1.19,2.335]){
   rod(at(y),at(y+.035),.061,ash,metal,0,9);
   box(f,0,y,.06,.117,.03,.058,bronze,metal);
  }
  rod(at(.049,.21),at(.012,.265),.057,bronze,metal,0,9);
 }

 // The terrace loft has paired arched windows. A round leaded bullseye
 // over the entry lights the second, smaller gable.
 function oculus(f){
  const centre=z=>f(0,3.44,z);
  for(const [r,z,w,c,k,emit] of [[.441,.01,.064,shade,1],[.408,.068,.051,cream,2],
   [.342,.115,.028,walnut,1],[.292,.139,.012,0xffbf6b,10,.83]]){
   rod(centre(z),centre(z+w),r,c,k,emit,28);
  }
  for(let j=0;j<8;j++){
   const t=Math.PI*j/4;
   rod(centre(.162),f(.292*Math.sin(t),3.44+.292*Math.cos(t),.162),.013,shade,0,0,4);
  }
  rod(centre(.168),centre(.183),.059,0xc99553,metal,0,10);
 }
 function gallery(f){
  for(const x of [-.374,.374]){
   for(const [r,z,c,k,emit] of [[.361,.053,shade,1,0],[.322,.105,cream,2,0],
    [.277,.142,walnut,1,0],[.233,.16,0xffc474,10,.79]]){
    const arch=a=>f(x+r*Math.cos(a),3.632+r*Math.sin(a),z);
    for(let i=0;i<12;i++)face(arch(i*Math.PI/12),arch((i+1)*Math.PI/12),f(x,3.631,z),c,k,emit);
    quad(f(x-r,3.069,z),f(x+r,3.069,z),arch(0),arch(Math.PI),c,k,emit);
    if(emit)for(let j=0;j<3;j++)rod(f(x,3.63,.175),f(x+r*Math.cos((j+1)*Math.PI/4),3.63+r*Math.sin((j+1)*Math.PI/4),.175),.012,shade,0,0,4);
   }
   box(f,x,3.05,.174,.033,.59,.031,walnut,1);
   for(const y of [3.06,3.34,3.61])box(f,x,y,.174,.525,.032,.035,walnut,1);
  }
  box(f,0,2.967,.121,1.667,.084,.281,cream,2);
  box(f,0,3.03,.142,1.777,.045,.301,0xd4b084,2);
 }
 function loft(x,w,h,front,window){
  const wall=frame(x,depth+.255,1,0),f=frame(x,front,1,0),reach=front-depth-.255;
  const ridge=eave+h,base=eave+.01;
  const at=(s,u,z,dh=0)=>f(s*w*u,ridge+(base-ridge)*u+dh,z);
  // Intersect the two solids behind the rake. The hidden end is below
  // the main plane, well short of the opposite pitch.
  const end=mid+.246-front;
  for(const s of [-1,1]){
   quad(at(s,0,0),at(s,1,0),at(s,1,end),at(s,0,end),tile,clay);
   quad(at(s,0,0,-.221),at(s,1,0,-.221),at(s,1,-reach,-.221),at(s,0,-reach,-.221),oak,lining);
   quad(at(s,1,0),at(s,1,-reach),at(s,1,-reach,-.221),at(s,1,0,-.221),walnut,12);
   for(const [z,hi,lo,c] of [[0,0,-.225,shade],[.023,-.015,-.206,0xa26a42],[.036,-.062,-.092,cream]]){
    quad(at(s,0,z,hi),at(s,1,z,hi),at(s,1,z,lo),at(s,0,z,lo),c,12);
   }
   const n=Math.ceil(w/.525);
   for(let j=0;j<n;j++){
    const u=(j+.49)/n;
    rod(at(s,u,-reach,-.235),at(s,u,-.019,-.235),.052,walnut,1,0,4);
   }
   capRun(at(s,0,.018,.008),at(s,1,.018,.008),.078);
   const z=front-z2,g=frame(x+s*w,front,0,-s);
   gutter(g,Math.min(0,z*s),Math.max(0,z*s),base-.04);
   const u=s*(w-.365);
   box(wall,u,2.718,reach*.5,.149,.156,reach+.102,walnut,1);
   rod(wall(u,2.692,.025),wall(u,2.768,reach*.727),.046,oak,1,0,5);
   box(wall,u,2.657,.029,.178,.21,.118,walnut,1);
   box(wall,u,2.656,.051,.214,.048,.167,cream,1);
  }
  face(wall(-w-.055,soffit),wall(w+.055,soffit),wall(0,ridge-.175),0xebd3b0,plaster);
  quad(wall(-w,soffit,-.075),wall(w,soffit,-.075),wall(w,soffit),wall(-w,soffit),walnut,lining);
  box(wall,0,2.709,.052,w*2-.084,.126,.158,walnut,1);
  box(wall,0,2.835,.047,w*2-.466,.041,.115,oak,1);
  capRun(at(1,0,.139,.028),at(1,0,end,.028));
  window(wall);
 }
 for(const bay of bays)loft(...bay);

 // A shallow timber return follows the west edge of the terrace. The
 // brackets are cantilevered so the entire lower deck remains walkable.
 const deck=frame(-1.55,0,0,1);
 quad(deck(6.76,2.527),deck(12.89,2.527),deck(12.89,2.791,-.79),deck(6.76,2.791,-.79),tile,clay);
 quad(deck(6.76,2.50),deck(12.89,2.50),deck(12.89,2.764,-.79),deck(6.76,2.764,-.79),oak,lining);
 box(deck,9.825,2.414,0,6.13,.132,.103,walnut,1);
 for(let i=0;i<11;i++){
  const u=6.798+i*.604;
  rod(deck(u,2.742,-.79),deck(u,2.466,.023),.056,oak,1,0,4);
 }
 gutter(deck,6.75,12.90,2.50);

 // Masonry stack, stepped flashing, stone wash and paired flue pots.
 const stack=frame(8.02,9.36,1,0);
 for(const [y,w,h,d,c,m] of [[4.25,.736,1.79,.609,0xb68468,5],[4.795,.799,.094,.669,bronze,metal],
  [5.872,.801,.067,.671,cream,2],[6.036,.846,.084,.72,ash,2],[6.12,.907,.058,.771,cream,2]]){
  box(stack,0,y,0,w,h,d,c,m);
 }
 for(const x of [-.2,.2]){
  const tube=(y,r,h,c,m=4)=>rod(stack(x,y),stack(x,y+h),r,c,m,0,10);
  tube(6.174,.14,.293,cap);tube(6.427,.156,.053,tile);tube(6.473,.121,.113,shade,0);
  for(const s of [-1,1])rod(stack(x+s*.135,6.47),stack(x+s*.135,6.607),.014,bronze,metal);
  rod(stack(x,6.581),stack(x,6.653),.181,cap,4,0,10,.108);
 }
}
