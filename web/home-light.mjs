/*! SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import * as T from './vendor/three.mjs';
import {homeHour,fixtureKind} from './home-period.mjs';
const clamp=T.MathUtils.clamp,lerp=T.MathUtils.lerp;
// Unitless intensities, window key direction in metres, and linear RGB colors.
// Real time interpolates between these same looks, including across midnight.
const looks=[
 [0, -9,9,-13, .21,.43,.08,.30,.09,1, '#a9c7ff','#9bb5e9','#36465e','#35445e','#1d2536'],
 [5,-12,5,-9, .19,.48,.11,.31,.10,.87,'#b1bedc','#b9b5cf','#59637e','#494f68','#272940'],
 [6.8,16,4,-8, 1.85,.94,.27,.23,.57,.10,'#ffd4a5','#ffe4cd','#f4cda9','#fff3dc','#d6bcae'],
 [10,11,14,5, 2.12,1.04,.34,.19,.92,0,'#ffefdb','#e9f3ff','#d9e4e5','#fff8e9','#c8dadd'],
 [14,-7,17,11, 2.30,1.10,.36,.18,1,0,'#fff4e6','#e5f1ff','#d6e7eb','#fffbeF','#c3d6da'],
 [16.6,-15,8,7, 1.89,.93,.28,.23,.72,0,'#ffdfbd','#f5e2cc','#e9d6bd','#fff0d8','#c7b9bb'],
 [18.15,-18,3,4, 1.06,.68,.18,.28,.36,.80,'#ffad75','#e1c5cc','#eaa980','#ffdbad','#87748d'],
 [20,-14,5,-7, .19,.47,.10,.29,.11,1,'#afc7ee','#b1b5d9','#555975','#5c5269','#282942'],
 [22.5,-9,9,-13, .21,.43,.08,.30,.09,1,'#a9c7ff','#9bb5e9','#36465e','#35445e','#1d2536'],
 [24,-9,9,-13, .21,.43,.08,.30,.09,1,'#a9c7ff','#9bb5e9','#36465e','#35445e','#1d2536']
].map(([hour,...v])=>({hour,values:[...v.slice(0,9),...v.slice(9).flatMap(s=>new T.Color(s).toArray())]}));
export function lightingAt(hour,switchMode,weather='sun'){
 const i=looks.findIndex(k=>k.hour>hour),a=looks[Math.max(0,i-1)],b=looks[i]||looks.at(-1);
 const t=T.MathUtils.smoothstep(hour,a.hour,b.hour),v=a.values.map((x,j)=>lerp(x,b.values[j],t));
 if(switchMode!=='auto')v[8]=switchMode==='on'?1:0;
 const style=({cloud:[.48,1.05,'#ccd4d5','#94a7b1'],rain:[.32,.92,'#94b6d0','#52718b'],snow:[.66,1.18,'#e0f3ff','#a7c1d6']})[weather];
 if(style){
  const [gain,ambient,sky,edge]=style;
  v[3]*=gain;v[4]*=ambient;v[6]*=.86;
  const blend=(offset,color,n)=>{
   const c=new T.Color(color).toArray();
   for(let j=0;j<3;j++)v[offset+j]=lerp(v[offset+j],c[j],n);
  };
  blend(9,sky,.57);blend(12,sky,.20);blend(15,edge,.29);
  blend(18,sky,.065+.6*v[7]);blend(21,edge,.075+.65*v[7]);
 }
 return v;
}
// A single background layer sits behind the alpha WebGL canvas, never on the floor.
function skyBackdrop(stage){
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 const tint=new T.Color();
 let layer,opacity=0,offset='';
 function stars(az){
  if(!opacity)return;
  if(!layer){
   layer=document.createElement('canvas');layer.setAttribute('aria-hidden','true');layer.className='garden-stars';
   Object.assign(layer.style,{position:'absolute',left:'-28px',top:'-16px',width:'calc(100% + 56px)',height:'calc(100% + 32px)',
    pointerEvents:'none',zIndex:'-2',maskImage:'radial-gradient(ellipse 58% 60% at center,transparent 59%,black 95%)'});
   stage.append(layer);
  }
  const w=stage.clientWidth+56,h=stage.clientHeight+32;
  if(layer.width!==w||layer.height!==h){
   layer.width=w;layer.height=h;
   const g=layer.getContext('2d');let seed=1785;
   const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
   for(let i=0;i<143;i++){
    const x=rand()*w,y=rand()*h,r=.42+rand()**2*1.03;
    g.fillStyle=i%5?'#c9daff':'#ffe3b4';g.globalAlpha=.18+rand()*.52;
    g.beginPath();g.arc(x,y,r,0,2*Math.PI);g.fill();
   }
  }
  const next=reduced.matches?'none':'translate('+Math.round(24*Math.sin(az))+'px,'+Math.round(11*Math.cos(az))+'px)';
  if(next!==offset){layer.style.transform=next;offset=next}
 }
 return {stars,paint(colors,day,az,starsAmount){
  const hex=i=>'#'+tint.fromArray(colors,i).getHexString();
  stage.style.backgroundImage='radial-gradient(ellipse 76% 78% at 50% 47%, '+hex(18)+' 10%, '+hex(21)+' 100%)';
  stage.closest?.('.viewer')?.style.setProperty('--studio-sky',stage.style.backgroundImage);
  stage.classList.toggle('low-sky',day<.45);
  opacity=starsAmount*(1-T.MathUtils.smoothstep(day,.09,.30));
  stars(az);
  if(layer)layer.style.opacity=String(opacity);
 }};
}
export function daylightRig({stage,courtyard,renderer,sun,sky,soft,fill,glass,ground,palette,tiles,furnishings,cache,x,z}){
 let from=null,to=null,current=null,start=0,pending=false,lastShadow=-Infinity,mode='real',switchMode='auto',lastKey='',lastPaint=-Infinity;
 let weather='sun';
 const backdrop=skyBackdrop(stage);
 function select(nextMode=mode,nextSwitch=switchMode,initial=false,skyType=weather){
  weather=skyType;
  mode=nextMode;switchMode=nextSwitch;
  const h=homeHour(mode),key=[mode,Math.floor(h*60),switchMode,weather].join('/');
  if(key===lastKey)return;lastKey=key;
  to=lightingAt(h,switchMode,weather);to.push(weather==='sun'?1:0);from=current?.slice()||to.slice();start=performance.now();pending=true;
  if(initial||!current)start-=1000;
 }
 function apply(time,az=0){
  if(!pending){backdrop.stars(az);return false}
  const raw=clamp((time-start)/1000,0,1);
  if(raw<1&&time-lastPaint<32)return true;
  lastPaint=time;const t=raw*raw*(3-2*raw);
  current=to.map((v,i)=>lerp(from[i],v,t));
  const [dx,dy,dz,key,ambient,rim,bounce,day]=current;
  sun.position.set(dx,dy,dz).setLength(23).add(sun.target.position);sun.intensity=key;sun.color.fromArray(current,9);
  sky.intensity=ambient;sky.color.fromArray(current,12);soft.intensity=rim;
  fill.intensity=bounce;
  glass.color.fromArray(current,15);glass.opacity=.19+.32*(1-day);
  backdrop.paint(current,day,az,current[24]);
  courtyard.daylight(day);
  ground.material.opacity=.025+.085*day;
  renderer.toneMappingExposure=.94+.06*day;
  // Room lamps and emissive fixtures follow the six independent circuits.
  furnishings.setReflection(.13+.32*day);
  palette.setDaylight(day);
  for(const tile of tiles.values())tile.material.envMapIntensity=palette.finish(tile.material.name).envMapIntensity;
  cache.refreshLayers();
  if(time-lastShadow>=230||raw===1){renderer.shadowMap.needsUpdate=true;lastShadow=time}
  pending=raw<1;return pending;
 }
 return {select,apply};
}

// Only run when a luminous model is first decoded. Reuse each mesh's original
// material pass and texture. The laptop's low keyboard deck tells us which
// side of the elevated panel is the display, including mirrored imports.
export function bindFixture(model,kind,level={value:0}){
 if(!kind)return;
 const {template,dimensions:{width,height,depth}}=model;template.updateMatrixWorld(true,true);
 const v=new T.Vector3(),normal=new T.Vector3(),normalMatrix=new T.Matrix3();
 const top=new T.Vector3(),bottom=new T.Vector3();let nt=0,nb=0;
 if(kind==='screen')template.traverse(m=>{
  if(!m.isMesh)return;
  const p=m.geometry.attributes.position,skip=Math.max(1,Math.floor(p.count/2500));
  for(let i=0;i<p.count;i+=skip){
   v.fromBufferAttribute(p,i).applyMatrix4(m.matrixWorld);
   if(v.y>height*.45){top.add(v);nt++}
   else if(v.y<height*.18){bottom.add(v);nb++}
  }
 });
 const face=bottom.divideScalar(nb||1).sub(top.divideScalar(nt||1));face.y=0;
 if(face.length()<Math.max(width,depth)*.08)face.set(width>=depth?0:1,0,width>=depth?1:0);else face.normalize();
 const side=new T.Vector3(face.z,0,-face.x),span=Math.abs(side.x)*width+Math.abs(side.z)*depth;
 const visited=new Set();
 template.traverse(m=>{
  if(!m.isMesh)return;
  const p=m.geometry.attributes.position,n=m.geometry.attributes.normal,data=new Uint8Array(p.count);
  normalMatrix.getNormalMatrix(m.matrixWorld);
  for(let i=0;i<p.count;i++){
   v.fromBufferAttribute(p,i).applyMatrix4(m.matrixWorld);const h=v.y/height;
   let mask=T.MathUtils.smoothstep(h,.49,.70);
   if(kind==='screen'){
    const facing=n?normal.fromBufferAttribute(n,i).applyNormalMatrix(normalMatrix).dot(face):1;
    const u=Math.abs(side.dot(v))/span;
    mask=T.MathUtils.smoothstep(h,.17,.25)*(1-T.MathUtils.smoothstep(h,.93,.985))*
      (1-T.MathUtils.smoothstep(u,.41,.48))*T.MathUtils.smoothstep(facing,.27,.70);
   }
   data[i]=Math.round(255*mask);
  }
  m.geometry.setAttribute('fixtureGlow',new T.BufferAttribute(data,1,true));
  for(const material of [].concat(m.material)){
   if(!material.isMeshStandardMaterial||visited.has(material))continue;visited.add(material);
   const previous=material.onBeforeCompile,key=material.customProgramCacheKey();
   material.onBeforeCompile=function(s,...args){
    previous.call(this,s,...args);s.uniforms.homeLamp=level;
    s.vertexShader='attribute float fixtureGlow; varying float litPart;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nlitPart=fixtureGlow;');
    s.fragmentShader='uniform float homeLamp; varying float litPart;\n'+s.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=homeLamp*litPart*'+(kind==='screen'?'(vec3(.11,.23,.32)+diffuseColor.rgb*.48)':'(vec3(.82,.48,.20)*(.45+.55*diffuseColor.rgb))')+';');
   };
   material.customProgramCacheKey=()=>key+'/home-fixture/'+kind;
  }
 });
}
// A laptop or lamp may be placed in multiple rooms. Share vertex masks,
// texture maps and the shader program, but give each placement its own uniform.
export function fixtureMaterials(root,level){
 const copies=new Map();
 function local(src){
  if(!src.isMeshStandardMaterial)return src;
  if(!copies.has(src)){
   const mat=src.clone();
   mat.customProgramCacheKey=src.customProgramCacheKey;
   mat.onBeforeCompile=function(shader,...args){
    src.onBeforeCompile.call(this,shader,...args);
    shader.uniforms.homeLamp=level;
   };
   copies.set(src,mat);
  }
  return copies.get(src);
 }
 root.traverse(mesh=>{
  if(mesh.isMesh)mesh.material=Array.isArray(mesh.material)?mesh.material.map(local):local(mesh.material);
 });
 return [...copies.values()];
}
export {fixtureKind};
