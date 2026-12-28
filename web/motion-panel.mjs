/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {request} from './household.mjs';
import {listMotionClips,readMotion,maxMotionBytes} from './motion-file.mjs';
import {notifyMotions} from './custom-motion.mjs';

const $=key=>document.getElementById('mo-'+key);
const dialog=$('editor'),play=$('preview'),seek=$('time'),save=$('save');
const create=document.createElement('button');
create.id='mo-create';create.type='button';create.className='hm-primary';
create.textContent='保存并创建活动';create.disabled=true;
save.classList.remove('hm-primary');save.after(create);
function createActivity(id,who='primary'){
 const url=new URL('./studio',location.href);
 url.searchParams.set('activityMotion',id);
 url.searchParams.set('activityWho',who);
 location.assign(url);
}
const posture=v=>v==='leisure'?'休闲坐姿':'站立互动';
const seconds=s=>Number(s).toFixed(2)+' 秒';
const angles=['正面','斜侧','侧面','背面'];
async function api(path='',cmd,bytes){
 const post=cmd&&{method:'POST',headers:bytes?{'Content-Type':'model/gltf-binary','X-Home-Motion':encodeURIComponent(JSON.stringify(cmd))}:{'Content-Type':'application/json'},
  body:bytes||JSON.stringify(cmd)};
 const r=await fetch('./motions'+path,{signal:AbortSignal.timeout(bytes?60000:15000),cache:'no-store',...post});
 const data=await r.json();
 if(!r.ok)throw Object.assign(Error(data.error||'动作库暂不可用。'),{current:data.current});
 return data;
}
function status(where,s='',error=false){
 $(where).textContent=s;$(where).dataset.error=String(error);
}
let library,selected,revision,profile,raw,clip,model,angle=0,materialized='',epoch=0;
let ready=false,busy=false,playing=false,raf=0,last=0,elapsed=0;
function lock(on){
 busy=on;
 $('refresh').disabled=on;$('add').disabled=on||!library;
 $('rows').inert=on;create.disabled=save.disabled=on||!ready||!$('name').value.trim();
 $('close').disabled=on;
 dialog.querySelector('.mo-options').inert=on;
}
function show(data,msg=''){
 library=data;
 const rows=$('rows');rows.replaceChildren();
 for(const item of library.items){
  const row=document.createElement('div');row.className='hm-row';row.dataset.id=item.id;
  row.innerHTML='<span class="hm-photo" aria-hidden="true">▷</span><div class="hm-about"><strong></strong><small></small></div>'+
   '<div class="hm-actions"><button data-op="create">创建活动</button><button data-op="edit">试播与编辑</button><button class="hm-danger" data-op="delete">删除</button></div>';
  row.querySelector('strong').textContent=item.name;
  row.querySelector('small').textContent=[posture(item.category),item.loop?'循环':'单次',seconds(item.duration),item.tracks+' 条轨道'].join('　·　');
  row.querySelector('[data-op=edit]').onclick=()=>open(item);
  row.querySelector('[data-op=create]').onclick=()=>createActivity(item.id);
  row.querySelector('[data-op=delete]').onclick=()=>remove(item);
  rows.append(row);
 }
 status('status',msg||(data.items.length?'已保存 '+data.items.length+' 个动作':'还没有自定义动作。可导入 GLB，预览满意后再保存。'));
}
async function job(fn){
 if(busy)return;
 lock(true);
 try{await fn()}
 catch(e){
  if(e.current){show(e.current);if(dialog.open)dialog.close()}
  status(dialog.open?'message':'status',e.name==='TimeoutError'?'读取超时，请重试。':e.message||'暂时无法读取动作库，请重试。',true);
 }finally{lock(false)}
}
const refresh=()=>job(async()=>show(await api()));
function remove(item){
 if(!confirm('删除「'+item.name+'」？已绑定的日程将恢复默认姿态。'))return;
 void job(async()=>{
  show(await api('',{op:'delete',id:item.id,revision:library.revision}),'已从本机动作库移除。');
  notifyMotions();
 });
}
function stop(){
 cancelAnimationFrame(raf);playing=false;play.textContent=elapsed===0?'试播':'继续';
}
function clear(){
 stop();ready=false;elapsed=0;
 seek.value='0';seek.disabled=play.disabled=$('angle').disabled=create.disabled=save.disabled=true;
 $('retry').hidden=true;$('details').textContent='';play.textContent='试播';
}
function release(){
 model?.dispose();materialized='';model=null;
 $('view').replaceChildren();$('ghost').hidden=false;
}
function paint(){
 model.draw({clip,elapsed,loop:$('mode').value==='loop',sit:$('category').value==='leisure',az:[0,.785,1.571,Math.PI][angle]});
 $('details').textContent=seconds(elapsed)+' / '+seconds(clip.duration);
 seek.value=elapsed;
}
function frame(now){
 if(!dialog.open||!ready||!playing)return;
 if(document.hidden){stop();return}
 if(now>=last+1000/30){
  elapsed+=Math.min(.15,(now-last)/1000);last=now;
  if(elapsed>=clip.duration){
   if($('mode').value==='loop')elapsed%=clip.duration;
   else{elapsed=clip.duration;stop();play.textContent='重播'}
  }
  try{paint()}catch(e){problem(e);return}
 }
 if(playing)raf=requestAnimationFrame(frame);
}
function run(){
 if(!ready||playing)return;
 if(elapsed>=clip.duration)elapsed=0;
 playing=true;play.textContent='暂停';last=performance.now();raf=requestAnimationFrame(frame);
}
function problem(e){
 clear();release();$('retry').hidden=false;
 status('message',e.message||'预览失败，请检查角色或重新选择片段。',true);
}
function onView(fn){
 if(!ready)return;
 try{fn();paint()}catch(e){problem(e)}
}
play.onclick=()=>{if(playing)stop();else run()};
seek.oninput=()=>onView(()=>{stop();elapsed=Number(seek.value)});
$('angle').onclick=()=>onView(()=>{angle=(angle+1)%angles.length;$('angle').textContent=angles[angle]});
$('mode').onchange=()=>onView(()=>{elapsed=0;run()});
$('category').onchange=()=>onView(()=>{elapsed=0;run()});
$('name').oninput=()=>{create.disabled=save.disabled=!ready||!$('name').value.trim()||busy};

async function loadProfiles(){
 profile=await request('household');
 for(const [key,id] of [['primary',profile.avatar],['companion',profile.path]]){
  const name=profile.models.find(m=>m.id===id&&m.enabled!==false)?.name||'大肥鱼';
  $('role').querySelector('[value='+key+']').textContent=(key==='primary'?'主住户':'同住者')+' · '+name;
 }
}
async function preview(){
 const serial=++epoch;
 clear();
 if(!selected&&!raw)return;
 status('message','正在校验动画片段与住户骨架…');
 try{
  if(selected){
   if(!clip)clip=(await api('?id='+encodeURIComponent(selected.id))).clip;
   if(!clip)throw Error('本机动作已删除或内容缺失，请关闭并刷新动作库。');
  }else clip=readMotion(raw,Number($('clip').value)).clip;
  if(!profile)await loadProfiles();
  const who=$('role').value;
  if(who!==materialized){
   release();
   const canvas=document.createElement('canvas');canvas.id='mo-canvas';canvas.setAttribute('aria-label','住户原地动作预览');
   const {mannequin}=await import('./closet-view.mjs');
   const avatar=await mannequin(canvas,profile,who==='companion');
   if(serial!==epoch||!dialog.open){avatar.dispose();return}
   model=avatar;materialized=who;
   await avatar.dress();
   if(serial!==epoch||!dialog.open)return;
   $('view').append(canvas);$('ghost').hidden=true;
  }
  model.supportsMotion(clip);$('view').hidden=false;$('ghost').hidden=true;
  seek.max=String(clip.duration);seek.disabled=play.disabled=$('angle').disabled=false;
  paint();ready=true;
  status('message','已通过当前住户校验 · '+clip.tracks.length+' 条旋转轨道 · '+seconds(clip.duration));
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches)run();
 }catch(e){if(dialog.open&&epoch===serial)problem(e)}
}
function open(item=null){
 selected=item;revision=library.revision;profile=clip=raw=null;angle=0;
 $('heading').textContent=item?'试播与编辑':'导入自定义动作';
 $('angle').textContent=angles[0];
 $('file-wrap').hidden=!!item;
 $('file').value='';$('clip').replaceChildren();$('clip-wrap').hidden=true;
 $('role').value='primary';$('name').value=item?.name||'';
 $('category').value=item?.category||'standing';$('mode').value=item?.loop===false?'once':'loop';
 status('message',item?'正在读取动作…':'先在本机选取文件，预览通过后再保存。');
 clear();dialog.showModal();
 // Portrait scrolls the whole form, landscape scrolls only the options.
 for(const pane of dialog.querySelectorAll('.mo-grid,.mo-options'))pane.scrollTop=0;
 void job(async()=>{if(item)await preview();else await loadProfiles()});
}
$('file').onchange=()=>job(async()=>{
 const file=$('file').files?.[0];clear();raw=clip=null;
 $('ghost').hidden=false;$('view').hidden=true;
 $('clip-wrap').hidden=true;$('clip').replaceChildren();
 if(!file)return;
 if(!/\.glb$/i.test(file.name))throw Error('请选择 .glb 二进制动画。');
 if(file.size>maxMotionBytes)throw Error('动作文件不能超过 32 MiB。');
 const data=new Uint8Array(await file.arrayBuffer());
 const clips=listMotionClips(data);
 raw=data;
 for(const entry of clips)$('clip').add(new Option(entry.name,entry.index));
 $('clip-wrap').hidden=clips.length===1;
 $('name').value=file.name.slice(0,-4).trim().slice(0,32);
 await preview();
});
$('clip').onchange=$('role').onchange=()=>job(preview);
$('retry').onclick=()=>job(async()=>{profile=null;await preview()});
function persist(use){return job(async()=>{
 if(!ready||!$('name').value.trim())return;
 const attrs={name:$('name').value.trim(),category:$('category').value,loop:$('mode').value==='loop',revision};
 const data=selected?await api('',{op:'edit',id:selected.id,...attrs}):await api('?op=import',{...attrs,clip:Number($('clip').value)},raw);
 // Names can repeat. Use the ID returned by this exact revision of the library.
 const id=selected?.id||data.items.find(m=>!library.items.some(old=>old.id===m.id))?.id;
 notifyMotions();dialog.close();show(data,'已保存「'+attrs.name+'」。点「创建活动」可安排到日程。');
 if(use&&id)createActivity(id,$('role').value);
})}
save.onclick=()=>persist(false);
create.onclick=()=>persist(true);
dialog.oncancel=e=>{if(busy)e.preventDefault()};
dialog.onclose=()=>{
 epoch++;clear();release();profile=raw=clip=selected=null;$('file').value='';
};
$('close').onclick=()=>dialog.close();
$('refresh').onclick=refresh;
$('add').onclick=()=>open();
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
window.addEventListener('home:suspend',()=>dialog.close());
void refresh();
