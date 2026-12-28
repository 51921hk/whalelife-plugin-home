/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,readFileSync,rmdirSync,unlinkSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createResidents} from '../residents.mjs';
import {agendaService} from '../life/agenda-service.mjs';
import {store} from '../life/rhythm.mjs';
import {openDay,editAgenda,drive} from '../life/agenda.mjs';
import {blank,catalog,defaults,optionsFor,reset,validate} from '../web/routine-config.mjs';
import {slot} from '../web/roommates.mjs';
import {describe} from '../web/home-state.mjs';

const roles=['primary','companion'];
const noon=()=>new Date(2026,4,12,12);
const awake={energy:75,mood:66,sleep:'awake'};
const context={phase:'afternoon',realClock:true,available:Object.keys(catalog),tv:{state:'off',power:false}};

// Use the packaged house and the same tickets as a live window. Let the
// backend finish each walk after the window releases its lease.
async function scene(t){
 t.mock.timers.enable({apis:['Date'],now:noon()});
 const layout=JSON.parse(readFileSync(new URL('../library/layout.json',import.meta.url),'utf8'));
 const tools={},handlers={},session={id:'active',permission:'ask',channel:'web',personaId:'local'};
 const ctx={config:{read:async()=>undefined,save:async()=>{}},logger:{warn:assert.fail},effect(){},signal:new AbortController().signal,
  tools:{registerTransient:def=>tools[def.name]=def},sessions:{current:async()=>session.id},
  web:{page(){},api:(path,fn)=>handlers[path.split('/').at(-1)]=fn}};
 const active={kind:'tidy',title:'整理客厅',duration:120,token:'free'};
 const job=()=>({manage(){},current:()=>({active,events:[],changes:[],revision:1}),advance:()=>({active}),policy:defaults});
 const profile={revision:1,mode:'home',scale:.95,shoe:1,outfit:7,exterior:2};
 const api=createResidents(ctx,{agenda:job(),load:()=>({...awake}),connect(){},write(){}},
  {plan:job(),read:async()=>profile},{publish(){},onDaily(){}},()=>layout);
 await api.ready;
 const {owner}=await api.command({op:'enter',seq:1,id:'page',stamp:Date.now()});
 const pose=x=>({x,z:10,yaw:0,kind:'pause',motion:'idle',wear:{shoe:1,outfit:14,picked:true}});
 const sample=seq=>api.command({op:'sample',seq,owner,id:'page',primary:pose(11),companion:pose(16),hold:seq===2,guestHold:seq===2});
 await sample(2);
 const run=async(i,cmd)=>(await tools.home_action.run({...cmd,resident:roles[i]},session)).content;
 async function dispatch(i,cmd){
  const result=await run(i,cmd);
  assert.equal(result.ok,true,result.reason);
  const ticket=(await sample(3)).tickets[i];
  await api.command({op:'leave',seq:4,owner,id:'page'});
  for(let n=0;n<60;n++){
   t.mock.timers.tick(1000);let view;
   await handlers.residents({method:'GET'},{writeHead(){},end:x=>view=JSON.parse(x).residents[i]});
   if(view.endsAt)return {ticket,view};
  }
  assert.fail('The accepted command did not arrive');
 }
 return {dispatch,run};
}
for(const [i,role] of roles.entries()){
 test(role+' explicit pajamas override current outfit only at the cabinet',async t=>{
  const {dispatch}=await scene(t);
  const {ticket,view}=await dispatch(i,{op:'activity',activity:'pajamas'});
  const stop=ticket.legs.at(-1);
  assert.equal(stop.wear.outfit,14);
  assert.equal(stop.next.outfit,10);
  assert.equal(stop.next.shoe,stop.wear.shoe);
  assert.equal(view.room,i?'客房':'主卧');
  assert.equal(view.outfit,'紫色睡衣');
 });
 test(role+' moving to the bathroom reserves privacy without reporting a shower',async t=>{
  const {dispatch,run}=await scene(t);
  const {ticket,view}=await dispatch(i,{op:'move',room:'bath'});
  assert.equal(slot(ticket.legs.at(-1).target),'private:bath');
  assert.equal(view.room,'卫生间');
  assert.equal(view.action,'休息');
  assert.equal(view.outfit,'校服');
  const queued=await run(1-i,{op:'move',room:'卫生间'});
  assert.equal(queued.ok,true,queued.reason);
  assert.match(queued.status,/排队/);
 });
}

test('A bathroom destination is distinct from washing, a shower and the private habit',()=>{
 const p={kind:'bath',room:'bath',x:9.1,z:2,motion:'idle'};
 const read=pose=>describe('primary',pose,'home',{},context.tv,'',null,Date.now());
 for(const [label,action] of [['前往卫生间','休息'],['休息','休息'],['洗脸','洗漱'],['洗澡','洗澡'],['淋浴','洗澡']]){
  assert.equal(read({...p,label}).action,action);
 }
 assert.equal(read({...p,kind:'bathroom'}).action,'使用卫生间');
 assert.equal(read({...p,motion:'walk',label:'洗澡'}).action,'走路');
});

test('Paused work survives unrelated preference edits both before and after resuming',t=>{
 t.mock.timers.enable({apis:['Date'],now:noon()});
 const dir=mkdtempSync(join(tmpdir(),'home-action-clock-'));
 t.after(()=>{
  for(const file of ['agenda-v1.json','rhythm-v1.json']){
   try{unlinkSync(join(dir,file))}catch(e){if(e.code!=='ENOENT')throw e}
  }
  rmdirSync(dir);
 });
 const doc=store(dir),plan=agendaService(dir,'primary',doc);
 const p=openDay(null,new Date());p.events=[];
 editAgenda(p,{op:'add',kind:'desk',title:'书桌工作',at:'11:59',date:p.date,revision:p.revision});
 writeFileSync(join(dir,'agenda-v1.json'),JSON.stringify(p));
 const a=plan.advance(context,awake).active;
 plan.arrived(a.token);t.mock.timers.tick(60000);plan.interrupt();
 const left=a.duration-60;
 assert.equal(plan.current().active.duration,left);
 const input=structuredClone(doc.doc());input.all.encounters=false;doc.save(input);
 assert.equal(plan.current().active.duration,left);
 t.mock.timers.tick(90000);plan.arrived(a.token);
 const edited=structuredClone(doc.doc());edited.all.items.desk.weight=2;doc.save(edited);
 assert.equal(plan.current().active.endsAt,Date.now()+left*1000);
});

test('A missed custom slot moves to the next permitted period once, in agenda order',()=>{
 const now=noon(),cfg=optionsFor(blank(),'primary'),p=openDay(null,now);p.events=[];
 const item={id:'c-'+randomUUID(),kind:'desk',title:'写手账',note:'',periods:['dawn','dusk'],scope:'primary',enabled:true,min:480,max:900,weight:1};
 cfg.custom.push(item);
 const add=cmd=>editAgenda(p,{op:'add',date:p.date,revision:p.revision,...cmd},now,Math.random,'primary',cfg);
 add({customId:item.id,title:item.title,at:'09:55'});
 add({kind:'meal',title:'用餐',at:'15:00'});
 const id=p.events[0].id;
 const step=()=>drive(p,context,awake,now,()=>.3,'primary',cfg);
 step();
 assert.deepEqual(p.events.map(e=>e.at),['15:00','17:00']);
 assert.equal(p.events[1].id,id);assert.equal(p.events[1].state,'pending');
 const version=p.editVersion;
 step();assert.equal(p.editVersion,version);
});

test('Individual reset inherits factory settings even after serialization and validation',()=>{
 for(const role of roles){
  const doc=validate(JSON.parse(JSON.stringify(blank())));
  doc[role]={...defaults(),tempo:'quick'};
  const inherited=reset(doc,role);
  assert.equal(inherited[role],null);
  inherited.all.tempo='slow';
  assert.equal(optionsFor(inherited,role).tempo,'slow');
  assert.equal(optionsFor(reset(inherited,role),role).tempo,'normal');
 }
});
