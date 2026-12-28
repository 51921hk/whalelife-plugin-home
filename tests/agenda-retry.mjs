/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {openDay,editAgenda,publicAgenda} from '../life/agenda.mjs';
import {reconcile} from '../life/rhythm.mjs';
import {blank,optionsFor} from '../web/routine-config.mjs';
import {newAgendaAdd} from '../web/routine-panel.mjs';

const now=new Date(2026,11,28,8,30);
function setup(role){
 const cfg=optionsFor(blank(),role);
 const activity={id:'c-'+randomUUID(),title:'阅读',note:'绘本',kind:'sofa',periods:['dawn'],enabled:true,weight:1,min:300,max:300};
 cfg.custom=[activity];
 const day=openDay(null,now,()=>.42,role,cfg);
 day.events=[];
 const draft={op:'add',date:day.date,editVersion:day.editVersion,customId:activity.id,title:activity.title,kind:activity.kind,at:'08:36'};
 const send=cmd=>editAgenda(day,{date:day.date,editVersion:day.editVersion,...cmd},now,()=>.42,role,cfg);
 function change(fields){
  const before=structuredClone(cfg);
  Object.assign(activity,fields);
  reconcile(day,before,cfg,now);
 }
 return {day,draft,send,change,cfg};
}

for(const role of ['primary','companion']){
 test(role+' keeps custom day titles and still tracks the template for time-only edits',()=>{
  const {day,draft,send,change}=setup(role);
  send(draft);
  const [one]=day.events;
  send({...draft,op:'edit',id:one.id,title:'今天的书',editVersion:day.editVersion});
  send({...draft,at:'08:37',editVersion:day.editVersion});
  const two=day.events[1];
  send({...draft,op:'edit',id:two.id,at:'08:38',editVersion:day.editVersion});
  change({note:'小说'});
  assert.deepEqual([one.title,one.thought,two.title,two.thought],['今天的书','小说','阅读','小说']);
  change({title:'今天的书'});
  change({title:'画画',kind:'desk',note:'画水彩'});
  assert.deepEqual([one.title,one.kind,one.thought,two.title,two.at],['今天的书','desk','画水彩','画画','08:38']);
  send({...draft,op:'edit',id:one.id,title:'画画',editVersion:day.editVersion});
  change({title:'素描'});
  assert.equal(one.title,'素描');
 });

 test(role+' retries can fetch a newer version or send the original request after reopening the store',()=>{
  const {day,draft,send,cfg}=setup(role),attempt=newAgendaAdd();
  const first=attempt(draft,role);
  assert.equal(send(first),true);
  const json=JSON.stringify(day),saved=JSON.parse(json);
  const retry=attempt({...draft,editVersion:saved.editVersion},role);
  for(const cmd of [first,retry]){
   assert.equal(editAgenda(saved,cmd,now,Math.random,role,cfg),false);
   assert.equal(JSON.stringify(saved),json);
  }
  assert.equal(JSON.stringify(publicAgenda(saved)).includes(first.requestId),false);
  const intentional=newAgendaAdd()(retry,role);
  assert.notEqual(intentional.requestId,first.requestId);
  assert.equal(send(intentional),true);
  assert.equal(day.events.length,2);
  assert.notEqual(day.events[0].id,day.events[1].id);
 });
}

test('Migrated day titles survive a template change and a new day does not inherit receipts',()=>{
 const {day,draft,send,change,cfg}=setup('primary');
 const command=newAgendaAdd()(draft);
 send(command);
 const [one]=day.events;
 delete one.ownTitle;
 one.title='旧存档的名称';
 change({note:'小说',periods:['afternoon']});
 assert.deepEqual([one.title,one.thought,one.at],['旧存档的名称','小说','10:00']);
 const tomorrow=openDay(day,new Date(2026,11,29,8),()=>.42,'primary',cfg);
 assert.equal(JSON.stringify(tomorrow).includes(command.requestId),false);
 assert.throws(()=>editAgenda(tomorrow,command),{status:409});
});

test('Only an identical, successful add may bypass version checks',()=>{
 const {day,draft,send}=setup('primary'),attempt=newAgendaAdd();
 const first=attempt(draft);
 const changed=attempt({...draft,at:'08:37'});
 assert.notEqual(changed.requestId,first.requestId);
 assert.notEqual(attempt(draft,'companion').requestId,first.requestId);
 assert.throws(()=>attempt({...draft,date:'2026-12-29'}),/日期/);
 assert.throws(()=>send({...first,requestId:'invalid'}),{status:400});
 assert.throws(()=>send({...first,editVersion:0}),{status:409});
 assert.equal(day.addReceipts,undefined);
 send(first);
 assert.throws(()=>send(changed),{status:409});
 assert.throws(()=>send({...first,title:'不同内容',editVersion:day.editVersion}),{status:409});
 assert.equal(send({...changed,editVersion:day.editVersion}),true);
 assert.equal(day.events.length,2);
});

test('A repeated ordinary add cannot replace a later edit or restore a withdrawn row',()=>{
 const {day,send}=setup('primary');
 const command=newAgendaAdd()({op:'add',date:day.date,editVersion:day.editVersion,title:'写字',kind:'desk',at:'09:00'});
 send(command);
 const [{id}]=day.events;
 send({op:'edit',id,title:'写手账',kind:'desk',at:'09:20'});
 assert.equal(send(command),false);
 assert.equal(day.events[0].title,'写手账');
 send({op:'cancel',id});
 send({op:'regenerate'});
 assert.equal(send({...command,editVersion:day.editVersion}),false);
 assert.ok(!day.events.some(e=>e.id===id||e.title===command.title));
});
