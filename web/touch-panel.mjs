/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
export function touchPanel(){
 const toggle=document.getElementById('touch-chat'),state=document.getElementById('touch-state');
 const key='home-touch-session-v1',cooldown=key+'-next';
 let job=null,nextAt=0;
 function sync(){
  try{toggle.checked=localStorage.getItem(key)==='on';nextAt=Number(localStorage.getItem(cooldown))||0}catch{}
  if(!toggle.checked){job?.abort();state.textContent=''}
  else if(!job)state.textContent='两种互动共用 60 秒冷却，表情每次都会回应。';
 }
 sync();toggle.onchange=()=>{
  try{localStorage.setItem(key,toggle.checked?'on':'off')}catch{}
  sync();
 };
 window.addEventListener('storage',e=>{if(e.key===key||e.key===cooldown||!e.key)sync()});
 window.addEventListener('pagehide',()=>job?.abort());
 document.addEventListener('home:touch',async e=>{
  if(!toggle.checked||job||Date.now()<nextAt||!['pat','cheek'].includes(e.detail))return;
  job=new AbortController();const {signal}=job;
  nextAt=Date.now()+60000;
  try{localStorage.setItem(cooldown,String(nextAt))}catch{}
  state.textContent='正在等主住户回复…';
  try{
   const r=await fetch('./touch',{method:'POST',headers:{'Content-Type':'application/json'},signal,
    body:JSON.stringify({kind:e.detail,sync:true})});
   if(!r.ok)throw Error();
   const data=await r.json();if(!signal.aborted)state.textContent=data.line?'主住户：'+data.line:'本次只回应动作。';
  }catch{if(!signal.aborted)state.textContent='主会话暂不可用，动作不受影响。'}
  finally{job=null}
 });
}

