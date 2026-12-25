/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {roomAt} from './resident-path.mjs';
import {activityTarget} from './resident-activity.mjs';

export const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
export const present=p=>p&&p.motion!=='away'&&p.pose!=='away';
export function physical(p){
 if(p?.lane)return {x:p.x+p.lane.dx,z:p.z+p.lane.dz};
 if(!p?.stand||!p.support||!Number.isFinite(p.transfer)||p.transfer>=1)return p;
 const m=p.transfer*p.transfer*(3-2*p.transfer),t=Math.min(1,Math.max(0,(m-.19)/.71)),u=t*t*(3-2*t);
 return {x:p.stand.x+(p.x-p.stand.x)*u,z:p.stand.z+(p.z-p.stand.z)*u};
}
export function slot(p){
 if(!p)return '';
 if(p.room==='bath'||p.mirror||p.kind==='bathroom'||p.habitKind==='bathroom'&&p.before?.length)return 'private:bath';
 if(p.kind==='wardrobe'&&p.lookAt)return 'cabinet:'+p.lookAt.x+'/'+p.lookAt.z;
 if(p.support)return 'seat:'+p.support.id+(p.sharedSeat?'/'+p.sharedSeat:'');
 if(p.worktop)return 'work:'+p.worktop.id;
 return '';
}
// Reserve both the current contact and the destination throughout transfers.
export function reserve(owner,goal,presence,objects,others){
 if(!goal)return;
 const s=goal.support,occupied=others.filter(present);
 if(goal.kind==='sofa'&&s?.w>=2.1&&/沙发/.test(s.name)){
  const side=owner==='primaryResident'||owner==='primary'?1:-1;
  const shift=Math.min(.61,s.w*.175)*side;
  // A petite sitter needs less seat depth for the lower legs to clear a rounded cushion.
  const edge=Math.min(s.d*.425,Math.max(.19,s.d*.5-(side>0?.153:.112)));
  goal={...goal,x:s.x+Math.sin(goal.yaw)*edge+shift*Math.cos(goal.yaw),
   z:s.z+Math.cos(goal.yaw)*edge-shift*Math.sin(goal.yaw),sharedSeat:side};
  const legacy=occupied.find(o=>o.support?.id===s.id&&!o.sharedSeat);
  if(legacy&&distance(legacy,goal)<.84){
   const inset=Math.min(s.w*.31,.99)*side;
   goal.x+=Math.cos(goal.yaw)*(inset-shift);goal.z-=Math.sin(goal.yaw)*(inset-shift);
  }
 }
 const free=g=>!occupied.some(o=>slot(g)&&slot(g)===slot(o)||o.support&&g.support&&o.support.id===g.support.id&&(!o.sharedSeat||!g.sharedSeat)&&distance(o,g)<.81);
 if(free(goal))return goal;
 if(goal.kind==='meal'){
  const seats=objects.filter(o=>!occupied.some(a=>a.support?.id===o.id));
  const alt=activityTarget({...presence,activityKind:'meal'},seats);
  if(alt.support&&free(alt))return alt;
 }
 return null;
}
export function sweptDistance(a,b,c,d){
 const x=a.x-c.x,z=a.z-c.z,dx=b.x-d.x-x,dz=b.z-d.z-z;
 const t=Math.max(0,Math.min(1,-(dx*x+dz*z)/(dx*dx+dz*dz||1)));
 return Math.hypot(x+dx*t,z+dz*t);
}
// Pick a reachable pocket on the guest's side of the doorway. Penalise
// standing in the primary resident's future corridor, even around a corner.
export function refuge(nav,b,a,future,radius){
 const angle=Math.atan2(b.z-a.z,b.x-a.x),candidates=[];
 for(const d of [.76,1.16,1.55,2.05,2.65])for(let k=0;k<16;k++){
  const u=angle+k*Math.PI/8,point={x:b.x+Math.cos(u)*d,z:b.z+Math.sin(u)*d};
  if(point.z>12.36&&point.z<13.06&&Math.abs(point.x-12.18)>.20)continue;
  if(nav.margin(point)<.30||distance(point,a)<radius+.21||!nav.safe(b,point))continue;
  let nearest=Infinity,prev=a;
  for(const f of future){nearest=Math.min(nearest,sweptDistance(prev,f,point,point));prev=f}
  if(nearest<radius+.15||sweptDistance(b,point,a,a)<Math.min(distance(b,a)-1e-6,radius))continue;
  if(distance(b,a)<radius+.2&&(point.x-b.x)*(b.x-a.x)+(point.z-b.z)*(b.z-a.z)<-.00001)continue;
  candidates.push({...point,cost:d+.25*(1-nav.margin(point))-.28*Math.min(1.7,nearest)});
 }
 return candidates.sort((q,r)=>q.cost-r.cost)[0];
}
