/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as tick} from 'node:timers/promises';
import {createResidents} from '../residents.mjs';
import {changeRoom} from '../room.ts';
import {defaults} from '../web/routine-config.mjs';
import {starterLayout} from '../web/starter.mjs';
import {follow} from '../web/resident.mjs';
import {walkSpace} from '../web/first-walk.mjs';
import {seatPlan} from '../web/player-seat.mjs';
import {distance,physical} from '../web/roommates.mjs';
import {stateClient,playerClaim,clearsPlayer} from '../web/home-state.mjs';

const layout=starterLayout(),space=walkSpace(layout);
const claim=id=>playerClaim(seatPlan(space,space.start([]),id,[],[]).target);
const sofa=claim('default-sofa-0'),desk=claim('default-seat-15');
const at=(x,z)=>({x,z,yaw:0,kind:'pause',motion:'idle',wear:{shoe:1,outfit:14}});
const main=at(11,10),guest=at(16,10);
async function scene(t,solo=false){
 t.mock.timers.enable({apis:['Date'],now:+new Date(2026,4,12,12)});
 const room=structuredClone(layout);
 const saved=new Map(),tools={};
 const ctx={config:{read:async k=>saved.get(k),save:async(k,v)=>saved.set(k,structuredClone(v))},
  effect(){},signal:new AbortController().signal,web:{page(){},api(){}},sessions:{current:async()=>'active'},
  tools:{registerTransient:d=>tools[d.name]=d}};
 const active={kind:'tidy',title:'整理客厅',duration:120,token:'free'};
 const job=()=>({current:()=>({active,events:[],changes:[],revision:1}),advance:()=>({active}),policy:defaults});
 const cfg={revision:1,mode:solo?'visit':'home',visit:'away',scale:.95,shoe:1,outfit:7,exterior:2};
 const api=createResidents(ctx,{agenda:job(),load:()=>({energy:65,mood:66,sleep:'awake'}),connect(){},write(){}},
  {plan:job(),read:async()=>cfg},{publish(){}},()=>structuredClone(room));
 await api.ready;
 let seq=0;
 const id='page',enter=()=>api.command({id,op:'enter',seq:++seq,stamp:Date.now()});
 const {owner}=await enter();
 const sample=(playerSeat,extra={})=>api.command({op:'sample',id,owner,seq:++seq,primary:main,companion:solo?null:guest,
  hold:true,guestHold:true,media:{state:'playing',title:'电影'},playerSeat,revision:room.revision,...extra});
 const run=async(activity,resident='primary')=>(await tools.home_action.run(activity==='recall'?{op:'recall'}:{op:'activity',activity,resident},
  {channel:'web',id:'active',permission:'ask',personaId:'local'})).content;
 return {run,sample,api,saved,room};
}
function safeTrip(ticket,player){
 const trip={legs:ticket.legs,began:0};
 const length=trip.legs.reduce((s,l)=>s+l.duration+l.pause,0);
 const end=follow(trip,length+2);
 assert.equal(end.motion,'sit');assert.equal(end.support.id,player.support.id);
 assert.equal(end.sharedSeat,-player.sharedSeat);
 for(let t=0;t<=length+2;t+=1/90)assert(distance(physical(follow(trip,t)),player)>=.56,'player clearance at '+t);
}

test('home_action gives the companion the free sofa side and refuses a third sitter',async t=>{
 const {run,sample}=await scene(t);
 await sample(sofa);
 const r=await run('tv','companion');assert(r.ok,r.reason);
 const {tickets}=await sample(sofa);
 safeTrip(tickets[1],sofa);
 assert.equal((await run('sofa')).ok,false);
});

test('A real TV tune or forget retains active tickets, but simultaneous layout edits still invalidate them',async t=>{
 const {run,sample,room,api,saved}=await scene(t);
 const tv={id:'default-tv-2',session:'a'.repeat(32)};
 const video='local-video:'+'b'.repeat(36);
 await sample(sofa);
 assert((await run('sofa','companion')).ok);
 const before=(await sample(sofa)).tickets[1];
 changeRoom(room,{type:'tv-open',...tv});
 changeRoom(room,{type:'tv-tune',...tv,video});
 room.roomOps=['1'.repeat(32),'2'.repeat(32)];
 assert.equal((await sample(sofa)).tickets[1]?.id,before.id);
 await api.idle();
 assert.equal(saved.get('residents-v1.json').revision,room.revision);
 changeRoom(room,{type:'tv-forget-local',video});
 assert.equal((await sample(sofa)).tickets[1]?.id,before.id);
 changeRoom(room,{type:'tv-tune',...tv,video});
 room.items[0].x+=.2;
 assert.equal((await sample(sofa)).tickets[1]?.reset,'layout-'+room.revision);
 assert((await run('desk')).ok);
 changeRoom(room,{type:'tv-forget-local',video});
 room.assets[0].name='新沙发';
 assert.equal((await sample(null)).tickets[0]?.reset,'layout-'+room.revision);
});

test('A dining reservation switches to a different chair and releasing the lease restores the first choice',async t=>{
 const {run,sample,api}=await scene(t);
 const chair=claim('default-chair-29');
 await sample(chair);
 const r=await run('meal');assert(r.ok,r.reason);
 const {tickets}=await sample(chair);
 const alt=tickets[0].legs.at(-1).target;
 assert.notEqual(alt.support.id,chair.support.id);
 assert.ok(distance(alt,chair)>=.56);
 const {owner}=await api.command({op:'enter',takeover:true,seq:1,id:'new',stamp:Date.now()});
 assert((await run('meal')).ok);
 const update=await api.command({id:'new',owner,op:'sample',seq:2,primary:main,companion:guest});
 assert.equal(update.tickets[0].legs.at(-1).target.support.id,chair.support.id);
});

test('A solo household honors the player chair until release or lease expiry, without saving it',async t=>{
 const {run,sample,saved,api}=await scene(t,true);
 assert.ok(desk);
 await sample(desk);
 assert.equal((await run('desk')).ok,false);
 await api.idle();assert.doesNotMatch(JSON.stringify([...saved]),/playerSeat|default-seat-15/);
 await sample(null);
 assert((await run('desk')).ok);
 assert.equal((await sample(null)).tickets[0].legs.at(-1).target.support.id,desk.support.id);
 await sample(desk);
 assert.equal((await run('desk')).ok,false);
 t.mock.timers.tick(5100);
 assert((await run('desk')).ok);
});

test('A seat taken in transit invalidates a stale route, replans from the actual pose or releases the ticket',async t=>{
 const {run,sample}=await scene(t);
 await sample(null);
 assert((await run('sofa','companion')).ok);
 const prior=(await sample(null)).tickets[1];
 assert(!clearsPlayer(prior.legs,sofa));
 const next=(await sample(sofa)).tickets[1];
 assert.notEqual(prior.id,next.id);
 safeTrip(next,sofa);
 assert((await run('desk')).ok);
 assert.equal((await sample(desk)).tickets[0],null);
 assert.equal((await sample(desk)).tickets[0],null);
});

test('An entry chair can delay a departure or return without stranding an unacknowledged ticket',async t=>{
 const {room,run,sample}=await scene(t,true);
 room.items.push({...room.items[10],id:'entry-chair',x:12.65,z:11.9,rotation:0,size:.31});
 room.revision++;
 const here=walkSpace(room),seat=playerClaim(seatPlan(here,here.start([]),'entry-chair',[],[]).target);
 assert(seat);
 await sample(null);
 assert((await run('outing')).ok);
 const stale=(await sample(null)).tickets[0];
 assert(!clearsPlayer(stale.legs,seat));
 const trip=(await sample(seat)).tickets[0];
 assert.notEqual(trip.id,stale.id);
 assert(clearsPlayer(trip.legs,seat));
 const elapsed=trip.legs.reduce((s,l)=>s+l.duration+l.pause,0)+1;
 const primary=follow({legs:trip.legs,began:0},elapsed);
 const away=(await sample(null,{primary,tickets:[{id:trip.id,elapsed}]})).tickets[0];
 assert.equal(away.phase,'outside');
 assert((await run('recall')).ok);
 const outside=follow({legs:away.legs,began:0},0);
 const retry=(await sample(seat,{primary:outside})).tickets[0];
 assert.equal(retry.phase,'outside');
 for(let i=0;i<2;i++){
  t.mock.timers.tick(2600);
  const {tickets}=await sample(null,{primary:outside,tickets:[{id:retry.id,elapsed:0}]});
  if(i)assert.equal(tickets[0].phase,'arriving');
 }
});

test('The player safety check includes the walking segment and the final transfer, not just the slot',()=>{
 const seat={x:0,z:0,support:{id:'chair'}};
 const leg={target:{support:{id:'other'},x:1,z:0},path:[{x:-1,z:0}]};
 assert(!clearsPlayer([leg],seat));
 leg.path=[{x:-1,z:.55},{x:1,z:.55}];
 assert(!clearsPlayer([leg],seat));
 leg.path=[{x:-1,z:.56},{x:1,z:.56}];
 assert(clearsPlayer([leg],seat));
});

test('03 | an eight-second heartbeat gap re-enters once without takeover, a competing holder parks the page',async t=>{
 const {api}=await scene(t);
 t.mock.timers.tick(8000); // release the fixture page
 const before={window:globalThis.window,document:globalThis.document};
 globalThis.window=new EventTarget();globalThis.document=new EventTarget();
 t.after(()=>{
  for(const [k,v] of Object.entries(before))if(v===undefined)delete globalThis[k];else globalThis[k]=v;
 });
 const sent=[],frames=[];
 let park=0,paint=0,pulse;
 window.addEventListener('home:server-park',()=>park++);
 t.mock.method(globalThis,'setInterval',fn=>{pulse=fn;return 0});
 t.mock.method(globalThis,'fetch',async(url,opt)=>{
  const d=JSON.parse(opt.body);sent.push(d);
  const data=await api.command(d);frames.push(data);
  return {ok:true,json:async()=>data};
 });
 const actor={sample:()=>main,info:()=>({}),destination(){},media:()=>({state:'off'}),revision:()=>0,
  agenda(){},rejoin(){}};
 const other={...actor,sample:()=>guest,state:()=>({visible:true}),playerSeat:()=>null};
 const page=stateClient(actor,other,{observation:()=>({})},{describe:()=>({})},()=>paint++);
 const heartbeat=async()=>{for(let i=0;i<3;i++)pulse();await tick()};
 await page.start();await tick();
 t.mock.timers.tick(8000);await heartbeat();
 assert.deepEqual(sent.map(d=>d.op),['enter','sample','sample','enter','sample']);
 assert.deepEqual(frames[2],{expired:true,occupied:false});
 assert.equal(sent[3].takeover,false);assert.ok(sent[4].owner>sent[1].owner);
 assert.equal(park,0);assert.equal(paint,2);
 const second=await api.command({op:'enter',id:'other',takeover:true,seq:1,stamp:Date.now()});
 assert.ok(second.owner>sent[4].owner);
 await heartbeat();assert.deepEqual(frames.at(-1),{expired:true,occupied:true});
 assert.equal(park,1);
 t.mock.timers.tick(9000);await heartbeat();
 assert.equal(sent.length,6);assert.equal(park,1);
});

test('The active page drops both delayed seat tickets and immediately resends the new claim',async t=>{
 t.mock.timers.enable({apis:['setInterval']});
 const before={window:globalThis.window,document:globalThis.document};
 globalThis.window=new EventTarget();globalThis.document=new EventTarget();
 t.after(()=>{
  for(const [k,v] of Object.entries(before))if(v===undefined)delete globalThis[k];else globalThis[k]=v;
 });
 const sent=[],applied=[],late=Promise.withResolvers();
 let player=null;
 const actor={sample:()=>main,info:()=>({}),destination(){},media:()=>({state:'off'}),revision:()=>0,
  agenda(){},remote:r=>{if(r)applied.push(r)}};
 const other={...actor,sample:()=>guest,state:()=>({visible:true}),playerSeat:()=>player};
 t.mock.method(globalThis,'fetch',async(url,opt)=>{
  const d=JSON.parse(opt.body);sent.push(d);
  return {ok:true,json:async()=>d.op==='enter'?{owner:1}:sent.length===2?late.promise:{}};
 });
 const page=stateClient(actor,other,{observation:()=>({})},{describe:()=>({})},()=>{});
 await page.start();await tick();
 player=sofa;document.dispatchEvent(new Event('home:player-seat'));
 const stale={id:'old',legs:[{target:sofa}]};
 late.resolve({tickets:[stale,stale]});await tick();
 assert.deepEqual(applied,[]);
 assert.deepEqual(sent.map(r=>r.op),['enter','sample','sample']);
 assert.deepEqual(sent.at(-1).playerSeat,sofa);
 player=null;document.dispatchEvent(new Event('home:player-seat'));await tick();
 assert.equal(sent.at(-1).playerSeat,null);
});
