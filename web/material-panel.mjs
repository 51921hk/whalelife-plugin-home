/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {finishes,wallFinishes,rooms} from './house.mjs';
import {previewUrl} from './material-samples.mjs';

const palettes={floors:finishes,wallFinishes};
export function finishView(look,scope,hover){
 const keys=scope==='all'?rooms.map(r=>r.id):[scope];
 const view={mixed:false};
 for(const field of Object.keys(palettes)){
  const first=look[field][keys[0]],mixed=keys.some(r=>look[field][r]!==first);
  const preview=hover?.key===field;
  const id=preview?hover.id:first;
  view[field]={id,label:mixed&&!preview?'多种材质':palettes[field][id],applied:mixed?null:first};
  if(mixed&&!preview)view.mixed=true;
 }
 return view;
}

export function materialPanel(onChoose){
 const $=id=>document.getElementById(id),scope=$('surface-scope'),choices=[];
 let look,enabled=false,hover=null;
 for(const r of rooms)scope.add(new Option(r.name,r.id));
 const tabs=$('finish-tabs');
 for(const tab of tabs.children)tab.onclick=()=>{
  for(const el of tabs.children)el.setAttribute('aria-pressed',String(el===tab));
  for(const {key,host} of panels){
   host.hidden=host.previousElementSibling.hidden=!['both',key].includes(tab.dataset.finish);
  }
  hover=null;sync();
 };
 const panels=[{key:'floors',host:$('floor-palette')},{key:'wallFinishes',host:$('wall-palette')}];
 for(const {key,host} of panels){
  for(const [id,name] of Object.entries(palettes[key])){
   const b=document.createElement('button'),img=document.createElement('img'),label=document.createElement('span');
   b.type='button';b.dataset.material=id;img.alt='';img.loading='lazy';img.width=96;img.height=56;img.src=previewUrl(id);
   label.textContent=name;b.append(img,label);host.append(b);
   const item={b,key,id};choices.push(item);
   b.onpointerenter=e=>{if(e.pointerType!=='touch'){hover=item;sync()}};
   b.onfocus=()=>{hover=item;sync()};
   b.onblur=b.onpointerleave=()=>{if(hover===item){hover=null;sync()}};
   b.onclick=()=>{
    if(!enabled){hover=item;sync();return}
    hover=null;sync();onChoose(key,scope.value,id,name);
   };
  }
 }
 function sync(){
  if(!look)return;
  const v=finishView(look,scope.value,hover);
  $('finish-name').textContent=(hover?'搭配预览':'当前搭配')+(v.mixed?' · '+rooms[0].name+'示例':'');
  for(const [field,part] of [['floors','floor'],['wallFinishes','wall']]){
   const el=$('sample-'+part),{id,label}=v[field];
   if(el.dataset.sample!==id){
    el.dataset.sample=id;el.style.backgroundImage='url("'+previewUrl(id)+'")';
   }
   $('current-'+part).textContent=label;
  }
  for(const {b,key,id} of choices){
   const active=String(v[key].applied===id);
   if(b.getAttribute('aria-pressed')!==active)b.setAttribute('aria-pressed',active);
   const action=enabled?'应用':'预览';
   if(b.dataset.action!==action){
    b.dataset.action=action;b.title=action+palettes[key][id]+(enabled?'':' · 开启编辑后可应用');
    b.setAttribute('aria-label',action+palettes[key][id]);
   }
  }
 }
 scope.onchange=()=>{hover=null;sync()};
 return (next,available)=>{look=next;enabled=available;sync()};
}

