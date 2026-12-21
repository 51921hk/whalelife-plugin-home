/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {catalog,periods,templates,targets,tempos,validate,limits,reset,optionsFor} from './routine-config.mjs';
const el=id=>document.getElementById(id);
const make=(tag,text='',cls='')=>{
 const node=document.createElement(tag);node.textContent=text;if(cls)node.className=cls;
 return node;
};
const button=(title,fn)=>{const b=make('button',title);b.type='button';b.onclick=fn;return b};
const groups=[['短动作','散步终点'],['日常'],['休闲','观影','午休','选片等待上限']];
async function json(url,data){
 const res=await fetch('./'+url,{cache:'no-store',signal:AbortSignal.timeout(8500),...(data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})});
 const value=await res.json();
 if(!res.ok)throw Error(value.error||'日程暂时无法读取');
 return value;
}
export function routinePanel(house){
 const dialog=el('rhythm'),note=el('rh-note'),custom=el('rh-custom'),insert=el('rh-insert');
 let doc,saved,labels,scope='all',group=0,editing,adding,busy=false,dirty=false;
 const options=()=>doc[scope]||doc.all;
 const mark=()=>{dirty=true;note.textContent='有修改尚未保存'};
 const change=()=>{
  mark();
  if(!doc[scope])doc[scope]=structuredClone(doc.all);
  inheritance();return doc[scope];
 };
 const inherit=()=>scope!=='all'&&!doc[scope];
 function inheritance(){
  el('rh-follow').hidden=scope==='all'||inherit();
  el('rh-inherit').textContent=scope==='all'?'未单独设置的住户会跟随这里的调整。':inherit()?'正在跟随共用设置。修改后独立计时。':'当前使用独立设置。';
  for(const b of el('rh-who').children){
   b.setAttribute('aria-pressed',String(b.dataset.role===scope));
   b.lastChild.textContent=b.dataset.role==='all'?'共用':doc[b.dataset.role]?'独立':'跟随';
  }
 }
 function adopt(result){
  saved=result.doc;doc=structuredClone(saved);dirty=false;
  labels={all:'全部住户共用',primary:result.labels[0],companion:result.labels[1]};
  const profile=house?.state?.().cfg;
  const fallback=el('life-dialog').dataset.defaultResident;
  if(profile?.path)labels.companion=profile.models?.find(m=>m.id===profile.path)?.name||labels.companion;
  if(fallback)labels.primary=profile?.models?.find(m=>m.id===profile.avatar)?.name||fallback;
  el('rh-who').replaceChildren();el('rc-who').replaceChildren();
  for(const id of targets){
   const b=button(labels[id],()=>{scope=id;render()});
   b.dataset.role=id;b.append(make('small'));el('rh-who').append(b);
   el('rc-who').add(new Option(labels[id],id));
  }
  render();
 }
 async function commit(status=note){
  if(busy)return false;
  busy=true;dialog.inert=true;status.textContent='保存中…';
  try{
   const result=await json('life/rhythm',validate(doc));
   adopt(result);note.textContent='已保存，当前活动已按新时长计时';
   document.dispatchEvent(new Event('home:rhythm'));
   return true;
  }catch(e){status.textContent=e.message;return false}
  finally{busy=false;dialog.inert=false}
 }
 async function open(){
  if(dialog.open||busy)return;
  note.textContent='';group=0;scope='all';busy=true;
  try{adopt(await json('life/rhythm'));dialog.showModal()}
  catch(e){el('agenda-note').textContent=e.message}
  finally{busy=false}
 }
 function close(e){
  if(busy||dirty&&!confirm('放弃未保存的设置并返回日程？')){e?.preventDefault();return}
  dialog.close();
 }
 function numeric(name,value,lo,hi,step,fn){
  const n=make('input');n.type='number';n.required=true;n.min=lo;n.max=hi;n.step=step;n.value=value;n.setAttribute('aria-label',name);
  n.oninput=()=>fn(n.valueAsNumber);return n;
 }
 function toggle(label,checked,fn){
  const b=button('',()=>{const next=b.getAttribute('aria-checked')!=='true';fn(next);render()});
  b.className='rh-switch';b.setAttribute('role','switch');b.setAttribute('aria-label',label);
  b.setAttribute('aria-checked',String(checked));return b;
 }
 function row(kind){
  const {unit,label,section}=catalog[kind],v=options().items[kind],line=make('div','','rh-row');
  const update=(k,value)=>{change().items[kind][k]=value};
  const on=toggle(label,v.enabled,active=>update('enabled',active));
  const range=make('div','','rh-count'),[min,max]=limits(kind);
  const field=(key,title)=>numeric(label+title,v[key]/unit,min/unit,max/unit,1,x=>update(key,x*unit));
  range.append(field('min','最短时长'),make('span','—'),field('max','最长时长'),make('small',unit===1?'秒':'分'));
  const factor=numeric(label+'频率',v.weight,.1,10,.1,x=>update('weight',x));
  const name=make('span',label);
  if(section==='散步终点')name.append(make('small','终点'));
  line.dataset.kind=kind;line.dataset.enabled=String(v.enabled);
  line.append(on,name,range,factor);
  if(kind==='phoneChat'&&scope==='companion'){
   on.disabled=true;on.setAttribute('aria-checked','false');name.append(make('small','未授权'));
   for(const n of line.querySelectorAll('input'))n.disabled=true;
  }
  return line;
 }
 function extra(e){
  const line=make('div','','rh-extra'),name=make('div');
  const info=templates[e.kind]+'　'+labels[e.scope]+'　'+e.min/60+'–'+e.max/60+' 分钟　×'+e.weight;
  name.append(make('strong',e.title),make('small',info),make('small',e.periods.map(k=>periods[k]).join(' · ')));
  const act=make('div');
  const today=button('加到今天',()=>schedule(e));today.disabled=!e.enabled;
  act.append(today,button('编辑',()=>edit(e)),button('删除',async()=>{
   if(!confirm('删除「'+e.title+'」和未完成的关联安排？'))return;
   const old=doc.custom;doc.custom=old.filter(x=>x.id!==e.id);
   if(!await commit())doc.custom=old;
  }));
  line.append(toggle(e.title,e.enabled,x=>{mark();e.enabled=x}),name,act);return line;
 }
 function speed(){
  for(const b of el('rh-speed').children)b.setAttribute('aria-pressed',String(b.dataset.pace===options().tempo));
  el('rh-explain').textContent='实际时长为表中区间 × '+tempos[options().tempo]+'，到位后随机计时。件数用于新的一天或重新安排。';
 }
 function render(){
  inheritance();speed();
  el('rh-low').value=options().low;el('rh-high').value=options().high;
  for(const b of el('rh-tabs').children)b.setAttribute('aria-pressed',String(+b.dataset.group===group));
  const table=el('rh-table');table.replaceChildren();
  const extras=doc.custom.filter(x=>scope==='all'||x.scope===scope||x.scope==='all');
  el('rh-number').textContent=Object.keys(catalog).length+' 项内置 · '+extras.length+' 项自定义';
  if(group<3){
   const head=make('div','','rh-row rh-label');
   for(const label of ['启用','活动','最短　—　最长','频率 ×'])head.append(make('span',label));
   table.append(head);
   for(const [k,v] of Object.entries(catalog))if(groups[group].includes(v.section))table.append(row(k));
  }else{
   for(const e of extras)table.append(extra(e));
   if(!extras.length)table.append(make('p','还没有自定义活动。可以从沙发阅读或露台休息开始。','rh-empty'));
  }
  el('rh-tip').textContent=[
   '散步途经 2–4 个可达点。室内走走和整理归置至少启用一项。',
   '频率是原有权重的倍数，1 为原值。停用后不再自动抽取，手动安排仍然保留。',
   '仅真实播放时计入观影，可顺延到片尾。群聊须另行授权。夜间睡眠遵循作息时钟。',
   '活动复用已有动作。共用活动的修改会作用于全部住户。'
  ][group];
 }
 function edit(a){
  editing=a;
  el('rc-title').textContent=a?'编辑活动':'新增活动';el('rc-name').value=a?.title||'';
  el('rc-note').value=a?.note||'';el('rc-kind').value=a?.kind||'sofa';el('rc-who').value=a?.scope||scope;
  el('rc-min').value=(a?.min||480)/60;el('rc-max').value=(a?.max||900)/60;
  el('rc-weight').value=a?.weight||1;el('rc-status').textContent='';
  for(const x of el('rc-hours').querySelectorAll('input'))x.checked=!a||a.periods.includes(x.value);
  custom.showModal();
 }
 el('rc-form').onsubmit=async e=>{
  e.preventDefault();if(busy)return;
  const value=id=>el('rc-'+id).value.trim();
  const a={id:editing?.id||'c-'+crypto.randomUUID(),title:value('name'),note:value('note'),kind:value('kind'),scope:value('who'),
   min:+value('min')*60,max:+value('max')*60,weight:+value('weight'),enabled:editing?.enabled??true,
   periods:[...el('rc-hours').querySelectorAll('input:checked')].map(x=>x.value)};
  const old=doc.custom;
  doc.custom=editing?old.map(x=>x.id===a.id?a:x):[...old,a];
  if(await commit(el('rc-status'))){
   group=3;if(a.scope!=='all'&&scope!=='all')scope=a.scope;render();custom.close();
  }else doc.custom=old;
 };
 async function schedule(e){
  if(dirty&&!await commit())return;
  adding=e;el('ri-name').textContent=e.title+'　·　'+e.periods.map(k=>periods[k]).join(' / ');
  const who=el('ri-who');who.replaceChildren();
  for(const id of targets.slice(1))if(optionsFor(doc,id).custom.some(x=>x.id===e.id))who.add(new Option(labels[id],id));
  if(scope!=='all')who.value=scope;
  el('ri-status').textContent='';el('ri-time').value=new Date().toTimeString().slice(0,5);insert.showModal();
 }
 el('ri-form').onsubmit=async e=>{
  e.preventDefault();if(busy)return;busy=true;
  try{
   const who=el('ri-who').value,url=who==='primary'?'life/agenda':'guest-agenda';
   const book=await json(url);
   await json(url,{op:'add',date:book.date,editVersion:book.editVersion,at:el('ri-time').value,title:adding.title,kind:adding.kind,customId:adding.id});
   document.dispatchEvent(new Event('home:rhythm'));insert.close();note.textContent='已加入'+labels[who]+'的今日日程';
  }catch(err){el('ri-status').textContent=err.message}finally{busy=false}
 };
 for(const [k,v] of Object.entries(templates))el('rc-kind').add(new Option(v,k));
 for(const [k,v] of Object.entries(periods)){
  const l=make('label'),n=make('input');n.type='checkbox';n.value=k;l.append(n,v);el('rc-hours').append(l);
 }
 for(const key of ['low','high']){
  const sel=el('rh-'+key);
  for(let i=1;i<=6;i++)sel.add(new Option(i,i));
  sel.onchange=()=>{change()[key]=+sel.value};
 }
 for(const b of el('rh-speed').children)b.onclick=()=>{change().tempo=b.dataset.pace;speed()};
 for(const b of el('rh-tabs').children)b.onclick=()=>{group=+b.dataset.group;render()};
 el('rh-follow').onclick=()=>{doc[scope]=null;mark();render()};
 el('rh-reset').onclick=async()=>{
  if(!confirm(scope==='all'?'恢复所有住户的出厂设置并清除自定义活动？已完成的记录不会删除。':'仅恢复这位住户的出厂设置并移除其自定义活动？'))return;
  const old=doc;doc=reset(doc,scope);
  if(!await commit())doc=old;else note.textContent='已恢复出厂设置';
 };
 el('rh-save').onclick=()=>void commit();
 el('rh-plus').onclick=()=>edit();
 el('rh-exit').onclick=close;dialog.oncancel=close;
 el('rc-back').onclick=()=>custom.close();el('ri-back').onclick=()=>insert.close();
 el('life-rhythm').onclick=open;
 window.addEventListener('home:suspend',()=>{insert.close();custom.close();dialog.close()});
}
