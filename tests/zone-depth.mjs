/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from '../web/vendor/three.mjs';
import {rooms,center} from '../web/house.mjs';
import {floorContactMap} from '../web/architectural-materials.mjs';
import {roomIrradiance} from '../web/room-irradiance.mjs';
import {furnishingsForResident} from '../web/resident-path.mjs';

test('Night and eye-level lighting fades preserve the six switches, material and program',()=>{
 const field=roomIrradiance(),mesh=new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial());
 field.attach(mesh);field.update({main:1});
 const shader={...T.ShaderLib.standard,uniforms:{}};
 mesh.material.onBeforeCompile(shader);
 const {homeLampColor:color,homeLampShape:shape,homePower0:a,homePower1:b}=shader.uniforms;
 const power=[...a.value,...b.value],key=mesh.material.customProgramCacheKey(),version=mesh.material.version;
 const neutral=color.value.clone();
 field.adapt(1,0);
 assert.ok(color.value.x/color.value.z>neutral.x/neutral.z);
 let prev=shape.value.clone();
 for(let i=1;i<=24;i++){
  field.adapt(1,i/24);
  const {x:height,y:minimum,z:bounce,w:contact}=shape.value;
  assert.ok(height>2.71&&height<prev.x&&prev.x-height<.04);
  assert.ok(minimum>=.40&&minimum<prev.y&&bounce>prev.z&&contact>prev.w);
  assert.ok(contact*1.48<1);
  assert.deepEqual([...a.value,...b.value],power);
  prev.copy(shape.value);
 }
 field.adapt(0,0);
 assert.deepEqual(color.value,neutral);
 assert.equal(mesh.material.version,version);
 assert.equal(mesh.material.customProgramCacheKey(),key);
 mesh.material.dispose();mesh.geometry.dispose();
});

test('Grounded furniture shades only the affected tile, rotates and leaves its wall AO pristine',()=>{
 const field=roomIrradiance(),root=new T.Group();
 function floor(id){
  const room=rooms.find(r=>r.id===id),[x,z]=center(room),tex=floorContactMap(room);
  const mesh=new T.Mesh(new T.PlaneGeometry(),new T.MeshStandardMaterial({aoMap:tex}));
  mesh.position.set(x,.002,z);mesh.userData.contact=tex;root.add(mesh);
  return tex;
 }
 const main=floor('main'),guest=floor('guest'),base=main.image.data.slice(),guestVersion=guest.version;
 const item={id:'seat',assetId:'seat',x:16.44,z:3.18,size:2};
 const assets=[{id:'seat',model:{hash:'fixture',width:2,height:.55,depth:.6}}];
 const place=(...items)=>field.contacts(furnishingsForResident({assets,items}));
 field.attach(root);
 place({...item,y:.8});assert.deepEqual(main.image.data,base);
 place(item);
 const sample=(x,y)=>main.image.data[(y*128+x)*4];
 assert.ok(sample(64,64)<sample(81,64)&&sample(81,64)<sample(64,76));
 const v=main.version;
 field.attach(root);place(item);
 assert.equal(main.version,v);
 place({...item,rotation:90});
 assert.ok(sample(81,64)>sample(64,76));
 assert.equal(guest.version,guestVersion);
 place();assert.deepEqual(main.image.data,base);
 assert.equal(root.children.length,2);
 root.children.forEach(mesh=>{mesh.geometry.dispose();mesh.material.dispose();mesh.material.aoMap.dispose()});
});
