/*! SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import assert from 'node:assert/strict';
import {openDay,drive,editAgenda,chooseFree} from './agenda.mjs';
let seed=85392;
const rng=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
let p,checked=0;const days=[];
for(let i=0;i<35;i++){
 const now=new Date(2026,4,i+1,14),previous=p;p=openDay(previous,now,rng);
 assert.equal(openDay(JSON.parse(JSON.stringify(p)),now,rng).events[0].id,p.events[0].id);
 assert(p.events.length>=2&&p.events.length<=4);
 assert.equal(p.history.length,Math.min(i,7));const old=new Set(p.history.flatMap(day=>day.used));
 for(const e of p.events){assert(!old.has(e.title));checked++}
 days.push({date:p.date,events:p.events.map(e=>e.title)});
}
const now=new Date(2026,5,5,14,0),context={phase:'afternoon',available:['tidy','cook','sofa','desk','wardrobe','tv','sleep','nap','window'],tv:{power:false,state:'off',video:''}};
const life={mood:60,energy:72};p=openDay(null,now,rng);
const cmd=(op,options={})=>editAgenda(p,{date:p.date,revision:p.revision,op,...options},now,rng);
for(const e of p.events)cmd('cancel',{id:e.id});
const visit=(extra={})=>drive(p,{...context,...extra},life,now,rng);
visit();assert(!p.active.event);
cmd('add',{at:'14:00',title:'试做水果塔',kind:'cook'});visit();const cook=p.active;assert.equal(cook.kind,'cook');
cmd('edit',{id:cook.event,at:'19:30',title:'烤南瓜',kind:'cook'});visit();assert(!p.active.event);
cmd('first',{id:cook.event});visit();assert.equal(p.active.event,cook.event);
cmd('add',{at:'14:00',title:'电脑专注',kind:'desk'});const desk=p.events.find(e=>e.kind==='desk'&&e.title==='电脑专注');cmd('first',{id:desk.id});visit();assert.equal(p.active.event,desk.id);
cmd('replace',{id:desk.id});assert.notEqual(desk.title,'电脑专注');cmd('cancel',{id:desk.id});visit();assert.equal(p.active.event,cook.event);
const oldRev=p.revision;visit({completed:p.active.token});assert(!p.active.event);assert.equal(p.events.find(x=>x.id===cook.event).state,'done');
assert.throws(()=>editAgenda(p,{op:'add',date:p.date,revision:oldRev},now,rng),/更新/);
cmd('add',{at:'13:50',title:'看收藏的节目',kind:'tv',video:'BV1234567890'});visit();assert.notEqual(p.active.kind,'tv');
const tv={power:true,state:'ready',video:'BV1234567890'};visit({tv});assert.notEqual(p.active.kind,'tv');
visit({tv:{...tv,state:'playing',video:'BV9876543210'}});assert.notEqual(p.active.kind,'tv');
visit({tv:{...tv,state:'playing'}});assert.equal(p.active.kind,'tv');const watch=p.active;
visit({tv:{...tv,state:'paused'},completed:watch.token});assert.notEqual(p.active.kind,'tv');assert.equal(p.events.find(e=>e.id===watch.event).state,'pending');
visit({tv:{...tv,state:'playing'}});visit({tv:{...tv,state:'playing'},completed:p.active.token});assert(!p.active.event);
let low=0,high=0,immediate=0;
for(let i=0;i<1200;i++){
 const c={...context,phase:'afternoon'},one={recent:[]};if(chooseFree(one,c,{energy:18,mood:50},rng)==='nap')low++;
 if(chooseFree(one,c,{energy:88,mood:50},rng)==='nap')high++;
 if(chooseFree({recent:['desk','sofa','desk']},c,life,rng)==='desk')immediate++;
 assert.equal(chooseFree(one,{...c,available:['tidy']},life,rng),'tidy');
}
assert(low>high*3&&immediate<100);
const phoneContext={...context,available:['stroll','phoneRead','phoneBili','phoneChat']};
const selected=new Set(Array.from({length:240},()=>chooseFree({recent:[]},phoneContext,life,rng)));
for(const mode of phoneContext.available)assert(selected.has(mode));
const legacy=openDay(null,now,rng);legacy.events=[];
legacy.active={kind:'tidy',title:'在屋里走走',phase:'afternoon',token:'old',since:now.getTime()};
drive(legacy,phoneContext,life,now,rng);assert.equal(legacy.active.kind,'stroll');assert.notEqual(legacy.active.token,'old');
const variants=new Set(days.map(d=>d.events.join('|')));assert.equal(variants.size,35);
const next=openDay(null,new Date(2026,7,1,6),rng);drive(next,{...context,phase:'dawn'},life,new Date(2026,7,1,6),rng);
const before=next.events.map(e=>e.id);
drive(next,{...context,phase:'afternoon'},{energy:20},new Date(2026,7,1,7),rng);
assert(next.adjusted&&before[0]!==next.events[0].id);
console.log(JSON.stringify({days:35,events:checked,recent7:days.slice(-7),lowEnergyNaps:low,highEnergyNaps:high,recentDeskSelections:immediate,samples:1200,conflict:true,reorder:true,tvGate:true}));

// Meal classification, persisted legacy items and cook-to-table continuity.
p=openDay(null,now,rng);p.events=[];
const kitchen={available:['cook','meal','desk','tidy'],phase:'dusk'};
for(const title of ['吃早饭','吃午饭','吃晚饭','用餐','吃饭']){
 cmd('add',{title,kind:'cook',at:'14:00'});visit(kitchen);assert.equal(p.active.kind,'meal');
 cmd('cancel',{id:p.active.event});
}
cmd('add',{title:'坐到餐桌',kind:'dining',at:'14:00'});visit(kitchen);assert.equal(p.active.kind,'meal');
cmd('cancel',{id:p.active.event});
cmd('add',{title:'做晚饭',kind:'cook',at:'14:00'});visit(kitchen);
const cooking=p.active;assert.equal(cooking.kind,'cook');
visit({...kitchen,completed:cooking.token});const served=p.active;
assert.equal(served.kind,'meal');assert(served.afterCook);
p=JSON.parse(JSON.stringify(p));visit({...kitchen,completed:cooking.token});assert.equal(p.active.token,served.token);
cmd('add',{title:'电脑工作',kind:'desk',at:'14:00'});visit(kitchen);assert.equal(p.active.token,served.token);
cmd('first',{id:p.events.find(e=>e.kind==='desk').id});visit(kitchen);assert.equal(p.active.kind,'desk');
cmd('cancel',{id:p.active.event});
cmd('add',{title:'做午饭',kind:'cook',at:'14:00'});visit(kitchen);
cmd('add',{title:'吃午饭',kind:'meal',at:'14:00'});
const lunch=p.events.at(-1);lunch.kind='cook'; // 0.5.0 saved default
visit({...kitchen,completed:p.active.token});assert.equal(p.active.kind,'meal');assert.equal(p.active.event,lunch.id);
visit({...kitchen,completed:p.active.token});assert.equal(lunch.state,'done');assert.notEqual(p.active.kind,'meal');
assert.equal(chooseFree({recent:[]},kitchen,life,()=>0),'meal');
for(let i=0;i<50;i++)assert(!['meal','cook'].includes(chooseFree({recent:['meal']},kitchen,life,rng)));
console.log('Direct dining, scheduled dining, meal after cooking, manual override and repeat prevention passed.');
