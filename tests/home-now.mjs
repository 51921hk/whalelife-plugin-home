/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {capture,describe,duration,novelTitle,television} from '../web/home-state.mjs';
import {createResidents} from '../residents.mjs';
import {registerHomeNow,applyReceiver,sign,unpack} from '../bridge-peer.ts';
import {Readable} from 'node:stream';
import {randomBytes} from 'node:crypto';

const sofa={x:2,z:8,yaw:0,room:'living',kind:'sofa',motion:'sit',transfer:1,wear:{outfit:14,shoe:1},
 stand:{x:2.6,z:8},support:{id:'bench',name:'沙发'},watchTV:true};
const video={state:'playing',title:'旅行',episode:'第3集',time:13,source:'hidden'};
const view=(p,m=video,old=null)=>describe('primary',p,'scene',{living:true},television(m),'书页',old,5000,null);
test('Actual coordinates, transfer stages, stopped media and previous completed action',()=>{
 const a=view(sofa);
 assert.equal(a.kind,'tv');assert.equal(a.content,'旅行 第3集');assert.equal(a.light,true);
 const b=view({...sofa,x:14,z:9,motion:'walk'},video,a);
 assert.equal(b.room,'客房');assert.equal(b.kind,'walk');assert.equal(b.content,'');
 assert.equal(view({...sofa,transfer:.3}).kind,'sitting');
 for(const state of ['off','paused','waiting','error','idle','ended'])assert.notEqual(view(sofa,{state}).kind,'tv');
 const read=view({...sofa,watchTV:false,handset:'phoneRead'},video,b);
 assert.equal(read.kind,'phoneRead');assert.equal(read.previous.content,a.content);
 assert.equal(view({...sofa,watchTV:false,handset:'phoneChat'}).content,'');
 assert.equal(capture({...sofa,token:'private',photo:'pixels'}).token,undefined);
 assert.equal(television(video).source,undefined);
 assert.notEqual(novelTitle('abcd',0),novelTitle('abcd',8));
});
test('Stable per-token durations are shared by both residents and both schedulers',()=>{
 for(const [kind,lo,hi] of [['phoneRead',480,900],['desk',480,900],['meal',180,360],['garden',8,15]]){
  assert.equal(duration({kind,token:'00000000'}),lo);
  assert.equal(duration({kind,token:'ffffffff'},null,true),hi);
  assert.equal(duration({kind,token:'12345678'}),duration({kind,token:'12345678',event:'a'},null,true));
 }
 assert.equal(duration({kind:'sleep'}),Infinity);
});
test('Only the paired persona can read the companion, never the primary or a stale report',async t=>{
 t.mock.timers.enable({apis:['Date'],now:1737100000000});
 const pair={role:'receiver',key:randomBytes(32).toString('hex'),persona:'paired'};
 let handler,tool;
 await applyReceiver({sessions:{current:async()=>'live'},config:{read:async()=>pair},web:{api:(_,h)=>handler=h},tools:{registerTransient:d=>tool=d}});
 const query=async(id='paired')=>(await tool.run({},{id:'live',channel:'web',permission:'ask',personaId:id})).content;
 assert.equal((await query()).available,false);
 const publish=async p=>{
  const packet=sign(pair.key,'request',{op:'presence',persona:'paired',snapshot:p});
  const req=Object.assign(Readable.from([JSON.stringify(packet)]),{method:'POST',headers:{'content-type':'application/json'}});
  let result;await handler(req,{writeHead:()=>{},end:x=>{result=unpack(pair.key,'response',JSON.parse(x)).data}},{});return result;
 };
 const h={...view(sofa),updatedAt:Date.now()};
 assert.equal((await publish(h)).accepted,false);
 const report={...h,residentId:'companion'};
 assert.equal((await publish(report)).accepted,true);
 assert.equal((await query()).action,'看电视');
 assert.equal((await query('other')).available,false);
 assert.equal((await publish({...report,updatedAt:Date.now()-10})).accepted,false);
 t.mock.timers.tick(21000);
 assert.equal((await query()).available,false);
});
test('Scene lease, offline progression, arrival hold, scene restore, idle timeout and last activity',async t=>{
 t.mock.timers.enable({apis:['Date'],now:1737100000000});
 let prompt='',saved={},query,request;
 const ctx={sessions:{current:async()=>'live'},signal:new AbortController().signal,tools:{registerTransient:d=>{query=d.run}},
  config:{read:async()=>saved,save:async(_,v)=>{saved=structuredClone(v)}},effect(){},
  web:{api:(_,h)=>request=h,page(){}}};
 const read={token:'read',duration:480,kind:'phoneRead',title:'手机看书'},counts=[];
 const plan=(start,i)=>{
  let active=start;
  return {current:()=>({active,events:[],changes:[],revision:0}),advance:c=>{
   assert(!c.available.includes('tv'));assert(!c.available.includes('phoneChat'));
   if(c.completed){counts.push([i,c.completed]);active={token:'free',kind:'tidy',title:'收拾房间'}}
   return {active};
  }};
 };
 const ledgers=[plan(read,0),plan({token:'other',duration:900,kind:'desk',title:'在屋里走走'},1)];
 const api=createResidents(ctx,{agenda:ledgers[0],load:()=>({energy:72,sleep:'awake'}),write:p=>{prompt=p},connect(){}},
  {plan:ledgers[1],read:async()=>({mode:'home',scale:.85,revision:0,outfit:7,shoe:1})},{publish(v){assert.equal(v.residentId,'companion')}},
  async()=>({assets:[],items:[],revision:3}));
 const get=async()=>{let data;await request({method:'GET'},{writeHead(){},end:d=>{data=JSON.parse(d)}});return data.residents};
 await api.ready;
 const enter=id=>api.command({op:'enter',id,stamp:Date.now(),seq:1});
 const one=await enter('one');
 assert.deepEqual(await enter('two'),{occupied:true,standby:true});
 const two=await api.command({op:'enter',id:'two',takeover:true,stamp:Date.now(),seq:1});
 const sample={id:'two',owner:two.owner,op:'sample',seq:2,token:'read',arrived:true,guestArrived:true,guestToken:'other',
  primary:{...sofa,support:null,watchTV:false,age:1,handset:'phoneRead',activityToken:'read',label:'手机看书'},companion:sofa,
  media:video,page:'书页',lamps:'auto',lights:{living:false},period:'night'};
 await api.command(sample);
 const result=await query({},{id:'live',channel:'web',permission:'ask',personaId:'owner'});
 assert.equal(result.receipt,null);assert.equal(result.content.action,'用手机看小说');
 assert.deepEqual(result.content.others,['companion']);
 assert.equal(prompt.includes('旅行'),false);
 assert.equal((await api.command({...sample,seq:1})).expired,true);
 assert.equal((await api.command({...sample,op:'leave',id:'one',owner:one.owner})).expired,true);
 t.mock.timers.tick(5500);
 const background=await get();
 assert.equal(background[0].channel,'schedule');
 assert.equal(background[0].kind,'phoneRead');
 assert.notEqual(background[1].kind,'tv');
 const reopened=await enter('again');
 assert.equal(reopened.main.legs.at(-1).target.handset,'phoneRead');
 assert.equal(reopened.main.legs.at(-1).target.x,sofa.x);
 t.mock.timers.tick(70000);await get();assert.deepEqual(counts,[]);
 t.mock.timers.tick(410000);
 await get();await api.idle();
 assert.deepEqual(counts,[[0,'read']]);
 assert.ok(saved.views[0].previous);
 assert.equal(saved.views[0].previous.kind,'phoneRead');
 assert.ok(!JSON.stringify(saved).includes('pixels'));
});

test('No private read on a missing identity, background turn, rejected lookup, cancelled query or stale origin',async()=>{
 for(const api of ['register','registerTransient']){
  let tool,reads=0,lookups=0;
  const cancel=new AbortController(),web={channel:'web',id:'a',permission:'ask',personaId:'mine'};
  const dm={...web,channel:'qq',peer:'10000',sender:'10000'};
  registerHomeNow({sessions:{current:async()=>web.id},tools:{[api]:t=>tool=t}},()=>{reads++;return null},'mine',undefined,
   async()=>{if(++lookups===1)throw Error('offline');cancel.abort();return true});
  for(const s of [{},{...web,permission:'off'},{...web,id:'b'},{...web,personaId:''},{...web,personaId:'other'},
   {...web,origin:{plugin:'guest'}},{...dm,sender:' '},{...dm,peer:''},dm,{...dm,signal:cancel.signal}]){
   const reply=await tool.run({},s),v=reply.content||reply;
   assert.equal(v.available,false);assert.equal(v.localTime,undefined);assert.equal(v.room,undefined);
  }
  assert.equal(reads,0);assert.equal(lookups,2);
 }
});
