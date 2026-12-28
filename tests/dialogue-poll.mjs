/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as tick} from 'node:timers/promises';
import {installDialogue} from '../web/dialogue.mjs';
import {phoneLayout} from '../web/home-runtime.mjs';

class Element extends EventTarget{
 constructor(id){
  super();this.id=id;this.hidden=id==='home-chat';this.style={};this.classList={toggle(){}};
  this.textContent=this.value='';this.children=[];this.scrollHeight=this.clientHeight=25;
 }
 setAttribute(){}
 focus(){}
 click(){if(!this.disabled)this.onclick?.()}
 append(...nodes){for(const node of nodes){node.parentElement=this;this.children.push(node)}}
 replaceChildren(...nodes){this.children=[];this.append(...nodes)}
 remove(){if(this.parentElement)this.parentElement.children=this.parentElement.children.filter(el=>el!==this)}
}
async function setup(t,onPoll,viewport){
 t.mock.timers.enable({apis:['setTimeout']});
 const nodes=new Map(),calls=[],spoken=[];
 const $=id=>{if(!nodes.has(id))nodes.set(id,new Element(id));return nodes.get(id)};
 const before={window:globalThis.window,document:globalThis.document};
 globalThis.window=new EventTarget();
 globalThis.document=Object.assign(new EventTarget(),{getElementById:$,hidden:false,createElement:()=>new Element()});
 t.after(()=>{
  window.dispatchEvent(new Event('home:suspend'));
  for(const [k,v] of Object.entries(before))if(v===undefined)delete globalThis[k];else globalThis[k]=v;
 });
 let turn,queries=0;
 t.mock.method(globalThis,'fetch',async(url,opt)=>{
  const cmd=JSON.parse(opt.body);
  calls.push(cmd.op);
  if(cmd.op==='send')turn={id:cmd.id,text:cmd.text,state:'pending'};
  if(cmd.op==='stop')turn={...turn,state:'stopped'};
  const result=cmd.op==='poll'?onPoll(turn,++queries):{key:'session',turn};
  return {ok:true,json:async()=>result};
 });
 document.addEventListener('home:spoken',e=>spoken.push(e.detail));
 if(viewport){
  window.visualViewport=viewport;
  window.matchMedia=query=>({matches:query===phoneLayout});
  $('home-chat').style.setProperty=function(name,value){this[name]=value};
 }
 installDialogue(()=>({stage:'seated'}));
 $('dialogue-open').click();await tick();
 const input=$('talk-input');
 function enter(){
  const e=Object.assign(new Event('keydown',{cancelable:true}),{key:'Enter'});
  Object.defineProperty(e,'target',{value:input});$('home-chat').dispatchEvent(e);
 }
 input.value='在做什么？';enter();await tick();
 const advance=async()=>{t.mock.timers.tick(240);await tick()};
 return {$,calls,spoken,input,enter,advance};
}

test('Repeated Enter and submit preserve the active reply and the next draft',async t=>{
 const {$,calls,spoken,input,enter,advance}=await setup(t,(turn,n)=>({
  turn:{...turn,state:n===1?'pending':'done',answer:n===1?'正在':'正在看电视。'}
 }));
 enter();await advance();
 assert.deepEqual(calls,['open','send','poll']);
 input.value='好看吗？';input.oninput();enter();$('talk-form').onsubmit({preventDefault(){}});
 await advance();await advance();
 assert.deepEqual(calls,['open','send','poll','poll']);
 assert.deepEqual(spoken,[{resident:'primary',text:'正在看电视。'}]);
 assert.equal(input.value,'好看吗？');
 assert.ok($('talk-stop').hidden&&!$('talk-send').disabled);
});

test('A stale poll cannot reset the current session after Stop',async t=>{
 const late=Promise.withResolvers();
 const {$,calls,spoken,input,enter,advance}=await setup(t,()=>late.promise);
 await advance();$('talk-stop').click();await tick();
 late.resolve({changed:true});await tick();await advance();
 assert.equal($('talk-state').textContent,'已停止回复');
 assert.equal(input.disabled,false);
 input.value='下一句';enter();await tick();
 assert.deepEqual(calls,['open','send','poll','stop','send']);
 assert.deepEqual(spoken,[]);
});

test('Minimizing and reopening a first-person reply keeps exactly one poll chain',async t=>{
 const {$,calls,spoken,advance}=await setup(t,turn=>({turn:{...turn,state:'done',answer:'在呢。'}}));
 $('talk-hide').click();$('dialogue-open').click();$('talk-hide').click();
 await advance();await advance();
 assert.deepEqual(calls,['open','send','poll']);
 assert.deepEqual(spoken,[{resident:'primary',text:'在呢。'}]);
 assert.equal($('home-chat').hidden,true);
});

test('手机对话遵循主界面的横屏条件，键盘抬起和收回时保留草稿',async t=>{
 const viewport=Object.assign(new EventTarget(),{scale:1,offsetTop:0,height:540});
 const {$,input,calls}=await setup(t,turn=>({turn}),viewport);
 const {style}=$('home-chat');
 assert.equal(style['--chat-height'],'540px');
 input.value='晚点一起看电影';input.oninput();
 viewport.height=210;viewport.dispatchEvent(new Event('resize'));
 viewport.offsetTop=70;viewport.dispatchEvent(new Event('scroll'));
 assert.equal(style['--chat-height'],'210px');
 assert.equal(style['--chat-top'],'70px');
 viewport.scale=2;viewport.height=105;viewport.dispatchEvent(new Event('resize'));
 assert.equal(style['--chat-height'],'210px');
 Object.assign(viewport,{scale:1,offsetTop:0,height:540});
 viewport.dispatchEvent(new Event('resize'));
 assert.equal(style['--chat-top'],'0px');
 assert.equal(style['--chat-height'],'540px');
 assert.equal(input.value,'晚点一起看电影');
 assert.deepEqual(calls,['open','send']);
});
