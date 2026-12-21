/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,existsSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {modelStore,assignModel,editModel} from '../model-store.ts';
import {modelView} from '../residents.mjs';
import {describe} from '../web/home-state.mjs';
import {registerHomeNow} from '../bridge-peer.ts';
import {checkResident} from '../web/model-rules.mjs';
const file=name=>readFileSync(new URL('../web/models/'+name,import.meta.url));
const fish=file('大肥鱼.glb');
const id='a'.repeat(64);
const profile=()=>({path:'',avatar:'',models:[{id,name:'自选',height:.88,enabled:true}]});

test('built-in GLB passes, a prop, broken data and an oversized file are rejected',()=>{
 assert.equal(checkResident(fish).joints,50);
 assert.throws(()=>checkResident(file('handset.glb')),/蒙皮/);
 assert.throws(()=>checkResident(fish.subarray(0,19)),/不完整/);
 assert.throws(()=>checkResident({byteLength:64*1024**2+1}),/64 MiB/);
});
test('identify a missing named bone and reject external textures',()=>{
 const bytes=Buffer.from(fish);
 const p=bytes.indexOf('LeftArm');
 assert(p>0);bytes.write('LeftXXX',p);
 assert.throws(()=>checkResident(bytes),/LeftArm/);
 const json=Buffer.from(JSON.stringify({asset:{version:'2.0'},meshes:[{}],images:[{uri:'outside.png'}]}));
 const b=Buffer.alloc(20+Math.ceil(json.length/4)*4,32);
 for(const [i,v] of [0x46546c67,2,b.length,b.length-20,0x4e4f534a].entries())b.writeUInt32LE(v,i*4);
 json.copy(b,20);
 assert.throws(()=>checkResident(b),/嵌入贴图/);
});
test('both roles share an import, editing is bounded, disabling or deleting falls back',()=>{
 const c=profile();
 for(const role of ['primary','companion'])assignModel(c,id,role);
 assert.equal(c.primaryScale,.88);assert.equal(c.scale,.88);
 assert.throws(()=>editModel(c,{op:'delete',id:''}),/受保护/);
 assert.throws(()=>editModel(c,{op:'edit',id,name:'a',height:2}),/身高/);
 editModel(c,{op:'edit',id,name:'新造型',note:'备注',height:.96});
 assert.equal(c.models[0].name,'新造型');assert.equal(c.primaryScale,.96);
 editModel(c,{op:'enable',id,enabled:false});
 assert.deepEqual([c.avatar,c.path,c.primaryScale,c.scale],['','',1,.87]);
 assert.throws(()=>assignModel(c,id,'primary'),/启用/);
 editModel(c,{op:'enable',id,enabled:true});
 for(const role of ['primary','companion'])assignModel(c,id,role);
 editModel(c,{op:'delete',id});
 assert.deepEqual([c.models,c.avatar,c.path],[[],'','']);
});
test('model library survives reopening, uses the local user directory and removes the stored file',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'home-library-')),original=process.env.USERPROFILE,home=process.env.HOME;
 t.after(()=>{
  for(const [k,v] of [['USERPROFILE',original],['HOME',home]])if(v===undefined)delete process.env[k];else process.env[k]=v;
  rmSync(dir,{recursive:true,force:true});
 });
 process.env.USERPROFILE=process.env.HOME=dir;
 const db=new Map(),ctx={config:{read:async k=>structuredClone(db.get(k)),save:async(k,v)=>db.set(k,structuredClone(v))}};
 let lib=modelStore(ctx);
 assert.equal((await lib.state()).intro,!['house.json','household-v1.json','furniture-layout.json','life/agenda-v1.json','residents-v1.json'].some(p=>existsSync(new URL('../data/'+p,import.meta.url))));
 const folder=join(dir,'WhaleLife','home-models',db.get('local-library.json').id);
 assert.equal(await lib.bank(),join(folder,'motion-bank.json'));
 const c=await lib.read();
 await lib.upload(c,fish,{role:'primary',name:'示例',height:1});await lib.complete();
 lib=modelStore(ctx);
 assert.equal((await lib.state()).intro,false);
 assert.equal(lib.selected().name,'示例');
 const f=join(folder,c.avatar+'.glb');assert.deepEqual(readFileSync(f),fish);
 await assert.rejects(lib.upload(await lib.read(),fish,{name:'同一个'}),/已在库中/);
 const next=await lib.read();editModel(next,{op:'delete',id:c.avatar});await lib.commit(next);
 await lib.drop(c.avatar);assert(!existsSync(f));assert.equal((await modelStore(ctx).read()).avatar,'');
});
test('home_now resolves the selected role and persona at call time',async()=>{
 let op,modelName='默认',bound='';
 const scene={room:'客厅',place:'沙发',motion:'sit',description:'在客厅读书',action:'读书',residentId:'primary',startedAt:Date.now()};
 registerHomeNow({tools:{registerTransient:t=>op=t}},()=>({...scene,modelName}),()=>bound);
 const query=async personaId=>(await op.run({},{personaId})).content;
 assert.equal((await query('one')).modelName,'默认');
 bound='two';modelName='新住户';
 assert.equal((await query('one')).available,false);
 const now=await query('two');
 assert.deepEqual([now.modelName,now.room,now.action],['新住户','客厅','读书']);
});

test('whole avatars never report clothing from an inactive wardrobe, both roles keep their slots',()=>{
 for(const residentId of ['primary','companion']){
  const p={residentId,outfit:'外套',shoes:'拖鞋',action:'读书'};
  const standalone=modelView(p,{name:'整模'});
  assert.equal(standalone.outfit,'自定义整模');assert.equal(standalone.shoes,'');
  assert.equal(standalone.action,p.action);
  assert.equal(modelView(p,null).outfit,'外套');
  assert.equal(modelView(p,{name:'造型',fit:'layered'}).shoes,'拖鞋');
 }
});
test('walking to the garden reports the room actually reached',()=>{
 const at=(x,z)=>describe('primary',{motion:'walk',kind:'garden',place:'庭院',x,z},'schedule',{}, {},'',null,Date.now());
 const inside=at(11.511,6.86),out=at(12.18,14.4);
 assert.equal(inside.room,'餐厅');assert.equal(inside.place,'途中');assert.equal(inside.action,'走路');
 assert.equal(out.room,'庭院');assert.equal(out.action,'在庭院散步');
});
