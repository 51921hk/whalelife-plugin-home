/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {createHash} from 'node:crypto';
import {createCompany,occasion,createWeather,nearbyChoices} from '../companionship.mjs';
import {createDaybook} from '../daybook.mjs';
import {rebaseSettings} from '../web/routine-panel.mjs';
import {syncActivity} from '../web/routine-items.mjs';
import {chooseFree,drive,openDay,refreshWindow} from '../life/agenda.mjs';
import {blank,optionsFor,validate,reset,defaults} from '../web/routine-config.mjs';
import {environmentAt,updateSky,weatherPeriod,plainSky,freeFactor,skies} from '../web/home-weather.mjs';
import {registerHomeNow,stateLine} from '../bridge-peer.ts';
import {lightingAt} from '../web/home-light.mjs';
import {reserve,slot,distance,physical,sweptDistance} from '../web/roommates.mjs';
import {mayAdvance,restoreSofaContact,waiting} from '../resident-safety.mjs';
import {itinerary,follow,onSharedSofa} from '../web/resident.mjs';
import {navigator} from '../web/resident-nav.mjs';
import {activityPresence} from '../web/resident-agenda.mjs';
import {activityTarget} from '../web/resident-activity.mjs';
import {capture,describe} from '../web/home-state.mjs';
import {propFor} from '../web/motion-props.mjs';
import {defaultWindows} from '../web/house.mjs';
import {Scene} from '../web/vendor/three.mjs';
import {patio} from '../web/patio.mjs';
const now=+new Date(2026,6,22,10),hour=3600000;
const config=()=>{let v;return {read:async()=>structuredClone(v),save:async(_,next)=>v=structuredClone(next)}};
const both=[{kind:'living',motion:'idle',x:4,z:8},{kind:'living',motion:'idle',x:5,z:8}];
const living=[{modelName:'住户甲',roomId:'living'},{modelName:'住户乙',roomId:'living'}];
const ctx={phase:'afternoon',realClock:true,available:['sofa','meal','stroll','window','desk','terrace','garden']};
const life={mood:72,energy:65,sleep:'awake'};
const seat={id:'couch',name:'弧形沙发',x:3,z:9,w:3.2,d:1.2,yaw:Math.PI/2};
const dinner=[{id:'table',name:'餐桌',x:9,z:6,w:1,d:1.85},{id:'a',name:'餐椅',x:8.14,z:6,d:.48,w:.55},{id:'b',name:'餐椅',x:9.86,z:6,d:.48,w:.55}];
const seatFor=(kind,i,other=[],list=[seat,...dinner])=>{
 const data={activityKind:kind,sleep:'awake'};
 return reserve(i?'companion':'primary',activityTarget(data,list),data,list,other);
};
const mounted=g=>({...g,transfer:1,motion:'sit'});
// The narrow front aisle ends at a rotated coffee table. Its first standing
// point alone looks safe, but the only way through passes the other reader.
function sharedReaders(){
 const box=(name,x,z,w,d,yaw=0)=>({id:name,name,x,z,w,d,y:0,h:1,yaw,c:Math.cos(yaw),s:Math.sin(-yaw)});
 const objects=[box('沙发',.8,7.89,3.35,1.55,-Math.PI/2),box('电视机',6,7.8,.2,2),
  box('茶几',3.3,8.77,2.83,1.91,-1.71),box('休闲椅',3.75,6.77,1,.8,-2.356),
  box('双人床',16,3,1.8,2.1),box('单人床',17,9,1.4,2.1)];
 const nav=navigator(objects),wear={outfit:10,shoe:1};
 const readers=[0,1].map(i=>{
  const p=mounted(seatFor('phoneRead',i,[],objects));
  return {...p,stand:nav.poses(p)[0].anchor,wear};
 });
 const targets=['main','guest'].map(bedroom=>activityTarget({sleep:'asleep',bedroom},objects));
 const leave=(i,peer=readers[1-i],from=readers[i])=>itinerary(from,targets[i],objects,[],wear,.8,false,{...physical(peer),radius:.95});
 return {nav,objects,readers,targets,leave};
}
test('A second sofa reader uses a different exit when the return path from the front dock is blocked',()=>{
 const {nav,readers:[p,q],targets,leave}=sharedReaders();
 const peer={...p,radius:.95},goal=nav.poses(targets[1])[0];
 assert(mayAdvance(q,q.stand,p));
 assert(nav.route(q.stand,goal,null));assert.equal(nav.route(q.stand,goal,peer),null);
 const legs=leave(1),dock=legs[0].leave.target.stand;
 assert(distance(dock,q.stand)>.2);assert(distance(dock,legs[0].path[0])<.001);
 assert(nav.safe(q,dock,.28,q.support.id)&&nav.safe(dock,dock));
 const trip={legs,began:0};
 for(let t=0;t<=legs[0].duration;t+=1/90)assert(distance(physical(follow(trip,t)),p)>=.8);
 assert.equal(follow(trip,120).room,'guest');assert.equal(follow(trip,120).motion,'lie');
});
test('A blocked legacy save reconnects only the exact occupied sofa slot and checks the complete rising arc',()=>{
 const {readers:[p],objects,leave}=sharedReaders();
 const old=waiting(p),peer={x:2.05,z:7.876,motion:'idle'};
 assert(!mayAdvance(p,p.stand,peer));
 const restored=restoreSofaContact(old,'primary',objects);
 assert(onSharedSofa(restored));assert.equal(distance(old,restored),0);
 assert.equal(restoreSofaContact(old,'companion',objects),old);
 const free={...old,x:old.x+.1};assert.equal(restoreSofaContact(free,'primary',objects),free);
 const legs=leave(0,peer,restored),dock=legs[0].leave.target.stand;
 assert(sweptDistance(p,dock,peer,peer)>=distance(p,peer)-1e-7);
 assert(mayAdvance(p,dock,peer));
 assert.equal(follow({legs,began:0},120).room,'main');
});
test('No safe dismount keeps the shared seat reserved for a retry and never drops the neighbour obstacle',()=>{
 const {readers:[p,q],leave}=sharedReaders();
 const before=structuredClone(q);
 assert.deepEqual(leave(1,{x:q.x+.16,z:q.z+.16}),[]);
 assert.deepEqual(q,before);assert.equal(slot(q),slot(before));
 assert(leave(1,p).length);
 assert(!onSharedSofa({...q,kind:'terrace',support:{id:'garden-bench'}}));
});
test('Simultaneous sofa departures and a frame-order skew lead to separate bedrooms without crossing',()=>{
 const {readers,leave}=sharedReaders();
 const paths=[leave(0),leave(1)];
 for(const skew of [-.027,0,.027]){
  const trips=paths.map((legs,i)=>({legs,began:i?skew:0}));
  let last=readers;
  for(let t=-.03;t<=90;t+=1/90){
   const pair=trips.map(trip=>follow(trip,t));
   assert(sweptDistance(physical(last[0]),physical(pair[0]),physical(last[1]),physical(pair[1]))>=.8);
   last=pair;
   if(last.every(p=>p.motion==='lie'&&p.transfer===1))break;
  }
  assert.deepEqual(last.map(p=>[p.room,p.motion,p.transfer]),[['main','lie',1],['guest','lie',1]]);
 }
});
test('Social settings migrate, remain independent, reset and validate',()=>{
 const old=blank();delete old.all.closeness;delete old.all.encounters;
 const v=validate(old);assert.deepEqual(v,blank());
 v.companion={...defaults(),closeness:'close',encounters:false};
 assert.equal(optionsFor(validate(v),'primary').closeness,'balanced');
 assert.equal(optionsFor(validate(v),'companion').encounters,false);
 assert.equal(optionsFor(reset(v,'companion'),'companion').closeness,'balanced');
 assert.throws(()=>validate({...v,primary:{...defaults(),closeness:'always'}}));
});
test('One meeting, one footprint per resident, 48-row ledger and cooldown survive restart',async()=>{
 const c={config:config()},book=createDaybook(c);await book.init(now);
 const play=createCompany(book,()=>0);
 assert.equal(play(both,living,now,false),null);
 const hello=play(both,living,now,true);assert.equal(hello.kind,'hello');
 assert(hello.words[0].includes(living[1].modelName));
 assert.equal(play(both,living,now+600,true),hello);
 for(const i of [0,1]){
  const rows=book.board({op:'today'},now,i).events;
  assert.equal(rows.length,1);assert.match(rows[0].text,new RegExp(living[1-i].modelName));
 }
 await book.save();
 const fresh=createDaybook(c);await fresh.init(now+9000);
 const later=createCompany(fresh,()=>0);
 assert.equal(later(both,living,now+13000,true),null);
 assert.equal(later(both,living,now+35*60000,true),null);
 assert(later(both,living,now+hour,true));
 for(let n=0;n<50;n++)fresh.log(1,'测试活动',now+hour+n);
 assert.equal(fresh.board({op:'notes'},now+hour).day.rows[1].length,48);
 assert(!fresh.board({op:'today'},now+24*hour,1).events.length);
});
test('Privacy, sleeping, wardrobe, wall separation and overlapping positions suppress greetings',()=>{
 for(const tweak of [{motion:'away'},{motion:'lie'},{sleeping:true},{kind:'wardrobe'},{kind:'wash'},{kind:'bathroom'},{blocked:true},{x:4.52},{leaving:true}]){
  assert.equal(occasion([both[0],{...both[1],...tweak}],living),'');
 }
 assert.equal(occasion(both,[living[0],{roomId:'dining'}]),'');
 assert.equal(occasion([{...both[0],motion:'walk'},both[1]],living),'pass');
 assert.equal(occasion(both,[{roomId:'bath'},{roomId:'bath'}]),'');
});
test('Shared sofa and dining seat locks allocate different supported safe contacts and reject a full table',()=>{
 for(const key of ['sofa','meal']){
  const a=mounted(seatFor(key,0)),b=mounted(seatFor(key,1,[a]));
  assert.notEqual(slot(a),slot(b));assert(distance(a,b)>=.8);
  assert.equal(occasion([a,b],living),key);
  assert(!mayAdvance(b,{...b,x:a.x+.1,z:a.z},a));
 }
 const a=seatFor('meal',0);
 assert(!seatFor('meal',1,[a],dinner.slice(0,2)));
 const pair=nearbyChoices(1,[{pose:mounted(a)},{}],dinner.slice(0,2),[]);
 assert(pair.blocked.has('meal')&&!pair.near.has('meal'));
});
test('Closeness shifts the actual free draw only towards usable seats at home',()=>{
 const a=mounted(seatFor('sofa',0));
 const pair=nearbyChoices(1,[{pose:a},{}],[seat,...dinner],defaultWindows());
 assert(pair.near.has('phoneRead')&&pair.near.has('sofa'));
 const counts=[];
 for(const closeness of ['solo','balanced','close']){
  const opts={...defaults(),closeness},bag={recent:[],washed:{}};
  let n=0;
  for(let j=0;j<5000;j++){
   const k=chooseFree(bag,{...ctx,company:()=>pair},life,()=>(j+.5)/5000,'companion',opts);
   if(pair.near.has(k))n++;
  }
  counts.push(n);
 }
 console.log('Same-room draws / 5000',counts);
 assert(counts[1]>counts[0]*1.5&&counts[2]>counts[1]*1.4);
 assert(!nearbyChoices(1,[{pose:{motion:'away'}},{}],[seat],defaultWindows()));
 assert.equal(freeFactor('meal','rain',{near:new Set(),blocked:new Set(['meal'])},'close'),0);
});
test('A cook can be joined at a free dining chair without inventing a meal or holding a bowl',()=>{
 const cook={kind:'cook',motion:'idle',x:6.1,z:5},pair=nearbyChoices(1,[{pose:cook},{}],dinner,[]);
 assert(pair.near.has('meal')&&pair.waiting);
 const cfg=optionsFor(blank(),'companion'),p=openDay(null,new Date(now),()=>.15,'companion',cfg);
 p.events=[];p.active=null;
 drive(p,{...ctx,available:['meal'],company:()=>pair},life,new Date(now),()=>0,'companion',cfg);
 assert.equal(p.active.title,'坐在餐桌旁等开饭');
 const g=mounted(activityTarget({activityKind:'meal',activity:p.active.title},dinner));
 assert.equal(occasion([cook,g],[{roomId:'kitchen'},{roomId:'dining'}]),'kitchen');
 assert.equal(propFor(g),'');
 assert.equal(describe('companion',capture(g),'scene',{}, {},'',null,now,p.active).action,'等开饭');
});
test('Rain and snow exclude automatic outdoor templates, including custom, while a manual order remains eligible',()=>{
 const cfg=defaults();cfg.custom=[{enabled:true,id:'custom',kind:'terrace',periods:['afternoon'],weight:10}];
 for(const weather of ['rain','snow']){
  const s={...ctx,weather},p={recent:[],washed:{}};
  assert(freeFactor('window',weather)>1&&freeFactor('phoneRead',weather)>1);
  for(let j=0;j<300;j++)assert(!['custom','garden','terrace'].includes(chooseFree(p,s,life,()=>j/300,'primary',cfg)));
  const day=openDay(null,new Date(now),()=>.5,'primary',optionsFor(blank(),'primary'));
  const e={id:'manual',state:'pending',at:'09:40',title:'去露台坐坐',kind:'terrace',edited:true};
  day.events=[e];day.active=null;
  drive(day,s,life,new Date(now),()=>.3,'primary',cfg);assert.equal(day.active.kind,'terrace');
 }
});
test('Local weather rotation follows elapsed time, not the frame clock. Manual selection stops rotation',()=>{
 const start=updateSky(plainSky(),{key:'auto',value:true},now);
 assert.equal(environmentAt(start,now+weatherPeriod-1).weather,'sun');
 const rain=environmentAt(start,now+2*weatherPeriod);assert.equal(rain.weather,'rain');
 const fixed=updateSky(start,{key:'weather',value:'snow'},now+3*weatherPeriod);
 assert.equal(fixed.auto,false);assert.equal(environmentAt(fixed,now+24*hour).weather,'snow');
 assert.throws(()=>updateSky(start,{key:'weather',value:'thunder'},now));
 assert.throws(()=>updateSky(start,{key:'plants',value:7},now));
});
test('Two decorations and weather survive restart and never write the furniture layout',async()=>{
 const saved=config();let handler;
 const ctx={config:{...saved,save(k,v){assert.equal(k,'home-weather-v1.json');return saved.save(k,v)}},web:{page(){},api(_,fn){handler=fn}}};
 const make=()=>createWeather(ctx,f=>f(),()=>{});
 const first=make();await first.init();
 for(const [key,value] of [['lights',true],['weather','snow'],['plants',true]]){
  const req=Readable.from([JSON.stringify({key,value})]);req.headers={'content-type':'application/json'};req.method='POST';
  let code,out;await handler(req,{writeHead:k=>code=k,end:b=>out=JSON.parse(b)});
  assert.equal(code,200);assert.equal(out[key],value);
 }
 const second=make();await second.init();assert.deepEqual(first.read(now),second.read(now));
 assert.equal(second.read(now).lights,true);
});
test('Rain/snow share one instanced mesh. Two static opaque meshes follow actual windows',()=>{
 const scene=new Scene(),yard=patio(scene,defaultWindows()),layer=scene.children[0];
 const [stream,plants,lights]=layer.children;assert.equal(layer.children.length,3);
 assert(stream.geometry.isInstancedBufferGeometry&&stream.geometry.instanceCount<=2000);
 for(const mesh of [plants,lights])assert(!mesh.material.transparent&&!mesh.castShadow);
 const pos=stream.geometry.attributes.seed;
 for(let i=0;i<pos.count;i++)assert(pos.getX(i)<-.44||pos.getX(i)>20.27||pos.getY(i)<-.44||pos.getY(i)>12.93);
 yard.configure({weather:'snow',lights:true,plants:true});yard.tick(500,.02,true);
 assert.equal(stream.material.uniforms.clock.value,0);assert(lights.visible&&plants.visible);
 yard.windows([]);assert.equal(layer.children.length,3);
 assert.equal(layer.children.at(-1).geometry.attributes.position.count,0);
 yard.configure({weather:'sun',plants:false,lights:false});assert.equal(stream.visible,false);
 for(const k of ['cloud','rain','snow'])assert(lightingAt(14,'auto',k)[3]<lightingAt(14,'auto','sun')[3]);
});
test('Both home_now routes observe the same weather without changing tool schema or the life prompt',async()=>{
 const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
 for(const residentId of ['primary','companion']){
  let def;const state={residentId,description:'在客厅',motion:'idle',kind:'idle',room:'客厅',startedAt:now,updatedAt:now};
  registerHomeNow({sessions:{current:async()=>'live'},tools:{registerTransient:v=>def=v}},()=>state);
  const staticHash=hash(def),prefix=hash(stateLine(state));
  for(const [sky,title] of Object.entries(skies)){
   state.weather=sky;
   const {content:v}=await def.run({scope:'now'},{id:'live',channel:'web',permission:'ask',personaId:'owner'});
   assert.equal(v.weather,sky);assert.equal(v.weatherLabel,title);assert.match(v.text,new RegExp('模拟天气：'+title));
   assert.equal(hash(def),staticHash);assert.equal(hash(stateLine(state)),prefix);
  }
 }
});

test('01 · Revocation is durable against a stale group editor, including after restart',async()=>{
 const c={config:config()},b=createDaybook(c);await b.init(now);
 const actor={channel:'qq',peer:'70001',sender:'70001'};
 const access=(revision,dm,groups=[])=>b.board({op:'access',revision,dm,groups},now);
 const first=access(0,[actor.sender]);
 const next=access(first.accessRevision,[]);
 for(const rev of [undefined,first.accessRevision]){
  const result=access(rev,first.dm,['76001:70002']);
  assert.equal(result.conflict,'access');assert.deepEqual(result.dm,[]);
  assert.equal(result.accessRevision,next.accessRevision);assert(!b.allowed(actor));
 }
 access(next.accessRevision,[],['76001:70002']);await b.save();
 const reopened=createDaybook(c);await reopened.init(now+1000);
 assert(!reopened.allowed(actor));assert(reopened.allowed({channel:'qqgroup',peer:'76001',sender:'70002'}));
 assert.equal(reopened.board({op:'notes'},now).accessRevision,3);
});
test('02 · Clear checks the confirmed board revision independently of permissions',async()=>{
 const b=createDaybook({config:config()});await b.init(now);
 const a=b.board({op:'reply',text:'第一条'},now);
 const current=b.board({op:'reply',text:'确认期间新增'},now+1);
 const clear=revision=>b.board({op:'clear',revision},now+2);
 for(const v of [undefined,a.notesRevision]){
  const r=clear(v);assert.equal(r.conflict,'clear');assert.deepEqual(r.notes,current.notes);
 }
 b.board({op:'access',revision:0,dm:[],groups:[]},now+2);
 assert.deepEqual(clear(current.notesRevision).notes,[]);
 assert.equal(clear(current.notesRevision).conflict,'clear');
});
function waitForDinner(){
 const cfg=optionsFor(blank(),'companion'),p=openDay(null,new Date(now),()=>.1,'companion',cfg);
 p.events=[];p.active=null;
 const step=(ms,dining,done)=>drive(p,{...ctx,available:['meal','stroll'],completed:done,
  company:()=>({waiting:!dining,dining,near:new Set(['meal']),blocked:new Set()})},life,new Date(now+ms),()=>0,'companion',cfg);
 step(0,false);
 const a=p.active;assert(a.waitMeal);a.beganAt=now;a.endsAt=now+180000;
 return {step,p,a};
}
test('05 · Waiting turns into dining on the reserved chair only after food is served',()=>{
 const {step,p,a}=waitForDinner(),token=a.token;
 const guest=mounted(activityTarget({activityKind:'meal',activity:a.title},dinner)),chair=slot(guest);
 const diner=mounted(seatFor('meal',0,[guest]));
 assert.equal(occasion([guest,diner],living),'');assert.equal(propFor(guest),'');
 assert.equal(describe('companion',capture(guest),'scene',{}, {},'',null,now,a).action,'等开饭');
 step(60000,true);syncActivity(guest,p.active);
 assert.equal(p.active.token,token);assert.equal(slot(guest),chair);assert(!guest.waitMeal);
 assert.equal(p.active.beganAt,now+60000);assert.equal(p.active.endsAt,p.active.beganAt+p.active.duration*1000);
 assert.equal(occasion([guest,diner],living),'meal');assert.equal(propFor(guest),'bowl');
 assert.equal(describe('companion',capture(guest),'scene',{}, {},'',null,now+60000,p.active).action,'用餐');
});
test('05 · A timeout at serving time closes only the wait',()=>{
 for(const served of [false,true]){
  const {step,p,a}=waitForDinner();
  step(180000,served,a.token);
  assert.equal(p.recent.at(-1),'waitMeal');assert(!p.recent.includes('meal'));
  assert.notEqual(p.active?.token,a.token);
 }
});
test('06 · Sofa semantics drive props, wording and a stable previous activity',()=>{
 for(const label of ['在沙发上读一会儿书','沙发阅读']){
  const pose=mounted(seatFor('sofa',0));delete pose.sofaMode;
  const frame=(ms,previous)=>describe('primary',capture(pose),'scene',{}, {},'',previous,now+ms,null);
  pose.label='在沙发上休息';const rest=frame(0,null);assert.equal(propFor(pose),'');
  pose.label=label;const reading=frame(1000,rest);
  assert.equal(reading.sofaMode,'read');assert.equal(reading.action,'坐着看书');
  assert.equal(propFor(pose),'book');assert.equal(reading.previous.action,rest.action);
  let view=reading;
  for(let i=2;i<=10;i++){
   view=frame(i*1000,view);assert.deepEqual(view.previous,reading.previous);assert.equal(view.startedAt,reading.startedAt);
  }
  pose.sofaMode='rest';assert.equal(propFor(pose),'');assert.equal(frame(12000,view).action,rest.action);
 }
});
test('07 · Rebase respects remote changes, deleted templates and new defaults',()=>{
 const base=blank();base.companion=defaults();base.custom=[{id:'draft',title:'记录'}];
 const local=structuredClone(base),remote=structuredClone(base);
 remote.revision++;remote.companion.closeness='solo';remote.custom=[];
 local.companion.profile='sleepy';local.custom[0].title='新记录';
 const v=rebaseSettings(base,local,remote);
 assert.equal(v.doc.companion.profile,'sleepy');assert.equal(v.doc.companion.closeness,'solo');
 assert.deepEqual(v.doc.custom,[]);assert(v.conflicts.length);assert.equal(v.doc.revision,remote.revision);
 local.companion.closeness='close';assert.equal(rebaseSettings(base,local,remote).doc.companion.closeness,'solo');
});
test('08 · Only a built-in window title follows rain, snow and clear weather',()=>{
 for(const role of ['primary','companion']){
  const cfg=optionsFor(blank(),role),p=openDay(null,new Date(now),()=>.2,role,cfg);
  p.events=[];p.active=null;
  drive(p,{...ctx,available:['window'],weather:'rain'},life,new Date(now),()=>0,role,cfg);
  const a=p.active;a.beganAt=now;a.endsAt=now+180000;
  const times=()=>[a.token,a.beganAt,a.endsAt,a.duration],before=times();
  assert.equal(a.title,'在窗边听雨');assert(refreshWindow(p,'snow',role));assert.equal(a.title,'在窗边看雪');
  assert(refreshWindow(p,'sun',role));assert.doesNotMatch(a.title,/雪|雨/);assert.deepEqual(times(),before);
  for(const key of ['customId','event','explicit']){
   p.active={...a,[key]:'mine',title:'在窗边听雨'};
   assert(!refreshWindow(p,'snow',role));assert.equal(p.active.title,'在窗边听雨');
  }
 }
});
test('10 · Restart after midnight keeps global and per-category encounter clocks',async()=>{
 const c={config:config()},time=+new Date(2026,6,22,23,59),minute=60000;
 const start=async at=>{const book=createDaybook(c);await book.init(at);return book};
 const b=await start(time);b.meet(time,'hello',['甲','乙'],'碰面');await b.save();
 const fresh=await start(time+minute);
 assert.deepEqual(fresh.board({op:'today'},time+minute,0).events,[]);
 assert(!fresh.canMeet(time+20*minute-1,'pass'));assert(fresh.canMeet(time+20*minute,'pass'));
 fresh.meet(time+20*minute,'pass',['甲','乙'],'擦肩');await fresh.save();
 const next=await start(time+41*minute);
 assert(!next.canMeet(time+60*minute-1,'hello'));assert(next.canMeet(time+60*minute,'hello'));
 assert(!next.canMeet(time+60*minute,'pass'));
});

test('06 · Scheduled album, anthology and column titles are reading, manual sofa seats stay empty-handed',()=>{
 for(const title of ['翻一册旅行画集','翻一翻画册的彩页','看一章田园随笔','读一期美食专栏']){
  const a={kind:'sofa',title,token:'day'};
  const g=mounted(activityTarget(activityPresence(a,life),[seat]));
  assert.equal(propFor(g),'book');assert.equal(g.sofaMode,'read');
  assert.equal(describe('primary',capture(g),'scene',{}, {},'',null,now,a).action,'坐着看书');
 }
 for(const a of [{kind:'sofa',title:'在沙发上休息'},{kind:'sofa',title:'晒太阳',customId:'custom'}]){
  assert.equal(propFor(mounted(activityTarget(activityPresence(a,life),[seat]))),'');
 }
 assert.equal(propFor(mounted(activityTarget({activityKind:'sofa',activity:'坐沙发'},[seat]))),'');
});
