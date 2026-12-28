/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import * as T from './vendor/three.mjs';
import {plantings} from './foliage.mjs';
import {yard} from './garden-life.mjs';

export const cx=yard.x+yard.w/2,cz=yard.z+yard.d/2,soil=yard.y-.04;
const tau=Math.PI*2;
export const frame=(x,z,ux,uz)=>(u,y,v=0)=>[x+ux*u-uz*v,y,z+uz*u+ux*v];
export function boundaries(){
 const width=yard.w+.74,depth=yard.d+.74;
 return [
  {side:'north',length:width,f:frame(cx,cz-depth/2,1,0)},
  {side:'east',length:depth,f:frame(cx+width/2,cz,0,1)},
  {side:'south',length:width,f:frame(cx,cz+depth/2,-1,0)},
  {side:'west',length:depth,f:frame(cx-width/2,cz,0,-1)}
 ];
}
function sequence(seed){
 return ()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
}
function texture(data,n,wrap=false){
 const tex=new T.DataTexture(data,n,n);
 tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter;
 tex.generateMipmaps=true;tex.needsUpdate=true;
 if(wrap)tex.wrapS=tex.wrapT=T.RepeatWrapping;
 return tex;
}
// Seamless multi-band grain: fine gravel, stone grain, wood pores and a
// low frequency warp. Mips replace per-pixel procedural noise at distance.
export function grainMap(){
 const n=256,data=new Uint8Array(n*n*4),rng=sequence(8959);
 for(const [channel,s] of [[0,256],[1,64],[2,32],[3,8]]){
  const v=Uint8Array.from({length:s*s},()=>255*rng());
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
   const u=x*s/n,w=y*s/n,i=u|0,j=w|0,b=(i+1)%s,k=(j+1)%s;
   const fx=u-i,fy=w-j,dx=fx*fx*(3-2*fx),dy=fy*fy*(3-2*fy);
   data[(y*n+x)*4+channel]=((1-dx)*v[j*s+i]+dx*v[j*s+b])*(1-dy)+((1-dx)*v[k*s+i]+dx*v[k*s+b])*dy;
  }
 }
 return texture(data,n,true);
}
// Ground light, contact shadows and wet glints share one projected texture.
// Costs are independent of the number of lanterns in the visible street.
function illumination(){
 const size=768,scale=size/64,grid=new Uint8Array(size*size*4);
 function stamp(p,rx,rz,channel,intensity){
  const x=(p[0]-cx+32)*scale,z=(p[2]-cz+32)*scale;
  rx*=scale;rz*=scale;
  const left=Math.max(0,Math.floor(x-rx)),right=Math.min(size,x+rx);
  for(let j=Math.max(0,Math.floor(z-rz));j<Math.min(size,z+rz);j++){
   const v=(j+.5-z)/rz;
   for(let i=left;i<right;i++){
    const u=(i+.5-x)/rx,t=1-u*u-v*v;
    if(t<=0)continue;
    const k=(i+j*size)*4+channel;
    grid[k]=Math.max(grid[k],Math.min(255,255*t*t*intensity));
   }
  }
 }
 function light(p,r){
  stamp(p,r,r,1,1);stamp(p,r*.29,r*1.75,2,.64);
  stamp(p,r*1.75,r*.29,2,.64);
  stamp(p,r*.39,r*.39,3,.79);
 }
 function shade(p,rx,rz,k=.64){stamp(p,rx,rz,0,k)}
 return {light,shade,bake:()=>texture(grid,size)};
}

// Four bytes for paint and three for material/UV, regardless of LOD.
// Avoid long-lived meshes or materials per window, slat or paving unit.
export function streetscape(capacity=262144){
 let count=0,ic=0,xyz=new Float32Array(3*capacity),rgb=new Uint8Array(4*capacity),
  surface=new Uint8Array(3*capacity),indices=new Uint32Array(capacity*2);
 const {light,shade,bake}=illumination(),rand=sequence(71839),plants=plantings();
 function grow(a){const b=new a.constructor(a.length*2);b.set(a);return b}
 function vertex([x,y,z],color,kind,emission=0,value=1,u=0,v=0){
  if(count*3>=xyz.length){xyz=grow(xyz);rgb=grow(rgb);surface=grow(surface)}
  const i=count*3,j=count*4;
  xyz[i]=x;xyz[i+1]=y;xyz[i+2]=z;
  surface[i]=kind;surface[i+1]=u;surface[i+2]=v;
  rgb[j]=Math.min(255,(color>>16&255)*value);
  rgb[j+1]=Math.min(255,(color>>8&255)*value);
  rgb[j+2]=Math.min(255,(color&255)*value);
  rgb[j+3]=Math.min(255,255*emission);
  return count++;
 }
 function tri(a,b,c){
  if(ic+3>indices.length)indices=grow(indices);
  indices[ic++]=a;indices[ic++]=b;indices[ic++]=c;
 }
 function quad(a,b,c,d,color,kind=0,emission=0,value=1){
  const k=vertex(a,color,kind,emission,value);
  vertex(b,color,kind,emission,value,1,0);vertex(c,color,kind,emission,value,1,1);
  vertex(d,color,kind,emission,value,0,1);tri(k,k+1,k+2);tri(k+2,k+3,k);
 }
 function box(f,u,y,v,w,h,d,c,m=0,e=0){
  const x=u-w*.5,X=u+w*.5,z=v-d*.5,Z=v+d*.5,Y=y+h;
  if(m===1&&h<Math.max(w,d))m=12;
  const a=f(x,y,z),b=f(X,y,z),l=f(x,y,Z),r=f(X,y,Z),A=f(x,Y,z),B=f(X,Y,z),L=f(x,Y,Z),R=f(X,Y,Z);
  quad(l,r,R,L,c,m,e);quad(b,a,A,B,c,m,e);
  quad(a,l,L,A,c,m,e,.93);quad(r,b,B,R,c,m,e,.93);
  quad(L,R,B,A,c,m,e);quad(a,b,r,l,c,m,e,.75);
  if(y<-.1&&h>.17&&m!==11&&m!==7)shade(f(u,0,v),Math.abs(a[0]-r[0])*.73+.35,Math.abs(a[2]-r[2])*.73+.35);
 }
 const axis=new T.Vector3(),n=new T.Vector3(),v=new T.Vector3(),end=new T.Vector3();
 function rod(a,b,r,c,m=0,e=0,segments=6,r2=r){
  axis.fromArray(b).sub(end.fromArray(a)).normalize();
  if(!axis.lengthSq())return;
  if(Math.abs(axis.x)<.7)n.set(1,0,0);else n.set(0,0,1);
  n.cross(axis).normalize();v.crossVectors(n,axis);
  const k=count;
  for(let i=0;i<segments;i++){
   const t=i*tau/segments,p=Math.cos(t),q=Math.sin(t);
   const x=n.x*p+v.x*q,y=n.y*p+v.y*q,z=n.z*p+v.z*q;
   vertex([a[0]+x*r,a[1]+y*r,a[2]+z*r],c,m,e,.88);
   vertex([b[0]+x*r2,b[1]+y*r2,b[2]+z*r2],c,m,e);
   const j=k+i*2,l=k+(i+1)%segments*2;tri(j,j+1,l);tri(l,j+1,l+1);
   if(i>0&&i<segments-1){tri(k,j,l);tri(k+1,l+1,j+1)}
  }
 }
 function crown(p,rx,ry,rz,c,detail){
  plants.crown(p,rx,ry,rz,c,detail);
  if(p[1]<ry+.12)shade(p,.22+rx*1.5,.22+rz*1.5,.77);
 }
 function tree(f,x,z,h){
  const p=f(x,-.23,z);
  shade(p,h*.56,h*.45,.88);plants.tree(p,h);
 }
 function batch(offset=0,start=0){
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.BufferAttribute(xyz.slice(offset*3,count*3),3));
  geometry.setAttribute('paint',new T.BufferAttribute(rgb.slice(offset*4,count*4),4,true));
  geometry.setAttribute('detail',new T.BufferAttribute(surface.slice(offset*3,count*3),3));
  const idx=indices.slice(start,ic);
  if(offset)for(let i=0;i<idx.length;i++)idx[i]-=offset;
  geometry.setIndex(new T.BufferAttribute(idx,1));
  return geometry;
 }
 // Borrow the build buffers for movable parts. The static batch and
 // projected field stay shared and do not need to be rebuilt on movement.
 function separate(draw){
  const offset=count,start=ic;
  draw();
  const geometry=batch(offset,start);
  count=offset;ic=start;
  return geometry;
 }
 function finish(){return {geometry:batch(),field:bake(),plants}}
 return {frame,vertex,tri,box,quad,rod,light,shade,crown,tree,rand,separate,finish};
}
