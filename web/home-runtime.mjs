/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
// The scene, the phone and the Life driver all share the same visibility gate.
let running=true,checkOwner=()=>true;
// Only the user-initiated window transfer may displace another browser profile.
let requested=false;
export function requestTransfer(){requested=true}
export function consumeTransfer(){const next=requested;requested=false;return next}
export const awake=()=>running&&checkOwner();
export function switchRuntime(next,guard){
 if(guard)checkOwner=guard;
 if(next===running)return;
 running=next;
 window.dispatchEvent(new Event(next?'home:resume':'home:suspend'));
}
export function everyActive(run,ms){
 let timer;
 const start=()=>{clearInterval(timer);if(awake())timer=setInterval(run,ms)};
 window.addEventListener('home:resume',start);
 window.addEventListener('home:suspend',()=>clearInterval(timer));start();
}
export async function checkpoint(){
 while(!awake())await new Promise(resolve=>window.addEventListener('home:resume',resolve,{once:true}));
}
export async function slice(){
 if(globalThis.scheduler?.yield)await scheduler.yield();
 else await new Promise(resolve=>setTimeout(resolve,0));
 if(!awake())await checkpoint();
}
export function progress(text,amount){
 const caption=document.getElementById('home-progress');
 if(caption&&document.documentElement.dataset.homeState!=='ready'){caption.textContent=text;document.getElementById('home-meter').value=amount}
}
export function reveal(){
 const page=document.documentElement;
 if(page.dataset.homeState!=='loading'||!awake())return;
 page.dataset.homeState='ready';
 performance.mark('home-revealed');
 document.getElementById('home-curtain').inert=true;
 window.dispatchEvent(new Event('home:ready'));
}
