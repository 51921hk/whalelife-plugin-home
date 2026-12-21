/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {deflateRawSync} from 'node:zlib';
import {starterIndex} from '../web/starter-index.mjs';
import {matchingStarter} from '../web/starter-cache.mjs';
import {unpack} from '../web/starter-worker.mjs';
import {loadModel,disposeModel} from '../web/glb-model.mjs';

const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const first=Object.keys(starterIndex)[0];
const fromDisk=hash=>readFile(new URL('../web/starter/'+hash+'.bin',import.meta.url));

test('Only the exact source and matching display size use the offline mesh',()=>{
 for(const [hash,spec] of Object.entries(starterIndex)){
  const span=spec[0]/1024;
  assert.equal(matchingStarter(hash,span,false,false),spec);
  assert.equal(matchingStarter(hash,span,true,false),null);
  assert.equal(matchingStarter(hash,span,false,true),null);
  assert.equal(matchingStarter(hash,span<1.6?2:.5,false,false),null);
 }
 for(const key of ['custom','toString','__proto__'])assert.equal(matchingStarter(key,.6,false,false),null);
});

test('The pixel predictor preserves all RGBA bytes, including transparent RGB, alpha and integer wrap',async()=>{
 const pixels=new Uint8Array([255,255,255,255,0,0,0,0,29,34,95,0,1,2,3,128]);
 const values=new Uint32Array(pixels.slice().buffer);
 for(let i=values.length-1;i>0;i--)values[i]-=values[i-1];
 const b=deflateRawSync(Buffer.concat([Buffer.from([1,2,3,4]),Buffer.from(values.buffer)]));
 const out=await unpack(b,[2,4,[[2,2,16]],sha(b)]);
 assert.deepEqual([...new Uint8Array(out.model)],[1,2,3,4]);
 assert.deepEqual(out.maps[0].data,pixels);
});

test('Corrupt, truncated and out-of-budget records fail before use',async()=>{
 const b=await fromDisk(first),spec=starterIndex[first];
 const bad=Buffer.from(b);bad[300]^=1;
 await assert.rejects(unpack(bad,spec),/checksum/);
 await assert.rejects(unpack(b.subarray(1),spec),/checksum/);
 await assert.rejects(unpack(b,[512,spec[1],[[2048,2048,16777216]],spec[3]]),/dimensions/);
});

test('Prepared geometry uses the exact bounds and real texture planes, with mipmaps',async()=>{
 const spec=starterIndex[first],{model,maps}=await unpack(await fromDisk(first),spec);
 const a=await loadModel(model,{planes:maps,box:spec[4]});
 const b=await loadModel(model,{planes:maps});
 assert.deepEqual(a.dimensions,b.dimensions);
 const seen=new Set();
 a.template.traverse(o=>{
  for(const m of [o.material].flat())if(m)for(const texture of Object.values(m)){
   if(!texture?.isTexture)continue;
   assert.ok(texture.isDataTexture);
   assert.ok(texture.generateMipmaps);
   assert.ok(maps.includes(texture.image)||maps.some(p=>p.data===texture.image.data));
   seen.add(texture.source);
  }
 });
 assert.equal(seen.size,maps.length);
 disposeModel(a.template);disposeModel(b.template);
});

test('All display packs have their declared digest and a complete geometry and pixel inventory',async()=>{
 let total=0;
 for(const [hash,[cap,mesh,images,digest,box]] of Object.entries(starterIndex)){
  assert.match(hash,/^[a-f0-9]{64}$/);
  assert.equal(sha(await fromDisk(hash)),digest);
  assert.ok(mesh>20&&box.length===6&&box.every(Number.isFinite));
  for(const [w,h,n] of images){assert.ok(w>0&&w<=cap&&h>0&&h<=cap);assert.equal(n,w*h*4);total++}
 }
 assert.equal(total,116);
});


import * as T from '../web/vendor/three.mjs';
import {retireUploads} from '../web/model-cache.mjs';
import {surfaceRG} from '../web/furniture-view.mjs';
import {roomIrradiance} from '../web/room-irradiance.mjs';

test('Stock surface packing preserves both channels, rejects alpha and selects a separate shader',()=>{
 const rgba=new Uint8Array([27,0,255,255,9,157,61,255,255,203,0,255]);
 assert.deepEqual([...surfaceRG(rgba)],[255,0,61,157,0,203]);
 rgba[7]=254;
 assert.equal(surfaceRG(rgba),null);
 const lighting=roomIrradiance();
 function variant(packed){
  const t=new T.Texture();t.userData.homeMetalRed=packed;
  const m=new T.MeshStandardMaterial({metalnessMap:t,roughnessMap:t});
  lighting.attach(new T.Mesh(new T.BoxGeometry(),m));
  const shader={uniforms:{},vertexShader:'',fragmentShader:'#include <metalnessmap_fragment>'};
  m.onBeforeCompile(shader);
  return [m.customProgramCacheKey(),shader.fragmentShader];
 }
 const a=variant(true),b=variant(false);
 assert.notEqual(a[0],b[0]);
 assert.match(a[1],/texelMetalness\.r/);
 assert.match(b[1],/#include <metalnessmap_fragment>/);
});

test('Retire only complete, immutable GPU uploads and close each shared bitmap once',()=>{
 const seen=new Set();
 let closed=0,lost=false;
 const renderer={getContext:()=>({isContextLost:()=>lost}),properties:{get:t=>({__webglTexture:seen.has(t)})}};
 const t=new T.Texture({width:8192,height:4096,close(){closed++}}),clone=t.clone();
 const video=new T.Texture({width:800,height:500,close(){assert.fail()}});
 video.isVideoTexture=true;
 seen.add(t);seen.add(video);
 assert.equal(retireUploads(renderer,[t,clone,video]),false);
 seen.add(clone);lost=true;
 assert.equal(retireUploads(renderer,[t,clone]),false);
 assert.equal(closed,0);
 lost=false;
 assert.ok(retireUploads(renderer,[t,clone,video]));
 assert.deepEqual(clone.image,{width:8192,height:4096});
 assert.equal(retireUploads(renderer,[t,clone]),false);
 assert.equal(closed,1);
});

test('A pending plane keeps its shared backing store until both samplers are ready',()=>{
 const raw=new Uint8Array(16);
 const a=new T.DataTexture(raw.subarray(0,8),2,1),b=new T.DataTexture(raw.subarray(8),2,1);
 const ready=new Set([a]);
 const renderer={getContext:()=>({isContextLost:()=>false}),properties:{get:t=>({__webglTexture:ready.has(t)})}};
 assert.equal(retireUploads(renderer,[a,b]),false);
 assert.equal(raw.byteLength,16);
 ready.add(b);
 assert.ok(retireUploads(renderer,[a,b]));
 if(raw.buffer.transfer)assert.equal(raw.byteLength,0);
 for(const t of [a,b])assert.deepEqual(t.image,{width:2,height:1});
});

import {combineOpaque,stockChannels} from '../web/display-glb.mjs';
import {startupBudget} from '../web/starter-cache.mjs';
import {linearPlanes} from '../web/starter-worker.mjs';
import {inspectGlb} from '../web/glb-format.mjs';

test('Opaque surfaces move only metal B and roughness G; alpha rejection is atomic',()=>{
 const mr=Uint8Array.of(241,12,90,255, 99,0,255,255, 5,252,0,255);
 const n=Uint8Array.of(1,2,3,255, 109,122,255,255, 8,9,10,255);
 for(const target of [mr,n]){
  target[11]=233;
  const before=n.slice();
  assert.equal(combineOpaque(mr,n),null);assert.deepEqual(n,before);
  target[11]=255;
 }
 assert.equal(combineOpaque(mr,n.subarray(0,4)),null);
 const red=combineOpaque(mr,n);
 assert.deepEqual([...red],[90,255,0]);
 assert.deepEqual([...n],[1,2,3,12,109,122,255,0,8,9,10,252]);
});

test('Verified starter keeps every linear channel and binds independent red and alpha samplers',async()=>{
 let pkg,header;
 for(const [hash,spec] of Object.entries(starterIndex)){
  if(spec[2].length!==3)continue;
  const record=await unpack(await fromDisk(hash),spec);
  const candidate=inspectGlb(new Uint8Array(record.model));
  if(stockChannels(candidate)){pkg=record;header=candidate;break}
 }
 assert.ok(pkg);
 assert.ok(stockChannels(header));
 for(const mutate of [
  j=>j.materials[0].alphaMode='MASK',
  j=>j.materials[0].normalTexture.texCoord=1,
  j=>j.materials[0].occlusionTexture={index:1},
  j=>j.samplers[1].wrapS=33071,
  j=>j.textures[2].source=1
 ]){
  const copy=structuredClone(header);mutate(copy);assert.ok(!stockChannels(copy));
 }
 const [base,mr,normal]=pkg.maps;
 const colour=sha(base.data),old=mr.data.slice(),prior=normal.data.slice();
 linearPlanes(pkg);
 assert.equal(sha(base.data),colour);
 assert.equal(mr.metal,true);assert.equal(mr.data.length,mr.width*mr.height);
 assert.equal(mr.data.buffer,normal.data.buffer);
 for(let i=0;i<mr.data.length;i++){
  const j=4*i;
  if(mr.data[i]!==old[j+2]||normal.data[j+3]!==old[j+1]||normal.data[j]!==prior[j]||
     normal.data[j+1]!==prior[j+1]||normal.data[j+2]!==prior[j+2])assert.fail('Unexpected pixel change at '+i);
 }
 const model=await loadModel(pkg.model,{planes:pkg.maps});
 const mat=model.template.getObjectByProperty('isMesh',true).material;
 assert.equal(mat.roughnessMap,mat.normalMap);
 assert.equal(mat.metalnessMap.format,T.RedFormat);
 assert.equal(mat.normalMap.format,T.RGBAFormat);
 assert.ok(mat.map.generateMipmaps&&mat.normalMap.generateMipmaps&&mat.metalnessMap.generateMipmaps);
 roomIrradiance().attach(model.template);
 const shader={uniforms:{},fragmentShader:'#include <metalnessmap_fragment>\n#include <roughnessmap_fragment>'};
 mat.onBeforeCompile(shader);
 assert.match(shader.fragmentShader,/texelMetalness\.r/);
 assert.match(shader.fragmentShader,/texelRoughness\.a/);
 disposeModel(model.template);
});

test('Memory hints bound pending uploads without selecting a smaller texture size',async()=>{
 const full=startupBudget(true,false),limited=startupBudget(true,true);
 assert.ok(limited.depth<full.depth&&limited.limit<full.limit&&limited.budget<full.budget);
 assert.ok(limited.budget<=48*1024**2);
 const m=await import('../web/model-cache.mjs?test-budget');
 const original=m.original;
 m.checkQueue(new Response(null,{headers:{'X-Home-Queue':'limited'}}));
 assert.equal(m.conserve,true);assert.equal(m.original,original);
});

test('An interrupted full-quality startup retries once at the original quality',async()=>{
 const storage=['localStorage','sessionStorage'],saved=storage.map(k=>Object.getOwnPropertyDescriptor(globalThis,k));
 const keys=new Map([['whalelife-home-hd-v1','1'],['whalelife-home-retry-small-v1','1']]);
 const store={getItem:k=>keys.get(k),removeItem:k=>keys.delete(k),setItem:(k,v)=>keys.set(k,v)};
 try{
  for(const k of storage)Object.defineProperty(globalThis,k,{configurable:true,value:store});
  const retry=await import('../web/model-cache.mjs?test-original-after-loss');
  assert.ok(retry.original&&retry.serialOriginal&&retry.conserve);
  assert.equal(retry.recovery,false);
  assert.equal(retry.requestRecovery(store),false);
  const normal=await import('../web/model-cache.mjs?test-next-launch');
  assert.equal(normal.serialOriginal,false);assert.equal(normal.original,true);
  assert.equal(keys.get('whalelife-home-hd-v1'),'1');
 }finally{
  storage.forEach((k,i)=>{if(saved[i])Object.defineProperty(globalThis,k,saved[i]);else delete globalThis[k]});
 }
});

import {hdIndex} from '../web/hd-index.mjs';
import {hdStarter} from '../web/starter-cache.mjs';
import {rigPair} from '../web/glb-model.mjs';

test('Original mode distinguishes raw, fitted, unavailable and user-defined sources',()=>{
 const keys=Object.keys(hdIndex).filter(k=>!k.startsWith('fit-'));
 assert.ok(keys.length>0);
 for(const key of keys){
  assert.ok(Object.hasOwn(starterIndex,key));
  assert.equal(hdStarter(key,new Set()),null);
  assert.equal(hdStarter(key,new Set([key.slice(0,24)])),null);
  assert.equal(hdStarter(key,new Set([key])),hdIndex[key]);
  assert.equal(hdStarter(key,new Set(['+'+key])),hdIndex['fit-'+key]??null);
 }
 for(const key of ['custom','__proto__','constructor','fit-'+keys[0]])assert.equal(hdStarter(key,new Set([key])),null);
});

test('All original display records are content-addressed with full-size maps',async()=>{
 for(const [key,spec] of Object.entries(hdIndex)){
  const [edge,len,planes,digest,bounds,source,packed,derivative]=spec;
  assert.match(key,/^(?:fit-)?[a-f0-9]{64}$/);
  assert.ok(edge===2048&&len>0&&source>0&&bounds.length===6&&bounds.every(Number.isFinite));
  if(key.startsWith('fit-'))assert.match(derivative,/^[a-f0-9]{64}$/);
  assert.ok(planes.length&&planes.every(([w,h,n],i)=>w===edge&&h===edge&&
    (n===4*w*h||i===1&&n===w*h&&planes.length===3)));
  const b=await fromDisk('hd-'+digest);
  assert.equal(b.length,packed);
  assert.equal(sha(b),digest);
 }
});

test('An HD surface decodes exactly once, remains mipmapped and rejects damaged records',async()=>{
 const spec=Object.values(hdIndex).find(([edge,,maps])=>maps[1]?.[2]===edge*edge);
 assert.ok(spec);
 const b=await fromDisk('hd-'+spec[3]);
 const {model,maps}=await unpack(b,spec);
 assert.equal(maps[1].metal,true);
 assert.equal(maps[1].data.buffer,maps[2].data.buffer);
 const loaded=await loadModel(model,{planes:maps,box:spec[4]});
 const mat=loaded.template.getObjectByProperty('isMesh',true).material;
 assert.equal(mat.metalnessMap.format,T.RedFormat);
 assert.equal(mat.normalMap,mat.roughnessMap);
 assert.ok(mat.map.generateMipmaps&&mat.normalMap.generateMipmaps&&mat.metalnessMap.generateMipmaps);
 disposeModel(loaded.template);
 await assert.rejects(unpack(b,spec.slice(0,5)),/dimensions/);
 await assert.rejects(unpack(b.subarray(1),spec),/size/);
 b[0]^=1;
 await assert.rejects(unpack(b,spec),/checksum/);
});

test('Custom samplers, alpha and other map consumers prevent rig channel packing',()=>{
 const rig={materials:[{pbrMetallicRoughness:{baseColorTexture:{index:0},metallicRoughnessTexture:{index:1}},
  normalTexture:{index:2}}],textures:[0,1,2].map(source=>({source})),
  images:[0,1,2].map(bufferView=>({bufferView,mimeType:'image/png'}))};
 assert.equal(rigPair(rig),true);
 for(const mutate of [j=>j.materials[0].alphaMode='MASK',j=>j.materials[0].occlusionTexture={index:1},
  j=>j.textures[2].source=1,j=>j.materials[0].normalTexture.texCoord=1,
  j=>{j.textures[1].sampler=0;j.samplers=[{wrapS:33071}]},
  j=>j.materials[0].extensions={KHR_materials_specular:{specularTexture:{index:1}}}]){
  const copy=structuredClone(rig);mutate(copy);assert.ok(!rigPair(copy));
 }
});

test('A lamp clone calling its template hook installs the room lighting uniforms once',()=>{
 const light=roomIrradiance(),src=new T.Mesh(new T.BufferGeometry(),new T.MeshStandardMaterial());
 light.attach(src);
 const lamp=new T.Mesh(src.geometry,src.material.clone());
 lamp.material.onBeforeCompile=src.material.onBeforeCompile;
 light.attach(lamp);
 const shader={uniforms:{},fragmentShader:'#include <lights_fragment_end>'};
 lamp.material.onBeforeCompile(shader);
 assert.ok(shader.uniforms.homePower0);
 assert.equal(shader.fragmentShader.split('uniform vec3 homePower0').length,2);
 src.geometry.dispose();lamp.material.dispose();src.material.dispose();
});

