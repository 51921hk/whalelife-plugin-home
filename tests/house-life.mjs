/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {Readable} from 'node:stream';
import {createDaybook} from '../daybook.mjs';
import {createResidents} from '../residents.mjs';
import {applyReceiver,sign,unpack} from '../bridge-peer.ts';
import {defaults,applyProfile,nightAt,validate,blank,optionsFor,seconds} from '../web/routine-config.mjs';
import {metabolism} from '../life/body-clock.mjs';
const midday=+new Date(2026,4,12,12);
const config=()=>{const map=new Map();return {read:async k=>structuredClone(map.get(k)),save:async(k,v)=>map.set(k,structuredClone(v))}};
const session={id:'active',permission:'ask',channel:'web',personaId:'local'};
const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
test('Existing rhythm documents migrate; presets retain overrides and stagger biological time',()=>{
 const doc=blank();delete doc.all.items.outing;delete doc.all.profile;delete doc.all.incidents;
 const next=validate(doc);
 assert.deepEqual(next,blank());
 const cfg=next.primary=applyProfile(defaults(),'early');
 assert.equal(cfg.items.garden.weight,2);
 assert.equal(nightAt(cfg,22),true);assert.equal(nightAt(cfg,6),false);
 const late=applyProfile(defaults(),'owl');
 assert.equal(nightAt(late,23),false);assert.equal(nightAt(late,0),true);
 assert.equal(metabolism({energy:60,mood:67},null,new Date(2026,4,12,22),true,cfg).sleep,'asleep');
 assert.equal(metabolism({energy:60,mood:67},null,new Date(2026,4,12,22),true,late).sleep,'awake');
 cfg.items.garden.weight=.3;
 assert.equal(optionsFor(validate(next),'primary').items.garden.weight,.3);
 assert.equal(optionsFor(next,'companion').items.garden.weight,1);
 assert.equal(applyProfile(cfg,'balanced').items.garden.weight,1);
 assert.equal(seconds({kind:'outing',token:'00000000'},cfg),1500);
 assert.equal(seconds({kind:'outing',token:'ffffffff'},cfg),2700);
});
test('Daybook records only witnessed activity, bounds surprises and notes, rolls at local midnight',async()=>{
 const ctx={config:config()},b=createDaybook(ctx,()=>0);
 await b.init(midday);
 const q={op:'today'},v={kind:'cook',description:'在厨房料理',roomId:'kitchen',startedAt:midday};
 for(let n=0;n<4;n++){
  v.startedAt=midday+n*7200000;
  for(let k=1;k<=3;k++)b.observe(0,v,v.startedAt+25000*k,defaults(),72);
 }
 const list=b.board(q,midday,0).events;
 assert.equal(list.filter(x=>x.type==='surprise').length,2);
 assert.equal(list.filter(x=>x.type==='activity').length,4);
 assert.equal(b.board(q,midday,1).events.length,0);
 b.board({op:'auto',enabled:false},midday);
 b.observe(1,v,v.startedAt+31000,{incidents:false},44);
 assert.equal(b.board(q,midday,1).events.length,1);
 await b.save();
 const other=createDaybook(ctx);await other.init(midday+86400000);
 assert.deepEqual(other.board(q,midday+86400000,0).events,[]);
 assert.equal(other.board({op:'notes'},midday+86400000).notes.length,1);
});
test('Notes can be quoted, acknowledged and cleared. Only exact DM and group/member pairs are granted',async()=>{
 const b=createDaybook({config:config()});await b.init(midday);
 const dm={channel:'qq',sender:'10001',peer:'direct:10001'},group={...dm,channel:'qqgroup',peer:'10002'};
 assert.equal(b.allowed(dm),false);
 b.board({op:'access',revision:0,dm:['10001'],groups:['10002:10001']},midday);
 assert(b.allowed(dm)&&b.allowed(group));
 assert(!b.allowed({...group,sender:'10003'})&&!b.allowed({...group,peer:'10003'}));
 assert(!b.allowed({...dm,peer:'direct:10002'}));
 const parent=b.board({op:'reply',text:'留一盏灯'},midday).notes[0];
 const r=b.board({op:'reply',noteId:parent.id,text:'好'},midday,1).notes[0];
 assert.equal(r.read,false);assert.equal(r.by,'同住者');
 assert.equal(b.board({op:'read',noteId:r.id},midday).notes[0].read,true);
 assert.throws(()=>b.board({op:'clear'},midday,0));
 assert.throws(()=>b.board({op:'reply',text:'a'.repeat(121)},midday));
 b.board({op:'clear',revision:b.board({op:'notes'},midday).notesRevision},midday);assert.equal(b.board({op:'notes'},midday).notes.length,0);
});
import {follow} from '../web/resident.mjs';
async function lab(t,room={revision:2,assets:[],items:[]}){
 t.mock.timers.enable({apis:['Date'],now:midday});
 let tools={},handlers={},peer;const received=[];
 const cfg=defaults(),data=config(),cancel=new AbortController();
 const ctx={config:data,logger:{warn:assert.fail},effect(){},signal:cancel.signal,
  tools:{registerTransient:def=>tools[def.name]=def},sessions:{current:async()=>session.id},
  web:{page(){},api:(name,cb)=>handlers[name.split('/').at(-1)]=cb}};
 const active={kind:'tidy',title:'整理客厅',duration:120,token:'free'};
 const job=()=>({manage(){},current:()=>({active,events:[],changes:[],revision:1}),advance:()=>({active}),policy:()=>cfg});
 const profile={revision:1,mode:'home',scale:.95,shoe:1,outfit:7,exterior:2};
 const api=createResidents(ctx,{agenda:job(),load:()=>({energy:65,mood:66,sleep:'awake'}),connect(){},write(){}},
  {plan:job(),read:async()=>profile},{publish(v){received.push(structuredClone(v))},onDaily(fn){peer=fn}},()=>room);
 await api.ready;
 const get=async(ms=0)=>{
  t.mock.timers.tick(ms);let value;
  await handlers.residents({method:'GET'},{writeHead(){},end:x=>value=JSON.parse(x)});
  return value.residents;
 };
 const enter=(takeover=false)=>api.command({op:'enter',takeover,seq:1,id:'page',stamp:Date.now()});
 const sample=async()=>{
  const {owner}=await enter();
  const at=(x,z)=>({x,z,yaw:0,kind:'pause',motion:'idle',wear:{shoe:1,outfit:14}});
  await api.command({op:'sample',seq:2,owner,id:'page',primary:at(11,10),companion:at(16,10),hold:true,guestHold:true});
  return owner;
 };
 const run=async(args,s=session,name='home_action')=>(await tools[name].run(args,s)).content;
 const owner=await sample();
 const leave=()=>api.command({op:'leave',seq:3,owner,id:'page'});
 const history=()=>run({op:'today'},session,'home_today');
 const until=async(pred,i=0)=>{
  for(let n=0;n<130;n++){const state=(await get(1000))[i];if(pred(state))return state}
  assert.fail('Expected arrival: '+JSON.stringify((await get())[i]));
 };
 return {tools,run,api,leave,enter,get,history,until,cfg,peer,active,owner,received,handlers};
}
test('Static home tools reject foreign, anonymous, background, malformed and unavailable actions; circuit and resume work',async t=>{
 const {run,tools,get,leave,cfg}=await lab(t),hash=sha(tools);
 const cmd={op:'move',room:'main'};
 for(const bad of [{id:'other'},{permission:'off'},{origin:{platform:'群聊'}},{channel:'qq'},{channel:'mail'}])
  assert.equal((await run(cmd,{...session,...bad})).ok,false);
 for(const bad of [{op:'jump'},{...cmd,room:'loft'},{op:'lights',zone:'all',on:'false'},{op:'move',room:'bath',x:2},{op:'activity',activity:'tv'},{op:'activity',activity:'desk'}])
  assert.equal((await run(bad)).ok,false);
 cfg.items.outing.enabled=false;assert(!(await run({op:'activity',activity:'outing'})).ok);
 await leave();assert((await run({op:'lights',zone:'guest',on:true})).ok);
 assert((await get())[0].lights.guest);
 assert((await run(cmd)).ok);assert((await run({op:'resume'})).ok);
 assert.equal(sha(tools),hash);
});
test('A requested walk reaches the terrace without a warp and allows safe release',async t=>{
 const {run,leave,get,until}=await lab(t);
 const r=await run({op:'activity',activity:'terrace'});assert(r.ok,r.reason);
 await leave();
 assert.notEqual((await get())[0].roomId,'garden');
 const v=await until(x=>x.kind==='terrace');
 assert.equal(v.roomId,'garden');assert.equal(v.motion,'sit');assert(v.endsAt>Date.now());
 assert((await run({op:'resume'})).ok);
});
for(const [index,early] of [[0,false],[1,true]])test('Foyer legs survive closing the page and '+(early?'peer recall':'timed return'),async t=>{
 const {run,leave,get,until,enter,history,peer}=await lab(t);
 const tool=args=>index?peer({name:'home_action',args,identity:{channel:'web'}},Date.now()+1000):run(args);
 const out=await tool({op:'activity',activity:'outing'});assert(out.ok,out.reason);await leave();
 const shoes=await until(x=>x.kind==='shoes',index);assert.equal(shoes.roomId,'foyer');
 const away=await until(x=>x.outing,index);
 assert.equal(away.motion,'away');assert(away.endsAt-Date.now()>=1500000);
 assert.equal((await tool({op:'move',room:'guest'})).ok,false);
 if(early)assert((await tool({op:'recall'})).ok);
 else await get(away.endsAt-Date.now()+1000);
 const returning=await enter();
 assert.equal(returning.tickets[index].phase,'arriving');
 assert.equal(returning.tickets[index].legs[0].target.kind,'doorstep');
 const at=await until(x=>x.kind==='shoes'&&!x.outing,index);assert.equal(at.roomId,'foyer');
 await get(11000);
 const events=index?(await peer({name:'home_today',args:{op:'today'},identity:{channel:'web'}},Date.now()+1000)).events:(await history()).events;
 assert.equal(events.filter(e=>e.type==='departure').length,1);
 assert.equal(events.filter(e=>e.type==='return').length,1);
});
test('Sleep boundary forces a return through the entrance. No new outings during sleep',async t=>{
 const {run,get,leave,until,enter}=await lab(t);
 assert((await run({op:'activity',activity:'outing'})).ok);await leave();
 await until(x=>x.outing);await get(12*3600000);
 const frame=await enter();assert.equal(frame.tickets[0].phase,'arriving');
 const res=await run({op:'activity',activity:'outing',resident:'companion'});assert(!res.ok);
});
test('Paired receiver forwards only the selected persona, once, with signed return correlation',async()=>{
 const tools={},pair={role:'receiver',key:randomBytes(32).toString('hex'),persona:'local'};
 let handler;
 await applyReceiver({config:{read:async()=>pair},sessions:{current:async()=>session.id},tools:{registerTransient:t=>tools[t.name]=t},web:{api:(_,cb)=>handler=cb}});
 const call=async data=>{
  const req=Object.assign(Readable.from([JSON.stringify(sign(pair.key,'request',{persona:'local',...data}))]),{headers:{'content-type':'application/json'},method:'POST'});
  let output;
  await handler(req,{writeHead(){},end:x=>output=unpack(pair.key,'response',JSON.parse(x)).data},{});
  return output;
 };
 assert(!(await tools.home_today.run({op:'today'},{...session,personaId:'another'})).content.ok);
 const pending=tools.home_action.run({op:'recall'},session);
 await Promise.resolve();
 const snapshot={updatedAt:Date.now(),residentId:'companion',description:'在家'};
 const {request}=await call({op:'presence',snapshot});
 assert.equal(request.request.args.op,'recall');
 assert.equal((await call({op:'presence',snapshot:{...snapshot,updatedAt:snapshot.updatedAt+1}})).request,undefined);
 await call({op:'daily-result',id:request.id,result:{ok:true}});
 assert((await pending).content.ok);
});


test('Closing mid shoe swap and polling every 450 ms never cancels a stationary turn',async t=>{
 const fixture={revision:2,assets:[{id:'cab',name:'鞋柜',model:{width:1,height:1,depth:.4}}],
  items:[{id:'shoes',assetId:'cab',x:8.5,z:10.6,size:1}]};
 const {run,api,enter,get}=await lab(t,fixture);
 const r=await run({op:'activity',activity:'outing',resident:'companion'});assert(r.ok,r.reason);
 const frame=await enter(true),trip=frame.tickets[1],elapsed=trip.legs[0].duration+.5;
 t.mock.timers.tick(Math.round(elapsed*1000));
 const sample={owner:frame.owner,id:'page',op:'sample',seq:2,primary:{x:3,z:3,yaw:0,kind:'pause',motion:'idle',wear:{shoe:1,outfit:14}},
  companion:follow({legs:trip.legs,began:0},elapsed),tickets:[{},{id:trip.id,elapsed}]};
 await api.command(sample);await api.command({...sample,op:'leave',seq:3});
 for(let n=0;n<160;n++){
  const v=(await get(450))[1];
  if(v.outing){assert.equal(v.channel,'schedule');return}
 }
 assert.fail('Lost an active doorway route during a pivot');
});
test('Automatic outings are drawn once per free assignment and never take over an appointment',async t=>{
 t.mock.method(Math,'random',()=>0);
 const {active,owner,api,get,until,cfg}=await lab(t);
 const pose={x:11,z:10,yaw:0,motion:'idle',kind:'tidy',wear:{shoe:1,outfit:14},activityToken:active.token};
 Object.assign(active,{beganAt:midday-80000,endsAt:midday+1800,event:'busy'});
 const sample={owner,id:'page',op:'sample',seq:3,token:active.token,primary:pose,arrived:true,autonomous:true};
 assert.equal((await api.command(sample)).tickets[0],null);
 cfg.items.outing.enabled=false;active.event=null;
 assert.equal((await api.command({...sample,seq:4})).tickets[0],null);
 cfg.items.outing.enabled=true;
 const cmd=await api.command({...sample,seq:5});
 assert.equal(cmd.tickets[0].phase,'leaving');
 await api.command({...sample,op:'leave',seq:6});
 const outside=await until(v=>v.outing);
 assert(outside.endsAt>=outside.startedAt+1500000);
});
test('The six lighting overrides last five minutes',async t=>{
 const {run,leave,get}=await lab(t);await leave();
 assert((await run({op:'lights',zone:'all',on:true})).ok);
 assert(Object.values((await get())[0].lights).every(Boolean));
 assert.equal((await get(301000))[0].lights.main,false);
});

test('03 · Observe without stealing; takeover is explicit; abandoned leases expire',async t=>{
 const {api,owner,enter}=await lab(t);
 const other=takeover=>api.command({op:'enter',id:'other',seq:1,stamp:Date.now(),takeover});
 assert.deepEqual(await api.command({op:'probe'}),{occupied:true});
 for(let i=0;i<4;i++)assert.deepEqual(await other(false),{occupied:true,standby:true});
 const frame=await other(true);assert(frame.owner>owner);
 assert((await api.command({op:'leave',id:'page',owner,seq:3})).expired);
 assert((await enter()).standby);
 t.mock.timers.tick(6501);
 assert(!(await api.command({op:'probe'})).occupied);assert((await enter()).owner>frame.owner);
});
test('04 · A scene command, unlike a light switch, ends a live greeting without wiping the record',async t=>{
 t.mock.method(Math,'random',()=>0);
 const {api,owner,run,history}=await lab(t);
 const at=x=>({x,z:7,yaw:0,motion:'idle',kind:'living',wear:{shoe:1,outfit:14}});
 let seq=2;
 const sample=()=>api.command({op:'sample',id:'page',owner,seq:++seq,primary:at(4.5),companion:at(5.65)});
 const first=await sample();assert.equal(first.meeting?.kind,'hello');
 assert((await run({op:'lights',zone:'all',on:false})).ok);
 assert.deepEqual((await sample()).meeting,first.meeting);
 assert((await run({op:'activity',activity:'terrace'})).ok);
 assert.equal((await sample()).meeting,null);
 assert.equal((await history()).events.filter(row=>row.type==='together').length,1);
});
test('09 · Weather POST publishes immediately in order without advancing activity clocks',async t=>{
 const {received,handlers,get}=await lab(t);
 const origin=(await get())[1].startedAt;
 let stamp=received.at(-1).updatedAt;
 for(const value of ['rain','snow','sun']){
  const req=Readable.from([JSON.stringify({key:'weather',value})]);
  req.method='POST';req.headers={'content-type':'application/json'};
  let status;
  await handlers.weather(req,{writeHead:n=>status=n,end(){}});
  assert.equal(status,200);
  const snapshot=received.at(-1);
  assert.equal(snapshot.weather,value);assert(snapshot.updatedAt>stamp);stamp=snapshot.updatedAt;
  assert.equal(snapshot.startedAt,origin);assert.equal(Date.now(),midday);
  assert((await get()).every(v=>v.weather===value));
 }
});
