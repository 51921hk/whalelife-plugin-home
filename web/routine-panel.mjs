/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {motionCategory,profiles,applyProfile,hours,catalog,periods,templates,targets,tempos,validate,limits,reset,optionsFor} from './routine-config.mjs';
import {clientId} from './home-runtime.mjs';
const el=id=>document.getElementById(id);
const make=(tag,text='',cls='')=>{
 const node=document.createElement(tag);node.textContent=text;if(cls)node.className=cls;
 return node;
};
const button=(title,fn)=>{const b=make('button',title);b.type='button';b.onclick=fn;return b};
const groups=[['短动作','散步终点'],['日常'],['休闲','观影','午休','外出','选片等待上限']];
async function json(url,data){
 const res=await fetch('./'+url,{cache:'no-store',signal:AbortSignal.timeout(8500),...(data?{method:'POST',headers:{'Content-Type':'application/json','X-Home-Conflict':'snapshot'},body:JSON.stringify(data)}:{})});
 const value=await res.json();
 if(res.status===409&&value.doc)value.conflict=true;
 if(!res.ok&&!value.conflict)throw Error(value.error||'日程暂时无法读取');
 return value;
}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
// One form opening is one intent. Retrying the same draft must keep its ID
// even if the agenda version advanced while the browser waited for a reply.
export function newAgendaAdd(){
 const attempts=new Map();
 let day;
 return (draft,who='primary')=>{
  day??=draft.date;
  if(day!==draft.date)throw Error('日期已变更，请重新打开日程后添加。');
  const key=JSON.stringify([who,draft.customId,draft.kind,draft.title,draft.at,draft.video]);
  if(!attempts.has(key))attempts.set(key,clientId());
  return {...draft,requestId:attempts.get(key)};
 };
}
// Rebase only local changes onto the latest document. Resolve concurrent changes
// to a single property conservatively, including deleted custom activities.
export function rebaseSettings(base,mine,latest){
 const doc=structuredClone(latest),remote=new Set(),conflicts=new Set();
 const fields={profile:'性格',closeness:'陪伴倾向',encounters:'双人偶遇',tempo:'节奏',incidents:'小插曲',low:'主线下限',high:'主线上限'};
 function leaf(parent,key,old,edit,current,label){
  if(!same(current,old))remote.add(label);
  if(same(edit,old)||same(edit,current))return;
  if(!same(current,old)){conflicts.add(label);return}
  if(edit===undefined)delete parent[key];else parent[key]=structuredClone(edit);
 }
 for(const role of targets){
  const label={all:'共用',primary:'主住户',companion:'同住者'}[role];
  const before=base[role],local=mine[role],next=latest[role];
  if(!local||before&&!next){
   leaf(doc,role,before,local,next,label+'设置');continue;
  }
  const old=before||base.all,active=next||latest.all;
  if(!before&&next)remote.add(label+'独立设置');
  const target=doc[role]??=structuredClone(active);
  for(const k of Object.keys(fields))leaf(target,k,old[k],local[k],active[k],label+'·'+fields[k]);
  for(const kind of Object.keys(old.items)){
   const row=old.items[kind];
   for(const key of Object.keys(row))leaf(target.items[kind],key,row[key],local.items[kind][key],active.items[kind][key],
    label+'·'+(catalog[kind]?.label||kind));
  }
 }
 const byId=a=>Object.fromEntries(a.map(v=>[v.id,v]));
 const before=byId(base.custom),local=byId(mine.custom),current=byId(latest.custom),next=byId(doc.custom);
 for(const id of new Set([...Object.keys(before),...Object.keys(local),...Object.keys(current)])){
  const title=(current[id]||local[id]||before[id]).title;
  if(before[id]&&local[id]&&current[id]){
   for(const key of new Set([...Object.keys(before[id]),...Object.keys(local[id]),...Object.keys(current[id])]))leaf(next[id],key,before[id][key],local[id][key],current[id][key],title);
  }else leaf(next,id,before[id],local[id],current[id],title);
 }
 doc.custom=Object.values(next);
 return {doc,remote:[...remote],conflicts:[...conflicts]};
}
export function routinePanel(house){
 const dialog=el('rhythm'),note=el('rh-note'),custom=el('rh-custom'),insert=el('rh-insert');
 let doc,saved,labels,scope='all',group=0,editing,adding,addRequest,busy=false,dirty=false;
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
 const conflict=el('rh-resolve');
 let refreshTimer,checking=false;
 async function refresh(){
  if(checking||busy||dirty||document.hidden||!dialog.open||custom.open||insert.open||conflict.open)return;
  checking=true;
  try{
   const result=await json('life/rhythm');
   if(!busy&&!dirty&&dialog.open&&!custom.open&&!insert.open&&!conflict.open&&result.doc.revision>saved.revision){
    adopt(result);note.textContent='已同步另一窗口的新设置';
   }
  }catch{/* A failed read never replaces an open form. */}finally{checking=false}
 }
 dialog.onclose=()=>{clearInterval(refreshTimer);conflict.close()};
 window.addEventListener('focus',refresh);
 document.addEventListener('visibilitychange',refresh);
 function resolve(result){
  const merge=rebaseSettings(saved,doc,result.doc);
  const list=values=>values.slice(0,4).join('、')+(values.length>4?'等 '+values.length+' 项':'');
  el('rh-diff').textContent='新版修改了'+(list(merge.remote)||'设置版本')+'。'+
   (merge.conflicts.length?'重叠改动有'+list(merge.conflicts)+'。':'');
  const load=keep=>{
   conflict.close();custom.close();
   adopt(result);
   if(keep&&!same(result.doc,merge.doc)){
    doc=merge.doc;dirty=true;render();
    note.textContent='已合并，请核对后保存';
   }else note.textContent='已加载新版';
  };
  el('rh-reload').onclick=()=>load(false);
  el('rh-merge').onclick=()=>load(true);
  conflict.showModal();
 }
 async function commit(status=note){
  if(busy)return false;
  busy=true;dialog.inert=true;status.textContent='保存中…';
  try{
   const result=await json('life/rhythm',validate(doc));
   if(result.conflict){
    status.textContent='其他窗口已更新，请核对差异。';
    resolve(result);return false;
   }
   adopt(result);note.textContent='已保存，当前活动已按新时长计时';
   document.dispatchEvent(new Event('home:rhythm'));
   return true;
  }catch(e){status.textContent=e.message;return false}
  finally{busy=false;dialog.inert=false}
 }
 async function open(){
  if(dialog.open||busy)return;
  note.textContent='';group=0;scope='all';busy=true;
  try{
   const snapshot=await json('life/rhythm');
   if(!el('life-dialog').open)return;
   adopt(snapshot);dialog.showModal();
   // Each visit starts with shared preferences, even after browsing the activity list.
   dialog.querySelector('.rh-body').scrollTop=0;
   clearInterval(refreshTimer);refreshTimer=setInterval(refresh,2200);
  }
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
 const social=el('rh-together'),company=el('rh-company');
 social.onchange=()=>{change().encounters=social.checked;render()};
 company.onchange=()=>{change().closeness=company.value;render()};
 const pick=el('rh-profile'),incidents=el('rh-incidents');
 for(const [id,[label]] of Object.entries(profiles))pick.add(new Option(label,id));
 pick.onchange=()=>{applyProfile(change(),pick.value);render()};
 incidents.onchange=()=>{change().incidents=incidents.checked};
 function render(){
  const [,wake,bed]=hours(options());
  pick.value=options().profile||'balanced';incidents.checked=options().incidents!==false;
  el('rh-clock').textContent=wake+':00 起 · '+bed+':00 休息';
  social.checked=options().encounters!==false;
  company.value=options().closeness||'balanced';el('rh-company-row').hidden=scope!=='companion';
  el('rh-social-help').textContent=scope==='companion'?'只影响空闲选择，有空位时才会跟过去。':'双方都开启时才会偶遇。陪伴倾向可在同住者中调整。';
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
   '短暂出门会沿街散步，每人每天最多自动出门一次。今日足迹可手动安排或提前叫回。',
   '活动复用已有动作。共用活动的修改会作用于全部住户。'
  ][group];
 }
 let clips=[],clipRequest=0;
 const clip=el('rc-motion'),tip=el('rc-tip');
 function showClips(id){
  const category=motionCategory(el('rc-kind').value);
  clip.replaceChildren(new Option('使用模板默认动作',''));
  const matches=clips.filter(o=>o.category===category);
  for(const m of matches)clip.add(new Option(m.name+(m.loop?' · 循环':' · 单次'),m.id));
  clip.disabled=!matches.length;
  if(id&&matches.some(o=>o.id===id))clip.value=id;
  tip.textContent=!category?'仅窗边站立、沙发和露台长凳支持本地动作。':
   id&&!clip.value?'动作已移除或姿态不符，将使用模板默认动作。':
   matches.length?'到达并站稳或落座后播放，单次结束恢复默认姿态。':
    '到设置 → 自定义动作添加'+(category==='standing'?'站立互动':'休闲坐姿')+'动作。';
 }
 el('rc-kind').onchange=()=>showClips(clip.value);
 function edit(a,preset){
  editing=a;
  el('rc-title').textContent=a?'编辑活动':preset?'用动作创建活动':'新增活动';
  el('rc-name').value=a?.title||preset?.motion.name.replace(/[<>]/g,'').trim()||'';
  el('rc-note').value=a?.note||'';
  const kind=el('rc-kind');
  for(const option of kind.options){
   option.hidden=option.disabled=!!preset&&motionCategory(option.value)!==preset.motion.category;
  }
  kind.value=a?.kind||preset?.kind||'sofa';el('rc-who').value=a?.scope||preset?.who||scope;
  el('rc-save-today').hidden=a?.enabled===false;
  el('rc-min').value=(a?.min||480)/60;el('rc-max').value=(a?.max||900)/60;
  el('rc-weight').value=a?.weight||1;el('rc-status').textContent='';
  for(const x of el('rc-hours').querySelectorAll('input'))x.checked=!a||a.periods.includes(x.value);
  const stamp=++clipRequest;
  if(preset){
   clips=preset.items;showClips(preset.motion.id);
   tip.textContent=preset.motion.category==='standing'?'已匹配窗边站立。确认住户后保存活动。':'已匹配坐姿。可在沙发和露台长凳之间切换。';
   custom.showModal();return;
  }
  clips=[];showClips();tip.textContent='正在读取本地动作…';
  if(a?.motionId)clip.add(new Option('保留原动作',a.motionId,true,true));
  custom.showModal();
  json('motions').then(v=>{
   if(stamp!==clipRequest||!custom.open)return;
   clips=v.items;showClips(a?.motionId);
  }).catch(()=>{if(stamp===clipRequest)tip.textContent='动作库暂时不可用。请重新打开活动编辑器以重试。'});

 }
 el('rc-form').onsubmit=async e=>{
  e.preventDefault();if(busy)return;
  const arrange=e.submitter===el('rc-save-today');
  const value=id=>el('rc-'+id).value.trim();
  const a={id:editing?.id||'c-'+clientId(),title:value('name'),note:value('note'),kind:value('kind'),...(value('motion')?{motionId:value('motion')}:{}),scope:value('who'),
   min:+value('min')*60,max:+value('max')*60,weight:+value('weight'),enabled:editing?.enabled??true,
   periods:[...el('rc-hours').querySelectorAll('input:checked')].map(x=>x.value)};
  const old=doc.custom;
  doc.custom=editing?old.map(x=>x.id===a.id?a:x):[...old,a];
  el('rc-form').inert=true;
  const ok=await commit(el('rc-status'));
  el('rc-form').inert=false;
  if(ok){
   group=3;if(a.scope!=='all'&&scope!=='all')scope=a.scope;render();custom.close();
   note.textContent='已保存「'+a.title+'」';
   if(arrange&&a.enabled&&dialog.open)await schedule(a);
  }else doc.custom=old;
 };
 async function schedule(e){
  if(dirty&&!await commit())return;
  adding=e;addRequest=newAgendaAdd();
  el('ri-name').textContent=e.title+'　·　'+e.periods.map(k=>periods[k]).join(' / ');
  const who=el('ri-who');who.replaceChildren();
  for(const id of targets.slice(1))if(optionsFor(doc,id).custom.some(x=>x.id===e.id))who.add(new Option(labels[id],id));
  if(scope!=='all')who.value=scope;
  el('ri-status').textContent='';el('ri-time').value=new Date().toTimeString().slice(0,5);insert.showModal();
 }
 el('ri-form').onsubmit=async e=>{
  e.preventDefault();if(busy)return;busy=true;
  el('ri-form').inert=true;el('ri-status').textContent='正在加入日程…';
  try{
   const who=el('ri-who').value,url=who==='primary'?'life/agenda':'guest-agenda';
   const book=await json(url);
   await json(url,addRequest({op:'add',date:book.date,editVersion:book.editVersion,at:el('ri-time').value,title:adding.title,kind:adding.kind,customId:adding.id},who));
   document.dispatchEvent(new Event('home:rhythm'));insert.close();note.textContent='已加入'+labels[who]+'的今日日程';
  }catch(err){el('ri-status').textContent=err.message}finally{busy=false;el('ri-form').inert=false}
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
 custom.oncancel=insert.oncancel=e=>{if(busy)e.preventDefault()};
 el('life-rhythm').onclick=open;
 // A request from the motion library opens an unsaved draft only. Resolve
 // names, supported templates and categories from the local library itself.
 const url=new URL(location.href),id=url.searchParams.get('activityMotion');
 if(id!==null){
  const who=url.searchParams.get('activityWho')==='companion'?'companion':'primary';
  url.searchParams.delete('activityMotion');url.searchParams.delete('activityWho');
  history.replaceState(history.state,'',url);
  if(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)){
   window.addEventListener('home:ready',async()=>{
    el('life-open').click();
    await open();
    if(!dialog.open)return;
    group=3;render();note.textContent='正在读取所选动作…';
    try{
     const {items}=await json('motions');
     if(!dialog.open||custom.open||insert.open||dirty||busy)return;
     const motion=items.find(m=>m.id===id);
     const kind=motion&&Object.keys(templates).find(k=>motionCategory(k)===motion.category&&motion.category);
     if(!kind)throw Error('动作已移除或不可用，请在设置中重新选择。');
     note.textContent='';edit(null,{items,motion,kind,who});
    }catch(e){note.textContent=e.message}
   },{once:true});
  }
 }
 window.addEventListener('home:suspend',()=>{conflict.close();insert.close();custom.close();dialog.close()});
}
