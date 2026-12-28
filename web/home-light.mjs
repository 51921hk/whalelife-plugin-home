/*! SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import * as T from './vendor/three.mjs';
import {sampleSky} from './sky.mjs';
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
// Display preference only. Never change a circuit, schedule, shared save or clock.
const nightKey='home-night-brightness-v1';
export function nightSetting(control,host,changed){
 const normalize=v=>v==='standard'||v==='bright'?v:'dim';
 const read=()=>{
  try{control.value=normalize(host.localStorage.getItem(nightKey))}catch{control.value='dim'}
 };
 const sync=e=>{if(!e.key||e.key===nightKey){read();changed()}};
 const save=()=>{
  control.value=normalize(control.value);
  try{host.localStorage.setItem(nightKey,control.value)}catch{}
  changed();
 };
 read();
 control.addEventListener('change',save);
 host.addEventListener('storage',sync);
 return {get boost(){return control.value==='bright'?1:control.value==='standard'?.48:0},
  dispose(){control.removeEventListener('change',save);host.removeEventListener('storage',sync)}};
}

// Start a reversal at the last displayed value, even during a weather blend.
export function eyeAdaptation(initial=0){
 let target=initial,from=initial,start=-Infinity,value=initial;
 return {sample(time,to){
  if(target!==to){from=value;target=to;start=time}
  const t=clamp((time-start)/410,0,1);
  value=lerp(from,target,t*t*(3-2*t));
  return value;
 },get pending(){return value!==target}};
}

export function lightBalance(day,eye,boost){
 const night=1-T.MathUtils.smoothstep(day,.11,.54);
 return {
  night,exposure:.94+.06*day+night*(.137*boost-.083*eye),
  ambient:1-night*(.42+.25*eye-.32*boost),
  fill:1-night*(.62+.16*eye-.30*boost),
  rim:1-night*(.36+.16*eye-.22*boost),
  reflection:(.13+.32*day)*(1-night*(.48+.24*eye-.36*boost))
 };
}

function windowGlaze(glass){
 // A very faint grazing reflection sampled from the interior side of
 // the pane. The existing room shader supplies the actual switch levels.
 const amount={value:0};
 glass.onBeforeCompile=shader=>{
  shader.uniforms.homeGlaze=amount;
  shader.fragmentShader='uniform float homeGlaze;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
   float glancing=1.-saturate(dot(normal,normalize(vViewPosition)));
   vec3 bounce=homeFill(housePosition+.14*houseNormal,houseNormal);
   outgoingLight+=homeGlaze*bounce*(.045+.25*glancing*glancing);
   diffuseColor.a+=.21*glancing*glancing;
   // The street-facing surface catches a little sky above the distant
   // roofline. Preserve sightlines from the rooms and the overhead plan.
   if(!isOrthographic && dot(housePosition.xz-vec2(9.9,6.18),houseNormal.xz)>5.9){
    vec3 toGlass=normalize(housePosition-cameraPosition);
    float band=smoothstep(-.05,.36,toGlass.y+.035*sin(8.*toGlass.x+13.*toGlass.z));
    vec3 sky=mix(vec3(.15,.226,.291),vec3(.037,.056,.115),homeGlaze);
    outgoingLight=mix(outgoingLight,sky*(.55+band),.78);
    diffuseColor.a+=.16+.17*band-.11*homeGlaze;
   }
   #include <opaque_fragment>`);
 };
 glass.customProgramCacheKey=()=>'home-window-v2';
 return amount;
}

// Map the local solar altitude onto the established interior palette.
// Keep manual time presets and independent room circuit controls intact.
export function solarLighting(h,state,switchMode,weather,real){
 const y=state.sun[1],rising=h<12;
 const segment=(a,b,c,d)=>lerp(c,d,clamp((y-a)/(b-a),0,1));
 const solarHour=rising?
  (y<.16?segment(-.21,.16,5,6.8):segment(.16,.9,6.8,12)):
  (y<.06?segment(-.21,.06,20,18.15):y<.46?segment(.06,.46,18.15,16.6):segment(.46,.9,16.6,14));
 // At high noon and in deep night keep the clock palette. Blend it in
 // at the shoulders to avoid a second dusk after an early winter sunset.
 const useClock=Math.max(1-T.MathUtils.smoothstep(y,-.45,-.21),T.MathUtils.smoothstep(y,.46,.65));
 const v=lightingAt(real?lerp(solarHour,h,useClock):h,switchMode,weather);
 const source=y>-.09?state.sun:state.moon;
 if(source===state.sun||source[1]>.065){
  v[0]=source[0];v[1]=Math.max(.105,source[1]);v[2]=source[2];
 }else{
  const len=Math.hypot(...v.slice(0,3));
  for(let i=0;i<3;i++)v[i]/=len;
 }
 if(real&&y>-.21){
  const sun=T.MathUtils.smoothstep(y,-.15,.08);
  const warm=new T.Color(rising?0xffce8f:0xff9e64).lerp(new T.Color(0xfff5e9),T.MathUtils.smoothstep(y,.06,.67)).toArray();
  const power=(weather==='sun'?1:.44)*sun;
  for(let i=0;i<3;i++)v[9+i]=lerp(v[9+i],warm[i],power);
 }
 return v;
}

export function daylightRig({stage,courtyard,renderer,sun,sky,soft,fill,glass,ground,palette,tiles,furnishings,cache,interior,vista,render}){
 let from=null,to=null,current=null,start=0,pending=false,lastShadow=-Infinity,mode='real',switchMode='auto',lastKey='',lastPaint=-Infinity;
 let weather='sun',hour=12,inside=false;
 // Share a single eased weather sample with every shader, including during a
 // reversal or a minute tick. Do not blend discrete weather in the scheduler.
 let duration=1000,weatherEnd=0,shadowShift=true;
 const visual={sun:1,cloud:0,rain:0,snow:0};
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 const setting=nightSetting(document.getElementById('home-night'),window,render);
 const view=eyeAdaptation(),level=eyeAdaptation(setting.boost),glaze=windowGlaze(glass);
 const moon=new T.Color(0xaac6ff),floorSky=new T.Color(0x849ac2);
 const backdrop=skyBackdrop(stage);
 function select(nextMode=mode,nextSwitch=switchMode,initial=false,skyType=weather){
  const changed=weather!==skyType;
  weather=skyType;
  mode=nextMode;switchMode=nextSwitch;
  const date=new Date(),h=homeHour(mode,date),key=[mode,date.toDateString(),Math.floor(h*60),switchMode,weather].join('/');
  if(key===lastKey)return;lastKey=key;
  const state=sampleSky(date,mode,h);
  hour=h;to=solarLighting(h,state,switchMode,weather,mode==='real');
  to.push(+(weather==='sun'),...state.sun,...state.moon,state.illumination,
   +(weather==='cloud'),+(weather==='rain'),+(weather==='snow'));
  from=current?.slice()||to.slice();start=performance.now();pending=true;
  shadowShift=!current||Math.hypot(from[0]-to[0],from[1]-to[1],from[2]-to[2])>.00001;
  if(initial||!current||reduced.matches)weatherEnd=0;
  else if(changed)weatherEnd=start+2800;
  duration=weatherEnd>start?weatherEnd-start:1000;
  if(initial||!current||reduced.matches)start-=duration;
 }
 function apply(time,az=0,first=false){
  const switchView=first!==inside;
  if(switchView){inside=first;cache.invalidate()}
  const adjusting=view.pending||level.pending;
  const eye=view.sample(time,+first),boost=level.sample(time,setting.boost);
  if(!pending&&!switchView&&!adjusting&&!view.pending&&!level.pending){backdrop.stars(az);return false}
  const raw=reduced.matches?1:clamp((time-start)/duration,0,1);
  if(pending&&!switchView&&!adjusting&&raw<1&&time-lastPaint<32)return true;
  lastPaint=time;
  if(pending){
   const t=raw*raw*(3-2*raw);
   current=raw===1?to:to.map((v,i)=>lerp(from[i],v,t));
   visual.sun=current[24];visual.cloud=current[32];visual.rain=current[33];visual.snow=current[34];
  }
  const [dx,dy,dz,key,ambient,rim,bounce,day]=current;
  const light=lightBalance(day,eye,boost),night=light.night;
  if(pending){
   sun.position.set(dx,dy,dz).setLength(23).add(sun.target.position);sun.intensity=key;sun.color.fromArray(current,9);
   sky.color.fromArray(current,12);
   sky.groundColor.setHex(0xc1ac98).lerp(floorSky,night);
   fill.color.setHex(0xffcf96).lerp(moon,night);
   glass.color.fromArray(current,15);
   backdrop.paint(current,day,az,current[24]);
   ground.material.opacity=.025+.085*day;
   if(shadowShift&&(time-lastShadow>=230||raw===1)){renderer.shadowMap.needsUpdate=true;lastShadow=time}
  }
  sky.intensity=ambient*light.ambient;soft.intensity=rim*light.rim;
  fill.intensity=bounce*light.fill;
  glass.opacity=lerp(.16+.17*(1-day),.055+.07*night,eye);
  glaze.value=night*eye;
  renderer.toneMappingExposure=light.exposure;
  interior.adapt(night,eye);
  courtyard.daylight(day,visual,vista.field,first?eye:0);
  vista.update(first,day,hour,visual,night,{sun:current.slice(25,28),moon:current.slice(28,31),illumination:current[31]});
  // Three r160 applies environment gains per material.
  furnishings.setReflection(light.reflection);
  palette.setDaylight(day,night,eye,boost);
  for(const tile of tiles.values())tile.material.envMapIntensity=palette.finish(tile.material.name).envMapIntensity;
  cache.refreshLayers();
  pending=raw<1;return pending||view.pending||level.pending;
 }
 return {select,apply,visual,dispose(){setting.dispose();vista.dispose();courtyard.dispose?.()}};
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
