/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {awake,checkpoint,slice,progress} from './home-runtime.mjs';
import * as T from './vendor/three.mjs';
import {greetings} from './weather-panel.mjs';
import {patio} from './patio.mjs';
import {width,depth,ceiling,walls,wallsWith,rooms,doorLeaves,wallSections} from './house.mjs';

import {architecturalMaterials,floorContactMap} from './architectural-materials.mjs';
import {roomFrame,batchWalls} from './room-frame.mjs';
import {rigSource as classicSource} from './classic-guest-model.mjs';
import {residentModel as classicModel} from './classic-resident-model.mjs';
import {precisionBand,precisionUrls,bestLevel,eyeRange} from './precision-policy.mjs';
import {rigSource} from './guest-model.mjs';
import {hasPack} from './display-model.mjs';
import {original,recovery,conserve,requestRecovery,warmModel,retireUploads} from './model-cache.mjs';
import {legPrograms} from './wear.mjs';
import {residentModel} from './resident-model.mjs';
import {doorLibrary} from './door-craft.mjs';
import {buildCourtyard,shadowCatcher,yard} from './courtyard.mjs';
import {daylightRig} from './home-light.mjs';
import {createVista} from './vista.mjs';
import {streetName} from './street-map.mjs';
import {zoneLighting} from './zone-light.mjs';
import {roomIrradiance} from './room-irradiance.mjs';

import {wallInk} from './material-samples.mjs';
import {projectScreen,televisionSurface} from './tv-panel.mjs';
import {playerTalk} from './player-talk.mjs';
import {fixtureHit} from './vending.mjs';
import {firstPerson} from './first-person.mjs';
import {middlePan} from './pointer.mjs';
import {furnitureScene} from './furniture-view.mjs';

// Lossless renders of the deterministic door canvases. Keep
// the original generators as a fallback, including browsers without bitmaps.
function finishes(){
 const jobs=[];
 function paint(id,draw){
  if(!hasPack)return draw();
  const tex=new T.Texture();tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;
  jobs.push((async()=>{
   try{
    const reply=await fetch('./starter/art'+id+'.bin?v=1');
    if(!reply.ok)throw Error();
    const image=await createImageBitmap(await reply.blob(),{colorSpaceConversion:'none',imageOrientation:'flipY'});
    tex.image=image;tex.flipY=false;
   }catch{tex.image=draw().image}
   tex.needsUpdate=true;
  })());
  return tex;
 }
 return {paint,ready:()=>Promise.all(jobs)};
}

function surface(color,roughness=.88){return new T.MeshStandardMaterial({color,roughness})}
export {readWindowLight} from './architectural-materials.mjs';
function orbitStart(){
 try{
  const saved=JSON.parse(localStorage.getItem('home-camera-3d'));
  if(saved&&[saved.az,saved.el,saved.zoom,saved.focusX,saved.focusZ].every(Number.isFinite))
   return {...saved,el:T.MathUtils.clamp(saved.el,.25,1.48),zoom:T.MathUtils.clamp(saved.zoom,.68,5)};
 }catch{}
 return {az:.30,el:.87,zoom:1,focusX:width/2,focusZ:depth/2};
}
function orbitHeight(ratio,az,el){
  const c=Math.abs(Math.cos(az)),s=Math.abs(Math.sin(az));
  const spanX=c*yard.w+s*yard.d,spanD=s*yard.w+c*yard.d;
  // Leave breathing room at the four rounded edges even when viewed diagonally.
  return Math.max((spanD*Math.sin(el)+Math.max(1.3,ceiling*Math.cos(el))+.8)*1.10,(spanX+.65)*1.09/ratio);
}
// Start with one appropriate rig, not a full-detail download followed by a
// second load for the default wide shot. Actual visibility is known at draw.
function openingLevel(row,scale){
 const {az,el,zoom}=orbitStart(),stage=document.getElementById('stage');
 const ratio=(stage?.clientWidth||innerWidth)/(stage?.clientHeight||innerHeight);
 const span=orbitHeight(ratio,az,el)*Math.min(1,ratio)/zoom;
 return bestLevel(precisionBand(span/(scale||1),false),false,precisionUrls(row));
}
export function earlySource(house){
 // Overlap rig preparation with architecture. Under pressure, wait for
 // the primary upload fence before preparing the second original.
 const source=rigSource(openingLevel),jobs=new Map();
 const start=guest=>{
  if(!awake()||jobs.has(guest))return;
  const task=source.fit(guest);
  jobs.set(guest,task);
  task.catch(()=>jobs.delete(guest));
 };
 if(!['pair','primary'].includes(document.documentElement.dataset.classic))start(false);
 if(!conserve||!original)house.ready.then(()=>{if(house.state().visible&&document.documentElement.dataset.classic!=='pair')start(true)}).catch(()=>{});
 return {current:()=>house.state().cfg,fit(guest){
  const task=jobs.get(guest);jobs.delete(guest);
  return task||source.fit(guest);
 }};
}
export function studio(stage,look,controls,toggleDoor,baked,residentSample,lights,peopleManager,source=rigSource(openingLevel)){
 const renderer=new T.WebGLRenderer({antialias:!recovery,alpha:true,powerPreference:'high-performance'});
 let retrying=false;
 function lostAtBoot(){
  if(retrying||recovery||!awake()||document.documentElement.dataset.homeState!=='loading')return false;
  try{if(!requestRecovery(sessionStorage))return false}catch{return false}
  retrying=true;
  progress(original?'正在逐项重新载入原图…':'显存紧张，正在以轻量贴图重新载入…',1);location.reload();
  return true;
 }
 renderer.domElement.addEventListener('webglcontextlost',lostAtBoot,{once:true});
 renderer.setPixelRatio(Math.min(recovery?1:1.5,devicePixelRatio||1));renderer.shadowMap.enabled=true;renderer.shadowMap.autoUpdate=false;renderer.shadowMap.type=T.PCFShadowMap;renderer.outputColorSpace=T.SRGBColorSpace; renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.0;
 stage.append(renderer.domElement);
 const sc=new T.Scene(),orbit=new T.OrthographicCamera(-8,8,5,-5,.1,95);
 let cam=orbit;
 const materials={wall:surface('#f7e7cf',1),cut:surface(wallInk,1),base:surface('#a38b70'),edge:surface('#d2bea0'),trim:surface('#d7c9b4'),oak:surface('#c4a283'),inset:surface('#d4b695'),frame:surface('#a89880'),brass:surface('#ad905f',.48),glass:new T.MeshPhysicalMaterial({color:'#b8d6d4',roughness:.16,clearcoat:.6})};
 const plinth=surface('#e4c8a2',1),pencil=surface('#b58b68',1);
 const wallBase=[plinth,plinth,pencil,plinth,plinth,plinth];
 // The wall box and its ink cap share a top face. Keep the ink in front at distant zooms.
 Object.assign(materials.cut,{polygonOffset:true,polygonOffsetUnits:-4});
 materials.glass.transparent=true;materials.glass.opacity=.2;materials.glass.depthWrite=false;
 // Window trim is recessed 5.7 cm inside the jamb. Sample on its facing side.
 materials.frame.userData.homeReveal=true;
 const geo=new T.BoxGeometry(1,1,1);
 const mesh=(g,x,y,z,w,h,d,mat)=>{if(w<=.001||h<=.001||d<=.001)return;const m=new T.Mesh(geo,mat);m.position.set(x,y,z);m.scale.set(w,h,d);m.castShadow=mat!==materials.glass;m.receiveShadow=true;g.add(m);return m};
 const ground=shadowCatcher();sc.add(ground);
 const house=new T.Group(),floorGroup=new T.Group(),wallGroup=new T.Group();sc.add(house);house.add(floorGroup,wallGroup);
 const tiles=new Map(),palette=architecturalMaterials(renderer,()=>{cache.invalidate();render()},baked);
 sc.environment=palette.environment;
 const art=finishes(),courtyard=buildCourtyard(palette);sc.add(courtyard.group);
 const garden=patio(sc,look.windows),bubbles=greetings(stage,T.Vector3);
 const motionPref=matchMedia('(prefers-reduced-motion: reduce)');
 let weatherKey='';
 const shadowExtent=Math.ceil(Math.hypot(yard.w/2,yard.d+yard.z-depth/2,ceiling))+.25;
 const sun=new T.DirectionalLight(0xffe4b2,2.4);sun.castShadow=true;sun.shadow.mapSize.setScalar(recovery?1536:2560);Object.assign(sun.shadow.camera,{left:-shadowExtent,right:shadowExtent,top:shadowExtent,bottom:-shadowExtent,near:.5,far:48});sun.shadow.camera.updateProjectionMatrix();sun.shadow.normalBias=.0095;sun.shadow.bias=-.000115;sun.shadow.radius=2.2;
 sun.target.position.set(width/2,0,depth/2);sc.add(sun,sun.target);const sky=new T.HemisphereLight(0xf1f5ff,0xc1ac98,1.2);sc.add(sky);
 const soft=new T.DirectionalLight(0xe5eeff,.32);
 soft.position.set(-3,5,depth+2);soft.target.position.set(width/2,0,depth/2);sc.add(soft,soft.target);
 const fill=new T.DirectionalLight(0xffcf96,0);
 fill.castShadow=true;fill.shadow.mapSize.setScalar(recovery?1024:1920);
 Object.assign(fill.shadow.camera,{left:-shadowExtent,right:shadowExtent,top:shadowExtent,bottom:-shadowExtent,near:.1,far:48});
 fill.shadow.camera.updateProjectionMatrix();fill.shadow.radius=2.6;fill.shadow.normalBias=.0125;fill.shadow.bias=-.00013;
 fill.target.position.set(width/2,0,depth/2);fill.position.set(4,10,7).setLength(23).add(fill.target.position);sc.add(fill,fill.target);
 let mode='full',opened=null,previousKey='',frame=0,visible=true;
 const targetX=width/2,targetZ=depth/2;
 let {az,el,zoom,focusX,focusZ}=orbitStart(),lastAnchor={x:.5,y:.5};
 let watching=null,returnView=null,cameraDirty=false,companion=null,sofa=null;
 const interior=roomIrradiance();
 function saveCamera(){
  if(!cameraDirty)return;try{localStorage.setItem('home-camera-3d',JSON.stringify(returnView||{az,el,zoom,focusX,focusZ}));cameraDirty=false}catch{}
 }
 window.addEventListener('pagehide',saveCamera);document.addEventListener('visibilitychange',()=>{if(document.hidden)saveCamera()});
 function restoreView(){
  if(returnView){({focusX,focusZ,az,el,zoom,lastAnchor}=returnView);returnView=null}
  watching=null;companion=null;walk.watch(null);render();
 }
 function faceScreen(id,toggle=false){
  if(walk.active){
   walk.watch(toggle&&walk.focused?null:furnishings.tvScreen(id));
   return;
  }
  if(!returnView)returnView={focusX,focusZ,az,el,zoom,lastAnchor};
  watching={id,ready:false};render();
 }
 function aimAtScreen(pose){
  focusX=pose.center.x;focusZ=pose.center.z;az=Math.atan2(pose.normal.x,pose.normal.z);
  el=T.MathUtils.clamp(Math.asin(pose.normal.y)+.07,.055,1.3);zoom=1;lastAnchor={x:.5,y:.5};
  Object.assign(watching,{ready:true,height:pose.center.y,width:2*pose.right.length(),tall:2*pose.up.length(),range:Math.min(3.2,Math.max(.6,pose.right.length()*2.25))});
 }
 function drawFloors(){
  floorGroup.clear();
  mesh(floorGroup,targetX,-.21,targetZ,width+.36,.23,depth+.36,materials.base);
  mesh(floorGroup,targetX,-.075,targetZ,width+.36,.09,depth+.36,materials.edge);
  mesh(floorGroup,targetX,-.027,targetZ,width+.15,.045,depth+.15,materials.trim);
  for(const room of rooms){
   const [x,z,X,Z]=room.bounds,id=look.floors[room.id];
   let tile=tiles.get(room.id);
   if(!tile){
    const geometry=new T.PlaneGeometry(X-x,Z-z),uv=geometry.attributes.uv;
    geometry.setAttribute('uv1',uv.clone());
    for(let k=0;k<uv.count;k++)uv.setXY(k,x+uv.getX(k)*(X-x),-Z+uv.getY(k)*(Z-z));
    tile=new T.Mesh(geometry,palette.finish(id).clone());tile.userData.contact=floorContactMap(room);
    tile.position.set((x+X)/2,.002,(z+Z)/2);tile.rotation.x=-Math.PI/2;tile.receiveShadow=true;
    tiles.set(room.id,tile);
   }else if(tile.material.name!==id){tile.material.dispose();tile.material=palette.finish(id).clone()}
   tile.material.aoMap=tile.userData.contact;floorGroup.add(tile);
  }
  interior.attach(floorGroup);
 }
 const doorCenters=new Map(walls.flatMap(w=>w.holes.filter(h=>h.kind==='door').map(h=>{const mid=(h.a+h.b)/2;return [h.id,{x:w.axis==='x'?mid:w.at,z:w.axis==='x'?w.at:mid}]})));
 const accent=new T.MeshBasicMaterial({color:'#2eaaa0',toneMapped:false});
 const mountDoor=doorLibrary(art.paint);
 const doorParts=new Map(),swings=new Map(),duration=210;
 const doorHitMaterial=new T.MeshBasicMaterial({visible:false});
 function doorFraction(id,time){
  const swing=swings.get(id);
  if(!swing)return opened?.has(id)?1:0;
  const t=T.MathUtils.clamp((time-swing.start)/duration,0,1);
  if(t===1)swings.delete(id);
  return T.MathUtils.lerp(swing.from,swing.to,t*t*(3-2*t));
 }
 function setView(nextMode,nextOpen){
  mode=nextMode;
  if(opened!==nextOpen){
   const time=performance.now(),animate=visible&&opened&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
   for(const {id} of doorLeaves){
    if(animate&&opened.has(id)!==nextOpen.has(id)){
     swings.set(id,{from:doorFraction(id,time),to:nextOpen.has(id)?1:0,start:time});
    }else if(!animate)swings.delete(id);
   }
   opened=nextOpen;renderer.shadowMap.needsUpdate=true;
  }
  render();
 }
 // Open a leaf visually while the resident passes, preserving its saved position.
 let walker=null,occupant=null,second=null,doorEasing=false,previousDoor=0;
 function easedDoor(id,pass,manual,time){
  const state=doorParts.get(id).pivot.userData;
  const target=Math.max(pass,manual);
  const prev=state.fraction??manual,k=Math.min(1,(time-previousDoor)/210);
  state.fraction=prev+Math.sign(target-prev)*Math.min(k,Math.abs(target-prev));
  if(Math.abs(state.fraction-target)>.0001)doorEasing=true;
  return state.fraction;
 }
 function poseDoors(time){
  doorEasing=false;
  const people=[occupant,second];
  for(const [id,{pivot,alongX,sign,swing}] of doorParts){
   const wet=id==='bath'||id==='utility',manual=doorFraction(id,time);
   let open=0;
   for(const p of people){
   if(!p||p.motion==='away')continue;
   const walker=p.motion==='walk'?p:null;
   let pass=0;
   if(walker){
    const {x,z}=doorCenters.get(id);
    pass=T.MathUtils.clamp((1.45-Math.hypot(walker.x-x,walker.z-z))/.65,0,1);
   }
   if(wet){
    const center=doorCenters.get(id);
    // Open before crossing the swept arc and keep the leaf against
    // the jamb until the walker's full clearance disk is past it.
    const distance=Math.hypot(p.x-center.x,p.z-center.z);
    const inside=p.z<center.z,near=inside?1.61:.83;
    pass=distance<near&&(walker||distance<(inside?1.28:.37))?1:0;
    // The vanity is beside the hinge, outside the swing. Walking along
    // that wall after clearing the leaf must not reopen the bathroom.
    if(id==='bath'&&inside&&p.x<pivot.position.x-.40)pass=0;
   }
   if(id==='entry'){
    // Clear the entire inward swing before crossing. A second walker can
    // hold the leaf open, even while the first one is already outside.
    const off=Math.abs(p.x-12.18),inArc=p.z>11.12&&p.z<12.92&&off<.61;
    const approaching=walker&&off<.90&&p.z>10.28&&p.z<13.95;
    pass=inArc||approaching?1:0;
    // Re-entry and invitations can start inside the swept arc.
    if(pass&&inArc&&walker&&pivot.userData.fraction==null)pivot.userData.fraction=1;
   }
   open=Math.max(open,pass);
   }
   // A player holds the doorway while crossing. This is a visual
   // override only, never a change to the saved manual door state.
   if(walk.active){
    const eye=walk.player,center=doorCenters.get(id);
    const along=alongX?eye.x-center.x:eye.z-center.z;
    const across=alongX?eye.z-center.z:eye.x-center.x;
    if(Math.abs(along)<.89&&Math.abs(across)<1.66)open=1;
   }
   const regulated=wet||id==='entry'||walk.active;
   const fraction=regulated?easedDoor(id,open,manual,time):Math.max(open,manual);
   const dynamic=fraction!==manual||swings.has(id)||wet&&doorEasing;
   if(regulated&&pivot.userData.actual!==fraction){pivot.userData.actual=fraction;if(!dynamic)cache.refreshLayers()}
   if(pivot.userData.movingDoor!==dynamic){
    pivot.userData.movingDoor=dynamic;
    cache.refreshLayers();
   }
   const angle=fraction*Math.PI*(regulated?.5:.445),du=sign*Math.cos(angle),dn=swing*Math.sin(angle);
   pivot.rotation.y=-Math.atan2(alongX?dn:du,alongX?du:dn);
  }
  previousDoor=time;
 }
 function buildWalls(){
  doorParts.clear();
  for(const part of wallGroup.children)if(part.userData.finishedWall)part.geometry.dispose();
  wallGroup.clear();
  const sections=[];
  for(const wall of wallsWith(look.windows)){
   const alongX=wall.axis==='x', pos=wall.at-(alongX?targetZ:targetX), toward=alongX?Math.cos(az):Math.sin(az);
   // At sofa height, cut only the walls facing the shared camera. Keep the saved wall preference.
   const cap=walk.active||mode==='full'&&!companion?ceiling:wall.outer?(pos*toward>.04?.39:ceiling):.78;
   sections.push({...wall,cap});
   const {start,end}=wall;
   const strip=(a,bb,low,high,thick,mat,off=0)=>{
    a=Math.max(a,start);bb=Math.min(bb,end);low=Math.max(0,low);high=Math.min(cap,high);if(bb-a<.001||high-low<.001)return;
    const u=(a+bb)/2,n=wall.at+off;return mesh(wallGroup,alongX?u:n,(low+high)/2,alongX?n:u,alongX?bb-a:thick,high-low,alongX?thick:bb-a,mat)
   };
   const solid=(a,bb,low,high)=>{
    if(bb<=a||Math.min(high,cap)<=low)return;
    for(const section of wallSections(wall,a,bb)){
     const faces=Array(6).fill(materials.wall),side=alongX?4:0;
     faces[side]=palette.finish(look.wallFinishes[section.positive]??'ivory');
     faces[side+1]=palette.finish(look.wallFinishes[section.negative]??'ivory');
     const endFace=alongX?0:4;
     faces[endFace]=faces[endFace+1]=palette.finish(look.wallFinishes[section.positive]??look.wallFinishes[section.negative]??'ivory');
     const block=strip(section.a,section.b,low,high>=cap?cap-.01:high,wall.t,faces);if(!block)continue;
     // Map in metres so grain continues across adjacent pieces and around apertures.
     block.userData.finishedWall=true;block.geometry=geo.clone();
     // Drop hidden cross-sections to avoid bright seams between continuous wall faces.
     const covered=u=>u>start&&u<end&&!wall.holes.some(h=>u>h.a&&u<h.b&&low<h.top&&Math.min(high,cap)>h.sill);
     block.geometry.groups=block.geometry.groups.filter(g=>
      !(g.materialIndex===endFace&&covered(section.b+.0001)||g.materialIndex===endFace+1&&covered(section.a-.0001)));
     const {position,normal,uv}=block.geometry.attributes;
     for(let i=0;i<uv.count;i++){
      const u=Math.abs(normal.getX(i))>.5?block.position.z+position.getZ(i)*block.scale.z:block.position.x+position.getX(i)*block.scale.x;
      uv.setXY(i,u,block.position.y+position.getY(i)*block.scale.y);
     }
    }
    if(high>=cap&&low<cap)strip(a,bb,cap-.023,cap,wall.t+.008,materials.cut);
    if(low===0)strip(a,bb,.006,.082,wall.t+.022,wallBase)};
   let cursor=wall.start;
   for(const hole of wall.holes){const {a,b:bb,sill,top}=hole;solid(cursor,a,0,ceiling);cursor=bb;solid(a,bb,top,ceiling);
    if(bb<=start||a>=end)continue;
    if(hole.kind==='window'){
     const active=hole.id===look.windowId,frameMat=active?accent:materials.frame;
     solid(a,bb,0,sill);
     const first=wallGroup.children.length;
     if(sill>=cap&&controls.editing()){
      const mark=mesh(wallGroup,alongX?(a+bb)/2:wall.at,cap+.008,alongX?wall.at:(a+bb)/2,alongX?bb-a:.14,.016,alongX?.14:bb-a,active?accent:materials.frame);
      mark.castShadow=false;
     }
     strip(a-.035,bb+.035,sill-.054,sill+.01,wall.t+.095,materials.oak);
     strip(a,bb,sill+.01,top,.014,materials.glass);for(const u of [a+.023,(a+bb)/2,bb-.023])strip(u-.022,u+.022,sill,top,.066,frameMat);
     strip(a,bb,top-.047,top,.07,frameMat);strip(a,bb,sill+.01,sill+.043,.07,frameMat);
     for(let i=first;i<wallGroup.children.length;i++)wallGroup.children[i].userData.windowId=hole.id;
    }else{
     // Recessed jamb, slim shadow reveal and a warm casing, batched with the wall.
     for(const u of [a,bb-.032]){
      strip(u,u+.032,0,top,wall.t+.037,materials.frame);
      const edge=u===a?u-.038:u+.032;
      strip(edge,edge+.038,0,top+.034,wall.t+.019,materials.oak);
      strip(edge+.013,edge+.025,0,top+.026,wall.t+.026,materials.inset);
     }
     strip(a,bb,top-.036,top,wall.t+.037,materials.frame);
     strip(a,bb,top,top+.034,wall.t+.019,materials.oak);
     strip(a,bb,top+.009,top+.022,wall.t+.026,materials.inset);
     const sign=hole.hinge==='low'?1:-1,u0=sign>0?a+.038:bb-.038,len=bb-a-.083;
     const g=new T.Group();g.userData.doorId=hole.id;wallGroup.add(g);
     g.position.set(alongX?u0:wall.at,0,alongX?wall.at:u0);
     doorParts.set(hole.id,{pivot:g,alongX,sign,swing:hole.swing});
     const doorH=Math.min(top-.045,cap);
     mountDoor(g,hole.id,len,doorH);
     const target=mesh(g,len/2,doorH/2,0,len,doorH,.18,doorHitMaterial);
     target.userData.doorTarget=true;target.castShadow=target.receiveShadow=false;
    }
   }solid(cursor,wall.end,0,ceiling)
  }
  zoning.wallCaps(sections);
  batchWalls(wallGroup);interior.attach(wallGroup);
 }
 function viewHeight(ratio){
  if(watching?.ready)return Math.max(watching.width*1.55/ratio,watching.tall*1.55);
  return orbitHeight(ratio,az,el);
 }
 let warming=true,firstPaint;
 function draw(setup=false){frame=0;if(!awake()||!visible||!stage.isConnected)return;const sw=stage.clientWidth,sh=stage.clientHeight;if(!sw||!sh)return;
  const id=controls.tv.roomId(),screen=id?furnishings.tvScreen(id):null;
  if(companion&&screen&&sofa){
   const f=T.MathUtils.smoothstep((performance.now()-companion.start)/950,0,1),o=companion.from;
   const dx=screen.center.x-sofa.x,dz=screen.center.z-sofa.z,d=Math.max(.5,Math.hypot(dx,dz));
   const angle=Math.atan2(-dx*.66/d-dz*.75/d,-dz*.66/d+dx*.75/d);
   focusX=T.MathUtils.lerp(o.focusX,sofa.x+dx*.48,f);focusZ=T.MathUtils.lerp(o.focusZ,sofa.z+dz*.48,f);
   az=o.az+Math.atan2(Math.sin(angle-o.az),Math.cos(angle-o.az))*f;el=T.MathUtils.lerp(o.el,.31,f);
   zoom=T.MathUtils.lerp(o.zoom,viewHeight(sw/sh)/Math.max(4.05,(d*.75+2.56)/(sw/sh)),f);
   if(f<1)render();
  }
  const playing=controls.tv.describe().state==='playing';

  if(watching&&!watching.ready&&screen&&watching.id===id)aimAtScreen(screen);
  const pixelRatio=renderer.getPixelRatio(),canvas=renderer.domElement;
  if(canvas.width!==Math.floor(sw*pixelRatio)||canvas.height!==Math.floor(sh*pixelRatio))renderer.setSize(sw,sh,false);
  const ratio=sw/sh,v=viewHeight(ratio)/zoom,ht=companion?1.13:watching?.height??.88,range=companion?12:watching?.range??26;
  if(!walk.active){
  Object.assign(cam,{left:-v*ratio/2,right:v*ratio/2,top:v/2,bottom:-v/2});
  cam.position.set(focusX+range*Math.sin(az)*Math.cos(el),ht+range*Math.sin(el),focusZ+range*Math.cos(az)*Math.cos(el));cam.lookAt(focusX,ht,focusZ);cam.updateProjectionMatrix();cam.updateMatrixWorld();
  }
  const key=[walk.active?'eye':mode,!!companion,controls.editing(),Math.sign(Math.cos(az)),Math.sign(Math.sin(az))].join('-');if(key!==previousKey){buildWalls();previousKey=key;renderer.shadowMap.needsUpdate=true}
  if(swings.size)renderer.shadowMap.needsUpdate=true;
  const time=performance.now(),p=residentSample();
  occupant=p;second=peopleManager.sample();walker=p?.motion==='walk'?p:second?.motion==='walk'?second:null;
  const wasSeated=walk.player?.stage==='seated';
  const eye=walk.active?walk.update(time,ratio,[p,second]):null;
  const gateMoving=gate.step(time,eye,p,second);
  // The street is not part of the overhead diorama. Hide the actor subtree,
  // contact shadows and greetings without cancelling the underlying walk.
  const hideFirst=!eye&&outsideDiorama(p),hideSecond=!eye&&outsideDiorama(second);
  if(!wasSeated&&eye?.stage==='seated'&&screen&&playing&&controls.tv.playerViewing())walk.watch(screen);
  const direction=eye?.yaw??az,blending=daylight.apply(time,direction,!!eye);
  const animateSky=!!eye&&!motionPref.matches;
  vista.tick(time*.001,eye,motionPref.matches);
  courtyard.wind(animateSky?time*.001:0,daylight.visual);
  const fading=zoning.step(time,p,playing,screen,sofa);
  if(hovering&&hoverEvent){
   const at=anchor(hoverEvent.clientX,hoverEvent.clientY);
   screenRay.setFromCamera({x:at.x*2-1,y:1-at.y*2},cam);
   if(!Number.isFinite(nearest(screenRay.ray)))hovering=false;
  }
  const centered=p&&residentPoint.set(p.x,1.06,p.z).project(cam);
  const near=(eye?centered&&Math.abs(centered.z)<1&&Math.hypot(p.x-eye.x,p.z-eye.z)<2.6:zoom>=2.7)&&centered&&Math.abs(centered.x)<.64&&Math.abs(centered.y)<.69;
  attention.az=eye&&p?Math.atan2(eye.x-p.x,eye.z-p.z):az;
  attention.el=eye?Math.atan2(cam.position.y-1.18,Math.hypot(eye.x-(p?.x||0),eye.z-(p?.z||0))):el;
  attention.active=!watching&&!controls.editing()&&(near||time<noticedUntil||hovering);
  garden.tick(time,(eye?4.5:v)/renderer.domElement.height,motionPref.matches,daylight.visual);
  const talking=bubbles.show(p,second,cam,sw,sh,!watching&&!companion&&!controls.editing()&&!hideFirst&&!hideSecond,motionPref.matches);
  const main=resident.step(talking?bubbles.pose(p,second):p,time,attention);
  const projected=p&&residentPoint.set(p.x,.75,p.z).project(cam);
  const firstVisible=eye?!!p&&Math.hypot(cam.position.x-p.x,cam.position.z-p.z)>.37:!hideFirst&&projected&&Math.abs(projected.x)<1+2/(v*ratio)&&Math.abs(projected.y)<1+2.4/v;
  if(!firstVisible)resident.actor.visible=false;
  let other=false,otherVisible=false;
  if(second||guest.actor.visible||guestStage.dataset.residentMotion){
   const center=second&&residentPoint.set(second.x,.85,second.z).project(cam);
   otherVisible=eye?!!second&&Math.hypot(cam.position.x-second.x,cam.position.z-second.z)>.37:!hideSecond&&center&&Math.abs(center.x)<1+2/(v*ratio)&&Math.abs(center.y)<1+2.4/v;
   const close=(eye?center&&Math.abs(center.z)<1&&Math.hypot(eye.x-second.x,eye.z-second.z)<2.6:zoom>=2.7)&&center&&Math.abs(center.x)<.64&&Math.abs(center.y)<.69;
   other=guest.step(talking?bubbles.pose(second,p):second,time,{az:eye&&second?Math.atan2(eye.x-second.x,eye.z-second.z):az,el:eye&&second?Math.atan2(cam.position.y-1.05,Math.hypot(eye.x-second.x,eye.z-second.z)):el,active:!watching&&!controls.editing()&&(close||hovering||time<noticedUntil)});
   if(!otherVisible)guest.actor.visible=false;
   const motion=guestStage.dataset.residentMotion||'';
   if(stage.dataset.guestMotion!==motion)stage.dataset.guestMotion=motion;
  }
  const hasResident=main||other,inView=main&&firstVisible||other&&otherVisible;
  resident.projectPhone(cam);guest.projectPhone(cam);
  const view=eye?['eye',sw,sh,cam.fov,cam.position.x,cam.position.y,cam.position.z,eye.yaw,eye.pitch,eye.roll].join('/'):[sw,sh,az,el,zoom,focusX,focusZ,ht,range,v,mode,!!companion].join('/');
  const changed=lastView!==view||renderer.shadowMap.needsUpdate;
  poseDoors(time);
  if(eye)nearTalk.update(time,eye,[p,second],[resident.actor,guest.actor],cam,sw,sh,talking);
  if(changed){furnishings.orient(direction);furnishings.anchorSelection();lastView=view}
  if(setup===true)return;
  if(resident.precision||guest.precision)precisionFrame(p,second,!!eye,v,ratio);
  // A shared player owns the screen independently of either occupant.
  const native=picture.update(!watching&&screen,controls.tv.picture(),cam);
  cache.draw(view,!!((animateSky||hasResident&&inView)&&!watching),!!firstPaint,cam);
  if(firstPaint){firstPaint();firstPaint=null}
  const tvKey=id?[id,native,!!watching,(walker||eye)&&Array.from(doorParts.values(),part=>part.pivot.rotation.y)].join('/') : '';
  if(id&&(changed||tvKey!==lastTV)){
   const hidden=point=>{
    const projected=point.clone().project(cam);screenRay.setFromCamera(projected,cam);
    screenRay.near=cam.near;screenRay.far=screenRay.ray.origin.distanceTo(point)-.004;
    const wall=screenRay.intersectObjects(wallGroup.children,true).some(hit=>!hit.object.userData.doorTarget&&!hit.object.material.transparent);
    return wall||furnishings.blocksScreen(id,screenRay);
   };
   controls.tv.project(native?null:projectScreen(screen,cam,stage,companion?()=>false:hidden),!!watching);
  }
  lastTV=tvKey;
  clearTimeout(residentFrame);cancelAnimationFrame(motionFrame);
  motionFrame=0;
  if(eye?.active&&visible&&!document.hidden){render()}
  else if(visible&&!document.hidden&&!document.querySelector('#tv-dialog:modal')&&(hasResident||second||p&&p.motion!=='away')){
   const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
   if(!watching&&hasResident&&inView&&!reduced){
    // An active co-watch has moving screen light even while both residents sit.
    const active=talking||walker||companion&&playing||p?.age<1.9||second?.age<1.9||guestStage.dataset.reaction||guestStage.dataset.residentGesture||stage.dataset.residentGesture||stage.dataset.reaction;
    if(active){
     // Carry the deadline forward on the rAF clock. Restarting a timeout
     // after rendering would drop a whole refresh whenever the clocks differ.
     const interval=1000/90;
     if(nextMotionAt<time-interval||nextMotionAt>time+interval)nextMotionAt=time;
     nextMotionAt+=interval;
     const next=stamp=>{
      if(!awake()||!visible||document.hidden)return;
      if(stamp+.35<nextMotionAt){motionFrame=requestAnimationFrame(next);return}
      if(!frame)draw();
     };
     motionFrame=requestAnimationFrame(next);
    }
    else residentFrame=setTimeout(render,p?.motion==='lie'?40:25);
   }else if(walker||!hasResident||second)residentFrame=setTimeout(render,walker||second?100:1000);
  }
  if(!motionFrame&&!frame&&!document.hidden&&!watching&&(garden.wet||animateSky)&&!motionPref.matches&&!document.querySelector('#tv-dialog:modal')){
   clearTimeout(residentFrame);residentFrame=setTimeout(render,hasResident&&inView?25:50);
  }
  if(blending||fading||swings.size||doorEasing||gateMoving)render();
 }
 // The sloping threshold between the last garden stone and street is part
 // of the eye-level vista too. Cut at the plinth, not the far fence line.
 function outsideDiorama(p){return !!p&&(p.z>yard.z+yard.d-.12||!!streetName(p))}
 // Camera-space visibility also excludes people behind a first-person
 // viewer. The movement guard above intentionally only checks proximity.
 function precisionFrame(p,second,eye,v,ratio){
  const photo=eye&&walk.input.photoOn();
  const span=v*Math.min(1,ratio);
  function range(person,model){
   if(!person||!model.actor.visible||document.hidden||watching&&!eye)return 0;
   const scale=model.stature||1;
   const point=residentPoint.set(person.x,.8*scale+(person.floor||0),person.z);
   const distance=eye?point.distanceTo(cam.position):0;
   point.project(cam);
   // Allow for a face at the frame edge even when the torso is cropped.
   const size=cam.projectionMatrix.elements[5]*scale/(eye?Math.max(.1,distance):1);
   if(Math.abs(point.z)>1||Math.abs(point.x)>1+.25*size/ratio||Math.abs(point.y)>1+.8*size)return 0;
   if(!eye&&zoom>=4.3&&!companion)return 1;
   return (eye?eyeRange(distance,cam.fov):span)/scale;
  }
  const a=range(p,resident),b=range(second,guest),duo=!!(a&&b);
  resident.precision?.frame(a,eye,duo,photo);
  guest.precision?.frame(b,eye,duo,photo);
 }
 const residentPoint=new T.Vector3(),attention={az:0,el:0,active:false};
 let hovering=false,noticedUntil=0;
 let nextMotionAt=0,residentFrame,motionFrame,lastView='',lastTV='';
 const render=()=>{if(!warming&&awake()&&!frame&&visible)frame=requestAnimationFrame(draw)};
 function rotate(da,de=0){if(walk.active){walk.turn(da,-de);return}if(!watching)cameraDirty=true;az+=da;el=T.MathUtils.clamp(el+de,watching?.ready ? .045 : .25,1.48);render()}
 function anchor(clientX,clientY){
  const box=stage.getBoundingClientRect();return {x:(clientX-box.left)/box.width,y:(clientY-box.top)/box.height};
 }
 function magnify(f,at=lastAnchor,to=at){
  if(walk.active)return;
  const next=T.MathUtils.clamp(zoom*f,.68,5),ratio=stage.clientWidth/stage.clientHeight;
  if(!Number.isFinite(ratio)||!ratio)return;
  const span=viewHeight(ratio);
  // In an orthographic view, this ground-plane translation preserves the pixel
  // at every height, including points on raised furniture and vertical walls.
  const right=span*ratio*((at.x-.5)/zoom-(to.x-.5)/next);
  const near=span*((at.y-.5)/zoom-(to.y-.5)/next)/Math.sin(el);
  focusX+=right*Math.cos(az)+near*Math.sin(az);
  focusZ+=near*Math.cos(az)-right*Math.sin(az);
  if(!watching)cameraDirty=true;zoom=next;lastAnchor=to;render();
 }
 const picture=televisionSurface(sc,render);
 const screenRay=new T.Raycaster();
 // Warm shared GPU textures in small batches without drawing partial furniture.
 const uploaded=new WeakSet();
 let upload=Promise.resolve(),uploadError;
 async function finishLargeUpload(){
  const gl=renderer.getContext();
  if(!gl.fenceSync||gl.isContextLost())return;
  const fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
  if(!fence)return;
  gl.flush();
  // Bound outstanding uploads, without a blocking gl.finish() or a frame loop.
  const end=performance.now()+1200;
  try{
   while(awake()&&performance.now()<end&&gl.clientWaitSync(fence,0,0)===gl.TIMEOUT_EXPIRED)
    await new Promise(resolve=>setTimeout(resolve,4));
  }finally{gl.deleteSync(fence)}
 }
 let retired=false;
 // Static GLB material copies reuse the same Three texture source. Once all
 // samplers have uploaded, keep the dimensions but release the decoded copy.
 // An actual GL context replacement needs a fresh load of the original assets.
 renderer.domElement.addEventListener('webglcontextrestored',()=>{
  if(retired&&!retrying)location.reload();
 });
 function preload(root,template=false,disposable=false){
  if(!warming)return;
  if(template){
   interior.attach(root);renderer.compile(root,cam,sc);
  }
  const textures=[];
  root.traverse(o=>{
   if(!o.isMesh)return;
   for(const m of [].concat(o.material))for(const tex of Object.values(m)){
    if(!tex?.isTexture||!tex.image||tex.isRenderTargetTexture||uploaded.has(tex))continue;
    uploaded.add(tex);textures.push(tex);
   }
  });
  return upload=upload.then(async()=>{
   let start=performance.now();
   for(const tex of textures){
    if(!awake())await checkpoint();
    renderer.initTexture(tex);
    if(original&&(conserve?tex.image.width>2048:tex.image.width>=8192))await finishLargeUpload();
    if(performance.now()-start>(original?12:5)){await slice();start=performance.now()}
   }
   if(disposable&&retireUploads(renderer,textures))retired=true;
  }).catch(error=>{uploadError??=error});
 }
 // Pausing a render loop alone leaves every texture and framebuffer
 // resident. Drop the old context before the next owner starts decoding.
 window.addEventListener('home:retire',()=>{
  daylight.dispose();
  renderer.domElement.removeEventListener('webglcontextlost',lostAtBoot);
  const gl=renderer.getContext(),ext=gl.getExtension('WEBGL_lose_context');
  if(!ext)sc.traverse(o=>{
   o.geometry?.dispose();
   for(const m of [].concat(o.material||[])){
    for(const t of Object.values(m))if(t?.isTexture)t.dispose();
    m.dispose();
   }
  });
  renderer.dispose();
  if(ext&&!gl.isContextLost())ext.loseContext();
 },{once:true});
 const furnishings=furnitureScene(sc,cam,stage,controls,()=>{renderer.shadowMap.needsUpdate=true;render()},root=>preload(root,true,true),interior.attach,original);
 // Model loads, wardrobe changes and phone attachments signal their redraw
 // once the new materials are ready. Leave the steady walk loop untouched.
 const refreshMain=()=>{interior.attach(resident.actor);render()};
 const refreshGuest=()=>{interior.attach(guest.actor);render()};
 const preset=document.documentElement.dataset.classic;
 const classic=classicSource(),guestStage=document.createElement('div'),refreshShadow=()=>{renderer.shadowMap.needsUpdate=true};
 const native=preset==='primary'||preset==='pair',pair=preset==='pair';
 const resident=(native?classicModel:residentModel)(sc,stage,refreshMain,furnishings,refreshShadow,{source:native?classic:source});
 const guest=(pair?classicModel:residentModel)(sc,guestStage,refreshGuest,furnishings,refreshShadow,{guest:true,phoneStage:stage,source:pair?classic:source,scale:peopleManager.member.scale,status:peopleManager.member.status,ready:peopleManager.member.ready});
 guest.actor.userData.housemate=true;
 const nearest=ray=>Math.min(resident.rayDistance(ray),guest.rayDistance(ray));
 middlePan(stage,(x,y,X,Y)=>magnify(1,anchor(x,y),anchor(X,Y)));
 const pointers=new Map();
 function pinch(){
  const [a,b]=pointers.values();
  return {distance:Math.hypot(b[0]-a[0],b[1]-a[1]),center:anchor((a[0]+b[0])/2,(a[1]+b[1])/2)};
 }
 function pick(e,doorsOnly=false){
  if(walk.active){
   if(walk.input.photoOn())return {};
   const at=anchor(e.clientX,e.clientY);
   screenRay.setFromCamera({x:at.x*2-1,y:1-at.y*2},cam);
   const fixture=fixtureHit(walk.player,screenRay.ray);
   if(fixture)return {fixture};
   if(gate.near(walk.player)){
    const d=gate.hit(screenRay.ray);
    if(Number.isFinite(d)&&d<nearest(screenRay.ray))return {door:'courtyard'};
   }
  }
  if(swings.size){poseDoors(performance.now());wallGroup.updateMatrixWorld(true);renderer.shadowMap.needsUpdate=true;render()}
  return furnishings.pick(e,wallGroup,doorsOnly,!watching&&!controls.editing()?nearest:null);
 }
 let tap=null,hoverFrame=0,hoverEvent=null;
 function updateCursor(e){
  hoverEvent=e;if(hoverFrame||warming||!awake())return;
  hoverFrame=requestAnimationFrame(()=>{
   hoverFrame=0;if(!hoverEvent||pointers.size)return;
   const hit=pick(hoverEvent,true);hovering=!!hit.resident;if(hovering)render();stage.classList.toggle('over-door',!!(hit.door||hit.window||hit.fixture));
  });
 }
 stage.addEventListener('pointerleave',()=>{hoverEvent=null;hovering=false;stage.classList.remove('over-door')});
 stage.addEventListener('pointerdown',e=>{
  if(e.button!==0||pointers.size>=2)return;
  if(walk.active)stage.closest('.viewport').focus({preventScroll:true});
  if(!pointers.size){
   const cursor=walk.input.cursor(e),hit=pick(cursor);
   if(controls.editing()&&furnishings.down(e,hit))return;
   if(!hit.item&&!hit.resident)controls.dismiss();
   tap=walk.active||hit.item||hit.resident||hit.window||hit.door?{...hit,id:e.pointerId,x:cursor.clientX,y:cursor.clientY}:null;
  }else tap=null;
  if(!walk.input.locked())stage.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId,[e.clientX,e.clientY]);
 });
 document.addEventListener('pointerlockchange',()=>{tap=null;pointers.clear();hovering=false;hoverEvent=null});
 stage.addEventListener('pointermove',e=>{
  if(walk.input.locked())return;
  if(e.pointerType==='mouse'&&!walk.active)lastAnchor=anchor(e.clientX,e.clientY);
  if(furnishings.move(e))return;
  const previous=pointers.get(e.pointerId);
  if(!previous){if(!pointers.size&&e.pointerType==='mouse')updateCursor(e);return}
  if(tap?.id===e.pointerId){
   if(Math.hypot(e.clientX-tap.x,e.clientY-tap.y)<=6)return;
   controls.dismiss();hovering=false;tap=null;
  }
  const before=pointers.size===2?pinch():null;
  pointers.set(e.pointerId,[e.clientX,e.clientY]);
  if(before){const after=pinch();if(before.distance>2&&after.distance>2)magnify(after.distance/before.distance,before.center,after.center)}
  else if(walk.active)walk.turn((previous[0]-e.clientX)*.0044,(previous[1]-e.clientY)*.0041);
  else rotate((previous[0]-e.clientX)*.008,(e.clientY-previous[1])*.006);
 });
 for(const event of ['pointerup','pointercancel','lostpointercapture'])stage.addEventListener(event,e=>{
  if(tap?.id===e.pointerId){
   const start=tap,cursor=walk.input.cursor(e);tap=null;
   if(event==='pointerup'&&Math.hypot(cursor.clientX-start.x,cursor.clientY-start.y)<=6){
    const hit=pick(cursor);
    if(start.fixture&&start.fixture===hit.fixture)walk.useNear(hit.fixture);
    else if(start.resident&&hit.resident){
     noticedUntil=performance.now()+2400;
     if(occupant||second){
      screenRay.setFromCamera({x:anchor(cursor.clientX,cursor.clientY).x*2-1,y:1-anchor(cursor.clientX,cursor.clientY).y*2},cam);
      const extra=guest.rayDistance(screenRay.ray)<resident.rayDistance(screenRay.ray);
      const hitPerson=extra?second:occupant;
      const kind=hitPerson&&!['lie','away'].includes(hitPerson.motion)&&(extra?guest:resident).touch(screenRay.ray,performance.now());
      if(kind&&extra)stage.dataset.guestTouch=kind;
      if(kind)document.dispatchEvent(new CustomEvent(extra?'home:guest-touch':'home:touch',{detail:kind}));
     }
     render()
    }
    else if(start.item&&start.item===hit.item&&!controls.editing()&&zoning.toggle(hit.item))render();
    else if(walk.active&&e.pointerType==='mouse'&&start.item===hit.item&&hit.item&&walk.decoration(hit.item))walk.input.lock(e);
    else if(start.item&&start.item===hit.item&&controls.start(hit.item,hit.point,cursor))controls.end(false,cursor);
    else if(start.window&&hit.window===start.window)controls.selectWindow(start.window);
    else if(start.door&&hit.door===start.door){
     if(start.door==='courtyard')gate.toggle();
     else toggleDoor(start.door);
    }else if(walk.active&&!hit.item&&!hit.window&&!hit.door){
     if(walk.input.photoOn()&&e.pointerType==='touch')walk.input.restoreHud();
     else walk.input.lock(e);
    }
   }
  }
  pointers.delete(e.pointerId);furnishings.end(e);
 });
 stage.addEventListener('wheel',e=>{e.preventDefault();const pixels=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?stage.clientHeight:1);magnify(Math.exp(-pixels*.0015),anchor(e.clientX,e.clientY))},{passive:false});
 const cache=roomFrame(renderer,sc,orbit,resident.actor);
 const nearTalk=playerTalk(stage,wallGroup,render);
 const vista=createVista(sc,render,controls.playerFeedback,look.windows),gate=vista.gate;
 const walk=firstPerson(stage,sc,render,interior,peopleManager,furnishings.surfaceAt,controls.playerFeedback,gate,()=>controls.dismiss());
 function startWalk(reset){
  if(!walk.enter(controls.model(),[occupant,second],reset))return false;
  if(watching||companion)restoreView();
  cam=walk.camera;furnishings.useCamera(cam);hovering=false;tap=null;cache.invalidate();render();return true;
 }
 function endWalk(){
  if(!walk.active)return;
  nearTalk.clear();walk.leave();cam=orbit;furnishings.useCamera(cam);hovering=false;tap=null;
  controls.dismiss();cache.invalidate();render();
 }
 const zoning=zoneLighting(furnishings,cache,lights,interior);
 const daylight=daylightRig({stage,courtyard,renderer,sun,sky,soft,fill,glass:materials.glass,ground,palette,tiles,furnishings,cache,interior,vista,render});
 document.addEventListener('home:tv-playback',()=>render());
 const observer=new ResizeObserver(render);observer.observe(stage);
 window.addEventListener('home:suspend',()=>{
  picture.detach();
  saveCamera();cancelAnimationFrame(frame);cancelAnimationFrame(motionFrame);cancelAnimationFrame(hoverFrame);
  frame=motionFrame=hoverFrame=nextMotionAt=0;clearTimeout(residentFrame);resident.hidePhone();guest.hidePhone();
 });
 window.addEventListener('home:resume',render);
 drawFloors();daylight.select(undefined,undefined,true);
 function compile(root){
  if(renderer.compileAsync)return renderer.compileAsync(root,cam,sc);
  renderer.compile(root,cam,sc);
 }
 async function reflect(){
  // Three r160 defers uniform reflection and shader diagnostics until the
  // first real draw, even with compileAsync. Do this while the curtain is up,
  // yielding between variants. Keep WebGL shader error reporting enabled.
  const variants=renderer.info?.programs;
  if(!Array.isArray(variants))return;
  for(const program of variants.slice()){
   if(!variants.includes(program)||typeof program.getUniforms!=='function')continue;
   const at=performance.now();program.getUniforms();
   if(performance.now()-at>4)await slice();
  }
 }
 async function prepareScene(applyLayout){
  progress('准备家具与主住户…',14);
  const initRig=root=>{
   interior.attach(root);renderer.compile(root,cam,sc);
   preload(root,false,original);
  };
  const first=resident.load();
  const actor=first.then(()=>initRig(resident.actor));
  // Keep the two full-resolution rigs sequential on constrained machines.
  const secondRig=peopleManager.ready.then(async()=>{
   if(original&&conserve){await actor;await upload}
   await checkpoint();
   if(peopleManager.state().visible){await guest.load();initRig(guest.actor);return true}
   return false;
  });
  if(visible)draw(true);
  // Build the depth variant while data is arriving. This does not issue a draw
  // or touch the shadow map. Keep its program alive through the first frame.
  const depth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking});
  depth.side=T.BackSide;
  renderer.compile(new T.Mesh(geo,depth),cam,sc);
  const legs=legPrograms();interior.attach(legs.root);
  const variants=Promise.all([compile(legs.root),picture.prepare(compile),cache.prepare()]);
  // Overlap architectural shaders and static texture uploads with the
  // furniture queue. Do not draw the room or refresh shadows here.
  renderer.compile(sc,cam,sc);renderer.getContext().flush();
  const structure=Promise.all([art.ready(),palette.ready()]).then(async()=>{
   await slice();
   await preload(house,false,true);await preload(courtyard.group,false,true);
  });
  const preparePeople=async()=>{
   const arrival=await applyLayout();
   await checkpoint();
   const fits=new Set();
   for(const wear of [
    document.documentElement.dataset.mainOriginal==='1'?null:residentSample()?.wear,
    document.documentElement.dataset.guestOriginal==='1'?null:peopleManager.sample()?.wear,
    document.documentElement.dataset.mainOriginal==='1'?null:arrival
   ]){
    if(wear)for(const id of [wear.outfit,wear.shoe])if(Number.isInteger(id)&&id>=0)fits.add(id);
   }
   if(!recovery&&(!original||!conserve))for(const id of fits)warmModel('./wardrobe/'+id+'.glb',false);
   const dressing=actor.then(async()=>{
    const spare=await resident.dress(residentSample(),arrival);
    await checkpoint();
    initRig(resident.actor);
    if(spare)preload(spare,true);
    return spare;
   });
   const companion=secondRig.then(async present=>{
    if(!peopleManager.sample())return;
    if(!present)await guest.load();
    await guest.dress(peopleManager.sample());
    await checkpoint();
    initRig(guest.actor);
   });
   const [spare]=await Promise.all([dressing,companion]);
   await checkpoint();
   if(spare)sc.add(spare);
   return spare;
  };
  // The navigation and clothing decisions use the saved dimensions. The
  // final pose and contact tests still wait for the full set of meshes.
  // On roomy machines overlap preparation of both rigs
  // with furniture I/O, still behind the shared pixel and upload gates.
  const people=preparePeople();
  if(original){
   if(conserve){await people;await upload;await checkpoint()}
   if(uploadError)throw uploadError;
   furnishings.releaseQueue();
  }
  const [spare]=await Promise.all([people,furnishings.ready(),structure]);
  await checkpoint();
  if(visible)draw(true);
  await palette.ready();await checkpoint();

  progress('预热材质与光影…',87);
  const programs=compile(sc);
  await preload(sc);if(uploadError)throw uploadError;await slice();
  await Promise.all([programs,variants]);await reflect();
  await checkpoint();await furnishings.ready();await slice();
  progress('完成布置…',97);
  warming=false;
  if(visible){
   // Exercise the real vertex/texture combinations on the GPU before
   // the first episode. All primer geometry stays outside the camera.
   if(spare){legs.root.add(spare);spare.visible=true}
   sc.add(legs.root);
   await new Promise(done=>{firstPaint=done;render()});
   legs.finish();
   await new Promise(done=>requestAnimationFrame(done));
  }else{spare?.removeFromParent();legs.finish()}
  if(renderer.getContext().isContextLost())throw Error('启动时显卡上下文已失效。');
  renderer.domElement.removeEventListener('webglcontextlost',lostAtBoot);
  depth.dispose();progress('房间已就绪',100);
 }
 return {
  visibleWear:other=>(other?guestStage:stage).dataset.residentWear,  async prepare(applyLayout){
   try{await prepareScene(applyLayout)}
   catch(error){
    if(!retrying&&renderer.getContext().isContextLost())lostAtBoot();
    if(!retrying)throw error;
   }
  },groundDelta(dx,dz){return {x:dx*Math.cos(az)+dz*Math.sin(az),z:dz*Math.cos(az)-dx*Math.sin(az)}},
  update(next){
   const floorChanged=rooms.some(r=>look.floors[r.id]!==next.floors[r.id]);
   const wallChanged=look.windowId!==next.windowId||JSON.stringify(look.windows)!==JSON.stringify(next.windows)||rooms.some(r=>look.wallFinishes[r.id]!==next.wallFinishes[r.id]);
   if(wallChanged&&JSON.stringify(look.windows)!==JSON.stringify(next.windows)){
    garden.windows(next.windows);vista.windows(next.windows);
   }
   look=next;if(floorChanged){drawFloors();cache.invalidate()}if(wallChanged)previousKey='';
   if(floorChanged||wallChanged)render();
  },
  walk:startWalk,endWalk,sitPlayer:walk.sit,get player(){return walk.player},faceScreen,restoreView,
  setFurniture(state){
   if(walk.active&&walk.revision!==state.revision&&!walk.sync(state,[occupant,second]))document.getElementById('view3d').click();
   const seats=new Set(state.assets.filter(a=>/沙发(?!垫|巾|靠)/.test(a.name)).map(a=>a.id));sofa=state.items.find(i=>seats.has(i.assetId))||null;
   furnishings.update(state);if(visible)furnishings.anchorSelection();
   zoning.layout(state);
  },
  surfaceAt:furnishings.surfaceAt,
  locateWindow(x,z,side){
   endWalk();
   focusX=x;focusZ=z;az=({west:-Math.PI/2,east:Math.PI/2,north:Math.PI,south:0})[side];
   el=.28;zoom=2.1;cameraDirty=true;render();
  },
  bookmark(){
   const previous={focusX,focusZ,az,el,zoom,lastAnchor};
   return ()=>{
    ({focusX,focusZ,az,el,zoom,lastAnchor}=previous);
    cameraDirty=true;render();
   };
  },
  locate(x,z,closeUp=false){
   endWalk();focusX=x;focusZ=z;el=closeUp ? .70 : .83;zoom=closeUp?4.35:3.2;
   if(closeUp)lastAnchor={x:.5,y:.5};
   cameraDirty=true;render();
  },
  joinView(){
   if(walk.active){if(controls.tv.playerViewing())faceScreen(controls.tv.roomId());return}
   if(!sofa)return;
   restoreView();returnView={focusX,focusZ,az,el,zoom,lastAnchor};
   companion={start:performance.now(),from:{...returnView}};render();
  },leaveView(){if(companion)restoreView()},residentChanged:render,
  tick(){daylight.select();render()},
  environment(prefs){
   const key=[prefs.weather,prefs.lights,prefs.plants].join('/');
   if(key===weatherKey)return;
   weatherKey=key;garden.configure(prefs,daylight.visual);
   daylight.select(undefined,undefined,false,prefs.weather);cache.invalidate();render();
  },
  atmosphere(mode,switchMode){daylight.select(mode,switchMode);render()},
  setView,
  show(v){visible=v;if(v)render();else {resident.precision?.pause();guest.precision?.pause();picture.detach();resident.hidePhone();guest.hidePhone();controls.tv.project(null,false)}},rotate,magnify
 };
}
