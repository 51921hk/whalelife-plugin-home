/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../web/vendor/three.mjs';
import {daylightRig} from '../web/home-light.mjs';
import {patio} from '../web/patio.mjs';
import {createVista} from '../web/vista.mjs';
import {defaultWindows} from '../web/house.mjs';
import {precinct} from '../web/street-map.mjs';

const close=(a,b)=>assert(Math.abs(a-b)<1e-6,a+' vs '+b);
function weatherScene(t,initial='sun'){
 const scene=new T.Scene(),vista=createVista(scene),garden=patio(scene,defaultWindows());
 const sky=scene.getObjectByName('Garden house').material.uniforms;
 const drops=scene.getObjectByName('窗外降水'),air=scene.getObjectByName('Garden air');
 const reduced={matches:false},control=new EventTarget(),host=new EventTarget();
 const noop=()=>{},stage={classList:{toggle:noop},style:{},append:noop,clientWidth:320,clientHeight:180};
 host.localStorage={getItem:()=>null};
 let now=1e5;
 t.mock.method(performance,'now',()=>now);
 const dom={matchMedia:()=>reduced,window:host,document:{getElementById:()=>control,
  createElement:()=>({setAttribute:noop,style:{},getContext:()=>({beginPath:noop,arc:noop,fill:noop})})}};
 const before=Object.getOwnPropertyDescriptors(globalThis);
 Object.assign(globalThis,dom);
 t.after(()=>{for(const k in dom)if(before[k])Object.defineProperty(globalThis,k,before[k]);else delete globalThis[k]});
 const sun=new T.DirectionalLight(),renderer={shadowMap:{}},ground={material:{}};
 let courtyardMix;
 const rig=daylightRig({stage,vista,sun,renderer,ground,courtyard:{daylight:(_,m)=>{courtyardMix={...m}}},
  fill:new T.DirectionalLight(),sky:new T.HemisphereLight(),glass:new T.MeshStandardMaterial(),soft:{},
  interior:{adapt:noop},tiles:new Map(),palette:{setDaylight:noop},furnishings:{setReflection:noop},
  cache:{invalidate:noop,refreshLayers:noop},render:noop});
 t.after(()=>rig.dispose());
 function select(weather,mode='night'){
  rig.select(mode,'auto',false,weather);
  garden.configure({weather,lights:true,plants:true},rig.visual);
 }
 function frame(dt=0,first=true){
  now+=dt;rig.apply(now,0,first);vista.tick(now/1000,first?{yaw:0}:null,reduced.matches);
  garden.tick(now,.012,reduced.matches,rig.visual);
  const mix={...rig.visual},u=drops.material.uniforms;
  close(mix.sun+mix.cloud+mix.rain+mix.snow,1);
  assert.deepEqual(courtyardMix,mix);
  close(u.rain.value,mix.rain);close(u.snow.value,mix.snow);
  if(first){
   close(sky.snow.value,mix.snow);close(sky.wetRoad.value,mix.rain);
   close(sky.cloud.value,mix.rain+.88*mix.snow+.71*mix.cloud);
  }
  return mix;
 }
 select(initial);frame();frame(500);
 return {select,frame,sky,air,reduced,sun,drops,renderer};
}

test('A single 2.8 s blend drives the windows, night sky, street, courtyard and rain/snow stream',t=>{
 const {select,frame,sky,air,sun,drops,renderer}=weatherScene(t);
 const material=drops.material,geometry=drops.geometry;
 const clear=sun.intensity,stars=sky.starlight.value;
 assert(stars>.9);assert(!drops.visible);
 renderer.shadowMap.needsUpdate=false;
 select('rain');close(frame().rain,0);
 close(frame(700).rain,.15625);close(frame(700).rain,.5);
 const half=sun.intensity;
 close(sky.starlight.value,stars*.25);
 assert(drops.visible);close(air.material.uniforms.amount.value.z,.5);
 close(frame(700).rain,.84375);close(frame(700).rain,1);
 close(half,(clear+sun.intensity)/2);
 close(sky.starlight.value,0);
 assert.equal(renderer.shadowMap.needsUpdate,false);
 select('snow');close(frame(1400).snow,.5);
 close(sky.wetRoad.value,.5);close(air.material.uniforms.amount.value.x,.5);
 close(frame(1400).snow,1);close(air.material.uniforms.amount.value.x,1);
 select('cloud');close(frame(1400).snow,.5);assert(drops.visible);
 close(frame(1400).cloud,1);assert(!drops.visible);
 assert.equal(drops.material,material);assert.equal(drops.geometry,geometry);
});

test('Weather reversals, clock changes and view switches keep the last sample. Reduced motion settles immediately',t=>{
 const {select,frame,reduced,drops}=weatherScene(t,'rain');
 select('snow');const first=frame(700,false);
 select('sun');assert.deepEqual(frame(),first);
 const half=frame(1400);
 close(half.sun,.5);close(half.snow,first.snow*.5);close(half.rain,first.rain*.5);
 select('sun','dawn');assert.deepEqual(frame(),half);
 close(frame(1400).sun,1);
 select('cloud');close(frame(700).cloud,.15625);
 reduced.matches=true;close(frame().cloud,1);
 select('rain');close(frame().rain,1);close(drops.material.uniforms.clock.value,0);
 select('snow');close(frame().snow,1);select('sun');assert.equal(frame().sun,1);assert(!drops.visible);
});

test('One precipitation buffer covers the wider courtyard, plus a masked street band for walking',()=>{
 const scene=new T.Scene();patio(scene,defaultWindows());
 const stream=scene.getObjectByName('窗外降水'),seeds=stream.geometry.attributes.seed;
 const {cx,cz,halfWidth,halfDepth}=precinct;
 let west=0,east=0,south=0,street=0;
 for(let i=0;i<seeds.count;i++){
  const x=seeds.getX(i),z=seeds.getY(i);
  if(z>cz+halfDepth+.5){street++;continue}
  if(x<cx-halfWidth+1)west++;
  if(x>cx+halfWidth-1)east++;
  if(z>cz+halfDepth-1)south++;
  assert(x+.27<-.18||x-.27>19.98||z+.10<-.18||z-.10>12.54);
 }
 assert(west>30&&east>30&&south>30&&street>300);
 assert(seeds.count<=2000);
});
