/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {readsBook} from './routine-items.mjs';
import * as T from './vendor/three.mjs';

// Short-lived handles on the live pose. Nothing here enters furniture,
// collision, picking, persistence or the static room cache.
const V=()=>new T.Vector3(),up=new T.Vector3(0,1,0);
const cream=0xffeed2,sage=0x7e998e,ink=0x615941,wood=0xae6843;
export function propFor(p){
 if(!p||p.motionId||p.handset||!['sit','idle'].includes(p.motion))return '';
 if(p.kind==='cook'&&p.worktop)return 'mix';
 if(p.kind==='sofa'&&readsBook(p))return 'book';
 if(/喝茶|饮茶|红茶/.test(p.label))return 'cup';
 if(p.kind==='meal'&&!p.waitMeal)return 'bowl';
 if(readsBook(p))return 'book';
 return '';
}
// Bake the pieces of each object into a single small vertex-colour mesh.
function make(shape,material){
 const positions=[],normals=[],colors=[],c=new T.Color();
 function part(g,color,x=0,y=0,z=0,turn=0){
  g.rotateZ(turn);g.translate(x,y,z);
  const {position:p,normal:n}=g.attributes;c.setHex(color);
  for(let i=0;i<(g.index?.count??p.count);i++){
   const j=g.index?g.index.getX(i):i;
   positions.push(p.getX(j),p.getY(j),p.getZ(j));normals.push(n.getX(j),n.getY(j),n.getZ(j));
   colors.push(c.r,c.g,c.b);
  }
  g.dispose();
 }
 const ring=(r,h,m,y)=>part(new T.CylinderGeometry(r,r*.995,h,32),m,0,y);
 const block=(a,b,d,...v)=>part(new T.BoxGeometry(a,b,d),...v);
 const ball=(a,b,d,...v)=>part(new T.SphereGeometry(1,12,8).scale(a,b,d),...v);
 if(shape==='book'){
  for(const s of [-1,1]){
   const rot=s*.11;
   block(.117,.012,.163,sage,s*.059,-.005,0,rot);
   block(.111,.013,.153,cream,s*.058,.007,0,rot);
   for(let i=0;i<8;i++)block(i%3?.077:.066,.0015,.0025,0xbeac90,s*.058,.014,.052-.013*i,rot);
  }
  block(.01,.002,.177,0xbb6042,.013,.017,-.009);
 }else if(shape==='cup'){
  part(new T.CylinderGeometry(.047,.034,.082,32),cream,0,0);
  ring(.047,.004,sage,.033);ring(.042,.003,0x914a27,.041);
  part(new T.TorusGeometry(.026,.006,7,16),sage,-.048,.001);
 }else if(shape==='spoon'){
  part(new T.CylinderGeometry(.005,.006,1,10),wood,0,.5);
  ball(.018,.092,.009,0xd89e5e,0,.97,0);
 }else{
  const big=shape==='mix',r=big?.112:.069,h=big?.083:.062;
  part(new T.CylinderGeometry(r,r*.58,h,32),cream,0,h*.5);
  ring(r,.004,sage,h-.004);ring(r*.90,.002,big?0xe8b770:0xffdf9c,h+.001);
  for(let i=0;i<7;i++)ball(.011,.006,.008,i%2?0xda7551:0x859752,Math.cos(i)*r*.54,h+.004,Math.sin(i)*r*.54);
 }
 const g=new T.BufferGeometry();
 for(const [n,a] of [['position',positions],['normal',normals],['color',colors]])g.setAttribute(n,new T.Float32BufferAttribute(a,3));
 const mesh=new T.Mesh(g,material);mesh.name='pose-'+shape;
 mesh.layers.enable(2);mesh.receiveShadow=true;
 return mesh;
}
export function activityProps(actor,bones,furniture){
 const cache=new Map(),material=new T.MeshStandardMaterial({vertexColors:true,roughness:.86});
 const left=bones.get('LeftHand'),right=bones.get('RightHand'),a=V(),b=V(),c=V(),dir=V(),counter=V();
 let item,spoon,mode='',anchor='',counterReady=false;
 function show(key){
  if(!cache.has(key)){
   const mesh=make(key,material);cache.set(key,mesh);actor.add(mesh);
  }
  const mesh=cache.get(key);mesh.visible=true;return mesh;
 }
 function locate(p){
  const k=[p.worktop.id,p.x,p.z,p.yaw,p.worktop.y,p.worktop.h].join('|');
  if(k===anchor)return;
  anchor=k;counterReady=false;
  for(let z=.305;z<=.56;z+=.022){
   c.set(0,0,z);actor.localToWorld(c);
   const hit=furniture.surfaceAt?.(c.x,c.z,undefined,p.worktop.id);
   if(!hit||!Number.isFinite(hit.y))continue;
   counter.set(0,hit.y-actor.position.y+.003,z+.106);counterReady=true;break;
  }
 }
 return (p,amount)=>{
  const key=propFor(p);
  if(key!==mode){
   if(item)item.visible=false;
   if(spoon)spoon.visible=false;
   mode=key;anchor='';item=key?show(key):null;
   spoon=key==='bowl'||key==='mix'?show('spoon'):null;
  }
  if(!item)return;
  const size=T.MathUtils.smoothstep(amount,.37,.92);
  item.visible=size>.01;if(spoon)spoon.visible=item.visible;
  if(!item.visible)return;
  a.set(0,-.034,.001);b.copy(a);
  actor.worldToLocal(left.localToWorld(a));actor.worldToLocal(right.localToWorld(b));
  item.scale.setScalar(size);
  if(mode==='book'){
   item.position.lerpVectors(a,b,.5);item.position.y+=.042;item.position.z+=.024;
   item.rotation.set(-.89,0,T.MathUtils.clamp((a.y-b.y)*3,-.19,.19));
   item.scale.x*=T.MathUtils.clamp((a.x-b.x)/.198,.78,1.15);
  }else if(mode==='cup'){
   item.position.copy(b);item.position.x+=.052;item.position.y+=.006;
   item.rotation.z=.10;
  }else{
   if(mode==='mix'){
    locate(p);
    if(!counterReady){item.visible=spoon.visible=false;return}
    item.position.copy(counter);
    c.copy(counter);c.y+=.088*size;
    c.x+=.038*Math.sin((p.age||0)*4);c.z+=.026*Math.cos((p.age||0)*4);
   }else{
    item.position.copy(a);item.position.x-=.049;item.position.y-=.011;item.position.z+=.036;
    c.copy(item.position);c.y+=.073;
    const bite=T.MathUtils.smoothstep(b.y-a.y,.028,.132);
    c.x+=(-.016-item.position.x)*bite;c.y+=(b.y+.093-c.y)*bite;
    c.z+=((b.z-.059)-c.z)*bite;
   }
   dir.subVectors(c,b);const len=T.MathUtils.clamp(dir.length(),.078,.232);
   spoon.position.copy(b);spoon.scale.set(size,len*size,size);
   if(dir.lengthSq()>.00001)spoon.quaternion.setFromUnitVectors(up,dir.normalize());
  }
 };
}
