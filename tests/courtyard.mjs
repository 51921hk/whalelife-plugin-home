/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from '../web/vendor/three.mjs';
import {buildCourtyard,shadowCatcher} from '../web/courtyard.mjs';
import {lightingAt} from '../web/home-light.mjs';

// Stub only the 2D paint surface. Ray tests use the actual batched Three.js triangles.
function canvas(){
 const noop=()=>{};
 const ctx={save:noop,restore:noop,translate:noop,scale:noop,setTransform:noop,
  createImageData:(w,h)=>({data:new Uint8ClampedArray(4*w*h)}),putImageData:noop,
  fillRect:noop,drawImage:noop,createRadialGradient:()=>({addColorStop:noop}),
  beginPath:noop,roundRect:noop,stroke:noop,ellipse:noop,fill:noop};
 return {getContext:()=>ctx};
}
const finishes={stone:{map:new T.Texture()},oak:{map:new T.Texture()}};
globalThis.document={createElement:canvas};
globalThis.matchMedia=()=>({matches:false});
// An installation with a starter pack still carries the old contact map.
// Exercise the legacy cache callback; a larger lawn must not consume it.
const garden=buildCourtyard({finish:name=>finishes[name]},id=>assert.fail('Stale cached projection: '+id));
delete globalThis.matchMedia;
delete globalThis.document;
const {group}=garden;
group.updateMatrixWorld(true);
const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0));
function top(x,z){
 ray.ray.origin.set(x,4,z);
 return ray.intersectObject(group,true)[0]?.point.y;
}
const near=(y,expected)=>assert.ok(Math.abs(y-expected)<1e-5,`${y} ≠ ${expected}`);

test('Porch supports both feet on the visit path and preserves the 2.2 m approach',()=>{
 for(const x of [12.04,12.18,12.32])for(const z of [12.54,12.67,12.83,12.98])near(top(x,z),-.012);
 for(const [z,y] of [[13.36,-.012],[13.39,-.016],[13.72,-.105],[14.2,-.185],[14.65,-.185],[15.09,-.185],[16.44,-.185],[17.35,-.185]])near(top(12.18,z),y);
 const stone=group.getObjectByName('limestone');
 // Check the full width, including potential intrusions from trees, seating or posts.
 for(const m of group.children){
  if(m===stone)continue;
  const p=m.geometry.attributes.position;
  for(let i=0;i<p.count;i++)if(p.getY(i)>-.185)
   assert.ok(p.getX(i)<11.1||p.getX(i)>13.3||p.getZ(i)<12.54||p.getZ(i)>14.8,m.name);
 }
 near(top(3,13.23),-.09);near(top(3,13.337),-.123); // board and recessed seam
 near(top(-1.07,8.4),-.09);
 near(top(8,-1),-.2);assert.equal(top(-5.78,-2.38),undefined);
});

test('Finite courtyard uses opaque matte batches and no additional light',()=>{
 const bounds=new T.Box3().setFromObject(group);
 near(bounds.min.x,-5.80);near(bounds.max.x,25.6);near(bounds.min.z,-2.4);near(bounds.max.z,17.8);
 near(bounds.min.y,-.369);assert.ok(bounds.max.y>1.5&&bounds.max.y<=2.02);
 assert.ok(group.children.length<=8);
 group.traverse(m=>{
  assert.ok(!m.isLight);if(!m.isMesh)return;
  const {roughness,metalness,envMapIntensity,transparent}=m.material;
  assert.ok(m.castShadow&&m.receiveShadow&&!transparent);
  assert.ok(roughness>=.88&&roughness<=1&&metalness===0&&envMapIntensity<=.16);
 });
 assert.equal(group.getObjectByName('deck').material.map,finishes.oak.map);
 assert.equal(group.getObjectByName('limestone').material.map,finishes.stone.map);
 assert.equal(group.getObjectByName('lawn').material.map.image.width,1024);
 near(shadowCatcher().position.y,-.37);
});
test('Garden lighting follows daylight independently of indoor switches, with no private animation loop',()=>{
 const lamp=group.getObjectByName('opal glass').material;
 const glow=(h,mode)=>{garden.daylight(lightingAt(h,mode)[7]);return lamp.emissiveIntensity};
 assert.equal(glow(14,'on'),0);
 assert.ok(glow(22.5,'off')>glow(18.15,'off')&&glow(18.15,'off')>0);
 const source=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
 assert.match(source('index.ts'),/["']courtyard\.mjs["']/);
 assert.doesNotMatch(source('web/plan.mjs'),/courtyard/);
 assert.doesNotMatch(source('web/courtyard.mjs'),/requestAnimationFrame|setInterval|setTimeout/);
});
