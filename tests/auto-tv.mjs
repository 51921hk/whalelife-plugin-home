/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {viewingPolicy} from '../web/television.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {Writable} from 'node:stream';
import {biliStreams} from '../living-media.mjs';
import {livingPlayer} from '../web/living-player.mjs';
import {nextChannels} from '../web/living-panel.mjs';
import {televisionSurface} from '../web/tv-panel.mjs';
import {houseCapabilities} from '../web/resident-agenda.mjs';
import {openDay,drive} from '../life/agenda.mjs';
import * as T from '../web/vendor/three.mjs';

const first='BV1B7411m7LV',second='BV1m2UezUED9';
test('A remembered Bilibili programme is available without a shelf, a valid fallback does not complete another episode',()=>{
 const doc={assets:[{id:'a',name:'电视'},{id:'b',name:'沙发'}],items:[{id:'a',assetId:'a',video:first},{id:'b',assetId:'b'}]};
 const caps=houseCapabilities(doc,[],[]);assert(caps.lastChannel&&caps.available.includes('tvPick'));
 doc.items[0].video='https://example.org/private.mp4';
 assert.equal(houseCapabilities(doc,[],[]).lastChannel,false);
 const shelf=[{source:second},{source:first},{source:'https://example.org/film.mp4'},{source:'https://www.bilibili.com/video/'+first+'/'}];
 assert.deepEqual(nextChannels(shelf[1],shelf),[shelf[2],shelf[0]]);
 const now=new Date(2026,7,3,16),plan=openDay(null,now);
 plan.events=[{id:'one',at:'00:00',title:'客厅看电视',kind:'tv',video:first,state:'pending',edited:true}];
 const c={available:caps.available,realClock:false,phase:'dusk',tv:{power:false,state:'off'}};
 drive(plan,c,{},now);assert.equal(plan.active.kind,'tvPick');
 c.tv={power:true,state:'waiting'};drive(plan,c,{},now);assert.equal(plan.active.kind,'tvPick');
 c.tv={power:true,state:'playing',video:second};drive(plan,c,{},now);
 assert.equal(plan.active.kind,'tv');assert.equal(plan.events[0].state,'pending');assert(!plan.active.event);
});
test('Only the resolver can issue a same-origin stream and byte ranges survive proxying',async()=>{
 const ctrl=new AbortController();let count=0;
 const media=biliStreams(ctrl.signal,async(url,opts)=>{
  count++;assert.equal(opts.headers.Range,'bytes=2-4');assert.equal(opts.redirect,'manual');
  return new Response('abc',{status:206,headers:{'content-range':'bytes 2-4/12','content-type':'video/mp4'}});
 });
 assert.equal(media.grant('https://example.org/video.mp4'),'');
 const ticket=media.grant('https://upos-hz-mirrorakam.akamaized.net/a.mp4?secret=never-in-browser').split('stream=')[1];
 assert(ticket&&!ticket.includes('secret'));
 async function run(id,range){
  let payload='',status,headers;
  const sink=new Writable({write(buf,enc,done){payload+=buf;done()}});
  sink.writeHead=(code,h)=>{status=code;headers=h};
  await media.serve(id,{headers:{range}},sink,ctrl.signal);
  return {payload,headers,status};
 }
 const r=await run(ticket,'bytes=2-4');assert.equal(r.status,206);assert.equal(r.payload,'abc');
 assert.equal(r.headers['Content-Range'],'bytes 2-4/12');assert.equal(r.headers['Content-Type'],'video/mp4');
 assert.equal((await run(ticket,'bytes=0-1,5-6')).status,416);
 ctrl.abort();assert.equal((await run(ticket,'bytes=2-4')).status,410);assert.equal(count,1);
});
test('No-click player is muted before play, real progress is required, user may unmute, teardown releases audio',async()=>{
 const saved=new Map(['window','document','fetch'].map(k=>[k,globalThis[k]]));
 let element,denied=false;
 const calls=[],states=[];
 class V extends EventTarget{
  paused=true;currentTime=0;videoWidth=0;readyState=0;textTracks=[];
  async play(){calls.push(this.muted);if(denied&&!this.muted)throw new DOMException('activation','NotAllowedError');
   this.paused=false;this.dispatchEvent(new Event('play'))}
  pause(){this.paused=true}
  removeAttribute(){} load(){} remove(){this.detached=true}
 }
 try{
  globalThis.window=new EventTarget();globalThis.document={createElement:()=>new V()};
  globalThis.fetch=async()=>Response.json({items:[]});
  const player=livingPlayer({append:v=>element=v},v=>states.push(v),()=>{});
  const src={kind:'direct',page:'https://example.org/a.mp4'};
  await player.load(src,true,false,'session',true);assert.deepEqual(calls,[true]);
  element.dispatchEvent(new Event('timeupdate'));assert(!states.includes('playing'));
  element.videoWidth=640;element.readyState=4;
  for(const t of [1,1.25]){element.currentTime=t;element.dispatchEvent(new Event('timeupdate'))}
  assert.equal(player.describe().state,'playing');assert(player.sound());assert(!element.muted);
  player.clear();assert(element.detached&&element.muted&&element.paused);
  denied=true;await player.load(src,true,false,'other',false);assert.deepEqual(calls,[true,false,true]);player.clear();
 }finally{for(const [k,v]of saved)if(v===undefined)delete globalThis[k];else globalThis[k]=v}
});
test('A shared video surface stays on the dynamic layer, uses scene depth, and cancels its frame listener',()=>{
 const scene=new T.Scene(),surface=televisionSurface(scene,()=>{}),camera=new T.OrthographicCamera();
 const pose={right:new T.Vector3(1,0,0),up:new T.Vector3(0,.6,0),normal:new T.Vector3(0,0,1),center:new T.Vector3()};
 let released=false;
 const v={readyState:4,videoWidth:640,requestVideoFrameCallback(){return 17},cancelVideoFrameCallback(id){released=id===17}};
 assert(surface.update(pose,v,camera));
 const screen=scene.getObjectByName('tv-picture');
 assert(screen.visible&&screen.material.isMeshBasicMaterial&&screen.material.depthTest);
 assert(!screen.material.toneMapped);assert.equal(screen.layers.mask,5);
 const map=screen.material.map;assert(map.isVideoTexture);
 assert(surface.update(pose,v,camera));assert.equal(screen.material.map,map);
 assert(!surface.update(null,null,camera));assert(!screen.visible&&released);assert.equal(screen.material.map,null);
});

test('Automatic power follows the last viewer, not the first to leave, and restarts the grace on return',()=>{
 const policy=viewingPolicy();
 const tick=(t,a=false,b=false)=>policy.due('playing',a||b,false,t);
 policy.set('one',true);
 for(let t=0;t<11000;t+=500)assert(!tick(t)); // first selection / agenda handoff
 for(let t=11000;t<30000;t+=500)assert(!tick(t,t<16000,t>=12000));
 for(let t=30000;t<36000;t+=500)assert(!tick(t));
 assert(!tick(36000,true));
 for(let t=36500;t<42500;t+=500)assert(!tick(t));
 assert(tick(42500));
 policy.set('one',false);
 assert(!tick(43000));
});
test('User TV, a protected view, pause, buffering and a hidden tab never consume unattended time',()=>{
 const policy=viewingPolicy(),step=(t,state='playing',held=false)=>policy.due(state,false,held,t);
 for(let t=0;t<35000;t+=1000)assert(!step(t));
 policy.set('a',true,true);
 for(let t=35000;t<=40500;t+=500)assert(!step(t));
 for(let t=41000;t<50000;t+=500)assert(!step(t,'playing',true));
 for(let t=50000;t<71000;t+=500)assert(!step(t,'paused'));
 for(let t=71000;t<89000;t+=500)assert(!step(t,'waiting'));
 for(let t=89000;t<=94500;t+=500)assert(!step(t));
 for(let t=182000;t<188000;t+=500)assert(!step(t));
 assert(step(188000));
});
test('Power ownership survives a same-session handoff and cannot leak to a manual programme or legacy session',()=>{
 const storage=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 const map=new Map();
 try{
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{setItem:(k,v)=>map.set(k,v),getItem:k=>map.get(k),removeItem:k=>map.delete(k)}});
  const a=viewingPolicy(),b=viewingPolicy();
  a.restore('before');assert(!a.enabled());
  a.set('a',true);b.restore('a');assert(b.enabled());
  b.restore('b');assert(!b.enabled());b.set('b',true);
  a.set('a',false);b.restore('b');assert(b.enabled());
  b.set('b',false);a.restore('b');assert(!a.enabled());assert.equal(map.size,0);
 }finally{
  if(storage)Object.defineProperty(globalThis,'localStorage',storage);else delete globalThis.localStorage;
 }
});
test('Completed or failed automatic shows shut down even with stale seat data and allow a retry to take over',()=>{
 for(const state of ['ended','error']){
  const policy=viewingPolicy();policy.set('a',true);
  assert(!policy.due(state,true,false,0));
  assert(!policy.due('waiting',true,false,750));
  assert(!policy.due('playing',true,false,1500));
  assert(!policy.due(state,true,false,2250));
  assert(!policy.due(state,true,false,3000));
  assert(policy.due(state,true,false,3750));
  policy.set('a',false);
  assert(!policy.due(state,false,false,4500));
 }
});

test('An explicit TV choice can be made while off, and outlives power cycles, manual retunes and reloads',()=>{
 const old=Object.getOwnPropertyDescriptor(globalThis,'localStorage'),cache=new Map();
 try{
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
   getItem:k=>cache.get(k)??null,setItem:(k,v)=>cache.set(k,String(v)),removeItem:k=>cache.delete(k)
  }});
  const panel=viewingPolicy(),other=viewingPolicy();
  assert(!panel.enabled());
  panel.choose(true);assert(panel.enabled());
  assert.deepEqual([...cache.values()],['1']);
  const [key]=cache.keys();
  other.sync(key,'');assert(other.enabled());
  panel.set('manual',false);assert(panel.enabled());
  panel.set('manual',false,true);assert(panel.enabled());
  panel.set('automatic',true);panel.set('automatic',false);
  const reloaded=viewingPolicy();reloaded.restore('');assert(reloaded.enabled());
  reloaded.choose(false);assert(!reloaded.enabled());
  reloaded.set('next',true);assert(!reloaded.enabled());
  other.sync(key,'next');assert(!other.enabled());
  const next=viewingPolicy();next.restore('next');assert(!next.enabled());
  for(let t=0;t<=30000;t+=750)assert(!next.due('playing',false,false,t));
  next.choose(true);assert(next.enabled());
  for(let t=30000;t<36000;t+=750)assert(!next.due('playing',false,false,t));
  assert(next.due('playing',false,false,36000));
  next.set('next',false);assert(next.enabled());
  cache.clear();next.sync(null,'');assert(!next.enabled());
 }finally{if(old)Object.defineProperty(globalThis,'localStorage',old);else delete globalThis.localStorage}
});
test('The TV auto-off control is available without a running decoder, even with storage blocked',()=>{
 const old=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 try{
  Object.defineProperty(globalThis,'localStorage',{configurable:true,get(){throw Error('blocked')}});
  const p=viewingPolicy();p.choose(true);p.set('manual',false);
  assert(p.enabled());p.restore('');assert(p.enabled());
  p.choose(false);p.set('actor',true);assert(!p.enabled());
 }finally{if(old)Object.defineProperty(globalThis,'localStorage',old);else delete globalThis.localStorage}
});
