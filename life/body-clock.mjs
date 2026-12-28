/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import fs from 'node:fs';
import path from 'node:path';

import {nightAt} from '../web/routine-config.mjs';
export function metabolism(s,active,now=new Date(),nightAllowed=true,cfg){
 const t=now.getTime(),h=now.getHours();
 const dt=t-Date.parse(s.updatedAt),minutes=Number.isFinite(dt)?Math.min(15,Math.max(0,dt/60000)):1;
 const night=nightAllowed&&nightAt(cfg,h);
 const held=Date.parse(s.sleepHoldUntil)>t&&s.energy<75;
 const wake=Date.parse(s.wakeUntil)>t;
 const asleep=!wake&&(night||held);
 // A nap belongs to the timed agenda. Do not turn it into an all-night sleep
 // decision in the next minute's project() call.
 const napping=active?.kind==='nap'&&active.beganAt&&t<=active.endsAt;
 const resting=asleep||napping||active?.kind==='sleep'&&!wake;
 const cap=x=>Math.min(100,Math.max(0,x));
 s.energy=cap(s.energy+minutes*(resting?.55:-.055));
 s.mood=cap(s.mood+Math.sign(60-s.mood)*Math.min(Math.abs(60-s.mood),.02*minutes));
 s.sleep=asleep&&(night||s.energy<=70)?'asleep':!wake&&s.energy<22?'sleepy':'awake';
 s.updatedAt=now.toISOString();
 return s;
}
export function refreshment(s){
 s.energy=Math.min(100,s.energy+2);
 s.mood=Math.min(100,s.mood+3);
 return s;
}
export function companionClock(dir,plan){
 const file=path.join(dir,'vitals-v1.json');
 let s=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{energy:78,mood:72,sleep:'awake',updatedAt:new Date().toISOString()};
 let saved=0;
 function read(visiting=false,drink=false){
  const now=new Date();
  metabolism(s,plan.current().active,now,!visiting,plan.policy?.());
  if(drink)refreshment(s);
  if(drink||now.getTime()-saved>=60000){
   fs.writeFileSync(file+'.tmp',JSON.stringify(s));fs.renameSync(file+'.tmp',file);saved=now.getTime();
  }
  return {...s};
 }
 return Object.assign((visiting=false)=>read(visiting),{refreshment:visiting=>read(visiting,true)});
}
