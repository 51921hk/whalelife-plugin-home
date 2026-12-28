/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import * as T from './vendor/three.mjs';
import {boundaries,streetscape,grainMap,cx,cz,soil} from './vista-kit.mjs';
import {villa,facadePaint} from './villa.mjs';
import {roofPaint} from './villa-roof.mjs';
import {gardenAir} from './garden-air.mjs';
import {skyMotion,firmament} from './sky.mjs';
import {celestial} from './celestial.mjs';
import {houses} from './vista-homes.mjs';
import {fence} from './vista-fence.mjs';
import {streets} from './vista-street.mjs';
import {drinkStand} from './vista-drinks.mjs';
import {southGate} from './street-map.mjs';

function valley(kit){
 const {quad,vertex,tri,rand}=kit;
 // The foreground lawn overlaps this ground by 4 cm. No coplanar planes.
 quad([-64,soil,-68],[86,soil,-68],[86,soil,82],[-64,soil,82],0x87946e,11);
 for(let row=0;row<3;row++){
  // Allow for the wider pavement and deeper villa setbacks. Keep the full
  // silhouette behind the second street, including the diagonal views.
  const count=364,r=[68,75,83][row],h=[6.01,11.94,18.28][row];
  const tint=[0x607d6e,0x728593,0x78819b][row];
  const ridge=t=>h+Math.sin(t*4+row*4)*1.73+Math.sin(t*9-row)*1.39+
   Math.cos(t*18+2*row)*.67+Math.cos(t*36)*.19+Math.cos(t*71+1)*.23;
  let first,prev;
  for(let i=0;i<count;i++){
   const a=i*Math.PI*2/count,s=Math.sin(a),c=Math.cos(a),x=cx+s*r,z=cz-c*r;
   const y=ridge(a)+(row===0?.63:.14)*rand();
   const j=vertex([x,soil-1,z],tint,13,0,.53);
   vertex([x,y,z],tint,13,0,.96+.065*rand());
   if(i===0)first=j;
   else {tri(prev,prev+1,j);tri(j,prev+1,j+1)}
   prev=j;
   if(i===count-1){tri(j,j+1,first);tri(first,j+1,first+1)}
   if(row!==1||rand()<.58)continue;
   const f=kit.frame(cx+s*(r-1),cz-c*(r-1),c,s);
   const top=Math.min(y-.46,4.25+rand()*5.4);
   for(let n=0;n<4;n++){
    if(rand()<.21)continue;
    const u=n*.234,H=top-(n%2)*.23;
    quad(f(u,H),f(u+.13,H),f(u+.13,H+.14),f(u,H+.14),n===2?0xeed3af:0xefab71,14,.42+rand()*.54);
   }
  }
 }
}
export function landscape(windows){
 const kit=streetscape(),sides=boundaries();
 valley(kit);const chimneys=houses(kit,sides);streets(kit,sides);
 const leaves=fence(kit,sides);
 return {...kit.finish(),chimneys,leaves,home:kit.separate(()=>villa(kit,windows))};
}

const common=`
 uniform float lightness,cloud,snow,twilight,sunset,lanterns;
 uniform vec3 zenith,mist;
 varying vec3 ray;
 void outputPaint(vec3 c) {
  // The palettes are display sRGB. Return linear light to the output
  // transform, whether drawing directly or baking the room colour plate.
  c=clamp(c,0.,1.);
  gl_FragColor=vec4(mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c)),1.);
  #include <colorspace_fragment>
 }
`;
const skyFragment=common+firmament;
const landFragment=common+`
 uniform sampler2D gardenField,grain;
 uniform float wetRoad;
 uniform vec3 solarKey;
 varying vec4 tint;
 varying vec3 info;
 float cell(vec2 v){
  vec3 q=fract(vec3(v.xyx)*vec3(.1031,.1030,.0973));
  q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);
 }
 // Staggered coursing, mortar shoulders and a lip on the lit side.
 vec3 masonry(vec2 p,float j,float stagger){
  p.x+=mod(floor(p.y),2.)*stagger;
  vec2 uv=fract(p),edges=min(uv,1.-uv);
  float d=min(edges.x,edges.y),grainy=cell(floor(p));
  float line=1.-smoothstep(.014,.022+j,d);
  float lip=(1.-smoothstep(.02,.045+j,d))*sign(uv.y-.5);
  return vec3(.88+.21*grainy-.31*line+.115*lip,lip,.82+.12*grainy);
 }
 vec3 glazing(vec2 uv,vec3 base,vec3 n,float strength,float sunsetAmount,vec3 rayDir){
  // Freestanding frames and mullions sit in front of this recessed pane.
  // Reflected skyline and two layers of curtain share a single opaque draw.
  float pattern=fract(strength*17.57);
  float gap=abs(uv.x-.5)-.038*sin(uv.y*4.+pattern*5.);
  float border=min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y));
  float fold=.55+.45*sin(uv.x*56.+uv.y*1.45+3.*pattern);
  float curtain=smoothstep(.11+.24*pattern,.143+.24*pattern,gap+.097*uv.y);
  float glow=.94-.32*distance(uv,vec2(.46,.62))+.04*sin(uv.x*22.);
  float dark=1.-smoothstep(.008,.058,border);
  float glass=dot(n,-rayDir);
  float shine=pow(1.-clamp(glass,0.,1.),3.);
  vec3 reflected=mix(zenith,mist,.31+.5*uv.y)*(.41+.38*shine+.09*sin(9.*uv.y-3.*uv.x));
  vec3 lit=base*(glow-.17*dark)*(.63+.55*strength);
  lit=mix(lit,lit*vec3(.64,.58,.51)+vec3(.26,.25,.21)*fold,curtain);
  vec3 off=reflected+vec3(.03,.025,.02)*fold;
  return mix(off,lit,sunsetAmount*smoothstep(.01,.48,strength))+.062*shine;
 }
 void main(){
  vec3 p=ray+cameraPosition,n=normalize(cross(dFdx(ray),dFdy(ray)));
  vec3 axis=abs(n),eye=normalize(ray);
  float range=length(ray),kind=floor(info.x+.5);
  bool cap=axis.y>max(axis.x,axis.z);
  vec2 plane=cap?p.xz:vec2(axis.x>axis.z?p.z:p.x,p.y);
  vec4 grit=texture2D(grain,plane*.73);
  vec4 tintNoise=texture2D(grain,p.xz*.34);
  vec2 uv=info.yz;
  float aa=length(fwidth(plane));
  float g=grit.x-.5,f=grit.y-.5,s=grit.z-.5;
  float bump=0.,rough=.91,albedo=1.,emit=tint.a;
  vec3 base=tint.rgb;
  if(kind==1.||kind==12.){
   vec2 wood=kind==12.?plane.yx:plane;
   vec4 veins=texture2D(grain,wood*vec2(1.91,.22));
   float ring=sin(wood.x*134.+veins.w*16.+veins.z*3.);
   albedo=.9+.18*veins.z+.12*ring*(1.-smoothstep(.006,.038,aa))+.15*f+.05*g;
   rough=.87+.12*g;bump=.45*f+.3*ring;
  }else if(kind==2.||kind==5.||kind==7.){
   vec2 tile=kind==7.?vec2(.46,.31):(kind==5.?vec2(.32,.128):vec2(.47,.24));
   vec3 a=masonry(plane/tile,min(.17,aa*1.82),kind==7.?0.:.5);
   albedo=mix(a.x,1.,smoothstep(.05,.17,aa))+.14*g+.10*f+.086*s;
   bump=.53*a.y+.25*f;rough=a.z;
  }else if(kind==3.){
   float under=1.-smoothstep(.0,.5,mod(max(p.y+.04,0.),2.96));
   albedo=1.+.093*f+.091*g+.066*s+.064*(grit.a-.5)-.10*under;
   bump=.53*f+.26*g;rough=.98;
  }else if(kind==4.){
   // Barrel tiles: ridge and channel are continuous along the roof slope.
   float u=axis.x>axis.z?p.z:p.x;
   float course=axis.x>axis.z?p.x:p.z;
   vec2 tile=vec2(u/.193,(course+sign(course)*.001)/.285);
   float wave=cos(6.283185*tile.x);
   float seam=fract(tile.y);
   float fine=1.-smoothstep(.047,.16,aa);
   albedo=.94+(.18*wave-.24*(1.-smoothstep(.0,.12,seam))+.14*(cell(floor(tile))-.5))*fine+.08*s+.11*g;
   bump=sin(6.283185*tile.x)*fine;rough=.87;
  }else if(kind==6.){
   albedo=.98+.30*g+.15*s+.14*(grit.w-.5)+.08*f;
   bump=.71*g+.24*s;rough=.97;
  }else if(kind==8.||kind==11.){
   albedo=.95+.20*s+.17*f+.19*g+.19*(grit.a-.5);bump=.47*f+.36*s;
   if(kind==8.)albedo+=.13*n.y;
  }else{
   albedo=.96+.097*f+.09*g;rough=.68;bump=.28*g;
  }
  base*=max(.38,albedo);
  vec3 fieldPos=p-vec3(9.9,0.,7.7);
  vec4 patchLight=texture2D(gardenField,clamp(fieldPos.xz/64.+.5,.0,1.));
  vec3 key=solarKey;
  float side=dot(key,n);
  float facing=clamp(side+.18*bump,0.,1.);
  float edge=1.-clamp(dot(n,-eye),0.,1.);
  float daylight=.71+.14*n.y+.27*facing+.09*smoothstep(0.,5.,p.y);
  float moon=.73+.21*n.y+.24*facing;
  vec3 bright=base*mix(vec3(1.055,1.015,.952),vec3(.8,.88,.97),cloud)*daylight;
  vec3 dark=base*vec3(.38,.445,.604)*moon;
  vec3 lit=mix(dark,bright,lightness);
  lit+=twilight*base*vec3(.195,.085,.016);
  float glancing=pow(edge,3.);
  lit+=vec3(.18,.22,.24)*glancing*(1.-rough);
  float ground=1.-smoothstep(-.1,1.,p.y);
  float wet=wetRoad*step(.56,n.y);
  if(kind==6.||kind==7.||kind==2.){
   float sheen=.29+.85*tintNoise.a+.38*g+.38*grit.z;
   lit*=1.-.31*wet;
   lit+=vec3(.142,.196,.26)*wet*glancing*sheen;
   lit+=lanterns*vec3(.46,.235,.088)*wet*patchLight.b*sheen;
  }
  lit*=1.-.43*ground*patchLight.r;
  float pool=patchLight.g*(.13+.87*ground)+.28*patchLight.a;
  lit+=(vec3(.54,.293,.101)*(.31+base))*pool*lanterns;
  float snowCap=snow*smoothstep(.12,.77,n.y+.27*s+.53*g);
  if(kind==4.||kind==8.||kind==2.||kind==11.||kind==7.||kind==12.){
   lit=mix(lit,mix(vec3(.47,.57,.71),vec3(.91,.945,.988),lightness)*(.91+.14*albedo)+lanterns*vec3(.25,.15,.081)*pool,.94*snowCap);
  }
  if(kind==9.)lit=glazing(uv,tint.rgb,n,emit,lanterns,eye);
  else if(emit>0.){
   float frosted=1.-.22*pow(abs(uv.x-.5)*2.,2.)+.04*f;
   lit=mix(lit,tint.rgb*(1.22+.14*lanterns)*frosted,emit*(.22+.78*lanterns));
  }
  #ifdef VILLA
  ${facadePaint}
  ${roofPaint}
  #endif
  float distanceFog=1.-exp(-(.010+.009*cloud+.004*snow)*max(range-6.,0.));
  if(kind==13.){
   float line=length(p.xz-vec2(9.9,7.7));
   float band=smoothstep(65.,85.,line);
   distanceFog=.25+.58*band+.115*cloud;
   lit+=.056*tintNoise.g*vec3(.69,.81,.96);
   lit-=.036*vec3(1.,.89,.76)*smoothstep(0.,7.,p.y);
  }
  if(kind==14.){
   distanceFog=mix(1.,.32*distanceFog,lanterns);
  }
  lit=mix(lit,mist,distanceFog);
  outputPaint(lit);
 }
`;

function panel(geometry,uniforms,sky){
 const vertexShader=`
  varying vec3 ray;
  ${sky?'':'attribute vec4 paint; attribute vec3 detail; varying vec4 tint; varying vec3 info;'}
  void main(){
   ${sky?'':'tint=paint;info=detail;'}
   vec4 world=modelMatrix*vec4(position,1.);
   ray=world.xyz-cameraPosition;
   gl_Position=projectionMatrix*viewMatrix*world;
   ${sky?'gl_Position.z=gl_Position.w*.99999;':'if(detail.x==14. && lanterns<.025)gl_Position=vec4(2.,2.,2.,1.);'}
  }`;
 const material=new T.ShaderMaterial({
  vertexShader:'uniform float lanterns;\n'+vertexShader,fragmentShader:sky?skyFragment:landFragment,uniforms,
  toneMapped:false,side:sky?T.BackSide:T.DoubleSide,depthWrite:!sky
 });
 const mesh=new T.Mesh(geometry,material);
 mesh.name=sky?'Valley sky':'Garden edge and village';
 mesh.renderOrder=sky?102:101; // depth rejection behind opaque walls
 mesh.raycast=()=>{};
 return mesh;
}

// Both leaves share a dynamic draw and the village shader. Moving this small
// buffer leaves the cached street geometry and its baked lighting untouched.
function slidingGate(geometry,land,render,feedback){
 const pair=new T.Mesh(geometry,land.material),{x,z}=southGate,travel=.744;
 pair.name='Courtyard gate';pair.renderOrder=land.renderOrder;
 pair.raycast=()=>{};pair.userData.movingDoor=true;
 land.add(pair);
 geometry.computeBoundingSphere();geometry.boundingSphere.radius+=travel;
 const pos=geometry.attributes.position,rest=pos.array.slice();
 pos.setUsage(T.DynamicDrawUsage);
 let manual=false,guard=false,fraction=0,progress=0,last=0;
 const inside=p=>p&&p.motion!=='away'&&Math.abs(p.x-x)<=southGate.halfWidth&&p.z>=southGate.inside&&p.z<=southGate.outside;
 const approaching=p=>p?.motion==='walk'&&Math.abs(p.x-x)<.94&&Math.abs(p.z-z)<1.6;
 function step(now,eye,a,b){
  const occupied=inside(a)||inside(b);
  guard=!!(occupied||approaching(a)||approaching(b)||(progress>0&&inside(eye)));
  const target=manual||guard?1:0,dt=T.MathUtils.clamp((now-last)/340,0,.25);
  last=now;
  if(target===progress)return false;
  // Resuming in the passage must never place a closed panel through a body.
  if(!eye||occupied&&Math.abs((inside(a)?a:b).z-z)<.42)progress=target;
  else progress=T.MathUtils.clamp(progress+(target?dt:-dt),0,1);
  fraction=T.MathUtils.smoothstep(progress,0,1);
  for(let i=0;i<rest.length;i+=3)pos.array[i]=rest[i]+(rest[i]>x?travel:-travel)*fraction;
  pos.needsUpdate=true;
  return !!eye;
 }
 function toggle(){
  manual=!(manual||guard);
  if(!manual&&guard)feedback('有人正在通过，稍后自动关门。');
  render();
 }
 function hit(ray){
  const t=(z-ray.origin.z)/ray.direction.z;
  if(!(t>0&&Number.isFinite(t)))return Infinity;
  const dx=Math.abs(ray.origin.x+t*ray.direction.x-x)-fraction*travel;
  const y=ray.origin.y+t*ray.direction.y;
  return dx>=0&&dx<=.754&&y>=-.09&&y<=.87?t:Infinity;
 }
 return {step,toggle,hit,near:p=>!!p&&Math.hypot(p.x-x,p.z-z)<2.85,
  get fraction(){return fraction},get open(){return manual||guard}};
}

export function createVista(scene,render=()=>{},feedback=()=>{},openings){
 const group=new T.Group();
 group.name='Window landscape';group.visible=false;
 const uniforms={};
 for(const k of ['lightness','cloud','snow','twilight','sunset','lanterns'])uniforms[k]={value:0};
 for(const k of ['zenith','mist'])uniforms[k]={value:new T.Vector3()};
 const sky=skyMotion(uniforms);
 const dome=panel(new T.SphereGeometry(45,32,18),uniforms,true);
 dome.userData.movingSky=true;dome.position.set(cx,0,cz);
 const {geometry,field,leaves,plants,home,chimneys}=landscape(openings);
 uniforms.gardenField={value:field};uniforms.grain={value:grainMap()};uniforms.wetRoad={value:0};
 group.add(panel(geometry,uniforms,false),dome);
 const cottage=panel(home,uniforms,false);
 cottage.name='Garden house';cottage.material.defines.VILLA=1;
 group.add(cottage);
 const foliage=plants.mount(group,uniforms);
 // Window edits replace a single geometry, preserving the street batches,
 // day/night palette, rain, gate position and current lighting resources.
 function windows(next){
  const local=streetscape(32768);
  const replacement=local.separate(()=>villa(local,next));
  cottage.geometry.dispose();cottage.geometry=replacement;
  render();
 }
 const gate=slidingGate(leaves,group.children[0],render,feedback);
 const air=gardenAir(group.children[0],chimneys);
 const vending=typeof HTMLCanvasElement!=='undefined'?drinkStand(group.children[0],uniforms,render):null;
 let weatherKey='sun',localHour=12;
 function tick(seconds,eye,reduced){
  sky.tick(seconds,eye,reduced);
  vending?.tick(seconds,reduced);
  if(eye)air.update({hour:localHour,weather:weatherKey,seconds,reduced});
 }
 scene.add(group);
 const vec=hex=>new T.Vector3((hex>>16)/255,((hex>>8)&255)/255,(hex&255)/255);
 const tones={
  sun:[0x121c36,0x62576a,0x72b6db,0xfff4d9],
  cloud:[0x1c2840,0x545668,0x8ba5b6,0xe3e6e2],
  rain:[0x142038,0x49576d,0x5c7891,0xa9bdc7],
  snow:[0x273952,0x7f8b9b,0x93b3cf,0xe8f2f1]
 };
 for(const k in tones)tones[k]=tones[k].map(vec);
 const amber=vec(0xffaf7c),violet=vec(0x776387);
 const blend=tones.sun.map(v=>v.clone());
 function update(inside,day=1,hour=12,weather='sun',nightFactor=1-day,state){
  group.visible=!!inside;
  if(!inside)return;
  const key=weather==='cloudy'?'cloud':weather;
  const mix=typeof key==='string'?{sun:+(key==='sun'),cloud:+(key==='cloud'),rain:+(key==='rain'),snow:+(key==='snow')}:key;
  localHour=hour;weatherKey=mix;
  for(let i=0;i<blend.length;i++){
   blend[i].setScalar(0);
   for(const kind in tones)blend[i].addScaledVector(tones[kind][i],mix[kind]);
  }
  const [top,haze,blue,clear]=blend;
  const cloud=mix.rain+.88*mix.snow+.71*mix.cloud;
  const sun=T.MathUtils.smoothstep(day,.085,.96);
  const twilight=4*sun*(1-sun)*(1-cloud);
  uniforms.zenith.value.copy(top).lerp(blue,sun).lerp(violet,twilight*.6);
  uniforms.mist.value.copy(haze).lerp(clear,sun).lerp(amber,twilight*.85);
  uniforms.wetRoad.value=mix.rain;
  uniforms.cloud.value=cloud;uniforms.snow.value=mix.snow;
  uniforms.lightness.value=sun;uniforms.twilight.value=twilight;
  uniforms.sunset.value=hour>=12?-1:1;
  uniforms.lanterns.value=T.MathUtils.clamp(nightFactor,0,1);
  sky.set(state||celestial(new Date(),hour));
 }
 function dispose(){
  vending?.dispose();sky.dispose();air.dispose();foliage.dispose();leaves.dispose();field.dispose();uniforms.grain.value.dispose();group.removeFromParent();
  for(const mesh of group.children){mesh.geometry.dispose();mesh.material.dispose()}
 }
 return {update,tick,dispose,field,gate,windows};
}
