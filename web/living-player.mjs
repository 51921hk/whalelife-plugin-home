/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {watchFrames,recentLines} from './watch-frames.mjs';
import {clientId} from './home-runtime.mjs';
export async function shelfRequest(cmd,signal){
 const r=await fetch('./media-shelf',cmd?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(cmd),keepalive:cmd.op==='progress',signal}:{cache:'no-store',signal});
 const j=await r.json();if(!r.ok)throw Error(j.error||'读取片单失败');return j;
}
let database;
function storage(){
 if(!database)database=new Promise((ok,no)=>{const r=indexedDB.open('whalelife-home-media',1);r.onupgradeneeded=()=>r.result.createObjectStore('files');r.onsuccess=()=>ok(r.result);r.onerror=()=>{database=null;no(r.error)}});
 return database;
}
export async function localMedia(key,file){
 const db=await storage();return new Promise((ok,no)=>{const tx=db.transaction('files',file!==undefined?'readwrite':'readonly');const st=tx.objectStore('files'),req=file===null?st.delete(key):file?st.put(file,key):st.get(key);
 tx.oncomplete=()=>ok(req.result);tx.onerror=()=>no(tx.error);tx.onabort=()=>no(tx.error||Error('本地存储不可用'))});
}
// Persist player intent separately from furniture and from the shelf's periodic
// progress updates. Only the same TV power session AND source may restore it.
const pauseKey='whalelife-home-tv-pause-v1';
export function forgetLocalPause(source){
 if(!source?.startsWith('local-video:'))return;
 try{
  if(JSON.parse(localStorage.getItem(pauseKey))?.source===source)localStorage.removeItem(pauseKey);
 }catch{}
}
export function pauseMemory(session,source){
 const key=pauseKey;
 function read(){
  try{
   const r=JSON.parse(localStorage.getItem(key));
   if(session&&r?.session===session&&r.source===source&&r.paused===true&&Number.isFinite(r.time)&&r.time>=0)return r;
  }catch{}
 }
 return {read,write(time,muted){
  if(session&&Number.isFinite(time)&&time>=0)try{
   localStorage.setItem(key,JSON.stringify({session,source,paused:true,time,muted:!!muted}));
  }catch{}
 },forget(){if(read())try{localStorage.removeItem(key)}catch{}}};
}
export function livingPlayer(screen,publish,status){
 let memory=null,started=false,subtitles=null;
 const ring=watchFrames();
 function observe(on){ring.enable(on);if(on&&observed==='playing')ring.offer(video)}
 function observation(withText=true){
  const snap=ring.read(video,iframe);
  return {...snap,version:1,subtitles:withText?recentLines(video,subtitles):[],subtitleName:subtitles?.name||''};
 }
 function caption(key,value){if(key===source)subtitles=value}
 let watchdog=0,video=null,iframe=null,request=null,objectURL='',source='',lastSave=-1,lastTime=-1,observed='idle',meta={},known=false;
 // Autoplay must not depend on activation surviving a fetch. A failed
 // unmute keeps the picture running and the sound button available.
 let pendingAudio=false;
 function sound(){
  if(!video||video.error||!video.muted||video.paused)return false;
  const v=video;pendingAudio=false;
  v.muted=false;
  if(v.paused&&!v.ended){
   v.muted=true;pendingAudio=true;void v.play().catch(()=>{});
  }
  return !v.muted;
 }
 function unlock(e){
  if(!pendingAudio||!e.isTrusted||e.repeat||e.type==='pointerdown'&&e.pointerType!=='mouse')return;
  if(e.target?.closest?.('video,#tv-audio,#tv-sound,#tv-power,#tv-off'))return;
  sound();
 }
 for(const type of ['pointerdown','touchend','click','keydown'])window.addEventListener(type,unlock,true);
 function picture(){
  const src=video?.currentSrc;
  if(!src||!video.videoWidth||video.error||video.readyState<2)return null;
  return src.startsWith('blob:')||video.crossOrigin==='anonymous'||new URL(src).origin===location.origin?video:null;
 }

 const describe=()=>({source,muted:video?.muted,title:meta.title||'',episode:meta.episode||'',intro:meta.intro||'',time:video?.currentTime||0,duration:video?.duration||0,state:observed,
  cue:Array.from(video?.textTracks||[]).filter(t=>['captions','subtitles'].includes(t.kind)).flatMap(t=>Array.from(t.activeCues||[]).map(c=>c.text)).join(' ').slice(0,400)});
 function signal(next,reason){
  clearTimeout(watchdog);observed=next;
  if(next==='playing')ring.offer(video);else ring.clear();
  publish(next,reason);
  if(next==='playing')watchdog=setTimeout(()=>{if(video&&!video.paused)signal('waiting')},2000);
 }
 // An earlier keepalive request can arrive after 'ended'. Order writes by
 // the player's event sequence, including intentional rewinds and replays.
 const writer=clientId();
 let sequence=0;
 function save(ended=false){
  if(!known||!video?.videoWidth||!Number.isFinite(video.currentTime)||video.currentTime<=0)return;
  lastSave=video.currentTime;
  void shelfRequest({op:'progress',source,position:lastSave,ended,writer,sequence:++sequence}).catch(()=>{});
 }
 function clear(forget=false){
  pendingAudio=false;
  ring.clear();subtitles=null;
  // A pause and pagehide can be in the same turn, before 'pause' is delivered.
  // Never record the pause caused by our own audio teardown.
  if(forget===true)memory?.forget();
  else if(video?.paused&&!video.ended&&!video.error&&video.readyState&&(started||observed==='paused'))
   memory?.write(video.currentTime,video.muted);
  memory=null;started=false;
  request?.abort();request=null;
  if(video){save(video.ended);const old=video;video=null;old.muted=true;old.pause();old.removeAttribute('src');old.load();old.remove()}
  iframe?.remove();iframe=null;if(objectURL){URL.revokeObjectURL(objectURL);objectURL=''}
  if(source)signal('paused');source='';known=false;observed='idle';
 }
 async function load(src,autoplay,restore,session,automatic=false){
  const store=pauseMemory(session,src.page),paused=restore&&store.read();
  if(paused)autoplay=false;
  if(source===src.page&&request&&video&&!video.error){
   if(autoplay&&video.paused){if(automatic){pendingAudio=true;video.muted=true}void video.play().catch(()=>status('请点击播放键开始播放。'))}
   return;
  }
  clear();memory=store;if(!restore)store.forget();source=src.page;observed='waiting';const ctl=request=new AbortController(),id=source;lastTime=-1;lastSave=-1;meta={};
  function official(embed){
   if(ctl.signal.aborted||!embed)return;
   const url=new URL(embed);url.searchParams.set('autoplay',autoplay?'1':'0');if(restore)url.searchParams.set('muted','1');
   iframe=document.createElement('iframe');iframe.title='B 站官方播放器';iframe.allow='autoplay; fullscreen; encrypted-media';iframe.allowFullscreen=true;
   iframe.setAttribute('sandbox','allow-scripts allow-same-origin allow-presentation');iframe.referrerPolicy='strict-origin-when-cross-origin';
   iframe.src=url.href;screen.append(iframe);signal('waiting');status('已切换至官方播放器。暂时无法验证进度，陪看已暂停。');
   watchdog=setTimeout(()=>{if(!ctl.signal.aborted&&iframe){signal('error');status('官方播放器进度不可验证，陪看不可用。可重试或换片。')}},12000);
  }
  try{
   const book=await shelfRequest(null,ctl.signal),item=book.items.find(v=>v.source===id);if(ctl.signal.aborted)return;known=!!item;meta={...item};
   if(src.kind==='local')void localMedia('subs:'+id).then(v=>{if(!ctl.signal.aborted)caption(id,v)}).catch(()=>{});
   let url=src.page,embed=src.embed;
   if(src.kind==='bili'||src.kind==='episode'){
    const r=await fetch('./media-shelf?resolve='+encodeURIComponent(id),{signal:ctl.signal});const data=await r.json();if(ctl.signal.aborted)return;
    if(!r.ok||data.unavailable||(!data.url&&!data.embed))throw Error(data.reason||data.error||'节目暂不可用，请重试或换片。');
    meta={...meta,...data};url=data.url;embed=data.embed;
    if(!url){if(automatic)throw Error('没有可验证的 MP4 视频流');official(embed);return}
   }else if(src.kind==='local'){
    const file=await localMedia(id);if(!file)throw Error('此浏览器没有这份本地视频，请重新添加。');
    if(ctl.signal.aborted)return;url=objectURL=URL.createObjectURL(file);meta.title||=file.name;
   }
   if(ctl.signal.aborted)return;
   const v=video=document.createElement('video');v.controls=true;v.playsInline=true;v.preload=paused?'auto':'metadata';v.muted=paused?paused.muted:automatic||!!restore;
   pendingAudio=!paused&&v.muted&&autoplay;
   async function play(){
    try{await v.play()}
    catch(e){
     if(ctl.signal.aborted||video!==v||v.error)return;
     if(e.name==='NotAllowedError'&&!v.muted){
      v.muted=true;pendingAudio=true;
      try{await v.play();return}catch{if(ctl.signal.aborted||video!==v||v.error)return}
     }
     if(automatic)signal('error','自动起播失败 · '+(e.name||'解码不可用'));
     else status('请点击播放键开始播放。');
    }
   }
   let cors=false;
   if(typeof location!=='undefined'&&/^https?:/.test(url)&&new URL(url).origin!==location.origin){v.crossOrigin='anonymous';cors=true}
   const on=(name,run)=>v.addEventListener(name,()=>{if(video===v&&!ctl.signal.aborted)run()});
   function remember(){
    if(!v.paused||v.ended||v.error)return;
    store.write(v.currentTime,v.muted);signal('paused');save();
   }
   on('pause',remember);
   on('volumechange',()=>{if(!v.muted)pendingAudio=false;screen.dispatchEvent?.(new Event('home:volume'))});
   on('play',()=>{started=true;store.forget();lastTime=-1;signal('waiting')});
   on('ended',()=>{store.forget();signal('ended');save(true)});
   for(const name of ['waiting','stalled','seeking','emptied'])on(name,()=>{
    if(name==='stalled'&&v.readyState>=3)return;
    if(!v.paused||observed!=='paused')signal('waiting');
   });
   on('loadedmetadata',()=>{for(const track of v.textTracks)if(track.mode==='disabled'&&['captions','subtitles'].includes(track.kind))track.mode='hidden';
    if(paused){
     v.currentTime=Number.isFinite(v.duration)?Math.min(paused.time,v.duration):paused.time;
     signal('paused');
    }else if(item?.position>0&&!item.finished&&item.position<v.duration-1)v.currentTime=item.position;
    status(meta.title||'视频已就绪')});
   on('seeked',()=>{lastTime=v.currentTime;if(v.paused&&(started||observed==='paused'))remember()});
   on('timeupdate',()=>{if(v.paused||v.ended||v.seeking||!v.videoWidth||v.readyState<2)return;
    if(v.currentTime>lastTime&&lastTime>=0){signal('playing');if(lastSave<0||Math.abs(v.currentTime-lastSave)>=8)save()}lastTime=v.currentTime});
   on('error',()=>{
    if(cors&&!v.readyState&&!started){
     cors=false;v.removeAttribute('crossorigin');v.src=url;
     if(autoplay)void play();return;
    }
    if(automatic){signal('error','视频载入失败 · '+(v.error?.code||'无法解码'));return}
    signal('error');status('视频无法播放。');if(embed){video=null;v.remove();official(embed)}});
   screen.append(v);v.src=url;
   if(autoplay)await play();
  }catch(e){if(!ctl.signal.aborted){status(e.message);signal('error',e.message)}}
 }
 window.addEventListener('pagehide',clear);
 return {load,clear,describe,observe,observation,caption,picture,sound};
}
