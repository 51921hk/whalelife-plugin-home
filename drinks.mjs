/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {createHash} from 'node:crypto';
import {dateKey} from './daybook.mjs';
import {fixtureNear} from './web/vending.mjs';
import {roomAt} from './web/resident-path.mjs';
import {drinkById} from './web/drink-menu.mjs';

const roles=['primary','companion'];
const point=p=>Number.isFinite(p?.x)&&Number.isFinite(p.z);
const unavailable=['lying','sleep','nap','bathroom','bath','wardrobe','shoes','doorstep'];
function canReceive(p,player,now){
 if(!p||p.channel!=='scene'||!point(p.position)||p.outing||p.motion==='away'||!Number.isFinite(p.updatedAt)||now-p.updatedAt>5000)
  return '这位住户暂时不在身边，饮品仍在手上。';
 if(p.motion==='lie'||unavailable.includes(p.kind)||p.roomId==='bath')return '对方现在不方便接饮品，稍后再试吧。';
 if(!p.roomId||roomAt(player.x,player.z)!==p.roomId||Math.hypot(p.position.x-player.x,p.position.z-player.z)>2.35)
  return '进屋靠近对方再递给对方吧。';
}

// The daybook owns both the inventory revision and the footprint, so a
// stale window, double click or retry cannot hand out a second portion.
export function drinkCounter(book,identity){
 const owner=i=>createHash('sha256').update(identity(i)).digest('hex');
 function recent(i,now){
  const g=book.drink()?.gifts?.[i];
  if(!g||!drinkById(g.id)||!Number.isSafeInteger(g.at)||g.at>now||now-g.at>=600000||
     dateKey(now)!==dateKey(g.at)||g.owner!==owner(i))return null;
  return {id:g.id,at:g.at,resident:roles[i]};
 }
 function packet(now){
  const v=book.drink();
  return {revision:v?.revision??0,held:drinkById(v?.held)?.id??null,gifts:[recent(0,now),recent(1,now)]};
 }
 function context(i,now){
  const g=recent(i,now);
  return g?{at:g.at,name:drinkById(g.id).name}:null;
 }
 async function order(c,now,views,reward){
  const drink=packet(now),fail=error=>({ok:false,drink,error});
  if(!c||c.revision!==drink.revision)return fail('手里的饮品已更新，请重新确认。');
  if(!point(c.player)||!['buy','sip','give'].includes(c.op))return fail('请在第一人称视角操作。');
  const held=drink.held,i=c.op==='give'?roles.indexOf(c.resident):-1;
  if(c.op==='buy'&&held)return fail('手里已有一份饮品。');
  if(c.op==='give'&&(i<0||!held))return fail('请带上饮品并选择一位住户。');
  if(held&&c.id!=null&&c.id!==held)return fail('手里的饮品和选择不一致。');
  const item=drinkById(held||c.id);
  if(!item)return fail('请选择一份在售饮品。');
  if(!held&&fixtureNear(c.player)!=='vending')return fail('请靠近街角贩卖机选购。');
  const next={revision:drink.revision+1,held:c.op==='buy'?item.id:null,gifts:[...(book.drink()?.gifts||[])]};
  if(i>=0){
   const reason=canReceive(views[i],c.player,now);
   if(reason)return fail(reason);
   next.gifts[i]={id:item.id,at:now,owner:owner(i)};
  }
  try{await book.dispense(next,i,'收到你从街角买回的'+item.name,now)}
  catch{return fail('暂时无法保存，饮品没有变动。')}
  const result={ok:true,drink:packet(now)};
  if(i>=0){
   const {mood,energy}=reward(i);
   result.gift={...result.drink.gifts[i],mood,energy};
  }
  return result;
 }
 return {packet,context,order};
}
