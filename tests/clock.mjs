/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {Readable} from 'node:stream';
import {applyReceiver,registerHomeNow,sign,stateLine,unpack} from '../bridge-peer.ts';

const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const sample=now=>({residentId:'primary',room:'客厅',place:'沙发',motion:'sit',action:'看书',description:'在客厅沙发看书',
 startedAt:now-31000,updatedAt:now,previous:{room:'餐厅',action:'用餐',endedAt:now-45000}});
function register(read,legacy=false){
 let tool;
 registerHomeNow({sessions:{current:async()=>'live'},tools:{[legacy?'register':'registerTransient']:t=>{tool=t}}},read);
 return tool;
}
function check(v,time,period){
 assert.equal(v.localTime,time);
 assert.equal(v.dayPeriod,period);
 assert.ok(v.text.includes(time)&&v.text.includes(period));
 assert.match(v.text,/localTime.*dayPeriod.*不得自行臆测/);
 assert.equal(Object.hasOwn(v,'clockZone'),false);
}
test('home_now reads every local minute and midnight; tool definition and background prompt stay byte-stable',async t=>{
 const start=new Date(2026,0,15,0,0).getTime(),p=sample(start);
 t.mock.timers.enable({apis:['Date'],now:start});
 const tool=register(()=>p);
 const definition=sha(tool),background=sha(stateLine(p));
 const groups=[[0,'凌晨'],[300,'清晨'],[480,'上午'],[660,'中午'],[780,'下午'],[1020,'傍晚'],[1140,'晚上'],[1380,'深夜']];
 assert.doesNotMatch(stateLine(p),/dayPeriod|localTime|本机现在是/);
 assert.doesNotMatch(JSON.stringify(tool),/dayPeriod|localTime|本机现在是/);
 for(let i=0;i<=1440;i++){
  if(i)t.mock.timers.tick(60000);
  const m=i%1440,time=String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
  const {receipt,content:v}=await tool.run({scope:'recent'},{id:'live',channel:'web',permission:'ask',personaId:'owner'});
  assert.equal(receipt,null);assert.equal(v.available,true);
  check(v,time,groups.findLast(([from])=>from<=m)[1]);
  assert.equal(v.endedSecondsAgo,45+i*60);
  assert.equal(v.elapsedSeconds,31+i*60);
  assert.equal(v.room,p.room);assert.equal(v.action,p.action);
  assert.equal(sha(tool),definition);
  assert.equal(sha(stateLine(p)),background);
 }
 assert.deepEqual(p,sample(start));
});
test('A single paired observation follows the main clock across a period change, including an offset zone',async t=>{
 const start=Date.UTC(2026,0,15,11,14,59,999);
 t.mock.timers.enable({apis:['Date'],now:start});
 const pair={role:'receiver',key:randomBytes(32).toString('hex'),persona:'paired'};
 let serve,tool;
 await applyReceiver({sessions:{current:async()=>'live'},config:{read:async()=>pair},web:{api:(_,run)=>serve=run},tools:{registerTransient:d=>tool=d}});
 const snapshot={...sample(start),residentId:'companion',position:{x:8.763,z:6.57}};
 const packet=sign(pair.key,'request',{op:'presence',persona:'paired',clockZone:'Asia/Kathmandu',snapshot});
 const req=Object.assign(Readable.from([JSON.stringify(packet)]),{method:'POST',headers:{'content-type':'application/json'}});
 let accepted;
 await serve(req,{writeHead(){},end:x=>{accepted=unpack(pair.key,'response',JSON.parse(x)).data.accepted}},{});
 assert.equal(accepted,true);
 const read=async(personaId='paired')=>(await tool.run({},{id:'live',channel:'web',permission:'ask',personaId})).content;
 const hash=sha(tool),a=await read();
 check(a,'16:59','下午');assert.equal(a.residentId,'companion');
 assert.deepEqual(a.position,snapshot.position);assert.match(a.text,/X=8.763，Z=6.57/);
 t.mock.timers.tick(1);
 const b=await read();check(b,'17:00','傍晚');
 assert.equal(b.updatedAt,a.updatedAt);assert.equal(sha(tool),hash);
 const other=await read('other');assert.equal(other.available,false);assert.equal(other.room,undefined);assert.equal(other.position,undefined);
 t.mock.timers.tick(20000);
 const stale=await read();assert.equal(stale.available,false);assert.equal(stale.action,undefined);check(stale,'17:00','傍晚');
});
test('Local time remains available without a position, including older registration and disabled sharing',async t=>{
 const now=new Date(2026,0,15,20,15).getTime();
 t.mock.timers.enable({apis:['Date'],now});
 const offline=await register(()=>null).run({},{id:'live',channel:'web',permission:'ask',personaId:'owner'});
 check(offline.content,'20:15','晚上');assert.equal(offline.content.available,false);
 const old=await register(()=>sample(now),true).run({},{id:'live',channel:'web',permission:'ask',personaId:'owner'});
 check(old,'20:15','晚上');assert.ok(old.text.includes('在客厅沙发看书'));
 assert.equal(old.previous,undefined);
});


// Optional host integration. The caller supplies the local core entry point.
// Boot an empty, isolated root, intercept the LLM and keep the real prompt builder.
if(process.env.WHALELIFE_TEST_CORE)test('WhaleLife keeps the real system and tools stable on both sides of 17:00',async t=>{
 const {pathToFileURL}=await import('node:url');
 const {join,resolve}=await import('node:path');
 const {mkdtempSync,mkdirSync,writeFileSync,rmSync}=await import('node:fs');
 const {tmpdir}=await import('node:os');
 const {boot}=await import(pathToFileURL(resolve(process.env.WHALELIFE_TEST_CORE)));
 const root=mkdtempSync(join(tmpdir(),'home-clock-test-'));
 t.after(()=>rmSync(root,{recursive:true,force:true}));
 mkdirSync(join(root,'config'));
 writeFileSync(join(root,'a.md'),'按真实观察回答。');
 writeFileSync(join(root,'config','config.json'),JSON.stringify({
  memory:{root:'memory',memory_mode:'full',history_scope:'session'},timezone:Intl.DateTimeFormat().resolvedOptions().timeZone,log:{level:'error'},web:{host:'127.0.0.1',port:0},
  providers:[{id:'qa',name:'QA',base_url:'https://api.deepseek.com',protocol:'openai-compatible',enabled:true}],
  models:[{id:'chat',name:'Chat',provider:'qa',type:'chat',model:'mock',enabled:true,parameters:{},context_window:64000}],
  model_bindings:{chat:'chat'},personas:{a:{name:'住户',file:'a.md',permission:'ask'}},channels:{web:{persona:'a',permission:'ask'}}
 }));
 const app=await boot(root);
 try{
  const at=new Date(2026,0,15,16,59,59,900).getTime(),p=sample(at),frames=[],observations=[];
  registerHomeNow(app,()=>p);
  app.llm.chat=async({messages,tools})=>{
   const system=messages.filter(x=>x.role==='system');
   assert.ok(system.length&&tools.some(t=>t.function.name==='home_now'));
   assert.doesNotMatch(JSON.stringify(system),/localTime|dayPeriod|本机现在是/);
   // On a prefix-caching route the host puts its own turn clock in a
   // separate mutable message. Hash the full raw static message and tools,
   // and also compare ALL system messages before/after each tool call.
   assert.doesNotMatch(system[0].content,/【主干时间】/);
   frames.push({prefix:sha(system[0]),tools:sha(tools),all:sha(system)});
   const last=messages.at(-1);
   if(last.role!=='tool')return {text:'',reasoning_content:'',toolCalls:[{id:'probe',name:'home_now',arguments:'{}'}]};
   observations.push(JSON.parse(last.content).result);
   return {text:'已核对',reasoning_content:'',toolCalls:[]};
  };
  t.mock.timers.enable({apis:['Date'],now:at});
  for(const i of [0,1]){
   if(i)t.mock.timers.tick(200);
   p.weather=i?'snow':'rain';
   const session=await app.sessions.current({create:true});
   await app.sessions.chat(session,'现在几点，在哪，在做什么？',()=>{},undefined,'a');
  }
  assert.equal(frames.length,4);
  assert.deepEqual(observations.map(v=>v.weatherLabel),['雨','雪']);
  check(observations[0],'16:59','下午');check(observations[1],'17:00','傍晚');
  for(const frame of frames){
   assert.equal(frame.prefix,frames[0].prefix);
   assert.equal(frame.tools,frames[0].tools);
  }
  assert.equal(frames[0].all,frames[1].all);
  assert.equal(frames[2].all,frames[3].all);
  console.log(JSON.stringify({across:observations.map(o=>[o.localTime,o.dayPeriod]),systemHash:frames[0].prefix,toolsHash:frames[0].tools,samples:frames.length}));
 }finally{t.mock.timers.reset();await app.close()}
});

