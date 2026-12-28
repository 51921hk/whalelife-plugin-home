/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {streetHint,streetArea,streetName,streetFree,streetFloor,streetMargin,streetSafe,streetLoop,streetBays} from '../web/street-map.mjs';
import {boundaries} from '../web/vista-kit.mjs';
import {streets} from '../web/vista-street.mjs';

const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
function samples(points){
 const result=[];
 for(let i=1;i<points.length;i++){
  const a=points[i-1],b=points[i],n=Math.ceil(distance(a,b)/.002);
  for(let j=0;j<n;j++)result.push({x:a.x+(b.x-a.x)*j/n,z:a.z+(b.z-a.z)*j/n});
 }
 result.push(points.at(-1));
 return result;
}
test('环街双向闭环四角、石柱与独立停靠位保持安全余量',()=>{
 const path=streetLoop(),tour=samples(path);
 assert.deepEqual(path,streetLoop(-1).reverse());
 assert.deepEqual(path[0],{x:12.18,z:17.26});
 assert.deepEqual(path.at(-1),path[0]);
 assert.deepEqual(path.at(-2),path[1]);
 assert.equal(new Set(path.slice(1,-2).map(p=>p.x+','+p.z)).size,path.length-3);
 assert.ok(tour.every(p=>streetMargin(p)>.285));
 for(const dir of [1,-1]){
  const route=streetLoop(dir),stops=streetBays(dir);
  assert.equal(stops.length,4);
  for(const bay of stops){
   assert.ok(streetSafe(route[bay.index],bay)&&streetSafe(bay,route[bay.index]));
   assert.ok(tour.every(p=>distance(p,bay)>.92));
  }
 }
});

test('实际四街花台、护栏、街灯、售货机、公告栏与室外边界不可穿行',()=>{
 const noop=()=>{};
 let planters=0;
 streets({quad:noop,rod:noop,tree:noop,light:noop,crown:noop,shade:noop,
  box(f,u,y,v,w,h){
   if(y!==-.122||!v)return;
   const [x,,z]=f(u,y,v);
   if(h===.172)planters++;
   assert.ok(!streetFree({x,z},0),'街道装置 '+[x,z]);
  }
 },boundaries());
 assert.equal(planters,12);
 for(const p of [{x:12.18,z:33.1},{x:-20,z:-15},{x:12.95,z:18.5},{x:NaN,z:18},{x:1,z:Infinity}])
  assert.ok(!streetFree(p));
 assert.ok(!streetSafe({x:12.18,z:19.72},{x:12.18,z:-3.78}));
 assert.ok(!streetFree({x:2,z:23.72},.05));
});

test('门槛斜坡与四向斑马线过街连通，机动车道不允许斜穿',()=>{
 const gate=z=>({x:12.18,z});
 assert.ok(streetArea(gate(17.26)));
 assert.equal(streetName(gate(17.63)),'');
 assert.ok(streetFloor(gate(17.97))<streetFloor(gate(18.09)));
 assert.ok(streetFloor(gate(18.09))<streetFloor(gate(18.21)));
 for(const [name,x,z,dx,dz] of [['南街',12.18,18.17,0,1],['北街',2.98,-2.77,0,-1],
                                ['西街',-6.17,-.98,-1,0],['东街',25.97,16.38,1,0]]){
  const q=(d,u=0)=>({x:x+d*dx-u*dz,z:z+d*dz+u*dx});
  assert.ok(streetSafe(q(1),q(12.4)));
  assert.ok(streetSafe(q(12.4),q(1)));
  assert.equal(streetName(q(5)),name+'斑马线');
  assert.equal(streetName(q(12.4)),name+'人行道');
  assert.equal(streetFloor(q(1)),-.122);
  assert.equal(streetFloor(q(3.7)),-.105);
  assert.equal(streetFloor(q(5)),-.22);
  assert.ok(!streetFree(q(5,1.02)));
  assert.ok(!streetFree(q(5,-1.03)));
 }
});

test('Expanded street survey · clear side-by-side crossings and broad uninterrupted promenade on each side',()=>{
 for(const {side,length,f} of boundaries()){
  const cross=side==='south'?-2.28:side==='north'?-6.92:length/2-1.79;
  const point=(u,d)=>{const [x,,z]=f(u,0,-d);return {x,z}};
  for(const offset of [-.83,.83]){
   assert.ok(streetSafe(point(cross+offset,1.55),point(cross+offset,12.75)),side+': '+offset);
   assert.equal(streetHint(point(cross+offset,3.49)),'');
  }
  assert.match(streetHint(point(cross-2,3.49)),/斑马线/);
  assert.ok(streetSafe(point(-length/2,1.55),point(length/2,1.55)));
  assert.ok(streetSafe(point(-length/2,13),point(length/2,13)));
 }
});
