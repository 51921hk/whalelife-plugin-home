/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */

import {awake,everyActive} from './home-runtime.mjs';
import {roomAt} from './resident-path.mjs';

const $=id=>document.getElementById(id);
export async function bridge(cmd,signal){
 const r=await fetch('./bridge',{signal,cache:'no-store',...(cmd?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(cmd)}:{})});
 const value=await r.json();
 if(!r.ok)throw Error(value.error||'连接暂不可用');
 return value;
}

// Keep local form validation in step with bridge.ts. The server revalidates every request.
export function validLinkAddress(value){
 const match=/^http:\/\/(?:127\.0\.0\.1|localhost):(\d{1,5})\/?$/.exec(value.trim());
 return !!match&&Number(match[1])>=1&&Number(match[1])<=65535;
}
export function linkFeedback(op,result,dirty){
 const {online,message,settings}=result;
 if(op==='save'){
  if(!settings.enabled)return '已保存 · 连接已关闭';
  if(!online)return '已保存 · '+message;
  return settings.daily?'已保存 · 同步日常活动与做客进出':'已保存 · 不同步日常活动与做客进出';
 }
 const status=online?'测试通过':'测试结果 · '+message;
 const off=!settings.enabled?' · 连接开关已关闭':'';
 return status+off+(dirty?' · 更改尚未保存':'');
}
function free(p){
 return p&&!p.leaving&&!p.handset&&!p.sleeping&&!p.watchTV&&!p.companion&&!p.touch&&
  (p.motion==='idle'&&!p.entryAction&&!['wardrobe','shoes','entryMirror','wash','groom','bathroom','cook','tidy'].includes(p.kind)&&!p.chore&&!p.mirror&&!p.worktop||p.motion==='sit'&&p.kind==='sofa'&&p.transfer>=.98);
}
export function encounter(a,b){
 if(!free(a)||!free(b)||Math.hypot(a.x-b.x,a.z-b.z)>3.25)return '';
 const room=roomAt(a.x,a.z);
 return (room==='living'||room==='dining'||room==='foyer')&&room===roomAt(b.x,b.z)?room:'';
}
export function socialPanel(house){
 const chat=$('duo-chat'),delay=$('duo-delay'),hint=$('duo-state'),lines=$('duo-lines');
 let link,check,convo,until=0,enter='',glance=0,next=0,hide,editing=false;
 const work=new Set();
 $('duo-dismiss').onclick=()=>{clearTimeout(hide);lines.hidden=true};
 const show=(a,b)=>{
  $('duo-text').textContent=(a?'主住户：'+a+'\n':'')+(b?'同住者：'+b:'');lines.hidden=false;$('duo-text').scrollTop=0;
  clearTimeout(hide);hide=setTimeout(()=>lines.hidden=true,12500);
 };
 async function sync(cmd){
  if(!awake()||!cmd&&document.hidden||editing&&!cmd)return;
  check?.abort();const task=check=new AbortController();
  try{
   const result=await bridge(cmd,task.signal);
   if(task.signal.aborted)return;
   link=result;
   $('link-live').textContent=result.message;
   chat.checked=link.settings.dialogue;
   if(document.activeElement!==delay||cmd)delay.value=link.settings.cooldown;
   if(!chat.checked||!link.online)convo?.abort();
   if(cmd)hint.textContent=chat.checked?'已开启 · 每次仅一问一答，冷却 '+delay.value+' 秒。':'已关闭自主对话，仍会互相看一眼。';
  }catch(e){if(!task.signal.aborted){link=null;$('link-live').textContent=e.message}}
 }
 chat.onchange=delay.onchange=async()=>{
  if(!chat.checked)convo?.abort();
  until=0;
  if(!delay.reportValidity())return;
  editing=true;
  try{await sync({op:'social',dialogue:chat.checked,cooldown:Number(delay.value)})}finally{editing=false}
 };
 async function cue(cmd){
  if(!awake()||!link?.online)return;
  const ctl=new AbortController();work.add(ctl);
  if(cmd.op==='meet')convo=ctl;
  try{
   const d=await bridge(cmd,ctl.signal);if(ctl.signal.aborted)return;
   if(d.offline)void sync();
   if(cmd.op==='meet'){
    until=d.until||Date.now()+60000;
    if(d.first||d.line)show(d.first,d.line);
   }
   if(cmd.op==='touch')$('touch-state').textContent=d.line?'同住者：'+d.line:'同住者这次只回应动作。';
  }catch{}finally{work.delete(ctl);if(ctl===convo)convo=null}
 }
 document.addEventListener('home:guest-touch',e=>{
  if(!$('touch-chat').checked)return;
  if(!link?.online){$('touch-state').textContent='同住者离线，这次只回应动作。';return}
  void cue({op:'touch',sync:true,kind:e.detail});
 });
 document.addEventListener('home:guest-event',e=>{if(link?.settings.daily)void cue(e.detail)});
 function cancel(){
  check?.abort();for(const ctl of work)ctl.abort();clearTimeout(hide);lines.hidden=true;enter='';
 }
 window.addEventListener('home:suspend',cancel);
 window.addEventListener('pagehide',cancel);
 window.addEventListener('home:resume',()=>void sync());
 document.addEventListener('home:manual-control',()=>{convo?.abort();enter=''});
 document.addEventListener('visibilitychange',()=>{if(document.hidden)cancel();else void sync()});
 everyActive(()=>void sync(),15000);void sync();
 function frame(a,b){
  if(a?.peerLook)a.peerLook=null;
  if(b?.peerLook)b.peerLook=null;
  const room=encounter(a,b);
  if(!room||!house.availableToChat()||document.hidden||!awake()){
   if(enter){convo?.abort();enter=''}return;
  }
  const t=Date.now();
  if(enter!==room){enter=room;next=t+2000+Math.random()*2500;glance=0}
  if(t>=next){
   glance=t+2200+Math.random()*1300;next=t+22000+Math.random()*23000;
   if(t>=until&&!convo&&link?.online&&link.settings.dialogue&&chat.checked){
    until=t+link.settings.cooldown*1000;
    void cue({op:'meet',room,idle:true});
   }
  }
  if(t<glance){
   a.peerLook={x:b.x,z:b.z,pitch:.063};
   b.peerLook={x:a.x,z:a.z,pitch:-.055};
  }
 }
 return {frame};
}

