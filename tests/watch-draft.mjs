/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {livingPanel} from '../web/living-panel.mjs';

class Control extends EventTarget{
 value='';textContent='';dataset={};lines=[];
 setAttribute(k,v){this[k]=v} getAttribute(k){return this[k]} closest(){return this} querySelector(){return this} querySelectorAll(){return []}
 add(){} replaceChildren(){} matches(){return false} append(x){this.lines.push(x.textContent)} focus(){}
}
const flush=()=>new Promise(resolve=>setImmediate(resolve));
async function fixture(t){
 const nodes=new Map(),$=id=>{if(!nodes.has(id))nodes.set(id,new Control());return nodes.get(id)};
 const screen={state:'playing',source:'https://example.invalid/a.mp4',time:30},calls=[];
 let tick;
 const transport={send:()=>{throw Error('no response')}};
 const replacements={
  document:Object.assign(new EventTarget(),{createElement:()=>new Control(),getElementById:$}),window:new EventTarget(),
  Option:class {},localStorage:{getItem:()=>null},setInterval:fn=>{tick=fn},fetch:async(url,opts={})=>{
   if(url.endsWith('home-group'))return Response.json({prefs:{allow:[]},groups:[]});
   assert.equal(url,'./media-shelf');
   const cmd=opts.body&&JSON.parse(opts.body);
   if(cmd?.op==='line'){calls.push(cmd.text);return Response.json(await transport.send())}
   return Response.json({items:[],talk:{enabled:true,mode:'quiet',people:'primaryResident'}});
  }
 };
 replacements.window.parent=replacements.window;
 for(const [key,value] of Object.entries(replacements)){
  const prev=Object.getOwnPropertyDescriptor(globalThis,key);
  Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});
  t.after(()=>{if(prev)Object.defineProperty(globalThis,key,prev);else delete globalThis[key]});
 }
 const person={media:()=>screen,mediaAvailable(){},sample:()=>({companion:true,motion:'sit',transfer:1}),
  info:()=>({intent:{type:'watch'}}),joinTV:()=>true,leaveTV(){},destination(){}};
 const tv={describe:()=>({...screen}),roomView(){},observation:()=>({version:1,frames:[]}),observe(){},checkAudience(){}};
 livingPanel(person,tv,()=>({player:{seat:'sofa',stage:'seated'},joinView(){},leaveView(){}}));
 await flush();$('film-join').onclick();
 assert.equal($('watch-chat').hidden,false);
 const input=$('watch-input'),recover=$('watch-recover'),status=$('watch-status');
 const ask=async text=>{input.value=text;$('watch-say').onsubmit({preventDefault(){}});await flush()};
 return {$,input,recover,status,ask,calls,transport,screen,tick};
}
test('Uncertain watch delivery keeps a manual recovery action, never a second request',async t=>{
 const {ask,calls,input,recover,status,$}=await fixture(t);
 await ask('  这一幕怎么了？  ');
 assert.deepEqual(calls,['这一幕怎么了？']);assert.equal(input.value,'');
 assert.match(status.textContent,/核对/);assert.equal(recover.hidden,false);
 $('watch-fold').onclick();$('watch-fold').onclick();
 recover.onclick();assert.equal(input.value,'  这一幕怎么了？  ');
 assert.equal(recover.hidden,true);assert.equal(calls.length,1);
});
test('A new draft blocks recovery without losing either question, including an empty reply',async t=>{
 const {ask,calls,input,recover,transport,status}=await fixture(t);
 transport.send=()=>{input.value='正在输入';return {line:''}};
 await ask('原问题');recover.onclick();
 assert.equal(input.value,'正在输入');assert.match(status.textContent,/正在输入/);assert.equal(recover.hidden,false);
 input.value='';recover.onclick();assert.equal(input.value,'原问题');assert.deepEqual(calls,['原问题']);
});
test('Unready playback and explicit refusals preserve the editable watch input',async t=>{
 const {screen,transport,ask,calls,input,recover,$}=await fixture(t);
 screen.time=0;await ask('还没开始');assert.equal(input.value,'还没开始');assert.deepEqual(calls,[]);
 screen.time=35;
 for(const key of ['busy','skipped','unavailable','offline']){
  transport.send=()=>({[key]:true});
  await ask('保留我');assert.equal(input.value,'保留我');assert.equal(recover.hidden,true);
 }
 transport.send=()=>({line:'收到了'});await ask('正常提交');
 assert.equal(input.value,'');assert.equal(recover.hidden,true);assert.equal(calls.length,5);
 assert.match($('watch-lines').lines.at(-1),/收到了/);
});
test('Leaving or changing films discards watch recovery, including a late response',async t=>{
 const {ask,input,recover,transport,screen,$,tick}=await fixture(t);
 await ask('节目一');assert.equal(recover.hidden,false);
 screen.source='https://example.invalid/b.mp4';await tick();
 assert.equal(recover.hidden,true);assert.equal(input.value,'');
 $('film-join').onclick();let finish;
 transport.send=()=>new Promise(resolve=>finish=resolve);
 await ask('节目二');$('watch-leave').onclick();$('film-join').onclick();
 finish({skipped:true});await flush();recover.onclick();
 assert.equal(input.value,'');assert.equal(recover.hidden,true);
});
