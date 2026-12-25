/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
// Metres. East is +x, south is +z. Room bounds are inside finished faces.
export const width=19.80, depth=12.36, ceiling=2.70;
export const rooms=[
 {id:'living',name:'客厅',bounds:[0,5.73,7.155,12.36],base:'oak',hint:'与厨房相邻，南侧与西侧采光'},
 {id:'dining',name:'餐厅',bounds:[7.275,4.2,12.96,8.76],base:'stone',hint:'连接半开放厨房、玄关与两间卧室'},
 {id:'foyer',name:'玄关',bounds:[7.275,8.76,12.96,12.36],base:'stone',hint:'南侧入户，与餐厅相连'},
 {id:'kitchen',name:'厨房',bounds:[0,0,7.155,5.73],base:'stone',hint:'北窗采光，向餐厅及客厅敞开'},
 {id:'main',name:'主卧',bounds:[13.08,0,19.8,6.36],base:'oak',hint:'独立入口，北侧与东侧开窗'},
 {id:'guest',name:'客房',bounds:[13.08,6.48,19.8,12.36],base:'oak',hint:'独立入口，南侧与东侧开窗'},
 {id:'bath',name:'卫生间',bounds:[7.275,0,10.98,4.08],base:'tile',hint:'北侧高窗，由公共区域进入'},
 {id:'utility',name:'盥洗室',bounds:[11.1,0,12.96,4.08],base:'tile',hint:'紧邻卫生间，独立开门'}
];
export const finishes={liquid:'液态玻璃',oak:'浅橡木',walnut:'烟熏木',stone:'奶油洞石',tile:'雾灰瓷砖',parquet:'蜜色人字拼',terrazzo:'贝壳水磨石',marble:'雪纹大理石',cement:'暖灰微水泥'};
export const wallFinishes={liquid:'液态玻璃',ivory:'象牙白灰泥',sage:'鼠尾草灰泥',clay:'陶土粉灰泥',limestone:'浅砂洞石',panel:'白橡木饰面',linen:'亚麻织纹'};
export const defaultLook = () => ({
 version:3, windows:defaultWindows(), floors:Object.fromEntries(rooms.map(r=>[r.id,r.base])),
 wallFinishes:Object.fromEntries(rooms.map(r=>[r.id,'ivory']))
});
export function normalizeLook(input) {
 if(![1,2,3].includes(input?.version))throw Error('无法识别这份房屋设置');
 const result=defaultLook();
 for(const {id} of rooms){
  const floor=input.floors?.[id];
  if(typeof floor!=='string'||!Object.hasOwn(finishes,floor))throw Error('未知的地面材质');
  result.floors[id]=floor;
  if(input.version===3){
   const wall=input.wallFinishes?.[id];
   if(typeof wall!=='string'||!Object.hasOwn(wallFinishes,wall))throw Error('未知的墙面材质');
   result.wallFinishes[id]=wall;
  }
 }
 if(input.windows!==undefined)result.windows=normalizeWindows(input.windows);
 return result;
}
// Split a wall at room boundaries so each finished face belongs to its adjoining room.
export function wallSections(wall,start,end){
 const alongX=wall.axis==='x',axis=alongX?0:1,normal=1-axis;
 const cuts=new Set([start,end]);
 for(const {bounds} of rooms)for(const u of [bounds[axis],bounds[axis+2]])if(u>start&&u<end)cuts.add(u);
 const sorted=[...cuts].sort((a,b)=>a-b);
 return sorted.slice(1).map((b,i)=>{
  const a=sorted[i],u=(a+b)/2;
  const neighbor=sign=>{const n=wall.at+sign*(wall.t/2+.001);
   return rooms.find(({bounds:r})=>u>=r[axis]&&u<=r[axis+2]&&n>=r[normal]&&n<=r[normal+2])?.id};
  return {a,b,positive:neighbor(1),negative:neighbor(-1)};
 });
}
const win=(a,b,sill=.77,top=2.30)=>({a,b,sill,top,kind:'window'});
const door=(id,a,b,hinge='low',swing=1,entry=false)=>({a,b,sill:0,top:2.13,kind:'door',id,hinge,swing,entry});
// Each aperture is a through-opening in the wall mesh.
export const walls=[
 {axis:'x',at:-0.09,start:-0.18,end:19.98,t:.18,outer:'north',holes:[win(1.82,4.18),win(8.3275,9.4775,1.47,2.34),win(15.0925,18.0425)]},
 {axis:'x',at:12.45,start:-0.18,end:19.98,t:.18,outer:'south',holes:[win(1.645,4.505,.54),door('entry',11.66,12.7,'low',-1,true),win(15.82,18.26,.65)]},
 {axis:'z',at:-0.09,start:0,end:12.36,t:.18,outer:'west',holes:[win(7.3725,9.9225,.63)]},
 {axis:'z',at:19.89,start:0,end:12.36,t:.18,outer:'east',holes:[win(1.955,3.535),win(8.0575,10.1675)]},
 {axis:'z',at:7.215,start:0,end:4.2,t:.12,holes:[]},
 {axis:'z',at:7.215,start:6.3,end:10.77,t:.12,holes:[]},
 {axis:'x',at:4.14,start:7.215,end:11.04,t:.12,holes:[door('bath',8.965,9.965,'low',-1)]},
 {axis:'x',at:4.14,start:11.04,end:13.02,t:.12,holes:[door('utility',11.605,12.605,'high',-1)]},
 {axis:'z',at:11.04,start:0,end:4.08,t:.12,holes:[]},
 {axis:'z',at:13.02,start:0,end:12.36,t:.12,holes:[door('main',4.785,5.865,'low',1),door('guest',7.815,8.895,'low',1)]},
 {axis:'x',at:6.42,start:13.08,end:19.8,t:.12,holes:[]}
];
export const center=r=>[(r.bounds[0]+r.bounds[2])/2,(r.bounds[1]+r.bounds[3])/2];
export const area=r=>(r.bounds[2]-r.bounds[0])*(r.bounds[3]-r.bounds[1]);

export const doorLeaves=walls.flatMap(wall=>wall.holes.filter(hole=>hole.kind==='door'));
export function openDoorsFromHash(value){
 if(value==='0')return new Set();
 const all=doorLeaves.map(leaf=>leaf.id);
 if(!value||value==='1')return new Set(all);
 const ids=value.split(',');
 return new Set(ids.every(id=>all.includes(id))?ids:all);
}
export function doorHash(open){
 if(!open.size)return '0';
 if(open.size===doorLeaves.length)return '1';
 return doorLeaves.filter(leaf=>open.has(leaf.id)).map(leaf=>leaf.id).join(',');
}

const sides={north:'北墙',south:'南墙',west:'西墙',east:'东墙'};
export const windowZones=rooms.flatMap(r=>walls.filter(w=>w.outer).flatMap(w=>{
 const [x,z,X,Z]=r.bounds;
 if(!({north:!z,south:Z===depth,west:!x,east:X===width})[w.outer])return [];
 return [{id:r.id+'-'+w.outer,room:r.id,wall:w,name:r.name+' · '+sides[w.outer],
   min:w.axis==='x'?x:z,max:w.axis==='x'?X:Z}];
}));
export const zoneOf=id=>windowZones.find(z=>z.id===id);
export function defaultWindows(){
 return windowZones.flatMap(z=>z.wall.holes.filter(h=>h.kind==='window'&&h.a>=z.min&&h.b<=z.max)
  .map(({a,b,sill,top},i)=>({id:z.id+'-'+i,zone:z.id,a,b,sill,top})));
}
const gap=.10;
export function spaceFor(windows,zone,except){
 const z=zoneOf(zone);
 const cuts=[...z.wall.holes.filter(h=>h.kind==='door'&&h.a<z.max&&h.b>z.min),
  ...windows.filter(w=>w.zone===zone&&w.id!==except)].sort((u,v)=>u.a-v.a);
 let start=z.min+gap;const spaces=[];
 for(const cut of [...cuts,{a:z.max,b:z.max}]){
  if(cut.a-gap-start>=.40-1e-6)spaces.push([start,cut.a-gap]);
  start=cut.b+gap;
 }
 return spaces;
}
export function normalizeWindows(input){
 if(!Array.isArray(input)||input.length>32)throw Error('全屋最多放 32 扇窗。');
 const result=[],ids=new Set();
 for(const win of input){
  const {id,zone,a,b,sill,top}=win??{};
  if(typeof id!=='string'||!/^[a-z0-9-]{1,40}$/.test(id)||ids.has(id)||!zoneOf(zone))throw Error('请选择有效的外墙。');
  if(![a,b,sill,top].every(Number.isFinite)||b-a<.4-1e-6||top-sill<.4-1e-6)
   throw Error('窗宽和窗高至少为 0.4 米。');
  if(sill<0||top>ceiling-.05+1e-6)throw Error('窗台不能低于地面，窗顶不能超过 2.65 米。');
  if(!spaceFor(result,zone).some(([lo,hi])=>a>=lo-1e-6&&b<=hi+1e-6))
   throw Error('窗户与墙端、门或其他窗户至少留 0.1 米。');
  ids.add(id);result.push({id,zone,a,b,sill,top});
 }
 return result;
}
export function wallsWith(windows){
 return walls.map(w=>!w.outer?w:{...w,holes:[...w.holes.filter(h=>h.kind==='door'),
  ...windows.filter(h=>zoneOf(h.zone).wall===w).map(h=>({...h,kind:'window'}))].sort((l,r)=>l.a-r.a)});
}
