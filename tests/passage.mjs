/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {resident,follow} from '../web/resident.mjs';
import {gardenRoute,gardenTarget} from '../web/garden-life.mjs';
import {track} from '../web/resident-stride.mjs';
import {navigator} from '../web/resident-nav.mjs';
import {physical,sweptDistance} from '../web/roommates.mjs';
import {planPassage,ticketTime,contact} from '../web/passage.mjs';
import {household} from '../web/household.mjs';
import {switchRuntime} from '../web/home-runtime.mjs';
import {createResidents} from '../residents.mjs';
import {openDay} from '../life/agenda.mjs';

const now=+new Date(2026,5,6,12),wear={outfit:7,shoe:1};
const at=(x,z,room)=>({x,z,room,pose:'idle',motion:'idle',kind:'pause',yaw:0,wear});
function walker(points,kind){
 const path=points.map(([x,z])=>({x,z})),yaw=Math.atan2(path[1].x-path[0].x,path[1].z-path[0].z);
 const keys=track(path,yaw,yaw,.75);
 const target={...path.at(-1),kind,pose:'idle',yaw,activityToken:kind+'-ticket'};
 const leg={target,keys,wear,next:wear,path,duration:keys.at(-1).t,pause:0};
 const trip={legs:[leg],began:0};
 return {pose:follow(trip,0),trip,elapsed:0,ticket:true};
}
function run(nav,pair,limit=50){
 const targets=pair.map(p=>p.trip.legs[0].target),first=pair.map(p=>p.trip.legs[0].duration);
 let min=Infinity,guard=0;
 for(let i=0;i<=limit*60;i++){
  if(!(i%18))planPassage(nav,pair,follow,.84);
  const before=pair.map(p=>contact(nav,p.pose));
  for(const p of pair){
   p.elapsed=(i+1)/60;
   p.pose=follow(p.trip,p.elapsed);
   assert(ticketTime(p.trip,p.elapsed)<=p.elapsed);
  }
  const after=pair.map(p=>contact(nav,p.pose));
  min=Math.min(min,sweptDistance(before[0],after[0],before[1],after[1]));
  if(pair.every(p=>p.elapsed>=p.trip.legs[0].duration)){
   guard=i;break;
  }
 }
 assert(guard>0);assert(min>=.56,'swept '+min);
 pair.forEach((p,i)=>{
  assert.equal(p.trip.legs[0].target,targets[i]);
  assert.equal(p.pose.activityToken,targets[i].activityToken);
  assert(Math.abs(ticketTime(p.trip,p.trip.legs[0].duration)-first[i])<.02);
 });
 return pair.map(p=>p.trip.legs[0].passes||[]);
}
test('01 · the departing sofa resident keeps priority after rising, until clear of the table',()=>{
 const incoming=walker([[4,3],[4,7]],'sofa'),leaving=walker([[4,7],[4,3]],'desk');
 leaving.trip.legs[0].leave={target:{x:4,z:7.2,sharedSeat:-1},seconds:0};
 const [a,b]=run(navigator([]),[incoming,leaving]);
 assert(a.some(p=>p.keys));assert(!b.some(p=>p.keys));
});
test('02 · the west bench cannot force the departing walker into the end of the deck',()=>{
 const inward=walker([[5.1,14.12],[1.4,14.12]],'terrace');
 const outward=walker([[1.4,14.12],[5.1,14.12]],'meal');
 const [a,b]=run(navigator([]),[inward,outward]);
 assert(a.some(p=>p.keys));assert(!b.some(p=>p.keys));
});
test('04 · two journeys across the entry stair release the lane before rejoining',()=>{
 const inside=walker([[12.18,11.9],[12.18,14.16],[10,14.65]],'terrace');
 const outside=walker([[12.18,14.16],[12.18,11.9],[12.18,9.3]],'desk');
 const passes=run(navigator([]),[inside,outside]);
 assert(passes.flat().some(p=>p.keys));
});
test('05 · a due trip keeps its destination and clock across serialized pauses',()=>{
 const w=walker([[12,6],[12,8]],'meal'),leg=w.trip.legs[0],length=leg.duration;
 leg.passes=[{at:.1,point:{x:12,z:6,yaw:0},duration:3},{at:4,point:{x:12,z:7,yaw:0},duration:2,local:true}];
 leg.duration+=5;
 const copy=structuredClone(w.trip);
 assert(follow(copy,1).yielding);
 assert(follow(copy,5).yielding);
 assert.equal(ticketTime(copy,5),4);
 assert.equal(follow(copy,length+5.1).activityToken,'meal-ticket');
 assert.equal(follow(copy,length+5.1).motion,'idle');
});
test('06 · the person in the utility room gets the single doorway first',()=>{
 const entering=walker([[12.1,5.5],[12.1,2.3]],'utility'),leaving=walker([[12.1,2.3],[12.1,6.8]],'terrace');
 entering.trip.legs[0].target.room='utility';
 const [a,b]=run(navigator([]),[entering,leaving]);
 assert(a.some(p=>p.keys));assert(!b.some(p=>p.keys));
});
test('07 · at a turn, an offset from the rug edge is included exactly once',()=>{
 const nav={lane:()=>({dx:.09,dz:.01}),floorAt:()=>0};
 const p=at(2,4,'kitchen'),a=contact(nav,p);
 assert.deepEqual(a,{x:2.09,z:4.01});
 assert.deepEqual(contact(nav,{...p,lane:nav.lane()}),a);
 assert.deepEqual(contact(nav,{...a,yielding:true}),{...a,yielding:true});
 run(navigator([]),[walker([[12,6],[12,8.35],[10.7,8.35]],'foyer'),walker([[11.3,8.35],[12,8.35],[12,6]],'main')]);
});
const room={revision:1,items:[],assets:[]};
const cfg={revision:1,scale:.87,avatar:'custom',path:'custom',mode:'home',visit:'away',outfit:7,shoe:1};
test('03 · closed page: two home_action tickets keep their identity through a head-on passage',async t=>{
 t.mock.timers.enable({apis:['Date'],now});
 let api,stored,peer;
 const jobs=Array.from({length:2},()=>{
  const day=openDay(null,new Date(now));day.events=[];day.active=null;
  return {current:()=>day,manage(){},advance:()=>day,interrupt(){}};
 });
 const tools={};
 const ctx={signal:new AbortController().signal,effect(){},logger:{warn:assert.fail},
  web:{api(name,h){if(name.endsWith('/residents'))api=h},page(){}},
  sessions:{current:async()=>'test'},tools:{registerTransient:def=>tools[def.name]=def},
  config:{read:async()=>null,save:async(k,v)=>{if(v.actors)stored=structuredClone(v)}}};
 const home=createResidents(ctx,{agenda:jobs[0],load:()=>({sleep:'awake',energy:73,mood:72}),write(){},connect(){}},
  {read:async()=>cfg,plan:jobs[1]},{publish(){},onDaily(fn){peer=fn}},async()=>room);
 await home.ready;
 const entry=await home.command({op:'enter',seq:1,id:'watch',stamp:now});
 await home.command({op:'leave',seq:2,owner:entry.owner,id:'watch',revision:1,primary:at(16.4,3,'main'),companion:at(3.55,2.85,'kitchen'),
  hold:true,guestHold:true,holdUntil:now+5000,guestHoldUntil:now+5000});
 const first=await tools.home_action.run({op:'move',room:'厨房'},{channel:'web',id:'test',permission:'ask'});
 const last=await peer({name:'home_action',identity:{channel:'web'},args:{op:'move',room:'主卧'}},now+5000);
 assert(first.content.ok);assert(last.ok);
 await home.idle();
 const ids=stored.actors.map(a=>a.control.id),got=new Set();
 for(let n=0;n<65;n++){
  t.mock.timers.tick(1500);
  let views;
  await api({method:'GET'},{writeHead(){},end(b){views=JSON.parse(b).residents}});
  await home.idle();
  assert(views);
  for(const [i,a] of stored.actors.entries()){
   if(got.has(i))continue;
   assert.equal(a.control?.id,ids[i]);
   if(a.control.phase==='stay'){assert.equal(views[i].room,['厨房','主卧'][i]);got.add(i)}
  }
  if(got.size===2)break;
 }
 assert.equal(got.size,2);
});
async function restroom(t,utility=false,reverse=false){
 t.mock.timers.enable({apis:['Date','setInterval','setTimeout'],now});
 const doc=new EventTarget();doc.getElementById=()=>({value:'afternoon'});
 const host={window:new EventTarget(),document:doc,localStorage:{getItem(){},setItem(){},removeItem(){}},
  fetch:async url=>Response.json(url.endsWith('household')?cfg:url.endsWith('presence')?{sleep:'awake',location:'主卧',activity:'休息'}:{events:[],revision:1})};
 const before={};
 for(const k in host){before[k]=globalThis[k];globalThis[k]=host[k]}
 switchRuntime(true);
 t.after(()=>{switchRuntime(false);for(const k in host)globalThis[k]=before[k]});
 const a=resident(()=>{}),b=household(a,()=>{});
 t.mock.timers.tick(0);await Promise.all([a.initial,b.ready]);a.layout(room);b.setup(room);b.member.ready();
 for(const [member,p] of [[reverse?b:a,utility?at(12.105,4.43,'dining'):at(9.465,5.325,'dining')],[reverse?a:b,utility?at(12.1,1.8,'utility'):at(9.465,2.05,'bath')]]){
  member.remote({id:'start',elapsed:2,legs:[{target:p,path:[p],keys:[],duration:0,pause:0,staySeated:true,wear,next:wear}]});
 }
 const run=seconds=>{
  for(let i=0;i<seconds*20;i++){
   t.mock.timers.tick(50);b.advance();
   const p=physical(a.preview()),q=physical(b.sample());
   assert(Math.hypot(p.x-q.x,p.z-q.z)>=.56);
   assert(!(p.z<4.08&&q.z<4.08&&p.x>7.275&&p.x<10.98&&q.x>7.275&&q.x<10.98));
  }
 };
 run(1);if(utility||reverse)return {run,a,b};assert(a.go('bath'));run(5);assert(a.destination().queue);
 return {run,a,b};
}
test('08 · bathroom reservation resumes at the doorway after the occupant leaves',async t=>{
 const {a,b,run}=await restroom(t);
 assert(b.act('meet',at(3.55,2.85,'kitchen')));
 run(16);assert.equal(a.destination().room,'bath');assert.equal(a.preview().motion,'idle');
});
test('08 · the queue expires and a new command cancels a pending destination',async t=>{
 const {a,b,run}=await restroom(t);
 assert(a.go('main'));run(1);assert.match(b.state().error,/取消/);
 assert(a.go('bath'));run(121);assert.match(b.state().error,/超时/);
 assert(!a.destination()?.queue);
});


test('06 · a closed utility exit waits without repeatedly abandoning the route',async t=>{
 const {a,b,run}=await restroom(t,true);
 assert(b.act('meet',at(4,3,'kitchen')));
 run(6);const stopped=b.state().trip;
 assert.equal(b.sample().motion,'idle');
 assert.equal(b.sample().kind,'blocked');
 run(12);assert.equal(b.state().trip,stopped);assert.equal(b.sample().motion,'idle');
 assert(a.go('main'));run(46);
 assert.equal(b.sample().room,'kitchen');assert.equal(b.sample().motion,'idle');
});

test('08 · the second resident also clears the saved waiting pose on timeout',async t=>{
 const {b,run}=await restroom(t,false,true);
 assert(b.act('meet',at(9.465,2.05,'bath')));
 run(8);assert(b.sample().queue);
 run(113);
 assert.match(b.state().error,/超时/);
 assert(!b.sample().queue);assert(!b.state().trip);assert(!b.state().manual);
});

test('04 · rejoining between stair markers never pivots back to the previous tread',()=>{
 const nav=navigator([]);
 for(const z of [12.82,12.84,13.24,13.288,13.65,13.7,14.16]){
  const start={x:12.18,z};
  const onward=gardenRoute(start,gardenTarget('garden',''),nav);
  const indoor=gardenRoute(start,at(12.18,9.4,'foyer'),nav);
  assert(onward[1].z>z);
  assert(indoor[1].z<z);
  for(const path of [onward,indoor])assert(nav.safe(start,path[1]));
 }
});
