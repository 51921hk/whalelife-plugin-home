/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {everyActive} from './home-runtime.mjs';
import {names} from './wardrobe.mjs';
import {present} from './roommates.mjs';

export function householdPanel(house,primary,locate){
 const $=id=>document.getElementById(id),dialog=$('residents');
 const status=p=>!present(p)?'不在家':p.motion==='walk'?'正在前往'+(p.place||'目的地'):p.label||p.place||'在家';
 let events='';
 function update(){
  const {cfg,plan,order,error,editing,busy,visible}=house.state();
  const name=id=>cfg?.models?.find(m=>m.id===id)?.name||'大肥鱼';
  const setName=(id,v)=>{if($(id).textContent!==v)$(id).textContent=v};
  setName('primary-name',name(cfg?.avatar));
  setName('guest-name',cfg?.path?name(cfg.path):'同住者');
  if(!dialog.open)return;
  const p=house.sample(),s=primary.preview();
  const home=cfg?.mode==='home',away=!visible,travel=!home&&['arriving','leaving'].includes(cfg?.visit);
  $('residents-count').textContent=([...house.members.values()].filter(m=>present(m.sample())).length)+' 人在家';
  $('duo-main').textContent=status(s);
  $('guest-state').textContent=order?.title||status(p);
  $('guest-room').textContent=home?'客房 · 常住':travel?'玄关 · 换鞋中':away?'访客 · 未到访':'访客 · 做客中';
  $('guest-error').textContent=error||(editing?'结束装修编辑后可以安排住户活动。':'');
  for(const key of ['home','visit']){
   const btn=$('guest-'+key);
   btn.setAttribute('aria-pressed',String(cfg?.mode===key));
   btn.disabled=!cfg||editing||busy||cfg.mode===key;
  }
  $('guest-hint').textContent=home?'同住者住在客房，有自己的床位、穿搭和作息。':'邀请后，同住者会从玄关进门，离开时会先去鞋柜换鞋。';
  $('guest-visit-line').hidden=home||!cfg;
  $('guest-duration').hidden=!away;
  if(!home&&!away&&cfg?.leaveAt)$('guest-hint').textContent='同住者计划在 '+new Date(cfg.leaveAt).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'})+' 回家。';
  $('guest-invite').textContent=away?'邀请同住者来做客':cfg?.visit==='leaving'?'正在送同住者回家…':'送同住者回家';
  $('guest-invite').disabled=busy||editing||cfg?.visit==='leaving';
  $('guest-options').hidden=!p;
  if(!p)return;
  $('guest-wear').textContent=cfg?.path?name(cfg.path):document.documentElement.dataset.guestOriginal==='1'?'大肥鱼 · 原装':[name(cfg?.path),names[p.wear?.outfit],names[p.wear?.shoe]||'赤脚'].filter(Boolean).join(' · ');
  $('guest-date').textContent=plan?.date||'';
  const next=JSON.stringify(plan?.events);
  if(next!==events){
   events=next;
   $('guest-plan').replaceChildren(...(plan?.events||[]).filter(e=>e.state!=='cancelled').map(e=>{
    const li=document.createElement('li');li.textContent=e.at+'　'+e.title+(e.state==='done'?'　✓':e.state==='expired'?'　已过期':'');return li;
   }));
  }
  for(const id of ['guest-closet','guest-go','duo-sofa','duo-walk','duo-meal','duo-garden','duo-terrace'])$(id).disabled=!!(editing||busy||travel);
  const sleep=$('guest-action').querySelector('[value="sleep"]');sleep.disabled=!home;
  if(!home&&sleep.selected)$('guest-action').value='meet';
 }
 $('residents-open').onclick=()=>{dialog.showModal();update()};
 $('residents-close').onclick=()=>dialog.close();
 dialog.addEventListener('keydown',e=>e.stopPropagation());
 $('guest-locate').onclick=()=>{const p=house.sample();dialog.close();if(p)locate(p)};
 $('guest-home').onclick=()=>house.mode('home');
 $('guest-visit').onclick=()=>house.mode('visit');
 $('guest-invite').onclick=async()=>{await house.visit(Number($('guest-duration').value));update();if(!house.state().error&&house.sample()){dialog.close();locate(house.sample())}};
 $('guest-go').onclick=()=>{if(house.act($('guest-action').value))dialog.close()};
 $('duo-sofa').onclick=()=>{if(primary.sitSofa()&&house.act('sofa'))dialog.close()};
 $('duo-meal').onclick=()=>{if(primary.dine()&&house.act('meal'))dialog.close()};
 for(const kind of ['garden','terrace'])$('duo-'+kind).onclick=()=>{
  if(primary.go(kind)&&house.act(kind))dialog.close();
 };
 $('duo-walk').onclick=()=>{if(primary.go('kitchen')&&house.act('meet',{x:4.55,z:3.55,label:'一起散步'}))dialog.close()};
 everyActive(update,600);
 return update;
}

