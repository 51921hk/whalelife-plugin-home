/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {mediaRoutes} from '../living-media.mjs';
import {livingPanel} from '../web/living-panel.mjs';
import {livingPlayer} from '../web/living-player.mjs';
import {television} from '../web/television.mjs';
import {videoSource} from '../web/device.mjs';

const flush=()=>new Promise(resolve=>setImmediate(resolve));
const a='https://example.test/a.mp4',b='https://example.test/b.mp4';
class Element extends EventTarget{
 style={};
 dataset={};value='';files=[];children=[];textContent='';currentTime=0;readyState=4;videoWidth=20;textTracks=[];paused=true;duration=200;
 setAttribute(){} removeAttribute(){} hasAttribute(){return false} toggleAttribute(){} contains(){return false}
 matches(){return !!this.modal} show(){this.open=true} showModal(){this.open=this.modal=true} close(){this.open=this.modal=false}
 querySelector(){return this} closest(){return this} querySelectorAll(){return []} append(...arr){this.children.push(...arr)}
 add(v){this.append(v)} replaceChildren(...arr){this.children=arr;this.value=arr[0]?.value||''}
 remove(){} reset(){} focus(){} pause(){this.paused=true} load(){}
 emit(name){this.dispatchEvent(new Event(name))}
 async play(){this.paused=false;this.emit('play')}
}
// A real shelf route, panel and player. Only transport, storage and DOM are in memory.
async function fixture(t,items=[]){
 const original=new Map(['window','document','Option','localStorage','sessionStorage','indexedDB','setInterval','fetch'].map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
 const set=(k,value)=>Object.defineProperty(globalThis,k,{value,writable:true,configurable:true});
 const elements=new Map(),$=id=>{if(!elements.has(id))elements.set(id,new Element());return elements.get(id)};
 set('window',new EventTarget());window.parent=window;
 set('document',Object.assign(new EventTarget(),{hidden:false,body:new Element(),documentElement:new Element(),createElement:()=>new Element(),getElementById:$}));
 document.documentElement.dataset.homeState='ready';
 set('Option',class{constructor(text,value){Object.assign(this,{text,value})}});
 const storage=new Map();
 set('localStorage',{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)});
 set('sessionStorage',localStorage);
 const timers=[];set('setInterval',fn=>timers.push(fn));
 const config={items,talk:{enabled:false,mode:'sometimes',seconds:90}},signal=new AbortController().signal;
 const key='living-media-v1.json',requests=[],writes=[];
 let route,joined=0;
 const net={run:(_,send)=>send()};
 mediaRoutes({config:{read:k=>k===key?structuredClone(config):null,save:(k,v)=>Object.assign(config,structuredClone(v))},
  web:{api:(_,fn)=>route=fn,page(){}},signal});
 set('fetch',async(url,options={})=>{
  if(url.startsWith('./bili-videos'))return Response.json({cards:[],more:false});
  if(url!=='./media-shelf')throw Error('offline');
  const cmd=options.body?JSON.parse(options.body):{op:'read'};
  requests.push(cmd);
  return net.run(cmd,async()=>{
   let status,result;
   const req={method:options.method||'GET',headers:{'content-type':'application/json'},url,
    async *[Symbol.asyncIterator](){if(options.body)yield Buffer.from(options.body)}};
   await route(req,{writeHead:code=>status=code,end:s=>result=Response.json(JSON.parse(s),{status})},{signal});
   return result;
  });
 });
 const tv=television({available:()=>false,in3D:()=>true,restore(){},write(cmd){writes.push(cmd);return true}});
 const item={id:'tv',assetId:'screen'},asset={id:'screen',name:'电视'};
 tv.sync({items:[item],assets:[asset]});tv.residentSeats=()=>2;
 t.after(()=>{
  $('tv-off').onclick();
  for(const [k,v] of original){if(v)Object.defineProperty(globalThis,k,v);else delete globalThis[k]}
 });
 const sofa={player:{seat:'sofa',stage:'seated'},joinView(){},leaveView(){}};
 const person={mediaAvailable(){},media:()=>({power:true,state:tv.describe().state}),sample(){},info:()=>({intent:joined?{type:'watch'}:null}),
  destination(){},joinTV(){joined++;return true},leaveTV(){}};
 livingPanel(person,tv,()=>sofa);
 await flush();
 const add=()=>$('film-form').onsubmit({preventDefault(){},currentTarget:$('film-form')});
 const submit=value=>{$('tv-source').value=value;$('tv-form').onsubmit({preventDefault(){}})};
 return {$,config,net,requests,writes,add,submit,tick:()=>timers[0](),joins:()=>joined,open:()=>tv.inspect(item,asset)};
}

test('Local files roll back after rejected writes and reconcile ambiguous commits without merging names',async t=>{
 const {$,config,net,add,requests}=await fixture(t);
 const files=new Map();
 Object.defineProperty(globalThis,'indexedDB',{configurable:true,value:{open(){
  const req={result:{transaction(){
   const tx={objectStore:()=>({get:key=>({result:files.get(key)}),put:(v,k)=>files.set(k,v),delete:k=>files.delete(k)})};
   queueMicrotask(()=>tx.oncomplete());return tx;
  }}};
  queueMicrotask(()=>req.onsuccess());return req;
 }}});
 const pick=text=>$('film-file').files=[new File([text],'demo.mp4')];
 pick('first');
 net.run=(cmd,send)=>{if(cmd.op==='add')throw Error('before');return send()};
 await add();await add();
 assert.equal(files.size,0);assert.equal(config.items.length,0);
 config.items=Array.from({length:160},(_,i)=>({source:a+'?n='+i}));
 await add();assert.equal($('film-note').textContent,'片单已满');assert.equal(files.size,0);
 config.items=[];
 net.run=async(cmd,send)=>{const res=await send();if(cmd.op==='add')throw Error('lost reply');return res};
 await add();
 assert.equal(files.size,1);assert.equal(config.items.length,1);
 assert.equal($('film-note').textContent,'已加入片单');
 const first=config.items[0].source;
 assert.equal(await files.get(first).text(),'first');
 pick('other');
 let cut=false;
 net.run=async(cmd,send)=>{
  if(cut)throw Error('offline');
  const res=await send();
  if(cmd.op==='add'){cut=true;throw Error('lost reply')}
  return res;
 };
 await add();
 assert.equal(files.size,2);assert.match($('film-note').textContent,/核对/);
 net.run=(_,send)=>send();
 await Promise.all([add(),add()]);
 const ids=requests.filter(x=>x.op==='add').map(x=>x.source);
 assert.equal(ids.length,5);assert.equal(ids.at(-1),ids.at(-2));
 assert.equal(config.items.length,2);assert.notEqual(config.items[1].source,first);
 assert.equal(await files.get(config.items[1].source).text(),'other');
 pick('not committed');
 net.run=(cmd,send)=>{if(cmd.op==='add')cut=true;if(cut)throw Error('offline');return send()};
 cut=false;await add();assert.equal(files.size,3);
 net.run=(_,send)=>send();
 $('tv-dialog').emit('home:tv-panel');await flush();
 assert.equal(files.size,2);assert.equal(config.items.length,2);
 await $('film-delete').onclick();await $('film-delete').onclick();
 assert.equal(files.size,0);assert.equal(config.items.length,0);
});

test('A delayed shelf query cannot mask an add or restore a deleted item',async t=>{
 const {$,net,add}=await fixture(t);
 for(const insert of [true,false]){
  let release;
  net.run=async(cmd,send)=>{
   const res=await send();
   if(cmd.op==='read')return new Promise(resolve=>release=()=>resolve(res));
   return res;
  };
  $('tv-dialog').emit('home:tv-panel');await flush();
  if(insert){$('film-url').value=a;await add()}else await $('film-delete').onclick();
  release();await flush();
  assert.equal($('film-list').value,insert?a:'');assert.equal($('film-play').disabled,!insert);
 }
});

test('An old progress request cannot undo completion, but an intentional replay can',async t=>{
 const {net,config}=await fixture(t,[{source:a}]);
 let video,release;
 const player=livingPlayer({append:v=>video=v},()=>{},()=>{});
 await player.load(videoSource(a),true,false,'session');
 net.run=(cmd,send)=>cmd.position===198?new Promise(resolve=>release=()=>resolve(send())):send();
 const step=n=>{video.currentTime=n;video.emit('timeupdate')};
 step(197);step(198);
 video.ended=video.paused=true;video.currentTime=200;video.emit('ended');await flush();
 assert.equal(config.items[0].finished,true);
 release();await flush();assert.equal(config.items[0].position,200);assert.equal(config.items[0].finished,true);
 video.ended=false;await video.play();step(1);step(2);await flush();
 assert.equal(config.items[0].position,2);assert.equal(config.items[0].finished,false);
 player.clear();await flush();
});

test('A channel change cancels the old pending invitation before the next tap',async t=>{
 const {$,open,submit,tick,joins}=await fixture(t,[{source:a},{source:b}]);
 open();await flush();$('film-join').onclick();await flush();await tick();
 assert.equal($('film-join').textContent,'取消等待');
 submit(b);await flush();
 const v=$('tv-screen').children.at(-1);
 for(const n of [1,2]){v.currentTime=n;v.emit('timeupdate')}
 await tick();assert.equal(joins(),0);assert.equal($('film-join').textContent,'邀请住户陪看');
 $('film-join').onclick();assert.equal(joins(),1);
});

test('Search result links keep the Bilibili keyword and page; video addresses still tune',async t=>{
 const {$,open,submit,writes}=await fixture(t);
 open();$('tv-web').onclick();await flush();
 submit('https://search.bilibili.com/all?keyword=film&page=2');
 assert.equal(writes.at(-1).type,'tv-mode');assert.equal(writes.at(-1).keyword,'film');assert.equal(writes.at(-1).page,2);
 const count=writes.length;
 submit('https://search.bilibili.com/all?keyword=film&page=500');
 assert.equal(writes.length,count);
 submit(a);await flush();assert.equal(writes.at(-1).type,'tv-tune');assert.equal(writes.at(-1).video,a);
});

test('A search URL saved by an earlier version can be removed without dropping other entries',async t=>{
 const source='https://search.bilibili.com/all?keyword=film&page=2';
 const {$,config}=await fixture(t,[{source},{source:a}]);
 assert.equal(videoSource(source),null);
 await $('film-delete').onclick();
 assert.deepEqual(config.items,[{source:a}]);
});
