/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createDaybook} from '../daybook.mjs';

const now=Date.now();
function storage(){
 let saved;
 return {config:{read:async()=>structuredClone(saved),save:async(k,v)=>{saved=structuredClone(v)}}};
}
test('A lost note response can be retried across restart, then identical words may be posted again',async()=>{
 const ctx=storage(),cmd={op:'reply',text:'一起散步',requestId:randomUUID()};
 const first=createDaybook(ctx);await first.init(now);
 const result=first.board(cmd,now);await first.save();
 const next=createDaybook(ctx);await next.init(now+1);
 const repeated=next.board(cmd,now+1);
 assert.deepEqual(repeated,result);
 assert.equal(repeated.notes.length,1);assert.equal(repeated.notesRevision,1);
 assert(!JSON.stringify(result).includes(cmd.requestId));
 assert.throws(()=>next.board({...cmd,text:'不同内容'},now+2),/已变化/);
 assert.throws(()=>next.board({...cmd,requestId:'bad'},now+2),/无效/);
 const another=next.board({...cmd,requestId:randomUUID()},now+2);
 assert.equal(another.notes.length,2);
 assert.notEqual(another.notes[0].id,another.notes[1].id);
 assert.equal(next.board({op:'reply',text:cmd.text},now+3).notes.length,3);
});
test('Reply retries keep the original parent, never undo a clear or store a hidden copy of a note',async()=>{
 const ctx=storage(),book=createDaybook(ctx);await book.init(now);
 const parent=book.board({op:'reply',text:'好吗'},now).notes[0];
 const cmd={op:'reply',noteId:parent.id,text:'一起去看月亮',requestId:randomUUID()};
 const result=book.board(cmd,now+1);
 assert.equal(book.board(cmd,now+2).notes.length,2);
 assert.equal(result.notes[0].replyTo,parent.id);
 assert.throws(()=>book.board({...cmd,noteId:undefined},now+2),/已变化/);
 book.board({op:'clear',revision:result.notesRevision},now+3);
 await book.save();
 assert(!JSON.stringify(await ctx.config.read()).includes(cmd.text));
 assert.throws(()=>book.board(cmd,now+4),/已被清除/);
 assert.equal(book.board({op:'notes'},now+4).notes.length,0);
});
test('Only the 64 most recent web receipts persist, without leaking to residents',async()=>{
 const ctx=storage(),book=createDaybook(ctx);await book.init(now);
 for(let i=0;i<80;i++)book.board({op:'reply',text:'便签 '+i,requestId:randomUUID()},now+i);
 await book.save();
 const db=await ctx.config.read();
 assert.equal(db.noteReceipts.length,64);assert.equal(db.notes.length,32);
 assert.deepEqual(Object.keys(db.noteReceipts[0]).sort(),['id','key']);
 assert(!JSON.stringify(book.board({op:'notes'},now+90,0)).includes(db.noteReceipts[0].key));
});

// Hide the document so this test exercises the actual entry/parking logic
// without booting a renderer. Run the stale heartbeat before its storage event.
async function httpTab(t,initial=null){
 const key='whalelife-home-instance-v1',els=new Map(),queue=[];
 let holder=initial,poll;
 const page={dataset:{}},element=k=>{if(!els.has(k))els.set(k,{});return els.get(k)};
 const stubs={
  document:{documentElement:page,hidden:true,getElementById:element,querySelectorAll:()=>[],addEventListener(){}},
  window:new EventTarget(),navigator:{},history:{},location:{hash:''},BroadcastChannel:undefined,
  sessionStorage:{getItem:()=>null},localStorage:{
   getItem:k=>k===key?holder:null,setItem:(k,s)=>{if(k===key)holder=s},removeItem:k=>{if(k===key)holder=null}},
  fetch:async()=>({ok:true,json:async()=>({occupied:false})}),
  setInterval:fn=>{poll=fn;return 1},clearInterval(){},
  setTimeout:fn=>{queue.push(fn);return queue.length}
 };
 stubs.window.parent=stubs.window;
 for(const [k,value] of Object.entries(stubs)){
  const prev=Object.getOwnPropertyDescriptor(globalThis,k);
  Object.defineProperty(globalThis,k,{configurable:true,writable:true,value});
  t.after(()=>{if(prev)Object.defineProperty(globalThis,k,prev);else delete globalThis[k]});
 }
 await import('../web/entry.mjs?case='+randomUUID());
 return {page,element,poll,get:()=>holder,set:s=>holder=s,
  async settle(){assert(queue.length);queue.shift()();await new Promise(setImmediate)}};
}
test('HTTP heartbeat does not overwrite a takeover while the storage event is queued',async t=>{
 const tab=await httpTab(t);
 await tab.settle();assert.equal(tab.page.dataset.homeState,'loading');
 const next=JSON.stringify({id:'new',at:Date.now()});
 tab.set(next);tab.poll();
 assert.equal(tab.get(),next);assert.equal(tab.page.dataset.homeState,'sleeping');
});
test('An explicit HTTP transfer can finish when a late heartbeat clears the first claim',async t=>{
 const tab=await httpTab(t,JSON.stringify({id:'old',at:Date.now()}));
 assert.equal(tab.page.dataset.homeState,'sleeping');
 tab.element('home-restore').onclick();
 const id=JSON.parse(tab.get()).id;
 tab.set(null);await tab.settle();await tab.settle();
 assert.equal(JSON.parse(tab.get()).id,id);assert.equal(tab.page.dataset.homeState,'loading');
});
test('A later explicit takeover wins without the losing tab repeatedly claiming ownership',async t=>{
 const tab=await httpTab(t,JSON.stringify({id:'old',at:Date.now()}));
 tab.element('home-restore').onclick();
 const next=JSON.stringify({id:'other',at:Date.now()});
 tab.set(next);await tab.settle();tab.poll();
 assert.equal(tab.get(),next);assert.equal(tab.page.dataset.homeState,'sleeping');
});
