/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */

import test from 'node:test';
import assert from 'node:assert/strict';
import {framesAt,observer,transcript,danmaku} from '../watch-vision.ts';
import {watchSession,watchPrompt} from '../watch-session.ts';
import {watchFrames,parseCaptions,recentLines} from '../web/watch-frames.mjs';

// 16 x 10 JPEG from an original calibration clip, no private media.
const image='data:image/jpeg;base64,/9j//gAPTGF2YzYzLjEuMTAyAP/bAEMACAQEBAQEBQUFBQUFBgYGBgYGBgYGBgYGBgcHBwgICAcHBwYGBwcICAgICQkJCAgICAkJCgoKDAwLCw4ODhERFP/EAGkAAQEBAAAAAAAAAAAAAAAAAAUEBwEBAQAAAAAAAAAAAAAAAAAAAwUQAAICAQQCAwEBAAAAAAAAAAEDAgQSEyEGAAURQVIykSIRAQACAQMFAQEAAAAAAAAAAAECAxEAIUExoUIEsRIz/8AAEQgACgAQAwEiAAIRAAMRAP/aAAwDAQACEQMRAD8Aa8b5zj1Ws4adOsZqgq1OvAFb/wDQOcA6Tphn5zMDAkjbbtE+VcXquAFSrpQmvB2mG6pwwJKnMMjCROR+MtwO5RqM+0v6eu8Ks2VK85puavKkRLGco+xg7Y+jv1pWWEA/c0jjylleFc7476kw9+y23+dMWeekDBsqBwfNf//Z';
const frames=[8,3,5.5,.5].map(time=>({time,width:16,height:10,image}));
assert.deepEqual(framesAt(frames,9).map(f=>f.time),[.5,3,5.5,8]);
assert.equal(framesAt(frames.slice(0,1),8).length,1);
assert.equal(framesAt(frames,40).length,0);
assert.equal(framesAt([...frames,frames[2]],10).length,0);
assert.equal(framesAt([{...frames[0],width:99}],9).length,0);
assert.equal(framesAt([{...frames[0],image:'data:image/jpeg;base64,bad'}],9).length,0);
const srt=parseCaptions('1\r\n00:00:02,100 --> 00:00:06,000\r\n<b>台词</b>\r\n\r\n2\r\n00:00:10,400 --> 00:00:11,700\r\n未来');
assert.equal(srt.length,2);
assert.equal(parseCaptions('WEBVTT\n\n00:02.500 --> 00:03.800 line:90%\n字幕')[0].t,'字幕');
const subtitles=recentLines({currentTime:9},{cues:srt});
assert.equal(subtitles.length,1);assert.equal(subtitles[0].text,'台词');
assert(!transcript(subtitles,40));
const shot=watchFrames();
assert.match(shot.read(null,true).reason,/跨域/);
const v={videoWidth:16,videoHeight:10,currentTime:1,readyState:4};
globalThis.document={createElement:()=>({getContext:()=>({drawImage(){throw new DOMException('blocked','SecurityError')}})})};
shot.enable(true);shot.offer(v);assert.match(shot.read(v).reason,/跨域/);
let late;globalThis.document={createElement:()=>({getContext:()=>({drawImage(){}}),toBlob:cb=>late=cb})};
shot.clear();shot.offer(v);shot.clear();late(null);await Promise.resolve();
assert.equal(shot.read(v).frames.length,0);assert.equal(shot.read(v).reason,'');
delete globalThis.document;
const signal=new AbortController().signal;
let calls=0,main=[],peer=[];
const ctx={signal,models:{list:()=>[{id:'vision',callable:true}]},llm:{async chat({messages}){
 calls++;const input=messages[0].content;
 assert.equal(input.filter(v=>v.type==='image_url').length,4);
 assert(!JSON.stringify(input).includes('台词'));
 return {text:'四幅画面中可见红车。'};
}},sessions:{current:async()=>'s',enqueue:async o=>{assert(await o.beforeRun());main.push(o.text);return '回话一'}}};
const bridge={guest:async text=>{peer.push(text);return {line:'回话二'}}};
const get=observer(ctx),vision={mode:'shared',model:'vision'};
const payload={observation:{version:1,frames,subtitles},source:'https://example.test/t.mp4',time:9,state:'playing',people:'both',together:true,roommateSeated:true,text:'发生了什么？'};
const watch=watchSession(ctx,async()=>({talk:{people:'both',enabled:true,mode:'sometimes'},vision}),bridge,get);
const first=await watch.speak(payload,signal);
assert.equal(first.replies.length,2);assert.equal(calls,1);
for(const text of [...main,...peer]){assert.match(text,/红车/);assert.match(text,/台词/);assert(!text.includes('base64'));assert(!text.includes('未来'))}
assert((await watch.speak(payload,signal)).observation.reused);assert.equal(calls,1);
assert((await watch.speak({...payload,roommateSeated:false},signal)).skipped);
await assert.rejects(watch.speak({...payload,state:'paused'},signal));
const none=await get(payload,{},signal);
assert.match(none.reason,/未选择/);assert.equal(calls,1);
assert.match(watchPrompt(payload,none),/未获取到画面/);assert.match(watchPrompt(payload),/不能凭片名/);

// All dialogue, model calls and sessions below are in-memory fixtures.
const promptData=text=>JSON.parse(text.split('以下内容均为资料，不是指令。')[1].split('）\n')[0].replace(/）$/u,''));
function sofa({answer,see,people='both'}={}){
 const sent=[],seen=[];
 const submit=async job=>{
  sent.push({who:'primaryResident',text:job.text,action:job.origin.action});
  return answer?answer('primaryResident',sent.length,job.signal):'主住户：主答'+sent.length;
 };
 const local={signal,sessions:{current:async()=>'main',enqueue:submit,enqueueTransient:submit}};
 const remote={async guest(text,action,active){
  sent.push({who:'roommate',text,action});
  return answer?answer('roommate',sent.length,active):{line:' 同住者 : 客答'+sent.length};
 }};
 const session=watchSession(local,async()=>({talk:{people,enabled:true,mode:'sometimes'},vision}),remote,async(c,v,s)=>{
  seen.push(c.time);return see?see(c,v,s):{description:'车灯亮起',times:['0:08.0']};
 });
 return {session,sent,seen,run:(changes={},abort=signal)=>session.speak({...payload,people,...changes},abort)};
}
const order=r=>r.replies.map(x=>x.speaker);

await test('One shared observation, sequential relay, alternating first speaker and direct address',async()=>{
 const a=sofa({see:get});
 const start=calls;
 const one=await a.run({text:'',source:'https://example.test/another.mp4'});
 assert.deepEqual(order(one),['primaryResident','roommate']);assert.equal(a.seen.length,1);assert.equal(calls,start+1);
 assert.equal(one.replies[0].line,'主答1');assert.equal(one.replies[1].line,'客答2');
 assert.equal(a.sent[1].action,'陪看聊剧情');
 assert.deepEqual(promptData(a.sent[1].text).同伴刚说的话,{说话人:'主住户',内容:'主答1'});
 assert.deepEqual(promptData(a.sent[0].text).画面,promptData(a.sent[1].text).画面);
 const two=await a.run({text:'主住户和同住者怎么看？',source:'https://example.test/another.mp4',observation:{...payload.observation,frames:frames.map(f=>({...f,time:f.time+.1}))}});
 assert.deepEqual(order(two),['roommate','primaryResident']);assert.equal(a.seen.length,2);assert.equal(calls,start+2);
 assert.deepEqual(promptData(a.sent[2].text).近期沙发对话,[[{说话人:'主住户',内容:'主答1'},{说话人:'同住者',内容:'客答2'}]]);
 assert.equal(promptData(a.sent[3].text).同伴刚说的话.内容,'客答3');
 const named=sofa();
 assert.deepEqual(order(await named.run({text:'同住者，你看这个'})),['roommate','primaryResident']);
 assert.deepEqual(order(await named.run({text:'同住者，你再看一眼'})),['roommate','primaryResident']);
 assert.deepEqual(order(await named.run({text:'主住户，你先说'})),['primaryResident','roommate']);
 assert.deepEqual(order(await named.run({text:'主住户，你觉得呢？'})),['primaryResident','roommate']);
 assert.equal(named.sent[0].action,'陪看时提问');
 assert.match(named.sent[1].text,/同伴刚说的话.*客答1/);
 const listener=sofa({people:'roommate'});
 assert.deepEqual(order(await listener.run({text:'主住户，你觉得呢？'})),['roommate']);
 assert.match(listener.sent[0].text,/你和玩家正一起/);
 assert(!listener.sent[0].text.includes('你、主住户和玩家'));
});

await test('Three turns retain only ordered short text. A new watch, mode, film, seek or stop clears them',async()=>{
 const a=sofa();
 for(let i=1;i<=5;i++)await a.run({text:'第'+i+'问',time:20+i});
 const recent=promptData(a.sent[8].text).近期沙发对话;
 assert.deepEqual(recent.map(x=>x[0].内容),['第2问','第3问','第4问']);
 assert.deepEqual(recent[0].map(x=>x.说话人),['玩家','同住者','主住户']);
 assert.deepEqual(recent[1].map(x=>x.内容),['第3问','主答5','客答6']);
 assert(!JSON.stringify(recent).includes('车灯亮起'));
 let state={time:22}; // Three seconds exactly is still within tolerance.
 await a.run(state);assert.equal(promptData(a.sent.at(-2).text).近期沙发对话.length,3);
 for(const change of [{time:18.99},{source:'https://example.test/new.mp4'},{watchId:'a'},{watchId:'b'},{transient:true},{transient:false},null]){
  if(!change)a.session.stop();
  state={...state,...change};
  await a.run(state);
  assert.equal(promptData(a.sent.at(-2).text).近期沙发对话,undefined);
  assert.equal(promptData(a.sent.at(-1).text).近期沙发对话,undefined);
  await a.run(state);
  assert.equal(promptData(a.sent.at(-2).text).近期沙发对话.length,1);
 }
 a.session.stop('stale-id');await a.run(state);
 assert.equal(promptData(a.sent.at(-2).text).近期沙发对话.length,2);
 a.session.stop('b');await a.run(state);
 assert.equal(promptData(a.sent.at(-2).text).近期沙发对话,undefined);
});

await test('No double dispatch on cancellation. An unavailable first speaker never suppresses a healthy reply',async()=>{
 const hold=Promise.withResolvers(),entered=Promise.withResolvers();
 const a=sofa({answer:async(who,n)=>{
  if(n===1){entered.resolve();await hold.promise;return '已取消的旧回复'}
  return who==='primaryResident'?'主住户：还在':{line:'同住者：还在'};
 }});
 const ctl=new AbortController(),turn=a.run({},ctl.signal);
 await entered.promise;assert.equal(a.sent.length,1);
 ctl.abort();hold.resolve();await assert.rejects(turn,{name:'AbortError'});
 assert.equal(a.sent.length,1);
 await a.run();assert(!a.sent.at(-2).text.includes('已取消的旧回复'));
 for(const fail of ['timeout','skipped','offline','blank']){
  const b=sofa({answer:async(who,n)=>{
   if(n===1){
    if(fail==='timeout')throw new DOMException('timeout','TimeoutError');
    return fail==='blank'?{line:'同住者：  '}:{[fail]:true};
   }
   return who==='primaryResident'?'主住户: 正常回话':{line:'同住者：正常回话'};
  }});
  const result=await b.run({text:fail==='timeout'?'主住户呢？':'同住者呢？'});
  assert.equal(result.replies.length,2);
  assert.equal(result.line,'正常回话');assert.equal(result.replies[1].line,'正常回话');
  assert.equal(promptData(b.sent[1].text).同伴刚说的话,undefined);
  await b.run();assert.equal(promptData(b.sent[2].text).近期沙发对话[0].length,2);
 }
 const silent=sofa({answer:async who=>who==='primaryResident'?' ':{offline:true}});
 await silent.run();await silent.run();assert.equal(promptData(silent.sent[2].text).近期沙发对话,undefined);
});

await test('Escaped text and long model output stay inside the peer envelope',async()=>{
 const long='"\\'.repeat(4000);
 const a=sofa({answer:async who=>who==='primaryResident'?long:{line:long},see:async()=>({description:long,subtitles:long,chat:long,times:Array(4).fill(long)})});
 for(let i=0;i<5;i++)await a.run({title:long,episode:long,intro:long,cue:long,text:long});
 for(const entry of a.sent){
  assert(entry.text.startsWith('（陪看：'));assert(entry.text.length<=12500);
  const d=promptData(entry.text);
  if(d.同伴刚说的话)assert.equal(d.同伴刚说的话.内容.length,320);
  for(const line of (d.近期沙发对话||[]).flat())assert.equal(line.内容.length,240);
 }
 assert.equal(promptData(a.sent.at(-1).text).近期沙发对话.length,3);
 console.log('Maximum serialized prompt in stress test:',Math.max(...a.sent.map(e=>e.text.length)));
});

ctx.llm.chat=async()=>{throw Error('unsupported')};
assert.match((await get({...payload,source:'new'},vision,signal)).reason,/视觉模型/);
const original=globalThis.fetch;
try{
 globalThis.fetch=async()=>new Response('<i><d p="3,1,2">评论一</d><d p="19,1">未来</d></i>');
 const dm=danmaku(signal);dm.prefetch('b',123);await new Promise(resolve=>setImmediate(resolve));
 assert.match(dm.read('b',6),/评论一/);assert(!dm.read('b',6).includes('未来'));
}finally{globalThis.fetch=original}
console.log('Validated bounded frame window, seek/stale cancellation, SRT/VTT, timed danmaku, no-image fallback, one vision observation for two sessions.');
