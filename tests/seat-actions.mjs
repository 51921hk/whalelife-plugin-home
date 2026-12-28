/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resident,itinerary,follow} from '../web/resident.mjs';
import {household} from '../web/household.mjs';
import {seatTarget,seatType} from '../web/resident-activity.mjs';
import {furnishingsForResident} from '../web/resident-path.mjs';
import {closets} from '../web/wardrobe.mjs';
import {reserve,physical} from '../web/roommates.mjs';
import {starterLayout} from '../web/starter.mjs';
import {describe,planPoint,movementLabel} from '../web/home-state.mjs';
import {registerHomeNow} from '../bridge-peer.ts';
import {switchRuntime} from '../web/home-runtime.mjs';

const layout=JSON.parse(readFileSync(new URL('../library/layout.json',import.meta.url)));
const wear={outfit:7,shoe:1},now=+new Date(2026,5,6,12);
const at=(x,z)=>({x,z,room:'dining',pose:'idle',motion:'idle',kind:'pause',yaw:0,wear});
const fixtures=furnishingsForResident(layout);
const chairs=fixtures.filter(o=>/餐椅/.test(o.name));
function seat(o,other=false,people=[],all=fixtures){
 return reserve(other?'roommate':'primary',seatTarget(all,o.id),{},all,people);
}
test('Select actual seats, never their cushions, low props or cabinets',()=>{
 for(const n of ['靠枕','沙发垫','餐椅套','椅背','沙发靠垫','换鞋凳地柜','chair cover','电脑桌'])assert.equal(seatType(n),'');
 assert.equal(seatType('Club Chair'),'seat');assert.equal(seatType('双人沙发'),'sofa');
 assert(!seatTarget(fixtures,'missing'));
 assert(!seatTarget([{...chairs[0],y:1.1}],chairs[0].id));
});
test('Each accessible dining chair, desk chair, sofa and small stool reaches its own anchor in both layouts',()=>{
 for(const all of [fixtures,furnishingsForResident(starterLayout())]){
  const cabs=closets(all);
  for(const o of all.filter(o=>seatType(o.name)&&!o.name.includes('休闲椅'))){
   for(const other of [false,true]){
    const dest=seat(o,other,[],all);
    const legs=itinerary(at(12.1,5.8),dest,all,cabs,wear,.8,false,null,other?.87:1);
    const end=follow({legs,began:0},400);
    assert.equal(end.motion,'sit',o.name);assert.equal(end.support.id,o.id);
    assert.equal(describe('primary',end,'scene',{}, {},'',null,now).action,'坐着休息');
    assert(!end.watchTV&&!end.keyboard&&!end.handset);
   }
  }
 }
});
test('The cushion prevents unsafe mounting. Moving it away restores the same armchair',()=>{
 const s=fixtures.find(o=>o.name.includes('休闲椅'));
 const blocked=all=>itinerary(at(5.4,7),seat(s,false,[],all),all,closets(all),wear,.8,false).at(-1)?.target?.blocked;
 assert(blocked(fixtures));
 assert(!blocked(fixtures.filter(o=>!/靠枕/.test(o.name))));
});
test('Reserve exact single seats, not another dining chair. A shared sofa can still take two',()=>{
 const main=seat(chairs[1]);
 assert.equal(seat(chairs[1],true,[main]),null);
 assert.equal(seat(chairs[0],true,[main]).support.id,chairs[0].id);
 const sofa=fixtures.find(o=>seatType(o.name)==='sofa'),a=seat(sofa),b=seat(sofa,true,[a]);
 assert(a.sharedSeat&&b.sharedSeat&&a.sharedSeat!==b.sharedSeat);
 assert(Math.hypot(a.x-b.x,a.z-b.z)>=.56);
});
async function controllers(t,room=layout){
 t.mock.timers.enable({apis:['Date','setInterval','setTimeout'],now});
 const doc=new EventTarget();doc.getElementById=()=>({value:'afternoon'});
 const cfg={revision:1,scale:.87,avatar:'',path:'',mode:'home',visit:'away',outfit:7,shoe:1};
 const host={window:new EventTarget(),document:doc,localStorage:{getItem(){},setItem(){},removeItem(){}},
  fetch:async url=>Response.json(url.endsWith('household')?cfg:url.endsWith('presence')?{sleep:'awake',location:'餐厅',activity:'休息'}:{events:[],revision:1})};
 const before={};
 for(const k in host){before[k]=globalThis[k];globalThis[k]=host[k]}
 switchRuntime(true);
 t.after(()=>{switchRuntime(false);for(const k in host)globalThis[k]=before[k]});
 const a=resident(()=>{}),b=household(a,()=>{});
 t.mock.timers.tick(0);await Promise.all([a.initial,b.ready]);a.layout(room);b.setup(room);b.member.ready();
 for(const [member,p] of [[a,at(12.1,5.8)],[b,at(4.3,3.5)]]){
  member.remote({id:'start',elapsed:2,legs:[{target:p,path:[p],keys:[],duration:0,pause:0,staySeated:true,wear,next:wear}]});
 }
 const step=()=>{t.mock.timers.tick(50);b.advance();const u=physical(a.sample()),v=physical(b.sample());assert(Math.hypot(u.x-v.x,u.z-v.z)>=.56)};
 step();return {a,b,step};
}
test('Accepted seat commands reserve in transit. A rejected tap leaves the other trip intact',async t=>{
 const {a,b,step}=await controllers(t);
 assert(a.sitOn(chairs[0].id));assert(!b.sitOn(chairs[0].id));
 assert.equal(a.destination().support.id,chairs[0].id);
 assert(b.sitOn(chairs[2].id));assert(!a.sitOn(chairs[2].id));
 const got=[false,false];
 for(let j=0;j<1500&&!got.every(Boolean);j++){
  step();
  for(const [i,p] of [a.sample(),b.sample()].entries()){
   if(p.motion==='sit'&&p.transfer===1&&p.support?.id===chairs[2*i].id)got[i]=true;
  }
 }
 assert.deepEqual(got,[true,true]);
});
test('Changing clothes goes via the cabinet, keeps old clothes during travel, then commits',async t=>{
 const {a,step}=await controllers(t);
 assert(a.wear(0,14));assert.equal(a.sample().wear.outfit,7);
 for(let j=0;j<1000&&a.sample().wear.outfit!==14;j++)step();
 assert.equal(a.sample().kind,'wardrobe');assert.equal(a.sample().wear.outfit,14);
 assert(!a.wear(1,14));assert.equal(a.sample().wear.outfit,14);
 assert.doesNotMatch(movementLabel({motion:'lie',leaving:true,label:'睡觉'}),/睡觉/);
});
test('A missing wardrobe never reports a successful swap at an imaginary cabinet',async t=>{
 const {a,b}=await controllers(t,{revision:1,items:[],assets:[]});
 assert(!a.wear(0,14));assert(!await b.wear(0,14));assert.equal(a.sample().wear.outfit,7);
});
test('home_now follows the observed plan point, not the destination or the other resident, for either host API',async()=>{
 for(const registration of ['register','registerTransient'])for(const id of ['primary','companion']){
  let tool,p;
  registerHomeNow({sessions:{current:async()=>'live'},tools:{[registration]:t=>tool=t}},()=>p,'owner');
  const read=async (personaId='owner')=>{const v=await tool.run({scope:'now'},{id:'live',channel:'web',permission:'ask',personaId});return v.content||v};
  const pose={...at(8.2,5.1),motion:'walk',lane:{dx:.125,dz:-.05},place:'主卧'};
  p=describe(id,pose,'scene',{}, {},'',null,now);
  assert.deepEqual((await read()).position,{x:8.325,z:5.05});
  assert.match((await read()).text,/X=8.325，Z=5.05/);
  assert(!(await read('someone-else')).position);
  const v={...seat(chairs[0]),motion:'sit',stand:at(8,5),transfer:0};
  assert.deepEqual(planPoint(v),{x:8,z:5});
  p=describe(id,{...pose,motion:'away'},'scene',{}, {},'',p,now);
  assert(!(await read()).position);assert.doesNotMatch((await read()).text,/X=/);
 }
});
