/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Bone} from '../web/vendor/three.mjs';
import {motionPlayer,notifyMotions} from '../web/custom-motion.mjs';
import {openFittingRoom} from '../web/fitting-room.mjs';

// Exercise list(), switching roles in the same dialog, and the live wear event.
class Element extends EventTarget{
 nodes=new Map();children=[];dataset={};classList={toggle(){}};
 setAttribute(){}
 querySelector(key){
  if(!this.nodes.has(key))this.nodes.set(key,new Element());
  return this.nodes.get(key);
 }
 querySelectorAll(key){return key==='.fr-item'?this.querySelector('.fr-items').children.slice(-1):[]}
 get lastChild(){return this.querySelector('last')}
 append(child){this.children.push(child)}
 replaceChildren(...items){this.children=items}
 showModal(){this.open=true}
}
test('fitting captions follow the resident selected in the dialog for clothes, shoes and sleep changes',async t=>{
 const config={models:[],closets:{}};
 for(const key of ['a:default','b:default']){
  const items=['outfit','shoe'].map((kind,i)=>({id:key+kind,kind,name:kind,enabled:true,version:1,slot:i?2:14}));
  config.closets[key]={items,outfit:items[0].id,shoe:items[1].id};
 }
 const dom=new EventTarget();
 dom.createElement=()=>new Element();dom.body=new Element();
 globalThis.document=dom;globalThis.window=new EventTarget();
 t.after(()=>{delete globalThis.document;delete globalThis.window});
 t.mock.method(globalThis,'fetch',async url=>{
  assert.equal(url,'./household');return {ok:true,json:async()=>config};
 });
 const day={outfit:7,shoe:1},night={outfit:10,shoe:-1};
 let guestAsleep=true;
 const sample=(guest=false)=>guest===guestAsleep?night:day;
 await openFittingRoom(true,()=>{},sample,guest=>sample(guest)===night?'10/-1':'7/1');
 const dialog=dom.body.children[0];
 const click=dataset=>dialog.onclick({target:{closest:()=>({dataset})}});
 const label=()=>dialog.querySelector('.fr-items').children.at(-1).querySelector('small').textContent.split(' · ')[0];
 const selected='已选用',pending='待载入 / 等待重试';
 for(const kind of ['outfit','shoe']){
  click({kind});assert.equal(label(),selected);
  guestAsleep=false;dom.dispatchEvent(new Event('home:wear-visible'));
  assert.equal(label(),pending);
  click({role:'main'});assert.equal(label(),selected);
  guestAsleep=true;dom.dispatchEvent(new Event('home:wear-visible'));
  assert.equal(label(),pending);
  click({role:'guest'});assert.equal(label(),selected);
 }
});

const tick=()=>new Promise(resolve=>setImmediate(resolve));
function actor(){
 const arm=new Bone(),stage={dataset:{}};
 const draw=motionPlayer({bones:new Map([['RightArm',arm]])},stage,()=>{});
 return {arm,stage,frame(t,changes={}){
  arm.quaternion.identity();
  return draw({motionId:'a',motion:'idle',activityToken:'first',...changes},t);
 }};
}
function library(t){
 const clip={duration:2,tracks:[{joint:'RightArm',times:[0,1,2],rotations:[0,0,0,1,0,0,Math.sin(.5),Math.cos(.5),0,0,0,1]}]};
 const items=new Map(['a','b'].map(id=>[id,{id,name:id,category:'standing',loop:false}]));
 t.mock.method(globalThis,'fetch',async url=>{
  const item=items.get(new URL(url,'https://home.test').searchParams.get('id'));
  return {ok:true,json:async()=>item?structuredClone({item,clip}):{item:null,clip:null}};
 });
 notifyMotions();t.after(notifyMotions);
 return items;
}
test('a library refresh cannot replay a completed one-shot, and a new activity can',async t=>{
 const items=library(t),{frame,stage}=actor();
 assert.equal(frame(0),false);await tick();
 assert.equal(frame(100),true);assert.equal(frame(2100),false);
 items.get('b').name='renamed';notifyMotions();
 assert.equal(frame(2300),false);await tick();
 assert.equal(frame(2400),false);assert.equal(frame(3400),false);
 assert.equal(stage.dataset.customMotion,undefined);
 assert.equal(frame(3500,{activityToken:'second'}),true);
 assert.equal(stage.dataset.customMotion,'a');
});
test('a shared motion keeps independent clocks, honours playback edits and stops on deletion',async t=>{
 const items=library(t),older=actor(),newer=actor();
 older.frame(0);await tick();
 assert.equal(older.frame(100),true);
 assert.equal(newer.frame(1700),true);
 notifyMotions();
 assert.equal(older.frame(1800),false);await tick();
 assert.equal(older.frame(2700),false);assert.equal(newer.frame(2700),true);
 assert.ok(Math.abs(newer.arm.rotation.z-1)<1e-5);
 items.get('a').loop=true;notifyMotions();
 older.frame(2800);await tick();
 assert.equal(older.frame(2900),true);assert.equal(older.frame(5800),true);
 items.get('a').loop=false;notifyMotions();
 older.frame(6000);await tick();
 assert.equal(older.frame(6100),true);assert.equal(older.frame(8100),false);
 assert.equal(older.frame(8200,{motionId:'b'}),false);await tick();
 assert.equal(older.frame(8300,{motionId:'b'}),true);
 items.delete('b');notifyMotions();
 assert.equal(older.frame(8400,{motionId:'b'}),false);await tick();
 assert.equal(older.frame(8500,{motionId:'b'}),false);
 assert.equal(older.stage.dataset.customMotion,undefined);
});
