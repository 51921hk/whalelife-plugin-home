/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import {residentLocator} from '../web/household-panel.mjs';
import {planZoom} from '../web/plan.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {addAccess,mergeAccess,noteCommand,outingAction} from '../web/journal.mjs';
import {createDaybook} from '../daybook.mjs';
import {validLinkAddress,linkFeedback} from '../web/bridge-panel.mjs';
import {connectionFailure,setupStudio,groupSelection,matchesGroup,groupSearchSession,groupIdentity,groupSearchKey,reviewRemovals,groupChoiceState,speechContext,cooldownMinutes,probeTargets,probeResult,saveReview,saveError,saveOutcome,groupCompletion,savedGroups,savedNotice} from '../web/permissions.mjs';
import {blank,motionCategory,optionsFor,templates,validate} from '../web/routine-config.mjs';

test('住户与足迹共用外出指令，等候可取消，已外出可叫回',()=>{
 for(const id of ['primary','companion']){
  const action=props=>outingAction(Object.freeze({id,...props}));
  const ready=action({journey:'',available:true});
  const waiting=action({journey:'queued',available:true});
  const away=action({journey:'outside',outside:true,available:false});
  assert.deepEqual(ready.cmd,{op:'walkout',resident:id});
  assert.deepEqual(waiting.cmd,{op:'recall',resident:id});
  assert.deepEqual(away.cmd,{op:'recall',resident:id});
  assert.notEqual(waiting.label,away.label);
  assert.notEqual(waiting.message,away.message);
 }
});

test('住户信息未就绪、不可外出、正在进出门时不生成可用指令',()=>{
 assert.equal(outingAction(null),null);
 assert.equal(outingAction({id:'primary',available:false}),null);
 for(const journey of ['leaving','arriving']){
  assert.equal(outingAction({id:'companion',journey,available:true}),null);
 }
});

test('从动作库创建活动时按姿态匹配模板，保存后仍绑定同一动作和适用住户',()=>{
 const matching=category=>Object.keys(templates).filter(k=>motionCategory(k)===category);
 assert.deepEqual(matching('standing'),['window']);
 assert.deepEqual(matching('leisure').sort(),['sofa','terrace']);
 const action={id:'c-'+randomUUID(),title:'挥手',note:'',scope:'companion',periods:['dusk'],
  motionId:randomUUID(),enabled:true,min:480,max:900,weight:1};
 const withKind=kind=>validate({...blank(),custom:[{...action,kind}]});
 for(const kind of ['window','sofa','terrace']){
  const doc=withKind(kind);
  assert.deepEqual(optionsFor(doc,'primary').custom,[]);
  assert.deepEqual(optionsFor(doc,'companion').custom,[{...action,kind}]);
 }
 assert.throws(()=>withKind('stroll'),{status:400});
});

const page=file=>readFileSync(new URL('../web/'+file+'.html',import.meta.url),'utf8');
const studio=page('studio'),preferences=page('preferences');
const ids=html=>Array.from(html.matchAll(/\sid="([^"]+)"/g),m=>m[1]);
function region(html,tag,id){
 const pattern=new RegExp('<'+tag+'\\b[^>]*\\sid="'+id+'"[^>]*>([\\s\\S]*?)</'+tag+'>');
 const found=html.match(pattern);
 assert.ok(found,id);
 return found[1];
}

test('全屋与设置页各自的静态 ID 唯一，标签、无障碍说明与快捷入口指向实际控件',()=>{
 for(const html of [studio,preferences]){
  const keys=ids(html),index=new Set(keys);
  assert.equal(index.size,keys.length);
  for(const [,refs] of html.matchAll(/\s(?:for|aria-labelledby|aria-describedby|aria-controls|data-to)="([^"]+)"/g)){
   for(const key of refs.split(/\s+/))assert.ok(index.has(key),key);
  }
 }
});

test('两位住户均可从住户面板定位、换装、查看足迹和安排外出，日程与房屋显示各自保留操作',()=>{
 const controls=id=>new Set(ids(region(studio,'dialog',id)));
 const people=controls('residents'),life=controls('life-dialog'),display=controls('display-dialog');
 for(const who of ['main','guest']){
  for(const action of ['locate','closet','traces','outing'])assert.ok(people.has(who+'-'+action),who+'-'+action);
 }
 for(const key of ['resident-room','guest-action','guest-go'])assert.ok(people.has(key),key);
 for(const key of ['home-routine','life-traces','life-rhythm'])assert.ok(life.has(key),key);
 for(const key of ['wallmode','doors','glass-style','home-hd'])assert.ok(display.has(key),key);
});

test('设置导航有有效目标，全屋到设置的直达链接对应可切换的分区',()=>{
 const nav=region(preferences,'nav','settings-tabs');
 const tabs=Array.from(nav.matchAll(/\shref="#([^"]+)"/g),m=>m[1]);
 assert.equal(new Set(tabs).size,tabs.length);
 for(const key of ['model-library','motion-library','whale-link','sun-card'])assert.ok(tabs.includes(key),key);
 for(const key of tabs)assert.ok(ids(preferences).includes(key),key);
 const shortcuts=Array.from(studio.matchAll(/\shref="\.\/preferences#([^"]+)"/g),m=>m[1]);
 assert.ok(shortcuts.includes('whale-link'));
 for(const key of shortcuts)assert.ok(tabs.includes(key),key);
});

test('活动编辑保留独立保存，加入今天另需住户和时间确认',()=>{
 const editor=region(studio,'form','rc-form'),confirmation=region(studio,'form','ri-form');
 const saves=editor.match(/<button\b[^>]*\stype="submit"[^>]*>/g);
 assert.ok(saves.some(tag=>ids(tag).includes('rc-save-today')));
 assert.ok(saves.some(tag=>!ids(tag).includes('rc-save-today')));
 for(const id of ['ri-time','ri-who']){
  const field=confirmation.match(/<(?:select|input)\b[^>]*>/g).find(tag=>ids(tag).includes(id));
  assert.match(field,/\srequired\b/);
 }
 assert.match(confirmation,/<button\b[^>]*\stype="submit"/);
});

import {homeSocial} from '../life/home-social.mjs';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Readable} from 'node:stream';

test('设置和全屋同时打开时，旧表单不能覆盖刚保存的群聊权限',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'home-access-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 let handle;
 homeSocial({optional(){},web:{page(){},api(path,fn){handle=fn}}},dir,{});
 async function send(cmd){
  const req=Readable.from(cmd?[Buffer.from(JSON.stringify(cmd))]:[]);
  req.method=cmd?'POST':'GET';
  req.headers={'content-type':'application/json'};
  let reply;
  await handle(req,{writeHead(status){assert.equal(status,200)},end(body){reply=JSON.parse(body)}},{signal:new AbortController().signal});
  return reply;
 }
 const initial=await send();
 assert.equal(initial.prefs.enabled,false);
 const change={op:'settings',revision:initial.prefs.after||0,enabled:false,allow:[],mode:'read',cooldown:18};
 const saved=await send(change);
 assert.ok(saved.prefs.after>change.revision);
 const stale=await send({...change,mode:'reply',cooldown:30});
 assert.equal(stale.conflict,true);
 assert.deepEqual(stale.prefs,saved.prefs);
 assert.deepEqual((await send()).prefs,saved.prefs);
 const confirmed=await send({...change,revision:saved.prefs.after,cooldown:21});
 assert.equal(confirmed.prefs.cooldown,21);
 assert.equal(confirmed.prefs.mode,'read');
 assert.ok(confirmed.prefs.after>saved.prefs.after);
});

test('房间工具开关在顶栏独立显示，控制原有工具栏、相机和布置入口',()=>{
 const header=studio.match(/<header class="head">([\s\S]*?)<\/header>/)?.[1];
 const trigger=header.match(/<button id="home-tools"[^>]*>/)?.[0];
 assert.match(trigger,/type="button"/);
 assert.match(trigger,/aria-expanded="true"/);
 assert.match(trigger,/aria-label="收起工具"/);
 assert.match(trigger,/aria-controls="room-toolbar camera furniture-toggle location resident-status"/);
 assert.ok(header.indexOf('id="home-tools"')<header.indexOf('id="home-more"'));
 assert.equal(ids(studio).filter(id=>id==='room-toolbar').length,1);
 assert.ok(!ids(preferences).includes('home-tools'));
});

test('收起的工具范围不包含住户操作、第一视角行走或房屋视图',()=>{
 const start=studio.indexOf('id="room-toolbar"');
 const end=studio.indexOf('<dialog id="display-dialog"');
 assert.ok(start>0&&end>start);
 const tools=ids(studio.slice(start,end));
 for(const id of ['view-switch','first-options','home-atmosphere','display-open'])assert.ok(tools.includes(id));
 for(const id of ['first-stick','first-commands','stage','plan','resident-actions','home-more','life-open']){
  assert.ok(ids(studio).includes(id)&&!tools.includes(id),id);
 }
});

test('展开工具时沿用房间工具组和唯一的布置入口，保留侧栏关系与原位置',()=>{
 const toolbar=studio.match(/<div [^>]*id="room-toolbar"[^>]*>/)?.[0];
 assert.match(toolbar,/role="group"/);
 assert.match(toolbar,/aria-label="视角与房间工具"/);
 for(const id of ['furniture-toggle','furniture-alert','furniture-panel']){
  assert.equal(ids(studio).filter(name=>name===id).length,1,id);
 }
 assert.match(studio,/<button [^>]*id="furniture-toggle"[^>]*aria-controls="furniture-panel"[^>]*>[\s\S]*?<\/button>\s*<p id="furniture-alert"/);
});

function stubGlobals(t,values){
 for(const [name,value] of Object.entries(values)){
  const original=Object.getOwnPropertyDescriptor(globalThis,name);
  t.after(()=>{if(original)Object.defineProperty(globalThis,name,original);else delete globalThis[name]});
  Object.defineProperty(globalThis,name,{configurable:true,value});
 }
}

function startLocator(t){
 const phone=Object.assign(new EventTarget(),{matches:true});
 const nodes=Object.fromEntries(ids(studio).map(id=>[id,Object.assign(new EventTarget(),{focus(){doc.activeElement=this}})]));
 const doc=Object.assign(new EventTarget(),{body:{dataset:{}},getElementById:id=>nodes[id],querySelector:()=>null});
 stubGlobals(t,{matchMedia:()=>phone,document:doc});
 nodes['home-chat'].hidden=true;
 const people=[{x:4,z:5,room:'客厅'},{x:8,z:9,room:'客房'}];
 const camera={x:1,scale:1};
 const control=residentLocator({
  sample:guest=>people[Number(guest)],roomName:p=>p.room,
  center(p,close){camera.x=p.x;camera.scale=close?4.35:3.2},
  zoom(f){camera.scale*=f},
  bookmark(){
   const state={...camera};
   return ()=>Object.assign(camera,state);
  }
 });
 return {control,people,camera,doc,nodes,phone};
}

test('重新定位原地住户时显示已居中，再次点击从最后一次计时',t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const {control,people,doc,nodes}=startLocator(t);
 const again=nodes['locate-again'],label=nodes['locate-label'],live=nodes['locate-feedback'];
 control.locate(people[0]);
 assert.equal(doc.body.dataset.recentered,undefined);
 again.onclick();
 assert.equal(doc.body.dataset.recentered,'');
 assert.equal(label.textContent,'已居中');
 assert.match(live.textContent,/主住户.*客厅.*居中/);
 t.mock.timers.tick(1500);
 again.onclick();
 t.mock.timers.tick(1999);
 assert.equal(label.textContent,'已居中');
 t.mock.timers.tick(1);
 assert.equal(doc.body.dataset.recentered,undefined);
 assert.equal(label.textContent,'重新定位');
 assert.equal(live.textContent,'');
 assert.equal(doc.body.dataset.residentFocus,'primary');
});

test('重新定位的标记在手势、缩放、换装和对话时立即消失，不改变返回点',t=>{
 const {control,people,doc,nodes,camera}=startLocator(t);
 control.locate(people[0]);
 for(const [id,event] of [['stage','pointerdown'],['plan','pointerdown'],['stage','wheel'],['plan','wheel'],['resident-closet','click'],['dialogue-open','click']]){
  nodes['locate-again'].onclick();
  assert.equal(doc.body.dataset.recentered,'');
  nodes[id].dispatchEvent(new Event(event));
  assert.equal(doc.body.dataset.recentered,undefined,id);
 }
 for(const id of ['locate-minus','locate-plus']){
  nodes['locate-again'].onclick();nodes[id].onclick();
  assert.equal(doc.body.dataset.recentered,undefined);
 }
 nodes['locate-again'].onclick();nodes['locate-back'].onclick();
 assert.deepEqual(camera,{x:1,scale:1});
 assert.equal(doc.body.dataset.recentered,undefined);
});

test('同住者移动或离家后清除旧位置，回家后可以再次定位',t=>{
 const {control,people,doc,nodes,camera}=startLocator(t);
 const again=nodes['locate-again'];
 control.locate(people[1],true);
 again.onclick();
 assert.match(nodes['locate-feedback'].textContent,/同住者.*客房/);
 people[1].x+=.1;control.refresh();
 assert.equal(doc.body.dataset.recentered,'');
 people[1].x+=1;control.refresh();
 assert.equal(doc.body.dataset.recentered,undefined);
 assert.equal(camera.x,8);
 again.onclick();
 assert.equal(camera.x,people[1].x);
 people[1].motion='away';control.refresh();
 assert.equal(doc.body.dataset.recentered,undefined);
 assert.equal(nodes['locate-label'].textContent,'暂不可用');
 assert.equal(again.disabled,true);
 people[1].motion='idle';control.refresh();
 assert.equal(again.disabled,false);
 assert.equal(nodes['locate-label'].textContent,'重新定位');
 again.onclick();
 nodes['locate-close'].onclick();
 assert.equal(doc.body.dataset.recentered,undefined);
 assert.equal(camera.x,people[1].x);
});

test('重新定位后离开手机界面或隐藏页面时不会残留角标',t=>{
 const {control,people,doc,nodes,phone}=startLocator(t);
 control.locate(people[0]);
 nodes['locate-again'].onclick();
 doc.hidden=true;doc.dispatchEvent(new Event('visibilitychange'));
 assert.equal(doc.body.dataset.recentered,undefined);
 doc.hidden=false;
 nodes['locate-again'].onclick();
 phone.matches=false;
 phone.dispatchEvent(new Event('change'));
 assert.equal(doc.body.dataset.recentered,undefined);
 assert.equal(doc.body.dataset.residentFocus,undefined);
});

test('手机反复定位、缩放后，返回仍指向首次定位前的镜头',t=>{
 const {control,people,camera,doc,nodes}=startLocator(t);
 control.locate(people[0]);
 assert.equal(doc.body.dataset.residentFocus,'primary');
 assert.equal(nodes['locate-status'].textContent,'主住户 · 客厅');
 nodes['locate-minus'].onclick();
 assert.ok(camera.scale<4.35);
 people[0]={x:12,room:'玄关'};
 control.refresh();
 assert.equal(camera.x,4);
 nodes['locate-again'].onclick();
 assert.equal(camera.x,12);
 assert.equal(nodes['locate-status'].textContent,'主住户 · 玄关');
 nodes['locate-back'].onclick();
 assert.deepEqual(camera,{x:1,scale:1});
 assert.equal(doc.body.dataset.residentFocus,undefined);
 assert.equal(doc.activeElement,nodes['resident-locate']);
});

test('同住者离家时禁用重新定位，关闭保留近景且不切换到主住户',t=>{
 const {control,people,camera,doc,nodes}=startLocator(t);
 control.locate(people[1],true);
 assert.equal(doc.body.dataset.residentFocus,'guest');
 assert.equal(nodes['locate-status'].textContent,'同住者 · 客房');
 people[1]={motion:'away',x:2};
 control.refresh();
 assert.equal(nodes['locate-again'].disabled,true);
 assert.equal(nodes['locate-status'].textContent,'同住者 · 暂不在家');
 nodes['locate-again'].onclick();
 assert.equal(camera.x,8);
 nodes['locate-close'].onclick();
 assert.equal(camera.x,8);
 assert.equal(doc.activeElement,nodes['residents-open']);
 assert.equal(doc.body.dataset.residentFocus,undefined);
});

test('切到桌面结束定位预览，桌面沿用普通镜头',t=>{
 const {control,people,camera,doc,phone}=startLocator(t);
 control.locate(people[0]);
 phone.matches=false;
 phone.dispatchEvent(new Event('change'));
 assert.equal(doc.body.dataset.residentFocus,undefined);
 assert.deepEqual(camera,{x:1,scale:1});
 control.locate(people[0]);
 assert.deepEqual(camera,{x:4,scale:3.2});
 assert.equal(doc.body.dataset.residentFocus,undefined);
});

test('平面定位返回准确还原此前平移与缩放范围',t=>{
 const saved={box:[1.5,2.25,12.45,9.7],zoom:1.6};
 const win=new EventTarget(),doc=new EventTarget();
 stubGlobals(t,{window:win,document:doc,ResizeObserver:class{observe(){}},localStorage:{getItem:()=>JSON.stringify(saved)}});
 let box;
 const svg={setAttribute(key,text){if(key==='viewBox')box=text}};
 const host=Object.assign(new EventTarget(),{querySelector:()=>svg});
 const camera=planZoom(host,()=>{}),restore=camera.bookmark();
 camera.locate(4,7,true);
 assert.notEqual(box,saved.box.join(' '));
 camera.locate(5,7,true);
 restore();
 assert.equal(box,saved.box.join(' '));
});

function setupRoomControls(t,auto=false){
 const phone=new EventTarget(),viewer={},label={},attrs={'aria-expanded':'false'};
 const nodes=Object.fromEntries([...ids(studio),'group-settings'].map(id=>[id,new EventTarget()]));
 const toolbar=nodes['room-toolbar'],button=nodes['furniture-toggle'],tools=nodes['home-tools'];
 const body={dataset:auto?{}:{roomTools:'compact'}};
 const short=Object.assign(new EventTarget(),{matches:auto});
 phone.matches=auto;
 const doc={body,getElementById:id=>nodes[id],querySelectorAll:()=>[]};
 stubGlobals(t,{matchMedia:query=>query==='(max-height:550px)'?short:phone,document:doc,window:new EventTarget()});
 button.parentNode=viewer;
 toolbar.append=node=>{node.parentNode=toolbar};
 nodes['furniture-alert'].before=node=>{node.parentNode=viewer};
 nodes['home-atmosphere'].querySelector=()=>new EventTarget();
 tools.querySelector=()=>label;
 tools.setAttribute=(key,value)=>{attrs[key]=value};
 tools.getAttribute=key=>attrs[key];
 setupStudio();
 return {nodes,doc,body,toolbar,phone,button,tools,attrs,label,viewer,short};
}

test('手机重复展开与收起复用同一按钮，切回桌面恢复布置位置和焦点',t=>{
 const {nodes,doc,body,toolbar,phone,button,tools,attrs,label,viewer}=setupRoomControls(t);
 let focused=false;
 button.focus=()=>{focused=true};
 tools.onclick();
 assert.equal(button.parentNode,toolbar);
 assert.equal(attrs['aria-expanded'],'true');
 assert.equal(label.textContent,'收起工具');
 nodes['home-atmosphere'].open=true;
 button.dispatchEvent(new Event('click'));
 assert.equal(nodes['home-atmosphere'].open,false);
 tools.onclick();
 assert.equal(button.parentNode,viewer);
 assert.equal(attrs['aria-expanded'],'false');
 assert.equal(label.textContent,'展开工具');
 tools.onclick();
 assert.equal(button.parentNode,toolbar);
 doc.activeElement=button;
 phone.dispatchEvent(new Event('change'));
 assert.equal(button.parentNode,viewer);
 assert.equal(focused,true);
 assert.equal(body.dataset.roomTools,undefined);
});

test('从完成页关闭保留摘要，手动收起关闭浮层且不清空住户动态和操作反馈',t=>{
 const {nodes,body,tools,attrs}=setupRoomControls(t);
 nodes['resident-status'].textContent='主住户在客厅';
 nodes['command-feedback'].textContent='已定位';
 assert.equal(body.dataset.roomTools,'compact');
 tools.onclick();
 nodes['first-options'].open=true;
 tools.onclick();
 assert.equal(body.dataset.roomTools,'folded');
 assert.equal(attrs['aria-label'],'展开工具');
 assert.equal(nodes['first-options'].open,false);
 assert.equal(nodes['resident-status'].textContent,'主住户在客厅');
 assert.equal(nodes['command-feedback'].textContent,'已定位');
 tools.onclick();
 assert.equal(body.dataset.roomTools,'expanded');
 assert.equal(attrs['aria-label'],'收起工具');
});

test('手动收起后程序打开形象或氛围时恢复工具，横屏切到桌面清除收起状态',t=>{
 const {nodes,body,phone,tools,attrs,label}=setupRoomControls(t);
 for(const id of ['first-options','home-atmosphere']){
  if(body.dataset.roomTools==='compact')tools.onclick();
  tools.onclick();
  assert.equal(body.dataset.roomTools,'folded');
  const menu=nodes[id];
  menu.open=true;
  menu.dispatchEvent(new Event('toggle'));
  assert.equal(body.dataset.roomTools,'expanded');
  assert.equal(menu.open,true);
  assert.equal(attrs['aria-expanded'],'true');
 }
 tools.onclick();
 phone.dispatchEvent(new Event('change'));
 assert.equal(body.dataset.roomTools,undefined);
 assert.equal(attrs['aria-expanded'],'true');
 assert.equal(label.textContent,'收起工具');
});

test('手机视角菜单和桌面共用一组操作，保留初始选择和禁用状态',()=>{
 const picker=studio.match(/<button id="view-switch"[^>]*>/)?.[0];
 assert.match(picker,/aria-controls="view-options"/);
 assert.match(picker,/aria-expanded="false"/);
 const views=region(studio,'div','view-options');
 assert.deepEqual(ids(views),['view3d','view2d','view-first']);
 assert.match(views,/<button id="view3d"[^>]*aria-pressed="true"/);
 assert.match(views,/<button id="view-first"[^>]*disabled/);
});

test('手机顶栏复用足迹、设置、新窗口入口，保留两个常用对话框',()=>{
 const header=studio.match(/<header class="head">([\s\S]*?)<\/header>/)?.[1];
 const trigger=header.match(/<button id="home-more"[^>]*>/)?.[0];
 assert.match(trigger,/aria-expanded="false"/);
 assert.match(trigger,/aria-controls="home-more-panel"/);
 for(const id of ['life-open','residents-open','journal-open']){
  assert.ok(header.includes('id="'+id+'" aria-haspopup="dialog"'));
 }
 assert.match(header,/<a id="settings"[^>]*href="\.\/preferences"/);
 assert.match(header,/<a id="pop"[^>]*href="\.\/studio"[^>]*target="_blank"/);
});

test('更多的三个入口各有独立名称和说明，图标与说明不形成新的操作入口',()=>{
 for(const [tag,id,label] of [['button','journal-open','足迹与留言'],['a','settings','设置'],['a','pop','新窗口']]){
  const entry=studio.match(new RegExp('<'+tag+'\\b[^>]*\\sid="'+id+'"[^>]*>'))?.[0];
  assert.ok(entry?.includes('aria-label="'+label+'"'),id);
  const note=entry.match(/aria-describedby="([^"]+)"/)?.[1];
  const contents=region(studio,tag,id);
  assert.ok(note&&ids(contents).includes(note),id);
  assert.ok(contents.includes(label)&&region(contents,'small',note).trim(),id);
  assert.doesNotMatch(contents,/<(?:a|button|input)\b|tabindex=/);
 }
});

test('更多面板紧邻开关，房屋数据使用原顶栏唯一的动态状态栏',()=>{
 const head=studio.match(/<header class="head">([\s\S]*?)<\/header>/)[1];
 assert.match(head,/<button id="home-more"[^>]*>[\s\S]*?<\/button>\s*<div id="home-more-panel" role="group" aria-label="更多功能">/);
 const panel=region(head,'div','home-more-panel');
 assert.deepEqual(ids(panel),['more-sync']);
 assert.doesNotMatch(panel,/<(?:button|a|input)\b|tabindex=/);
 assert.deepEqual(ids(head).filter(id=>id==='status'),['status']);
 assert.match(head,/<span id="status" role="status">[^<]+<\/span>/);
 assert.match(head,/<a id="pop"[^>]*target="_blank" rel="noopener"/);
});

test('主住户操作独立成组，定位保留完整的无障碍名称，状态和反馈留在组外',()=>{
 const group=region(studio,'div','resident-actions');
 assert.deepEqual(ids(group),['resident-locate','resident-closet','dialogue-open']);
 assert.match(group,/<button id="resident-locate"[^>]*aria-label="定位主住户"[^>]*hidden/);
 assert.match(group,/<button [^>]*id="dialogue-open"[^>]*aria-controls="home-chat"/);
 assert.ok(studio.indexOf('id="resident-status"')<studio.indexOf('id="resident-actions"'));
});

test('手机相机栏保留同一组环绕和缩放指令，图标配有可见的文字说明',()=>{
 const camera=region(studio,'div','camera');
 const names=['左转','右转','缩小','放大'];
 assert.deepEqual(ids(camera),['left','right','minus','plus']);
 const controls=Array.from(camera.matchAll(/<button [^>]*aria-label="([^"]+)"[^>]*>([\s\S]*?)<\/button>/g));
 assert.equal(controls.length,4);
 for(const [index,[,label,body]] of controls.entries()){
  assert.ok(label.includes(names[index]));
  assert.ok(body.includes('<span class="camera-label">'+names[index]+'</span>'));
 }
});

test('第一视角导航将临时操作与四个常用按钮分开，保留拍照状态和键盘指令',()=>{
 const fixed=region(studio,'div','first-commands');
 const context=region(studio,'div','first-context');
 assert.deepEqual(ids(fixed),['first-find','first-reset','first-photo','first-exit']);
 assert.deepEqual(ids(context),['first-drink','first-use','first-tv','first-rise']);
 assert.ok(fixed.includes('aria-pressed="false"'));
 assert.ok(fixed.includes('aria-keyshortcuts="P"'));
 assert.ok(fixed.includes('class="first-label">拍照</span>'));
 assert.ok(context.includes('aria-keyshortcuts="F"'));
});

test('手机布置入口保留可读名称、面板关联和独立的编辑开关',()=>{
 const trigger=studio.match(/<button [^>]*id="furniture-toggle"[^>]*>/)?.[0];
 assert.match(trigger,/aria-controls="furniture-panel"/);
 assert.match(trigger,/aria-expanded="false"/);
 assert.match(trigger,/aria-label="[^"]*布置[^"]*"/);
 const content=region(studio,'button','furniture-toggle');
 assert.match(content,/<svg [^>]*class="furniture-icon"[^>]*aria-hidden="true"/);
 assert.ok(content.includes('<span>布置</span>'));
 const drawer=region(studio,'aside','furniture-panel');
 assert.match(drawer,/id="edit-mode"[^>]+aria-checked="false"/);
 assert.ok(ids(drawer).includes('furniture-close'));
});

test('布置分类分别指向现有页面，进入面板从屋内家具开始',()=>{
 const panel=region(studio,'aside','furniture-panel');
 assert.match(studio,/id="furniture-panel"[^>]*data-tab="furniture"/);
 const tabs=[...panel.matchAll(/id="tab-([^"]+)" aria-controls="([^"]+)" aria-pressed="(true|false)"/g)];
 assert.deepEqual(tabs.map(t=>t.slice(1)),[
  ['furniture','placed-page','true'],['library','library-page','false'],
  ['windows','window-body','false'],['materials','material-body','false']
 ]);
 for(const [,name,id] of tabs)assert.ok(panel.includes('id="'+id+'"'),name);
 assert.ok(panel.includes('id="window-save"'));
 assert.ok(panel.includes('id="edit-hint" role="status"'));
});

test('房间和用途筛选各有独立的展开按钮，不替代搜索或编号选择',()=>{
 const panel=region(studio,'aside','furniture-panel');
 for(const [name,label] of [['room','房间'],['asset','用途']]){
  assert.ok(panel.includes('id="'+name+'-facets" class="facets" role="group"'));
  assert.ok(panel.includes('aria-controls="'+name+'-facets" aria-expanded="false" aria-label="展开全部'+label+'"'));
 }
 for(const id of ['placed-query','placed-list','asset-query','library-category','placement-action'])assert.ok(ids(panel).includes(id));
});

test('手机住户面板的选择按钮与两张住户卡片对应',()=>{
 const panel=region(studio,'dialog','residents');
 const tabs=region(panel,'div','resident-tabs');
 assert.deepEqual(ids(tabs),['person-primary','person-guest']);
 for(const [who,actions] of [['primary',['main-plan','main-locate','main-closet','main-traces','resident-room','main-outing']],['guest',['guest-agenda','guest-locate','guest-closet','guest-traces','guest-action','guest-outing']]]){
  const card=region(panel,'section',who+'-card');
  const button=tabs.split('id="person-'+who+'"')[1].split('>')[0];
  assert.ok(button.includes('aria-controls="'+who+'-card'));
  assert.ok(button.includes('aria-pressed="'+String(who==='primary')+'"'));
  for(const key of actions)assert.ok(ids(card).includes(key),key);
 }
});

test('同住者日程、访问方式与同屋互动的设置分别保留',()=>{
 const panel=region(studio,'dialog','residents');
 assert.ok(panel.includes('id="guest-agenda" aria-controls="guest-schedule"'));
 const stay=region(panel,'section','guest-stay');
 for(const id of ['guest-home','guest-visit','guest-hint','guest-duration','guest-invite'])assert.ok(ids(stay).includes(id),id);
 const social=region(panel,'section','duo-social');
 assert.ok(social.includes('aria-expanded="false" aria-controls="social-controls"'));
 for(const key of ['duo-chat','duo-delay','duo-state'])assert.ok(ids(social).includes(key));
});

test('生活日程导航指向今天、主住户状态和往日记录，默认选中今天',()=>{
 const life=region(studio,'dialog','life-dialog');
 const nav=life.match(/<nav class="life-nav"[^>]*>([\s\S]*?)<\/nav>/)[1];
 const pages=[['today','agenda'],['status','life-profile'],['past','life-history']];
 for(const [key,pane] of pages){
  const control=nav.match(new RegExp('<button[^>]*id="life-'+key+'"[^>]*>'))[0];
  assert.ok(control.includes('aria-controls="'+pane+'"')&&ids(life).includes(pane));
  assert.ok(control.includes('aria-pressed="'+(key==='today')+'"'));
 }
 assert.match(nav,/id="life-rhythm"[^>]*aria-controls="rhythm"[^>]*aria-haspopup="dialog"/);
});

test('主住户状态、事件编辑和历史记录各有独立区域，切页共用日程提示',()=>{
 const life=region(studio,'dialog','life-dialog');
 const panes=[['aside','life-profile',['home-routine','life-now','life-energy','life-mood','life-recent']],
  ['section','agenda',['agenda-add','agenda-list','agenda-form','agenda-abort','agenda-new']],
  ['section','life-history',['life-days']]];
 for(const [tag,key,expected] of panes){
  const actual=ids(region(life,tag,key));
  for(const id of expected)assert.ok(actual.includes(id),id);
  assert.ok(!actual.includes('agenda-note'));
 }
 assert.match(life,/id="agenda-note" role="status"/);
});

const permissions=readFileSync(new URL('../web/permissions.mjs',import.meta.url),'utf8').split('host.innerHTML=`')[1].split('`;')[0];

test('连接与权限弹窗保留独立的完成按钮、权限区域和同住者连接链接',()=>{
 const panel=region(studio,'dialog','permissions-dialog');
 assert.deepEqual(ids(panel),['permissions-title','permission-controls']);
 assert.match(panel,/<button data-close type="button">完成<\/button>/);
 assert.match(panel,/<a class="ui-more" href="\.\/preferences#whale-link">/);
 assert.match(preferences,/id="permission-controls"/);
 assert.match(permissions,/aria-haspopup="dialog">聊天授权/);
 for(const key of ['access-summary','touch-state','group-info']){
  assert.ok(permissions.includes('id="'+key+'" role="status"'),key);
 }
});

test('全屋和设置页的群聊选择均保留原生多选控件、测试和保存操作',()=>{
 const fields=region(permissions,'fieldset','group-fields');
 assert.match(permissions,/<fieldset id="group-fields" disabled>/);
 assert.match(fields,/<select multiple id="group-allow">/);
 assert.match(fields,/id="group-choices" role="group" aria-labelledby="group-choices-title"/);
 for(const id of ['group-count','group-choices-title','group-check','group-save','group-on'])assert.ok(ids(fields).includes(id));
 assert.match(fields,/id="group-cool"[^>]*min="1" max="1440"/);
 for(const [,refs] of permissions.matchAll(/aria-(?:describedby|labelledby)="([^"]+)"/g)){
  for(const id of refs.split(' '))assert.ok(ids(permissions).includes(id),id);
 }
});

test('群聊选群弹窗在确认前与保存分开，搜索和取消不提交表单',()=>{
 const picker=region(permissions,'dialog','group-picker');
 assert.match(permissions,/id="group-pick" type="button" aria-haspopup="dialog" aria-controls="group-picker"/);
 assert.match(picker,/<input type="search" id="group-search"/);
 assert.match(picker,/id="group-selected" aria-pressed="false"/);
 for(const action of ['group-selected','group-cancel','group-apply']){
  assert.ok(picker.includes('<button type="button"')&&ids(picker).includes(action));
 }
 assert.ok(!ids(picker).includes('group-save')&&!ids(picker).includes('group-check'));
 assert.doesNotMatch(picker,/<button(?![^>]+type="button")/);
});

test('手机选群的全部和已选分别显示数量，搜索框可单独清除',()=>{
 const picker=region(permissions,'dialog','group-picker');
 assert.match(picker,/id="group-all" aria-pressed="true"/);
 assert.match(picker,/id="group-selected" aria-pressed="false"/);
 for(const id of ['group-total','group-pick-count','group-empty','group-results','group-reset','group-limit']){
  assert.ok(ids(picker).includes(id),id);
 }
 assert.match(picker,/id="group-clear" aria-label="清除搜索" hidden/);
 assert.match(picker,/id="group-results" role="status"/);
 assert.match(picker,/id="group-limit" role="alert" hidden/);
 assert.match(picker,/id="group-pick-help">[^<]*保存群聊设置/);
});

test('全部群聊的选择、已选、新增和恢复以本次打开时的勾选为准',()=>{
 assert.equal(groupChoiceState(false,false),'选择');
 assert.equal(groupChoiceState(true,true),'已选');
 assert.equal(groupChoiceState(false,true),'新增');
 assert.equal(groupChoiceState(true,false),'恢复');
});

test('切换分类和按群号查询时，同名群的变更状态互不影响',()=>{
 const groups=[{id:'0012',name:'周末'},{id:'1012',name:'周末'}];
 const original=['0012'],checked=['1012'];
 const visible=(query,review)=>groups.filter(g=>matchesGroup(g,query,review,checked.includes(g.id)))
  .map(g=>groupChoiceState(original.includes(g.id),checked.includes(g.id)));
 assert.deepEqual(visible('周末',false),['恢复','新增']);
 assert.deepEqual(visible('001',false),['恢复']);
 assert.deepEqual(visible('',true),['新增']);
 assert.deepEqual(visible('',false),['恢复','新增']);
});

test('确认后重新打开全部群聊，以新的草稿为准，恢复不再显示新增',()=>{
 const before=true;
 assert.equal(groupChoiceState(before,false),'恢复');
 assert.equal(groupChoiceState(before,true),'已选');
 const chosen=groupSelection({disabled:false,selectedOptions:[{value:'b'}]},['a']);
 assert.equal(groupChoiceState(chosen.includes('a'),false),'选择');
 assert.equal(groupChoiceState(chosen.includes('b'),true),'已选');
});

test('已选名单单独核对，撤销和确认均保留在选群弹窗中',()=>{
 const picker=region(permissions,'dialog','group-picker');
 assert.match(picker,/<ul id="group-review" aria-label="已选群聊" hidden>/);
 assert.match(picker,/<div id="group-removal" hidden>/);
 assert.match(picker,/role="status" id="group-removed"/);
 assert.match(picker,/<button type="button" id="group-undo" aria-label="撤销上一次移除"/);
 for(const key of ['group-removed-name','group-removed-id','group-cancel','group-apply']){
  assert.ok(ids(picker).includes(key),key);
 }
 assert.ok(!ids(picker).includes('group-save'));
});

test('移除记录按操作次序保存，撤销后保留更早的移除项',()=>{
 const sequence=Object.freeze(['8003','8001']);
 const history=reviewRemovals(sequence,'8002',false);
 assert.equal(history.pop(),'8002');
 assert.deepEqual(history,sequence);
 assert.equal(history.pop(),'8001');
 assert.deepEqual(history,['8003']);
});

test('在全部群聊里重新勾选只会取消对应群的撤销记录',()=>{
 const history=Object.freeze(['7001','7002','7003']);
 const checked=reviewRemovals(history,'7002',true);
 assert.deepEqual(checked,['7001','7003']);
 assert.deepEqual(reviewRemovals(checked,'7001',true),['7003']);
 assert.deepEqual(reviewRemovals(checked,'7005',true),checked);
});

test('同名群和带前导零的群按完整群号分别移除与恢复',()=>{
 const left=groupIdentity({name:'读书会',id:'0011'});
 const right=groupIdentity({name:'读书会',id:'1011'});
 const both=reviewRemovals(reviewRemovals([],left.id,false),right.id,false);
 assert.deepEqual(reviewRemovals(both,left.id,true),[right.id]);
 assert.deepEqual(reviewRemovals(both,right.id,true),[left.id]);
});

test('同一群重复移除只保留最新一次，不会产生过期撤销',()=>{
 const ids=reviewRemovals(['1001','1002'],'1001',false);
 assert.deepEqual(ids,['1002','1001']);
 const once=reviewRemovals(ids,'1001',true);
 assert.deepEqual(reviewRemovals(once,'1002',true),[]);
});

test('同名群按群号区分，保留前导零与原始名称',()=>{
 const a=groupIdentity(Object.freeze({name:' 周末读书会 ',id:'0012'}));
 const b=groupIdentity(Object.freeze({name:'周末读书会',id:'2012'}));
 assert.deepEqual(a,{id:'0012',name:'周末读书会',initial:'周'});
 assert.equal(a.name,b.name);
 assert.ok(matchesGroup(a,'001',false,false));
 assert.ok(!matchesGroup(b,'001',false,false));
});

test('群聊首字支持中文、英文和复合表情，缺少名称时仍可按群号搜索',()=>{
 for(const [name,initial] of [['garden','G'],['花园','花'],['🌊海边','🌊'],['👩‍🚀太空','👩‍🚀']]){
  assert.equal(groupIdentity({id:'1001',name}).initial,initial);
 }
 for(const name of [undefined,'','   ']){
  const group=groupIdentity({id:'1002',name});
  assert.equal(group.name,'未命名群');
  assert.ok(matchesGroup(group,'002',true,true));
 }
});

test('中文输入法选词时回车和退出均交给输入法',()=>{
 for(const key of ['Enter','Escape']){
  assert.equal(groupSearchKey({key,isComposing:true}),'');
  assert.equal(groupSearchKey({key,keyCode:229}),'');
 }
 assert.equal(groupSearchKey({key:'Enter'}),'finish');
 assert.equal(groupSearchKey({key:'Escape'}),'cancel');
 assert.equal(groupSearchKey({key:'Tab'}),'');
});

test('群名按普通文字匹配，筛选不改变编号或名称',()=>{
 const group=groupIdentity({id:'7001',name:'<读书> A+B [周末]'});
 assert.equal(group.name,'<读书> A+B [周末]');
 for(const term of ['<读书>','a+b','[周末]','7001'])assert.ok(matchesGroup(group,term,false,false),term);
 assert.ok(!matchesGroup(group,'.*',false,false));
 assert.ok(!matchesGroup(group,'a+b',true,false));
});

test('群名和群号可匹配，忽略大小写和两端空格',()=>{
 const group=Object.freeze({id:'100008',name:'周末 English Club'});
 for(const query of ['','   ','周末',' english ','CluB','0008']){
  assert.equal(matchesGroup(group,query,false,false),true,query);
 }
 assert.equal(matchesGroup(group,'读书',false,true),false);
 assert.equal(matchesGroup(group,'100009',false,true),false);
});

test('只看已选时保留筛选外的勾选，不会重排第一个测试对象',()=>{
 const groups=[{id:'1001',name:'周末'},{id:'1002',name:'花园'},{id:'1003',name:'读书'}];
 const selectedOptions=[{value:'1001'},{value:'1003'}];
 const visible=query=>groups.filter(g=>matchesGroup(g,query,true,selectedOptions.some(o=>o.value===g.id)));
 assert.deepEqual(visible('花园'),[]);
 assert.deepEqual(visible('读书'),[groups[2]]);
 assert.deepEqual(visible(''),[groups[0],groups[2]]);
 assert.deepEqual(groupSelection({disabled:false,selectedOptions},[]),['1001','1003']);
});

test('单群冷却必填，提供独立加减按钮，不触发保存',()=>{
 assert.match(permissions,/id="group-cool" type="number"[^>]+min="1" max="1440" required/);
 for(const key of ['group-less','group-more'])assert.match(permissions,new RegExp('<button type="button"[^>]+id="'+key+'" aria-label="[^"]+"'));
 assert.match(permissions,/<label for="group-cool">/);
});

test('单群冷却对话框与原生草稿分离，确认前不能测试或保存',()=>{
 const dialog=region(permissions,'dialog','cool-picker');
 assert.match(permissions,/id="cool-pick" aria-haspopup="dialog" aria-controls="cool-picker"/);
 assert.match(dialog,/id="cool-input" type="text" inputmode="numeric" enterkeyhint="done"/);
 assert.match(dialog,/id="cool-error" role="alert" hidden/);
 assert.match(region(dialog,'span','cool-help'),/保存群聊设置/);
 assert.doesNotMatch(dialog,/<button(?![^>]+type="button")/);
 for(const id of ['cool-cancel','cool-apply','group-less','group-more'])assert.ok(ids(dialog).includes(id));
 for(const id of ['group-cool','group-on','group-mode','group-check','group-save'])assert.ok(!ids(dialog).includes(id));
});

test('冷却快捷选项按分钟传值，小时文案与分钟数对应',()=>{
 const grid=region(permissions,'div','cool-presets');
 const choices=[...grid.matchAll(/data-minutes="(\d+)" aria-pressed="false">([^<]+)<\/button>/g)];
 assert.deepEqual(choices.map(m=>cooldownMinutes(m[1])),[5,10,15,30,60,120]);
 for(const [,value,label] of choices){
  const [amount,unit]=label.split(' ');
  assert.ok(['分钟','小时'].includes(unit));
  assert.equal(Number(value),Number(amount)*(unit==='小时'?60:1));
 }
});

test('冷却时间接收整个有效区间内的分钟，不舍入到预设值',()=>{
 for(let n=1;n<=1440;n++)assert.equal(cooldownMinutes(String(n)),n);
 for(const v of ['',' ','0','00','1441','99999999999999999999'])assert.equal(cooldownMinutes(v),null);
});

test('冷却时间支持全角数字、前导零与首尾空格',()=>{
 assert.equal(cooldownMinutes('０４７'),47);
 assert.equal(cooldownMinutes(' １４４０ '),1440);
 assert.equal(cooldownMinutes(' 0０1 '),1);
 assert.equal(cooldownMinutes('１４４１'),null);
});

test('冷却时间拒绝小数、符号、指数、夹杂单位及部分有效的粘贴文本',()=>{
 for(const v of ['1.5','1.0','-1','+2','3e2','０x１０','2 5','12分钟','4:05','10,5','60\n5']){
  assert.equal(cooldownMinutes(v),null,v);
 }
});

test('只读测试关联测试对象，初次读取失败能够独立重试',()=>{
 assert.match(permissions,/id="group-check" aria-describedby="group-target"/);
 assert.match(permissions,/id="group-info" role="status"/);
 assert.match(permissions,/<button type="button" id="group-retry" hidden/);
 assert.ok(!ids(region(permissions,'fieldset','group-fields')).includes('group-retry'));
});

test('手机保存核对独立于编辑字段，按钮不触发表单提交',()=>{
 const dialog=region(permissions,'dialog','save-picker');
 assert.match(dialog,/id="save-feedback" role="status" aria-live="polite"/);
 assert.doesNotMatch(dialog,/<button(?![^>]+type="button")|<select|<input(?! type="search" id="save-search")/);
 for(const id of ['save-cancel','save-confirm','save-enabled','save-mode','save-cooldown','save-groups','save-warning','save-removed']){
  assert.ok(ids(dialog).includes(id));
 }
 assert.match(dialog,/aria-expanded="false" aria-controls="save-removed"/);
});

test('保存核对按群号区分同名群，保留前导零及草稿顺序',()=>{
 const groups=['0011','1011','2011'].map(id=>({id,name:'读书会'}));
 const allow=Object.freeze(['1011','0011']);
 const result=saveReview({allow,enabled:true,mode:'read'},groups,['0011','2011'],true);
 assert.equal(result.problem,'');
 assert.deepEqual(result.members.map(g=>[g.id,g.name,g.added]),[['1011','读书会',true],['0011','读书会',false]]);
 assert.deepEqual(result.removed.map(g=>g.id),['2011']);
 assert.deepEqual(result.warnings,[]);
});

test('缺失的原已选群单独列出，避免误认为继续保留',()=>{
 const current={id:'1001',name:'<周末 & 户外>'};
 const result=saveReview({allow:['1001']},[current],['1001','0022'],true);
 assert.equal(result.members[0].name,current.name);
 assert.deepEqual(result.removed,[{id:'0022',name:'仅有群号',initial:'#'}]);
 assert.match(result.warnings.join(''),/1 个.*将移除/);
});

test('离线关闭联动可以保留旧名单，开启需要先连接并选群',()=>{
 const allow=['0011','2011'];
 const offline=saveReview({allow,enabled:false},[],allow,false);
 assert.deepEqual(offline.removed,[]);
 assert.equal(offline.problem,'');
 assert.match(offline.warnings.join(''),/保留.*2 个群/);
 assert.match(saveReview({allow,enabled:true},[],allow,false).problem,/连接 QQ/);
 const groups=[{id:'0011',name:'读书会'}];
 assert.match(saveReview({allow:[],enabled:true},groups,[],true).problem,/至少一个群/);
 assert.match(saveReview({allow,enabled:true},groups,allow,true).problem,/不可用/);
});

test('开启自主回复显示消息用途，保存前限制至多一百个群',()=>{
 const groups=Array.from({length:101},(_,n)=>({id:String(1000+n),name:'群'+n}));
 const allow=groups.map(g=>g.id);
 const cmd={enabled:true,mode:'reply',allow:allow.slice(0,100)};
 assert.match(saveReview({...cmd,allow},groups,[],true).problem,/100 个群/);
 const result=saveReview(cmd,groups,[],true);
 assert.equal(result.problem,'');
 assert.match(result.warnings.join(''),/6 条群消息.*模型.*真实群聊/);
 for(const change of [{enabled:false},{mode:'read'}]){
  assert.deepEqual(saveReview({...cmd,...change},groups,[],true).warnings,[]);
 }
});

test('手机保存区分校验失败与结果未知，未确认时不回显底层错误',()=>{
 const rejected=saveError(400);
 assert.equal(rejected.state,'error');
 assert.match(rejected.title,/未能保存/);
 assert.match(rejected.detail,/返回修改/);
 for(const status of [undefined,500,'服务内部错误']){
  const result=saveError(status);
  assert.ok(result.uncertain);
  assert.match(result.title,/待确认/);
  assert.match(result.detail,/草稿.*重试/);
  assert.doesNotMatch(JSON.stringify(result),/服务内部错误|已保存/);
 }
});

test('确认保存后共享状态播报与展开按钮，名单仍由原核对区承载',()=>{
 const dialog=region(permissions,'dialog','save-picker');
 assert.match(dialog,/id="save-details" aria-controls="save-layout" aria-expanded="false" hidden/);
 for(const id of ['save-symbol','save-result-title','save-result-text','save-summary','save-layout']){
  assert.equal(ids(dialog).filter(v=>v===id).length,1);
 }
 for(const state of ['saving','saved','conflict','error'])assert.ok(dialog.includes('data-icon="'+state+'"'));
});

function saveCase(patch={}){
 const cmd={revision:7,enabled:true,mode:'read',cooldown:30,allow:['00123','10001'],...patch};
 const {revision,...prefs}=cmd;
 const result={online:true,ready:cmd.enabled,groups:cmd.allow.map(id=>({id,name:'同名群'})),prefs:{...prefs,after:revision+1}};
 return {cmd,result};
}

test('完成后可从原操作区查看已保存的设置，查看按钮不提交表单',()=>{
 const fields=region(permissions,'fieldset','group-fields');
 const tag=fields.match(/<button[^>]+id="group-saved"[^>]*>/)?.[0];
 assert.match(tag,/type="button"/);
 assert.match(tag,/aria-haspopup="dialog" aria-controls="save-picker"/);
 assert.match(region(fields,'button','group-saved'),/已保存的设置/);
 assert.match(permissions,/id="group-finished" role="status"/);
 assert.ok(ids(fields).includes('group-save')&&ids(fields).includes('group-check'));
});

test('完成只展示经过确认的保存结果，不保留群名、群号或消息',()=>{
 for(const mode of ['read','reply']){
  const {cmd,result}=saveCase({mode});
  const next=groupCompletion(saveOutcome(result,cmd).state,{...result,last:'消息样本'});
  assert.deepEqual(next,{state:'saved',label:'已保存',note:''});
 }
 for(const state of ['review','invalid','saving','error','unknown'])assert.equal(groupCompletion(state),null);
 assert.equal(groupCompletion('saved',null),null);
});

test('完成时区分联动关闭和保存后群暂不可用',()=>{
 for(const enabled of [false,true]){
  const {cmd,result}=saveCase({enabled,mode:'reply'});
  for(const status of [{online:false},{ready:false}]){
   const snapshot={...result,...status};
   const notice=groupCompletion(saveOutcome(snapshot,cmd).state,snapshot);
   assert.equal(notice.label,'已保存');
   if(enabled)assert.match(notice.note,/暂时没有可用的群/);
   else assert.equal(notice.note,'');
   assert.doesNotMatch(notice.note,/可以.*回复/);
  }
 }
});

test('冲突后完成仅报告未覆盖，异常回执不可进入已保存状态',()=>{
 const {cmd,result}=saveCase();
 const conflict={...result,conflict:true};
 const summary=groupCompletion(saveOutcome(conflict,cmd).state,conflict);
 assert.equal(summary.label,'未覆盖');
 assert.match(summary.note,/已载入最新设置/);
 assert.doesNotMatch(summary.note,/已保存/);
 for(const snapshot of [null,{...result,prefs:{...result.prefs,after:cmd.revision}}]){
  assert.equal(groupCompletion(saveOutcome(snapshot,cmd).state,snapshot),null);
 }
});

test('确认保存仅按回执说明读取或回复权限，不展示群消息与内部状态',()=>{
 for(const mode of ['read','reply']){
  const {result,cmd}=saveCase({mode});
  const receipt=saveOutcome({...result,last:'消息样本',reason:'内部状态'},cmd);
  assert.equal(receipt.state,'saved');
  assert.match(receipt.detail,mode==='read'?/只读不发/:/自主回复/);
  assert.doesNotMatch(JSON.stringify(receipt),/消息样本|内部状态|同名群|00123|已发送/);
 }
});

test('关闭联动优先于旧发言权限，即使离线保留名单也可确认保存',()=>{
 for(const allow of [[],['00123']]){
  const {result,cmd}=saveCase({enabled:false,mode:'reply',allow});
  const receipt=saveOutcome({...result,online:false,groups:[]},cmd);
  assert.equal(receipt.state,'saved');
  assert.match(receipt.detail,/联动已关闭/);
  assert.doesNotMatch(receipt.detail,/自主回复/);
 }
});

test('已保存与群可用性分别判断，不把暂不可用说成已经能回复',()=>{
 const {result,cmd}=saveCase({mode:'reply'});
 const receipt=saveOutcome({...result,ready:false},cmd);
 assert.equal(receipt.state,'saved');
 assert.match(receipt.detail,/没有可用的群/);
 assert.doesNotMatch(receipt.detail,/自主回复/);
});

test('超时后重试收到冲突，仅报告未覆盖和最新设置，不推断更新来源',()=>{
 const {result,cmd}=saveCase();
 for(const cooldown of [cmd.cooldown,60]){
  const receipt=saveOutcome({...result,conflict:true,prefs:{...result.prefs,cooldown}},cmd);
  assert.equal(receipt.state,'conflict');
  assert.match(receipt.detail,/未覆盖.*最新设置/);
  assert.doesNotMatch(receipt.title+receipt.detail,/其他窗口|保存失败|已保存/);
 }
});

test('不完整或含无效字段的回执保留草稿，不能误报已保存',()=>{
 const {result,cmd}=saveCase();
 for(const bad of [null,{}, {prefs:{allow:[]},groups:[]},{...result,groups:[null]},
  {...result,online:'false'},{...result,ready:undefined},{...result,conflict:1},
  ...[{after:null},{after:8.5},{enabled:1},{mode:'write'},{cooldown:0},{allow:[null]}]
   .map(patch=>({...result,prefs:{...result.prefs,...patch}}))]){
  assert.deepEqual(saveOutcome(bad,cmd),saveError());
 }
});

test('回执需匹配确认时的版本、名单、开关、权限与冷却时间',()=>{
 const {result,cmd}=saveCase();
 for(const patch of [{after:cmd.revision},{after:cmd.revision-1},{allow:['10001']},
  {enabled:false},{mode:'reply'},{cooldown:31}]){
  assert.deepEqual(saveOutcome({...result,prefs:{...result.prefs,...patch}},cmd),saveError());
 }
 assert.equal(saveOutcome(result,cmd).state,'saved');
});

test('已保存详情只提供本地搜索与收起，不生成第二份编辑字段',()=>{
 const dialog=region(permissions,'dialog','save-picker');
 const input=dialog.match(/<input\b[^>]*>/g);
 assert.equal(input.length,1);
 assert.match(input[0],/type="search" id="save-search"/);
 assert.match(input[0],/aria-controls="save-groups"/);
 assert.match(input[0],/ disabled>/);
 assert.doesNotMatch(input[0],/\sname=/);
 assert.match(dialog,/id="save-clear" aria-label="清除搜索" hidden/);
 assert.match(dialog,/id="save-count" role="status"/);
 assert.match(region(dialog,'button','save-details'),/收起/);
});

test('清除与恢复搜索在同一输入栏，操作不提交表单或撤销移除',()=>{
 for(const id of ['save','group']){
  const dialog=region(permissions,'dialog',id+'-picker');
  const tag=dialog.match(new RegExp('<button[^>]+id="'+id+'-restore"[^>]*>'))?.[0];
  assert.match(tag,/type="button"/);
  assert.match(tag,/aria-label="恢复搜索"/);
  assert.match(tag,/ hidden>/);
  assert.match(tag,id==='save'?/aria-controls="save-groups"/:/aria-controls="group-choices group-review"/);
  assert.ok(dialog.indexOf(id+'-restore')>dialog.indexOf(id+'-clear'));
 }
 assert.match(permissions,/id="group-undo" aria-label="撤销上一次移除"/);
});

test('清除搜索回到浏览位置，恢复后保留关键词和结果滚动位置',()=>{
 const q=groupSearchSession();
 q.input('邻',420);
 q.input('邻里花园',12);
 assert.equal(q.top,0);
 q.clear(96);
 assert.deepEqual([q.value,q.top,q.canRestore],['',420,true]);
 q.restore(580);
 assert.deepEqual([q.value,q.top,q.canRestore],['邻里花园',96,false]);
 q.clear(30);
 assert.equal(q.top,580);
});

test('恢复搜索只重放一次，完整保留全角数字、前导零和特殊符号',()=>{
 const q=groupSearchSession();
 for(const value of [' ００123 ','<读书> A+B','🌿 周末']){
  q.input(value,80);
  q.clear(25);
  q.restore(110);
  q.remember(32);
  q.restore(99);
  assert.deepEqual([q.value,q.canRestore,q.top],[value,false,32]);
 }
});

test('全部、已选、已保存独立保留清除记录，不串用滚动位置',()=>{
 const sessions=Array.from({length:3},()=>groupSearchSession());
 sessions.forEach((q,i)=>{q.input('群'+i,100+i);q.clear(30+i)});
 sessions[1].restore(20);
 sessions[0].input('新查询',8);
 assert.deepEqual(sessions.map(q=>[q.value,q.top,q.canRestore]),[
  ['新查询',0,false],['群1',31,false],['',102,true]
 ]);
 sessions[2].restore(0);
 assert.equal(sessions[2].value,'群2');
});

test('手动删除、空白查询、重新输入都不会找回旧搜索',()=>{
 const q=groupSearchSession();
 q.input('旧词',66);
 q.input('',0);
 assert.deepEqual([q.value,q.top,q.canRestore],['',66,false]);
 q.input(' 　',71);q.clear(71);
 assert.equal(q.canRestore,false);
 q.input('读书',0);q.clear(0);
 q.input('新词',78);q.restore(100);
 assert.deepEqual([q.value,q.top,q.canRestore],['新词',0,false]);
});

test('关闭窗口丢弃原词和位置，下一次打开从头浏览',()=>{
 const q=groupSearchSession();
 q.input('群名',250);q.clear(62);q.reset();q.restore(180);
 assert.deepEqual([q.value,q.top,q.canRestore],['',0,false]);
 q.input('另一个群',10);q.reset();
 assert.deepEqual([q.value,q.top,q.canRestore],['',0,false]);
});

test('恢复提示只在成功恢复后出现，浏览列表和重复点击不改变状态',()=>{
 const q=groupSearchSession();
 q.restore(40);
 assert.equal(q.restored,false);
 q.input('周末',45);
 assert.equal(q.restored,false);
 q.clear(28);
 assert.deepEqual([q.restored,q.canRestore],[false,true]);
 q.restore(120);
 q.remember(76);
 q.restore(135);
 assert.deepEqual([q.restored,q.canRestore,q.value,q.top],[true,false,'周末',76]);
 q.clear(97);
 assert.deepEqual([q.restored,q.canRestore,q.top],[false,true,120]);
 q.restore(180);
 assert.deepEqual([q.restored,q.canRestore,q.top],[true,false,97]);
});

test('恢复提示随当前列表保留，切换列表、重新输入和退出各自独立',()=>{
 const a=groupSearchSession(),b=groupSearchSession();
 a.input('读书',30);a.clear(22);a.restore(50);
 b.input('读书',100);b.clear(18);
 assert.deepEqual([a.restored,b.restored,b.canRestore],[true,false,true]);
 b.restore(88);a.input('读书会',22);
 assert.deepEqual([a.restored,b.restored,a.top,b.top],[false,true,0,18]);
 b.reset();
 assert.deepEqual([b.restored,b.canRestore,b.value,b.top],[false,false,'',0]);
});

test('恢复未匹配的关键词仍显示零项，改词后使用当前结果和计数',()=>{
 const groups=Array.from({length:6},(_,i)=>({id:String(i+10),name:'同学'+i}));
 const q=groupSearchSession();
 q.input(' ００５ ',24);q.clear(0);q.restore(45);
 const empty=savedGroups(groups,q.value);
 assert.equal(q.restored,true);
 assert.equal(empty.count,'0 / 6 个群');
 assert.ok(empty.empty);
 q.input('１',0);
 assert.equal(q.restored,false);
 assert.equal(savedGroups(groups,q.value).count,'6 / 6 个群');
 q.input('',0);
 assert.deepEqual([q.restored,q.canRestore,q.top],[false,false,45]);
});

test('恢复浏览的结果状态可聚焦，可向辅助技术报告当前匹配数',()=>{
 const picker=region(permissions,'dialog','group-picker'),save=region(permissions,'dialog','save-picker');
 assert.match(picker,/id="group-results" role="status" aria-atomic="true" tabindex="-1"/);
 assert.match(save,/id="save-roster-title" aria-live="polite"/);
 assert.match(save,/id="save-count" role="status" aria-atomic="true"/);
});

test('恢复搜索重新筛选当前名单，不会恢复已移除的群',()=>{
 const q=groupSearchSession();
 const groups=[{id:'00001',name:'读书会'},{id:'00002',name:'读书会'}];
 const picked=new Set(groups.map(group=>group.id));
 q.input('读书',0);q.clear(0);
 picked.delete('00001');
 q.restore(0);
 const visible=groups.filter(group=>matchesGroup(group,q.value,true,picked.has(group.id)));
 assert.deepEqual(visible.map(row=>row.id),['00002']);
 assert.deepEqual([...picked],['00002']);
});

test('搜索已保存群可独立返回详情或清空条件，按钮不提交表单',()=>{
 const dialog=region(permissions,'dialog','save-picker');
 assert.match(dialog,/<button type="button" id="save-search-back" aria-label="返回已保存的设置" hidden>/);
 assert.match(dialog,/<button type="button" id="save-reset" hidden>查看全部群聊/);
 assert.match(dialog,/id="save-clear" aria-label="清除搜索"/);
 assert.doesNotMatch(dialog,/<form|type="submit"/);
});

test('允许的群将匹配数移到输入框外，搜索关联全部和已选两个名单',()=>{
 const picker=region(permissions,'dialog','group-picker');
 const position=picker.indexOf('id="group-results" role="status"');
 assert.ok(position>picker.indexOf('class="picker-head"')&&position<picker.indexOf('class="picker-query"'));
 assert.match(picker,/id="group-search" aria-controls="group-choices group-review"/);
});

test('群号搜索兼容全角数字、前导零和中英文混合输入',()=>{
 const group=Object.freeze({name:'春日 Book３组',id:'00123450'});
 for(const query of ['００１２',' 12３４5 ','Book3组',' bOOK３组 ','春日 book3']){
  assert.ok(matchesGroup(group,query,false,false),query);
  assert.ok(matchesGroup(group,query,true,true),query);
  assert.ok(!matchesGroup(group,query,true,false),query);
 }
 assert.ok(!matchesGroup(group,'00123451'));
 assert.equal(group.id,'00123450');
 assert.equal(group.name,'春日 Book３组');
});

test('按全角群号从一百个已保存群中查找最后一项，不丢失其他项',()=>{
 const members=Object.freeze(Array.from({length:100},(_,i)=>Object.freeze({id:String(31000000+i),name:'同名群'})));
 const result=savedGroups(members,' ３１００００９９ ');
 assert.equal(result.count,'1 / 100 个群');
 assert.equal(result.visible.indexOf(true),99);
 assert.equal(result.empty,'');
 assert.equal(savedGroups(members,'同名群').count,'100 / 100 个群');
 assert.ok(savedGroups(members,'').visible.every(Boolean));
});

test('已保存群的搜索按字面匹配特殊符号，不解释标签或表达式',()=>{
 const members=Array.from({length:6},(_,i)=>({id:String(31000000+i),name:i?'普通群':'<读书> A+B [周末]'}));
 for(const query of ['<读书>','A+b','[周末]']){
  assert.deepEqual(savedGroups(members,query).visible,[true,false,false,false,false,false]);
 }
 for(const query of ['.*','^普通','a.b'])assert.equal(savedGroups(members,query).count,'0 / 6 个群');
 assert.equal(savedGroups(members,'　 ').count,'6 个群');
});

test('搜索只使用本次保存回执，未授权的同名群不会出现在结果里',()=>{
 const groups=Array.from({length:7},(_,i)=>({id:String(20000000+i),name:'同名群'}));
 const allow=groups.slice(0,6).map(g=>g.id);
 const {members}=saveReview({enabled:true,allow,mode:'read'},groups,allow,true);
 assert.equal(savedGroups(members,'同名群').count,'6 / 6 个群');
 assert.equal(savedGroups(members,'２００００００６').count,'0 / 6 个群');
 assert.deepEqual(members.map(g=>g.id),allow);
});

test('少于六个已保存群直接显示，长名单提供搜索',()=>{
 for(const size of [0,1,5,6,100]){
  const members=Array.from({length:size},(_,i)=>({id:String(10000+i),name:'群'+i}));
  const view=savedGroups(members);
  assert.equal(view.searchable,size>5);
  assert.equal(view.count,size+' 个群');
  assert.equal(view.visible.filter(Boolean).length,size);
  if(size<=5)assert.deepEqual(savedGroups(members,'之前的搜索'),view);
 }
});

test('按名称和完整群号区分同名群，筛选后保留原始顺序及前导零',()=>{
 const members=Object.freeze(['00201','00202','10201','12345','34567','89012'].map((id,i)=>
  Object.freeze({id,name:i<2?'A+B 周末':'其他群'})));
 const partial=savedGroups(members,'  a+b  ');
 assert.deepEqual(partial.visible,[true,true,false,false,false,false]);
 assert.equal(partial.count,'2 / 6 个群');
 assert.deepEqual(savedGroups(members,'00201').visible,[true,false,false,false,false,false]);
 assert.deepEqual(savedGroups(members,'  '),savedGroups(members));
});

test('没有选择和搜索无结果分别提示，清空后恢复完整名单',()=>{
 const members=Array.from({length:100},(_,i)=>({name:'同学群',id:String(50000+i)}));
 assert.match(savedGroups([]).empty,/未选择/);
 const none=savedGroups(members,'.*');
 assert.match(none.empty,/没有匹配/);
 assert.equal(none.count,'0 / 100 个群');
 const all=savedGroups(members,'');
 assert.equal(all.count,'100 个群');
 assert.equal(all.empty,'');
 assert.ok(all.visible.every(Boolean));
});

test('离线保留名单仍可搜索群号，关闭联动时说明自主回复已暂停',()=>{
 const allow=Array.from({length:6},(_,i)=>String(10000+i));
 const prefs={allow,mode:'reply',enabled:false};
 const {members,warnings}=saveReview(prefs,[],allow,false);
 const result=savedGroups(members,'10005');
 assert.deepEqual(result.visible,[false,false,false,false,false,true]);
 const note=savedNotice({prefs,online:false,ready:false},warnings);
 assert.match(note,/不会自主回复/);
 assert.match(note,/保留.*6 个群/);
});

test('已保存详情依据实际可用性展示状态，不把未连接显示为正在回复',()=>{
 const {result}=saveCase({mode:'reply'});
 const {warnings}=saveReview(result.prefs,result.groups,result.prefs.allow,true);
 assert.match(savedNotice(result,warnings),/最近 6 条群消息.*真实群聊/);
 assert.equal(savedNotice(saveCase().result,[]),'');
 for(const flags of [{ready:false},{online:false}]){
  const hint=savedNotice({...result,...flags},warnings);
  assert.match(hint,/没有可用的群/);
  assert.doesNotMatch(hint,/回复会发到/);
 }
});

test('手机只读测试显式开始，测试群选择与保存操作互相独立',()=>{
 const dialog=region(permissions,'dialog','probe-picker');
 assert.match(dialog,/id="probe-target" aria-label="测试群聊"/);
 assert.match(dialog,/id="probe-result" role="status" aria-live="polite"/);
 assert.match(dialog,/不发送消息/);
 assert.match(dialog,/消息内容/);
 assert.doesNotMatch(dialog,/<button(?![^>]+type="button")/);
 for(const id of ['probe-start','probe-close','probe-name','probe-id'])assert.ok(ids(dialog).includes(id));
 for(const id of ['group-save','group-allow','group-on','group-mode','group-cool'])assert.ok(!ids(dialog).includes(id));
});

test('测试仅列出当前可用的已选群，首群按服务顺序决定',()=>{
 const available=Object.freeze([{id:'02',name:'读书会'},{id:'11',name:'绘画'},{id:'03',name:'读书会'}]);
 const selected=Object.freeze(['03','07','02']);
 const choices=probeTargets(available,selected);
 assert.deepEqual(choices.map(g=>g.id),['02','03']);
 assert.deepEqual(choices.map(g=>g.name),['读书会','读书会']);
 assert.deepEqual(probeTargets(available,[]),[]);
 assert.deepEqual(probeTargets([],selected),[]);
 assert.deepEqual(probeTargets(available,['2']),[]);
});

test('QQ 历史读取为零仍是成功，不降级为缓存或失败',()=>{
 for(const count of [0,6,100]){
  const result=probeResult({remote:true,count});
  assert.equal(result.state,'remote');
  assert.match(result.title,/历史读取成功/);
  assert.ok(result.detail.includes(count+' 条'));
 }
});

test('实时缓存和 QQ 历史来源明确区分，只展示文本条数',()=>{
 for(const count of [0,1,23]){
  const result=probeResult({remote:false,count});
  assert.equal(result.state,'cache');
  assert.match(result.title,/缓存/);
  assert.ok(result.detail.includes(count+' 条'));
  assert.doesNotMatch(result.title,/历史读取成功/);
 }
});

test('只读测试不回显多余的消息、群号或原始错误',()=>{
 const extra={rows:[{text:'消息样本'}],group:'敏感群号',error:'服务内部错误'};
 for(const remote of [true,false]){
  const summary=probeResult({...extra,remote,count:3});
  assert.deepEqual(summary,probeResult({remote,count:3}));
 }
 assert.doesNotMatch(JSON.stringify(probeResult(extra)),/消息样本|敏感群号|服务内部错误/);
});

test('无效的只读结果不会误报读取成功或零条消息',()=>{
 for(const value of [null,undefined,{}, {remote:'true',count:3},{remote:false},{count:1},
  ...[-1,NaN,1.5,'6',Infinity,Number.MAX_SAFE_INTEGER+1].map(count=>({remote:true,count}))]){
  assert.equal(probeResult(value).state,'error');
 }
});

test('发言权限与原生选项一一对应，自主回复关联真实群聊警示',()=>{
 const modes=region(permissions,'div','group-modes'),select=region(permissions,'select','group-mode');
 const buttons=[...modes.matchAll(/<button type="button" data-mode="([^"]+)"[^>]*>[\s\S]*?<strong [^>]*>([^<]+)<\/strong>[\s\S]*?<\/button>/g)];
 const options=[...select.matchAll(/<option value="([^"]+)">([^<]+)<\/option>/g)];
 assert.deepEqual(buttons.map(b=>b.slice(1)),options.map(o=>o.slice(1)));
 assert.deepEqual(buttons.map(b=>b[1]),['read','reply']);
 for(const [,key,name] of buttons){
  assert.match(modes,new RegExp('aria-labelledby="speech-'+key+'-name" aria-describedby="speech-'+key+'-help"'));
  assert.equal(region(modes,'strong','speech-'+key+'-name'),name);
 }
 assert.match(region(modes,'span','speech-read-help'),/不在群里发言/);
 for(const warning of [region(modes,'span','speech-reply-help'),region(permissions,'p','group-warning')]){
  assert.match(warning,/最近 6 条群消息.*对话模型.*真实群聊/);
 }
});

test('手机发言权限只提供预选和确认，不包含联动开关、测试或保存按钮',()=>{
 const picker=region(permissions,'dialog','speech-picker');
 assert.match(permissions,/id="speech-pick" aria-haspopup="dialog" aria-controls="speech-picker"/);
 assert.match(permissions,/id="speech-picker" aria-labelledby="group-mode-title"/);
 assert.doesNotMatch(picker,/<button(?![^>]+type="button")/);
 assert.match(region(picker,'span','speech-help'),/保存群聊设置/);
 for(const id of ['speech-cancel','speech-apply','speech-context','speech-scope'])assert.ok(ids(picker).includes(id));
 for(const id of ['group-save','group-check','group-mode','group-on','group-allow'])assert.ok(!ids(picker).includes(id));
});

test('没有群列表时不把占位选项计作已选群，区分离线和空名单',()=>{
 for(const enabled of [true,false]){
  const offline=speechContext(enabled,false,false,1);
  assert.equal(offline.scope,'未连接');
  assert.match(offline.hint,/连接 QQ/);
  assert.equal(speechContext(enabled,true,false,1).scope,'暂无群聊');
 }
});

test('可以选择群却暂时没有勾选时，引导到允许的群',()=>{
 const {scope,hint}=speechContext(true,true,true,0);
 assert.equal(scope,'尚未选群');
 assert.match(hint,/允许的群/);
});

test('发言权限显示编辑中的群数和开关状态，选择权限本身不会开启联动',()=>{
 for(const count of [1,2,100]){
  const off=speechContext(false,true,true,count),on=speechContext(true,true,true,count);
  assert.equal(off.scope,'已选 '+count+' 个群');
  assert.equal(on.scope,off.scope);
  assert.match(off.hint,/不会开启联动/);
  assert.match(on.hint,/所选群聊/);
 }
});

test('没有可选群时保留旧名单，有列表时允许多选或明确取消所有选择',()=>{
 const saved=Object.freeze(['10001','10002']);
 assert.deepEqual(groupSelection({disabled:true,selectedOptions:[{value:''}]},saved),saved);
 assert.deepEqual(groupSelection({disabled:false,selectedOptions:[]},saved),[]);
 const selectedOptions=[{value:'00123'},{value:'30303'}];
 assert.deepEqual(groupSelection({disabled:false,selectedOptions},saved),['00123','30303']);
});

const journal=readFileSync(new URL('../web/journal.mjs',import.meta.url),'utf8').split('const markup=`')[1].split('`;')[0];
test('足迹、留言板和聊天授权的三个入口分别对应唯一页面，动态 ID 不与全屋冲突',()=>{
 const all=ids(studio+journal);
 assert.equal(new Set(all).size,all.length);
 const links=Array.from(journal.matchAll(/data-tab="([^"]+)" aria-controls="([^"]+)"/g));
 assert.deepEqual(links.map(m=>m[1]),['day','notes','access']);
 for(const [,key,id] of links)assert.ok(journal.includes('data-page="'+key+'" id="'+id+'"'));
});

test('足迹和便签分别保留住户操作、留言和授权表单，提示不会随切页隐藏',()=>{
 const panels=[['day',['jr-people','jr-agenda','jr-list','jr-count']],['notes',['jr-post','jr-length','jr-auto','jr-clear','jr-notes']],['access',['jr-grant','jr-dm','jr-groups']]];
 for(const [key,expected] of panels){
  const section=region(journal,'section','jr-'+key+'-page'),keys=ids(section);
  for(const id of expected)assert.ok(keys.includes(id),id);
  assert.ok(!keys.includes('jr-status'));
 }
 assert.match(journal,/<footer role="status" id="jr-status">/);
 assert.match(region(journal,'form','jr-post'),/<textarea[^>]*maxlength="120"/);
});

test('留言筛选和管理指向板内控件，收起、取消回复不会提交表单',()=>{
 const board=region(journal,'section','jr-notes-page'),form=region(board,'form','jr-post');
 for(const [id,panel] of [['all','notes'],['unread','notes'],['manage','manage-panel'],['write','post']]){
  const button=board.match(new RegExp('<button [^>]*id="jr-'+id+'"[^>]*>'))?.[0];
  assert.ok(button?.includes('type="button"')&&button.includes('aria-controls="jr-'+panel+'"'));
  assert.ok(ids(board).includes('jr-'+panel));
 }
 for(const id of ['jr-unquote','jr-fold']){
  const button=form.match(new RegExp('<button [^>]*id="'+id+'"[^>]*>'))?.[0];
  assert.ok(button?.includes('type="button"'),id);
 }
 assert.equal(form.match(/type="submit"/g)?.length,1);
 assert.ok(!ids(form).includes('jr-clear'));
});

test('新便签去掉首尾空白，空白和超长草稿不可提交',()=>{
 assert.equal(noteCommand('  \n ',null,[]),null);
 assert.equal(noteCommand('字'.repeat(121),null,[]),null);
 const text='字'.repeat(120);
 assert.deepEqual(noteCommand(text,null,[]),{op:'reply',text});
 assert.deepEqual(noteCommand('  明天见  ',null,[]),{op:'reply',text:'明天见'});
});

test('回复按便签编号引用并标记已读，原文被清空后不会改发普通便签',async()=>{
 const book=createDaybook({config:{read:async()=>null}}),now=Date.now();
 await book.init(now);
 const first=book.board(noteCommand('回家吃饭吗？',null,[]),now).notes[0];
 book.board({op:'reply',noteId:first.id,text:'我马上回来。'},now+1,0);
 const current=()=>book.board({op:'notes'},now+2);
 const parent=current().notes[0];
 assert.equal(parent.read,false);
 book.board(noteCommand('另一条便签',null,[]),now+3);
 const cmd=noteCommand('好，等你。',parent.id,current().notes);
 assert.equal(cmd.noteId,parent.id);
 const sent=book.board(cmd,now+4);
 assert.equal(sent.notes[0].replyTo,parent.id);
 assert.equal(sent.notes.find(n=>n.id===parent.id).read,true);
 book.board({op:'clear',revision:sent.notesRevision},now+5);
 assert.equal(noteCommand('保留的草稿',parent.id,current().notes),null);
 assert.throws(()=>book.board(cmd,now+6),/已被清除/);
 assert.deepEqual(current().notes,[]);
});

test('聊天授权只有保存按钮会提交，私聊和群成员的添加、取消与分组名单相互独立',()=>{
 const form=region(journal,'form','jr-grant'),buttons=form.match(/<button\b[^>]*>/g);
 assert.deepEqual(buttons.filter(tag=>tag.includes('type="submit"')).flatMap(ids),['jr-save']);
 for(const id of ['jr-add-dm','jr-add-groups','jr-cancel-add','jr-apply']){
  assert.ok(buttons.some(tag=>ids(tag).includes(id)&&tag.includes('type="button"')),id);
 }
 for(const id of ['jr-qq','jr-group','jr-member']){
  const field=form.match(/<input\b[^>]*>/g).find(tag=>ids(tag).includes(id));
  assert.ok(field.includes('inputmode="numeric"')&&field.includes('autocomplete="off"'));
 }
 for(const id of ['jr-dm-list','jr-groups-list','jr-access-error','jr-access-state'])assert.ok(ids(form).includes(id));
});

test('聊天授权支持批量添加，保留长号码、前导零和群与成员的对应关系',()=>{
 const old=Object.freeze(['0011']);
 assert.deepEqual(addAccess('dm',old,'0011，1234567890123456  0088,0088').values,['0011','1234567890123456','0088']);
 assert.deepEqual(addAccess('groups',[],'70001','8011，8012 8011').values,['70001:8011','70001:8012']);
 assert.deepEqual(addAccess('groups',[],'70001：8011,70002:8011').values,['70001:8011','70002:8011']);
 const book=createDaybook({});
 const payload=addAccess('groups',[],'70001','8011').values;
 book.board({op:'access',revision:0,dm:[],groups:payload},Date.now());
 const permitted=(group,sender)=>book.allowed({channel:'qqgroup',peer:'group:'+group,sender});
 assert.ok(permitted('70001','8011'));
 assert.ok(!permitted('70001','8012')&&!permitted('70002','8011'));
});

test('授权输入整批核对，格式错误、纯重复与超限均不改变名单',()=>{
 const stored=Object.freeze(['0011']);
 for(const entry of ['','123','12345678901234567','0011','0044,abcd','+1234']){
  assert.ok(addAccess('dm',stored,entry).error);
 }
 for(const [group,member] of [['1000',''],['900','8001'],['9001','8001,abc'],['9001:8888','8888'],['1234:5678:9012','']]){
  assert.ok(addAccess('groups',[],group,member).error);
 }
 const ids=Array.from({length:31},(_,i)=>String(1000+i));
 assert.equal(addAccess('dm',ids,'9001').values.length,32);
 assert.ok(addAccess('dm',ids,'9001 9002').error);
 assert.equal(ids.length,31);
});

test('授权名单更新时仅合并本次显式修改，不恢复其他窗口撤销的成员',()=>{
 assert.deepEqual(mergeAccess(['1000','1001'],['1001','1002'],['1000','1003']),['1002','1003']);
 assert.deepEqual(mergeAccess(['7000:8000'],[],['7000:8000']),[]);
 assert.deepEqual(mergeAccess(['0077'],['0077','9000'],[]),['9000']);
});

test('设置四个图标链接保留完整无障碍名称、原始锚点和返回全屋链接',()=>{
 const tabs=region(preferences,'nav','settings-tabs');
 const entries=Array.from(tabs.matchAll(/<a href="#([^"]+)" aria-label="([^"]+)"><svg[^>]+aria-hidden="true"/g),m=>m.slice(1));
 assert.deepEqual(entries,[['model-library','住户造型'],['motion-library','自定义动作'],['whale-link','连接与权限'],['sun-card','实时日照']]);
 assert.match(preferences,/id="returnStudio" href="\.\/studio"/);
});

test('同住者独立连接有两个全屋直达入口，权限页与表单可相互返回',()=>{
 assert.equal(studio.match(/href="\.\/preferences#whale-link"/g).length,2);
 assert.match(region(preferences,'section','permissions'),/id="link-open"[^>]*href="#whale-link"/);
 const link=region(preferences,'section','whale-link');
 assert.match(link,/id="link-back"[^>]*href="#permissions"/);
 assert.match(link,/id="link-state" role="status"/);
 assert.match(link,/id="link-feedback"[^>]*role="status"/);
 assert.match(link,/id="link-retry" hidden/);
});

test('读取前不能测试或覆盖连接，测试、重试和保存分开操作',()=>{
 const form=region(preferences,'form','link-form');
 for(const id of ['link-on','link-daily','link-address','link-persona','link-session','link-test','link-save']){
  assert.match(form,new RegExp('id="'+id+'"[^>]* disabled'),id);
 }
 assert.equal((form.match(/role="switch"/g)||[]).length,2);
 assert.match(form,/type="button" id="link-test"/);
 assert.match(form,/id="link-save" type="submit"/);
});

test('独立连接地址只接受本机 HTTP 和有效端口',()=>{
 for(const host of ['localhost','127.0.0.1']){
  for(const value of ['1','65535/','09401'])assert.ok(validLinkAddress(' http://'+host+':'+value+' '));
  for(const value of ['0','65536','','-3','1.5','9401/path','8000?query'])assert.ok(!validLinkAddress('http://'+host+':'+value));
 }
 for(const value of ['','no-address','https://localhost:80','http://example.test:9401'])assert.ok(!validLinkAddress(value));
});

test('开关关闭时的测试只描述连通性，编辑中的内容继续提示待保存',()=>{
 const result={settings:{enabled:false},online:true,message:'在线'};
 const text=linkFeedback('test',result,true);
 assert.match(text,/测试通过/);assert.match(text,/关闭/);assert.match(text,/尚未保存/);
 assert.doesNotMatch(text,/已保存/);
 assert.doesNotMatch(linkFeedback('test',result,false),/尚未保存/);
 assert.equal(result.settings.enabled,false);
});

test('保存成功与对端离线、需要重选人格或会话属于不同状态',()=>{
 for(const daily of [true,false]){
  const reply=linkFeedback('save',{settings:{enabled:true,daily},online:true,message:'在线'},false);
  assert.match(reply,/已保存/);assert.equal(reply.includes('不同步'),!daily);
 }
 for(const message of ['离线或未配对','已连接，请重新选择同住者的人格和独立会话']){
  const result={settings:{enabled:true},online:false,message};
  assert.equal(linkFeedback('save',result,false),'已保存 · '+message);
  const text=linkFeedback('test',result,true);
  assert.ok(text.includes(message));assert.doesNotMatch(text,/测试通过|已保存/);
 }
});

test('住户造型、同住者连接各自保留表单，测试连接不会提交保存',()=>{
 const guest=region(preferences,'form','guest-form'),link=region(preferences,'form','link-form');
 for(const key of ['guest-path','guest-height','guest-scale','guest-save'])assert.ok(ids(guest).includes(key),key);
 for(const key of ['link-on','link-daily','link-address','link-persona','link-session','link-test','link-save'])assert.ok(ids(link).includes(key),key);
 assert.match(link,/<button type="button" id="link-test"/);
 assert.ok(!ids(guest).includes('link-save')&&!ids(link).includes('guest-save'));
});

test('换装的收纳位置和换装工具分组，衣鞋列表关联操作说明',()=>{
 const panel=region(studio,'dialog','closet-panel');
 const groups=Array.from(panel.matchAll(/<div id="(closet-[^"]+)" role="group" aria-label="([^"]+)"/g),m=>m.slice(1));
 assert.deepEqual(groups,[['closet-tabs','查看收纳位置'],['closet-tools','换装工具']]);
 assert.match(panel,/<ul id="closet-list"[^>]*aria-describedby="closet-rule"/);
 assert.match(panel,/<p id="closet-now" aria-live="polite"/);
});

test('手机换装保留全屋、两位住户和柜前入口，关闭按钮始终有无障碍名称',()=>{
 const all=new Set(ids(studio));
 for(const id of ['resident-closet','main-closet','guest-closet','quick-cabinet'])assert.ok(all.has(id),id);
 assert.match(region(studio,'dialog','closet-panel'),/<button[^>]*id="closet-close"[^>]*aria-label="关闭换装"/);
});

test('手机对话保留非模态住户切换与可收起的现场详情',()=>{
 const chat=region(studio,'aside','home-chat');
 assert.match(chat,/role="group" aria-label="选择对话住户"/);
 for(const key of ['talk-primary','talk-companion','talk-clear','talk-hide','talk-action','talk-room','talk-live'])assert.ok(ids(chat).includes(key),key);
 assert.match(chat,/<button id="talk-details" type="button"[^>]*aria-expanded="false" aria-controls="talk-goal talk-position"/);
 assert.match(chat,/id="talk-hide" aria-label="收起对话"/);
});

test('对话记录与输入区分开，快捷话题、重连、停止不会随表单提交',()=>{
 const chat=region(studio,'aside','home-chat'),form=region(chat,'form','talk-form');
 assert.match(chat,/id="talk-feed" role="log"[^>]*tabindex="0"/);
 assert.match(chat,/id="talk-state" role="status"/);
 assert.deepEqual(ids(form),['talk-input','talk-send','talk-stop']);
 assert.match(form,/<button type="submit" id="talk-send"[^>]*disabled/);
 assert.match(form,/<button type="button" id="talk-stop"[^>]*hidden/);
 for(const key of ['talk-quote','talk-topics','talk-feed','talk-retry'])assert.ok(ids(chat).includes(key)&&!ids(form).includes(key),key);
});

test('手机氛围沿用同一组天气和灯光设置，分区与总控同页',()=>{
 const panel=region(studio,'details','home-atmosphere');
 assert.match(panel,/<summary>氛围<\/summary>/);
 const pages=Array.from(panel.matchAll(/id="(atmo-[^"]+)" aria-controls="([^"]+)" aria-pressed="(true|false)"/g),m=>m.slice(1));
 assert.deepEqual(pages,[['atmo-weather','atmo-weather-page','true'],['atmo-light','atmo-light-page','false']]);
 const split=panel.indexOf('id="atmo-light-page"'),nav=panel.indexOf('<nav');
 const sky=ids(panel.slice(panel.indexOf('id="atmo-weather-page"'),split));
 const rooms=ids(panel.slice(split,nav));
 for(const id of ['home-period','wx-auto','wx-picker','wx-real','wx-manual','wx-status','wx-lights','wx-plants'])assert.ok(sky.includes(id),id);
 for(const id of ['home-lamps','home-night','home-zones','zone-state','release-zones'])assert.ok(rooms.includes(id),id);
 assert.match(panel,/id="atmo-close" type="button" aria-label="收起氛围"/);
 assert.deepEqual([...panel.slice(nav).matchAll(/data-to="([^"]+)"/g)].map(m=>m[1]),['residents-open','life-open','permissions-dialog']);
});

test('跟随真实天气保留独立的查询、粗略定位和确认步骤',()=>{
 const wx=region(studio,'dialog','wx-dialog');
 assert.ok(ids(region(wx,'form','wx-search')).includes('wx-city'));
 assert.match(wx,/<button type="button" id="wx-locate"/);
 const follow=region(wx,'form','wx-follow');
 for(const key of ['wx-lat','wx-lon','wx-apply','wx-message'])assert.ok(ids(follow).includes(key),key);
 assert.match(follow,/Open-Meteo/);
 assert.match(follow,/ipwho\.is/);
 assert.match(wx,/id="wx-close" aria-label="关闭"/);
});

test('房屋显示的手机预览选项与桌面选项一一对应',()=>{
 const panel=region(studio,'dialog','display-dialog');
 for(const [name,id] of [['wall','wallmode'],['glass','glass-style']]){
  const select=region(panel,'select',id),group=region(panel,'div',name+'-choices');
  const choices=[...group.matchAll(/<button type="button" data-value="([^"]+)" aria-pressed="(true|false)"/g)];
  assert.deepEqual(choices.map(m=>m[1]),[...select.matchAll(/<option value="([^"]+)"/g)].map(m=>m[1]));
  assert.equal(choices.filter(m=>m[2]==='true').length,1);
  assert.ok(panel.includes('aria-labelledby="'+name+'-label"'));
 }
 assert.ok(ids(region(panel,'div','wall-field')).includes('wall-choices'));
});

test('门扇状态与操作分开，高清开关关联重载提示，完成只关闭显示面板',()=>{
 const panel=region(studio,'dialog','display-dialog');
 assert.match(panel,/<button data-close type="button">完成<\/button>/);
 assert.match(panel,/id="door-status" role="status"/);
 assert.match(panel,/id="doors" disabled aria-pressed="false" aria-describedby="door-status"/);
 assert.match(panel,/<input type="checkbox" id="home-hd" aria-labelledby="hd-label" aria-describedby="hd-hint"/);
 assert.match(panel,/id="hd-hint">[^<]*重新加载/);
});

test('手动返回原视角后短暂提示，不挪动焦点，关闭近景时不提示',t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const {nodes,control,people,doc}=startLocator(t);
 const live=nodes['return-view'];
 control.locate(people[1],true);nodes['locate-back'].onclick();
 assert.equal(doc.activeElement,nodes['residents-open']);
 assert.equal(live.textContent,'已返回原视角');
 t.mock.timers.tick(1700);
 assert.ok(live.textContent);
 t.mock.timers.tick(100);
 assert.equal(live.textContent,'');
 control.locate(people[0]);nodes['locate-close'].onclick();
 assert.equal(live.textContent,'');
});
test('再次定位、触控、滚轮、键盘或切换桌面撤掉原视角提示',t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const {nodes,control,people,doc,phone}=startLocator(t);
 const live=nodes['return-view'];
 for(const type of ['pointerdown','wheel','keydown','visibilitychange','change']){
  control.locate(people[0]);nodes['locate-back'].onclick();
  assert.ok(live.textContent);
  if(type==='visibilitychange')doc.hidden=true;
  (type==='change'?phone:doc).dispatchEvent(new Event(type));
  assert.equal(live.textContent,'');
 }
 control.locate(people[0]);nodes['locate-back'].onclick();control.locate(people[0]);
 assert.equal(live.textContent,'');
 phone.dispatchEvent(new Event('change'));
 assert.equal(live.textContent,'');
});
test('短屏初次进屋自动合并工具，转回长屏撤回自动布局并尊重手动选择',t=>{
 const {short,toolbar,button,viewer,tools,body}=setupRoomControls(t,true);
 assert.equal(body.dataset.roomTools,'expanded');
 assert.equal(button.parentNode,toolbar);
 const change=matches=>{short.matches=matches;short.dispatchEvent(new Event('change'))};
 change(false);
 assert.equal(body.dataset.roomTools,undefined);
 assert.equal(button.parentNode,viewer);
 change(true);tools.onclick();change(false);change(true);
 assert.equal(body.dataset.roomTools,'folded');
 tools.onclick();change(false);
 assert.equal(body.dataset.roomTools,'expanded');
 assert.equal(button.parentNode,toolbar);
});

test('群聊和独立连接读取失败时说明对应设置和恢复入口',()=>{
 const offline=new TypeError('Failed to fetch');
 for(const [key,label] of [['group','群聊设置'],['link','独立连接']]){
  for(const failure of [offline,new DOMException('Timeout','TimeoutError'),new DOMException('Offline','NetworkError')]){
   const text=connectionFailure(failure,key);
   assert.ok(text.includes(label));
   assert.match(text,/网络.*重新读取/);
   assert.doesNotMatch(text,/fetch|Offline|Timeout|已保存/);
  }
 }
});

test('断网只读测试可以重试，写入断网须先核对结果且保留草稿',()=>{
 const interrupted=new TypeError('Network request failed');
 assert.match(connectionFailure(interrupted,'test'),/连接测试.*重试/);
 assert.match(connectionFailure(interrupted,'probe'),/只读测试.*重试/);
 for(const key of ['settings','save']){
  const text=connectionFailure(interrupted,key);
  assert.match(text,/保存结果待确认.*保留.*核对/);
  assert.doesNotMatch(text,/已保存|保存成功|保存失败/);
 }
});

test('连接校验和服务端业务错误不套用断网提示',()=>{
 for(const key of ['group','link','probe','test','settings','save']){
  assert.equal(connectionFailure(Error('已配对的人格不匹配'),key),'');
  assert.equal(connectionFailure(Object.assign(new TypeError('参数不合法'),{status:400}),key),'');
 }
});
