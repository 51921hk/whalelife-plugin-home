/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../web/vendor/three.mjs';
import {createVista} from '../web/vista.mjs';
import {cx,cz,boundaries} from '../web/vista-kit.mjs';

const scene=new T.Scene(),vista=createVista(scene);
const [land]=scene.children[0].children;
const {position:p,paint,detail:d}=land.geometry.attributes;
const uniforms=land.material.uniforms;
test.after(()=>{
 let fields=0,grains=0;
 uniforms.gardenField.value.addEventListener('dispose',()=>fields++);
 uniforms.grain.value.addEventListener('dispose',()=>grains++);
 vista.dispose();
 assert.deepEqual([fields,grains],[1,1]);
});

test('Exterior triangles keep their material identity and stay clear of rooms and the front steps',()=>{
 assert.equal(p.count,d.count);
 assert.equal(p.count,paint.count);
 assert.ok(p.array.every(Number.isFinite));
 const idx=land.geometry.index.array;
 for(let i=0;i<idx.length;i+=3){
  const a=d.getX(idx[i]),b=d.getX(idx[i+1]),c=d.getX(idx[i+2]);
  // In particular, distant light quads must never splice into a mountain strip.
  if(a===undefined||a!==b||b!==c)assert.fail('Invalid or mixed triangle '+i/3);
 }
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
  if(y<=-.2)continue;
  if(x>=0&&x<=19.8&&z>=0&&z<=12.36)assert.fail('Interior overlap at vertex '+i);
  if(x>11.1&&x<13.3&&z>=12.36&&z<14.8&&y<1.5)assert.fail('Obstructed doorstep at vertex '+i);
 }
});

test('Ridges and village lights sit beyond even the diagonal back-street roofs',()=>{
 let block=0,near=Infinity,far=0;
 for(let i=0;i<p.count;i++){
  const r=Math.hypot(p.getX(i)-cx,p.getZ(i)-cz);
  if(d.getX(i)>=13){near=Math.min(near,r);far=Math.max(far,r)}
  else if(p.getY(i)>0)block=Math.max(block,r);
 }
 assert.ok(near>block+.75);
 assert.ok(far+16<100);
});

test('All four street fronts have separate sidewalks and a recessed carriageway',()=>{
 const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0),0,.4);
 const physical=new T.Mesh(land.geometry,land.material);
 for(const {f,side} of boundaries()){
  const heights=[];
  for(const [depth,surface] of [[1,7],[7,6],[13,7]]){
   ray.ray.origin.fromArray(f(.337,.03,-depth));
   const hit=ray.intersectObject(physical,false).find(h=>d.getX(h.face.a)===surface);
   assert.ok(hit,side+' missing street surface '+surface);
   heights.push(hit.point.y);
  }
  assert.ok(heights[1]+.05<Math.min(heights[0],heights[2]));
 }
});

test('The window batch carries full curtain UVs, independent room lighting and layered distant ridges',()=>{
 const layers=new Set(),shades=new Set();
 let lit=0,unlit=0;
 for(let i=0;i<p.count;i++){
  if(d.getX(i)===13)layers.add(Math.round(Math.hypot(p.getX(i)-cx,p.getZ(i)-cz)));
  if(d.getX(i)!==9)continue;
  const uv=new Set();
  for(let j=i;j<i+4;j++){
   assert.equal(d.getX(j),9);
   uv.add(d.getY(j)+','+d.getZ(j));
  }
  assert.deepEqual(uv,new Set(['0,0','0,1','1,0','1,1']));
  if(paint.getW(i)>0){
   lit++;
   shades.add([paint.getX(i),paint.getY(i),paint.getZ(i)].join('/'));
  }else unlit++;
  i+=3;
 }
 assert.ok(lit+unlit>=200&&lit>0&&unlit>0&&shades.size>=3);
 assert.ok(layers.size>=3&&[...layers].filter(r=>r>45).length>=2);
});

test('Projected lamp and contact maps stay local and weather switches reuse both textures',()=>{
 const field=uniforms.gardenField.value,grain=uniforms.grain.value;
 assert.equal(grain.wrapS,T.RepeatWrapping);assert.equal(grain.wrapT,T.RepeatWrapping);
 assert.ok(grain.generateMipmaps&&field.generateMipmaps);
 const {width,height,data}=field.image;
 const peaks=[0,0,0,0];
 for(let i=0;i<data.length;i++)peaks[i%4]=Math.max(peaks[i%4],data[i]);
 assert.ok(peaks.every(n=>n>100));
 const middle=4*(width*(height>>1)+(width>>1));
 assert.deepEqual([...data.slice(middle,middle+4)],[0,0,0,0]);
 for(const w of ['rain','snow','cloud','sun']){
  vista.update(true,0,23,w);
  assert.equal(uniforms.wetRoad.value,Number(w==='rain'));
  assert.equal(uniforms.snow.value,Number(w==='snow'));
  assert.equal(uniforms.gardenField.value,field);
  assert.equal(uniforms.grain.value,grain);
 }
});
