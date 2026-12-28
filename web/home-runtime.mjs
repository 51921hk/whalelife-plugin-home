/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
// Shared by phone menus and panels. Short touch screens can be wider in landscape.
export const phoneLayout='(max-width:850px), (pointer:coarse) and (max-width:980px) and (max-height:550px)';

// LAN pages over HTTP may only expose getRandomValues. Use the same UUID v4 format.
export function clientId(source=globalThis.crypto){
 if(typeof source.randomUUID==='function')return source.randomUUID();
 const bytes=source.getRandomValues(new Uint8Array(16));
 bytes[6]=(bytes[6]&0x0f)|0x40;
 bytes[8]=(bytes[8]&0x3f)|0x80;
 const hex=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
 return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
}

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
