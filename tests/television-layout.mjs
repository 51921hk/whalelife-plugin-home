/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {furnitureRoutes} from '../furniture.ts';

const id='tv-first',other='tv-second',session='1'.repeat(32);
const video='local-video:'+'2'.repeat(36),next='local-video:'+'3'.repeat(36);

async function standby(){
 const handlers={},changes=[];
 let data={version:1,revision:0,categories:[],assets:[{id:'set',name:'电视'},{id:'desk',name:'茶几'}],
  items:[{id,assetId:'set',video},{id:other,assetId:'set'},{id:'table',assetId:'desk',locked:true}]};
 furnitureRoutes({
  config:{read:async()=>structuredClone(data),save:async(k,v)=>{data=structuredClone(v)}},
  web:{page(){},api:(path,handle)=>handlers[path]=handle}
 },kind=>changes.push(kind));
 async function send(path,cmd){
  const req=Object.assign([Buffer.from(JSON.stringify(cmd))],{headers:{'content-type':'application/json'}});
  const res={writeHead(status){this.status=status},end(payload){this.payload=JSON.parse(payload)}};
  await handlers['/plugins/home/'+path](req,res,{signal:new AbortController().signal});
  assert.equal(res.status,200,res.payload?.error);
  return res.payload;
 }
 await send('room-state',[{type:'tv-open',op:'a'.repeat(32),id,session,standby:true},
  {type:'tv-mode',op:'b'.repeat(32),id,session,mode:'web',keyword:'test',page:2}]);
 changes.length=0;
 const edit=(type,id,fields={})=>send('furniture',{editing:true,revision:data.revision,type,id,...fields});
 assert.equal(data.room.tv.video,'');
 return {edit,changes,before:structuredClone(data.room)};
}

test('Editing furniture, including a second TV, leaves a standby selection alone',async()=>{
 const {edit,before,changes}=await standby();
 await edit('set-lock','table',{locked:false});
 await edit('set-video',other,{video:next});
 const after=await edit('set-lock',id,{locked:true});
 assert.deepEqual(after.room,before);
 assert.equal(after.items.find(i=>i.id===id).video,video);
 assert.deepEqual(changes,['furniture','furniture','furniture']);
});

test('Explicitly choosing a programme updates only the target TV, including reselecting its stored programme',async()=>{
 const {edit,changes,before}=await standby();
 const first=await edit('set-video',id,{video});
 assert.equal(first.room.tv.video,video);
 const second=await edit('set-video',id,{video:next});
 assert.equal(second.room.tv.video,next);
 assert.equal(second.room.revision,before.revision+2);
 assert.equal(second.room.tv.session,session);
 assert.equal(changes.filter(k=>k==='room').length,2);
});

test('Removing the active TV or changing its device type still clears the live session',async()=>{
 for(const type of ['remove','set-device']){
  const {edit,changes}=await standby();
  const result=await edit(type,id,{device:'none'});
  assert.equal(result.room.tv,null);
  assert.deepEqual(changes,['furniture','room']);
 }
});
