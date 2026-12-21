/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,existsSync,rmSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {owner,locker,selections,effectiveLook,isShoe,fitting,inspectCloth,jointSlot,syncLooks,currentLook} from '../web/closet-rules.mjs';
import {editGarment,garmentStore,dropClosets} from '../closet-store.ts';
import {assignModel} from '../model-store.ts';
import {modelView} from '../residents.mjs';

const stock=i=>readFileSync(new URL('../web/wardrobe/'+i+'.glb',import.meta.url));
const model='b'.repeat(64);
const base=()=>({models:[{id:model,enabled:true}],path:'',avatar:'',revision:0});
const garment=(c,g=false,slot=14)=>({owner:owner(c,g),slot,kind:isShoe(slot)?'shoe':'outfit',name:g?'衣橱乙':'衣橱甲',equip:true});
function temp(t){
 const dir=mkdtempSync(join(tmpdir(),'home-clothes-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const data=base(),bank=async()=>join(dir,'motion-bank.json');
 const library={bank,read:async()=>structuredClone(data),commit:async c=>{c.revision++;Object.assign(data,structuredClone(c))}};
 return {dir,library,shop:garmentStore(library),data};
}
function modify(buffer,run){
 const size=buffer.readUInt32LE(12),doc=JSON.parse(buffer.subarray(20,20+size));
 const rest=Buffer.from(buffer.subarray(size+20));
 run(doc,rest.subarray(8));
 const raw=Buffer.from(JSON.stringify(doc)),header=Buffer.alloc(20+Math.ceil(raw.length/4)*4,32);
 for(const [i,n] of [0x46546c67,2,header.length+rest.length,header.length-20,0x4e4f534a].entries())header.writeUInt32LE(n,i*4);
 raw.copy(header,20);return Buffer.concat([header,rest]);
}
function rigged(doc){
 const n=doc.nodes.length;
 const chain=['Hips','Spine','Head',...['Left','Right'].flatMap(s=>['UpLeg','Leg','Foot','Arm','ForeArm','Hand'].map(b=>s+b))];
 const bones=chain.map(name=>({name:'mixamorig:'+name}));
 [-1,0,1,0,3,4,1,6,7,0,9,10,1,12,13].forEach((parent,i)=>{
  if(parent>=0)(bones[parent].children??=[]).push(n+i);
 });
 doc.nodes.find(v=>v.mesh===0).skin=0;
 doc.nodes.push(...bones);doc.scenes[0].nodes.push(n);doc.skins=[{joints:chain.map((_,i)=>n+i),skeleton:n}];
 const a=doc.meshes[0].primitives[0].attributes;
 a.JOINTS_0=a._BONES;a.WEIGHTS_0=a._INFLUENCE;delete a._BONES;delete a._INFLUENCE;
 return bones;
}

test('all 17 patterns validate, with separate garment and footwear bounds',()=>{
 for(let i=0;i<17;i++){
  const kind=isShoe(i)?'shoe':'outfit',blob=stock(i);
  assert.equal(inspectCloth(blob,kind).binding,'home');
  assert.equal(fitting({kind,slot:i}).width,100);
  assert.throws(()=>fitting({kind,slot:isShoe(i)?7:2}),/版型/);
 }
 assert.throws(()=>fitting({...garment(base()),width:NaN}),/数值/);
 assert.throws(()=>inspectCloth(Buffer.alloc(12),'shoe'),/不完整/);
 assert.throws(()=>inspectCloth({byteLength:65*1024**2},'shoe'),/64 MiB/);
 assert.throws(()=>inspectCloth(stock(2),'shoe',true),/单只/);
 assert.throws(()=>inspectCloth(stock(14),'shoe'),/腿和脚/);
});
test('unskinned, native and Mixamo meshes are distinguished, bad skins never become static',()=>{
 const b=stock(14),check=x=>inspectCloth(x,'outfit');
 assert.equal(jointSlot('mixamorig:RightForeArm'),13);
 assert.equal(check(modify(b,rigged)).binding,'mixamo');
 assert.equal(check(modify(b,d=>{
  const a=d.meshes[0].primitives[0].attributes;delete a._BONES;delete a._INFLUENCE;
 })).binding,'static');
 assert.throws(()=>check(modify(b,d=>{rigged(d)[6].name='SleeveInvalid'})),/SleeveInvalid/);
 assert.throws(()=>check(modify(b,d=>{delete rigged(d)[6].children})),/父子/);
 assert.throws(()=>check(modify(b,d=>{delete d.meshes[0].primitives[0].attributes._INFLUENCE})),/不完整/);
 assert.throws(()=>check(modify(b,(d,bin)=>{
  const a=d.accessors[d.meshes[0].primitives[0].attributes._INFLUENCE];
  const x=(a.byteOffset||0)+(d.bufferViews[a.bufferView].byteOffset||0);
  bin.fill(0,x,x+16);
 })),/未归一化/);
 assert.throws(()=>check(modify(b,d=>{d.images=[{uri:'external.png'}]})),/嵌入/);
});
test('each resident owns a local copy, even with identical model and garment',async t=>{
 const {shop,data,library,dir}=temp(t);
 for(const guest of [false,true])await shop.upload(await library.read(),garment(data,guest),stock(14));
 const a=selections(data,owner(data)).outfit,b=selections(data,owner(data,true)).outfit;
 assert.notEqual(a.id,b.id);assert.equal(a.hash,b.hash);
 const file=id=>join(dir,'wardrobe',id+'.glb');
 assert.deepEqual(readFileSync(file(a.id)),stock(14));
 assert.throws(()=>editGarment(data,{owner:owner(data,true),id:a.id,op:'pick'}),/不在/);
 await assert.rejects(shop.upload(await library.read(),garment(data),stock(14)),/已有/);
 const value=await library.read(),id=editGarment(value,{owner:owner(data),id:a.id,op:'remove'});
 await library.commit(value);await shop.drop(id);
 assert(!existsSync(file(a.id))&&existsSync(file(b.id)));
 assert.equal(selections(data,owner(data)).outfit,undefined);
 assert.equal(selections(data,owner(data,true)).outfit.id,b.id);
});
test('preview parameters survive readback, equip, sleep, disable and release update both views',async t=>{
 const {shop,data,library}=temp(t);
 const x=garment(data);await shop.upload(await library.read(),{...x,equip:false},stock(14));
 await shop.upload(await library.read(),{...garment(data,false,2),name:'跑鞋'},stock(2));
 const id=locker(data,x.owner).items[0].id;
 assert(!selections(data,x.owner).outfit);
 editGarment(data,{...x,id,name:'家居服',op:'adjust',width:108,front:-4});
 const look=selections(data,x.owner);assert.equal(look.outfit.version,2);assert.equal(look.outfit.width,108);
 syncLooks(data);
 for(const wear of [{outfit:9,shoe:1},{outfit:10,shoe:-1},{outfit:5,shoe:-1}]){
  const s=currentLook(false,wear),q=effectiveLook(look,wear);
  assert.equal(s.outfit,q.outfit);assert.equal(s.shoe,q.shoe);
 }
 assert(!currentLook(false,{outfit:10,shoe:-1}).outfit);
 const p=modelView({outfit:'校服',shoes:'拖鞋'},null,look);
 assert.deepEqual([p.outfit,p.shoes],['家居服','跑鞋']);
 assert.equal(modelView({outfit:'紫色睡衣',shoes:'赤脚'},null,look).outfit,'紫色睡衣');
 editGarment(data,{...x,id,op:'toggle',enabled:false});
 assert.throws(()=>editGarment(data,{...x,id,op:'pick'}),/启用/);
 await assert.rejects(shop.serve({url:'/?id='+id},{},new AbortController().signal));
 editGarment(data,{...x,id,op:'toggle',enabled:true});
 editGarment(data,{...x,id,op:'pick'});editGarment(data,{...x,id,op:'release'});
 assert(!selections(data,x.owner).outfit);assert(selections(data,x.owner).shoe);
 syncLooks(base());
});
test('closets follow a reassigned model, stale owner rejected and model deletion scoped',async t=>{
 const {data,library,shop}=temp(t);
 assignModel(data,model,'primary');
 const old=garment(data);
 await shop.upload(await library.read(),old,stock(14));
 const id=selections(data,old.owner).outfit.id;
 assignModel(data,'','primary');
 assert.throws(()=>editGarment(data,{...old,id,op:'pick'}),/切换/);
 assignModel(data,model,'companion');
 assert.equal(selections(data,owner(data,true)).outfit.id,id);
 assert.deepEqual(dropClosets(data,model),[id]);
 assert(!selections(data,owner(data,true)).outfit);
});
test('failed metadata commit removes the new file and does not overwrite sources',async t=>{
 const {data,dir,library}=temp(t);
 const shop=garmentStore({...library,commit(){throw Error('disk')}});
 await assert.rejects(shop.upload(await library.read(),garment(data),stock(14)),/disk/);
 assert.deepEqual(readdirSync(join(dir,'wardrobe')),[]);
 assert(!data.closets);
});

