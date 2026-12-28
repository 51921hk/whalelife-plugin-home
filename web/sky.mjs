/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import * as T from './vendor/three.mjs';
import {celestial} from './celestial.mjs';

const smooth=T.MathUtils.smoothstep;
// R/G are independent, seamless cloud octaves. B contains lunar maria and
// impact rims. No readbacks, per-frame texture updates or downloaded assets.
function atmosphereMap(){
 const n=256,data=new Uint8Array(4*n*n);
 let seed=81247;
 const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 const fields=Array.from({length:6},(_,i)=>{
  const w=4<<i,mask=w-1,a=Float32Array.from({length:w*w},random);
  return (x,y)=>{
   x*=w/n;y*=w/n;
   const i=x|0,j=y|0,k=(i+1)&mask,p=j*w,q=((j+1)&mask)*w;
   let u=x-i,v=y-j;u=u*u*(3-2*u);v=v*v*(3-2*v);
   return (a[p+i]*(1-u)+a[p+k]*u)*(1-v)+(a[q+i]*(1-u)+a[q+k]*u)*v;
  };
 });
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
  const i=4*(y*n+x);
  let a=0,b=0;
  for(let j=0;j<6;j++){
   a+=fields[j](x,y)*(.46*.56**j);
   b+=fields[j](y,(x+61)%n)*(.36*.68**j);
  }
  data[i]=Math.min(255,255*a);data[i+1]=Math.min(255,255*b);
  data[i+2]=249-68*smooth(a,.42,.61)-37*b+random()*6;data[i+3]=255;
 }
 for(let i=0;i<375;i++){
  const x=18+220*random(),y=18+220*random(),r=1+12*random()**5;
  for(let v=-Math.ceil(r);v<=r;v++)for(let u=-Math.ceil(r);u<=r;u++){
   const d=Math.hypot(v,u)/r;if(d>=1)continue;
   const j=4*((y+v|0)*n+(x+u|0))+2;
   data[j]=T.MathUtils.clamp(data[j]+(d>.73?24:-25)+v/r*12,100,255);
  }
 }
 const map=new T.DataTexture(data,n,n);
 map.wrapS=map.wrapT=T.RepeatWrapping;map.generateMipmaps=true;
 map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter;map.needsUpdate=true;
 return map;
}

// Real time uses the actual hour. The two twilight presets instead follow
// the local seasonal horizon, so a summer dawn never previews as midnight.
export function sampleSky(date,mode,hour){
 if(mode==='real')return celestial(date);
 if(mode!=='dawn'&&mode!=='dusk')return celestial(date,hour);
 const rising=mode==='dawn';
 let lo=rising?4:15,hi=rising?10:21;
 for(let i=0;i<13;i++){
  const mid=(lo+hi)/2;
  if((celestial(date,mid).sun[1]<.159)===rising)lo=mid;else hi=mid;
 }
 return celestial(date,(lo+hi)/2);
}

export const starVisibility=(sunY,cloud)=>(1-smooth(sunY,-.21,-.045))*(1-cloud)**2;
export const meteorInterval=(rng=Math.random)=>60+120*rng();
export function skyMotion(u,random=Math.random){
 Object.assign(u,{
  atmosphere:{value:atmosphereMap()},windClock:{value:0},solarKey:{value:new T.Vector3()},
  solar:{value:new T.Vector3()},lunar:{value:new T.Vector3()},moonLit:{value:0},
  starlight:{value:0},streak:{value:new T.Vector4(0,0,0,-1)}
 });
 let next=null,elapsed=0,last=null;
 function set(state){
  const {sun,moon,illumination}=state;
  const s=u.solar.value.fromArray(sun).normalize(),m=u.lunar.value.fromArray(moon).normalize();
  const key=u.solarKey.value.copy(s.y>0?s:m);
  if(key.y<.09)key.y=.09;key.normalize();
  u.moonLit.value=illumination;
  u.starlight.value=starVisibility(s.y,u.cloud.value);
 }
 function tick(seconds,eye,reduced){
  const streak=u.streak.value;
  u.windClock.value=reduced||!eye?0:seconds;
  if(!eye||reduced||u.starlight.value<.72){
   last=null;next=null;streak.w=-1;return;
  }
  const delta=last===null?0:T.MathUtils.clamp(seconds-last,0,.25);last=seconds;
  elapsed+=delta;
  if(next===null)next=elapsed+meteorInterval(random);
  if(elapsed>=next){
   const yaw=eye.yaw+(random()-.5)*.88,angle=.57+random()*.57;
   streak.set(-Math.sin(yaw)*Math.cos(angle),Math.sin(angle),-Math.cos(yaw)*Math.cos(angle),0);
   next=elapsed+meteorInterval(random);
  }else if(streak.w>=0){
   streak.w+=delta/.94;
   if(streak.w>=1)streak.w=-1;
  }
 }
 return {set,tick,dispose:()=>u.atmosphere.value.dispose()};
}

// All luminous bodies are evaluated on the same unit ray. The terrain's
// depth rejects the sky behind mountains and buildings before shading.
export const firmament=`
 uniform sampler2D atmosphere;
 uniform vec3 solar,lunar;
 uniform float moonLit,windClock,starlight;
 uniform vec4 streak;
 vec3 random3(vec2 p){
  vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.xxy+q.yzz)*q.zyx);
 }
 vec3 stars(vec3 d,float h){
  // Equal-area projection. One jittered sample in 76% of 1385 cells.
  vec2 p=d.xz*21./sqrt(1.+h);
  vec3 r=random3(floor(p));
  vec2 delta=fract(p)-.5-(r.xy-.5)*.79;
  float dist=length(delta)/max(.0001,length(fwidth(p))*.705);
  float bright=pow(r.z,5.);
  float radius=.78+bright*1.14;
  float blink=.955+.045*sin(windClock*(.63+1.18*r.x)+r.y*35.);
  vec3 tint=mix(vec3(.66,.82,1.),vec3(1.,.87,.68),smoothstep(.3,.82,r.y));
  float core=1.-smoothstep(radius*.1,radius+.46,dist);
  vec3 light=tint*step(.24,r.z)*blink*((.51+.56*bright)*core+.19*bright*exp(-dist*.49));
  vec2 gal=d.xz/(1.+h);
  float b=dot(d,normalize(vec3(.77,-.38,.65)));
  vec2 dust=texture2D(atmosphere,gal*1.73).rg;
  float cloudlets=texture2D(atmosphere,gal*5.9).g;
  b+=.1*(dust.x-.5);
  float lane=exp(-b*b*55.)*(.35+.65*smoothstep(.34,.68,dust.y+.35*(cloudlets-.5)));
  light+=vec3(.134,.138,.226)*(lane+.19*exp(-b*b*10.)-.22*exp(-b*b*1100.));
  if(streak.w>=0.){
   vec3 right=normalize(cross(streak.xyz,vec3(0,1,0)));
   vec3 tangent=right*.86+cross(right,streak.xyz)*-.51;
   float progress=streak.w;
   vec2 uv=vec2(dot(d,tangent),dot(d,cross(streak.xyz,tangent)));
   float behind=.39*(progress-.5)-uv.x;
   float tail=smoothstep(-.003,.003,behind)*exp(-max(0.,behind)*23.);
   light+=step(.7,dot(d,streak.xyz))*vec3(.83,.89,1.)*tail*exp(-abs(uv.y)*630.)*sin(progress*3.14159);
  }
  return light*starlight*smoothstep(.09,.39,h);
 }
 vec3 moonSurface(vec3 d,vec3 c,float gap){
  vec3 up=abs(lunar.y)>.994?vec3(1,0,0):vec3(0,1,0);
  vec3 u=normalize(cross(lunar,up)),v=cross(u,lunar);
  vec2 p=vec2(dot(d,u),dot(d,v))/.042;
  float z=sqrt(max(0.,1.-dot(p,p)));
  // The terminator's normal points at the actual solar tangent on the
  // celestial sphere; the lit disk area equals the lunar illuminated fraction.
  vec2 tangent=vec2(dot(solar,u),dot(solar,v));
  float k=2.*moonLit-1.;
  float diffuse=z*k+dot(p,tangent)/max(.0001,length(tangent))*sqrt(max(0.,1.-k*k));
  float relief=texture2D(atmosphere,p*.43+.5).b;
  vec3 rock=vec3(.96,.98,1.)*(.34+.82*relief)*(.82+.24*sqrt(max(0.,diffuse)));
  return mix(c,rock,smoothstep(-.027,.035,diffuse)*(1.-smoothstep(.0405,.043,gap)));
 }
 void main(){
  vec3 d=normalize(ray);
  float h=max(0.,d.y),time=windClock;
  float day=smoothstep(-.14,.32,solar.y);
  float evening=1.-smoothstep(.10,solar.x<0.?.49:.395,abs(solar.y-.055));
  evening*=smoothstep(-.195,.013,solar.y);
  float amber=evening*(1.-cloud*.81);
  float sunGap=length(d-solar),moonGap=length(d-lunar);
  float facing=max(0.,dot(d,solar));
  float moonPower=(1.-day)*smoothstep(-.03,.095,lunar.y)*sqrt(moonLit);
  float hot=amber*(.49+.51*pow(facing,4.));
  vec3 deep=mix(zenith,vec3(.166,.456,.801),day*(1.-cloud)*.87);
  deep=mix(deep,vec3(.028,.052,.139),(1.-day)*(1.-cloud)*.82);
  deep=mix(deep,vec3(.247,.24,.477),amber*.78);
  vec3 horizon=mix(mist,vec3(.831,.901,.974),day*(1.-cloud)*.83);
  horizon=mix(horizon,vec3(1.,.419,.181),hot);
  vec3 c=mix(horizon,deep,1.-exp(-3.16*h));
  c+=hot*vec3(.36,.072,.043)*exp(-9.*(h-.36)*(h-.36));
  if(starlight>.001)c+=stars(d,h)*smoothstep(.042,.045,moonGap);
  float haze=(.29*exp(-4.9*sunGap)+.56*exp(-23.*sunGap))*smoothstep(-.115,.08,solar.y);
  vec3 glow=mix(vec3(1.,.91,.72),vec3(1.,.51,.104),amber);
  c+=glow*haze;
  // A warm atmospheric aureole leaves the disk brighter than the rim.
  vec3 aureole=mix(vec3(.945,.968,1.),vec3(1.,.675,.258),amber);
  c=mix(c,aureole,.84*exp(-8.*max(0.,sunGap-.03)));
  float rim=moonPower*(.36*exp(-11.*moonGap)+.09*exp(-3.*moonGap));
  c+=vec3(.59,.77,1.)*rim;
  if(moonGap<.044&&moonPower>0.)c=mix(c,moonSurface(d,c,moonGap),smoothstep(.0,.12,moonPower));
  vec3 disc=mix(vec3(1.,.99,.88),vec3(1.,.975,.806),amber);
  c=mix(c,disc,1.-smoothstep(.027,.03,sunGap));

  // Two independent wind fields. The lower bank flattens toward the
  // horizon; a translucent higher veil picks up twilight from below.
  vec2 uv=d.xz/(h+.19);
  vec2 drift=vec2(time*.00138,-time*.00054);
  vec2 bank=uv*.207+drift;
  vec2 billow=texture2D(atmosphere,bank).rg;
  vec2 detail=texture2D(atmosphere,bank*3.07+drift*.25).gr;
  vec2 high=texture2D(atmosphere,uv*vec2(.20,.55)+drift*.62+billow.x*.07).rg;
  float veil=smoothstep(.49,.75,high.x*.68+high.y*.32);
  vec2 cirrus=texture2D(atmosphere,(d.xz+vec2(0.,h*3.65))*vec2(.71,1.29)+drift*.75).rg;
  float wisps=hot*smoothstep(.40,.67,.64*cirrus.x+.36*cirrus.y);
  c+=vec3(.213,.089,.044)*wisps;
  float density=.72*billow.x+.14*billow.y+.14*detail.x+.042*(detail.y-.5);
  float scatter=smoothstep(.47,.69,density);
  float cloudy=smoothstep(.34,.94,cloud);
  float clouds=smoothstep(.535-cloud*.29,.64-cloud*.27,density);
  float bankEdge=smoothstep(.53,.59,density)*(1.-smoothstep(.585,.68,density));
  float coverage=clamp(.9*clouds+.38*veil+cloudy*.2+wisps*.5,0.,1.);
  coverage*=mix(.8,1.,smoothstep(.0,.19,h));
  float cutout=1.-smoothstep(.025,.19,min(sunGap,moonGap));
  coverage*=1.-cutout*(1.-cloud)*.91;
  vec3 shadow=mix(vec3(.095,.133,.236),vec3(.676,.786,.897),day);
  vec3 white=mix(vec3(.19,.25,.382),vec3(1.,.996,.965),day);
  vec3 puff=mix(shadow,white,.75*scatter+.25*detail.y);
  puff+=vec3(.9,.83,.67)*day*bankEdge*.19;
  puff=mix(puff,mix(vec3(.43,.253,.435),vec3(1.,.67,.407),.19+.8*scatter),amber);
  puff+=vec3(1.,.56,.268)*hot*(.37*bankEdge+.28*veil+.11);
  puff+=vec3(.61,.79,1.)*rim*(.86+scatter);
  puff=mix(puff,mix(zenith,mist,.19+.62*billow.y)+.14*(detail.x-.5),cloud*.88);
  c=mix(c,puff,coverage*mix(.66,.985,max(day,cloud)));

  outputPaint(c);
 }
`;

