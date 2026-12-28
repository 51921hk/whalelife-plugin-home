/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {isDeepStrictEqual} from 'node:util';
import {isTelevision} from './web/device.mjs';
import {createWeather,nearbyChoices,createCompany} from './companionship.mjs';
import {weatherInfo} from './web/home-weather.mjs';
import {homeLinks} from './home-links.mjs';
import {drinkCounter} from './drinks.mjs';
import {navigator} from './web/resident-nav.mjs';
import {planPassage} from './web/passage.mjs';
import {distance,sweptDistance} from './web/roommates.mjs';
import {mayAdvance,separateSeats,waiting,yieldRoute,visitRoute,restoreSofaContact} from './resident-safety.mjs';
import {owner,locker,effectiveLook} from './web/closet-rules.mjs';
import {defaultWindows} from './web/house.mjs';
import {windowTarget} from './web/resident-agenda.mjs';
import {publicAgenda} from './life/agenda.mjs';
import {body,reply,registerHomeNow,stateLine} from './bridge-peer.ts';
import {describe,duration,television,capture,clean,manualQuietSeconds,manualDeadline,novelTitle,chapterStrip,readingAge} from './web/home-state.mjs';
import {activityView,itemPlan,names,syncActivity} from './web/routine-items.mjs';
import {itinerary,follow,onSharedSofa} from './web/resident.mjs';
import {closets,desired,cabinetStop} from './web/wardrobe.mjs';
import {physical,present,slot} from './web/roommates.mjs';
import {seatWithPlayer} from './web/player-seat.mjs';
import {playerClaim,clearsPlayer} from './web/home-state.mjs';
import {activityPresence,houseCapabilities} from './web/resident-agenda.mjs';
import {activityTarget,seatTarget} from './web/resident-activity.mjs';
import {roomAt,furnishingsForResident} from './web/resident-path.mjs';
import {occupancy,resolveZones,zones} from './web/home-circuits.mjs';
import {periodOf,homeHour} from './web/home-period.mjs';

const roles=['primary','companion'];
const phases=['dawn','afternoon','dusk','night'];
const timeOf=legs=>legs.reduce((sum,l)=>sum+l.duration+l.pause,0);
const still=p=>p&&p.motion!=='walk'&&!p.leaving&&(!['sit','lie'].includes(p.motion)||p.transfer>=1);
const file='residents-v1.json';
// Tuning and forgetting a channel update item.video and therefore the
// furniture revision. Ignore only that TV operation, never a concurrent edit.
function channelOnly(previous,next){
 if(previous.items.length!==next.items.length)return false;
 const changed=next.items.filter((item,i)=>item.video!==previous.items[i].video);
 if(!changed.length||!changed.every(item=>{
  const asset=next.assets.find(a=>a.id===item.assetId);
  return asset&&isTelevision(item,asset);
 }))return false;
 const withoutChannel=({revision,roomOps,room,items,...layout})=>{
  const {revision:roomRevision,tv,...state}=room||{opened:[]};
  return {...layout,room:state,items:items.map(({video,...item})=>item)};
 };
 return isDeepStrictEqual(withoutChannel(previous),withoutChannel(next));
}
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
  Object.assign(a,{trip:null,token:null,pose:null,manual:0,arrived:0,moveAt:0,appearance:null,pending:null,wait:0,stuck:0,detours:0,visit:null,control:null,reset:null,protected:false});
  a.retry.clear();
 });
}
export function createResidents(ctx,life,guest,bridge,layoutOf,motions){
 // Invalidate the visible chat on new web messages only. No message content
 // is attached to scene updates, checkpoints or the paired presence channel.
 let webRevision=0;
 const webChanged=e=>{if(e?.channel==='web'&&!e.origin?.plugin&&!e.transient)webRevision++};
 ctx.on?.('channel/message',webChanged);
 ctx.on?.('channel/reply',webChanged);
 const jobs=[life.agenda,guest.plan],actors=roles.map(()=>({retry:new Map()}));
 jobs.forEach((job,i)=>job.manage?.(()=>guest.look?.(!!i)));
 let stamp=0,lease=null,generation=0,prefs=settings({},0),views=[],media=television(),layout,cfg,objects,cabinets,caps;
 let windows=defaultWindows();
 let nextRefresh=0,checkpoint=0,signature='',pushAt=0,pushKey='',line='',lastRead=0,s=null,disposed=false;
 let writes=Promise.resolve(),queue=Promise.resolve();
 const serialize=fn=>{const result=queue.then(fn);queue=result.catch(e=>{ctx.logger?.warn?.('家 · 住户同步暂缓 '+e.message)});return result};
 const weather=createWeather(ctx,serialize,now=>{
  const climate=forecast(now);
  if(!views[1]||views.every(v=>Object.keys(climate).every(k=>v?.[k]===climate[k])))return;
  for(const v of views)if(v)Object.assign(v,climate);
  for(const job of jobs)job.weatherChanged?.(climate.weather);
  // Do not run the movement, occupancy, outing or diary clocks to change the sky.
  return publishPeer(now,views,actors.map(a=>a.pose));
 });
 function forecast(now){
  const v=weather.read(now),sky=v.weather;
  return {weather:sky,weatherLabel:weatherInfo[sky],realWeather:!!v.real&&!!v.syncedAt,
   temperature:v.real&&v.syncedAt?v.temperature:null,weatherStale:!!v.real&&!!v.stale};
 }
 let meeting=null;
 const encounters=()=>jobs.every(j=>j.policy?.()?.encounters!==false);
 jobs.forEach((job,i)=>job.environment?.(now=>{
  let tested=false,pair;
  return {weather:weather.read(now).weather,company(){
   if(!tested&&objects){
    pair=nearbyChoices(i,actors,objects,windows,encounters());
    if(pair?.dining){
     const chef=jobs[1-i].current();
     pair.dining=chef.active?.kind==='meal'&&(chef.active.afterCook||chef.recent?.at(-1)==='cook')&&!actors[1-i].control;
    }
    tested=true;
   }
   return pair;
  }};
 }));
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
  if(layout&&channelOnly(layout,room)){
   layout=room;checkpoint=0;return;
  }
  layout=room;objects=furnishingsForResident(room);
  cabinets=[closets(objects),closets(objects)];
  cabinets[1][0]=objects.find(o=>/衣柜|衣橱/.test(o.name)&&roomAt(o.x,o.z)==='guest')||cabinets[1][0];
  caps=cabinets.map((c,i)=>houseCapabilities(room,c,windows,objects).available
   .filter(k=>!['tv','tvPick','phoneChat'].includes(k)));
  for(const a of actors){
   if(a.control?.kind!=='outing'){if(a.control)a.reset='layout-'+room.revision;a.control=null;a.trip=null;a.pose=null;a.token=null}
   a.retry.clear()
  }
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
 const tag=v=>[v.weather,v.realWeather,v.temperature,v.weatherStale,v.kind,v.action,v.roomId,v.place,v.motion,v.content,v.appearance,v.outfit,v.shoes,v.lights,v.others,v.channel,v.startedAt,v.endsAt];
 let latestPresence=0;
 function publishPeer(now,next,poses){
  const selected=guest.selected?.(true),look=guest.look?.(true);
  const recentDrink=counter.context(1,now);
  const key=JSON.stringify([tag(next[1]),next[1].position,next[1].destination,selected?.id,selected?.name,selected?.persona,look?.outfit?.name,look?.shoe?.name,recentDrink]);
  if(key!==pushKey||now>=pushAt){
   pushKey=key;pushAt=now+6000;
   const turns=next[1]?.kind==='phoneRead'?chapterStrip(poses[1].activityToken,next[1].startedAt,now):undefined;
   // Multiple weather writes can share a millisecond. The receiver strictly orders updates.
   latestPresence=Math.max(latestPresence+1,now);
   return bridge.publish(next[1]?{...next[1],updatedAt:latestPresence,boundPersona:selected?.persona,turns,...(recentDrink?{recentDrink}:{})}:null);
  }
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
  if(next[0].roomId!=='away'&&next[0].roomId===next[1].roomId&&(next[0].roomId!=='street'||next[0].room===next[1].room&&distance(next[0].position,next[1].position)<5.2))next.forEach((v,i)=>v.others=[roles[1-i]]);
  const climate=forecast(now);
  for(const v of next)Object.assign(v,climate);
  next.forEach((v,i)=>links.observe(i,v,now,i?guest.vitals?.(cfg.mode==='visit')?.mood:s?.mood));
  meeting=interact(poses,next,now,!d.editing&&!actors.some(a=>a.protected||a.manual>now||a.control?.phase==='approach'||a.control?.kind==='outing'||a.visit)&&
    cfg.visit!=='leaving'&&cfg.visit!=='arriving'&&encounters());
  links.book.save();
  views=next;
  const prompt=stateLine(next[0]);
  if(prompt!==line){life.write(prompt);line=prompt}
  publishPeer(now,next,poses);
  const changed=JSON.stringify([next.map(tag),prefs,actors.map(a=>[a.token,a.pending,a.control?.id,a.control?.phase,a.control?.until]),links.pending()?.id]);
  if(signature===changed&&now<checkpoint)return;
  signature=changed;checkpoint=now+(actors.some(a=>a.control&&a.control.phase!=='stay')?4000:60000);
  const record={version:1,light:links.pending(),revision:layout.revision,cfg:cfg.revision,views,prefs,actors:actors.map((a,i)=>({identity:residentKey(cfg,i),control:a.control,appearance:a.appearance,pending:a.pending,pose:capture(a.pose),token:a.token,arrived:a.arrived,manual:a.manual,moveAt:a.moveAt}))};
  writes=writes.then(()=>ctx.config.save(file,record)).catch(()=>{signature='';ctx.logger?.warn?.('家 · 住户快照写入失败，将重试')});
 }
 function route(i,a,action,now){
  const peer=actors[1-i],other=[peer.pose,peer.trip?.legs.at(-1)?.target].filter(present);
  const current=a.pose,closet=cabinets[i],presence=activityPresence(action,i?{bedroom:'guest'}:s);
  const subset=i&&action.kind==='desk'?objects.filter(o=>roomAt(o.x,o.z)==='guest'):objects;
  if(action.kind==='move')Object.assign(presence,{activity:'',location:action.room.name,sleep:'awake'});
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
  if(action.kind==='move'&&goal.room==='bath'&&other.some(p=>slot(p)==='private:bath'||roomAt(physical(p).x,physical(p).z)==='bath')){
   goal={x:10.9,z:5.35,room:'dining',pose:'idle',kind:'blocked',place:'',yaw:Math.PI,label:'在门外等卫生间',queue:true};
  }
  const player=lease?.playerSeat;
  if(player||i||cfg.mode==='home'||cfg.visit!=='away')goal=seatWithPlayer(i?'roommate':'primary',goal,presence,objects,other,player);
  if(!goal||goal.blocked||action.kind==='move'&&!goal.queue&&goal.room!==action.room.id||slot(goal)&&other.some(p=>slot(p)===slot(goal)))return;
  let want=i?{...(current?.wear||{shoe:cfg.shoe,outfit:cfg.outfit})}:desired(presence,goal);
  if(action.kind==='wardrobe')want={...(current?.wear||want),...(plan?.action==='wear'?{outfit:plan.item}:{})};
  else if((action.kind==='move'||action.explicit)&&current?.wear)want={...current.wear};
  else if(action.kind==='sleep')want={outfit:10,shoe:-1};
  else if(i&&want.outfit===10)want.outfit=cfg.outfit;
  const seat=other.find(v=>separateSeats(goal,v));
  const avoid=seat?{...seat,radius:.81}:present(peer.pose)?{...physical(peer.pose),radius:.95}:null;
  const path=avoidance=>itinerary(current,goal,objects,closet,want,i?.80:.84,!i,avoidance,i?cfg.scale:cfg.primaryScale||1);
  let legs=path(avoid);
  if(avoid&&!onSharedSofa(current)&&(!legs.length||legs.some(l=>l.target.blocked)))legs=path(null);
  if(player&&!clearsPlayer(legs,player))legs=path({...player,radius:.62});
  if(!legs.length||legs.some(l=>l.target.blocked)||!clearsPlayer(legs,player))return;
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
  // No safe egress yet. Keep the contact and its reservation for replanning;
  // an idle pose at the seat coordinates would be inside the obstacle.
  a.pose=onSharedSofa(p)?{...waiting(p,wear),support:p.support,sharedSeat:p.sharedSeat,
   stand:p.stand,pose:'sit',motion:'sit',transfer:1}:waiting(anchor||fallback,wear);
  clearTrip(a);
  if(kind!=='sleep')a.retry.set(kind,now+30000);
  a.token=null;a.detours=0;
 }
 // Carry the two original clocks through a narrow crossing together.
 // A 1.5 s polling interval can exceed an entire doorway. Check the swept
 // contacts at intermediate samples before committing either endpoint.
 function crossing(now){
  const [a,b]=actors;
  if(!a.trip||!b.trip||!present(a.pose)||!present(b.pose)||distance(physical(a.pose),physical(b.pose))>5)return;
  if(actors.some(a=>a.trip.detour||!a.trip.began||a.control?.phase==='stay'))return;
  const pair=actors.map((a,i)=>({pose:a.pose,trip:a.trip,elapsed:a.sampled||0,
   scale:i?cfg.scale:cfg.primaryScale||1,extend(seconds){if(a.manual>now)a.manual+=seconds*1000}}));
  if(pair.every(p=>p.elapsed>=timeOf(p.trip.legs)))return;
  const delta=pair.map(p=>Math.max(0,now/1000-p.trip.began-p.elapsed));
  if(Math.max(...delta)>2||Math.max(...delta)<.01)return;
  planPassage(navigator(objects),pair,follow,.81);
  const n=Math.ceil(Math.max(...delta)/.12);
  for(let k=0;k<n;k++){
   const [u,v]=pair.map((p,i)=>follow(p.trip,p.trip.began+p.elapsed+delta[i]/n));
   const x=physical(pair[0].pose),y=physical(pair[1].pose);
   const gap=distance(x,y);
   if(sweptDistance(x,physical(u),y,physical(v))<Math.min(.8,gap-1e-7)||distance(physical(u),physical(v))<.566)break;
   pair[0].pose=u;pair[1].pose=v;
   for(const [i,p] of pair.entries())p.elapsed+=delta[i]/n;
  }
  for(const [i,p] of pair.entries()){
   const a=actors[i];
   if(p.elapsed>(a.sampled||0)+.0001){
    a.pose=p.pose;a.sampled=p.elapsed;a.wait=0;a.stuck=0;
   }
  }
 }
 function stepTrip(i,a,action,now){
  const peer=actors[1-i],trip=a.trip;
  const p=follow(trip,now/1000);
  const elapsed=now/1000-trip.began;
  // A pivot at the shoe rack has zero translation but a changing heading.
  // Time only genuine stalls; a chat poll must never count as another tick.
  const yawDelta=(p.yaw||0)-(a.pose?.yaw||0);
  const quiet=a.pose&&p.motion==='walk'&&Math.hypot(p.x-a.pose.x,p.z-a.pose.z)<.001&&
   Math.abs(Math.atan2(Math.sin(yawDelta),Math.cos(yawDelta)))<.001;
  if(!quiet)a.stuck=0;
  else a.stuck=(a.stuck||0)+Math.max(0,Math.min(1.5,elapsed-(a.sampled||0)))/1.5;
  if(a.stuck>=5||!mayAdvance(a.pose,p,peer.pose)){
   const delta=elapsed-(a.sampled||0);
   trip.began=now/1000-(a.sampled||0);
   if(a.pose&&!a.pose.support)a.pose=waiting(a.pose);
   if(delta<.1&&a.lastWait&&now-a.lastWait<900)return false;
   a.lastWait=now;
   a.wait=(a.wait||0)+1;
   if(a.wait===2&&still(peer.pose)&&!peer.pose.blocked&&!peer.pose.yielding&&!a.pose?.support){
    const original=a.control?.request||action;
    if(original.token&&!['stroll','garden'].includes(original.kind)){
     const alternative=route(i,a,original,now);
     if(alternative&&!alternative.legs.at(-1).target.queue){
      a.trip=alternative;a.sampled=0;
      if(a.control){a.control.legs=a.trip.legs;a.control.elapsed=0}
      return false;
     }
    }
   }
   if(a.control)return false; // The ticket owner enforces the deadline.
   if(action.event){
    // Congestion is not cancellation. Keep the actual instruction, its
    // reservation and accumulated progress while the peer clears the aisle.
    if(a.wait<80)return false;
   }
   if(a.wait<(i?3:5)&&a.stuck<5)return false;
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
 // A queued resident can already be standing at the shoe rack. Reserve
 // a bay clear of the *whole* departure path, not only its final point.
 function queueBay(i,p,now){
  const peer=actors[1-i],nav=navigator(objects),from=physical(p);
  const trace=(peer.trip?.legs||[]).flatMap(l=>l.keys.length?l.keys:l.path);
  const clear=q=>trace.every(k=>distance(q,k)>1.06);
  if(clear(from)&&from.z<12)return;
  for(const r of [1.26,1.86,2.65,3.3])for(let j=0;j<16;j++){
   const angle=Math.PI*j/8,x=from.x+Math.sin(angle)*r,z=from.z-Math.cos(angle)*r;
   const goal={x,z,kind:'pause',room:roomAt(x,z),pose:'idle',yaw:Math.PI-angle,label:'等候出门'};
   if(!goal.room||z>11.7||!clear(goal)||nav.margin(goal)<.36)continue;
   const legs=itinerary(p,goal,objects,cabinets[i],p.wear,.81,false,{...physical(peer.pose),radius:.87},i?cfg.scale:cfg.primaryScale||1);
   if(legs.length&&!legs.some(l=>l.target.blocked)&&clear(legs.at(-1).path.at(-1))&&clearsPlayer(legs,lease?.playerSeat))return {legs,began:now/1000};
  }
 }
 function door(i,visit,now,origin=actors[i].pose){
  const player=lease?.playerSeat,scale=i?cfg.scale:cfg.primaryScale||1;
  const plan=(from,goal,next)=>{
   const peer=actors[1-i].pose;
   const path=avoid=>itinerary(from,goal,objects,cabinets[i],next,i?.8:.84,false,avoid,scale);
   let legs=present(peer)&&path({...physical(peer),radius:.84});
   if(present(peer)&&onSharedSofa(from)&&(!legs.length||legs.some(l=>l.target.blocked)))return;
   // A route ending beside a temporarily occupied threshold cannot be
   // spliced to the porch. Plan to the exact door; the two clocks still
   // enforce separation and the waiting resident moves into a clear bay.
   if(!legs?.length||legs.some(l=>l.target.blocked)||
      goal.kind==='doorstep'&&distance(goal,legs.at(-1).path.at(-1))>.26)legs=path(null);
   if(player&&!clearsPlayer(legs,player))legs=path({...player,radius:.62});
   if(legs.length&&!legs.some(l=>l.target.blocked))return legs;
  };
  const legs=visitRoute({...cfg,scale,visit,exterior:cfg.exterior||2},origin,cabinets[i],plan);
  if(!clearsPlayer(legs,player))return;
  if(legs&&visit==='leaving')legs.at(-1).target.label='出门';
  return legs&&{legs,began:now/1000};
 }
 async function visit(a,now){
  const mode=cfg.visit;
  if(a.visit!==mode){clearTrip(a);a.token=null;a.visit=mode;a.manual=0}
  if(!a.trip){
   const plan=(from,goal,next)=>{
    const route=avoid=>itinerary(from,goal,objects,cabinets[1],next,.8,false,avoid,cfg.scale);
    const peer=actors[0].pose;
    let legs=present(peer)&&route({...physical(peer),radius:.84});
    if(present(peer)&&onSharedSofa(from)&&(!legs.length||legs.some(l=>l.target.blocked)))return;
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
  if(a.control&&links.tick(i,now))return;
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
   const peer=actors[1].pose;
   const avoid=onSharedSofa(a.pose)&&present(peer)?{...physical(peer),radius:.95}:null;
   const legs=itinerary(a.pose,target,objects,cabinets[0],outfit,.84,false,avoid);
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
  if(same){
   syncActivity(a.pose,action);syncActivity(a.trip?.legs.at(-1)?.target,action);
   if(action.beganAt)a.arrived=action.beganAt;
  }else{clearTrip(a);a.detours=0}
  if(!same||!a.trip){
   const keep=same&&still(a.pose)&&a.arrived&&!a.pose.watchTV;
   const trip=keep?seated(a.pose):route(i,a,action,now);
   if(!trip){
    // A busy destination can reject the first reservation before the
    // two routes even meet. Allow its owner to leave without putting
    // the due event back into the free-activity lottery.
    if(action.event&&present(actors[1-i].pose)){
     if(a.awaitSlot?.token!==action.token)a.awaitSlot={token:action.token,since:now};
     if(now-a.awaitSlot.since<120000){
      a.token=action.token;
      if(a.pose&&!a.pose.support)a.pose=waiting(a.pose);
      return;
     }
    }
    stop(a,i,now,action.kind);return;
   }
   a.awaitSlot=null;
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
  lease=null;links.offline();
  await refresh(now);
  // Media intent is persisted separately by the room/player. No live witness
  // means no advance of the playback clock, even if a URL is still selected.
  if(media.state==='playing'||media.state==='waiting')media={...media,state:'paused'};
  if(!layout.room?.tv&&!media.title)media=television();
  if(lastRead+5000<=now||!s){s=life.load();lastRead=now}
  crossing(now);
  await advance(0,now);await advance(1,now);
  emit(now,false);
 }
 function handoff(i,now){
  const a=actors[i],active=activityView(jobs[i].current().active);
  if(a.control||!a.trip||a.trip.detour||a.wait||a.visit||!a.pose||!a.manual&&a.token!==active?.token)return null;
  return {active,agenda:publicAgenda(jobs[i].current()),manual:Math.max(0,(a.manual-now)/1000),manualUntil:a.manual||0,arrived:a.arrived?Math.max(0,(now-a.arrived)/1000):null,
   legs:a.trip.legs,elapsed:Math.max(0,now/1000-a.trip.began)};
 }
 async function command(d,now){
  const occupied=!!lease&&now<lease.until;
  if(d.op==='probe')return {occupied};
  // An obsolete frame is not evidence of another active browser. Distinguish
  // an idle house (including the gap before the next background tick) from
  // a real transfer, without exposing the new owner's token.
  const elsewhere=occupied&&lease.id!==d.id;
  if(d.op==='enter'){
   if(typeof d.id!=='string'||!Number.isSafeInteger(d.seq)||!Number.isFinite(d.stamp)||d.stamp<stamp-3000)return {expired:true,occupied:elsewhere};
   // Browser locks do not span profiles. Entering a busy home is passive unless
   // the user explicitly requests a transfer. An old page cannot renew by racing enter.
   if(elsewhere&&d.takeover!==true)return {occupied:true,standby:true};
   if(occupied&&!elsewhere&&d.takeover!==true&&(d.owner!==lease.owner||d.seq<=lease.seq))return {expired:true,occupied:false};
   stamp=d.stamp;
   await refresh(now,true);
   lease=null;
   await background(now);
   lease={owner:++generation,id:d.id,seq:d.seq,until:now+6500};
   return {...links.packet(now,true),...extras(now),owner:generation,revision:layout.revision,main:handoff(0,now),guest:handoff(1,now)};
  }
  // A purchase requires the current scene lease but has its own revision.
  // Never advance the pose sequence or displace a concurrent heartbeat.
  if(d.op==='drink'){
   if(!occupied||elsewhere||lease.owner!==d.owner||ctx.signal.aborted)return {ok:false,error:'请在当前活动窗口重试。'};
   const result=await counter.order(d.order,now,views,i=>{
    if(i)return guest.vitals.refreshment(cfg.mode==='visit');
    lastRead=now;return s=life.refreshment();
   });
   if(result.gift?.resident==='companion')result.delivery=publishPeer(now,views,actors.map(a=>a.pose));
   return result;
  }
  if(!occupied||elsewhere||lease.owner!==d.owner||!Number.isSafeInteger(d.seq)||d.seq<=lease.seq)return {expired:true,occupied:elsewhere};
  if(!['sample','leave'].includes(d.op))throw Error('未知的场景请求');
  lease.seq=d.seq;lease.until=now+5000;
  if(Number.isSafeInteger(d.revision)&&d.revision!==layout.revision)await refresh(now,true);
  // Lease only. A release, owner transfer or timeout forgets this reservation.
  const seat=d.op==='sample'&&playerClaim(d.playerSeat);
  const item=seat&&seatTarget(objects,seat.support.id)?.support;
  lease.playerSeat=item&&distance(item,seat)<=Math.hypot(item.w,item.d)/2+.2?seat:null;
  if(d.op==='leave'&&!d.primary){lease=null;await background(now);return {ok:true}}
  prefs=settings(d,now);links.reconcile(d,prefs,now);media=television({...d.media,time:d.media?.seconds});
  for(const [i,id] of roles.entries()){
   const a=actors[i],p=poseOf(d[id]),token=i?d.guestToken:d.token;
   pendingLayers(a,p,guest.look?.(!!i));
   if(links.accept(i,d,p,now))continue;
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
  // Reuse the acknowledged scene sample. No extra polling or renderer tick.
  const live=d.live===true?{webRevision,live:views.map(v=>({
   room:v.room,place:v.place,position:v.position,destination:v.destination,kind:v.kind,
   action:v.action,content:v.content,startedAt:v.startedAt,updatedAt:v.updatedAt
  }))}:{};
  if(d.primary?.handset!=='phoneRead'&&d.companion?.handset!=='phoneRead')return {ok:true,...live,...links.packet(now),...extras(now)};
  const readers=jobs.map((job,i)=>{
   const c=actors[i].control;
   if(c?.kind==='phoneRead'&&c.arrived)return {kind:c.kind,token:actors[i].pose.activityToken,beganAt:c.arrived};
   const a=job.current().active;
   return a?.kind==='phoneRead'&&a.beganAt?{kind:a.kind,token:a.token,beganAt:a.beganAt}:null;
  });
  return {ok:true,readers,...live,...links.packet(now),...extras(now)};
 }
 const links=homeLinks(ctx,{actors,jobs,guest,bridge,route,door,queueBay,clearTrip,stepTrip,seated,serialize,background,emit,
  environment:()=>({cfg,caps,media,prefs,online:!!lease,playerSeat:lease?.playerSeat}),sky:now=>weather.read(now).weather});
 const interact=createCompany(links.book);
 const counter=drinkCounter(links.book,i=>residentKey(cfg,i));
 const extras=now=>({climate:weather.read(now),meeting,motionRevision:motions?.revision?.(),drink:counter.packet(now)});
 const ready=serialize(async()=>{
  await weather.init();
  const now=Date.now(),old=await ctx.config.read(file);
  await refresh(now,true);
  await links.book.init(now);
  if(layout.room?.lights)prefs=settings({manual:layout.room.lights},now);
  if(old?.version===1&&old.revision===layout.revision&&old.views?.length===2&&old.actors?.length===2){
   views=old.views;links.restore(old.light);prefs=settings({...old.prefs,manual:old.light?.manual||layout.room?.lights||old.prefs?.manual},now);
   for(const [i,a] of actors.entries()){
    const v=old.actors[i];
    if(v.identity?v.identity!==residentKey(cfg,i):i&&cfg.revision!==old.cfg)continue;
    if(v.control?.legs?.length){
     a.sampled=v.control.elapsed;
     a.trip={legs:v.control.legs,began:now/1000-v.control.elapsed};
    }
    const pose=restoreSofaContact(poseOf(v.pose),roles[i],objects);
    Object.assign(a,{...v,manual:v.manual?manualDeadline(v.manual,now):0,pose});
   }
  }
  await background(now);
 });
 void ready.catch(()=>{});
 const read=()=>{
  const now=Date.now(),v=frame(0,now),recentDrink=counter.context(0,now);
  return v&&recentDrink?{...v,recentDrink}:v;
 };
 life.connect(read,stateLine);
 registerHomeNow(ctx,read,()=>guest.selected?.(false)?.persona,undefined,identity=>links.book.allowed(identity));
 async function submit(d){
  const result=await serialize(()=>command(d,Date.now()));
  // A paired chat may be waiting on the same command queue. Wait for the
  // signed observation only after leaving that queue.
  if(result?.delivery){
   const {delivery,...packet}=result;
   await delivery;return packet;
  }
  return result;
 }
 const handler=async(req,res)=>{
  try{
   const d=req.method==='POST'&&String(req.headers['content-type']).startsWith('application/json')?await body(req,24576):null;
   if(!d&&req.method!=='GET')return reply(res,{error:'需要 JSON 请求'},400);
   const value=d?await submit(d):await serialize(async()=>{
    const now=Date.now();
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
 return {ready,read,command:submit,idle:()=>Promise.all([writes,links.book.save()])};
}
