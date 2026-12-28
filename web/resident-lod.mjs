/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {avatarUrl,modelLevel} from './model-rules.mjs';
import {precisionBand,precisionUrls,bestLevel,switchDelay,sharedLodReads} from './precision-policy.mjs';
import {loadModel,disposeModel} from './glb-model.mjs';
import {modelBytes} from './model-cache.mjs';
import {prepareRig} from './mixamo.mjs';
import {groundBounce} from './resident-ground.mjs';
import {hairEnvelope} from './resident-contact.mjs';

const readVariant=sharedLodReads((url,signal)=>modelBytes(url,{resident:true,signal}));

// Another window may change precision while this room is live. The first
// skeleton remains the animation/contact driver, with the original clothing,
// phone and gesture clocks. Only one replacement skin is retained at a time.
export function watchPrecision({row,level,fault,guest,template,anatomy,clothing,unit,stage,current,redraw,refreshShadows}){
 const original=avatarUrl(row,level),key=guest?'guestLod':'residentLod';
 const meshes=[],channels=new Map(),notice=document.getElementById('resident-model-status');
 template.traverse(m=>{
  if(!m.isMesh)return;
  meshes.push([m,m.visible]);
  for(const [name,index] of Object.entries(m.morphTargetDictionary||{})){
   if(!channels.has(name))channels.set(name,[m.morphTargetInfluences,index]);
  }
 });
 let automatic=row.lodAuto===true,urls=precisionUrls(row),active=original,shown=level;
 let requested=automatic?active:avatarUrl(row),pending,replacement,warning,timer,band,eyeView;
 const failed=new Set();
 if(fault)failed.add(urls[fault]);
 const status=text=>{
  if(notice&&(text||notice.textContent===warning))notice.textContent=text;
  warning=text;
 };
 stage.dataset[key]=String(level);
 if(fault||original!==requested)status('所选精度无法加载，已使用原版。');

 function bind(root){
  // A lower-detail haircut can change the bounding box. Keep the initial
  // foot origin and body scale instead of normalising the new bounds again.
  const offset=template.children[0].position;
  root.children[0].position.copy(offset);
  root.children[0].scale.multiplyScalar(unit);
  const next=prepareRig(root),links=[],weights=[];
  for(const [name,to] of next.bones){
   const from=anatomy.bones.get(name);
   if(!from)throw Error('缺少对应关节');
   links.push([from,to]);
  }
  clothing.bindSkin(root);
  root.traverse(m=>{
   if(!m.isMesh)return;
   m.castShadow=false;
   for(const mat of [].concat(m.material))groundBounce(mat);
   for(const [name,i] of Object.entries(m.morphTargetDictionary||{})){
    const slot=channels.get(name);
    if(slot)weights.push([...slot,m.morphTargetInfluences,i]);
   }
  });
  const backrest=hairEnvelope(root);
  root.scale.copy(template.scale);
  return {root,pose(seat,mix){
   for(const [from,to] of links){
    to.position.copy(from.position);to.quaternion.copy(from.quaternion);to.scale.copy(from.scale);
   }
   for(const [from,j,to,i] of weights)to[i]=from[j];
   backrest(seat,mix);
  }};
 }
 function cancel(){
  clearTimeout(timer);timer=undefined;
  pending?.abort();pending=null;
  requested=active;
 }
 function pause(){
  if(!automatic)return;
  if(timer!==undefined||pending)cancel();
  band=undefined;
 }
 function frame(span,eye,duo,photo){
  if(!automatic)return;
  if(!span){pause();return}
  band=precisionBand(span,eye,eye===eyeView?band:undefined);
  eyeView=eye;
  const target=photo?0:bestLevel(band,duo,urls,failed);
  const url=urls[target];
  if(failed.has(url)){
   if(timer!==undefined||pending)cancel();
   return;
  }
  if(requested===url)return;
  request(target,switchDelay(shown,target));
 }
 function request(target,delay=0){
  cancel();
  const url=urls[target];
  status('');
  if(active===url){shown=target;stage.dataset[key]=String(shown);return}
  requested=url;
  // Use a single timer, not a frame counter. Static or reduced-motion rooms
  // can stop drawing entirely once the camera comes to rest.
  if(!delay)void switchTo(url,target);
  else timer=setTimeout(()=>{
   timer=undefined;
   if(document.hidden){cancel();return}
   void switchTo(url,target);
  },delay);
 }
 async function switchTo(url,target){
  const job=pending=new AbortController();
  let root;
  try{
   let next;
   if(url!==original){
    const signal=AbortSignal.any([job.signal,AbortSignal.timeout(60000)]);
    const bytes=await readVariant(url,signal);
    signal.throwIfAborted();
    root=(await loadModel(bytes,{bundledResident:true})).template;
    signal.throwIfAborted();
    next=bind(root);
   }
   if(job.signal.aborted)return;
   const previous=replacement;
   if(next){template.parent.add(next.root);root=null}
   replacement=next;active=url;shown=target;
   for(const [m,visible] of meshes)m.visible=!next&&visible;
   stage.dataset[key]=String(target);
   if(previous){previous.root.removeFromParent();disposeModel(previous.root)}
   refreshShadows();redraw();
  }catch{
   if(!job.signal.aborted){
    // A missing file must not turn every animation frame into a retry.
    // A newly imported hash or re-enabling auto allows a fresh attempt.
    if(automatic){failed.add(url);requested=active;redraw()}
    status('模型精度切换失败，已保留当前外观。请在模型管理中检查文件。');
   }
  }finally{
   if(root)disposeModel(root);
   if(pending===job)pending=null;
  }
 }
 function update(cfg){
  if(!cfg||row.id!==(guest?cfg.path:cfg.avatar))return;
  const model=cfg.models.find(m=>m.id===row.id&&m.enabled!==false);
  if(!model)return;
  const next=precisionUrls(model),auto=model.lodAuto===true;
  const changed=next.some((url,i)=>urls[i]!==url);
  if(auto===automatic&&!changed&&(auto||requested===avatarUrl(model)))return;
  cancel();urls=next;automatic=auto;band=undefined;failed.clear();status('');
  if(!auto)request(modelLevel(model));
  else redraw();
 }
 const adopt=e=>update(e.detail);
 document.addEventListener('home:household-updated',adopt);
 window.addEventListener('home:suspend',pause);
 window.addEventListener('home:retire',()=>{
  cancel();document.removeEventListener('home:household-updated',adopt);
  window.removeEventListener('home:suspend',pause);
 },{once:true});
 update(current?.());
 return {get automatic(){return automatic},frame,pause,pose(seat,mix){replacement?.pose(seat,mix)}};
}
