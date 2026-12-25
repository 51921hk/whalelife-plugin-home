/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

test('Life service contracts, location ownership, local midnight and bedtime queue',async t=>{
 const manifest=fs.readFileSync(new URL('../plugin.yaml',import.meta.url),'utf8');
 assert.match(manifest,/^depends: \[tools, web, memory, sessions, models, llm, personas\]\r?$/m);
 assert.match(manifest,/^optionalDepends: \[qq, qqgroup\]\r?$/m);
 // The service writes state at import time. Load a private copy, never the installed data tree.
 const parent=fs.realpathSync(os.tmpdir());
 const root=fs.mkdtempSync(path.join(parent,'home-life-test-'));
 t.after(()=>{
  const own=fs.realpathSync(root);
  assert.equal(path.dirname(own),parent);assert(path.basename(own).startsWith('home-life-test-'));
  fs.rmSync(own,{recursive:true,force:true});
 });
 for(const file of ['life/index.ts','life/agenda.mjs','life/agenda-service.mjs','life/body-clock.mjs','life/rhythm.mjs','web/routine-config.mjs','life/home-social.mjs','web/routine-items.mjs','web/home-weather.mjs']){
  fs.mkdirSync(path.dirname(path.join(root,file)),{recursive:true});
  fs.copyFileSync(new URL('../'+file,import.meta.url),path.join(root,file));
 }
 const modulePath=path.join(root,'life/index.ts');
 const source=fs.readFileSync(modulePath,'utf8');
 const address=source.match(/if \(!\/([^\[\n]+)\[，,：:/u)?.[1]||'测试者';
 const state=()=>JSON.parse(fs.readFileSync(path.join(root,'data/life/state.json'),'utf8'));
 const realDate=Date,oldTZ=process.env.TZ;
 process.env.TZ='America/Mexico_City';
 let time;
 function clock(day,hour,minute=0){time=+new realDate(2026,0,day,hour,minute)}
 clock(3,17,55);
 globalThis.Date=class extends realDate{
  constructor(...args){super(...(args.length?args:[time]))}
  static now(){return time}
 };
 t.after(()=>{globalThis.Date=realDate;if(oldTZ===undefined)delete process.env.TZ;else process.env.TZ=oldTZ});
 let tick;
 t.mock.method(globalThis,'setInterval',(fn,ms)=>{assert.equal(ms,60000);tick=fn});
 const {startLife}=await import(pathToFileURL(modulePath).href);
 const flush=()=>new Promise(resolve=>setImmediate(resolve));
 const ctl=new AbortController(),calls={},hooks={},messages=[],jobs=[],bindings=[];
 const effect=fn=>{const stop=fn();if(stop)t.after(stop)};
 let enabled=false,current='original';
 const sessions={
  current:async()=>current,
  async enqueueTransient(job){assert.equal(this,sessions);jobs.push({job,temporary:true})},
  async enqueue(job){assert.equal(this,sessions);jobs.push({job,temporary:false})}
 };
 startLife({
  signal:ctl.signal,sessions,effect,web:{api(){},page(){}},
  tools:{register:def=>{calls[def.name]=def}},on:(key,fn)=>{hooks[key]=fn},
  config:{read:async f=>f==='life-forward.json'?{enabled:true,userId:'1'.repeat(6),address}:f==='life-bedtime.json'?{enabled}:{}},
  optional(name,fn){
   bindings.push(name);
   if(name==='qq')fn({effect,service:{sendText:async m=>messages.push(m.text)}});
  }
 });
 assert.deepEqual(bindings.sort(),['qq','qqgroup']);
 for(const room of ['客厅','主卧','厨房','餐厅','客房','玄关','卫生间','家政间','卧室','盥洗室']){
  assert(calls.life_move.schema.properties.room.enum.includes(room));
  assert.equal((await calls.life_move.run({room})).location,room==='卧室'?'主卧':room);
 }
 assert.equal((await calls.life_move.run({room:'窗边'})).ok,false);
 const before=state();
 for(const name of ['life_status','life_plan','life_move','web_read','qqgroup_read']){
  hooks['tool/called']({name,result:{text:'客厅厨房'}});
 }
 let touched=false;
 hooks['tool/called']({name:'web_read',get result(){touched=true;return '主卧'}});
 assert(!touched);assert.deepEqual(state(),before);
 hooks['tool/called']({name:'gal_read',result:{text:'家政间'}});
 assert.equal(state().location,'家政间');assert.equal(state().events.at(-1).text,'走到家政间');
 assert(state().lastGalAt);assert(state().energy<before.energy);

 const reply=async n=>{
  hooks['channel/reply']({origin:{plugin:'home',platform:'生活'},text:address+'，消息'+n});
  await flush();
 };
 for(const n of [1,1,2,3,4,5,6])await reply(n);
 assert.equal(messages.length,5);
 clock(3,18,1);assert.equal(new Date().getUTCHours(),0);
 await reply(6);assert.equal(messages.length,5,'UTC midnight must not reset quota');

 async function check(day,hour,minute=0){clock(day,hour,minute);tick();await flush()}
 await check(3,23);assert.equal(jobs.length,0);
 enabled=true;current='';await check(3,23,10);assert.equal(jobs.length,0);
 current='original';await check(3,23,20);assert.equal(jobs.length,1);
 const {job,temporary}=jobs[0];assert(temporary);assert.equal(job.permission,'off');
 assert.equal(job.signal,ctl.signal);assert(await job.beforeRun());
 current='other';assert(!await job.beforeRun());current='original';
 await check(4,0,1);assert.equal(jobs.length,1,'one reminder per night');
 await reply(1);await reply(1);assert.equal(messages.length,6,'local midnight resets both quota and deduplication');
 delete sessions.enqueueTransient;
 await check(4,2);assert.equal(jobs.length,1);
 await check(4,23);assert.equal(jobs.length,2);
 assert(!jobs[1].temporary);assert.equal(jobs[1].job.permission,'off');
 ctl.abort();assert(!await jobs[1].job.beforeRun());assert(!await job.beforeRun());
});
