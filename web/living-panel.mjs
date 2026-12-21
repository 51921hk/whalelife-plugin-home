/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {watchControls} from './watch-controls.mjs';
import {everyActive,awake} from './home-runtime.mjs';
import {clearTalk,cueTalk} from './watch-gesture.mjs';
import {shelfRequest,localMedia} from './living-player.mjs';
import {videoSource} from './device.mjs';
export const groupScreen={name:'',rows:[],status:'群聊服务未连接',version:0};
const $=id=>document.getElementById(id);
const time=t=>Math.floor((t||0)/60)+':'+String(Math.floor(t||0)%60).padStart(2,'0');
export function chooseFilm(items,rng=Math.random){
 const recent=[...items].sort((a,b)=>b.updated-a.updated),last=recent[0];
 const resume=recent.find(i=>i.position>0&&!i.finished);
 const newOnes=items.filter(i=>!i.updated);
 if(resume&&(!newOnes.length||rng()<.65))return {item:resume,reason:'上次看到 '+time(resume.position)+'，想接着看。'};
 if(newOnes.length)return {item:newOnes[Math.floor(rng()*newOnes.length)],reason:'这一集还没看过，想从头看。'};
 return {item:recent.at(-1)||last,reason:'想重温最久没看的那一集。'};
}
export function nextChannels(first,items){
 const key=v=>videoSource(v)?.page,seen=new Set([key(first.source)]);
 const start=items.findIndex(x=>key(x.source)===key(first.source));
 return [...items.slice(start+1),...items.slice(0,start+1)].filter(item=>{
  const page=key(item.source);
  if(!page||seen.has(page))return false;
  seen.add(page);return true;
 });
}
export function livingPanel(primaryResident,tv,scene,house){
 let book={items:[],talk:{enabled:false,mode:'sometimes',seconds:90}},group={},groupToken='',job=null,oldStatus='',end=false;
 let joinRequest=null,watchId='',party='',inviting=false;
 let covered=false,joined=false,lineJob=null,nextLine=0,lastFilm='',savedChoice='',lastSync=0,reading=false;
 const note=msg=>{$('film-note').textContent=msg};
 const groupNote=msg=>{$('group-info').textContent=msg};
 const sight=watchControls(tv,()=>book,b=>{book=b},stopLine);
 const prefs=()=>primaryResident.mediaAvailable(!!group.ready,!!book.items.length||!!tv.lastChannel?.());
 function drawBook(init=false){
  const select=$('film-list'),prev=select.value;select.replaceChildren(...book.items.map(i=>new Option(i.title+(i.episode?' · '+i.episode:'')+(i.finished?' ✓':i.position?' · '+time(i.position):''),i.source)));
  if(book.items.some(i=>i.source===prev))select.value=prev;
  if(!book.items.length)select.add(new Option('还没有节目，请先添加',''));
  $('film-play').disabled=$('film-delete').disabled=select.disabled=!book.items.length;
  sight.draw();
  if(init){if(!$('watch-temporary').checked)$('film-people').value=book.talk.people||'primaryResident';$('film-talk').checked=book.talk.enabled;$('film-freq').value=book.talk.mode;$('film-seconds').value=book.talk.seconds}
  $('film-seconds-label').hidden=book.talk.mode!=='custom';prefs();
 }
 async function readBook(init){book=await shelfRequest();drawBook(init)}
 async function groupReq(c,signal){
  const r=await fetch('/plugins/home/life/home-group',c?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(c),signal}:{cache:'no-store',signal});
  const d=await r.json();if(!r.ok)throw Error(d.error||'群聊暂不可用');return d;
 }
 function showGroup(d,form){
  if(!d.ready){d={...d,last:'',name:'',rows:[]};job?.abort()}
  group=d;prefs();const g=d.prefs;
  groupScreen.status=!d.online?d.reason:!g.enabled?'群聊联动已关闭':!d.ready?'没有获授权的群':d.last||'等待允许的群发来新消息';
  groupScreen.name=d.name||'';groupScreen.rows=d.rows||[];groupScreen.version++;
  groupNote([d.reason,g.enabled?(g.mode==='reply'?'允许自主回复':'只读'):'联动已关',d.last].filter(Boolean).join(' · '));
  if(form){$('group-on').checked=g.enabled;$('group-mode').value=g.mode;$('group-cool').value=g.cooldown;
   $('group-allow').replaceChildren(...d.groups.map(v=>new Option(v.name+' ('+v.id+')',v.id,false,g.allow.includes(v.id))))}
 }
 async function syncGroup(form){try{showGroup(await groupReq(),form)}catch{group={};prefs();groupScreen.rows=[];groupScreen.name='';groupScreen.status='群聊服务未连接';groupScreen.version++;groupNote(groupScreen.status)}}
 function cancelGroup(){job?.abort();if(groupToken)void groupReq({op:'cancel'}).catch(()=>{});groupToken='';job=null;groupScreen.status='群聊已暂停';groupScreen.rows=[];groupScreen.name='';groupScreen.version++}
 $('group-settings').ontoggle=()=>{if($('group-settings').open)void syncGroup(true)};
 $('group-check').onclick=async()=>{
  const id=$('group-allow').value;if(!id){groupNote('请先选中要检查的群。');return}
  $('group-check').disabled=true;
  try{const {remote,count}=await groupReq({op:'probe',group:id});groupNote((remote?'QQ 历史读取成功':'QQ 历史暂不可用，当前仅有实时缓存')+' · '+count+' 条文本 · 不发送消息')}
  catch(e){groupNote(e.message)}finally{$('group-check').disabled=false}
 };
 $('group-save').onclick=async()=>{cancelGroup();try{showGroup(await groupReq({op:'settings',enabled:$('group-on').checked,mode:$('group-mode').value,allow:[...$('group-allow').selectedOptions].map(o=>o.value),cooldown:Number($('group-cool').value)}),true)}catch(e){groupNote(e.message)}};
 const panel=$('tv-dialog');
 panel.addEventListener('home:tv-panel',()=>{$('film-settings').scrollTop=0;note(tv.notice?.()||'');void readBook(true).catch(e=>note(e.message));void tick()});
 panel.addEventListener('close',()=>{if(!panel.matches(':modal'))joinRequest=null});
 $('film-form').onsubmit=async e=>{e.preventDefault();const form=e.currentTarget,file=$('film-file').files[0];
  try{const source=file?'local-video:'+crypto.randomUUID():videoSource($('film-url').value)?.page;if(!source)throw Error('请输入节目地址或选择视频文件');
   let title=$('film-title').value.trim()||file?.name||'',episode=$('film-ep').value,intro=$('film-intro').value;
   if(file)await localMedia(source,file);
   if(!file&&['episode','bili'].includes(videoSource(source).kind)){const r=await fetch('./media-shelf?resolve='+encodeURIComponent(source));if(r.ok){const m=await r.json();if(m.unavailable)throw Error(m.reason);title||=m.title;episode||=m.episode;intro||=m.intro}}
   book=await shelfRequest({op:'add',source,title:title||source,episode,intro});drawBook();$('film-list').value=source;void sight.describeSub();form.reset();$('film-add').open=false;note('已加入片单');
  }catch(e){note(e.message)}
 };
 $('film-delete').onclick=async()=>{
  const source=$('film-list').value,local=source.startsWith('local-video:');
  if(!source)return;
  $('film-delete').disabled=$('film-play').disabled=true;
  try{
   if(local)await tv.forgetLocal(source);
   book=await shelfRequest({op:'remove',source});
   if(local)await Promise.all([localMedia(source,null),localMedia('subs:'+source,null)]);
   note('已移出片单');
  }catch(e){note(e.message)}
  finally{drawBook()}
 };
 $('film-play').onclick=()=>{if($('film-list').value){note('');stopViewing();if(!tv.tune($('film-list').value))note('请先放置一台电视')}};
 let picking=false;
 document.addEventListener('home:choose-film',async e=>{
  const {token,video,event,guest}=e.detail;
  if(picking||primaryResident.media().power)return;
  picking=true;
  try{
   await readBook(false);
   const actor=guest?house?.state():null;
   const day=guest?actor?.plan:primaryResident.agenda();
   if(guest?(!actor?.visible||actor.order?.manual||actor.order?.visit||actor.plan?.active?.token!==token):
    primaryResident.info().intent?.action?.token!==token)return;
   if(!primaryResident.info().autonomous||primaryResident.info().editing||!awake()||document.hidden||covered||end||primaryResident.media().power||panel.matches(':modal'))return;
   if(event&&!day?.events.some(e=>e.id===event&&e.state==='pending'&&(e.video||'')===(video||'')))return;
   const choice=video?{item:{title:video,source:video},reason:'日程指定的节目。'}:chooseFilm(book.items);
   const backup=tv.lastChannel?.();
   if(!choice.item&&backup){
    choice.item={title:'电视上次播放的节目',source:backup};
    choice.reason='片单为空，继续上次的节目。';
   }
   if(!choice.item){note('片单为空，电视也没有可续播的节目。');return}
   const queue=nextChannels(choice.item,book.items);
   savedChoice=choice.item.title+' · '+choice.reason;
   if(tv.tune(choice.item.source,savedChoice,{queue,title:choice.item.title}))note(savedChoice);
  }catch(e){note(e.message)}finally{picking=false}
 });

 const interval=()=>({quiet:Infinity,sometimes:90,often:28,custom:book.talk.seconds})[book.talk.mode];
 function stopLine(){lineJob?.abort();lineJob=null;$('watch-say').querySelector('button').disabled=false;$('watch-status').textContent=''}
 function endConversation(){
  clearTalk();
  stopLine();
  if(watchId)void shelfRequest({op:'watch-leave',watchId}).catch(()=>{});
  watchId='';
 }
 const selectedParty=()=>$('film-people').value||book.talk.people||'primaryResident';
 const includesMain=people=>!!people&&people!=='roommate';
 const includesGuest=people=>!!people&&people!=='primaryResident';
 function leave(){
  const previous=party;
  party='';joined=false;joinRequest=null;
  endConversation();sight.clear();
  if(includesGuest(previous))house?.leaveTV();
  if(includesMain(previous))primaryResident.leaveTV();
  $('watch-chat').hidden=true;scene()?.leaveView();
 }
 function manual(){joinRequest=null;cancelGroup();if(joined)leave()}
 document.addEventListener('home:manual-control',()=>{
  // An independent instruction for the main resident is not a command to the guest.
  if(inviting||party==='roommate'||joinRequest&&selectedParty()==='roommate'){
   cancelGroup();return;
  }
  manual();
 });
 function stopViewing(){joinRequest=null;if(joined)leave()}
 for(const id of ['tv-off','tv-power','tv-camera','view2d'])$(id).addEventListener('click',stopViewing,true);
 $('film-join').onclick=()=>{
  if(joinRequest){joinRequest=null;note('已取消等待');return}
  if(primaryResident.media().state==='playing'){join();return}
  const source=$('film-list').value;
  if(!source){note('请先加入节目或载入视频。');$('film-add').open=true;return}
  if(tv.tune(source)){joinRequest={source,until:Date.now()+30000};note('等待视频开始播放…')}
 };
 function invite(people){
  if(!scene()||primaryResident.info().editing||primaryResident.media().state!=='playing'){
   note('请先结束编辑，并确认视频正在播放。');return false;
  }
  const needGuest=includesGuest(people)&&!includesGuest(party);
  if(needGuest&&!house?.joinTV(true)){
   note('请确认同住者已在家，且能走到客厅沙发。');return false;
  }
  if(includesMain(people)&&!includesMain(party)){
   inviting=true;
   try{
    if(!primaryResident.joinTV()){
     if(needGuest)house.leaveTV();
     note('主住户暂时无法入座，请确认有可用沙发。');return false;
    }
   }finally{inviting=false}
  }
  if(includesMain(party)&&!includesMain(people))primaryResident.leaveTV();
  if(includesGuest(party)&&!includesGuest(people))house.leaveTV();
  party=people;
  endConversation();watchId=crypto.randomUUID();
  $('watch-title').textContent=party==='both'?'和主住户、同住者一起看电视':party==='roommate'?'陪同住者看电视':'陪主住户看电视';
  $('watch-lines').textContent='';nextLine=Date.now()+interval()*1000;
  return true;
 }
 function refreshParty(){
  if(joined&&selectedParty()!==party&&!invite(selectedParty()))leave();
 }
 function join(){
  joinRequest=null;
  if(!invite(selectedParty()))return;
  $('watch-input').placeholder='聊聊正在看的剧情';
  $('watch-input').setAttribute('aria-label','和陪看角色聊剧情');
  $('view3d').click();tv.roomView();scene()?.joinView();joined=true;sight.display(true);lastFilm=tv.describe().source;
  $('home-atmosphere').open=false;$('watch-chat').hidden=false;$('watch-say').hidden=!book.talk.enabled;
 }
 $('watch-leave').onclick=leave;
 const seated=p=>!!(p?.companion&&p.motion==='sit'&&p.transfer>=.9&&!p.leaving);
 function seats(){
  const p=includesMain(party)?primaryResident.sample():null;
  const b=includesGuest(party)?house?.sample():null;
  const roommateSeated=seated(b)&&(party!=='both'||!!p?.support?.id&&b.support?.id===p.support.id);
  const ready=(!includesMain(party)||seated(p))&&(!includesGuest(party)||roommateSeated);
  return {ready,roommateSeated};
 }
 async function talk(text=''){
  if(!joined||!book.talk.enabled||(!text&&book.talk.mode==='quiet')||lineJob)return;
  const m=tv.describe(),people=party,status=$('watch-status'),{ready,roommateSeated}=seats();
  if(m.state!=='playing'||!ready){
   if(text)status.textContent=people==='roommate'?'等同住者坐好、节目开始播放后再发送。':people==='both'?'等两位住户在同一张沙发坐好后再聊。':'等主住户坐好、节目开始播放后再发送。';
   return;
  }
  const ctl=lineJob=new AbortController(),button=$('watch-say').querySelector('button');
  status.textContent=people==='both'?'正在整理画面与台词，等待主住户和同住者接话…':'正在整理画面与台词，等待回复…';button.disabled=true;
  if(text)$('watch-input').value='';
  try{
   const d=await shelfRequest({op:'line',...m,watchId,text,together:true,people,roommateSeated,observation:tv.observation(),transient:$('watch-temporary').checked},ctl.signal);
   if(ctl.signal.aborted||!joined||!book.talk.enabled||tv.describe().source!==m.source||tv.describe().state!=='playing')return;
   sight.seen(d.observation);
   const replies=d.replies||[d],hasLine=replies.some(r=>r.line?.trim());
   if(!hasLine&&(d.busy||d.skipped||d.unavailable||d.offline)){
    if(text&&!$('watch-input').value)$('watch-input').value=text;
    status.textContent=d.offline||d.unavailable?'参与陪看的会话暂不可用，继续本地播放。':d.busy?'另一处陪看正在等回复。':text?'会话或设置已变更，请核对主会话。':'';
    return;
   }
   if(!hasLine){status.textContent='主会话没有返回文字。';return}
   const lines=$('watch-lines');
   cueTalk(replies,'roommate');
   const rows=replies.map(r=>(r.speaker==='roommate'?'同住者':'主住户')+'：'+(r.line||'本次没有收到回复')).join('\n');
   const turn=document.createElement('div');turn.textContent=(text?'你：'+text+'\n':'')+rows;
   lines.append(turn);while(lines.childElementCount>4)lines.firstChild.remove();
   lines.scrollTop=Math.max(0,lines.scrollHeight-turn.offsetHeight);
   status.textContent='';
  }catch{if(!ctl.signal.aborted)status.textContent='未收到主会话回复，请在 WhaleLife 核对。本条不会自动重发。'}
  finally{if(lineJob===ctl){lineJob=null;button.disabled=false;nextLine=Date.now()+interval()*1000}}
 }
 $('watch-temporary').onchange=()=>{
  endConversation();
  if(!$('watch-temporary').checked)$('film-people').value=book.talk.people||'primaryResident';
  refreshParty();
  if(joined&&!watchId){watchId=crypto.randomUUID();$('watch-lines').textContent=''}
 };
 $('watch-say').onsubmit=e=>{e.preventDefault();const t=$('watch-input').value.trim();if(t)void talk(t)};
 for(const id of ['film-people','film-talk','film-freq','film-seconds'])$(id).onchange=async()=>{
  if(id==='film-people'&&$('watch-temporary').checked){
   stopLine();refreshParty();return;
  }
  stopLine();const setting={op:'talk',people:$('watch-temporary').checked?(book.talk.people||'primaryResident'):$('film-people').value,enabled:$('film-talk').checked,mode:$('film-freq').value,seconds:Number($('film-seconds').value)};
  try{book=await shelfRequest(setting);drawBook();refreshParty();nextLine=Date.now()+interval()*1000;$('watch-say').hidden=!book.talk.enabled;if(!book.talk.enabled)$('watch-lines').textContent=''}catch(e){note(e.message);await readBook(true)}
 };
 const states={playing:'正在播放',paused:'已暂停',waiting:'缓冲或等待播放回执',ready:'待播放',idle:'待机 / 选片',off:'关机',ended:'播放完毕',error:'播放失败',browsing:'选片中'};
 async function tick(){
  if(document.hidden||covered||end)return;
  const p=primaryResident.sample(),m=primaryResident.media(),v=tv.describe(),status=(states[m.state]||m.state)+(m.power&&v.source&&v.title?' · '+v.title+(v.episode?' · '+v.episode:''):'')+(['playing','paused'].includes(m.state)?' · '+time(v.time):'');
  if(oldStatus!==status||$('film-state').textContent!==status){oldStatus=status;$('film-state').textContent=status}
  if(joinRequest){
   if(!panel.matches(':modal')||Date.now()>joinRequest.until||m.state==='error'){
    joinRequest=null;note('播放尚未开始，暂未加入陪看。');
   }else if(m.state==='playing'&&v.source===joinRequest.source&&v.state==='playing')join();
  }
  sight.display(joined);
  const label=joinRequest?'取消等待':joined?'继续陪看':'一起看电视';
  if($('film-join').textContent!==label)$('film-join').textContent=label;
  $('film-join').disabled=!!primaryResident.info().editing||m.state==='paused';
  if(joined&&(primaryResident.info().editing||!['playing','waiting'].includes(m.state)||v.source!==lastFilm||
     includesMain(party)&&primaryResident.info().intent?.type!=='watch'||
     includesGuest(party)&&!house?.watchingTV()))leave();
  if(joined&&book.talk.enabled&&Date.now()>=nextLine&&seats().ready){nextLine=Date.now()+interval()*1000;void talk()}
  // Check both trips before the phone/group branch can return early.
  tv.checkAudience(primaryResident.destination(),house?.tvReserved(),joined||!!joinRequest,
   v.state==='idle'&&m.state==='error'?'error':v.state);
  const token=p?.handset==='phoneChat'&&(p.motion==='idle'||p.motion==='sit'&&p.transfer>=.90)&&!p.leaving&&!primaryResident.info().editing&&(!primaryResident.info().intent||primaryResident.info().intent.type==='auto')?p.activityToken:'';
  if(!token||!group.ready){if(groupToken)cancelGroup();if(Date.now()-lastSync>30000&&!reading){lastSync=Date.now();void syncGroup(false)}return}
  if(token!==groupToken){cancelGroup();groupToken=token;lastSync=0}
  if(reading||Date.now()-lastSync<5000)return;
  lastSync=Date.now();reading=true;const ctl=job=new AbortController();
  try{const d=await groupReq({op:'read',token},ctl.signal);if(!ctl.signal.aborted&&groupToken===token)showGroup(d,false)}
  catch{if(!ctl.signal.aborted){cancelGroup();groupNote('群消息暂时不可用')}}finally{reading=false;if(job===ctl)job=null}
 }
 document.addEventListener('home:tv-playback',e=>{if(joined&&e.detail.state!=='playing'){stopLine();sight.clear();if(e.detail.state!=='waiting')leave()}});
 window.addEventListener('home:suspend',manual);
 everyActive(tick,750);void readBook(true).catch(e=>note(e.message));void syncGroup(true);lastSync=Date.now();
 document.addEventListener('visibilitychange',()=>{if(document.hidden)manual()});
 if(window.parent!==window&&typeof IntersectionObserver!=='undefined'){
  new IntersectionObserver(([v])=>{covered=!v.isIntersecting;if(covered)manual()}).observe(document.documentElement);
 }
 window.addEventListener('pagehide',()=>{end=true;manual()});
 window.addEventListener('pageshow',()=>{end=false});
}
