/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import * as T from '../web/vendor/three.mjs';
import {springRig,safeSpring} from '../web/resident-spring.mjs';
import {assignModel} from '../model-store.ts';
import {locker,owner,stageDressing,finishDressing} from '../web/closet-rules.mjs';
import {finishWear} from '../closet-store.ts';
import {modelView,refreshActors} from '../residents.mjs';
import {capture,describe,television} from '../web/home-state.mjs';
import {registerHomeNow} from '../bridge-peer.ts';
import {follow} from '../web/resident.mjs';
import {blank,optionsFor,markArrived,validate} from '../web/routine-config.mjs';
import {editAgenda,drive,openDay} from '../life/agenda.mjs';
import {reconcile} from '../life/rhythm.mjs';
import {changeRoom} from '../room.ts';
import {categoryNotice} from '../web/closet-fit.mjs';
import {pauseMemory,forgetLocalPause} from '../web/living-player.mjs';

function rig(spine){
 const model=new T.Group(),mesh=new T.SkinnedMesh(new T.BufferGeometry(),new T.MeshBasicMaterial());
 const names=['Head','Spine','Hips',...['Left','Right'].flatMap(side=>['Arm','ForeArm','Hand'].map(part=>side+part))];
 if(spine)names.push(spine);
 const bones=names.map(name=>Object.assign(new T.Bone(),{name}));
 model.add(mesh,...bones);mesh.bind(new T.Skeleton(bones));return model;
}
test('01 | legacy aliases and native names build secondary physics',()=>{
 for(const name of ['Spine2','mixamorig:Spine2','mixamorig_Spine2','mixamorig1:Spine2']){
  const model=rig(name);assert.equal(springRig(model).offsets.length,20);
  assert.equal(model.userData.springDiagnostic,undefined);
 }
});
test('01 | missing secondary joint or binding failure leaves a usable body',()=>{
 const model=rig(),spring=springRig(model);
 assert.match(model.userData.springDiagnostic,/Spine2/);
 assert.equal(model.visible,true);spring.step({},.01);spring.bind();
 const other=safeSpring(model,()=>({bind(){throw Error('unsupported mesh')}}));
 other.bind();assert.equal(other.disabled,true);assert.equal(model.userData.springDiagnostic,'unsupported mesh');
});
const avatar='a'.repeat(64);
function profile(){
 const c={avatar,path:'',mode:'home',models:[{id:avatar,enabled:true}],closets:{}};
 const id=randomUUID();c.closets[owner(c)]={items:[{id,kind:'outfit',enabled:true}],outfit:id};
 return c;
}
test('02 | a single closet follows its model in either assignment order',()=>{
 for(const first of [false,true]){
  const c=profile(),id=c.closets[owner(c)].outfit;
  const join=()=>assignModel(c,avatar,'companion'),leave=()=>assignModel(c,'','primary');
  if(first){join();leave()}else{leave();join()}
  assert.equal(locker(c,owner(c,true)).outfit,id);assert.equal(locker(c,owner(c)).items.length,0);
  assignModel(c,avatar,'primary');assignModel(c,'','companion');
  assert.equal(locker(c,owner(c)).outfit,id);
 }
});
test('02 | existing distinct wardrobes are never merged or overwritten',()=>{
 const c=profile(),main=owner(c),first=locker(c,main).outfit;
 assignModel(c,avatar,'companion');const other=owner(c,true),id=randomUUID();
 c.closets[other]={items:[{id}],outfit:id};
 assignModel(c,'','primary');assignModel(c,avatar,'primary');
 assert.equal(locker(c,other).outfit,id);assert.equal(locker(c,main).outfit,first);
});
test('03 | independent holds survive clothing revisions and expire for the affected assignment only',()=>{
 const c=profile(),actors=[0,1].map(i=>({trip:[i],token:String(i),pose:{x:i},manual:65000,arrived:78,retry:new Map()}));
 const before=structuredClone(actors);
 refreshActors(actors,c,{...c,revision:2,closets:{}});assert.deepEqual(actors,before);
 refreshActors(actors,c,{...c,mode:'visit',visit:'away'});
 assert.equal(actors[1].manual,0);assert.equal(actors[1].pose,null);assert.deepEqual(actors[0],before[0]);
 refreshActors(actors,c,{...c,avatar:''});assert.equal(actors[0].trip,null);
});
async function query(p){
 const snapshot=describe('primary',capture(p),'scene',{},television(),'',null,Date.now());
 let tool;registerHomeNow({sessions:{current:async()=>'live'},tools:{registerTransient:t=>tool=t}},()=>modelView(snapshot));
 return (await tool.run({scope:'now'},{id:'live',channel:'web',permission:'ask',personaId:'owner'})).content;
}
test('04 | a brake in a different room cannot describe the destination as furniture',async()=>{
 const v=await query({x:8.25,z:3.593,room:'foyer',place:'玄关',motion:'idle',kind:'pause'});
 assert.equal(v.room,'卫生间');assert.equal(v.place,v.room);assert.doesNotMatch(v.text,/玄关/);
 const q=await query({x:2,z:9,kind:'sofa',motion:'sit',transfer:1,support:{name:'沙发'}});
 assert.equal(q.place,'沙发');
});
test('05 | home_now follows actual appearance without dropping underlying slots',async()=>{
 const p={x:2,z:8,motion:'idle',kind:'pause',appearance:'avatar',wear:{outfit:9,shoe:1}};
 const v=await query(p);assert.equal(v.appearance,'avatar');assert.equal(v.outfit,'原装');assert.equal(v.shoes,'');
 const q=await query({...p,appearance:'wardrobe'});assert.deepEqual([q.outfit,q.shoes],['红色毛衣配牛仔裤','拖鞋']);
});
const leg=()=>({path:[{x:2,z:8}],keys:[],duration:1,pause:5,target:{kind:'wardrobe',pose:'idle'},wear:{outfit:9,shoe:1},next:{outfit:10,shoe:1}});
test('06 | clothing stays pinned until arrival plus dressing time and commits only once',async()=>{
 const c=profile(),l=leg(),key=owner(c),claim={id:c.closets[key].outfit,owner:key,guest:false};
 assert(stageDressing(l,claim,10));let calls=0;
 const commit=async data=>{calls++;finishWear(c,{claim:data,item:data.item});return true};
 assert.equal(await finishDressing(l,4.9,commit),false);assert.equal(calls,0);
 assert.equal(follow({legs:[l],began:0},5.99).wear.outfit,9);
 await Promise.all([finishDressing(l,5,commit),finishDressing(l,6,commit)]);
 assert.equal(calls,1);assert.equal(c.closets[key].outfit,'');assert.equal(follow({legs:[l],began:0},6).wear.outfit,10);
});
test('06 | unreachable cabinet, stale claim and failed save keep the prior outfit',async()=>{
 const c=profile(),l=leg(),key=owner(c),claim={id:randomUUID(),owner:key,guest:false};
 assert(!stageDressing({...l,target:{kind:'blocked'}},claim,10));assert(stageDressing(l,claim,10));
 assert.throws(()=>finishWear(c,{claim,item:10}),/改变/);
 assert(!await finishDressing(l,5,async()=>false));assert.equal(l.next.outfit,9);assert.ok(c.closets[key].outfit);
});
test('06 | companion shoe release commits the correct slot in one profile change',()=>{
 const c=profile();assignModel(c,avatar,'companion');const key=owner(c,true),id=randomUUID();
 c.closets[key]={shoe:id,items:[{id,kind:'shoe',enabled:true}]};
 finishWear(c,{item:2,claim:{guest:true,owner:key,id}});assert.equal(c.shoe,2);
 assert.equal(c.exterior,2);assert.equal(c.closets[key].shoe,'');assert.ok(locker(c,owner(c)).outfit);
});
const time=(h,m=0)=>new Date(2026,2,9,h,m),rng=()=>.32;
function schedule(role,at='14:00'){
 const doc=blank(),id='c-'+randomUUID();
 doc.custom.push({id,kind:'terrace',title:'露台吹风',note:'看树',min:60,max:60,scope:'all',weight:1,enabled:true,periods:['afternoon']});
 const cfg=optionsFor(validate(doc),role),p=openDay(null,time(8),rng,role,cfg);p.events=[];
 const run=(cmd,now)=>editAgenda(p,{...cmd,revision:p.revision,date:p.date},now,rng,role,cfg);
 run({op:'add',at,kind:'terrace',customId:id,title:'露台吹风'},time(8));
 return {p,cfg,run,e:p.events[0]};
}
test('07 | first and edit share exact phase boundaries and reject without mutating the entry',()=>{
 for(const role of ['primary','companion']){
  const {p,e,run}=schedule(role),before=structuredClone(p);
  for(const date of [time(9,10),time(9,59),time(17)])assert.throws(()=>run({op:'first',id:e.id},date),/时段/);
  assert.throws(()=>run({op:'edit',id:e.id,title:e.title,customId:e.customId,at:'09:10'},time(9,10)),/允许/);
  assert.deepEqual(p,before);run({op:'first',id:e.id},time(10));assert.equal(e.at,'10:00');
 }
});
test('07 | template changes advance to a permitted start or expire explicitly',()=>{
 for(const periods of [['dusk'],['dawn']]){
  const {p,e,cfg}=schedule('primary'),next=structuredClone(cfg);next.custom[0].periods=periods;
  reconcile(p,cfg,next,time(13,20));
  if(periods[0]==='dusk')assert.equal(e.at,'17:00');else assert.equal(e.state,'expired');
 }
});
test('08 | receipts at or beyond the boundary complete exactly once for either resident',()=>{
 for(const role of ['primary','companion'])for(const delayed of [false,true]){
  const {p,e,cfg}=schedule(role,'16:59');
  function tick(now,phase,completed){drive(p,{phase,realClock:true,available:['terrace','stroll'],completed},{energy:64,mood:73,sleep:'awake'},now,rng,role,cfg)}
  tick(time(16,59),'afternoon');const token=p.active.token;
  markArrived(p.active,token,+time(16,59)+Number(delayed)*10000);
  if(delayed){tick(time(17),'dusk');assert.equal(p.active.token,token)}
  tick(time(17,Number(delayed)),'dusk',token);tick(time(17,2),'dusk',token);
  assert.equal(e.state,'done');assert.equal(p.changes.filter(v=>v.op==='完成').length,1);
 }
});
test('09 | removal clears local tune and standby address, preserving a different channel',()=>{
 const src='local-video:'+randomUUID(),other='local-video:'+randomUUID();
 const s={revision:1,items:[{id:'x',video:src},{id:'y',video:other}],room:{revision:1,tv:{id:'x',video:src}}};
 const remove=()=>changeRoom(s,{type:'tv-forget-local',video:src});remove();
 assert.equal(s.room.tv.video,'');assert.equal(s.items[0].video,undefined);
 s.room.tv.video=other;remove();assert.equal(s.room.tv.video,other);assert.equal(s.items[1].video,other);
 assert.throws(()=>changeRoom(s,{type:'tv-forget-local',video:'https://example.org/a.mp4'}));
});
test('09 | forgetting a file cannot clear another session’s unrelated pause',t=>{
 const mem=new Map(),old=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>mem.get(k),setItem:(k,v)=>mem.set(k,v),removeItem:k=>mem.delete(k)}});
 t.after(()=>{if(old)Object.defineProperty(globalThis,'localStorage',old);else delete globalThis.localStorage});
 const source='local-video:'+randomUUID(),pause=pauseMemory('x',source);
 pause.write(19.45,true);forgetLocalPause('local-video:'+randomUUID());assert.equal(pause.read().time,19.45);
 forgetLocalPause(source);assert(!pause.read());
});
test('10 | mismatches prompt before saving without affecting exact or skinned fits',()=>{
 const stats={binding:'static',same:false};
 assert.match(categoryNotice('shoe',{...stats,depthToHeight:.52},'外观.glb'),/更像衣服/);
 assert.match(categoryNotice('outfit',stats,'运动鞋.glb'),/更像鞋子/);
 assert.equal(categoryNotice('outfit',{...stats,same:true},'鞋.glb'),'');
 assert.equal(categoryNotice('shoe',{binding:'mixamo'},'外套.glb'),'');
 assert.equal(categoryNotice('outfit',{...stats,depthToHeight:.48},'套装.glb'),'');
});

