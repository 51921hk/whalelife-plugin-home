/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../web/vendor/three.mjs';
import {createVista} from '../web/vista.mjs';
import {yard} from '../web/garden-life.mjs';

test('Eye-level scenery closes the skyline within the 64 m clip, without entering the house',()=>{
 const scene=new T.Scene(),vista=createVista(scene);
 vista.update(true,.09,23,'sun',1);
 scene.updateMatrixWorld();
 const group=scene.children[0],land=group.children[0],sky=group.children[1];
 const p=land.geometry.attributes.position;
 for(let i=0;i<p.count;i++)if(p.getY(i)>yard.y)
  assert.ok(p.getX(i)<0||p.getX(i)>19.8||p.getZ(i)<0||p.getZ(i)>12.36);
 const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(),.038,64);
 // Test actual triangles separately from the scene's deliberate picking exclusion.
 const ground=new T.Mesh(land.geometry,land.material),dome=new T.Mesh(sky.geometry,sky.material);
 dome.position.copy(sky.position);dome.updateMatrixWorld();
 for(const x of [yard.x,yard.x+yard.w])for(const z of [yard.z,yard.z+yard.d]){
  ray.ray.origin.set(x,1.65,z);
  for(let n=0;n<16;n++){
   const angle=n*Math.PI/8;
   ray.ray.direction.set(Math.sin(angle),0,Math.cos(angle));
   assert.ok(ray.intersectObject(ground).length,'uncovered horizon');
   ray.ray.direction.y=.55;ray.ray.direction.normalize();
   assert.ok(ray.intersectObject(dome).length,'sky clipped');
   assert.deepEqual(ray.intersectObject(group,true),[]);
  }
 }
 vista.dispose();
});

test('Weather and camera changes reuse opaque, shadow-free street, house, bark and canopy batches and release all five',()=>{
 const scene=new T.Scene(),vista=createVista(scene),group=scene.children[0];
 assert.equal(group.visible,false);
 const meshes=group.children.slice();
 assert.equal(meshes.length,5);
 let released=0;
 for(const m of meshes){
  assert.ok(m.isMesh&&!m.castShadow&&!m.material.transparent&&!Array.isArray(m.material));
  for(const resource of [m.geometry,m.material])resource.addEventListener('dispose',()=>released++);
 }
 const colors=new Set();
 for(const weather of ['sun','cloud','rain','snow']){
  for(const [day,hour] of [[.09,23],[1,14]]){
   vista.update(true,day,hour,weather,1-day);
   assert.equal(group.visible,true);
   colors.add(meshes[1].material.uniforms.zenith.value.toArray().join('/'));
   vista.update(false,day,hour,weather,1-day);
   assert.equal(group.visible,false);
  }
 }
 assert.equal(colors.size,8);
 assert.deepEqual(group.children,meshes);
 vista.dispose();
 assert.equal(scene.children.length,0);assert.equal(released,10);
});
