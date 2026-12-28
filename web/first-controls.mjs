/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
// No keyboard lock: a browser must always be able to release its own cursor.
export const escapeDuration=900;
export function escapeHold(exit,indicator,timer=globalThis){
 let id=null;
 function cancel(){
  if(id===null)return;
  timer.clearTimeout(id);id=null;indicator(false);
 }
 function start(){
  if(id!==null)return;
  indicator(true);
  id=timer.setTimeout(()=>{cancel();exit()},escapeDuration);
 }
 return {start,cancel};
}
const sensitivityX=.0026,sensitivityY=.0023,minPitch=-1.445,maxPitch=1.30;
export function lookDelta(x,y,dt,instant=false){
 // Per relative mouse pixel, independent of the canvas resolution.
 const f=instant?1:1-Math.exp(-Math.max(.003,dt)*48);
 return {yaw:-x*sensitivityX*f,pitch:-y*sensitivityY*f,x:x*(1-f),y:y*(1-f)};
}

// Pointer-lock motion is in relative pixels. A single large opposite
// sample near a stop can look like a fast deliberate turn. Confirm it
// from the following motion. Small corrections are always immediate.
export const clampPitch=p=>Math.max(minPitch,Math.min(maxPitch,p));
export function lockedLook(){
 let dx=0,dy=0,lastY=0,lastAt=-Infinity,suspect=null;
 function reset(){dx=dy=lastY=0;lastAt=-Infinity;suspect=null}
 function push(x,y,at,pitch){
  if(!Number.isFinite(x+y)||Math.abs(x)>650||Math.abs(y)>650)return false;
  if(!x&&!y)return false;
  if(y){
   const old=suspect;suspect=null;
   // Include motion already queued for the next animation frame.
   const next=pitch-dy*sensitivityY;
   const atStop=y>0?next>=maxPitch-.07:next<=minPitch+.07;
   if(old&&at>=old.at&&at-old.at<=42&&old.y*y>0){
    // A fast flick often tails off over several smaller events. Apply
    // that tail immediately and restore the first sample just once.
    old.tail+=Math.abs(y);
    if(old.tail>=Math.abs(old.y)*.25){x+=old.x;y+=old.y}
    else suspect=old;
   }else if(atStop&&at-lastAt<=100&&lastY*y<0&&
     Math.abs(y)>=Math.max(56,Math.min(144,Math.abs(lastY)*3.5))){
    suspect={x,y,at,tail:0};return false;
   }
   lastAt=at;lastY=y;
   // Clip the queued target per event, not once after summing the
   // frame. A tiny reversal after hitting the stop is meaningful.
   dy=(pitch-clampPitch(next-y*sensitivityY))/sensitivityY;
  }
  dx+=x;
  return true;
 }
 function take(dt,instant,pitch){
  if(!dx&&!dy)return null;
  const v=lookDelta(dx,dy,dt,instant);
  // Apply the final sub-pixel remainder without another render.
  if(Math.abs(v.x)<=.025){v.yaw-=v.x*sensitivityX;v.x=0}
  if(Math.abs(v.y)<=.025){v.pitch-=v.y*sensitivityY;v.y=0}
  const applied=clampPitch(pitch+v.pitch);
  dx=v.x;dy=applied===pitch+v.pitch?v.y:0;
  v.pitch=applied-pitch;
  return v;
 }
 return {push,take,reset};
}

export function firstControls(stage,active,stop,render,feedback,dismiss,pitch){
 const $=id=>document.getElementById(id),viewer=stage.closest('.viewer'),viewport=stage.closest('.viewport');
 const hint=$('first-escape'),photo=$('first-photo'),menu=$('first-options'),weather=$('home-atmosphere');
 const bar=viewer.querySelector('.toolbar'),chat=$('home-chat'),quick=$('quick-turn'),drawer=$('furniture-panel');
 const locked=()=>document.pointerLockElement===stage;
 const photoOn=()=>document.body.classList.contains('first-photo');
 const modal=()=>document.querySelector('dialog:modal');
 const edit='input,textarea,select,[contenteditable]';
 const pickers=[$('view-switch'),$('home-more')];
 const blocked=()=>document.hidden||!!modal()||menu.open||weather.open||pickers.some(button=>button.getAttribute('aria-expanded')==='true')||!drawer.hidden;
 const overlay=()=>blocked()||!chat.hidden||!quick.hidden;
 const mouse=lockedLook();
 let pending=false,denied=false;
 const hold=escapeHold(()=>{if(active()&&!document.hidden&&!modal())$('view3d').click()},on=>hint.classList.toggle('holding',on));
 hint.style.setProperty('--escape-duration',escapeDuration+'ms');
 function photoMode(on){
  document.body.classList.toggle('first-photo',on);
  photo.setAttribute('aria-pressed',String(on));render();
  if(on){dismiss();viewport.focus({preventScroll:true})}
  else requestAnimationFrame(positionHint);
 }
 function togglePhoto(){
  if(!active()||modal())return;
  if(!chat.hidden)$('talk-hide').click();
  if(!drawer.hidden)$('furniture-close').click();
  menu.open=weather.open=false;
  photoMode(!photoOn());
 }
 photo.addEventListener('click',togglePhoto);
 function unlock(){
  mouse.reset();
  if(locked())document.exitPointerLock?.();
 }
 function interrupt(){
  hold.cancel();unlock();stop();
 }
 function panel(){
  if(!active())return;
  if(overlay()){photoMode(false);interrupt()}
 }
 // Attribute observers are restricted to actual overlays. Walking updates
 // #stage data attributes 90 times per second and must not incur callbacks.
 const panels=new MutationObserver(panel);
 for(const el of [chat,quick,drawer])panels.observe(el,{attributeFilter:['hidden']});
 for(const el of [menu,weather])panels.observe(el,{attributeFilter:['open']});
 for(const button of pickers)panels.observe(button,{attributeFilter:['aria-expanded']});
 function positionHint(){
  if(!active()||photoOn())return;
  const bottom=Math.max(document.querySelector('.head .brand').getBoundingClientRect().bottom,bar.getBoundingClientRect().bottom);
  hint.style.top=Math.round(bottom+10-viewport.getBoundingClientRect().top)+'px';
 }
 const size=new ResizeObserver(positionHint);
 size.observe(viewport);size.observe(bar);size.observe(document.querySelector('.head .brand'));
 document.addEventListener('focusin',e=>{
  if(!active())return;
  if(e.target.closest('dialog:modal,#home-chat,#quick-turn,#watch-chat,'+edit)){
   photoMode(false);interrupt();
  }
 });
 document.addEventListener('toggle',e=>{if(e.target.matches?.('dialog:modal'))panel()},true);
 // Invoked only by a real primary click, never on load or after a panel.
 function lock(e){
  if(!active()||locked()||pending||overlay()||e.pointerType!=='mouse'||e.button!==0)return;
  const frame=window.frameElement;
  if(!stage.requestPointerLock||frame?.hasAttribute('sandbox')&&!frame.sandbox.contains('allow-pointer-lock')){
   fallback();return;
  }
  pending=true;
  try{stage.requestPointerLock()?.catch(fallback)}catch{fallback()}
 }
 function fallback(){
  if(!active()||locked())return;
  pending=false;
  if(!denied&&!photoOn()&&!overlay())feedback('浏览器未开放鼠标锁定，可按住画面拖动环顾。');
  denied=true;
 }
 document.addEventListener('pointerlockerror',()=>{if(pending)fallback()});
 document.addEventListener('pointerlockchange',()=>{
  pending=false;mouse.reset();
  if(locked()&&(!active()||overlay())){unlock();return}
  viewer.classList.toggle('pointer-look',locked());
  if(locked()){denied=false;viewport.focus({preventScroll:true})}
 });
 document.addEventListener('mousemove',e=>{
  if(!locked()||!active())return;
  if(mouse.push(e.movementX,e.movementY,e.timeStamp,pitch()))render();
 });
 function delta(dt,instant){return mouse.take(dt,instant,pitch())}
 function cursor(e){
  if(!locked())return e;
  const r=stage.getBoundingClientRect();
  return {clientX:r.left+r.width/2,clientY:r.top+r.height/2};
 }
 // Let the topmost dialog handle Escape natively. A short press never
 // changes the camera. Only a real keydown can arm the hold timer.
 window.addEventListener('keydown',e=>{
  if(!active()||e.defaultPrevented||e.isComposing||document.hidden||modal())return;
  if(e.key==='Escape'){
   if(e.repeat)return;
   if(!chat.hidden){e.stopPropagation();$('talk-hide').click();return}
   if(menu.open||weather.open){menu.open=weather.open=false;viewport.focus({preventScroll:true});return}
   if(!drawer.hidden){$('furniture-close').click();return}
   if(!quick.hidden){dismiss();return}
   if(e.target.closest?.(edit)){e.target.blur();return}
   if(photoOn())photoMode(false);
   unlock();hold.start();return;
  }
  if(e.code==='KeyP'&&!e.repeat&&!e.altKey&&!e.metaKey&&!e.ctrlKey&&!e.target.closest?.(edit)){
   e.preventDefault();togglePhoto();
  }
 },true);
 window.addEventListener('keyup',e=>{if(e.key==='Escape')hold.cancel()},true);
 function reset(){
  interrupt();photoMode(false);pending=false;viewer.classList.remove('pointer-look');
 }
 for(const event of ['blur','pagehide','home:suspend'])window.addEventListener(event,()=>{if(active())interrupt()});
 document.addEventListener('visibilitychange',()=>{if(active())interrupt()});
 window.addEventListener('home:retire',()=>{reset();size.disconnect();panels.disconnect()},{once:true});
 return {cursor,locked,lock,unlock,delta,reset,photoOn,blocked,positionHint,restoreHud:()=>photoMode(false)};
}
