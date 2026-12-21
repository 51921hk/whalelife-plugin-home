/*! SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {zoneOf,windowZones,normalizeWindows,spaceFor} from './house.mjs';
const $=id=>document.getElementById(id),round=x=>Math.round(x*10000)/10000;

export function windowPanel(render,save,locate){
 let windows=[],selected='',draft=null,invalid=false,enabled=false,signature='',pending=false;
 const list=$('window-list'),form=$('window-form'),wall=$('window-wall'),slider=$('win-position'),message=$('window-status');
 const fields=['offset','width','height','sill'].map(id=>$('win-'+id));
 for(const z of windowZones)wall.add(new Option(z.name,z.id));
 const original=()=>windows.find(w=>w.id===selected);
 const active=()=>draft||original();
 const edited=w=>original()?windows.map(o=>o.id===selected?w:o):[...windows,w];
 function status(text='',bad=false){message.textContent=text;message.classList.toggle('problem',bad)}
 function reset(id){
  selected=id||windows[0]?.id||'';draft=null;invalid=false;status();fill();
 }
 function buttons(){
  list.disabled=pending||!active();
  form.hidden=!active();form.disabled=pending||!enabled;
  $('window-find').disabled=!active();
  $('window-save').disabled=pending||!enabled||!draft||invalid;
  $('window-add').disabled=pending||!enabled||!!draft||invalid||windows.length>=32;
  $('window-cancel').disabled=pending||!draft&&!invalid;
  $('window-remove').disabled=pending||!enabled||!original()||!!draft||invalid;
 }
 function fill(){
  const cur=active(),rows=draft&&!original()?[...windows,draft]:windows;
  list.replaceChildren(...rows.map((w,i)=>new Option(
   (i+1)+' · '+zoneOf(w.zone).name+' · '+round(w.b-w.a)+' 米'+(windows.includes(w)?'':'（新增）'),w.id)));
  if(!rows.length)list.add(new Option('暂时没有窗户',''));
  list.value=selected;buttons();
  if(!cur)return;
  const zone=zoneOf(cur.zone);
  wall.value=zone.id;
  $('offset-label').textContent='距本房间'+(zone.wall.axis==='x'?'西':'北')+'端（米）';
  const values=[cur.a-zone.min,cur.b-cur.a,cur.top-cur.sill,cur.sill];
  fields.forEach((f,i)=>{f.value=round(values[i])});
  syncRange(cur);
 }
 function syncRange(cur){
  const z=zoneOf(cur.zone),[lo,hi]=spaceFor(windows,z.id,cur.id).find(([l,h])=>cur.a>=l-1e-6&&cur.b<=h+1e-6)||[z.min,z.max];
  slider.min=round(lo-z.min);slider.max=round(hi-z.min-(cur.b-cur.a));slider.value=round(cur.a-z.min);
 }
 function preview(candidate,refresh){
  try{
   normalizeWindows(edited(candidate));invalid=false;draft=candidate;
   if(refresh)fill();else syncRange(draft);
   status('正在预览，点「保存窗户」生效。');
  }catch(error){invalid=true;status(error.message,true)}
  buttons();render();
 }
 function input(){
  if(!enabled||pending||!active())return;
  const [offset,width,height,sill]=fields.map(f=>f.valueAsNumber);
  const a=round(zoneOf(wall.value).min+offset);
  preview({id:selected,zone:wall.value,a,b:round(a+width),sill:round(sill),top:round(sill+height)},false);
 }
 for(const field of fields)field.oninput=input;
 slider.oninput=()=>{fields[0].value=slider.value;input()};
 function centerInSpace(id,cur){
  const spaces=spaceFor(windows,id,cur.id).sort(([a,b],[c,d])=>(d-c)-(b-a));
  if(!spaces.length)return;
  const [lo,hi]=spaces[0],w=Math.min(hi-lo,cur.b-cur.a),a=round((lo+hi-w)/2);
  return {...cur,zone:id,a,b:round(a+w)};
 }
 wall.onchange=()=>{
  if(!enabled||pending)return;
  const cur=active(),w=centerInSpace(wall.value,cur);
  if(!w){wall.value=cur.zone;status('这面墙没有足够空间，请换一面。',true);return}
  preview(w,true);
  if(cur.b-cur.a>w.b-w.a+.001)status('已缩小窗宽以适应墙面，请检查后保存。');
 };
 function choose(id){if(pending)return;reset(id);render()}
 list.onchange=()=>choose(list.value);
 $('window-cancel').onclick=()=>choose(original()?.id);
 $('window-find').onclick=()=>{if(active())locate(active())};
 $('window-add').onclick=()=>{
  if(!enabled||pending||windows.length>=32)return;
  const id='w-'+Array.from(crypto.getRandomValues(new Uint32Array(3)),n=>n.toString(16)).join('-');
  const seed={id,a:0,b:1.4,sill:.77,top:2.30};
  const w=[active()?.zone,...windowZones.map(z=>z.id)].filter(Boolean).map(z=>centerInSpace(z,seed)).find(Boolean);
  if(!w){status('所有外墙都已放满。',true);return}
  selected=id;preview(w,true);
 };
 async function commit(next){
  pending=true;buttons();status('正在保存…');
  const id=selected,error=await save(next);
  pending=false;reset(windows.some(w=>w.id===id)?id:undefined);
  status(error||'已保存',!!error);render();
 }
 $('window-save').onclick=()=>{if(enabled&&!pending&&draft&&!invalid)void commit(edited(draft))};
 $('window-remove').onclick=()=>{
  if(!enabled||pending||!original()||draft||invalid)return;
  if(confirm('移除'+zoneOf(original().zone).name+'的这扇窗，并补回墙面？'))void commit(windows.filter(w=>w.id!==selected));
 };
 return {
  choose:id=>{if(id!==selected)choose(id)},reset:()=>reset(original()?.id),
  display(look,editable,show){
   enabled=editable;
   const key=JSON.stringify(look.windows);
   if(key!==signature){
    const changed=!!draft&&!pending;
    windows=look.windows;signature=key;
    reset(windows.some(w=>w.id===selected)?selected:undefined);
    if(changed)status('另一窗口已保存，已重新载入窗户。',true);
   }
   buttons();
   return {...look,windows:show&&draft?edited(draft):look.windows,windowId:show?selected:''};
  }
 };
}
