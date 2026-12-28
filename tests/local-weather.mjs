/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */

import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {setImmediate as tick} from 'node:timers/promises';
import {createWeather,candidates,weatherCode,refreshPeriod} from '../weather-service.mjs';
import {registerHomeNow} from '../bridge-peer.ts';

const temp=(weather_code,temperature_2m)=>Response.json({current:{weather_code,temperature_2m}});
const follow={op:'follow',latitude:32.1282,longitude:-110.9762};
async function host(fetcher,data){
 let handler,cfg=data;
 const ctx={web:{page(){},api(_,fn){handler=fn}},config:{
  read:async()=>cfg,save:async(k,v)=>{assert.equal(k,'home-weather-v1.json');cfg=structuredClone(v)}
 }};
 const svc=createWeather(ctx,f=>f(),()=>{},fetcher);
 await svc.init();
 async function post(cmd){
  const req=Readable.from([JSON.stringify(cmd)]);req.method='POST';req.headers={'content-type':'application/json'};
  let result;
  await handler(req,{writeHead:c=>assert.equal(c,200),end:b=>result=JSON.parse(b)});
  assert(!/latitude|longitude|location/.test(JSON.stringify(result)));
  return result;
 }
 return {post,svc,state:()=>svc.read(Date.now()),config:()=>cfg};
}
test('WMO weather codes map to four scene families. Invalid readings never imply sunshine',()=>{
 for(const [family,codes] of Object.entries({sun:[0,1],cloud:[2,3,45,48],rain:[51,53,55,56,57,61,63,65,66,67,80,81,82,95,96,99],snow:[71,73,75,77,85,86]}))
  for(const code of codes)assert.equal(weatherCode(code),family);
 for(const v of [undefined,null,'1',8,101])assert.equal(weatherCode(v),null);
});
test('City search and optional network location use fixed providers and drop IPs, invalid coordinates and extra fields',async()=>{
 const coords={latitude:32.13,longitude:-110.98},place={name:'Test',...follow,ip:'private'};
 for(const op of ['search','locate']){
  const found=await candidates({op,query:'AB'},AbortSignal.timeout(5000),async(url,init)=>{
   assert.equal(new URL(url).hostname,op==='search'?'geocoding-api.open-meteo.com':'ipwho.is');
   assert.equal(init.credentials,'omit');assert.equal(init.redirect,'error');
   return Response.json({success:true,...place,results:[place,{...place,latitude:399}]});
  });
  assert.deepEqual(found,[{...coords,label:'Test'}]);
 }
});
test('Real weather is opt-in. 20 minute refresh, offline retry, decoration preservation, restart and removal',async t=>{
 const now=+new Date(2026,2,13,14);
 t.mock.timers.enable({apis:['Date','setTimeout'],now});
 let calls=0;
 const server=async url=>{
  calls++;const u=new URL(url);
  assert.equal(u.hostname,'api.open-meteo.com');
  assert.equal(u.searchParams.get('latitude'),'32.13');assert.equal(u.searchParams.get('longitude'),'-110.98');
  if(calls===2)throw Error('offline');
  return calls===1?temp(63,13.8):temp(73,-3);
 };
 const a=await host(server);
 assert((await a.post({...follow,latitude:99})).error);
 t.mock.timers.tick(refreshPeriod);await tick();assert.equal(calls,0);
 await a.post(follow);await tick();assert.equal(calls,1);assert.equal(a.state().weather,'rain');
 await a.post({key:'lights',value:true});
 t.mock.timers.tick(refreshPeriod-1);await tick();assert.equal(calls,1);
 t.mock.timers.tick(1);await tick();assert.equal(calls,2);assert(a.state().stale);assert.equal(a.state().temperature,13.8);
 t.mock.timers.tick(300000);await tick();assert.equal(calls,3);assert(!a.state().stale);assert.equal(a.state().weather,'snow');
 assert(a.state().lights);a.svc.stop();
 const b=await host(server,a.config());assert.deepEqual(b.state(),a.state());
 await b.post({key:'auto',value:true});assert(!b.config().location&&!b.state().real&&b.state().temperature===undefined);
 t.mock.timers.tick(refreshPeriod*3);await tick();assert.equal(calls,3);
 b.svc.stop();
});
test('Manual selection wins over an in-flight external read, even if fetch ignores cancellation',async()=>{
 const gate=Promise.withResolvers();
 const a=await host(()=>gate.promise);
 await a.post(follow);await a.post({key:'weather',value:'cloud'});
 gate.resolve(temp(0,19));await tick();
 assert.equal(a.state().weather,'cloud');assert(!a.state().real&&!a.config().location);a.svc.stop();
});
test('Both current-state tools expose a measured temperature, distinguish stale readings and never echo coordinates',async()=>{
 for(const residentId of ['primary','companion']){
  let def;
  const p={residentId,room:'客厅',kind:'idle',motion:'idle',description:'在客厅',...follow,weather:'snow',realWeather:true,temperature:-1.5,startedAt:Date.now(),updatedAt:Date.now()};
  registerHomeNow({sessions:{current:async()=>'local'},tools:{registerTransient:v=>def=v}},()=>p);
  const before=JSON.stringify(def);
  for(const stale of [false,true]){
   p.weatherStale=stale;
   const {content}=await def.run({scope:'now'},{channel:'web',id:'local',permission:'ask',personaId:'owner'});
   assert.equal(content.temperature,-1.5);assert.equal(content.weatherStale,stale);
   assert.match(content.text,stale?/上次同步的天气为雪.*离线/:/当前同步天气为雪.*-1.5/);
   assert.doesNotMatch(JSON.stringify(content),/latitude|longitude|32\.1282|110\.9762/);
  }
  assert.equal(JSON.stringify(def),before);
 }
});
