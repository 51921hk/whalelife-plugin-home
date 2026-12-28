/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {randomBytes} from 'node:crypto';
import {manualOrder,stayRemaining} from '../web/household.mjs';
import {createResidents} from '../residents.mjs';
import {applyReceiver,sign,unpack} from '../bridge-peer.ts';
import {manualQuietSeconds,manualDeadline,describe,novelTitle,novelIndex,chapterStrip,pageAge,setReadingClock,screenTitle,showPage} from '../web/home-state.mjs';
const start=1737100000000, ids=['primary','companion'],tokens=['1000-a','1001-b'];
const seats=tokens.map((token,i)=>({x:1.4,z:7.3+i*1.2,room:'living',yaw:1,kind:'sofa',motion:'sit',pose:'sit',transfer:1,
 age:1,wear:{outfit:9,shoe:1},handset:'phoneRead',activityToken:token,place:'沙发',sharedSeat:i?-1:1,label:'看小说'}));
const work=i=>({title:'看小说',kind:'phoneRead',token:tokens[i],duration:600,beganAt:start,endsAt:start+600000});
test('Manual stop has one twelve-second deadline, including old clients and lagging samples',()=>{
 assert.equal(manualQuietSeconds,12);
 for(const v of [undefined,NaN,null,start+65000])assert.equal(manualDeadline(v,start),start+12000);
 for(const n of [0,7300,11999,12000,15000])assert.equal(manualDeadline(start+12000,start+n),start+12000);
});
test('A courtesy sidestep or replan cannot grant a second stop to the same manual order',()=>{
 const task={manual:true,kind:'meet'},yielding={yielding:true};
 assert.equal(stayRemaining(task,start),12);
 const pending=manualOrder(yielding,task);
 assert.equal(pending.holdUntil,start+12000);
 const restored=JSON.parse(JSON.stringify(pending));
 assert.equal(stayRemaining(restored,start+11900),.1);
 assert.equal(stayRemaining(restored,start+12000),0);
 assert.equal(stayRemaining(restored,start+12600),0);
 assert.equal(manualOrder(yielding,null),null);
 assert.equal(stayRemaining({manual:true},start+12600),12);
});
test('Phone and both activity clocks agree at millisecond boundaries, even before the first texture and after several reopens',()=>{
 for(const n of [0,6999,7000,7001,13574,14000,42000,297100,421000,599999]){
  for(const i of [0,1]){
   setReadingClock(i,work(i));showPage(tokens[i],n%2?'wrong':'');
   const v=seats[i],j=(3*i+Math.floor(n/7000))%6;
   assert.equal(pageAge(tokens[i],start+n),n/1000);
   assert.equal(novelIndex(tokens[i],pageAge(tokens[i],start+n)),j);
   for(const channel of ['scene','schedule']){
    const state=describe(ids[i],v,channel,{}, {},'stale',null,start+n,work(i));
    assert.equal(state.startedAt,start);assert.equal(state.endsAt,start+600000);
    assert.equal(state.content,screenTitle(v,start+n));
    assert.equal(state.content,novelTitle(tokens[i],n/1000));
   }
  }
  assert.notEqual(screenTitle(seats[0],start+n),screenTitle(seats[1],start+n));
 }
 setReadingClock(0,null);assert.equal(pageAge(tokens[0],start+18000),0);
 assert.equal(pageAge(tokens[1],start+18000),18);setReadingClock(1,null);
});
test('Only the reading activity projects chapters. A walk, a private message and a video cannot inherit them',()=>{
 const view=p=>describe(ids[0],{...seats[0],...p},'scene',{}, {},'视频标题',null,start+7000,work(0));
 for(const patch of [{motion:'walk'},{leaving:true},{transfer:.4},{handset:'phoneChat'}])assert.equal(view(patch).content,'');
 assert.equal(view({handset:'phoneBili'}).content,'视频标题');
 assert.equal(view({activityToken:'another'}).content,novelTitle('another',0));
});
async function driver(t){
 t.mock.timers.enable({apis:['Date'],now:start+13100});
 let peer,query,saved;
 const ctx={sessions:{current:async()=>'live'},signal:new AbortController().signal,tools:{registerTransient:d=>{query=d.run}},effect(){},web:{api(){},page(){}},
  config:{read:async()=>({}),save:async(k,d)=>{saved=structuredClone(d)}}};
 const jobs=ids.map((_,i)=>{
  const active=work(i);return {current:()=>({events:[],changes:[],revision:1,active}),advance:()=>({active})};
 });
 const api=createResidents(ctx,{agenda:jobs[0],load:()=>({energy:70,sleep:'awake'}),write(){},connect(){}},
  {plan:jobs[1],read:async()=>({mode:'home',scale:.85,revision:0,outfit:7,shoe:1})},{publish:v=>{peer=v}},
  async()=>({assets:[],items:[],revision:1}));
 await api.ready;
 let seq=0,owner;
 const enter=async()=>{const x=await api.command({id:'qa',op:'enter',seq:++seq,stamp:Date.now()});owner=x.owner;return x};
 const sample=(op,extras={})=>api.command({op,id:'qa',owner,seq:++seq,primary:seats[0],companion:seats[1],token:tokens[0],guestToken:tokens[1],
  arrived:true,guestArrived:true,page:'',guestPage:'',...extras});
 await enter();
 return {enter,sample,peer:()=>peer,query:async()=>(await query({},{id:'live',channel:'web',permission:'ask',personaId:'owner'})).content,checkpoint:async()=>{await api.idle();return saved}};
}
test('Scene lease handoff for both residents: leaving 8.5 s into a manual stop does not reset the clock',async t=>{
 const d=await driver(t),until=Date.now()+12000;
 const hold={hold:true,guestHold:true,holdUntil:until,guestHoldUntil:until+53000};
 await d.sample('sample',hold);t.mock.timers.tick(4250);
 await d.sample('sample',hold);t.mock.timers.tick(4250);
 await d.sample('leave',{...hold,guestHoldUntil:until});
 const r=await d.enter();
 for(const h of [r.main,r.guest]){assert.equal(h.manual,3.5);assert.equal(h.manualUntil,until)}
 t.mock.timers.tick(3500);await d.sample('leave',{...hold,guestHoldUntil:until});
 const next=await d.enter();for(const h of [next.main,next.guest])assert.equal(h?.manual||0,0);
});
test('Fresh sample, leave and resume never trust stale animation age or an empty chapter',async t=>{
 const d=await driver(t);
 for(const gap of [0,900,7100,3050,25001]){
  t.mock.timers.tick(gap);let x=await d.sample('sample');
  if(gap>=6500){
   // The paused page must rejoin the current trip before reporting a pose.
   assert.deepEqual(x,{expired:true,occupied:false});
   const resumed=await d.enter();
   for(const h of [resumed.main,resumed.guest])assert.equal(h.active.beganAt,start);
   x=await d.sample('sample');
  }
  assert.deepEqual(x.readers.map(x=>x.beganAt),[start,start]);
  const age=(Date.now()-start)/1000;
  assert.equal((await d.query()).content,novelTitle(tokens[0],age));
  assert.equal(d.peer().content,novelTitle(tokens[1],age));
  await d.sample('leave');const saved=await d.checkpoint();
  for(const [i,a] of saved.actors.entries())assert.ok(Math.abs(a.pose.age-(saved.views[i].updatedAt-start)/1000)<.001);
  const r=await d.enter();for(const h of [r.main,r.guest])assert.equal(h.active.beganAt,start);
 }
});
test('Both live tools cross page boundaries without another scene sample or peer heartbeat',async t=>{
 const d=await driver(t);await d.sample('sample');
 const pair={key:randomBytes(32).toString('hex'),role:'receiver',persona:'test'};
 let handler,tool;
 await applyReceiver({sessions:{current:async()=>'live'},config:{read:async()=>pair},web:{api:(u,h)=>handler=h},tools:{registerTransient:v=>tool=v}});
 const snapshot=d.peer();
 assert.deepEqual(snapshot.turns,chapterStrip(tokens[1],start,Date.now()));
 const packet=sign(pair.key,'request',{op:'presence',persona:pair.persona,snapshot});
 const req=Object.assign(Readable.from([JSON.stringify(packet)]),{method:'POST',headers:{'content-type':'application/json'}});
 let accepted;await handler(req,{writeHead(){},end:x=>{accepted=unpack(pair.key,'response',JSON.parse(x)).data.accepted}},{});
 assert.ok(accepted);
 const get=async()=>(await tool.run({},{id:'live',channel:'web',permission:'ask',personaId:'test'})).content;
 for(const step of [0,899,1,7000,7000,5099]){
  t.mock.timers.tick(step);const age=(Date.now()-start)/1000;
  const guest=await get();
  assert.equal(guest.content,novelTitle(tokens[1],age));assert.ok(guest.text.includes(guest.content));
  assert.equal(guest.turns,undefined);
  if(age<30)assert.equal((await d.query()).content,novelTitle(tokens[0],age));
 }
 t.mock.timers.tick(1);assert.equal((await get()).available,false);
});
