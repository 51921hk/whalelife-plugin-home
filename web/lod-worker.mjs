/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {buildLod} from './lod-build.mjs';

self.onmessage=async({data:{buffer,level,mode}})=>{
 try{
  const result=await buildLod(new Uint8Array(buffer),level,mode,(percent,text)=>self.postMessage({percent,text}));
  self.postMessage(result,[result.bytes.buffer]);
 }catch(e){
  const msg=e instanceof RangeError?'当前设备内存不足，请精简原版或手动添加。':
   /[\u4e00-\u9fff]/.test(e?.message)?e.message:'此模型无法生成精度档，请重试或手动添加 GLB 文件。';
  self.postMessage({error:msg});
 }
};
