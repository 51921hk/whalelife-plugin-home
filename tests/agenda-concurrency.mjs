/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {openDay,editAgenda,publicAgenda} from '../life/agenda.mjs';
import {rebaseAgendaEdit} from '../web/agenda-panel.mjs';

test('Two agenda editors: a stale time change must not overwrite a new activity after retry',()=>{
 const now=new Date(2026,4,12,9),day=openDay(null,now,()=>.35);
 day.events=[];
 const submit=cmd=>editAgenda(day,{date:day.date,editVersion:day.editVersion,...cmd},now);
 submit({op:'add',title:'客厅读书',kind:'sofa',at:'12:00'});
 const base=publicAgenda(day).events[0];
 const mine={op:'edit',id:base.id,title:base.title,kind:base.kind,at:'12:30',editVersion:day.editVersion};
 submit({op:'edit',id:base.id,title:'午饭准备',kind:'cook',at:'12:00'});
 assert.throws(()=>submit(mine),{status:409});
 const current=publicAgenda(day).events[0],draft=rebaseAgendaEdit(base,mine,current);
 submit({op:'edit',id:draft.id,title:draft.sourceTitle||draft.title,kind:draft.kind,at:draft.at});
 const saved=day.events[0];
 assert.deepEqual([saved.title,saved.kind,saved.at],['午饭准备','cook','12:30']);
});

test('Agenda edit recovery respects remote time, raw titles, bound templates and cancellations',()=>{
 const base={id:'e',title:'原活动',kind:'sofa',at:'12:00',state:'pending'};
 const mine={...base,at:'12:30',kind:'tv',title:'午间节目',video:'BV1234567890'};
 const remote={...base,at:'13:30'};
 const a=rebaseAgendaEdit(base,mine,remote);
 assert.deepEqual([a.sourceTitle,a.kind,a.video,a.at],[mine.title,'tv',mine.video,'13:30']);
 const updated={...remote,at:'14:00',title:'展示名称',sourceTitle:'原始名称',customId:'custom',kind:'desk'};
 assert.deepEqual(rebaseAgendaEdit(remote,mine,updated),updated);
 for(const gone of [null,{...base,state:'cancelled'},{...base,id:'other'}]){
  assert.equal(rebaseAgendaEdit(base,mine,gone),null);
 }
});
