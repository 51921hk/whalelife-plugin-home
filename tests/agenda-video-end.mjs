/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,unlinkSync,rmdirSync,realpathSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {agendaService} from '../life/agenda-service.mjs';
import {store} from '../life/rhythm.mjs';
import {drive,openDay,editAgenda} from '../life/agenda.mjs';

const A='BV1111111111',B='BV2222222222',awake={energy:75,mood:60,sleep:'awake'};
const context=(state,video,power=true)=>({available:['tv','sofa','tidy'],phase:'afternoon',realClock:true,tv:{state,video,power}});
const ended=(id,power)=>context('ended',id,power);
function scenario(t,role,requested=A){
 const parent=realpathSync(tmpdir()),dir=mkdtempSync(path.join(parent,'agenda-watch-'));
 const file=path.join(dir,'agenda-v1.json');
 t.after(()=>{assert.equal(path.dirname(realpathSync(dir)),parent);unlinkSync(file);rmdirSync(dir)});
 const p=openDay(null,new Date(),Math.random,role);
 p.events=[];
 editAgenda(p,{date:p.date,revision:p.revision,op:'add',kind:'tv',title:'指定节目',video:requested,at:'12:00'});
 writeFileSync(file,JSON.stringify(p));
 const plan=agendaService(dir,role,store(dir),role);plan.manage();
 const a=plan.advance(context('playing',A),awake).active;
 assert.equal(a.event,p.events[0].id);
 const sit=()=>plan.arrived(a.token);
 const saved=()=>JSON.parse(readFileSync(file,'utf8')).events[0].state;
 return {plan,a,sit,saved};
}
for(const role of ['primary','companion']){
 test(role+' • a late end for another or unknown video never completes a requested BV, even after the deadline',t=>{
  t.mock.timers.enable({apis:['Date'],now:+new Date(2026,11,28,12)});
  for(const signal of [ended(B),ended(''),ended(undefined),ended(A,false),context('paused',A)]){
   const {plan,a,sit,saved}=scenario(t,role);sit();
   t.mock.timers.tick(plan.current().active.duration*1000+1);
   plan.advance({...signal,arrival:{token:a.token}},awake);
   assert.equal(saved(),'pending');
   const resumed=plan.advance(context('playing',A),awake).active;
   assert.equal(resumed.event,a.event);assert.notEqual(resumed.token,a.token);
   plan.arrived(resumed.token);plan.advance(ended(A),awake);
   assert.equal(saved(),'done');
  }
 });
 test(role+' • only an observed arrival and matching end settle the requested appointment',t=>{
  t.mock.timers.enable({apis:['Date'],now:+new Date(2026,11,28,12)});
  const {plan,a,sit,saved}=scenario(t,role);
  plan.advance(ended(A),awake);assert.equal(saved(),'pending');
  const next=plan.advance(context('playing',A),awake).active;
  sit();assert(!plan.current().active.beganAt);
  plan.arrived(next.token);
  plan.advance({...context('playing',A),completed:a.token},awake);assert.equal(saved(),'doing');
  plan.advance(ended(A),awake);assert.equal(saved(),'done');
  const version=plan.current().editVersion;
  plan.advance(ended(A),awake);assert.equal(plan.current().editVersion,version);
 });
}
test('Free choice TV appointments can finish without a BV identifier',t=>{
 t.mock.timers.enable({apis:['Date'],now:+new Date(2026,11,28,12)});
 const {plan,sit,saved}=scenario(t,'primary','');
 sit();plan.advance(ended(''),awake);assert.equal(saved(),'done');
});
test('Direct scheduler calls use the saved appointment even if an older activity snapshot lacks the video field',t=>{
 t.mock.timers.enable({apis:['Date'],now:+new Date(2026,11,28,12)});
 const {plan,a,sit}=scenario(t,'primary');sit();
 for(const [source,expected] of [[A,'done'],[B,'pending'],['','pending']]){
  const p=structuredClone(plan.current());delete p.active.video;
  drive(p,{...ended(source),completed:a.token},awake);
  assert.equal(p.events[0].state,expected);
 }
});
