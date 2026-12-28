/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {imageSize} from './display-glb.mjs';

// A filtered tangent-space normal is generally no longer a unit vector.
// Process strips to avoid allocating a second full RGBA plane on phones.
function normalizeMap(ctx,width,height){
 for(let row=0;row<height;row+=96){
  const pixels=ctx.getImageData(0,row,width,Math.min(96,height-row)),p=pixels.data;
  for(let at=0;at<p.length;at+=4){
   if(p[at+3]===0)continue;
   const x=p[at]-127.5,y=p[at+1]-127.5,z=p[at+2]-127.5;
   const length=Math.sqrt(x*x+y*y+z*z);
   if(length<2){p[at]=128;p[at+1]=128;p[at+2]=255;continue}
   const scale=127.5/length;
   p[at]=127.5+x*scale;p[at+1]=127.5+y*scale;p[at+2]=127.5+z*scale;
  }
  ctx.putImageData(pixels,0,row);
 }
}

export async function resizeTexture(input,{mime,width,height,sourceWidth,sourceHeight,normal=false}){
 const size=imageSize(input,mime);
 if(!size||size[0]!==sourceWidth||size[1]!==sourceHeight||
    ![width,height].every(n=>Number.isInteger(n)&&n>=1&&n<=2048)||
    width>sourceWidth||height>sourceHeight||sourceWidth*sourceHeight>8192*8192)
  throw Error('贴图尺寸无效。');
 const bitmap=await createImageBitmap(new Blob([input],{type:mime}),{
  resizeWidth:width,resizeHeight:height,resizeQuality:'high',
  colorSpaceConversion:'none',premultiplyAlpha:'premultiply'
 });
 let canvas;
 try{
  if(bitmap.width!==width||bitmap.height!==height)throw Error('浏览器不支持指定贴图尺寸。');
  canvas=new OffscreenCanvas(width,height);
  const ctx=canvas.getContext('2d',{alpha:mime==='image/png',willReadFrequently:normal});
  if(!ctx)throw Error('此设备无法处理贴图。');
  ctx.drawImage(bitmap,0,0);
  if(normal)normalizeMap(ctx,width,height);
  const encoded=await canvas.convertToBlob({type:mime,quality:.94});
  if(encoded.type!==mime)throw Error('不支持当前贴图格式。');
  return new Uint8Array(await encoded.arrayBuffer());
 }finally{
  bitmap.close();
  if(canvas)canvas.width=canvas.height=1;
 }
}
