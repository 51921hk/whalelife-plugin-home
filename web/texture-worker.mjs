/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {combineOpaque} from './display-glb.mjs';

// Keep the sRGB colour map separate. Pack only the linear surface data:
// B goes to an R8 metalness map, G to the unused normal map alpha. Both
// use linear filtering at every mip level, with no loss of precision.
async function stockPixels(blobs,edge=2048){
 const canvas=new OffscreenCanvas(edge,edge);
 const ctx=canvas.getContext('2d',{willReadFrequently:true});
 try{
  const out=[];
  for(const [bytes,resize] of blobs){
   const opts={premultiplyAlpha:'none',colorSpaceConversion:'none'};
   if(resize)Object.assign(opts,{resizeQuality:'medium',resizeWidth:edge,resizeHeight:edge});
   const image=await createImageBitmap(bytes,opts);
   try{
    if(image.width!==edge||image.height!==edge)return;
    ctx.clearRect(0,0,edge,edge);
    ctx.drawImage(image,0,0);
    out.push(new Uint8Array(ctx.getImageData(0,0,edge,edge).data.buffer));
   }finally{image.close()}
  }
  const [mr,normal]=out,red=combineOpaque(mr,normal);
  if(mr.buffer.transfer)mr.buffer.transfer(0);
  if(red)return [red,normal];
 }finally{canvas.width=canvas.height=1}
}


let fittedStore;
async function fittedBitmap(bytes,type,opts,key){
 async function decode(){
  // Ask the JPEG decoder for a reduced frame before allocating full-size
  // pixels. Other codecs and unsupported browsers use the bitmap decoder.
  if(type==='image/jpeg'&&globalThis.ImageDecoder){
   let decoder,frame;
   try{
    decoder=new ImageDecoder({data:bytes.stream(),type,desiredWidth:opts.resizeWidth,
     desiredHeight:opts.resizeHeight,colorSpaceConversion:'none'});
    frame=(await decoder.decode({frameIndex:0})).image;
    return await createImageBitmap(frame,opts);
   }catch{}finally{frame?.close();decoder?.close()}
  }
  return createImageBitmap(bytes,opts);
 }
 if(!key||!globalThis.caches||!globalThis.OffscreenCanvas)return decode();
 let store;
 try{
  store=await (fittedStore??=caches.open('whalelife-home-fitted-v1'));
  const hit=await store.match(key);
  if(hit){
   const img=await createImageBitmap(await hit.blob(),{colorSpaceConversion:'none',premultiplyAlpha:'none'});
   if(img.width===opts.resizeWidth&&img.height===opts.resizeHeight)return img;
   img.close();
  }
 }catch{}
 const bitmap=await decode();
 if(store)try{
  const canvas=new OffscreenCanvas(bitmap.width,bitmap.height);
  canvas.getContext('2d').drawImage(bitmap,0,0);
  void canvas.convertToBlob({type,quality:.96}).then(blob=>store.put(key,new Response(blob))).catch(()=>{});
 }catch{}
 return bitmap;
}

self.onmessage=async({data:{bytes,type,opts,key,id,blobs,exact,edge}})=>{
 try{
  if(blobs){
   const image=await stockPixels(blobs,edge);
   self.postMessage({id,image},image?image.map(t=>t.buffer):[]);return;
  }
  const image=exact?await createImageBitmap(bytes,opts):await fittedBitmap(bytes,type,opts,key);
  self.postMessage({id,image},[image]);
 }catch{self.postMessage({id})}
};
