/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {shelves,names,daily} from './wardrobe.mjs';
import {owner,selections,closetSummary,dressingClaim} from './closet-rules.mjs';
import {request} from './household.mjs';
import {checkResident} from './model-rules.mjs';
import {maxModelBytes} from './glb-format.mjs';
import {loadModel,disposeModel} from './glb-model.mjs';
import {prepareRig} from './mixamo.mjs';

export function closetPanel(primary,house,feedback=()=>{},redraw=()=>{},visibleWear=()=>null){
 const $=id=>document.getElementById(id),dialog=$('closet-panel'),list=$('closet-list');
 const status=$('closet-now'),tabbar=$('closet-tabs'),tools=$('closet-tools');
 let guest=false,busy=false,profile=null,stamp='',shelf=0;
 const pending=[null,null];
 function progress(){
  for(const [n,job] of pending.entries()){
   if(!job)continue;
   const other=!!n,who=other?'同住者':'主住户',p=(other?house:primary).sample();
   const order=other?house.state().order:primary.info().intent;
   const mounted=visibleWear(other)?.split('/')[job.tab===2?1:0];
   if(p?.wear?.[job.tab===2?'shoe':'outfit']===job.id&&mounted===String(job.id)){
    feedback(who+' · 已换上'+names[job.id]);pending[n]=null;
   }else if(!p||p.motion==='away'||!job.direct&&(!order||order.item!==job.id)){
    pending[n]=null;
   }else if(job.direct&&Date.now()>job.until)pending[n]=null;
   else if(!job.arrived&&p.kind==='wardrobe'&&p.motion==='idle'){
    job.arrived=true;feedback(who+' · 正在换上'+names[job.id]);
   }
  }
 }
 document.addEventListener('home:wear-visible',update);
 const pick=document.createElement('input'),add=document.createElement('button');
 pick.type='file';pick.accept='.glb';pick.hidden=true;
 add.id='closet-import';add.type='button';add.textContent='导入完整角色 GLB';add.onclick=()=>pick.click();tools.append(pick,add);
 $('closet-rule').textContent='选择带完整 Mixamo 骨架的角色或已穿好服装的整模，最大 64 MiB。切换会重新打开房间。';
 async function task(job){
  if(busy)return;
  busy=add.disabled=true;list.inert=true;
  try{await job()}catch(e){status.textContent=e.message}finally{busy=add.disabled=false;list.inert=false}
 }
 function show(profile){
  const selected=guest?profile.path:profile.avatar;
  list.replaceChildren();
  for(const {id,name} of [{id:'',name:'大肥鱼'},...profile.models.filter(m=>m.enabled!==false)]){
   const row=document.createElement('li'),button=document.createElement('button');
   button.type='button';button.textContent=name;button.className='closet-model';
   button.disabled=id===selected;button.setAttribute('aria-pressed',String(button.disabled));
   if(button.disabled)status.textContent='当前造型 · '+name;
   button.onclick=()=>task(async()=>{
    await request('household',{op:'model',revision:profile.revision,path:id,primary:!guest});
    location.reload();
   });
   row.append(button);list.append(row);
  }
 }
 pick.onchange=()=>task(async()=>{
  const file=pick.files[0];pick.value='';if(!file)return;
  if(file.size>maxModelBytes)throw Error('文件超过 64 MiB。');
  status.textContent='正在检查骨架和贴图…';
  const bytes=await file.arrayBuffer();checkResident(new Uint8Array(bytes));
  const {template}=await loadModel(bytes,{bundledResident:true});
  try{prepareRig(template)}finally{disposeModel(template)}
  const r=await fetch('./avatar?name='+encodeURIComponent(file.name.replace(/\.glb$/i,'')),{
   method:'POST',headers:{'Content-Type':'model/gltf-binary'},body:file,signal:AbortSignal.timeout(60000)});
  const data=await r.json();if(!r.ok)throw Error(data.error);
  profile=data;choose(3);
 });

 const root=document.documentElement.dataset;
 for(const key of ['mainOriginal','guestOriginal'])try{root[key]=localStorage.getItem('home-'+key)||'0'}catch{}
 const key=()=>guest?'guestOriginal':'mainOriginal';
 const original=()=>root[key()]==='1'&&!selected().outfit&&!selected().shoe;
 const mode=document.createElement('button');mode.id='closet-mode';mode.type='button';tools.append(mode);
 function toggle(on){
  root[key()]=on?'1':'0';try{localStorage.setItem('home-'+key(),root[key()])}catch{}
  stamp='';choose(shelf);redraw();
 }
 mode.onclick=()=>{
  if(busy)return;
  toggle(!original());
  status.textContent=original()?'已选择原装外观。':'已启用衣柜换装，点击下方衣物即可换上。';
 };
 const customButton=document.createElement('button');
 customButton.textContent='自定义衣鞋';customButton.type='button';customButton.id='my-wardrobe';
 tools.append(customButton);
 const selected=()=>selections(profile,owner(profile,guest));
 function adoptProfile(next){
  if(!dialog.open||!next||profile&&profile.revision>=next.revision)return;
  profile=next;stamp='';choose(shelf);
 }
 document.addEventListener('home:household-updated',e=>{
  if(profile&&dialog.open)adoptProfile(e.detail);
 });
 async function accept(value){
  profile=value;await house.sync();choose(shelf);
 }
 customButton.onclick=async()=>{
  if(busy)return;
  const {openFittingRoom}=await import('./fitting-room.mjs');
  await openFittingRoom(guest,accept,other=>(other?house:primary).sample()?.wear,visibleWear);
 };
 const tabs=Array.from({length:shelves.length+1},(_,i)=>{
  const tab=document.createElement('button');
  tab.type='button';tab.setAttribute('aria-controls','closet-list');
  const full=document.createElement('span'),short=document.createElement('span');
  short.className='closet-short';tab.append(full,short);
  tab.onclick=()=>{if(!busy){choose(i);list.scrollTop=0}};
  tabbar.append(tab);return tab;
 });
 function describeShelf(tab,i){
  const name=i===0&&guest?'客房衣柜':shelves[i]?.name;
  const label=name?name+' · '+shelves[i].items.length:'角色模型';
  tab.setAttribute('aria-label',label);tab.firstChild.textContent=label;
  tab.lastChild.textContent=name?name.replace('衣柜',''):'模型';
  if(name){
   const count=document.createElement('b');count.textContent=shelves[i].items.length;
   tab.lastChild.append(count);
  }
 }
 const classic=()=>root.classic==='pair'||(!guest&&root.classic==='primary');
 function choose(i){
  if(!profile)return;
  const id=guest?profile.path:profile.avatar;
  const layered=!!profile.models.find(m=>m.id===id)?.fit;
  const custom=!classic()&&!layered&&id;
  shelf=custom?3:i;stamp='';
  if(list.dataset.shelf!==String(shelf))list.scrollTop=0;
  list.dataset.shelf=String(shelf);
  tabs.forEach((t,j)=>{
   describeShelf(t,j);t.hidden=j===3?classic():!!custom;
   t.setAttribute('aria-pressed',String(j===shelf));
  });
  tabbar.parentElement.hidden=false;
  mode.hidden=!!(selected().outfit||selected().shoe)||classic()||layered||shelf===3;add.hidden=shelf!==3;
  mode.textContent=original()?'启用衣柜换装':'穿回原装';
  if(shelf===3){
   $('closet-rule').textContent='导入完整 Mixamo 角色，最大 64 MiB。切换模型后重新打开房间。内置衣物仅适配大肥鱼与兼容的专用骨架。';
   show(profile);update();return;
  }
  update();
 }
 function open(i,other=false){
  if(busy)return;profile=null;shelf=3;guest=other;
  // Reopening to check progress must not cancel the trip just accepted.
  if(!guest&&primary.info().intent?.type!=='wear')primary.interrupt();
  $('closet-heading').textContent=guest?'同住者换装':'主住户换装';
  status.textContent='正在读取衣柜…';$('closet-rule').textContent='';
  tabbar.parentElement.hidden=true;list.replaceChildren();dialog.showModal();
  dialog.scrollTop=0;list.scrollTop=0;
  task(async()=>{const latest=await request('household'),shared=house.state().cfg;
   if(!dialog.open)return;
   profile=shared?.revision>latest.revision?shared:latest;choose(i)});
 }
 $('resident-closet').onclick=()=>open(0);
 $('quick-cabinet').onclick=()=>{
  const btn=$('quick-cabinet');
  open(Math.max(0,primary.info().cabs.findIndex(o=>o?.id===btn.dataset.cabinet)),btn.dataset.guest==='1');
 };
 $('guest-closet').onclick=()=>{$('residents').close();open(0,true)};
 $('closet-close').onclick=()=>dialog.close();
 dialog.addEventListener('keydown',e=>e.stopPropagation());
 function update(){
  if(pending[0]||pending[1])progress();
  const {life,connected,cabs}=primary.info();
  if(!dialog.open||!profile)return;
  const p=guest?house.sample():primary.sample(),wear=p?.wear,today=guest?{}:daily(life),cab=(guest?house.state().cabs:cabs)?.[shelf];
  const pinned=selected(),mounted=visibleWear(guest);
  const reason=shelf===3?'':primary.info().editing?'请先结束家具编辑，再选择衣物。':
   !p||p.motion==='away'?(guest?'同住者不在家，回家后才能换装。':'主住户暂未到家，稍后再试。'):
   guest&&['arriving','leaving'].includes(house.state().cfg?.visit)?'请等同住者进出门后再换装。':
   !cab?'请先摆放'+(guest&&!shelf?'客房衣柜':shelves[shelf].name)+'。':'';
  const currentOrder=guest?house.state().order:primary.info().intent;
  const processing=(currentOrder?.type||currentOrder?.kind)==='wear'&&currentOrder.item!==wear?.outfit&&currentOrder.item!==wear?.shoe?currentOrder.item:null;
  const next=JSON.stringify([profile?.revision,connected,!!p,wear,shelf,cab?.name,today,reason,processing,mounted]);
  if(stamp===next)return;stamp=next;
  status.textContent=closetSummary(profile,guest,mounted,wear,original(),connected);
  if(shelf===3){
   const model=profile.models.find(m=>m.id===(guest?profile.path:profile.avatar));
   status.textContent='当前造型 · '+(model?.name||'大肥鱼')+' · '+status.textContent;
   return;
  }
  $('closet-rule').textContent=reason||'点击整张卡片，住户会走到'+(guest&&!shelf&&cab?.id===cabs?.[0]?.id?'主卧衣柜':guest&&!shelf?'客房衣柜':shelves[shelf].name)+'前'+(shelf===2?'换鞋。':'换装。');
  tabs.forEach((tab,i)=>tab.setAttribute('aria-pressed',String(i===shelf)));
  list.replaceChildren();
  for(const id of shelves[shelf].items){
   const card=document.createElement('li'),img=document.createElement('img'),label=document.createElement('strong');
   const pin=pinned[shelf===2?'shoe':'outfit'];
   const worn=mounted?.split('/')[shelf===2?1:0]===String(id);
   const tag=id===processing?'换装中':worn&&!original()?(connected?'穿着中':'上次穿着'):id===10?'睡前':id===1?'居家':
     id===today.home?'今日居家':[today.out,today.shoes].includes(id)?'今日外出':'';
   card.classList.toggle('worn',worn&&!original());
   img.src='./wardrobe/'+id+'.webp';img.alt='';label.textContent=names[id];
   card.append(img,label);
   if(tag){const marker=document.createElement('span');marker.textContent=tag;card.append(marker)}
   const button=document.createElement('button');button.type='button';button.textContent='换上';
   button.disabled=(worn&&!original()&&!pin)||!!reason||id===processing;
   if(id===processing)button.textContent='换装中';
   if(worn&&!original()&&!pin)button.textContent='已穿上';
   button.setAttribute('aria-label',button.textContent+names[id]);
   card.classList.toggle('selectable',!button.disabled);
   card.onclick=e=>{if(e.target!==button&&!busy&&!button.disabled)button.click()};
   button.onclick=async()=>{
    const actor=guest,tab=shelf,key=owner(profile,actor);
    await task(async()=>{
     status.textContent='正在确认'+names[id]+'…';
     const fresh=await request('household');
     if(!dialog.open||actor!==guest||tab!==shelf)return;
     adoptProfile(fresh);
     if(owner(profile,actor)!==key){status.textContent='住户已切换，请重新选择衣物。';return}
     const claim=dressingClaim(profile,actor,tab);
     const actual=(actor?house.sample():primary.sample())?.wear;
     const direct=!claim&&id===(tab===2?actual?.shoe:actual?.outfit);
     const ok=direct||(actor?await house.wear(tab,id,claim):primary.wear(tab,id,claim));
     if(!ok){
      stamp='';update();
      status.textContent=actor&&house.state().error||'暂时无法换装，请检查住户状态和柜前通道。已保留当前穿搭。';
      return;
     }
     if(original())toggle(false);
     pending[+actor]={tab,id,direct,until:Date.now()+30000};
     const where=actor&&!tab&&house.state().cabs?.[0]?.id!==primary.info().cabs?.[0]?.id?'客房衣柜':shelves[tab].name;
     feedback((actor?'同住者':'主住户')+' · '+(direct?'正在换上':'前往'+where+'换上')+names[id]);
     progress();redraw();dialog.close();
    });
   };
   card.append(button);list.append(card);
  }
 }
 return update;
}
