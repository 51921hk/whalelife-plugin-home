/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {quickTopics} from '../web/dialogue.mjs';
import {track} from '../web/resident-stride.mjs';
import {pairTime} from '../web/household.mjs';
import {follow} from '../web/resident.mjs';
import {skirtPlayer,ticketTime} from '../web/passage.mjs';
import {sweptDistance} from '../web/roommates.mjs';
import {createWeather} from '../weather-service.mjs';
import {Readable} from 'node:stream';
import {setImmediate as flush} from 'node:timers/promises';

test('quick topics follow the room, forecast and only the intended gift recipient',()=>{
 const inventory={held:null,gifts:[{resident:'primary',id:'lemon',at:10},null]};
 const topics=(who,at)=>quickTopics({kind:'desk'},'snow',inventory,who,at).map(e=>e[1]).join(' ');
 assert.match(topics('primary',20),/蜂蜜柠檬茶.*电脑.*雪/);
 assert.doesNotMatch(topics('primary',600010),/蜂蜜/);
 assert.doesNotMatch(topics('companion',30),/蜂蜜/);
 assert.match(quickTopics(null,'rain',{held:'coffee'},'companion')[0][1],/冰美式/);
});
test('an in-between HUD or status sample cannot advance beyond a first-person collision check',()=>{
 assert.equal(pairTime(14.023,14,true),14);
 assert.equal(pairTime(14.5,14,true),14);
 assert.equal(pairTime(14.5,14),14.12);
 assert.equal(pairTime(14.5,0,true),14.5);
});
function route(){
 const path=[{x:2,z:7},{x:6,z:7}],yaw=Math.PI/2;
 const keys=track(path,yaw,yaw,.79);
 const leg={keys,path,target:{kind:'living',pose:'idle',room:'living',x:6,z:7,yaw},duration:keys.at(-1).t,pause:0};
 const trip={legs:[leg],began:0};
 return {trip,pose:follow(trip,0),elapsed:0,ticket:true,extend(s){this.extension=s}};
}
test('stationary player in an open aisle: bypass reconnects the same trip and ticket with safe clearance',()=>{
 const a=route(),player={x:2.58,z:7},leg=a.trip.legs[0],duration=leg.duration;
 assert(skirtPlayer({safe:()=>true},a,player,null,follow));
 assert(a.extension>0);
 let old=a.pose,elapsed=0;
 for(let t=0;t<=leg.duration;t+=1/90){
  const p=follow(a.trip,t);
  assert(sweptDistance(old,p,player,player)>=.57999);
  assert(Math.hypot(p.x-old.x,p.z-old.z)<.02);
  const progress=ticketTime(a.trip,t);assert(progress>=elapsed-1e-6);
  elapsed=progress;old=p;
 }
 assert(Math.abs(ticketTime(a.trip,leg.duration)-duration)<.0001);
 const end=follow(a.trip,leg.duration+.01);assert.equal(end.motion,'idle');assert.equal(end.x,6);
});
test('player in a narrow passage: never walk through furniture, never release the original trip',()=>{
 const a=route(),dest=a.trip.legs[0].target;
 assert(!skirtPlayer({safe:(a,b)=>Math.abs(b.z-7)<.38},a,{x:2.58,z:7},null,follow));
 assert.equal(a.trip.legs[0].passes,undefined);
 assert.equal(follow(a.trip,10).x,dest.x);
});
test('sidestep checks another resident on the preferred side before committing',()=>{
 const a=route(),peer={x:2.56,z:7.72};
 assert(skirtPlayer({safe:()=>true},a,{x:2.58,z:7},peer,follow));
 for(const k of a.trip.legs[0].passes[0].keys)assert(k.z<=7.001);
});

function fixture(t){
 const now=+new Date(2026,4,15,14);
 t.mock.timers.enable({apis:['Date','setTimeout'],now});
 let handler,count=0,writes=0;
 let cfg={weather:'sun',real:true,since:now-80000,syncedAt:now-80000,temperature:16,
  revision:5,location:{latitude:1.25,longitude:-2.75}};
 const fetches=[];
 const ctx={web:{page(){},api(_,fn){handler=fn}},config:{read:async()=>cfg,save:async(k,v)=>{cfg=v;writes++}}};
 const service=()=>createWeather(ctx,f=>f(),()=>{},async()=>{
  count++;const p=Promise.withResolvers();fetches.push(p);return p.promise;
 });
 async function page(){
  const req=Readable.from([JSON.stringify({op:'load'})]);req.method='POST';req.headers={'content-type':'application/json'};
  let reply;await handler(req,{writeHead:c=>assert.equal(c,200),end:b=>reply=JSON.parse(b)});
  assert(!('location' in reply||'checkedAt' in reply));return reply;
 }
 return {page,service,fetches,get count(){return count},get writes(){return writes}};
}
test('real weather boots nonblocking, coalesces reloads and ignores duplicate launches across restart',async t=>{
 const f=fixture(t),s=f.service();
 await s.init();assert.equal(f.count,1);
 await Promise.all([f.page(),f.page()]);assert.equal(f.count,1);
 f.fetches[0].resolve(Response.json({current:{weather_code:71,temperature_2m:-2}}));await flush();
 assert.equal(s.read(Date.now()).weather,'snow');assert.equal(f.writes,1);
 s.stop();const b=f.service();await b.init();
 t.mock.timers.tick(59999);await f.page();assert.equal(f.count,1);
 t.mock.timers.tick(1);await f.page();assert.equal(f.count,2);
 f.fetches[1].reject(Error('offline'));await flush();
 let state=await f.page();assert(state.stale);assert.equal(state.weather,'snow');assert.equal(f.count,2);
 b.stop();const c=f.service();await c.init();await f.page();assert.equal(f.count,2);
 t.mock.timers.tick(300000);await flush();assert.equal(f.count,3);c.stop();
});

