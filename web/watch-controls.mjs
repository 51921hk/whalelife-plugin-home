/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */

import {localMedia,shelfRequest} from './living-player.mjs';
import {subtitleFile} from './watch-frames.mjs';
const $=id=>document.getElementById(id);
const set=(id,text)=>{if($(id).textContent!==text)$(id).textContent=text};
export function watchControls(tv,get,update,cancel){
 const mode=$('vision-mode'),model=$('vision-model'),file=$('film-subtitle'),list=$('film-list');
 let last='',enabled=false;
 function display(joined){
  const book=get(),settings=book.vision||{},v=tv.describe();
  const available=book.visionModels?.some(x=>x.id===settings.model);
  const want=!!(joined&&book.talk.enabled&&available&&settings.mode!=='text'&&v.state==='playing');
  if(want!==enabled){enabled=want;last='';tv.observe(want)}
  const {frames,reason}=tv.observation(false);
  const fallback=settings.mode==='native'&&!book.nativeImages?'当前主会话只收文字，已回退到 A。':'';
  const label=reason?reason+' · 仅用可得文字':settings.mode==='text'?'仅字幕、弹幕和节目资料':
   !available?'未配置视觉模型 · 仅用可得文字':!enabled?'开始陪看聊天后采集画面':frames.length?'已缓存 '+frames.length+' / 4 帧 · 提问时识图':'等待第一帧…';
  set('vision-state',fallback+label);
  set('watch-sight',joined&&book.talk.enabled?(reason?label:last||label):'');
 }
 async function describeSub(){
  const source=list.value,local=source.startsWith('local-video:');
  $('film-sub-row').hidden=!local;
  if(!local)return;
  const v=await localMedia('subs:'+source).catch(()=>null);
  if(source!==list.value)return;
  set('film-sub-label',v?.name||'未附加字幕');
  $('film-sub-clear').hidden=!v;
 }
 list.addEventListener('change',describeSub);
 async function bind(remove){
  const source=list.value;
  if(!source.startsWith('local-video:'))return;
  try{
   const v=remove?null:await subtitleFile(file.files[0]);
   await localMedia('subs:'+source,v);tv.caption(source,v);await describeSub();
  }catch(e){set('film-sub-label',e.message)}
  finally{file.value=''}
 }
 file.onchange=()=>{if(file.files[0])void bind(false)};
 $('film-sub-clear').onclick=()=>void bind(true);
 function draw(){
  const {vision,visionModels=[]}=get();
  mode.value=vision?.mode||'shared';
  model.replaceChildren(new Option('未选择 · 仅用文字',''),...visionModels.map(m=>new Option(m.name,m.id)));
  model.value=visionModels.some(m=>m.id===vision?.model)?vision.model:'';
  model.disabled=mode.value==='text';void describeSub();
 }
 mode.onchange=model.onchange=async()=>{
  cancel();last='';mode.disabled=model.disabled=true;
  try{update(await shelfRequest({op:'vision',model:model.value,mode:mode.value}))}
  catch(e){set('film-note',e.message)}
  finally{mode.disabled=false;draw()}
 };
 return {display,draw,describeSub,
  clear(){last='';enabled=false;tv.observe(false);set('watch-sight','')},
  seen(snapshot){
   if(!snapshot)return;
   last=snapshot.description?'本轮已识别 '+snapshot.times.length+' 帧':(snapshot.reason||'没有画面');
   last+=snapshot.subtitles?' · 有字幕':'';
   if(snapshot.chat)last+=' · 有弹幕';
   set('watch-sight',last);
  }
 };
}

