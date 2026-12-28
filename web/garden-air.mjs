/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import * as T from './vendor/three.mjs';
import {beds} from './garden-life.mjs';

// One indexed strip batch. Positions are the actual flues or planting beds.
// The wings hinge in world space; only the pinpoints face the viewer.
const pockets=[
 ...beds.map(([x,z])=>[x,.83,z]),
 [5.33,1.01,17.78],[14.58,.97,-2.12],[15.53,.88,16.92]
];
function ribbons(chimneys){
 const xyz=[],uv=[],effect=[],indices=[];
 function strip(point,kind,phase,steps=1,left=-1,right=1){
  for(let i=0;i<=steps;i++){
   const j=xyz.length/3;
   xyz.push(...point,...point);
   uv.push(left,i/steps,right,i/steps);
   effect.push(kind,phase,kind,phase);
   if(i)indices.push(j-2,j-1,j,j,j-1,j+1);
  }
 }
 // The two pots in villa-roof meet the top of their clay caps here.
 strip([7.82,6.653,9.36],0,.16,14);
 strip([8.22,6.653,9.36],0,.69,14);
 chimneys.forEach((point,i)=>{
  if(i%2===0)strip(point,0,(i*.372+.517)%1,14);
 });
 pockets.forEach((p,i)=>{
  const seed=(i*.619+.24)%1;
  strip(p,1,seed,1,-1,0);
  strip(p,1,seed,1,0,1);
  strip(p,2,seed);
  if(i<4)strip(p,2,seed+.43);
 });
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
 g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
 g.setAttribute('effect',new T.Float32BufferAttribute(effect,2));
 g.setIndex(indices);
 return g;
}

const vertexShader=`
 attribute vec2 effect;
 varying vec2 coord;
 varying vec3 sprite;
 uniform float seconds;
 uniform vec3 amount;
 void main(){
  float kind=effect.x,seed=effect.y;
  float strength=kind<.5?amount.x:(kind<1.5?amount.y:amount.z);
  if(strength<=0.){gl_Position=vec4(2.,2.,2.,1.);return;}
  float phase=seed*6.283185;
  float t=seconds*(.79+seed*.21)+phase;
  vec3 pt=position;
  coord=uv;
  if(kind<.5){
   // A vertical ribbon sways progressively upwards. Its bottom edge
   // stays glued to the chimney even when seen from the opposite street.
   float h=uv.y;
   float curl=.146*sin(7.*h-1.15*t)+.076*sin(13.*h-2.*t);
   pt.y+=h*(2.11+seed*.71);
   pt.xz+=h*(vec2(.97*h,-.24*h)+vec2(curl,.091*sin(11.*h-t)));
   vec2 dir=normalize(cameraPosition.xz-position.xz+vec2(.0001,0.));
   float span=.116+h*(.412+.063*sin(t*1.75-h*10.));
   pt.xz+=vec2(dir.y,-dir.x)*uv.x*span;
  }else if(kind<1.5){
   // Irregular, short flights close to flowers. The two wings share the
   // exact flight path and rotate about the body along the tangent.
   float a=t*1.17+.34*sin(.94*t);
   vec2 forward=normalize(vec2(.64*cos(a),-.23*sin(a)));
   vec2 across=vec2(-forward.y,forward.x);
   pt.xz+=vec2(.64*sin(a),.23*cos(a));
   pt.y+=.116*sin(1.54*a)+.048*sin(4.23*t);
   float fold=.625+.76*sin(32.*t+1.33*sin(3.75*t));
   pt.xz+=across*uv.x*.079*cos(fold)+forward*(uv.y-.5)*.106;
   pt.y+=abs(uv.x)*.079*sin(fold)+.033*(uv.y-.5);
   strength*=smoothstep(-.34,.38,sin(t*.433+phase));
  }else{
   pt.xz+=vec2(.58*sin(.89*t),.195*cos(1.54*t));
   pt.y+=.124*sin(1.56*t)+.097*cos(1.16*t)-.14;
   coord.y=uv.y*2.-1.;
   pt+=vec3(coord*.077,0.)*mat3(viewMatrix);
   strength*=smoothstep(-.15,.96,sin(t*1.682+.69*sin(t*.93)));
  }
  sprite=vec3(kind,seed,strength);
  gl_Position=projectionMatrix*viewMatrix*vec4(pt,1.);
 }`;

const fragmentShader=`
 uniform float seconds;
 varying vec2 coord;
 varying vec3 sprite;
 float hash(vec2 p){
  vec3 a=fract(p.xyx*vec3(.1031,.1030,.0973));
  a+=dot(a,a.yzx+33.33);
  return fract((a.x+a.y)*a.z);
 }
 float haze(vec2 pt){
  vec2 p=floor(pt),f=fract(pt);
  f=f*f*(3.-2.*f);
  return mix(mix(hash(p),hash(p+vec2(1.,0.)),f.x),
             mix(hash(p+vec2(0.,1.)),hash(p+1.),f.x),f.y);
 }
 void main(){
  float alpha=sprite.z;
  vec3 rgb;
  if(sprite.x<.5){
   vec2 v=vec2(coord.x*1.5+sprite.y*19.,coord.y*5.-seconds*.68);
   float grain=haze(v)*.7+.30*haze(v*2.4);
   float w=coord.x+.52*(grain-.5);
   alpha*=(.105+.192*grain)*(1.-smoothstep(.08,.96,abs(w)));
   alpha*=1.-smoothstep(.16,.99,coord.y);
   rgb=mix(vec3(.71,.62,.52),vec3(.51,.59,.72),smoothstep(.0,.67,coord.y));
  }else if(sprite.x<1.5){
   vec2 p=vec2(abs(coord.x),coord.y);
   float wing=min(length((p-vec2(.507,.64))*vec2(2.21,3.86)),
                  length((p-vec2(.357,.29))*vec2(3.02,4.28)));
   float body=length((p-vec2(0.,.47))*vec2(14.,2.67));
   float spots=sin(26.*p.y+5.*p.x);
   vec3 edge=vec3(.017,.036,.085);
   vec3 blue=mix(vec3(.022,.203,.59),vec3(.145,.643,.928),p.y);
   blue*=.86+.14*cos(27.*atan(p.y-.46,p.x+.003));
   rgb=mix(blue,edge,smoothstep(.72,.85,wing));
   rgb+=.58*step(.836,spots)*smoothstep(.77,.86,wing)*(1.-smoothstep(.88,.96,wing));
   rgb=mix(edge,rgb,smoothstep(.91,1.03,body));
   alpha*=1.-smoothstep(.93,1.,min(body,wing));
  }else{
   float r=length(coord);
   alpha*=.8*exp(-170.*r*r)+.29*exp(-6.2*r*r);
   rgb=vec3(1.,.855,.337);
  }
  if(alpha<.003)discard;
  gl_FragColor=vec4(rgb,alpha);
  #include <colorspace_fragment>
 }`;

// Driven by the existing scene clock. It owns no timer, render loop or
// shadow resource. Weather changes touch uniforms only, including at rest.
export function gardenAir(group,chimneys=[]){
 const uniforms={seconds:{value:0},amount:{value:new T.Vector3()}};
 const material=new T.ShaderMaterial({
  uniforms,vertexShader,fragmentShader,transparent:true,depthWrite:false,
  side:T.DoubleSide,forceSinglePass:true,toneMapped:false
 });
 const mesh=new T.Mesh(ribbons(chimneys),material);
 mesh.name='Garden air';mesh.raycast=()=>{};mesh.frustumCulled=false;
 mesh.visible=false;mesh.renderOrder=-5;group.add(mesh);
 function update({hour=12,weather='sun',seconds=0,reduced=false}){
  const ramp=(a,b)=>T.MathUtils.smoothstep(hour,a,b);
  const dusk=ramp(16.5,18.1);
  const snowy=weather.snow??+(weather==='snow'),bright=weather.sun??+(weather==='sun');
  const smoke=T.MathUtils.lerp(dusk*(1-ramp(20.25,21.5)),dusk+1-ramp(6.1,7.8),snowy);
  const wings=bright*ramp(6.5,8)*(1-ramp(16.7,18.25));
  const lights=bright*(1-ramp(5,6.25)+ramp(18.25,19.8));
  uniforms.amount.value.set(smoke,wings,lights);
  uniforms.seconds.value=reduced?0:seconds;
  mesh.visible=smoke+wings+lights>0;
 }
 function dispose(){
  mesh.removeFromParent();mesh.geometry.dispose();material.dispose();
 }
 return {update,dispose};
}
