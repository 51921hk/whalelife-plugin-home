/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {phoneLayout} from './home-runtime.mjs';
const $=id=>document.getElementById(id);

// One editor for the room's shortcut and the settings page. Opening it never
// enables an integration, requests group history, or writes a preference.
export function permissionControls(settings=false){
 const host=$('permission-controls');
 host.innerHTML=`
  <section class="permit" id="permit-access">
   <div class="permit-row"><strong><svg class="permit-phone" viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="7" r="3.5"/><path d="M2 20a7 7 0 0 1 13-3.6M15 11l2.3 2.3L22 8.5"/></svg>谁能操作家</strong><button type="button" id="${settings?'journal-open':'access-open'}" aria-haspopup="dialog">聊天授权</button></div>
   <p>允许指定 QQ 用户控制住户和灯光、查看足迹与留言。</p>
   <small id="access-summary" role="status"></small>
  </section>
  <section class="permit" id="permit-touch">
   <label class="ui-switch"><strong><svg class="permit-phone" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21S2 15 2 8.8A5.3 5.3 0 0 1 12 6a5.3 5.3 0 0 1 10 2.8C22 15 12 21 12 21Z"/></svg>触摸同步到会话</strong><input id="touch-chat" type="checkbox" role="switch" aria-describedby="touch-help"></label>
   <p id="touch-help">开启后，摸头或戳脸会同步给对应住户的会话。关闭时仅在屋内回应。</p>
   <small id="touch-state" role="status"></small>
  </section>
  <details class="permit" id="group-settings">
   <summary><span class="permit-phone group-back">返回</span><strong><svg class="permit-phone" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 18H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-9l-6 4ZM7 9h10M7 13h6"/></svg><span class="permit-wide">住户向群里发言</span><span class="permit-phone">群聊联动</span></strong><small id="group-summary">手机 · 真实群聊</small><small class="permit-phone" id="group-pending">待保存</small><small class="permit-phone" id="group-finished" role="status"></small></summary>
   <p id="group-hint">仅控制住户的群聊联动，不影响群插件的点名回复。</p>
   <fieldset id="group-fields" disabled>
    <label class="ui-switch">启用群聊联动<input type="checkbox" id="group-on" role="switch" aria-describedby="group-hint"></label>
    <label class="permit-wide">允许的群<select multiple id="group-allow"></select></label>
    <div class="permit-phone" id="group-roster">
     <button id="group-pick" type="button" aria-haspopup="dialog" aria-controls="group-picker">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.4"/><path d="M2.5 20a6.5 6.5 0 1 1 13 0M16 5a3.5 3.5 0 0 1 0 6.7m2 2a6 6 0 0 1 3.5 5.5"/></svg>
      <span class="group-pick-head"><strong>允许的群</strong><small id="group-count"></small></span>
      <span id="group-preview"></span>
     </button>
     <dialog id="group-picker" aria-labelledby="group-choices-title" aria-describedby="group-pick-help">
      <div class="picker-head">
       <strong id="group-choices-title">全部群聊</strong>
       <small id="group-results" role="status" aria-atomic="true" tabindex="-1"></small>
       <div class="picker-scope" role="group" aria-label="筛选群聊">
        <button type="button" id="group-all" aria-pressed="true" autofocus>全部 <span id="group-total"></span></button>
        <button type="button" id="group-selected" aria-pressed="false">已选 <span id="group-pick-count"></span></button>
       </div>
      </div>
      <div class="picker-query">
       <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="6.8"/><path d="m15 15 6 6"/></svg>
       <input type="search" id="group-search" aria-controls="group-choices group-review" placeholder="搜索群名或群号" aria-label="搜索群名或群号" autocomplete="off" autocapitalize="off" enterkeyhint="search" spellcheck="false">
       <button type="button" id="group-clear" aria-label="清除搜索" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17"/></svg></button>
       <button type="button" id="group-restore" class="restore-search" aria-label="恢复搜索" aria-controls="group-choices group-review" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 4-5 5 5 5M3 9h11a6 6 0 0 1 0 12h-3"/></svg><span>恢复<span class="restore-tail">搜索</span></span></button>
      </div>
      <div class="picker-body">
       <div id="group-choices" role="group" aria-labelledby="group-choices-title"></div>
       <ul id="group-review" aria-label="已选群聊" hidden></ul>
       <div id="group-empty" hidden>
        <svg viewBox="0 0 32 32" aria-hidden="true"><path d="M19 24H12l-7 5v-7a5 5 0 0 1-2-4V9a5 5 0 0 1 5-5h14a5 5 0 0 1 5 5v4M9 11h11M9 16h5"/><circle cx="23" cy="20" r="5"/><path d="m27 24 4 4"/></svg>
        <strong id="group-empty-text" role="status"></strong>
        <button type="button" id="group-reset">清除筛选</button>
       </div>
       <div id="group-removal" hidden>
        <div role="status" id="group-removed"><span id="group-removed-name"></span><small id="group-removed-id"></small></div>
        <button type="button" id="group-undo" aria-label="撤销上一次移除"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 4-5 5 5 5M3 9h11a6 6 0 0 1 0 12h-3"/></svg>撤销</button>
       </div>
      </div>
      <div class="picker-foot">
       <small id="group-pick-help">确认选择后，点「保存群聊设置」生效。</small>
       <small id="group-limit" role="alert" hidden>最多选择 100 个群，请先移除部分群聊。</small>
       <div class="group-pick-actions">
        <button type="button" id="group-cancel">取消</button>
        <button type="button" class="primary" id="group-apply">确认选择</button>
       </div>
      </div>
     </dialog>
    </div>
    <label class="permit-wide">发言权限<select id="group-mode"><option value="read">只读不发</option><option value="reply">允许自主回复</option></select></label>
    <div class="permit-phone" id="group-speech">
     <button type="button" id="speech-pick" aria-haspopup="dialog" aria-controls="speech-picker">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 18H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-6l-5 4zM7 9h10m-10 4h6"/></svg>
      <strong>发言权限</strong><span id="speech-value">只读不发</span>
     </button>
     <dialog id="speech-picker" aria-labelledby="group-mode-title" aria-describedby="speech-scope speech-context speech-help">
      <div class="speech-head">
       <strong id="group-mode-title">发言权限</strong>
       <span id="speech-scope"></span>
       <span id="speech-context"></span>
      </div>
      <div id="group-modes" role="group" aria-labelledby="group-mode-title">
       <button type="button" data-mode="read" aria-pressed="true" aria-labelledby="speech-read-name" aria-describedby="speech-read-help">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6c-3-2-6-2.5-10-1v14c4-1.5 7-1 10 1 3-2 6-2.5 10-1V5c-4-1.5-7-1-10 1Zm0 0v14"/></svg>
        <strong id="speech-read-name">只读不发</strong>
        <span id="speech-read-help">住户只看群消息，不在群里发言。</span>
       </button>
       <button type="button" data-mode="reply" aria-pressed="false" aria-labelledby="speech-reply-name" aria-describedby="speech-reply-help">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 16H3a1 1 0 0 1-1-1V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5M4 16v4l5-4h2M7 8h8m-8 4h3m4 3h7l-3-3m3 3-3 3"/></svg>
        <strong id="speech-reply-name">允许自主回复</strong>
        <span id="speech-reply-help">住户可将最近 6 条群消息交给对话模型判断，回复会发到真实群聊。</span>
       </button>
      </div>
      <div class="speech-foot">
       <span id="speech-help">确认后，点「保存群聊设置」才生效。</span>
       <button type="button" id="speech-cancel">取消</button>
       <button type="button" id="speech-apply" class="primary">确认选择</button>
      </div>
     </dialog>
    </div>
    <div class="group-cooling">
     <label for="group-cool">单群冷却（分钟）</label>
     <input id="group-cool" type="number" inputmode="numeric" min="1" max="1440" required value="10">
    </div>
    <div class="permit-phone" id="group-cooldown">
     <button type="button" id="cool-pick" aria-haspopup="dialog" aria-controls="cool-picker">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 6.5V12l3.5 2.5"/></svg>
      <strong>单群冷却</strong><span id="cool-value">10 分钟</span>
     </button>
     <dialog id="cool-picker" aria-labelledby="cool-title" aria-describedby="cool-desc cool-help">
      <div class="cool-head">
       <strong id="cool-title" tabindex="-1" autofocus>单群冷却</strong>
       <span id="cool-range">1–1440 分钟</span>
       <span id="cool-desc">每个群单独计算自主回复的最短间隔。</span>
      </div>
      <div class="cool-body">
       <div class="cool-step">
        <button type="button" id="group-less" aria-label="减少一分钟">−</button>
        <label for="cool-input">
         <input id="cool-input" type="text" inputmode="numeric" enterkeyhint="done" autocomplete="off" spellcheck="false" aria-label="冷却分钟数" aria-describedby="cool-range cool-error" placeholder="—" required>
         <span>分钟</span>
        </label>
        <button type="button" id="group-more" aria-label="增加一分钟">＋</button>
       </div>
       <div id="cool-presets" role="group" aria-label="常用时长">
        <button type="button" data-minutes="5" aria-pressed="false">5 分钟</button>
        <button type="button" data-minutes="10" aria-pressed="false">10 分钟</button>
        <button type="button" data-minutes="15" aria-pressed="false">15 分钟</button>
        <button type="button" data-minutes="30" aria-pressed="false">30 分钟</button>
        <button type="button" data-minutes="60" aria-pressed="false">1 小时</button>
        <button type="button" data-minutes="120" aria-pressed="false">2 小时</button>
       </div>
      </div>
      <div class="cool-foot">
       <span id="cool-help">确认后，点「保存群聊设置」才生效。</span>
       <span id="cool-error" role="alert" hidden></span>
       <button type="button" id="cool-cancel">取消</button>
       <button type="button" id="cool-apply" class="primary">确认选择</button>
      </div>
     </dialog>
    </div>
    <p id="group-warning" class="permit-warn">开启联动并允许自主回复后，最近 6 条群消息可能交给对话模型，回复会发到真实群聊。</p>
    <dialog id="probe-picker" aria-labelledby="probe-title" aria-describedby="probe-safety probe-help" data-state="ready">
     <div class="probe-head">
      <strong id="probe-title" tabindex="-1" autofocus>只读测试</strong>
      <span id="probe-safety"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 3 6v5q0 7 9 11 9-4 9-11V6ZM8 12l3 3 5-6"/></svg>不发送消息</span>
     </div>
     <div class="probe-body">
      <div class="probe-card">
       <span id="probe-avatar" aria-hidden="true"></span>
       <strong id="probe-name"></strong>
       <span id="probe-id"></span>
       <span id="probe-switch" aria-hidden="true">切换</span>
       <select id="probe-target" aria-label="测试群聊"></select>
      </div>
      <div id="probe-result" role="status" aria-live="polite" aria-atomic="true">
       <svg viewBox="0 0 24 24" aria-hidden="true">
        <path data-icon="ready" d="M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0ZM16 16l6 6"/>
        <path data-icon="loading" d="M21 12a9 9 0 1 1-9-9"/>
        <path data-icon="remote" d="M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM7 12l3 3 7-7"/>
        <path data-icon="cache" d="M3 10a9 9 0 1 1 1.8 7.6M3 5v5h5M12 7v5l3.5 2"/>
        <path data-icon="error" d="M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 7v6m0 4v.1"/>
       </svg>
       <strong id="probe-status"></strong><span id="probe-detail"></span>
      </div>
     </div>
     <div class="probe-foot">
      <span id="probe-help">不展示消息内容，也不保存设置。</span>
      <button type="button" id="probe-close">关闭</button>
      <button type="button" class="primary" id="probe-start">开始测试</button>
     </div>
    </dialog>
    <small class="permit-phone" id="group-target"></small>
    <div class="permit-row">
     <button type="button" id="group-check" aria-describedby="group-target">只读测试</button>
     <button class="primary" type="button" id="group-save">保存群聊设置</button>
     <button class="permit-phone" type="button" id="group-saved" aria-haspopup="dialog" aria-controls="save-picker">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 6h10M10 12h10M10 18h10M4 6h1M4 12h1M4 18h1"/></svg>已保存的设置
     </button>
    </div>
   </fieldset>
   <dialog id="save-picker" aria-labelledby="save-title" aria-describedby="save-feedback save-warning">
    <div class="save-head">
     <strong id="save-title" tabindex="-1" autofocus>保存群聊设置</strong>
     <span id="save-badge"></span>
    </div>
    <div id="save-body">
     <div id="save-feedback" role="status" aria-live="polite" aria-atomic="true" hidden>
      <svg id="save-symbol" viewBox="0 0 24 24" aria-hidden="true">
       <path data-icon="saving" d="M21 12a9 9 0 1 1-9-9"/>
       <path data-icon="saved" d="m5 12 4.5 4.5L19 7"/>
       <path data-icon="error" d="M12 5v9m0 4v.4"/>
       <path data-icon="conflict" d="M20 4v5h-5M4 20v-5h5M4 10a8.25 8.25 0 0 1 15.8-1.5M20 14a8.25 8.25 0 0 1-15.8 1.5"/>
      </svg>
      <strong id="save-result-title" tabindex="-1"></strong>
      <span id="save-result-text"></span>
     </div>
     <button type="button" id="save-details" aria-controls="save-layout" aria-expanded="false" hidden>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11M4 6h.5M4 12h.5M4 18h.5"/><path class="save-tick" d="m5 12 4.5 4.5L19 7"/></svg>
      <span id="save-details-label"></span>
      <span id="save-summary"></span>
      <span class="save-fold">收起</span>
     </button>
     <div class="save-layout" id="save-layout">
      <div class="save-overview">
       <dl class="save-facts">
        <dt><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v9M6.2 5.8a9 9 0 1 0 11.6 0"/></svg>群聊联动</dt><dd id="save-enabled"></dd>
        <dt><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 18H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-6l-5 4zM7 9h10m-10 4h6"/></svg>发言权限</dt><dd id="save-mode"></dd>
        <dt><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 6.5V12l3.5 2.5"/></svg>单群冷却</dt><dd id="save-cooldown"></dd>
       </dl>
       <div id="save-warning" hidden></div>
      </div>
      <div class="save-roster" id="save-roster">
       <div id="save-removals" hidden>
        <button type="button" id="save-removed-count" aria-expanded="false" aria-controls="save-removed"></button>
        <ul id="save-removed" aria-labelledby="save-removed-count" hidden></ul>
       </div>
       <div class="save-roster-tools">
        <div class="save-roster-head"><strong id="save-roster-title" aria-live="polite">允许的群</strong><span id="save-count" role="status" aria-atomic="true"></span></div>
        <button type="button" id="save-search-back" aria-label="返回已保存的设置" hidden>
         <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12H4m7-7-7 7 7 7"/></svg>
        </button>
        <div id="save-lookup" hidden>
         <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="6.8"/><path d="m15 15 6 6"/></svg>
         <input type="search" id="save-search" placeholder="搜索群名或群号" aria-label="搜索已保存的群名或群号" aria-controls="save-groups" autocomplete="off" autocapitalize="off" enterkeyhint="search" spellcheck="false" disabled>
         <button type="button" id="save-clear" aria-label="清除搜索" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17"/></svg></button>
         <button type="button" id="save-restore" class="restore-search" aria-label="恢复搜索" aria-controls="save-groups" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 4-5 5 5 5M3 9h11a6 6 0 0 1 0 12h-3"/></svg><span>恢复<span class="restore-tail">搜索</span></span></button>
        </div>
       </div>
       <ul id="save-groups" aria-labelledby="save-roster-title"></ul>
       <span id="save-none">未选择群聊</span>
       <button type="button" id="save-reset" hidden>查看全部群聊</button>
      </div>
     </div>
    </div>
    <div class="save-foot">
     <button type="button" id="save-cancel">返回修改</button>
     <button type="button" class="primary" id="save-confirm">确认保存</button>
    </div>
   </dialog>
   <p id="group-notice"></p>
   <p id="group-info" role="status"></p>
   <button type="button" id="group-retry" hidden>重新读取</button>
  </details>`;
 if(!settings)$('access-open').onclick=()=>{
  $('journal-open').click();
  $('journal').querySelector('[data-tab="access"]').click();
 };
}
// Keep validation and service errors intact. A lost response does not tell
// us whether the server already accepted a write.
export function connectionFailure(error,action){
 if(error.status||!['TypeError','NetworkError','TimeoutError','AbortError'].includes(error.name))return '';
 if(action==='save'||action==='settings')return '保存结果待确认，表单已保留。请检查网络并核对设置后再重试。';
 if(action==='test'||action==='probe')return (action==='test'?'连接测试':'只读测试')+'未完成，请检查网络后重试。';
 return '暂时无法读取'+(action==='group'?'群聊设置':'独立连接设置')+'，请检查网络后重新读取。';
}

export async function groupReq(cmd,signal){
 const r=await fetch('/plugins/home/life/home-group',cmd?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(cmd),signal}:{cache:'no-store',signal});
 const result=await r.json();
 if(!r.ok)throw Object.assign(Error(result.error||'群聊暂不可用'),{status:r.status});
 return result;
}
export function groupStatus(d){
 const g=d.prefs,el=$('group-summary');
 el.textContent=!g.enabled?'已关闭':!d.online?'未连接':g.mode==='reply'?'允许自主回复':'只读不发';
 el.dataset.sends=String(!!g.enabled&&g.mode==='reply');
}
export function refreshGroup(){
 const panel=$('group-settings');
 if(panel.open){panel.ontoggle();return}
 void groupReq(null,AbortSignal.timeout(5000)).then(d=>{if(!panel.open)groupStatus(d)}).catch(()=>{
  if(!panel.open)$('group-summary').textContent='暂时无法读取';
 });
}
// An unavailable group list is not an explicit request to revoke the saved selection.
export function groupSelection(allow,saved){
 return allow.disabled?[...saved]:Array.from(allow.selectedOptions,option=>option.value);
}
// Fold full-width digits for matching, keeping the original name and group ID for display.
function groupTerm(value){
 return value.toLowerCase().replace(/[０-９]/g,n=>String(n.charCodeAt(0)-0xff10));
}
export function matchesGroup(group,query,selectedOnly,checked){
 if(selectedOnly&&!checked)return false;
 const term=groupTerm(query.trim());
 return !term||String(group.id).includes(term)||groupTerm(String(group.name||'')).includes(term);
}
const initials=typeof Intl.Segmenter==='function'?new Intl.Segmenter('zh',{granularity:'grapheme'}):null;
export function groupIdentity(group){
 const id=String(group.id),name=String(group.name||'').trim()||'未命名群';
 const first=initials?initials.segment(name)[Symbol.iterator]().next().value.segment:Array.from(name)[0];
 return {id,name,initial:first.toUpperCase()};
}
export function groupSearchKey(event){
 if(event.isComposing||event.keyCode===229)return '';
 return event.key==='Escape'?'cancel':event.key==='Enter'?'finish':'';
}
// Treat names from the group service as text, including the matched fragment.
function highlight(node,text,term){
 const i=term?groupTerm(text).indexOf(term):-1;
 if(i<0){node.textContent=text;return}
 const mark=document.createElement('mark');
 mark.textContent=text.slice(i,i+term.length);
 node.replaceChildren(text.slice(0,i),mark,text.slice(i+term.length));
}
// Only confirmation updates the form. Keep service order for the read-only probe.
// Undo belongs to this visit to the picker, never to a saved permission.
// Rechecking a group in All also resolves its pending removal.
export function reviewRemovals(previous,id,checked){
 const next=previous.filter(value=>value!==id);
 if(!checked)next.push(id);
 return next;
}
// Compare with the draft at open time, which can differ from the saved list.
export function groupChoiceState(original,checked){
 if(checked)return original?'已选':'新增';
 return original?'恢复':'选择';
}
// Each list owns its search and scroll position for the lifetime of the dialog.
// Keep at most one explicitly cleared query, separate from selection and undo.
export function groupSearchSession(){
 let value='',top=0,browse=0,cleared=null,restored=false;
 return {
  get value(){return value},
  get top(){return top},
  get canRestore(){return cleared!==null},
  get restored(){return restored},
  remember(position){top=position},
  input(text,position){
   if(!value.trim())browse=position;
   value=text;top=text.trim()?0:browse;cleared=null;restored=false;
  },
  clear(position){
   if(!value.trim())browse=position;
   cleared=value.trim()?{value,top:position}:null;
   value='';top=browse;restored=false;
  },
  restore(position){
   if(!cleared)return;
   browse=position;value=cleared.value;top=cleared.top;cleared=null;restored=true;
  },
  reset(){value='';top=browse=0;cleared=null;restored=false}
 };
}

function groupPicker(allow){
 const picker=$('group-picker'),list=$('group-choices'),search=$('group-search');
 const all=$('group-all'),selected=$('group-selected'),empty=$('group-empty');
 const clear=$('group-clear'),reset=$('group-reset'),apply=$('group-apply');
 const review=$('group-review'),removal=$('group-removal'),undo=$('group-undo');
 const restore=$('group-restore'),results=$('group-results');
 const restoredLabel=document.createElement('span');
 restoredLabel.textContent='已恢复搜索';
 const queries={all:groupSearchSession(),selected:groupSearchSession()};
 let rows=[],selectedOnly=false,composing=false,removed=[];
 function reviewRow(item,term){
  const {group,avatar,original}=item;
  const li=document.createElement('li'),button=document.createElement('button');
  const title=document.createElement('span'),id=document.createElement('small'),number=document.createElement('span');
  li.dataset.group=group.id;
  title.className='picker-name';
  highlight(title,group.name,term);highlight(number,group.id,term);
  id.append('群号 ',number);
  if(!original){
   const badge=document.createElement('span');
   badge.className='review-new';badge.textContent='新增';id.append(badge);
  }
  button.type='button';button.className='review-remove';button.textContent='移除';
  button.setAttribute('aria-label','移除'+group.name+'，群号 '+group.id);
  button.onclick=()=>{
   item.box.checked=false;
   removed=reviewRemovals(removed,group.id,false);
   filter();undo.focus({preventScroll:true});
  };
  li.append(avatar.cloneNode(true),title,id,button);
  return li;
 }
 function filter(){
  const term=groupTerm(search.value.trim()),items=[];
  let count=0,shown=0;
  for(const item of rows){
   const {group,row,box,title,number}=item;
   if(box.checked)count++;
   const match=matchesGroup(group,term,selectedOnly,box.checked);
   if(selectedOnly){
    if(match){items.push(reviewRow(item,term));shown++}
    continue;
   }
   row.hidden=!match;
   if(!match)continue;
   shown++;
   const state=groupChoiceState(item.original,box.checked);
   if(item.state.textContent!==state)item.state.textContent=state;
   if(item.term!==term){
    highlight(title,group.name,term);highlight(number,group.id,term);
    item.term=term;
   }
  }
  $('group-pick-count').textContent=count;
  const {canRestore:cleared,restored}=queries[scopeKey()];
  const label=cleared?'已清除搜索':term?shown+' 个结果':'';
  // Keep a single live status. Checking a group need not repeat the announcement.
  if(restored){
   if(results.textContent!==restoredLabel.textContent+label)results.replaceChildren(restoredLabel,label);
  }else if(results.textContent!==label)results.textContent=label;
  picker.toggleAttribute('data-cleared',cleared);
  picker.toggleAttribute('data-restored',restored);
  clear.hidden=!search.value;
  restore.hidden=!cleared;
  apply.disabled=count>100;
  $('group-limit').hidden=!apply.disabled;
  $('group-pick-help').hidden=apply.disabled;
  list.hidden=selectedOnly||!shown;
  review.hidden=!selectedOnly||!shown;
  empty.hidden=!!shown;
  if(!shown){
   $('group-empty-text').textContent=selectedOnly&&!count?'还没有选择群聊':selectedOnly?'已选群中没有匹配项':'没有找到匹配的群';
   reset.textContent=selectedOnly&&!count?'查看全部群聊':term?'清除搜索':'查看全部群聊';
  }
  removal.hidden=!selectedOnly||!removed.length;
  if(selectedOnly){
   review.replaceChildren(...items);
   if(!removal.hidden){
    const group=rows.find(r=>r.group.id===removed.at(-1)).group;
    $('group-removed-name').textContent='已移除 '+group.name;
    $('group-removed-id').textContent='群号 '+group.id;
   }
  }
  fitList();
 }
 function fitList(){
  if(!picker.open)return;
  if(selectedOnly){fitReview();return}
  // Measure only visible results. Keep the full roster height for anchoring
  // the top of the dialog so the search field stays put while typing.
  const visible=list.querySelectorAll('label:not([hidden])');
  const first=visible[0],last=visible[visible.length-1];
  const height=last?last.getBoundingClientRect().bottom-first.getBoundingClientRect().top:150;
  const filtering=!!search.value.trim();
  picker.toggleAttribute('data-filtered',filtering);
  picker.style.setProperty(filtering?'--found-height':'--roster-height',Math.ceil(height+2)+'px');
 }
 // Fit short selections even if the full roster is long. While searching,
 // keep the input steady and leave room for undo and the empty-state action.
 function fitReview(){
  const first=review.firstElementChild,last=review.lastElementChild;
  const height=last?last.getBoundingClientRect().bottom-first.getBoundingClientRect().top:150;
  const filtering=!!search.value.trim();
  picker.toggleAttribute('data-filtered',filtering);
  if(filtering)picker.style.setProperty('--found-height',Math.ceil(height+2)+'px');
  const previous=parseFloat(picker.style.getPropertyValue('--review-height'))||0;
  if(!filtering||!previous||(!last&&previous<height)){
   picker.style.setProperty('--review-height',Math.ceil(height+2)+'px');
  }
  picker.style.setProperty('--undo-height',removal.hidden?'0px':removal.offsetHeight+9+'px');
 }
 function scope(only){
  if(picker.open)queries[scopeKey()].remember(currentList().scrollTop);
  selectedOnly=only;
  picker.removeAttribute('data-filtered');
  picker.toggleAttribute('data-review',only);
  $('group-choices-title').textContent=only?'已选群聊':'全部群聊';
  search.placeholder=only?'在已选群中搜索':'搜索群名或群号';
  search.setAttribute('aria-label',search.placeholder);
  all.setAttribute('aria-pressed',String(!only));
  selected.setAttribute('aria-pressed',String(only));
  showQuery();
 }
 function scopeKey(){return selectedOnly?'selected':'all'}
 function currentList(){return selectedOnly?review:list}
 function showQuery(){
  const query=queries[scopeKey()];
  if(search.value!==query.value)search.value=query.value;
  filter();
  currentList().scrollTop=query.top;
 }
 function searchChanged(){
  queries[scopeKey()].input(search.value,currentList().scrollTop);
  showQuery();
 }
 function clearQuery(keepFocus){
  composing=false;
  queries[scopeKey()].clear(currentList().scrollTop);
  showQuery();
  (keepFocus?search:selectedOnly?selected:all).focus({preventScroll:true});
 }
 restore.onclick=()=>{
  queries[scopeKey()].restore(currentList().scrollTop);
  showQuery();
  // Restore for browsing. Focusing the input here would reopen the phone keyboard.
  results.focus({preventScroll:true});
 };
 undo.onclick=()=>{
  if(!removed.length)return;
  const id=removed.pop(),item=rows.find(r=>r.group.id===id);
  item.box.checked=true;
  filter();
  const restored=Array.from(review.children).find(li=>li.dataset.group===id);
  restored?.scrollIntoView({block:'nearest'});
  if(removal.hidden)selected.focus({preventScroll:true});
 };
 function fit(){
  const view=window.visualViewport;
  if(!picker.open||view&&view.scale!==1)return;
  if(!$('group-pick').getClientRects().length){picker.close();return}
  const h=view?.height??innerHeight,w=view?.width??innerWidth;
  picker.style.setProperty('--pick-height',h+'px');
  picker.style.setProperty('--pick-offset',(view?.offsetTop||0)+'px');
  const side=w>=460&&h<=550&&w>h;
  picker.toggleAttribute('data-side',side);
  picker.toggleAttribute('data-compact',h<=420);
  picker.toggleAttribute('data-low',side?h<270:h<=320);
  picker.toggleAttribute('data-tiny',h<210);
  if(!side){
   // Include the actual label, footer and spacing at this font size and orientation.
   picker.style.setProperty('--pick-controls',picker.offsetHeight-list.parentElement.offsetHeight+1+'px');
  }
  fitList();
 }
 picker.oninput=e=>{
  e.stopPropagation();
  if(e.isComposing||composing)return;
  if(e.target.type==='checkbox'&&e.target.checked)removed=reviewRemovals(removed,e.target.value,true);
  if(e.target===search)searchChanged();
  else filter();
 };
 search.addEventListener('compositionstart',()=>{composing=true});
 search.addEventListener('compositionend',()=>{composing=false;searchChanged()});
 all.onclick=()=>scope(false);
 selected.onclick=()=>scope(true);
 clear.onclick=()=>clearQuery(true);
 reset.onclick=()=>{
  if(selectedOnly&&!rows.some(item=>item.box.checked)){
   queries.selected.reset();
   if(queries.all.value)queries.all.clear(queries.all.top);
   scope(false);
   all.focus({preventScroll:true});
  }else clearQuery(false);
 };
 $('group-pick').onclick=()=>{
  queries.all.reset();queries.selected.reset();
  composing=selectedOnly=false;removed=[];
  picker.style.removeProperty('--review-height');
  picker.style.removeProperty('--roster-height');
  for(const [i,item] of rows.entries()){
   item.box.checked=item.original=allow.options[i].selected;
   item.row.toggleAttribute('data-original',item.original);
  }
  scope(false);
  picker.showModal();fit();list.scrollTop=0;
  window.visualViewport?.addEventListener('resize',fit);
  window.visualViewport?.addEventListener('scroll',fit);
  window.addEventListener('resize',fit);
 };
 picker.onclose=()=>{
  if(picker.open)return;
  queries.all.reset();queries.selected.reset();
  search.value='';restore.hidden=true;
  picker.removeAttribute('data-cleared');
  picker.removeAttribute('data-restored');
  window.visualViewport?.removeEventListener('resize',fit);
  window.visualViewport?.removeEventListener('scroll',fit);
  window.removeEventListener('resize',fit);
 };
 picker.oncancel=e=>{if(composing)e.preventDefault()};
 picker.onkeydown=e=>{
  e.stopPropagation();
  if(composing)return;
  const key=groupSearchKey(e);
  if(key==='cancel'){
   e.preventDefault();
   if((e.target===search||e.target===results)&&search.value)clear.click();
   else picker.close();
  }
  if(key==='finish'&&e.target===search){e.preventDefault();search.blur()}
 };
 $('group-cancel').onclick=()=>picker.close();
 apply.onclick=()=>{
  let changed=false;
  for(const [i,{box}] of rows.entries()){
   const option=allow.options[i];
   if(box.checked!==option.selected){option.selected=box.checked;changed=true}
  }
  picker.close();
  if(changed)allow.dispatchEvent(new Event('input',{bubbles:true}));
 };
 return groups=>{
  rows=groups.map(source=>{
   const group=groupIdentity(source);
   const row=document.createElement('label'),box=document.createElement('input');
   const avatar=document.createElement('span'),title=document.createElement('span');
   const id=document.createElement('small'),number=document.createElement('span');
   box.type='checkbox';box.value=group.id;
   avatar.className='picker-avatar';avatar.setAttribute('aria-hidden','true');
   avatar.dataset.tint=String(Number(group.id.slice(-2))%5);
   avatar.textContent=group.initial;
   title.className='picker-name';id.append('群号 ',number);
   const control=document.createElement('span'),state=document.createElement('span');
   control.className='choice-control';state.className='choice-state';
   control.append(box,state);
   row.append(avatar,title,id,control);
   return {group,row,box,title,number,avatar,state};
  });
  $('group-total').textContent=rows.length;
  list.replaceChildren(...rows.map(r=>r.row));
 };
}
// Describe the form being edited. A disabled roster has a placeholder option,
// not a selected group, and must not imply the saved list has been cleared.
export function speechContext(enabled,online,available,count){
 if(!online)return {scope:'未连接',hint:'请先连接 QQ，再启用群聊联动。'};
 if(!available)return {scope:'暂无群聊',hint:'暂无可选群聊，可先选择发言权限。'};
 if(!count)return {scope:'尚未选群',hint:'启用联动前，请先在「允许的群」里选择群聊。'};
 return {
  scope:'已选 '+count+' 个群',
  hint:enabled?'联动开关已打开，发言权限仅适用于所选群聊。':'联动开关已关闭，选择权限不会开启联动。'
 };
}

// Both permission and cooldown are temporary edits inside the group form.
// A switch to the desktop controls dismisses the preview without applying it.
function showGroupEditor(dialog,pick,onDismiss){
 function fit(){
  if(!dialog.open)return;
  if(!pick.getClientRects().length){dialog.close();return}
  const view=window.visualViewport;
  if(view&&view.scale!==1)return;
  const h=view?.height??innerHeight,w=view?.width??innerWidth;
  dialog.style.setProperty('--editor-height',h+'px');
  dialog.style.setProperty('--editor-top',(view?.offsetTop||0)+'px');
  dialog.toggleAttribute('data-side',w>=460&&h<=550&&w>h);
  dialog.toggleAttribute('data-compact',h<450);
  dialog.toggleAttribute('data-low',h<280);
  if(dialog.id==='save-picker')dialog.toggleAttribute('data-short-search',h<=340);
 }
 dialog.showModal();fit();
 window.addEventListener('resize',fit);
 window.visualViewport?.addEventListener('resize',fit);
 window.visualViewport?.addEventListener('scroll',fit);
 dialog.addEventListener('close',()=>{
  window.removeEventListener('resize',fit);
  window.visualViewport?.removeEventListener('resize',fit);
  window.visualViewport?.removeEventListener('scroll',fit);
  if(!dialog.open)onDismiss?.();
 },{once:true});
}
function applyGroupEdit(field,value){
 if(field.value===value)return;
 field.value=value;
 field.dispatchEvent(new Event('input',{bubbles:true}));
}
function speechPicker(mode){
 const pick=$('speech-pick'),dialog=$('speech-picker');
 const buttons=$('group-modes').querySelectorAll('button');
 let pending;
 function preview(value){
  pending=value;
  for(const button of buttons)button.setAttribute('aria-pressed',String(button.dataset.mode===value));
 }
 for(const button of buttons)button.onclick=()=>preview(button.dataset.mode);
 pick.onclick=()=>{
  preview(mode.value);
  showGroupEditor(dialog,pick);
  dialog.querySelector('[aria-pressed=true]').focus({preventScroll:true});
 };
 dialog.onkeydown=e=>e.stopPropagation();
 $('speech-cancel').onclick=()=>dialog.close();
 $('speech-apply').onclick=()=>{
  dialog.close();
  applyGroupEdit(mode,pending);
 };
}

// Numeric phone keyboards can still paste decimals, exponents or full-width digits.
// Validate the whole input before converting so no invalid value is silently rounded.
export function cooldownMinutes(value){
 const digits=value.trim().replace(/[０-９]/g,n=>String(n.charCodeAt(0)-0xff10));
 if(!/^[0-9]+$/.test(digits))return null;
 const minutes=Number(digits);
 return minutes>=1&&minutes<=1440?minutes:null;
}
function cooldownPicker(cool){
 const pick=$('cool-pick'),dialog=$('cool-picker'),input=$('cool-input');
 const less=$('group-less'),more=$('group-more'),apply=$('cool-apply');
 const error=$('cool-error'),help=$('cool-help'),presets=$('cool-presets');
 function preview(){
  const minutes=cooldownMinutes(input.value),invalid=minutes===null;
  input.style.setProperty('--digits',Math.min(4,Math.max(2,input.value.length)));
  apply.disabled=invalid;
  less.disabled=invalid||minutes===1;
  more.disabled=invalid||minutes===1440;
  input.setAttribute('aria-invalid',String(invalid));
  error.hidden=!invalid;help.hidden=invalid;
  error.textContent=!invalid?'':input.value.trim()?'请输入 1 至 1440 的整数分钟。':'请填写冷却分钟数。';
  for(const button of presets.querySelectorAll('button')){
   button.setAttribute('aria-pressed',String(minutes===Number(button.dataset.minutes)));
  }
 }
 function setMinutes(value){
  input.value=String(value);
  preview();
 }
 pick.onclick=()=>{
  setMinutes(cool.value);
  showGroupEditor(dialog,pick);
 };
 // Keep local input events out of the parent form until confirmation.
 dialog.oninput=e=>{
  e.stopPropagation();
  if(!e.isComposing)preview();
 };
 input.oncompositionend=preview;
 input.onfocus=()=>input.select();
 input.onblur=()=>{
  const minutes=cooldownMinutes(input.value);
  if(minutes!==null&&input.value!==String(minutes))setMinutes(minutes);
 };
 dialog.onkeydown=e=>{
  e.stopPropagation();
  if(e.target===input&&groupSearchKey(e)==='finish'){
   e.preventDefault();input.blur();
  }
 };
 presets.onclick=e=>{
  const button=e.target.closest('button[data-minutes]');
  if(button)setMinutes(button.dataset.minutes);
 };
 less.onclick=()=>setMinutes(cooldownMinutes(input.value)-1);
 more.onclick=()=>setMinutes(cooldownMinutes(input.value)+1);
 $('cool-cancel').onclick=()=>dialog.close();
 apply.onclick=()=>{
  const minutes=cooldownMinutes(input.value);
  if(minutes===null){preview();return}
  dialog.close();
  applyGroupEdit(cool,String(minutes));
 };
}

// Limit a one-off probe to the current draft, preserving service order and
// full identifiers. Group names are display data, never a selection key.
export function probeTargets(groups,selected){
 const ids=new Set(selected);
 return groups.filter(g=>ids.has(String(g.id))).map(groupIdentity);
}

// Show only the aggregate returned by the read-only operation. In particular,
// zero history messages is a successful read, not a cache fallback.
export function probeResult(result){
 const {remote,count}=result||{};
 if(typeof remote!=='boolean'||!Number.isSafeInteger(count)||count<0){
  return {state:'error',title:'读取失败',detail:'请检查 QQ 连接和群聊授权后重试。'};
 }
 return remote?
  {state:'remote',title:'QQ 历史读取成功',detail:'读取到 '+count+' 条文本。'}:
  {state:'cache',title:'仅有实时缓存',detail:'QQ 历史暂不可用，缓存中有 '+count+' 条文本。'};
}

// On desktop these two buttons still perform their original actions directly.
function phoneDialog(trigger,dialog,close){
 const phone=window.matchMedia?.(phoneLayout);
 function layout(){
  if(phone.matches){
   trigger.setAttribute('aria-haspopup','dialog');
   trigger.setAttribute('aria-controls',dialog.id);
  }else{
   trigger.removeAttribute('aria-haspopup');
   trigger.removeAttribute('aria-controls');
   if(dialog.open)close();
  }
 }
 if(phone){layout();phone.addEventListener('change',layout)}
 return phone;
}
function probePicker(check,allow){
 const dialog=$('probe-picker'),target=$('probe-target'),start=$('probe-start');
 const phone=phoneDialog(check,dialog,close);
 let choices=[],active=null;
 function stop(){
  active?.abort();
  active=null;
 }
 function close(){
  stop();dialog.close();
 }
 function render({state,title,detail}){
  const loading=state==='loading';
  dialog.dataset.state=state;
  target.disabled=loading||choices.length<2;
  start.disabled=loading;
  $('probe-switch').hidden=target.disabled;
  $('probe-status').textContent=title;
  $('probe-detail').textContent=detail;
  start.textContent=loading?'测试中…':state==='ready'?'开始测试':state==='error'?'重试':'再次测试';
 }
 function preview(){
  const group=choices[target.selectedIndex];
  $('probe-name').textContent=group.name;
  $('probe-id').textContent='群号 '+group.id;
  $('probe-avatar').textContent=group.initial;
  render({state:'ready',title:'等待测试',detail:'测试会读取群历史，只显示条数。'});
 }
 // Do not let a temporary target change reach the group form's draft handler.
 dialog.oninput=e=>e.stopPropagation();
 dialog.onkeydown=e=>e.stopPropagation();
 dialog.oncancel=stop;
 target.onchange=preview;
 $('probe-close').onclick=close;
 start.onclick=async()=>{
  const group=target.value;
  if(active||!dialog.open||!choices.some(item=>item.id===group))return;
  const request=new AbortController();
  active=request;
  render({state:'loading',title:'正在读取 QQ 群历史',detail:'请稍候，也可以关闭窗口。'});
  const timer=setTimeout(()=>request.abort(),15000);
  let result;
  try{
   result=probeResult(await groupReq({op:'probe',group},request.signal));
  }catch{
   result=request.signal.aborted?
    {state:'error',title:'读取超时',detail:'请检查网络连接后重试。'}:probeResult(null);
  }finally{clearTimeout(timer)}
  // Closing, navigating away or opening a new preview invalidates late results.
  if(active!==request)return;
  active=null;
  if(dialog.open&&target.value===group)render(result);
 };
 return groups=>{
  if(!phone?.matches)return false;
  stop();
  choices=probeTargets(groups,Array.from(allow.selectedOptions,o=>o.value));
  if(!choices.length)return true;
  target.replaceChildren(...choices.map(g=>new Option(g.name+' ('+g.id+')',g.id)));
  target.selectedIndex=0;
  preview();
  showGroupEditor(dialog,check,stop);
  return true;
 };
}

// Review exactly the IDs in the settings command. A missing roster preserves
// saved IDs when disabled, while a partial roster can drop individual groups.
export function saveReview(cmd,groups,savedAllow,online){
 const byId=new Map(groups.map(group=>[String(group.id),group]));
 const previous=new Set(savedAllow),selected=new Set(cmd.allow);
 const describe=id=>byId.has(id)?groupIdentity(byId.get(id)):{id,name:'仅有群号',initial:'#'};
 const members=cmd.allow.map(id=>({...describe(id),added:!previous.has(id)}));
 const removed=savedAllow.filter(id=>!selected.has(id)).map(describe);
 const missing=removed.filter(group=>!byId.has(group.id)).length;
 const warnings=[];
 if(cmd.enabled&&cmd.mode==='reply'){
  warnings.push('最近 6 条群消息可能交给对话模型，回复会发到真实群聊。');
 }
 if(missing)warnings.push('有 '+missing+' 个原已选群不在当前名单中，保存后将移除。');
 if(!groups.length&&members.length)warnings.push('群名单暂不可用，保留原先选择的 '+members.length+' 个群。');
 let problem='';
 if(cmd.enabled&&(!online||!groups.length))problem='请先连接 QQ 并选择允许的群，再开启联动。';
 else if(cmd.enabled&&!members.length)problem='请先在「允许的群」中选择至少一个群。';
 else if(cmd.enabled&&members.some(g=>!byId.has(g.id)))problem='有群已不可用，请重新选择允许的群。';
 else if(members.length>100)problem='最多允许 100 个群，请先移除部分群聊。';
 return {members,removed,warnings,problem};
}

function saveGroupRow(group){
 const row=document.createElement('li'),avatar=document.createElement('span');
 const name=document.createElement('strong'),id=document.createElement('span');
 avatar.className='save-avatar';avatar.setAttribute('aria-hidden','true');
 avatar.textContent=group.initial;name.textContent=group.name;
 const number=document.createElement('span');
 number.className='save-number';number.textContent=group.id;
 id.className='save-id';id.append('群号 ',number);
 row.append(avatar,name,id);
 if(group.added){
  const badge=document.createElement('span');
  badge.className='save-added';badge.textContent='新增';row.append(badge);
 }
 return row;
}

// A late first request may have committed before a retry. Only acknowledge
// the reviewed draft when the server returns a matching, newer revision.
export function saveOutcome(result,cmd){
 const {prefs,groups,online,ready,conflict=false}=result||{};
 const validId=id=>typeof id==='string'&&/^\d{5,20}$/.test(id);
 if(!prefs||typeof prefs.enabled!=='boolean'||!['read','reply'].includes(prefs.mode)||
    !Number.isInteger(prefs.cooldown)||prefs.cooldown<1||prefs.cooldown>1440||
    !Array.isArray(prefs.allow)||!prefs.allow.every(validId)||!Array.isArray(groups)||
    !groups.every(g=>validId(g?.id)&&(g.name==null||typeof g.name==='string'))||
    typeof online!=='boolean'||typeof ready!=='boolean'||typeof conflict!=='boolean'||
    !Number.isSafeInteger(prefs.after??0)||(prefs.after??0)<0)return saveError();
 if(conflict)return {state:'conflict',title:'设置已更新',detail:'本次未覆盖，已载入最新设置。'};
 const ids=[...new Set(cmd.allow)];
 if(!(prefs.after>cmd.revision)||prefs.enabled!==cmd.enabled||prefs.mode!==cmd.mode||
    prefs.cooldown!==cmd.cooldown||prefs.allow.length!==ids.length||
    !ids.every((id,i)=>prefs.allow[i]===id))return saveError();
 const detail=!prefs.enabled?'群聊联动已关闭。':
  !online||!ready?'联动已开启，暂时没有可用的群。':
  prefs.mode==='reply'?'住户可以在允许的群里自主回复。':'联动已开启，住户只读不发。';
 return {state:'saved',title:'群聊设置已保存',detail};
}

export function saveError(status){
 return status===400
  ?{state:'error',title:'未能保存设置',detail:'请核对 QQ 连接和允许的群，或返回修改。'}
  :{state:'error',title:'保存结果待确认',detail:'草稿已保留。请检查连接后重试。',uncertain:true};
}

// Search only the saved snapshot. The editor selection and its revision stay untouched.
export function savedGroups(members,query=''){
 const searchable=members.length>5,term=searchable?query.trim():'';
 const visible=members.map(group=>matchesGroup(group,term));
 const count=visible.filter(Boolean).length;
 return {
  searchable,visible,
  count:(term?count+' / ':'')+members.length+' 个群',
  empty:count?'':term?'没有匹配的群，试试其他群名或群号。':'未选择群聊'
 };
}

export function savedNotice(snapshot,warnings){
 const {prefs,online,ready}=snapshot;
 if(prefs.enabled&&(!online||!ready))return '暂时没有可用的群，请检查 QQ 连接和群名单。';
 if(!prefs.enabled&&prefs.mode==='reply')return ['联动关闭期间，住户不会自主回复。',...warnings].join(' ');
 return warnings.join(' ');
}

const saveDetails={saving:'正在提交的设置',saved:'已保存的设置',error:'待保存的草稿',conflict:'最新设置'};
// Only a terminal, verified receipt can label the phone editor after Done.
// Keep the editor notice separate from the live group status and the search.
export function groupCompletion(state,snapshot){
 if(state==='conflict')return {state,label:'未覆盖',note:'已载入最新设置，本次修改未覆盖原设置。'};
 if(state!=='saved'||!snapshot)return null;
 const {prefs,online,ready}=snapshot;
 const note=prefs.enabled&&(!online||!ready)?'暂时没有可用的群，请检查 QQ 连接和群名单。':'';
 return {state,label:'已保存',note};
}
function savePicker(trigger,submit,finish,clearFinished){
 const dialog=$('save-picker'),cancel=$('save-cancel'),confirm=$('save-confirm');
 const removedButton=$('save-removed-count'),removedList=$('save-removed');
 const phone=phoneDialog(trigger,dialog,()=>dialog.close());
 phone?.addEventListener('change',clearFinished);
 const savedButton=$('group-saved');
 let pending=null,receipt=null;
 function toggleRemoved(open){
  removedButton.setAttribute('aria-expanded',String(open));
  removedList.hidden=!open;
 }
 removedButton.onclick=()=>toggleRemoved(removedList.hidden);
 function summary(cmd,review){
  const {members,removed,warnings}=review;
  $('save-enabled').textContent=cmd.enabled?'已开启':'已关闭';
  $('save-mode').textContent=cmd.mode==='reply'?'允许自主回复':'只读不发';
  $('save-cooldown').textContent=cmd.cooldown+' 分钟';
  dialog.toggleAttribute('data-enabled',cmd.enabled);
  dialog.toggleAttribute('data-reply',cmd.enabled&&cmd.mode==='reply');
  $('save-warning').hidden=!warnings.length;
  $('save-warning').textContent=warnings.join(' ');
  $('save-summary').textContent=$('save-count').textContent=members.length+' 个群';
  $('save-none').hidden=!!members.length;
  $('save-groups').replaceChildren(...members.map(saveGroupRow));
  $('save-removals').hidden=!removed.length;
  removedButton.textContent='将移除 '+removed.length+' 个群';
  removedList.replaceChildren(...removed.map(saveGroupRow));
  toggleRemoved(false);
 }
 const details=$('save-details'),layout=$('save-layout');
 const search=$('save-search'),clear=$('save-clear'),lookup=$('save-lookup');
 const back=$('save-search-back'),reset=$('save-reset'),rosterTitle=$('save-roster-title');
 const query=groupSearchSession(),restore=$('save-restore');
 let saved=[],composing=false,receiptTop=0,receiptTitle='';
 function filterSaved(){
  const view=savedGroups(saved,search.value),term=groupTerm(search.value.trim());
  const rows=$('save-groups').children;
  view.visible.forEach((visible,i)=>{
   const row=rows[i];
   row.hidden=!visible;
   if(!visible)return;
   highlight(row.querySelector('strong'),saved[i].name,term);
   highlight(row.querySelector('.save-number'),saved[i].id,term);
  });
  if(!back.hidden){
   const status=query.canRestore?'已清除搜索':query.restored?'已恢复搜索':term?'搜索结果':'已保存的群';
   if(rosterTitle.textContent!==status)rosterTitle.textContent=status;
  }
  dialog.toggleAttribute('data-restored',query.restored);
  dialog.toggleAttribute('data-cleared',query.canRestore);
  restore.hidden=!query.canRestore;
  $('save-count').textContent=view.count;
  $('save-none').hidden=!view.empty;
  $('save-none').textContent=view.empty;
  reset.hidden=back.hidden||!view.empty;
  clear.hidden=!search.value;
  layout.scrollTop=query.top;
  return view.searchable;
 }
 function resetSearch(){
  if(!back.hidden)rosterTitle.textContent=receiptTitle;
  query.reset();restore.hidden=true;
  dialog.removeAttribute('data-cleared');
  dialog.removeAttribute('data-restored');
  search.value='';composing=false;
  clear.hidden=lookup.hidden=search.disabled=back.hidden=reset.hidden=true;
  dialog.removeAttribute('data-searching');
  dialog.removeAttribute('data-filterable');
 }
 // Keep the same input mounted so opening search does not interrupt the mobile IME.
 function startSearch(){
  if(search.disabled||!back.hidden)return;
  receiptTop=layout.scrollTop;
  receiptTitle=rosterTitle.textContent;
  back.hidden=false;
  dialog.setAttribute('data-searching','');
  dialog.setAttribute('aria-labelledby','save-roster-title');
  dialog.removeAttribute('aria-describedby');
  rosterTitle.textContent='已保存的群';
  layout.scrollTop=0;
 }
 function leaveSearch(){
  search.blur();query.reset();
  search.value='';composing=false;
  back.hidden=true;
  dialog.removeAttribute('data-searching');
  dialog.setAttribute('aria-labelledby','save-details-label');
  dialog.setAttribute('aria-describedby','save-result-text');
  rosterTitle.textContent=receiptTitle;
  filterSaved();
  layout.scrollTop=receiptTop;
  details.focus({preventScroll:true});
 }
 function clearSearch(keepFocus=true){
  composing=false;
  query.clear(layout.scrollTop);
  search.value='';
  filterSaved();
  (keepFocus?search:layout).focus({preventScroll:true});
 }
 function editSearch(){
  if(search.disabled)return;
  startSearch();
  query.input(search.value,layout.scrollTop);
  filterSaved();
 }
 restore.onclick=()=>{
  query.restore(layout.scrollTop);
  search.value=query.value;
  filterSaved();
  layout.focus({preventScroll:true});
 };
 back.onclick=leaveSearch;
 clear.onclick=()=>clearSearch();
 reset.onclick=()=>clearSearch(false);
 search.onfocus=startSearch;
 search.oninput=e=>{if(!e.isComposing&&!composing)editSearch()};
 search.addEventListener('compositionstart',()=>{composing=true});
 search.addEventListener('compositionend',()=>{composing=false;editSearch()});
 function expand(open){
  details.setAttribute('aria-expanded',String(open));
  layout.hidden=!open;
  if(dialog.dataset.state!=='saved')return;
  resetSearch();
  dialog.toggleAttribute('data-receipt',open);
  dialog.setAttribute('aria-labelledby',open?'save-details-label':'save-result-title');
  if(open){
   const searchable=filterSaved();
   lookup.hidden=search.disabled=!searchable;
   dialog.toggleAttribute('data-filterable',searchable);
   layout.tabIndex=0;
  }else layout.removeAttribute('tabindex');
  layout.scrollTop=$('save-body').scrollTop=0;
 }
 details.onclick=()=>expand(layout.hidden);
 function update({state,title='',detail='',uncertain=false},snapshot){
  const result=Object.hasOwn(saveDetails,state);
  if(result&&!dialog.open)return;
  receipt=groupCompletion(state,snapshot);
  const terminal=!!receipt;
  resetSearch();
  dialog.removeAttribute('data-receipt');
  layout.removeAttribute('tabindex');
  $('save-roster-title').textContent='允许的群';
  $('save-none').textContent='未选择群聊';
  saved=[];
  if(snapshot){
   const {prefs,groups,online}=snapshot;
   const review=saveReview(prefs,groups,prefs.allow,online);
   if(state==='saved'){
    saved=review.members;
    const notice=savedNotice(snapshot,review.warnings);
    review.warnings=notice?[notice]:[];
    if(!prefs.enabled&&saved.length)$('save-roster-title').textContent='保留的群';
   }
   summary(prefs,review);
  }
  if(terminal)pending=null;
  dialog.dataset.state=state;
  dialog.toggleAttribute('data-result',result);
  dialog.toggleAttribute('data-uncertain',uncertain);
  dialog.setAttribute('aria-labelledby',result?'save-result-title':'save-title');
  dialog.setAttribute('aria-describedby',result?'save-result-text':'save-result-text save-warning');
  $('save-badge').textContent=state==='invalid'?'需修改':'待确认';
  $('save-feedback').hidden=!result&&!detail;
  $('save-result-title').textContent=title;
  $('save-result-text').textContent=detail;
  details.hidden=!result;
  $('save-details-label').textContent=saveDetails[state]||'';
  layout.hidden=result;
  details.setAttribute('aria-expanded','false');
  toggleRemoved(false);
  confirm.disabled=state==='saving'||state==='invalid'||terminal;
  confirm.hidden=terminal||state==='saving';
  confirm.textContent=state==='error'?'重试保存':'确认保存';
  cancel.textContent=terminal?'完成':state==='saving'?'收起':'返回修改';
  $('save-body').scrollTop=0;
  if(result)(terminal?cancel:$('save-result-title')).focus({preventScroll:true});
 }
 function cancelSearch(){
  if(search.value)clearSearch();
  else leaveSearch();
 }
 dialog.oncancel=e=>{
  if(composing)e.preventDefault();
  else if(!back.hidden){e.preventDefault();cancelSearch()}
 };
 dialog.onkeydown=e=>{
  e.stopPropagation();
  if(back.hidden||composing)return;
  const key=groupSearchKey(e);
  if(key==='cancel'){e.preventDefault();cancelSearch()}
  if(key==='finish'&&e.target===search){e.preventDefault();search.blur()}
 };
 function dismiss(){
  pending=null;
  if(dialog.dataset.state==='saved')expand(false);
  else resetSearch();
 }
 cancel.onclick=()=>{
  if(!dialog.open)return;
  dialog.close();
  if(receipt&&phone?.matches)finish(receipt);
 };
 // Revisit the same read-only snapshot. No draft, request or retry is created.
 savedButton.onclick=()=>{
  if(!phone?.matches||dialog.open||receipt?.state!=='saved'||$('group-settings').dataset.finished!=='saved')return;
  expand(true);
  showGroupEditor(dialog,savedButton,dismiss);
  details.focus({preventScroll:true});
 };
 confirm.onclick=()=>{
  if(!pending||!dialog.open||!['review','error'].includes(dialog.dataset.state))return;
  submit(pending,true);
 };
 return {
  open(cmd,groups,savedAllow,online){
   if(!phone?.matches)return false;
   const review=saveReview(cmd,groups,savedAllow,online);
   pending=review.problem?null:cmd;
   summary(cmd,review);
   update({state:review.problem?'invalid':'review',detail:review.problem});
   showGroupEditor(dialog,trigger,dismiss);
   $('save-body').scrollTop=0;
   return true;
  },update
 };
}

export function closeGroupPickers(){
 $('group-picker').close();
 $('speech-picker').close();
 $('cool-picker').close();
 $('probe-picker').close();
 $('save-picker').close();
}
export function bindGroup(beforeSave=()=>{},onResult=groupStatus){
 const panel=$('group-settings'),fields=$('group-fields'),info=$('group-info');
 const allow=$('group-allow'),cool=$('group-cool'),on=$('group-on'),retry=$('group-retry');
 const mode=$('group-mode'),pick=$('group-pick'),check=$('group-check');
 const listGroups=groupPicker(allow),previewProbe=probePicker(check,allow);
 const finished=$('group-finished'),sheet=$('permissions-dialog');
 const close=sheet?.querySelector('header [data-close]');
 const save=$('group-save'),confirmation=savePicker(save,submit,finish,clearFinished);
 speechPicker(mode);
 cooldownPicker(cool);
 let busy=false,edited=false,online=false,savedAllow=[],groups=[],revision=0;
 function tell(message,tone=''){
  info.textContent=message;info.dataset.tone=tone;
 }
 function clearFinished(){
  if(!panel.hasAttribute('data-finished'))return;
  panel.removeAttribute('data-finished');
  finished.textContent='';
  retry.before(info);
  if(close)close.textContent='完成';
 }
 function finish({state,label,note}){
  if(!panel.open||edited||busy)return;
  panel.dataset.finished=state;
  finished.textContent=label;
  if(close)close.textContent='关闭';
  // Put any exception (conflict or unavailable groups) next to the status.
  fields.before(info);
  tell(note,note?'notice':'');
  panel.querySelector('summary').focus({preventScroll:true});
  if(sheet)$('permission-controls').scrollTop=0;
  else window.scrollTo(0,0);
 }
 // The desktop selects remain the source of truth across rotation and resizing.
 function syncChoices(){
  const count=allow.selectedOptions.length,first=allow.selectedOptions[0]?.text;
  pick.disabled=allow.disabled;
  check.disabled=!online||allow.disabled||!count;
  $('group-count').textContent=allow.disabled?'':'已选 '+count+' / '+allow.options.length;
  $('group-preview').textContent=allow.disabled?allow.options[0].text:
   !count?'点此选择群聊':first+(count>1?' 等 '+count+' 个群':'');
  $('group-target').textContent=!online||allow.disabled?'群聊不可用，暂时无法测试。':!count?'请先选择允许的群，再进行只读测试。':'';
  const {scope,hint}=speechContext(on.checked,online,!allow.disabled,count);
  $('speech-scope').textContent=scope;
  $('speech-context').textContent=hint;
  $('speech-value').textContent=mode.selectedOptions[0].text;
  fields.toggleAttribute('data-reply',mode.value==='reply');
  $('cool-value').textContent=cool.validity.valid?cool.valueAsNumber+' 分钟':'待填写';
 }
 function fill(d){
  clearFinished();
  const g=d.prefs;
  groups=d.groups;online=d.online;on.checked=g.enabled;mode.value=g.mode;cool.value=g.cooldown;
  savedAllow=g.allow;revision=g.after||0;
  const options=d.groups.map(v=>new Option(v.name+' ('+v.id+')',v.id,false,g.allow.includes(v.id)));
  allow.disabled=!options.length;
  if(!options.length)options.push(new Option(d.online?'暂无可选群聊':'群聊服务未连接',''));
  allow.size=allow.disabled?1:Math.min(5,Math.max(options.length,2));
  allow.replaceChildren(...options);listGroups(d.groups);syncChoices();
  const missing=savedAllow.filter(id=>!d.groups.some(item=>item.id===id)).length;
  $('group-notice').textContent=missing?(allow.disabled?'已保留原先选择的 '+missing+' 个群。':
   missing+' 个原先选择的群不在当前名单中，保存后只保留当前选择。'):'';
  tell([d.reason,d.last].filter(Boolean).join(' · '));
  edited=false;panel.removeAttribute('data-edited');onResult(d);
 }
 fields.oninput=()=>{
  clearFinished();
  edited=true;panel.setAttribute('data-edited','');syncChoices();
  tell('尚未保存','draft');
 };
 async function run(operation,action,feedback=true){
  if(busy)return;
  busy=true;fields.disabled=true;retry.hidden=true;
  try{await action()}
  catch(e){
   retry.hidden=!!fields.dataset.loaded;
   if(!retry.hidden)$('group-summary').textContent='读取失败';
   tell(connectionFailure(e,operation)||e.message,'error');
  }finally{
   busy=false;fields.disabled=!fields.dataset.loaded;
   if(feedback&&panel.open)info.scrollIntoView({block:'nearest'});
  }
 }
 panel.ontoggle=()=>{
  if(!panel.open){clearFinished();closeGroupPickers();return}
  if(edited||$('group-picker').open||$('speech-picker').open||$('cool-picker').open||$('probe-picker').open||$('save-picker').open)return;
  void run('group',async()=>{
   delete fields.dataset.loaded;
   $('group-notice').textContent='';
   tell('正在读取群聊设置…');
   fill(await groupReq(null,AbortSignal.timeout(6000)));
   fields.dataset.loaded='1';
  },false);
 };
 retry.onclick=()=>panel.ontoggle();
 check.onclick=()=>{
  const id=allow.value;
  if(!id||check.disabled||previewProbe(groups))return;
  void run('probe',async()=>{
   tell('正在只读测试…');
   const {remote,count}=await groupReq({op:'probe',group:id});
   tell((remote?'QQ 历史读取成功':'QQ 历史暂不可用，当前仅有实时缓存')+' · '+count+' 条文本 · 不发送消息');
  });
 };
 save.onclick=()=>{
  if(busy)return;
  if(!cool.validity.valid){
   if($('cool-pick').getClientRects().length)$('cool-pick').click();
   else cool.reportValidity();
   tell('请填写 1 至 1440 的整数分钟。','error');return;
  }
  const cmd={op:'settings',revision,enabled:on.checked,mode:mode.value,allow:groupSelection(allow,savedAllow),cooldown:Number(cool.value)};
  if(confirmation.open(cmd,groups,savedAllow,online))return;
  if(cmd.enabled&&(allow.disabled||!cmd.allow.length)){
   tell('请先连接 QQ 并选择允许的群。','error');
   info.scrollIntoView({block:'nearest'});return;
  }
  submit(cmd,false);
 };
 // Confirming and retrying use the same reviewed command and revision. The
 // server checks that revision immediately before a write, including retries.
 function submit(cmd,mobile){
  void run('settings',async()=>{
   tell('正在保存…');
   if(mobile){
    $('group-pending').textContent='保存中';
    panel.setAttribute('data-saving','');
    confirmation.update({state:'saving',title:'正在保存群聊设置',detail:'收起窗口后会继续保存。'});
   }
   let result,outcome;
   try{
    beforeSave();
    result=await groupReq(cmd,mobile?AbortSignal.timeout(15000):undefined);
    if(mobile)outcome=saveOutcome(result,cmd);
    else if(!result?.prefs||!Array.isArray(result.prefs.allow)||!Array.isArray(result.groups))throw Error('群聊设置返回不完整');
   }catch(error){
    if(!mobile)throw error;
    outcome=saveError(error.status);
   }finally{
    if(mobile){
     panel.removeAttribute('data-saving');
     $('group-pending').textContent='待保存';
    }
   }
   if(mobile){
    if(outcome.state!=='error')fill(result);
    tell(outcome.title+'。'+outcome.detail,outcome.state==='saved'?'':'error');
    confirmation.update(outcome,outcome.state==='error'?null:result);
    return;
   }
   fill(result);
   if(result.conflict)tell('其他窗口已更改群聊设置，本次未保存。已载入最新设置，请核对后再修改。','error');
   else tell(['已保存',info.textContent].filter(Boolean).join(' · '));
  },!mobile);
 }
}
export function readAccess(){
 const summary=$('access-summary');
 summary.textContent='正在读取授权…';
 fetch('./journal',{cache:'no-store',signal:AbortSignal.timeout(5000)}).then(r=>r.json()).then(({dm,groups})=>{
  summary.textContent=dm.length||groups.length?'私聊 '+dm.length+' 人 · 群内 '+groups.length+' 人':'仅主会话';
 }).catch(()=>{summary.textContent='暂时无法读取授权'});
}
export function setupStudio(){
 const atmosphere=$('home-atmosphere');
 const sheet=$('permissions-dialog'),controls=$('permission-controls');
 const phone=matchMedia(phoneLayout);
 const tools=$('home-tools'),avatar=$('first-options'),group=$('group-settings');
 const anchor=atmosphere.querySelector('summary');
 const toolbar=$('room-toolbar'),furniture=$('furniture-toggle');
 const furnitureHome=$('furniture-alert');
 // Move the existing button, so drawer focus, editing and visibility stay in sync.
 function dockFurniture(docked){
  if(docked)toolbar.append(furniture);
  else if(furniture.parentNode===toolbar)furnitureHome.before(furniture);
 }
 furniture.addEventListener('click',()=>{
  if(furniture.parentNode===toolbar)atmosphere.open=avatar.open=false;
 });
 // The compact layout is reserved for a completed group review.
 // Leave the view and camera controllers mounted, including first-person input.
 // Returning from settings keeps the resident summary. An explicit fold
 // leaves just the actions, even when a long status update arrives.
 const short=matchMedia('(max-height:550px)');
 let automatic=false;
 function roomTools(mode){
  automatic=!mode&&phone.matches&&short.matches;
  if(automatic)mode='expanded';
  const expanded=!mode||mode==='expanded';
  if(!expanded)atmosphere.open=avatar.open=false;
  dockFurniture(mode==='expanded');
  if(mode)document.body.dataset.roomTools=mode;
  else delete document.body.dataset.roomTools;
  tools.setAttribute('aria-expanded',String(expanded));
  const label=expanded?'收起工具':'展开工具';
  tools.querySelector('span').textContent=label;
  tools.setAttribute('aria-label',label);
 }
 // Reuse the single-row layout on short screens. Rotation should not
 // undo an explicit fold, expansion or return from permissions.
 if(short.matches&&phone.matches)roomTools();
 short.addEventListener('change',()=>{
  if(!phone.matches||(!automatic&&document.body.dataset.roomTools))return;
  const focused=document.activeElement;
  roomTools();
  if(focused===tools&&!automatic)anchor.focus({preventScroll:true});
  if(focused===furniture)furniture.focus({preventScroll:true});
 });
 tools.onclick=()=>roomTools(document.body.dataset.roomTools==='expanded'?'folded':'expanded');
 phone.addEventListener('change',()=>{
  const focused=document.activeElement;
  roomTools();
  if(focused===tools)anchor.focus({preventScroll:true});
  if(focused===furniture)furniture.focus({preventScroll:true});
 });
 // These menus may also open programmatically, e.g. after a model error.
 for(const menu of [atmosphere,avatar])menu.addEventListener('toggle',()=>{
  if(menu.open&&tools.getAttribute('aria-expanded')==='false')roomTools('expanded');
 });
 function fitPermissions(){
  if(!sheet.open||!phone.matches)return;
  const viewport=window.visualViewport;
  if(viewport&&viewport.scale!==1)return;
  sheet.style.setProperty('--permit-height',(viewport?.height??innerHeight)+'px');
  sheet.style.setProperty('--permit-offset',(viewport?.offsetTop||0)+'px');
 }
 window.visualViewport?.addEventListener('resize',fitPermissions);
 window.visualViewport?.addEventListener('scroll',fitPermissions);
 window.addEventListener('resize',fitPermissions);
 group.addEventListener('toggle',()=>{
  if(phone.matches&&sheet.open)controls.scrollTop=0;
 });
 sheet.addEventListener('close',()=>{
  if(sheet.open)return;
  closeGroupPickers();
  if(!phone.matches)return;
  group.open=false;
  // The original link is inside closed details, so native focus can fall to body.
  if(!document.querySelector('dialog:modal')){
   const target=tools.getAttribute('aria-expanded')==='false'?tools:anchor;
   target.focus({preventScroll:true});
  }
 });
 for(const b of document.querySelectorAll('[data-to]')){
  b.onclick=()=>{
   const target=$(b.dataset.to);
   atmosphere.open=avatar.open=false;
   if(target===sheet){readAccess();refreshGroup()}
   if(target.tagName==='DIALOG')target.showModal();else target.click();
   if(target===sheet){controls.scrollTop=0;fitPermissions()}
  };
 }
 for(const b of document.querySelectorAll('.ui-sheet [data-close]'))b.onclick=()=>{
  const dialog=b.closest('dialog');
  if(dialog===sheet&&sheet.open&&phone.matches&&group.open&&group.hasAttribute('data-finished'))roomTools('compact');
  dialog.close();
 };
 atmosphere.addEventListener('toggle',()=>{
  if(atmosphere.open){avatar.open=false;atmosphere.querySelector('.atmosphere-body').scrollTop=0}
 });
}
