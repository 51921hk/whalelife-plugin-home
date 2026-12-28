/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {loadModel,modelInstance} from './glb-model.mjs';
import {modelBytes} from './model-cache.mjs';
import {request} from './household.mjs';
import {modelLevel,avatarUrl} from './model-rules.mjs';

export function rigSource(openingLevel){
 const cache=new Map();
 async function get(row,level=0){
  const url=row?avatarUrl(row,level):'./models/default.glb';
  if(!cache.has(url))cache.set(url,modelBytes(url,{resident:true,signal:AbortSignal.timeout(60000)})
   .then(bytes=>loadModel(bytes,{bundledResident:true}))
   .catch(error=>{cache.delete(url);throw error}));
  const model=await cache.get(url);
  // Each actor owns its skin attributes and shader hooks. Keep the decoded texture maps shared.
  const template=modelInstance(model.template),materials=new Map();
  function local(m){
   if(!materials.has(m))materials.set(m,m.clone());
   return materials.get(m);
  }
  template.traverse(n=>{
   if(!n.isMesh)return;
   n.material=Array.isArray(n.material)?n.material.map(local):local(n.material);
   if(n.isSkinnedMesh)n.geometry=n.geometry.clone();
  });
  return {...model,stock:!row,template,level};
 }
 return {async fit(guest,current){
  const profile=current||await request('household').catch(()=>null);
  const id=(guest?profile?.path:profile?.avatar)||'';
  if(!id)return get('');
  const row=profile.models.find(m=>m.id===id&&m.enabled!==false);
  if(!row)return get('');
  try{
   const relative=guest?profile.scale:profile.primaryScale;
   // The fitting room omits openingLevel to keep its manual preview.
   const level=openingLevel&&row.lodAuto===true?openingLevel(row,relative):modelLevel(row);
   let asset,fault;
   try{asset=await get(row,level)}
   catch(error){
    if(!level)throw error;
    fault=level;asset=await get(row);
   }
   return {...asset,row,fit:row.fit,relative,fault};
  }catch{
   const status=document.getElementById('resident-model-status');
   if(status)status.textContent='本机角色无法读取，已回退到大肥鱼。请在设置中检查模型。';
   return get('');
  }
 }};
}
