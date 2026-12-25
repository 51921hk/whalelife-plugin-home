/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,realpathSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {store} from '../life/rhythm.mjs';
import {agendaService} from '../life/agenda-service.mjs';
import {openDay,editAgenda,drive,residentRoles,chooseFree} from '../life/agenda.mjs';
import {blank,catalog,defaults,reset,seconds,optionsFor,validate} from '../web/routine-config.mjs';
import {companionClock,metabolism} from '../life/body-clock.mjs';
import {describe,television} from '../web/home-state.mjs';
import {activityTarget} from '../web/resident-activity.mjs';
import {activityPresence,windowTarget} from '../web/resident-agenda.mjs';
import {defaultWindows} from '../web/house.mjs';
import {strollPath} from '../web/resident-stroll.mjs';
const noon=()=>new Date(2026,4,20,13,6);
const awake={energy:75,mood:66,sleep:'awake'};
const custom=()=>({id:'c-'+randomUUID(),kind:'sofa',title:'沙发看漫画',note:'阅读旅行漫画',periods:['afternoon'],scope:'primary',enabled:true,weight:2,min:480,max:900});
const context={phase:'afternoon',realClock:true,available:Object.keys(catalog),tv:{state:'playing',power:true}};
function fixture(t,kind,guest=false){
 t.mock.timers.enable({apis:['Date'],now:noon()});
 const parent=realpathSync(tmpdir()),dir=mkdtempSync(path.join(parent,'home-rhythm-'));
 t.after(()=>{assert.equal(path.dirname(realpathSync(dir)),parent);assert(path.basename(dir).startsWith('home-rhythm-'));rmSync(dir,{recursive:true,force:true})});
 const role=residentRoles[+guest],doc=store(dir),key=guest?'companion':'primary',plan=agendaService(dir,role,doc,key);
 const p=openDay(null,new Date(),Math.random,role);p.events=[];
 if(kind)editAgenda(p,{op:'add',kind,title:'日常测试',at:'12:58',date:p.date,revision:p.revision});
 writeFileSync(path.join(dir,'agenda-v1.json'),JSON.stringify(p));
 return {dir,plan,doc,key,role};
}
test('Time and weight bounds, inherited settings, per-person and global reset',()=>{
 const input=blank();
 assert.equal(Object.keys(catalog).length,22);
 for(const [kind,row] of Object.entries(catalog)){
  assert.equal(seconds({kind,token:'00000000'}),row.min);
  assert.equal(seconds({kind,token:'ffffffff'}),row.max);
 }
 input.all.tempo='slow';input.companion=defaults();input.companion.tempo='quick';
 assert.equal(seconds({kind:'meal'},optionsFor(input,'primary')),270);
 assert.equal(seconds({kind:'meal'},optionsFor(input,'companion')),126);
 input.custom=[{...custom(),scope:'all'}];
 const one=reset(input,'primary');assert.equal(one.custom[0].scope,'companion');assert.equal(one.primary.tempo,'normal');
 assert.deepEqual(reset(one,'all'),blank());
 for(const fn of [d=>d.all.high=7,d=>d.all.items.tv.min=5000,d=>d.all.items.nap.weight=-1,d=>d.custom[0].kind='unknown',d=>d.custom[0].periods=[],d=>d.all.items.tidy.enabled=d.all.items.stroll.enabled=false]){
  const d=structuredClone(input);fn(d);assert.throws(()=>validate(d));
 }
});
for(const role of residentRoles){
 test(role+' • counted main plans and pool exclusions, including small pools',()=>{
  const cfg=optionsFor(blank(),'primary');
  for(const k of Object.keys(cfg.items))cfg.items[k].enabled=k==='stroll';
  for(let n=1;n<=6;n++){
   cfg.low=cfg.high=n;
   const p=openDay(null,noon(),Math.random,role,cfg);assert.equal(p.events.length,n);
   assert.ok(p.events.every(e=>e.kind==='stroll'));
   assert.equal(chooseFree(p,context,awake,Math.random,role,cfg),'stroll');
  }
 });
 test(role+' • custom controls, allowed phases, day history and physical evidence',()=>{
  const d=blank(),act=custom();d.custom.push(act);
  assert.equal(optionsFor(d,'companion').custom.length,0);
  const cfg=optionsFor(d,'primary');
  const p=openDay(null,noon(),Math.random,role,cfg);p.events=[];
  const cmd={op:'add',at:'09:01',customId:act.id,title:act.title,date:p.date,revision:p.revision};
  assert.throws(()=>editAgenda(p,cmd,noon(),Math.random,role,cfg));
  editAgenda(p,{...cmd,at:'12:05'},noon(),Math.random,role,cfg);
  drive(p,context,awake,noon(),Math.random,role,cfg);
  const a=p.active;assert.equal(a.customId,act.id);
  const sofa={kind:'sofa',x:2,z:8,motion:'sit',transfer:1,activityToken:a.token,support:{name:'布沙发'}};
  const read=o=>describe('primary',o,'scene',{},television(),'',null,Date.now(),a);
  assert.equal(read(sofa).action,act.title);assert.equal(read(sofa).room,'客厅');
  assert.notEqual(read({...sofa,transfer:.4}).action,act.title);
  assert.notEqual(read({...sofa,activityToken:'manual'}).action,act.title);
  assert.equal(chooseFree(p,context,awake,()=>.999999,role,cfg),act.id);
  assert.notEqual(chooseFree(p,{...context,phase:'dawn'},awake,()=>.999999,role,cfg),act.id);
  const pr=activityPresence({...a,title:'庭院散步后看漫画'},{});assert.equal(activityTarget(pr,[]).kind,'sofa');
 });
}
for(const kind of ['phoneRead','phoneBili','desk','tv','meal','shoes']){
 test(kind+' • guest handoff preserves deadlines, completed flags cannot skip, TV follows the actual player',t=>{
  const {plan,dir,role,key}=fixture(t,kind,true);
  let a=plan.advance(context,awake).active;
  const tok=a.token;assert.equal(a.kind,kind);assert(!a.beganAt);
  t.mock.timers.tick(70000);
  a=plan.advance({...context,arrival:{token:tok}},awake).active;
  assert.equal(a.beganAt,Date.now());
  const [start,end]=[a.beganAt,a.endsAt];
  if(kind!=='shoes')t.mock.timers.tick(70000);
  const again=agendaService(dir,role,store(dir),key);
  const b=again.advance({...context,completed:tok,arrival:{token:tok}},awake).active;
  assert.equal(b.token,tok);assert.equal(b.beganAt,start);assert.equal(b.endsAt,end);
  t.mock.timers.tick(end-Date.now()-1);assert.equal(again.advance(context,awake).active.token,tok);
  t.mock.timers.tick(2);
  if(kind==='tv')assert.equal(again.advance(context,awake).active.token,tok);
  assert.notEqual(again.advance(kind==='tv'?{...context,tv:{state:'ended',power:true}}:context,awake).active.token,tok);
  console.log(JSON.stringify({kind,seconds:(end-start)/1000,begin:start,end,observedAfter:Date.now(),reload:true}));
 });
}
test('Nap survives idle pulses and 14:00, does not immediately retrigger, energy follows the body clock',t=>{
 const {plan,doc}=fixture(t,null,true),p=structuredClone(doc.doc());
 p.all.items.nap.min=p.all.items.nap.max=1200;doc.save(p);
 const s={...awake,energy:20,updatedAt:new Date().toISOString()};
 const ctx={phase:'afternoon',realClock:true,available:['nap','tidy']};
 const a=plan.advance(ctx,s).active;assert.equal(a.kind,'nap');plan.arrived(a.token);
 for(let n=1;n<=20;n++){
  t.mock.timers.tick(60000);metabolism(s,plan.current().active);
  const current=plan.advance(ctx,s).active;
  if(n<20)assert.equal(current.token,a.token);else assert.notEqual(current.kind,'nap');
 }
 assert(Math.abs(s.energy-31)<.001);assert.equal(s.sleep,'awake');
 assert.equal(plan.current().napped,true);
 t.mock.timers.tick(1800000);
 assert.notEqual(plan.advance(ctx,s).active.kind,'nap');
});
test('Midday hold crosses hour boundary and a player or a new event can still interrupt a long action',t=>{
 const {plan,dir}=fixture(t,null,true);
 const vital=companionClock(dir,plan),first=vital();
 t.mock.timers.tick(60000);const next=vital();
 assert(Math.abs(first.energy-next.energy-.055)<.0001);assert(next.mood<first.mood);
 t.mock.timers.tick(45*60000);
 const a=plan.advance(context,{...awake,energy:18}).active;assert.equal(a.kind,'nap');plan.arrived(a.token);
 t.mock.timers.tick(10*60000);
 assert.equal(plan.advance(context,awake).active.token,a.token);
 const cur=plan.current();editAgenda(cur,{op:'add',at:'14:01',kind:'meal',title:'餐桌',date:cur.date,revision:cur.revision});
 assert.equal(plan.advance(context,awake).active.kind,'meal');
});
test('A live edit uses the same start and reapplies duration, revision conflicts and factory reset are safe',t=>{
 const {plan,doc,dir}=fixture(t,'desk');
 const token=plan.advance(context,awake).active.token;plan.arrived(token);
 const start=Date.now(),input=blank();input.all.items.desk.min=input.all.items.desk.max=660;
 t.mock.timers.tick(72000);doc.save(input);
 const a=plan.current().active;assert.equal(a.beganAt,start);assert.equal(a.endsAt,start+660000);assert.equal(a.token,token);
 assert.throws(()=>doc.save(input),{status:409});assert.deepEqual(store(dir).doc(),doc.doc());
 doc.save(reset(doc.doc(),'all'));assert.deepEqual({...store(dir).doc(),revision:0},blank());
});
test('Two to four reachable stops, independent window targets, allowed phone activities and physical sleep priority',()=>{
 for(let i=0;i<3;i++){
  let stops=0;const nav={route:(at,end)=>{stops++;return [at,end]}};
  assert(strollPath({x:1,z:7},nav,'000'+i));assert.equal(stops,2+i);
 }
 const a=windowTarget({},defaultWindows()),b=windowTarget({},defaultWindows(),true);
 assert.equal(a.room,'living');assert.equal(b.room,'guest');
 const cfg=optionsFor(blank(),'companion');cfg.items.tidy.enabled=false;
 for(const k of ['phoneRead','phoneBili','window'])assert.equal(chooseFree({recent:[]},{...context,available:[k]},awake,()=>0,residentRoles[1],cfg),k);
 const p=openDay(null,noon());p.events=[];p.active={kind:'desk',token:'old',phase:'afternoon'};
 drive(p,{...context,available:['sleep','desk']},awake,new Date(2026,4,20,23,1),Math.random,residentRoles[0],cfg);
 assert.equal(p.active.kind,'sleep');
});

test('Custom templates can be picked for the day, edited while pending and withdrawn without erasing history',t=>{
 const {plan,doc,role}=fixture(t,null);
 const d=blank(),a={...custom(),periods:['dawn','afternoon','dusk','night'],weight:10};
 d.custom=[a];d.all.low=d.all.high=1;const cfg=optionsFor(d,'primary');
 const sample=openDay(null,noon(),()=>.99999,role,cfg);
 assert.equal(sample.events[0].customId,a.id);
 doc.save(d);
 const cur=plan.current();
 editAgenda(cur,{op:'add',at:'13:00',customId:a.id,title:a.title,date:cur.date,revision:cur.revision},noon(),Math.random,role,cfg);
 const old=plan.advance(context,awake).active;
 assert.equal(old.customId,a.id);
 const next=structuredClone(doc.doc());next.custom[0].kind='desk';next.custom[0].title='写手账';doc.save(next);
 const b=plan.advance(context,awake).active;
 assert.equal(b.kind,'desk');assert.notEqual(b.token,old.token);assert.equal(b.title,'写手账');
 const off=structuredClone(doc.doc());off.custom[0].enabled=false;doc.save(off);
 assert.equal(plan.current().events[0].state,'cancelled');assert.notEqual(plan.advance(context,awake).active.customId,a.id);
 const remove=structuredClone(doc.doc());remove.custom=[];doc.save(remove);
 assert.equal(plan.current().events[0].state,'cancelled');assert.equal(doc.doc().custom.length,0);
});
test('First priority is a single command. A later appointment wins even if the next pulse was late',t=>{
 const {plan,role,key,doc}=fixture(t,'desk');
 const p=plan.current(),cfg=doc.get(key);
 const command=cmd=>editAgenda(p,{...cmd,date:p.date,revision:p.revision},noon(),Math.random,role,cfg);
 command({op:'first',id:p.events[0].id});
 command({op:'add',kind:'meal',at:'13:07',title:'吃饭'});
 assert.equal(plan.advance(context,awake).active.kind,'desk');
 t.mock.timers.tick(91000);
 const result=plan.advance(context,awake).active;
 assert.equal(result.kind,'meal');assert.equal(plan.advance(context,awake).active.token,result.token);
});

test('Observation cadence cannot shift the server start, including resuming a chapter on a different screen',()=>{
 const now=1797808514617,token='reading';
 const active={kind:'phoneRead',token,beganAt:now-81000,endsAt:now+480000};
 const pose={x:1.45,z:8.49,kind:'sofa',support:{name:'弧形沙发'},activityToken:token,motion:'sit',transfer:1,handset:'phoneRead'};
 const read=channel=>describe('companion',pose,channel,{},television(),'',null,now,active);
 for(const v of [read('schedule'),read('scene')]){
  assert.equal(v.startedAt,active.beganAt);assert.equal(v.endsAt,active.endsAt);assert.equal(v.elapsedSeconds,81);
 }
});
