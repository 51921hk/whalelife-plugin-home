/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {precisionBand,eyeRange,precisionUrls,bestLevel,switchDelay,sharedLodReads} from '../web/precision-policy.mjs';

const row={id:'e'.repeat(64),lod:2,lodAuto:true,lods:{1:{hash:'a'.repeat(64)},2:{hash:'b'.repeat(64)},3:{hash:'c'.repeat(64)}}};
const urls=precisionUrls(row);
test('A fixed orbit range responds to apparent scale, including short portrait edges',()=>{
 for(const span of [27,40]){
  assert.equal(precisionBand(span,false),'far');
  assert.equal(precisionBand(span/2,false),'middle');
  assert.equal(precisionBand(span/4.35,false),'near');
 }
});
test('A close first-person view stays detailed and zooming in compensates for distance',()=>{
 assert.equal(precisionBand(eyeRange(1.8,79),true),'near');
 assert.equal(precisionBand(eyeRange(4,69),true),'middle');
 assert.equal(precisionBand(eyeRange(9,69),true),'far');
 assert.equal(precisionBand(eyeRange(9,20),true),'near');
});
test('Zoom and footstep jitter cannot bounce between tiers at either threshold',()=>{
 for(const [eye,close,far] of [[true,2.65,7],[false,10.8,22]]){
  for(const n of [.97,1.03]){
   assert.equal(precisionBand(close*n,eye,'near'),'near');
   assert.equal(precisionBand(close*n,eye,'middle'),'middle');
   assert.equal(precisionBand(far*n,eye,'middle'),'middle');
   assert.equal(precisionBand(far*n,eye,'far'),'far');
  }
  assert.equal(precisionBand(close*.5,eye,'far'),'near');
  assert.equal(precisionBand(far*1.5,eye,'near'),'far');
 }
});
test('Two visible residents share a policy, not a live tier or manual choice',()=>{
 assert.equal(bestLevel('near',true,urls),0);
 assert.equal(bestLevel('middle',false,urls),1);
 assert.equal(bestLevel('middle',true,urls),2);
 assert.equal(bestLevel('far',true,urls),3);
 assert.equal(bestLevel('far',false,urls),3);
 assert.equal(row.lod,2);
});
test('All subsets of optional tiers fall back toward the original only',()=>{
 for(let mask=0;mask<8;mask++){
  const slots=precisionUrls({...row,lods:Object.fromEntries(Object.entries(row.lods).filter(([i])=>mask&(1<<(i-1))))});
  for(const [band,duo,max] of [['near',true,0],['middle',false,1],['middle',true,2],['far',false,3]]){
   const expected=[3,2,1,0].find(i=>i<=max&&(!i||mask&(1<<(i-1))));
   assert.equal(bestLevel(band,duo,slots),expected);
  }
 }
});
test('Failed or invalid variants are skipped without excluding a later import',()=>{
 const missing=new Set([urls[2],urls[3]]);
 assert.equal(bestLevel('far',false,urls,missing),1);
 const changed=precisionUrls({...row,lods:{...row.lods,3:{hash:'f'.repeat(64)}}});
 assert.equal(bestLevel('far',false,changed,missing),3);
 const corrupt=precisionUrls({id:row.id,lods:{2:{hash:'broken'}}});
 assert.equal(bestLevel('far',true,corrupt),0);
 assert.equal(urls[0],'./avatar?id='+row.id);
});
test('Restoring original quality is immediate, reducing quality is delayed',()=>{
 assert.equal(switchDelay(3,0),0);
 assert(switchDelay(3,1)>0&&switchDelay(3,1)<switchDelay(1,3));
 assert(switchDelay(0,2)>=500);
});

test('Two simultaneous switches read once and one cancellation leaves the peer alive',async()=>{
 const reads=[];
 const get=sharedLodReads((url,signal)=>new Promise(resolve=>reads.push({url,signal,resolve})));
 const a=new AbortController(),b=new AbortController();
 const first=get(urls[1],a.signal),second=get(urls[1],b.signal);
 assert.equal(reads.length,1);
 a.abort();
 assert(!reads[0].signal.aborted);
 reads[0].resolve('shared');
 await assert.rejects(first,{name:'AbortError'});
 assert.equal(await second,'shared');
 const next=get(urls[1],b.signal);
 assert.equal(reads.length,2);
 reads[1].resolve('fresh');
 assert.equal(await next,'fresh');
});
test('Cancelling all readers releases the transfer and permits a fresh request of the same URL',async()=>{
 const requests=[];
 const get=sharedLodReads((url,signal)=>new Promise((resolve,reject)=>{
  requests.push({url,signal,resolve});
  signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
 }));
 const a=new AbortController();
 const first=get(urls[1],a.signal),second=get(urls[1],a.signal);
 a.abort();
 assert(requests[0].signal.aborted);
 const fresh=get(urls[1],new AbortController().signal);
 await Promise.all([first,second].map(p=>assert.rejects(p,{name:'AbortError'})));
 requests[1].resolve('ok');assert.equal(await fresh,'ok');
});
