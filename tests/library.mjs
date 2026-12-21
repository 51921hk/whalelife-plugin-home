/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
import {openDay} from '../life/agenda.mjs';
import {shelves,names} from '../web/wardrobe.mjs';
import {normalizeLook} from '../web/house.mjs';
import {inspectGlb} from '../web/glb-format.mjs';
import {quiltBed} from '../web/resident-activity.mjs';
import {isTelevision} from '../web/device.mjs';
const bytes=f=>readFileSync(new URL('../'+f,import.meta.url));
const check=(file,hash)=>assert.equal(createHash('sha256').update(bytes(file)).digest('hex'),hash,file);
const home=JSON.parse(bytes('library/layout.json'));
const items=new Map(home.items.map(x=>[x.id,x])),assets=new Map(home.assets.map(a=>[a.id,a]));
assert.equal(home.revision,0);assert.equal(home.room,undefined);assert.equal(home.roomOps,undefined);
assert.equal(items.size,79);assert.equal(assets.size,61);
assert(home.categories.some(c=>c.id==='general'));
assert.equal(readdirSync(new URL('../library/furniture',import.meta.url)).length,61);
for(const a of assets.values()){
 assert(home.categories.some(c=>c.id===a.category));
 assert.match(a.model.hash,/^[a-f0-9]{64}$/);
 check('library/furniture/'+a.model.hash+'.glb',a.model.hash);
}
const previews=readdirSync(new URL('../library/previews',import.meta.url));
assert.equal(previews.length,126);
for(const f of previews)check('library/previews/'+f,f.slice(0,-5));
for(const a of assets.values())for(const v of Object.values(a.views))assert(previews.includes(v.hash+'.webp'));
for(const i of items.values()){
 assert(assets.has(i.assetId));if(i.supportId)assert(items.has(i.supportId));assert(!('video' in i));
}
assert.equal(home.items.filter(i=>isTelevision(i,assets.get(i.assetId))).length,1);
assert.equal(home.items.filter(i=>assets.get(i.assetId).model.hash===quiltBed).length,2);
normalizeLook(JSON.parse(bytes('library/finishes.json')));
assert.equal(names.length,17);
assert.equal(new Set(shelves.flatMap(s=>s.items)).size,17);
for(const i of shelves.flatMap(s=>s.items)){
 const f='web/wardrobe/'+i;
 assert.equal(bytes(f+'.webp').toString('ascii',8,12),'WEBP');
 const doc=inspectGlb(bytes(f+'.glb')),attrs=doc.meshes[0].primitives[0].attributes;
 assert.equal(doc.skins?.length||0,0);
 for(const name of ['_BONES','_INFLUENCE'])assert.equal(doc.accessors[attrs[name]].count,doc.accessors[attrs.POSITION].count);
}
let seed=1142;const rng=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
for(const role of ['primary','companion']){
 let plan;
 for(let d=0;d<35;d++){
  plan=openDay(plan,new Date(2026,2,1+d,8),rng,role);
  assert.equal(plan.role,role);assert(plan.events.length>=2&&plan.events.length<=4);
  for(const e of plan.events)assert(!plan.archive.some(a=>a.used.includes(e.title)));
 }
}
console.log('61 models, 79 placements, 126 previews, 17 wearable assets and two independent 35-day schedules passed.');

