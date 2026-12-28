/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {everyActive,phoneLayout} from './home-runtime.mjs';
import {names} from './wardrobe.mjs';
import {present} from './roommates.mjs';
import {outingAction,requestJournal} from './journal.mjs';

// A locate operation is a one-shot camera move. Only the explicit Back
// button restores the first view, even after several zooms and re-centres.
export function residentLocator({sample,roomName,bookmark,center,zoom,onFinish}){
 const $=id=>document.getElementById(id);
 const phone=matchMedia(phoneLayout);
 const status=$('locate-status'),again=$('locate-again'),back=$('locate-back');
 const label=$('locate-label'),feedback=$('locate-feedback');
 const returned=$('return-view');
 let session=null,mark=null,expiry,returnTimer;
 function clearReturn(){
  if(!returned.textContent)return;
  clearTimeout(returnTimer);
  returned.textContent='';
 }
 // The camera has already been restored. Never intercept the next gesture.
 document.addEventListener('pointerdown',clearReturn,true);
 document.addEventListener('wheel',clearReturn,{capture:true,passive:true});
 document.addEventListener('keydown',clearReturn,true);
 function clearMark(){
  if(!mark)return;
  clearTimeout(expiry);mark=null;
  delete document.body.dataset.recentered;
  label.textContent='重新定位';
  feedback.textContent='';
 }
 function showMark(p){
  // Snapshot only this tap. The camera remains free to move afterwards.
  clearTimeout(expiry);
  mark={x:p.x,z:p.z,room:roomName(p)};
  document.body.dataset.recentered='';
  label.textContent='已居中';
  feedback.textContent=status.textContent+'，已重新居中';
  expiry=setTimeout(clearMark,2000);
 }
 for(const id of ['stage','plan']){
  const surface=$(id);
  surface.addEventListener('pointerdown',clearMark,true);
  surface.addEventListener('wheel',clearMark,{capture:true,passive:true});
 }
 for(const id of ['resident-closet','dialogue-open'])$(id).addEventListener('click',clearMark);
 document.addEventListener('visibilitychange',()=>{if(document.hidden){clearMark();clearReturn()}});
 function refresh(){
  if(!session)return;
  const p=sample(session.guest);
  const available=!!present(p);
  const room=available?roomName(p):'暂不在家';
  const who=session.guest?'同住者':'主住户';
  const summary=who+' · '+room;
  if(status.textContent!==summary)status.textContent=summary;
  if(mark&&(!available||room!==mark.room||Math.hypot(p.x-mark.x,p.z-mark.z)>.45))clearMark();
  const disabled=!available;
  if(again.disabled!==disabled){
   again.disabled=disabled;
   label.textContent=available?'重新定位':'暂不可用';
  }
 }
 function finish(restore=false,focus=true,announce=false){
  if(!session)return;
  clearMark();
  const previous=session;session=null;
  delete document.body.dataset.residentFocus;
  if(restore)previous.restore();
  const mode=onFinish?.();
  if(announce&&phone.matches){
   returned.textContent=mode?'已返回'+mode:'已返回原视角';
   returnTimer=setTimeout(clearReturn,1800);
  }
  if(focus){
   const source=$('resident-locate');
   (previous.guest||source.hidden?$('residents-open'):source).focus({preventScroll:true});
  }
 }
 function locate(p,guest=false){
  clearReturn();
  if(!present(p))return;
  if(!phone.matches){center(p,false);return}
  if(!session){
   const restore=bookmark();
   if(!restore)return;
   session={guest,restore};
  }
  clearMark();
  session.guest=guest;
  document.body.dataset.residentFocus=guest?'guest':'primary';
  center(p,true);refresh();
  back.focus({preventScroll:true});
 }
 again.onclick=()=>{
  if(!session)return;
  const p=sample(session.guest);
  if(!present(p)){refresh();return}
  center(p,true);refresh();
  if(!again.disabled)showMark(p);
 };
 back.onclick=()=>finish(true,true,true);
 $('locate-close').onclick=()=>finish();
 $('locate-minus').onclick=()=>{clearMark();zoom(1/1.2)};
 $('locate-plus').onclick=()=>{clearMark();zoom(1.2)};
 phone.addEventListener('change',()=>{
  clearReturn();
  finish(true,!!document.activeElement?.closest?.('#locate-bar,#locate-adjust'));
 });
 document.addEventListener('keydown',e=>{
  if(!session||e.key!=='Escape'||e.defaultPrevented||e.isComposing||!$('home-chat').hidden||document.querySelector('dialog:modal'))return;
  e.preventDefault();finish(true);
 });
 return {locate,refresh,dismiss:()=>{clearReturn();finish(false,false)}};
}

export function householdPanel(house,primary,locate){
 const $=id=>document.getElementById(id),dialog=$('residents');
 const status=p=>!present(p)?'不在家':p.motion==='walk'?'正在前往'+(p.place||'目的地'):p.label||p.place||'在家';
 let events='',people=[],sending=false,checking=false,nextCheck=0,sequence=0;
 function notice(text){
  $('duo-notice').textContent=text;
  $('duo-notice').hidden=!text;
 }
 // The journal is authoritative for queued departures, return trips and recalls.
 async function trips(action){
  if(sending||!dialog.open||!action&&checking)return;
  const seq=++sequence;
  checking=true;
  if(action){sending=true;notice('正在安排…');update()}
  try{
   const result=await requestJournal(action?.cmd);
   if(seq!==sequence)return;
   people=result.people;
   if(action)notice(action.message);
  }catch(e){
   if(seq!==sequence)return;
   people=[];
   if(action)notice(e.message);
  }finally{
   if(seq===sequence){
    checking=sending=false;nextCheck=Date.now()+3500;update();
   }
  }
 }
 for(const [i,id] of ['main-outing','guest-outing'].entries()){
  $(id).onclick=()=>{
   const action=outingAction(people[i]);
   if(action&&!$(id).disabled)void trips(action);
  };
 }
 function tripButton(i,disabled,visitor){
  const button=$(i?'guest-outing':'main-outing'),person=people[i];
  const phase=person?.journey;
  const label={queued:'等候出门',leaving:'正在出门',outside:person?.street||'外出中',arriving:'正在回家'}[phase];
  const action=outingAction(person);
  const caption=visitor?'做客期间在家活动':action?.label||label||(person?'暂时无法外出':checking?'查看外出状态…':'外出状态暂不可用');
  if(button.textContent!==caption)button.textContent=caption;
  button.disabled=!!(disabled||visitor||!action||sending);
  return label;
 }
 function update(){
  const {cfg,plan,order,error,editing,busy,visible}=house.state();
  const name=id=>cfg?.models?.find(m=>m.id===id)?.name||'大肥鱼';
  const setName=(id,v)=>{if($(id).textContent!==v)$(id).textContent=v};
  setName('primary-name',name(cfg?.avatar));
  setName('guest-name',cfg?.path?name(cfg.path):'同住者');
  if(!dialog.open)return;
  const p=house.sample(),s=primary.preview();
  const home=cfg?.mode==='home',away=!visible,travel=!home&&['arriving','leaving'].includes(cfg?.visit);
  const locked=editing||busy||sending,mainOut=people[0]?.journey||primary.info().intent?.outing,guestOut=people[1]?.journey||order?.outing;
  const mainBusy=!!(locked||!present(s)||mainOut),guestBusy=!!(locked||!present(p)||travel||guestOut);
  const occupied=[s,p].filter((pose,i)=>present(pose)&&!people[i]?.outside).length;
  $('residents-count').textContent=occupied+' 人在家';
  $('duo-main').textContent=tripButton(0,locked,false)||status(s);
  $('guest-state').textContent=tripButton(1,locked||travel||!p,!home)||order?.title||status(p);
  $('main-destination').disabled=$('main-closet').disabled=mainBusy;
  $('main-locate').disabled=!present(s);
  $('guest-locate').disabled=!present(p);
  $('guest-action').disabled=$('guest-go').disabled=$('guest-closet').disabled=guestBusy;
  $('guest-arrange').hidden=!away;
  $('guest-destination').hidden=$('guest-outing').hidden=away;
  const invite=$('guest-visit-line');
  if(away&&invite.parentElement!==$('guest-arrange'))$('guest-arrange').append(invite);
  if(!away&&invite.parentElement===$('guest-arrange'))$('guest-hint').after(invite);
  $('guest-room').textContent=home?'客房 · 常住':travel?'玄关 · 换鞋中':away?'访客 · 未到访':'访客 · 做客中';
  $('guest-error').textContent=error||(editing?'结束装修编辑后可以安排住户活动。':'');
  for(const key of ['home','visit']){
   const btn=$('guest-'+key);
   btn.setAttribute('aria-pressed',String(cfg?.mode===key));
   btn.disabled=!cfg||locked||!!guestOut||cfg.mode===key;
  }
  $('guest-hint').textContent=home?'同住者住在客房，有自己的床位、穿搭和作息。':'邀请后，同住者会从玄关进门，离开时会先去鞋柜换鞋。';
  $('guest-visit-line').hidden=home||!cfg;
  $('guest-duration').hidden=!away;
  if(!home&&!away&&cfg?.leaveAt)$('guest-hint').textContent='同住者计划在 '+new Date(cfg.leaveAt).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'})+' 回家。';
  $('guest-invite').textContent=away?'邀请同住者来做客':cfg?.visit==='leaving'?'正在送同住者回家…':'送同住者回家';
  $('guest-invite').disabled=locked||!!guestOut||cfg?.visit==='leaving';
  $('guest-options').hidden=!p;
  $('guest-date').textContent=plan?.date||'';
  const next=JSON.stringify(plan?.events);
  if(next!==events){
   events=next;
   $('guest-plan').replaceChildren(...(plan?.events||[]).filter(e=>e.state!=='cancelled').map(e=>{
    const li=document.createElement('li');li.textContent=e.at+'　'+e.title+(e.state==='done'?'　✓':e.state==='expired'?'　已过期':'');return li;
   }));
  }
  $('guest-empty').hidden=!!$('guest-plan').children.length;
  $('guest-empty').textContent=away?'同住者还未到家。':'今天还没有安排。';
  if(!p)return;
  const wear=cfg?.path?name(cfg.path):document.documentElement.dataset.guestOriginal==='1'?'大肥鱼 · 原装':[name(cfg?.path),names[p.wear?.outfit],names[p.wear?.shoe]||'赤脚'].filter(Boolean).join(' · ');
  $('guest-wear').textContent='同住者穿搭 · '+wear;
  for(const id of ['duo-sofa','duo-walk','duo-meal','duo-garden','duo-terrace'])$(id).disabled=mainBusy||guestBusy;
  const sleep=$('guest-action').querySelector('[value="sleep"]');sleep.disabled=!home;
  if(!home&&sleep.selected)$('guest-action').value='meet';
 }
 // Only the compact layout filters cards. Live household updates keep
 // ownership of busy, visiting and availability states.
 const body=dialog.querySelector('.duo-body'),social=$('social-toggle');
 function choosePerson(who){
  dialog.dataset.person=who;
  for(const id of ['primary','guest'])$('person-'+id).setAttribute('aria-pressed',String(id===who));
  body.scrollTop=0;
 }
 for(const id of ['primary','guest'])$('person-'+id).onclick=()=>choosePerson(id);
 social.onclick=()=>{
  const show=social.getAttribute('aria-expanded')!=='true';
  social.setAttribute('aria-expanded',String(show));
  if(show)$('duo-social').scrollIntoView({block:'nearest'});
 };
 $('residents-open').onclick=()=>{
  if(dialog.open)return;
  notice('');$('guest-schedule').open=false;
  choosePerson('primary');social.setAttribute('aria-expanded','false');
  dialog.showModal();dialog.scrollTop=body.scrollTop=0;
  if(!sending){people=[];void trips()}
  update();
 };
 $('main-locate').onclick=()=>{dialog.close();$('resident-locate').click()};
 $('main-closet').onclick=()=>{dialog.close();$('resident-closet').click()};
 $('main-plan').onclick=()=>{dialog.close();$('life-open').click()};
 $('guest-schedule').ontoggle=async()=>{
  if(!dialog.open||!$('guest-schedule').open)return;
  await house.sync();
  if(dialog.open)update();
 };
 $('guest-agenda').onclick=()=>{
  // The journal can also jump here without a click on the person switch.
  choosePerson('guest');
  const schedule=$('guest-schedule'),summary=schedule.querySelector('summary');
  schedule.open=true;
  summary.focus({preventScroll:true});
  if(matchMedia(phoneLayout).matches)summary.scrollIntoView({block:'start'});
  else schedule.scrollIntoView({block:'center'});
 };
 $('residents-close').onclick=()=>dialog.close();
 dialog.addEventListener('keydown',e=>e.stopPropagation());
 $('guest-locate').onclick=()=>{const p=house.sample();dialog.close();if(p)locate(p)};
 $('guest-home').onclick=()=>house.mode('home');
 $('guest-visit').onclick=()=>house.mode('visit');
 $('guest-invite').onclick=async()=>{await house.visit(Number($('guest-duration').value));update();if(!house.state().error&&house.sample()){dialog.close();locate(house.sample(),false)}};
 $('guest-go').onclick=()=>{if(house.act($('guest-action').value))dialog.close()};
 $('duo-sofa').onclick=()=>{if(primary.sitSofa()&&house.act('sofa'))dialog.close()};
 $('duo-meal').onclick=()=>{if(primary.dine()&&house.act('meal'))dialog.close()};
 for(const kind of ['garden','terrace'])$('duo-'+kind).onclick=()=>{
  if(primary.go(kind)&&house.act(kind))dialog.close();
 };
 $('duo-walk').onclick=()=>{if(primary.go('kitchen')&&house.act('meet',{x:4.55,z:3.55,label:'一起散步'}))dialog.close()};
 everyActive(()=>{
  if(dialog.open&&!document.hidden&&Date.now()>=nextCheck)void trips();
  update();
 },600);
 return update;
}

