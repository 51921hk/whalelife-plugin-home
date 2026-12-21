/*! SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {furnishingsForResident} from '../web/resident-path.mjs';
import {navigator} from '../web/resident-nav.mjs';
import {strollPath} from '../web/resident-stroll.mjs';
import {resident} from '../web/resident.mjs';
import {hours,periodOf,homeHour,fixtureKind,quietSeconds} from '../web/home-period.mjs';
import {awake,checkpoint,switchRuntime} from '../web/home-runtime.mjs';
import {modelBytes} from '../web/model-cache.mjs';
import {lightingAt} from '../web/home-light.mjs';

// A parked page must not restart work until the lock owner resumes it.
{
 globalThis.window=new EventTarget();
 let stopped=0,resumed=0,passed=false;
 window.addEventListener('home:suspend',()=>stopped++);
 window.addEventListener('home:resume',()=>resumed++);
 switchRuntime(false);switchRuntime(false);assert(!awake());
 const work=checkpoint().then(()=>passed=true);
 await Promise.resolve();assert(!passed);
 switchRuntime(true);switchRuntime(true);await work;
 assert.deepEqual([stopped,resumed,passed],[1,1,true]);
 delete globalThis.window;
}
// Verify the same content hash is served locally, while bundled versions
// revalidate via ETag. Corrupt cache entries must refetch.
{
 const originalFetch=globalThis.fetch,store=new Map();
 globalThis.location={href:'http://localhost/plugins/home/studio'};
 globalThis.caches={open:async()=>({
  match:async key=>store.get(key.href)?.clone(),put:async(key,value)=>store.set(key.href,value),
  delete:async key=>store.delete(key.href)})};
 const bytes=new Uint32Array([0x46546c67,2,20,0,0]);
 let etag='"v1"',reads=0,requests=0;
 globalThis.fetch=async(url,opts)=>{
  requests++;if(opts.headers?.['If-None-Match']===etag)return new Response(null,{status:304});
  reads++;return new Response(bytes,{headers:{ETag:etag}});
 };
 try{
  const file='./furniture-model?id=a',bundle='./models/default.glb';
  await modelBytes(file,{hash:'a'});await modelBytes(file,{hash:'a'});
  assert.equal(requests,1);
  store.set([...store.keys()][0],new Response('short'));await modelBytes(file,{hash:'a'});assert.equal(reads,2);
  await modelBytes(bundle);await modelBytes(bundle);assert.equal(reads,3);
  etag='"v2"';await modelBytes(bundle);assert.equal(reads,4);
 }finally{globalThis.fetch=originalFetch;delete globalThis.caches;delete globalThis.location}
 console.log('One suspension/resume, cache reuse, invalidation and corrupt header recovery passed.');
}
for(const [phase,h] of Object.entries(hours)){
 assert.equal(homeHour(phase),h);assert.equal(periodOf(h),phase);
 assert.equal(lightingAt(h,'off')[8],0);assert.equal(lightingAt(h,'on')[8],1);
}
assert.equal(homeHour('real',new Date(2026,0,1,18,30)),18.5);
for(let h=0;h<23.99;h+=.025){
 const a=lightingAt(h,'auto'),b=lightingAt(h+.001,'auto');assert(a.every((x,i)=>Number.isFinite(x)&&Math.abs(x-b[i])<.05));
}
assert.equal(fixtureKind('弧杆落地灯'),'lamp');assert.equal(fixtureKind('笔记本电脑'),'screen');assert.equal(fixtureKind('电视墙柜'),'');
if(!process.argv[2]){console.log('Lighting clock, curves, switches and fixture classification passed.');process.exit(0)}
const layout=JSON.parse(fs.readFileSync(process.argv[2]));
const nav=navigator(furnishingsForResident(layout));
for(const token of ['0000','0001','0002','0003','0004']){
 const path=strollPath(null,nav,token);
 assert(path?.length>=3);
 let length=0;
 for(let i=1;i<path.length;i++){assert(nav.safe(path[i-1],path[i]));length+=Math.hypot(path[i].x-path[i-1].x,path[i].z-path[i-1].z)}
 assert(length>4);
}
let t=1000000;Date.now=()=>t*1000;
globalThis.window=new EventTarget();globalThis.document=Object.assign(new EventTarget(),{hidden:false});
const pageStore=new Map();
globalThis.localStorage={getItem:k=>pageStore.get(k)??null,setItem:(k,v)=>pageStore.set(k,v),removeItem:k=>pageStore.delete(k)};
let pulse;
globalThis.setInterval=f=>(pulse=f,1);globalThis.setTimeout=()=>2;
const local=()=>JSON.parse(localStorage.getItem('whalelife-home-routine-trip-v1'));
const end=()=>{const trip=local();return trip.began+trip.legs.reduce((n,l)=>n+l.pause+l.duration,0)};
const primaryResident=resident(()=>{});primaryResident.layout(layout);primaryResident.configure('dawn',true);
t+=quietSeconds-1;pulse();assert(!primaryResident.info().intent);
t+=1;pulse();assert.equal(primaryResident.info().intent.phase,'dawn');t=end()+2;assert.equal(primaryResident.sample().kind,'cook');
t=primaryResident.info().until+.01;pulse();assert.equal(primaryResident.info().intent.seq,1);t=end()+2;assert.equal(primaryResident.sample().kind,'meal');
primaryResident.configure('afternoon',true);assert.equal(primaryResident.info().intent.phase,'afternoon');
t=end()+2;assert.equal(primaryResident.sample().kind,'desk');assert.equal(primaryResident.sample().motion,'sit');
primaryResident.configure('dusk',true);const trip=local(),leg=trip.legs.at(-1);
t=trip.began+trip.legs.slice(0,-1).reduce((n,l)=>n+l.duration+l.pause,0)+(leg.leave?.seconds||0)+leg.keys.at(-1).t*.54;
const before=primaryResident.sample();assert.equal(before.motion,'walk');primaryResident.interrupt();
const after=primaryResident.sample();assert.equal(primaryResident.info().intent.type,'hold');assert(Math.hypot(after.x-before.x,after.z-before.z)<1e-5);
assert.equal(primaryResident.info().until,t+12);t+=2;assert.equal(primaryResident.sample().motion,'idle');primaryResident.interrupt();assert.equal(primaryResident.info().until,t+12);primaryResident.edit(true);t+=160;pulse();assert.equal(primaryResident.info().intent.type,'hold');assert(!primaryResident.go('guest'));
primaryResident.edit(false);assert(primaryResident.go('guest'));t=end()+.1;assert.equal(primaryResident.sample().room,'guest');assert.equal(primaryResident.sample().motion,'idle');
assert(primaryResident.wear(2,2));t=end()+.1;
assert.equal(primaryResident.sample().wear.shoe,2);
assert(primaryResident.sample().wear.shoeUntil>t+115);
assert(primaryResident.go('main'));
assert(local().legs.every(l=>l.target.entryAction!=='shoes'));
const arrives=end();
for(;t<arrives;t+=.1)assert.equal(primaryResident.sample().wear.shoe,2);
assert.equal(primaryResident.sample().room,'main');assert.equal(primaryResident.sample().wear.shoe,2);
assert(primaryResident.wear(1,12));t=end()+.1;assert.equal(primaryResident.sample().wear.outfit,12);assert.equal(primaryResident.sample().room,'foyer');
primaryResident.configure('night',true);assert.equal(primaryResident.info().intent.type,'wear');t=primaryResident.info().until+1;pulse();
assert.equal(primaryResident.info().intent.phase,'night');t=end()+2;const asleep=primaryResident.sample();
assert(asleep.sleeping&&asleep.support&&asleep.wear.outfit===10&&asleep.wear.shoe===-1&&asleep.motion==='lie');
t+=3600;pulse();assert.equal(primaryResident.sample().kind,'bed');
console.log('Current layout passed 60-second idle gate, cooking → meal, computer chair, same-position braking, edit pause, room command, hall wardrobe, and quilted night rest.');
