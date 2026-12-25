/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {roomAt} from './resident-path.mjs';
import {periodOf,homeHour} from './home-period.mjs';

export const circuits={living:'客厅＋厨房',main:'主卧',guest:'客房',bath:'卫生间',utility:'盥洗室',foyer:'玄关'};
export const zones=Object.keys(circuits);
export const holdMs=300000;
export const circuitFor=room=>room==='kitchen'?'living':room==='dining'?'foyer':room;
const bedroom=id=>id==='main'||id==='guest';
const sleeping=p=>p?.motion==='lie'&&!p.leaving&&p.transfer>.83;
function sensedZone(p){
 if(!p||p.motion==='away')return;
 // Positions take precedence over the destination, including while changing rooms.
 const room=roomAt(p.x,p.z)||p.room;
 return circuitFor(room);
}
export function occupancy(poses){
 const counts=Object.fromEntries(zones.map(z=>[z,0]));
 for(const p of poses){
  const id=sensedZone(p);
  if(Object.hasOwn(counts,id)&&!(bedroom(id)&&sleeping(p)))counts[id]++;
 }
 return counts;
}
export function resolveZones(mode,phase,counts,show,manual,now){
 const dark=phase==='night'||phase==='dusk',state={};
 for(const id of zones){
  const sw=manual?.[id];
  state[id]=mode!=='auto'?mode==='on':sw&&sw.until>now?sw.on:
   (dark||id==='bath')&&counts[id]>0&&!(dark&&show&&id==='living');
 }
 return state;
}
export function resolveLights(mode,phase,room,asleep,show,manual,now){
 const id=circuitFor(room);
 return resolveZones(mode,phase,{[id]:asleep&&bedroom(id)?0:1},show,manual,now);
}
export function circuitPanel(send,refresh,others=()=>[]){
 const $=s=>document.getElementById(s),panel=$('home-zones'),mode=$('home-lamps'),hint=$('zone-state');
 let manual={},state={},stamp='',lastCheck=0;
 const buttons={};
 function toggle(id){
  if(mode.value!=='auto'){hint.textContent='总控已锁定，切到自动即可单独控制。';return}
  const on=!state[id];
  manual={...manual,[id]:{on,until:Date.now()+holdMs}};
  send({type:'light',id,on});lastCheck=0;refresh();
 }
 for(const id of zones){
  const btn=document.createElement('button');btn.type='button';btn.textContent=circuits[id];btn.dataset.zone=id;
  btn.onclick=()=>toggle(id);panel.append(btn);buttons[id]=btn;
 }
 $('release-zones').onclick=()=>{manual={};send({type:'light-reset'});lastCheck=0;refresh()};
 function evaluate(p,playing,force=false){
  const now=Date.now();if(!force&&now>=lastCheck&&now-lastCheck<80)return state;
  lastCheck=now;
  const people=[p,...others()];
  const phase=periodOf(homeHour($('home-period').value)),night=phase==='night'||phase==='dusk';
  const counts=occupancy(people);
  const watching=night&&playing&&!people.some(q=>q&&q.motion!=='away'&&['cook','meal'].includes(q.kind)&&q.motion!=='walk');
  state=resolveZones(mode.value,phase,counts,watching,manual,now);
  const resting=people.filter(sleeping).map(sensedZone).filter(id=>bedroom(id)&&!counts[id]&&!state[id]);
  const automatic=mode.value==='auto',holds=zones.filter(id=>manual[id]?.until>now);
  const note=!automatic?'总控已锁定，切到自动即可单独控制。':holds.length?'手动保护 5 分钟 · '+holds.map(id=>circuits[id]).join('、'):
   watching?'电视正在播放，客厅主灯已调暗。':resting.length?'已上床，'+[...new Set(resting)].map(id=>circuits[id]).join('、')+'灯已关闭。':night?'人到灯亮，离开后熄灯。':'白天用自然光，进入卫生间自动亮灯。';
  const key=note+mode.value+zones.map(id=>+state[id]+'-'+counts[id]).join('');
  if(key!==stamp){
   stamp=key;hint.textContent=note;
   $('release-zones').hidden=!automatic||!holds.length;
   for(const id of zones){
    const btn=buttons[id];btn.disabled=!automatic;btn.setAttribute('aria-pressed',String(state[id]));
    btn.dataset.people=String(counts[id]);btn.textContent=circuits[id]+(counts[id]?' · '+counts[id]+'人':'');
    btn.title=circuits[id]+(state[id]?'已开':'已关')+(automatic&&holds.includes(id)?' · 手动保护中':'');
    btn.classList.toggle('held',automatic&&holds.includes(id));
   }
  }
  return state;
 }
 function applyCommand(request){
  if(mode.value!=='auto'){mode.value='auto';mode.dispatchEvent(new Event('change'))}
  for(const [id,v] of Object.entries(request.manual)){
   if(!zones.includes(id)||v.until<=Date.now())continue;
   manual={...manual,[id]:v};send({type:'light',id,on:v.on});
  }
  lastCheck=0;refresh();
 }
 return {evaluate,toggle,applyCommand,observation:()=>({lights:state,manual,lamps:mode.value,period:$('home-period').value}),resetTimer(){lastCheck=0},restore(value,serverNow=Date.now()){
  const skew=Date.now()-serverNow;
  manual=Object.fromEntries(Object.entries(value||{}).map(([id,v])=>[id,{on:v.on,until:v.until+skew}]));
  lastCheck=0;
 }};
}
