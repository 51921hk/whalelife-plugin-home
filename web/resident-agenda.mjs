/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {zoneOf} from './house.mjs';
export function windowTarget(goal,windows,guest=false){
 const win=windows.find(w=>w.zone===(guest?'guest-south':'living-west'))||windows.find(w=>w.zone.startsWith(guest?'guest-':'living-'))||windows[0];
 const zone=win&&zoneOf(win.zone);
 if(!zone)return goal;
 const {wall,room}=zone,u=(win.a+win.b)/2,along=wall.axis==='x';
 const n=wall.at+(['west','north'].includes(wall.outer)?.74:-.74);
 return Object.assign(goal,{room,x:along?u:n,z:along?n:u,lookAt:{x:along?u:wall.at,z:along?wall.at:u}});
}
import {mirrorRoom,plannedSofa} from './routine-items.mjs';
import {diningPlace} from './resident-activity.mjs';
import {isTelevision,videoSource} from './device.mjs';
import {habitNames,habitRooms,habitOptions} from './home-habits.mjs';
export const typeNames={...habitNames,garden:'庭院散步',terrace:'露台长凳小憩',meal:'用餐 / 小食',cook:'主题料理',wardrobe:'整理穿搭',desk:'电脑任务',tidy:'房间打理',sofa:'沙发阅读',tv:'沙发看电视',stroll:'在屋里走走',phoneRead:'手机看小说',phoneBili:'手机逛 B 站',phoneChat:'手机群聊'};
const homes={...habitRooms,garden:'庭院',terrace:'庭院',meal:'餐厅',dining:'餐厅',tvPick:'客厅',cook:'厨房',wardrobe:'主卧',desk:'书房',tidy:'客厅',sofa:'客厅',tv:'客厅',nap:'主卧',sleep:'主卧',window:'窗边',stroll:'客厅',phoneRead:'客厅',phoneBili:'客厅',phoneChat:'客厅'};
export function activityPresence(a,life){
 return {...life,location:homes[a.kind],activity:a.title,sofaMode:plannedSofa(a),waitMeal:a.waitMeal,activityKind:a.kind,activityToken:a.token,customId:a.customId,motionId:a.motionId,sleep:a.kind==='sleep'?'asleep':'awake',movedDuringActivity:false};
}
export function houseCapabilities(layout,cabs,windows,objects=[]){
 const map=new Map(layout.assets.map(a=>[a.id,a])),available=[...habitOptions(objects),'garden','terrace','tidy','stroll','phoneRead','phoneBili','phoneChat'],televisions=[];
 const names=layout.items.map(i=>{const a=map.get(i.assetId);if(a&&isTelevision(i,a))televisions.push(i.id);return a?.name||''});
 const has=re=>names.some(n=>re.test(n));
 if(windows.length)available.push('window');
 if(diningPlace(objects))available.push('meal');
 if(cabs[0])available.push('wardrobe');
 if(has(/灶台|灶具|半岛台|料理台/))available.push('cook');
 if(has(/笔记本电脑|电脑显示器|电脑桌|书桌/)&&has(/座椅|椅|凳/))available.push('desk');
 if(has(/沙发(?!垫|巾|靠)|休闲椅/)){available.push('sofa');if(televisions.length)available.push('tv','tvPick')}
 if(has(/双人床|床架|床垫|单人床|大床/))available.push('nap','sleep');
 const last=layout.items.find(item=>televisions.includes(item.id))?.video;
 return {available,televisions,lastChannel:['bili','episode'].includes(videoSource(last)?.kind)};
}
// A selected URL, autoplay request or loaded iframe does not establish playback.
// Accept evidence for this exact session and content; a player adapter may call
// report after observing play/playing, pause, waiting, ended or error.
export function televisionWitness(changed){
 const clock=()=>performance.now();
 let current=null,state='off',key='',freshUntil=0,lastPublish=0;
 const valid=['playing','paused','waiting','ended','error'];
 function read(){
  const effective=state==='playing'&&clock()>freshUntil?'ready':state;
  return {power:!!current,state:effective,video:videoSource(current?.video)?.page.match(/\/video\/(BV\w{10}|av\d+)/)?.[1]||''};
 }
 function accept(d){
  if(!d||!current||current.mode!=='video'||!current.video||d.id!==current.id||d.session!==current.session||d.video!==current.video||
     d.startedAt!==current.startedAt||!valid.includes(d.state)||clock()-d.at>16000||d.at>clock()+2000)return;
  const prior=read().state;state=d.state;freshUntil=d.at+16000;if(read().state!==prior)changed();
 }
 function room(tv){
  const next=tv?[tv.id,tv.session,tv.mode,tv.video,tv.startedAt].join('|'):'';
  if(next===key)return;key=next;current=tv;freshUntil=0;lastPublish=0;
  state=!tv?'off':tv.mode==='web'?'browsing':tv.video?'ready':'idle';
  
  changed();
 }
 function report(d){
  if(!current||d?.id!==current.id||d.session!==current.session||d.video!==current.video||!valid.includes(d.state))return;
  const at=clock();if(d.state===read().state&&at-lastPublish<4500)return;
  lastPublish=at;const detail={...d,at,startedAt:current.startedAt};
  accept(detail);
 }
 
 return {read,room,report};
}
// Life 0.5.0 can supply the former room names. Translate its stock
// prompts for this layout only, keeping the event IDs and saved text.
const mirrorText=new Map([
 ['在盥洗室整理刘海','在卫生间整理刘海'],['在盥洗室整理头发','在卫生间整理头发'],
 ['在玄关整理衣领','在卫生间镜前整理衣领'],['对着玄关镜检查搭配','对着卫生间的镜子检查搭配'],
 ['去玄关整理仪容','去卫生间整理仪容'],['想照照玄关的镜子，理一理衣领。','想照照卫生间的镜子，理一理衣领。'],
 ['先在台盆洗漱，再到盥洗室照照镜子。','在卫生间洗漱好，顺便对着镜子整理一下。']
]);
export function mirrorLabel(a,field='title'){
 const text=a?.[field];
 return ['groom','entryMirror','wash'].includes(a?.kind)?mirrorRoom(a.kind,mirrorText.get(text)??text):text;
}
export function agendaClient(){
 let book=null;
 function accept(p){
  if(!p?.date||!Array.isArray(p.events))return false;
  if(book&&(p.date<book.date||p.date===book.date&&p.revision<=book.revision))return false;
  const a=p.active;
  book=a?{...p,active:{...a,title:mirrorLabel(a),thought:mirrorLabel(a,'thought')}}:p;
  return true;
 }
 async function send(command,signal){
  if(!book)throw Error('正在连接生活日程。');
  const response=await fetch('/plugins/home/life/agenda',{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({date:book.date,revision:book.revision,...command}),
   signal:signal?AbortSignal.any([signal,AbortSignal.timeout(8000)]):AbortSignal.timeout(8000)});
  const result=await response.json();
  if(!response.ok){if(result.agenda)accept(result.agenda);throw Error(result.error||'日程未保存。')}
  accept(result);return book;
 }
 return {book:()=>book,accept,send};
}
