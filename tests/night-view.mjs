/*! SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {nightSetting,eyeAdaptation,lightBalance,lightingAt} from '../web/home-light.mjs';

test('Night display setting persists independently and survives unavailable storage',()=>{
 const store=new Map([['home-lamps-v1','off']]),host=new EventTarget(),control=new EventTarget();
 host.localStorage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)};
 let changes=0;
 const open=()=>nightSetting(control,host,()=>changes++);
 const a=open();
 assert.equal(control.value,'dim');
 control.value='bright';control.dispatchEvent(new Event('change'));assert.equal(a.boost,1);
 a.dispose();
 const b=open();
 assert.equal(control.value,'bright');
 const key=[...store.keys()][1];
 store.set(key,'standard');host.dispatchEvent(Object.assign(new Event('storage'),{key}));
 assert.equal(b.boost,.48);assert.equal(changes,2);
 store.set(key,'invalid');host.dispatchEvent(new Event('storage'));assert.equal(b.boost,0);
 assert.equal(store.get('home-lamps-v1'),'off');b.dispose();
 Object.defineProperty(host,'localStorage',{get(){throw Error('blocked')}});
 const c=open();control.value='standard';control.dispatchEvent(new Event('change'));
 assert.equal(c.boost,.48);c.dispose();
});

test('Eye adaptation smoothly reverses mid-fade and stops after 410 ms',()=>{
 const a=eyeAdaptation();
 assert.equal(a.sample(800,1),0);assert(a.pending);
 assert.equal(a.sample(1005,1),.5);assert.equal(a.sample(1010,0),.5);
 assert.equal(a.sample(1215,0),.25);assert.equal(a.sample(1420,0),0);
 assert(!a.pending);a.sample(2000,1);assert.equal(a.sample(2410,1),1);assert(!a.pending);
 assert.equal(a.sample(1e6,1),1);
});

test('Display presets vary night fill and exposure without touching solar time or switching a lamp',()=>{
 for(const weather of ['sun','rain','cloud','snow']){
  const day=lightingAt(14,'off',weather),night=lightingAt(22.5,'on',weather);
  assert.deepEqual(lightBalance(day[7],0,0),lightBalance(day[7],1,1));
  const dim=lightBalance(night[7],1,0),orbit=lightBalance(night[7],0,0);
  assert(dim.exposure<orbit.exposure&&orbit.exposure>=.94);
  assert(dim.ambient<.4&&dim.fill<.3&&dim.reflection<.06);
  const standard=lightBalance(night[7],1,.48),bright=lightBalance(night[7],1,1);
  for(const key of ['ambient','exposure','reflection','fill']){
   assert(dim[key]<standard[key]&&standard[key]<bright[key]);
  }
  assert.equal(day[8],0);assert.equal(night[8],1);
 }
});
