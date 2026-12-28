/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {join,dirname} from 'node:path';
import {tmpdir,homedir} from 'node:os';
import {mkdtempSync,rmSync,writeFileSync,readFileSync,readdirSync,unlinkSync,existsSync} from 'node:fs';
import {modelStore,assignModel,editModel} from '../model-store.ts';
import {jointNames} from '../web/model-rules.mjs';
import {packDisplay} from '../web/display-glb.mjs';

// One triangle, fifteen required joints, no external assets.
function avatar(x=1){
 const nodes=jointNames.map(name=>({name}));
 nodes.push({mesh:0,skin:0});
 for(const [i,p] of [-1,0,1,1,3,4,0,6,7,1,9,10,0,12,13].entries())if(p>=0)(nodes[p].children??=[]).push(i);
 const parts=[Buffer.from(new Float32Array([0,0,0,x,0,0,0,1,0]).buffer),Buffer.alloc(12),
  Buffer.from(new Float32Array([1,0,0,0,1,0,0,0,1,0,0,0]).buffer)];
 const json={asset:{version:'2.0'},nodes,scene:0,scenes:[{nodes:[0,15]}],
  skins:[{joints:jointNames.map((_,i)=>i)}],buffers:[{byteLength:0}],bufferViews:parts.map(()=>({buffer:0})),
  accessors:parts.map((_,bufferView)=>({componentType:bufferView===1?5121:5126,bufferView,count:3,
   type:bufferView?'VEC4':'VEC3',...(!bufferView?{min:[0,0,0],max:[x,1,0]}:{})})),
  meshes:[{primitives:[{attributes:{POSITION:0,JOINTS_0:1,WEIGHTS_0:2}}]}]};
 return Buffer.from(packDisplay({json,parts,jobs:new Map()},new Map()));
}
const bytes=avatar(),info={name:'替代名称',height:1,role:'companion'};
async function fixture(t){
 const root=mkdtempSync(join(tmpdir(),'home-repair-'));
 const saved={USERPROFILE:process.env.USERPROFILE,HOME:process.env.HOME};
 t.after(()=>{
  for(const [k,v] of Object.entries(saved))if(v===undefined)delete process.env[k];else process.env[k]=v;
  rmSync(root,{recursive:true,force:true});
 });
 process.env.USERPROFILE=process.env.HOME=root;
 assert.equal(homedir(),root);
 const db=new Map(),ctx={config:{read:async k=>structuredClone(db.get(k)),save:async(k,v)=>db.set(k,structuredClone(v))}};
 const lib=modelStore(ctx),c=await lib.read(),signal=new AbortController().signal;
 await lib.upload(c,bytes,{role:'primary',height:.95,name:'保留',note:'备注',persona:'role'});
 const id=c.avatar,file=join(dirname(await lib.bank()),id+'.glb');
 const next=await lib.read();
 assignModel(next,id,'companion',.83);
 next.closets={['a:'+id]:{items:[],outfit:'A'},['b:'+id]:{items:[],outfit:'B'}};
 await lib.commit(next);
 await lib.upload(await lib.read(),avatar(.5),{op:'lod-add',id,level:3},signal);
 await lib.changeLod(await lib.read(),{op:'lod-select',id,level:3},signal);
 await lib.changeLod(await lib.read(),{op:'lod-auto',id,enabled:true},signal);
 return {lib,ctx,id,file,profile:await lib.read()};
}
for(const mode of ['corrupt','missing'])for(const reopen of [false,true]){
 test('restore '+mode+' original '+(reopen?'after reload':'in a running library')+' without replacing metadata, closets or LODs',async t=>{
  const {lib,ctx,id,file,profile}=await fixture(t);
  if(mode==='missing')unlinkSync(file);else writeFileSync(file,Buffer.alloc(bytes.length));
  const store=reopen?modelStore(ctx):lib;
  await store.upload(await store.read(),bytes,info);
  const expected={...profile,revision:profile.revision+1};
  assert.deepEqual(await store.read(),expected);
  assert.deepEqual(await modelStore(ctx).read(),expected);
  assert.deepEqual(readFileSync(file),bytes);
  assert.deepEqual(readFileSync(join(dirname(file),id+'.lod3.glb')),avatar(.5));
  await assert.rejects(store.upload(await store.read(),bytes,info),/已在库中/);
  assert.deepEqual(await store.read(),expected);
 });
}
test('a later choice in one slot overrides fallback, the other slot can still recover',async t=>{
 const {ctx,id,file}=await fixture(t);
 unlinkSync(file);
 const fresh=modelStore(ctx),next=await fresh.read();
 assert.equal(next.avatar,'');assert.equal(next.path,'');
 assignModel(next,'','primary');
 await fresh.commit(next);
 const store=modelStore(ctx);
 await store.upload(await store.read(),bytes,{...info,role:'primary'});
 const c=await store.read();
 assert.deepEqual([c.avatar,c.path,c.primaryScale,c.scale],['',id,1,.83]);
});
test('failure to save a repair restores the previous file and leaves variants usable',async t=>{
 const {ctx,lib,file,profile}=await fixture(t);
 ctx.config.save=async()=>{throw Error('未写入')};
 writeFileSync(file,'corrupt');
 await assert.rejects(lib.upload(await lib.read(),bytes,info),/未写入/);
 assert.equal(readFileSync(file,'utf8'),'corrupt');
 unlinkSync(file);
 await assert.rejects(lib.upload(await lib.read(),bytes,info),/未写入/);
 assert(!existsSync(file));assert.deepEqual(await lib.read(),profile);
 assert.deepEqual(readdirSync(dirname(file)),[profile.avatar+'.lod3.glb']);
});
test('repairing a missing disabled model does not opt it back in',async t=>{
 const {ctx,lib,id,file}=await fixture(t);
 const c=await lib.read();editModel(c,{op:'enable',enabled:false,id});await lib.commit(c);
 unlinkSync(file);
 const store=modelStore(ctx);
 await store.upload(await store.read(),bytes,info);
 assert.deepEqual(await store.read(),{...c,revision:c.revision+1});
});
