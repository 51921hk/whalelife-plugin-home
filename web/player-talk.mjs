/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import * as T from './vendor/three.mjs';
import {awake} from './home-runtime.mjs';
import {streetName} from './street-map.mjs';
import {roomAt} from './resident-path.mjs';
import {physical,present} from './roommates.mjs';

export function withinReach(eye,p){
 if(!eye||!present(p)||p.motion==='lie'||p.sleeping||p.leaving||p.entryAction||p.outing&&!streetName(p)||
    ['bathroom','wash','wardrobe','shoes','groom'].includes(p.kind))return false;
 const a=physical(p),room=roomAt(a.x,a.z);
 if(room==='bath'||room==='utility')return false;
 const d=Math.hypot(eye.x-a.x,eye.z-a.z);
 return d>=.45&&d<=5.2;
}
export function greeting(eye,p,variant=0){
 if(eye.stage==='seated'&&p.motion==='sit'){
  if(p.waitMeal)return '一起等开饭吧。你饿了吗？';
  if(p.kind==='meal')return '坐好啦？边吃边聊吧。';
  if(p.sofaMode==='read'||p.handset==='phoneRead')return '我刚读到有趣的地方，想听吗？';
  return variant?'今天过得怎么样？慢慢说，我听着。':'难得一起坐下来，今天过得怎么样？';
 }
 if(p.motion==='walk')return variant?'嗨，等会儿一起走走？':'这么巧，你也在这儿呀。';
 if(p.kind==='cook')return '来得正好，你想吃点什么？';
 if(p.motion==='sit')return variant?'坐一会儿吧，想听听你今天的事。':'要不要也找个位置坐下聊聊？';
 return variant?'刚好碰见你，今天有什么开心的事吗？':'你来啦。想聊点什么？';
}
const roles=['primary','companion'];
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const $=id=>document.getElementById(id);
const key='whalelife-home-nearby-v1';
// One visible speaker at a time. Greeting is local; only the player's send
// button opens a model turn. History hydration never emits a live bubble.
export function playerTalk(stage,walls,render){
 const toggle=$('first-chat'),button=$('nearby-talk'),name=$('nearby-name'),line=$('nearby-line');
 try{toggle.checked=localStorage.getItem(key)!=='off'}catch{}
 const head=new T.Vector3(),direction=new T.Vector3(),ray=new T.Raycaster();
 let current=null,last=0,after=0;
 const until=[0,0],seen=[0,0],counts=[0,0],heads=[null,null];
 function clear(){
  current=null;button.hidden=true;seen.fill(0);last=0;
 }
 function show(i,text,answer,now){
  current={i,text,answer,end:now+(answer?19000:14500)};
  button.dataset.resident=roles[i];
  button.dataset.type=answer?'answer':'hello';
  name.textContent=$(i?'guest-name':'primary-name').textContent;
  line.textContent=text.length>68?text.slice(0,67)+'…':text;
  after=now+7000;until[i]=now+90000;
 }
 toggle.onchange=()=>{
  try{localStorage.setItem(key,toggle.checked?'on':'off')}catch{}
  if(!toggle.checked&&!current?.answer)clear();
  render();
 };
 window.addEventListener('home:suspend',clear);
 document.addEventListener('home:household-updated',()=>{heads.fill(null);clear()});
 document.addEventListener('visibilitychange',clear);
 document.addEventListener('home:spoken',e=>{
  const i=roles.indexOf(e.detail?.resident);
  if(i<0||!e.detail.text||!awake()||document.hidden||!stage.dataset.playerX)return;
  clear();show(i,e.detail.text,true,performance.now());render();
 });
 button.onclick=()=>{
  if(!current||button.hidden)return;
  const {i,text,answer}=current;
  document.dispatchEvent(new CustomEvent('home:reply',{detail:{resident:roles[i],greeting:answer?'':text}}));
  clear();
 };
 function project(i,actor,p,cam,w,h){
  if(!actor.visible)return null;
  let bone=heads[i],root=bone;
  while(root&&root!==actor)root=root.parent;
  if(root!==actor)bone=heads[i]=actor.getObjectByName('Head')||actor.getObjectByName('mixamorigHead');
  if(bone)bone.getWorldPosition(head);
  else{
   const a=physical(p);
   head.set(a.x,(p.floor||0)+(p.motion==='sit'?1.01:1.22),a.z);
  }
  const length=direction.subVectors(head,cam.position).length();
  if(!length)return null;
  ray.set(cam.position,direction.normalize());ray.far=Math.max(.001,length-.08);
  head.project(cam);
  if(Math.abs(head.x)>.95||Math.abs(head.y)>.95||Math.abs(head.z)>1)return null;
  if(ray.intersectObject(walls,true).some(hit=>hit.object.userData.doorTarget||!hit.object.material?.transparent))return null;
  const x=(head.x+1)*w*.5,half=Math.min(w*.44,136);
  return {x,cx:clamp(x,half+8,w-half-8),bottom:clamp((1-head.y)*h*.5-h*.34/length,Math.min(198,h*.47),h-92)};
 }
 function update(now,eye,poses,actors,cam,w,h,meeting){
  if(now-last<95)return;
  if(!eye||!awake()||document.hidden||document.querySelector('dialog:modal')||$('first-options').open||!$('quick-turn').hidden){
   if(current||last)clear();
   return;
  }
  last=now;
  if(current&&((now>current.end&&!button.matches(':focus,:hover'))||now>current.end+8000))clear();
  const canGreet=toggle.checked&&!meeting&&$('home-chat').hidden&&(!eye.stage||eye.stage==='seated');
  for(const i of [0,1]){
   if(current&&current.i!==i)continue;
   if(!current&&(!canGreet||now<after||now<until[i])){seen[i]=0;continue}
   const p=poses[i],spot=withinReach(eye,p)&&project(i,actors[i],p,cam,w,h);
   if(!spot){
    seen[i]=0;
    if(current){
     button.hidden=true;
     if(!current.answer||!present(p)||p.sleeping||p.motion==='lie')current=null;
    }
    continue;
   }
   if(!current){
    if(!seen[i])seen[i]=now;
    if(now-seen[i]<550)continue;
    show(i,greeting(eye,p,(counts[i]++ + i)%2),false,now);
   }
   button.style.setProperty('--tail',Math.round(clamp(spot.x-spot.cx,-76,76))+'px');
   button.style.transform='translate3d('+Math.round(spot.cx)+'px,'+Math.round(spot.bottom)+'px,0) translate(-50%,-100%)';
   button.hidden=false;
   break;
  }
 }
 return {update,clear};
}
