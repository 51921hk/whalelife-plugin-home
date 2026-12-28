/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../web/vendor/three.mjs';
import {createVista} from '../web/vista.mjs';
import {defaultWindows,normalizeWindows,width,depth,ceiling} from '../web/house.mjs';
import {plantings} from '../web/foliage.mjs';

function street(t){
 const scene=new T.Scene(),vista=createVista(scene);
 t.after(()=>vista.dispose());
 const house=scene.getObjectByName('Garden house');
 return {scene,vista,house};
}
function trace(house,p,d,length=15){
 const mesh=new T.Mesh(house.geometry,house.material);
 return new T.Raycaster(new T.Vector3(...p),new T.Vector3(...d),0,length).intersectObject(mesh);
}

test('The complete villa follows eye level only, even after weather and camera switches',t=>{
 const {scene,house,vista}=street(t);
 const visible=()=>{let found=false;scene.traverseVisible(o=>{found||=o===house});return found};
 assert.equal(visible(),false);
 const g=house.geometry;
 for(const wx of ['sun','cloud','rain','snow']){
  vista.update(true,0,22,wx);
  assert.ok(visible());
  assert.equal(house.material.uniforms.snow.value,Number(wx==='snow'));
  assert.equal(house.geometry,g);
  assert.ok(!house.material.transparent&&!house.castShadow);
  vista.update(false,1,12,wx);
  assert.ok(!visible());
 }
});
test('A closed roof covers the rooms above head height, with open street and entry clearance',t=>{
 const {house}=street(t);
 const {position:p,detail:d}=house.geometry.attributes;
 const kinds=new Set();
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
  assert.ok(Number.isFinite(x+y+z));
  if(x>0&&x<width&&z>0&&z<depth)assert.ok(y>=ceiling-.001);
  if(z>=12.54&&z<=13.92&&Math.abs(x-12.18)<.51)assert.ok(y>=2.13-.001);
  kinds.add(d.getX(i));
 }
 for(const kind of [18,20,21,30,31,32,33])assert.ok(kinds.has(kind));
 for(const x of [1,9,18])for(const z of [1,6,11]){
  const surface=trace(house,[x,1.5,z],[0,1,0])[0];
  assert.ok(Math.abs(surface.point.y-ceiling)<.01);
 }
 assert.equal(trace(house,[12.18,1.45,14.5],[0,0,-1],3).length,0);
 const awning=trace(house,[12.18,1,13.26],[0,1,0])[0];
 assert.ok(awning.point.y>2.16&&awning.point.y<2.4);
});
test('Edited sills and clear openings replace old ones without rebuilding the street or gate',t=>{
 const {scene,house,vista}=street(t);
 const get=x=>trace(house,[x,1.44,13.22],[0,0,-1],1).length;
 const land=scene.getObjectByName('Garden edge and village').geometry;
 const gate=scene.getObjectByName('Courtyard gate').geometry;
 assert.equal(get(2.5),0);assert.ok(get(6.34));
 let released=0;
 house.geometry.addEventListener('dispose',()=>released++);
 const windows=normalizeWindows(defaultWindows().map(w=>w.zone==='living-south'?{...w,a:5.24,b:6.97,top:2.65,sill:.01}:w));
 vista.windows(windows);
 assert.equal(released,1);assert.ok(get(2.5));assert.equal(get(6.34),0);
 assert.equal(scene.getObjectByName('Garden edge and village').geometry,land);
 assert.equal(scene.getObjectByName('Courtyard gate').geometry,gate);
});
test('Leaf whorls use double-sided cutouts, radial normals and a mipmapped four-tile atlas',t=>{
 const {scene}=street(t);
 const leaf=scene.getObjectByName('foliage'),trunk=scene.getObjectByName('bark');
 assert.ok(trunk.isInstancedMesh&&leaf.isInstancedMesh&&trunk.count>100&&leaf.count>100);
 assert.equal(leaf.material.side,T.DoubleSide);
 assert.ok(leaf.material.alphaTest>.1&&!leaf.material.transparent&&leaf.material.map.generateMipmaps);
 const {position,normal}=leaf.geometry.attributes;
 const u=new T.Vector3(),v=new T.Vector3();
 for(let i=0;i<position.count;i++){
  u.fromBufferAttribute(position,i).normalize();v.fromBufferAttribute(normal,i);
  assert.ok(u.dot(v)>.999);
 }
 const {width:w,height:h,data}=leaf.material.map.image;
 for(let j=0;j<4;j++){
  let kept=0;
  for(let y=0;y<h/2;y++)for(let x=0;x<w/2;x++){
   const i=(y+(j>>1)*h/2)*w+x+(j%2)*w/2;
   kept+=Number(data[4*i+3]>leaf.material.alphaTest*255);
  }
  assert.ok(kept>w*h*.04&&kept<w*h*.22);
 }
});
test('Street and garden release their shared foliage textures only after the last owner exits',()=>{
 const a=new T.Group(),b=new T.Group();
 const create=(g,garden)=>{
  const k=plantings();k.tree([2,0,1],2.1);
  return k.mount(g,{snow:{value:0},lanterns:{value:1}},garden);
 };
 const x=create(a,true),y=create(b,false);
 let disposed=0;
 for(const o of a.children){
  assert.equal(o.material.map,b.getObjectByName(o.name).material.map);
  o.material.map.addEventListener('dispose',()=>disposed++);
 }
 y.dispose();assert.equal(disposed,0);assert.equal(b.children.length,0);
 x.dispose();assert.equal(disposed,2);assert.equal(a.children.length,0);
 x.dispose();assert.equal(disposed,2);
});
