/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {skies,plainSky} from './home-weather.mjs';

const $=id=>document.getElementById(id);
const symbols={
 sun:'<circle cx="12" cy="12" r="4.4"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2.2 2.2m11.6 11.6L20 20M4 20l2.2-2.2M17.8 6.2L20 4"/>',
 cloud:'<path d="M7 18a5 5 0 1 1 0-10 6.8 6.8 0 0 1 13 2A4.2 4.2 0 0 1 18 18Z"/>',
 rain:'<path d="M5.5 14a4 4 0 0 1 1-8 6 6 0 0 1 11.4 1 3.8 3.8 0 0 1 .7 7H18M8 16l-2 4m7-5-3 7m7-5-2 4"/>',
 snow:'<path d="M12 1v22M3 6l18 12M3 18L21 6M9 3l3 3 3-3M9 21l3-3 3 3M3 10l4-1-1-4m12 14-1-4 4-1m-18 0 4 1-1 4M18 5l-1 4 4 1"/>'
};
export function weatherPanel(getScene){
 const box=$('wx-picker'),note=$('wx-status');
 let current=plainSky(),last='',busy=false;
 function adopt(v){
  if(!v||v.revision<current.revision)return;
  const key=[v.revision,v.weather].join(':');
  if(last===key)return;
  const changed=last&&current.weather!==v.weather;
  last=key;current=v;
  for(const b of box.children)b.setAttribute('aria-pressed',String(b.dataset.sky===v.weather));
  for(const k of ['auto','plants','lights'])$('wx-'+k).checked=v[k];
  $('wx-real').setAttribute('aria-pressed',String(!!v.real));
  $('wx-manual').hidden=$('wx-sync').hidden=!v.real;
  const status=v.syncedAt?skies[v.weather]+' · '+v.temperature+' °C · '+new Date(v.syncedAt).toTimeString().slice(0,5)+' 同步':'正在同步天气…';
  if(message?.textContent.startsWith('正在刷新'))message.textContent='';
  $('wx-reading').textContent=note.textContent=v.real?
   (v.stale?(v.syncedAt?'暂时离线，沿用 '+status:'暂时离线，保持当前天气，稍后自动重试'):status):
    v.auto?'每两小时轮换，手选后固定':'仅模拟家中天气，不使用定位';
  getScene()?.environment(v);
  // Fetch the revised built-in window title through the normal agenda clients.
  if(changed)document.dispatchEvent(new Event('home:rhythm'));
 }
 const dialog=$('wx-dialog'),message=$('wx-message'),choices=$('wx-choices');
 async function command(cmd){
  const res=await fetch('./weather',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(cmd),signal:AbortSignal.timeout(6400)});
  const v=await res.json();if(!res.ok||v.error)throw Error(v.error||'请求失败，请重试');
  return v;
 }
 $('wx-real').onclick=()=>{message.textContent='';dialog.showModal()};
 $('wx-close').onclick=()=>dialog.close();
 $('wx-manual').onclick=()=>void save('weather',current.weather);
 let seq=0;
 dialog.onclose=()=>{
  $('home-atmosphere').open=true;
  seq++;choices.replaceChildren();$('wx-follow').reset();$('wx-search').reset();
 };
 async function search(cmd){
  const id=++seq;message.textContent='正在查询城市…';choices.replaceChildren();
  try{
   const {places}=await command(cmd);
   if(id!==seq)return;
   message.textContent=places.length?'选择一座城市，确认后再启用。':'没找到城市，可以直接填写经纬度。';
   for(const p of places){
    const b=document.createElement('button');b.type='button';b.textContent=p.label;
    b.onclick=()=>{
     $('wx-lat').value=p.latitude;$('wx-lon').value=p.longitude;
     message.textContent='已选择 '+p.label;choices.replaceChildren();$('wx-apply').focus();
    };
    choices.append(b);
   }
  }catch{if(seq===id)message.textContent='城市查询暂不可用，请稍后再试或填写经纬度。'}
 }
 $('wx-search').onsubmit=e=>{e.preventDefault();void search({op:'search',query:$('wx-city').value})};
 $('wx-locate').onclick=()=>void search({op:'locate'});
 $('wx-refresh').onclick=()=>void save(null,null,{op:'refresh'});
 $('wx-follow').onsubmit=e=>{
  e.preventDefault();
  void save(null,null,{op:'follow',latitude:$('wx-lat').valueAsNumber,longitude:$('wx-lon').valueAsNumber});
 };
 async function save(key,value,cmd={key,value}){
  if(busy)return;
  busy=true;$('wx').inert=true;
  try{
   const v=await command(cmd);
   adopt(v);
   if(cmd.op==='follow')dialog.close();
   if(cmd.op==='refresh')message.textContent=v.cached?'刚刚检查过，1 分钟内沿用这次结果。':'正在刷新，离线时保留当前天气。';
  }catch{
   last='';adopt(current);(dialog.open?message:note).textContent='未能保存，请重试';
  }finally{busy=false;$('wx').inert=false}
 }
 for(const [k,label] of Object.entries(skies)){
  const b=document.createElement('button');b.type='button';b.dataset.sky=k;
  b.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">'+symbols[k]+'</svg>';
  b.append(label);b.onclick=()=>void save('weather',k);box.append(b);
 }
 for(const k of ['auto','plants','lights'])$('wx-'+k).onchange=e=>void save(k,e.target.checked);
 document.addEventListener('home:environment',e=>adopt(e.detail.climate));
 adopt(current);
 const climate=()=>current;
 // Only on a completed scene load / wake, never from the frame loop.
 climate.loaded=()=>{
  if(!current.real)return;
  void command({op:'load'}).then(adopt).catch(()=>{});
 };
 window.addEventListener('home:resume',climate.loaded);
 return climate;
}

// Bubbles are projected on top of the two characters, not new objects in the
// home's collision graph. The pose passed to rendering is a temporary overlay.
export function greetings(stage,Vector3){
 const pair=[0,1].map(()=>{
  const el=document.createElement('div');el.className='wx-speech';el.hidden=true;
  const name=document.createElement('b'),line=document.createElement('span');
  el.append(name,line);stage.append(el);
  return {el,name,line};
 });
 const point=new Vector3();let event=null,seen=0,shown=0;
 function clear(){if(shown){for(const it of pair)it.el.hidden=true;shown=0}event=null}
 window.addEventListener('home:suspend',clear);
 document.addEventListener('home:manual-control',clear);
 document.addEventListener('home:pose-control',clear);
 document.addEventListener('home:environment',({detail:{meeting:m}})=>{
  if(!m){clear();return}
  if(m.at<=seen)return;
  clear();event=m;seen=m.at;
  pair.forEach(({name,line},i)=>{
   name.textContent=m.names[i];line.textContent=m.words[i===m.first?0:1];
  });
 });
 function show(a,b,cam,w,h,enabled,reduced){
  if(!event)return false;
  const age=(Date.now()-event.at)/1000;
  if(!enabled||Date.now()>=event.end||![a,b].every(p=>p&&!p.leaving&&!p.sleeping&&!p.touch&&p.motion!=='away'&&!p.entryAction&&
   !['wardrobe','shoes','wash','bathroom','groom'].includes(p.kind))){clear();return false}
  const positions=[a,b].map((p,i)=>{
   point.set(p.x,p.motion==='sit'?1.48:1.73,p.z).project(cam);
   const x=(point.x+1)*w/2,y=(1-point.y)*h/2;
   return {x,y,visible:Math.abs(point.z)<=1&&x>0&&x<w&&y<h&&y>0&&(event.first===i||age>(event.kind==='pass'?.5:1.32))};
  });
  const width=Math.min(182,w*.46),bound=x=>Math.max(width/2+6,Math.min(w-width/2-6,x));
  const [left,right]=positions[0].x<positions[1].x?positions:[positions[1],positions[0]];
  for(const p of positions)p.cx=bound(p.x);
  if(right.cx-left.cx<width+8&&Math.abs(left.y-right.y)<88){
   left.cx=bound((right.x+left.x-width-10)/2);
   right.cx=bound(left.cx+width+10);left.cx=bound(right.cx-width-10);
   if(right.cx-left.cx<width)left.y-=84;
  }
  for(let i=0;i<2;i++){
   const {el}=pair[i],{x,y,visible,cx}=positions[i];
   if(el.hidden===visible)el.hidden=!visible;
   if(!visible)continue;
   const t='translate3d('+Math.round(cx)+'px,'+Math.round(Math.max(88,y-9))+'px,0) translate(-50%,-100%)';
   if(t!==el.style.transform){el.style.transform=t;el.style.setProperty('--pin',Math.max(-36,Math.min(36,Math.round(x-cx)))+'px')}
  }
  shown=1;
  return !reduced;
 }
 function pose(p,other){
  if(!event||!other||p.handset||p.watchTV||p.worktop||p.kind==='meal')return p;
  const moving=p.motion==='walk',idle=p.motion==='idle';
  const age=(Date.now()-event.at)/1000;
  return {...p,peerLook:{x:other.x,z:other.z,pitch:.035},passing:moving,
   hello:idle&&age<2.05&&event.kind==='hello',
   yaw:idle&&event.kind==='hello'&&age<4.8?Math.atan2(other.x-p.x,other.z-p.z):p.yaw};
 }
 return {show,pose,clear};
}
