/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {shelf} from './studio-shelf.mjs';
import {initialRoom} from './display-model.mjs';
import {awake,phoneLayout} from './home-runtime.mjs';
import {weightHint,triangleCount,highFaceCount} from './model-weight.mjs';
import {playerTable} from './player-seat.mjs';
import {seatType} from './resident-activity.mjs';
import {closets} from './wardrobe.mjs';
import {roomAt,furnishingsForResident} from './resident-path.mjs';
import {canAttach,obstruction,sweepFraction} from './collision.mjs';
import {isTelevision} from './device.mjs';
import {television} from './television.mjs';
import {rooms,center} from './house.mjs';
import {initialLayout,imageUrl,fitItem,maxItemSize,maxElevation,degrees,tiltDegrees} from './layout.mjs';
import {fileName,importViews} from './furniture-images.mjs';
// The docked TV is a non-modal <dialog open> used for projection onto the wall.
export function editingBlocked(doc){
 return Array.from(doc.querySelectorAll('dialog[open]')).some(d=>d.id!=='tv-dialog'||!d.hasAttribute('data-room'))||
  !!doc.activeElement?.closest?.('input,select,textarea,[contenteditable=true],#tv-dialog video,#tv-dialog iframe');
}
const $=id=>document.getElementById(id);
// A full-screen shelf would hide the result of a successful placement.
const revealPlacement=()=>matchMedia('(max-width:779px)').matches||
 (matchMedia(phoneLayout).matches&&matchMedia('(pointer:coarse) and (max-height:550px)').matches);
const uid=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
const options=(select,rows,selected)=>{select.replaceChildren(...rows.map(row=>new Option(row.name,row.id)));select.value=selected};
const clampSize=(n,asset,angle=0,pitch=0,roll=0)=>Math.round(Math.min(maxItemSize(asset,angle,pitch,roll),Math.max(.1,n))*100)/100;

export function furniture(onPaint,groundDelta,choosePosition,tvView,onLayout=()=>{},onInteraction=()=>{},actions={}){
 let layout=initialLayout(),ready=false,busy=false,reading=0,category='',assetId='',selected='',draft=null,drag=null,pending=false,refreshNotice='';
 let editing=false;
 let popupId="",press=null;
 const inRoom=(item,other)=>roomAt(item.x,item.z)===roomAt(other.x,other.z);
 const assetFor=i=>layout.assets.find(a=>a.id===i.assetId);
 const tv=television({...tvView,editing:()=>editing,feedback:actions.playerFeedback,sit(id){
  const screen=layout.items.find(i=>i.id===id);
  if(!screen||editing||busy)return '请先结束编辑或等待家具同步。';
  const sofa=layout.items.find(i=>inRoom(i,screen)&&seatType(assetFor(i)?.name)==='sofa');
  if(!sofa)return '电视所在的房间没有可用沙发。';
  return actions.sitPlayer(sofa.id);
 }});
 $('first-tv').onclick=()=>{
  const seat=layout.items.find(i=>i.id===tvView.player?.()?.seat);
  if(!seat||editing)return;
  const screens=layout.items.filter(i=>inRoom(i,seat)&&isTelevision(i,assetFor(i)));
  const item=screens.find(i=>i.id===tv.roomId())||screens[0];
  if(!item){actions.playerFeedback('这里没有电视，请到有电视的房间坐下。');return}
  tv.inspect(item,assetFor(item));
 };
 let nudging=false,nudge=null,picking=false;
 const viewport=document.querySelector('.viewport');
 const focusRoom=()=>viewport.focus({preventScroll:true});
 const channel=typeof BroadcastChannel==='function'?new BroadcastChannel('whalelife-home-furniture-v1'):null;
 const library=()=>$('furniture-panel'), current=()=>layout.items.find(i=>i.id===selected);
 const model=()=>({revision:layout.revision,assets:layout.assets,items:layout.items.map(i=>i.id===nudge?.id?nudge:i.id===draft?.id?draft:i),selected});
 const paint=()=>onPaint(model());
 function notice(text,error=false){
  $('furniture-status').textContent=text;
  $('furniture-alert').textContent=error&&library().hidden?text:'';
 }
 function open(yes){
  library().hidden=!yes;$('furniture-toggle').hidden=yes;document.querySelector('.viewer').classList.toggle('drawer-open',yes);
  $('furniture-toggle').setAttribute('aria-expanded',String(yes));$('furniture-alert').textContent='';
  (yes?$('furniture-close'):selected?viewport:$('furniture-toggle')).focus({preventScroll:true});
 }
 $('furniture-toggle').onclick=()=>{open(true);void refresh()};
 $('furniture-close').onclick=()=>open(false);
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!library().hidden&&!e.defaultPrevented&&!e.target.closest?.('dialog:modal')){e.preventDefault();open(false)}});
 function combineOptions(prefix,item){
  const select=$(prefix+'-target'),previous=select.value;
  const rows=layout.items.filter(other=>item&&canAttach(layout,item,other.id)).map(other=>({id:other.id,name:(layout.items.indexOf(other)+1)+' · '+layout.assets.find(a=>a.id===other.assetId).name}));
  const key=JSON.stringify(rows);
  if(select.dataset.choices!==key){options(select,[{id:'',name:'选择花瓶或其他家具'},...rows],rows.some(r=>r.id===previous)?previous:'');select.dataset.choices=key}
  select.disabled=!rows.length||!!item?.locked||busy||!ready;
  $(prefix+'-insert').disabled=select.disabled||!select.value;
 }
 function showWeight(id,asset){
  const text=weightHint(asset?.model),el=$(id);
  el.hidden=!text;
  const label=id==='library-weight'&&text?asset.name+' · '+text:text;
  if(el.textContent!==label)el.textContent=label;
 }
 document.addEventListener('home:model-weight',()=>{
  showWeight('library-weight',layout.assets.find(a=>a.id===assetId));
  showWeight('placed-weight',layout.assets.find(a=>a.id===current()?.assetId));
 });
 function fields(){
  const i=nudge||draft||current();$('item-tools').hidden=!i;
  $('placed-finder').hidden=!!i;$('placed-gallery').hidden=!!i;$('to-library').hidden=!!i;
  $('quick-turn').hidden=!i||popupId!==i.id||picking;
  for(const button of document.querySelectorAll('[data-turn]'))button.disabled=!i||busy||!ready||!!i.locked;
  for(const el of $('item-tools').querySelectorAll('input,#remove-item,#move-on-plan,#move-to-surface'))el.disabled=!i||busy||!ready||!!i.locked;
  for(const b of document.querySelectorAll('[data-lock]')){b.textContent=i?.locked?'解锁':'锁定';b.setAttribute('aria-pressed',String(!!i?.locked));b.disabled=!i||busy||!ready}
  combineOptions("placed",i);
  if(!i)return;
  const angle=i.rotation??0;
  const asset=layout.assets.find(a=>a.id===i.assetId),max=maxItemSize(asset,angle,i.pitch,i.roll);
  showWeight('placed-weight',asset);
  $('quick-name').textContent=asset.name;
  const seat=$('seat-actions');
  const table=playerTable(asset.name);
  seat.hidden=editing||!table&&!seatType(asset.name)||isTelevision(i,asset);
  seat.dataset.table=table?'yes':'no';
  if(seat.dataset.item!==i.id){seat.dataset.item=i.id;$('seat-feedback').textContent=''}
  if(!seat.hidden)refreshSeat();
  const cabinet=$('quick-cabinet');
  const isCabinet=/衣柜|鞋.*柜|换鞋凳|衣橱|衣帽柜/.test(asset.name);
  const idx=isCabinet?closets(furnishingsForResident(layout)).findIndex(o=>o?.id===i.id):-1;
  const guestCabinet=idx<0&&/衣柜|衣橱/.test(asset.name)&&roomAt(i.x,i.z)==='guest';
  cabinet.dataset.guest=guestCabinet?'1':'0';
  cabinet.hidden=idx<0&&!guestCabinet;cabinet.dataset.cabinet=i.id;cabinet.textContent=guestCabinet?'打开同住者衣柜':idx===2?'打开鞋柜':'打开衣柜';
  $('drawer-cabinet').hidden=cabinet.hidden;$('drawer-cabinet').textContent=cabinet.textContent;
  $('item-title').textContent=asset.name;
  $('item-summary').textContent='宽 '+Number(i.size.toFixed(2))+' 米 · '+angle+'°'+(i.locked?' · 已锁定':'');
  const preview=imageUrl(asset.views.front);
  if($('item-thumb').getAttribute('src')!==preview)$('item-thumb').src=preview;
  $('quick-remove').disabled=!!i.locked||busy||!ready;
  $('item-device').value=isTelevision(i,asset)?'tv':'none';$('item-device').disabled=busy||!ready;
  $('quick-tv').hidden=$('drawer-tv').hidden=!isTelevision(i,asset);
  $('tilt-tools').hidden=!asset.model;
  $('item-pitch').value=i.pitch??0;$('item-roll').value=i.roll??0;
  $('item-y').max=maxElevation(asset,i.size,i.pitch,i.roll);$('item-y').value=i.y??0;
  $('quick-height').textContent='离地 '+Number((i.y??0).toFixed(3))+' m';
  $('item-size').max=$('item-slider').max=max;
  $('item-size').value=$('item-slider').value=i.size;
  $('item-x').value=Number(i.x.toFixed(2));$('item-z').value=Number(i.z.toFixed(2));
  $('item-rotation').value=angle;$('quick-angle').textContent=angle+'°';
 }
 let returnTo=0;
 const catalog=shelf(id=>{
  returnTo=$('furniture-body').scrollTop;
  $('placed-list').value=id;$('placed-list').dispatchEvent(new Event('change'));$('furniture-body').scrollTop=0;
 },id=>{assetId=id;draw()},draw);
 for(const name of ['import-tools','category-tools','asset-extras']){
  const el=$(name);
  el.addEventListener('toggle',()=>{
   if(el.open)for(const id of ['import-tools','category-tools','asset-extras'])if(id!==name)$(id).open=false;
  });
 }
 $('back-items').onclick=()=>{if(busy||picking)return;selected='';dismiss();fields();$('placed-list').value='';$('furniture-body').scrollTop=returnTo;paint()};
 function draw(){
  if(!layout.categories.some(c=>c.id===category))category='';
  if(!current())selected='';
  const chosen=catalog.sync(layout,category,assetId);
  assetId=chosen?.id||'';
  const importGroup=$('import-category').value;
  options($('library-category'),[{id:'',name:'全部分类'},...layout.categories],category);
  options($('asset-category'),layout.categories,chosen?.category||'general');
  options($('import-category'),layout.categories,layout.categories.some(c=>c.id===importGroup)?importGroup:category||'general');
  $('asset-extras').hidden=$('placement-action').hidden=$('asset-actions').hidden=!assetId;
  showWeight('library-weight',chosen);
  $('chosen-asset-name').textContent=chosen?.name||'';
  $('chosen-asset-name').title=chosen?.name||'';
  const placed=layout.items.map((i,n)=>({id:i.id,name:(n+1)+' · '+layout.assets.find(a=>a.id===i.assetId).name+(i.locked?' · 已锁定':'')}));
  options($('placed-list'),[{id:'',name:placed.length?'按编号定位':'暂无摆设'},...placed],selected);
  for(const el of $('furniture-body').querySelectorAll('button,input,select'))el.disabled=busy||!ready;
  for(const el of $('placement-action').querySelectorAll('button'))el.disabled=busy||!ready||!chosen;
  $('category-rename').disabled=$('category-remove').disabled=busy||!ready||!category||category==='general';
  $('placed-list').disabled=busy||!placed.length;
  $('library-combine').hidden=!assetId;combineOptions('library',assetId?{id:''}:null);fields();
 }
 function apply(data){
  layout=data;ready=true;draft=null;drag=null;tv.sync(layout);draw();paint();onLayout(layout);
 }
 async function refresh(){
  if(!awake())return;
  if(busy||press||drag||draft||picking){pending=true;return}
  const seq=++reading;
  try{
   const res=await initialRoom();if(!res.ok)throw Error(res.status===401?'请先登录 WhaleLife。':'暂时无法读取家具库。');
   const data=await res.json();if(seq!==reading)return;
   if(!ready||data.revision>layout.revision){apply(data);notice(refreshNotice||'家具已同步',!!refreshNotice);refreshNotice=''}
  }catch(e){if(seq===reading)notice(e.message,true)}
 }
 function drain(){if(pending&&!busy&&!press&&!drag&&!draft&&!picking){pending=false;void refresh()}}
 async function postCommand(command,modelFile){
   if(!editing)throw Error('请先开启编辑。');
   const metadata=JSON.stringify({...command,editing,revision:layout.revision});
   let request={headers:{'Content-Type':'application/json'},body:metadata};
   if(modelFile){const form=new FormData();form.append('command',metadata);form.append('model',modelFile);request={body:form}}
   const res=await fetch('./furniture',{method:'POST',...request});
   if(!res.ok){
    if(res.status===409){pending=true;refreshNotice='已载入另一窗口的修改，请重新操作。'}
    const body=await res.json().catch(()=>({}));throw Object.assign(Error(res.status===401?'请先登录 WhaleLife。':body.error||'家具保存失败，请重试。'),{status:res.status});
   }
   const data=await res.json();channel?.postMessage(data.revision);return data;
 }
 async function commit(command,onSaved){
  if(!editing||busy||!ready)return false;
  busy=true;++reading;drag=null;draw();notice('正在保存…');
  try{
   const data=await postCommand(command);onSaved?.();apply(data);notice('家具已保存');return true;
  }catch(e){draft=null;notice(e.message,true);paint();return false}
  finally{busy=false;draw();drain()}
 }
 function categoryView(next){
  category=next;catalog.resetAssets();$('import-category').value=next||'general';
 }
 $('library-category').onchange=e=>{categoryView(e.target.value);assetId='';$('category-name').value='';draw()};
 $('category-form').onsubmit=async e=>{
  e.preventDefault();const name=$('category-name').value.trim();if(!name){$('category-name').focus();notice('请填写新分类的名称。');return}
  const id=uid();await commit({type:'category-add',id,name},()=>{categoryView(id);$('category-name').value='';$('category-tools').open=false});
 };
 $('category-rename').onclick=()=>void commit({type:'category-rename',category,name:$('category-name').value},()=>{$('category-name').value=''});
 $('category-remove').onclick=()=>void commit({type:'category-remove',category},()=>{categoryView('general')});
 $('asset-category').onchange=e=>{const next=e.target.value;void commit({type:'reclassify',category:next,assetId},()=>{categoryView(next)})};
 $('delete-asset').onclick=()=>void commit({type:'asset-remove',assetId});
 const filesInput=$('asset-files'),importIds=new WeakMap();
 const isModel=file=>/\.glb$/i.test(file.name);
 const modelName=file=>file.name.slice(0,-4).trim().slice(0,60)||'家具';
 function showFiles(){
  const files=[...filesInput.files],batch=files.length>1&&files.every(isModel);
  $('clear-bg').closest('label').hidden=files.some(isModel);$('name-label').hidden=batch;
  $('asset-name').required=!batch;
  $('asset-name').value=batch||!files.length?'':isModel(files[0])?modelName(files[0]):fileName(files[0]);
 }
 filesInput.onchange=()=>{showFiles();$('import-errors').replaceChildren();$('import-errors').hidden=true};
 $('import-form').onsubmit=async e=>{
  e.preventDefault();if(!editing||busy||!ready)return;
  const files=[...filesInput.files],models=files.filter(isModel),group=$('import-category').value||'general',name=$('asset-name').value;
  if(models.length&&models.length!==files.length){notice('请将 GLB 模型与图片分两次导入。',true);return}
  const groups=models.length?models.map(f=>[f]):[files],failures=[],errors=$('import-errors');
  busy=true;++reading;draw();errors.replaceChildren();errors.hidden=true;
  let successes=0,heavy=0,stop=false;
  try{
   for(const [idx,groupFiles] of groups.entries()){
    const file=groupFiles[0],id=importIds.get(file)||uid();importIds.set(file,id);
    try{
     if(stop)throw Error('待重新导入');
     notice('正在导入 '+(idx+1)+' / '+groups.length+' · '+file.name);
     if(!layout.assets.some(a=>a.id===id)){
      const content=models.length?{type:'import-model',...await (await import('./glb-model.mjs')).prepareModel(file)}
       :{type:'import',views:await importViews(groupFiles,$('clear-bg').checked)};
      const data=await postCommand({...content,id,name:groups.length>1?modelName(file):name,category:group},models.length?file:null);
      apply(data);
     }
     if(triangleCount(layout.assets.find(a=>a.id===id)?.model)>=highFaceCount)heavy++;
     categoryView(group);assetId=id;successes++;
    }catch(error){
     if(error.status===409||error.status===401){stop=true;refreshNotice=''}
     failures.push(...groupFiles);const li=document.createElement('li');li.textContent=file.name+' · '+error.message;errors.append(li);
    }
   }
   errors.hidden=!failures.length;
   if(failures.length){
    if(successes){const retry=new DataTransfer();failures.forEach(f=>retry.items.add(f));filesInput.files=retry.files;showFiles()}
    notice(groups.length===1?errors.firstElementChild.textContent:'已导入 '+successes+' / '+groups.length+'，请查看文件提示。',true);
   }else{
    $('import-form').reset();$('import-category').value=group;showFiles();$('import-tools').open=false;
    notice('已导入 '+successes+' 件家具'+(heavy?' · '+heavy+' 件超过或达到 10 万三角面，可在素材库查看。':''));
   }
  }finally{busy=false;draw();drain()}
 };
 options($('target-room'),rooms,'living');
 function newItem(asset){
  const room=rooms.find(r=>r.id===$('target-room').value),[x,z]=center(room);
  const size=clampSize(asset.model?.width??Math.min(1.5,asset.views.front.aspect*1.3),asset);
  return {id:uid(),assetId:asset.id,x,z,size};
 }
 $('place-item').onclick=()=>{
  const asset=layout.assets.find(a=>a.id===assetId);if(!asset||picking)return;
  const item=newItem(asset);
  void commit({type:'place',...item},()=>{selected=item.id;if(revealPlacement())open(false);focusRoom()});
 };
 async function chooseSpot(moving,onSurface=false){
  if(!editing||!ready||busy||picking||draft||drag)return;
  const asset=layout.assets.find(a=>a.id===(moving?current()?.assetId:assetId));
  if(!asset||(moving&&current().locked))return;
  const item=moving?current():newItem(asset);
  popupId="";picking=true;fields();++reading;open(false);
  try{
   const point=await choosePosition(asset,item,moving,onSurface);
   if(!point){open(true);return}
   const ok=await commit({...item,type:moving?'transform':'place',x:point.x,z:point.z,...(onSurface?{y:point.y,surfaceId:point.supportId}:{})},()=>{selected=item.id});
   if(!ok||!revealPlacement())open(true);
   if(ok)focusRoom();
  }finally{picking=false;drain()}
 }
 for(const prefix of ['placed','library']){
  $(prefix+'-target').onchange=()=>{combineOptions(prefix,prefix==='placed'?current():{id:''})};
  $(prefix+'-insert').onclick=async()=>{
   const moving=prefix==='placed',asset=layout.assets.find(a=>a.id===(moving?current()?.assetId:assetId));
   if(!asset||busy||picking)return;
   const item=moving?current():newItem(asset),insertId=$(prefix+'-target').value;
   if(!insertId||item.locked)return;
   if(await commit({...item,type:moving?'transform':'place',insertId},()=>{selected=item.id})){
    notice('已插入，可用离地高度或 Ctrl 微调深度。');focusRoom()
   }
  };
 }
 $('choose-position').onclick=()=>void chooseSpot(false);
 $('choose-surface').onclick=()=>void chooseSpot(false,true);
 $('move-to-surface').onclick=()=>void chooseSpot(true,true);
 $('move-on-plan').onclick=()=>void chooseSpot(true);
 $('placed-list').onchange=e=>{onInteraction();selected=e.target.value;popupId='';draft=null;fields();paint();if(selected)focusRoom()};
 $('item-device').onchange=e=>void commit({type:'set-device',id:selected,device:e.target.value});
 function refreshSeat(){
  if($('quick-turn').hidden||$('seat-actions').hidden)return;
  const other=!!actions.hasGuest?.();
  const table=$('seat-actions').dataset.table==='yes';
  $('sit-here').hidden=table;
  $('guest-sit-here').hidden=table||!other;
  const mine=table?'坐到桌边':'我来坐';
  if($('my-seat-here').textContent!==mine)$('my-seat-here').textContent=mine;
  const title='请主住户坐下';
  if($('sit-here').textContent!==title)$('sit-here').textContent=title;
 }
 $('my-seat-here').onclick=()=>{
  const i=current();
  if(editing||!ready||busy||!i||i.id!==popupId||i.id!==$('seat-actions').dataset.item)return;
  const reason=actions.sitPlayer(i.id);
  if(reason){$('seat-feedback').textContent=reason;paint();return}
  dismiss();paint();
 };
 for(const other of [false,true]){
  $(other?'guest-sit-here':'sit-here').onclick=()=>{
   const i=current();
   if(editing||!ready||busy||!i||i.id!==popupId||i.id!==$('seat-actions').dataset.item)return;
   const reason=actions.sit?.(i.id,other);
   if(reason){
    let message=reason;
    if(reason.startsWith('暂时不能入座')){
     const objects=furnishingsForResident(layout),seat=objects.find(v=>v.id===i.id);
     const cushion=seat&&objects.find(o=>o!==seat&&/抱枕|靠枕|靠垫|cushion|pillow/i.test(o.name)&&
      o.y>seat.y&&Math.hypot(o.x-seat.x,o.z-seat.z)<Math.min(seat.w,seat.d)*.5);
     if(cushion)message='座面上有靠枕，请先移开靠枕再试。';
    }
    $('seat-feedback').textContent=message;paint();return;
   }
   dismiss();paint();
  };
 }
 $('drawer-cabinet').onclick=()=>$('quick-cabinet').click();
 $('quick-tv').onclick=$('drawer-tv').onclick=()=>{const i=current();if(i)tv.inspect(i,layout.assets.find(a=>a.id===i.assetId))};
 $('quick-remove').onclick=$('remove-item').onclick=()=>void commit({type:'remove',id:selected},()=>{selected=''});
 function preview(patch,sweep=false){
  const item=current();if(!editing||!item||item.locked||busy)return;
  const asset=layout.assets.find(a=>a.id===item.assetId);
  const before=draft||item,next=fitItem(asset,{...before,...patch});
  if(!canMove(before,next,sweep)){fields();return}
  if(!draft)++reading;
  draft=next;fields();paint();
 }
 function canMove(before,next,sweep){
  if(sweep){
   const f=sweepFraction(layout,before,next);
   if(f<1){
    for(const k of ['x','y','z'])next[k]=Math.round(((before[k]??0)+((next[k]??0)-(before[k]??0))*f)*1000)/1000;
    notice('已碰到家具边缘',true);
   }
  }
  const blocked=obstruction(layout,next,before);
  if(blocked){notice('与「'+blocked+'」相碰',true);return false}
  return true;
 }
 function saveTransform(){
  const next=draft;if(!next){drain();return}
  const before=current();
  if(before&&['x','y','z','size','rotation','pitch','roll'].every(k=>(before[k]??0)===(next[k]??0))){draft=null;drain();return}
  void commit({...next,type:'transform'});
 }
 function turn(angle,key='rotation'){
  const item=current();if(!editing||!item||item.locked||busy||drag||!Number.isFinite(angle)){fields();return}
  const next={...item,[key]:key==='rotation'?degrees(angle):tiltDegrees(angle)},asset=layout.assets.find(a=>a.id===item.assetId);
  if(item.size>maxItemSize(asset,next.rotation,next.pitch,next.roll)){fields();notice('这个角度超出户型范围，请先缩小家具。',true);return}
  preview({[key]:next[key]});saveTransform();
 }
 for(const button of document.querySelectorAll('[data-turn]'))button.onclick=()=>turn((current()?.rotation??0)+Number(button.dataset.turn));
 $('item-rotation').onchange=e=>turn(e.target.valueAsNumber);
 for(const key of ['pitch','roll'])$('item-'+key).onchange=e=>turn(e.target.valueAsNumber,key);
 $('item-slider').oninput=e=>preview({size:Number(e.target.value)});
 $('item-slider').onchange=saveTransform;
 $('item-slider').onpointercancel=()=>{draft=null;fields();paint();drain()};
 for(const [id,key] of [['item-size','size'],['item-x','x'],['item-z','z'],['item-y','y']]){
  $(id).onchange=e=>{const n=e.target.valueAsNumber;if(!Number.isFinite(n)){fields();return}preview({[key]:key==='size'?clampSize(n,layout.assets.find(a=>a.id===current().assetId),current().rotation??0,current().pitch,current().roll):n});saveTransform()};
 }
 for(const b of document.querySelectorAll('[data-lock]'))b.onclick=()=>{
  const item=current();if(item)void commit({type:'set-lock',id:item.id,locked:!item.locked},focusRoom);
 };
 // Keep the latest requested position visible while an earlier keypress is being saved.
 async function saveNudges(){
  nudging=busy=true;++reading;draw();
  try{
   while(nudge){
    const snapshot=nudge,data=await postCommand({...snapshot,type:'transform'});
    if(nudge===snapshot)nudge=null;
    apply(data);
   }
   notice('家具位置已保存');
  }catch(e){nudge=null;pending=true;notice(e.message,true);paint()}
  finally{nudging=busy=false;draw();drain()}
 }
 const directions={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
 function keyboardItem(e){
  if(!editing||editingBlocked(document)||picking||!ready||busy&&!nudging||e.altKey||e.metaKey||e.isComposing||e.defaultPrevented)return;
  if(e.target!==viewport&&e.target!==document.body&&!e.target.closest?.('#plan,#stage'))return;
  if(e.target.closest?.('input,select,textarea,button,a,[role=button],[contenteditable=true]'))return;
  const item=nudge||draft||current();
  if(item&&!item.locked)return item;
 }
 function moveByKey(e,item,vertical=0){
  const step=e.shiftKey ? .5 : .1;
  const [dx,dz]=directions[e.key]||[0,0],delta=groundDelta(dx*step,dz*step);
  const next=fitItem(layout.assets.find(a=>a.id===item.assetId),{...item,x:item.x+delta.x,z:item.z+delta.z,y:(item.y??0)+vertical*step});
  if(!canMove(item,next,true))return;
  if(next.x===item.x&&next.z===item.z&&next.y===(item.y??0))return;
  if(drag){draft=next;fields();paint();return}
  nudge=next;fields();paint();if(!nudging)void saveNudges();
 }
 // A bare Control release is distinguishable from Ctrl+C, Ctrl+wheel and other shortcuts.
 let controlItem=null;
 const cancelControl=()=>{controlItem=null};
 for(const event of ['pointerdown','wheel','focusin'])document.addEventListener(event,cancelControl,true);
 window.addEventListener('blur',cancelControl);
 document.addEventListener('keydown',e=>{
  const item=keyboardItem(e);
  if(e.key==='Control'){
   if(!e.repeat)controlItem=item?.id??null;
   return;
  }
  cancelControl();
  if(!item||e.ctrlKey||(!directions[e.key]&&e.key!==' '))return;
  e.preventDefault();moveByKey(e,item,e.key===' '?1:0);
 });
 document.addEventListener('keyup',e=>{
  if(e.key!=='Control')return;
  const item=keyboardItem(e);
  if(item&&controlItem===item.id){e.preventDefault();moveByKey(e,item,-1)}
  cancelControl();
 });
 function dismiss(){popupId='';$('quick-turn').hidden=true}
 $('quick-close').onclick=()=>{dismiss();focusRoom()};
 document.addEventListener('keydown',e=>{if(e.key==='Escape')dismiss()});
 if(channel)channel.onmessage=e=>{if(e.data>layout.revision)void refresh()};
 window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refresh()});
 window.addEventListener('home:resume',()=>void refresh());
 draw();const initial=refresh();
 return {
  initial,open,editing:()=>editing,
  clearSelection(){dismiss();selected='';fields();$('placed-list').value='';paint()},
  setEditing(value){
   if(picking||busy||press){notice('请先完成当前操作。',true);return false}
   editing=value;controlItem=null;draft=null;drag=null;dismiss();fields();paint();drain();return true;
  },
  model,dismiss,tv,playerFeedback:actions.playerFeedback,refreshSeat,refreshIfNew:rev=>{if(!ready)void initial.then(()=>{if(ready&&rev>layout.revision)void refresh()});else if(rev>layout.revision)void refresh()},menuVisible:()=>!$('quick-turn').hidden,report:message=>notice(message,true),
  blocked(item,source){return obstruction(layout,item,layout.items.find(i=>i.id===item.id),source)},
  anchor(x,y){
   const menu=$('quick-turn');if(menu.hidden)return;
   const box=viewport.getBoundingClientRect(),left=x-box.left,top=y-box.top;
   menu.style.visibility=left<0||left>box.width||top<-menu.offsetHeight||top>box.height?'hidden':'visible';
   menu.style.left=Math.max(4,Math.min(box.width-menu.offsetWidth-4,left-menu.offsetWidth/2))+'px';
   menu.style.top=Math.max(4,Math.min(box.height-menu.offsetHeight-4,top-menu.offsetHeight-7))+'px';
  },
  start(id,point,e){
   const item=layout.items.find(i=>i.id===id);if(!point||!item||busy||press||picking)return false;
   // Opening the TV controls selects no resident. Only an explicit invitation does.
   const asset=layout.assets.find(a=>a.id===item.assetId);
   if(editing||!asset||!isTelevision(item,asset)&&!seatType(asset.name)&&!playerTable(asset.name)&&!/衣柜|鞋.*柜|衣橱|衣帽柜/.test(asset.name))onInteraction();
   if($('placed-page').hidden)$('tab-furniture').click();
   press={id,x:e.clientX,y:e.clientY,moved:false};if(popupId!==id)dismiss();
   ++reading;selected=id;draft=null;drag=!editing||item.locked?null:{dx:item.x-point.x,dz:item.z-point.z};focusRoom();draw();paint();return true;
  },
  move(point,e){
   if(!press||!point)return;
   if(!press.moved&&Math.hypot(e.clientX-press.x,e.clientY-press.y)<5)return;
   press.moved=true;dismiss();if(drag)preview({x:point.x+drag.dx,z:point.z+drag.dz},true);
  },
  end(cancelled,e){
   if(!press)return;
   const tap=!cancelled&&!press.moved&&Math.hypot(e.clientX-press.x,e.clientY-press.y)<5;
   const id=press.id;press=null;drag=null;
   if(tap){
    const item=current(),asset=layout.assets.find(a=>a.id===item?.assetId);
    if(!editing&&item&&asset&&isTelevision(item,asset)){
     dismiss();fields();paint();drain();tv.inspect(item,asset);return;
    }
    $('seat-feedback').textContent='';popupId=popupId===id?'':id;fields();paint();drain()
   }
   else if(cancelled){draft=null;fields();paint();drain()}else saveTransform();
  },
 };
}
