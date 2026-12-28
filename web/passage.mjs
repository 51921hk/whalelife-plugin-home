/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {distance,physical,present,sweptDistance} from './roommates.mjs';
import {roomAt} from './resident-path.mjs';
import {track,stride} from './resident-stride.mjs';

// A reservation borrows time from a leg, never its target, ticket or seat.
// A visitor returning from a bay rejoins the exact same gait sample.
const step=.25;
const xy=p=>({x:p.x,z:p.z});
// Match the render-time rug lane before evaluating a swept pair. Never
// apply the lane twice when a bay starts on the adjusted contact.
export function contact(nav,p){
 if(!p||p.yielding||p.support||p.lane||!nav.lane)return physical(p);
 const lane=nav.lane({...p,floor:nav.floorAt(p.x,p.z)},nav.margin);
 return lane?{x:p.x+lane.dx,z:p.z+lane.dz}:p;
}
const lastKey=keys=>keys?.at(-1)?.t||0;
function locate(trip,t){
 let at=t;
 for(const leg of trip?.legs||[]){
  if(at<leg.duration-.001)return {leg,at:Math.max(0,at)};
  at-=leg.duration+leg.pause;
  if(at<0)return;
 }
}
// The receiver owns the original route. Client-only sidesteps must not
// advance its clock, including when the page closes halfway through one.
export function ticketTime(trip,elapsed){
 let left=elapsed,extra=0;
 for(const leg of trip?.legs||[]){
  for(const pass of leg.passes||[]){
   if(pass.local)extra+=Math.max(0,Math.min(pass.duration,left-pass.at))*(1-(pass.skip||0)/pass.duration);
  }
  left-=leg.duration+leg.pause;
  if(left<=0)break;
 }
 return Math.max(0,elapsed-extra);
}
export function passageSample(pass,dt,wear){
 const out=lastKey(pass.keys),back=pass.duration-dt;
 const moving=dt<out||back<out;
 const p=moving?stride(pass.keys,Math.min(dt,back)):pass.point;
 if(moving&&back<out){p.vx*=-1;p.vz*=-1;p.angular*=-1}
 return {...p,wear,age:dt,kind:'yield',pose:'idle',motion:moving?'walk':'idle',room:roomAt(p.x,p.z)||'garden',
  label:moving?'侧身让路':'在通道旁等候',place:'',yielding:true};
}
function insert(actor,pass){
 const {leg,at}=actor.location;
 (leg.passes??=[]).push({...pass,at,local:actor.ticket||undefined});
 leg.duration+=pass.duration;
 actor.extend?.(pass.duration);
}
function priority(a){
 const p=a.pose,d=a.trip?.legs.at(-1)?.target;
 if(p.leaving||p.support&&d?.support?.id!==p.support.id)return 6;
 const origin=a.location?.leg.leave?.target;
 // Do not invert priority the moment the rise animation ends: the
 // resident still has to clear the throat between cushion and table.
 if(origin?.sharedSeat&&distance(physical(p),origin)<4.3)return 6;
 const here=roomAt(p.x,p.z);
 if((here==='utility'||here==='bath')&&d?.room!==here)return 5;
 if(p.z>12.54&&p.x<6&&d?.kind!=='terrace')return 4;
 if(d?.kind==='terrace'||d?.kind==='sofa'||d?.room==='utility'||d?.room==='bath')return -2;
 return 0;
}
function corridor(line,at,limit){
 let prev=line[0],until=-1;
 for(let k=1;k<line.length;k++){
  if(sweptDistance(prev,line[k],at,at)<limit)until=k;
  prev=line[k];
 }
 return until;
}
// Points on either side of the single-file stairs connect only through
// their surveyed landing. All other candidates must be walkable end-to-end.
function pocket(nav,who,other,r){
 const start=who.line[0],peer=other.line[0],base=distance(start,peer);
 if(who.pose.support||who.pose.leaving||nav.margin(start)<.28)return;
 const axis=Math.atan2(start.z-peer.z,start.x-peer.x);
 const safe=(a,b)=>nav.safe(a,b)&&sweptDistance(a,b,peer,peer)>=Math.min(r,base-.000001);
 const options=[];
 function offer(point,via=[]){
  if(distance(point,peer)<r+.12||nav.margin(point)<.305)return;
  if(point.x<1.34&&point.z>12.5&&point.x<start.x)return;
  if(corridor(other.line,point,r+.055)>=0)return;
  const path=[xy(start),...via,point];
  let cost=0;
  for(let k=1;k<path.length;k++){
   if(!safe(path[k-1],path[k]))return;
   cost+=distance(path[k-1],path[k]);
  }
  options.push({path,cost:cost-.38*nav.margin(point)});
 }
 if(Math.abs(start.x-12.18)<.35&&start.z>=11.1&&start.z<14.3){
  if(start.z>=12.08){
   for(const x of [10.35,14.04])offer({x,z:14.69},[{x:12.18,z:14.21}]);
  }else{
   for(const x of [11.04,12.55])offer({x,z:9.75},[{x:12.18,z:10.94}]);
  }
 }
 for(const d of [.68,.92,1.13,1.39,1.78,2.24,2.85,3.54,4.2]){
  for(let k=0;k<16;k++){
   const u=axis+k*Math.PI/8;
   offer({x:start.x+d*Math.cos(u),z:start.z+d*Math.sin(u)});
  }
  if(options.some(c=>c.cost<d))break;
 }
 // Around a bend, the nearest useful bay can be hidden by the door
 // jamb. Try the regular navigation graph, checking every connecting
 // segment against the other resident. Never cross the facade here.
 if(!options.length&&start.z<12.07){
  const bays=[];
  for(const d of [1.7,2.6,3.5,4.5])for(let k=0;k<8;k++){
   const x=start.x+Math.cos(k*Math.PI/4)*d,z=start.z+Math.sin(k*Math.PI/4)*d;
   const room=roomAt(x,z),point={x,z};
   if(!room||room==='bath'||room==='utility'||z>12||nav.margin(point)<.42||corridor(other.line,point,r+.08)>=0)continue;
   bays.push({x,z,room,anchor:point});
  }
  for(const target of bays.slice(0,4)){
   const line=nav.route(start,target,{...xy(peer),radius:r});
   if(line?.length>1)offer(target.anchor,line.slice(1,-1));
   if(options.length)break;
  }
 }
 const chosen=options.sort((a,b)=>a.cost-b.cost)[0];
 if(!chosen)return;
 const path=chosen.path,yaw=Math.atan2(path.at(-1).x-path.at(-2).x,path.at(-1).z-path.at(-2).z);
 const keys=track(path,who.pose.yaw,yaw,.76,nav.speedAt,null,null,who.scale||1,who.gait);
 return {point:{...path.at(-1),yaw},keys};
}
function stationary(a){return {point:{...xy(a.line[0]),yaw:a.pose.yaw||0}}}
function clearAfter(one,two,delay,start,r){
 const n=Math.ceil(delay/step),len=one.length-1;
 for(let i=start;i<Math.min(len,start+28);i++){
  const j=Math.min(i+n,len);
  if(sweptDistance(one[i],one[i+1],two[j],two[Math.min(len,j+1)])<r)return false;
 }
 return true;
}
export function planPassage(nav,pair,follow,r=.86){
 if(!pair.every(a=>present(a.pose))||distance(physical(pair[0].pose),physical(pair[1].pose))>4.9)return;
 for(const a of pair){
  a.location=locate(a.trip,a.elapsed);
  if(a.location?.leg.passes?.some(p=>a.location.at<p.at+p.duration-.00001))return;
  a.line=[contact(nav,a.pose)];
 }
 if(!pair.every(a=>a.location))return;
 const [left,right]=pair;
 let touch=0;
 for(let k=1;k<=64;k++){
  for(const a of pair){
   const p=follow(a.trip,a.trip.began+a.elapsed+k*step);
   a.line.push(contact(nav,p));
  }
  if(!touch&&sweptDistance(left.line[k-1],left.line[k],right.line[k-1],right.line[k])<r+.025)touch=k;
  if(k===20&&!touch)return;
 }
 if(!touch)return;
 // When walking in file, let the person nearest the exit pull ahead.
 // Holding the other clock must not bring the pair any closer.
 const gap=distance(left.line[0],right.line[0]);
 if(gap<=r+.1&&gap>.65){
  for(const [first,second] of [[left,right],[right,left]]){
   if(second.pose.support)continue;
   const end=first.line[12];
   if(distance(end,second.line[0])<gap+.6)continue;
   if(corridor(first.line.slice(0,13),second.line[0],gap-.000001)>=0)continue;
   if(!clearAfter(second.line,first.line,3,0,r+.02))continue;
   insert(second,{...stationary(second),duration:3});return true;
  }
 }
 const order=priority(left)>=priority(right)?[right,left]:[left,right];
 for(const who of order){
  const other=who===left?right:left;
  // Behind a single exit there is no reverse refuge. Reserve the
  // approach outside instead of sending the occupant back into it.
  if(priority(who)>=4&&priority(other)<0)continue;
  const limit=r+.04;
  const last=corridor(other.line,who.line[0],limit);
  if(last<0){
   for(let n=2;n<=36;n+=2)if(clearAfter(who.line,other.line,n*step,0,limit)){
    insert(who,{...stationary(who),duration:n*step});return true;
   }
  }
  if(last>=62||who.pose.support||who.pose.leaving)continue;
  const bay=pocket(nav,who,other,r);
  if(!bay)continue;
  const out=lastKey(bay.keys);
  // Delay the priority walker only until the lateral sweep is clear.
  let freeze=distance(who.line[0],other.line[0])<r+.16?out:0;
  for(let j=1;j<other.line.length;j++){
   let min=Infinity;
   for(let i=1;i<bay.keys.length;i++)min=Math.min(min,sweptDistance(bay.keys[i-1],bay.keys[i],other.line[j],other.line[j]));
   if(min<limit){freeze=Math.max(freeze,out-(j-1)*step+.1);break}
  }
  let through=last;
  for(let i=1;i<bay.keys.length;i++){
   for(let j=Math.max(1,through+1);j<other.line.length;j++){
    if(sweptDistance(other.line[j-1],other.line[j],bay.keys[i],bay.keys[i])<limit)through=j;
   }
  }
  if(through>=62)continue;
  const clear=Math.max(out,freeze+Math.max(0,through)*step+.5);
  const duration=clear+out;
  if(freeze)insert(other,{...stationary(other),duration:freeze});
  insert(who,{...bay,duration});return true;
 }
}


// A standing player only displaces the obstructed arc of an indoor walk.
// A pass with 'skip' rejoins the original leg instead of walking back to its
// start. Keep its endpoint, seat, action and (server-owned) ticket intact.
export function skirtPlayer(nav,walker,player,other,follow){
 const {trip,elapsed,pose:p}=walker;
 if(!player||!trip||!p||p.motion!=='walk'||p.support||p.leaving||p.yielding||!roomAt(p.x,p.z))return false;
 const loc=locate(trip,elapsed);
 if(!loc||loc.leg.brake||loc.leg.passes?.some(v=>v.at+v.duration>loc.at))return false;
 const at=loc.at,leg=loc.leg,origin=trip.began+elapsed;
 const a=contact(nav,p),gap=distance(a,player);
 if(gap<.57999||gap>1.34||distance(a,p)>.02)return false;
 let crossed=false;
 for(let n=1;n<=26;n++){
  const skip=n*.2;
  if(at+skip>=leg.duration)break;
  const end=follow(trip,origin+skip);
  if(!end||end.motion!=='walk'||end.yielding||end.leaving||!roomAt(end.x,end.z))break;
  const finish=contact(nav,end),exit=distance(finish,player);
  if(exit<.61)crossed=true;
  if(!crossed||exit<.78||distance(end,finish)>.02||distance(a,finish)<.75)continue;
  const theta=q=>Math.atan2(q.z-player.z,q.x-player.x);
  const start=theta(a),turn=theta(finish)-start;
  const short=Math.atan2(Math.sin(turn),Math.cos(turn));
  for(const angle of [short,short-Math.sign(short)*Math.PI*2]){
   if(Math.abs(angle)>Math.PI*1.31)continue;
   const count=Math.max(3,Math.ceil(Math.abs(angle)/.34));
   for(const radius of [.67,.74]){
    const path=[xy(a)];
    for(let j=1;j<count;j++){
     const u=start+angle*j/count;
     path.push({x:player.x+radius*Math.cos(u),z:player.z+radius*Math.sin(u)});
    }
    path.push(xy(finish));
    const clear=(v,w)=>sweptDistance(v,w,player,player)>=.58-1e-7&&
     (!other||sweptDistance(v,w,other,other)>=.66)&&nav.safe(v,w);
    if(path.some((v,i)=>i&&!clear(path[i-1],v)))continue;
    const keys=track(path,p.yaw,end.yaw,.73,null,null,null,walker.scale||1,walker.gait);
    const duration=lastKey(keys);
    if(duration<=skip||duration>skip+8)continue;
    let prev=a;
    if(keys.some(k=>{
     const next=contact(nav,k),ok=clear(prev,next);prev=next;return !ok;
    }))continue;
    (leg.passes??=[]).push({at,skip,keys,duration,local:!!walker.ticket});
    leg.duration+=duration-skip;
    walker.extend?.(duration-skip);
    return true;
   }
  }
 }
 return false;
}
