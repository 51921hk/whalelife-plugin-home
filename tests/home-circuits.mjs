/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import assert from 'node:assert/strict';
import {resolveLights,zones,holdMs} from '../web/home-circuits.mjs';
import {changeRoom,roomOf} from '../room.ts';
import {dressingStops} from '../web/wardrobe.mjs';
import {activityTarget} from '../web/resident-activity.mjs';
import {houseCapabilities} from '../web/resident-agenda.mjs';
import {habitTarget,habitOptions,habitStops} from '../web/home-habits.mjs';
import {itinerary,follow} from '../web/resident.mjs';
import {navigator} from '../web/resident-nav.mjs';
import {touchSession} from '../touch-session.ts';
import {Readable} from 'node:stream';
const now=Date.now(),doc={items:[],assets:[],revision:0};
function lit(...args){return Object.entries(resolveLights(...args)).filter(([,on])=>on).map(([id])=>id)}
for(const [area,id] of [['living','living'],['kitchen','living'],['main','main'],['guest','guest'],['foyer','foyer'],['bath','bath'],['utility','utility']]){
 for(const phase of ['night','dusk'])assert.deepEqual(lit('auto',phase,area,false,false,{},now),[id]);
}
assert.equal(zones.length,6);
for(const id of ['main','guest']){
 assert.deepEqual(lit('auto','night',id,true,false,{},now),[]);
 assert.deepEqual(lit('auto','night',id,false,true,{},now),[id]);
 assert.deepEqual(lit('auto','afternoon',id,false,false,{},now),[]);
}
assert.deepEqual(lit('auto','night','living',false,true,{},now),[]);
assert.deepEqual(lit('auto','afternoon','bath',false,false,{},now),['bath']);
changeRoom(doc,{type:'light',id:'living',on:true});
const saved=JSON.parse(JSON.stringify(roomOf(doc)));
const until=saved.lights.living.until;
assert(until>=now+holdMs&&until<=Date.now()+holdMs);
assert.deepEqual(lit('auto','night','living',false,true,saved.lights,until-1),['living']);
assert.deepEqual(lit('auto','night','living',false,true,saved.lights,until),[]);
assert.deepEqual(lit('on','night','main',true,true,saved.lights,now),zones);
assert.deepEqual(lit('off','night','bath',false,false,saved.lights,now),[]);
assert.throws(()=>changeRoom(doc,{type:'light',id:'__proto__',on:true}));
changeRoom(doc,{type:'light-reset'});assert.deepEqual(doc.room.lights,{});
// Existing five-way saves keep the old main bedroom override on that room alone.
changeRoom(doc,{type:'light',id:'main',on:false});
const before=JSON.parse(JSON.stringify(roomOf(doc))).lights;
assert.deepEqual(lit('auto','night','guest',false,false,before,now),['guest']);
changeRoom(doc,{type:'light',id:'guest',on:true});
const held=JSON.parse(JSON.stringify(roomOf(doc))).lights;
assert.deepEqual(held.main,before.main);
assert.deepEqual(lit('auto','night','main',false,false,held,now),['guest']);
assert.deepEqual(lit('auto','night','main',false,false,held,held.guest.until),['main']);
changeRoom(doc,{type:'light-reset'});assert.deepEqual(doc.room.lights,{});
const furnishings=[['洗漱台',7.541,3.593,.91,.59],['马桶',10.594,.319,.7,.64],['换鞋凳',8.61,10.5,1,.55],['玄关镜',8.68,12.227,.52,.068]]
.map(([name,x,z,w,d],i)=>({id:String(i),name,x,z,w,d,y:0,h:1,c:i?1:0,s:i?0:-1,yaw:i?0:Math.PI/2}));
const noBathMirror=furnishings.slice(1).concat({...furnishings[3],x:12.91,z:1.56});
for(const kind of ['groom','entryMirror']){
 assert(!habitOptions(noBathMirror).includes(kind));
 assert.equal(habitTarget(kind,kind,noBathMirror,'ac01'),undefined);
}
const nav=navigator(furnishings);
const wear={outfit:14,shoe:1};let here={x:10.1,z:10,yaw:0,wear};
for(const kind of ['wash','bathroom','shoes','entryMirror','groom']){
 const goal=habitTarget(kind,kind,furnishings,'ac01');
 const legs=itinerary(here,goal,furnishings,[],wear,.84),trip={legs,began:0};
 assert(legs.length&&legs.every(l=>!l.target.blocked));
 if(['wash','groom','entryMirror'].includes(kind)){
  const t=legs.at(-1).target;
  assert(t.mirror&&t.room==='bath'&&t.worktop.id==='0'&&t.x>furnishings[0].x);
  assert(Math.abs(t.yaw+Math.PI/2)<.001);
  if(kind==='wash')assert.equal(legs.at(-1).duration,0);
 }
 if(kind==='shoes')assert(legs.every(l=>l.target.room==='foyer'));
 const end=legs.reduce((n,l)=>n+l.duration+l.pause,0);
 for(let t=0;t<end;t+=.025){
  const p=follow(trip,t);assert(nav.margin(p)>=.27999);
  assert(Math.hypot(p.x-here.x,p.z-here.z)<.04);here=p;
 }
 here=follow(trip,end);
}
let handler;const sent=[],controller=new AbortController();
touchSession({signal:controller.signal,web:{api(_,fn){handler=fn}},sessions:{current:async()=>'session',enqueue:async q=>{assert(await q.beforeRun());sent.push(q);return 'ok'}}});
async function send(body){
 const r=Readable.from([JSON.stringify(body)]);r.method='POST';r.headers={'content-type':'application/json'};
 let reply;await handler(r,{writeHead(){},end(txt){reply=JSON.parse(txt)}},{signal:controller.signal});return reply;
}
await send({kind:'cheek',sync:false});await send({kind:'custom',sync:true});assert.equal(sent.length,0);
const responses=await Promise.all([send({kind:'pat',sync:true}),send({kind:'cheek',sync:true})]);
assert.equal(responses.filter(r=>r.skipped).length,1);assert.equal(sent.length,1);
assert.equal(sent[0].permission,'off');assert(sent[0].text.startsWith('（家：'));
console.log('Six circuits, protected overrides, wet rooms, entry route and one shared chat cooldown passed.');

// No wardrobe stop or stale arrival change on manual routes, even after protection.
const sports={outfit:9,shoe:2},bedroom={kind:'main',pose:'idle'},slippers={outfit:9,shoe:1};
const manual=dressingStops([],{wear:sports},bedroom,slippers,false);
assert.equal(manual.length,1);assert.equal(manual[0].next.shoe,2);
const protectedWear={...sports,shoeUntil:now/1000+110};
assert.equal(dressingStops([],{wear:protectedWear},bedroom,slippers)[0].next.shoe,2);
const indoor=dressingStops([],{wear:sports},bedroom,sports,true);
assert.equal(indoor.length,2);assert.equal(indoor[0].next.shoe,1);assert.equal(indoor[1].next.shoe,1);
const legacy={began:0,legs:[{...manual[0],next:slippers,keys:[],path:[{x:18,z:4}],duration:0}]};
assert.equal(follow(legacy,1).wear.shoe,2);
for(const [label,start,expected] of [['在换鞋凳边换好拖鞋',1,1],['换好拖鞋',16,1],['穿外出鞋',1,2],['穿外出鞋',4,4],['穿上运动鞋',0,2]]){
 const [step]=habitStops(habitTarget('shoes',label,furnishings,'ffff'),{...wear,shoe:start});
 assert.equal(step.next.shoe,expected);assert.equal(step.target.adjustShoes,start===expected);
}
const dining=[{name:'木餐桌',x:10,z:7},{name:'鼠尾草绿餐椅',x:9,z:7}];
const canDine=objects=>houseCapabilities({assets:[],items:[]},[],[],objects).available.includes('meal');
assert(canDine(dining));assert(!canDine(dining.slice(0,1)));
for(const activity of ['吃早饭','吃午饭','吃晚饭','用餐','吃饭']){
 const d=activityTarget({activity,activityKind:'cook',location:'厨房'},dining);
 assert.equal(d.kind,'meal');assert.equal(d.room,'dining');assert.equal(d.pose,'sit');assert.equal(d.support,dining[1]);
}
assert.equal(activityTarget({activity:'做晚饭',activityKind:'cook'},dining).kind,'cook');
console.log('Manual shoes, indoor return, habit pair and dining chair routing passed.');
