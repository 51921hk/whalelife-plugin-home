/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
const extensions=/\.(png|jpe?g|webp)$/i;
const direction=/(?:[-_ .]*)(正视图|前视图|左视图|右视图|后视图|背视图|front|left|right|back)$/i;
const keys={'正视图':'front','前视图':'front','左视图':'left','右视图':'right','后视图':'back','背视图':'back',front:'front',left:'left',right:'right',back:'back'};
export function fileName(file){return file.name.replace(extensions,'').replace(direction,'').trim()||'家具'}
function clearLightBackground(pixels,w,h){
 // Only remove light, nearly neutral pixels connected to the outside of the photo.
 const queue=new Int32Array(w*h),seen=new Uint8Array(w*h);let head=0,tail=0;
 function visit(index){
  if(seen[index])return;seen[index]=1;
  const i=index*4,r=pixels[i],g=pixels[i+1],b=pixels[i+2];
  if(pixels[i+3]>10&&(Math.min(r,g,b)<243||Math.max(r,g,b)-Math.min(r,g,b)>12))return;
  pixels[i+3]=0;queue[tail++]=index;
 }
 for(let x=0;x<w;x++){visit(x);visit((h-1)*w+x)}
 for(let y=0;y<h;y++){visit(y*w);visit(y*w+w-1)}
 while(head<tail){
  const i=queue[head++],x=i%w;
  if(x>0)visit(i-1);if(x+1<w)visit(i+1);if(i>=w)visit(i-w);if(i+w<w*h)visit(i+w);
 }
}
async function prepare(file,clearWhite){
 if(!['image/png','image/jpeg','image/webp'].includes(file.type))throw Error('请选择 PNG、JPG 或 WebP 图片。');
 const bitmap=await createImageBitmap(file);
 try{
  const canvas=document.createElement('canvas'),scale=Math.min(1,1024/Math.max(bitmap.width,bitmap.height));
  canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
  const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
  const pixels=ctx.getImageData(0,0,canvas.width,canvas.height),{data}=pixels;
  if(clearWhite){clearLightBackground(data,canvas.width,canvas.height);ctx.putImageData(pixels,0,0)}
  let l=canvas.width,t=canvas.height,r=-1,b=-1;
  for(let y=0;y<canvas.height;y++)for(let x=0;x<canvas.width;x++){
   if(data[(y*canvas.width+x)*4+3]<12)continue;
   if(x<l)l=x;if(x>r)r=x;if(y<t)t=y;if(y>b)b=y;
  }
  if(r<l)throw Error('图片完全透明，请选择有家具内容的图片。');
  const cropped=document.createElement('canvas');cropped.width=r-l+1;cropped.height=b-t+1;
  cropped.getContext('2d').drawImage(canvas,l,t,cropped.width,cropped.height,0,0,cropped.width,cropped.height);
  const url=cropped.toDataURL('image/webp',.91);
  if(!url.startsWith('data:image/webp;base64,'))throw Error('当前浏览器无法处理家具图片。');
  return {webp:url.split(',')[1],aspect:cropped.width/cropped.height};
 }finally{bitmap.close()}
}
export async function importViews(files,clearWhite){
 if(!files.length||files.length>4)throw Error('每件家具请选择 1 至 4 张图片。');
 const result={};
 for(const file of files){
  const label=file.name.replace(extensions,'').match(direction)?.[1].toLowerCase();
  const key=files.length===1?'front':keys[label];
  if(!key||result[key])throw Error('多图文件名请以正视图、左视图、右视图或后视图结尾，每个方向一张。');
  result[key]=await prepare(file,clearWhite);
 }
 if(!result.front)throw Error('多图家具需要一张正视图。');
 return result;
}
