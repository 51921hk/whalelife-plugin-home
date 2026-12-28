/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import * as T from './vendor/three.mjs';
import {walls,wallFinishes} from './house.mjs';
import {surfaces,texturePath,glassPixels} from './material-samples.mjs';

// Soft window reflections let honed stone, oiled timber and flat plaster catch different highlights.
function windowLight(renderer){
 const room=new T.Scene();room.background=new T.Color(.22,.23,.25);
 const geo=new T.PlaneGeometry(1,1);
 function card(x,y,z,w,h,r,g,b){
  const m=new T.Mesh(geo,new T.MeshBasicMaterial({color:new T.Color(r,g,b),side:T.DoubleSide}));
  m.position.set(x,y,z);m.lookAt(0,0,0);m.scale.set(w,h,1);room.add(m);
 }
 card(-4,2,3,4.2,2.5,3.6,3.3,2.8);card(3,2,-5,5.6,1.8,1.3,1.55,1.85);
 card(0,5,0,7,7,.76,.82,.9);
 const pmrem=new T.PMREMGenerator(renderer),baked=pmrem.fromScene(room,.08,.1,20);
 pmrem.dispose();geo.dispose();room.children.forEach(m=>m.material.dispose());return baked;
}

export async function readWindowLight(){
 try{
  const res=await fetch('./surfaces/window-light.rgba16');if(!res.ok)return null;
  const pixels=await res.arrayBuffer(),width=768,height=1024;
  if(pixels.byteLength!==width*height*8)return null;
  const texture=new T.DataTexture(new Uint16Array(pixels),width,height,T.RGBAFormat,T.HalfFloatType);
  texture.mapping=T.CubeUVReflectionMapping;texture.minFilter=texture.magFilter=T.LinearFilter;
  texture.colorSpace=T.LinearSRGBColorSpace;texture.needsUpdate=true;return texture;
 }catch{return null}
}
export function architecturalMaterials(renderer,redraw,baked){
 const loading=[];
 const environment=baked??windowLight(renderer).texture,textures=new Map(),finishes=new Map();
 const anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
 let reflection=.35,paperLight=.08;
 function map(file,kind,metres){
  const key=[file,kind,metres].join('/');
  if(!textures.has(key)){
   let done;loading.push(new Promise(resolve=>done=resolve));
   const tex=new T.Texture();
   const path=texturePath(file,kind);
   function complete(image,flipped){
    tex.image=image;tex.flipY=!flipped;tex.needsUpdate=true;done();redraw();
   }
   // ImageLoader may defer the full WebP decode to texSubImage2D. Decode
   // asynchronously and preserve its orientation and unpremultiplied bytes.
   (async()=>{
    try{
     if(!globalThis.createImageBitmap)throw Error();
     const response=await fetch(path);
     if(!response.ok)throw Error();
     const bitmap=await createImageBitmap(await response.blob(),{
      imageOrientation:'flipY',colorSpaceConversion:'none',premultiplyAlpha:'none'});
     complete(bitmap,true);
    }catch{
     new T.ImageLoader().load(path,image=>complete(image,false),undefined,done);
    }
   })();
   if(kind==='color')tex.colorSpace=T.SRGBColorSpace;
   tex.wrapS=tex.wrapT=Object.hasOwn(wallFinishes,file)?T.MirroredRepeatWrapping:T.RepeatWrapping;tex.repeat.set(1/metres,1/metres);tex.anisotropy=anisotropy;
   textures.set(key,tex);
  }
  return textures.get(key);
 }
 function applyLight(material){
  if(material.emissiveMap)material.emissiveIntensity=paperLight;
  material.envMapIntensity=material.name==='liquid'?reflection*1.8:material.emissiveMap?reflection*.45:reflection;
 }
 function liquidGlass(){
  const size=256,{color,normal}=glassPixels(size);
  function texture(bytes,srgb){
   const tex=new T.DataTexture(bytes,size,size);
   if(srgb)tex.colorSpace=T.SRGBColorSpace;
   tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.repeat.setScalar(1/surfaces.liquid.metres);
   tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter;
   tex.generateMipmaps=true;tex.anisotropy=anisotropy;tex.needsUpdate=true;
   return tex;
  }
  const material=new T.MeshStandardMaterial({name:'liquid',map:texture(color,true),normalMap:texture(normal,false),
   roughness:.21,metalness:.025,envMap:environment});
  material.normalScale.setScalar(.38);applyLight(material);return material;
 }
 function finish(id){
  if(id==='liquid'&&!finishes.has(id))finishes.set(id,liquidGlass());
  if(!finishes.has(id)){
   const {detail,metres}=surfaces[id],color=map(id,'color',metres);
   const material=new T.MeshStandardMaterial({map:color,roughness:1,envMap:environment});
   if(Object.hasOwn(wallFinishes,id)){
    // A little pigment color remains in shadow, like a translucent wash on paper.
    material.emissive.set('#fff4e5');material.emissiveMap=color;
   }else{
    material.normalMap=map(detail,'normal',metres);
    material.normalScale.setScalar(surfaces[id].relief);
    material.roughnessMap=map(detail,'rough',metres);
   }
   applyLight(material);material.name=id;finishes.set(id,material);
  }
  return finishes.get(id);
 }
 return {environment,finish,ready:()=>Promise.all(loading.splice(0)),setDaylight(altitude,night=1-altitude,eye=0,boost=0){
  reflection=(.15+.27*altitude)*(1-night*(.56+.18*eye-.28*boost));
  paperLight=(.028+.08*altitude)*(1-night*(.84+.05*eye-.17*boost));
  for(const material of finishes.values())applyLight(material);
 }};
}

// Ambient occlusion falls away from actual wall footprints and stays open across thresholds.
export function floorContactMap(room){
 const segments=[];
 for(const w of walls){
  let start=w.start;
  const add=(a,b)=>{if(b>a)segments.push({alongX:w.axis==='x',at:w.at,t:w.t,a,b})};
  for(const hole of w.holes){if(hole.kind==='door'){add(start,hole.a);start=hole.b}}
  add(start,w.end);
 }
 const n=128,data=new Uint8Array(n*n*4),[x,z,X,Z]=room.bounds;
 const dx=new Float64Array(n*n),dz=new Float64Array(n*n);
 dx.fill(4);dz.fill(4);
 // Each wall segment contributes the sum of two separable distances.
 // Reuse them across the grid without changing the sampling positions.
 const along=new Float64Array(n),across=new Float64Array(n);
 for(const s of segments){
  const best=s.alongX?dz:dx;
  for(let k=0;k<n;k++){
   const px=x+(k+.5)*(X-x)/n,pz=Z-(k+.5)*(Z-z)/n;
   const a=s.alongX?px:pz,b=s.alongX?pz:px;
   const end=Math.max(s.a-a,a-s.b,0),face=Math.max(0,Math.abs(b-s.at)-s.t/2);
   along[k]=end*end;across[k]=face*face;
  }
  const U=s.alongX?along:across,V=s.alongX?across:along;
  for(let v=0;v<n;v++){
   if(V[v]>=4)continue;
   for(let u=0,i=v*n;u<n;u++,i++)best[i]=Math.min(best[i],U[u]+V[v]);
  }
 }
 const contact=d=>(1-.32*Math.exp(-d/.13)-.10*Math.exp(-d/.43));
 for(let k=0;k<n*n;k++){
  const i=k*4,shade=Math.round(255*contact(Math.sqrt(dx[k]))*contact(Math.sqrt(dz[k])));
  data[i]=data[i+1]=data[i+2]=shade;data[i+3]=255;
 }
 const tex=new T.DataTexture(data,n,n);tex.channel=1;tex.magFilter=tex.minFilter=T.LinearFilter;tex.needsUpdate=true;return tex;
}
