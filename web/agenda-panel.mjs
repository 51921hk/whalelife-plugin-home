/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {phoneLayout} from './home-runtime.mjs';
import {routinePanel,newAgendaAdd} from './routine-panel.mjs';
import {typeNames,mirrorLabel} from './resident-agenda.mjs';
import {optionsFor} from './routine-config.mjs';
import {periodOf} from './home-period.mjs';
const $=id=>document.getElementById(id);
// Expired events keep a historical template snapshot. Always consult the
// current resident scope and host clock before offering to reuse that template.
export function expiredAdvice({doc,clock},customId,at){
 const item=optionsFor(doc,'primary').custom.find(x=>x.id===customId&&x.enabled);
 if(!item)return '原活动已失效，请更换活动或返回取消。';
 if(!clock)return '';
 const allowed=time=>item.periods.includes(periodOf(Number(time.slice(0,2))));
 if(at&&at>=clock&&allowed(at))return '';
 for(let h=Number(clock.slice(0,2));h<24;h++){
  const slot=String(h).padStart(2,'0')+':00';
  if(allowed(slot))return '请从 '+(slot<clock?clock:slot)+' 起选择允许的时间。';
 }
 return '今天已无可用时段，请调整日程设置或更换活动。';
}
// Keep time edits independent of the title, activity template and video.
// Never combine a stale template with another window's newer title.
export function rebaseAgendaEdit(base,mine,current){
 if(!current||current.id!==base.id||current.state==='cancelled')return null;
 const title=e=>e.sourceTitle||e.title;
 // Generated rows may omit optional fields that a time-only edit writes as ''.
 const changed=title(base)!==title(current)||base.kind!==current.kind||
  ['customId','video'].some(k=>(base[k]??'')!==(current[k]??''));
 const draft=changed?current:{...current,sourceTitle:mine.title,kind:mine.kind,customId:mine.customId,video:mine.video};
 return {...draft,at:current.at===base.at?mine.at:current.at};
}
// Some mobile keyboards only shrink the visual viewport, others resize the layout.
// Fit the open dialog first, then scroll just the fields, never the whole page.
function fitEditors(phone){
 const dialogs=[$('life-dialog'),$('rh-custom'),$('rh-insert')];
 const viewport=window.visualViewport;
 let frame;
 function fit(){
  frame=0;
  if(!phone.matches||viewport&&viewport.scale!==1)return;
  const height=viewport?.height??innerHeight,top=viewport?.offsetTop??0;
  for(const dialog of dialogs){
   if(!dialog.open)continue;
   dialog.style.setProperty('--plan-height',height+'px');
   dialog.style.setProperty('--plan-offset',top+'px');
   dialog.toggleAttribute('data-plan-short',height<460);
   dialog.toggleAttribute('data-plan-low',height<280||(dialog.id==='life-dialog'&&innerWidth<460&&height<330));
  }
  const field=document.activeElement;
  if(!field?.matches('input,textarea,select'))return;
  const pane=field.closest('#agenda,.rc-fields');
  if(!pane||!dialogs.includes(pane.closest('dialog')))return;
  const area=pane.getBoundingClientRect(),box=field.getBoundingClientRect();
  const actions=pane.querySelector('#agenda-form .agenda-actions');
  const end=(actions?.getBoundingClientRect().top??area.bottom)-4;
  if(box.bottom>end||box.top<area.top+4){
   pane.scrollTop+=box.top-area.top-Math.max(4,(end-area.top-box.height)/2);
  }
 }
 function update(){
  if(!frame&&dialogs.some(dialog=>dialog.open))frame=requestAnimationFrame(fit);
 }
 for(const dialog of dialogs)dialog.addEventListener('focusin',update);
 window.addEventListener('resize',update);
 viewport?.addEventListener('resize',update);
 viewport?.addEventListener('scroll',update);
 phone.addEventListener('change',update);
}
export function agendaPanel(primaryResident,house){
 routinePanel(house);
 const section=$('agenda'),list=$('agenda-list'),form=$('agenda-form'),note=$('agenda-note');
 let stamp='',editing=null,base=null,pending=false,addRequest;
 const dialog=$('life-dialog');
 let request,interval,historyKey='';
 const time=(date)=>new Date(date).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'});
 function showLife(s){
  for(const name of ['energy','mood']){
   $('life-'+name).textContent=String(Math.round(s[name]));
   $('life-'+name+'-bar').value=s[name];$('life-'+name+'-word').textContent=s[name+'Word'];
  }
  $('life-day').textContent=primaryResident.agenda()?.date||s.scheduleDate;
  const pose=primaryResident.sample();
  $('life-now').textContent=(pose?.place||s.location)+' · '+({awake:'清醒',sleepy:'有点困',asleep:'睡着了'}[s.sleep]||'');
  $('life-updated').textContent='更新于 '+time(s.updatedAt);
  const recent=(s.events||[]).slice(-6).reverse().map(e=>make('li',time(e.at)+'　'+e.text));
  $('life-recent').replaceChildren(...(recent.length?recent:[make('li','今天还没有新记录。')]));
  const key=JSON.stringify(s.history);if(key===historyKey)return;historyKey=key;
  const days=(s.history||[]).slice().reverse().map((day,index)=>{
   const row=document.createElement('details');row.open=!index;
   row.append(make('summary',day.date+'　'+day.events.length+' 件安排'));
   for(const e of day.events)row.append(make('p',e.at+'　'+e.title+(e.state==='done'?'　✓':'')));
   return row;
  });
  $('life-days').replaceChildren(...(days.length?days:[make('p','从明天起，可以在这里回顾今天的安排。')]));
 }
 async function load(){
  if(request||!dialog.open||document.hidden)return;
  const ctl=request=new AbortController();
  try{
   const r=await fetch('./life/state',{cache:'no-store',signal:AbortSignal.any([ctl.signal,AbortSignal.timeout(6000)])});
   if(!r.ok)throw Error();const s=await r.json();
   if(!ctl.signal.aborted&&dialog.open)showLife(s);
  }catch{if(!ctl.signal.aborted)$('life-updated').textContent='日程暂时不可用，正在重试…'}
  finally{if(request===ctl)request=null}
 }
 const phone=matchMedia(phoneLayout);
 fitEditors(phone);
 const profile=$('life-profile'),history=$('life-history');
 let current='today',lastPlan='today';
 function page(name){
  current=name;
  if(name!=='status')lastPlan=name;
  section.hidden=name!=='today';history.hidden=name!=='past';profile.hidden=phone.matches&&name!=='status';
  for(const id of ['today','status','past'])$('life-'+id).setAttribute('aria-pressed',String(name===id));
  if(phone.matches){
   const pane=name==='today'?section:name==='status'?profile:history;
   pane.scrollTop=0;
  }
 }
 // Wide screens show the profile beside the most recently selected list.
 phone.addEventListener('change',()=>page(current==='status'?lastPlan:current));
 function stop(){clearInterval(interval);request?.abort();request=null}
 for(const id of ['today','status','past'])$('life-'+id).onclick=()=>page(id);
 $('life-open').onclick=()=>{
  if(dialog.open)return;
  $('home-atmosphere').open=false;page('today');dialog.showModal();refresh();void load();interval=setInterval(load,15000);
 };
 $('life-close').onclick=()=>dialog.close();
 dialog.addEventListener('close',stop);
 window.addEventListener('home:suspend',()=>{stop();dialog.close()});
 const make=(tag,text)=>{const e=document.createElement(tag);e.textContent=text;return e};
 const button=(title,run)=>{const b=make('button',title);b.type='button';b.onclick=run;return b};
 for(const [v,text] of Object.entries(typeNames))$('agenda-kind').add(new Option(text,v));
 const submit=form.querySelector('button[type=submit]');
 let inspection;
 function close(){
  if(inspection)note.textContent='';
  inspection=null;
  editing=base=addRequest=null;form.hidden=true;list.hidden=false;submit.disabled=false;
 }
 function checkExpired(){
  if(!inspection)return;
  const {customId,settings}=inspection;
  const message=$('agenda-kind').value!==customId?'':settings===undefined?'正在核对活动时段…':
   settings?expiredAdvice(settings,customId,$('agenda-at').value):'';
  submit.disabled=!!message;note.textContent=message;
 }
 async function inspectExpired(customId){
  const target=inspection={customId};
  checkExpired();
  try{
   const res=await fetch('./life/rhythm',{cache:'no-store',signal:AbortSignal.timeout(5000)});
   target.settings=res.ok?await res.json():null;
  }catch{target.settings=null}
  // A late response must not replace the next editor or a chosen replacement.
  if(inspection!==target||$('agenda-kind').value!==target.customId)return;
  checkExpired();
  if(!target.settings)note.textContent='暂时无法核对时段，保存时将再次检查。';
 }
 // The settings dialog can be opened above an unsaved edit. Check its
 // newly saved template without discarding the user's draft or chosen time.
 document.addEventListener('home:rhythm',()=>{
  if(inspection&&dialog.open)void inspectExpired(inspection.customId);
 });
 function open(item,original=item){
  const plan=primaryResident.agenda();if(!plan)return;
  base=original;
  addRequest=item?null:newAgendaAdd();
  editing={id:item?.id,customId:item?.customId,date:plan.date,revision:plan.revision,editVersion:plan.editVersion};
  for(const option of [...$('agenda-kind').options])if(option.dataset.bound)option.remove();
  if(item?.customId){
   const opt=new Option(item.title,item.customId);opt.dataset.bound='1';$('agenda-kind').add(opt);
  }
  $('agenda-kind').value=item?.customId||item?.kind||'cook';$('agenda-title').value=item?.sourceTitle||item?.title||'';
  $('agenda-video').value=item?.video||'';$('agenda-at').value=item?.at||new Date().toTimeString().slice(0,5);
  $('agenda-form-name').textContent=item?'修改重要事件':'新增重要事件';note.textContent='';
  form.hidden=false;list.hidden=true;syncVideo();
  submit.disabled=false;inspection=null;
  if(item?.state==='expired'&&item.customId)void inspectExpired(item.customId);
  if(phone.matches)section.scrollTop=0;
  if(!section.hidden)$('agenda-title').focus();
 }
 function syncVideo(){$('agenda-video-label').hidden=$('agenda-kind').value!=='tv'}
 async function act(op,keep=false){
  if(pending)return;pending=true;section.setAttribute('aria-busy','true');
  const submitted=editing;
  try{await primaryResident.change(op.op==='add'?addRequest(op):op);if(!keep)close();note.textContent='已保存'}
  catch(e){
   note.textContent=e.message;
   const latest=primaryResident.agenda();
   if(submitted&&submitted===editing&&latest?.date===editing.date&&
      (editing.editVersion===undefined?editing.revision!==latest.revision:editing.editVersion!==latest.editVersion)){
    if(op.op==='edit'){
     const current=latest.events.find(item=>item.id===editing.id);
     const draft=rebaseAgendaEdit(base,op,current);
     if(!draft){close();note.textContent='这件事已取消或移除，已显示最新安排。'}
     else{open(draft,current);note.textContent='日程已更新，冲突项已显示最新内容。请核对后再保存。'}
    }else if(op.op==='add'){
     // A new event cannot overwrite any existing one.
     editing={...editing,revision:latest.revision,editVersion:latest.editVersion};
    }
   }
  }
  finally{pending=false;section.removeAttribute('aria-busy');stamp='';refresh()}
 }
 form.onsubmit=e=>{e.preventDefault();if(!editing||submit.disabled)return;void act({...editing,customId:$('agenda-kind').value===editing.customId?editing.customId:undefined,op:editing.id?'edit':'add',title:$('agenda-title').value,kind:$('agenda-kind').value,at:$('agenda-at').value,video:$('agenda-kind').value==='tv'?$('agenda-video').value:''})};
 $('agenda-kind').onchange=()=>{syncVideo();checkExpired()};
 $('agenda-at').oninput=checkExpired;
 $('agenda-abort').onclick=close;$('agenda-add').onclick=()=>open();
 $('agenda-new').onclick=()=>act({op:'regenerate'});
 function refresh(){
  if(!dialog.open)return;
  const book=primaryResident.agenda(),info=primaryResident.info(),tv=primaryResident.media();
  $('agenda-add').disabled=$('agenda-new').disabled=!book;
  if(!book){$('agenda-count').textContent='等待生活日程';$('agenda-thought').textContent='连接后可查看和编辑今天的计划。';return}
  $('life-day').textContent=book.date;
  const {active,events}=book,remaining=events.filter(e=>e.state!=='cancelled'&&e.state!=='expired'),done=remaining.filter(e=>e.state==='done').length;
  const me=primaryResident.sample(),manual=info.editing||['hold','go','wear','watch'].includes(info.intent?.type),a=active;
  const tvline=({off:'电视已关',idle:'电视已开，未选片',browsing:'电视正在选片',ready:'已载入视频，等待播放回执',playing:'电视正在播放',ended:'视频已结束',paused:'电视已暂停',waiting:'视频缓冲中',error:'视频播放中断'})[tv.state]||'';
  const next=remaining.find(e=>e.state==='pending');
  const waiting=info.intent?.type==='watch'?'一起坐在沙发上看节目。':info.intent?.type==='hold'?'再等 '+Math.max(0,Math.ceil(info.until-Date.now()/1000))+' 秒就继续活动。':'等你安排。';
  const thought=manual?(info.editing?'正在等你完成编辑。':waiting):a?.thought||'看看今天还有什么安排。';
  const activity=manual?me?.label:me?.leaving?'正在起身，准备'+(a?.title||'活动'):a?.title||me?.label;
  const sleeping=!manual&&me?.sleeping&&me.motion==='lie';
  const message=sleeping?'正在休息，醒来后再继续今天的安排。'+(next?'\n接下来 '+next.at+' '+mirrorLabel(next)+'。':''):(manual?'玩家接管':a?.event?'重要事件':'自由决定')+' · '+(activity||'准备中')+'\n'+thought+(next?' 接下来 '+next.at+' '+mirrorLabel(next)+'。':'');
  if($('agenda-thought').textContent!==message)$('agenda-thought').textContent=message;
  const vitals=tvline;
  if($('agenda-vitals').textContent!==vitals)$('agenda-vitals').textContent=vitals;
  const key=[book.date,book.revision,manual,tv.state,tv.video,primaryResident.available().join('/')].join('|');if(key===stamp)return;stamp=key;
  $('agenda-count').textContent=done+' / '+remaining.length+' 已完成';
  if(editing&&editing.date!==book.date){close();note.textContent='已经跨日，已显示新一天。'}
  const expanded=new Set([...list.querySelectorAll('.agenda-more[aria-expanded=true]')].map(b=>b.parentElement.dataset.id));
  list.replaceChildren();
  const editable=(id,op)=>act({id,op,date:book.date,revision:book.revision,editVersion:book.editVersion});
  for(const e of events){
   if(e.state==='cancelled')continue;
   const row=document.createElement('li');row.dataset.state=e.state;row.dataset.id=e.id;
   const state=e.state==='expired'?'已过期 · 需调整':e.state==='done'?'已完成':e.state==='doing'?(manual?'已暂停':'进行中'):e.kind==='tv'&&tv.state!=='playing'?'等待电视播放':e.kind==='tv'&&e.video&&e.video!==tv.video?'等待指定视频':!primaryResident.available().includes(e.kind)?'等待可用家具':'待办';
   const meta=document.createElement('div');meta.className='agenda-meta';
   meta.append(make('time',e.at),'　',make('span',state));
   const edit=button(mirrorLabel(e),()=>open(e));edit.className='agenda-event-title';edit.title='修改时间、活动或名称';
   const actions=document.createElement('div');actions.className='agenda-actions';
   actions.append(button('修改',()=>open(e)),button('换一件',()=>editable(e.id,'replace')));
   if(e.state==='pending')actions.append(button('先做',()=>editable(e.id,'first')));
   if(e.state!=='done'&&e.state!=='expired')actions.append(button('完成',()=>editable(e.id,'done')));
   actions.append(button('取消',()=>editable(e.id,'cancel')));
   const more=button('操作',()=>more.setAttribute('aria-expanded',String(more.getAttribute('aria-expanded')!=='true')));
   more.className='agenda-more';more.setAttribute('aria-label','操作 '+edit.textContent);
   more.setAttribute('aria-expanded',String(expanded.has(row.dataset.id)));
   row.append(meta,edit,more,actions);list.append(row);
  }
  if(!list.children.length)list.append(make('li','今天没有重要事件。'));
  const last=book.changes?.at(-1);if(last?.op==='主住户调整待办顺序')note.textContent='主住户刚调整了待办顺序。';
 }
 return refresh;
}
