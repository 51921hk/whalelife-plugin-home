/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomUUID} from 'node:crypto';
import {drive,editAgenda,openDay} from '../life/agenda.mjs';
import {expiredAdvice} from '../web/agenda-panel.mjs';
import {blank,optionsFor} from '../web/routine-config.mjs';

function setup(role='primary'){
 const doc=blank(),id='c-'+randomUUID();
 const custom={id,title:'绘本阅读',note:'短篇',kind:'sofa',periods:['dawn'],scope:'all',weight:1,min:300,max:300,enabled:true};
 doc.custom.push(custom);
 const now=new Date(2026,11,28,8,30),rng=()=>.8,cfg=()=>optionsFor(doc,role);
 const plan=openDay(null,now,rng,role,cfg());plan.events=[];
 const submit=fields=>editAgenda(plan,{date:plan.date,editVersion:plan.editVersion,...fields},now,rng,role,cfg());
 const payload={title:custom.title,customId:id,kind:custom.kind};
 submit({...payload,op:'add',at:'08:36'});
 const row=plan.events[0];
 const change=(at,overrides)=>submit({...payload,op:'edit',id:row.id,at,...overrides});
 const step=()=>drive(plan,{available:['tidy','sofa','desk'],phase:'afternoon',realClock:true},{sleep:'awake',mood:68,energy:73},now,rng,role,cfg());
 const advice=(at,clock='10:01')=>expiredAdvice({doc,clock},id,at);
 return {now,step,plan,change,advice,row,doc,custom,submit};
}
function expired(role){
 const fixture=setup(role);
 fixture.now.setHours(10,1);
 fixture.step();
 assert.equal(fixture.row.state,'expired');
 return fixture;
}
test('Expired custom events with unavailable templates allow replacement or cancellation',()=>{
 for(const reason of ['disabled','removed','other']){
  const {change,advice,row,doc,custom,plan,submit}=expired();
  if(reason==='disabled')custom.enabled=false;
  if(reason==='removed')doc.custom=[];
  if(reason==='other')custom.scope='companion';
  assert.match(advice('10:30'),/原活动已失效/);
  const before=structuredClone(plan);
  assert.throws(()=>change('10:30'),/更换活动/);
  assert.deepEqual(plan,before);
  if(reason==='disabled'){
   submit({op:'cancel',id:row.id});
   assert.equal(row.state,'cancelled');
  }else{
   change('10:30',{customId:undefined,kind:'desk'});
   assert.equal(row.kind,'desk');assert.equal(row.state,'pending');assert.equal(row.customId,undefined);
  }
 }
});
for(const role of ['primary','companion']){
 test(role+' cannot revive an expired event into a spent slot and may reuse an extended template',()=>{
  const {change,advice,row,custom,plan,step}=expired(role);
  const before=structuredClone(plan);
  assert.match(advice('08:35'),/今天已无可用时段/);
  assert.throws(()=>change('08:35'),/今天已无可用时段/);
  assert.deepEqual(plan,before);
  custom.periods=['dawn','afternoon'];
  assert.match(advice('08:35'),/10:01/);
  assert.throws(()=>change('08:35'),/10:01/);
  assert.deepEqual(plan,before);
  assert.equal(advice('10:30'),'');
  change('10:30');step();
  assert.equal(row.at,'10:30');assert.equal(row.state,'pending');assert.equal(row.customId,custom.id);
 });
}
test('Expired night activity can move to tonight, not to the earlier hours of the same day',()=>{
 const {change,advice,custom,row}=expired();
 custom.periods=['night'];
 assert.match(advice('02:00'),/20:00/);
 assert.throws(()=>change('02:00'),/20:00/);
 assert.equal(advice('20:00'),'');
 change('20:00');
 assert.equal(row.state,'pending');
});
test('Editing an ordinary pending row during the same allowed period still accepts an earlier time',()=>{
 const {change,row}=setup();
 change('08:20');
 assert.equal(row.at,'08:20');assert.equal(row.state,'pending');
});
