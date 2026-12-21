/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {MeshoptDecoder} from './vendor/meshopt_decoder.mjs';
self.onmessage=async({data})=>{
 const {id,count,stride,source,mode,filter}=data;
 try{
  await MeshoptDecoder.ready;
  const out=new Uint8Array(count*stride);MeshoptDecoder.decodeGltfBuffer(out,count,stride,source,mode,filter);
  self.postMessage({id,out},[out.buffer]);
 }catch(error){self.postMessage({id,error:error.message||'Meshopt 解码失败'})}
};
