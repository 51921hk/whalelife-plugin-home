/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {describe} from '../web/home-state.mjs';
import {createDaybook} from '../daybook.mjs';
import {closetSummary,wornStatus} from '../web/closet-rules.mjs';

const t=(hour,minute)=>new Date(2026,6,2,hour,minute).getTime();
function nap(now,previous,beganAt=now,detail={}){
 const p={x:17,z:3,room:'main',kind:'bed',motion:'lie',activityToken:'pause1',sleeping:true};
 return describe('primary',p,'web',{}, {},'',previous,now,{kind:'nap',token:'pause1',beganAt,endsAt:beganAt+1200000,...detail});
}
test('Nap descriptions use local noon boundaries, including in the daybook',async()=>{
 for(const [h,m,label] of [[0,5,'小憩'],[10,59,'小憩'],[11,0,'午睡'],[14,59,'午睡'],[15,0,'小憩'],[21,34,'小憩'],[23,50,'小憩']]){
  let saved;
  const book=createDaybook({config:{read:async()=>null,save:async(_,v)=>saved=v}});
  const at=t(h,m),v=nap(at);
  await book.init(at);
  assert.equal(v.kind,'nap');assert.equal(v.action,label);
  book.observe(0,v,at,{incidents:false},75);await book.save();
  assert.equal(saved.day.rows[0][0].text,v.description);
  assert.ok(v.description.endsWith(label));
 }
});
test('A nap straddling 15:00 keeps the same timer and does not become its own previous activity',()=>{
 const start=t(14,58),earlier=nap(start),later=nap(t(15,1),earlier,start);
 assert.equal(later.action,'小憩');assert.equal(later.previous,null);
 assert.equal(later.startedAt,start);assert.equal(later.elapsedSeconds,180);
 assert.equal(nap(start,null,start,{customId:'reading',title:'躺下看书'}).action,'躺下看书');
});
const clothes={id:'coat',kind:'outfit',enabled:true,name:'测试外套',version:2};
const shoes={id:'boot',kind:'shoe',enabled:true,name:'测试鞋',version:1};
const cfg={closets:{'a:default':{items:[clothes,shoes],outfit:'coat',shoe:'boot'}}};
const wear={outfit:14,shoe:1};
test('A failed attachment stays pending until its exact revision mounts in either wardrobe slot',()=>{
 for(const item of [clothes,shoes]){
  assert.equal(wornStatus(item,true,'avatar',wear),'待载入 / 等待重试');
  assert.equal(wornStatus(item,true,'coat@2/boot@1',wear),'已穿上');
  assert.equal(wornStatus(item,true,undefined,wear),'已选用');
 }
 assert.equal(wornStatus(clothes,true,'coat@1/boot@1',wear),'待载入 / 等待重试');
 assert.equal(wornStatus(shoes,true,'coat@2/-1',{outfit:14,shoe:-1}),'已选用');
});
test('The summary separates an original fallback, the last mounted pieces and retry targets',()=>{
 const view=marker=>closetSummary(cfg,false,marker,wear,false,true);
 assert.match(view('avatar'),/^当前穿着 · 原装.*待载入.*测试外套、测试鞋$/);
 assert.doesNotMatch(view('avatar'),/正在穿/);
 assert.match(view('coat@1/boot@1'),/^正在穿 · 原来的衣服.*测试鞋.*待载入.*测试外套$/);
 assert.equal(view('coat@2/boot@1'),'正在穿 · 测试外套  /  测试鞋');
 assert.doesNotMatch(closetSummary(cfg,true,'avatar',wear,false,true),/测试外套|测试鞋/);
});
