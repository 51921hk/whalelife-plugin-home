/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {Readable} from 'node:stream';
import {mediaRoutes} from '../living-media.mjs';
import {livingPanel} from '../web/living-panel.mjs';
import {switchRuntime} from '../web/home-runtime.mjs';
import {resident} from '../web/resident.mjs';
import {household} from '../web/household.mjs';
import {isTelevision} from '../web/device.mjs';

// Production controllers and stock layout, in-memory player, dialogs, clock and queues.
class Element extends EventTarget{
 value='';checked=false;textContent='';lines=[];
 setAttribute(){} click(){} add(){} replaceChildren(){} querySelector(){return el('button')}
 append(x){this.lines.push(x.textContent)}
}
const elements=new Map();
function el(id){if(!elements.has(id))elements.set(id,new Element());return elements.get(id)}
const layout=JSON.parse(fs.readFileSync(new URL('../library/layout.json',import.meta.url)));
const screen=layout.items.find(i=>isTelevision(i,layout.assets.find(a=>a.id===i.assetId)));
const source='https://example.test/home.mp4',room={id:screen.id,session:'unit',mode:'video',video:source,startedAt:1};
const book={items:[],talk:{people:'roommate',enabled:true,mode:'often',seconds:28}};
const agenda={date:'2026-06-01',events:[],revision:1,active:{token:'work',kind:'desk',title:'用电脑整理笔记'}};
const signal=new AbortController().signal,events=[],wire=[],pulses=[];
let handler,time=Date.now(),tick,failGuest=false;
const local=async job=>{events.push(['main',job.text]);return '主住户：主回答'};
const remote={async guest(text){events.push(['guest',text]);return failGuest?{offline:true,skipped:true}:{line:'同住者：客回答'}}};
mediaRoutes({signal,web:{api(){},page(_,fn){handler=fn}},config:{
 read:async f=>f.startsWith('living')?structuredClone(book):{},save:async(_,v)=>Object.assign(book,v)},
 sessions:{current:async()=>'local',enqueue:local,enqueueTransient:local}},remote);
const real={now:Date.now,setInterval,fetch};
globalThis.window=new EventTarget();window.parent=window;
const viewport=window.visualViewport=Object.assign(new EventTarget(),{height:320,offsetTop:0,scale:1});
const styles=new Map();
const dock={dataset:{},style:{setProperty:(k,v)=>styles.set(k,v),removeProperty:k=>styles.delete(k)},
 hasAttribute:key=>key==='data-watch-fit'&&'watchFit' in dock.dataset};
el('watch-chat').closest=selector=>selector==='.viewport'?dock:null;
globalThis.document=Object.assign(new EventTarget(),{createElement:()=>new Element(),getElementById:el});
globalThis.localStorage={getItem:()=>null,setItem(){},removeItem(){}};
globalThis.Option=class {};
Date.now=()=>time;
globalThis.setInterval=(fn,ms)=>{if(ms===750)tick=fn};
globalThis.fetch=async(url,opts={})=>{
 if(url.endsWith('home-group'))return Response.json({prefs:{allow:[]},groups:[]});
 if(url.endsWith('household'))return Response.json({revision:0,scale:.87,mode:'home',visit:'away',outfit:7,shoe:1});
 if(url.endsWith('guest-agenda'))return Response.json({events:[],revision:1});
 if(url.endsWith('presence'))return Response.json({sleep:'awake',location:'主卧',activity:'整理笔记',agenda});
 if(url.endsWith('/life/agenda')){pulses.push(JSON.parse(opts.body));return Response.json(agenda)}
 assert.equal(url,'./media-shelf');
 const raw=opts.body,req=Object.assign(Readable.from(raw?[Buffer.from(raw)]:[]),{method:raw?'POST':'GET',headers:{'content-type':'application/json'},url:'/test'});
 if(raw)wire.push(JSON.parse(raw));
 let code,response;
 await handler(req,{writeHead:n=>code=n,end:data=>{response=new Response(data,{status:code})}},{signal:opts.signal||signal});
 if(opts.signal?.aborted)throw opts.signal.reason;
 return response;
};
const settle=async()=>{for(let i=0;i<5;i++)await new Promise(r=>setImmediate(r))};
const ask=async text=>{el('watch-input').value=text;el('watch-say').onsubmit({preventDefault(){}});await settle()};
let player={source,state:'idle',time:10};
function playback(state){
 player.state=state;document.dispatchEvent(new CustomEvent('home:tv-playback',{detail:{...room,state}}));
}
let audience;
const tv={checkAudience(goal,other,joined,state){audience=[!!goal?.watchTV,other,joined,state]},roomView(){},describe:()=>player,observe(){},observation:()=>({version:1,frames:[]}),tune(){return true}};
try{
 const main=resident(()=>{}),guest=household(main,()=>{});
 await Promise.all([main.initial,guest.ready]);
 main.layout(layout);guest.setup(layout);guest.member.ready();
 time+=300000;main.configure('afternoon',true);await settle();
 const task=main.info().intent;
 assert.equal(task?.action?.token,'work');
 function advance(n){for(let i=0;i<n;i++){time+=50;guest.advance()}}
 advance(800);assert.equal(main.sample().kind,'desk');
 const location=main.sample().support.id;
 function stillWorking(){
  assert.equal(main.info().intent,task);assert.equal(main.sample().support.id,location);
  assert(!main.sample().companion);
 }
 const modes=['read','reply'].map(mode=>Object.assign(new Element(),{dataset:{mode}}));
 el('group-modes').querySelectorAll=selector=>selector==='button'?modes:[];
 livingPanel(main,tv,()=>({joinView(){},leaveView(){}}),guest);
 assert.ok(modes.every(button=>typeof button.onclick==='function'));
 await settle();
 el('film-list').value=source;el('tv-dialog').matches=()=>true;
 el('film-join').onclick();stillWorking();
 main.television(room);playback('playing');await tick();await settle();
 assert(guest.watchingTV());stillWorking();
 assert.deepEqual(audience,[false,true,true,'playing']);
 // A mobile keyboard can pan the visible area without resizing the layout.
 globalThis.innerWidth=568;globalThis.innerHeight=320;
 document.activeElement=el('watch-input');
 document.activeElement.value='等会儿再发';
 Object.assign(viewport,{height:189,offsetTop:78});
 viewport.dispatchEvent(new Event('resize'));
 assert.equal(dock.dataset.watchFit,'short');
 assert.equal(styles.get('--watch-top'),'78px');
 assert.equal(styles.get('--watch-bottom'),'53px');
 viewport.offsetTop=0;viewport.dispatchEvent(new Event('scroll'));
 assert.equal(styles.get('--watch-bottom'),'131px');
 document.activeElement=null;viewport.height=320;
 viewport.dispatchEvent(new Event('resize'));
 assert.equal(dock.dataset.watchFit,undefined);
 assert.equal(styles.size,0);
 assert.equal(el('watch-input').value,'等会儿再发');
 assert.equal(events.length,0);
 delete globalThis.innerWidth;delete globalThis.innerHeight;
 await ask('还在路上');assert.equal(events.length,0);
 advance(800);assert.equal(guest.sample().motion,'sit');assert(guest.sample().companion);
 assert.equal(guest.sample().kind,'sofa');stillWorking();
 await tick();await settle();assert.deepEqual(events.map(e=>e[0]),['guest']);
 assert.equal(wire.at(-1).text,'');assert.equal(wire.at(-1).roommateSeated,true);
 assert.match(events[0][1],/^（陪看：你和玩家/);assert(!events[0][1].includes('你、主住户和玩家'));
 await ask('这一段讲了什么？');assert.deepEqual(events.map(e=>e[0]),['guest','guest']);
 assert.equal(el('watch-lines').lines.at(-1),'你：这一段讲了什么？\n同住者：客回答');
 assert(pulses.at(-1).engaged&&!pulses.at(-1).hold);
 const oldId=wire.at(-1).watchId;
 el('watch-leave').onclick();await settle();stillWorking();
 assert.equal(wire.at(-1).op,'watch-leave');assert.equal(wire.at(-1).watchId,oldId);
 assert(!guest.watchingTV());await tick();assert.deepEqual(audience,[false,false,false,'playing']);
 el('watch-temporary').checked=true;el('watch-temporary').onchange();
 el('film-people').value='both';el('film-join').onclick();advance(800);
 await ask('同住者，你看这个');assert.notEqual(wire.at(-1).watchId,oldId);
 assert.deepEqual(events.slice(-2).map(e=>e[0]),['guest','main']);
 assert.equal(el('watch-lines').lines.at(-1),'你：同住者，你看这个\n同住者：客回答\n主住户：主回答');
 failGuest=true;await ask('同住者，再看看');assert.match(el('watch-lines').lines.at(-1),/主住户：主回答/);
 el('film-people').value='roommate';await el('film-people').onchange();advance(800);
 assert.equal(main.info().intent?.action?.token,'work');
 assert.equal(main.sample().support.id,location);
 assert(guest.watchingTV());playback('paused');assert(!guest.watchingTV());
 assert.equal(main.info().intent?.action?.token,'work');
 console.log('Roommate-only: independent seating, desk continuity, auto and manual speech, rejoin, duo relay and role switch passed.');
}finally{
 switchRuntime(false);Date.now=real.now;globalThis.setInterval=real.setInterval;globalThis.fetch=real.fetch;
}
