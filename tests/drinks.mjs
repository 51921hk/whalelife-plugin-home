/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempDisposableSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createResidents} from '../residents.mjs';
import {createDialogue} from '../bridge-peer.ts';
import {createDaybook} from '../daybook.mjs';
import {drinkCounter} from '../drinks.mjs';
import {defaults} from '../web/routine-config.mjs';
import {companionClock,refreshment} from '../life/body-clock.mjs';
import {dispenser} from '../web/vending.mjs';
import {drinks} from '../web/drink-menu.mjs';

const noon=+new Date(2026,5,12,12),machine={x:dispenser.x,z:dispenser.z-1},here={x:3,z:8};
const pose=(x=3,z=9)=>({x,z,yaw:0,kind:'idle',motion:'idle',wear:{shoe:1,outfit:14}});
const buy=(id='cocoa',revision=0)=>({op:'buy',revision,id,player:machine});
const give=(resident='primary',revision=1)=>({op:'give',resident,revision,player:here});
async function room(t){
 t.mock.timers.enable({apis:['Date'],now:noon});
 const store=new Map(),tools={},peer=[],config={read:async k=>structuredClone(store.get(k)),save:async(k,v)=>store.set(k,structuredClone(v))};
 const ctx={signal:new AbortController().signal,config,effect(){},logger:{warn:assert.fail},web:{page(){},api(){}},
  sessions:{current:async()=>'active'},tools:{registerTransient:d=>tools[d.name]=d}};
 const job=()=>({current:()=>({events:[],changes:[],revision:1}),advance:()=>({}),policy:defaults});
 const state={energy:65,mood:66,sleep:'awake'};
 const dir=mkdtempDisposableSync(join(tmpdir(),'home-drink-'));t.after(()=>dir.remove());
 const guest={plan:job(),read:async()=>({revision:1,mode:'home',scale:1,shoe:1,outfit:7,exterior:2})};
 guest.vitals=companionClock(dir.path,guest.plan);
 const api=createResidents(ctx,{agenda:job(),load:()=>({...state}),connect(){},write(){},refreshment:()=>refreshment(state)},
  guest,{publish:async p=>peer.push(structuredClone(p))},()=>({revision:1,assets:[],items:[]}));
 await api.ready;
 const id='active',stamp=Date.now();let seq=0;
 const {owner}=await api.command({op:'enter',seq:++seq,id,stamp});
 const sample=(primary=pose(),companion=pose(4,9))=>api.command({id,owner,op:'sample',seq:++seq,primary,companion,hold:true,guestHold:true});
 const cmd=(order,extra)=>api.command({id,owner,op:'drink',seq:++seq,order,...extra});
 const today=async()=>(await tools.home_today.run({op:'today'},{id:'active',permission:'ask',channel:'web',personaId:'p'})).content.events;
 await sample();
 return {api,cmd,config,state,sample,peer,store,guest,today,dir};
}

test('Street machine • only the active window at the counter may buy, competing revisions spend once',async t=>{
 const {cmd,sample,api}=await room(t);
 const bad=[buy('other'),{...buy(),player:here},{...buy(),player:{x:null,z:32}},{...buy(),revision:undefined},give('primary',0)];
 for(const order of bad)assert.equal((await cmd(order)).ok,false);
 assert.equal((await cmd(buy(),{id:'dormant'})).ok,false);
 assert.equal((await cmd(buy(),{owner:-1})).ok,false);
 const race=await Promise.all([cmd(buy()),cmd(buy('corn'))]);
 assert.deepEqual(race.map(x=>x.ok),[true,false]);
 assert.equal(race[1].drink.held,'cocoa');
 assert.equal((await cmd(buy('coffee',1))).ok,false);
 assert.equal((await sample()).drink.held,'cocoa');
 const takeover=await api.command({id:'new',seq:1,op:'enter',stamp:Date.now(),takeover:true});
 assert.equal(takeover.drink.held,'cocoa');
 assert.equal((await cmd(give())).ok,false);
});
test('Self service • every drink can be opened at the machine or carried away and consumed without a recipient',async t=>{
 const {cmd,config,state,today}=await room(t);
 assert.equal(drinks.length,8);
 let revision=0;
 for(const {id} of drinks){
  const direct=await cmd({...buy(id,revision++),op:'sip'});
  assert(direct.ok);assert.equal(direct.drink.held,null);
  assert((await cmd(buy(id,revision++))).ok);
  const back=createDaybook({config});await back.init(noon);
  assert.equal(back.drink().held,id);
  const opened=await cmd({op:'sip',revision:revision++,player:here});
  assert.equal(opened.drink.held,null);assert.equal(opened.gift,undefined);
 }
 assert.equal(state.energy,65);
 assert.equal((await today()).filter(r=>r.type==='drink').length,0);
});
test('Delivery • no gifts through walls, to absent or sleeping residents, or across a stale scene',async t=>{
 const {cmd,sample}=await room(t);
 assert((await cmd(buy())).ok);
 for(const p of [null,pose(6,9),{...pose(),motion:'lie',kind:'bed',sleeping:true},{...pose(),kind:'wardrobe'}]){
  await sample(p);assert.equal((await cmd(give())).ok,false);
 }
 await sample(pose(6.9,8));
 assert.equal((await cmd({...give(),player:{x:7.4,z:8}})).ok,false);
 await sample();
 assert.equal((await cmd(give('unknown'))).ok,false);
 t.mock.timers.tick(5200);assert.equal((await cmd(give())).ok,false);
});
async function turn(read,receiver){
 let provider;
 const who=receiver?'guest':'host';
 const question='我带了什么？';
 const captured=Promise.withResolvers();
 const chat=createDialogue({signal:new AbortController().signal,sessions:{current:async()=>'active',
  registerContextProvider:fn=>{provider=fn},
  async enqueue(input){
   captured.resolve({input,context:await provider({channel:'plugin',sessionId:'active',personaId:who,text:question})});
   return '谢谢';
  }}},read,()=>who,receiver);
 const target={sessionId:'active',persona:who,follow:true};
 const {key}=await chat({op:'open'},target);
 assert.equal((await chat({op:'send',id:randomUUID(),key,text:question},target)).turn.state,'pending');
 const {input,context}=await captured.promise;
 assert.equal(input.text,question);assert.equal(input.permission,'off');
 return context;
}
test('Gift • recipient-only vitality, daily footprint and ephemeral in-room chat on both sides',async t=>{
 const {cmd,state,api,sample,today,peer,store,guest,dir}=await room(t);
 assert((await cmd(buy())).ok);
 const race=await Promise.all([cmd(give()),cmd(give())]);
 assert.deepEqual(race.map(x=>x.ok),[true,false]);
 assert.deepEqual(race[0].gift,{resident:'primary',id:'cocoa',at:noon,energy:67,mood:69});
 assert.equal((await today()).filter(r=>r.type==='drink'&&r.text.includes('热可可')).length,1);
 assert.equal(guest.vitals().mood,72);
 assert((await cmd(buy('peach',2))).ok);
 const given=await cmd(give('companion',3));
 assert(given.ok);assert.equal(given.drink.held,null);
 assert.equal(given.gift.energy,80);assert.equal(given.gift.mood,75);
 assert.equal(companionClock(dir.path,guest.plan)().mood,75);
 assert.equal(state.mood,69);
 assert.equal(store.get('home-daybook-v1.json').day.rows[1].filter(v=>v.type==='drink'&&v.text.includes('蜜桃气泡水')).length,1);
 const one=await turn(api.read,false),two=await turn(()=>peer.at(-1),true);
 assert.match(one,/街角买回的热可可/);assert.doesNotMatch(one,/蜜桃/);
 assert.match(two,/街角买回的蜜桃气泡水/);assert.doesNotMatch(two,/热可可/);
 const stale=peer.at(-1);t.mock.timers.tick(600000);
 assert.doesNotMatch(await turn(()=>stale,true),/蜜桃/);
 assert.equal((await sample()).expired,true);
 assert.deepEqual(refreshment({energy:99,mood:98}),{energy:100,mood:100});
});
test('Inventory • a failed save consumes nothing, owner changes and midnight clear the conversation hint only',async()=>{
 const store=new Map();let write=true;
 const config={read:async k=>structuredClone(store.get(k)),save:async(k,v)=>{if(!write)throw Error();store.set(k,structuredClone(v))}};
 const book=createDaybook({config}),late=+new Date(2026,5,12,23,59,59);
 await book.init(late);let owner='a';
 const counter=drinkCounter(book,()=>owner);
 const views=[{channel:'scene',roomId:'living',position:here,updatedAt:late}];
 assert((await counter.order(buy(),late)).ok);
 write=false;
 const rejected=await counter.order(give(),late,views,assert.fail);
 assert(!rejected.ok);assert.equal(rejected.drink.held,'cocoa');
 assert.equal(book.board({op:'today'},late,0).events.length,0);
 write=true;
 assert((await counter.order(give(),late,views,()=>({mood:90,energy:80}))).ok);
 assert.equal(counter.context(0,late).name,'热可可');
 owner='b';assert(!counter.context(0,late));
 owner='a';assert(!counter.context(0,late+1000));
 assert.equal(book.board({op:'today'},late,0).events.length,1);
});
