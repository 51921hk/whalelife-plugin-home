/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {isTelevision,videoSource} from './device.mjs';
import {roomAt,furnishingsForResident} from './resident-path.mjs';
import {activityTarget} from './resident-activity.mjs';
import {reserve} from './roommates.mjs';
import {awake} from './home-runtime.mjs';
import {livingPlayer,forgetLocalPause} from './living-player.mjs';
import {televisionBrowser} from './tv-browse.mjs';
const $=id=>document.getElementById(id);
const homepage='https://www.bilibili.com/';
function searchInput(value){
 const text=value.trim();
 if(!/^https?:\/\//i.test(text))return text.length<=100?{keyword:text,page:1}:null;
 let url;try{url=new URL(text)}catch{return null}
 if(url.username||url.password||url.port)return null;
 if(url.hostname==='www.bilibili.com'&&/^\/(?:zh-(?:Hans|Hant)\/?)?(?:v\/popular\/all\/?)?$/.test(url.pathname))return {keyword:'',page:1};
 if(url.hostname!=='search.bilibili.com'||!/^\/(?:zh-(?:Hans|Hant)\/)?all\/?$/.test(url.pathname))return null;
 const keyword=(url.searchParams.get('keyword')||'').trim(),page=Number(url.searchParams.get('page')||1);
 return keyword.length<=100&&Number.isInteger(page)&&page>=1&&page<=50?{keyword,page}:null;
}
// The room session records who started the programme. Only the checkbox
// writes the durable preference, including when the TV has no session.
export function viewingPolicy(){
 const key='whalelife-home-tv-auto-off-v1',choiceKey='whalelife-home-tv-auto-off-choice-v1';
 function read(k){try{return localStorage.getItem(k)}catch{return null}}
 function readChoice(){
  const v=read(choiceKey);
  return v==='1'?true:v==='0'?false:null;
 }
 let choice=readChoice(),automatic=false,hadViewer=false,deadline=0,reason='';
 const enabled=()=>choice??automatic;
 function reset(){deadline=0;reason=''}
 function restore(id){
  automatic=!!id&&read(key)===id;hadViewer=false;reset();
 }
 function set(id,value,attended=false){
  automatic=!!id&&value;hadViewer=attended;reset();
  try{
   if(automatic)localStorage.setItem(key,id);
   else if(id&&read(key)===id)localStorage.removeItem(key);
  }catch{}
 }
 function choose(value){
  choice=!!value;hadViewer=true;reset();
  try{localStorage.setItem(choiceKey,choice?'1':'0')}catch{}
 }
 function sync(changed,id){
  if(changed===choiceKey||changed===null){choice=readChoice();reset()}
  if(changed===key||changed===null)restore(id);
 }
 // Only check on the existing panel heartbeat. A gap in ticks (hidden tab,
 // sleeping PC) must not count as observed time without a viewer.
 let last=null;
 function due(state,watching,protectedView,now){
  if(last!==null&&(now-last>3000||now<last))reset();
  last=now;
  if(!enabled()||protectedView||state==='paused'){reset();return false}
  const done=state==='ended'||state==='error';
  if(watching&&!done){hadViewer=true;reset();return false}
  const next=done?'finished':state==='playing'?'vacant':'loading';
  if(next!==reason){
   reason=next;
   // Allow the first agenda pulse, both residents' travel and any source
   // retry. After actual attendance only a brief changeover is needed.
   deadline=now+(done?1500:next==='loading'?25000:hadViewer?6000:12000);
  }
  return now>=deadline;
 }
 return {enabled,restore,set,choose,sync,reset,due};
}

// Keep an approach reservation alive even when it starts outside the room.
// An unrelated seat (for example a bedroom desk) cannot keep the TV awake.
export function playerAudience(player,layout,id){
 if(!player?.seat||!['approach','sitting','seated'].includes(player.stage))return false;
 const seat=layout?.items.find(i=>i.id===player.seat),tv=layout?.items.find(i=>i.id===id);
 const area=seat&&roomAt(seat.x,seat.z);
 return !!area&&!!tv&&area===roomAt(tv.x,tv.z);
}
export function television(view){
 const policy=viewingPolicy(),autoOff=$('tv-auto-off');
 let preview=null;
 const dialog=$('tv-dialog'),input=$('tv-source'),screen=$('tv-screen'),remote=$('tv-remote');
 let active='',title='',playing='',mode='video',room=false,framed=false,autoplay=false,fromList=false;
 let suspended=false,session='',startedAt=0,resuming=false,layout=null,waiting=null;
 const browse=televisionBrowser(value=>select(value,true),(url,user)=>{
  if(mode==='web')$('tv-original').href=url;
  if(user)saveMode();
 });
 const playerViewing=()=>playerAudience(view.player?.(),layout,active);
 const send=(type,extra={})=>view.write({type,id:active,session,...extra});
 function showPolicy(){autoOff.disabled=false;autoOff.checked=policy.enabled()}
 window.addEventListener('storage',e=>{
  policy.sync(e.key,session);showPolicy();
 });
 autoOff.onchange=()=>policy.choose(autoOff.checked);
 showPolicy();
 function saveMode(){if(active)send('tv-mode',{mode,keyword:browse.keyword(),page:browse.page()})}
 function rememberFocus(yes){try{if(yes)sessionStorage.setItem('home-tv-focus',session);else sessionStorage.removeItem('home-tv-focus')}catch{}}
 function sceneReady(){
  let remembered='';try{remembered=sessionStorage.getItem('home-tv-focus')}catch{}
  if(room&&!framed&&!view.player?.()&&remembered===session&&view.available()&&view.in3D()){
   framed=true;$('tv-camera').textContent='全屋视角';view.face(active);
  }
 }
 const wide=$('tv-fullscreen'),root=document.documentElement;
 let ownFullscreen=false;
 wide.hidden=!document.fullscreenEnabled;
 function leaveFullscreen(){
  if(ownFullscreen&&document.fullscreenElement===root)void document.exitFullscreen().catch(()=>{});
 }
 wide.onclick=async()=>{
  if(ownFullscreen&&document.fullscreenElement===root){leaveFullscreen();return}
  try{await root.requestFullscreen();ownFullscreen=true;wide.textContent='退出全屏';if(!dialog.open||room)leaveFullscreen()}
  catch{$('tv-status').textContent='当前窗口无法进入全屏。'}
 };
 document.addEventListener('fullscreenchange',()=>{
  if(document.fullscreenElement!==root){ownFullscreen=false;wide.textContent='全屏'}
 });
 function signal(action,id){dialog.dispatchEvent(new CustomEvent('home:furniture-action',{bubbles:true,detail:{action,itemId:id}}))}
 let run=null,lastFailure='';
 const buttons=[$('tv-sound'),$('tv-audio')];
 function audioButton(){
  const muted=player.describe().muted===true;
  for(const b of buttons)b.hidden=!active||mode!=='video'||!muted;
 }
 for(const b of buttons)b.onclick=()=>{player.sound();audioButton()};
 function cancelRun(){
  if(run)clearTimeout(run.timer);
  run=null;
 }
 function arm(deadline){
  if(!run||run.timer||suspended||document.hidden)return;
  const r=run;
  r.timer=setTimeout(()=>{if(run===r)failed('等待真实画面超时')},deadline);
 }
 function failed(reason){
  const r=run;if(!r||r.switching||!active||!awake()||suspended||document.hidden)return;
  clearTimeout(r.timer);r.timer=0;r.switching=true;
  const name=r.title||'当前节目';
  const target=r.queue.shift();
  lastFailure=name+' · '+reason.replace(/[。！]+$/,'')+(target?'，已换到 '+target.title:'，片单没有其他可播放源。');
  $('film-note').textContent=lastFailure;
  $('tv-status').textContent=lastFailure;
  document.dispatchEvent(new CustomEvent('home:tv-source-failed',{detail:{source:playing,reason,next:target?.source||''}}));
  if(!target){
   cancelRun();player.clear(true);observed('error');
   $('tv-empty').hidden=false;$('tv-empty').textContent=lastFailure;
   $('tv-expand').textContent='换片 · 电视面板';
   return;
  }
  queueMicrotask(()=>{
   if(run!==r||suspended||!awake()||!active||document.hidden)return;
   player.clear(true);r.switching=false;r.title=target.title;
   select(target.source,false,true);
   $('tv-status').textContent=lastFailure;
  });
 }

 function observed(state,reason){
  audioButton();
  if(run&&active&&!suspended&&!run.switching&&player.describe().source===playing){
   if(state==='waiting')arm(18000);
   else {clearTimeout(run.timer);run.timer=0}
   if(state==='error'){failed(reason||'没有收到视频画面');return}
   if(state==='ended')cancelRun();
  }
  if(!active||mode!=='video'||!playing)return;
  document.dispatchEvent(new CustomEvent('home:tv-playback',{detail:{id:active,session,video:playing,state}}));
 }
 const player=livingPlayer(screen,observed,msg=>{$('tv-status').textContent=msg});
 screen.addEventListener('home:volume',audioButton);
 // An already-on TV can be restored well before the room has rendered.
 // Coalesce those requests. Only the current owner and latest channel may
 // start the decoder or the watchdog after the loading curtain is gone.
 let deferred=false;
 window.addEventListener('home:ready',()=>{if(deferred&&active)navigate()});
 function navigate(){
  deferred=false;
  if(!awake()||suspended||document.hidden)return;
  const web=mode==='web',video=videoSource(playing);
  screen.toggleAttribute('data-browsing',web);$('tv-browse').hidden=!web;$('tv-empty').hidden=web||!!video;
  const external=video&&video.kind!=='local'?video.page:null;
  $('tv-original').hidden=!web&&!external;$('tv-original').href=web?browse.pageUrl():external||homepage;
  if(web||!video){player.clear();if(web)browse.enter();return}
  if((run||resuming)&&document.documentElement?.dataset?.homeState==='loading'){
   deferred=true;return;
  }
  if(run)arm(18000);
  void player.load(video,autoplay,resuming,session,!!run);
 }
 function content(next){
  mode=next;showPolicy();const web=mode==='web';
  $('tv-video').setAttribute('aria-pressed',String(!web));$('tv-web').setAttribute('aria-pressed',String(web));
  $('tv-web').textContent=!web&&fromList?'返回选片':'逛 B 站';
  $('tv-form').querySelector('label').textContent=web?'搜索 B 站视频':'视频地址、番剧链接或 BV 号';
  input.placeholder=web?'输入关键词，或粘贴视频链接直接播放':'BV… 或 bilibili.com/video/…';
  input.value=web?browse.keyword():playing.startsWith('local-video:')?'':playing;$('tv-load').textContent=web?'搜索':'载入视频';
  $('tv-status').textContent='';navigate();$('tv-close').textContent='收起到电视';
 }
 function select(value,viaList,auto=false){
  if(!auto){cancelRun();lastFailure=""}
  const video=videoSource(value);if(!video){$('tv-status').textContent='请输入可播放的视频直链、番剧链接或 BV 号。';input.focus();return}
  if(!active&&!startPreview(true))return;
  if(!auto)policy.set(session,false,true);
  else policy.reset();
  $('tv-expand').textContent='电视面板';fromList=viaList;playing=video.page;autoplay=true;resuming=false;startedAt=Date.now();content('video');
  send('tv-tune',{video:playing});
 }
 function project(panel,interactive){
  if(!room)return;
  screen.style.visibility=panel?'visible':'hidden';
  dialog.toggleAttribute('data-interactive',!!panel&&interactive);
  if(panel){screen.style.width=panel.w+'px';screen.style.height=panel.h+'px';screen.style.transform=panel.transform}
 }
 function powerOff(publish=true){
  $('tv-expand').textContent='电视面板';
  if(!active)return;
  policy.set(session,false);
  deferred=false;cancelRun();lastFailure='';player.clear(true);audioButton();if(publish)send('tv-off');rememberFocus(false);
  leaveFullscreen();const id=active;active='';session='';waiting=null;room=false;framed=false;browse.reset();showPolicy();
  screen.removeAttribute('style');dialog.removeAttribute('data-room');dialog.removeAttribute('data-interactive');
  remote.hidden=true;if(dialog.open)dialog.close();view.restore();signal('tv-close',id);
 }
 function checkAudience(main,guest,joined,state){
  if(!active||!policy.enabled()||!playing||mode!=='video')return;
  // A real seat reservation protects the walk to the sofa. Sitting there
  // with a phone or simply passing through the living room does not.
  const watching=!!(main?.watchTV&&main.support&&!main.blocked&&!main.noSeat)||guest||playerViewing();
  const held=joined||!room||framed||dialog.matches(':modal')||suspended||!awake()||
   document.hidden||document.documentElement.dataset.homeState!=='ready'||deferred||run?.switching;
  if(policy.due(state,watching,held,performance.now())){
   const failure=state==='error'?lastFailure:'';
   powerOff();
   if(failure)lastFailure=failure;
  }
 }
 let seatCount;
 function residentSeats(){
  if(!layout)return;
  if(seatCount==null){
   const objects=furnishingsForResident(layout),life={activityKind:'tv',televisionId:active||preview};
   const goal=activityTarget(life,objects);
   seatCount=!goal.support?0:reserve('primary',goal,life,objects,[])?.sharedSeat?2:1;
  }
  return seatCount;
 }
 function syncPanel(){
  showPolicy();
  $('tv-power').textContent=active?'关机':'开机';
  $('tv-power').setAttribute('aria-pressed',String(!!active));
  $('tv-close').textContent=active?'收起到电视':'关闭面板';
  const sitting=!!view.player?.()?.seat;
  $('tv-sit').disabled=!active||!view.sit||sitting||!!view.editing?.();
  $('tv-sit').textContent=sitting?'我已选座':'我坐下看';
  $('tv-sit').title=sitting?'已选择座位':view.editing?.()?'结束编辑后可以入座':!active?'开启电视后可以入座':'我坐到电视旁的沙发上';
  $('tv-empty').textContent=active?'选择视频后在这里观看':'电视已关机，选择节目即可播放';
  dialog.toggleAttribute('data-off',!active);
  if(!active)$('film-state').textContent='关机';
 }
 function inspect(item,asset){
  if(active===item.id){expand();return}
  if(active)powerOff();
  preview=item.id;title=asset.name;playing='';fromList=false;content('video');expand();
 }
 function startPreview(standby=false){
  const item=layout?.items.find(i=>i.id===preview),asset=layout?.assets.find(a=>a.id===item?.assetId);
  if(!item||!asset||!isTelevision(item,asset))return false;
  open(item,asset,standby);return true;
 }
 function open(item,asset,standby=false,automatic=false){
  if(active===item.id){expand();return}
  if(active)powerOff(false);
  preview=null;waiting=null;active=item.id;session=Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
  policy.set(session,automatic,!automatic);
  title=asset.name;playing=standby?'':item.video||'';autoplay=!!playing;resuming=false;startedAt=Date.now();fromList=false;
  content('video');
  if(automatic){
   room=true;framed=false;rememberFocus(false);dialog.setAttribute('data-room','');
   project(null,false);dialog.show();remote.hidden=false;$('tv-camera').textContent='正对电视';
   if(dialog.contains(document.activeElement))document.activeElement?.blur?.();
  }else expand();
  signal('tv-open',active);send('tv-open',{standby});
 }
 function expand(){
  syncPanel();
  if(dialog.open&&!room)return;
  if(dialog.open)dialog.close();
  if(active)rememberFocus(!view.player?.());
  room=false;remote.hidden=true;dialog.removeAttribute('data-room');dialog.removeAttribute('data-interactive');
  screen.removeAttribute('style');$('tv-name').textContent=title;dialog.showModal();dialog.dispatchEvent(new Event('home:tv-panel'));
 }
 function dock(){
  if(room)return;
  if(!active){preview=null;leaveFullscreen();dialog.close();return}
  leaveFullscreen();dialog.close();room=true;framed=!view.player?.()&&view.available();rememberFocus(framed);dialog.setAttribute('data-room','');project(null,false);
  dialog.show();if(dialog.contains(document.activeElement))document.activeElement?.blur?.();
  remote.hidden=false;
  if(!view.player?.())$('tv-camera').textContent=framed?'全屋视角':'正对电视';
  if(framed||playerViewing())view.face(active);
 }
 dialog.addEventListener('cancel',e=>{e.preventDefault();dock()});
 $('tv-sit').onclick=()=>{
  if(!active)return;
  const reason=view.sit(active);
  if(reason){$('tv-status').textContent=reason;return}
  dock();
 };
 $('tv-close').onclick=dock;$('tv-off').onclick=()=>powerOff();
 $('tv-power').onclick=()=>{
  if(!active){startPreview();return}
  const item=layout.items.find(i=>i.id===active),asset=layout.assets.find(a=>a.id===item?.assetId);
  powerOff();if(item&&asset)inspect(item,asset);
 };
 screen.addEventListener('click',e=>{if(room&&e.target===screen&&mode==='video')expand()});
 $('tv-expand').onclick=expand;
 $('tv-camera').onclick=()=>{
  if(view.player?.()){
   if(playerViewing())view.face(active,true);
   else view.feedback?.('请先在电视所在房间坐下，再正对电视。');
   return;
  }
  if(framed){framed=false;view.restore()}else{framed=true;view.face(active)}
  rememberFocus(framed);$('tv-camera').textContent=framed?'全屋视角':'正对电视';
 };
 function userMode(next){
  cancelRun();lastFailure="";
  if(next===mode)return;
  if(!active&&!startPreview(true))return;
  policy.set(session,false);resuming=false;content(next);saveMode();
 }
 $('tv-video').onclick=()=>userMode('video');$('tv-web').onclick=()=>userMode('web');
 $('tv-form').onsubmit=e=>{
  e.preventDefault();
  if(mode==='video'||videoSource(input.value)){void select(input.value,mode==='web');return}
  const query=searchInput(input.value);
  if(!query){$('tv-status').textContent='可输入最多 100 字的关键词、BV 号或 B 站视频链接。';return}
  $('tv-status').textContent='';input.value=query.keyword;browse.search(query.keyword,query.page);
 };
 function restore(state){
  waiting=state;
  if(!state){if(active)powerOff(false);return}
  const item=layout?.items.find(i=>i.id===state.id),asset=layout?.assets.find(a=>a.id===item?.assetId);
  if(!item||!asset)return;
  const different=active!==state.id||session!==state.session,changed=playing!==state.video||mode!==state.mode;
  if(different&&active)powerOff(false);
  const inPanel=preview&&dialog.matches(':modal');preview=null;
  waiting=null;active=state.id;session=state.session;title=asset.name;startedAt=state.startedAt;
  if(different||changed){
   policy.restore(session);
   if(!state.video&&playing.startsWith('local-video:'))player.clear(true);
   cancelRun();lastFailure='';playing=state.video;resuming=true;autoplay=true;
   if(state.mode==='web')browse.restore(state.keyword,state.page);
   content(state.mode);
  }else if(mode==='web'&&(browse.keyword()!==state.keyword||browse.page()!==state.page)){browse.restore(state.keyword,state.page);input.value=state.keyword}
  if(inPanel){syncPanel();$('tv-name').textContent=title;signal('tv-open',active);return}
  if(different){
   room=true;framed=false;dialog.setAttribute('data-room','');project(null,false);dialog.show();
   remote.hidden=false;$('tv-camera').textContent='正对电视';signal('tv-open',active);sceneReady();
  }
 }
 let pageLeft=false,covered=false,asleep=false;
 function visibility(){
  const next=asleep||!awake()||pageLeft||covered||document.hidden;if(suspended===next)return;
  suspended=next;policy.reset();
  if(!suspended&&active)showPolicy();
  if(suspended){if(run){clearTimeout(run.timer);run.timer=0}player.clear();audioButton()}else if(active){resuming=true;navigate()}
 }
 window.addEventListener('home:suspend',()=>{asleep=true;visibility()});
 window.addEventListener('home:resume',()=>{asleep=false;visibility()});
 document.addEventListener('visibilitychange',visibility);
 window.addEventListener('pagehide',()=>{pageLeft=true;visibility()});
 window.addEventListener('pageshow',()=>{pageLeft=false;visibility();if(active&&!suspended&&!player.describe().source)navigate()});
 // The shell can also hide the extension iframe without hiding the browser tab.
 if(window.parent!==window&&typeof IntersectionObserver!=='undefined'){
  new IntersectionObserver(([v])=>{covered=!v.isIntersecting;visibility()}).observe(document.documentElement);
 }
 return {
  async forgetLocal(video){
   if(videoSource(video)?.kind!=='local')throw Error('本地视频编号无效。');
   if(!await send('tv-forget-local',{video}))throw Error('电视状态未同步，已保留本地视频。');
   if(layout)for(const item of layout.items)if(item.video===video)delete item.video;
   if(playing===video){
    cancelRun();deferred=false;player.clear(true);playing='';autoplay=resuming=false;
    if(active&&mode==='video')content('video');
   }
   forgetLocalPause(video);
  },
  playerViewing,checkAudience,describe:player.describe,observe:player.observe,observation:player.observation,caption:player.caption,restore,sceneReady,
  picture:player.picture,notice:()=>lastFailure,residentSeats,
  lastChannel(){
   const item=layout?.items.find(i=>isTelevision(i,layout.assets.find(a=>a.id===i.assetId)||{name:''}));
   const src=videoSource(item?.video);
   return ['bili','episode'].includes(src?.kind)?src.page:'';
  },
  tune(value,reason,automatic){
   if(automatic&&(active||dialog.open||suspended||!awake()||document.hidden))return false;
   if(!automatic&&!active&&preview){if(!startPreview(true))return false;select(value,false);return true}
   const item=active?layout?.items.find(i=>i.id===active):layout?.items.find(i=>isTelevision(i,layout.assets.find(a=>a.id===i.assetId)||{name:''}));
   if(!item)return false;
   if(!active){const asset=layout.assets.find(a=>a.id===item.assetId);open(item,asset,true,!!automatic);if(!automatic){dock();this.roomView()}}
   if(automatic){lastFailure='';run={...automatic,timer:0,switching:false}}
   select(value,false,!!automatic);if(reason)$('tv-status').textContent=reason;return true;
  },
  roomView(){if(!room&&active)dock();if(framed){framed=false;rememberFocus(false);view.restore();$('tv-camera').textContent='正对电视'}},

  open,inspect,
  roomId:()=>room?active:'',project,
  leaveFocus(){
   if(!framed)return;
   framed=false;rememberFocus(false);view.restore();$('tv-camera').textContent='正对电视';
  },
  sync(next){
   layout=next;seatCount=undefined;
   if(preview&&!layout.items.some(i=>i.id===preview&&isTelevision(i,layout.assets.find(a=>a.id===i.assetId)||{name:''})))dock();
   if(waiting){restore(waiting);return}
   if(!active)return;
   const item=layout.items.find(i=>i.id===active),asset=layout.assets.find(a=>a.id===item?.assetId);
   if(!item||!asset||!isTelevision(item,asset))powerOff(false);
  }
 };
}
