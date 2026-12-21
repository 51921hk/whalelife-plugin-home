/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import assert from 'node:assert/strict';
import * as T from '../web/vendor/three.mjs';
import {zoneLighting} from '../web/zone-light.mjs';
import {roomIrradiance,lightAreas} from '../web/room-irradiance.mjs';
import {circuitPanel} from '../web/home-circuits.mjs';
import {bindFixture,fixtureMaterials} from '../web/home-light.mjs';
import {changeRoom,roomOf} from '../room.ts';

// Two real placements can share a GLB. Their materials must not share the level.
const template=new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial({map:new T.Texture()}));
bindFixture({template,dimensions:{width:1,height:1,depth:1}},'screen');
const levels=new Map(),roots=new Map();
const assets=['智能开关','笔记本电脑'].map((name,id)=>({id,name,model:{hash:'shared'+id,width:1,depth:1,height:1}}));
const items=[];
for(const [zone,x,z] of [['main',13.1,5.97],['guest',13.11,9]]){
 items.push({assetId:0,id:zone,x,z,size:.12},{assetId:1,id:zone+'-screen',x:16,z,size:.4});
 roots.set(zone,new T.Group());
 const screen=template.clone(),level={value:0};
 fixtureMaterials(screen,level);
 assert.equal(screen.geometry,template.geometry);
 assert.equal(screen.material.map,template.material.map);
 assert.notEqual(screen.material,template.material);
 assert.equal(screen.material.customProgramCacheKey(),template.material.customProgramCacheKey());
 const shader={...T.ShaderLib.standard,uniforms:{}};
 screen.material.onBeforeCompile(shader);
 assert.equal(shader.uniforms.homeLamp,level);
 levels.set(zone+'-screen',level);
}
const controls=new Map(),buttons=[];
const element=()=>({dataset:{},classList:{toggle(){}},setAttribute(k,v){this[k]=v},append(btn){buttons.push(btn)},getContext(){return {}}});
const previous=globalThis.document;
try{
 globalThis.document={createElement:element,getElementById(key){
  if(!controls.has(key))controls.set(key,element());
  return controls.get(key);
 }};
 const mode=document.getElementById('home-lamps'),period=document.getElementById('home-period');
 mode.value='auto';period.value='night';
 const a={x:16,z:3},b={x:16,z:9},sleep=p=>({...p,motion:'lie',transfer:1});
 let second=b,time=0;
 const world={revision:0},panel=circuitPanel(op=>changeRoom(world,op),()=>{},()=>[second]);
 const field=roomIrradiance(),shader={...T.ShaderLib.standard,uniforms:{}};
 field.attach(template);
 template.material.onBeforeCompile(shader);
 const lights=zoneLighting({instance:id=>({root:roots.get(id)}),glow(id,v){levels.get(id).value=v}},
  {refreshLayers(){}},panel,field);
 lights.layout({assets,items});
 assert.equal(buttons.length,6);
 function check(first,other,main,guest){
  second=other;panel.resetTimer();
  for(let i=0;i<3;i++)lights.step(time+=150,first,false);
  for(const [zone,on] of [['main',main],['guest',guest]]){
   const area=lightAreas.find(r=>r.id===zone);
   const power=shader.uniforms[area.i<3?'homePower0':'homePower1'].value;
   assert.equal(power.getComponent(area.i%3),+on);
   assert(zone==='main'?area.bottom<6.42:area.top>6.42);
   const strip=roots.get(zone).getObjectByName('分区指示灯');
   assert.equal(strip.children[0].material.color.getHex(),on?0x42ffac:0x575e60);
   assert.equal(levels.get(zone+'-screen').value,+on);
   assert.equal(buttons.find(btn=>btn.dataset.zone===zone)['aria-pressed'],String(on));
  }
 }
 check(a,b,true,true);
 assert(lights.toggle('guest'));check(a,b,true,false);
 assert.deepEqual(Object.keys(roomOf(world).lights),['guest']);
 assert(lights.toggle('main'));check(a,b,false,false);
 assert(lights.toggle('guest'));check(a,b,false,true);
 panel.restore(JSON.parse(JSON.stringify(roomOf(world).lights)));check(a,sleep(b),false,true);
 mode.value='on';check(null,null,true,true);
 mode.value='off';check(a,b,false,false);
 mode.value='auto';document.getElementById('release-zones').onclick();
 check(a,sleep(b),true,false);
 check(sleep(a),b,false,true);
 check(sleep(a),sleep(b),false,false);
 check(a,{...a,x:17},true,false);
 check(sleep(a),{...a,x:17},true,false);
 check(a,{motion:'away'},true,false);
 period.value='afternoon';check(a,b,false,false);
 period.value='dusk';check(b,null,false,true);
 console.log('Six switches, independent bedroom lights, shared GLB screens, sleep and overrides passed.');
}finally{
 if(previous===undefined)delete globalThis.document;else globalThis.document=previous;
}
