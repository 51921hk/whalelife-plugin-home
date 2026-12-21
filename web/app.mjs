/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {firstSettings} from './display-model.mjs';
import {textureSetting} from './model-cache.mjs';
import {awake,everyActive,progress,reveal,checkpoint} from './home-runtime.mjs';
import {touchPanel} from './touch-panel.mjs';
import {stateClient,movementLabel} from './home-state.mjs';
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
import {householdPanel} from './household-panel.mjs';
const primaryResident=resident(refreshResident);
const house=household(primaryResident,refreshResident);
const social=socialPanel(house);
touchPanel();
const lights=circuitPanel(op=>live.send(op),()=>{scene?.tick();if(view==='2d')lights.evaluate(primaryResident.sample(),primaryResident.media().state==='playing',true)},()=>house.modelError?[]:[house.sample()]);
$('home-atmosphere').addEventListener('toggle',()=>lights.evaluate(primaryResident.sample(),primaryResident.media().state==='playing',true));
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
$('resident-go').onsubmit=e=>{e.preventDefault();if(primaryResident.go($('resident-room').value))$('home-atmosphere').open=false};
document.addEventListener('pointerdown',e=>{if(!$('home-atmosphere').contains(e.target))$('home-atmosphere').open=false});
$('home-atmosphere').addEventListener('keydown',e=>{if(e.key==='Escape'){$('home-atmosphere').open=false;$('home-atmosphere').querySelector('summary').focus()}});

const updateCloset=closetPanel(primaryResident,house),updateAgenda=agendaPanel(primaryResident,house);
const updateGuest=householdPanel(house,primaryResident,p=>{
 if(view==='2d')planCamera.locate(p.x,p.z);
 else if(scene){furnishings.tv.leaveFocus();$('wallmode').value='cut';scene.locate(p.x,p.z);render()}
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
 $('resident-locate').hidden=!p||p.motion==='away';
 if(label.textContent!==line)label.textContent=line;
 if(life)label.title='精力 '+life.energy+' / 100 · 心情 '+life.mood+' / 100';else label.removeAttribute('title');
 if(view==='2d'){
  drawResidentOnPlan($('plan'),p);drawResidentOnPlan($('plan'),house.sample(),true);
  if(awake()&&!document.hidden&&(p?.motion==='walk'||house.sample()?.motion==='walk'))residentTimer=setTimeout(refreshResident,70);
 }else scene?.residentChanged();
}
const planCamera=planZoom($('plan'),anchorPlan);
const picker=planPositionPicker($('plan'),(item,onSurface)=>furnishings.blocked(item,onSurface));
let queuedLayout,starting=true;
const furnishings=furniture(state=>{scene?.setFurniture(state);if(view==='2d'){drawPlanFurniture($('plan'),state);anchorPlan()}},(dx,dz)=>view==='3d'&&scene?scene.groundDelta(dx,dz):{x:dx,z:dz},choosePosition,{write:command=>live.send(command),available:()=>!!scene,in3D:()=>view==='3d',face:faceTelevision,restore:()=>{document.querySelector('.viewer').classList.remove('tv-focused');scene?.restoreView()}},state=>{if(starting)queuedLayout=state;else {primaryResident.layout(state);house.setup(state)}},()=>primaryResident.interrupt());
livingPanel(primaryResident,furnishings.tv,()=>scene,house);
enablePlanDrag($('plan'),furnishings);
let page='furniture';
const windowsPanel=windowPanel(render,saveWindows,locateWindow);
function locateWindow(w){
 const wall=zoneOf(w.zone).wall,u=(w.a+w.b)/2;
 const x=wall.axis==='x'?u:wall.at,z=wall.axis==='x'?wall.at:u;
 if(view==='2d')planCamera.locate(x,z);
 else if(scene){furnishings.tv.leaveFocus();scene.locateWindow(x,z,wall.outer);$('wallmode').value='full';render()}
}
function selectWindow(id){
 if(!furnishings.editing()||choosing)return;
 furnishings.open(true);showPage('windows');windowsPanel.choose(id);
}
furnishings.selectWindow=selectWindow;
function showPage(name){
 const pages={furniture:'placed-page',library:'library-page',windows:'window-body',materials:'material-body'};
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
 $('surface-status').hidden=page!=='materials';render();
}
for(const b of document.querySelectorAll('.drawer-tabs button'))b.onclick=()=>showPage(b.id.slice(4));
$('to-library').onclick=()=>showPage('library');
$('edit-mode').onclick=$('end-edit').onclick=()=>{
 const next=!furnishings.editing();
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
function faceTelevision(id){
 if(!scene)return;
 if(!$('furniture-panel').hidden)$('furniture-close').click();
 furnishings.dismiss();view='3d';document.querySelector('.viewer').classList.add('tv-focused');render();scene.faceScreen(id);
 document.querySelector('.viewport').focus({preventScroll:true});
}
async function choosePosition(asset,item,moving,onSurface){
 if(onSurface&&!scene){furnishings.report($('view3d').disabled?'当前设备无法读取模型表面。可手动输入离地高度。':'三维视图正在启动，请稍后再试。');return null}
 const previous=view;
 choosing=true;view='2d';document.querySelector('.viewer').classList.add('choosing-position');
 $('placement-title').textContent=(moving?'移动':'摆放')+' · '+asset.name;
 $('placement-hint').textContent=onSurface?'点击座垫或台面，按该处的模型表面高度摆放。':'点击地面确认，也可用方向键微调后按 Enter。';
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
 $('edit-hint').textContent=!edit?'浏览中 · 开启编辑后可布置房屋。':
  ({furniture:'编辑中 · 拖动家具移动，点选后可旋转或锁定。',library:'编辑中 · 先选素材，再选摆放位置。',windows:'编辑中 · 保存后生效，结束编辑会取消预览。',materials:'编辑中 · 选择房间后点击材质即可保存。'})[page];
 $('to-library').textContent=edit?'＋ 从素材库摆放家具':'查看素材库';
 displayMaterials(look,enabled);
 const flat=view==='2d', wall=$('wallmode').value;
 $('stage').hidden=flat; $('plan').hidden=!flat; $('left').hidden=$('right').hidden=flat; $('wallmode').hidden=flat;
 $('view2d').setAttribute('aria-pressed',flat); $('view3d').setAttribute('aria-pressed',!flat);
 const shown=effectiveDoors(),allOpen=shown.size===doorLeaves.length;
 $('doors').disabled=!roomReady;
 $('doors').setAttribute('aria-pressed',allOpen?'true':shown.size?'mixed':'false');
 $('doors').textContent=allOpen?'门扇打开':shown.size?'部分门打开':'门扇关闭';
 $('doors').title=allOpen?'关闭全部门':'打开全部门';
 $('status').textContent=savingSurface?'保存中':readNotice?'未同步':revision<0?'连接中':'已同步';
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
$('resident-locate').onclick=()=>{
 const p=primaryResident.sample();if(!p||p.motion==='away')return;
 if(view==='2d')planCamera.locate(p.x,p.z);
 else if(scene){furnishings.tv.leaveFocus();$('wallmode').value='cut';scene.locate(p.x,p.z);render()}
};
$('view2d').onclick=()=>{view='2d';rememberView();render();document.querySelector('.viewport').focus({preventScroll:true})};
$('view3d').onclick=()=>{view='3d';rememberView();render();document.querySelector('.viewport').focus({preventScroll:true})};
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
const stateSync=stateClient(primaryResident,house,lights,furnishings.tv,refreshResident,other=>scene?.visibleWear(other));
const settingsReady=read();
try{
 const {studio,readWindowLight,earlySource}=await import('./scene.mjs');
 const source=earlySource(house);
 const [baked]=await Promise.all([readWindowLight(),settingsReady,furnishings.initial]);
 await checkpoint();
 scene=studio($('stage'),look,furnishings,toggleDoor,baked,sampleHome,lights,house,source);scene.setFurniture(furnishings.model());scene.atmosphere($('home-period').value,$('home-lamps').value);furnishings.tv.sceneReady();
 render();
 await scene.prepare(async()=>{await Promise.all([primaryResident.initial,house.ready]);applyLayout();await stateSync.start();return primaryResident.arrivalWear()});
}catch(error){
 console.warn('家 · 三维启动失败',error);scene?.show(false);scene=null;applyLayout();void stateSync.start();
 view='2d'; $('view3d').disabled=true;
 graphicsNotice='当前设备无法启用三维渲染，已显示全屋平面图。';
}
render();await checkpoint();reveal();
everyActive(()=>{if(!document.hidden&&view==='3d')scene?.tick()},25000);
