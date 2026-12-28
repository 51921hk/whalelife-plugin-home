/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {phoneLayout} from './home-runtime.mjs';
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
import {bridge,validLinkAddress,linkFeedback} from './bridge-panel.mjs';
const form=$('link-form'),state=$('link-state'),address=$('link-address'),on=$('link-on'),daily=$('link-daily');
const persona=$('link-persona'),session=$('link-session'),retry=$('link-retry'),feedback=$('link-feedback');
const editFields=[on,daily,address,persona,session];
let config,dirty=false,working=false,preview=false;
function choices(el,items,value,caption){
 el.replaceChildren(new Option(caption,''));
 for(const x of items||[])el.add(new Option(x.name,x.id));
 if(value&&![...el.options].some(o=>o.value===value))el.add(new Option('保留已选项 · 暂不可用',value));
 el.value=value;
}
// Native pickers keep their full accessible name. Repeat a clipped selection below it.
function showSelection(el){
 if(!el.clientWidth)return;
 const note=el.nextElementSibling;
 note.textContent=el.selectedOptions[0]?.text||'';
 note.classList.remove('expanded');
 if(note.scrollWidth>el.clientWidth-40)note.classList.add('expanded');
}
function tell(text,tone=''){
 feedback.dataset.tone=tone;feedback.textContent=text;
}
function lock(fields){
 for(const field of editFields)field.disabled=fields;
 $('link-test').disabled=$('link-save').disabled=working||fields;
 retry.disabled=working;
 form.setAttribute('aria-busy',String(working));
}
async function refresh(op){
 if(working||!op&&(dirty||preview||document.hidden||form.contains(document.activeElement)&&document.activeElement.tagName!=='BUTTON'))return;
 if(op&&(!config||!form.reportValidity()))return;
 working=true;lock(!!op||!config);
 if(op){
  state.dataset.online='false';state.dataset.attention='false';
  state.textContent=op==='test'?'正在测试…':'正在保存…';
  tell(state.textContent);
 }
 try{
  const r=await bridge(op?{op,settings:{...config,address:address.value,enabled:on.checked,daily:daily.checked,session:session.value,persona:persona.value}}:null);
  if(!op&&dirty)return;
  config=r.settings;
  on.checked=config.enabled;address.value=config.address;daily.checked=config.daily;
  choices(persona,r.personas,config.persona,'使用配对人格');
  choices(session,r.sessions,config.session,'跟随同住者的当前主会话');
  showSelection(persona);showSelection(session);
  if(op==='save')dirty=false;
  // The regular disabled status has no choices. Keep a successful test's lists for the user.
  preview=op==='test'&&!config.enabled&&!!(r.personas?.length||r.sessions?.length);
  retry.hidden=true;
  state.dataset.attention=String(!r.online&&(op==='test'||config.enabled));
  state.dataset.online=String(r.online);
  state.textContent=(op==='test'?'测试 · ':op==='save'?'已保存 · ':'')+r.message;
  if(op)tell(linkFeedback(op,r,dirty),r.online||op==='save'&&!config.enabled?'ok':'warn');
  else tell('');
 }catch(e){
  if(!op&&dirty)return;
  const failure=connectionFailure(e,op||'link');
  retry.hidden=!!op||!!config&&!failure;state.dataset.attention='true';
  state.dataset.online='false';
  state.textContent=failure||e.message;
  if(op){
   const notice=failure||(op==='save'?'保存失败':'测试失败')+' · '+e.message;
   const draft=dirty&&(!failure||op==='test');
   tell(draft?notice+(failure?'更改尚未保存。':' · 更改尚未保存'):notice,'error');
  }
 }finally{
  working=false;lock(!config);
  if(op&&feedback.offsetHeight)feedback.scrollIntoView({block:'nearest'});
 }
}
form.oninput=e=>{
 dirty=true;preview=false;retry.hidden=true;
 if(e.target===address){address.setCustomValidity('');address.removeAttribute('aria-invalid')}
 if(e.target===persona||e.target===session)showSelection(e.target);
 state.textContent='尚未保存';state.dataset.online='false';state.dataset.attention='true';
 tell('');
};
address.oninvalid=()=>{
 address.setAttribute('aria-invalid','true');
 tell('请填写本机 HTTP 地址和端口，例如 http://127.0.0.1:9401','error');
};
function submitLink(op){
 address.setCustomValidity(validLinkAddress(address.value)?'':'请输入本机 HTTP 地址和端口。');
 void refresh(op);
}
form.onsubmit=e=>{e.preventDefault();submitLink('save')};
$('link-test').onclick=()=>submitLink('test');
retry.onclick=()=>void refresh();
void refresh();setInterval(()=>void refresh(),12000);

if(typeof document.querySelector==='function'&&$('model-library')){
 const {manageModels}=await import('./model-panel.mjs');
 library=manageModels(profile,showProfile);
 if($('hm-closet'))$('hm-closet').onclick=async()=>{
  const {openFittingRoom}=await import('./fitting-room.mjs');
  await openFittingRoom(false,showProfile);
 };
}

import {connectionFailure,permissionControls,bindGroup,refreshGroup,readAccess,closeGroupPickers} from './permissions.mjs';
import {touchPanel} from './touch-panel.mjs';
import {installJournal} from './journal.mjs';
function settingsNavigation(){
 const tabs=$('settings-tabs');
 permissionControls(true);
 touchPanel();
 installJournal({accessOnly:true});
 bindGroup();
 const phone=matchMedia(phoneLayout);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!config)void refresh()});
 const rightsTab=tabs.querySelector('a[href="#whale-link"]');
 const views={
  'model-library':['model-library','guest-profile'],
  'motion-library':['motion-library'],
  'whale-link':['permissions','whale-link'],
  'sun-card':['sun-card']
 };
 const sections=Object.values(views).flat();
 function change(){
  const hash=location.hash.slice(1);
  const key=hash==='permissions'?'whale-link':Object.hasOwn(views,hash)?hash:'model-library';
  const split=key==='whale-link'&&phone.matches;
  const visible=split?[hash]:views[key];
  // The two room shortcuts always land on the connection form. Within settings
  // the category link returns to permissions without replacing the draft.
  rightsTab.hash=phone.matches?'permissions':'whale-link';
  for(const a of tabs.querySelectorAll('a')){
   const selected=a===rightsTab?key==='whale-link':a.hash==='#'+key;
   a.setAttribute('aria-current',selected?'page':'false');
  }
  for(const id of sections)$(id).hidden=!visible.includes(id);
  if(!visible.includes('permissions')){
   closeGroupPickers();
   if(phone.matches)$('group-settings').open=false;
  }else{
   readAccess();
   refreshGroup();
  }
  window.scrollTo(0,0);
 }
 const fit=new ResizeObserver(entries=>{
  for(const {target} of entries)showSelection(target);
 });
 fit.observe(persona);fit.observe(session);
 $('group-settings').addEventListener('toggle',()=>{
  if(phone.matches&&!$('permissions').hidden)window.scrollTo(0,0);
 });
 phone.addEventListener('change',change);
 tabs.addEventListener('click',event=>{
  const link=event.target.closest('a[aria-current="page"]');
  if(!link||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
  if(link.hash===location.hash){event.preventDefault();window.scrollTo(0,0)}
 });
 window.addEventListener('hashchange',change);
 change();
}
if(document.querySelector?.('#settings-tabs'))settingsNavigation();
