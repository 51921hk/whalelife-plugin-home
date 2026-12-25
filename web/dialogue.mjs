/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {awake} from './home-runtime.mjs';

export function locationCard(p){
 if(!p)return {room:'正在定位',action:'等待住户状态',point:'',goal:''};
 const valid=Number.isFinite(p.position?.x)&&Number.isFinite(p.position?.z);
 const point=valid?'X '+p.position.x.toFixed(3)+'   Z '+p.position.z.toFixed(3)+' m':'';
 const place=valid&&p.place&&p.place!==p.room&&p.place!=='途中'?p.place:'';
 const goal=valid&&p.destination?'→ '+p.destination:'';
 const content=p.content?' · '+p.content:'';
 const action=[place,p.action].filter(Boolean).join(' · ')+content;
 return {room:p.room||'屋外',goal,action,point};
}
const put=(el,v)=>{if(el.textContent!==v)el.textContent=v};
const node=(type,value,cls)=>{
 const el=document.createElement(type);
 if(cls)el.className=cls;
 el.textContent=value;
 return el;
};
export function installDialogue(player=()=>null){
 const $=id=>document.getElementById(id),panel=$('home-chat'),toggle=$('dialogue-open');
 const input=$('talk-input'),feed=$('talk-feed'),send=$('talk-send'),stop=$('talk-stop');
 const tabs=['primary','companion'],names=() =>[$('primary-name').textContent||'大肥鱼',$('guest-name').textContent||'同住者'];
 const quote=$('talk-quote'),greetings=new Map();
 let focusReply=false,spokenId='',minimized=false;
 function showGreeting(){
  const hello=greetings.get(resident);
  quote.hidden=!hello;
  put(quote,hello?who()+'刚说　'+hello:'');
 }
 const who=()=>names()[tabs.indexOf(resident)];
 const canShow=()=>(!panel.hidden||minimized)&&awake()&&!document.hidden;
 let resident='primary',key='',seq=0,timer,stale,live=false,pending=null,busy=false,receiving=null;
 let last=null,poseAt=0,request,revision,openedAt=0,changes=false,syncing=false,sequence=0;
 const seen=new Set();
 const drafts=new Map(),cleared=new Map();
 const pulse=on=>document.dispatchEvent(new CustomEvent('home:dialogue',{detail:on}));
 function status(line,retry=false){
  put($('talk-state'),line);$('talk-retry').hidden=!retry;
 }
 const link=()=>status((resident==='primary'?'主住户会话':'同住者独立会话')+(live?' · 已同步现场状态':' · 可用 home_now 查询'));
 function card(){
  const data=last?.[tabs.indexOf(resident)],timeout=performance.now()-poseAt>4100;
  const v=locationCard(timeout?null:data);
  for(const [t,s] of tabs.entries())put($('talk-'+s),names()[t]);
  put($('talk-room'),v.room);put($('talk-goal'),v.goal);put($('talk-action'),v.action);
  $('talk-action').title=v.action;$('talk-goal').title=v.goal;
  put($('talk-position'),v.point);
  const badge=$('talk-live');
  badge.classList.toggle('synced',!!data&&!timeout);
  put(badge,timeout&&last?'同步暂停':data?'实时':'同步中');
 }
 document.addEventListener('home:live',e=>{
  if(!canShow())return;
  last=e.detail.states;poseAt=performance.now();card();clearTimeout(stale);
  if(revision!==undefined&&e.detail.revision!==revision)changes=true;
  revision=e.detail.revision;
  if(changes&&resident==='primary'&&key&&!busy&&!pending&&!syncing)void recent();
  stale=setTimeout(card,4200);
 });
 function controls(){
  input.disabled=!key;
  send.disabled=!key||busy||!input.value.trim();
  send.hidden=!!pending;stop.hidden=!pending;stop.disabled=busy;
 }
 const stamp=at=>at?new Date(at).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}):'';
 function bubble(role,text,at){
  $('talk-empty')?.remove();
  const row=node('div','','talk-row '+role);
  row.append(node('small',(role==='user'?'你':who())+'  '+stamp(at)));
  const body=node('p',text);
  row.append(body);feed.append(row);
  while(feed.children.length>60)feed.firstElementChild.remove();
  feed.scrollTop=feed.scrollHeight;
  return body;
 }
 function empty(){
  const p=node('div','','talk-intro');p.id='talk-empty';
  p.append(node('strong','和'+who()+'聊聊'),node('p','在这里发消息，回复会同步到对应的 WhaleLife 会话。'));
  const quick=node('button','你走到哪儿了？');
  quick.type='button';quick.onclick=()=>{input.value=quick.textContent;resize();input.focus()};
  p.append(quick);feed.replaceChildren(p);
 }
 function resize(){
  input.style.height='auto';input.style.height=Math.min(104,input.scrollHeight)+'px';controls();
 }
 async function rpc(op,extra={}){
  const rev=seq;
  const res=await fetch('./dialogue',{method:'POST',cache:'no-store',
   headers:{'content-type':'application/json'},body:JSON.stringify({op,resident,key,...extra}),
   signal:AbortSignal.any([request.signal,AbortSignal.timeout(11000)])});
  const d=await res.json();
  if(rev!==seq||!canShow())return;
  if(d.changed){key='';pending=null;feed.replaceChildren();status('会话已切换，请重新连接后确认消息',true);return}
  if(d.error||!res.ok){status(d.error||'连接失败',true);return}
  return d;
 }
 async function recent(){
  syncing=true;changes=false;
  const rev=seq;
  try{
   const d=await rpc('recent');
   if(rev!==seq||!canShow()||!d||!key)return;
   for(const r of d.rows){
    if(!r.web||seen.has(r.id)||r.at<Math.max(openedAt,cleared.get(key)||0))continue;
    seen.add(r.id);bubble(r.role,r.text,r.at);
   }
   if(seen.size>100)seen.delete(seen.values().next().value);
  }catch{/* Wait for the next web event; never replay a question. */}
  finally{if(rev===seq){syncing=false;controls()}}
 }
 function problem(){
  if(receiving&&pending)receiving.textContent='回复中断，请重新连接确认结果';
  key='';pending=null;busy=false;controls();status('连接中断，请重新连接查看结果',true);
 }
 function display(turn){
  if(!turn||turn.state==='changed'){problem();return}
  if(pending!==turn.id){
   bubble('user',turn.text,turn.at);
   receiving=bubble('assistant','…',Date.now());
  }
  const bottom=feed.scrollHeight-feed.clientHeight-feed.scrollTop<50;
  pending=turn.state==='pending'?turn.id:null;
  if(turn.state==='stopped'||turn.state==='failed'){
   receiving.parentElement.remove();
   status(turn.state==='stopped'?'已停止回复':'未收到正文，请检查模型连接',turn.state==='failed');
  }else{
   put(receiving,turn.answer||'…');
   if(bottom)feed.scrollTop=feed.scrollHeight;
   if(pending){
    status(turn.answer?'正在回复…':'等待'+who()+'回复…');
    timer=setTimeout(()=>void transact('poll'),240);
   }else{
    link();
    if(turn.id===spokenId&&turn.state==='done'&&turn.answer&&player())document.dispatchEvent(new CustomEvent('home:spoken',{detail:{resident,text:turn.answer}}));
   }
  }
  if(!pending)spokenId='';
  controls();
 }
 async function transact(op){
  clearTimeout(timer);
  const rev=seq,text=input.value.trim();
  if(op==='send'&&(!text||!key||busy||pending))return;
  const generation=++sequence;
  if(op!=='poll'){busy=true;controls()}
  const extra=op==='send'?{text,id:crypto.randomUUID()}:op==='stop'?{id:pending}:{};
  if(op==='send'){
   const scene=player();
   spokenId=scene?extra.id:'';
   if(scene)extra.scene={...scene,greeting:greetings.get(resident)||''};
   pulse(true);status('发送中…');
  }
  try{
   const data=await rpc(op,extra);
   if(rev!==seq||generation!==sequence||!canShow())return;
   if(!data){
    if(receiving&&pending)receiving.textContent='回复中断，请重新连接确认结果';
    pending=null;key='';return;
   }
   if(op==='open'){
    key=data.key;live=data.live;link();openedAt=data.openedAt||Date.now();
    for(const r of data.rows||[])seen.add(r.id);
    const rows=(data.rows||[]).filter(r=>r.at> (cleared.get(key)||0));
    if(rows.length)for(const r of rows)bubble(r.role,r.text,r.at);else empty();
    if(data.turn?.state==='pending')display(data.turn);
   }else{
    if(op==='send'){
     if(text===input.value.trim()){input.value='';resize()}
     greetings.delete(resident);showGreeting();
    }
    display(data.turn);
   }
  }catch{if(rev===seq&&generation===sequence)problem()}
  finally{if(rev===seq&&generation===sequence){
   busy=false;controls();
   if(minimized&&!pending)hide();
   if(op==='open'&&focusReply&&key){focusReply=false;input.focus({preventScroll:true})}
  }}
 }
 function pause(){
  seq++;clearTimeout(timer);clearTimeout(stale);request?.abort();pulse(false);
  revision=undefined;changes=syncing=false;seen.clear();
  drafts.set(resident,input.value);key='';pending=null;busy=false;receiving=null;
  feed.replaceChildren();controls();
 }
 function connect(role){
  pause();resident=role;request=new AbortController();
  for(const s of tabs)$('talk-'+s).setAttribute('aria-pressed',String(s===role));
  input.value=drafts.get(role)||'';input.placeholder='给'+who()+'发消息…';resize();
  showGreeting();card();pulse(true);status('正在连接会话…');void transact('open');
 }
 function hide(){
  minimized=false;spokenId='';focusReply=false;greetings.clear();showGreeting();pause();panel.hidden=true;toggle.setAttribute('aria-expanded','false');
 }
 // Minimize only a player-initiated in-flight turn in first person. Keep
 // polling its existing ID, never enqueue a second question on reopen.
 function minimize(){
  if(!spokenId||!player()||!pending&&!busy)return hide();
  minimized=true;panel.hidden=true;toggle.setAttribute('aria-expanded','false');
 }
 document.addEventListener('home:reply',e=>{
  const {resident:role,greeting}=e.detail;
  if(!tabs.includes(role)||!player()||!awake())return;
  if(minimized)toggle.click();
  if(!panel.hidden&&resident===role&&key){
   if(greeting){greetings.set(role,greeting);showGreeting()}
   input.focus({preventScroll:true});return;
  }
  if(greeting)greetings.set(role,greeting);
  focusReply=true;panel.hidden=false;toggle.setAttribute('aria-expanded','true');
  last=null;connect(role);clamp();
 });
 document.addEventListener('home:walk-end',()=>{spokenId='';greetings.clear();showGreeting();if(minimized)hide()});
 toggle.onclick=()=>{
  if(!panel.hidden)return minimize();
  panel.hidden=false;toggle.setAttribute('aria-expanded','true');
  if(minimized){minimized=false;clamp();return}
  last=null;connect(resident);clamp();
 };
 $('talk-hide').onclick=()=>{minimize();toggle.focus({preventScroll:true})};
 $('talk-retry').onclick=()=>connect(resident);
 for(const s of tabs)$('talk-'+s).onclick=()=>{if(s!==resident)connect(s)};
 $('talk-clear').onclick=()=>{
  if(pending||busy){status('请等本轮结束再清屏');return}
  if(key){
   cleared.set(key,Date.now());
   if(cleared.size>10)cleared.delete(cleared.keys().next().value);
   empty();status('已清屏，主会话记录保留')}
 };
 $('talk-form').onsubmit=e=>{e.preventDefault();void transact('send')};
 input.oninput=resize;
 stop.onclick=()=>{if(pending&&!busy)void transact('stop')};
 panel.addEventListener('keydown',e=>{
  e.stopPropagation();
  if(e.isComposing||e.keyCode===229)return;
  if(e.key==='Escape')$('talk-hide').click();
  if(e.target===input&&e.key==='Enter'&&!e.shiftKey){e.preventDefault();void transact('send')}
 });
 panel.addEventListener('keyup',e=>e.stopPropagation());
 window.addEventListener('home:suspend',hide);
 window.addEventListener('pagehide',hide);
 document.addEventListener('visibilitychange',()=>{
  if(minimized&&document.hidden)return hide();
  if(panel.hidden)return;
  if(document.hidden)pause();else if(awake())connect(resident);
 });
 // Drag only by the title. Never turn a text selection into a camera gesture.
 const handle=$('talk-handle');
 let drag;
 function clamp(x=panel.offsetLeft,y=panel.offsetTop){
  if(panel.hidden||(!drag&&!panel.style.left))return;
  panel.style.left=Math.max(6,Math.min(x,panel.offsetParent.clientWidth-panel.offsetWidth-6))+'px';
  panel.style.top=Math.max(6,Math.min(y,panel.offsetParent.clientHeight-panel.offsetHeight-6))+'px';
  panel.style.bottom=panel.style.right='auto';
 }
 handle.onpointerdown=e=>{
  if(e.target.closest('button')||e.button!==0)return;
  drag={x:e.clientX-panel.offsetLeft,y:e.clientY-panel.offsetTop};
  handle.setPointerCapture(e.pointerId);
 };
 handle.onpointermove=e=>{if(drag)clamp(e.clientX-drag.x,e.clientY-drag.y)};
 handle.onlostpointercapture=()=>{drag=null};
 handle.ondblclick=()=>{for(const k of ['top','left','right','bottom'])panel.style[k]=''};
 if(typeof ResizeObserver==='function')new ResizeObserver(()=>clamp()).observe(panel.parentElement);
}

