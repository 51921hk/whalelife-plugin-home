/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {roomAt} from './resident-path.mjs';
import {workSurface} from './resident-anchor.mjs';
import {itemPlan,mirrorRoom} from './routine-items.mjs';
export {shoeForHabit} from './routine-items.mjs';

export const habitNames={wash:'早晚洗漱',groom:'镜前梳理',bathroom:'去卫生间',shoes:'玄关换鞋',entryMirror:'卫生间镜前整理仪容'};
export const habitRooms={wash:'卫生间',groom:'卫生间',bathroom:'卫生间',shoes:'玄关',entryMirror:'卫生间'};
const washstand=/洗漱台|洗手台|洗脸台|洗面台|台上盆|洗手盆|面盆|盥洗台/;
export function habitFurniture(objects){
 const find=(area,re)=>objects.find(o=>roomAt(o.x,o.z)===area&&re.test(o.name));
 const basin=find('bath',washstand)||find('utility',washstand);
 // The saved bathroom vanity includes the wall glass in the same GLB.
 const glass=find('bath',/洗漱台/)||find('bath',/镜柜|浴室镜|梳妆镜|挂镜|镜子|壁镜/);
 return {basin,glass,wc:find('bath',/马桶|坐便/),
  shoe:find('foyer',/换鞋凳/)||find('foyer',/鞋柜|鞋衣柜/)};
}
export function habitOptions(objects){
 const f=habitFurniture(objects),out=[];
 if(f.basin)out.push('wash');
 if(f.glass)out.push('groom','entryMirror');
 if(f.wc)out.push('bathroom');
 if(f.shoe)out.push('shoes');
 return out;
}
// Use the real surface and its facing when selecting a reachable anchor.
export function habitTarget(kind,label,objects,token){
 const f=habitFurniture(objects);
 label=mirrorRoom(kind,label);
 function at(k,o,title,wait){
  const room=roomAt(o.x,o.z);
  const roomName=room==='bath'?'卫生间':room==='foyer'?'玄关':'盥洗室';
  return {kind:k,room,place:roomName,pose:'idle',label:title,activityToken:token,
   x:o.x,z:o.z,yaw:o.yaw+Math.PI,lookAt:{x:o.x,z:o.z},
   worktop:workSurface(o,objects),mirror:o===f.glass,wait,habit:true};
 }
 const steps=[];
 if(kind==='bathroom'){
  if(!f.wc)return;
  steps.push(at(kind,f.wc,'去卫生间',9));
  if(f.basin)steps.push(at('wash',f.basin,'洗净双手',4));
  steps.push({kind:'bathExit',room:'dining',place:'餐厅',label,pose:'idle',yaw:0,x:9.47,z:4.95,activityToken:token,habit:true});
 }else if(kind==='wash'||kind==='groom'){
  if(kind==='wash'&&f.basin)steps.push(at(kind,f.basin,'在台盆前洗漱',6));
  if(f.glass)steps.push(at('groom',f.glass,label,0));
 }else if(kind==='shoes'&&f.shoe){
  steps.push(at(kind,f.shoe,'在换鞋凳旁换鞋',4));
 }else if(kind==='entryMirror'&&f.glass)steps.push(at(kind,f.glass,label,0));
 if(!steps.length)return;
 const last=steps.pop();return {...last,label,before:steps,habitKind:kind};
}
export function habitStops(dest,wear){
 let current=wear;
 const targets=[...(dest.before||[]),{...dest,before:undefined}];
 // Split the actual action budget over intermediate fixtures. The last
 // waypoint receives only the unspent balance, never a full second wait.
 if(dest.dwell&&targets.length>1){
  const last=targets.at(-1);
  if(dest.habitKind==='bathroom'){
   const basin=targets.length>2?Math.round(dest.dwell*.28):0;
   targets[0].wait=dest.dwell-basin;
   if(basin)targets[1].wait=basin;
   last.spent=dest.dwell;
  }else if(dest.habitKind==='wash'){
   last.spent=targets[0].wait=Math.round(dest.dwell*.58);
  }
 }
 return targets.map(target=>{
  const next={...current};
  if(target.kind==='shoes'){
   const plan=target.wearPlan||itemPlan('shoes',target.label,current.shoe);
   if(plan.action==='wear'&&!(current.shoeUntil>Date.now()/1000))next.shoe=plan.item;
   target.adjustShoes=next.shoe===current.shoe;
  }
  const step={target,wear:current,next,pause:target.wait||0};
  current=next;return step;
 });
}

