/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import * as T from './vendor/three.mjs';
import {loadModel,modelInstance} from './glb-model.mjs';
import {modelBytes} from './model-cache.mjs';
import {slice} from './home-runtime.mjs';

// Copy the neutral skeleton before the primary animation mixer ever poses it.
// Only the template's named bones and clips survive the wardrobe conversion.
export function rigSource(){
 let ready,started=false;
 const wait=new Promise(ok=>{ready=ok});
 return {
  publish(original){if(started)return;started=true;ready(original&&{...original,template:modelInstance(original.template)})},
  async fit(){
   const shared=await wait;
   if(!shared)throw Error('动作骨架尚未就绪');
   const bytes=await modelBytes('./models/companion.glb',{signal:AbortSignal.timeout(45000)});
   const model=await loadModel(bytes,{span:2}),raw=model.template.getObjectByProperty('isSkinnedMesh',true);
   if(!raw?.material?.map)throw Error('同住者需要带贴图和绑定骨架的 GLB');
   const template=modelInstance(shared.template),target=template.getObjectByProperty('isSkinnedMesh',true);
   raw.updateWorldMatrix(true,false);
   // The supplied Tripo A-pose uses Z-up mesh coordinates beneath rotated
   // armature parents. Convert to the same floor-centred rest space as the clothes.
   const g=raw.geometry.clone(),m=new T.Matrix4().makeScale(1/model.dimensions.height,1/model.dimensions.height,1/model.dimensions.height).multiply(raw.matrixWorld);
   g.applyMatrix4(m);
   const {position:p,skinIndex:idx,skinWeight:w}=g.attributes;
   const keep=new Float32Array(p.count),indices=[];
   const canvas=document.createElement('canvas');canvas.width=canvas.height=512;
   const cx=canvas.getContext('2d',{willReadFrequently:true});cx.drawImage(raw.material.map.image,0,0,512,512);
   const pixels=cx.getImageData(0,0,512,512).data,uv=g.attributes.uv;
   let headCount=0;
   for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i),ax=Math.abs(x);
    const j=4*(Math.min(511,Math.max(0,Math.floor(uv.getX(i)*512)))+512*Math.min(511,Math.max(0,Math.floor(uv.getY(i)*512))));
    const blond=pixels[j+1]-pixels[j+2]>34&&pixels[j]>126;
    const tail=y>.385&&y<.60&&(z<-.017||blond&&ax>.076);
    const head=y>=.596||tail||y>.575&&ax<.045&&z>.038&&pixels[j]>182;
    const hand=!head&&ax>.192&&y>.345&&y<.48&&z>.018&&.80*(ax-.082)-.60*(y-.541)>.165;
    if(head){
     headCount++;
     // Fit the chin to the same collar, and blend hanging curls into the spine.
     const flex=tail?.48*(1-T.MathUtils.smoothstep(y,.40,.63)):0;
     idx.setXYZW(i,2,1,0,0);w.setXYZW(i,1-flex,flex,0,0);
     p.setXYZ(i,x*.94,.578+(y-.59)*1.02,z*.91-.001);
    }else if(hand){
     const bend=T.MathUtils.smoothstep(ax,.193,.241);
     idx.setXYZW(i,x>0?8:14,x>0?7:13,0,0);w.setXYZW(i,bend,1-bend,0,0);
     p.setXYZ(i,x,y-.009,z-.008);
    }else {idx.setXYZW(i,0,0,0,0);w.setXYZW(i,1,0,0,0)}
    keep[i]=head||hand?1:0;
    if(i%30000===29999)await slice();
   }
   const src=g.index?.array;
   for(let i=0;i<(src?.length??p.count);i+=3){
    const a=src?src[i]:i,b=src?src[i+1]:i+1,c=src?src[i+2]:i+2;
    if(keep[a]&&keep[b]&&keep[c])indices.push(a,b,c);
   }
   if(headCount<500||!indices.length)throw Error('模型与共享衣柜骨架不匹配');
   g.setIndex(indices);g.setAttribute('_wear_keep',new T.BufferAttribute(keep,1));
   g.computeBoundingSphere();g.computeBoundingBox();
   target.geometry=g;target.material=new T.MeshStandardMaterial({map:raw.material.map,roughness:.88});
   target.name='同住者';target.frustumCulled=false;
   for(const key of ['normalMap','metalnessMap','roughnessMap'])raw.material[key]?.dispose();
   raw.geometry.dispose();raw.skeleton.dispose();raw.material.dispose();
   return {...shared,template};
  }
 };
}

