/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {awake} from './home-runtime.mjs';
const storageKey='whalelife-home-room-outbox-v1';
export function roomLive(apply,refreshOthers,notice){
 const receipts=new Map();
 function acknowledge(command,ok){
  receipts.get(command.op)?.(ok);receipts.delete(command.op);
 }
 let last=null,applied=-1,sending=false,queue=[],watch=null,epoch='',cursor='';
 try{const saved=JSON.parse(sessionStorage.getItem(storageKey)||'[]');if(Array.isArray(saved))queue=saved}catch{}
 function remember(){try{if(queue.length)sessionStorage.setItem(storageKey,JSON.stringify(queue));else sessionStorage.removeItem(storageKey)}catch{}}
 function show(force=false){
  if(last&&!queue.length&&(force||last.revision>applied)){applied=last.revision;apply(last)}
 }
 function accept(data){
  if(!last||data.revision>=last.revision)last=data;
  show();
 }
 async function read(){
  const res=await fetch('./room-state',{cache:'no-store'});if(!res.ok)throw Error('无法读取门和电视状态。');
  accept(await res.json());
 }
 async function flush(){
  if(!awake()||sending||!queue.length)return;
  sending=true;let retry=false;
  try{
   while(awake()&&queue.length){
    const op=queue[0],res=await fetch('./room-state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(op),keepalive:true});
    if(!res.ok){
     if(res.status>=500||res.status===401)throw Error();
     queue.shift();remember();acknowledge(op,false);notice('房间状态未保存，请重新操作。');await read();continue;
    }
    const data=await res.json();
    if(op.type==='tv-open'&&data.tv?.id===op.id&&data.tv.session!==op.session){
     for(const later of queue)if(later.session===op.session)later.session=data.tv.session;
    }
    queue.shift();remember();accept(data);acknowledge(op,true);
   }
   show(true);
  }catch{retry=true;notice('房间状态等待同步，连接恢复后会重试。')}
  finally{sending=false;if(retry&&awake())setTimeout(flush,1500)}
 }
 function send(command){
  const bytes=crypto.getRandomValues(new Uint32Array(4));
  queue.push({...command,op:Array.from(bytes,n=>n.toString(16).padStart(8,'0')).join('')});
  // Deleting the browser's only file requires a durable room update first.
  const op=queue.at(-1).op;
  const saved=command.type==='tv-forget-local'?new Promise(resolve=>receipts.set(op,resolve)):undefined;
  remember();void flush();return saved;
 }
 async function listen(){
  if(!awake()||watch)return;const current=new AbortController();watch=current;
  while(!current.signal.aborted){
   try{
    const res=await fetch('./room-changes?cursor='+encodeURIComponent(cursor),{cache:'no-store',signal:current.signal});
    if(!res.ok)throw Error();const event=await res.json();if(current.signal.aborted)break;
    const newHost=epoch!==event.epoch;
    if(newHost||!last||event.room>last.revision)await read();
    if(newHost||cursor!==event.cursor)refreshOthers(event);
    epoch=event.epoch;cursor=event.cursor;
   }catch{if(!current.signal.aborted)await new Promise(r=>setTimeout(r,1200))}
  }
 }
 window.addEventListener('home:suspend',()=>{watch?.abort();watch=null});
 window.addEventListener('home:resume',()=>{epoch='';void listen();void flush()});
 window.addEventListener('pagehide',()=>{
  watch?.abort();watch=null;
  // The page may disappear while the first request is waiting for its reply.
  if(queue.length>1)void fetch('./room-state',{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify(queue.slice(0,48)),keepalive:true}).catch(()=>{});
 });
 window.addEventListener('pageshow',()=>{void listen();void flush()});
 window.addEventListener('online',()=>{void flush()});
 void listen();void flush();
 return {send};
}
