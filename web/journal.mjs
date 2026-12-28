/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {clientId} from './home-runtime.mjs';
const markup=`
 <header><span class="jr-seal" aria-hidden="true"><svg width="26" height="26" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10 12 3l9 7m-16-1v11h14V9M8 14c0-3 3-3 4-1 1-2 4-2 4 1 0 1-2 3-4 4-2-1-4-3-4-4Z"/></svg></span>
 <div><h2 id="jr-title">足迹与留言</h2><small id="jr-date"></small><small class="jr-mobile" id="jr-short-date"></small></div>
 <button type="button" id="jr-close" aria-label="关闭"><span>×</span><svg class="jr-mobile" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></header>
 <nav aria-label="居家记录">
  <button type="button" data-tab="day" aria-controls="jr-day-page">今日足迹</button>
  <button type="button" data-tab="notes" aria-controls="jr-notes-page">留言板</button>
  <button type="button" data-tab="access" aria-controls="jr-access-page">聊天授权</button>
 </nav>
 <section data-page="day" id="jr-day-page" aria-label="今日足迹">
  <div id="jr-people"></div>
  <div class="jr-day-head"><span id="jr-day-name"></span>
   <button type="button" id="jr-agenda"><svg class="jr-mobile" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18M8 15h2m4 0h2"/></svg>看今日安排</button>
  </div>
  <div class="jr-mobile" id="jr-summary"><strong id="jr-count"></strong><span id="jr-journey"></span></div>
  <div id="jr-list" class="jr-scroll" role="region" aria-label="足迹时间线"></div>
 </section>
 <section data-page="notes" id="jr-notes-page" aria-label="留言板" hidden>
  <div class="jr-mobile" id="jr-filters">
   <div role="group" aria-label="筛选便签">
    <button type="button" id="jr-all" aria-controls="jr-notes" aria-pressed="true">全部 <span>0</span></button>
    <button type="button" id="jr-unread" aria-controls="jr-notes" aria-pressed="false">未读 <span>0</span></button>
   </div>
   <button type="button" id="jr-manage" aria-expanded="false" aria-controls="jr-manage-panel"><svg class="jr-mobile" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h4m6 0h8M3 17h8m6 0h4"/><circle cx="10" cy="7" r="3"/><circle cx="14" cy="17" r="3"/></svg>管理</button>
  </div>
  <form id="jr-post">
   <div id="jr-quote" hidden><span id="jr-target"></span><button id="jr-unquote" type="button">取消回复</button></div>
   <textarea aria-label="留言内容" maxlength="120" placeholder="写一张留在家里的便签…" required></textarea>
   <span class="jr-mobile" id="jr-length">0 / 120</span>
   <button class="jr-mobile" type="button" id="jr-fold">收起</button>
   <button type="submit">贴上便签</button>
  </form>
  <div class="jr-tools" id="jr-manage-panel"><label><input type="checkbox" id="jr-auto">住户偶尔留言</label><button type="button" id="jr-clear">清空留言</button></div>
  <div id="jr-notes" class="jr-scroll" tabindex="-1" role="region" aria-label="便签列表"></div>
  <button type="button" class="jr-mobile" id="jr-write" aria-controls="jr-post"><svg class="jr-mobile" viewBox="0 0 24 24" aria-hidden="true"><path d="m14 5 4 4M5 14l-1 5 5-1L20 7a2.8 2.8 0 0 0-4-4ZM4 22h16"/></svg><span>写便签</span></button>
 </section>
 <section data-page="access" id="jr-access-page" aria-label="聊天授权" hidden>
  <form id="jr-grant">
   <div id="jr-access-desktop">
    <h3>哪些 QQ 用户可以联动？</h3>
    <p>默认仅限当前主会话。授权后可控制本实例住户和灯光、查阅足迹、查看及回复全屋便签。群内回复可能被全群看到。</p>
    <label>私聊用户<input id="jr-dm" placeholder="填写 QQ 号，多个用逗号分开" autocomplete="off"></label>
    <label>指定群内的成员<input id="jr-groups" placeholder="群号:成员号，多个用逗号分开" autocomplete="off"></label>
    <p>清空并保存即可撤销。无法核验发送人的转发消息不会放行。授权名单仅留在本机。</p>
   </div>
   <div id="jr-access-content" class="jr-access-phone">
    <div id="jr-access-list">
     <div id="jr-scope">
      <h3><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 3.5 5.5V11c0 5 4.6 9.4 8.5 11 3.9-1.6 8.5-6 8.5-11V5.5L12 2Z"/><path d="m8.5 12 2.4 2.4 4.9-5"/></svg>QQ 联动权限</h3>
      <p>默认仅限主会话。授权后可控制住户和灯光、查看足迹、查看和回复全屋便签。</p>
     </div>
     <div class="jr-roster">
      <div class="jr-roster-head">
       <h3 id="jr-dm-title">私聊用户 <span id="jr-dm-count">0</span></h3>
       <button type="button" id="jr-add-dm" aria-controls="jr-access-editor" aria-label="添加私聊用户">添加</button>
      </div>
      <ul id="jr-dm-list" aria-labelledby="jr-dm-title"></ul>
      <button type="button" id="jr-dm-more" class="jr-more-entries" aria-controls="jr-dm-list" aria-expanded="false" hidden>展开名单</button>
     </div>
     <div class="jr-roster">
      <div class="jr-roster-head">
       <h3 id="jr-groups-title">群内成员 <span id="jr-groups-count">0</span></h3>
       <button type="button" id="jr-add-groups" aria-controls="jr-access-editor" aria-label="添加群内成员">添加</button>
      </div>
      <p class="jr-group-warning">仅指定成员可用，回复可能全群可见。</p>
      <ul id="jr-groups-list" aria-labelledby="jr-groups-title"></ul>
      <button type="button" id="jr-groups-more" class="jr-more-entries" aria-controls="jr-groups-list" aria-expanded="false" hidden>展开名单</button>
     </div>
     <p class="jr-local">名单只存本机。无法核验发送人的转发消息无效。</p>
    </div>
    <div id="jr-access-editor" hidden>
     <h3 id="jr-editor-name"></h3>
     <div id="jr-dm-fields">
      <label>QQ 号<input type="text" id="jr-qq" inputmode="numeric" autocomplete="off" placeholder="输入私聊用户的 QQ 号" aria-describedby="jr-qq-tip"></label>
      <p id="jr-qq-tip">每个号码 4 至 16 位，多个号码用逗号或空格分开。</p>
     </div>
     <div id="jr-groups-fields">
      <label>群号<input type="text" id="jr-group" inputmode="numeric" autocomplete="off" placeholder="输入 QQ 群号" aria-describedby="jr-group-tip"></label>
      <label>成员 QQ 号<input type="text" id="jr-member" inputmode="numeric" autocomplete="off" placeholder="输入群成员的 QQ 号" aria-describedby="jr-group-tip"></label>
      <p id="jr-group-tip">同群的多个成员用逗号或空格分开。也可在群号栏粘贴「群号:成员号」列表。</p>
      <p class="jr-group-warning">群内回复可能被全群看到。</p>
     </div>
     <p id="jr-access-error" role="alert"></p>
    </div>
   </div>
   <div id="jr-access-actions">
    <span id="jr-access-state" class="jr-access-phone" role="status"></span>
    <button type="button" id="jr-cancel-add" class="jr-access-phone">取消</button>
    <button type="button" id="jr-apply" class="jr-access-phone">加入名单</button>
    <button type="submit" id="jr-save">保存授权</button>
   </div>
  </form>
 </section>
 <footer role="status" id="jr-status"></footer>`;
const time=at=>new Date(at).toTimeString().slice(0,5);
function node(tag,text,cls){
 const e=document.createElement(tag);e.textContent=text;if(cls)e.className=cls;return e;
}
export async function requestJournal(cmd){
 const res=await fetch('./journal',{cache:'no-store',signal:AbortSignal.timeout(5000),...(cmd?{method:'POST',body:JSON.stringify(cmd),headers:{'Content-Type':'application/json','X-Home-Conflict':'snapshot'}}:{})});
 const result=await res.json();
 if((!res.ok||result.error)&&!result.conflict)throw Error(result.error||'暂时无法读取居家记录。');
 return result;
}
// A reply must never become a new, unaddressed note if the board changes.
export function noteCommand(draft,replyTo,notes){
 const text=draft.trim();
 if(!text||text.length>120)return null;
 if(!replyTo)return {op:'reply',text};
 return notes.some(n=>n.id===replyTo)?{op:'reply',text,noteId:replyTo}:null;
}
export function outingAction(person){
 if(!person)return null;
 const resident=person.id;
 if(person.outside||person.journey==='queued'){
  const waiting=person.journey==='queued';
  return {cmd:{op:'recall',resident},label:waiting?'取消等候':'提前叫回家',message:waiting?'已取消等候':'正在返回玄关'};
 }
 if(!person.journey&&person.available){
  return {cmd:{op:'walkout',resident},label:'去街区散步',message:'已安排从玄关出门'};
 }
 return null;
}
const accessKeys=['dm','groups'];
function splitAccess(value){
 return value.replaceAll('：',':').split(/[,，\s]+/).filter(Boolean);
}
// The phone edits the same two string lists as the desktop form. Keep QQ
// numbers as strings, even when the on-screen keyboard is numeric.
export function addAccess(kind,current,number,members=''){
 const digits=/^\d{4,16}$/,groupPair=/^\d{4,16}:\d{4,16}$/;
 let entries=splitAccess(number);
 if(kind==='dm'){
  if(!entries.length||!entries.every(x=>digits.test(x)))return {field:'qq',error:'请填写 4 至 16 位的 QQ 号。'};
 }else if(entries.length&&entries.every(x=>groupPair.test(x))){
  if(members.trim())return {field:'member',error:'群号栏已有完整名单，请留空成员 QQ 号。'};
 }else{
  if(entries.length!==1||!digits.test(entries[0]))return {field:'group',error:'请填写 4 至 16 位的群号，或粘贴完整的「群号:成员号」。'};
  const ids=splitAccess(members);
  if(!ids.length||!ids.every(x=>digits.test(x)))return {field:'member',error:'请填写 4 至 16 位的成员 QQ 号。'};
  entries=ids.map(x=>entries[0]+':'+x);
 }
 const values=[...new Set([...current,...entries])];
 if(values.length>32)return {error:'每类最多可添加 32 项，请减少本次添加的数量。'};
 if(values.length===new Set(current).size)return {error:'已经在名单中，无需重复添加。'};
 return {values};
}
export function mergeAccess(previous,latest,proposed){
 // Reapply only explicit edits. Do not restore unchanged entries revoked elsewhere.
 return [...new Set([...latest.filter(v=>!previous.includes(v)||proposed.includes(v)),...proposed.filter(v=>!previous.includes(v))])];
}
export function installJournal({accessOnly=false}={}){
 const d=document.createElement('dialog');d.id='journal';d.setAttribute('aria-labelledby','jr-title');
 d.innerHTML=markup;document.body.append(d);
 const el=id=>d.querySelector('#jr-'+id),status=el('status'),opener=document.getElementById('journal-open');
 const summary=document.getElementById('access-summary');
 if(accessOnly){
  d.querySelector('nav').hidden=true;el('title').textContent='聊天授权';
  d.classList.add('jr-access-only');
 }
 const clearWarning='再次点击清空将删除所有留言，操作无法撤销。';
 let draft=false,confirmRevision=null,confirmTimer,refresh;
 const phone=matchMedia('(max-width:850px), (pointer:coarse) and (max-width:980px) and (max-height:550px)');
 let view='day',who=0,busy=false,data,timer,confirmUntil=0,needsAccess=true,reopen=false;
 const grant=el('grant'),content=el('access-content'),accessError=el('access-error');
 const values=key=>splitAccess(el(key).value);
 let adding=null,accessLocked=true,returnScroll=0;
 function lockAccess(lock){
  accessLocked=lock;
  for(const input of grant.elements)input.disabled=lock;
  accessState();
 }
 function accessState(){
  const state=el('access-state');
  let added=0,removed=0,total=0;
  for(const key of accessKeys){
   const saved=data?.[key]||[],proposed=new Set(values(key));
   total+=proposed.size;
   for(const v of proposed)if(!saved.includes(v))added++;
   for(const v of saved)if(!proposed.has(v))removed++;
  }
  const changed=added+removed>0;
  grant.toggleAttribute('data-changed',changed);
  el('save').disabled=accessLocked||phone.matches&&(!changed||!!adding);
  if(needsAccess)state.textContent='正在读取授权…';
  else if(accessLocked)state.textContent='正在保存…';
  else if(!changed)state.textContent=total?'已授权 '+total+' 项':'仅主会话';
  else if(!total)state.textContent='保存后仅限主会话';
  else state.textContent='待保存 · '+[added?'新增 '+added:'',removed?'移除 '+removed:''].filter(Boolean).join('，');
 }
 function showRoster(key,expand){
  const button=el(key+'-more'),rows=el(key+'-list').children;
  button.hidden=rows.length<=4;
  const open=expand&&!button.hidden;
  button.setAttribute('aria-expanded',String(open));
  button.textContent=open?'收起名单':'展开其余 '+Math.max(0,rows.length-4)+' 项';
  for(let i=4;i<rows.length;i++)rows[i].hidden=!open;
 }
 function renderAccess(){
  for(const key of accessKeys){
   const list=el(key+'-list'),items=[...new Set(values(key))];
   el(key+'-count').textContent=items.length;
   list.replaceChildren(...items.map(value=>{
    const li=node('li',''),name=node('span','','jr-id');
    if(key==='groups'){
     const [group,member]=value.split(':');
     name.append(node('span','群 '+group),node('span','成员 '+(member||'待核对')));
    }else name.textContent=value;
    const remove=node('button','','jr-remove');
    remove.type='button';remove.disabled=accessLocked;
    remove.setAttribute('aria-label',key==='groups'?'移除群成员 '+value:'移除私聊用户 '+value);
    remove.onclick=()=>{
     const index=items.indexOf(value);
     editList(key,items.filter(x=>x!==value));
     const buttons=list.querySelectorAll('button');
     const candidate=buttons[index]||buttons[index-1];
     (candidate&&!candidate.parentElement.hidden?candidate:el('add-'+key)).focus({preventScroll:true});
    };
    li.append(name,remove);return li;
   }));
   if(!items.length)list.append(node('li',needsAccess?'读取中…':key==='dm'?'还没有私聊用户':'还没有群内成员','jr-no-access'));
   showRoster(key,el(key+'-more').getAttribute('aria-expanded')==='true');
  }
  accessState();
 }
 function editList(key,next){
  el(key).value=next.join(', ');status.textContent='';
  renderAccess();draft=grant.hasAttribute('data-changed');
 }
 function clearAccessError(){
  accessError.textContent='';
  for(const input of el('access-editor').querySelectorAll('input'))input.removeAttribute('aria-invalid');
 }
 function showEditor(key){
  const previous=adding;
  if(key)returnScroll=content.scrollTop;
  adding=key;
  grant.toggleAttribute('data-adding',!!key);
  el('access-list').hidden=!!key;el('access-editor').hidden=!key;
  el('dm-fields').hidden=key!=='dm';el('groups-fields').hidden=key!=='groups';
  el('editor-name').textContent=key==='dm'?'添加私聊用户':'添加群内成员';
  for(const id of ['qq','group','member'])el(id).value='';
  clearAccessError();accessState();fitAccess();
  content.scrollTop=key?0:returnScroll;
  if(key)el(key==='dm'?'qq':'group').focus({preventScroll:true});
  else if(previous&&d.open)el('add-'+previous).focus({preventScroll:true});
 }
 function applyEntry(){
  if(!adding||accessLocked)return;
  const result=addAccess(adding,values(adding),el(adding==='dm'?'qq':'group').value,el('member').value);
  clearAccessError();
  if(result.error){
   accessError.textContent=result.error;
   if(result.field){
    const input=el(result.field);input.setAttribute('aria-invalid','true');input.focus({preventScroll:true});
   }
   accessError.scrollIntoView({block:'nearest'});return;
  }
  editList(adding,result.values);
  showRoster(adding,true);
  showEditor(null);
 }
 function fitAccess(){
  const active=d.open&&view==='access'&&phone.matches;
  if(!active){d.removeAttribute('data-grant-compact');return}
  const viewport=window.visualViewport;
  if(viewport&&viewport.scale!==1)return;
  const height=viewport?.height??innerHeight;
  d.style.setProperty('--grant-height',height+'px');
  d.style.setProperty('--grant-offset',(viewport?.offsetTop||0)+'px');
  d.toggleAttribute('data-grant-compact',!!adding&&height<500);
 }
 for(const key of accessKeys){
  el('add-'+key).onclick=()=>{status.textContent='';showEditor(key)};
  const more=el(key+'-more');
  more.onclick=()=>{
   const expand=more.getAttribute('aria-expanded')!=='true';
   showRoster(key,expand);
   if(!expand)more.scrollIntoView({block:'nearest'});
  };
 }
 el('cancel-add').onclick=()=>showEditor(null);
 el('apply').onclick=applyEntry;
 grant.oninput=e=>{
  if(e.target===el('dm')||e.target===el('groups'))draft=true;
  else clearAccessError();
 };
 grant.onsubmit=e=>{
  e.preventDefault();
  if(accessLocked)return;
  if(phone.matches&&adding){applyEntry();return}
  if(el('save').disabled)return;
  void request({op:'access',revision:data.accessRevision,dm:values('dm'),groups:values('groups')},'授权已保存');
 };
 phone.addEventListener('change',()=>{renderAccess();fitAccess()});
 window.visualViewport?.addEventListener('resize',fitAccess);
 window.visualViewport?.addEventListener('scroll',fitAccess);
 window.addEventListener('resize',fitAccess);
 function render(){
  const {day,notes,people}=data;
  const counts=data.dm.length||data.groups.length?'私聊 '+data.dm.length+' 人 · 群内 '+data.groups.length+' 人':'仅主会话';
  if(summary)summary.textContent=counts;
  if(accessOnly){el('date').textContent=counts;return}
  el('date').textContent=day.date.replaceAll('-',' / ')+'　·　'+people.map(p=>p.name).join(' 与 ');
  el('short-date').textContent=day.date;
  const person=people[who];
  el('people').replaceChildren(...people.map((p,i)=>{
   const b=node('button',p.name+(p.outside?' · 外出':''));b.setAttribute('aria-pressed',String(i===who));
   b.title=p.name;b.setAttribute('aria-controls','jr-list');
   b.onclick=()=>{who=i;render();el('list').scrollTop=0;el('day-page').scrollTop=0};return b;
  }));
  el('day-name').textContent=who?'同住者 · 今日足迹':'主住户 · 今日足迹';
  const action=outingAction(person);
  if(action){
   const b=node('button',action.label,'jr-recall');
   b.dataset.op=action.cmd.op;
   b.onclick=()=>request(action.cmd,action.message);el('people').append(b);
  }
  el('journey').textContent='';
  if(person.journey){
   const phase={queued:'等候出门',leaving:'准备出门',outside:person.street||'庭院',arriving:'正在回家'};
   el('date').textContent=person.name+' · '+phase[person.journey];
   el('journey').textContent=phase[person.journey];
  }
  const rows=day.rows[who];
  el('count').textContent=(who?'同住者':'主住户')+' · '+rows.length+' 条足迹';
  el('list').replaceChildren(...rows.slice().reverse().map(r=>{
   const item=node('div','','jr-entry');item.dataset.kind=r.type;
   item.append(node('time',r.time),node('span','','jr-dot'));
   const content=node('div','');
   if(r.type!=='activity')content.append(node('small',({departure:'出门',return:'归家见闻',surprise:'小插曲',together:'双人时光'})[r.type]));
   content.append(node('p',r.text));item.append(content);return item;
  }));
  if(!rows.length)el('list').append(node('p','今天还没有记录。住户到达后，这里会留下足迹。','jr-empty'));
  el('auto').checked=data.auto;
  renderBoard();
  updateEditor();
 }
 function author(n){return n.i===-1?'你':data.people[n.i].name}
 function renderBoard(){
  const notes=data?.notes||[],unread=notes.filter(n=>!n.read);
  el('all').querySelector('span').textContent=notes.length;
  el('unread').querySelector('span').textContent=unread.length;
  el('all').setAttribute('aria-pressed',String(!unreadOnly));
  el('unread').setAttribute('aria-pressed',String(unreadOnly));
  const list=el('notes'),shown=unreadOnly?unread:notes;
  const focused=list.contains(document.activeElement)?document.activeElement:null;
  const cards=shown.map(n=>{
   const card=node('article',''),head=node('div','','jr-tools');
   card.dataset.by=n.i===-1?'self':'resident';
   card.toggleAttribute('data-unread',!n.read);
   const date=new Date(n.at),stamp=node('time',date.toLocaleDateString('zh-CN',{month:'numeric',day:'numeric'})+' '+time(n.at));
   head.append(node('strong',author(n)),stamp);
   if(!n.read){
    const b=node('button','标为已读','jr-read');b.type='button';
    b.onclick=()=>{cancelClear();void request({op:'read',noteId:n.id})};head.append(b);
   }
   card.append(head);
   const parent=notes.find(p=>p.id===n.replyTo);
   if(parent)card.append(node('small','回复'+author(parent)+' · '+excerpt(parent.text)));
   const reply=node('button','回复','jr-mobile jr-reply');
   reply.type='button';reply.setAttribute('aria-label','回复'+author(n));
   reply.setAttribute('aria-controls','jr-post');
   reply.onclick=()=>writeNote(n.id);
   card.append(node('p',n.text),reply);
   // Preserve keyboard focus when a background refresh rebuilds the cards.
   for(const button of card.querySelectorAll('button'))button.dataset.noteId=n.id;
   return card;
  });
  if(!cards.length){
   const empty=node('p',unreadOnly?'没有未读便签':'这里还没有便签。','jr-empty');
   if(!unreadOnly)empty.append(node('span','点「写便签」，给家里留句话。','jr-mobile'));
   cards.push(empty);
  }
  list.replaceChildren(...cards);
  if(focused){
   const next=[...list.querySelectorAll('button')].find(b=>b.dataset.noteId===focused.dataset.noteId&&b.className===focused.className);
   (next||list).focus({preventScroll:true});
  }
 }
 async function request(cmd,message='',initial=false){
  if(busy){
   if(initial)reopen=true;
   else if(cmd)status.textContent='正在同步，请稍后再试。';
   return;
  }
  initial=initial||needsAccess;
  // A background read must neither block a tap nor replace a newer write.
  const passive=!initial&&!cmd;
  if(passive&&refresh)return;
  busy=!passive;
  const pending=requestJournal(cmd);
  refresh=passive?pending:null;
  if(initial||cmd?.op==='access')lockAccess(true);
  try{
   const result=await pending;
   if(passive&&refresh!==pending)return;
   const accessChanged=data&&result.accessRevision!==data.accessRevision;
   const notesChanged=confirmUntil&&confirmRevision!==result.notesRevision;
   if(initial||accessChanged||cmd?.op==='access'){
    for(const key of accessKeys){
     const prev=data?.[key]||[],latest=result[key];
     let next=latest;
     if(draft&&!initial&&(accessChanged||result.conflict==='access'))next=mergeAccess(prev,latest,values(key));
     el(key).value=next.join(', ');
    }
    needsAccess=false;
    if(initial||!result.conflict&&cmd?.op==='access')draft=false;
   }
   if(initial||cmd)status.textContent=message;
   if(!initial&&(accessChanged||result.conflict==='access')&&(!cmd||result.conflict||cmd.op!=='access')&&view==='access'){
    const diff=['dm','groups'].flatMap((k,i)=>{
     const old=data?.[k]||[],fresh=result[k],label=i?'群成员':'私聊';
     const n=fresh.filter(x=>!old.includes(x)).length,m=old.filter(x=>!fresh.includes(x)).length;
     return n||m?[label+'新增 '+n+'、撤销 '+m]:[];
    });
    status.textContent='授权已更新，'+(diff.join('，')||'已载入新名单')+(draft?'。已保留本页改动，请核对后重新保存。':'。');
   }
   if(result.conflict==='clear'||notesChanged&&cmd?.op!=='clear'){
    cancelClear();status.textContent='留言有变化，未清空。请核对新留言后重新确认。';
   }
   if(initial||cmd||JSON.stringify(data)!==JSON.stringify(result)){data=result;render()}
   if(initial||accessChanged||cmd?.op==='access')renderAccess();
   return !result.conflict;
  }catch(e){
   if(!passive||refresh===pending)status.textContent=e.message;
  }finally{
   if(passive){
    if(refresh===pending)refresh=null;
   }else{
    busy=false;
    if(reopen&&d.open){reopen=false;void request(null,'',true)}
    else lockAccess(needsAccess);
   }
  }
 }
 function tab(name){
  if(!accessOnly){
   setMode('read');
   if(name==='notes')filterNotes(false);
  }
  view=name;for(const b of d.querySelectorAll('[data-tab]'))b.setAttribute('aria-pressed',String(b.dataset.tab===view));
  for(const page of d.querySelectorAll('[data-page]'))page.hidden=page.dataset.page!==view;
  el(name+'-page').scrollTop=0;
  fitAccess();
  if(!accessOnly)fitBoard();
  status.textContent='';
 }
 for(const b of d.querySelectorAll('[data-tab]'))b.onclick=()=>tab(b.dataset.tab);
 el('close').onclick=()=>d.close();
 function open(index=who){
  if(d.open)return;
  who=index;tab(accessOnly?'access':'day');draft=false;needsAccess=true;reopen=false;
  lockAccess(true);el('dm').value=el('groups').value='';
  returnScroll=0;showEditor(null);renderAccess();
  if(data)render();
  d.showModal();fitAccess();el(view+'-page').scrollTop=0;el('list').scrollTop=0;void request(null,'',true);
  clearInterval(timer);
  timer=setInterval(()=>{if(d.open&&!document.hidden)void request()},3500);
 }
 opener.onclick=()=>open();
 d.onclose=()=>{if(!d.open){clearInterval(timer);if(!accessOnly)setMode('read')}};
 window.addEventListener('home:suspend',()=>d.close());
 if(accessOnly)return;
 const $=id=>document.getElementById(id);
 $('main-traces').onclick=()=>{$('residents').close();open(0)};
 $('guest-traces').onclick=()=>{$('residents').close();open(1)};
 $('life-traces').onclick=()=>{$('life-dialog').close();open(0)};
 el('agenda').onclick=()=>{
  d.close();
  if(who){$('residents-open').click();$('guest-agenda').click()}
  else $('life-open').click();
 };
 const board=el('notes-page'),form=el('post'),field=form.querySelector('textarea'),send=form.querySelector('[type=submit]');
 let replyTo=null,unreadOnly=false,sending=false,attempt=null;
 const excerpt=text=>text.length>40?text.slice(0,40)+'…':text;
 function updateEditor(){
  const parent=replyTo&&data?.notes.find(n=>n.id===replyTo);
  el('length').textContent=field.value.length+' / '+field.maxLength;
  el('quote').hidden=!replyTo;
  el('quote').toggleAttribute('data-missing',!!replyTo&&!parent);
  el('target').textContent=parent?'回复'+author(parent)+' · '+excerpt(parent.text):replyTo?'原便签已移除，文字已保留。':'';
  if(replyTo)field.setAttribute('aria-describedby','jr-target');
  else field.removeAttribute('aria-describedby');
  send.disabled=sending||!noteCommand(field.value,replyTo,data?.notes||[]);
  send.textContent=sending?'发送中':replyTo?'发送回复':'贴上便签';
  el('write').querySelector('span').textContent=replyTo?'继续回复':field.value?'继续写便签':'写便签';
 }
 function fitBoard(){
  if(!phone.matches||view!=='notes'||!d.open){
   d.removeAttribute('data-jr-short');d.removeAttribute('data-jr-focus');return;
  }
  const viewport=window.visualViewport;
  if(viewport&&viewport.scale!==1)return;
  const height=viewport?.height??innerHeight;
  d.style.setProperty('--jr-height',height+'px');
  d.style.setProperty('--jr-offset',(viewport?.offsetTop||0)+'px');
  const writing=board.hasAttribute('data-writing');
  d.toggleAttribute('data-jr-short',writing&&height<460);
  d.toggleAttribute('data-jr-focus',writing&&(height<272||height<460&&(innerWidth<460||innerHeight>530)));
 }
 function setMode(mode){
  cancelClear();
  board.toggleAttribute('data-writing',mode==='write');
  board.toggleAttribute('data-managing',mode==='manage');
  el('manage').setAttribute('aria-expanded',String(mode==='manage'));
  fitBoard();
 }
 function writeNote(target=replyTo){
  replyTo=target;status.textContent='';
  updateEditor();setMode('write');
  field.focus({preventScroll:true});
 }
 function filterNotes(unread){
  unreadOnly=unread;
  renderBoard();el('notes').scrollTop=0;
 }
 phone.addEventListener('change',()=>{
  setMode('read');filterNotes(false);
 });
 window.visualViewport?.addEventListener('resize',fitBoard);
 window.visualViewport?.addEventListener('scroll',fitBoard);
 window.addEventListener('resize',fitBoard);
 el('all').onclick=()=>{cancelClear();filterNotes(false)};
 el('unread').onclick=()=>{cancelClear();filterNotes(true)};
 el('manage').onclick=()=>setMode(board.hasAttribute('data-managing')?'read':'manage');
 el('write').onclick=()=>writeNote();
 el('fold').onclick=()=>{
  setMode('read');el('write').focus({preventScroll:true});
 };
 el('unquote').onclick=()=>writeNote(null);
 field.addEventListener('input',updateEditor);
 updateEditor();
 form.onsubmit=async e=>{
  e.preventDefault();
  const draftText=field.value,target=replyTo;
  const cmd=noteCommand(draftText,target,data?.notes||[]);
  if(!cmd||sending)return;
  // A lost response leaves this draft intact. A new post, even with the
  // same words as an acknowledged note, must have a new identifier.
  if(!attempt||attempt.text!==cmd.text||attempt.noteId!==cmd.noteId){
   attempt={...cmd,requestId:clientId()};
  }
  cancelClear();sending=true;updateEditor();
  const posted=await request(attempt,target?'回复已贴上':'便签已贴上');
  if(posted)attempt=null;
  sending=false;
  if(posted&&field.value===draftText&&replyTo===target){
   field.value='';replyTo=null;
   setMode('read');filterNotes(false);board.scrollTop=0;
   if(view==='notes'&&d.open&&phone.matches)el('write').focus({preventScroll:true});
  }
  updateEditor();
 };
 el('auto').onchange=async e=>{
  cancelClear();
  const box=e.target;box.disabled=true;
  if(!await request({op:'auto',enabled:box.checked},'偏好已保存'))box.checked=!!data?.auto;
  box.disabled=false;
 };
 function cancelClear(){
  clearTimeout(confirmTimer);confirmUntil=0;
  el('clear').textContent='清空留言';
  el('clear').removeAttribute('data-confirm');
  if(status.textContent===clearWarning)status.textContent='';
 }
 el('clear').onclick=()=>{
  if(!data||busy)return;
  if(Date.now()>confirmUntil){
   confirmRevision=data.notesRevision;status.textContent=clearWarning;
   el('clear').textContent='确认清空';el('clear').setAttribute('data-confirm','');
   confirmUntil=Date.now()+4500;clearTimeout(confirmTimer);confirmTimer=setTimeout(cancelClear,4500);
   return;
  }
  cancelClear();void request({op:'clear',revision:confirmRevision},'留言板已清空');
 };
 const bubble=node('div','','jr-bubble');bubble.hidden=true;bubble.setAttribute('role','status');document.body.append(bubble);let hide;
 document.addEventListener('home:incident',({detail:r})=>{
  clearTimeout(hide);bubble.textContent=(data?.people[r.i]?.name||['主住户','同住者'][r.i])+'　'+r.text;bubble.hidden=false;
  hide=setTimeout(()=>bubble.hidden=true,5800);
 });
}

