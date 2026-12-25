/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {seatTarget,seatType} from './resident-activity.mjs';
import {roomAt} from './resident-path.mjs';
import {distance,reserve,sweptDistance} from './roommates.mjs';
import {gardenRoute} from './garden-life.mjs';

export function playerTable(name=''){
 return !seatType(name)&&/桌|茶几|餐台|书台|(?:table|desk)\b/i.test(name)&&
  !/桌[布垫旗面灯脚上]|台灯|桌子上|摆件|餐垫|桌花|桌牌|cloth|lamp|plant|mat\b/i.test(name);
}
export function seatWithPlayer(owner,goal,life,objects,others,player){
 if(!player)return reserve(owner,goal,life,objects,others);
 const claimed=[...others,player];
 const result=reserve(owner,goal,life,objects,claimed);
 if(result||goal?.kind!=='sofa'||!player.sharedSeat||goal.support?.id!==player.support.id)return result;
 return reserve(owner==='roommate'?'primary':'roommate',goal,life,objects,claimed);
}
function candidates(objects,item,start){
 if(!playerTable(item.name))return [item];
 const tea=/茶几|coffee/i.test(item.name);
 const room=roomAt(item.x,item.z);
 const rank=o=>distance(item,o)+.18*distance(start,o)+(tea&&seatType(o.name)!=='sofa'?1:0);
 return objects.filter(o=>seatType(o.name)&&roomAt(o.x,o.z)===room&&distance(o,item)<=Math.min(3.1,Math.max(item.w,item.d)*.5+1.22))
  .sort((a,b)=>rank(a)-rank(b));
}
// Face a place setting on the long side. Looking at the table centre
// directly would put a centrepiece between the player and the other chair.
function chairFacing(chair,table){
 const dx=chair.x-table.x,dz=chair.z-table.z;
 const u=dx*table.c+dz*table.s,v=dz*table.c-dx*table.s;
 if(Math.abs(u)>table.w/2&&Math.abs(v)>table.d/2)return Math.atan2(-dx,-dz);
 const axis=table.w>=table.d,half=(axis?table.w:table.d)*.5;
 const along=Math.max(-half,Math.min(half,axis?u:v));
 const x=table.x+(axis?table.c:-table.s)*along,z=table.z+(axis?table.s:table.c)*along;
 return Math.atan2(x-chair.x,z-chair.z);
}
export const clearTransfer=(a,b,people)=>people.every(p=>sweptDistance(a,b,p,p)>=.56);
function pathTo(nav,start,goal,people){
 let avoid;
 for(let i=0;i<=people.length;i++){
  const path=gardenRoute(start,goal,nav,avoid);
  if(!path?.length||distance(path.at(-1),goal.anchor)>.01)return null;
  let a=start,block;
  for(const b of path){
   if(!nav.safe(a,b))return null;
   block=people.find(p=>sweptDistance(a,b,p,p)<Math.min(.56,distance(a,p)-.0001));
   if(block)break;
   a=b;
  }
  if(!block)return path;
  if(avoid&&distance(avoid,block)<.001)break;
  avoid={x:block.x,z:block.z,radius:.61};
 }
 return null;
}
// A table is a search origin, never a support. Do not substitute another
// chair for an explicit chair click. Keep the selected seat until standing.
export function seatPlan(space,start,id,people,claims,surface){
 const {objects,nav}=space,item=objects.find(o=>o.id===id);
 if(!item)return {error:'家具已移动或移除，请重新选择。'};
 const table=playerTable(item.name);
 let occupied=false;
 for(const chair of candidates(objects,item,start)){
  let goal=seatTarget(objects,chair.id);
  if(!goal)continue;
  if(goal.kind==='seat'){
   const desk=table?item:objects.filter(o=>playerTable(o.name)&&roomAt(o.x,o.z)===goal.room&&
    distance(chair,o)<Math.max(o.w,o.d)/2+.92).sort((a,b)=>distance(chair,a)-distance(chair,b))[0];
   const yaw=desk?chairFacing(chair,desk):goal.yaw,edge=Math.max(.015,chair.d*.5-.305);
   goal={...goal,yaw,x:chair.x+Math.sin(yaw)*edge,z:chair.z+Math.cos(yaw)*edge};
  }
  for(const side of goal.kind==='sofa'&&chair.w>=2.1?['roommate','primary']:['primary']){
   const seat=reserve(side,goal,{},objects,claims);
   if(!seat){occupied=true;continue}
   for(const target of nav.poses(seat)){
    if(!clearTransfer(target.anchor,target,people))continue;
    const path=pathTo(nav,start,target,people);
    if(!path)continue;
    const hit=surface?.(target.x,target.z,undefined,chair.id)?.y;
    const y=hit>chair.y+.1&&hit<chair.y+.82?hit:chair.y+(chair.h<.57?chair.h:chair.h*.48);
    return {target,path,y,table};
   }
  }
 }
 return {error:table?'桌边没有能走到的空座，请换张桌子或点选椅子。':occupied?'这个座位已经有人了，请换一个。':'座位旁没有安全通道，请移开挡路物或稍后再试。'};
}

// If a moving NPC has just entered the clearance disk, the only safe
// direction is out. Never allow a crossing, even between samples.
function clearStep(a,b,people){
 return people.every(p=>{
  const d=distance(a,p);
  return d>=.56?sweptDistance(a,b,p,p)>=.56:
   distance(b,p)>d&&sweptDistance(a,b,p,p)>=d-1e-8;
 });
}
const smooth=t=>t*t*(3-2*t);
const facing=(a,b)=>Math.atan2(a.x-b.x,a.z-b.z);
function turn(a,b,t){return a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*(1-Math.exp(-8*t))}
export function seatTrip(plan){
 const {target,path,y,table}=plan;
 let stage='approach',index=0,t=0,wait=0,anchor=target.anchor;
 const face=target.yaw+Math.PI;
 function rise(){
  if(stage==='approach')stage='done';
  else if(stage!=='done')stage='rising';
 }
 function step(dt,p,yaw,pitch,people,space){
  let point=p,message='';
  if(stage==='approach'){
   while(index<path.length&&distance(point,path[index])<.0001)index++;
   if(index===path.length)stage='sitting';
   else{
    const b=path[index],d=distance(point,b),k=Math.min(1,dt*1.53/d);
    const q={x:p.x+(b.x-p.x)*k,z:p.z+(b.z-p.z)*k};
    if(space.safe(p,q,people)&&clearStep(p,q,people)){
     point=q;wait=0;
     const look=path[index+1]&&d<.12?path[index+1]:b;
     yaw=turn(yaw,facing(p,look),dt);pitch=turn(pitch,-.13,dt);
    }else if((wait+=dt)>3.2){
     stage='done';message='有人或家具挡住了路，已停在这里。';
    }
   }
  }
  if(stage==='sitting'||stage==='rising'){
   const up=stage==='rising';
   // Only retrace a surveyed transfer. If someone now stands at the
   // original approach, try another validated edge of this same seat.
   if(up&&t===1&&!clearTransfer(target,anchor,people)){
    const alt=space.nav.poses(target).find(v=>distance(v,target)<.001&&clearTransfer(target,v.anchor,people));
    if(alt)anchor=alt.anchor;
   }
   const next=Math.min(1,Math.max(0,t+(up?-1:1)*dt/.82)),u=smooth(next);
   const q={x:anchor.x+(target.x-anchor.x)*u,z:anchor.z+(target.z-anchor.z)*u};
   if(clearStep(point,q,people)){
    point=q;t=next;wait=0;
    if(!up){
     yaw=turn(yaw,face,dt);pitch=turn(pitch,table?-.155:-.11,dt);
     if(t===1)stage='seated';
    }else if(t===0)stage='done';
   }else if((wait+=dt)>1.5){
    if(up){stage='sitting';message='起身位置被挡住了，请稍后再试。'}
    else{stage='rising';message='座位暂时被挡住了。'}
    wait=0;
   }
  }
  return {point,yaw,pitch,message,stage,seatMix:smooth(t),seatY:y,seatYaw:face};
 }
 return {target,step,rise,get stage(){return stage},get anchor(){return anchor}};
}
