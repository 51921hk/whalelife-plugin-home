/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {modelBytes} from './model-cache.mjs';
export function loadDisplayBuffer(hash,signal){
 return modelBytes('./furniture-model?id='+hash+'&display=1',{hash,signal});
}

// A running host may still serve its old routes until the next plugin reload.
export const hasPack=typeof document!=='undefined'&&document.documentElement?.dataset?.homePack==='1';
let opening;
export function beginRoom(){
 if(hasPack&&!opening)opening=import('./starter-cache.mjs').then(api=>{
  api.beginRoom();return api;
 }).catch(()=>null);
}
async function initial(url,method){
 const api=await opening;
 return api?api[method]():fetch(url,{cache:'no-store'});
}
export const firstSettings=()=>initial('./settings','firstSettings');
const raw=new Set();
export async function initialRoom(){
 const response=await initial('./furniture','initialRoom');
 for(const key of response.headers.get('X-Home-Raw')?.split(',')||[])raw.add(key);
 return response;
}
export const largeSource=hash=>raw.has(hash.slice(0,16));
export async function readStarter(hash,span,signal){
 const api=await opening;
 return api?.readStarter(hash,span,signal);
}
