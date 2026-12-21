/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {sunInfo,formatSeconds,formatDate} from './sun.mjs';
const $=id=>document.getElementById(id);
function clock(){
 const now=new Date(), s=sunInfo(now), angle=Math.PI*s.progress;
 $('time').textContent=formatSeconds(now);$('time').dateTime=now.toISOString();
 $('date').textContent=formatDate(now);$('phase').textContent=s.phase;
 $('sunMarker').setAttribute('transform','translate('+(180-160*Math.cos(angle))+' '+(111-86*s.altitude)+')');
 $('sunMarker').classList.toggle('below',!s.daylight);
 $('sunState').textContent=s.daylight?(s.hour<11?'阳光从东侧照入':s.hour<13?'太阳位于南侧高处':'阳光逐渐移向西侧'):(s.hour<6?'日出前 · 室内暖光':'日落后 · 室内暖光');
}


window.addEventListener('focus',clock);
clock();setInterval(clock,1000);
import {request,notifyHousehold} from './household.mjs';
let profile,library;
const scale=$('guest-scale'),save=$('guest-save'),path=$('guest-path'),notice=$('guest-saved');
scale.oninput=()=>{$('guest-height').textContent=scale.value+'% · 约 '+Math.round(1.48*scale.value)+' cm'};
function showProfile(value){
 profile=value;
 path.replaceChildren();for(const m of [{id:'',name:'大肥鱼'},...profile.models.filter(m=>m.enabled!==false)])path.add(new Option(m.name,m.id));
 path.value=profile.path;scale.value=Math.round(100*profile.scale);scale.oninput();library?.refresh(value);
}
try{
 showProfile(await request('household'));save.disabled=false;
}catch(e){notice.textContent=e.message}
$('guest-form').onsubmit=async e=>{
 e.preventDefault();if(!profile)return;
 save.disabled=true;notice.textContent='正在检查模型…';
 try{
  profile=await request('household',{op:'model',revision:profile.revision,path:path.value.trim(),scale:Number(scale.value)/100});
  showProfile(profile);notifyHousehold(profile.revision);
  notice.textContent='已保存。全屋窗口将同步更新。';
 }catch(e){
  if(e.status===409)showProfile(e.current);
  notice.textContent=e.message;
 }finally{save.disabled=false}
};
import {bridge} from './bridge-panel.mjs';
const form=$('link-form'),state=$('link-state'),address=$('link-address'),on=$('link-on'),daily=$('link-daily');
const persona=$('link-persona'),session=$('link-session');
let config,dirty=false,working=false;
function choices(el,items,value,caption){
 el.replaceChildren(new Option(caption,''));
 for(const x of items||[])el.add(new Option(x.name,x.id));
 if(value&&![...el.options].some(o=>o.value===value))el.add(new Option('保留已选项 · 暂不可用',value));
 el.value=value;
}
async function refresh(op){
 if(working||!op&&(dirty||document.hidden||form.contains(document.activeElement)&&document.activeElement.tagName!=='BUTTON'))return;
 working=true;$('link-test').disabled=$('link-save').disabled=true;
 if(op)state.textContent=op==='test'?'正在测试…':'正在保存…';
 try{
  const r=await bridge(op?{op,settings:{...config,address:address.value,enabled:on.checked,daily:daily.checked,session:session.value,persona:persona.value}}:null);
  if(!op&&dirty)return;
  config=r.settings;
  on.checked=config.enabled;address.value=config.address;daily.checked=config.daily;
  choices(persona,r.personas,config.persona,'使用配对人格');
  choices(session,r.sessions,config.session,'跟随同住者的当前主会话');
  if(op==='save')dirty=false;
  state.dataset.online=String(r.online);
  state.textContent=(op==='test'?'测试 · ':op==='save'?'已保存 · ':'')+r.message;
 }catch(e){state.dataset.online='false';state.textContent=e.message}
 finally{working=false;$('link-test').disabled=$('link-save').disabled=false}
}
form.oninput=()=>{dirty=true;state.textContent='尚未保存';state.dataset.online='false'};
form.onsubmit=e=>{e.preventDefault();void refresh('save')};
$('link-test').onclick=()=>{if(form.reportValidity())void refresh('test')};
void refresh();setInterval(()=>void refresh(),12000);

if(typeof document.querySelector==='function'&&$('model-library')){
 const {manageModels}=await import('./model-panel.mjs');
 library=manageModels(profile,showProfile);
 if($('hm-closet'))$('hm-closet').onclick=async()=>{
  const {openFittingRoom}=await import('./fitting-room.mjs');
  await openFittingRoom(false,showProfile);
 };
}
