/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readdir,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Bone,Group,Quaternion} from '../web/vendor/three.mjs';
import {readMotion,listMotionClips,motionJoint} from '../web/motion-file.mjs';
import {bindMotion,classicMotionRig,motionPlayer,notifyMotions,validateMotionRig} from '../web/custom-motion.mjs';
import {motionLibrary,installMotions} from '../motion-store.ts';

function glb(change=()=>{}){
 const bin=Buffer.from(new Float32Array([1,2,3,0,0,0,1,0,0,-Math.sin(.45),Math.cos(.45),0,0,0,1]).buffer);
 const animation={name:'抬手',channels:[{sampler:0,target:{path:'rotation',node:0}}],samplers:[{input:0,output:1}]};
 const json={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{name:'mixamorig:RightArm',children:[1]},
  {name:'mixamorig_RightForeArm',translation:[0,-.24,0]}],buffers:[{byteLength:bin.length}],
  bufferViews:[{buffer:0,byteLength:12},{buffer:0,byteOffset:12,byteLength:48}],
  accessors:[{componentType:5126,type:'SCALAR',count:3,bufferView:0,min:[1],max:[3]},
   {componentType:5126,type:'VEC4',count:3,bufferView:1}],animations:[animation]};
 change(json,bin);
 const text=Buffer.from(JSON.stringify(json)),body=Buffer.alloc((text.length+3)&~3,32);text.copy(body);
 const words=(...ints)=>Buffer.from(new Uint32Array(ints).buffer);
 return Buffer.concat([words(0x46546c67,2,28+body.length+bin.length,body.length,0x4e4f534a),body,words(bin.length,0x004e4942),bin]);
}

test('motion import selects an indexed GLB clip, normalizes time and drops all root, legs and mesh channels',()=>{
 const bytes=glb(d=>{
  const other=structuredClone(d.animations[0]);other.name='挥手';
  d.nodes.push({name:'Hips'},{name:'RightUpLeg'});
  for(const [path,node] of [['translation',2],['weights',2],['rotation',3]])other.channels.push({sampler:0,target:{path,node}});
  d.animations[0].channels=[];d.animations.push(other);
 });
 assert.deepEqual(listMotionClips(bytes),[{name:'抬手',index:0},{name:'挥手',index:1}]);
 assert.throws(()=>readMotion(bytes),/旋转轨道/);
 assert.throws(()=>readMotion(bytes,-1),/片段/);
 const {duration,tracks,clip}=readMotion(bytes,1);
 assert.equal(duration,2);assert.equal(tracks,1);
 assert.equal(clip.tracks[0].joint,'RightArm');assert.deepEqual(clip.tracks[0].times,[0,1,2]);
 assert.equal(motionJoint('mixamorig:LeftForeArm'),'LeftForeArm');
 assert.equal(motionJoint('RightUpperArm'),'RightArm');
});

test('motion import rejects invalid, external, dormant, sparse, cyclic and nonfinite data before preview',()=>{
 assert.throws(()=>readMotion(Buffer.alloc(25)),/不完整/);
 for(const [change,error] of [
  [d=>d.animations=[],/没有动画/],
  [d=>d.nodes[0].name='RightThigh',/未找到兼容/],
  [d=>d.nodes[1].children=[0],/循环/],
  [d=>d.animations[0].samplers[0].interpolation='CUBICSPLINE',/插值/],
  [d=>d.buffers[0].uri='other.bin',/嵌入/],
  [d=>d.accessors[1].sparse={},/稀疏/],
  [d=>d.accessors[1].byteOffset=4,/偏移/],
  [d=>d.bufferViews[1].byteStride=20,/步长/],
  [(_,b)=>b.writeFloatLE(2,8),/递增/],
  [(_,b)=>b.writeFloatLE(185,8),/时长/],
  [(_,b)=>b.writeFloatLE(NaN,12),/旋转/],
  [(_,b)=>b.copy(b,28,12,28),/静止/]
 ])assert.throws(()=>readMotion(glb(change)),error);
});

test('custom playback preserves foot coordinates, supports loop and single-shot and checks target bones',()=>{
 const {clip}=readMotion(glb()),arm=new Bone(),bones=new Map([['RightArm',arm]]);
 assert.throws(()=>validateMotionRig(clip,new Map()),/RightArm/);
 const play=bindMotion(clip,{bones}),origin=arm.position.clone();
 assert.equal(play(1,false),true);assert.ok(Math.abs(arm.rotation.z+.9)<1e-5);
 arm.quaternion.identity();assert.equal(play(3,false),false);assert.equal(Math.abs(arm.rotation.z),0);
 assert.equal(play(3,true),true);assert.ok(Math.abs(arm.rotation.z+.9)<1e-5);
 assert.deepEqual(arm.position.toArray(),origin.toArray());
 const step=readMotion(glb(d=>d.animations[0].samplers[0].interpolation='STEP')).clip;
 bindMotion(step,{bones})(.9,false,true);assert.equal(Math.abs(arm.rotation.z),0);
 const corrupt=structuredClone(clip);corrupt.tracks[0].rotations[0]=Infinity;
 assert.throws(()=>bindMotion(corrupt,{bones}),/轨道/);
});

test('custom retarget converts a T rest frame to neutral and restores the classic rig A bind',()=>{
 const {clip}=readMotion(glb(d=>d.nodes[1].translation=[-1,0,0]));
 const root=new Group(),arm=new Bone(),elbow=new Bone();
 arm.name='mixamorig:RightArm';elbow.name='RightForeArm';elbow.position.set(-1,0,0);
 root.add(arm);arm.add(elbow);
 const classic=classicMotionRig(root),neutral=new Bone();
 bindMotion(clip,{bones:new Map([['RightArm',neutral]])})(0,false,true);
 assert.ok(Math.abs(neutral.rotation.z+Math.PI/2)<1e-5);
 bindMotion(clip,classic)(0,false,true);
 assert.ok(arm.quaternion.angleTo(new Quaternion())<1e-5);
});

const meta={name:'挥手',loop:true,category:'standing',clip:0,revision:0};
test('isolated motion library persists, serializes conflicting writes and deletes the normalized local clip',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'home-motion-'));t.after(()=>rm(dir,{force:true,recursive:true}));
 let data;
 const ctx={config:{read:async()=>structuredClone(data),save:async(k,v)=>{assert.equal(k,'motion-library.json');data=structuredClone(v)}}};
 const lib=motionLibrary(ctx,dir);
 await assert.rejects(lib.register(glb(),{...meta,category:'walk'}),/站姿/);
 await assert.rejects(lib.register(glb(),{...meta,name:' '}),/名称/);
 await assert.rejects(lib.register(glb(),meta,AbortSignal.abort()),/abort/i);
 assert.deepEqual(await readdir(dir),[]);
 const [one,two]=await Promise.allSettled([lib.register(glb(),meta),lib.register(glb(),meta)]);
 assert.equal(one.status,'fulfilled');assert.equal(two.reason.current.revision,1);
 const id=one.value.items[0].id,file=join(dir,data.id,id+'.json');
 const raw=await readFile(file,'utf8');assert.doesNotMatch(raw,/nodes|materials|animations|抬手|mixamorig/);
 assert.deepEqual(JSON.parse(raw),(await lib.get(id)).clip);
 const updated=await lib.edit({id,name:'问好',category:'leisure',loop:false,revision:1});
 assert.equal(updated.items[0].name,'问好');assert.equal(updated.items[0].loop,false);
 const restored=motionLibrary(ctx,dir);assert.deepEqual(await restored.list(),updated);
 assert.deepEqual(await restored.remove({id,revision:2}),{revision:3,items:[]});
 assert.deepEqual(await restored.get(id),{item:null,clip:null});
 assert.deepEqual(await readdir(join(dir,data.id)),[]);
});
test('motion routes reject invalid import headers, unknown IDs and stale commands without leaking filenames',async()=>{
 const web={page:(path,fn)=>{assert.equal(path,'/plugins/home/motions');web.read=fn},api:(_,fn)=>{web.post=fn}};
 installMotions({web,config:{read:async()=>({}),save:async()=>assert.fail('unexpected save')}});
 async function call(type,route,parts=[],headers={}){
  const req=Object.assign(parts,{url:'/plugins/home/motions'+route,headers});
  const res={writeHead(code,head){this.code=code;assert.match(head['Cache-Control'],/no-store/)},end(data){this.body=JSON.parse(data)}};
  await web[type](req,res,{signal:new AbortController().signal});return res;
 }
 assert.deepEqual((await call('read','')).body,{revision:0,items:[]});
 assert.deepEqual((await call('read','?id=../x')).body,{item:null,clip:null});
 const headers={'content-type':'model/gltf-binary','x-home-motion':'%%'};
 assert.equal((await call('post','?op=import',[glb()],headers)).code,400);
 headers['x-home-motion']=encodeURIComponent(JSON.stringify({...meta,revision:7}));
 assert.equal((await call('post','?op=import',[glb()],headers)).code,409);
 headers['x-home-motion']=encodeURIComponent(JSON.stringify(meta));
 const bad=await call('post','?op=import',[Buffer.from('broken')],headers);
 assert.equal(bad.code,400);assert.match(bad.body.error,/不完整/);
});
test('actor playback respects posture and approach, shares fetch and returns to base pose on deletion',async t=>{
 const {clip}=readMotion(glb()),id='test-playback',stage={dataset:{}},p={motionId:id,kind:'window',activityToken:'a',motion:'idle',transfer:0};
 const bones=new Map([['RightArm',new Bone()]]),player=motionPlayer({bones},stage,()=>{});
 let hits=0,removed=false;
 t.mock.method(globalThis,'fetch',async()=>{hits++;return {ok:true,json:async()=>removed?{item:null,clip:null}:{item:{...meta,id},clip}}});
 assert.equal(player({...p,motion:'walk'},0),false);
 assert.equal(player({...p,motion:'sit',transfer:.5},0),false);
 assert.equal(hits,0);
 assert.equal(player(p,100),false);
 await new Promise(resolve=>setImmediate(resolve));assert.equal(player(p,200),true);
 assert.equal(player(p,1200),true);assert.equal(stage.dataset.customMotion,id);
 assert.equal(hits,1);assert.ok(Math.abs(bones.get('RightArm').rotation.z+.9)<1e-5);
 assert.equal(player({...p,leaving:true},1300),false);
 removed=true;notifyMotions();assert.equal(player(p,1400),false);
 await new Promise(resolve=>setImmediate(resolve));assert.equal(player(p,1600),false);
 assert.equal(hits,2);assert.equal(stage.dataset.customMotion,undefined);
});
