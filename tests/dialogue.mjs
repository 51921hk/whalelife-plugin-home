/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {setImmediate as tick} from 'node:timers/promises';
import {createDialogue,registerHomeNow} from '../bridge-peer.ts';
import {describe,capture} from '../web/home-state.mjs';
import {streetLoop,streetName,streetFree} from '../web/street-map.mjs';
import {streetTrip} from '../street-life.mjs';
import {follow} from '../web/resident.mjs';
import {locationCard} from '../web/dialogue.mjs';

const now=()=>Date.now();
const pose=(changes={})=>describe('primary',{x:3,z:8.5,room:'main',place:'衣柜',motion:'walk',kind:'wardrobe',...changes},'scene',{}, {},'',null,now());
function fixture(remote=false){
 const source=new AbortController();
 const f={view:pose(),id:'local',who:'p',history:[],jobs:[],reads:0};
 const ctx={signal:source.signal,
  sessions:{current:async()=>f.id,currentPersona:async()=>f.who,registerContextProvider(fn){f.provider=fn},
   enqueue(input){const done=Promise.withResolvers();f.jobs.push({input,...done});return done.promise}},
  memory:{readSession:async()=>{f.reads++;return f.history}}};
 f.run=createDialogue(ctx,()=>f.view,()=>remote?'p':undefined,remote);
 f.ref=(over={})=>f.provider({sessionId:f.id,personaId:f.who,channel:'web',text:'在哪',signal:source.signal,...over});
 return f;
}
const ask=(key,text='你走到哪里了？')=>({op:'send',key,id:randomUUID(),text});
test('Live room and goal never trade identities while walking, stopping or leaving',async()=>{
 const p=pose(),c=locationCard(p);
 assert.equal(p.room,'客厅');assert.match(c.point,/3\.000.*8\.500/);
 assert.match(c.goal,/主卧.*衣柜/);assert.equal(c.room,p.room);
 assert.equal(locationCard(pose({motion:'idle',blocked:true})).goal,'');
 assert(!pose({yielding:true}).destination);
 const away=pose({motion:'away'});
 assert.equal(locationCard(away).point,'');assert(!away.destination);
 let tool;registerHomeNow({sessions:{current:async()=>'live'},tools:{registerTransient(d){tool=d}}},()=>p);
 const result=(await tool.run({},{id:'live',channel:'web',permission:'ask',personaId:'owner'})).content;
 assert.equal(result.destination,p.destination);
 assert.match(result.text,/前往主卧.*还没到/);
});
test('Web reference is scoped to this session and persona. It never mutates the dialogue',async()=>{
 const f=fixture();
 assert.match(await f.ref(),/X 3、Z 8.5.*前往/);
 for(const x of [{channel:'qq'},{channel:'plugin'},{personaId:'other'},{sessionId:'other'},{signal:AbortSignal.abort()}])
  assert.equal(await f.ref(x),undefined);
 f.view=pose({motion:'idle',place:'',room:'living',kind:'idle'});
 assert.doesNotMatch(await f.ref(),/前往/);
 assert.equal(f.jobs.length,0);
});
test('Streaming is scoped to the pending question, with just one raw user input',async()=>{
 const f=fixture(),{key}=await f.run({op:'open'}),cmd=ask(key);
 const got=await f.run(cmd);
 assert.equal(got.turn.state,'pending');assert.equal((await f.run(cmd)).turn.id,cmd.id);
 assert.ok((await f.run(ask(key))).error);assert.equal(f.jobs.length,1);
 const job=f.jobs[0],d=job.input;
 assert.equal(d.permission,'off');assert.equal(d.text,cmd.text);assert.equal(d.persona,'p');assert(await d.beforeRun());
 assert.match(await f.ref({channel:'plugin',text:cmd.text}),/家中此刻/);
 assert.equal(await f.ref({channel:'plugin',text:'无关提示'}),undefined);
 d.onChunk('我在');d.onChunk('客厅');
 assert.equal((await f.run({op:'poll',key})).turn.answer,'我在客厅');
 job.resolve('我在客厅。');await tick();
 const answer=await f.run({op:'poll',key});
 assert.equal(answer.turn.state,'done');assert.equal(answer.turn.answer,'我在客厅。');
 assert.equal(await f.ref({channel:'plugin',text:cmd.text}),undefined);
 assert.equal((await f.run({op:'open'})).rows.length,2);
});
test('Clear does not call a history delete API. Only the last six human exchanges are eligible',async()=>{
 const f=fixture();
 const row={session:f.id,persona_id:f.who,channel:'web',type:'message',role:'user',text:'hello',ts:new Date().toISOString()};
 f.history=[...Array.from({length:8},(_,i)=>({...row,id:String(i)})),...[
  {session:'other'},{persona_id:'b'},{origin:{plugin:'other'}},{role:'tool'},{transient:true},
  {channel:'qq'},{channel:'plugin',origin:{plugin:'home',platform:'生活'}}
 ].map(x=>({...row,id:'denied',...x}))];
 const {key,rows}=await f.run({op:'open'});
 assert.deepEqual(rows.map(r=>r.id),['2','3','4','5','6','7']);
 assert.deepEqual((await f.run({op:'recent',key})).rows,rows);
 assert.ok((await f.run({op:'delete',key})).error);
 assert.equal(f.history.length,15);
});
test('Switching sessions or persona while queued invalidates old submit and old answer',async()=>{
 const f=fixture(),{key}=await f.run({op:'open'});
 await f.run(ask(key));f.id='other';
 assert.equal(await f.jobs[0].input.beforeRun(),false);
 f.jobs[0].resolve('old');await tick();
 assert.deepEqual(await f.run({op:'poll',key}),{changed:true});
 const b=await f.run({op:'open'});
 assert(!b.turn&&!b.rows.length);
 f.who='new';
 assert.deepEqual(await f.run(ask(b.key)),{changed:true});assert.equal(f.jobs.length,1);
});
test('Stopping a stream never resends the input or keeps a late completion',async()=>{
 const f=fixture(),{key}=await f.run({op:'open'}),cmd=ask(key);
 for(const v of [' ',false,'a'.repeat(1201)])assert((await f.run(ask(key,v))).error);
 await f.run(cmd);
 const j=f.jobs[0];await f.run({op:'stop',id:randomUUID(),key});assert(!j.input.signal.aborted);
 await f.run({op:'stop',id:cmd.id,key});assert(j.input.signal.aborted);
 j.resolve('late');await tick();
 const result=await f.run({op:'open'});
 assert.equal(result.turn.state,'stopped');assert(!result.turn.answer);assert(!result.rows.length);
 assert.equal(f.jobs.length,1);
});
test('A paired window never imports native history or switches to the primary session',async()=>{
 const f=fixture(true),t={persona:'p',sessionId:'independent',follow:false};
 const {key,rows}=await f.run({op:'open'},t);
 assert.equal(rows.length,0);assert.equal(f.reads,0);
 assert.ok((await f.run({op:'recent',key},t)).error);
 assert.ok((await f.run(ask(key),{...t,persona:'other'})).error);
 await f.run(ask(key),t);assert.equal(f.jobs[0].input.sessionId,t.sessionId);
 f.jobs[0].resolve('到了');await tick();
 assert.equal((await f.run({op:'open'},t)).rows.length,2);assert.equal(f.reads,0);
});
for(const remote of [false,true])test('气泡回复只给当前住户的当轮对话提供玩家现场，接收端 '+remote,async()=>{
 const f=fixture(remote),t=remote?{persona:'p',sessionId:'independent',follow:false}:undefined;
 const {key}=await f.run({op:'open'},t);
 const cmd={...ask(key,'好啊'),scene:{room:'餐厅',seated:true,greeting:'你来啦。想聊点什么？'}};
 await f.run(cmd,t);
 const req={channel:'plugin',text:cmd.text,sessionId:t?.sessionId||f.id};
 assert.equal(f.jobs[0].input.text,'好啊');
 assert.match(await f.ref(req),/玩家本人在餐厅坐着.*你来啦/);
 assert.doesNotMatch(await f.ref(),/玩家本人/);
 assert.equal(await f.ref({...req,sessionId:'other'}),undefined);
 f.jobs[0].resolve('一起喝杯茶？');await tick();
 assert.equal(await f.ref(req),undefined);
 await f.run({...ask(key,'然后呢'),scene:{room:'未知',greeting:'untrusted'}},t);
 assert.doesNotMatch(await f.ref({...req,text:'然后呢'}),/玩家本人|untrusted|你来啦/);
 f.jobs[1].resolve('好');await tick();
});

for(const remote of [false,true])test('Indoor dialogue uses observed weather and visible clothing without tools. Receiver '+remote,async()=>{
 const f=fixture(remote),target=remote?{persona:'p',sessionId:'paired',follow:false}:undefined;
 const {key}=await f.run({op:'open'},target),cmd=ask(key,'你穿着什么？现在什么天气？');
 await f.run(cmd,target);
 const {input,resolve}=f.jobs[0],ref={channel:'plugin',sessionId:target?.sessionId||f.id,text:cmd.text};
 assert.equal(input.permission,'off');assert.equal(input.text,cmd.text);
 Object.assign(f.view,{weather:'snow',appearance:'avatar',outfit:'旧外套',shoes:'旧皮鞋'});
 const original=await f.ref(ref);
 assert.match(original,/天气为雪.*实际穿着为原装/);assert.doesNotMatch(original,/旧外套|旧皮鞋/);
 Object.assign(f.view,{weather:'rain',appearance:'wardrobe',outfit:'灰色外衣',shoes:'运动鞋'});
 const dressed=await f.ref(ref);
 assert.match(dressed,/天气为雨.*灰色外衣、运动鞋/);assert.doesNotMatch(dressed,/原装|天气为雪/);
 Object.assign(f.view,{realWeather:true,temperature:8.7});
 assert.match(await f.ref(ref),/当前同步天气为雨，8.7 °C.*灰色外衣/);
 f.view.weatherStale=true;
 assert.match(await f.ref(ref),/上次同步的天气为雨，8.7 °C.*暂时离线/);
 for(const changed of [{channel:'qq'},{personaId:'other'},{text:'其他回合'}])assert.equal(await f.ref({...ref,...changed}),undefined);
 resolve('测试完毕');await tick();
 assert.equal(await f.ref(ref),undefined);
});

test('Expanded street · both walking loops, far sidewalks and live chat agree on observed coordinates',async()=>{
 for(const remote of [false,true]){
  const f=fixture(remote),target=remote?{persona:'p',sessionId:'paired',follow:false}:undefined;
  const {key}=await f.run({op:'open'},target),cmd=ask(key,'现在在哪条街？坐标呢？');
  await f.run(cmd,target);
  const live={channel:'plugin',sessionId:target?.sessionId||f.id,text:cmd.text};
  let tool;
  registerHomeNow({sessions:{current:async()=>f.id},tools:{registerTransient(d){tool=d}}},()=>f.view);
  const route=streetLoop(remote?-1:1),start={...route[0],yaw:0,wear:{shoe:1}};
  const trip={...streetTrip(+remote,start,route,{scale:.87,primaryScale:1}),began:0};
  const seen=new Set();
  async function observe(p,name){
   const raw=capture(p);assert(raw);
   const position={x:Math.round(p.x*1000)/1000,z:Math.round(p.z*1000)/1000};
   f.view=describe(remote?'companion':'primary',raw,'scene',{}, {},'',null,now());
   f.view.outing={reason:'出门散心'};
   const card=locationCard(f.view);
   assert.equal(card.room,name);assert.equal(card.point,'X '+position.x.toFixed(3)+'   Z '+position.z.toFixed(3)+' m');
   const ctx=await f.ref(live);
   assert(ctx.includes(name)&&ctx.includes('平面图 X '+position.x+'、Z '+position.z+' 米'));
   const {content}=await tool.run({scope:'now'},{id:f.id,channel:'web',permission:'ask',personaId:f.who});
   assert.equal(content.room,name);assert.deepEqual(content.position,position);
  }
  for(let frame=0;frame<trip.legs[0].duration*90;frame++){
   const pose=follow(trip,frame/90),label=streetName(pose);
   assert(capture(pose));
   if(label&&(!seen.has(label)||frame%45===0)){
    await observe(pose,label);seen.add(label);
   }
  }
  assert.deepEqual([...seen].sort(),['东街人行道','南街人行道','西街人行道','北街人行道'].sort());
  for(const [x,z,label] of [[39.55,9,'东街人行道'],[32.11,16.38,'东街斑马线'],[12.18,32.6,'南街人行道']]){
   const p={...start,x,z,motion:'walk',kind:'outing',outing:true};
   assert(streetFree(p));await observe(p,label);
  }
  f.jobs[0].resolve('测试完毕');await tick();
 }
 for(const [x,z] of [[41,9],[0,33],[40,32],[NaN,5],[1,Infinity],['3',1]])assert.equal(capture({x,z}),null);
});
