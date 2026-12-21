/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {displaySource,packDisplay} from './display-glb.mjs';

self.onmessage=async({data:{resident,buffer}})=>{
 try{
  const source=displaySource(new Uint8Array(buffer),resident?256*1024*1024:undefined);if(!source){self.postMessage(buffer,[buffer]);return}
  const images=new Map();
  for(const [index,{mime,width,height}] of source.jobs){
   const raw=new Blob([source.parts[index]],{type:mime});
   const bitmap=await createImageBitmap(raw,{resizeWidth:width,resizeHeight:height,resizeQuality:'high',colorSpaceConversion:'none',premultiplyAlpha:'none'});
   const canvas=new OffscreenCanvas(width,height);
   try{canvas.getContext('2d').drawImage(bitmap,0,0,width,height)}finally{bitmap.close()}
   const blob=await canvas.convertToBlob({type:mime,quality:.93});
   if(blob.type!==mime)throw Error('编码格式不支持');
   images.set(index,new Uint8Array(await blob.arrayBuffer()));
  }
  const output=packDisplay(source,images);
  // The browser caches this display derivative. Never write back into the house.
  self.postMessage(output.buffer,[output.buffer]);
 }catch{self.postMessage(buffer,[buffer])}
};
