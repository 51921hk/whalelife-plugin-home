/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {mayAdvance,separateSeats,waiting,yieldRoute,visitRoute} from './resident-safety.mjs';
import {owner,locker,effectiveLook} from './web/closet-rules.mjs';
import {defaultWindows} from './web/house.mjs';
import {windowTarget} from './web/resident-agenda.mjs';
import {publicAgenda} from './life/agenda.mjs';
import {body,reply,registerHomeNow,stateLine} from './bridge-peer.ts';
import {describe,duration,television,capture,clean,manualQuietSeconds,manualDeadline,novelTitle,chapterStrip,readingAge} from './web/home-state.mjs';
import {activityView,itemPlan,names} from './web/routine-items.mjs';
import {itinerary,follow} from './web/resident.mjs';
import {closets,desired,cabinetStop} from './web/wardrobe.mjs';
import {reserve,physical,present,slot} from './web/roommates.mjs';
import {activityPresence,houseCapabilities} from './web/resident-agenda.mjs';
import {activityTarget} from './web/resident-activity.mjs';
import {roomAt,furnishingsForResident} from './web/resident-path.mjs';
import {occupancy,resolveZones,zones} from './web/home-circuits.mjs';
import {periodOf,homeHour} from './web/home-period.mjs';

const roles=['primary','companion'];
const phases=['dawn','afternoon','dusk','night'];
const timeOf=legs=>legs.reduce((sum,l)=>sum+l.duration+l.pause,0);
const still=p=>p&&p.motion!=='walk'&&!p.leaving&&(!['sit','lie'].includes(p.motion)||p.transfer>=1);
const file='residents-v1.json';
// Outfit indices belong to the wardrobe rig. An imported whole avatar
// already includes its clothing. Never present an inactive slot as visible.
export function modelView(p,model,look){
 if(!p)return null;
 const result={...p,modelName:model?.name||'大肥鱼'};
 const bare=p.shoes==='赤脚';
 if(model&&!model.fit&&(!look?.outfit||bare&&p.outfit===names[10])){result.outfit='自定义整模';result.shoes=bare?'赤脚':''}
 if(look?.outfit&&!(bare&&p.outfit===names[10]))result.outfit=look.outfit.name;
 if(look?.shoe&&!bare)result.shoes=look.shoe.name;
 if(model&&!model.fit&&!look?.outfit&&!look?.shoe)result.appearance='avatar';
 if((look?.outfit||look?.shoe)&&!bare)result.appearance='wardrobe';
 return result;
}
// Read the same pair of slot/asset IDs the scene actually attached. Resolve
// private IDs only within this resident's own closet; never accept client names.
function layerName(part,kind,cfg,guest,look,prior){
 if(part==='body')return '自定义整模';
 if(part==='-1')return '赤脚';
 if(!part.includes('@'))return names[Number(part)]||'';
 const pinned=look?.[kind];
 const matches=o=>o?.kind===kind&&part===o.id+'@'+o.version;
 const found=matches(pinned)?pinned:locker(cfg,owner(cfg,guest)).items.find(matches);
 return found?.name||prior||'';
}
export function confirmedView(p,pose,model,look,cfg,guest,previous){
 if(p.kind==='away')return {...p,modelName:model?.name||'大肥鱼'};
 if(pose?.appearance==='avatar')return modelView(p,model);
 if(!pose?.mounted)return modelView(p,model,look);
 const [top,foot]=pose.mounted.split('/');
 return {...p,modelName:model?.name||'大肥鱼',appearance:'wardrobe',
  outfit:layerName(top,'outfit',cfg,guest,look,previous?.outfit),
  shoes:layerName(foot,'shoe',cfg,guest,look,previous?.shoes)};
}
// A hidden scene cannot confirm a failed or unfinished resource fetch.
// Hold only the affected layer, scoped to the selected item and its version.
// Other clothes and bedtime changes continue advancing in the schedule.
export function pendingLayers(actor,pose,look){
 if(!pose?.mounted&&pose?.appearance!=='avatar')return;
 const [top,shoe]=pose.appearance==='avatar'?[]:pose.mounted.split('/');
 const equipped=effectiveLook(look,pose.wear);
 for(const [kind,part] of [['outfit',top],['shoe',shoe]]){
  const item=equipped[kind];
  if(!item)continue;
  const key=item.id+'@'+item.version;
  if(key===part){if(actor.pending)delete actor.pending[kind]}
  else (actor.pending??={})[kind]={key,part:part||'avatar'};
 }
}
export function offlineView(state,actor,model,look,cfg,guest,previous){
 const visible=confirmedView(state,null,model,look,cfg,guest,previous);
 if(!actor.pending||state.kind==='away')return visible;
 const equipped=effectiveLook(look,actor.pose?.wear);
 for(const kind of ['outfit','shoe']){
  const pending=actor.pending[kind],item=look?.[kind];
  if(!pending)continue;
  if(!item||pending.key!==item.id+'@'+item.version){delete actor.pending[kind];continue}
  if(!equipped[kind])continue;
  const field=kind==='shoe'?'shoes':'outfit';
  if(pending.part==='avatar'){
   visible[field]=kind==='shoe'?'':'原装';visible.appearance='avatar';
  }else{
   visible[field]=layerName(pending.part,kind,cfg,guest,look,previous?.[field]);
  }
 }
 return visible;
}
function seated(p){
 const target={...p,pose:p.motion};
 return {legs:[{target,wear:p.wear,next:p.wear,path:[p.stand||{x:p.x,z:p.z}],duration:0,pause:0,keys:[],staySeated:true}],began:0};
}
function settings(d,now){
 const manual={};
 for(const k of zones){
  const m=d.manual?.[k];
  if(typeof m?.on==='boolean'&&m.until>now)manual[k]={on:m.on,until:Math.min(m.until,now+300000)};
 }
 return {manual,lamps:['on','off'].includes(d.lamps)?d.lamps:'auto',period:phases.includes(d.period)?d.period:'real',autonomous:!!d.autonomous};
}
// Only the active scene publishes facts. In its absence the same agenda,
// navigation, outfit, chair reservations, arrival and dwell clocks run headless.
// Keep the assignment key separate from the revision of the whole model library.
export function residentKey(profile,index){
 if(!index)return profile.avatar||'default';
 const present=profile.mode==='home'||profile.visit!=='away';
 return (present?'home:':'away:')+(profile.path||'default');
}
export function refreshActors(actors,from,to){
 if(!from)return;
 actors.forEach((a,i)=>{
  if(residentKey(from,i)===residentKey(to,i))return;
  Object.assign(a,{trip:null,token:null,pose:null,manual:0,arrived:0,moveAt:0,appearance:null,pending:null,wait:0,stuck:0,detours:0,visit:null});
  a.retry.clear();
 });
}
export function createResidents(ctx,life,guest,bridge,layoutOf){
 const jobs=[life.agenda,guest.plan],actors=roles.map(()=>({retry:new Map()}));
 jobs.forEach((job,i)=>job.manage?.(()=>guest.look?.(!!i)));
 let stamp=0,lease=null,generation=0,prefs=settings({},0),views=[],media=television(),layout,cfg,objects,cabinets,caps;
 let windows=defaultWindows();
 let nextRefresh=0,checkpoint=0,signature='',pushAt=0,pushKey='',line='',lastRead=0,s=null,disposed=false;
 let writes=Promise.resolve(),queue=Promise.resolve();
 const serialize=fn=>{const result=queue.then(fn);queue=result.catch(e=>{ctx.logger?.warn?.('家 · 住户同步暂缓 '+e.message)});return result};
 function frame(i,now){
  const p=views[i];
  if(!p||now-p.updatedAt>18000)return null;
  const view={...p,elapsedSeconds:Math.max(0,Math.floor((now-p.startedAt)/1000))};
  if(p.kind==='phoneRead'&&actors[i].pose?.activityToken)
   view.content=novelTitle(actors[i].pose.activityToken,readingAge(p.startedAt,now));
  return view;
 }
 function setRoom(room){
  if(layout&&room.revision===layout.revision){layout=room;return}
  layout=room;objects=furnishingsForResident(room);
  cabinets=[closets(objects),closets(objects)];
  cabinets[1][0]=objects.find(o=>/衣柜|衣橱/.test(o.name)&&roomAt(o.x,o.z)==='guest')||cabinets[1][0];
  caps=cabinets.map((c,i)=>houseCapabilities(room,c,windows,objects).available
   .filter(k=>!['tv','tvPick','phoneChat'].includes(k)));
  for(const a of actors){a.trip=null;a.pose=null;a.token=null;a.retry.clear()}
 }
 async function refresh(now,force=false){
  if(!force&&now<nextRefresh)return;
  nextRefresh=now+10000;
  const [room,next,look]=await Promise.all([layoutOf(),guest.read(),ctx.config.read('house.json')]);
  if(Array.isArray(look?.look?.windows)&&JSON.stringify(windows)!==JSON.stringify(look.look.windows)){
   windows=look.look.windows;
   for(const list of caps||[]){
    if(windows.length&&!list.includes('window'))list.push('window');
    else if(!windows.length&&list.includes('window'))list.splice(list.indexOf('window'),1);
   }
  }
  setRoom(room);
  if(cfg?.revision!==next.revision)refreshActors(actors,cfg,next);
  cfg=next;
 }
 function poseOf(raw){
  const p=capture(raw);if(!p)return null;
  if(p.support)p.support=objects.find(o=>o.id===p.support.id)|| (p.support.id==='garden-bench'?p.support:null);
  if(p.worktop&&!p.worktop.name)p.worktop.name=objects.find(o=>o.id===p.worktop.id)?.name;
  return p;
 }
 function emit(now,online,d={}){
  const poses=actors.map(a=>a.pose),phase=periodOf(homeHour(prefs.period,new Date(now)));
  const lights=online&&d.lights?d.lights:resolveZones(prefs.lamps,phase,occupancy(poses),false,prefs.manual,now);
  const next=actors.map(({pose:p},i)=>{
   const page=online?(i?d.guestPage:d.page):'';
   const a=activityView(jobs[i].current().active);
   if(p){
    if(online&&p.appearance)actors[i].appearance=p.appearance;
    else if(!online&&actors[i].appearance)p.appearance=actors[i].appearance;
   }
   const state=describe(roles[i],p,online?'scene':'schedule',lights,media,page,views[i],now,a);
   if(state.kind==='phoneRead')p.age=readingAge(state.startedAt,now);
   const model=guest.selected?.(!!i),look=guest.look?.(!!i);
   return online&&p&&(p.mounted||p.appearance==='avatar')
    ?confirmedView(state,p,model,look,cfg,!!i,views[i])
    :offlineView(state,actors[i],model,look,cfg,!!i,views[i]);
  });
  if(next[0].roomId!=='away'&&next[0].roomId===next[1].roomId)next.forEach((v,i)=>v.others=[roles[1-i]]);
  views=next;
  const prompt=stateLine(next[0]);
  if(prompt!==line){life.write(prompt);line=prompt}
  const tag=v=>[v.kind,v.roomId,v.place,v.motion,v.content,v.appearance,v.outfit,v.shoes,v.lights,v.others,v.channel,v.startedAt,v.endsAt];
  const selected=guest.selected?.(true),look=guest.look?.(true);
  const key=JSON.stringify([tag(next[1]),selected?.id,selected?.name,selected?.persona,look?.outfit?.name,look?.shoe?.name]);
  if(key!==pushKey||now>=pushAt){
   pushKey=key;pushAt=now+6000;
   const turns=next[1]?.kind==='phoneRead'?chapterStrip(poses[1].activityToken,next[1].startedAt,now):undefined;
   bridge.publish(next[1]?{...next[1],boundPersona:selected?.persona,turns}:null);
  }
  const changed=JSON.stringify([next.map(tag),prefs,actors.map(a=>[a.token,a.pending])]);
  if(signature===changed&&now<checkpoint)return;
  signature=changed;checkpoint=now+60000;
  const record={version:1,revision:layout.revision,cfg:cfg.revision,views,prefs,actors:actors.map((a,i)=>({identity:residentKey(cfg,i),appearance:a.appearance,pending:a.pending,pose:capture(a.pose),token:a.token,arrived:a.arrived,manual:a.manual,moveAt:a.moveAt}))};
  writes=writes.then(()=>ctx.config.save(file,record)).catch(()=>{signature='';ctx.logger?.warn?.('家 · 住户快照写入失败，将重试')});
 }
 function route(i,a,action,now){
  const peer=actors[1-i],other=[peer.pose,peer.trip?.legs.at(-1)?.target].filter(present);
  const current=a.pose,closet=cabinets[i],presence=activityPresence(action,i?{bedroom:'guest'}:s);
  const subset=i&&action.kind==='desk'?objects.filter(o=>roomAt(o.x,o.z)==='guest'):objects;
  let goal=activityTarget(presence,subset);
  if(goal.kind==='window')windowTarget(goal,windows,i===1);
  goal.dwell=action.duration;
  const plan=action.wearPlan||itemPlan(action.kind,action.title,current?.wear?.shoe);
  if(goal.kind==='wardrobe'){
   const shelf=plan?.shelf??0;
   goal={...cabinetStop(closet,closet[shelf]?shelf:0,goal.label),activityToken:action.token,dressShelf:shelf,wearPlan:plan};
  }
  if(goal.kind==='shoes')goal.wearPlan=plan;
  if(['meal','desk','bed','sofa'].includes(goal.kind)&&!goal.support&&action.kind!=='phoneRead')return;
  if(i||cfg.mode==='home'||cfg.visit!=='away')goal=reserve(i?'companion':'primary',goal,presence,objects,other);
  if(!goal||goal.blocked||slot(goal)&&other.some(p=>slot(p)===slot(goal)))return;
  let want=i?{...(current?.wear||{shoe:cfg.shoe,outfit:cfg.outfit})}:desired(presence,goal);
  if(action.kind==='wardrobe')want={...(current?.wear||want),...(plan?.action==='wear'?{outfit:plan.item}:{})};
  if(action.kind==='sleep')want={outfit:10,shoe:-1};
  else if(i&&want.outfit===10)want.outfit=cfg.outfit;
  const seat=other.find(v=>separateSeats(goal,v));
  const avoid=seat?{...seat,radius:.81}:present(peer.pose)?{...physical(peer.pose),radius:.95}:null;
  const path=avoidance=>itinerary(current,goal,objects,closet,want,i?.80:.84,!i,avoidance,i?cfg.scale:cfg.primaryScale||1);
  let legs=path(avoid);
  if(avoid&&(!legs.length||legs.some(l=>l.target.blocked)))legs=path(null);
  if(!legs.length||legs.some(l=>l.target.blocked))return;
  return {legs,began:now/1000};
 }
 function clearTrip(a){
  a.trip=null;a.sampled=0;a.arrived=0;a.wait=0;a.stuck=0;
 }
 function stop(a,i,now,kind){
  const wear={outfit:i?cfg.outfit:14,shoe:i?cfg.shoe:1};
  const fallback=i?{x:16.38,z:9.25}:{x:12.18,z:11.90};
  // Prefer the actual standing anchor when releasing an occupied seat.
  const p=a.pose,stand=p?.support&&p.stand;
  const anchor=stand&&mayAdvance(p,stand,actors[1-i].pose)?{...stand,wear:p.wear}:p;
  a.pose=waiting(anchor||fallback,wear);
  clearTrip(a);
  if(kind!=='sleep')a.retry.set(kind,now+30000);
  a.token=null;a.detours=0;
 }
 // A wait never reports the former walking target. Replan around a stationary
 // seat; when two paths oppose each other, the companion clears the corridor.
 function stepTrip(i,a,action,now){
  const peer=actors[1-i],trip=a.trip;
  const p=follow(trip,now/1000);
  const elapsed=now/1000-trip.began;
  const quiet=a.pose&&p.motion==='walk'&&Math.hypot(p.x-a.pose.x,p.z-a.pose.z)<.001;
  if(!quiet)a.stuck=0;
  else if(elapsed>(a.sampled||0)+.2)a.stuck=(a.stuck||0)+1;
  if(a.stuck>=5||!mayAdvance(a.pose,p,peer.pose)){
   const delta=elapsed-(a.sampled||0);
   trip.began=now/1000-(a.sampled||0);
   if(a.pose&&!a.pose.support)a.pose=waiting(a.pose);
   if(delta<.1&&a.lastWait&&now-a.lastWait<900)return false;
   a.lastWait=now;
   if((a.wait=(a.wait||0)+1)<(i?3:5)&&a.stuck<5)return false;
   const detours=(a.detours||0)+1;
   clearTrip(a);
   a.detours=detours;
   if(detours<=2){
    if(i||!peer.trip||still(peer.pose))a.trip=yieldRoute(a,peer,objects,i?cfg.scale:cfg.primaryScale||1,now);
   }else stop(a,i,now,action.kind);
   return false;
  }
  a.pose=p;a.wait=0;a.sampled=elapsed;
  const arrived=still(p)&&elapsed>=timeOf(trip.legs);
  if(trip.detour){
   if(arrived)clearTrip(a);
   return false;
  }
  return arrived;
 }
 async function transition(from,to){
  cfg=await guest.finishVisit(cfg.revision,from,to);
  const a=actors[1];clearTrip(a);a.visit=null;a.token=null;a.manual=0;
  if(cfg.visit==='away')a.pose=null;
 }
 async function visit(a,now){
  const mode=cfg.visit;
  if(a.visit!==mode){clearTrip(a);a.token=null;a.visit=mode;a.manual=0}
  if(!a.trip){
   const plan=(from,goal,next)=>{
    const route=avoid=>itinerary(from,goal,objects,cabinets[1],next,.8,false,avoid,cfg.scale);
    const peer=actors[0].pose;
    let legs=present(peer)&&route({...physical(peer),radius:.84});
    if(!legs?.length||legs.some(l=>l.target.blocked))legs=route(null);
    if(legs.length&&!legs.some(l=>l.target.blocked))return legs;
   };
   const legs=visitRoute(cfg,a.pose,cabinets[1],plan);
   if(!legs){stop(a,1,now,'doorstep');return}
   a.trip={legs,began:now/1000};
  }
  if(stepTrip(1,a,{kind:'doorstep'},now))await transition(mode,mode==='arriving'?'inside':'away');
 }
 async function advance(i,now){
  const a=actors[i],plan=jobs[i];
  const visiting=i&&cfg.mode==='visit';
  if(visiting){
   if(cfg.visit==='away'){
    plan.interrupt?.(now);clearTrip(a);a.pose=a.token=a.visit=null;a.manual=0;return;
   }
   if(cfg.leaveAt>0&&cfg.leaveAt<=now&&cfg.visit!=='leaving')await transition(cfg.visit,'leaving');
   if(cfg.visit==='arriving'||cfg.visit==='leaving'){
    plan.interrupt?.(now);await visit(a,now);return;
   }
  }
  if(a.visit){a.visit=null;clearTrip(a);a.token=null}
  if(a.manual>now&&a.pose&&(a.trip||still(a.pose))&&!a.pose.watchTV&&!['phoneChat','phoneBili'].includes(a.pose.handset)){
   plan.interrupt?.(now);
   a.trip??=seated(a.pose);
   if(!a.trip.began)a.trip.began=now/1000-(a.pose.age||0);
   if(a.trip.legs[0].staySeated)a.pose=follow(a.trip,now/1000);
   else{
    stepTrip(i,a,{kind:'manual'},now);
    if(!a.trip||a.trip.detour)a.manual=0;
   }
   return;
  }
  const period=!i&&!prefs.autonomous?'real':prefs.period;
  const phase=periodOf(homeHour(period,new Date(now)));
  const day=plan.current().date;
  if(a.day!==day){a.retry.clear();a.day=day}
  for(const [kind,until] of a.retry)if(now>=until)a.retry.delete(kind);
  const available=caps[i].filter(k=>!a.retry.has(k)&&!(visiting&&['nap','sleep','wardrobe'].includes(k))&&
   (k!=='shoes'||!(a.pose?.wear?.shoeUntil>now/1000)));
  const current=activityView(plan.current().active);
  // An older checkpoint may already be sitting down when the clock is migrated.
  const here=current&&current.token===a.token&&a.arrived&&still(a.pose);
  if(here&&!current.beganAt)plan.arrived?.(current.token,a.arrived);
  const done=here&&now>=(current.endsAt||a.arrived+duration(current)*1000);
  const c={phase,available,cooldown:a.retry,realClock:period==='real',completed:done?current.token:undefined};
  const action=activityView(plan.advance(c,i?guest.vitals?.(visiting)||s:s).active);
  if(!action)return;
  // Model-issued moves are independent of the planned event. Approach the
  // requested room first, then return control after the normal manual hold.
  const move=!i&&life.observed?.(s);
  if(move?.movedDuringActivity&&move.moveAt&&move.moveAt!==a.moveAt&&s.sleep!=='asleep'){
   plan.interrupt?.(now);a.moveAt=move.moveAt;
   const target=activityTarget({activity:'',location:move.location,sleep:'awake'},objects);
   const outfit=a.pose?.wear||desired(s,target);
   const legs=itinerary(a.pose,target,objects,cabinets[0],outfit,.84,false);
   if(legs.length&&!legs.at(-1).target.blocked){
    a.trip={legs,began:now/1000};a.pose=follow(a.trip,now/1000);a.manual=now+1000*(timeOf(legs)+manualQuietSeconds);a.token=null;a.arrived=0;
    return;
   }
  }
  // Midnight opens a new ledger, not a second physical trip into bed.
  if(action.kind==='sleep'&&a.pose?.sleeping&&a.pose.motion==='lie'&&!a.pose.leaving&&a.pose.transfer>=1){
   a.token=action.token;a.pose.activityToken=a.token;a.manual=0;
   if(!a.trip||a.trip.legs.at(-1).target.activityToken!==a.token){
    a.trip=seated(a.pose);a.trip.began=now/1000-(a.pose.age||0);
   }
   a.arrived||=now;
  }
  const same=a.token===action.token&&!a.manual;
  if(a.manual&&a.pose){a.pose={...a.pose,watchTV:false,handset:null}}
  a.manual=0;
  if(!same){clearTrip(a);a.detours=0}
  if(!same||!a.trip){
   const keep=same&&still(a.pose)&&a.arrived&&!a.pose.watchTV;
   const trip=keep?seated(a.pose):route(i,a,action,now);
   if(!trip){stop(a,i,now,action.kind);return}
   if(keep)trip.began=action.kind==='phoneRead'&&action.beganAt?action.beganAt/1000:now/1000-(a.pose.age||0);
   else a.arrived=0;
   a.trip=trip;a.sampled=0;a.token=action.token;
  }
  if(stepTrip(i,a,action,now)&&!a.arrived){
   a.arrived=action.beganAt||now-(a.pose.spent||0)*1000;
   plan.arrived?.(action.token,a.arrived);
  }
 }
 async function background(now){
  if(disposed||ctx.signal.aborted)return;
  if(lease&&now<lease.until)return;
  lease=null;
  await refresh(now);
  // Media intent is persisted separately by the room/player. No live witness
  // means no advance of the playback clock, even if a URL is still selected.
  if(media.state==='playing'||media.state==='waiting')media={...media,state:'paused'};
  if(!layout.room?.tv&&!media.title)media=television();
  if(lastRead+5000<=now||!s){s=life.load();lastRead=now}
  await advance(0,now);await advance(1,now);
  emit(now,false);
 }
 function handoff(i,now){
  const a=actors[i],active=activityView(jobs[i].current().active);
  if(!a.trip||a.trip.detour||a.wait||a.visit||!a.pose||!a.manual&&a.token!==active?.token)return null;
  return {active,agenda:publicAgenda(jobs[i].current()),manual:Math.max(0,(a.manual-now)/1000),manualUntil:a.manual||0,arrived:a.arrived?Math.max(0,(now-a.arrived)/1000):null,
   legs:a.trip.legs,elapsed:Math.max(0,now/1000-a.trip.began)};
 }
 async function command(d,now){
  if(d.op==='enter'){
   if(typeof d.id!=='string'||!Number.isSafeInteger(d.seq)||!Number.isFinite(d.stamp)||d.stamp<stamp-3000)return {expired:true};
   stamp=d.stamp;
   await refresh(now,true);
   lease=null;
   await background(now);
   lease={owner:++generation,id:d.id,seq:d.seq,until:now+6500};
   return {owner:generation,revision:layout.revision,main:handoff(0,now),guest:handoff(1,now)};
  }
  if(!lease||lease.id!==d.id||lease.owner!==d.owner||!Number.isSafeInteger(d.seq)||d.seq<=lease.seq)return {expired:true};
  if(!['sample','leave'].includes(d.op))throw Error('未知的场景请求');
  lease.seq=d.seq;lease.until=now+5000;
  if(Number.isSafeInteger(d.revision)&&d.revision!==layout.revision)await refresh(now,true);
  if(d.op==='leave'&&!d.primary){lease=null;await background(now);return {ok:true}}
  prefs=settings(d,now);media=television({...d.media,time:d.media?.seconds});
  for(const [i,id] of roles.entries()){
   const a=actors[i],p=poseOf(d[id]),token=i?d.guestToken:d.token;
   pendingLayers(a,p,guest.look?.(!!i));
   const hold=i?d.guestHold:d.hold;
   if(hold||i&&!p)jobs[i].interrupt?.(now);
   const settled=!hold&&(i?d.guestArrived:d.arrived)&&token&&token===jobs[i].current().active?.token&&still(p)&&(!p.habit||p.habitKind)&&!p.blocked;
   if(!settled||token!==a.token)a.arrived=0;
   else {
    const active=jobs[i].current().active;
    const spent=active.kind==='bathroom'?active.duration:active.kind==='wash'&&p.spent?Math.round(active.duration*.58):0;
    a.arrived=active.beganAt||a.arrived||now-(spent||0)*1000;
    if(!active.beganAt)jobs[i].arrived?.(token,a.arrived);
   }
   if(!i&&s){const move=life.observed?.(s);if(move?.movedDuringActivity)a.moveAt=move.moveAt}
   a.manual=hold&&p?manualDeadline(i?d.guestHoldUntil:d.holdUntil,now):0;
   a.trip=null;a.visit=null;a.stuck=a.wait=a.detours=0;a.pose=p;a.token=typeof token==='string'?token:null;
  }
  if(d.op==='leave'){
   lease=null;
   await background(now);
   return {ok:true};
  }
  emit(now,true,d);
  if(d.primary?.handset!=='phoneRead'&&d.companion?.handset!=='phoneRead')return {ok:true};
  const readers=jobs.map(job=>{
   const a=job.current().active;
   return a?.kind==='phoneRead'&&a.beganAt?{kind:a.kind,token:a.token,beganAt:a.beganAt}:null;
  });
  return {ok:true,readers};
 }
 const ready=serialize(async()=>{
  const now=Date.now(),old=await ctx.config.read(file);
  await refresh(now,true);
  if(layout.room?.lights)prefs=settings({manual:layout.room.lights},now);
  if(old?.version===1&&old.revision===layout.revision&&old.views?.length===2&&old.actors?.length===2){
   views=old.views;prefs=settings({...old.prefs,manual:layout.room?.lights||old.prefs?.manual},now);
   for(const [i,a] of actors.entries()){
    const v=old.actors[i];
    if(v.identity?v.identity!==residentKey(cfg,i):i&&cfg.revision!==old.cfg)continue;
    Object.assign(a,{...v,manual:v.manual?manualDeadline(v.manual,now):0,pose:poseOf(v.pose)});
   }
  }
  await background(now);
 });
 void ready.catch(()=>{});
 const read=()=>frame(0,Date.now());
 life.connect(read,stateLine);
 registerHomeNow(ctx,read,()=>guest.selected?.(false)?.persona);
 const handler=async(req,res)=>{
  try{
   const d=req.method==='POST'&&String(req.headers['content-type']).startsWith('application/json')?await body(req,24576):null;
   if(!d&&req.method!=='GET')return reply(res,{error:'需要 JSON 请求'},400);
   const value=await serialize(async()=>{
    const now=Date.now();
    if(d)return command(d,now);
    await background(now);
    return {residents:roles.map((_,i)=>frame(i,now)),television:media};
   });
   res.setHeader?.('Cache-Control','no-store');reply(res,value);
  }catch{reply(res,{error:'暂时无法读取房屋状态'},400)}
 };
 ctx.web.page('/plugins/home/residents',handler);
 ctx.web.api('/plugins/home/residents',handler);
 let busy=false;
 ctx.effect(()=>{
  const timer=setInterval(()=>{
   if(busy||disposed||lease&&Date.now()<lease.until)return;
   busy=true;void serialize(()=>background(Date.now())).finally(()=>{busy=false}).catch(()=>{});
  },1500);
  timer.unref?.();
  return ()=>{disposed=true;clearInterval(timer);lease=null};
 });
 return {ready,read,command:d=>serialize(()=>command(d,Date.now())),idle:()=>writes};
}
