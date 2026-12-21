/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import * as T from './vendor/three.mjs';
import {rooms} from './house.mjs';
import {zones,circuitFor} from './home-circuits.mjs';

// In this plan the open kitchen/living and dining/entry pairs each form one
// rectangle. Merge their contiguous floor plates, never an enclosed neighbour.
export const lightAreas=zones.map((id,i)=>{
 const cells=rooms.filter(r=>circuitFor(r.id)===id).map(r=>r.bounds);
 const left=Math.min(...cells.map(b=>b[0])),top=Math.min(...cells.map(b=>b[1]));
 const right=Math.max(...cells.map(b=>b[2])),bottom=Math.max(...cells.map(b=>b[3]));
 const halfX=(right-left)/2,halfZ=(bottom-top)/2;
 // Two broad emitters along the long axis. Unit distances are relative
 // to each half span, so the narrow washroom has the same reach as the lounge.
 const split=cells.length>1 ? .50 : (id==='main'||id==='guest') ? .30 : .16;
 const spread=.218+.145*split*split;
 return {id,i,left,top,right,bottom,halfX,halfZ,x:left+halfX,z:top+halfZ,
  dx:halfX>halfZ?split:0,dz:halfZ>=halfX?split:0,spread,gain:.5*(1+spread*split*split)};
});

// Bake the six immutable footprints into one fragment program. Only the
// levels and TV sample change at runtime. No texture filtering over partitions.
const f=v=>v.toFixed(7);
const branches=lightAreas.map(({i,x,z,halfX,halfZ,dx,dz,spread,gain})=>
 ` if(all(lessThanEqual(abs(p.xz-vec2(${f(x)},${f(z)})),vec2(${f(halfX+.0001)},${f(halfZ+.0001)})))){
    return homePool(p,n,${f(i)},homePower${i<3?0:1}.${'xyz'[i%3]},
     p.xz-vec2(${f(x)},${f(z)}),vec2(${f(halfX)},${f(halfZ)}),
     vec2(${f(dx)},${f(dz)}),${f(spread)},${f(gain)});
   }`).join('\n');
const functions=`
uniform vec3 homePower0, homePower1, homeTVTint;
uniform vec4 homeTVPoint;
vec3 homePool(vec3 p,vec3 n,float id,float level,vec2 offset,vec2 span,vec2 nodes,float spread,float gain){
 vec3 light=vec3(0.);
 if(level>0.){
  vec2 q=offset/span;
  vec2 a=q-nodes, b=q+nodes;
  float left=1./(1.+spread*dot(a,a)), right=1./(1.+spread*dot(b,b));
  float field=(left+right)*gain;
  // A virtual ceiling well above the model and a large, softly wrapped
  // diffuse lobe. The near emitter gently biases the incident direction.
  vec2 aim=nodes*span*((left-right)/(left+right))-offset;
  vec3 dir=normalize(vec3(aim.x,6.8-p.y,aim.y));
  float wrap=.65+.35*max(0.,dot(n,dir));
  wrap*=1.-.16*(1.-abs(n.y))*(1.-smoothstep(.0,.14,p.y));
  light=vec3(1.86,1.525,1.17)*(level*field*wrap);
 }
 if(homeTVPoint.w==id){
  vec3 ray=homeTVPoint.xyz-p;
  float d2=dot(ray,ray);
  light+=homeTVTint*((.24+.76*max(0.,dot(ray,n)*inversesqrt(.01+d2)))*
    (1.-smoothstep(3.,23.,d2))/(.95+d2));
 }
 return light;
}
vec3 homeFill(vec3 p,vec3 n){
 if(p.y<-.001||p.y>2.71)return vec3(0.);
 ${branches}
 return vec3(0.);
}
`;
const end='#include <lights_fragment_end>';
// Reconstruct from the deformed view position. This also covers skinned
// meshes, instancing, merged wall faces and furniture spanning a threshold.
const injection=`
vec3 housePosition=(-vViewPosition-viewMatrix[3].xyz)*mat3(viewMatrix);
vec3 houseNormal=normal*mat3(viewMatrix);
vec3 houseFlux=homeFill(housePosition,houseNormal);
// Only the bounced share goes through the existing contact AO map.
irradiance+=.18*houseFlux;
reflectedLight.directDiffuse+=.82*houseFlux*BRDF_Lambert(material.diffuseColor);
${end}`;

export function roomIrradiance(){
 const uniforms={
  homePower0:{value:new T.Vector3()},homePower1:{value:new T.Vector3()},
  homeTVTint:{value:new T.Vector3()},homeTVPoint:{value:new T.Vector4(0,0,0,-1)}
 };
 const bound=new WeakSet();
 function bind(mat,door){
  if(!mat?.isMeshStandardMaterial||bound.has(mat))return;
  bound.add(mat);
  const shared=mat.normalMap?.userData?.homeSurface===true&&mat.roughnessMap===mat.normalMap;
  const mr=mat.metalnessMap?.userData?.homeMetalRed===true;
  const original=mat.onBeforeCompile,key=mat.customProgramCacheKey();
  mat.onBeforeCompile=function(shader,...args){
   original.call(this,shader,...args);
   // A fixture clone can call its template's hook first. Both own
   // different lamp levels, but share this room's irradiance uniforms.
   if(shader.uniforms.homePower0===uniforms.homePower0)return;
   if(shared)shader.fragmentShader=shader.fragmentShader
    .replace('#include <roughnessmap_fragment>',T.ShaderChunk.roughnessmap_fragment.replace('texelRoughness.g','texelRoughness.a'));
   if(mr)shader.fragmentShader=shader.fragmentShader.replace('#include <metalnessmap_fragment>',
    T.ShaderChunk.metalnessmap_fragment.replace('texelMetalness.b','texelMetalness.r'));
   Object.assign(shader.uniforms,uniforms);
   // A closed panel sits inside the wall core. Only its facing side
   // samples the adjacent air, including the deeper exterior door jamb.
   const light=door?injection.replace('homeFill(housePosition,','homeFill(housePosition+.075*houseNormal,'):injection;
   shader.fragmentShader=functions+shader.fragmentShader.replace(end,light);
  };
  mat.customProgramCacheKey=()=>key+(shared?'/surface-a8':mr?'/mr-rg8':'')+'/indoor-diffuse-v1'+(door?'/leaf':'');
  mat.needsUpdate=true;
 }
 function attach(root){
  root.traverse(o=>{
   if(!o.isMesh)return;
   const door=!!o.parent?.userData.doorId;
   if(Array.isArray(o.material))o.material.forEach(m=>bind(m,door));else bind(o.material,door);
  });
 }
 function update(levels){
  for(const {id,i} of lightAreas){
   const power=i<3?uniforms.homePower0:uniforms.homePower1;
   power.value.setComponent(i%3,levels[id]||0);
  }
 }
 function screen(id,position,color,intensity){
  const point=uniforms.homeTVPoint.value;
  if(!id){point.w=-1;return}
  point.set(position.x,position.y,position.z,zones.indexOf(id));
  uniforms.homeTVTint.value.set(color.r,color.g,color.b).multiplyScalar(intensity);
 }
 return {attach,update,screen};
}
