/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import type {Context} from 'whalelife';
const cues={pat:'（家：玩家刚刚轻轻摸了摸你的头。）',cheek:'（家：玩家刚刚轻轻戳了一下你的脸颊。）'};

export function touchSession(ctx:Context){
 let pending=false,nextAt=0;
 ctx.web.api('/plugins/home/touch',async(req,res,{signal})=>{
  const respond=(body:object,status=200)=>{
   if(signal.aborted||res.destroyed)return;
   res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
   res.end(JSON.stringify(body));
  };
  if(req.method!=='POST'||req.headers['content-type']?.split(';')[0].trim()!=='application/json')return respond({error:'仅支持 JSON'},415);
  let kind:keyof typeof cues;
  try{
   const chunks:Buffer[]=[];let len=0;
   for await(const chunk of req){const b=Buffer.from(chunk);if((len+=b.length)>512)return respond({error:'请求过大'},413);chunks.push(b)}
   const value=JSON.parse(Buffer.concat(chunks).toString());
   if(value?.sync!==true||!['pat','cheek'].includes(value.kind))return respond({skipped:true},400);
   kind=value.kind;
  }catch{return respond({skipped:true},400)}
  if(typeof ctx.sessions?.current!=='function'||typeof ctx.sessions?.enqueue!=='function')return respond({unavailable:true},503);
  if(pending||Date.now()<nextAt)return respond({skipped:true,until:nextAt});
  pending=true;
  const active=AbortSignal.any([signal,ctx.signal,AbortSignal.timeout(150000)]);
  try{
   const sessionId=await ctx.sessions.current();active.throwIfAborted();
   if(!sessionId)return respond({skipped:true});
   // Reserve before enqueuing so two windows can never submit the same gesture together.
   nextAt=Date.now()+60000;
   const line=await ctx.sessions.enqueue({sessionId,text:cues[kind],signal:active,permission:'off',
    origin:{platform:'家',action:kind==='pat'?'摸头':'戳脸'},
    beforeRun:async()=>!active.aborted&&await ctx.sessions.current()===sessionId&&!active.aborted});
   if(active.aborted||await ctx.sessions.current()!==sessionId)return respond({skipped:true});
   respond({line,until:nextAt});
  }catch{respond({unavailable:true},503)}
  finally{pending=false}
 });
}
