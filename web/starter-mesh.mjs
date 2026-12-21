/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import * as T from './vendor/three.mjs';
import {mergeGeometries} from './vendor/BufferGeometryUtils.mjs';

// Each template has a single opaque material. Merge vertex-coloured parts
// once so repeated chairs and plants share buffers, geometry and material.
export function starterMesh({builtin:key,width:w,height:h,depth:d}){
 const parts=[],ivory=0xfff1d8,oak=0xcf9864,wood=0x98633e,sage=0x86a79c,ink=0x34444b,brass=0xcf9652;
 function part(g,color,x,y,z,a=0,b=0){
  g.rotateX(a);g.rotateZ(b);g.translate(x,y,z);
  const c=new T.Color(color),attr=new T.BufferAttribute(new Float32Array(g.attributes.position.count*3),3);
  for(let i=0;i<attr.count;i++)attr.setXYZ(i,c.r,c.g,c.b);
  parts.push(g.setAttribute('color',attr));
 }
 function box(color,x,y,z,X,Y,Z,r=.018,a=0,b=0){
  r=Math.min(r,X*.49,Y*.49,Z*.49);
  const n=r>.005?6:1,g=new T.BoxGeometry(X,Y,Z,n,n,n);
  if(n>1){
   const pos=g.attributes.position,normal=g.attributes.normal;
   const v=new T.Vector3(),mid=new T.Vector3(),max=new T.Vector3(X/2-r,Y/2-r,Z/2-r),min=max.clone().negate();
   for(let i=0;i<pos.count;i++){
    v.fromBufferAttribute(pos,i);mid.copy(v).clamp(min,max);v.sub(mid).normalize();
    normal.setXYZ(i,v.x,v.y,v.z);mid.addScaledVector(v,r);pos.setXYZ(i,mid.x,mid.y,mid.z);
   }
  }
  part(g,color,x,y,z,a,b);
 }
 function oval(color,x,y,z,X,Y,Z,b=0){part(new T.SphereGeometry(1,16,12).scale(X,Y,Z),color,x,y,z,0,b)}
 function cone(color,x,y,z,top,bottom,height){part(new T.CylinderGeometry(top,bottom,height,24),color,x,y,z)}
 function legs(height,r=.041){
  for(const i of [-1,1])for(const j of [-1,1])cone(wood,i*w*.39,height/2,j*d*.36,r*1.32,r*.78,height);
 }
 function cabinet(height,color){
  box(wood,0,.062,0,w-.12,.124,d-.09);
  box(oak,0,(height+.1)/2,-.021,w,height-.1,d-.042,.033);
  const count=Math.max(2,Math.round(w/.67)),span=w/count;
  for(let i=0;i<count;i++){
   const x=-w/2+span*(i+.5);
   box(color,x,height/2+.047,d/2-.033,span-.016,height-.144,.05,.013);
   box(brass,x+(i%2?-.33:.33)*span,height*.63,d/2-.007,.026,Math.min(.19,height*.17),.024);
  }
 }
 if(key==='sofa'){
  legs(.145,.062);box(0x769b91,0,.285,0,w,.3,d,.135);
  for(const i of [-1,1]){
   box(sage,i*w*.218,.444,.1,w*.431,.214,d-.21,.104);
   box(0x94b6a9,i*w*.227,.714,-.346,w*.46,.64,.33,.142,-.1);
   box(sage,i*(w/2-.12),.445,.004,.237,.53,d-.013,.116);
   box(i<0?0xf0c287:ivory,i*.936,.748,-.054,.43,.43,.211,.1,-.21,-i*.21);
  }
 }else if(key==='chair'||key==='seat'){
  legs(.44);box(sage,0,.442,0,w,.132,d,.059);
  box(oak,0,h-.25,-d*.41,w*.92,.49,.081,.04);
  box(sage,0,h-.157,-d*.339,w,.314,.12,.057);
 }else if(['desk','table','dining'].includes(key)){
  legs(h-.075,key==='table'?.069:.05);box(oak,0,h-.053,0,w,.106,d,.048);
  box(0xe8b881,0,h-.014,0,w-.03,.036,d-.03,.017);
 }else if(key==='bed'||key==='single'){
  const c=key==='bed'?0xe6af71:0x94bab7;
  legs(.146);box(oak,0,.214,0,w,.24,d,.098);box(ivory,0,.4,.035,w-.056,.227,d-.105,.111);
  box(oak,0,h/2,-d*.46,w,h,.2,.09);box(0xe6c5a4,0,h-.31,-d*.415,w-.06,.576,.146,.07);
  box(c,0,.522,d*.123,w-.055,.208,d*.743,.103);
  box(ivory,0,.583,-d*.204,w-.04,.128,.231,.062);
  for(const i of [-1,1])box(ivory,i*w*.23,.639,-d*.309,w*.439,.21,.426,.104,.13);
 }else if(key==='lamp'||key==='reading'){
  cone(wood,0,.036,0,.18,.202,.072);cone(brass,0,h*.45,0,.023,.024,h*.9);
  cone(0xffd59a,0,h-.19,0,w*.302,w/2,.38);
 }else if(key==='pot'){
  cone(0xe5af84,0,.223,0,.251,.178,.446);cone(wood,0,.44,0,.23,.23,.019);
  cone(wood,0,.888,0,.018,.028,.978);
  for(let i=0;i<15;i++){
   const a=i*2.4,t=1-i/23;
   oval([0x648856,0x8ca667,0x436f53][i%3],Math.cos(a)*.185*t,.62+.057*i,Math.sin(a)*.205*t,.145*t,.154,.099,-Math.cos(a)*.68);
  }
 }else if(key==='tv'){
  box(ink,0,h/2,0,w,h,d-.018,.03);
  box(0x152129,0,h/2,d/2-.012,w-.069,h-.077,.024,.004);
 }else if(key==='switch'){
  box(ivory,0,h/2,-.005,w,h,d-.01);
  for(const i of [-1,0,1])box(0xd9d6ca,i*w*.273,h/2,.011,w*.24,h*.79,.023,.012);
 }else if(key==='wc'){
  box(ivory,0,.44,-.26,w*.94,.76,.21,.08);
  cone(ivory,0,.17,.055,.218,.173,.34);
  oval(ivory,0,.355,.071,.284,.131,.314);
  oval(0xe7ded0,0,.428,.071,.275,.069,.308);
 }else if(key==='bath'){
  box(ivory,0,h/2,0,w,h,d,.24);box(0x9ebec0,0,h-.015,0,w-.15,.05,d-.17,.02);
 }else if(key==='fridge'){
  box(0xdad7cb,0,h/2,0,w,h,d,.065);
  for(const i of [-1,1])box(wood,i*.083,h*.61,d*.493,.029,.58,.061);
  box(wood,0,h*.33,d*.497,w-.08,.016,.016);
 }else if(key==='closet'||key==='entry'){
  cabinet(h,0xe4b786);box(0xf0ca99,0,h-.051,0,w,.114,d);
 }else{
  const counter=['sink','vanity','basin'].includes(key),y=counter?.82:h;
  cabinet(y-.082,key==='counter'||key==='sink'?sage:0xe5b887);
  box(key==='shoe'?sage:ivory,0,y-.051,0,w,.102,d,.045);
  if(counter){
   box(0x99acaa,0,y,0,.694,.053,.391,.024);
   box(brass,0,y+.119,-.239,.035,.24,.033);box(brass,0,y+.227,-.166,.038,.032,.182);
  }
  if(key==='vanity'){
   box(oak,0,1.57,-.263,1.014,.94,.078,.034);
   box(0xa6c8cf,0,1.57,-.213,.943,.866,.027,.012);
  }
 }
 const template=new T.Group(),geometry=mergeGeometries(parts);
 const mesh=new T.Mesh(geometry,new T.MeshStandardMaterial({vertexColors:true,roughness:.8}));
 geometry.computeBoundingBox();const bounds=geometry.boundingBox,size=bounds.getSize(new T.Vector3());
 geometry.translate(-(bounds.min.x+bounds.max.x)/2,-bounds.min.y,-(bounds.min.z+bounds.max.z)/2);
 geometry.scale(w/size.x,h/size.y,d/size.z);
 template.userData.displayFront=key==='tv';template.add(mesh);return {template,dimensions:{width:w,height:h,depth:d}};
}
