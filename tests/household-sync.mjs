/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {setTimeout as delay} from 'node:timers/promises';
import {household,notifyHousehold} from '../web/household.mjs';
import {switchRuntime} from '../web/home-runtime.mjs';

test('Two windows: recover a missed revision, broadcast settings and suspend cleanly',async t=>{
 const open=new Set(),posts=[],elements=new Map();
 let current={revision:1,mode:'visit',visit:'away',scale:.87,path:'',avatar:'',models:[]};
 let reloads=0,reads=0;
 const getElementById=id=>{
  if(!elements.has(id))elements.set(id,{dataset:{},classList:{toggle(){}},setAttribute(){},replaceChildren(){},add(){}});
  return elements.get(id);
 };
 const NativeChannel=globalThis.BroadcastChannel;
 class Channel extends NativeChannel{
  constructor(name){super(name);open.add(this)}
  close(){open.delete(this);super.close()}
 }
 const globals={
  window:new EventTarget(),document:{getElementById,hidden:true},Option:class {},
  localStorage:{removeItem(){}},BroadcastChannel:Channel,
  location:{reload(){reloads++}},
  async fetch(url,opts){
   if(url==='./guest-agenda')return Response.json({revision:0});
   assert.equal(url,'./household');
   if(!opts.body){reads++;return Response.json(current)}
   const cmd=JSON.parse(opts.body);posts.push(cmd.revision);
   if(cmd.revision!==current.revision)return Response.json({error:'stale',current},{status:409});
   const change=cmd.op==='model'?{scale:cmd.scale,path:cmd.path}:{mode:cmd.mode};
   current={...current,...change,revision:current.revision+1};
   return Response.json(current);
  }
 };
 const old=new Map(Object.keys(globals).map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
 t.mock.method(globalThis,'setInterval',()=>undefined);
 t.after(()=>{
  switchRuntime(false);
  for(const ch of open)ch.close();
  for(const [k,desc] of old)if(desc)Object.defineProperty(globalThis,k,desc);else delete globalThis[k];
 });
 Object.assign(globalThis,globals);
 const house=household({coordinate(){}},()=>{});
 await house.ready;assert.equal(open.size,1);
 assert.equal(house.state().cfg.revision,1);
 await import('../web/preferences.mjs');
 const submit=()=>getElementById('guest-form').onsubmit({preventDefault(){}});
 const waitForSync=async()=>{
  for(let i=0;i<100&&house.state().cfg.revision!==current.revision;i++)await delay(10);
  assert.equal(house.state().cfg.revision,current.revision);
 };
 // Another client changed clothing, but its notification was lost. Never replay an edit.
 current={...current,revision:2,outfit:2};
 await house.mode('home');
 assert.deepEqual(posts,[1]);assert.equal(house.state().cfg.outfit,2);
 assert.match(house.state().error,/重试/);assert.equal(reloads,0);
 await house.mode('home');
 assert.deepEqual(posts,[1,2]);assert.equal(house.state().cfg.mode,'home');assert.equal(house.state().error,'');
 // Preferences is stale, too. Restore current form values before accepting a new submit.
 await submit();assert.match(getElementById('guest-saved').textContent,/重试/);
 assert.equal(getElementById('guest-scale').value,87);
 getElementById('guest-scale').value='91';await submit();await waitForSync();
 assert.deepEqual(posts,[1,2,1,3]);assert.equal(house.state().cfg.scale,.91);
 assert.equal(reloads,1);assert.equal(open.size,1);
 for(const key of ['path','avatar']){
  current={...current,revision:current.revision+1,[key]:'alternative'};
  await house.mode('visit');assert.equal(house.state().cfg[key],'alternative');
 }
 assert.equal(reloads,3);
 switchRuntime(false);assert.equal(open.size,0);
 const n=reads;
 current={...current,revision:current.revision+1,scale:.89};
 notifyHousehold(current.revision);await delay(15);
 assert.equal(reads,n);assert.equal(reloads,3);assert.equal(open.size,0);
 switchRuntime(true);await waitForSync();assert.equal(reloads,4);assert.equal(open.size,1);
 window.dispatchEvent(new Event('pagehide'));assert.equal(open.size,0);
});
