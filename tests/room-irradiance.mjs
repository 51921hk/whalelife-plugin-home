/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from '../web/vendor/three.mjs';
import {rooms} from '../web/house.mjs';
import {zones,circuitFor} from '../web/home-circuits.mjs';
import {roomIrradiance,lightAreas} from '../web/room-irradiance.mjs';
import {zoneLighting} from '../web/zone-light.mjs';
import {groundBounce} from '../web/resident-ground.mjs';

test('Six disjoint footprints cover all indoor floor cells and no adjoining rooms',()=>{
 assert.deepEqual(lightAreas.map(a=>a.id),zones);
 for(const a of lightAreas){
  let area=0;
  for(const r of rooms){
   const [l,t,b,d]=r.bounds;
   const overlap=Math.max(0,Math.min(b,a.right)-Math.max(l,a.left))*Math.max(0,Math.min(d,a.bottom)-Math.max(t,a.top));
   const expected=circuitFor(r.id)===a.id?(b-l)*(d-t):0;
   assert(Math.abs(overlap-expected)<1e-6,a.id+' / '+r.id);
   area+=expected;
  }
  assert(Math.abs(area-4*a.halfX*a.halfZ)<1e-6);
  for(const other of lightAreas)if(other!==a){
   assert(a.right+.001<other.left||a.left>other.right+.001||a.top>other.bottom+.001||a.bottom+.001<other.top);
  }
 }
});

test('Paired ceiling emitters have a broad, monotone falloff on every radial',()=>{
 for(const {dx,dz,spread,gain} of lightAreas){
  const lobe=(x,z)=>1/(1+spread*(x*x+z*z));
  const field=(x,z)=>gain*(lobe(x-dx,z-dz)+lobe(x+dx,z+dz));
  assert(Math.abs(field(0,0)-1)<1e-7);
  for(let i=0;i<32;i++){
   const x=Math.cos(i*Math.PI/16),z=Math.sin(i*Math.PI/16),extent=1/Math.max(Math.abs(x),Math.abs(z));
   let last=1;
   for(let j=1;j<=100;j++){
    const f=field(x*extent*j/100,z*extent*j/100);
    assert(f<=last+1e-6&&last-f<.01);last=f;
   }
   if(i%8===4)assert(last>=.60&&last<=.75);
  }
 }
});

function uniformsFor(field){
 const material=new T.MeshStandardMaterial(),mesh=new T.Mesh(new T.BoxGeometry(),material);
 groundBounce(material);field.attach(mesh);
 const key=material.customProgramCacheKey(),version=material.version;
 field.attach(mesh);assert.equal(material.version,version);
 const shader={...T.ShaderLib.standard,uniforms:{}};
 material.onBeforeCompile(shader);
 assert.match(shader.fragmentShader,/contactHeight/);
 assert.equal(shader.fragmentShader.match(/vec3 houseFlux=/g).length,1);
 assert.equal(key,material.customProgramCacheKey());
 material.dispose();mesh.geometry.dispose();
 return shader.uniforms;
}
test('Material hooks share the same six levels per scene and never cross instances',()=>{
 const field=roomIrradiance(),a=uniformsFor(field),b=uniformsFor(field),c=uniformsFor(roomIrradiance());
 assert.equal(a.homePower0,b.homePower0);assert.notEqual(a.homePower0,c.homePower0);
 for(const {id,i} of lightAreas){
  field.update({[id]:.5});
  const values=[a.homePower0.value,a.homePower1.value].flatMap(v=>v.toArray());
  assert.equal(values[i],.5);assert.equal(values.reduce((x,y)=>x+y),.5);
 }
 assert.equal(c.homePower0.value.length()+c.homePower1.value.length(),0);
});
test('TV tint stays on its own circuit and stops on pause without a new light pass',()=>{
 const previous=globalThis.document;
 try{
  globalThis.document={createElement:()=>({getContext:()=>({})}),querySelector:()=>null};
  const field=roomIrradiance(),u=uniformsFor(field);
  const panel={evaluate:(_,play)=>Object.fromEntries(zones.map(z=>[z,z!=='living'||!play]))};
  const lights=zoneLighting({}, {refreshLayers(){}},panel,field);
  const tv={center:new T.Vector3(6.8,1.2,8.5),normal:new T.Vector3(-1,0,0)};
  for(let i=1;i<=4;i++)lights.step(i*150,null,true,tv,{x:1.5,z:8.6});
  assert.equal(u.homeTVPoint.value.w,zones.indexOf('living'));
  assert(u.homeTVTint.value.length()>0);
  assert.deepEqual(u.homePower0.value.toArray(),[0,1,1]);
  for(let i=5;i<=8;i++)lights.step(i*150,null,false,tv,null);
  assert.equal(u.homeTVPoint.value.w,-1);assert.deepEqual(u.homePower0.value.toArray(),[1,1,1]);
 }finally{if(previous===undefined)delete globalThis.document;else globalThis.document=previous}
});
