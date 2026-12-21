/*! SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {width,depth,walls,rooms} from './house.mjs';

import {coreRadius,comfortRadius,marginRange,tableEdge,spatialBins,rugHeightSampler,rugLane,isRug} from './resident-space.mjs';
import {interactionPoses} from './resident-anchor.mjs';
export {coreRadius as clearance} from './resident-space.mjs';
import {withGarden} from './garden-life.mjs';
const clearance=coreRadius;
const gaps=walls.flatMap(w=>w.holes.filter(h=>h.kind==='door').map(h=>[w.axis,(h.a+h.b)/2]));
function axis(size,axis){
 const special=gaps.filter(g=>g[0]===axis).map(g=>g[1]),base=[];
 for(let v=.05;v<size;v+=.10)if(special.every(s=>Math.abs(s-v)>.045))base.push(v);
 return [...new Set([...special,...base])].sort((a,b)=>a-b);
}
const xs=axis(width,'x'),zs=axis(depth,'z'),nx=xs.length,n=nx*zs.length;
const nodes=Array.from({length:n},(_,i)=>{
 const x=xs[i%nx],z=zs[Math.floor(i/nx)];
 return {x,z,room:rooms.find(({bounds:b})=>x>=b[0]&&z>=b[1]&&x<=b[2]&&z<=b[3])?.id};
});
const arch=walls.flatMap(w=>{
 const result=[];let u=w.start;
 for(const h of [...w.holes.filter(h=>h.kind==='door'),{a:w.end,b:w.end}]){
  const mid=(u+h.a)/2,len=h.a-u,horiz=w.axis==='x';
  if(len>0)result.push({x:horiz?mid:w.at,z:horiz?w.at:mid,w:horiz?len:w.t,d:horiz?w.t:len,c:1,s:0});
  u=h.b;
 }
 return result;
});
const dist=(a,b)=>Math.hypot(b.x-a.x,b.z-a.z);
function inRoom(x,z){return rooms.find(({bounds:b})=>x>=b[0]&&z>=b[1]&&x<=b[2]&&z<=b[3])?.id}
const memo=new WeakMap();
let latestGeometry,latestNavigator;
function geometrySignature(objects){
 return JSON.stringify(objects.map(o=>[o.id,o.x,o.z,o.y,o.w,o.d,o.h,o.c,o.s,isRug(o)]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));
}
export function navigator(objects){
 if(memo.has(objects))return memo.get(objects);
 const signature=geometrySignature(objects);
 if(signature===latestGeometry){
  memo.set(objects,latestNavigator);
  return latestNavigator;
 }
 // Reserve the full-open leaf (including the pull) on the inside of both
 // wet-room doors. The narrow return to the washstand must go past its tip.
 const leaves=walls.flatMap(w=>w.holes.filter(h=>['bath','utility'].includes(h.id)).map(h=>{
  const length=h.b-h.a;
  return {x:h.hinge==='low'?h.a:h.b,z:w.at-length*.5,w:.102,d:length+.038,c:1,s:0};
 }));
 const boxes=[...arch,...leaves,...objects.filter(o=>o.y<1.55&&o.y+o.h>.065&&!isRug(o))].map(o=>({
  ...o,hx:o.w/2,hz:o.d/2,bx:(Math.abs(o.c)*o.w+Math.abs(o.s)*o.d)/2,bz:(Math.abs(o.s)*o.w+Math.abs(o.c)*o.d)/2
 }));
 const index=spatialBins(boxes,marginRange);
 function margin(p){
  let closest=Math.min(p.x,width-p.x,p.z,depth-p.z,marginRange);
  for(const o of index.at(p.x,p.z)){
   const x=p.x-o.x,z=p.z-o.z;
   if(Math.abs(x)>o.bx+closest||Math.abs(z)>o.bz+closest)continue;
   const dx=Math.max(0,Math.abs(x*o.c+z*o.s)-o.hx),dz=Math.max(0,Math.abs(z*o.c-x*o.s)-o.hz);
   closest=Math.min(closest,Math.hypot(dx,dz));
  }
  return closest;
 }
 // Exact swept disk against each oriented rectangle. Test crossing the two
 // edge slabs and the four round corners of the Minkowski sum.
 function safe(a,b,r=clearance,ignore){
  if([a,b].some(p=>p.x<r||p.z<r||p.x>width-r||p.z>depth-r))return false;
  const vx=b.x-a.x,vz=b.z-a.z,dd=vx*vx+vz*vz;
  for(const o of index.along(a,b)){
   if(ignore&&o.id===ignore)continue;
   if(Math.min(a.x,b.x)>o.x+o.bx+r||Math.max(a.x,b.x)<o.x-o.bx-r||
      Math.min(a.z,b.z)>o.z+o.bz+r||Math.max(a.z,b.z)<o.z-o.bz-r)continue;
   const x=(a.x-o.x)*o.c+(a.z-o.z)*o.s,z=(a.z-o.z)*o.c-(a.x-o.x)*o.s;
   const dx=vx*o.c+vz*o.s,dz=vz*o.c-vx*o.s;
   function slab(h,k){
    let lo=0,hi=1;
    if(Math.abs(dx)<1e-10){if(Math.abs(x)>h)return false}
    else{const u=(-h-x)/dx,v=(h-x)/dx;lo=Math.max(lo,Math.min(u,v));hi=Math.min(hi,Math.max(u,v))}
    if(Math.abs(dz)<1e-10){if(Math.abs(z)>k)return false}
    else{const u=(-k-z)/dz,v=(k-z)/dz;lo=Math.max(lo,Math.min(u,v));hi=Math.min(hi,Math.max(u,v))}
    return lo<=hi;
   }
   if(slab(o.hx+r,o.hz)||slab(o.hx,o.hz+r))return false;
   for(const X of [-o.hx,o.hx])for(const Z of [-o.hz,o.hz]){
    const t=dd?Math.min(1,Math.max(0,((X-x)*dx+(Z-z)*dz)/dd)):0;
    if((x+t*dx-X)**2+(z+t*dz-Z)**2<=r*r)return false;
   }
  }
  return true;
 }
 const margins=Float32Array.from(nodes,margin),edges=new Uint8Array(n*8);
 function nearest(p,room,check){
  let best=-1,d=Infinity;
  for(let i=0;i<n;i++){
   if(margins[i]<=clearance+.00001||room&&nodes[i].room!==room)continue;
   const dd=(p.x-nodes[i].x)**2+(p.z-nodes[i].z)**2;
   if(dd<d&&(!check||check(nodes[i]))){d=dd;best=i}
  }return best;
 }
 function clearOf(a,b,person){
  if(!person)return true;
  const dx=b.x-a.x,dz=b.z-a.z,t=Math.max(0,Math.min(1,((person.x-a.x)*dx+(person.z-a.z)*dz)/(dx*dx+dz*dz||1)));
  return (a.x+t*dx-person.x)**2+(a.z+t*dz-person.z)**2 >= person.radius**2;
 }
 function shortcut(a,b,minimum,person){
  if(!clearOf(a,b,person))return false;
  if(safe(a,b,comfortRadius))return true;
  if(!safe(a,b,minimum))return false;
  const length=dist(a,b);
  // Leave constrained endpoints progressively. A narrow starting point
  // must not give the entire shortcut permission to skim another cabinet.
  const startWidth=margin(a),endWidth=margin(b);
  for(let distance=.08;distance<length;distance+=.08){
   const t=distance/length;
   const limit=Math.min(comfortRadius,startWidth+.60*distance,endWidth+.60*(length-distance));
   if(margin({x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t})<limit-.016)return false;
  }
  return true;
 }
 function smooth(path,person){
  if(path.length<3)return path;
  const pulled=[path[0]];
  const widths=path.map(p=>margin(p));
  for(let first=0;first<path.length-1;){
   const allowed=[];
   let narrowest=comfortRadius;
   for(let i=first;i<path.length;i++){
    narrowest=Math.min(narrowest,widths[i]);
    allowed[i]=Math.max(coreRadius,narrowest-.012);
   }
   let last=path.length-1;
   while(last>first+1&&!shortcut(path[first],path[last],allowed[last],person))last--;
   pulled.push(path[last]);first=last;
  }
  const out=[pulled[0]];
  for(let i=1;i<pulled.length-1;i++){
   const a=pulled[i-1],p=pulled[i],b=pulled[i+1],d=dist(a,p),e=dist(p,b);
   let rounded=false;
   for(let k=Math.min(.76,.44*d,.44*e);k>.025;k*=.52){
    const arc=[];
    for(let j=0;j<=10;j++){
     const t=j/10,u=(1-t)**2*k/d,v=t*t*k/e;
     arc.push({x:p.x+(a.x-p.x)*u+(b.x-p.x)*v,z:p.z+(a.z-p.z)*u+(b.z-p.z)*v});
    }
    const buffer=Math.max(coreRadius,Math.min(comfortRadius,margin(p),margin(arc[0]),margin(arc.at(-1)))-.012);
    if((!person||arc.every(q=>clearOf(q,q,person)))&&safe(out.at(-1),arc[0])&&arc.every((q,j)=>!j||safe(arc[j-1],q,buffer))&&safe(arc.at(-1),b)){
     out.push(...arc);rounded=true;break;
    }
   }
   if(!rounded)out.push(p);
  }
  out.push(pulled.at(-1));return out;
 }
 function route(start,goal,person){
  if(person&&start)person={...person,radius:Math.max(0,Math.min(person.radius,dist(start,person)-.002))};
  const usableStart=start&&margin(start)>clearance,room=start&&inRoom(start.x,start.z);
  const first=start?nearest(start,room,usableStart?p=>clearOf(p,start,person)&&safe(p,start):null):-1;
  if(start&&first<0)return null;
  // Use a safe docking point and only admit a seat/bed contact if the
  // short transfer crosses no other furniture or intervening wall.
  const anchor=goal.anchor;
  const end=nearest(anchor||goal,goal.room,p=>clearOf(p,anchor||p,person)&&(!anchor||dist(p,anchor)<.5&&safe(p,anchor)));
  if(end<0)return null;
  if(!start)return [anchor||nodes[end]];
  const next=new Int32Array(n).fill(-1),cost=new Float64Array(n).fill(Infinity),done=new Uint8Array(n);
  const heap=[];
  function push(id,f){let i=heap.length;while(i){const k=(i-1)>>1;if(heap[k][0]<=f)break;heap[i]=heap[k];i=k}heap[i]=[f,id]}
  function pop(){
   const root=heap[0],v=heap.pop();if(!heap.length)return root[1];
   let i=0;while(2*i+1<heap.length){let j=2*i+1;if(j+1<heap.length&&heap[j+1][0]<heap[j][0])j++;
    if(heap[j][0]>=v[0])break;heap[i]=heap[j];i=j}
   heap[i]=v;return root[1];
  }
  cost[first]=0;push(first,dist(nodes[first],nodes[end]));
  const dirs=[-1,1,-nx,nx,-nx-1,-nx+1,nx-1,nx+1];
  while(heap.length){
   const u=pop();if(done[u])continue;done[u]=1;if(u===end)break;
   for(let k=0;k<8;k++){
    const v=u+dirs[k];
    if(v<0||v>=n||done[v]||Math.abs(v%nx-u%nx)>1||margins[v]<=clearance+.00001)continue;
    const ei=8*u+k;if(!edges[ei])edges[ei]=safe(nodes[u],nodes[v])?1:2;
    if(edges[ei]!==1||!clearOf(nodes[u],nodes[v],person))continue;
    const comfort=Math.max(0,comfortRadius-Math.min(margins[u],margins[v]))/(comfortRadius-coreRadius);
    const g=cost[u]+dist(nodes[u],nodes[v])*(1+comfort*comfort*10);
    if(g>=cost[v])continue;cost[v]=g;next[v]=u;push(v,g+dist(nodes[v],nodes[end]));
   }
  }
  if(!done[end]){
   // A clear sub-cell passage can fall between two grid columns. Retain
   // a directly visible connection after the normal route search fails.
   const finish=anchor||nodes[end];
   if(usableStart&&clearOf(start,finish,person)&&safe(start,finish))return [{x:start.x,z:start.z},{x:finish.x,z:finish.z}];
   return null;
  }
  const list=[];for(let i=end;i>=0;i=next[i])list.push(nodes[i]);list.reverse();
  if(usableStart&&dist(start,list[0])>.001)list.unshift({x:start.x,z:start.z});
  if(anchor&&dist(list.at(-1),anchor)>.00001)list.push(anchor);
  return smooth(list,person).map(({x,z})=>({x,z}));
 }
 const value={
  // Only consulted while planning a large pivot. Move along the nearest
  // tabletop's outward normal and sweep-check both ends of the short step.
  retreat(p){
   const normal={x:0,z:0},gap=tableEdge(p,index.at(p.x,p.z),.305,normal);
   if(gap>=coreRadius-1e-6&&gap<.305)for(const length of [.020,.015,.010]){
    const to={x:p.x+length*normal.x,z:p.z+length*normal.z};
    if(safe(p,to)&&margin(to)>=margin(p)-.00001)return to;
   }
   return null;
  },
  passingPoint(start,step,end){
   // Following a tight U-turn, open the shoulders' passing lane gradually
   // if the next segment follows the same worktop. Recover the exact dock.
   const dx=end.x-start.x,dz=end.z-start.z,length=Math.hypot(dx,dz);
   if(length<.35)return null;
   const normal={x:0,z:0},gap=tableEdge(end,index.at(end.x,end.z),.31,normal);
   const sx=step.x-start.x,sz=step.z-start.z;
   if(gap>=.31||normal.x*sx+normal.z*sz<.9*Math.hypot(sx,sz)||
      Math.abs(dx*normal.x+dz*normal.z)>.25*length)return null;
   for(const offset of [Math.min(comfortRadius-gap,length*.22),.065,.035]){
    const to={x:end.x+offset*normal.x,z:end.z+offset*normal.z};
    if(safe(step,to)&&safe(to,end)&&margin(to)>gap+.025)return to;
   }
   return null;
  },
  route,margin,safe,nearby:index.at,floorAt:rugHeightSampler(objects),lane:rugLane(objects),
  poses:goal=>interactionPoses(goal,safe),
  speedAt(p,pad){
   const gap=margin(p)-pad;
   const blend=Math.max(0,Math.min(1,(gap-coreRadius)/(comfortRadius-coreRadius)));
   return .37+.60*blend*blend*(3-2*blend);
  }
 };
 latestGeometry=signature;latestNavigator=withGarden(value);memo.set(objects,latestNavigator);return latestNavigator;
}
