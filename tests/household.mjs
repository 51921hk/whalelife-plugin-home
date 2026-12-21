/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {openDay} from '../life/agenda.mjs';
import {activityTarget} from '../web/resident-activity.mjs';
import {sweptDistance,slot,physical,refuge,reserve,distance} from '../web/roommates.mjs';
import {household} from '../web/household.mjs';
import {switchRuntime} from '../web/home-runtime.mjs';
import {resident,pendingStops,itinerary,follow} from '../web/resident.mjs';
import {navigator} from '../web/resident-nav.mjs';
import {furnishingsForResident} from '../web/resident-path.mjs';
import {closets} from '../web/wardrobe.mjs';
import {occupancy} from '../web/home-circuits.mjs';
import {track,stride} from '../web/resident-stride.mjs';

const xy=(x,z)=>({x,z}),at=(x,z)=>({x,z,motion:'walk'});
const A=at(1,7),B=at(3,2),C=at(15,4),D=at(17,9);
assert.deepEqual(occupancy([A,B]),{living:2,main:0,guest:0,bath:0,utility:0,foyer:0});
assert.deepEqual(occupancy([A,D]),{living:1,main:0,guest:1,bath:0,utility:0,foyer:0});
const bedrooms=poses=>{const {main,guest}=occupancy(poses);return [main,guest]};
const sleeping=p=>({...p,motion:'lie',transfer:1});
assert.deepEqual(bedrooms([C,D]),[1,1]);
assert.deepEqual(bedrooms([{...C,room:'guest'},{...D,room:'main'}]),[1,1]);
assert.deepEqual(bedrooms([C,sleeping(D)]),[1,0]);
assert.deepEqual(bedrooms([sleeping(C),D]),[0,1]);
assert.deepEqual(bedrooms([sleeping(C),sleeping(D)]),[0,0]);
assert.deepEqual(bedrooms([C,{...D,motion:'away'}]),[1,0]);
assert.deepEqual(bedrooms([A,{...sleeping(D),leaving:true}]),[0,1]);
for(const [spot,expected] of [[C,[2,0]],[D,[0,2]]]){
 const next=at(spot.x+.95,spot.z);
 assert.deepEqual(bedrooms([spot,next]),expected);
 assert.deepEqual(bedrooms([spot,sleeping(next)]),bedrooms([spot]));
 assert.deepEqual(bedrooms([spot,B]),bedrooms([spot]));
}
assert.equal(occupancy([at(8,3),at(9,3)]).bath,2);
assert.equal(occupancy([at(12,3),null]).utility,1);
assert.equal(occupancy([at(10,11),null]).foyer,1);
assert.equal(sweptDistance(xy(-1,0),xy(1,0),xy(0,1),xy(0,-1)),0);
assert.equal(sweptDistance(xy(0,0),xy(3,0),xy(1,1),xy(2,1)),1);
assert.equal(physical({...A,stand:B,support:{},transfer:0}).x,B.x);
assert.equal(physical({...A,stand:B,support:{},transfer:1}).x,A.x);
for(const size of [.72,.87,1,1.04]){
 const keys=track([A,xy(1,10)],0,0,.8,null,null,null,size);
 const start=stride(keys,0);assert.ok(Math.abs(start.feet[0].x-1-.057*1.48*size)<1e-6);
 const other=track([A,xy(1,10)],0,0,.8,null,null,null,size,true);
 const planted=stride(JSON.parse(JSON.stringify(other)),0).feet[0];
 assert.ok(Math.abs(planted.x-A.x-.075*1.48*size)<1e-6);
 assert.ok(Math.abs(planted.z-A.z-.074*1.48*size)<1e-6);
 assert.deepEqual(stride(keys,0).feet,start.feet);
}
const wash={kind:'groom',mirror:true,room:'bath'},wc={kind:'bathroom',room:'bath'};
assert.equal(reserve('primaryResident',wash,{},[],[wc]),null);
assert.equal(reserve('roommate',wc,{},[],[wash]),null);
const stops={began:5,legs:[{target:wc,duration:8,pause:4},{target:A,duration:3,pause:0}]};
assert.deepEqual(pendingStops(stops,16),[wc,A]);assert.deepEqual(pendingStops(stops,18),[A]);
const furniture=(id,name,x,z,w=1,d=1)=>({x,z,id,name,w,d,h:.9,yaw:0,s:0,c:1,y:0});
const objects=process.argv[2]?furnishingsForResident(JSON.parse(fs.readFileSync(process.argv[2],'utf8'))):[
 furniture('couch','长沙发',1,8,3,1.3),furniture('chair1','餐椅',9,6),furniture('chair2','餐椅',11,6),
 furniture('table','餐桌',10,6),furniture('a','双人床',17,2,2,2.3),furniture('b','单人床',18,10,1.2,2)
];
const goal=(activityKind,bedroom='main')=>activityTarget({activity:'休息',activityKind,bedroom},objects);
const couch=goal('sofa'),first=reserve('primaryResident',couch,{},objects,[]),second=reserve('roommate',couch,{},objects,[first]);
assert(first.support&&first.support===second.support&&slot(first)!==slot(second));
assert(distance(first,second)>.89);assert.equal(reserve('primaryResident',couch,{},objects,[first]),null);
const dinner=goal('meal'),extra=reserve('roommate',dinner,{},objects,[dinner]);
assert(dinner.support&&extra.support&&slot(dinner)!==slot(extra));
assert.equal(reserve('primaryResident',{...dinner,kind:'desk'},{},objects,[dinner]),null);
const bed=goal('sleep','guest');
assert(bed.support&&bed.room==='guest');assert.notEqual(slot(bed),slot(goal('sleep')));
assert.equal(reserve('primaryResident',bed,{},objects,[bed]),null);
let primaryResident,roommate;for(let day=1;day<=36;day++){
 const t=new Date(2026,2,day,12);
 primaryResident=openDay(primaryResident,t);roommate=openDay(roommate,t);
 assert.notEqual(primaryResident.events[0].id,roommate.events[0].id);
 assert(roommate.events.length>=2&&roommate.events.length<=4);
 assert(!roommate.events.some(e=>roommate.history.some(h=>h.used.includes(e.title))));
}
assert.equal(roommate.archive.length,35);
if(process.argv[2]){
 const nav=navigator(objects),wear={outfit:7,shoe:1},p={...xy(16.35,9.25),yaw:0,wear};
 for(const g of [first,second,dinner,extra,bed]){
  const legs=itinerary(p,g,objects,closets(objects),wear,.8,false,null,.87);
  const end=follow({legs,began:0},600);
  assert.equal(end.motion,g.pose);assert.equal(slot(end),slot(g));
 }
 const path=nav.route({x:16.35,z:9.25},{x:3.55,z:2.85,room:'kitchen'},{x:11.7,z:7.3,radius:.80});
 assert(path);for(let i=1;i<path.length;i++)assert(sweptDistance(path[i-1],path[i],xy(11.7,7.3),xy(11.7,7.3))>=.80-1e-6);
 const pocket=refuge(nav,xy(12.22,8.36),xy(13.36,8.36),[xy(12.45,8.36),xy(11.25,7.2)],.758);assert(pocket&&nav.margin(pocket)>=.30);
}
console.log('Household: independent plans, six circuits, doorway clearance, scaled gait, seat and privacy locks passed.');
if(process.argv[2]){
 // Run the production controllers with an in-memory clock and no host writes.
 const doc=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
 const originalNow=Date.now,originalFetch=globalThis.fetch;
 let t=Date.now(),count=0,min=Infinity;
 Date.now=()=>t;
 try{
  for(const scale of [.72,.87,1.04]){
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
    function run(name,main,guest){
     assert(main&&guest,name+' assignment');
     for(let i=0;i<1600;i++){
      t+=50;b.advance();
      const p=a.preview(),q=b.sample(),s=b.state();
      const gap=distance(physical(p),physical(q));min=Math.min(gap,min);
      assert(gap>.665,name+' overlap '+gap);
      if(i>65&&p.motion!=='walk'&&q.motion!=='walk'&&s.trip?.elapsed>=s.trip.length&&!s.order?.yielding){
       if(name==='sofa'||name==='meal'){
        assert(p.support&&q.support&&slot(p)!==slot(q));
        assert.equal(p.support.id===q.support.id,name==='sofa');
       }
       count++;return;
      }
     }
     assert.fail(name+' stalled at '+scale);
    }
    const go=(x,z)=>b.act('meet',{x,z});
    for(let i=0;i<3;i++){
     run('kitchen',a.go('kitchen'),go(4.88,2.85));
     run('parallel',a.go('main'),go(15.7,9.6));
     run('sofa',a.sitSofa(),b.act('sofa'));
     run('meal',a.dine(),b.act('meal'));
     run('doorway',a.go('guest'),go(10.95,8.3));
     run('cross',a.go('kitchen'),go(16.4,9.44));
     run('reverse',a.go('guest'),go(3.5,2.87));
    }
   }finally{switchRuntime(false)}
  }
  console.log(count+' paired journeys completed, minimum sampled distance '+min.toFixed(3)+' m');
 }finally{
  Date.now=originalNow;globalThis.fetch=originalFetch;
  delete globalThis.window;delete globalThis.document;delete globalThis.localStorage;
 }
}

