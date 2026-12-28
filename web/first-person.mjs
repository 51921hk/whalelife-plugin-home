/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import * as T from './vendor/three.mjs';
import {avatarUrl,modelLevel} from './model-rules.mjs';
import {playerTable} from './player-seat.mjs';
import {seatType} from './resident-activity.mjs';
import {clampPitch,firstControls} from './first-controls.mjs';
import {walkMotion,roomName,nearAction,interactions} from './first-walk.mjs';
import {awake} from './home-runtime.mjs';
import {width,depth,ceiling} from './house.mjs';

const key='whalelife-home-player-v1', $=id=>document.getElementById(id);
const clamp=T.MathUtils.clamp;
const keyNames=new Set(['KeyW','KeyS','KeyA','KeyD','KeyQ','KeyE','KeyF','ShiftLeft','ShiftRight','ArrowUp','ArrowDown','ArrowLeft','ArrowRight']);
// The player's own body is always close. Camera changes affect the other
// residents independently without altering the manual choice used by the closet.
const playerRow=m=>m?.lodAuto===true?{...m,lod:0}:m;
export function walkPreferences(data){
 return {height:Number.isFinite(data?.height)?clamp(data.height,1,1.86):1.56,
  bob:data?.bob!==false,model:typeof data?.model==='string'&&/^(default|[a-f0-9]{64})$/.test(data.model)?data.model:''};
}
export function movementKey(e){
 if(e.ctrlKey||e.metaKey||e.altKey||e.isComposing||e.defaultPrevented||!keyNames.has(e.code))return false;
 return !e.target?.closest?.('input,textarea,select,[contenteditable],dialog,#home-chat,#home-atmosphere[open],#furniture-panel');
}
// Aim from the actual seated eye. Preserve the seat and body orientation.
export function screenView(eye,screen,ratio){
 const dx=screen.center.x-eye.x,dz=screen.center.z-eye.z,dy=screen.center.y-eye.y;
 const distance=Math.hypot(dx,dy,dz);
 if(distance<.15||dx*screen.normal.x+dy*screen.normal.y+dz*screen.normal.z>=0)return null;
 const size=Math.max(screen.up.length()/.56,screen.right.length()/(.65*ratio));
 return {yaw:Math.atan2(-dx,-dz),pitch:clampPitch(Math.atan2(dy,Math.hypot(dx,dz))),fov:clamp(2*Math.atan2(size,distance)*180/Math.PI,22,ratio<1?79:69)};
}
export function firstPerson(stage,scene,render,interior,house,surface,feedback,gate,dismiss){
 let data;
 try{data=JSON.parse(localStorage.getItem(key))}catch{}
 const prefs=walkPreferences(data);
 function save(){try{localStorage.setItem(key,JSON.stringify(prefs))}catch{}}
 // From the far pavement the opposite ridge can be over 105 m away.
 const camera=new T.PerspectiveCamera(69,1,.038,116);
 const stand=$('first-rise'),use=$('first-use'),drink=$('first-drink'),find=$('first-find');
 let options=[],near=null,neighbors=[],nextPerson=0;
 const gateButton=$('first-gate')||document.createElement('button');
 gateButton.type='button';gateButton.id='first-gate';gateButton.hidden=true;
 gateButton.setAttribute('aria-keyshortcuts','F');
 stand.before(gateButton);
 const tips=stage.closest('.viewer').querySelector('#first-options .first-tips');
 if(gate&&tips&&!tips.dataset.gate){
  tips.dataset.gate='1';
  const action=matchMedia('(pointer:coarse)').matches?'轻点院门即可开关':'点击院门或按 F 开关门';
  tips.append(' 从玄关走下台阶，'+action+'。沿人行道散步，从斑马线过街。');
 }
 let focus=null,zooming=false;
 function watch(screen){
  if(!screen||!p||p.stage!=='seated')screen=null;
  if(focus===screen)return;
  focus=screen;
  if(screen)stage.dataset.playerWatching='true';
  else delete stage.dataset.playerWatching;
  $('tv-camera').textContent=screen?'恢复视野':'正对电视';
  render();
 }
 function sync(doc,poses){
  if(!motion.sync(doc,poses))return false;
  layout=doc;options=interactions(doc);p=motion.step(0,{},poses);updateSeat();
  return true;
 }
 const motion=walkMotion(seat=>house.setPlayerSeat(seat),feedback,gate),held=new Set(),stick=$('first-stick'),menu=$('first-options');
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 let active=false,last=0,p=null,drag=null,joyX=0,joyY=0,layout,body=null,pending=null,roof,profile;
 const dropdown=$('first-model'),status=$('first-state'),height=$('first-height'),bobbing=$('first-bob');
 const view=stage.closest('.viewer'),caption=$('caption'),location=$('location');
 // On narrow windows the navigation, status and actions wrap into several rows.
 // Measure on layout changes, never inside the render loop.
 const bar=new ResizeObserver(([entry])=>{
  view.style.setProperty('--player-bar',Math.ceil(entry.borderBoxSize?.[0]?.blockSize??entry.target.offsetHeight)+'px');
 });
 window.addEventListener('home:retire',()=>bar.disconnect(),{once:true});
 const defaults=[caption.textContent,location.textContent,stage.getAttribute('aria-label')];
 function refreshModels(next){
  if(!next||profile&&next.revision<profile.revision)return;
  const selected=c=>c?.models?.find(m=>m.id===prefs.model&&m.enabled!==false&&!m.missing);
  const before=selected(profile),after=selected(next);
  profile=next;
  const options=(next.models||[]).filter(m=>m.enabled!==false&&!m.missing);
  dropdown.replaceChildren(new Option('无模型 · 自由行走',''),new Option('大肥鱼 · 内置','default'),...options.map(m=>new Option(m.name,m.id)));
  dropdown.value=prefs.model;
  if(dropdown.selectedIndex<0)choose('','原模型已不可用，已切回无模型。');
  else if(active&&(body||pending)&&before&&after&&avatarUrl(playerRow(before))!==avatarUrl(playerRow(after)))void choose(prefs.model,'',true);
 }
 function remove(){
  pending?.abort();pending=null;body?.dispose();body=null;delete stage.dataset.playerModel;delete stage.dataset.playerLod;
 }
 async function choose(id,notice='',switching=false){
  if(switching)pending?.abort();
  else{remove();prefs.model=dropdown.value=id;save()}
  status.textContent=notice;render();
  if(!active||!id)return;
  const controller=pending=new AbortController(),{signal}=controller;
  status.textContent='正在准备身体与脚步…';
  try{
   const {playerBody}=await import('./first-body.mjs');
   signal.throwIfAborted();
   const row=playerRow(profile?.models?.find(m=>m.id===id));
   const next=await playerBody(id,signal,row);
   if(!active||signal.aborted){next.dispose();return}
   interior.attach(next.actor);next.actor.traverse(o=>o.layers.mask=5);scene.add(next.actor);
   body?.dispose();body=next;stage.dataset.playerLod=String(next.level);
   stage.dataset.playerModel=id==='default'?'default':'custom';
   status.textContent=next.level!==modelLevel(row)?'所选精度无法加载，已使用原版。':'已应用，向下看可以看到自己的身体。';render();
  }catch(e){
   if(!signal.aborted){
    if(switching&&body){status.textContent='精度切换失败，已保留原来的形象。';return}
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
 const input=firstControls(stage,()=>active,release,render,feedback,dismiss,()=>p?.pitch??0);
 function blocked(){return !awake()||input.blocked()}
 function atGate(){return !!(active&&p&&!p.stage&&gate?.near(p))}
 let waiting=false;
 function playerContact(people){
  house.setPlayerPoint?.(active?p:null);
  const blocked=active&&people.some(q=>q?.waitingForPlayer);
  if(blocked&&!waiting)feedback('挡住路啦，稍微让一下吧。');
  if(!blocked&&waiting&&$('command-feedback').textContent.startsWith('挡住路啦'))feedback('');
  waiting=blocked;
 }
 function updateGate(){
  near=active?nearAction(p,neighbors,options,!drink.hidden,atGate()):null;
  const gateHere=near?.type==='gate',show=!!near&&!gateHere;
  if(gateButton.hidden===gateHere)gateButton.hidden=!gateHere;
  if(use.hidden===show)use.hidden=!show;
  if(!near)return;
  const label=gateHere?(gate.open?'关闭院门':'打开院门'):
   near.type==='vending'?'买饮料':near.type==='mail'?'留言板':
   near.type==='give'?'递给'+$(near.other?'guest-name':'primary-name').textContent:
   near.type==='closet'?'打开衣柜':'电视面板';
  const button=gateHere?gateButton:use;
  if(button.textContent!==label)button.textContent=label;
  if(button.dataset.use!==near.type)button.dataset.use=near.type;
 }
 // First-person clicks on decorative furniture (rugs, plants, etc.)
 // enter look mode too. Keep actionable furniture and touch menus intact.
 function decoration(id){
  if(options.some(o=>o.id===id))return false;
  const item=layout.items.find(i=>i.id===id);
  const name=layout.assets.find(a=>a.id===item?.assetId)?.name;
  return name&&!seatType(name)&&!playerTable(name);
 }
 function useNear(fixture){
  if(!active||blocked()||input.photoOn())return;
  updateGate();
  const detail=fixture?{type:fixture==='mailbox'?'mail':fixture}:near;
  if(!detail)return;
  stage.closest('.viewport').focus({preventScroll:true});
  if(detail.type==='gate'){gate.toggle();updateGate();render();return}
  input.unlock();release();dismiss();
  document.dispatchEvent(new CustomEvent('home:near-use',{detail}));
 }
 gateButton.onclick=use.onclick=()=>useNear();
 find.onclick=()=>{
  if(!active)return;
  if(!neighbors[nextPerson]||neighbors[nextPerson].motion==='away')nextPerson=1-nextPerson;
  const reason=motion.find(nextPerson,neighbors);
  if(reason)feedback(reason);
  else{
   watch(null);release();p=motion.step(0,{},neighbors);updateSeat();playerContact(neighbors);
   feedback('已来到'+$(nextPerson?'guest-name':'primary-name').textContent+'身旁。');
   stage.closest('.viewport').focus({preventScroll:true});render();
  }
  nextPerson=1-nextPerson;
 };
 new MutationObserver(()=>{if(active)updateGate()}).observe(drink,{attributeFilter:['hidden']});
 function updateSeat(){
  const state=p?.stage||'';
  if(state===(stage.dataset.playerSeatPhase||''))return;
  const previous=stage.dataset.playerSeatPhase;
  if(!state&&previous==='approach'&&$('command-feedback').textContent.startsWith('正在走向座位'))feedback('已取消入座。');
  if(!state&&previous&&$('command-feedback').textContent.startsWith('已坐下'))feedback('');
  if(state!=='seated')watch(null);
  stand.hidden=!state;
  $('first-tv').hidden=state!=='seated';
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
  release();motion.leave();house.setPlayerPoint?.(null);
  if(active){p=motion.step(0,{},[]);updateSeat()}
 });
 window.addEventListener('home:retire',remove,{once:true});
 window.addEventListener('keyup',e=>held.delete(e.code),true);
 document.addEventListener('keydown',e=>{
  if(!active||e.defaultPrevented||e.isComposing||document.querySelector('dialog:modal'))return;
  if(blocked()||e.target.closest?.('textarea,input,select,[contenteditable],#home-chat'))return;
  if(!movementKey(e)||e.repeat&&!held.has(e.code))return;
  if(e.code==='KeyF'){
   if(near&&!input.photoOn()){e.preventDefault();useNear()}
   return;
  }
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
  layout=doc;neighbors=people;options=interactions(doc);active=true;roof.visible=true;view.classList.add('walking-in');
  bar.observe(view.querySelector('.stage-foot'));requestAnimationFrame(input.positionHint);
  release();p=motion.step(0,{},people);stage.setAttribute('aria-label','第一视角，WASD 移动，点击画面环顾，F 互动，P 纯净拍照，按住 Esc 退出');
  playerContact(people);refreshModels(house.state().cfg);updateSeat();updateGate();
  if(prefs.model&&!body&&!pending)void choose(prefs.model);
  menu.open=false;return true;
 }
 function leave(){
  if(!active)return;
  document.dispatchEvent(new Event('home:walk-end'));
  input.reset();bar.disconnect();view.style.removeProperty('--player-bar');
  watch(null);active=false;p=null;motion.leave();playerContact([]);updateSeat();updateGate();menu.open=false;roof.visible=false;view.classList.remove('walking-in');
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
  neighbors=people;
  const mouse=input.delta(dt,reduced.matches);
  if(mouse){watch(null);motion.look(mouse.yaw,mouse.pitch)}
  p=motion.step(dt,keys,people,bobbing.checked);playerContact(people);updateSeat();updateGate();
  if(mouse)p.active=true;

  const standing=p.floor+prefs.height;
  const y=p.seatMix?T.MathUtils.lerp(standing,p.seatY+prefs.height*.51,p.seatMix):standing;
  if(keys.turn)watch(null);
  let aim=focus&&screenView({x:p.x,z:p.z,y},focus,ratio);
  if(focus&&!aim)watch(null);
  const k=reduced.matches?1:1-Math.exp(-dt*12);
  const fov=aim?.fov??(ratio<1?79:69),diff=fov-camera.fov;
  zooming=Math.abs(diff)>.05;
  if(aim){
   const a=aim.yaw-p.yaw,dy=Math.atan2(Math.sin(a),Math.cos(a)),dp=aim.pitch-p.pitch;
   if(Math.abs(dy)+Math.abs(dp)>.0003){
    motion.look(dy*k,dp*k);p.yaw+=dy*k;p.pitch+=dp*k;
    zooming=true;
   }
  }
  if(camera.aspect!==ratio||diff){
   camera.aspect=ratio;camera.fov=zooming?camera.fov+diff*k:fov;camera.updateProjectionMatrix();
  }
  if(zooming)p.active=true;
  const s=Math.sin(p.yaw),c=Math.cos(p.yaw),lean=.088+.085*T.MathUtils.smoothstep(-p.pitch,.32,1.39);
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
 return {enter,sync,leave,sit,update,camera,watch,input,useNear,decoration,get focused(){return !!focus},get active(){return active},get player(){return p},
  get revision(){return layout?.revision},
  turn(dx,dy){watch(null);motion.look(dx,dy);render()}
 };
}
