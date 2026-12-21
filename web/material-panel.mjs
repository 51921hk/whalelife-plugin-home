/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {finishes,wallFinishes,rooms} from './house.mjs';
import {previewUrl} from './material-samples.mjs';

export function materialPanel(onChoose){
 const $=id=>document.getElementById(id),scope=$('surface-scope'),choices=[];
 let look,enabled=false;
 for(const r of rooms)scope.add(new Option(r.name,r.id));
 for(const [key,catalog,host] of [['floors',finishes,'floor-palette'],['wallFinishes',wallFinishes,'wall-palette']]){
  for(const [id,name] of Object.entries(catalog)){
   const b=document.createElement('button'),img=document.createElement('img');
   b.type='button';b.dataset.material=id;img.alt='';img.loading='lazy';img.width=96;img.height=38;img.src=previewUrl(id);
   b.append(img,name);b.disabled=true;$(host).append(b);choices.push({b,key,id});
   b.onclick=()=>{if(enabled)onChoose(key,scope.value,id,name)};
  }
 }
 function sync(){
  scope.disabled=!enabled;
  for(const {b,key,id} of choices){
   const ids=scope.value==='all'?rooms.map(r=>r.id):[scope.value];
   b.disabled=!enabled;b.setAttribute('aria-pressed',String(!!look&&ids.every(r=>look[key][r]===id)));
  }
 }
 scope.onchange=sync;
 return (next,available)=>{look=next;enabled=available;sync()};
}
