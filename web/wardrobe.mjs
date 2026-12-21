/*! SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {roomAt} from './resident-path.mjs';
import {names,shelves} from './routine-items.mjs';
export {names,shelves};
// Use the Life server's local date even in a remote browser.
const zone=globalThis.document?.documentElement?.dataset.zone;
const clock=new Intl.DateTimeFormat('en-GB',{timeZone:zone||undefined,year:'numeric',month:'numeric',day:'numeric',hour:'numeric',hourCycle:'h23'});
export function daily(life){
 const t=Date.parse(life?.updatedAt);
 const {year,month,day,hour}=Object.fromEntries(clock.formatToParts(Number.isFinite(t)?t:Date.now()).map(p=>[p.type,+p.value]));
 const date=Math.floor(Date.UTC(year,month-1,day)/86400000);
 const home=shelves[0].items[date%4],out=shelves[1].items[date%5];
 const shoes=({5:15,6:16,7:date%2?0:4,11:2,12:3})[out];
 return {home,out,shoes,hour};
}
function front(o,offset=0){
 const c=Math.cos(o.yaw),s=Math.sin(o.yaw),depth=o.d/2+(/衣柜|衣帽柜|衣橱/.test(o.name)?.329:.43);
 return {x:o.x+s*depth+c*offset,z:o.z+c*depth-s*offset};
}
export function closets(objects){
 const inside=(o,room)=>roomAt(o.x,o.z)===room||roomAt(front(o).x,front(o).z)===room;
 const wardrobe=o=>/衣柜|衣橱|衣帽柜/.test(o.name);
 const main=objects.find(o=>wardrobe(o)&&inside(o,'main'));
 const hall=objects.filter(o=>inside(o,'foyer'));
 const bench=hall.find(o=>/换鞋凳/.test(o.name));
 const near=o=>bench?Math.hypot(o.x-bench.x,o.z-bench.z):0;
 const shoe=hall.filter(o=>/鞋.*柜/.test(o.name)&&o!==bench).sort((a,b)=>near(a)-near(b))[0]||bench;
 const outer=hall.find(o=>wardrobe(o)&&o!==shoe)||hall.find(wardrobe);
 return [main,outer,shoe||outer];
}
export function cabinetStop(cabs,i,label){
 const o=cabs[i],guest=i===0&&o&&roomAt(o.x,o.z)==='guest',place=guest?'客房衣柜':shelves[i].name,room=i?'foyer':guest?'guest':'main';
 const spot=o?front(o,i===2?Math.min(.35,o.w*.37):i===1?-Math.min(.22,o.w*.24):0):i?{x:9,z:11}:{x:18,z:5};
 return {...spot,room,place:o?place:i?'玄关':'主卧',label,entryAction:i===2?'shoes':i===1?'entryMirror':'',kind:'wardrobe',pose:'idle',yaw:0,lookAt:o?{x:o.x,z:o.z}:null};
}
export function desired(life,dest){
 const {home,out,shoes,hour}=daily(life);
 const night=dest.kind==='bed'&&(hour>=19||hour<8)&&
  (dest.sleeping||hour>=22||hour<7);
 const outfit=dest.pose==='away'?out:night?10:home;
 return {outfit,shoe:dest.pose==='away'?shoes:dest.pose==='lie'?-1:1};
}
export const shoeProtectionSeconds=120;
export function dressingStops(cabs,here,dest,want,autoIndoor=true){
 if(Number.isInteger(dest.dressShelf)){
  const wear=here?.wear||want,shoe=dest.dressShelf===2;
  const changing=!dest.wearPlan||dest.wearPlan.action==='wear';
  const next=!changing?wear:shoe?{...wear,shoe:want.shoe}:{...wear,outfit:want.outfit,picked:want.outfit!==10};
  return [{target:dest,wear,next,pause:shoe?3.6:5.5}];
 }
 const away=dest.pose==='away',steps=[];
 let wear=here?.wear||((away||dest.pose==='lie')?want:{outfit:14,shoe:1});
 if(wear.shoe===-1&&dest.pose!=='lie')wear={...wear,shoe:1};
 function stop(i,label,next){
  steps.push({target:cabinetStop(cabs,i,label),wear,next,pause:i===2?3.6:5.5});
  wear=next;
 }
 if(wear.picked&&!away&&dest.pose!=='lie')want={...want,outfit:wear.outfit};
 if(autoIndoor&&!away&&!(wear.indoorUntil>Date.now()/1000)&&wear.shoe!==1&&wear.shoe!==-1&&!(wear.shoeUntil>Date.now()/1000))
  stop(2,'换上拖鞋',{...wear,shoe:1});
 if(want.outfit!==wear.outfit||(!here&&!away&&dest.pose!=='lie')){
  const label=away?'挑选外出装':want.outfit===10?'换上紫色睡衣':'挑选今天的衣服';
  stop(away?1:0,label,{...wear,outfit:want.outfit,picked:false});
 }
 if(away&&want.shoe!==wear.shoe)stop(2,'挑选外出的鞋',want);
 // Ordinary travel never re-applies a wardrobe snapshot from before the stops.
 steps.push({target:dest,wear,next:dest.pose==='lie'?{...wear,shoe:-1}:wear,pause:0});
 return steps;
}
