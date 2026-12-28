/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {southGate,streetBays,streetLoop,streetSafe,streetArea} from './web/street-map.mjs';
import {track,gaitFor} from './web/resident-stride.mjs';

// One-way promenade, with separate recesses for the two walkers. Nobody
// waits on the gate threshold. Keep the shared sidewalk open during rests.
const porch={x:12.18,z:12.83},loop=streetLoop(),bays=streetBays();
const point=({x,z})=>({x,z});
const gap=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const metres=path=>path.slice(1).reduce((s,b,j)=>s+gap(path[j],b),0);
const last=loop.length-2; // repeated T junction, not the inner doorstep
export const onPorch=p=>p&&gap(p,porch)<.015;
export function nextWalk(i,pose,stop){
 const next=stop==null?i:(stop+2)%bays.length;
 const begin=stop==null?0:bays[stop].index,end=bays[next].index;
 const road=begin<end?loop.slice(begin,end+1):[...loop.slice(begin,last),...loop.slice(1,end+1)];
 return {stop:next,path:[point(pose),...road,point(bays[next])]};
}
// Project the actual foot position onto the nearest legal segment, including
// the four spurs. A recall never resets to a waypoint or cuts through a hedge.
export function wayHome(p,oneWay=false){
 const from=point(p);
 if(!streetArea(p))return [from,porch];
 let best=Infinity,options;
 function consider(a,b,back,forward){
  const dx=b.x-a.x,dz=b.z-a.z;
  const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.z-a.z)*dz)/(dx*dx+dz*dz)));
  const q={x:a.x+t*dx,z:a.z+t*dz},d=gap(q,p);
  if(d>=best||d>.001&&!streetSafe(from,q))return;
  best=d;options=[q,back,forward];
 }
 for(let n=0;n<last;n++)consider(loop[n],loop[n+1],n,n+1);
 for(const b of bays)consider(loop[b.index],b,b.index,b.index);
 if(!options)return null;
 const [join,lo,hi]=options;
 const back=[from,join,...loop.slice(0,lo+1).reverse(),porch];
 const forward=[from,join,...loop.slice(hi),porch];
 if(!lo&&hi===1)return back;
 return oneWay||metres(forward)<metres(back)?forward:back;
}
export function streetTrip(i,p,path,cfg,pause=0,home=false){
 const end=path.at(-1),prior=path.at(-2),yaw=home?Math.PI:Math.atan2(end.x-prior.x,end.z-prior.z);
 const scale=(i?cfg.scale:cfg.primaryScale)||1;
 const keys=track(path,p.yaw,yaw,.81,q=>q.z>=12.6&&q.z<14.2&&Math.abs(q.x-12.18)<.65?.45:.81,
  null,null,scale,gaitFor(cfg,!!i));
 const target={...end,yaw,kind:home?'doorstep':'outing',pose:'idle',outing:true,room:home?'garden':'street',
  label:home?'沿街回家':'在街区散步',place:''};
 return {legs:[{target,wear:p.wear,next:p.wear,path,keys,pause,duration:keys.at(-1).t}]};
}
// Each change of ticket can wait for one 1.5 s background sample. The
// return includes walking from the porch to the rack and changing shoes.
export const sampleSeconds=1.5;
function segment(i,p,cfg,stop,short,entrySeconds){
 // The short visit reserves the south spur exclusively until it is clear.
 // The raised pavement turn is 1.22 m clear of the moving gate.
 // Reserve the full opening until back indoors; a tour can continue west.
 const next=short?{stop:0,path:[point(p),...loop.slice(0,2)]}:nextWalk(i,p,stop);
 const trip=streetTrip(i,p,next.path,cfg),leg=trip.legs[0];
 const back=streetTrip(i,leg.target,wayHome(leg.target,!short),cfg,0,true);
 const reserve=back.legs[0].duration+entrySeconds+3*sampleSeconds;
 return {trip,stop:next.stop,minimum:leg.duration+reserve};
}
export function streetBudget(i,p,cfg,seconds,entrySeconds){
 const lap=segment(i,p,cfg,null,false,entrySeconds);
 const short=seconds<lap.minimum;
 const plan=short?segment(i,p,cfg,null,true,entrySeconds):lap;
 const clearAfter=plan.trip.legs[0].keys.find(k=>k.z>=southGate.fence)?.t??plan.trip.legs[0].duration;
 return {short,clearAfter,seconds:Math.max(seconds,Math.ceil(plan.minimum))};
}
export function walkSegment(i,c,p,cfg,now){
 if(c.short&&c.stop!=null)return null;
 const {trip,stop,minimum}=segment(i,p,cfg,c.stop,c.short,c.entrySeconds??20);
 const left=(c.until-now)/1000-minimum;
 // Even the first stop must leave enough time for the real return leg.
 if(left<0)return null;
 trip.legs[0].pause=Math.min(left,left<140?left:32+((c.destination*13+stop*17)%42));
 c.stop=stop;
 return trip;
}
