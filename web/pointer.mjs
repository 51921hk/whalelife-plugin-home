/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
// Capture middle-button drags before picking a door, furniture or placement point.
export function middlePan(host,translate){
 let drag=null;
 host.addEventListener('pointerdown',e=>{
  if(e.button!==1||drag)return;
  drag={id:e.pointerId,x:e.clientX,y:e.clientY};host.setPointerCapture(e.pointerId);
  host.classList.add('panning');e.preventDefault();e.stopImmediatePropagation();
 },true);
 host.addEventListener('pointermove',e=>{
  if(drag?.id!==e.pointerId)return;
  translate(drag.x,drag.y,e.clientX,e.clientY);
  drag.x=e.clientX;drag.y=e.clientY;e.preventDefault();e.stopImmediatePropagation();
 },true);
 for(const event of ['pointerup','pointercancel','lostpointercapture'])host.addEventListener(event,e=>{
  if(drag?.id!==e.pointerId)return;
  drag=null;host.classList.remove('panning');e.stopImmediatePropagation();
 },true);
 host.addEventListener('auxclick',e=>{if(e.button===1)e.preventDefault()});
}
