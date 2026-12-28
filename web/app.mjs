/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {firstSettings} from './display-model.mjs';
import {textureSetting} from './model-cache.mjs';
import {awake,everyActive,progress,reveal,checkpoint,phoneLayout} from './home-runtime.mjs';
import {permissionControls,setupStudio} from './permissions.mjs';
import {touchPanel} from './touch-panel.mjs';
import {weatherPanel} from './weather-panel.mjs';
import {roomName as playerRoom} from './first-walk.mjs';
import {installDialogue} from './dialogue.mjs';
import {installDrinks} from './drink-panel.mjs';
import {installJournal} from './journal.mjs';
import {stateClient,movementLabel,planPoint} from './home-state.mjs';
import {circuitPanel} from './home-circuits.mjs';
import {livingPanel} from './living-panel.mjs';
import {agendaPanel} from './agenda-panel.mjs';
import {windowPanel} from "./window-panel.mjs";
import {zoneOf,defaultLook,normalizeLook,rooms,area,doorLeaves,openDoorsFromHash,doorHash} from './house.mjs';
import {resident,drawResidentOnPlan} from './resident.mjs';
import {roomLive} from './room-live.mjs';
import {materialPanel} from './material-panel.mjs';
import {furniture} from './furniture.mjs';
import {renderPlan,drawPlanFurniture,enablePlanDrag,planZoom,planPositionPicker} from './plan.mjs';

const $=id=>document.getElementById(id);
const entryDiningArea=rooms.filter(room=>room.id==='foyer'||room.id==='dining').reduce((sum,room)=>sum+area(room),0);
$('caption').textContent='两室一厅一厨一卫 · 玄关与餐厅约 '+entryDiningArea.toFixed(1)+' ㎡';
const glass=$('glass-style'),glassKey='whalelife-home-glass-v1';
// Mobile previews use the same change handlers and preferences as the desktop selects.
function displayChoices(select,group){
 const choices=[...group.querySelectorAll('button[data-value]')];
 for(const button of choices)button.onclick=()=>{
  if(select.disabled||select.value===button.dataset.value)return;
  select.value=button.dataset.value;
  select.dispatchEvent(new Event('change',{bubbles:true}));
 };
 return ()=>{
  for(const button of choices){
   const active=String(button.dataset.value===select.value);
   if(button.getAttribute('aria-pressed')!==active)button.setAttribute('aria-pressed',active);
  }
 };
}
const syncGlassChoices=displayChoices(glass,$('glass-choices'));
const syncWallChoices=displayChoices($('wallmode'),$('wall-choices'));
function applyGlass(value){
 glass.value=['liquid','frost'].includes(value)?value:'auto';
 document.body.dataset.glass=glass.value;syncGlassChoices();
}
try{applyGlass(localStorage.getItem(glassKey))}catch{applyGlass('auto')}
glass.onchange=()=>{applyGlass(glass.value);try{localStorage.setItem(glassKey,glass.value)}catch{}};
window.addEventListener('storage',e=>{if(e.key===glassKey)applyGlass(e.newValue)});
const params=new URLSearchParams(location.hash.slice(1));
let pref={};try{pref=JSON.parse(localStorage.getItem('whalelife-home-view')||'{}')||{}}catch{}
let view=(params.get('view')??pref.view)==='2d'?'2d':'3d',opened=new Set(),roomReady=false;
function rememberView(){try{localStorage.setItem('whalelife-home-view',JSON.stringify({view,wall:$('wallmode').value}))}catch{}}
let look=defaultLook(), revision=-1, scene=null, graphicsNotice='', readNotice='';
if((params.get('wall')??pref.wall)==='cut') $('wallmode').value='cut';
let savingSurface=false,choosing=false;
const displayMaterials=materialPanel(changeSurface);

function anchorPlan(){
 if(view!=='2d'||$('quick-turn').hidden)return;
 const rect=$('plan').querySelector('[data-item="'+furnishings.model().selected+'"]')?.getBoundingClientRect();
 if(rect)furnishings.anchor(rect.left+rect.width/2,rect.top);
}
let residentTimer;
import {closetPanel} from './closet-panel.mjs';
import {socialPanel} from './bridge-panel.mjs';
import {household} from './household.mjs';
import {householdPanel,residentLocator} from './household-panel.mjs';
const primaryResident=resident(refreshResident);
const house=household(primaryResident,refreshResident);
const social=socialPanel(house);
const climate=weatherPanel(()=>scene);
permissionControls();
touchPanel();
setupStudio();

// Reuse the real commands so links, dialog openers and camera shortcuts
// keep their listeners and state when the viewport changes.
function setupMobileMenus(){
 const narrow=matchMedia(phoneLayout);
 const views={button:$('view-switch'),panel:$('view-options')};
 const more={button:$('home-more'),panel:$('home-more-panel')};
 const menus=[views,more];
 const foot=document.querySelector('.stage-foot');
 // Nearby actions and live notices can add rows while More is open.
 // Limit its own scroller to the space above the visible camera controls.
 function fitMore(){
  if(!expanded(more))return;
  const {top}=foot.getBoundingClientRect();
  const gap=top-more.panel.getBoundingClientRect().top-8;
  if(foot.offsetHeight&&getComputedStyle(foot).visibility==='visible'&&gap>0){
   more.panel.style.setProperty('--more-space',Math.floor(gap)+'px');
  }else more.panel.style.removeProperty('--more-space');
 }
 const moreSize=new ResizeObserver(fitMore);
 // Keep live notices readable when the phone menu covers the corner of the room.
 const notice=$('message'),noticeHome=notice.parentElement;
 const expanded=menu=>menu.button.getAttribute('aria-expanded')==='true';
 const contains=(menu,target)=>menu.button.contains(target)||menu.panel.contains(target);
 function close(menu,restore=false){
  if(!expanded(menu))return;
  if(menu===more){
   moreSize.disconnect();window.removeEventListener('resize',fitMore);
   more.panel.style.removeProperty('--more-space');
   noticeHome.append(notice);
  }
  menu.button.setAttribute('aria-expanded','false');
  if(restore)menu.button.focus({preventScroll:true});
 }
 function open(menu){
  if(!narrow.matches)return;
  for(const other of menus)if(other!==menu)close(other);
  $('first-options').open=$('home-atmosphere').open=false;
  if(menu===more)more.panel.append(notice);
  menu.button.setAttribute('aria-expanded','true');
  if(menu===more){
   moreSize.observe(foot);window.addEventListener('resize',fitMore);fitMore();
  }
  menu.panel.scrollTop=0;
 }
 function arrange(){
  const focused=document.activeElement;
  const hidden=menus.find(menu=>menu.panel.contains(focused));
  for(const menu of menus)close(menu);
  if(narrow.matches){
   // Anchor temporary dialogue above the controls, including wrapped rows.
   foot.append($('duo-lines'));
   const sync=$('more-sync');
   sync.before($('journal-open'),$('settings'),$('pop'));
   sync.append($('status'));
   if(hidden||more.panel.contains(focused))(hidden||more).button.focus({preventScroll:true});
  }else{
   $('watch-chat').before($('duo-lines'));
   if(more.panel.contains($('status'))){
    $('residents-open').before($('status'));
    $('life-open').before($('journal-open'));
    more.button.before($('settings'),$('pop'));
   }
   if(focused===more.button)$('journal-open').focus({preventScroll:true});
   if(focused===views.button)$(views.button.dataset.mode).focus({preventScroll:true});
  }
 }
 arrange();
 narrow.addEventListener('change',arrange);
 for(const menu of menus){
  menu.button.onclick=()=>expanded(menu)?close(menu):open(menu);
 }
 // Return focus before opening a dialog, so closing it goes back to More.
 more.panel.addEventListener('click',e=>{
  if(e.target.closest('button,a'))close(more,true);
 },true);
 views.panel.addEventListener('click',e=>{
  if(e.target.closest('button:enabled'))close(views,views.panel.contains(document.activeElement));
 });
 function leave(e){
  for(const menu of menus)if(expanded(menu)&&!contains(menu,e.target))close(menu);
 }
 document.addEventListener('pointerdown',leave,true);
 document.addEventListener('focusin',leave);
 window.addEventListener('keydown',e=>{
  if(!narrow.matches||e.defaultPrevented||e.isComposing)return;
  const escape=e.key==='Escape';
  if(!escape&&!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return;
  const menu=menus.find(m=>escape?expanded(m):contains(m,e.target));
  if(!menu||document.querySelector('dialog:modal'))return;
  e.preventDefault();e.stopPropagation();
  if(escape){close(menu,true);return}
  const items=[...menu.panel.querySelectorAll('button:enabled,a[href]')],i=items.indexOf(e.target);
  if(!items.length)return;
  if(!expanded(menu))open(menu);
  const last=items.length-1;
  const next=e.key==='Home'?0:e.key==='End'?last:e.key==='ArrowUp'?(i<=0?last:i-1):(i+1)%items.length;
  items[next].focus();
 },true);
 window.addEventListener('home:suspend',()=>menus.forEach(menu=>close(menu)));
 return button=>{
  if(views.button.dataset.mode===button.id)return;
  const label=button.textContent.trim();
  $('view-current').textContent=label;
  views.button.dataset.mode=button.id;
  views.button.setAttribute('aria-label','切换视角，当前为'+label);
  close(views);
 };
}
const syncViewPicker=setupMobileMenus();
const lights=circuitPanel(op=>live.send(op),()=>{scene?.tick();if(view==='2d')lights.evaluate(primaryResident.sample(),primaryResident.media().state==='playing',true)},()=>[house.modelError?null:house.sample(),scene?.player]);
// Mobile and desktop share one set of live lighting and weather controls.
const atmosphereMenu=$('home-atmosphere'),atmoScroll=atmosphereMenu.querySelector('.atmo-content');
const atmoPages=[$('atmo-weather'),$('atmo-light')];
for(const current of atmoPages)current.onclick=()=>{
 for(const button of atmoPages)button.setAttribute('aria-pressed',String(button===current));
 atmoScroll.scrollTop=0;
};
function closeAtmosphere(){
 atmosphereMenu.open=false;
 atmosphereMenu.querySelector('summary').focus({preventScroll:true});
}
$('atmo-close').onclick=closeAtmosphere;
atmosphereMenu.addEventListener('toggle',()=>{
 if(atmosphereMenu.open)atmoScroll.scrollTop=0;
 lights.evaluate(primaryResident.sample(),primaryResident.media().state==='playing',true);
});
everyActive(()=>{if(!document.hidden&&view==='2d')lights.evaluate(sampleHome(),primaryResident.media().state==='playing')},100);
const prefKeys={period:'home-light-period-v1',lamps:'home-lamps-v1',routine:'home-autonomy-v1'};
function loadAtmosphere(){
 const read=k=>{try{return localStorage.getItem(prefKeys[k])}catch{return null}};
 const period=read('period'),lamps=read('lamps');
 $('home-period').value=['dawn','afternoon','dusk','night'].includes(period)?period:'real';
 $('home-lamps').value=['on','off'].includes(lamps)?lamps:'auto';$('home-routine').checked=read('routine')==='on';
}
function applyAtmosphere(){
 lights.resetTimer();
 scene?.atmosphere($('home-period').value,$('home-lamps').value);
 primaryResident.configure($('home-period').value,$('home-routine').checked);
}
loadAtmosphere();
for(const k of Object.keys(prefKeys)){
 const control=$('home-'+k);control.onchange=()=>{
  try{localStorage.setItem(prefKeys[k],k==='routine'?(control.checked?'on':'off'):control.value)}catch{}
  applyAtmosphere();
 };
}
window.addEventListener('storage',e=>{if(awake()&&(!e.key||Object.values(prefKeys).includes(e.key))){loadAtmosphere();applyAtmosphere()}});
for(const r of rooms)$('resident-room').add(new Option(r.name,r.id));
$('resident-room').add(new Option('庭院散步','garden'));
$('resident-room').add(new Option('露台长凳小憩','terrace'));
$('resident-go').onsubmit=e=>{e.preventDefault();if(primaryResident.go($('resident-room').value))$('residents').close()};
document.addEventListener('pointerdown',e=>{
 if(atmosphereMenu.open&&!atmosphereMenu.contains(e.target)&&!$('wx-dialog').contains(e.target))atmosphereMenu.open=false;
});
atmosphereMenu.addEventListener('keydown',e=>{if(e.key==='Escape')closeAtmosphere()});

let feedbackTimer;
function feedback(text){
 const line=$('command-feedback');clearTimeout(feedbackTimer);
 line.textContent=text;
 if(text)feedbackTimer=setTimeout(()=>line.textContent='',4600);
}
const updateCloset=closetPanel(primaryResident,house,feedback,()=>scene?.residentChanged(),other=>scene?.visibleWear(other)),updateAgenda=agendaPanel(primaryResident,house);
function centerResident(p,closeUp){
 const at=closeUp&&planPoint(p)||p;
 if(view==='2d'){
  planCamera.locate(at.x,at.z,closeUp);
  if(closeUp)refreshResident();
 }
 else if(scene){
  furnishings.tv.leaveFocus();$('wallmode').value='cut';
  scene.locate(at.x,at.z,closeUp);render();
 }
}
const locator=residentLocator({
 sample:guest=>(guest?house:primaryResident).sample(),
 roomName:p=>playerRoom(planPoint(p)||p),center:centerResident,
 onFinish(){
  if(view==='2d')refreshResident();
  return view==='2d'?'平面图':scene?.player?'第一视角':'立体视图';
 },
 bookmark(){
  if(view==='2d')return planCamera.bookmark();
  if(!scene)return null;
  furnishings.tv.leaveFocus();
  const restore=scene.bookmark(),wall=$('wallmode').value,walking=!!scene.player;
  return ()=>{
   $('wallmode').value=wall;restore();render();
   if(walking)enterFirst();
  };
 },
 zoom(f){
  if(view==='2d')planCamera.magnify(f,null,true);
  else scene?.magnify(f,{x:.5,y:.5});
 }
});
const updateGuest=householdPanel(house,primaryResident,(p,preview=true)=>{
 if(preview)locator.locate(p,true);
 else centerResident(p,false);
});
// A privacy close is a temporary view of the saved door. Reflect it in
// both the plan and the 3D controls without overwriting the player's door.
let privacy=false,doorReleased=false,maskedDoors=null,baseDoors=null;
function effectiveDoors(){
 if(!privacy||doorReleased||!opened.has('bath'))return opened;
 if(baseDoors!==opened){baseDoors=opened;maskedDoors=new Set(opened);maskedDoors.delete('bath')}
 return maskedDoors;
}
function sampleHome(){
 house.advance();
 const main=primaryResident.sample(),before=privacy;
 social.frame(main,house.sample());
 const p=[main,house.sample()].find(o=>o&&o.x>=7.27&&o.x<=10.99&&o.z<=4.2);
 if(!p||p.x<7.27||p.x>10.99||p.z>4.2){privacy=false;doorReleased=false}
 else if((p.z<2.68&&p.kind==='bathroom')||(p.mirror&&p.room==='bath'&&p.motion==='idle'))privacy=true;
 if(before!==privacy&&opened.has('bath'))queueMicrotask(render);
 return main;
}
function refreshResident(){
 clearTimeout(residentTimer);updateCloset();updateAgenda();updateGuest();
 const p=sampleHome(),{life,connected,loading,intent,editing,autonomous}=primaryResident.info(),label=$('resident-status');
 $('resident-go').querySelector('button').disabled=editing||!roomReady;
 const routineLine=editing?'编辑中，自主作息暂停。':intent?.type==='auto'?'自主作息 · '+(intent.action?.title||p?.label||'准备中'):
  intent?.type==='watch'?'陪看中 · 和你一起看电视':intent?.type==='go'||intent?.type==='wear'?'手动指令优先 · '+(p?.label||'准备中'):
  autonomous?'首次进入后等 60 秒，手动操作结束后等 12 秒。':'主住户跟随生活日程。';
 if($('routine-state').textContent!==routineLine)$('routine-state').textContent=routineLine;
 let line=intent?'':loading?'正在同步主住户的位置…':life&&!connected?'生活日程 · 等待重新连接':!life?'生活日程未连接':'';
 if(!line&&p)line=movementLabel(p);
 if(intent?.type==='wear'&&p?.leaving)line+=' · '+(primaryResident.destination()?.label||'换装');
 if(roomReady)furnishings.refreshSeat();
 $('plan-position').hidden=view!=='2d';
 $('resident-locate').hidden=!p||p.motion==='away';
 locator.refresh();
 if(label.textContent!==line)label.textContent=line;
 if(life)label.title='精力 '+life.energy+' / 100 · 心情 '+life.mood+' / 100';else label.removeAttribute('title');
 if(view==='2d'){
  const other=house.sample();
  const preview=document.body.dataset.residentFocus;
  drawResidentOnPlan($('plan'),p,false,preview==='primary');
  drawResidentOnPlan($('plan'),other,true,preview==='guest');
  const positions=[p,other].map((v,i)=>{
   const at=planPoint(v);
   return at?(i?'同住者':'主住户')+'  X '+at.x.toFixed(3)+'   Z '+at.z.toFixed(3)+' m':'';
  }).filter(Boolean).join('　');
  const info=$('plan-position');
  if(info.textContent!==positions)info.textContent=positions;
  if(awake()&&!document.hidden&&(p?.motion==='walk'||house.sample()?.motion==='walk'))residentTimer=setTimeout(refreshResident,70);
 }else scene?.residentChanged();
}
const planCamera=planZoom($('plan'),anchorPlan);
const picker=planPositionPicker($('plan'),(item,onSurface)=>furnishings.blocked(item,onSurface));
let queuedLayout,starting=true;
const furnishings=furniture(state=>{scene?.setFurniture(state);if(view==='2d'){drawPlanFurniture($('plan'),state);anchorPlan()}},(dx,dz)=>view==='3d'&&scene?scene.groundDelta(dx,dz):{x:dx,z:dz},choosePosition,{write:command=>live.send(command),available:()=>!!scene,in3D:()=>view==='3d',player:()=>scene?.player,face:faceTelevision,restore:()=>{document.querySelector('.viewer').classList.remove('tv-focused');scene?.restoreView()}},state=>{if(starting)queuedLayout=state;else {primaryResident.layout(state);house.setup(state)}},()=>primaryResident.interrupt(),{
 playerFeedback:feedback,
 hasGuest:()=>house.state().visible&&!house.modelError,
 sitPlayer(id){
  const entering=!scene?.player,prior=view;
  if(entering)enterFirst();
  if(!scene?.player)return '请先进入第一视角。';
  let reason=scene.sitPlayer(id);
  if(reason?.startsWith('座位旁没有')){
   const {items,assets}=furnishings.model(),seat=items.find(v=>v.id===id);
   if(seat&&items.some(v=>v!==seat&&Math.hypot(seat.x-v.x,seat.z-v.z)<.5&&/靠垫|靠枕|抱枕|cushion|pillow/i.test(assets.find(a=>a.id===v.assetId)?.name)))
    reason='座面被靠枕挡住，请先移开靠枕或换个座位。';
  }
  if(reason&&entering){$(prior==='2d'?'view2d':'view3d').click();feedback(reason)}
  else if(!reason)feedback('正在走向座位，按移动键可以取消。');
  return reason;
 },
 sit(id,other){
  const actor=other?house:primaryResident,current=actor.sample(),who=other?'同住者':'主住户';
  if(!current||current.motion==='away')return who+'不在家，暂时不能入座。';
  if(current.support?.id===id&&current.motion==='sit'&&!current.leaving)return who+'已经在这里了。';
  if(scene?.player?.seat===id&&scene.player.seatSingle)return '你正在使用这把椅子，请先起身。';
  const otherPose=(other?primaryResident:house).sample();
  if(otherPose?.support?.id===id&&!otherPose.sharedSeat)return '这把椅子已有人坐，请选择其他座位。';
  if(!actor.sitOn(id))return '暂时不能入座，请检查座位占用、通道和住户状态。';
  feedback(who+' · 正在前往座位');
 }
});
livingPanel(primaryResident,furnishings.tv,()=>scene,house);
enablePlanDrag($('plan'),furnishings);
let page='furniture';
const windowsPanel=windowPanel(render,saveWindows,locateWindow);
function locateWindow(w){
 const wall=zoneOf(w.zone).wall,u=(w.a+w.b)/2;
 const x=wall.axis==='x'?u:wall.at,z=wall.axis==='x'?wall.at:u;
 if(view==='2d')planCamera.locate(x,z);
 else if(scene){furnishings.tv.leaveFocus();scene.locateWindow(x,z,wall.outer);$('wallmode').value='full';render()}
 if(matchMedia(phoneLayout).matches)furnishings.open(false);
}
function selectWindow(id){
 if(!furnishings.editing()||choosing)return;
 furnishings.open(true);showPage('windows');windowsPanel.choose(id);
}
furnishings.selectWindow=selectWindow;
function showPage(name){
 const pages={furniture:'placed-page',library:'library-page',windows:'window-body',materials:'material-body'};
 const mobile=matchMedia(phoneLayout).matches;
 if(page!==name){
  if(name!=='furniture')furnishings.clearSelection();
  $('furniture-body').scrollTop=0;
 }
 page=name;
 for(const [id,body] of Object.entries(pages)){
  $(body).hidden=page!==id;
  $('tab-'+id).setAttribute('aria-pressed',String(page===id));
 }
 $('furniture-body').hidden=$('furniture-status').hidden=!['furniture','library'].includes(page);
 $('surface-status').hidden=page!=='materials';$('furniture-panel').dataset.tab=page;render();
 if(mobile)$(name==='windows'||name==='materials'?pages[name]:'furniture-body').scrollTop=0;
}
for(const b of document.querySelectorAll('.drawer-tabs button'))b.onclick=()=>showPage(b.id.slice(4));
$('to-library').onclick=()=>showPage('library');
$('edit-mode').onclick=$('end-edit').onclick=()=>{
 const next=!furnishings.editing();
 if(next&&scene?.player)$('view3d').click();
 if(savingSurface||!furnishings.setEditing(next))return;
 primaryResident.edit(next);house.edit(next);if(!next)windowsPanel.reset();
 document.querySelector('.viewer').classList.toggle('editing',next);
 $('edit-mode').setAttribute('aria-checked',String(next));$('end-edit').hidden=!next;
 render();
};
const live=roomLive(state=>{
 lights.restore(state.lights,state.serverNow);
 const doors=new Set(state.opened),changed=!roomReady||doorHash(doors)!==doorHash(opened);
 if(roomReady&&privacy&&opened.has('bath')!==doors.has('bath'))doorReleased=true;
 roomReady=true;if(changed)opened=doors;
 primaryResident.television(state.tv);furnishings.tv.restore(state.tv);if(changed)render();else scene?.tick();
},event=>{
 furnishings.refreshIfNew(event.furniture);if(event.settings>revision)void read();
},message=>{$('message').textContent=message});
function faceTelevision(id,toggle=false){
 locator.dismiss();
 if(!scene)return;
 if(scene.player){scene.faceScreen(id,toggle);return}
 if(!$('furniture-panel').hidden)$('furniture-close').click();
 furnishings.dismiss();view='3d';document.querySelector('.viewer').classList.add('tv-focused');render();scene.faceScreen(id);
 document.querySelector('.viewport').focus({preventScroll:true});
}
async function choosePosition(asset,item,moving,onSurface){
 if(onSurface&&!scene){furnishings.report($('view3d').disabled?'当前设备无法读取模型表面。可手动输入离地高度。':'三维视图正在启动，请稍后再试。');return null}
 const previous=view;
 choosing=true;view='2d';document.querySelector('.viewer').classList.add('choosing-position');
 $('placement-title').textContent=(moving?'移动':'摆放')+' · '+asset.name;
 const touch=matchMedia('(max-width:850px), (pointer:coarse)').matches;
 $('placement-hint').textContent=touch?(onSurface?'点座垫或台面，按表面高度摆放':'点地面确认位置'):onSurface?'点击座垫或台面，按该处的模型表面高度摆放。':'点击地面确认，也可用方向键微调后按 Enter。';
 $('placement-bar').hidden=false;planCamera.showAll();render();
 document.querySelector('.viewport').focus({preventScroll:true});
 try{return await picker.pick(asset,item,onSurface?(x,z)=>scene?.surfaceAt(x,z,item.id):null)}
 finally{
  choosing=false;view=previous==='3d'&&$('view3d').disabled?'2d':previous;document.querySelector('.viewer').classList.remove('choosing-position');
  $('placement-bar').hidden=true;render();
 }
}

function render(){
 const edit=furnishings.editing(),enabled=edit&&revision>=0&&!savingSurface;
 const drawing=windowsPanel.display(look,enabled,page==='windows'&&edit);
 primaryResident.windows(look.windows);
 $('edit-hint').textContent=!edit?'浏览模式 · 打开编辑后可调整布置':
  ({furniture:'拖动家具可移动，选中后可旋转或锁定',library:'选择素材后，点「摆放」指定位置',windows:'编辑中 · 保存后生效，结束编辑会取消预览。',materials:'先选应用范围，点击样本即保存'})[page];
 $('to-library').textContent=edit?'从素材库添加家具':'查看素材库';
 displayMaterials(look,enabled);
 const flat=view==='2d',wall=$('wallmode').value,inside=!!scene?.player&&!flat;
 $('view-first').setAttribute('aria-pressed',String(inside));
 $('view-first').disabled=!scene||edit||choosing;
 $('stage').hidden=flat; $('plan').hidden=!flat; $('left').hidden=$('right').hidden=flat; $('wall-field').hidden=flat||inside;
 $('view2d').setAttribute('aria-pressed',flat); $('view3d').setAttribute('aria-pressed',!flat&&!inside);
 syncViewPicker($(flat?'view2d':inside?'view-first':'view3d'));
 const shown=effectiveDoors(),allOpen=shown.size===doorLeaves.length;
 syncWallChoices();
 const doorsLabel=roomReady?'已开 '+shown.size+' / '+doorLeaves.length+' 扇':'正在连接';
 if($('door-status').textContent!==doorsLabel)$('door-status').textContent=doorsLabel;
 $('doors').disabled=!roomReady;
 $('doors').setAttribute('aria-pressed',allOpen?'true':shown.size?'mixed':'false');
 $('doors').textContent=allOpen?'全部关闭':shown.size?'打开剩余门扇':'全部打开';
 $('doors').title=allOpen?'关闭全部门':'打开全部门';
 $('status').textContent=savingSurface?'保存中':readNotice?'未同步':revision<0?'连接中':'已同步';
 $('status').toggleAttribute('data-ok',!savingSurface&&!readNotice&&revision>=0);
 $('message').textContent=[readNotice,graphicsNotice].filter(Boolean).join(' ');
 scene?.show(!flat); scene?.setView(wall,shown); scene?.update(drawing);
 if(flat){furnishings.tv.leaveFocus();renderPlan($('plan'),drawing,shown,toggleDoor,edit&&!choosing?selectWindow:null);drawPlanFurniture($('plan'),furnishings.model());picker.redraw();anchorPlan()}
 refreshResident();
 if(choosing)return;
 const url=new URL('./studio',location.href);
 url.hash=new URLSearchParams({view,wall});
 $('pop').href=url.href;
 // Keep existing deep links usable, discarding obsolete room and draft parameters.
 if(location.hash && location.hash!==url.hash) history.replaceState(history.state,'',url);
}

let readNumber=0;
async function read(){
 if(savingSurface)return;
 const number=++readNumber;
 try{
  const res=await firstSettings();
  if(!res.ok)throw Error(res.status===401?'请先登录 WhaleLife。':'无法读取房屋设置。');
  const saved=await res.json();
  if(number!==readNumber)return;
  if(saved.revision>revision){look=normalizeLook(saved.look);revision=saved.revision}
  readNotice='';
 }catch(e){if(number!==readNumber)return;readNotice=e.message}
 render();
}
async function saveWindows(windows){
 if(!furnishings.editing()||savingSurface||revision<0)return '请在同步后开启编辑。';
 savingSurface=true;++readNumber;render();
 try{
  const res=await fetch('./settings',{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({revision,editing:true,look:{...look,windows}})});
  if(!res.ok)throw Error(res.status===409?'另一窗口已更新房屋，请重新编辑。':'窗户未保存，请重试。');
  const data=await res.json();look=normalizeLook(data.look);revision=data.revision;channel?.postMessage(revision);
 }catch(e){return e.message}
 finally{savingSurface=false;render();void read()}
}
async function changeSurface(key,scope,id,name){
 if(!furnishings.editing()||savingSurface||revision<0)return;
 const selected=rooms.filter(r=>scope==='all'||r.id===scope);
 if(selected.every(r=>look[key][r.id]===id))return;
 const before=look,values={...look[key]};
 for(const r of selected)values[r.id]=id;
 savingSurface=true;++readNumber;look={...look,[key]:values};render();
 const status=$('surface-status');status.textContent='正在保存…';
 try{
  const res=await fetch('./settings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision,look})});
  if(!res.ok)throw Error(res.status===409?'另一窗口已更新材质，请重新选择。':'材质保存失败，请重试。');
  const data=await res.json();look=normalizeLook(data.look);revision=data.revision;channel?.postMessage(revision);
  status.textContent=(scope==='all'?'全屋':selected[0].name)+(key==='floors'?'地面':'墙面')+'已保存 · '+name;
 }catch(e){look=before;status.textContent=e.message}
 finally{savingSurface=false;render();void read()}
}
$('resident-locate').onclick=()=>locator.locate(primaryResident.sample());
function enterFirst(reset=false){
 locator.dismiss();
 if(!scene||choosing||furnishings.editing())return;
 if(!$('watch-chat').hidden)$('watch-leave').click();
 if(!$('furniture-panel').hidden)$('furniture-close').click();
 furnishings.tv.leaveFocus();furnishings.dismiss();
 if(!scene.walk(reset)){feedback('玄关周围没有足够空间，请先检查家具布置。');return}
 view='3d';render();document.querySelector('.viewport').focus({preventScroll:true});
}
$('view-first').onclick=()=>{if(scene?.player)$('first-options').open=!$('first-options').open;else enterFirst()};
$('first-reset').onclick=()=>enterFirst(true);
$('first-exit').onclick=()=>$('view3d').click();
$('view2d').onclick=()=>{locator.dismiss();scene?.endWalk();view='2d';rememberView();render();document.querySelector('.viewport').focus({preventScroll:true})};
$('view3d').onclick=()=>{locator.dismiss();scene?.endWalk();view='3d';rememberView();render();document.querySelector('.viewport').focus({preventScroll:true})};
function changeDoors(next,id,open){
 if(!roomReady)return;
 if(privacy&&(id==='all'||id==='bath'))doorReleased=true;
 opened=next;render();live.send({type:'door',id,open});
}
function toggleDoor(id){
 if(choosing)return;
 const next=new Set(opened);
 if(effectiveDoors().has(id))next.delete(id);else next.add(id);
 changeDoors(next,id,next.has(id));
}
$('doors').onclick=()=>{const open=effectiveDoors().size!==doorLeaves.length;changeDoors(openDoorsFromHash(open?'1':'0'),'all',open)};
$('wallmode').onchange=()=>{rememberView();render()};
$('left').onclick=()=>scene?.rotate(.28); $('right').onclick=()=>scene?.rotate(-.28);
const magnify=f=>view==='2d'?planCamera.magnify(f):scene?.magnify(f);
$('plus').onclick=()=>magnify(1.2); $('minus').onclick=()=>magnify(1/1.2);
window.addEventListener('home:suspend',()=>clearTimeout(residentTimer));
window.addEventListener('home:resume',()=>{loadAtmosphere();applyAtmosphere();scene?.tick();void read();refreshResident()});
const channel=typeof BroadcastChannel==='function'?new BroadcastChannel('whalelife-home-saved-v1'):null;
if(channel)channel.onmessage=e=>{if(awake()&&e.data>revision)void read()};
window.addEventListener('focus',()=>{if(awake()){scene?.tick();void read()}});

textureSetting();applyAtmosphere();
progress('准备房间与材质…',7);
function applyLayout(){
 starting=false;if(queuedLayout){primaryResident.layout(queuedLayout);house.setup(queuedLayout);queuedLayout=null}
}
installJournal();
const stateSync=stateClient(primaryResident,house,lights,furnishings.tv,refreshResident,other=>scene?.visibleWear(other));
const showDrink=installDrinks({client:stateSync,climate,feedback,player:()=>scene?.player,
 people:()=>[primaryResident.sample(),house.state().visible&&!house.modelError?house.sample():null]});
document.addEventListener('home:near-use',({detail:{type,id,other}})=>{
 if(!scene?.player)return;
 if(type==='vending'||type==='give')return showDrink(type,other);
 if(type==='mail'){
  $('journal-open').click();
  $('journal')?.querySelector('[data-tab="notes"]')?.click();
 }else if(type==='tv'){
  const layout=furnishings.model(),item=layout.items.find(x=>x.id===id);
  const asset=item&&layout.assets.find(x=>x.id===item.assetId);
  if(asset)furnishings.tv.inspect(item,asset);
 }else if(type==='closet'){
  const b=$('quick-cabinet');
  b.dataset.cabinet=id;b.dataset.guest=other?'1':'0';b.click();
 }
});
installDialogue(()=>{
 const eye=scene?.player;
 return eye?{room:playerRoom(eye),seated:eye.stage==='seated'}:null;
});
const settingsReady=read();
try{
 const {studio,readWindowLight,earlySource}=await import('./scene.mjs');
 const source=earlySource(house);
 const [baked]=await Promise.all([readWindowLight(),settingsReady,furnishings.initial]);
 await checkpoint();
 scene=studio($('stage'),look,furnishings,toggleDoor,baked,sampleHome,lights,house,source);scene.environment(climate());scene.setFurniture(furnishings.model());scene.atmosphere($('home-period').value,$('home-lamps').value);furnishings.tv.sceneReady();
 render();
 await scene.prepare(async()=>{await Promise.all([primaryResident.initial,house.ready]);applyLayout();await stateSync.start();return primaryResident.arrivalWear()});
}catch(error){
 console.warn('家 · 三维启动失败',error);scene?.show(false);scene=null;applyLayout();void stateSync.start();
 view='2d'; $('view3d').disabled=true;
 graphicsNotice='当前设备无法启用三维渲染，已显示全屋平面图。';
}
render();await checkpoint();reveal();climate.loaded();
everyActive(()=>{if(!document.hidden&&view==='3d')scene?.tick()},25000);
