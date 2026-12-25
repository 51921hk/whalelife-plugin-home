/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
const markup=`
 <header><span class="jr-seal" aria-hidden="true"><svg width="26" height="26" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10 12 3l9 7m-16-1v11h14V9M8 14c0-3 3-3 4-1 1-2 4-2 4 1 0 1-2 3-4 4-2-1-4-3-4-4Z"/></svg></span>
 <div><h2 id="jr-title">足迹与留言</h2><small id="jr-date"></small></div>
 <button type="button" id="jr-close" aria-label="关闭">×</button></header>
 <nav aria-label="居家记录"><button data-tab="day">今日足迹</button><button data-tab="notes">留言板</button><button data-tab="access">聊天授权</button></nav>
 <section data-page="day"><div id="jr-people"></div><div id="jr-list" class="jr-scroll"></div></section>
 <section data-page="notes" hidden>
 <form id="jr-post"><textarea aria-label="留言内容" maxlength="120" placeholder="写一张留在家里的便签…" required></textarea><button>贴上便签</button></form>
 <div class="jr-tools"><label><input type="checkbox" id="jr-auto"> 住户偶尔留言</label><button id="jr-clear">清空留言</button></div>
 <div id="jr-notes" class="jr-scroll"></div></section>
 <section data-page="access" hidden><form id="jr-grant">
 <h3>哪些 QQ 用户可以联动？</h3>
 <p>默认仅限当前主会话。授权后可控制本实例住户和灯光、查阅足迹、查看及回复全屋便签。群内回复可能被全群看到。</p>
 <label>私聊用户<input id="jr-dm" placeholder="填写 QQ 号，多个用逗号分开" autocomplete="off"></label>
 <label>指定群内的成员<input id="jr-groups" placeholder="群号:成员号，多个用逗号分开" autocomplete="off"></label>
 <p>清空并保存即可撤销。无法核验发送人的转发消息不会放行。授权名单仅留在本机。</p>
 <button>保存授权</button></form></section>
 <footer role="status" id="jr-status"></footer>`;
const time=at=>new Date(at).toTimeString().slice(0,5);
function node(tag,text,cls){
 const e=document.createElement(tag);e.textContent=text;if(cls)e.className=cls;return e;
}
export function installJournal(){
 const d=document.createElement('dialog');d.id='journal';d.setAttribute('aria-labelledby','jr-title');
 d.innerHTML=markup;document.body.append(d);
 const el=id=>d.querySelector('#jr-'+id),status=el('status'),opener=document.getElementById('journal-open');
 let draft=false,confirmRevision=null;
 el('grant').oninput=()=>{draft=true};
 let view='day',who=0,busy=false,data,timer,confirmUntil=0;
 function render(){
  const {day,notes,people}=data;
  el('date').textContent=day.date.replaceAll('-',' / ')+'　·　'+people.map(p=>p.name).join(' 与 ');
  const person=people[who];
  el('people').replaceChildren(...people.map((p,i)=>{
   const b=node('button',p.name+(p.outside?' · 外出':''));b.setAttribute('aria-pressed',String(i===who));
   b.onclick=()=>{who=i;render()};return b;
  }));
  if(person.outside){
   const b=node('button','提前叫回家','jr-recall');b.onclick=()=>request({op:'recall',resident:person.id},'正在从玄关回家');el('people').append(b);
  }
  const rows=day.rows[who];
  el('list').replaceChildren(...rows.slice().reverse().map(r=>{
   const item=node('div','','jr-entry');
   item.append(node('time',r.time),node('span','','jr-dot'));
   const content=node('div','');
   if(r.type!=='activity')content.append(node('small',({departure:'出门',return:'归家见闻',surprise:'小插曲',together:'双人时光'})[r.type]));
   content.append(node('p',r.text));item.append(content);return item;
  }));
  if(!rows.length)el('list').append(node('p','今天还没有记录。住户到达后，这里会留下足迹。','jr-empty'));
  el('auto').checked=data.auto;
  el('notes').replaceChildren(...notes.map(n=>{
   const card=node('article',''),head=node('div','','jr-tools');
   head.append(node('strong',n.i===-1?'你':people[n.i].name),node('time',new Date(n.at).toLocaleDateString('zh-CN',{month:'numeric',day:'numeric'})+' '+time(n.at)));
   if(!n.read){const b=node('button','标为已读');b.onclick=()=>request({op:'read',noteId:n.id});head.append(b)}
   card.append(head);
   const parent=notes.find(p=>p.id===n.replyTo);
   if(parent)card.append(node('small','回复　'+parent.text.slice(0,40)));
   card.append(node('p',n.text));return card;
  }));
  if(!notes.length)el('notes').append(node('p','这里还没有便签。','jr-empty'));
 }
 async function request(cmd,message='',initial=false){
  if(busy)return;busy=true;
  try{
   const res=await fetch('./journal',{cache:'no-store',signal:AbortSignal.timeout(5000),...(cmd?{method:'POST',body:JSON.stringify(cmd),headers:{'Content-Type':'application/json','X-Home-Conflict':'snapshot'}}:{})});
   const result=await res.json();if(!res.ok&&!result.conflict)throw Error(result.error);
   const accessChanged=data&&result.accessRevision!==data.accessRevision;
   const notesChanged=confirmUntil&&confirmRevision!==result.notesRevision;
   if(initial||accessChanged||cmd?.op==='access'){
    for(const key of ['dm','groups']){
     const prev=data?.[key]||[],latest=result[key];
     let next=latest;
     // Keep only the explicitly edited delta. Never re-add an unchanged, revoked identity.
     if(draft&&!initial&&(accessChanged||result.conflict==='access')){
      const proposed=values(key);
      next=[...new Set([...latest.filter(v=>!prev.includes(v)||proposed.includes(v)),...proposed.filter(v=>!prev.includes(v))])];
     }
     el(key).value=next.join(', ');
    }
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
    confirmUntil=0;status.textContent='留言有变化，未清空。请核对新留言后重新确认。';
   }
   if(initial||cmd||JSON.stringify(data)!==JSON.stringify(result)){data=result;render()}
   return !result.conflict;
  }catch(e){status.textContent=e.message}
  finally{busy=false}
 }
 function tab(name){
  confirmUntil=0;
  view=name;for(const b of d.querySelectorAll('[data-tab]'))b.setAttribute('aria-pressed',String(b.dataset.tab===view));
  for(const page of d.querySelectorAll('[data-page]'))page.hidden=page.dataset.page!==view;
  status.textContent='';
 }
 for(const b of d.querySelectorAll('[data-tab]'))b.onclick=()=>tab(b.dataset.tab);
 el('close').onclick=()=>d.close();
 opener.onclick=()=>{if(d.open)return;tab('day');draft=false;d.showModal();void request(null,'',true);
  timer=setInterval(()=>{if(d.open&&!document.hidden)void request()},3500)};
 d.onclose=()=>clearInterval(timer);
 window.addEventListener('home:suspend',()=>d.close());
 el('post').onsubmit=async e=>{
  e.preventDefault();const field=el('post').querySelector('textarea'),text=field.value.trim();
  if(text&&await request({op:'reply',text},'便签已贴上'))field.value='';
 };
 el('auto').onchange=e=>request({op:'auto',enabled:e.target.checked},'偏好已保存');
 el('clear').onclick=()=>{
  if(!data||busy)return;
  if(Date.now()>confirmUntil){confirmRevision=data.notesRevision;status.textContent='再次点击清空将删除所有留言，操作无法撤销。';confirmUntil=Date.now()+4500;return}
  confirmUntil=0;void request({op:'clear',revision:confirmRevision},'留言板已清空');
 };
 const values=k=>el(k).value.replaceAll('：',':').split(/[,，\s]+/).filter(Boolean);
 el('grant').onsubmit=e=>{e.preventDefault();void request({op:'access',revision:data?.accessRevision,dm:values('dm'),groups:values('groups')},'授权已保存')};
 const bubble=node('div','','jr-bubble');bubble.hidden=true;bubble.setAttribute('role','status');document.body.append(bubble);let hide;
 document.addEventListener('home:incident',({detail:r})=>{
  clearTimeout(hide);bubble.textContent=(data?.people[r.i]?.name||['主住户','同住者'][r.i])+'　'+r.text;bubble.hidden=false;
  hide=setTimeout(()=>bubble.hidden=true,5800);
 });
}

