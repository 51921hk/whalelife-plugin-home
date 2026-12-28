/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {options,visionModels,danmaku,observer} from './watch-vision.ts';
import {watchSession} from './watch-session.ts';
import {videoSource} from './web/device.mjs';
import {randomUUID} from 'node:crypto';
import {pipeline} from 'node:stream/promises';
import {Readable} from 'node:stream';

// Only an MP4 URL returned by the platform resolver can acquire a ticket.
// Clients never supply an upstream URL, headers or credentials.
export function biliStreams(signal,request=fetch){
 const tickets=new Map();
 const valid=u=>u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&
  (/(^|\.)bilivideo\.(com|cn)$/.test(u.hostname)||/^upos-[a-z0-9-]+\.akamaized\.net$/.test(u.hostname));
 signal?.addEventListener('abort',()=>tickets.clear(),{once:true});
 function grant(address){
  let u;try{u=new URL(address)}catch{return ''}
  if(!valid(u))return '';
  const id=randomUUID(),now=Date.now();
  for(const [k,v] of tickets)if(v.until<=now)tickets.delete(k);
  if(tickets.size>=96)tickets.delete(tickets.keys().next().value);
  tickets.set(id,{u,until:now+4*3600000});
  return '/plugins/home/media-shelf?stream='+id;
 }
 async function serve(id,req,res,stop){
  const row=tickets.get(id),range=req.headers?.range;
  function fail(code){if(!res.destroyed&&!res.headersSent){res.writeHead(code,{'Cache-Control':'no-store'});res.end()}}
  if(!row||row.until<=Date.now())return fail(410);
  if(range&&!/^bytes=(?:\d{1,16}-\d{0,16}|-\d{1,16})$/.test(range))return fail(416);
  const timer=new AbortController(),deadline=setTimeout(()=>timer.abort(),12000);
  const abort=AbortSignal.any([signal,stop,timer.signal].filter(Boolean));
  let response;
  try{
   let u=row.u;
   for(let n=0;n<3;n++){
    response=await request(u,{signal:abort,redirect:'manual',headers:{
     'Accept-Encoding':'identity',Referer:'https://www.bilibili.com/',...(range?{Range:range}:{})}});
    if(![301,302,303,307,308].includes(response.status))break;
    await response.body?.cancel();
    u=new URL(response.headers.get('location'),u);if(!valid(u))return fail(502);
   }
   clearTimeout(deadline);
   const type=response.headers.get('content-type')||'',part=response.headers.get('content-range');
   if(![200,206].includes(response.status)||!response.body||!/^((video\/(mp4|x-m4v))|application\/octet-stream)(;|$)/i.test(type)||
    response.status===206&&!/^bytes \d+-\d+\/(\d+|\*)$/.test(part||'')){
    await response.body?.cancel();return fail(response.status===416?416:502);
   }
   const headers={'Content-Type':'video/mp4','Accept-Ranges':'bytes','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
   const len=response.headers.get('content-length');
   if(/^\d+$/.test(len||''))headers['Content-Length']=len;
   if(response.status===206)headers['Content-Range']=part;
   res.writeHead(response.status,headers);
   await pipeline(Readable.fromWeb(response.body),res,{signal:abort});
  }catch{if(!res.headersSent)fail(502);else if(!res.destroyed)res.destroy()}
  finally{clearTimeout(deadline);timer.abort()}
 }
 return {grant,serve};
}


const short=(s,n)=>typeof s==='string'?s.trim().slice(0,n):'';
export function mediaRoutes(ctx,bridge){
 const file='living-media-v1.json',blank={items:[],talk:{enabled:false,mode:'sometimes',seconds:90}};
 let tail=Promise.resolve();
 const visionFile='watch-vision-v1.json';
 async function load(){
  const [v,pref]=await Promise.all([ctx.config.read(file),ctx.config.read(visionFile)]);
  const book=Array.isArray(v?.items)?v:structuredClone(blank);
  if(pref?.mode)book.vision=pref;
  return book;
 }
 const streams=biliStreams(ctx.signal);
 const comments=danmaku(ctx.signal);
 const watch=watchSession(ctx,load,bridge,observer(ctx,comments));
 async function edit(c){
  const s=await load(),src=videoSource(c.source),i=s.items.find(x=>x.source===src?.page);
  if(c.op==='vision'){
   if(!['shared','native','text'].includes(c.mode)||typeof c.model!=='string'||c.model&&!visionModels(ctx).some(m=>m.id===c.model))throw Error('请重新选择已启用的聊天模型。');
   watch.stop();s.vision={mode:c.mode,model:c.model};await ctx.config.save(visionFile,s.vision);return s;
  }else if(c.op==='talk'){
   if(!['quiet','sometimes','often','custom'].includes(c.mode)||typeof c.enabled!=='boolean'||!(Number.isInteger(c.seconds)&&c.seconds>=10&&c.seconds<=3600))throw Error('自定义间隔为 10–3600 秒');
   watch.stop();
   const people=c.people??s.talk?.people??'primaryResident';
   if(!['primaryResident','roommate','both'].includes(people))throw Error('请选择陪看角色');
   s.talk={enabled:c.enabled,mode:c.mode,seconds:c.seconds,...(c.people||s.talk?.people?{people}:{})};
  }else if(c.op==='remove'){
   // Older shelves can contain non-playable search pages. Allow an exact
   // stored key to be removed even when it is no longer a video source.
   const target=src?.page??c.source;
   if(typeof target!=='string'||!target||!s.items.some(item=>item.source===target))throw Error('片单记录已变更');
   s.items=s.items.filter(item=>item.source!==target);
  }else if(!src)throw Error('视频地址无效');
  else if(c.op==='add'){
   if(!i&&s.items.length>=160)throw Error('片单已满');
   const data={source:src.page,title:short(c.title,120)||'未命名视频',episode:short(c.episode,60),intro:short(c.intro,600)};
   if(i)Object.assign(i,data);else s.items.push({...data,position:0,updated:0,finished:false});
  }else if(c.op==='progress'&&i){
   if(!Number.isFinite(c.position)||c.position<0||c.position>604800)throw Error('播放进度无效');
   if(c.writer!==undefined||c.sequence!==undefined){
    if(typeof c.writer!=='string'||!/^[a-f0-9-]{36}$/.test(c.writer)||!Number.isSafeInteger(c.sequence)||c.sequence<1)throw Error('播放进度序号无效');
    if(i.writer===c.writer&&c.sequence<=i.sequence)return s;
    i.writer=c.writer;i.sequence=c.sequence;
   }
   Object.assign(i,{position:c.position,updated:Date.now(),finished:c.ended===true});
  }else throw Error('片单记录已变更');
  const {vision,...shelf}=s;await ctx.config.save(file,shelf);return s;
 }
 async function api(url,signal){const r=await fetch(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(6500)])});if(!r.ok)throw Error();const b=await r.json();if(b.code!==0)throw Error();return b.data||b.result}
 async function resolve(src,signal){
  let title='',episode='',intro='',play,cid;
  if(src.kind==='bili'){
   const key=src.id.startsWith('BV')?'bvid='+src.id:'aid='+src.id.slice(2);
   const info=await api('https://api.bilibili.com/x/web-interface/view?'+key,signal),part=info.pages?.[src.part-1];
   if(!part)throw Error('分 P 不存在');cid=part.cid;title=info.title;intro=info.desc;episode=part.part;
   play='https://api.bilibili.com/x/player/playurl?'+key+'&cid='+part.cid;
  }else if(src.kind==='episode'){
   const season=await api('https://api.bilibili.com/pgc/view/web/season?'+(src.episode?'ep_id='+src.episode:'season_id='+src.season),signal);
   const ep=src.episode?season.episodes.find(v=>String(v.id)===src.episode):season.episodes[0];if(!ep)throw Error();
   cid=ep.cid;title=season.title;intro=season.evaluate;episode=ep.show_title||ep.long_title||ep.title;src.embed='https://player.bilibili.com/player.html?episodeId='+ep.id;
   play='https://api.bilibili.com/pgc/player/web/playurl?ep_id='+ep.id+'&cid='+ep.cid;
  }else throw Error('只支持 B 站节目');
  comments.prefetch(src.page,cid);
  let url='';
  try{const data=await api(play+'&qn=32&fnval=1&platform=html5',signal);
   if(data.durl?.length===1&&data.format?.includes('mp4')){const u=new URL(data.durl[0].url);url=streams.grant(u.href)}
  }catch{}
  return {title:short(title,120),episode:short(episode,60),intro:short(intro,600),url,embed:src.embed};
 }
 async function handle(req,res,{signal}){
  const reply=(code,x)=>{if(!signal.aborted&&!res.destroyed){res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(x))}};
  try{
   if(req.method==='GET'){const params=new URL(req.url,'http://localhost').searchParams;
    if(params.has('stream'))return streams.serve(params.get('stream'),req,res,signal);
    const source=params.get('resolve');if(!source){await tail;return reply(200,options(ctx,await load()))}
    const src=videoSource(source);if(!src||!['episode','bili'].includes(src.kind))throw Error('只支持 B 站节目');
    try{return reply(200,await resolve(src,signal))}
    catch{return reply(200,{unavailable:true,url:'',reason:'节目已失效或暂时无法访问，请检查分集、重试或换片。'})}}
   if(req.method!=='POST'||!req.headers['content-type']?.startsWith('application/json'))return reply(415,{error:'请使用 JSON'});
   let size=0;const parts=[];for await(const b of req){if((size+=b.length)>1360000)throw Error('请求过大');parts.push(b)}
   const c=JSON.parse(Buffer.concat(parts).toString());
   if(c.op==='watch-leave'){
    if(typeof c.watchId==='string'&&c.watchId)watch.stop(c.watchId);
    return reply(200,{ok:true});
   }
   if(c.op==='line'){
    try{await tail;return reply(200,await watch.speak(c,signal))}
    catch{ return reply(503,{error:'主会话未返回回复。请在 WhaleLife 查看当前会话。'}) }
   }
   const result=tail.then(()=>edit(c));tail=result.catch(()=>{});reply(200,options(ctx,await result));
  }catch(e){reply(400,{error:e.message||'节目资料暂不可用'})}
 }
 ctx.web.page('/plugins/home/media-shelf',handle);ctx.web.api('/plugins/home/media-shelf',handle);
}
