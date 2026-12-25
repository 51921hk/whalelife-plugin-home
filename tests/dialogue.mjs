/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {setImmediate as tick} from 'node:timers/promises';
import {createDialogue,registerHomeNow} from '../bridge-peer.ts';
import {describe} from '../web/home-state.mjs';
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
 let tool;registerHomeNow({tools:{registerTransient(d){tool=d}}},()=>p);
 const result=(await tool.run({},{})).content;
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
