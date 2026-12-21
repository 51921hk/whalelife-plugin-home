/*! SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {strict as assert} from 'node:assert';
import {Readable} from 'node:stream';
import {livingPlayer,pauseMemory} from '../web/living-player.mjs';
import {editingBlocked} from '../web/furniture.mjs';
import {videoSource} from '../web/device.mjs';
import {televisionWitness} from '../web/resident-agenda.mjs';
import {chooseFilm} from '../web/living-panel.mjs';
import {mediaRoutes} from '../living-media.mjs';

const bv=videoSource('BV1B7411m7LV');
assert.equal(videoSource(bv.page+'?p=2').part,2);
assert.equal(videoSource('https://www.bilibili.com/bangumi/play/ep123').episode,'123');
assert.equal(videoSource('javascript:alert(1)'),null);
assert.equal(videoSource('file:///local.mp4'),null);
const witness=televisionWitness(()=>{}),room={id:'tv',session:'a',video:bv.page,mode:'video',startedAt:123};
witness.room(room);
witness.report({...room,state:'playing',session:'stale'});
assert.equal(witness.read().state,'ready');
for(const state of ['playing','waiting','paused','playing','ended','error']){
 witness.report({...room,state});assert.equal(witness.read().state,state);
}
witness.room(null);witness.report({...room,state:'playing'});assert.equal(witness.read().state,'off');

const source='https://example.test/video.mp4',signal=new AbortController().signal;
let route,book,evidence;
mediaRoutes({signal,web:{api(){},page:(p,h)=>route=h},config:{read:async()=>structuredClone(book),save:async(k,v)=>book=structuredClone(v)},
 sessions:{current:async()=>current,enqueue:async options=>{
  evidence=options;
  if(stale)current='switched';
  assert.equal(await options.beforeRun(),!stale);
  if(stale)throw Error('会话已切换');
  return fullReply;
 }}}); 
const fullReply='保留原始换行与标点。\n'.repeat(50);
let current='current',stale=false;
async function post(cmd,expected=200){
 const r=Object.assign(Readable.from([Buffer.from(JSON.stringify(cmd))]),{method:'POST',headers:{'content-type':'application/json'}});
 let result;await route(r,{writeHead:n=>assert.equal(n,expected),end:b=>result=JSON.parse(b)},{signal});return result;
}
await post({op:'add',source,title:'测试',episode:'第 5 集'});
await post({op:'progress',source,position:42.1});
await post({op:'add',source:bv.page,title:'下集'});
assert.equal(chooseFilm(book.items,()=>0).item.source,source);
assert.equal(chooseFilm(book.items,()=>.9).item.source,bv.page);
await post({op:'progress',position:99,source,ended:true});
assert.equal(chooseFilm(book.items).item.source,bv.page);
await post({op:'talk',enabled:true,mode:'custom',seconds:2},400);
await post({op:'talk',enabled:true,mode:'custom',seconds:37});
const playback={op:'line',title:'测试',episode:'第 5 集',intro:'降雨的周末',cue:'窗外下起雨',time:42.1,duration:600,state:'playing',together:true,source};
await post({...playback,state:'paused'},503);
const first=await post(playback);assert.equal(first.line,fullReply);
assert.equal(evidence.sessionId,current);assert.equal(evidence.persona,undefined);
assert(!('max_tokens' in evidence));assert.equal(evidence.permission,'off');
for(const key of ['（陪看：','一起','第 5 集','降雨的周末','00:00:42','窗外下起雨'])assert(evidence.text.includes(key));
assert((await post(playback)).skipped);
await post({op:'talk',enabled:true,mode:'quiet',seconds:37});assert((await post(playback)).skipped);
assert.equal((await post({...playback,text:'到哪了？'})).line,fullReply);assert(evidence.text.endsWith('到哪了？'));
await post({op:'talk',enabled:false,mode:'quiet',seconds:37});assert((await post({...playback,text:'测试'})).skipped);
await post({op:'talk',enabled:true,mode:'quiet',seconds:37});stale=true;await post({...playback,text:'已换会话'},503);
assert.equal(book.talk.seconds,37);
console.log('TV gating, resume, completed episode, next episode, chat settings and context passed.');

// Keyboard ownership follows the modal, not power or video state.
const dialog=(id,docked)=>({id,hasAttribute:attr=>attr==='data-room'&&docked});
const docked=dialog('tv-dialog',true),modal=dialog('tv-dialog',false);
const blocks=(dialogs,focused=false)=>editingBlocked({querySelectorAll:q=>q==='dialog[open]'?dialogs:[],activeElement:{closest:()=>focused}});
assert(!blocks([]));assert(!blocks([docked]));assert(blocks([modal]));
assert(blocks([docked],true));assert(blocks([docked,dialog('another',false)]));

// Recreate a native player with a deliberately stale shelf progress value.
const values=new Map();
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
 getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)}});
globalThis.window=new EventTarget();
globalThis.fetch=async()=>({ok:true,json:async()=>({items:[{source,position:1}]})});
let element,plays=0;
class TestVideo extends EventTarget{
 paused=true;currentTime=0;duration=36;readyState=3;videoWidth=100;textTracks=[];
 emit(type){this.dispatchEvent(new Event(type))}
 set src(url){this.emit('loadedmetadata')}
 async play(){plays++;this.paused=false;this.emit('play')}
 pause(){this.paused=true;this.emit('pause')}
 removeAttribute(){} load(){} remove(){}
}
globalThis.document={createElement:()=>new TestVideo()};
const makePlayer=()=>livingPlayer({append:v=>{element=v}},()=>{},()=>{});
const stream={kind:'url',page:source};
const firstPlayer=makePlayer();await firstPlayer.load(stream,true,false,'session1');
element.currentTime=2.125; element.pause();element.currentTime=3.4567;element.emit('seeked');
firstPlayer.clear();
assert(!pauseMemory('session2',source).read());assert(!pauseMemory('session1','elsewhere').read());
const secondPlayer=makePlayer();await secondPlayer.load(stream,true,true,'session1');
element.emit('waiting');element.emit('seeked');element.emit('timeupdate');
assert.equal(plays,1);assert(element.paused);assert.equal(element.currentTime,3.4567);
assert.equal(secondPlayer.describe().state,'paused');
await element.play();assert.equal(plays,2);assert(!pauseMemory('session1',source).read());
secondPlayer.clear();assert(!pauseMemory('session1',source).read());
console.log('Docked TV keyboard ownership and precise paused reload passed.');
