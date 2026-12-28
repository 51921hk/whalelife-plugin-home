/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempDisposableSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {openDay,drive} from '../life/agenda.mjs';
import {agendaService} from '../life/agenda-service.mjs';
import {confirmedView,createResidents,pendingLayers,offlineView} from '../residents.mjs';
import {mayAdvance,separateSeats,visitRoute,waiting} from '../resident-safety.mjs';
import {physical,reserve,slot} from '../web/roommates.mjs';
import {capture,describe,locationName,movementLabel,television} from '../web/home-state.mjs';
import {dressingClaim,owner} from '../web/closet-rules.mjs';
import {registerHomeNow} from '../bridge-peer.ts';

const life={sleep:'awake',energy:82,mood:78};
const morning=new Date(2026,3,12,11,30);
const env={phase:'afternoon',available:['stroll','tidy','sleep','wardrobe','shoes','desk'],realClock:true};
const event=(kind,title,id=kind)=>({id,kind,title,at:'11:00',state:'pending',edited:true});
const rest={x:16,z:9,motion:'idle',pose:'idle',room:'guest',kind:'idle',wear:{outfit:14,shoe:1}};
const view=(pose,activity)=>describe('primary',capture(pose),'scene',{},television(),'',null,Date.now(),activity);
async function ask(snapshot){
 let tool;
 registerHomeNow({sessions:{current:async()=>'live'},tools:{registerTransient:def=>tool=def}},()=>snapshot);
 return (await tool.run({scope:'now'},{id:'live',channel:'web',permission:'ask',personaId:'owner'})).content;
}

test('01 | cancelling a blocked route clears its movement, destination and task, even at night',()=>{
 const old={...rest,room:'living',place:'客厅',kind:'tidy',motion:'walk',activityToken:'old'};
 const p=waiting(old);
 assert.equal(p.motion,'idle');assert.equal(p.place,'');assert.equal(p.activityToken,undefined);
 assert.equal(view(p).kind,'blocked');
 const plan=openDay(null,morning);
 plan.events=[event('tidy','整理客厅的角落')];
 drive(plan,env,life,morning);
 assert.equal(plan.active.kind,'tidy');
 drive(plan,{...env,cooldown:new Map([['tidy',1]]),phase:'night'},life,new Date(2026,3,12,23));
 assert.equal(plan.active.kind,'sleep');assert.equal(plan.events[0].state,'pending');
 const next=openDay(plan,new Date(2026,3,13));
 drive(next,{...env,phase:'night'},life,new Date(2026,3,13));
 assert.equal(next.active.kind,'sleep');
});

test('01 | a due main event can displace a stalled free route',()=>{
 const p=openDay(null,morning);
 p.events=[event('desk','写计划')];
 p.active={kind:'tidy',title:'整理客厅的角落',token:'old',phase:env.phase};
 drive(p,{...env,cooldown:new Map([['tidy',1]])},life,morning);
 assert.equal(p.active.event,'desk');assert.notEqual(p.active.token,'old');
});

test('02 | a curved sofa has separate reservations and a safe final approach in both orders',()=>{
 const support={x:3,z:7,w:3.3,d:1.1,name:'弧形沙发',id:'shared'};
 const seat=(id,others)=>reserve(id,{kind:'sofa',yaw:1.5,support},{},[],others);
 for(const order of [['primary','companion'],['companion','primary']]){
  const a=seat(order[0],[]),b=seat(order[1],[a]);
  assert.notEqual(slot(a),slot(b));assert.ok(separateSeats(a,b));
  assert.equal(separateSeats(a,a),false);
  assert.ok(mayAdvance({...b,x:b.x+1},b,a));
  assert.equal(separateSeats({...a,x:b.x,z:b.z},b),false);
 }
});

test('03 | already within 80 cm, reject inward and crossing steps, permit separation',()=>{
 const p=x=>({x,z:0});
 for(const gap of [.284,.559,.61,.799]){
  assert.equal(mayAdvance(p(gap),p(gap-.01),p(0)),false);
  assert.equal(mayAdvance(p(gap),p(-.95),p(0)),false);
  assert.equal(mayAdvance(p(gap),p(gap+.01),p(0)),true);
 }
 assert.equal(mayAdvance(p(1.1),p(-1),p(0)),false);
 const turn={...p(.94),stand:p(.41),support:{id:'chair'},transfer:.12};
 assert.ok(physical(turn).x<.56);
 assert.equal(mayAdvance(p(.89),turn,p(0)),false);
});

for(const role of ['primary','companion'])test('04 | an interrupted '+role+' only finishes after returning and spending the remainder',t=>{
 t.mock.timers.enable({apis:['Date'],now:+morning});
 const dir=mkdtempDisposableSync(join(tmpdir(),'home-clock-'));t.after(()=>dir.remove());
 const job=agendaService(dir.path,role);job.manage();
 job.current().events=[event('desk','整理资料')];
 const a=job.advance(env,life).active;
 job.arrived(a.token);const total=job.current().active.duration;
 t.mock.timers.tick(23000);job.interrupt();job.interrupt();
 const halted=job.current().active;
 assert.equal(halted.duration,total-23);assert.ok(!halted.beganAt&&!halted.endsAt);
 t.mock.timers.tick(1000*(total+120));
 const live=job.advance({...env,completed:a.token},life);
 assert.equal(live.events[0].state,'doing');
 job.arrived(a.token);
 t.mock.timers.tick(halted.duration*1000);
 assert.equal(job.advance(env,life).events[0].state,'doing');
 assert.equal(job.advance({...env,completed:a.token},life).events[0].state,'done');
});

test('05 | offline visitors cross the doorstep and change shoes on the correct side of it',()=>{
 const cfg={visit:'arriving',exterior:2,scale:.87,outfit:7};
 const plan=(from,to,next)=>[{path:[from,to],target:to,next}];
 const enter=visitRoute(cfg,null,[],plan);
 assert.equal(enter[0].target.kind,'doorstep');assert.equal(enter.at(-1).target.dressShelf,2);
 assert.equal(enter.at(-1).next.shoe,1);
 const leave=visitRoute({...cfg,visit:'leaving'},rest,[],plan);
 assert.equal(leave[0].next.shoe,2);assert.equal(leave.at(-1).target.kind,'doorstep');
 assert.ok(leave.at(-1).target.z>12.54);
 assert.equal(visitRoute(cfg,null,[],()=>null),undefined);
});

test('06 | a pinned layer skips a conflicting change without claiming success, preserving inspection',()=>{
 const p=openDay(null,morning);
 p.events=[event('wardrobe','换上校服'),event('shoes','换上拖鞋'),event('wardrobe','整理衣柜','fold')];
 drive(p,{...env,pins:{shoe:{},outfit:{}}},life,morning);
 assert.deepEqual(p.events.map(e=>e.state),['cancelled','cancelled','doing']);
 assert.equal(p.active.event,'fold');
});

test('07 | a new server selection supersedes the open closet and cannot release the other closet',()=>{
 const cfg={path:'model',avatar:'model',closets:{}};
 const old=structuredClone(cfg);
 for(const guest of [true,false]){
  const key=owner(cfg,guest);
  const items=['outfit','shoe'].map(kind=>({id:randomUUID(),kind,enabled:true}));
  cfg.closets[key]={items,outfit:items[0].id,shoe:items[1].id};
  assert.equal(dressingClaim(old,guest,0),undefined);
  for(const tab of [0,1,2])assert.deepEqual(dressingClaim(cfg,guest,tab),{guest,owner:key,id:items[+(tab===2)].id});
 }
 assert.notEqual(dressingClaim(cfg,true,2).id,dressingClaim(cfg,false,2).id);
});

test('08 | home_now reports the last mounted layers across 404 and retry for either resident',async()=>{
 const top={id:randomUUID(),version:2,kind:'outfit',name:'自选外套'};
 for(const guest of [false,true]){
  const resolve=key=>confirmedView(view(rest),capture({...rest,mounted:key}),null,{outfit:top},{},guest);
  const old=await ask(resolve('14/1'));
  assert.equal(old.outfit,'校服');assert.equal(old.shoes,'拖鞋');
  assert.equal((await ask(resolve(top.id+'@2/1'))).outfit,top.name);
  assert.equal(capture({...rest,mounted:'not-a-key/1'}).mounted,undefined);
 }
});

test('08 | closing during an outstanding load cannot confirm it, for either private closet',()=>{
 for(const guest of [true,false]){
  const top={id:randomUUID(),version:1,kind:'outfit',name:'新外套'};
  const shoe={id:randomUUID(),version:1,kind:'shoe',name:'新鞋'};
  const look={outfit:top,shoe},actor={pose:rest};
  pendingLayers(actor,{...rest,mounted:'14/1'},look);
  const read=()=>offlineView(view(rest),actor,null,look,{},guest);
  assert.deepEqual([read().outfit,read().shoes],['校服','拖鞋']);
  pendingLayers(actor,{...rest,mounted:top.id+'@1/1'},look);
  assert.deepEqual([read().outfit,read().shoes],[top.name,'拖鞋']);
  pendingLayers(actor,{...rest,mounted:top.id+'@1/'+shoe.id+'@1'},look);
  assert.deepEqual([read().outfit,read().shoes],[top.name,shoe.name]);
 }
});

test('09 | strolling, yielding and old room targets cannot combine two room names',async()=>{
 for(const p of [{kind:'stroll'},{kind:'blocked',blocked:true,z:13.5},{kind:'living',room:'living'}]){
  const s=await ask(view({...rest,place:'客厅',...p}));
  assert.equal(s.place,s.room);assert.doesNotMatch(s.text,/的客厅/);
 }
 assert.equal(locationName({...rest,place:'客房'},'客房','idle'),'');
});

test('10 | wardrobe handoff preserves the agenda token and tool clock',async t=>{
 t.mock.timers.enable({apis:['Date'],now:+morning});
 const action={kind:'wardrobe',title:'换上校服',token:'cabinet',duration:240};
 const profile={revision:1,scale:.9,mode:'visit',visit:'away',avatar:'',path:''};
 const room={revision:2,assets:[{id:'a',name:'衣柜',model:{width:1.2,height:2,depth:.5}}],
  items:[{id:'w',assetId:'a',x:16,z:1,size:1.2}]};
 const book=openDay(null,morning);book.active=action;
 const job={manage(){},current:()=>book,advance:()=>book};
 const ctx={web:{api(){},page(){}},config:{read:async()=>null,save:async()=>{}},effect(){},
  signal:new AbortController().signal,tools:{registerTransient(){}}};
 const home=createResidents(ctx,{agenda:job,load:()=>life,connect(){},write(){}},
  {plan:job,read:async()=>profile},{publish(){}},()=>room);
 await home.ready;
 const frame=await home.command({id:'test',seq:1,op:'enter',stamp:Date.now()});
 const goal=frame.main.legs.at(-1).target;
 assert.equal(goal.activityToken,action.token);
 action.beganAt=Date.now()-12000;action.endsAt=action.beganAt+240000;
 const s=await ask(view({...goal,motion:'idle'},action));
 assert.equal(s.startedAt,action.beganAt);assert.equal(s.endsAt,action.endsAt);
 assert.equal(s.elapsedSeconds,12);
 await home.idle();
});

test('11 | numeric surface labels never reach a cooking description',()=>{
 for(const name of ['1','   ','Mesh_001','编号 124']){
  const p={...rest,x:2,z:3,kind:'cook',room:'kitchen',worktop:{id:'prep',name}};
  assert.equal(view(p).place,'厨房操作台');assert.equal(view(p).description,'在厨房操作台做料理');
 }
 assert.equal(locationName({worktop:{name:'大理石半岛台'}},'厨房','cook'),'大理石半岛台');
});

test('12 | a manual destination is announced once without hiding independent information',()=>{
 const p={motion:'walk',place:'主卧',label:'前往主卧'};
 assert.equal(movementLabel(p),'主住户 · 正在前往主卧');
 assert.equal(movementLabel({...p,label:'整理衣柜'}),'主住户 · 正在前往主卧 · 整理衣柜');
});
