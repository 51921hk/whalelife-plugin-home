/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import type {Context} from "whalelife";
import type {ServerResponse} from "node:http";

type Card={id:string,title:string,author:string,cover:string,duration:string};
type Listing={cards:Card[],more:boolean};
type Popular={bvid:string,title:string,pic:string,owner?:{name:string},duration:number};
const validId=/^BV[a-zA-Z0-9]{10}$/;
function cover(value:string){
 try{const url=new URL(value,"https://www.bilibili.com");if(/^i[0-2]\.hdslb\.com$/.test(url.hostname)&&url.pathname.startsWith("/bfs/"))return "https://"+url.hostname+url.pathname}catch{}
 return "";
}
function plain(text=""){
 const entities:Record<string,string>={amp:"&",quot:'"',apos:"'",lt:"<",gt:">",nbsp:" "};
 return text.replace(/&(amp|quot|apos|lt|gt|nbsp|#\d+|#x[\da-f]+);/gi,(match,key:string)=>{
  if(key[0]!=="#")return entities[key.toLowerCase()]??match;
  const n=key[1].toLowerCase()==="x"?parseInt(key.slice(2),16):Number(key.slice(1));
  return n>0&&n<=0x10ffff?String.fromCodePoint(n):"";
 }).trim();
}
function searchCards(html:string):Listing{
 const cards:Card[]=[],seen=new Set<string>();
 // Read only the public result cards. No page scripts, HTML or navigation links go to the client.
 const blocks=html.split(/<div\b[^>]*class="[^"]*\bbili-video-card\b(?![-_])[^"]*"/i).slice(1);
 for(const block of blocks){
  const id=block.match(/href="(?:https?:)?\/\/www\.bilibili\.com\/(?:zh-(?:Hans|Hant)\/)?video\/(BV[\da-zA-Z]{10})[/?"]/i)?.[1];
  const title=plain(block.match(/<h3\b[^>]*\btitle="([^"]*)"/i)?.[1]);
  if(!id||!validId.test(id)||!title||seen.has(id))continue;
  const image=block.match(/<img\b[^>]*\bsrc="([^"]+)"/i)?.[1]||"";
  const author=plain(block.match(/<span\b[^>]*class="[^"]*\bbili-video-card__info--author"[^>]*>([^<]*)/i)?.[1]);
  const duration=plain(block.match(/<span\b[^>]*class="[^"]*\bbili-video-card__stats__duration"[^>]*>([^<]*)/i)?.[1]);
  cards.push({id,title,author,cover:cover(plain(image)),duration});seen.add(id);
 }
 if(!cards.length&&!/没有找到|未找到|暂无.{0,4}结果|搜索结果为空|search-nodata|search-empty|vui_empty/i.test(html))throw Error("搜索页面暂不可用");
 return {cards,more:cards.length>=20};
}
function clock(seconds:number){
 if(!Number.isSafeInteger(seconds)||seconds<1)return "";
 const last=String(seconds%60).padStart(2,"0"),minutes=Math.floor(seconds/60);
 return minutes<60?minutes+":"+last:Math.floor(minutes/60)+":"+String(minutes%60).padStart(2,"0")+":"+last;
}
async function listing(keyword:string,page:number,signal:AbortSignal):Promise<Listing>{
 const url=new URL(keyword?"https://search.bilibili.com/all":"https://api.bilibili.com/x/web-interface/popular");
 if(keyword){url.searchParams.set("keyword",keyword);url.searchParams.set("page",String(page))}
 else{url.searchParams.set("pn",String(page));url.searchParams.set("ps","24")}
 const response=await fetch(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(12000)])});
 if(!response.ok)throw Error("B 站暂不可用");
 if(keyword)return searchCards(await response.text());
 const data=await response.json() as {code:number,data?:{list:Popular[],no_more:boolean}};
 if(data.code!==0||!Array.isArray(data.data?.list))throw Error("热门视频暂不可用");
 const cards=data.data.list.filter(v=>validId.test(v.bvid)&&v.title).map(v=>({
  id:v.bvid,title:v.title,cover:cover(v.pic),author:v.owner?.name||"",duration:clock(v.duration)
 }));
 return {cards,more:!!cards.length&&!data.data.no_more};
}
function reply(res:ServerResponse,status:number,body:unknown){
 res.writeHead(status,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});
 res.end(JSON.stringify(body));
}
export function bilibiliRoutes(ctx:Context){
 const cache=new Map<string,{until:number,data:Listing}>();
 ctx.web.page("/plugins/home/bili-videos",async(req,res,{signal})=>{
  const params=new URL(req.url||"/","http://localhost").searchParams,keyword=(params.get("q")||"").trim(),page=Number(params.get("page")??1);
  if(keyword.length>100||!Number.isInteger(page)||page<1||page>50)return reply(res,400,{error:"请缩短关键词或选择有效页码。"});
  const key=JSON.stringify([keyword,page]),saved=cache.get(key);
  if(saved&&saved.until>Date.now())return reply(res,200,saved.data);
  try{
   const data=await listing(keyword,page,signal);signal.throwIfAborted();
   if(cache.size>=48)cache.delete(cache.keys().next().value!);
   cache.set(key,{until:Date.now()+180000,data});reply(res,200,data);
  }catch{if(!signal.aborted)reply(res,502,{error:"暂时无法读取 B 站视频列表。可以重试，或粘贴视频链接直接播放。"})}
 });
}
