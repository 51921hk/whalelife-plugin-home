/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
export function isTelevision(item,asset){
 if(item.device!==undefined)return item.device==='tv';
 return /电视|(?:^|[^a-z])tv(?:$|[^a-z])|television/i.test(asset.name)&&!/柜|墙|架|遥控|cabinet|stand|wall|remote/i.test(asset.name);
}
export function videoSource(input){
 if(typeof input!=='string'||input.length>2048)return null;
 const value=input.trim(),idPattern=/^(BV[0-9A-Za-z]{10}|av[1-9]\d{0,15})$/i;
 if(/^local-video:[a-f0-9-]{36}$/.test(value))return {page:value,kind:'local'};
 let id=value,part=1;
 if(!idPattern.test(id)){
  let u;try{u=new URL(value)}catch{return null}
  if(!['https:','http:'].includes(u.protocol)||u.username||u.password)return null;
  // A search result page belongs to the TV browser, never the video decoder.
  if(u.hostname==='search.bilibili.com')return null;
  if(!['www.bilibili.com','m.bilibili.com','bilibili.com'].includes(u.hostname))
   return {page:u.href,kind:'direct'};
  if(u.port)return null;
  const episode=u.pathname.match(/^\/bangumi\/play\/(ep|ss)([1-9]\d{0,12})\/?$/);
  if(episode){const [_,kind,id]=episode;return {page:'https://www.bilibili.com/bangumi/play/'+kind+id,kind:'episode',episode:kind==='ep'?id:null,season:kind==='ss'?id:null,embed:'https://player.bilibili.com/player.html?'+(kind==='ep'?'episodeId':'seasonId')+'='+id}}
  id=u.pathname.match(/^\/(?:zh-(?:Hans|Hant)\/)?video\/([^/]+)\/?$/)?.[1]??'';part=Number(u.searchParams.get('p')??1);
 }
 if(!idPattern.test(id)||!Number.isSafeInteger(part)||part<1||part>10000)return null;
 const bv=id.slice(0,2).toLowerCase()==='bv';id=(bv?'BV':'av')+id.slice(2);
 const query=new URLSearchParams({[bv?'bvid':'aid']:bv?id:id.slice(2),p:String(part),autoplay:'0'});
 return {kind:'bili',id,part,page:'https://www.bilibili.com/video/'+id+'/'+(part>1?'?p='+part:''),embed:'https://player.bilibili.com/player.html?'+query};
}
