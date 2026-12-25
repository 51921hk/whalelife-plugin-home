/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import * as T from './vendor/three.mjs';
import {walkMotion,roomName} from './first-walk.mjs';
import {awake} from './home-runtime.mjs';
import {width,depth,ceiling} from './house.mjs';

const key='whalelife-home-player-v1', $=id=>document.getElementById(id);
const clamp=T.MathUtils.clamp;
const keyNames=new Set(['KeyW','KeyS','KeyA','KeyD','KeyQ','KeyE','ShiftLeft','ShiftRight','ArrowUp','ArrowDown','ArrowLeft','ArrowRight']);
export function walkPreferences(data){
 return {height:Number.isFinite(data?.height)?clamp(data.height,1,1.86):1.56,
  bob:data?.bob!==false,model:typeof data?.model==='string'&&/^(default|[a-f0-9]{64})$/.test(data.model)?data.model:''};
}
export function movementKey(e){
 if(e.ctrlKey||e.metaKey||e.altKey||e.isComposing||e.defaultPrevented||!keyNames.has(e.code))return false;
 return !e.target?.closest?.('input,textarea,select,[contenteditable],dialog,#home-chat,#home-atmosphere,#furniture-panel');
}
export function firstPerson(stage,scene,render,interior,house,surface,feedback){
 let data;
 try{data=JSON.parse(localStorage.getItem(key))}catch{}
 const prefs=walkPreferences(data);
 function save(){try{localStorage.setItem(key,JSON.stringify(prefs))}catch{}}
 const camera=new T.PerspectiveCamera(69,1,.038,64);
 const stand=$('first-rise');
 const motion=walkMotion(seat=>house.setPlayerSeat(seat),feedback),held=new Set(),stick=$('first-stick'),menu=$('first-options');
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 let active=false,last=0,p=null,drag=null,joyX=0,joyY=0,layout,body=null,pending=null,roof,profile;
 const dropdown=$('first-model'),status=$('first-state'),height=$('first-height'),bobbing=$('first-bob');
 const view=stage.closest('.viewer'),caption=$('caption'),location=$('location');
 const defaults=[caption.textContent,location.textContent,stage.getAttribute('aria-label')];
 function refreshModels(next){
  if(!next||profile&&next.revision<profile.revision)return;
  profile=next;
  const options=(next.models||[]).filter(m=>m.enabled!==false&&!m.missing);
  dropdown.replaceChildren(new Option('无模型 · 自由行走',''),new Option('大肥鱼 · 内置','default'),...options.map(m=>new Option(m.name,m.id)));
  dropdown.value=prefs.model;
  if(dropdown.selectedIndex<0)choose('','原模型已不可用，已切回无模型。');
 }
 function remove(){
  pending?.abort();pending=null;body?.dispose();body=null;delete stage.dataset.playerModel;
 }
 async function choose(id,notice=''){
  remove();prefs.model=dropdown.value=id;save();
  status.textContent=notice;render();
  if(!active||!id)return;
  const controller=pending=new AbortController(),{signal}=controller;
  status.textContent='正在准备身体与脚步…';
  try{
   const {playerBody}=await import('./first-body.mjs');
   signal.throwIfAborted();
   const next=await playerBody(id,signal);
   if(!active||signal.aborted){next.dispose();return}
   body=next;interior.attach(next.actor);next.actor.traverse(o=>o.layers.mask=5);scene.add(next.actor);
   stage.dataset.playerModel=id==='default'?'default':'custom';
   status.textContent='已应用，向下看可以看到自己的身体。';render();
  }catch(e){
   if(!signal.aborted){
    remove();prefs.model=dropdown.value='';save();
    status.textContent=(e.message||'无法载入模型')+' 已切回无模型。';$('first-options').open=true;render();
   }
  }finally{if(pending===controller)pending=null}
 }
 $('first-add').onclick=async()=>{
  release();
  try{
   const {addPlayerModel}=await import('./model-panel.mjs');
   if(!active)return;
   addPlayerModel(profile,(next,id)=>{
    refreshModels(next);void house.sync();
    if(active&&id)void choose(id);
   });
  }catch{status.textContent='暂时不能打开模型库，请重试。'}
 };
 dropdown.onchange=()=>void choose(dropdown.value);
 document.addEventListener('home:household-updated',e=>{if(active)refreshModels(e.detail)});
 height.value=Math.round(prefs.height*100);
 function setHeight(){
  prefs.height=Number(height.value)/100;$('first-height-text').textContent=height.value+' cm';
 }
 setHeight();
 height.oninput=()=>{setHeight();save();render()};
 function bobSetting(){bobbing.checked=prefs.bob&&!reduced.matches;bobbing.disabled=reduced.matches;$('first-reduce').hidden=!reduced.matches;render()}
 bobbing.checked=prefs.bob&&!reduced.matches;bobbing.disabled=reduced.matches;$('first-reduce').hidden=!reduced.matches;
 bobbing.onchange=()=>{prefs.bob=bobbing.checked;save();render()};
 reduced.addEventListener('change',bobSetting);
 menu.addEventListener('toggle',()=>{if(menu.open){release();$('home-atmosphere').open=false}});
 document.addEventListener('pointerdown',e=>{if(active&&!menu.contains(e.target)&&!e.target.closest('dialog'))menu.open=false});
 function resetStick(){
  joyX=joyY=0;drag=null;stick.firstElementChild.style.transform='';
 }
 function release(){held.clear();resetStick();motion.stop();last=0;if(active)render()}
 function blocked(){return !awake()||document.hidden||!!document.querySelector('dialog:modal')||menu.open||$('home-atmosphere').open||view.classList.contains('drawer-open')}
 window.addEventListener('blur',release);
 function updateSeat(){
  const state=p?.stage||'';
  if(state===(stage.dataset.playerSeatPhase||''))return;
  const previous=stage.dataset.playerSeatPhase;
  if(!state&&previous==='approach'&&$('command-feedback').textContent.startsWith('正在走向座位'))feedback('已取消入座。');
  if(!state&&previous&&$('command-feedback').textContent.startsWith('已坐下'))feedback('');
  stand.hidden=!state;
  if(state==='seated')feedback('已坐下。点「起身」或按移动键离开座位。');
  if(state){
   stage.dataset.playerSeat=p.seat;stage.dataset.playerSeatPhase=state;
   stand.textContent=state==='approach'?'取消入座':state==='rising'?'起身中…':'起身';
   stand.disabled=state==='rising';
  }else{
   delete stage.dataset.playerSeat;delete stage.dataset.playerSeatPhase;
  }
 }
 function sit(id){
  if(!active)return '请先进入第一视角。';
  release();
  const reason=motion.sit(id,house.seatClaims(),surface);
  if(!reason){menu.open=false;render()}
  return reason;
 }
 stand.onclick=()=>{motion.rise();release();stage.closest('.viewport').focus({preventScroll:true})};
 window.addEventListener('home:suspend',()=>{
  release();motion.leave();
  if(active){p=motion.step(0,{},[]);updateSeat()}
 });
 window.addEventListener('home:retire',remove,{once:true});
 document.addEventListener('visibilitychange',release);
 document.addEventListener('focusin',e=>{if(active&&e.target.closest('input,select,textarea,[contenteditable],dialog,#home-chat'))release()});
 window.addEventListener('keyup',e=>held.delete(e.code),true);
 document.addEventListener('keydown',e=>{
  if(!active||e.defaultPrevented||e.isComposing||document.querySelector('dialog:modal'))return;
  if(e.key==='Escape'&&menu.open){menu.open=false;return}
  if(blocked()||e.target.closest?.('textarea,input,select,[contenteditable],#home-chat'))return;
  if(e.key==='Escape'){$('view3d').click();return}
  if(!movementKey(e)||e.repeat&&!held.has(e.code))return;
  if(!e.code.startsWith('Shift'))e.preventDefault();
  held.add(e.code);render();
 });
 function joystick(e){
  if(e.pointerId!==drag)return;
  const box=stick.getBoundingClientRect(),x=e.clientX-box.left-box.width/2,y=e.clientY-box.top-box.height/2;
  const radius=box.width*.32,k=Math.max(radius,Math.hypot(x,y));
  joyX=x/k;joyY=y/k;
  stick.firstElementChild.style.transform='translate('+joyX*radius+'px,'+joyY*radius+'px)';
  render();
 }
 stick.onpointerdown=e=>{
  if(!active||drag!=null||e.button!==0)return;
  e.preventDefault();drag=e.pointerId;stick.setPointerCapture(drag);joystick(e);
 };
 stick.onpointermove=joystick;
 for(const k of ['pointerup','pointercancel','lostpointercapture'])stick.addEventListener(k,e=>{if(e.pointerId===drag)resetStick()});
 function enter(doc,people,reset=false){
  if(!motion.enter(doc,people,reset))return false;
  if(!roof){
   roof=new T.Mesh(new T.PlaneGeometry(width+.30,depth+.30),new T.MeshStandardMaterial({color:0xfff4e3,roughness:1}));
   roof.rotation.x=Math.PI/2;roof.position.set(width/2,ceiling-.014,depth/2);
   roof.name='室内顶面';interior.attach(roof);scene.add(roof);
  }
  layout=doc;active=true;roof.visible=true;view.classList.add('walking-in');
  release();p=motion.step(0,{},people);stage.setAttribute('aria-label','第一视角，WASD 移动，拖动环顾，Esc 退出');
  refreshModels(house.state().cfg);
  if(prefs.model&&!body&&!pending)void choose(prefs.model);
  menu.open=false;return true;
 }
 function leave(){
  if(!active)return;
  document.dispatchEvent(new Event('home:walk-end'));
  active=false;p=null;motion.leave();updateSeat();menu.open=false;roof.visible=false;view.classList.remove('walking-in');
  release();remove();status.textContent='';
  caption.textContent=defaults[0];location.textContent=defaults[1];stage.setAttribute('aria-label',defaults[2]);
  delete stage.dataset.playerX;delete stage.dataset.playerZ;
  render();
 }
 const down=(a,b)=>+(held.has(a)||held.has(b));
 function update(time,ratio,people){
  const dt=last?Math.min(.055,(time-last)/1000):0;
  last=time;
  if((held.size||drag!=null)&&blocked())release();
  const keys={forward:down('KeyW','ArrowUp')-down('KeyS','ArrowDown')-joyY,right:down('KeyD','ArrowRight')-down('KeyA','ArrowLeft')+joyX,
   turn:+held.has('KeyQ')-held.has('KeyE'),fast:down('ShiftLeft','ShiftRight')};
  p=motion.step(dt,keys,people,bobbing.checked);updateSeat();
  if(camera.aspect!==ratio){
   camera.aspect=ratio;camera.fov=ratio<1?79:69;camera.updateProjectionMatrix();
  }
  const s=Math.sin(p.yaw),c=Math.cos(p.yaw),lean=.088+.085*T.MathUtils.smoothstep(-p.pitch,.32,1.39);
  const standing=p.floor+prefs.height;
  const y=p.seatMix?T.MathUtils.lerp(standing,p.seatY+prefs.height*.51,p.seatMix):standing;
  camera.position.set(p.x-lean*s+p.sway*c,y+p.bounce,p.z-lean*c-p.sway*s);
  camera.rotation.set(p.pitch,p.yaw,p.roll,'YXZ');camera.updateMatrixWorld();
  // The player's body is outside the resident simulation and has no save slot.
  if(body){
   body.actor.visible=p.pitch<-.16;
   if(body.actor.visible)body.move(p,prefs.height,time,dt,motion.floorAt,camera.fov,lean);
  }
  const x=p.x.toFixed(2),z=p.z.toFixed(2);
  if(stage.dataset.playerX!==x||stage.dataset.playerZ!==z){
   stage.dataset.playerX=x;stage.dataset.playerZ=z;
   location.textContent=roomName(p);caption.textContent='我的位置　X '+x+'　Z '+z+' m';
  }
  return p;
 }
 return {enter,leave,sit,update,camera,get active(){return active},get player(){return p},
  get revision(){return layout?.revision},
  turn(dx,dy){motion.look(dx,dy);render()}
 };
}
