/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {Readable} from 'node:stream';
import {bedRest} from '../web/resident-rest.mjs';
import {quiltBed} from '../web/resident-activity.mjs';
import {Group,Mesh,BoxGeometry} from '../web/vendor/three.mjs';
import {holdingSeat,pairTime} from '../web/household.mjs';
import {occupancy} from '../web/home-circuits.mjs';
import {recentLines} from '../web/watch-frames.mjs';
import {transcript} from '../watch-vision.ts';
import {homeSocial} from '../life/home-social.mjs';
import {livingPlayer} from '../web/living-player.mjs';

test('The moving quilt clears the feet on entry and exit and restores the shared geometry',()=>{
 const root=new Group(),actor=new Group(),body=new Group();
 const original=new BoxGeometry(.7,.13,.46),mesh=new Mesh(original);
 root.add(mesh);
 const bed=bedRest({instance:()=>({root})},()=>{});
 const read=t=>{
  bed.place(actor,body,{id:'bed',model:quiltBed},false,1,t);
  return [...mesh.morphTargetInfluences];
 };
 const entry=read(.83);
 assert(entry[1]>.86&&entry[2]>.95);
 assert.deepEqual(read(1),[0,0,0]);
 assert.deepEqual(read(.83),entry);
 bed.clear();assert.equal(mesh.geometry,original);
});

test('An invitation cannot pin a yielding detour or a departing viewer',()=>{
 const seat={kind:'sofa',motion:'sit'};
 assert(holdingSeat(true,{kind:'tv'},seat));
 assert(!holdingSeat(true,{yielding:true},seat));
 assert(!holdingSeat(true,{}, {...seat,leaving:true}));
 assert(!holdingSeat(true,{kind:'tv'},{motion:'walk'}));
 assert(!holdingSeat(false,{},seat));
});

test('Long frame: sampled and committed clocks have the same maximum step',()=>{
 const last=49;
 const t=last+.805,seen=pairTime(t,last),debt=t-seen;
 assert(Math.abs(seen-last-.12)<1e-8);
 assert.equal(t-debt,seen);
 assert.equal(pairTime(t,0),t);
 assert.equal(pairTime(last+.011,last),last+.011);
});

test('Meal chairs count toward the actual dining light and release independently',()=>{
 const diners=[9.1,10.6].map(x=>({x,z:6.5,motion:'sit',kind:'meal'}));
 assert.equal(occupancy(diners).foyer,2);
 assert.equal(occupancy(diners).living,0);
 assert.equal(occupancy(diners.slice(1)).foyer,1);
 assert.equal(occupancy([]).foyer,0);
});

test('The server and the HTML player agree on long cues, future, malformed and expired timestamps',()=>{
 const lines=recentLines({currentTime:48.7},{cues:[{a:.1,b:81.5,t:'long cue'}]});
 assert.match(transcript(lines,48.7),/long cue/);
 assert.equal(transcript([{time:0,end:-1,text:'bad'},{time:60,end:72,text:'future'}],48.7),'');
 assert.equal(transcript(lines,115),'');
 assert.match(transcript([{time:47,text:'legacy'}],48.7),/legacy/);
});

test('An unavailable video cannot spawn an unverified embed or a stuck waiting state',async()=>{
 const prev=globalThis.fetch,old=globalThis.window;globalThis.window=new EventTarget();
 try{
  const states=[],messages=[];let embeds=0;
  const player=livingPlayer({append(){embeds++}},state=>states.push(state),s=>messages.push(s));
  globalThis.fetch=async url=>Response.json(url.includes('resolve=')?{unavailable:true,reason:'unavailable'}:{items:[]});
  await player.load({kind:'bili',page:'https://www.bilibili.com/video/BV1GJ411x7h7/',embed:'https://player.bilibili.com/'},true,false);
  assert.equal(embeds,0);assert.equal(states.at(-1),'error');assert.equal(messages.at(-1),'unavailable');
  player.clear();
 }finally{globalThis.fetch=prev;if(old)globalThis.window=old;else delete globalThis.window}
});

test('Group preview is scoped to a current grant, including an in-flight read and another permitted group',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'home-grant-')),ctrl=new AbortController();
 const {signal}=ctrl;
 const group=n=>({id:String(1e4+n),name:'room-'+n}),both=[group(1),group(2)];
 let groups=both,handler,delay,entered;
 const api={homeGroupApiVersion:'1.0.0',status:async()=>({connected:true,account:String(1e4),groups}),
  async read(){entered?.();await delay;return {rows:[{name:'user',text:'preview'}]}}};
 try{
  homeSocial({signal,optional(_,f){f({service:api,signal})},web:{api(_,f){handler=f},page(){}}},dir,
   {current:()=>({active:{kind:'phoneChat',token:'test'}})});
  async function request(cmd){
   let value;
   await handler(Object.assign(Readable.from([Buffer.from(JSON.stringify(cmd||{}))]),{method:cmd?'POST':'GET',headers:{'content-type':'application/json'}}),
    {writeHead(c){assert.equal(c,200)},end(d){value=JSON.parse(d)}},{signal});
   return value;
  }
  const read={op:'read',token:'test'};
  await request({op:'settings',enabled:true,allow:both.map(g=>g.id),mode:'read',cooldown:1});
  assert.match((await request(read)).last,/preview/);
  const start=Promise.withResolvers(),end=Promise.withResolvers();
  entered=start.resolve;delay=end.promise;
  const pending=request(read);await start.promise;groups=both.slice(1);
  const revoked=await request();assert.equal(revoked.ready,true);assert.equal(revoked.last,'');
  end.resolve();const stale=await pending;assert.equal(stale.last,'');assert(!stale.rows);
  groups=[];assert.equal((await request()).ready,false);
 }finally{ctrl.abort();fs.rmSync(dir,{recursive:true,force:true})}
});

test('The stock eye material consumes bounded gaze independently of blinking',async()=>{
 const {stockEyelids}=await import('../web/resident-eyes.mjs');
 const {Texture,MeshStandardMaterial,ShaderLib}=await import('../web/vendor/three.mjs');
 const material=new MeshStandardMaterial({map:new Texture()});
 const render=stockEyelids({getObjectByProperty(){return {material}}});
 const shader={...ShaderLib.standard,uniforms:{}};
 material.onBeforeCompile(shader);
 render(0,-5,.8);
 assert.deepEqual(shader.uniforms.eyeGaze.value.toArray(),[-1,.8]);
 render(.5,1,1);assert.deepEqual(shader.uniforms.eyeGaze.value.toArray(),[.5,.5]);
 render(1,1,1,1);assert.equal(shader.uniforms.eyeGaze.value.length(),0);
 assert.deepEqual(shader.uniforms.lidPose.value.toArray(),[1,1]);
});
