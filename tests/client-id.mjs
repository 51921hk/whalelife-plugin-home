/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {clientId} from '../web/home-runtime.mjs';
import {videoSource} from '../web/device.mjs';
import {blank,validate} from '../web/routine-config.mjs';

test('Client IDs use native randomUUID where available and keep its receiver',()=>{
 const uuid='24281276-26c1-4a05-8045-000000000001';
 const source={randomUUID(){assert.equal(this,source);return uuid}};
 assert.equal(clientId(source),uuid);
});

test('LAN HTTP client IDs use fresh bytes and retain UUID v4 version and variant bits',()=>{
 let calls=0;
 const source={getRandomValues(bytes){
  assert.equal(this,source);
  assert(bytes instanceof Uint8Array);
  assert.equal(bytes.length,16);
  return bytes.fill(calls++?255:0);
 }};
 assert.equal(clientId(source),'00000000-0000-4000-8000-000000000000');
 assert.equal(clientId(source),'ffffffff-ffff-4fff-bfff-ffffffffffff');
 assert.equal(calls,2);
 assert.throws(()=>clientId({getRandomValues(){throw Error('unavailable')}}),/unavailable/);
});

test('HTTP client IDs are accepted in local video links and custom activities',()=>{
 const source={getRandomValues(bytes){return bytes.map((_,i)=>i)}};
 const id=clientId(source);
 assert.equal(id,'00010203-0405-4607-8809-0a0b0c0d0e0f');
 const page='local-video:'+id;
 assert.deepEqual(videoSource(page),{page,kind:'local'});
 const config=blank();
 config.custom.push({id:'c-'+id,kind:'sofa',title:'休息',note:'',scope:'primary',periods:['dusk'],enabled:true,weight:1,min:480,max:900});
 assert.equal(validate(config).custom[0].id,'c-'+id);
});
