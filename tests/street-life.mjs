/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {streetArea,streetSafe,streetName,streetLoop,streetBays} from '../web/street-map.mjs';
import {walkSegment,streetTrip,wayHome} from '../street-life.mjs';
import {follow} from '../web/resident.mjs';
import {navigator} from '../web/resident-nav.mjs';
import {gardenRoute,gardenTarget,groundPose} from '../web/garden-life.mjs';
import {registerHomeNow} from '../bridge-peer.ts';
import {describe} from '../web/home-state.mjs';
import {withinReach} from '../web/player-talk.mjs';

const cfg={scale:.87,primaryScale:1,avatar:'built-in'};
const porch={x:12.18,z:12.83,yaw:0,wear:{shoe:2}};
const nav=navigator([]);
test('Street · same-direction loops use independent rest bays, actual ground and the same gait on return',()=>{
 const used=new Set();
 for(const i of [0,1]){
  const c={until:1800000,destination:1};
  let p=porch,now=0;
  for(let n=0;n<3;n++){
   const trip=walkSegment(i,c,p,cfg,now),leg=trip.legs[0];
   assert.equal(c.stop%2,i);used.add(c.stop);
   assert(leg.pause>0);
   const end=leg.path.at(-1);
   assert.equal(end.x,streetBays()[c.stop].x);
   for(let t=0;t<leg.duration;t+=.05){
    const q=follow({...trip,began:0},t);
    groundPose(q,nav);
    assert.equal(q.wear.shoe,2);
    if(streetName(q)){
     assert.equal(q.room,'street');
     assert(nav.margin(q)>=.28-1e-5);
     assert.equal(q.floor,-.122,'pavement elevation, not garden or interior floor');
    }
   }
   p=follow({...trip,began:0},leg.duration+.01);
   now+=(leg.duration+leg.pause)*1000;
   const back=streetTrip(i,p,wayHome(p,true),cfg,0,true);
   const home=follow({...back,began:0},back.legs[0].duration+1);
   assert.equal(home.x,porch.x);assert.equal(home.z,porch.z);
  }
 }
 assert.equal(used.size,4);
});
test('Street · recall midway along any edge or lay-by never cuts across a wall, planter or roadway',()=>{
 const points=streetLoop();
 const edges=points.slice(1).map((p,i)=>[points[i],p]);
 for(const bay of streetBays())edges.push([points[bay.index],bay]);
 for(const [a,b] of edges){
  for(const t of [.03,.47,.98]){
   const q={x:a.x*(1-t)+b.x*t,z:a.z*(1-t)+b.z*t};
   for(const forward of [false,true]){
    const path=wayHome(q,forward);
    assert.deepEqual(path[0],q);
    for(let n=1;n<path.length;n++)if(streetArea(path[n]))assert(streetSafe(path[n-1],path[n]));
    assert.equal(path.at(-1).z,12.83);
   }
  }
 }
});
test('Street · chat observes live sidewalk coordinates and never substitutes the destination or an interior light',async()=>{
 const p={...porch,...streetBays()[1],room:'street',motion:'walk',kind:'outing',outing:true};
 const snapshot=describe('primary',p,'schedule',{},null,null,null,1234,null);
 snapshot.outing={reason:'出门散心'};
 let tool;
 registerHomeNow({sessions:{current:async()=>'live'},tools:{registerTransient(def){tool=def}}},()=>snapshot);
 const {content}=await tool.run({scope:'now'},{id:'live',channel:'web',permission:'ask',personaId:'owner'});
 assert.equal(content.room,'西街人行道');assert.equal(content.light,null);
 assert.equal(content.position.x,snapshot.position.x);
 assert(withinReach({...p,x:p.x+1.1},p));assert(!withinReach(porch,p));
});

test('Expanded grounds · every garden variant reaches both new sides and supports a safe interrupted return',()=>{
 const start={x:12.18,z:10.94};
 for(const guest of [true,false])for(const token of ['0000','0001','0002']){
  const goal={...gardenTarget('garden','散步',guest),dwell:10,activityToken:token};
  const route=gardenRoute(start,goal,nav);
  assert.ok(route.at(-1).x>20.8&&route.some(p=>p.x<-2.45&&p.z<10));
  for(let i=1;i<route.length;i++)assert(nav.safe(route[i-1],route[i]));
  for(const p of [route.find(p=>p.x<-2.45&&p.z<10),route.at(-1),route.reduce((a,b)=>a.z>b.z?a:b)]){
   const back=gardenRoute(p,{...start,room:'foyer',anchor:start},nav);
   assert(back?.every((q,k)=>!k||nav.safe(back[k-1],q)));
  }
 }
});
