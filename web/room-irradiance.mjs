/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import * as T from './vendor/three.mjs';
import {rooms} from './house.mjs';
import {zones,circuitFor} from './home-circuits.mjs';
import {fixtureKind} from './home-period.mjs';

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
// levels, viewing profile and TV sample change at runtime. No texture filtering over partitions.
const f=v=>v.toFixed(7);
const branches=lightAreas.map(({i,x,z,halfX,halfZ,dx,dz,spread,gain})=>
 ` if(all(lessThanEqual(abs(p.xz-vec2(${f(x)},${f(z)})),vec2(${f(halfX+.0001)},${f(halfZ+.0001)})))){
    return homePool(p,n,${f(i)},homePower${i<3?0:1}.${'xyz'[i%3]},
     p.xz-vec2(${f(x)},${f(z)}),vec2(${f(halfX)},${f(halfZ)}),
     vec2(${f(dx)},${f(dz)}),${f(spread)},${f(gain)});
   }`).join('\n');
const functions=`
#define HOME_MATERIAL_LIFT mix(1.,.025+.975*smoothstep(.0,.96,houseFlux.r),homeAdapt.y)
uniform vec3 homePower0, homePower1, homeTVTint, homeLampColor;
uniform vec4 homeTVPoint, homeLampShape, homeAccent[6];
uniform vec2 homeAdapt;
vec3 homePool(vec3 p,vec3 n,float id,float level,vec2 offset,vec2 span,vec2 nodes,float spread,float gain){
 vec3 light=vec3(0.);
 if(level>0.){
  vec2 q=offset/span;
  vec2 a=q-nodes, b=q+nodes;
  float left=1./(1.+spread*dot(a,a)), right=1./(1.+spread*dot(b,b));
  float field=(left+right)*gain;
  field*=mix(1.,.40+.66*field*field,homeAdapt.x);
  // Bias the direction towards the nearer emitter in a long room, but
  // retain the smooth sum of both pools, including at their crossover.
  vec2 aim=nodes*span*(3.*(left-right)/(left+right))-offset;
  vec3 dir=normalize(vec3(aim.x,homeLampShape.x-p.y,aim.y));
  float wrap=mix(homeLampShape.y,1.,smoothstep(-.25,1.,dot(n,dir)));
  // Grade the foot of vertical surfaces and inside corners in metres.
  // Horizontal floors already have wall and furniture contact maps.
  vec2 edge=span-abs(offset);
  float corner=1.-smoothstep(0.,.54,max(edge.x,edge.y));
  float foot=1.-smoothstep(0.,.52,p.y);
  float cove=smoothstep(2.14,2.72,p.y);
  wrap*=1.-.32*homeAdapt.x*cove*(1.-abs(n.y));
  wrap*=1.-homeLampShape.w*((foot+.48*corner)*(1.-abs(n.y))+max(-n.y,0.));
  light=homeLampColor*(level*field*wrap);
  // Bounded desk-lamp bounce, clipped by the very same room test.
  vec4 accent=homeAccent[int(id)];
  if(accent.w>0.){
   vec3 l=accent.xyz-p;
   float d=dot(l,l);
   float facing=max(dot(l,n)*inversesqrt(.008+d),0.);
   light+=level*vec3(1.15,.56,.19)*accent.w*(.12+.88*facing)*
    (1.-smoothstep(.18,1.72,d))/(.21+d);
  }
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
 // Outside the fence, let moving residents pick up the pavement's cool
 // bounce and the pair of lanterns at the gate. No extra scene lights.
 vec2 beyond=abs(p.xz-vec2(9.9,7.7))-vec2(16.07,10.47);
 if(max(beyond.x,beyond.y)>-1.15&&homeAdapt.x>.33){
  vec2 gate=p.xz-vec2(12.18,18.17);
  float warm=1.-smoothstep(.34,7.8,dot(gate,gate));
  return (vec3(.19,.24,.34)+vec3(.94,.54,.21)*warm)*
    smoothstep(.33,.98,homeAdapt.x)*(.74+.26*n.y);
 }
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
// Two entry sconces wash the outside face only, never the hall.
if(housePosition.z>12.53 && housePosition.z<12.57 && houseNormal.z>.5 && abs(housePosition.x-12.18)<2.){
 vec2 d=vec2(abs(housePosition.x-12.18)-.97,(housePosition.y-1.77)*.71);
 houseFlux+=vec3(2.86,1.39,.42)*smoothstep(.33,.98,homeAdapt.x)*exp(-6.*dot(d,d));
}
// r160 defaults untextured trim, ceilings and imported materials to the
// full studio environment. Keep their original daytime and artist settings.
#if defined(USE_ENVMAP) && defined(STANDARD) && defined(ENVMAP_TYPE_CUBE_UV)
 float indirectGain=1.-homeAdapt.y*smoothstep(.09,.64,envMapIntensity);
 iblIrradiance*=indirectGain;
 radiance*=indirectGain;
 #ifdef USE_CLEARCOAT
  clearcoatRadiance*=indirectGain;
 #endif
#endif
// Only the bounced share goes through the existing contact AO map.
irradiance+=homeLampShape.z*houseFlux;
reflectedLight.directDiffuse+=(1.-homeLampShape.z)*houseFlux*BRDF_Lambert(material.diffuseColor);
${end}`;

// Reuse the per-room AO texture already sampled by the floor shader. Keep
// its wall mask pristine so dragging, stacking and removing items never
// accumulates dark marks. Only rebuild the tiles touched by a layout edit.
function shadeFloor(tile,objects){
 const {tex,base,bounds:[x,z,X,Z]}=tile;
 const {data,width,height}=tex.image,dx=(X-x)/width,dz=(Z-z)/height;
 const nearby=objects.filter(o=>o.x+o.rx>x&&o.x-o.rx<X&&o.z+o.rz>z&&o.z-o.rz<Z);
 const key=nearby.map(o=>o.key).join(';');
 if(key===tile.key)return;
 tile.key=key;data.set(base);
 for(const o of nearby){
  const u0=Math.max(0,Math.floor((o.x-o.rx-x)/dx)),u1=Math.min(width,Math.ceil((o.x+o.rx-x)/dx));
  const v0=Math.max(0,Math.floor((Z-o.z-o.rz)/dz)),v1=Math.min(height,Math.ceil((Z-o.z+o.rz)/dz));
  const amount=.44*(1-T.MathUtils.smoothstep(o.y,.02,.16));
  for(let v=v0;v<v1;v++){
   const b=Z-(v+.5)*dz-o.z;
   for(let u=u0;u<u1;u++){
    const a=x+(u+.5)*dx-o.x,i=(u+v*width)*4;
    // Rounded, inset footprint with a soft penumbra outside the support.
    const l=Math.max(0,Math.abs(o.c*a+o.s*b)-o.w*.43);
    const r=Math.max(0,Math.abs(o.c*b-o.s*a)-o.d*.43);
    const shade=amount*(1-T.MathUtils.smoothstep(Math.sqrt(l*l+r*r),0,.30));
    data[i]=Math.min(data[i],Math.round(base[i]*(1-shade)));
   }
  }
 }
 tex.needsUpdate=true;
}

export function roomIrradiance(){
 const uniforms={
  homePower0:{value:new T.Vector3()},homePower1:{value:new T.Vector3()},
  homeLampColor:{value:new T.Vector3()},homeLampShape:{value:new T.Vector4()},
  homeAdapt:{value:new T.Vector2()},homeAccent:{value:zones.map(()=>new T.Vector4(0,0,0,0))},
  homeTVTint:{value:new T.Vector3()},homeTVPoint:{value:new T.Vector4(0,0,0,-1)}
 };
 // The existing daylight transition supplies both fades. No new clock,
 // scene objects, passes or shader variants when changing perspective.
 function adapt(night=0,firstBlend=0){
  const dusk=T.MathUtils.clamp(night,0,1);
  const eye=T.MathUtils.clamp(firstBlend,0,1)*(.4+.6*dusk);
  // Warm white balanced against the cool window light, in linear RGB.
  uniforms.homeAdapt.value.set(dusk*(.32+.68*eye),dusk*(.81+.15*eye));
  uniforms.homeLampColor.value.set(1.86+.17*dusk,1.525-.058*dusk,1.17-.19*dusk).multiplyScalar(1-.15*eye*dusk);
  // Virtual height, minimum diffuse wrap, bounced share, contact strength.
  uniforms.homeLampShape.value.set(6.8-2.15*dusk-.88*eye,.65-.135*dusk-.075*eye,
   .30+.22*dusk+.13*eye,.16+.10*dusk+.09*eye);
 }
 adapt();
 const bound=new WeakSet(),floors=new Map();
 function contacts(objects){
  // A fixed number of uniforms; only refresh on layout changes.
  const lamps=uniforms.homeAccent.value;
  for(const v of lamps)v.w=0;
  for(const o of objects){
   if(!o.model||fixtureKind(o.name)!=='lamp')continue;
   const area=lightAreas.find(a=>o.x>=a.left&&o.x<=a.right&&o.z>=a.top&&o.z<=a.bottom);
   if(area&&!lamps[area.i].w)lamps[area.i].set(o.x,o.y+o.h*.79,o.z,.58);
  }
  const supports=objects.filter(o=>o.model&&o.h>.07&&o.y<.16).map(o=>({
   ...o,key:[o.x,o.y,o.z,o.w,o.d,o.yaw].join(','),
   rx:.30+.43*(Math.abs(o.c)*o.w+Math.abs(o.s)*o.d),
   rz:.30+.43*(Math.abs(o.s)*o.w+Math.abs(o.c)*o.d)
  }));
  for(const tile of floors.values())shadeFloor(tile,supports);
 }
 function bind(mat,door){
  if(!mat?.isMeshStandardMaterial||bound.has(mat))return;
  door=door||mat.userData?.homeReveal===true;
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
  mat.customProgramCacheKey=()=>key+(shared?'/surface-a8':mr?'/mr-rg8':'')+'/indoor-diffuse-v2'+(door?'/leaf':'');
  mat.needsUpdate=true;
 }
 function attach(root){
  root.traverse(o=>{
   if(!o.isMesh)return;
   const tex=o.userData.contact;
   if(tex?.isDataTexture&&o.material.aoMap===tex){
    const room=rooms.find(({bounds:[x,z,X,Z]})=>o.position.x>x&&o.position.x<X&&o.position.z>z&&o.position.z<Z);
    if(room&&floors.get(room.id)?.tex!==tex)floors.set(room.id,{tex,base:tex.image.data.slice(),bounds:room.bounds,key:''});
   }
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
 return {attach,update,screen,adapt,contacts};
}
