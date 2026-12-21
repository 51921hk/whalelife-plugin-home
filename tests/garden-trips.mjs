/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {household} from '../web/household.mjs';
import {switchRuntime} from '../web/home-runtime.mjs';
import {resident} from '../web/resident.mjs';
import {distance,physical,slot} from '../web/roommates.mjs';
import {terrain} from '../web/garden-life.mjs';

import {openDay,drive,chooseFree,residentRoles,editAgenda} from '../life/agenda.mjs';
import {activityPresence,houseCapabilities} from '../web/resident-agenda.mjs';
import {activityTarget} from '../web/resident-activity.mjs';
import {track,stride} from '../web/resident-stride.mjs';
const available=houseCapabilities({assets:[],items:[]},[],[]).available;
const time=new Date(2026,9,8,14),life={sleep:'awake',energy:76,mood:67};
const context={available,phase:'afternoon',realClock:true};
for(const role of residentRoles){
 const day=openDay(null,time,()=>.4,role);day.events=[];
 const choices=new Set(Array.from({length:256},(_,i)=>chooseFree(day,context,life,()=>i/256,role)));
 for(const kind of ['garden','terrace']){
  assert(choices.has(kind));
  const title=kind==='garden'?'到庭院散步':'去露台长凳坐坐';
  editAgenda(day,{date:day.date,revision:day.revision,op:'add',kind,title,at:'12:30'},time);
  drive(day,context,life,time,()=>.5,role);
  const goal=activityTarget(activityPresence(day.active,life),[]);
  assert.equal(goal.kind,kind);
  assert.equal(goal.pose,kind==='garden'?'idle':'sit');
  drive(day,{...context,completed:day.active.token},life,time,()=>.5,role);
  assert.equal(day.events.at(-1).state,'done');
 }
}
for(const reverse of [false,true])for(const ratio of [.72,.87,1,1.04]){
 const path=[{x:12.18,z:11.9},{x:12.18,z:14.28}];
 if(reverse)path.reverse();
 const yaw=reverse?Math.PI:0,keys=track(path,yaw,yaw,.44,null,null,null,ratio);
 const planted=new Set();
 for(let t=0;t<keys.at(-1).t;t+=1/90){
  for(const f of stride(keys,t).feet){
   assert(f.lift>=0&&Number.isFinite(f.lift));
   if(f.swing===0){
    assert(Math.min(Math.abs(f.z-13.40),Math.abs(f.z-13.92))>.080);
    planted.add(terrain(f.x,f.z));
   }
  }
 }
 assert(planted.has(-.012)&&planted.has(-.105)&&planted.has(-.185));
}
const doc=process.argv[2]?JSON.parse(fs.readFileSync(process.argv[2],'utf8')):{revision:1,items:[],assets:[]};
const originalNow=Date.now,originalFetch=globalThis.fetch;
let t=Date.now(),count=0,min=Infinity;
Date.now=()=>t;
try{
 for(const scale of [.87,.72,1.04]){
  globalThis.window=new EventTarget();globalThis.document=new EventTarget();
  document.getElementById=()=>({value:'afternoon'});
  globalThis.localStorage={getItem:()=>null,setItem(){},removeItem(){}};
  globalThis.fetch=async url=>Response.json(url.endsWith('household')?
   {scale,mode:'home',visit:'away',outfit:7,shoe:1}:url.endsWith('presence')?
   {sleep:'awake',location:'主卧',activity:'休息'}:{events:[],revision:1});
  switchRuntime(true);
  const a=resident(()=>{}),b=household(a,()=>{});
  try{
   await Promise.all([a.initial,b.ready]);a.layout(doc);b.setup(doc);b.member.ready();
   const describe=p=>[p.x.toFixed(3),p.z.toFixed(3),p.kind,p.motion,p.blocked||''];
   function run(name,main,guest,until=2400){
    assert(main&&guest,name+' assignment '+[main,guest,b.state().error]);
    let close=Infinity;
    for(let i=0;i<until;i++){
     t+=50;b.advance();
     const p=a.sample(),q=b.sample(),s=b.state();
     const gap=distance(physical(p),physical(q));min=Math.min(gap,min);close=Math.min(close,gap);
     assert(gap>.665,name+' overlap '+gap+' '+describe(p)+' '+describe(q));
     assert(!p.blocked&&!q.blocked,name+' blocked '+describe(p)+' '+describe(q));
     for(const v of [p,q])if(v.z>12.36){
      if(v.z<12.93)assert(Math.abs(v.x-12.18)<.23);
      for(const f of v.feet||[])if(!f.lift&&f.z>=12.50)assert.equal(f.floor,terrain(f.x,f.z));
     }
     if(i>=12&&p.motion!=='walk'&&q.motion!=='walk'&&s.trip?.elapsed>=s.trip.length&&!s.order?.yielding&&!s.interrupted&&!p.leaving&&!q.leaving&&(!p.support||p.transfer===1)&&(!q.support||q.transfer===1)){
      assert(close>.665);
      if(name==='garden')assert(p.kind==='garden'&&q.kind==='garden');
      if(name==='bench'){
       assert(p.support&&q.support&&slot(p)!==slot(q));
       assert.equal(p.support.seatY,.35);assert.equal(q.support.seatY,.35);
      }
      count++;return;
     }
    }
    const s=b.state();assert.fail(name+' stalled at '+scale+' '+describe(a.sample())+' '+describe(b.sample())+' '+JSON.stringify([s.order,s.interrupted,s.trip?.elapsed,s.trip?.length]));
   }
   const go=(x,z)=>b.act('meet',{x,z});
   run('bench',a.go('terrace'),b.act('terrace'));
   run('return',a.go('kitchen'),go(15.7,9.6));
   run('garden',a.go('garden'),b.act('garden'));
   run('split',a.go('main'),b.act('terrace'));
   run('cross',a.go('terrace'),go(16,9.1));
   run('reverse',a.go('kitchen'),b.act('terrace'));
  }finally{switchRuntime(false)}
 }
 console.log('Garden trips',count,'minimum centre distance',min);
}finally{Date.now=originalNow;globalThis.fetch=originalFetch}
