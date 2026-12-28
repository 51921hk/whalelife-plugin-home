/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {request,notifyHousehold} from './household.mjs';
import {owner,locker,wornStatus,options,fitting,inspectCloth} from './closet-rules.mjs';
import {maxModelBytes} from './glb-format.mjs';
import {names,shelves} from './routine-items.mjs';

const categories={outfit:'衣服',shoe:'鞋子'};
const views=['正面','斜侧','侧面','背面'];
const labels={width:'宽度',length:'长度',depth:'厚度',rise:'上下',front:'前后'};
const path={
 outfit:'M8 3 2 6l1 6 4-1v10h10V11l4 1 1-6-6-3c-.5 4-7.5 4-8 0Z M7 17h10',
 shoe:'M3 7v11h18c0-4-2-5-6-6l-4-5c-2 3-5 3-8 0Z M3 15h17 M13 10l-2 2 M15 12l-1 1',
 hanger:'M10 6a2 2 0 1 1 3 1.73L12 9v2L2 17v2h20v-2l-10-6'
};
function symbol(kind){
 return '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+path[kind]+'"/></svg>';
}
function name(c,guest){
 const id=guest?c.path:c.avatar;
 return c.models.find(m=>m.id===id)?.name||'大肥鱼';
}
async function upload(c,meta,buffer){
 const bytes=new TextEncoder().encode(JSON.stringify(meta));
 const r=await fetch('./garment?revision='+c.revision+'&meta='+bytes.length,{
  method:'POST',signal:AbortSignal.timeout(60000),body:new Blob([bytes,buffer],{type:'model/gltf-binary'})});
 const d=await r.json();
 if(!r.ok)throw Object.assign(Error(d.error||'衣鞋导入失败。'),{current:d.current});
 return d;
}
export async function openFittingRoom(guest=false,update=()=>{},sample=()=>null,visibleWear=()=>undefined){
 const dialog=document.createElement('dialog');
 dialog.className='hm hm-modal fr';dialog.setAttribute('aria-labelledby','fr-title');
 dialog.innerHTML=`<div class="hm-top"><div><div class="hm-eye">住户设置　 /　 本机私藏</div><h2 id="fr-title">自定义衣鞋</h2></div>
 <button data-act="close">关闭</button></div><div class="fr-roles"></div><div class="fr-content"></div>
 <p class="fr-status" role="status" aria-live="polite"></p>`;
 const $=s=>dialog.querySelector(s),all=s=>[...dialog.querySelectorAll(s)];
 const body=$('.fr-content'),roles=$('.fr-roles'),msg=$('.fr-status');
 let cfg,kind='outfit',busy=false,model,editing=false,valid=false,raw,existing,turn=0,stride=0;
 let warning='';
 const status=(s='',error=false)=>{
  msg.textContent=s;msg.classList.toggle('fr-error',error);
  if(error)msg.scrollIntoView({block:'nearest'});
 };
 const clear=()=>{model?.dispose();model=null;raw=null;valid=false;turn=0;stride=0};
 dialog.addEventListener('keydown',e=>e.stopPropagation());
 dialog.oncancel=e=>{if(busy||editing){e.preventDefault();if(!busy)list()}};
 const suspend=()=>dialog.close();
 window.addEventListener('home:suspend',suspend);
 function refreshWear(){
  if(!cfg||editing||!dialog.open)return;
  const shelf=locker(cfg,key());
  for(const row of dialog.querySelectorAll('.fr-item')){
   const item=shelf.items.find(v=>v.id===row.dataset.id);
   if(item)row.querySelector('small').textContent=caption(item,shelf[kind]===item.id);
  }
 }
 function caption(item,on){
  return wornStatus(item,on,visibleWear(guest),sample(guest))+' · '+names[item.slot]+'版型';
 }
 document.addEventListener('home:wear-visible',refreshWear);
 dialog.onclose=()=>{document.removeEventListener('home:wear-visible',refreshWear);clear();dialog.remove();window.removeEventListener('home:suspend',suspend)};
 document.body.append(dialog);dialog.showModal();
 function lock(on){
  busy=on;body.inert=roles.inert=on;dialog.setAttribute('aria-busy',String(on));
  $('[data-act=close]').disabled=on;
 }
 async function job(fn){
  if(busy)return;
  lock(true);
  try{await fn()}catch(e){
   if(e.current){cfg=e.current;list();await update(cfg)}
   status(e.message||'暂时无法试穿，请检查模型。',true);
  }finally{lock(false);if(!dialog.open)clear()}
 }
 const key=()=>owner(cfg,guest);
 const write=change=>request('household',{op:'garment',revision:cfg.revision,change:{...change,owner:key()}});
 async function adopt(c,tip){
  cfg=c;notifyHousehold(c.revision);
  list();status(tip);await update(c);
 }
 function list(){
  clear();editing=false;existing=null;roles.hidden=false;status();body.scrollTop=0;
  $('#fr-title').textContent='自定义衣鞋';
  $('[data-act=close]').textContent='关闭';
  roles.replaceChildren();
  for(const who of [false,true]){
   const b=document.createElement('button');b.dataset.role=who?'guest':'main';
   b.setAttribute('aria-pressed',String(who===guest));
   const count=locker(cfg,owner(cfg,who)).items.length;
   b.innerHTML='<small>'+(who?'同住者':'主住户')+' · '+count+' 件</small><strong></strong>';
   b.lastChild.textContent=name(cfg,who);roles.append(b);
  }
  const shelf=locker(cfg,key()),items=shelf.items.filter(v=>v.kind===kind);
  body.innerHTML=`<div class="fr-toolbar"><div class="fr-switch"></div><button class="hm-primary" data-act="add">＋ 添加`+categories[kind]+`</button></div>
  <div class="fr-items"></div><p class="fr-caption">衣鞋按角色分开保存。穿上后保留这件搭配，换回后恢复日常安排。上床会脱鞋，夜间换睡衣。</p>`;
  for(const [id,text] of Object.entries(categories)){
   const b=document.createElement('button');b.textContent=text+'  '+shelf.items.filter(v=>v.kind===id).length;
   b.dataset.kind=id;b.setAttribute('aria-pressed',String(id===kind));$('.fr-switch').append(b);
  }
  if(!items.length){
   $('.fr-items').innerHTML='<div class="fr-empty">'+symbol('hanger')+'<h3>还没有自定义'+categories[kind]+'</h3><p>选择独立 GLB 文件，先在当前角色身上试穿，满意再保存。</p></div>';
  }
  for(const item of items){
   const row=document.createElement('div'),on=shelf[kind]===item.id;
   row.className='fr-item';row.dataset.id=item.id;
   row.innerHTML='<i>'+symbol(kind)+'</i><div class="fr-label"><strong></strong><small></small></div><div class="fr-controls"></div>';
   row.querySelector('strong').textContent=item.name;
   row.querySelector('small').textContent=caption(item,on);
   for(const [act,title] of [[on?'release':'pick',on?'换回':'穿上'],['edit','试穿与编辑'],['toggle',item.enabled?'停用':'启用'],['remove','删除']]){
    if(!item.enabled&&!['toggle','remove'].includes(act))continue;
    const b=document.createElement('button');b.textContent=title;b.dataset.act=act;
    if(act==='remove')b.className='hm-danger';
    row.lastChild.append(b);
   }
   $('.fr-items').append(row);
  }
 }
 function fields(){
  return fitting({kind,slot:+$('#fr-slot').value,turn:$('#fr-turn').checked,pair:$('#fr-pair').checked,
   ...Object.fromEntries(Object.keys(options).map(k=>[k,+$('#fr-'+k).value]))});
 }
 function validFit(on){
  if(!on)warning='';
  valid=on;for(const b of all('[data-save],.fr-views button,.fr-poses button'))b.disabled=!valid;
 }
 async function preview(){
  validFit(false);
  if(!raw)throw Error('请先选择 GLB 文件。');
  const fit=fields();
  status('正在校验顶点、骨骼和权重…');
  const info=$('.fr-info');
  info.textContent='正在拟合版型…';
  try{
   inspectCloth(new Uint8Array(raw),kind,fit.pair);
   if(!model){
    const {mannequin}=await import('./closet-view.mjs');
    const wear=sample(guest);
    const live=wear?null:(await request('residents').catch(()=>null))?.residents?.[+guest];
    const top=wear?.outfit??names.indexOf(live?.outfit),boot=wear?.shoe??names.indexOf(live?.shoes);
    model=await mannequin($('canvas'),cfg,guest,{
     outfit:top>=5&&top<=14?top:guest?cfg.outfit:14,shoe:boot>=0?boot:guest?cfg.shoe:1
    });
   }
   const r=await model.apply(fit,raw);
   const {categoryNotice}=await import('./closet-fit.mjs');
   warning=categoryNotice(kind,r,$('#fr-file')?.files[0]?.name||'');
   if(!dialog.open)return;
   const label=r.binding==='mixamo'?'Mixamo 骨架 · '+r.joints+' 个关节槽':r.binding==='home'?'原生 15 槽蒙皮':r.same?'无骨骼 · 同拓扑权重迁移':'无骨骼 · 版型近似绑定';
   info.textContent=label+' · '+r.triangles.toLocaleString()+' 面';
   validFit(true);$('.fr-placeholder').hidden=true;
   if(warning){status(warning+' 保存前需要再次确认。',true);return}
   status((r.binding==='static'?'已按版型试穿，请特别检查袖口、裙摆和脚底。':'骨骼与权重校验通过，请检查动作贴合。')+'保存前仅在本页预览。');
  }catch(e){info.textContent='试穿未通过';$('.fr-placeholder').hidden=false;throw e}
 }
 async function editor(item){
  clear();status();existing=item;editing=true;roles.hidden=true;body.scrollTop=0;
  const shoe=kind==='shoe';
  $('#fr-title').textContent=(item?'调整':'添加')+categories[kind]+' · '+name(cfg,guest);
  $('[data-act=close]').textContent='返回自定义衣鞋';
  body.innerHTML=`<div class="fr-editor">
    <div class="fr-left"><div class="fr-preview"><canvas aria-label="住户试穿预览"></canvas><div class="fr-placeholder">`+symbol(kind)+`<span>选择文件后在这里试穿</span></div>
    <div class="fr-views">`+views.map((v,i)=>'<button data-view="'+i+'">'+v+'</button>').join('')+`</div></div>
    <div class="fr-controls fr-poses"><button data-act="sit" aria-pressed="false">坐姿</button><button data-act="stride" aria-pressed="false">迈步</button><button data-act="feet" aria-pressed="false">看鞋子</button><button data-act="spin">转动 30°</button></div><p class="fr-info"></p></div>
    <div class="fr-form">`+(item?'':`<label class="fr-file">选择 GLB 文件<input type="file" id="fr-file" accept=".glb"><span>贴图内嵌 · 最大 64 MiB</span></label>`)+`
    <label>名称<input type="text" id="fr-name" maxlength="32" placeholder="给衣鞋取个名字"></label>
    <label>适配版型<select id="fr-slot"></select></label>
    <div class="fr-options"><label><input type="checkbox" id="fr-turn">前后翻转 180°</label>
    <label `+(shoe?'':'hidden')+`><input type="checkbox" id="fr-pair">文件包含左右两只</label></div>
    <div class="fr-fit"></div><div class="fr-controls"><button data-act="reset">重置尺寸</button><button data-act="preview">重新试穿</button></div>
    <div class="fr-help"><strong>导入提示</strong><p>`+(shoe?'单只鞋会自动镜像成双。双鞋请勾选左右两只。绑定鞋需脚骨和腿脚权重。':'请选择独立成套衣服，袖口姿势尽量接近版型。绑定服装需 Mixamo 髋、脊柱和左右臂。')+`无骨骼可借用版型，无法保证所有体型与动作都合身。</p></div>
    <div class="fr-controls fr-save"><button data-save="store" disabled>`+(item?'保存修改':'仅加入衣柜')+`</button><button class="hm-primary" data-save="equip" disabled>保存并穿上</button></div>
    </div></div>`;
  const ids=shoe?shelves[2].items:[...shelves[0].items,...shelves[1].items];
  for(const id of ids)$('#fr-slot').add(new Option(names[id],id));
  if(item)$('#fr-slot').value=item.slot;
  $('#fr-name').value=item?.name||'';
  $('#fr-turn').checked=!!item?.turn;$('#fr-pair').checked=!!item?.pair;
  for(const [k,[min,max,v]] of Object.entries(options)){
   const row=document.createElement('label');
   row.innerHTML=labels[k]+'<input type="range" id="fr-'+k+'" min="'+min+'" max="'+max+'" value="'+(item?.[k]??v)+'"><output></output>';
   $('.fr-fit').append(row);
  }
  function invalidate(){
   for(const k of Object.keys(options)){
    const el=$('#fr-'+k);
    el.nextSibling.textContent=el.value+(options[k][2]?'%':' mm');
   }
   validFit(false);if(raw)status('参数已更改，点「重新试穿」确认新效果后可保存。');
  }
  invalidate();
  $('.fr-form').oninput=e=>{if(!['fr-file','fr-name'].includes(e.target.id))invalidate()};
  $('[data-act=reset]').onclick=()=>{for(const k of Object.keys(options))$('#fr-'+k).value=options[k][2];invalidate()};
  if(item){
   const {privateBytes}=await import('./closet-fit.mjs');
   raw=await privateBytes(item.id);return preview();
  }
  $('#fr-file').onchange=e=>job(async()=>{
   const file=e.target.files[0];if(!file)return;
   validFit(false);raw=null;$('.fr-placeholder').hidden=false;$('.fr-info').textContent='';
   $('.fr-file span').textContent=file.name;
   if(!/\.glb$/i.test(file.name)||file.size>maxModelBytes)throw Error('请选择不超过 64 MiB 的 GLB 文件。');
   const guess=file.name.replace(/\.glb$/i,'');
   $('#fr-name').value=guess.slice(0,32);
   const slot=ids.find(id=>guess.includes(names[id]));
   if(slot!=null)$('#fr-slot').value=slot;
   raw=await file.arrayBuffer();
   await preview();
  });
 }
 dialog.onclick=e=>{
  const b=e.target.closest('button');if(!b||busy)return;
  const {act,role,kind:cat,save,view}=b.dataset;
  if(act==='close')return editing?list():dialog.close();
  if(role||cat){if(role)guest=role==='guest';if(cat)kind=cat;list();return}
  if(!cfg)return;
  if(act==='add')return job(()=>editor(null));
  if(act==='preview')return job(preview);
  if(save)return job(async()=>{
   if(!valid||!raw)throw Error('请先完成试穿。');
   const title=$('#fr-name').value.trim();
   if(!title)throw Error('请填写名称。');
   if(warning&&!confirm(warning+'\n仍要按当前分类保存吗？'))return;
   const meta={owner:key(),...fields(),name:title,equip:save==='equip'};
   const data=existing?await write({...meta,id:existing.id,op:'adjust'}):await upload(cfg,meta,raw);
   await adopt(data,meta.equip?'已保存穿搭选择。':'已保存到该角色的本机衣柜。');
  });
  const row=b.closest('.fr-item');
  if(row)return job(async()=>{
   const item=locker(cfg,key()).items.find(v=>v.id===row.dataset.id);
   if(act==='edit')return editor(item);
   if(act==='remove'&&!confirm('从这个衣柜删除「'+item.name+'」及其本机文件？正在穿的衣鞋会换回默认搭配。'))return;
   await adopt(await write({op:act,id:item.id,enabled:!item.enabled}),'衣柜已更新。');
  });
  if(!valid||!model||!['spin','feet','sit','stride'].includes(act)&&view==null)return;
  if(view!=null)turn=[0,45,90,180][view];
  if(act==='spin')turn=(turn+30)%360;
  if(['feet','sit'].includes(act))b.setAttribute('aria-pressed',String(b.getAttribute('aria-pressed')!=='true'));
  const step=$('[data-act=stride]');
  if(act==='stride'||act==='sit'){
   stride=act==='sit'||stride===-1?0:stride===1?-1:1;
   if(act==='stride')$('[data-act=sit]').setAttribute('aria-pressed','false');
   step.setAttribute('aria-pressed',String(!!stride));step.textContent=stride===1?'换脚':stride===-1?'站好':'迈步';
  }
  const pressed=k=>$('[data-act='+k+']').getAttribute('aria-pressed')==='true';
  try{model.draw({stride,az:Math.PI*turn/180,sit:pressed('sit'),near:pressed('feet')})}
  catch(e){status(e.message,true);validFit(false)}
 };
 await job(async()=>{cfg=await request('household');list()});
}

