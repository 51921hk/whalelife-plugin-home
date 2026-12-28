/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {openDay,editAgenda,publicAgenda} from '../life/agenda.mjs';
import {blank,optionsFor} from '../web/routine-config.mjs';
import {rebaseAgendaEdit} from '../web/agenda-panel.mjs';

function setup(target=4,role='primary'){
 const now=new Date(2026,11,12,10),rng=()=>.41;
 const cfg={...optionsFor(blank(),role),low:target,high:target};
 const p=openDay(null,now,rng,role,cfg);
 const send=(op,fields={})=>editAgenda(p,{date:p.date,editVersion:p.editVersion,op,...fields},now,rng,role,cfg);
 return {p,send};
}

test('Replanning replaces only the remaining automatic quota for each resident',()=>{
 for(const role of ['primary','companion']){
  const {p,send}=setup(4,role);
  const [done,edited,...old]=p.events;
  send('done',{id:done.id});
  send('edit',{id:edited.id,title:'已改时间',kind:'desk',at:'16:20'});
  send('add',{title:'手动约定',kind:'sofa',at:'17:30'});
  const keep=structuredClone([done,edited,p.events.find(e=>e.title==='手动约定')]);
  const revision=p.editVersion;
  send('regenerate');
  assert.equal(p.editVersion,revision+1);
  assert.equal(p.events.length,4);
  assert.equal(old.some(x=>p.events.some(e=>e.id===x.id)),false);
  assert.deepEqual(keep.map(x=>p.events.find(e=>e.id===x.id)),keep);
  assert.deepEqual(p.events.map(e=>e.at),p.events.map(e=>e.at).sort());
 }
});

test('Replanning keeps ongoing work, TV reservations and priorities without dangling pointers',()=>{
 const {p,send}=setup(3);
 const [work,priority]=p.events;
 send('first',{id:priority.id});
 work.state='doing';
 const active={event:work.id,kind:work.kind,token:'active',beganAt:1,endsAt:1000};
 p.active={...active};
 send('regenerate');
 assert.deepEqual(p.active,active);
 assert.equal(p.events.find(e=>e.id===work.id).state,'doing');
 assert.equal(p.first,priority.id);
 const held=p.events.find(e=>!e.edited&&e.state==='pending');
 held.kind='tv';work.state='done';
 p.active={kind:'tvPick',forEvent:held.id,token:'pick'};
 send('regenerate');
 assert.equal(p.active.token,'pick');
 assert.ok(p.events.some(e=>e.id===held.id));
 send('cancel',{id:held.id});send('cancel',{id:priority.id});
 send('regenerate');
 assert.equal(p.active,null);
 assert.equal(p.first,undefined);
 assert.ok(!p.events.some(e=>e.id===held.id||e.id===priority.id));
 assert.equal(p.events.length,3);
});

test('A full day gains no extra row and editable expired appointments respect the limit',()=>{
 const {p,send}=setup(1);
 send('done',{id:p.events[0].id});
 send('regenerate');
 assert.equal(p.events.length,1);
 for(let i=1;i<64;i++)send('add',{title:'手动安排'+i,kind:'desk',at:'13:15'});
 const before=structuredClone(p.events);
 send('regenerate');
 assert.deepEqual(p.events,before);
 for(const e of p.events)e.state='expired';
 send('regenerate');
 assert.equal(p.events.length,64);
 assert.ok(p.events.every(e=>e.state==='expired'));
 assert.throws(()=>send('add',{title:'超出',kind:'desk',at:'15:00'}),/已满/);
});

test('A time-only edit to an automatic row keeps the other title draft after a conflict and retry',()=>{
 const {p,send}=setup();
 const base=publicAgenda(p).events.find(e=>!e.video&&e.kind!=='tv');
 assert.equal(base.video,undefined);
 const local={id:base.id,editVersion:p.editVersion,title:'手机备注',kind:base.kind,at:base.at,video:''};
 send('edit',{...local,title:base.sourceTitle||base.title,at:'16:20'});
 assert.throws(()=>send('edit',local),{status:409});
 const view=()=>publicAgenda(p).events.find(e=>e.id===base.id);
 const current=view();
 assert.equal(current.video,'');
 const draft=rebaseAgendaEdit(base,local,current);
 assert.deepEqual([draft.sourceTitle,draft.at],['手机备注','16:20']);
 send('edit',{id:draft.id,title:draft.sourceTitle,kind:draft.kind,at:draft.at,video:draft.video});
 assert.deepEqual([view().title,view().at],['手机备注','16:20']);
});

test('A real change to the title, template or video still wins the same-field conflict',()=>{
 const base={id:'tv',at:'09:00',title:'上午选片',kind:'tv',state:'pending'};
 const mine={...base,title:'手机备注',at:'10:30'};
 for(const delta of [{video:'BV1234567890'},{title:'刚改过的标题'},{customId:'custom'},{kind:'desk'}]){
  const remote={...base,...delta};
  assert.deepEqual(rebaseAgendaEdit(base,mine,remote),{...remote,at:mine.at});
 }
});
