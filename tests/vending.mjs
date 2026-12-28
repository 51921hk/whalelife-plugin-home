/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../web/vendor/three.mjs';
import {streetFree,southGate} from '../web/street-map.mjs';
import {drinkStand} from '../web/vista-drinks.mjs';
import {drinks} from '../web/drink-menu.mjs';
import {dispenser,fixtureNear,fixtureHit} from '../web/vending.mjs';

function aim(p,x,y,z){
 const o=new T.Vector3(p.x,1.44,p.z),d=new T.Vector3(x,y,z).sub(o).normalize();
 return new T.Ray(o,d);
}
test('F and direct picking agree at the cabinet and mailbox without stealing the gate',()=>{
 const {x,z}=dispenser,street={x,z:z-2.3};
 assert(!streetFree(dispenser)&&streetFree(street));
 assert.equal(fixtureNear(street),'vending');
 assert.equal(fixtureHit(street,aim(street,x,.9,z)),'vending');
 assert.equal(fixtureHit(street,aim(street,x,3,z)),'');
 assert.equal(fixtureHit(street,aim(street,x+2,.9,z)),'');
 for(const p of [null,{x,z:z+1},{x,z:21},{x:NaN,z:30},{}]){
  assert.equal(fixtureNear(p),'');
  assert.equal(fixtureHit(p,aim(street,x,.9,z)),'');
 }
 for(const p of [{x:10.742,z:16.6},{x:10.742,z:19.3}]){
  assert.equal(fixtureNear(p),'mailbox');
  assert.equal(fixtureHit(p,aim(p,10.742,.845,17.935)),'mailbox');
  assert.equal(fixtureHit(p,aim(p,12.18,.845,southGate.z)),'');
 }
 assert.equal(fixtureNear(southGate),'');
});

test('All 24 cans and three shelves are complete in three shadow-free draws, with one shared atlas',t=>{
 const land=new T.Group(),atlas=new T.Texture();
 const stand=drinkStand(land,{},()=>{},atlas),group=land.children[0];
 let freed=0;
 for(const m of group.children)m.geometry.addEventListener('dispose',()=>freed++);
 atlas.addEventListener('dispose',()=>freed++);
 t.after(()=>{stand.dispose();assert.equal(freed,4);assert(!land.children.length)});
 assert.equal(group.children.length,3);
 const [body,bottles,glass]=group.children;
 assert.equal(body.material,bottles.material);
 assert.equal(body.material.uniforms.art.value,glass.material.uniforms.art.value);
 assert(!body.material.transparent&&glass.material.transparent&&glass.material.forceSinglePass);
 for(const mesh of group.children){
  assert(!mesh.castShadow);
  assert(mesh.geometry.attributes.position.array.every(Number.isFinite));
  assert(mesh.geometry.index.array.every(i=>i<mesh.geometry.attributes.position.count));
 }
 assert(bottles.isInstancedMesh&&bottles.count===24);
 const flavour=bottles.geometry.attributes.flavour,ids=new Set(),sockets=new Set();
 assert.equal(flavour.count,bottles.count);
 assert(flavour.array.every(Number.isFinite));
 for(let i=0;i<bottles.count;i++){
  const mat=new T.Matrix4();
  bottles.getMatrixAt(i,mat);
  const p=new T.Vector3().setFromMatrixPosition(mat);
  assert(Math.abs(p.x)<.46&&p.y>.93&&p.y<1.6&&p.z>.417&&p.z<.43);
  sockets.add(p.x+','+p.y);
  ids.add(drinks[flavour.getX(i)].id);
 }
 assert.equal(sockets.size,24);
 assert.deepEqual(ids,new Set(drinks.map(d=>d.id)));
});

test('The hatch shows the purchased label, then dims without adding more meshes or retaining listeners',t=>{
 const bus=new EventTarget();
 t.mock.method(bus,'addEventListener');
 t.mock.method(bus,'removeEventListener');
 const land=new T.Group(),atlas=new T.Texture();
 const t0=performance.now()/1000;
 let frames=0;
 const stand=drinkStand(land,{},()=>frames++,atlas,bus);
 const group=land.children[0],u=group.children[2].material.uniforms;
 const buy=id=>bus.dispatchEvent(new CustomEvent('home:dispense',{detail:{id}}));
 buy('bad');assert.equal(frames,0);
 for(const [i,item] of drinks.entries()){
  buy(item.id);stand.tick(performance.now()/1000+.46,false);
  assert.equal(u.index.value,i);
  assert.equal(u.delivery.value,1);assert.equal(u.height.value,0);
  assert.equal(group.children.length,3);
 }
 stand.tick(Math.max(t0,performance.now()/1000)+3,false);
 assert.equal(u.delivery.value,0);
 stand.dispose();
 buy('coffee');
 assert.equal(frames,drinks.length);
 assert.equal(bus.addEventListener.mock.callCount(),1);
 assert.equal(bus.removeEventListener.mock.callCount(),1);
});
