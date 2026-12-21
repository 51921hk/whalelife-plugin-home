/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../web/vendor/three.mjs';
import {imageQueue,loadModel,disposeModel} from '../web/glb-model.mjs';
import {writeBuffer,readBuffer,requestRecovery,takeRecovery} from '../web/model-cache.mjs';
import {legPrograms} from '../web/wear.mjs';
import {televisionSurface} from '../web/tv-panel.mjs';
import {roomFrame} from '../web/room-frame.mjs';
const turn=()=>new Promise(done=>setImmediate(done));

test('Decoders share a FIFO pixel budget, allow a single oversized job and release on error',async()=>{
 const schedule=imageQueue(2,8),order=[],release=[];
 const start=(n,weight)=>schedule(weight,()=>new Promise(done=>{order.push(n);release[n]=done}));
 const jobs=[start(0,3),start(1,3),start(2,1),start(3,10),start(4,3)];
 await turn();assert.deepEqual(order,[0,1]);
 release[1]();await turn();assert.deepEqual(order,[0,1,2]);
 release[2]();await turn();assert.equal(order.length,3);
 release[0]();await turn();assert.deepEqual(order,[0,1,2,3]);
 release[3]();await turn();release[4]();await Promise.all(jobs);
 await assert.rejects(schedule(7,()=>{throw Error('bad bitmap')}),/bad bitmap/);
 assert.equal(await schedule(8,()=>7),7);
});
function fixture(){
 const doc={asset:{version:'2.0'},scenes:[{nodes:[0]}],nodes:[{mesh:0}],
  meshes:[{primitives:[{material:0,attributes:{POSITION:0}}]}],
  accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3',min:[0,0,0],max:[1,1,1]}],
  materials:[{pbrMetallicRoughness:{baseColorTexture:{index:0}},emissiveTexture:{index:1}}],
  textures:[{source:0,sampler:0},{source:0,sampler:1}],samplers:[{wrapS:33071},{wrapS:10497}],
  images:[{bufferView:1,mimeType:'image/png'}],buffers:[{byteLength:60}],
  bufferViews:[{buffer:0,byteLength:36},{buffer:0,byteOffset:36,byteLength:24}]};
 const json=Buffer.from(JSON.stringify(doc)),pad=(json.length+3)&~3,offset=28+pad;
 const raw=Buffer.alloc(offset+60,32);
 for(const [i,n] of [0x46546c67,2,raw.length,pad,0x4e4f534a].entries())raw.writeUInt32LE(n,i*4);
 json.copy(raw,20);raw.writeUInt32LE(60,offset-8);raw.writeUInt32LE(0x004e4942,offset-4);
 new Float32Array(raw.buffer,raw.byteOffset+offset,9).set([0,0,0,1,0,0,0,1,1]);
 const image=raw.subarray(offset+36);
 image.writeUInt32BE(0x89504e47);image.writeUInt32BE(0x0d0a1a0a,4);image.writeUInt32BE(0x49484452,12);
 image.writeUInt32BE(4096,16);image.writeUInt32BE(2048,20);
 return raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength);
}
test('Embedded image uses the BIN bytes directly, shares sampler source and retries one transient decode',async()=>{
 const previous=globalThis.createImageBitmap,old=globalThis.fetch;
 let decodes=0,fetches=0,closed=0;
 try{
  globalThis.fetch=async()=>{fetches++;throw Error('Unexpected network')};
  globalThis.createImageBitmap=async(blob,options)=>{
   decodes++;assert.equal(blob.size,24);assert.equal(blob.type,'image/png');
   assert.deepEqual([options.resizeWidth,options.resizeHeight],[1024,512]);
   if(decodes===1)throw new DOMException('busy','InvalidStateError');
   return {width:1024,height:512,close(){closed++}};
  };
  const {template}=await loadModel(fixture(),{span:1});
  const mat=template.getObjectByProperty('isMesh',true).material;
  assert.equal(decodes,2);assert.equal(fetches,0);
  assert.notEqual(mat.map,mat.emissiveMap);assert.equal(mat.map.source,mat.emissiveMap.source);
  assert.notEqual(mat.map.wrapS,mat.emissiveMap.wrapS);
  assert.equal(mat.map.flipY,false);assert.equal(mat.map.colorSpace,T.SRGBColorSpace);
  disposeModel(template);assert.equal(closed,1);
  globalThis.createImageBitmap=async()=>{decodes++;throw Error('invalid')};
  await assert.rejects(loadModel(fixture(),{span:1}),/贴图/);
  assert.equal(decodes,4);
 }finally{
  if(previous)globalThis.createImageBitmap=previous;else delete globalThis.createImageBitmap;
  globalThis.fetch=old;
 }
});
test('Model reads retry only an interrupted fetch, never a 404 or an aborted request',async()=>{
 let attempts=0;
 const {b}=await readBuffer(()=>{if(!attempts++)throw TypeError('network');return new Response('ok')});
 assert.equal(b.byteLength,2);assert.equal(attempts,2);
 await assert.rejects(readBuffer(()=>{attempts++;return new Response('',{status:404})}),/404/);assert.equal(attempts,3);
 const ctrl=new AbortController();
 await assert.rejects(readBuffer(()=>{attempts++;ctrl.abort();throw TypeError('network')},ctrl.signal),{name:'AbortError'});
 assert.equal(attempts,4);
});
test('Excess cache writes never allocate another copy, errors cannot hold the queue',async()=>{
 let called=0;
 const store={put:async()=>{called++;throw Error('quota')}};
 await writeBuffer(store,'x',{byteLength:64*1024*1024+1},{});assert.equal(called,0);
 await writeBuffer(store,'x',new ArrayBuffer(32),{});await writeBuffer(store,'y',new ArrayBuffer(32),{});
 assert.equal(called,2);
});
test('Startup recovery is single-use and unavailable storage cannot cause a reload loop',()=>{
 const data=new Map([['whalelife-home-hd-v1','1']]);
 const storage={getItem:k=>data.get(k),removeItem:k=>data.delete(k),setItem:(k,v)=>data.set(k,v)};
 assert(!takeRecovery(storage));assert(requestRecovery(storage));assert(takeRecovery(storage));assert(!takeRecovery(storage));
 assert.equal(data.get('whalelife-home-hd-v1'),'1');assert(!requestRecovery(null));assert(!takeRecovery(null));
});
test('Skin and TV preflight compile the actual variants without a live video, then release the stand-ins',async()=>{
 const scene=new T.Scene(),surface=televisionSurface(scene,()=>{}),plane=scene.getObjectByName('tv-picture');
 await surface.prepare(mesh=>{
  assert.equal(mesh,plane);assert(!mesh.visible);assert(mesh.material.map.isVideoTexture);
  assert.equal(mesh.material.map.colorSpace,T.SRGBColorSpace);assert(!mesh.material.map.image);
 });
 assert.equal(plane.material.map,null);
 const legs=legPrograms();scene.add(legs.root);
 assert.deepEqual(legs.root.children.map(o=>o.material.customProgramCacheKey()),[
  'home-skin-fill/ground/dress-transition','skirt-lining-2/ground/dress-transition'
 ]);
 assert(legs.root.children.every(o=>o.isSkinnedMesh&&o.receiveShadow&&o.geometry.attributes.color.itemSize===3));
 legs.finish();assert.equal(scene.children.length,1);assert.equal(scene.children[0],plane);
});
test('The room checks GPU framebuffer completeness only on allocation, resize and context restoration',()=>{
 const el=Object.assign(new EventTarget(),{width:640,height:360});
 let checks=0;
 const renderer={domElement:el,capabilities:{isWebGL2:true,maxSamples:4},shadowMap:{needsUpdate:false},
  outputColorSpace:T.SRGBColorSpace,render(){},setRenderTarget(){},getContext:()=>({FRAMEBUFFER_COMPLETE:1,checkFramebufferStatus(){checks++;return 1}})};
 const frame=roomFrame(renderer,new T.Scene(),new T.Camera(),new T.Group());
 const draw=()=>frame.draw('fixed',true,true);
 draw();frame.refreshLayers();draw();frame.refreshLayers();draw();assert.equal(checks,1);
 el.width+=1;draw();assert.equal(checks,2);
 el.dispatchEvent(new Event('webglcontextrestored'));draw();assert.equal(checks,3);
});
