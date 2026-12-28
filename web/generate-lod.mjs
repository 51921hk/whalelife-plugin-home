/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {avatarUrl} from './model-rules.mjs';
import {maxModelBytes} from './glb-format.mjs';

const names=['原版','常驻版','多人版','远景版'];
export async function generateLod(row,level,{mode='mesh',signal,onProgress=()=>{}}={}){
 if(!/^[0-9a-f]{64}$/.test(row?.id)||row.missing||row.enabled===false)throw Error('请先启用可用的自定义角色。');
 if(![1,2,3].includes(level)||row.lods?.[level])throw Error('请先选择一个空档位。');
 if(!['mesh','both','texture'].includes(mode))throw Error('请选择有效的生成方式。');
 signal?.throwIfAborted();
 if(typeof Worker!=='function'||mode!=='texture'&&typeof WebAssembly!=='object')throw Error('此浏览器不支持当前生成方式，请手动选择 GLB 文件。');
 onProgress(3,'读取原版模型…');
 // Read the library original, never the display copy or a previously reduced tier.
 const timeout=AbortSignal.timeout(90000);
 const response=await fetch(avatarUrl(row,0),{cache:'no-store',signal:signal?AbortSignal.any([signal,timeout]):timeout});
 if(!response.ok)throw Error('无法读取原版，请检查本机模型。');
 if(Number(response.headers.get('Content-Length'))>maxModelBytes)throw Error('原版超过 64 MiB。');
 const buffer=await response.arrayBuffer();
 if(buffer.byteLength>maxModelBytes)throw Error('原版超过 64 MiB。');
 signal?.throwIfAborted();
 onProgress(9,'准备生成工具…');
 const worker=new Worker(new URL('./lod-worker.mjs',import.meta.url),{type:'module'});
 let abort,timer;
 try{
  const {bytes,stats,originalStats,summary}=await new Promise((resolve,reject)=>{
   abort=()=>reject(signal.reason);
   signal?.addEventListener('abort',abort,{once:true});
   signal?.throwIfAborted();
   timer=setTimeout(()=>reject(Error('生成用时过长，请稍后重试或手动添加。')),120000);
   worker.onerror=e=>{e.preventDefault();reject(Error('无法启动本机生成工具，请重试或手动添加。'))};
   worker.onmessage=({data})=>{
    if(data.error)reject(Error(data.error));
    else if(data.bytes)resolve(data);
    else onProgress(data.percent,data.text);
   };
   worker.postMessage({buffer,level,mode},[buffer]);
  });
  signal?.throwIfAborted();
  onProgress(100,'生成完成，准备预览…');
  return {file:new File([bytes],names[level]+'.glb',{type:'model/gltf-binary'}),stats,originalStats,summary};
 }finally{
  clearTimeout(timer);signal?.removeEventListener('abort',abort);
  // Termination also interrupts a running WebAssembly call and frees its heap.
  worker.terminate();
 }
}
