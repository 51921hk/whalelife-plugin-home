/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {middlePan} from './pointer.mjs';
import {width,depth,rooms,walls,wallsWith,zoneOf,center,wallSections} from './house.mjs';
import {footprint,imageUrl,fitItem,maxElevation} from './layout.mjs';
const ns='http://www.w3.org/2000/svg';
function el(tag,props,parent){const n=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(props))n.setAttribute(k,String(v));parent.append(n);return n}
import {tones,previewUrl,surfaces,wallInk} from './material-samples.mjs';
const margin=.72,baseBox=[-margin,-margin-.2,width+margin*2,depth+margin*2+.45];
const planViews=new WeakMap();
export function planZoom(host,onChange){
 const state={box:[...baseBox],zoom:1,last:null};planViews.set(host,state);
 let moved=false;try{
  const p=JSON.parse(localStorage.getItem('home-camera-2d'));
  if(p?.box?.length===4&&p.box.every(Number.isFinite)&&p.box[2]>0&&p.box[3]>0&&p.zoom>=.68&&p.zoom<=5){state.box=p.box;state.zoom=p.zoom}
 }catch{}
 function save(){if(moved)try{localStorage.setItem('home-camera-2d',JSON.stringify({box:state.box,zoom:state.zoom}));moved=false}catch{}}
 window.addEventListener('pagehide',save);document.addEventListener('visibilitychange',()=>{if(document.hidden)save()});
 function updateBox(){
  moved=true;host.querySelector('svg')?.setAttribute('viewBox',state.box.join(' '));onChange();
 }
 middlePan(host,(x,y,X,Y)=>{
  const matrix=host.querySelector('svg')?.getScreenCTM();if(!matrix)return;
  const inverse=matrix.inverse(),a=new DOMPoint(x,y).matrixTransform(inverse),b=new DOMPoint(X,Y).matrixTransform(inverse);
  state.box[0]+=a.x-b.x;state.box[1]+=a.y-b.y;updateBox();
 });
 new ResizeObserver(onChange).observe(host);
 function magnify(f,event,centered=false){
  const svg=host.querySelector('svg'),ctm=svg?.getScreenCTM();if(!ctm)return;
  const [x,y,w,h]=state.box,rect=svg.getBoundingClientRect();
  const anchor=centered?null:state.last;
  const px=event?.clientX??rect.left+rect.width*(anchor?.x??.5),py=event?.clientY??rect.top+rect.height*(anchor?.y??.5);
  const p=new DOMPoint(px,py).matrixTransform(ctm.inverse());
  const next=Math.min(5,Math.max(.68,state.zoom*f)),factor=state.zoom/next;
  state.box=[p.x+(x-p.x)*factor,p.y+(y-p.y)*factor,w*factor,h*factor];state.zoom=next;
  updateBox();
 }
 host.addEventListener('pointermove',e=>{const r=host.querySelector('svg')?.getBoundingClientRect();if(r)state.last={x:(e.clientX-r.left)/r.width,y:(e.clientY-r.top)/r.height}});
 host.addEventListener('wheel',e=>{e.preventDefault();const pixels=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?host.clientHeight:1);magnify(Math.exp(-pixels*.0015),e)},{passive:false});
 return {magnify,bookmark(){
  const box=state.box.slice(),{zoom,last}=state;
  return ()=>{state.box=box.slice();state.zoom=zoom;state.last=last;updateBox()};
 },locate(x,z,closeUp=false){
  if(closeUp)state.last=null;
  state.zoom=2.6;const w=baseBox[2]/state.zoom,h=baseBox[3]/state.zoom;
  state.box=[x-w/2,z-h/2,w,h];updateBox();
 },showAll(){
  state.box=[...baseBox];state.zoom=1;state.last=null;
  updateBox();
 }};
}
export function renderPlan(host,look,openDoors,toggleDoor,selectWindow){
 const focused=host.contains(document.activeElement)?document.activeElement.dataset?.door:null;
 const svg=document.createElementNS(ns,'svg');svg.setAttribute('role','group');svg.setAttribute('aria-label','全屋平面、家具、门窗和八个功能空间');host.replaceChildren(svg);
 svg.setAttribute('viewBox',(planViews.get(host)?.box??baseBox).join(' '));
 function line(x1,y1,x2,y2,color,weight=.025){return el('line',{x1,y1,x2,y2,stroke:color,'stroke-width':weight},svg)}
 const defs=el('defs',{},svg);
 for(const id of new Set(Object.values(look.floors))){
  const repeat=surfaces[id].metres,p=el('pattern',{id:'floor-'+id,width:repeat,height:repeat,patternUnits:'userSpaceOnUse'},defs);
  el('rect',{width:repeat,height:repeat,fill:tones[id]},p);
  el('image',{href:previewUrl(id),width:repeat,height:repeat},p);
 }
 for(const room of rooms){const [x,z,X,Z]=room.bounds;el('rect',{x,y:z,width:X-x,height:Z-z,fill:'url(#floor-'+look.floors[room.id]+')'},svg)}
 for(const s of wallsWith(look.windows)){
  const pos=(u,n=0)=>s.axis==='x'?[u,s.at+n]:[s.at+n,u];
  const part=(a,b)=>{
   if(b<=a)return;line(...pos(a),...pos(b),wallInk,s.t);
   for(const seg of wallSections(s,a,b))for(const [room,sign] of [[seg.positive,1],[seg.negative,-1]]){
    if(room){const offset=sign*s.t*.49;line(...pos(seg.a,offset),...pos(seg.b,offset),tones[look.wallFinishes[room]],.045)}
   }
  };
  let at=s.start;
  for(const h of s.holes){part(at,h.a);at=h.b;
   if(h.kind==='window'){
    const chosen=h.id===look.windowId;
    line(...pos(h.a),...pos(h.b),chosen?'#249c90':'#aec8c5',chosen?.24:s.t*.90);
    for(let off of [-.05,.05])line(...pos(h.a,off),...pos(h.b,off),chosen?'#e2fff7':'#697d78',.016);
    if(selectWindow){
     const [x1,y1]=pos(h.a),[x2,y2]=pos(h.b);
     const hit=el('line',{x1,y1,x2,y2,'data-window':h.id,role:'button',tabindex:0,'aria-label':'编辑'+zoneOf(h.zone).name+'窗户',
       stroke:'transparent','stroke-width':19,'vector-effect':'non-scaling-stroke','pointer-events':'stroke'},svg);
     hit.onclick=()=>selectWindow(h.id);
     hit.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();selectWindow(h.id)}};
    }
   }
   else{
    const opened=openDoors.has(h.id),name=h.entry?'入户门':rooms.find(room=>room.id===h.id).name+'门';
    const g=el('g',{'data-door':h.id,role:'button',tabindex:0,'aria-label':name,'aria-pressed':opened},svg);
    el('title',{},g).textContent=(opened?'关闭':'打开')+name;
    const pivot=h.hinge==='low'?h.a:h.b,sgn=h.hinge==='low'?1:-1,len=h.b-h.a;
    const [x,z]=pos(pivot),angle=opened?Math.PI*(['bath','utility'].includes(h.id)?.5:.445):0;
    const sweep=q=>pos(pivot+sgn*len*Math.cos(q),len*Math.sin(q)*h.swing);
    const end=sweep(angle);
    if(opened){
     const pts=Array.from({length:19},(_,i)=>sweep(angle*i/18).join(','));
     el('polyline',{points:pts.join(' '),fill:'none',stroke:'#9f9f8d','stroke-width':.015,'stroke-dasharray':'.06 .04'},g);
    }
    const heading=Math.atan2(end[1]-z,end[0]-x)*180/Math.PI;
    el('path',{d:'M0 -.12h'+len+'v.24H0Z',transform:'translate('+x+' '+z+') rotate('+heading+')',fill:'transparent'},g);
    el('line',{x1:x,y1:z,x2:end[0],y2:end[1],stroke:'#9b7956','stroke-width':.05},g);
    for(const p of opened?[end,sweep(0)]:[end]){
     el('line',{x1:x,y1:z,x2:p[0],y2:p[1],stroke:'transparent','stroke-width':16,'vector-effect':'non-scaling-stroke','pointer-events':'stroke'},g);
    }
    let start=null;
    g.onpointerdown=e=>{start=e.isPrimary&&e.button===0?{x:e.clientX,y:e.clientY}:null};
    g.onpointermove=e=>{if(start&&Math.hypot(e.clientX-start.x,e.clientY-start.y)>6)start=null};
    g.onpointercancel=()=>{start=null};
    g.onclick=e=>{if(!e.detail||start&&Math.hypot(e.clientX-start.x,e.clientY-start.y)<=6)toggleDoor(h.id);start=null};
    g.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();if(!e.repeat)toggleDoor(h.id)}};
   }
  }part(at,s.end);
 }
 for(const room of rooms){const [x,y]=center(room);const tx=el('text',{x,y,class:'plan-caption','font-size':.405,'font-family':'Microsoft YaHei,sans-serif','font-weight':'600','text-anchor':'middle','dominant-baseline':'middle',fill:'#425548'},svg);tx.textContent=room.name}
 const south=walls.find(wall=>wall.outer==='south');
 const entry=south.holes.find(hole=>hole.entry);
 const marker=el('text',{class:'plan-caption',x:(entry.a+entry.b)/2,y:south.at+.5,'font-size':.33,'text-anchor':'middle',fill:'#566858'},svg);
 marker.textContent='↑ 入户';
 if(focused)svg.querySelector('[data-door="'+focused+'"]')?.focus({preventScroll:true});
}

export function drawPlanFurniture(host,state){
 const svg=host.querySelector('svg');if(!svg)return;
 let layer=svg.querySelector('.plan-furniture');if(!layer)layer=el('g',{class:'plan-furniture'},svg);
 layer.replaceChildren();
 const assets=new Map(state.assets.map(a=>[a.id,a]));
 for(const item of [...state.items].sort((a,b)=>(a.y??0)-(b.y??0))){
  const asset=assets.get(item.assetId);if(!asset)continue;
  const {w,d}=footprint(asset,item.size,item.pitch,item.roll),g=el('g',{'data-item':item.id,transform:'translate('+item.x+' '+item.z+') rotate('+(item.rotation??0)+')'},layer);
  el('title',{},g).textContent=asset.name+' · 离地 '+(item.y??0)+' 米';
  el('rect',{x:-w/2,y:-d/2,width:w,height:d,rx:.04,fill:'#faf7ef','fill-opacity':.68,stroke:state.selected===item.id?'#3d6854':'#8f9987','stroke-width':state.selected===item.id?.055:.025},g);
  el('image',{x:-w/2,y:-d/2,width:w,height:d,href:imageUrl(asset.views.top||asset.views.front),preserveAspectRatio:'xMidYMid meet','pointer-events':'none'},g);
 }
}
function planPoint(host,e){
 const matrix=host.querySelector('svg')?.getScreenCTM();if(!matrix)return null;
 const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());return {x:p.x,z:p.y};
}

export function planPositionPicker(host,blocked){
 let session=null,pointer=null;
 const roomLabel=document.getElementById('placement-room');
 function redraw(){
  if(!session)return;
  const svg=host.querySelector('svg');if(!svg)return;
  const {asset,position,item}=session;
  let g=svg.querySelector('.placement-preview');
  if(!g){
   g=el('g',{class:'placement-preview','pointer-events':'none','aria-hidden':'true'},svg);
   const {w,d}=footprint(asset,item.size,item.pitch,item.roll),rect={x:-w/2,y:-d/2,width:w,height:d};
   el('rect',{...rect,fill:'#cfebcd','fill-opacity':.7},g);
   el('image',{...rect,href:imageUrl(asset.views.top||asset.views.front),opacity:.84,preserveAspectRatio:'xMidYMid meet'},g);
   el('rect',{...rect,fill:'none',stroke:'#234f37','stroke-width':2,'stroke-dasharray':'5 3','vector-effect':'non-scaling-stroke'},g);
   el('circle',{cx:0,cy:0,r:.065,fill:'#234f37',stroke:'white','stroke-width':.025},g);
  }
  g.setAttribute('visibility',position?'visible':'hidden');
  if(position)g.setAttribute('transform','translate('+position.x+' '+position.z+') rotate('+(item.rotation??0)+')');
 }
 function aim(point){
  const {asset,item}=session;
  if(point)session.cursor=point;
  const room=point&&rooms.find(({bounds:[x,z,X,Z]})=>point.x>=x&&point.x<=X&&point.z>=z&&point.z<=Z);
  session.position=room?fitItem(asset,{...item,...point}):null;
  const p=session.position;
  roomLabel.textContent=p?room.name+' · 东西 '+p.x.toFixed(2)+' m · 南北 '+p.z.toFixed(2)+' m':'请选择户型内的地面';
  if(session.sample){
   const surface=p&&session.sample(p.x,p.z);
   if(!surface){
    session.position=null;roomLabel.textContent='请选择已载入的 GLB 家具表面';
   }else if(surface.y>maxElevation(asset,item.size,item.pitch,item.roll)){
    session.position=null;roomLabel.textContent='此处上方空间不足，请换个位置或缩小物品';
   }else{
    p.y=Math.round(surface.y*1000)/1000;p.supportId=surface.id;
    roomLabel.textContent=surface.name+' · 表面高度 '+p.y.toFixed(3)+' m';
   }
  }
  if(session.position){
   const name=blocked(p,!!session.sample);
   if(name){session.position=null;roomLabel.textContent='与「'+name+'」相碰，请换个位置'}
  }
  redraw();
 }
 function finish(point){
  if(!session)return;
  const resolve=session.resolve;session=null;pointer=null;
  host.querySelector('.placement-preview')?.remove();resolve(point);
 }
 document.getElementById('cancel-placement').onclick=()=>finish(null);
 // Capture the gesture before a door or an existing piece underneath can handle it.
 host.addEventListener('pointerdown',e=>{
  if(!session)return;e.stopImmediatePropagation();
  if(e.button!==0||!e.isPrimary||pointer!==null)return;
  pointer=e.pointerId;host.setPointerCapture(pointer);e.preventDefault();aim(planPoint(host,e));
 },true);
 host.addEventListener('pointermove',e=>{
  if(!session)return;e.stopImmediatePropagation();
  if(e.isPrimary&&(pointer===null||e.pointerId===pointer))aim(planPoint(host,e));
 },true);
 host.addEventListener('pointerup',e=>{
  if(!session)return;e.stopImmediatePropagation();
  if(e.pointerId!==pointer)return;
  pointer=null;aim(planPoint(host,e));if(session.position)finish(session.position);
 },true);
 for(const type of ['pointercancel','lostpointercapture'])host.addEventListener(type,e=>{
  if(session&&e.pointerId===pointer)pointer=null;
 },true);
 document.addEventListener('keydown',e=>{
  if(!session||e.altKey||e.ctrlKey||e.metaKey||e.isComposing)return;
  if(e.key==='Escape'){e.preventDefault();finish(null);return}
  if(e.target!==host.closest('.viewport')&&e.target!==document.body)return;
  if(e.key==='Enter'&&session.position){e.preventDefault();finish(session.position);return}
  const dir={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];if(!dir)return;
  e.preventDefault();const p=session.position||session.cursor||session.item,step=e.shiftKey ? .5 : .1;
  aim({x:p.x+dir[0]*step,z:p.z+dir[1]*step});
 },true);
 return {redraw,pick(asset,item,sample){
  return new Promise(resolve=>{session={asset,item,sample,resolve,position:null};aim(item)});
 }};
}
export function enablePlanDrag(host,controls){
 let pointer=null;
 host.addEventListener('pointerdown',e=>{
  const id=e.target.closest('[data-item]')?.dataset.item;
  if(e.button!==0||pointer!==null)return;
  if(!id){controls.dismiss();return}
  if(!controls.start(id,planPoint(host,e),e))return;
  pointer=e.pointerId;host.setPointerCapture(pointer);e.preventDefault();
 });
 host.addEventListener('pointermove',e=>{if(e.pointerId===pointer)controls.move(planPoint(host,e),e)});
 for(const type of ['pointerup','pointercancel','lostpointercapture'])host.addEventListener(type,e=>{
  if(e.pointerId===pointer){pointer=null;controls.end(type!=='pointerup',e)}
 });
}
