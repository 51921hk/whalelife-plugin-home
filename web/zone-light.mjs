/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import * as T from './vendor/three.mjs';
import {roomAt,furnishingsForResident} from './resident-path.mjs';
import {circuitFor,zones} from './home-circuits.mjs';
import {fixtureKind} from './home-period.mjs';

// Match the nearest mounted wall face. The back-facing outer walls can
// remain full-height even when the interior partitions are cut.
export function supportedSwitch(o,sections){
 let closest=Infinity,cap=Infinity;
 for(const wall of sections){
  const across=wall.axis==='x',u=across?o.x:o.z,n=across?o.z:o.x;
  if(u<wall.start-.04||u>wall.end+.04)continue;
  const gap=Math.abs(Math.abs(n-wall.at)-wall.t*.5);
  if(gap>.12||gap>=closest)continue;
  closest=gap;cap=wall.cap;
 }
 return o.y+o.h<=cap+.003;
}

export function zoneLighting(furnishings,cache,panel,field){
 const screenPosition=new T.Vector3(),screenColor=new T.Color();
 const levels=Object.fromEntries(zones.map(id=>[id,0]));
 let sections=[],switches=new Map(),fixtures=[],previous=0,lastLit=false,dirty=true;
 const led=new T.BoxGeometry(.14,.043,.016);
 const lit=new T.MeshBasicMaterial({color:0x42ffac,toneMapped:false});
 const dim=new T.MeshBasicMaterial({color:0x575e60,toneMapped:false});
 function layout(state){
  const objects=furnishingsForResident(state);
  field.contacts(objects);
  switches=new Map();fixtures=[];
  for(const o of objects){
   const zone=circuitFor(roomAt(o.x,o.z));
   if(/智能开关|灯光开关/.test(o.name)&&zones.includes(zone))switches.set(o.id,{zone,o});
   if(fixtureKind(o.name)&&o.model)fixtures.push([o.id,zone]);
  }
  dirty=true;
 }
 function toggle(id){
  const sw=switches.get(id);if(!sw||!supportedSwitch(sw.o,sections))return false;
  panel.toggle(sw.zone);return true;
 }
 function indicators(){
  let pending=false;
  for(const [id,{zone,o}] of switches){
   const root=furnishings.instance(id)?.root;if(!root){pending=true;continue}
   root.visible=supportedSwitch(o,sections);
   if(!root.visible)continue;
   let strip=root.getObjectByName('分区指示灯');
   if(!strip){
    strip=new T.Group();strip.name='分区指示灯';root.add(strip);
    const scale=root.scale.x;
    for(const u of [-.258,0,.258]){
     const bar=new T.Mesh(led,dim);
     bar.position.set(u*o.w/scale,.704*o.h/scale,(o.d*.5+.001)/scale);
     bar.scale.setScalar(o.w/scale);strip.add(bar);
    }
   }
   const on=levels[zone]>.4;
   for(const bar of strip.children)bar.material=on?lit:dim;
  }
  dirty=pending;
 }
 const sample=document.createElement('canvas');sample.width=sample.height=1;
 const ctx=sample.getContext('2d',{willReadFrequently:true});
 let lastVideo='',unable=false,lastFrame=-1e4;
 function television(time,on,screen,sofa){
  if(!on){
   if(lastLit){lastLit=false;field.screen(null);cache.refreshLayers()}
   return;
  }
  if(lastLit&&time-lastFrame<340)return;
  const v=document.querySelector('#tv-screen video');
  lastFrame=time;lastLit=true;
  // A low-resolution, infrequent average of decoded frames, never an
  // autoplay request. Cross-origin video uses the same cool fill fallback.
  let r=142,g=175,b=226;
  if(v?.currentSrc!==lastVideo){lastVideo=v?.currentSrc;unable=false;sample.width=1}
  if(!unable&&v&&v.readyState>=2&&v.videoWidth)try{
   ctx.drawImage(v,0,0,1,1);[r,g,b]=ctx.getImageData(0,0,1,1).data;
  }catch{unable=true}
  screenColor.setRGB(.24+.65*r/255,.34+.64*g/255,.53+.47*b/255);
  const intensity=1.15+(r+g+b)/280;
  if(sofa){
   const d=Math.max(1,Math.hypot(screen.center.x-sofa.x,screen.center.z-sofa.z));
   screenPosition.set(sofa.x+(screen.center.x-sofa.x)*1.46/d,1.44,sofa.z+(screen.center.z-sofa.z)*1.46/d);
  }else screenPosition.copy(screen.center).addScaledVector(screen.normal,.38);
  const room=roomAt(screen.center.x,screen.center.z)||roomAt(screenPosition.x,screenPosition.z);
  field.screen(circuitFor(room),screenPosition,screenColor,intensity);
  cache.refreshLayers();
 }
 function step(time,p,playing,screen,sofa){
  const state=panel.evaluate(p,playing,lastLit!==playing);
  television(time,playing&&!!screen,screen,sofa);
  const delta=Math.min(.14,(time-previous)/1000);previous=time;
  let changing=false,changed=false;
  for(const id of zones){
   const target=+state[id],distance=target-levels[id];if(!distance)continue;
   levels[id]+=Math.sign(distance)*Math.min(Math.abs(distance),delta*3.8);
   if(Math.abs(target-levels[id])<.001)levels[id]=target;else changing=true;
   changed=true;
  }
  if(changed||dirty){
   field.update(levels);
   for(const [id,zone] of fixtures)furnishings.glow(id,levels[zone]||0);
   indicators();cache.refreshLayers();
  }
  return changing;
 }
 return {layout,toggle,step,wallCaps(next){sections=next;dirty=true}};
}

