/*! SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import assert from 'node:assert/strict';
import {openDay,drive,publicAgenda,chooseFree,residentRoles} from '../life/agenda.mjs';
import {activityView,itemPlan,names,shelves,shoeForHabit} from '../web/routine-items.mjs';
import {habitTarget,habitStops} from '../web/home-habits.mjs';
import {dressingStops} from '../web/wardrobe.mjs';
import {mirrorLabel} from '../web/resident-agenda.mjs';

const available=['desk','sofa','sleep','nap','shoes','wardrobe','entryMirror','groom','meal','cook','wash','tidy','stroll','tv','bathroom'];
const life={energy:76,mood:72,sleep:'awake'}, morning={available,phase:'dawn',realClock:true};
const when=(h,m=0)=>new Date(2026,11,18,h,m);
const shares=[];
for(const role of residentRoles){
 const p=openDay(null,when(5),()=>.42,role);
 p.events=[{kind:'desk',title:'整理资料',id:'busy',state:'doing',at:'05:00'}];
 p.active={kind:'desk',event:'busy',token:'stale',since:+when(4)};
 drive(p,{...morning,completed:'stale'},life,when(5,1));
 assert.equal(p.active.kind,'sleep');assert.equal(p.events[0].state,'pending');
 const token=p.active.token;
 drive(p,{...morning,completed:token},{...life,sleep:'asleep'},when(6,59));
 assert.equal(p.active.token,token);assert(!p.washed?.morning);
 drive(p,morning,life,when(7));
 assert.equal(p.active.event,'busy');
 drive(p,{...morning,completed:p.active.token},life,when(7,1));
 assert.equal(p.active.kind,'wash');
 drive(p,{...morning,phase:'afternoon'},{...life,sleep:'asleep'},when(13,5));
 assert.equal(p.active.kind,'sleep');
 drive(p,{...morning,phase:'afternoon'},life,when(14));assert.notEqual(p.active.kind,'sleep');
 p.washed={evening:true};
 drive(p,{...morning,phase:'night'},life,when(21));assert.notEqual(p.active.kind,'sleep');
 drive(p,{...morning,phase:'night'},life,when(23));assert.equal(p.active.kind,'sleep');
 const stats={};
 for(let i=0;i<10000;i++){
  const k=chooseFree({recent:[],role},{phase:'afternoon',available,tv:{power:true,state:'playing'}},life,()=>(i+.5)/10000);
  stats[k]=(stats[k]||0)+1;
 }
 shares.push(stats);
 let last=null;
 for(let day=0;day<80;day++){
  last=openDay(last,new Date(2026,0,day+1,12),()=>.9999,role);
  const past=new Set(last.archive.flatMap(d=>d.used));
  assert.equal(last.events.length,4);
  assert(!last.events.some(e=>past.has(e.title)));
  for(const e of publicAgenda(last).events)if(e.wearPlan?.action==='wear')
   assert(shelves[e.wearPlan.shelf].items.includes(e.wearPlan.item));
 }
}
const [a,b]=shares;
assert(a.desk>b.desk&&a.wardrobe>b.wardrobe&&a.cook>b.cook);
assert(b.sofa>a.sofa&&b.tv>a.tv&&b.tidy>a.tidy);
console.log('10000 stratified choices per resident',JSON.stringify(shares));
const wear={outfit:9,shoe:1};
for(const [title,id] of [['换上黑色小皮鞋',0],['换好拖鞋',1],['穿帆布鞋',2],['穿木鞋',3],['穿棕色小皮鞋',4],['换上黑色漆皮鞋',15],['试试刚送到的新款长靴',16]]){
 const view=activityView({kind:'shoes',title});
 assert.equal(shoeForHabit(title,1),id);
 const [step]=habitStops({kind:'shoes',label:view.title,wearPlan:view.wearPlan},wear);
 assert.equal(step.next.shoe,id);assert(view.title.includes(names[id]));
 assert.equal(habitStops({kind:'shoes',label:title},{...wear,shoe:2,shoeUntil:Date.now()/1000+60})[0].next.shoe,2);
}
for(const title of ['在玄关挑明天穿的小皮鞋','在玄关理齐黑色漆皮鞋']){
 const [step]=habitStops({kind:'shoes',label:title},wear);
 assert.equal(step.next.shoe,1);assert.notEqual(shoeForHabit(title,1),2);
}
const sleepwear='挑一件轻软的真丝睡裙准备晚上换上';
for(const [title,id,after] of [[sleepwear,10,9],['整理衣柜里的衣服',undefined,9],['试穿限定洋装',7,7],['换上紫色睡衣',10,10],['试试新卫衣',8,8],['换上校服',14,14]]){
 const plan=itemPlan('wardrobe',title);
 assert.equal(plan.item,id);
 const [stop]=dressingStops([],{wear},{kind:'wardrobe',dressShelf:plan.shelf,wearPlan:plan},{outfit:id});
 assert.equal(stop.next.outfit,after);assert.equal(stop.next.shoe,1);
}
const day=activityView({kind:'wardrobe',title:sleepwear});assert.match(day.title,/紫色睡衣/);assert.equal(day.sourceTitle,sleepwear);
const mirror={kind:'entryMirror',title:'去玄关镜前照一照',thought:'照照玄关的镜子'};
const point=habitTarget(mirror.kind,mirror.title,[{id:'sink',name:'洗漱台',x:7.541,z:3.593,w:.91,d:.59,h:1,c:0,s:1,yaw:Math.PI/2}],'a');
assert(point.mirror&&point.room==='bath');assert.equal(point.label,mirrorLabel(mirror));
assert.doesNotMatch(activityView(mirror).thought,/玄关/);
console.log('Sleep, interrupted tasks, 35-day history, intent, inventory and mirror routing passed.');
