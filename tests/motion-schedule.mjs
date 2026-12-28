/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */

import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validate,blank,optionsFor,motionCategory} from '../web/routine-config.mjs';
import {editAgenda,drive,openDay} from '../life/agenda.mjs';
import {reconcile} from '../life/rhythm.mjs';
import {activityPresence} from '../web/resident-agenda.mjs';
import {activityTarget} from '../web/resident-activity.mjs';
import {capture,describe} from '../web/home-state.mjs';
import {readsBook} from '../web/routine-items.mjs';
const when=new Date(2026,4,18,10,15);
function sample(kind){
 const doc=blank();
 doc.custom.push({id:'c-'+randomUUID(),kind,scope:'all',motionId:randomUUID(),title:'练习手语',note:'打个招呼',min:180,max:240,weight:1,periods:['dawn','afternoon','night','dusk'],enabled:true});
 return doc;
}
const sofa={id:'seat',name:'弧形沙发',x:3,z:9,w:3.2,d:1.2,yaw:Math.PI/2};
const rng=()=>.5;
test('Personal clips accept only stationary feet and local UUIDs',()=>{
 for(const kind of ['stroll','garden','meal','nap','cook','desk'])assert.throws(()=>validate(sample(kind)),/动作/);
 for(const name of ['http://localhost','../example','test.glb',[],3]){
  const data=sample('sofa');data.custom[0].motionId=name;assert.throws(()=>validate(data),/动作/);
 }
 assert.equal(motionCategory('window'),'standing');assert.equal(motionCategory('terrace'),'leisure');
});
for(const role of ['primary','companion'])test('Scheduled clip survives route, arrival and state capture for '+role,()=>{
 for(const kind of ['window','terrace','sofa']){
  const doc=sample(kind),cfg=optionsFor(validate(doc),role),tpl=cfg.custom[0];
  const day=openDay(null,when,rng,role,cfg);day.events=[];day.active=null;
  editAgenda(day,{op:'add',customId:tpl.id,title:tpl.title,at:'10:15',date:day.date,revision:day.revision},when,rng,role,cfg);
  const [e]=day.events;assert.equal(e.motionId,tpl.motionId);
  drive(day,{phase:'afternoon',realClock:true,available:[kind]},{sleep:'awake',energy:70,mood:70},when,rng,role,cfg);
  assert.equal(day.active.motionId,tpl.motionId);
  const life=activityPresence(day.active,{bedroom:role==='primary'?'main':'guest'});
  const target=activityTarget(life,[sofa]);
  const pose=capture({...target,motion:target.pose,transfer:1});
  assert.equal(pose.motionId,tpl.motionId);assert(!readsBook(pose));
  const view=describe(role,pose,'scene',{}, {},'',null,+when,day.active);
  assert.equal(view.action,tpl.title);assert.equal(view.content,tpl.note);
  delete doc.custom[0].motionId;
  reconcile(day,cfg,optionsFor(validate(doc),role),when);
  assert(!day.active);assert(!e.motionId);
 }
});
