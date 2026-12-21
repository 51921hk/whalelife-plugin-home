/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {openDay,drive,editAgenda,chooseFree} from './agenda.mjs';
import assert from 'node:assert/strict';
const now=new Date(2026,11,11,7,0),p=openDay(null,now);
p.events=[];const life={energy:80,mood:70},available=['wash','groom','shoes','entryMirror','bathroom','sleep'];
const ctx={available,phase:'dawn'};
drive(p,ctx,life,now);assert.equal(p.active.kind,'wash');
drive(p,{...ctx,completed:p.active.token},life,now);assert(p.washed.morning);
drive(p,{available,phase:'night'},life,now);assert.equal(p.active.kind,'wash');
drive(p,{available,phase:'night',completed:p.active.token},life,now);assert.equal(p.active.kind,'sleep');
assert(p.washed.evening);
const options=new Set();
for(let i=0;i<1000;i++)options.add(chooseFree({...p,recent:[]},{available,phase:'afternoon'},life,()=>i/1000));
for(const k of available.slice(1,-1))assert(options.has(k));
for(const kind of available.slice(0,-1))editAgenda(p,{op:'add',title:kind,kind,at:'08:00',date:p.date,revision:p.revision},now);
assert.equal(p.events.length,5);
console.log('All five event types and both wash periods passed.');

