/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,existsSync,rmSync,readdirSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {modelStore,assignModel,editModel} from '../model-store.ts';
import {registerHouseholdRoutes} from '../household.ts';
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
function localLibrary(t){
 const dir=mkdtempSync(join(tmpdir(),'home-library-')),original=process.env.USERPROFILE,home=process.env.HOME;
 t.after(()=>{
  for(const [k,v] of [['USERPROFILE',original],['HOME',home]])if(v===undefined)delete process.env[k];else process.env[k]=v;
  rmSync(dir,{recursive:true,force:true});
 });
 process.env.USERPROFILE=process.env.HOME=dir;
 const db=new Map(),ctx={config:{read:async k=>structuredClone(db.get(k)),save:async(k,v)=>db.set(k,structuredClone(v))}};
 return {dir,db,ctx};
}
test('model library survives reopening, uses the local user directory and removes the stored file',async t=>{
 const {dir,db,ctx}=localLibrary(t);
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

// Shorten the stock model's index list without touching its skin or textures.
function reduced(triangles){
 const end=20+fish.readUInt32LE(12),g=JSON.parse(fish.subarray(20,end));
 g.accessors[g.meshes[0].primitives[0].indices].count-=triangles*3;
 const json=Buffer.from(JSON.stringify(g)),head=Buffer.alloc(20+Math.ceil(json.length/4)*4,32);
 fish.copy(head,0,0,20);head.writeUInt32LE(head.length+fish.length-end,8);head.writeUInt32LE(head.length-20,12);
 json.copy(head,20);return Buffer.concat([head,fish.subarray(end)]);
}
async function lodLibrary(t){
 const {ctx,db,dir}=localLibrary(t),lib=modelStore(ctx),pages={},actions={},signal=new AbortController().signal;
 ctx.web={page:(key,fn)=>pages[key]=fn,api:(key,fn)=>actions[key]=fn};
 registerHouseholdRoutes(ctx,lib);
 const c=await lib.read();
 await lib.upload(c,fish,{role:'primary',name:'原造型',height:.93,note:'保留',persona:'role'});
 const id=c.avatar,folder=join(dir,'WhaleLife','home-models',db.get('local-library.json').id);
 async function call(route,body){
  const req=body?[body]:[],res={writeHead(code){this.code=code},end(data){this.data=typeof data==='string'?JSON.parse(data):data}};
  req.url='/plugins/home/'+route;
  req.headers={'content-type':route==='household'?'application/json':'model/gltf-binary'};
  await (body?actions:pages)[req.url.split('?')[0]](req,res,{signal});
  return res;
 }
 const post=async(op,level,extra={})=>call('household',Buffer.from(JSON.stringify({id,op,level,revision:(await lib.read()).revision,...extra})));
 const add=async(level,bytes,rev)=>{
  const meta=Buffer.from(JSON.stringify({op:'lod-add',id,level}));
  return call('avatar?meta='+meta.length+(rev===false?'':'&revision='+(rev??(await lib.read()).revision)),Buffer.concat([meta,bytes]));
 };
 const get=(level,hash)=>call('avatar?id='+id+(level===undefined?'':'&lod='+level+'&hash='+hash+'&render=1'));
 return {ctx,lib,id,folder,get,post,add};
}
test('precision variants preserve assignments, wardrobes and the original URL across restart, switch and removal',async t=>{
 const {ctx,lib,id,folder,get,post,add}=await lodLibrary(t),c=await lib.read();
 assignModel(c,id,'companion',.81);
 c.closets={['a:'+id]:{items:[],outfit:'first'},['b:'+id]:{items:[],outfit:'second'}};
 await lib.commit(c);
 const low=reduced(1),far=reduced(3);
 const row=(await add(1,low)).data.models[0];
 assert.equal(row.lod??0,0);assert.equal(row.lods[1].stats.triangles,row.stats.triangles-1);
 assert.equal((await add(3,far)).code,200);
 const {hash}=row.lods[1];
 assert.deepEqual((await get(1,hash)).data,low);
 assert.equal((await get(1,id)).code,404);
 assert.equal((await get(2,hash)).code,404);
 assert.equal((await post('lod-select',1)).code,200);
 const saved=await modelStore(ctx).read();
 assert.equal(saved.models[0].lod,1);
 const {lod,lods,...identity}=saved.models[0];
 assert.deepEqual({...saved,models:[identity],revision:c.revision},c);
 assert.deepEqual((await get()).data,fish);
 assert.equal((await post('lod-select',0)).data.models[0].lod,0);
 await post('lod-select',1);
 assert.equal((await post('lod-remove',3)).data.models[0].lod,1);
 assert.equal((await post('lod-remove',1)).data.models[0].lod,0);
 assert.deepEqual(readdirSync(folder),[id+'.glb']);
 assert.equal((await get(1,hash)).code,404);
 await add(1,far);assert.equal((await get(1,hash)).code,404);
 // The exact same bytes can still be a separate character.
 await lib.upload(await lib.read(),far,{name:'另一角色'});
 assert.equal((await post('delete')).code,200);
 const [other]=(await lib.read()).models;
 assert.deepEqual(readdirSync(folder),[other.id+'.glb']);
 assert.deepEqual(readFileSync(join(folder,other.id+'.glb')),far);
});
test('precision edits serialize on the household revision and never replace an existing slot',async t=>{
 const {lib,id,get,add,post}=await lodLibrary(t),low=reduced(1);
 assert.equal((await add(1,low,false)).code,400);
 const revision=(await lib.read()).revision;
 const responses=await Promise.all([add(1,low,revision),add(1,low,revision)]);
 assert.deepEqual(responses.map(r=>r.code).sort(),[200,409]);
 const saved=await lib.read(),hash=saved.models[0].lods[1].hash;
 for(const [level,bytes] of [[1,reduced(2)],[2,low],[2,fish],[3,fish.subarray(0,10)],[0,low],['2',low],[4,low]])
  assert.equal((await add(level,bytes)).code,400);
 assert.equal((await post('lod-remove',1,{revision})).code,409);
 assert.equal((await post('lod-remove',0)).code,400);
 assert.equal((await post('lod-select',3)).code,400);
 assert.equal((await post('lod-select',1,{id:''})).code,400);
 assert.deepEqual(await lib.read(),saved);
 await post('enable',null,{enabled:false});
 assert.equal((await get(1,hash)).code,404);
 assert.equal((await post('lod-select',1)).code,400);
 assert.equal((await add(2,low)).code,400);
 assert.equal((await post('lod-remove',1)).code,200);
 assert.equal((await lib.read()).models[0].id,id);
});
test('failed precision writes roll back files, broken variants cannot be selected or served',async t=>{
 const {ctx,lib,id,folder,get,add,post}=await lodLibrary(t),low=reduced(2);
 const save=ctx.config.save,fail=async()=>{throw Error('无法保存')};
 ctx.config.save=fail;
 assert.equal((await add(2,low)).code,400);
 assert.deepEqual(readdirSync(folder),[id+'.glb']);
 assert.equal((await lib.read()).models[0].lods,undefined);
 ctx.config.save=save;
 const hash=(await add(2,low)).data.models[0].lods[2].hash;
 ctx.config.save=fail;
 assert.equal((await post('lod-remove',2)).code,400);
 assert.deepEqual((await get(2,hash)).data,low);
 ctx.config.save=save;
 writeFileSync(join(folder,id+'.lod2.glb'),'bad');
 assert.equal((await get(2,hash)).code,404);
 assert.equal((await post('lod-select',2)).code,400);
 assert.equal((await post('lod-remove',2)).code,200);
 assert.deepEqual((await get()).data,fish);
});
test('automatic precision is opt-in per character and remembers the manual choice across reloads',async t=>{
 const {ctx,lib,id,post,add}=await lodLibrary(t);
 const c=await lib.read();
 assignModel(c,id,'companion',.81);
 await lib.upload(c,reduced(4),{name:'另一角色'});
 await add(3,reduced(3));
 const manual=(await post('lod-select',3)).data;
 assert.equal(manual.models[0].lodAuto,undefined);
 const auto=(await post('lod-auto',undefined,{enabled:true})).data;
 assert.deepEqual(auto,{...manual,revision:manual.revision+1,models:[{...manual.models[0],lodAuto:true},manual.models[1]]});
 assert.deepEqual(await modelStore(ctx).read(),auto);
 const off=(await post('lod-auto',undefined,{enabled:false})).data;
 assert.deepEqual(off,{...manual,revision:auto.revision+1});
 await post('lod-auto',undefined,{enabled:true});
 // Explicitly applying the same saved tier also exits automatic mode.
 const again=(await post('lod-select',3)).data;
 assert.deepEqual(again,{...manual,revision:off.revision+2});
 await post('lod-auto',undefined,{enabled:true});
 const original=(await post('lod-select',0)).data.models[0];
 assert.equal(original.lod,0);assert.equal(original.lodAuto,undefined);
});
test('automatic precision respects revisions, rejects invalid toggles and rolls back failed changes',async t=>{
 const {ctx,lib,post,add}=await lodLibrary(t);
 const auto=(enabled,extra={})=>post('lod-auto',undefined,{enabled,...extra});
 const initial=await lib.read();
 assert.equal((await auto(true)).code,400);
 assert.deepEqual(await lib.read(),initial);
 const {data:saved}=await add(1,reduced(1));
 for(const value of [undefined,null,1,'true',{},[]])assert.equal((await auto(value)).code,400);
 assert.equal((await auto(true,{id:''})).code,400);
 assert.equal((await auto(true,{revision:initial.revision})).code,409);
 const save=ctx.config.save;
 ctx.config.save=async()=>{throw Error('无法保存')};
 assert.equal((await auto(true)).code,400);
 ctx.config.save=save;
 assert.deepEqual(await lib.read(),saved);
 const revision=saved.revision;
 const results=await Promise.all([auto(true,{revision}),post('lod-select',1,{revision})]);
 assert.deepEqual(results.map(r=>r.code).sort(),[200,409]);
 assert.deepEqual(results.find(r=>r.code===409).data.current,await lib.read());
 await post('enable',undefined,{enabled:false});
 assert.equal((await auto(true)).code,400);
});
test('one intact variant suffices for automatic precision and removing the last slot turns it off',async t=>{
 const {ctx,lib,id,folder,post,add}=await lodLibrary(t);
 const first=reduced(1),path=join(folder,id+'.lod1.glb');
 await add(1,first);
 writeFileSync(path,'bad');
 const before=await lib.read();
 assert.equal((await post('lod-auto',undefined,{enabled:true})).code,400);
 assert.deepEqual(await lib.read(),before);
 await add(2,reduced(2));
 await post('lod-select',2);
 assert.equal((await post('lod-auto',undefined,{enabled:true})).code,200);
 const active=await lib.read();
 assert.equal((await post('lod-select',1)).code,400);
 assert.deepEqual(await lib.read(),active);
 writeFileSync(path,first);
 const remaining=(await post('lod-remove',2)).data.models[0];
 assert.equal(remaining.lod,0);assert.equal(remaining.lodAuto,true);
 const last=(await post('lod-remove',1)).data;
 assert.equal(last.models[0].lodAuto,undefined);
 assert.equal(last.models[0].lods,undefined);
 assert.deepEqual(await modelStore(ctx).read(),last);
 assert.equal((await add(1,first)).data.models[0].lodAuto,undefined);
});
test('home_now resolves the selected role and persona at call time',async()=>{
 let op,modelName='默认',bound='';
 const scene={room:'客厅',place:'沙发',motion:'sit',description:'在客厅读书',action:'读书',residentId:'primary',startedAt:Date.now()};
 registerHomeNow({sessions:{current:async()=>'live'},tools:{registerTransient:t=>op=t}},()=>({...scene,modelName}),()=>bound);
 const query=async personaId=>(await op.run({},{id:'live',channel:'web',permission:'ask',personaId})).content;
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
