/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {rooms,width,depth} from './house.mjs';
import {roomAt} from './resident-path.mjs';
import {imageUrl} from './layout.mjs';
import {phoneLayout} from './home-runtime.mjs';

// Views over the existing library. Never change the user's stored categories.
const groups=[
 ['软装',/装饰画|花纹镜|玄关镜|封面书|床单|床品|靠枕|枕头|抱枕|毯|窗帘|垫(?!子床)|布艺|被子|被套|坐垫|rug|curtain|cushion|pillow/i],
 ['坐具',/沙发|座椅|椅|凳(?!地柜)|sofa|chair|stool|bench/i],
 ['桌几',/桌|茶几|写字台|desk|table/i],
 ['花艺',/花瓶|花束|插花|花盆|盆栽|绿植|吊盆|多肉|绣球|花卉|树|plant|flower|vase/i],
 ['灯电',/灯|开关|冰箱|空调|洗衣机|烘干机|电视(?!墙|柜)|电脑|电器|显示器|lamp|light|television|laptop|monitor/i],
 ['收纳',/洗衣篮|柜|架(?!床)|收纳|衣橱|置物|衣帽|衣箱|cabinet|wardrobe|shelf/i],
 ['厨卫',/马桶|水槽|水龙头|灶|洗漱|卫生间|盥洗|淋浴|浴缸|岛台|操作台|厨|sink|toilet|shower/i],
 ['床具',/床|bed/i]
];
export function family(name){
 if(/床[垫架]|bed\s*frame|mattress/i.test(name))return '床具';
 return groups.find(([,re])=>re.test(name))?.[0]||'其他';
}
const text=s=>String(s??'').normalize('NFKC').toLowerCase().trim();
export function matches(query,...parts){
 const bag=text(parts.join(' '));
 return text(query).split(/\s+/).every(t=>bag.includes(t));
}
export function facets(rows,order,key,pool=rows){
 const totals=new Map();
 for(const row of rows)totals.set(row.group,(totals.get(row.group)||0)+1);
 // Keep the selected room/type during a search, even if that query has zero results.
 const active=key&&pool.some(r=>r.group===key)?key:'';
 return {active,items:active?rows.filter(r=>r.group===active):rows,
  buttons:[['','全部',rows.length],...order.filter(([id])=>totals.has(id)||id===active).map(([id,name])=>[id,name,totals.get(id)||0])]};
}
const roomOrder=[...rooms.map(r=>[r.id,r.name]),['yard','庭院'],['edge','交界处']];
const typeOrder=[...groups.map(([name])=>[name,name]),['其他','其他']];
const $=id=>document.getElementById(id);
// A collapsed strip scrolls independently of the list. Reveal a newly
// selected chip without moving the scroll position of its parent drawer.
function setupStrip(host){
 const row=host.parentElement,more=host.nextElementSibling;
 const mobile=matchMedia(phoneLayout);
 const kind=host.id==='room-facets'?'房间':'用途';
 function expand(open){
  more.setAttribute('aria-expanded',String(open));
  more.setAttribute('aria-label',open?'收起'+kind+'筛选':'展开全部'+kind);
 }
 function fit(){
  if(!mobile.matches||!host.clientWidth||more.getAttribute('aria-expanded')==='true')return;
  more.hidden=host.scrollWidth<=host.clientWidth;
  const chip=host.querySelector('[aria-pressed=true]');
  if(!chip)return;
  const a=host.getBoundingClientRect(),b=chip.getBoundingClientRect();
  if(b.left<a.left)host.scrollLeft+=b.left-a.left;
  else if(b.right>a.right)host.scrollLeft+=b.right-a.right;
 }
 more.onclick=()=>{
  expand(more.getAttribute('aria-expanded')!=='true');
  fit();
 };
 host.addEventListener('click',e=>{
  if(!mobile.matches||!e.target.closest('button'))return;
  expand(false);
  fit();
 });
 mobile.addEventListener('change',()=>{expand(false);fit()});
 new ResizeObserver(fit).observe(row);
 return fit;
}
function chipBar(host,result,onPick,fit){
 const key=JSON.stringify(result.buttons);
 let changed=host.dataset.items!==key;
 if(changed){
  host.dataset.items=key;
  host.replaceChildren(...result.buttons.map(([value,label,total])=>{
   const b=document.createElement('button'),n=document.createElement('small');
   b.type='button';b.dataset.filter=value;b.setAttribute('aria-label',label+'，'+total+' 件');n.textContent=total;b.append(label,n);
   b.onclick=()=>onPick(value);return b;
  }));
 }
 for(const el of host.children){
  const active=String(el.dataset.filter===result.active);
  if(el.getAttribute('aria-pressed')!==active){el.setAttribute('aria-pressed',active);changed=true}
 }
 if(changed)fit();
}
function tile(row,choose){
 const b=document.createElement('button'),img=document.createElement('img'),label=document.createElement('span');
 b.type='button';img.loading='lazy';img.decoding='async';img.alt='';img.src=imageUrl(row.asset.views.front);
 label.textContent=row.asset.name;
 b.dataset.key=row.id;b.title=(row.number?'#'+row.number+' · ':'')+row.asset.name+(row.locked?' · 已锁定':'');
 b.className='furn-tile';b.append(img,label);b.onclick=()=>choose(row.id);
 if(row.locked){b.classList.add('locked');b.setAttribute('aria-label',b.title)}
 return b;
}
export function shelf(selectItem,selectAsset,refresh){
 let room='',type='',lastGallery='',lastGrid='',source=null,placed=[],assets=[];
 const names=new Map(roomOrder);
 const fitRooms=setupStrip($('room-facets')),fitAssets=setupStrip($('asset-facets'));
 const placedInput=$('placed-query'),assetInput=$('asset-query');
 function resetAssets(){type='';assetInput.value=''}
 function filter(input){
  input.addEventListener('input',()=>refresh());
  input.addEventListener('keydown',e=>{
   if(e.key==='Escape'&&!e.isComposing&&input.value){
    e.preventDefault();e.stopPropagation();input.value='';refresh();
   }
  });
 }
 filter(placedInput);filter(assetInput);
 function sync(layout,category,preferred){
  if(layout!==source){
   source=layout;lastGallery=lastGrid='';
   const cats=new Map(layout.categories.map(c=>[c.id,c.name]));
   const index=new Map(layout.assets.map(a=>[a.id,a]));
   assets=layout.assets.map(asset=>({id:asset.id,asset,group:family(asset.name),label:cats.get(asset.category)}));
   placed=layout.items.map((v,i)=>({id:v.id,number:i+1,asset:index.get(v.assetId),group:roomAt(v.x,v.z)||(v.x<0||v.z<0||v.x>width||v.z>depth?'yard':'edge'),locked:v.locked}));
  }
  const g=facets(placed.filter(r=>matches(placedInput.value,r.asset.name,names.get(r.group),r.number,r.locked?'锁定':'')),roomOrder,room,placed);
  room=g.active;
  chipBar($('room-facets'),g,v=>{room=v;refresh()},fitRooms);
  const galleryKey=JSON.stringify([room,placedInput.value]);
  if(galleryKey!==lastGallery){
   lastGallery=galleryKey;
   const fragment=document.createDocumentFragment();
   for(const [id,name] of roomOrder){
    const cluster=g.items.filter(r=>r.group===id);
    if(!cluster.length)continue;
    const h=document.createElement('h3'),n=document.createElement('span');
    n.textContent=cluster.length+' 件';h.append(name,n);fragment.append(h);
    for(const row of cluster)fragment.append(tile(row,selectItem));
   }
   $('placed-gallery').replaceChildren(fragment);$('placed-empty').hidden=!!g.items.length;
  }
  const pool=category?assets.filter(r=>r.asset.category===category):assets;
  const rows=pool.filter(r=>matches(assetInput.value,r.asset.name,r.group,r.label));
  const a=facets(rows,typeOrder,type,pool);type=a.active;
  chipBar($('asset-facets'),a,v=>{type=v;refresh()},fitAssets);
  const chosen=a.items.find(r=>r.id===preferred)||a.items[0],grid=$('asset-grid');
  const gridKey=JSON.stringify([category,type,assetInput.value]);
  if(lastGrid!==gridKey){
   lastGrid=gridKey;grid.replaceChildren(...a.items.map(r=>tile(r,selectAsset)));
   $('asset-empty').textContent=chosen?'':assetInput.value?'没有匹配的素材，试试别的名称或分类。':'这个分类还没有家具。';
  }
  for(const b of grid.children){
   const value=String(b.dataset.key===chosen?.id);
   if(b.getAttribute('aria-pressed')!==value)b.setAttribute('aria-pressed',value);
  }
  if(chosen){
   const img=$('choice-thumb'),next=imageUrl(chosen.asset.views.front);
   if(img.getAttribute('src')!==next)img.src=next;
  }
  return chosen?.asset;
 }
 // Only the hovered tile gets a moving glint. No scene tick or idle animation.
 const motion=matchMedia('(prefers-reduced-motion: reduce)');
 for(const pane of document.querySelectorAll('#furniture-panel,.head>.glass,.toolbar,.camera,#furniture-toggle')){
  let last;
  pane.addEventListener('pointermove',e=>{
   if(e.pointerType!=='mouse'||motion.matches)return;
   const node=e.target.closest('.furn-tile,.swatches button,.finish-preview')||
    (pane.id==='furniture-panel'&&!e.target.closest('.drawer-head,.drawer-tabs')?null:pane);
   if(node!==last){last?.style.removeProperty('--glint');last=node}
   if(!node)return;
   const r=node.getBoundingClientRect();
   node.style.setProperty('--glint',Math.round(e.clientX-r.left)+'px '+Math.round(e.clientY-r.top)+'px');
  },{passive:true});
  pane.addEventListener('pointerleave',()=>{last?.style.removeProperty('--glint');last=null});
 }
 return {sync,resetAssets};
}

