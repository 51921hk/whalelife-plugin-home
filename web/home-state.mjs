/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {rooms} from './house.mjs';
import {streetName,withinMap} from './street-map.mjs';
import {roomAt} from './resident-path.mjs';
import {names,sofaMode} from './routine-items.mjs';
import {physical,sweptDistance} from './roommates.mjs';
import {coreRadius} from './resident-space.mjs';
import {seconds} from './routine-config.mjs';
import {circuitFor,zones} from './home-circuits.mjs';
import {awake,everyActive,consumeTransfer,clientId} from './home-runtime.mjs';

export const manualQuietSeconds=12;
// Dates cross the scene boundary in milliseconds. Never renew an existing
// stop on a heartbeat, tab close or handoff. Bound older clients as well.
export function manualDeadline(until,now){
 const limit=now+manualQuietSeconds*1000;
 return Number.isFinite(until)&&until>0?Math.min(limit,Math.round(until)):limit;
}
export const duration=a=>a.duration??seconds(a);
const verbs={phoneRead:'用手机看小说',phoneBili:'用手机浏览B站',phoneChat:'查看群消息',sofa:'坐着休息',seat:'坐着休息',meal:'用餐',desk:'使用电脑',
 cook:'做料理',wash:'洗漱',groom:'镜前整理头发',bathroom:'使用卫生间',entryMirror:'整理仪容',shoes:'换鞋',wardrobe:'整理衣物',bath:'洗澡',
 tidy:'收拾房间',window:'看窗外',terrace:'坐在长凳上休息',bed:'躺着休息',nap:'小憩',sleep:'睡觉',tv:'看电视',walk:'走路',stroll:'在屋里散步',garden:'在庭院散步',
 idle:'休息',away:'不在家',rising:'起身',sitting:'坐下',lying:'躺下',blocked:'等通道让开',pause:'等你安排',doorstep:'经过门口',tvPick:'选片'};
export function clean(v,n=64){
 return typeof v==='string'?v.replace(/https?:\/\/\S+|[a-z]:[\\/]\S+|[\x00-\x1f<>（）]/gi,' ').replace(/\s+/g,' ').trim().slice(0,n):'';
}
export function television(m){
 const state=['off','idle','ready','playing','paused','waiting','ended','browsing','error'].includes(m?.state)?m.state:'off';
 if(state==='off'||state==='idle')return {state,title:'',episode:'',seconds:0};
 return {state,title:clean(m?.title,80),episode:clean(m?.episode,24),seconds:Math.max(0,Math.floor(+m?.time||0))};
}
const top=(o,fields)=>Object.fromEntries(fields.split(' ').filter(k=>['boolean','string','number'].includes(typeof o?.[k])).map(k=>[k,typeof o[k]==='string'?clean(o[k],96):o[k]]));
// Only a successful attachment changes the renderer's key. A pending or
// failed download must not masquerade as a wardrobe change in the observer.
const garmentKey=/^(?:body|\d{1,2}|[a-f\d-]{36}@\d{1,12})\/(?:-1|\d{1,2}|[a-f\d-]{36}@\d{1,12})$/i;
export function movementLabel(p){
 if(p.leaving)return '主住户 · 正在起身';
 const walking=p.motion==='walk',label=p.label||'',place=p.place||'';
 const first=walking?(p.kind==='stroll'?'正在散步':place?'正在前往'+place:'正在走路'):place;
 const repeated=label===first||label===place||walking&&label==='前往'+place;
 return '主住户 · '+([first,!repeated&&p.motion!=='away'&&label].filter(Boolean).join(' · '));
}
const roomNames=new Set([...rooms.map(r=>r.name),'过道','屋外','庭院','卧室','盥洗室']);
export function locationName(p,room,kind){
 if(p.blocked||['stroll','garden','blocked','pause','yield'].includes(p.kind))return '';
 const obj=p.support||p.worktop;
 const raw=clean(obj?.name||(!obj?p.place:''),44);
 const fallback=kind==='cook'?'厨房操作台':({desk:'电脑桌',sofa:'沙发',seat:'座椅',meal:'餐椅',bed:'床',sleep:'床',terrace:'长凳'})[kind]||'';
 if(!raw||/^(?:(?:mesh|object|model|node|asset|素材|编号|模型)[\s_#.-]*)?[#_\d. -]+$/i.test(raw))return fallback;
 if(roomNames.has(raw)||raw===room)return '';
 if(!obj&&p.room&&rooms.some(r=>r.id===p.room&&r.name!==room))return '';
 return raw;
}
export function capture(p){
 if(!withinMap(p))return null;
 const q=top(p,'x z yaw kind entryAction room motion pose place label transfer leaving age habit habitKind blocked yielding sleeping handset watchTV motionId activityToken sharedSeat mirror greeting spent waitMeal sofaMode outing');
 for(const key of ['stand','lookAt','worktop','keyboard','lane','support','head','foot']){
  if(p[key]&&typeof p[key]==='object')q[key]=top(p[key],'id name x y z w h d yaw angle rotation dx dz top front depth width height assetId');
 }
 if(p.appearance==='avatar'||p.appearance==='wardrobe')q.appearance=p.appearance;
 if(typeof p.mounted==='string'&&garmentKey.test(p.mounted))q.mounted=p.mounted;
 q.wear=top(p.wear,'outfit shoe shoeUntil indoorUntil picked');
 return q;
}
const round=n=>Math.round(n*1000)/1000;
export function planPoint(p){
 if(!p||p.motion==='away')return null;
 const v=physical(p);
 return Number.isFinite(v.x)&&Number.isFinite(v.z)?{x:round(v.x),z:round(v.z)}:null;
}
export function describe(residentId,p,channel,lights,media,screen,previous,now,doing){
 const away=!p||p.motion==='away',point=away?null:physical(p);
 const street=streetName(point);
 const roomId=away?'away':street?'street':roomAt(point.x,point.z)||(point.x<0||point.z<0||point.z>12.54||point.x>19.98?'garden':'passage');
 const room=street||rooms.find(r=>r.id===roomId)?.name||({garden:'庭院',away:'屋外',passage:'过道'})[roomId];
 const moving=p?.motion==='walk',mounted=['sit','lie'].includes(p?.motion);
 const transferring=mounted&&(p.transfer??1)<1;
 const at=!away&&!moving&&!transferring&&!p.leaving&&!p.blocked;
 const observedTV=at&&p.watchTV&&p.motion==='sit'&&media.state==='playing';
 let kind=away?'away':p.leaving?'rising':moving?(['garden','stroll'].includes(p.kind)?p.kind:'walk'):
  transferring?(p.motion==='sit'?'sitting':'lying'):p.blocked||p.yielding?'blocked':observedTV?'tv':
  p.handset|| (p.sleeping&&p.motion==='lie'?'sleep':p.kind);
 if((kind==='tv'||kind==='tvPick')&&!observedTV)kind=p.motion==='sit'?'sofa':'idle';
 // A scheduled destination does not describe a resident still walking to it.
 if(moving&&((kind==='garden'&&roomId!=='garden')||(kind==='stroll'&&roomId==='garden')))kind='walk';
 if(kind==='garden'&&!moving)kind='idle';
 if(kind==='stroll'&&!moving)kind='idle';
 // A plain move uses the room id as its kind. Keep the actual target for
 // the privacy lock, and report showering only for an explicit activity.
 if(kind==='bath'&&!/洗澡|淋浴/.test(p.label))kind=/洗脸|洗漱/.test(p.label)?'wash':'idle';
 if(!Object.hasOwn(verbs,kind))kind='idle';
 if(at&&p.kind==='living'&&doing?.kind==='tvPick'&&p.label===doing.title)kind='tvPick';
 if(at&&doing?.kind==='tidy'&&doing.title===p.label)kind='tidy';
 if(at&&p.kind==='wardrobe'&&p.entryAction==='shoes')kind='shoes';
 if(at&&p.kind==='doorstep')kind='doorstep';
 const furniture=at?locationName(p,room,kind):'';
 const place=away?'屋外':moving?'途中':furniture||room;
 // The route target is only an intention. Neither the room nor the furniture
 // underfoot may be inferred from it. Drop it during a yield or a brake.
 const target=moving&&!p.blocked&&!p.yielding&&!['pause','blocked','yield'].includes(p.kind)?clean(p.place,44):'';
 const targetRoom=rooms.find(r=>r.id===p?.room)?.name;
 const prefix=targetRoom&&targetRoom!==room&&!target.startsWith(targetRoom)?targetRoom+' · ':'';
 const destination=target&&!/^(?:[\d_. -]+|途中|屋内|等你安排)$/.test(target)?prefix+target:'';
 let content='';
 if(observedTV)content=[media.title,media.episode].filter(Boolean).join(' ');
 else if(at&&p.handset&&p.handset!=='phoneChat')content=clean(screen,80);
 else if(at&&['meal','desk','cook','wardrobe','tidy'].includes(kind)&&doing&&doing.kind===kind&&doing.title===p.label)content=clean(doing.title);
 // A manual walk, a detour or an unfinished transfer is never the custom activity.
 const custom=doing?.customId&&p?.activityToken===doing.token&&
  (at&&({sofa:'sofa',desk:'desk',window:'window',terrace:'terrace',nap:'bed',meal:'meal',cook:'cook'})[doing.kind]===p.kind||
   moving&&['stroll','garden'].includes(doing.kind)&&kind===doing.kind);
 if(at&&doing?.kind==='nap'&&p.kind==='bed'&&p.activityToken===doing.token)kind='nap';
 const mode=kind==='sofa'?sofaMode(p):null,waitMeal=kind==='meal'&&!!p.waitMeal;
 const noon=kind==='nap'&&[11,12,13,14].includes(new Date(now).getHours());
 const action=custom?clean(doing.title,40):waitMeal?'等开饭':mode==='read'?'坐着看书':noon?'午睡':verbs[kind];
 if(custom)content=clean(doing.thought,96);
 const location=!furniture||furniture===room?room:furniture.startsWith(room)?furniture:room+'的'+furniture;
 const description=away?action:kind==='terrace'&&!custom?'在庭院的露台长凳上休息':'在'+location+(custom?'，正在'+action:kind==='stroll'||kind==='garden'?'散步':action);
 const zone=circuitFor(roomId),wear=p?.wear||{};
 const continuing=previous&&previous.kind===kind&&
   (previous.action===action||kind==='nap'&&!custom&&['午睡','小憩'].includes(previous.action)&&previous.startedAt===doing?.beganAt)&&(moving||previous.roomId===roomId&&previous.place===place)&&
   (kind!=='tv'||previous.content===content);
 const transient=v=>['walk','sitting','rising','lying','blocked','doorstep','pause'].includes(v.kind);
 const ended=previous&&!continuing&&!transient(previous)&&previous.kind!=='away'?
  {kind:previous.kind,room:previous.room,place:previous.place,action:previous.action,content:previous.content,endedAt:now}:previous?.previous||null;
 // A scene sample can arrive between two clock ticks. Once settled, the
 // tool, the agenda and the re-entry snapshot all use the same origin.
 const timed=at&&p.activityToken&&p.activityToken===doing?.token&&doing.beganAt;
 const startedAt=timed|| (continuing?previous.startedAt:now);
 // The page is deterministic even when the canvas has not been created yet.
 if(at&&kind==='phoneRead'&&p.activityToken)content=novelTitle(p.activityToken,readingAge(startedAt,now));
 return {residentId,channel,roomId,room,place,...(mode?{sofaMode:mode}:{}),...(waitMeal?{waitMeal:true}:{}),position:planPoint(p),...(destination?{destination}:{}),
  furnitureId:at?clean(p.support?.id||p.worktop?.id):'',motion:p?.motion||'away',kind,action,description,content,
  startedAt,endsAt:p?.activityToken&&p.activityToken===doing?.token?doing.endsAt||null:null,elapsedSeconds:Math.max(0,Math.floor((now-startedAt)/1000)),previous:ended,others:[],
  appearance:p?.appearance==='avatar'?'avatar':'wardrobe',
  outfit:p?.appearance==='avatar'?'原装':names[wear.outfit]||'',shoes:p?.appearance==='avatar'?'':wear.shoe===-1?'赤脚':names[wear.shoe]||'',
  lights:Object.fromEntries(zones.map(k=>[k,!!lights[k]])),light:zone in lights?!!lights[zone]:null,updatedAt:now};
}
// Publish one joint observation outside the render loop. No URLs, frames, paths,
// chat messages, account IDs or complete Three.js objects cross this boundary.
const phonePages=new Map();
// Keep only the two current clocks for this scene. Animation age can pause
// during loading, collisions or focus loss. Never use it as a book clock.
const readers=[null,null];
export function setReadingClock(i,active){
 readers[i]=active?.kind==='phoneRead'&&active.token&&Number.isFinite(active.beganAt)
  ?{token:active.token,start:active.beganAt}:null;
}
export function pageAge(token,now=Date.now()){
 const c=readers[0]?.token===token?readers[0]:readers[1];
 return c&&c.token===token?readingAge(c.start,now):0;
}
export function screenTitle(p,now=Date.now()){
 const token=p?.activityToken;
 return p?.handset==='phoneRead'&&token?novelTitle(token,pageAge(token,now)):phonePages.get(token)||'';
}
export function showPage(token,title){
 if(!token)return;
 phonePages.set(token,title);
 if(phonePages.size>4)phonePages.delete(phonePages.keys().next().value);
}
// The first-person seat belongs to the live scene, never to a resident's
// saved pose. Send only the furniture ID, contact and optional sofa side.
export function playerClaim(p){
 if(!p?.support?.id||!Number.isFinite(p.x)||!Number.isFinite(p.z))return null;
 return {support:{id:p.support.id},x:p.x,z:p.z,sharedSeat:Math.abs(p.sharedSeat)===1?Number(p.sharedSeat):undefined};
}
// Check the same claim at planning time and again when a delayed response
// arrives. A safe final cushion alone does not guarantee a safe approach.
export function clearsPlayer(legs,seat){
 if(!seat||!legs)return true;
 const clear=(a,b)=>sweptDistance(a,b,seat,seat)>=2*coreRadius;
 for(const leg of legs){
  const t=leg.target,from=leg.leave?.target;
  if(t.support?.id===seat.support.id&&(!t.sharedSeat||!seat.sharedSeat||t.sharedSeat===seat.sharedSeat))return false;
  if(from?.stand&&!clear(from,from.stand))return false;
  for(const line of [leg.keys?.length?leg.keys:leg.path,leg.align]){
   if(line?.some((p,i)=>!clear(i?line[i-1]:p,p)))return false;
  }
  if(t.support&&!clear(leg.path?.at(-1)||t,t))return false;
 }
 return true;
}
export function stateClient(main,guest,lights,tv,redraw,visibleWear=()=>null){
 const observe=(p,other)=>{
  const q=capture(p),visible=visibleWear(other);
  if(q?.handset==='phoneRead'&&!q.leaving&&(q.transfer??1)>=1)q.age=pageAge(q.activityToken);
  if(q&&visible){
   q.appearance=visible==='avatar'?'avatar':'wardrobe';
   if(garmentKey.test(visible))q.mounted=visible;
  }
  return q;
 };
 let light='',notice=0,reportLive=false,carried;
 function applyDrink(d){
  if(!d||carried&&d.revision<carried.revision)return;
  if(carried?.revision===d.revision&&d.gifts.every((g,i)=>g?.at===carried.gifts[i]?.at))return;
  carried=d;
  document.dispatchEvent(new CustomEvent('home:drink',{detail:d}));
 }
 document.addEventListener('home:dialogue',e=>{
  reportLive=e.detail===true;
  if(reportLive)void publish();
 });
 function apply(data){
  applyDrink(data?.drink);
  if(reportLive&&data?.live)document.dispatchEvent(new CustomEvent('home:live',{detail:{states:data.live,revision:data.webRevision}}));
  if(data?.light&&data.light.id!==light){lights.applyCommand(data.light);light=data.light.id}
  if(data?.climate)document.dispatchEvent(new CustomEvent('home:environment',{detail:{climate:data.climate,meeting:data.meeting,motionRevision:data.motionRevision}}));
  if(data?.tickets)for(const [i,actor] of [main,guest].entries()){
   const ticket=data.tickets[i];
   if(clearsPlayer(ticket?.legs,guest.playerSeat?.()))actor.remote?.(ticket);
  }
  if(data?.bubble&&notice!==data.bubble.at){
   notice=data.bubble.at;document.dispatchEvent(new CustomEvent('home:incident',{detail:data.bubble}));
  }
 }
 const id=clientId(),url='./residents';
 function standby(){
  closed=true;owner=0;waiting=sending=false;epoch++;
  window.dispatchEvent(new Event('home:server-park'));
 }
 let ready=false,owner=0,seq=0,epoch=0,waiting=false,sending=false,closed=true;
 let inTransit=false,idleTicks=0,seatChanged=false;
 const visible=()=>awake()&&!document.hidden;
 const send=async data=>{
  const res=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',
   body:JSON.stringify({id,owner,seq:++seq,...data}),keepalive:data.op==='leave',signal:AbortSignal.timeout(5000)});
  if(res.ok)return res.json();
 };
 async function publish(exit=false){
  if(!owner||closed||!ready||!exit&&(!visible()||sending||waiting))return;
  const a=main.sample(),b=guest.sample(),session=epoch;
  if(!a&&!exit)return;
  inTransit=[a,b].some(p=>p&&(p.motion==='walk'||p.leaving||p.support&&p.transfer<1));
  if(exit)closed=true;
  sending=true;seatChanged=false;
  try{
   const info=main.info(),g=guest.state(),m=tv.describe(),goal=main.destination();
   const arrived=!!a&&goal?.kind===a.kind&&goal.label===a.label&&(!a.habit||!!a.habitKind);
   const guestArrived=!!g.trip&&g.trip.elapsed>=g.trip.length;
   const res=await send({op:exit?'leave':'sample',...(reportLive&&!exit?{live:true}:{}),primary:observe(a,false),companion:g.visible&&!guest.modelError?observe(b,true):null,
    light,tickets:[main.ticket?.(),guest.ticket?.()],playerSeat:exit?null:playerClaim(guest.playerSeat?.()),editing:info.editing||g.editing,
    guards:[['watch','wear'].includes(info.intent?.type),!!(g.busy||g.order?.visit||g.order?.kind==='wear'||guest.watchingTV?.())],
    arrived,guestArrived,token:info.intent?.action?.token||(!info.intent&&main.agenda()?.active?.token),guestToken:g.order?.token,
    hold:info.editing||!!info.intent&&info.intent.type!=='auto',guestHold:!!g.manual||g.editing,
    holdUntil:!info.editing&&info.intent?.type!=='watch'?info.until*1000:undefined,
    guestHoldUntil:!g.editing?g.manual?.holdUntil:undefined,
    media:television({...m,state:main.media().state==='playing'?m.state:main.media().state}),
    page:screenTitle(a),guestPage:screenTitle(b),
    ...lights.observation(),revision:main.revision(),autonomous:info.autonomous});
   if(!exit&&epoch===session&&!closed){
    if(res?.standby||res?.occupied)return standby();
    // The browser can stall longer than the heartbeat lease. Discard the
    // stale frame, restore the server's latest trip and never force a transfer.
    if(res?.expired){owner=0;return resume(false)}
    apply(res);
   }
   if(!exit&&res?.readers&&epoch===session&&!closed){
    setReadingClock(0,res.readers[0]);setReadingClock(1,res.readers[1]);
   }
  }catch{}finally{if(epoch===session){
   sending=false;
   if(seatChanged&&!closed)void publish();
  }}
 }
 async function resume(allowTransfer=true){
  if(!visible()||waiting)return;
  waiting=true;closed=false;sending=false;
  const ticket=++epoch;
  try{
   const state=await send({op:'enter',stamp:Date.now(),takeover:allowTransfer&&consumeTransfer()});
   if(ticket!==epoch||!visible())return;
   if(state?.standby||state?.occupied)return standby();
   if(!state?.owner){owner=0;return}
   owner=state.owner;
   setReadingClock(0,state.main?.active);setReadingClock(1,state.guest?.active);
   if(state.main&&clearsPlayer(state.main.legs,guest.playerSeat?.()))main.rejoin(state.main,state.revision);
   if(state.guest&&clearsPlayer(state.guest.legs,guest.playerSeat?.()))guest.rejoin(state.guest,state.revision);
   apply(state);
   redraw();
  }catch{}finally{if(ticket===epoch){waiting=false;if(ready)void publish()}}
 }
 function suspend(){
  if(closed)return;
  if(!waiting)void publish(true);
  closed=true;epoch++;owner=0;waiting=sending=false;
 }
 window.addEventListener('home:suspend',suspend);
 window.addEventListener('home:resume',()=>void resume());
 window.addEventListener('pagehide',suspend);
 window.addEventListener('pageshow',e=>{if(e.persisted)void resume()});
 document.addEventListener('visibilitychange',()=>{if(document.hidden)suspend();else void resume()});
 const changed=()=>{if(visible()&&ready&&!closed)queueMicrotask(()=>void publish())};
 document.addEventListener('home:player-seat',()=>{seatChanged=true;changed()});
 document.addEventListener('home:wear-visible',changed);
 document.addEventListener('home:tv-playback',changed);
 document.addEventListener('home:manual-control',changed);
 document.addEventListener('home:pose-control',changed);
 // Higher cadence only during movement. Do not send per-frame updates.
 everyActive(()=>{
  if(!ready||!visible()||waiting||closed)return;
  if(!inTransit&&++idleTicks<3)return;
  idleTicks=0;
  if(!owner)void resume();else void publish();
 },300);
 async function drink(order){
  const session=epoch;
  const error={ok:false,error:'请在活动窗口内稍后重试。'};
  if(!owner||closed||!ready||!visible()||waiting)return error;
  try{
   const result=await send({op:'drink',order});
   if(closed||epoch!==session||!result)return error;
   applyDrink(result.drink);
   return result;
  }catch{return {ok:false,error:'暂时无法确认，请核对手里的饮品。'}}
 }
 return {start:async()=>{ready=true;await resume()},drink};
}
export const novel=[
 ['雨停以后','巷口的面包店亮了灯。','她收起伞，发现台阶上','有一串小小的梅花脚印。'],
 ['迷路的客人','一只橘猫坐在玻璃后，','把尾巴绕过爪尖。店主','悄悄把门又推开一点。'],
 ['给明天的纸条','她在书签背面写下：','下次经过这里，记得','带上相机，还有朋友。'],
 ['迟到的信','小镇最后一班车进站，','邮差跳下来，从雨衣里','取出一封晒干的信。'],
 ['明信片','邮戳模糊了，画上的','花窗依旧清楚。她忽然','想起奶奶种的那盆薄荷。'],
 ['回信','她折好纸，隔着窗问：','明天也能寄信吗？邮差','笑着指了指蓝色信箱。']
];
const headings=novel.map(row=>row[0]);
export const bookName='雨巷来信';
const turnMs=7000;
export const readingAge=(start,now=Date.now())=>Number.isFinite(start)?Math.max(0,now-start)/1000:0;
export const novelIndex=(token,seconds)=>(((parseInt(token?.slice(0,4),16)||0)%2)*3+Math.floor(Math.max(0,seconds||0)*1000/turnMs))%headings.length;
export const novelTitle=(token,age)=>bookName+' · 章节「'+headings[novelIndex(token,age)]+'」';
// A peer can answer between heartbeats. Give it only headings that could
// be visible during the 20-second presence lease, never the book text.
export function chapterStrip(token,start,now){
 const base=start+Math.floor(Math.max(0,now-start)/turnMs)*turnMs;
 return Array.from({length:4},(_,i)=>{
  const at=base+i*turnMs;
  return {at,content:novelTitle(token,readingAge(start,at))};
 });
}
