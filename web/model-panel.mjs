/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {avatarUrl,checkResident,formatError,modelLevel} from './model-rules.mjs';
import {maxModelBytes} from './glb-format.mjs';
import {request,notifyHousehold} from './household.mjs';
const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&"'<>]/g,c=>({'&':'&amp;','"':'&quot;',"'":'&#39;','<':'&lt;','>':'&gt;'}[c]));
const fish={id:'',name:'大肥鱼',enabled:true};
const emblem='<svg class="hm-fish" viewBox="0 0 64 64" fill="none" aria-hidden="true"><path d="M17 29Q36 9 55 31Q41 54 17 36L7 42Q9 31 6 22Z" fill="#81afa5" stroke="#38635b" stroke-width="2"/><path d="M24 37Q39 42 53 31Q43 50 24 37" fill="white"/><path d="M23 24Q31 16 38 18L40 22M21 33Q28 29 31 36L23 39Z" fill="#527e79"/><circle cx="44" cy="29" r="2.6" fill="#213f40"/><circle cx="52" cy="18" r="3" stroke="#629c98" stroke-width="2"/><circle cx="46" cy="11" r="1.9" fill="#629c98"/></svg>';
const art='<svg class="hm-house" viewBox="0 0 310 245" fill="none" aria-hidden="true"><circle cx="225" cy="65" r="42" fill="#efd29c"/><path d="M0 180Q70 135 138 161T310 140L310 245H0" fill="#c2d2b9"/><ellipse cx="155" cy="208" rx="141" ry="19" fill="#93ad98"/><g stroke="#4e7266" stroke-width="2" stroke-linejoin="round"><path fill="#ebdabc" d="M54 200V112L142 55 246 109V199Z"/><path fill="#faf2dc" d="M53 111L128 57 205 112V201H53Z"/><path fill="#648577" d="M128 56H182L255 111H203Z"/><path d="M42 119L128 56 213 119" stroke-width="7"/><path d="M207 135H247V202H207Z" fill="#d7ba92"/><path d="M82 144H112V200H82Z" fill="#b68361"/><path d="M125 144H184V181H125Z" fill="#ffdfa3"/><path d="M144 144V181M164 144V181M125 158H185"/><circle cx="128" cy="108" r="13" fill="#fff2cf"/><path d="M116 108H140M128 95V121M77 201H119M72 207H125" stroke-width="3"/><path d="M256 200V125M256 175L274 146M256 159L241 133" stroke-width="4"/><g fill="#789880"><ellipse cx="255" cy="112" rx="23" ry="34"/><ellipse cx="273" cy="140" rx="18" ry="22"/><ellipse cx="240" cy="131" rx="17" ry="21"/><path d="M23 199Q18 167 39 174Q53 150 63 180Q79 180 71 199Z"/><path d="M185 201Q179 176 193 181Q202 154 214 176Q244 168 237 201Z"/></g></g><path d="M81 211H115L130 219H65ZM62 223H134L161 244H35Z" fill="#efead4"/></svg>';
const one=(m)=>'<span class="hm-photo">'+(m.portrait?'<img alt="" src="'+esc(m.portrait)+'">':m.id?esc(Array.from(m.name)[0]):emblem)+'</span>';
const button=(text,op,style='')=>'<button type="button" class="'+style+'" data-do="'+op+'">'+text+'</button>';
function modal(cls,label,html,lock=false){
 const dialog=document.createElement('dialog');
 dialog.className='hm hm-modal '+cls;dialog.setAttribute('aria-label',label);
 dialog.innerHTML=html;
 document.body.append(dialog);
 if(lock)dialog.addEventListener('cancel',e=>e.preventDefault());
 dialog.onkeydown=e=>e.stopPropagation();
 dialog.addEventListener('close',()=>dialog.remove(),{once:true});
 dialog.showModal();return dialog;
}
const at=(d,name)=>d.querySelector('[data-do="'+name+'"]');
function guide(next){
 const notes=[
  ['逛逛房间',matchMedia('(max-width:850px), (pointer:coarse)').matches
   ?'单指拖动旋转，双指缩放。点门开关，点住户互动。进入「第一视角」后，用摇杆走动，拖动画面环顾。在「布置」里打开编辑就能移动家具。'
   :'拖动旋转视角，滚轮缩放，按住中键平移。点门开关，点住户摸头或戳脸。切到「第一视角」可用 WASD 走动，在「玩家形象」中导入自己的模型。布置家具要先开启编辑。'],
  ['安排今天','「生活日程」可切换自主作息、增减今日安排。进入「日程设置」调整活动时长、频率和每位住户的偏好。'],
  ['邀请同住者','在「住户」选择常驻或做客。关掉页面后，只要主实例和插件仍在运行，后台作息就能继续。'],
  ['和住户聊天','可以问“你在哪，在做什么？”住户会查看屋内情况。接通 QQ 渠道并开放工具权限后，可在「设置 → 连接与权限」管理授权。'],
  ['换一个角色','在「设置 → 住户造型」添加带骨架的 GLB。预览后分配给主住户或同住者，日程跟着住户保留。']
 ];
 const d=modal('hm-guide','使用说明书','<aside><div class="hm-eye">WhaleLife　 /　家</div><h2>欢迎回家</h2><p>从一间小屋开始，<br>一起度过寻常的一天。</p>'+art+'</aside><section><div class="hm-eye">'+(next?'初次见面　 01 / 02':'使用帮助')+'</div><h2>使用说明书</h2><ol>'+notes.map(([name,n],i)=>'<li><b>0'+(i+1)+'</b><div><strong>'+name+'</strong><p>'+n+'</p></div></li>').join('')+'</ol><footer>'+button(next?'我已了解，下一步':'关闭说明书','continue','hm-primary')+'</footer></section>',!!next);
 at(d,'continue').onclick=()=>{d.close();next?.()};
}
let rid=0;
const expressions={smile:'微笑',surprise:'惊讶',worry:'担忧',stern:'严肃',wink:'眨单眼',blink:'闭眼',star:'星星眼'};
const gazes={left:'向左看',right:'向右看',up:'向上看',down:'向下看'};
function snapshot(renderer,scene,camera,label){
 renderer.render(scene,camera);
 const c=document.createElement('canvas');c.width=renderer.domElement.width;c.height=renderer.domElement.height;
 c.getContext('2d').drawImage(renderer.domElement,0,0);c.setAttribute('aria-label',label);return c;
}
function closeups(T,renderer,scene,rig,s,channels){
 const {keys}=channels,frames=new Map(),motion=[];
 if(keys.has('hair'))motion.push('发梢');
 if(keys.has('skirt'))motion.push('裙摆');
 if(keys.has('cord')||keys.has('cordL')||keys.has('cordR'))motion.push('抽绳');
 const poses=Object.entries({...expressions,...gazes}).filter(([id])=>keys.has(id));
 if(poses.length){
  const head=rig.bones.get('Head').getWorldPosition(new T.Vector3());
  const span=T.MathUtils.clamp(s.height-head.y,.12*s.height,.32*s.height);
  const w=span*.78,d=Math.max(s.height,s.depth);
  const camera=new T.OrthographicCamera(-w,w,w*17/16,-w*17/16,.001*d,5*d);
  camera.position.set(head.x,head.y+.36*span,head.z+2*d);
  // Cache small stills only. No model or WebGL context survives the preview.
  renderer.setSize(256,272,false);
  for(const [id,label] of [['neutral','自然'],...poses]){
   if(id==='neutral')channels.reset();else channels.preview(id);
   frames.set(id,snapshot(renderer,scene,camera,'面部近景 · '+label));
  }
 }
 return {frames,motion};
}
function showPreview(box,imgs,slot,{frames,motion}={},angle=0){
 const group=document.createElement('div');group.className='hm-angles';
 let picker;
 const select=(i,pose='')=>{
  const image=pose?frames.get(pose):imgs[i];
  if(box.firstChild!==image)box.firstChild.replaceWith(image);
  box.classList.toggle('hm-closeup',!!pose);
  if(picker)picker.value=pose;
  [...group.children].forEach((v,k)=>v.setAttribute('aria-pressed',String(i===k)));
 };
 for(const [i,name] of ['正面','侧面','背面'].entries()){
  const b=document.createElement('button');b.type='button';b.textContent=name;b.onclick=()=>select(i);group.append(b);
 }
 if(frames?.size){
  picker=document.createElement('select');picker.className='hm-expression';
  picker.add(new Option('全身 · 三视图',''));picker.add(new Option('自然 · 近景','neutral'));
  const titles=[];
  for(const [title,options] of [['表情',expressions],['视线',gazes]]){
   const section=document.createElement('optgroup');section.label=title;
   for(const [id,label] of Object.entries(options))if(frames.has(id))section.append(new Option(label,id));
   if(section.childElementCount){titles.push(title);picker.append(section)}
  }
  const label=document.createElement('label');label.textContent='预览'+titles.join('与');label.append(picker);slot.append(label);
  picker.onchange=()=>select(picker.value?-1:0,picker.value);
 }
 if(motion?.length){
  const line=document.createElement('div');line.className='hm-dynamics';line.textContent='动态 · '+motion.join('、');slot.append(line);
 }
 box.replaceChildren(imgs[angle],group);select(angle);
}
async function preview(box,bytes,slot,stills){
 const id=String(++rid);box.dataset.job=id;
 const [{loadModel,disposeModel},{prepareRig},T,channels]=await Promise.all([
  import('./glb-model.mjs'),import('./mixamo.mjs'),import('./vendor/three.mjs'),
  slot?import('./avatar-channels.mjs').catch(()=>null):null
 ]);
 const {template,dimensions:s}=await loadModel(bytes,{bundledResident:true});
 let renderer;
 try{
  if(!(s.height>0&&Number.isFinite(s.height)))throw Error('模型高度无效，请检查缩放。');
  const valid=()=>box.isConnected&&box.dataset.job===id;
  if(!valid())return false;
  const scene=new T.Scene();
  scene.add(template);
  const camera=new T.OrthographicCamera(-.64,.64,.68,-.68,.01,20);
  camera.position.set(0,.55,4);camera.lookAt(0,.5,0);
  scene.add(new T.HemisphereLight(0xfffaf1,0xffedd6,1.86));
  const key=new T.DirectionalLight(0xfff8ea,2.08);key.position.set(2,4,4);scene.add(key);
  renderer=new T.WebGLRenderer({alpha:true,antialias:true});
  renderer.setSize(400,425,false);
  const frame=Math.max(s.height,s.width*1.07,s.depth*1.07);
  template.scale.setScalar(1.16/frame);template.position.y=.5-s.height*.58/frame;
  const imgs=[];
  for(const [a,label] of [[0,'正面'],[Math.PI/2,'侧面'],[Math.PI,'背面']]){
   template.rotation.y=a;imgs.push(snapshot(renderer,scene,camera,'角色预览 · '+label));
  }
  template.rotation.y=0;template.position.y=0;template.scale.setScalar(1);
  const rig=prepareRig(template);
  if(!Number.isFinite(rig.hip)||!Number.isFinite(rig.head)||rig.head<=rig.hip||rig.ankle>=rig.hip)throw Error('头部、骨盆与脚底高度异常，请用 Y 轴向上的直立姿势。');
  if(!valid())return false;
  let extra;
  if(channels)try{
   extra=closeups(T,renderer,scene,rig,s,channels.avatarChannels(template));
  }catch{ /* Preserve the three views if optional controls cannot be posed. */ }
  // For a comparison keep only the stills, never two live scenes.
  if(stills)stills.push(...imgs);
  else showPreview(box,imgs,slot,extra);
  return true;
 }finally{disposeModel(template);renderer?.dispose();renderer?.forceContextLoss()}
}
function cardMessage(d,msg,bad=false){
 const el=d.querySelector('.hm-message');el.textContent=msg;el.dataset.bad=String(bad);
}
async function imageData(f){
 if(!f)return '';
 if(!['image/png','image/jpeg','image/webp'].includes(f.type)||f.size>4*1024*1024)throw Error('头像请用 4 MiB 以内的 PNG、JPG 或 WebP。');
 const img=await createImageBitmap(f);
 try{const c=document.createElement('canvas');c.width=c.height=88;const s=Math.min(img.width,img.height);
 c.getContext('2d').drawImage(img,(img.width-s)/2,(img.height-s)/2,s,s,0,0,88,88);return c.toDataURL('image/jpeg',.82)}finally{img.close()}
}
const required=player=>'<h3>需要的东西</h3><ul><li>单个 <b>GLB 2.0 · ≤ 64 MiB</b>，网格、骨架和贴图一起导出。建议嵌入 PNG / JPG，不读取外置文件。</li><li>一套 Mixamo 人形骨架。保留 Hips、Spine、Head 和左右 Arm、ForeArm、Hand、UpLeg、Leg、Foot。支持 mixamorig: 前缀。</li><li>直立 T 姿或 A 姿，手和头须有蒙皮权重。'+
 (player?'可选 Blink、EyeBlinkLeft / Right、Smile。没有闭眼通道时用头部小动作，不要求额外眼睑贴图。</li><li>请导入完整着装的人形。玩家视角只使用模型本身的外观。':
 'Blink、Smile 等形态键可选。预览时可试用识别到的表情和视线，点「正面」回到全身。发梢、裙摆和抽绳若有对应形态键，会在屋内随动作摆动。</li><li>请先导入完整角色。独立套装和鞋子请在「自定义衣鞋」中按角色试穿和添加。')+'</li></ul>';
const tips='<h3>注意事项</h3><ul><li>Y 轴向上，正面朝 +Z，原点尽量在双脚之间。脚底自动贴地，身高可调 72%–104%，建议从 100% 或 87% 开始。</li><li>建议单人 10 万三角面内、材质不超过 8 个、贴图 2K。高面数和 8K 贴图会增加加载时间、显存与帧耗。</li><li>复用行走、坐卧动作及轻量避让。长发、宽袖和长裙仍可能穿插，请核对侧面、坐姿与闭眼效果。</li><li>仅保存在本机用户目录 WhaleLife / home-models，不上传第三方，不随插件打包。请只导入你有权使用的模型。</li></ul>';

const levels=['原版','常驻版','多人版','远景版'];
const levelInfo=(m,i)=>i===0?m:m.lods?.[i];
const lodMode=m=>m.lodAuto?'自动':levels[modelLevel(m)];
const lodButton=m=>button('精度 · '+lodMode(m).slice(0,2),'lod');
async function uploadModel(profile,meta,file){
 const header=new TextEncoder().encode(JSON.stringify(meta));
 const res=await fetch('./avatar?revision='+profile.revision+'&meta='+header.length,{method:'POST',headers:{'Content-Type':'model/gltf-binary'},body:new Blob([header,file]),signal:AbortSignal.timeout(90000)});
 const result=await res.json();
 if(!res.ok)throw Object.assign(Error(result.error||'保存失败'),{current:result.current});
 return result;
}
async function modelBytes(m,i,signal){
 const response=await fetch(m.id?avatarUrl(m,i):'./models/default.glb',{cache:'no-store',signal});
 if(!response.ok)throw Error(i?'此档无法读取，请选用原版或移除后重新添加。':'原版无法读取，请检查本机模型。');
 return response.arrayBuffer();
}
// Editing and onboarding use the selected model. Keep the original available if a
// local variant is missing or the browser cannot decode its geometry or textures.
async function activePreview(box,m,slot,signal){
 const level=modelLevel(m);
 const render=async i=>{
  const bytes=await modelBytes(m,i,signal);
  if(signal.aborted||!await preview(box,bytes,slot))return null;
  return i;
 };
 try{return await render(level)}
 catch(error){
  if(!level||signal.aborted)throw error;
  return render(0);
 }
}
// Manage the display files independently of any unsaved changes in the parent editor.
function precision(profile,updated,m){
 const d=modal('hm-lod','模型精度',
  '<header><div><h2>模型精度</h2><p class="hm-name"></p></div>'+button('完成','close')+'</header>'+
  '<div class="hm-lod-body"><div class="hm-preview"></div><div class="hm-levels">'+
  '<button type="button" class="hm-auto" data-do="lod-auto" role="switch" aria-label="自动精度" aria-describedby="hm-auto-hint"><b>自动精度</b><small id="hm-auto-hint"></small><span aria-hidden="true"></span></button>'+
  '<div class="hm-level-pick" role="group" aria-label="选择预览档位">'+levels.map((name,i)=>'<button type="button" data-level="'+i+'"><b>'+name+'</b><small></small></button>').join('')+'</div>'+
  '<div class="hm-lod-info"><label class="hm-lod-mode"><span>生成方式</span>'+
  '<select data-do="lod-mode" aria-describedby="hm-lod-detail"><option value="mesh">仅减面</option>'+
  '<option value="both">减面并精简贴图</option><option value="texture">仅精简贴图</option></select></label>'+
  '<strong></strong><p id="hm-lod-detail"></p></div>'+
  '<p class="hm-message" role="status"></p></div></div>'+
  '<footer>'+button('移除','lod-remove','hm-danger')+
  '<label class="hm-file"><span></span><input id="hm-lod-file" type="file" accept=".glb"></label>'+
  button('自动减面','lod-generate','hm-primary')+button('取消生成','lod-cancel')+
  button('放弃','lod-discard')+button('查看原版','lod-compare')+
  button('确认添加','lod-add','hm-primary')+button('应用','lod-select','hm-primary')+'</footer>');
 const box=d.querySelector('.hm-preview'),pick=d.querySelector('.hm-file'),fileInput=$('hm-lod-file');
 const tabs=[...d.querySelectorAll('[data-level]')],info=d.querySelector('.hm-lod-info');
 const auto=at(d,'lod-auto'),autoHint=auto.querySelector('small');
 const close=at(d,'close'),add=at(d,'lod-add'),select=at(d,'lod-select'),remove=at(d,'lod-remove');
 const generate=at(d,'lod-generate'),cancel=at(d,'lod-cancel'),discard=at(d,'lod-discard'),compare=at(d,'lod-compare');
 const mode=at(d,'lod-mode'),heading=info.querySelector('strong'),detail=info.querySelector('p');
 const targets=[100,70,45,25],edges=[0,2048,1024,512];
 const action={mesh:'自动减面',both:'减面并精简',texture:'精简贴图'};
 let size;
 function options(){
  const faces=mode.value==='texture'?'面数不变':'保留约 '+targets[level]+'% 三角面';
  const images=mode.value==='mesh'?'保留原图':'贴图长边 ≤ '+edges[level]+' px';
  generate.textContent=action[mode.value];
  detail.textContent=faces+' · '+images;
 }
 mode.onchange=options;
 const amount=n=>n>=1048576?(n/1048576).toFixed(2)+' MiB':n>=1024?(n/1024).toFixed(1)+' KiB':n+' B';
 const title=stats=>[levels[level],count(stats),size?amount(size):''].filter(Boolean).join(' · ');
 function report(){
  const {originalBytes,bytes,edge,changed,skipped,total}=file.summary;
  const delta=originalBytes-bytes;
  heading.textContent=levels[level]+' · '+(delta>0?'比原版小 '+amount(delta):delta<0?'比原版大 '+amount(-delta):'大小不变');
  const ratio=Number((file.stats.triangles*100/file.before.triangles).toFixed(1));
  const faces=file.stats.triangles===file.before.triangles?count(file.stats)+' · 面数不变':
   file.before.triangles.toLocaleString('zh-CN')+' → '+count(file.stats)+' · '+ratio+'%';
  const images=!total?'无贴图':!edge?'保留原图':(changed?'精简 '+changed+'/'+total+' 张贴图':'贴图未缩小')+
   (skipped?' · 跳过 '+skipped+' 张':changed?' · ≤ '+edge+' px':'');
  detail.textContent=[amount(originalBytes)+' → '+amount(bytes),faces,images].join('\n');
 }
 let level=modelLevel(m),file,job,writing=false,ready=false,generating=false;
 const extras=()=>levels.filter((_,i)=>i&&levelInfo(m,i)).length;
 const unavailable=()=>m.enabled===false||m.missing;
 const count=stats=>stats?.triangles?stats.triangles.toLocaleString('zh-CN')+' 三角面':'';
 function paint(msg='',error=false){
  d.querySelector('.hm-name').textContent=m.name;
  const current=modelLevel(m),active=!m.lodAuto&&level===current,entry=levelInfo(m,level);
  auto.setAttribute('aria-checked',String(!!m.lodAuto));
  auto.disabled=generating||!!unavailable()||!extras();
  autoHint.textContent=unavailable()?'角色暂不可用':!extras()?'先添加一个精度档':
   m.lodAuto?'随镜头远近和同屏人数切换':'按镜头远近和同屏人数选档';
  tabs.forEach((b,i)=>{
   b.setAttribute('aria-pressed',String(i===level));
   b.querySelector('small').textContent=i===level&&file?'待确认':i===level&&generating?'生成中':i===current?(m.lodAuto?'手动档':'已选用'):levelInfo(m,i)?(m.lodAuto?'可切换':'已添加'):unavailable()?'未添加':'可添加';
  });
  const reduced=file?.result;
  if(!reduced){zoom.remove();enlarge(false)}
  pick.hidden=!!entry||unavailable()||generating||!!reduced;
  generate.hidden=pick.hidden||!!file;
  mode.parentElement.hidden=generate.hidden;
  heading.hidden=!generate.hidden;
  if(!generate.hidden)options();
  else if(reduced)report();
  else{
   heading.textContent=title(entry?.stats||file?.stats);
   detail.textContent=unavailable()?(m.missing?'角色文件缺失，请重新导入原版。':'模型已停用，启用后可添加或切换精度。'):
    entry&&m.lodAuto?'近看用原版，换装和编辑预览'+levels[current]+'。':
    entry?'同一角色的住户共用此档。':
    file?'确认后检查与原版的兼容性，添加后'+(m.lodAuto?'可自动选用。':'可手动应用。'):
    '正在本机处理原版，取消后不保存。';
  }
  cancel.hidden=!generating;
  discard.hidden=compare.hidden=!reduced;
  pick.firstChild.textContent=file?'重新选择':'选择 GLB 文件';
  add.hidden=!file;
  remove.hidden=!level||!entry;
  select.hidden=!entry||unavailable();
  select.disabled=active||!!level&&!ready;
  select.textContent=(active?'已选用':m.lodAuto?'改用手动 · ':'应用')+levels[level];
  cardMessage(d,msg,error);
 }
 const zoom=document.createElement('button');
 zoom.type='button';zoom.dataset.do='lod-zoom';
 function enlarge(on){
  d.classList.toggle('hm-zoom',on);
  zoom.setAttribute('aria-pressed',String(on));
  zoom.textContent=on?'收起':'放大';
  zoom.setAttribute('aria-label',on?'收起模型对比':'放大模型对比');
  if(!on&&file?.result)zoom.focus({preventScroll:true});
 }
 zoom.onclick=()=>enlarge(!d.classList.contains('hm-zoom'));
 box.addEventListener('click',e=>{
  if(e.target.tagName==='CANVAS'&&file?.result&&!writing)zoom.click();
 });
 enlarge(false);
 function view(original){
  // The current angle persists across toggles and even while loading the original.
  const angle=Math.max(0,[...box.querySelectorAll('.hm-angles button')].findIndex(b=>b.getAttribute('aria-pressed')==='true'));
  showPreview(box,original?file.original:file.result,null,{},angle);
  box.append(zoom);
  box.dataset.compare=original?'original':'result';
  compare.setAttribute('aria-pressed',String(original));
  compare.textContent=original?'查看结果':'查看原版';
 }
 async function compareWithOriginal(){
  if(!file?.result||writing||compare.disabled)return;
  const original=box.dataset.compare!=='original';
  if(original&&!file.original){
   const signal=job.signal,frames=[];
   try{
    compare.disabled=add.disabled=true;
    cardMessage(d,'正在准备原版…');
    const bytes=await modelBytes(m,0,signal);
    if(signal.aborted||!await preview(box,bytes,null,frames)||signal.aborted)return;
    file.original=frames;
    cardMessage(d,'');
   }catch(e){
    if(!signal.aborted){enlarge(false);cardMessage(d,e.message||'原版暂时无法预览。',true)}
    return;
   }finally{if(!signal.aborted)compare.disabled=add.disabled=false}
  }
  view(original);
 }
 async function reduce(signal){
  box.innerHTML='<div class="hm-progress"><b role="status"></b><progress max="100" aria-label="精度档生成进度"></progress></div>';
  const title=box.querySelector('b'),bar=box.querySelector('progress');
  const onProgress=(percent,text)=>{
   if(signal.aborted)return;
   bar.value=percent;title.textContent=text+'　'+Math.round(bar.value)+'%';
  };
  onProgress(0,'准备生成');
  const {generateLod}=await import('./generate-lod.mjs');
  signal.throwIfAborted();
  const {file:data,stats,originalStats:before,summary}=await generateLod(m,level,{signal,onProgress,mode:mode.value});
  signal.throwIfAborted();
  onProgress(100,'准备预览');
  const result=[],bytes=await data.arrayBuffer();
  if(signal.aborted||!await preview(box,bytes,null,result)||signal.aborted)return;
  file={data,stats,before,result,summary};
  generating=false;view(false);paint();
  compare.focus({preventScroll:true});
 }
 async function show(i,msg='',error=false,f=null,make=false){
  if(writing)return;
  if(level!==i)mode.value='mesh';
  level=i;file=null;size=0;ready=false;generating=make;
  job?.abort();
  const controller=job=new AbortController(),signal=controller.signal;
  box.dataset.job='';box.textContent='';delete box.dataset.compare;
  add.disabled=compare.disabled=false;
  paint(msg,error);
  if(unavailable()){box.textContent=m.missing?'文件缺失':'已停用';return}
  if(make){
   cancel.focus({preventScroll:true});
   try{await reduce(signal)}
   catch(e){
    if(signal.aborted)return;
    void show(i,e.message||'未能生成，请重试或选择 GLB。',true);
    generate.focus({preventScroll:true});
   }
   return;
  }
  if(!levelInfo(m,i)&&!f){
   const hint=document.createElement('label');hint.htmlFor=fileInput.id;hint.className='hm-lod-empty';hint.textContent='导入 GLB · ≤64 MiB';box.append(hint);return;
  }
  try{
   box.textContent='准备预览…';
   if(f&&!/\.glb$/i.test(f.name))throw Error(formatError);
   if(f&&f.size>maxModelBytes)throw Error('角色文件超过 64 MiB。');
   const bytes=await (f?f.arrayBuffer():modelBytes(m,i,signal));
   if(signal.aborted)return;
   const stats=f?checkResident(new Uint8Array(bytes)):null;
   if(!await preview(box,bytes)||signal.aborted)return;
   ready=true;size=bytes.byteLength;
   if(f){file={data:f,stats};paint(f.name)}
   else{
    heading.textContent=title(levelInfo(m,i)?.stats);
    if(i)select.disabled=!m.lodAuto&&i===modelLevel(m);
   }
  }catch(e){
   if(signal.aborted)return;
   box.textContent='无法预览';
   if(i)select.disabled=true;
   cardMessage(d,e.message||'请检查模型与贴图。',true);
  }
 }
 async function save(op){
  if(writing)return;
  const id=m.id;
  if(d.classList.contains('hm-zoom'))enlarge(false);
  writing=true;d.inert=true;
  cardMessage(d,op==='lod-add'?'正在检查骨架、绑定与表情…':'正在保存…');
  let next,msg,conflict=false;
  try{
   next=op==='lod-add'?await uploadModel(profile,{op,id,level},file.data):
    await request('household',{op,id,revision:profile.revision,...(op==='lod-auto'?{enabled:!m.lodAuto}:{level})});
   msg=op==='lod-auto'?(m.lodAuto?'已恢复手动 · '+levels[modelLevel(m)]:'已开启自动精度。'):
    op==='lod-add'?'已添加'+levels[level]+(m.lodAuto?'，可自动选用。':'，当前仍选用'+levels[modelLevel(m)]+'。'):
    op==='lod-remove'?'已移除'+levels[level]+'。'+removalHint(true):
    '已选用'+levels[level]+'，可回到房间查看。';
  }catch(e){
   if(!e.current){
    cardMessage(d,e.name==='TimeoutError'||e instanceof TypeError?'未收到保存结果，请重新打开设置核对。':e.message,true);return;
   }
   next=e.current;conflict=true;msg='另一窗口已更新设置，请核对后重试。';
  }finally{
   writing=false;d.inert=false;
   if(op==='lod-auto')auto.focus({preventScroll:true});
  }
  const model=next.models.find(item=>item.id===id);
  if(!model){d.close();updated(next,'该角色已被移除。');return}
  profile=next;m=model;
  updated(next,msg);
  if(conflict||op==='lod-remove')void show(conflict?level:modelLevel(m),msg,conflict);
  else if(op==='lod-auto')paint(file&&!file.result?file.data.name:msg);
  else{
   if(file?.result){
    size=file.data.size;
    if(box.dataset.compare==='original')view(false);
    delete box.dataset.compare;ready=true;
   }
   file=null;paint(msg);
  }
 }
 tabs.forEach((b,i)=>b.onclick=()=>{if(i!==level||!generating&&!box.querySelector('canvas'))void show(i)});
 generate.onclick=()=>{if(level&&!levelInfo(m,level)&&!unavailable()&&!generating)void show(level,'',false,null,true)};
 cancel.onclick=discard.onclick=()=>{void show(level);generate.focus({preventScroll:true})};
 compare.onclick=()=>void compareWithOriginal();
 fileInput.onchange=()=>{const f=fileInput.files[0];fileInput.value='';if(f)void show(level,'',false,f)};
 auto.onclick=()=>void save('lod-auto');
 add.onclick=()=>{if(file)void save('lod-add')};
 select.onclick=()=>void save('lod-select');
 function removalHint(done){
  const tense=done?'已':'将';
  if(m.lodAuto&&extras()===1)return tense+'关闭自动精度，恢复原版。';
  return m.lod===level?(m.lodAuto?'手动档'+tense+'恢复原版，自动精度保持开启。':tense+'切回原版。'):'';
 }
 remove.onclick=()=>{
  const confirm=modal('hm-confirm','移除精度档','<h2>移除'+levels[level]+'模型？</h2><p>'+
   removalHint()+'仅移除本机的这一档副本，角色资料、住户分配和衣柜都会保留。</p><footer>'+button('取消','cancel')+button('确认移除','confirm','hm-danger')+'</footer>');
  at(confirm,'cancel').onclick=()=>confirm.close();
  at(confirm,'confirm').onclick=()=>{confirm.close();void save('lod-remove')};
 };
 d.oncancel=e=>{
  if(writing)e.preventDefault();
  else if(d.classList.contains('hm-zoom')){e.preventDefault();enlarge(false)}
 };
 d.onclose=()=>job?.abort();
 close.onclick=()=>d.close();
 void show(level);
}
export function addPlayerModel(profile,updated){
 editor(profile,updated,null,true);
}
function editor(profile,updated,record=null,player=false){
 const editing=!!record,title=player?'导入玩家形象':editing?'编辑模型':'添加模型';
 const d=modal('hm-editor',title,'<header><div><div class="hm-eye">'+(player?'玩家形象':'住户造型')+'　 /　'+(editing?'本地角色':'自定义导入')+'</div><h2>'+title+'</h2></div>'+button('取消','cancel')+'</header>'+
 '<div class="hm-columns"><form><div class="hm-upload"><div class="hm-preview">选择文件后<br>在这里预览</div><div>'+(editing?button('模型精度','lod'):'<label class="hm-file">选择 GLB 文件<input id="hm-file" type="file" accept=".glb"></label>')+'<div class="hm-meta">自包含 GLB · 最大 64 MiB</div></div></div>'+
 '<label>角色名称 <em>必填</em><input name="title" required maxlength="32" placeholder="给角色起个名字" value="'+esc(record?.name)+'"></label>'+
 (editing?'':'<label>分配给 <em>必选</em><select name="role"><option value="primary">主住户</option><option value="companion">同住者</option><option value="">仅加入角色库</option></select></label>')+
 '<label>身高比例　<output></output><input name="height" type="range" min="72" max="104" value="'+Math.round(100*(record?.height||1))+'"></label>'+
 '<details '+(editing?'open':'')+'><summary>选填 · 头像、简介和对话人格</summary><label>头像<input name="portrait" type="file" accept="image/png,image/jpeg,image/webp"></label><label>简介<input name="note" maxlength="140" value="'+esc(record?.note)+'"></label><label>关联人格标识<input name="persona" maxlength="96" placeholder="留空沿用实例当前设置" value="'+esc(record?.persona)+'"></label><p>填写后仅匹配的人格能查询该住户状态。同住者需与已配对人格一致，不会自动切换宿主人格。</p></details>'+
 '</form><section>'+required(player)+tips+'</section></div><footer><span class="hm-message" role="status"></span>'+button(editing?'保存修改':'保存并应用','submit','hm-primary')+'</footer>');
 const form=d.querySelector('form'),fields=form.elements,box=d.querySelector('.hm-preview'),meta=d.querySelector('.hm-meta'),submit=at(d,'submit');
 const slot=player?null:document.createElement('div');
 if(slot){slot.className='hm-channels';meta.after(slot)}
 if(player){
  // Keep both household assignments untouched, even after a revision conflict.
  fields.role.value='';fields.role.closest('label').hidden=true;
  fields.height.closest('label').hidden=true;form.querySelector('details').hidden=true;
  at(d,'submit').textContent='加入角色库并使用';
  d.querySelector('section').innerHTML=required(player)+
   tips.replace('脚底自动贴地，身高可调 72%–104%，建议从 100% 或 87% 开始。','可在「玩家形象」中调节眼睛高度。').replace('复用行走、坐卧动作及轻量避让。长发、宽袖和长裙仍可能穿插，请核对侧面、坐姿与闭眼效果。','第一视角隐藏头部，低头可以看见身体。宽袖、长裙或复杂发饰可能发生穿插。');
 }
 const range=()=>form.querySelector('output').textContent=fields.height.value+'%  ·  约 '+Math.round(fields.height.value*1.48)+' cm';
 range();if(!editing)fields.role.onchange=()=>{fields.height.value=fields.role.value==='companion'?87:100;range()};
 fields.height.oninput=range;
 let file,seq=0,saving=false,refresh;
 submit.disabled=!editing;
 at(d,'cancel').onclick=()=>d.close();
 d.oncancel=e=>{if(saving)e.preventDefault()};
 if(editing){
  let job,fallback;
  const describe=()=>{
   const title=levels[modelLevel(record)];
   meta.textContent=fallback?title+'不可用，已预览原版。':(record.lodAuto?'自动 · 预览':'')+title+' · '+record.name;
  };
  const render=()=>{
   job?.abort();
   const controller=job=new AbortController(),level=modelLevel(record);
   fallback=false;describe();
   slot.replaceChildren();box.dataset.job='';box.classList.remove('hm-closeup');
   box.textContent=record.missing?'文件缺失':record.enabled===false?'已停用':'准备预览…';
   if(!record.missing&&record.enabled!==false)void activePreview(box,record,slot,controller.signal)
    .then(actual=>{if(!controller.signal.aborted&&actual===0&&level){fallback=true;describe()}})
    .catch(()=>{if(!controller.signal.aborted)box.textContent='无法预览'});
  };
  refresh=(next,msg)=>{
   const row=next.models.find(r=>r.id===record.id);
   updated(next,msg);profile=next;
   if(!row){d.close();return}
   const changed=modelLevel(row)!==modelLevel(record)||row.enabled!==record.enabled||row.missing!==record.missing||row.name!==record.name||row.lods?.[row.lod]?.hash!==record.lods?.[record.lod]?.hash;
   const modeChanged=!!row.lodAuto!==!!record.lodAuto;
   record=row;
   if(changed)render();
   else if(modeChanged)describe();
  };
  at(d,'lod').onclick=()=>precision(profile,refresh,record);
  d.onclose=()=>job?.abort();
  render();
 }else $('hm-file').onchange=async e=>{
  const f=e.target.files[0];e.target.value='';if(!f)return;
  const job=++seq;file=null;submit.disabled=true;box.dataset.job='';box.textContent='校验中…';meta.textContent=f.name;
  box.classList.remove('hm-closeup');slot?.replaceChildren();
  cardMessage(d,'正在检查骨架、蒙皮与贴图…');
  try{
   if(!/\.glb$/i.test(f.name))throw Error(formatError);
   if(f.size>maxModelBytes)throw Error('角色文件超过 64 MiB。');
   const bytes=await f.arrayBuffer();if(job!==seq)return;
   const info=checkResident(new Uint8Array(bytes));
   if(!await preview(box,bytes,slot)||job!==seq||!d.open)return;
   if(!fields.title.value.trim()||fields.title.value===fields.title.dataset.from)fields.title.value=fields.title.dataset.from=f.name.replace(/\.glb$/i,'').slice(0,32);
   meta.textContent=(f.size/1048576).toFixed(1)+' MiB · '+info.joints+' 关节\n'+info.triangles.toLocaleString()+' 三角面 · '+info.materials+' 材质';
   file=f;submit.disabled=false;
   cardMessage(d,info.triangles>100000||info.materials>8?'校验通过，模型较复杂，建议先检查运行流畅度。':'骨架和预览检查通过');
  }catch(error){if(job===seq){box.textContent='未通过';cardMessage(d,error.message||'无法解码模型，请检查贴图与骨架。',true)}}
 };
 form.onsubmit=e=>{e.preventDefault();submit.click()};
 submit.onclick=async()=>{
  if(saving||!form.reportValidity()||!editing&&!file)return;
  saving=true;submit.disabled=at(d,'cancel').disabled=true;form.inert=true;
  try{
   const name=fields.title.value.trim();if(!name)throw Error('请填写角色名称。');
   const meta={name,note:fields.note.value,persona:fields.persona.value,height:Number(fields.height.value)/100,
    portrait:fields.portrait.files[0]?await imageData(fields.portrait.files[0]):record?.portrait||''};
   let result;
   if(editing)result=await request('household',{...meta,id:record.id,revision:profile.revision,op:'edit'});
   else result=await uploadModel(profile,{...meta,role:player?'':fields.role.value},file);
   d.close();
   if(player){
    const ids=new Set(profile.models.filter(m=>!m.missing).map(m=>m.id));
    const added=result.models.find(m=>!m.missing&&!ids.has(m.id));
    notifyHousehold(result.revision);updated(result,added?.id);
   }else if(!editing&&result.models.length===profile.models.length){
    updated(result,'原版已修复，沿用已有角色资料和住户分配。');
   }else updated(result,'已保存「'+name+'」');
  }catch(e){
   if(editing&&e.current)refresh(e.current,e.message);
   else if(e.current){profile=e.current;updated(profile,player?null:e.message)}
   cardMessage(d,e.message,true);
  }finally{saving=false;form.inert=false;submit.disabled=at(d,'cancel').disabled=false}
 };
}
export function firstRun(){
 return new Promise(resolve=>{
  const choose=async()=>{
   const d=modal('hm-choice','选择或添加模型','<div class="hm-eye">初次见面　 02 / 02</div><h2>选择或添加模型</h2><p>选好主住户就能进屋，之后也可以在设置里更换。</p>'+
    '<div class="hm-options"><div class="hm-selected"><div class="hm-preview">正在准备大肥鱼…</div><strong></strong><small></small></div><div class="hm-other"><h3>使用自己的角色</h3><p>可以为主住户或同住者导入完整的 Mixamo 角色。</p>'+button('＋ 添加自定义模型','add')+'<p class="hm-status"></p></div></div><p class="hm-message" role="status"></p><footer>'+button('上一步','back')+button('使用默认角色开始','start','hm-primary')+'</footer>',true);
   let profile,job;
   d.onclose=()=>job?.abort();
   const start=at(d,'start'),add=at(d,'add'),box=d.querySelector('.hm-preview');
   const update=c=>{
    profile=c;
    const m=c.models.find(m=>m.id===c.avatar)||fish;
    d.querySelector('strong').textContent=m.name;
    d.querySelector('small').textContent=(m.id?'自定义':'内置默认')+' · 主住户  ✓';
    d.querySelector('.hm-status').textContent=c.path?'同住者已选好，可在屋内邀请来访。':'也可稍后在「设置 → 住户造型」添加。';
    start.textContent=m.id?'使用所选角色开始':'使用默认角色开始';
    box.dataset.job='';box.textContent='正在准备预览…';
    job?.abort();job=new AbortController();
    void activePreview(box,m,null,job.signal).then(actual=>{
     if(profile===c&&modelLevel(m)&&actual===0)d.querySelector('small').textContent='选用档不可用，已预览原版';
    }).catch(()=>{if(profile===c)box.innerHTML=emblem});
   };
   start.disabled=add.disabled=true;
   at(d,'back').onclick=()=>{d.close();guide(choose)};
   try{update(await request('household'));start.disabled=add.disabled=false}catch(e){cardMessage(d,e.message,true)}
   add.onclick=()=>editor(profile,update);
   start.onclick=async()=>{
    d.inert=true;
    try{const c=await request('household',{op:'begin',revision:profile.revision});notifyHousehold(c.revision);d.close();resolve()}
    catch(e){if(e.current)update(e.current);cardMessage(d,e.message,true);d.inert=false}
   };
  };
  guide(choose);
 });
}
export function manageModels(value,adopt){
 let profile=value;
 function done(c,msg){adopt(c);notifyHousehold(c.revision);$('hm-message').textContent=msg}
 async function mutate(cmd,msg){
  if(!profile)return;
  try{done(await request('household',{...cmd,revision:profile.revision}),msg)}
  catch(e){if(e.current)adopt(e.current);$('hm-message').textContent=e.message}
 }
 function refresh(c){
  profile=c;if(!c)return;
  const all=[fish,...c.models];
  $('hm-count').textContent=all.length;
  $('hm-roles').innerHTML=[['主住户',c.avatar,c.primaryScale||1,'主卧'],['同住者',c.path,c.scale,c.mode==='home'?'客房 · 常驻':'按邀请做客']].map(([role,id,size,room])=>{
   const m=all.find(x=>x.id===id)||fish;
   return '<div>'+one(m)+'<div><small><span>'+role+'</span><span class="hm-divider">　·　</span><span class="hm-room">'+room+'</span></small><strong>'+esc(m.name)+'</strong></div><span>'+Math.round(size*100)+'%</span></div>';
  }).join('');
  const rows=$('hm-rows');rows.replaceChildren();
  for(const m of all){
   const r=document.createElement('div');r.className='hm-row';r.dataset.key=m.id||'default';
   r.innerHTML=one(m)+'<div class="hm-about"><strong>'+esc(m.name)+'</strong><small>'+(m.id?(m.missing?'文件缺失':m.enabled===false?'已停用':'自定义导入'):'内置默认 · 受保护')+esc(m.note?'　'+m.note:'')+'</small></div><div class="hm-actions">'+
    (m.enabled!==false?button(c.avatar===m.id?'✓ 主住户':'设为主住户','main')+button(c.path===m.id?'✓ 同住者':'设为同住者','guest'):'')+
    (m.id?button('编辑','edit')+button(m.enabled===false?'启用':'停用','enable')+button('删除','remove','hm-danger'):'')+'</div>';
   if(m.id){
    r.querySelector('.hm-actions').insertAdjacentHTML('beforebegin',lodButton(m));
    const opener=at(r,'lod');
    opener.setAttribute('aria-label','模型精度 · '+lodMode(m));
    opener.onclick=()=>precision(c,done,m);
   }
   rows.append(r);
   for(const [op,primary] of [['main',true],['guest',false]]){
    const b=at(r,op);if(!b)continue;
    b.disabled=m.id===(primary?c.avatar:c.path);
    b.onclick=()=>mutate({op:'model',primary,path:m.id},'已更新'+(primary?'主住户':'同住者')+'，日程与精力保持不变。');
   }
   if(!m.id)continue;
   at(r,'edit').onclick=()=>editor(c,done,m);
   at(r,'enable').disabled=!!m.missing;
   at(r,'enable').onclick=()=>mutate({op:'enable',id:m.id,enabled:m.enabled===false},m.enabled===false?'已启用，可重新分配。':'已停用，原使用位置已回退到大肥鱼。');
   at(r,'remove').onclick=()=>{
    const d=modal('hm-confirm','删除模型','<h2>删除「'+esc(m.name)+'」？</h2><p>将删除本机模型的所有精度副本及其独立衣柜中的自定义衣鞋。正在使用它的住户会切回大肥鱼，保留日程、精力和房屋存档。不会删除导入前的原始文件。</p><footer>'+button('取消','cancel')+button('确认删除','confirm','hm-danger')+'</footer>');
    at(d,'cancel').onclick=()=>d.close();at(d,'confirm').onclick=()=>{d.close();void mutate({op:'delete',id:m.id},'本机模型已删除。')};
   };
  }
 }
 $('hm-add').onclick=()=>editor(profile,done);
 $('hm-help').onclick=()=>guide();
 refresh(value);
 if(typeof BroadcastChannel==='function'){
  const bc=new BroadcastChannel('whalelife-home-household-v1');
  bc.onmessage=e=>{if(e.data?.revision>profile?.revision)void request('household').then(adopt).catch(()=>{})};
  addEventListener('pagehide',()=>bc.close(),{once:true});
 }
 return {refresh};
}
