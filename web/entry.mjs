/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {beginRoom} from './display-model.mjs';
import {switchRuntime,progress,requestTransfer} from './home-runtime.mjs';
const $=id=>document.getElementById(id),page=document.documentElement;
const key='whalelife-home-instance-v1',token=()=>Array.from(crypto.getRandomValues(new Uint32Array(4)),n=>n.toString(36)).join('-');
const id=token(),bus=typeof BroadcastChannel==='function'?new BroadcastChannel(key):null;
const params=new URLSearchParams(location.hash.slice(1));
let handoff=params.get('handoff');
try{if(handoff)sessionStorage.setItem(key+'-handoff',handoff);else handoff=sessionStorage.getItem(key+'-handoff')}catch{}
let peer=null,peerKey='',owned=false,release=null,waiting=false,hidden=false,leaving=false,boot=null,screen='loading',timer;
function requestedPopup(){
 try{return !!handoff&&params.has('handoff')&&sessionStorage.getItem(key+'-transfer')===handoff}catch{return false}
}
let retired=false,remotePark=false,explicit=false;
// A copied URL is not a request to take the scene from another browser.
const reclaim=history.state?.homeTransfer===true||requestedPopup();
if(reclaim||params.has('handoff')){
 try{sessionStorage.removeItem(key+'-transfer')}catch{}
 params.delete('handoff');
 history.replaceState({...history.state,homeTransfer:false},'',location.pathname+location.search+(params.size?'#'+params:''));
}
let lastBeat=0,blockUntil=0,other='',takeover=false;
const read=()=>{try{return JSON.parse(localStorage.getItem(key))}catch{return null}};
function announce(type,to=''){
 const msg={id,type,to,at:Date.now()};
 bus?.postMessage(msg);
 if(!bus)try{localStorage.setItem(key+'-notice',JSON.stringify(msg))}catch{}
}
function beat(){
 if(!owned)return;
 // A storage event can be queued behind this timer. Never overwrite the
 // new tab's claim with the previous tab's heartbeat while it is in flight.
 if(!fallbackOwner()){park('peer');return}
 try{localStorage.setItem(key,JSON.stringify({id,at:Date.now()}))}catch{}
 announce('active');
}
const fallbackOwner=()=>!!navigator.locks||read()?.id===id;
function visible(){
 const run=owned&&!leaving&&!hidden&&!document.hidden;
 // Resuming a transferred room needs fresh GPU objects. Do not flash the
 // retired canvas or release the newly acquired lock ahead of navigation.
 if(run&&retired){
  leaving=true;owned=false;clearInterval(timer);
  if(explicit)history.replaceState({...history.state,homeTransfer:true},'');
  progress('恢复房间与原画质…',1);location.reload();return;
 }
 switchRuntime(run,fallbackOwner);
 if(!run||boot)return;
 if(page.dataset.welcome==='1'){
  boot=import('./model-panel.mjs').then(m=>retired?null:m.firstRun()).then(()=>{
   if(retired)return;
   page.dataset.welcome='0';boot=null;visible();
  }).catch(()=>{progress('首次设置未完成，请重试。',0);$('home-retry').hidden=false});
  return;
 }
 void import('./scene.mjs').catch(()=>{});
 beginRoom();
 boot=import('./app.mjs').catch(e=>{
  console.error('家 · 启动失败',e);progress('加载未完成，请重新尝试。',0);$('home-retry').hidden=false;
 });
}
function parked(){
 $('home-restore').textContent=remotePark?'接管此窗口':'在此窗口恢复';
 $('home-focus').hidden=remotePark;
 $('home-sleep-title').textContent=peer&&!peer.closed?'家已在独立窗口中运行':'家已在另一个窗口中运行';
 $('home-focus').textContent=peer&&!peer.closed?'聚焦新窗口':'聚焦运行窗口';
 page.dataset.homeState='sleeping';$('home-curtain').inert=false;
}
function park(next=''){
 if(!owned)return;
 screen=page.dataset.homeState;
 // Stop the current frame producer and sound before releasing the exclusive lock.
 owned=false;switchRuntime(false);
 for(const dialog of document.querySelectorAll('dialog:modal')){
  if(dialog.id==='tv-dialog')$('tv-close').click();else dialog.close();
 }
 // Closing the onboarding dialog leaves firstRun awaiting its start button.
 // On reacquisition reload the host's welcome flag: the other window may
 // already have completed onboarding. Ordinary tab hiding never calls park.
 if(page.dataset.welcome==='1'){retired=true;screen='loading'}
 // Only retire GL when a different window is actually taking ownership.
 if(next&&boot&&document.querySelector('#stage canvas')){
  retired=true;screen='loading';
  window.dispatchEvent(new Event('home:retire'));
 }
 parked();
 if(read()?.id===id)try{localStorage.removeItem(key)}catch{}
 release?.();release=null;
 blockUntil=Date.now()+(next?4200:0);
 if(!next)announce('left');
}
window.addEventListener('home:server-park',()=>{
 remotePark=true;takeover=false;explicit=false;
 park('server');
});
async function enter(force){
 if(leaving){release?.();return}
 // Avoid compiling a second scene in a passive tab. The authoritative check
 // still runs on enter in case both pages start at the same time.
 if(!force){
  try{
   const r=await fetch('./residents',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({op:'probe'}),cache:'no-store',signal:AbortSignal.timeout(2400)});
   if(r.ok&&(await r.json()).occupied){
    remotePark=true;parked();release?.();release=null;return;
   }
  }catch{/* A failed probe grants no ownership. The actual enter is still checked. */}
 }
 if(leaving){release?.();return}
 if(!fallbackOwner())return;
 explicit=force;
 if(force)requestTransfer();
 owned=true;takeover=false;other='';beat();
 page.dataset.homeState=screen;$('home-curtain').inert=screen==='ready';
 visible();
}
async function acquire(force=false){
 if(owned||waiting||leaving||remotePark&&!force)return;
 if(force)remotePark=false;
 if(force){takeover=true;announce('claim')}
 waiting=true;
 try{
  if(navigator.locks){
   // Non-blocking probes never steal a lock. Explicit takeovers wait for park().
   await navigator.locks.request(key,{ifAvailable:!force},async lock=>{
    if(!lock||leaving)return;
    const held=new Promise(resolve=>release=resolve);
    await enter(force);await held;
   });
  }else{
   const prior=read();
   if(!force&&prior&&Date.now()-prior.at<6000)return;
   // On HTTP, a simultaneous heartbeat may have won the write and then
   // removed its own lease on receiving our claim. Retry only an empty
   // lease, never steal a second explicit takeover from another tab.
   for(let round=0;round<(force?2:1)&&!leaving;round++){
    localStorage.setItem(key,JSON.stringify({id,at:Date.now()}));
    await new Promise(r=>setTimeout(r,90));
    if(fallbackOwner()){await enter(force);break}
    if(read())break;
   }
  }
 }catch(e){console.warn('家 · 窗口接管失败',e)}
 finally{waiting=false;takeover=false;if(!owned&&!leaving)parked()}
}
function receive(m){
 if(!m||m.id===id||leaving||m.to&&m.to!==id)return;
 if(m.type==='wake-'+handoff&&handoff&&!owned){void acquire(true);return}
 if(m.type==='closing'&&!owned)lastBeat=0;
 if(m.type==='active'){
  lastBeat=Date.now();other=m.id;
  if(owned&&!fallbackOwner())park(m.id);
  if(takeover&&!owned)announce('claim',m.id);
 }else if(m.type==='claim'&&owned){park(m.id)}
 else if(m.type==='focus'&&owned)window.focus();
 else if(m.type==='left'&&!owned&&(!other||other===m.id)){
  blockUntil=0;lastBeat=0;setTimeout(()=>void acquire(),55);
 }
}
if(bus)bus.onmessage=e=>receive(e.data);
window.addEventListener('storage',e=>{
 if(e.key===key+'-notice'&&e.newValue)try{receive(JSON.parse(e.newValue))}catch{}
 if(e.key===key&&owned&&!fallbackOwner())park('peer');
});
function poll(){
 if(remotePark)return;
 if(owned){beat();return}
 if(takeover){announce('claim');return}
 if(peer?.closed){peer=null;lastBeat=blockUntil=0}
 if(Date.now()>blockUntil&&Date.now()-lastBeat>3600)void acquire();
}
function start(force){
 leaving=false;clearInterval(timer);timer=setInterval(poll,1100);
 if(!owned){switchRuntime(false);void acquire(force)}else visible();
}
$('pop').onclick=e=>{
 e.preventDefault();if(!owned)return;
 if(peer&&!peer.closed){
  peer.focus();park('peer');announce('wake-'+peerKey);return;
 }
 const url=new URL(e.currentTarget.href),args=new URLSearchParams(url.hash.slice(1));
 peerKey=token();args.set('handoff',peerKey);url.hash=args.toString();
 try{sessionStorage.setItem(key+'-transfer',peerKey)}catch{}
 const child=window.open(url.href,'_blank','popup,width=1260,height=840,resizable=yes');
 try{sessionStorage.removeItem(key+'-transfer')}catch{}
 if(!child){$('message').textContent='浏览器未打开独立窗口，请允许弹窗后重试。';return}
 peer=child;child.opener=null;park('peer');
};

$('home-focus').onclick=()=>{
 if(peer&&!peer.closed)peer.focus();
 else if(other)announce('focus',other);
 else void acquire();
};
$('home-restore').onclick=()=>{if(!owned)void acquire(true)};
$('home-retry').onclick=()=>location.reload();
document.addEventListener('visibilitychange',visible);
if(window.parent!==window&&typeof IntersectionObserver==='function'){
 new IntersectionObserver(([v])=>{hidden=!v.isIntersecting;visible()}).observe(page);
}
window.addEventListener('beforeunload',()=>{if(owned)announce('closing')});
window.addEventListener('pagehide',()=>{leaving=true;clearInterval(timer);park()});
window.addEventListener('pageshow',e=>{if(e.persisted)start(false)});
start(reclaim);
