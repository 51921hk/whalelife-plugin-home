/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */

import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {randomBytes} from 'node:crypto';
import {Readable} from 'node:stream';
import {createBridge} from '../bridge.ts';
import {applyReceiver,sign,linkFile} from '../bridge-peer.ts';
import {watchSession} from '../watch-session.ts';
import {encounter} from '../web/bridge-panel.mjs';

const key=randomBytes(32).toString('hex'),base='/plugins/home/',signal=new AbortController().signal;
const events=[],requests=[];
const newSession=()=>'fixture='+randomBytes(16).toString('hex');
let sessionFixture=newSession(),logins=0,staleStatus=401,rejectAll=0,rotateOnLocal=false;
function instance(role,id){
 const data={[linkFile]:{key,role,persona:'k'}},routes={};
 const ctx={signal,data,routes,config:{read:async f=>structuredClone(data[f]||{}),save:async(f,v)=>{data[f]=structuredClone(v)}},
  personas:{list:()=>[{id:'k',name:'同住者'},{id:'s',name:'主住户'}]},
  sessions:{current:async()=>id,list:async()=>[{id,name:'主会话'},{id:'alternate',name:'另一个会话'}],
   async enqueue(job){
    assert.equal(job.permission,'off');assert(await job.beforeRun());
    events.push({id:job.sessionId,text:job.text,persona:job.persona});
    if(id==='local'&&rotateOnLocal){sessionFixture=newSession();rotateOnLocal=false}
    return 'reply from '+job.sessionId;
   }},
  web:{api:(path,handler)=>routes['POST'+path]=handler,page:(path,handler)=>routes['GET'+path]=handler}};
 return ctx;
}
const peer=instance('receiver','remote'),main=instance('sender','local');
await applyReceiver(peer);
const server=createServer(async(req,res)=>{
 if(req.url==='/api/login'){logins++;res.setHeader('Set-Cookie',sessionFixture);return res.end('{}')}
 const chunks=[];for await(const chunk of req)chunks.push(chunk);
 const bytes=Buffer.concat(chunks);
 requests.push(JSON.parse(JSON.parse(bytes.toString()).payload));
 if(rejectAll||req.headers.cookie!==sessionFixture){
  res.statusCode=rejectAll||staleStatus;
  return res.end(JSON.stringify({error:rejectAll===403?'未配对或请求过期':'请先登录'}));
 }
 const input=Object.assign(Readable.from([bytes]),{method:req.method,headers:req.headers});
 await peer.routes['POST'+req.url](input,res,{signal});
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
async function api(cmd,code=200){
 const method=cmd?'POST':'GET';
 const stream=Object.assign(Readable.from(cmd?[Buffer.from(JSON.stringify(cmd))]:[]),{method,headers:{'content-type':'application/json'}});
 let result;
 await main.routes[method+base+'bridge'](stream,{writeHead:n=>assert.equal(n,code),end:data=>result=JSON.parse(data)},{signal});
 return result;
}
const stop=()=>new Promise(r=>{server.close(r);server.closeAllConnections()});
try{
 const s={address:'http://127.0.0.1:'+server.address().port,enabled:true,persona:'k',session:'',daily:true};
 const task={token:'a',title:'制作蓝莓点心'};
 let bridge=createBridge(main,()=>task);
 assert.equal((await api()).online,false);
 for(const address of ['http://other.invalid:80','http://localhost:0','http://127.0.0.1:9/path','http://localhost:99999','http://127.0.0.1:9401@other.invalid'])
  await api({op:'test',settings:{...s,address}},400);
 const result=await api({op:'save',settings:s});
 assert(result.online);assert.equal(result.personas.length,1);assert(!JSON.stringify(result).includes(key));
 for(staleStatus of [401,403]){
  const n=requests.length,before=logins;
  sessionFixture=newSession();
  assert((await api()).online);
  assert.equal(logins,before+1);assert.equal(requests.length,n+2);
  assert.notEqual(requests[n].nonce,requests[n+1].nonce);
  assert.deepEqual(requests[n].data,requests[n+1].data);
 }
 staleStatus=401;
 for(rejectAll of [401,403]){
  const n=requests.length,before=logins;
  assert(!(await api()).online);
  assert.equal(logins-before,rejectAll===401?1:0);
  assert.equal(requests.length-n,rejectAll===401?2:1);
  rejectAll=0;assert((await api()).online);
 }
 const ping=sign(key,'request',{op:'info'});
 async function probe(data){
  const r=await fetch(s.address+base+'peer',{method:'POST',headers:{cookie:sessionFixture,'Content-Type':'application/json'},body:JSON.stringify(data)});
  await r.text();return r.status;
 }
 assert.equal(await probe(ping),200);assert.equal(await probe(ping),403);
 assert.equal(await probe(sign('wrong','request',{op:'info'})),403);
 assert(!(await api({op:'test',settings:{...s,persona:'s'}})).online);
 assert(!(await api({op:'test',settings:{...s,session:'not-real'}})).online);
 assert.equal(events.length,0);
 const meet={op:'meet',idle:true,room:'dining'};
 assert((await api(meet)).skipped);
 await api({op:'social',dialogue:true,cooldown:240});
 assert((await api({...meet,room:'bath'})).skipped);
 const beforeMeet=logins;
 rotateOnLocal=true; // The remote process restarts between the two speakers.
 const two=await Promise.all([api(meet),api(meet)]);
 assert.equal(logins,beforeMeet+1);
 assert.equal(requests.at(-1).data.op,'say');
 assert.deepEqual(requests.at(-2).data,requests.at(-1).data);
 assert.notEqual(requests.at(-2).nonce,requests.at(-1).nonce);
 assert.equal(two.filter(d=>d.line).length,1);
 assert.deepEqual(events.map(e=>e.id),['local','remote']);
 assert.equal(events[0].persona,undefined);assert.equal(events[1].persona,'k');
 assert.match(events[1].text,/reply from local/);
 bridge=createBridge(main,()=>task);
 assert((await api(meet)).skipped);assert.equal(events.length,2);
 await api({op:'social',dialogue:false,cooldown:60});
 const touch={op:'touch',kind:'pat',sync:true};
 assert((await api(touch)).line);assert((await api({...touch,kind:'cheek'})).skipped);
 assert((await api({op:'life',token:'stale'})).skipped);
 assert((await api({op:'life',token:task.token,title:'not real'})).line);
 assert.match(events.at(-1).text,/^（生活：.*蓝莓/);
 main.data['household-v1.json']={mode:'visit',visit:'inside',revision:4};
 assert((await api({op:'visit',revision:4})).line);
 assert((await api({op:'visit',revision:4})).skipped);
 main.data['household-v1.json']={mode:'visit',visit:'away',revision:6};
 assert((await api({op:'visit',revision:6})).line);
 assert.match(events.at(-1).text,/离开/);
 main.data['household-v1.json']={mode:'home'};
 let people='both';
 const watch=watchSession(main,async()=>({talk:{enabled:true,mode:'sometimes',people}}),bridge);
 const tv={state:'playing',together:true,roommateSeated:true,source:'https://example.invalid/film.mp4',time:73,title:'节目',text:'剧情'};
 assert((await watch.speak({...tv,roommateSeated:false},signal)).skipped);
 assert.equal((await watch.speak(tv,signal)).speaker,'primaryResident');
 assert.equal((await watch.speak(tv,signal)).speaker,'roommate');
 assert.match(events.at(-1).text,/主住户和玩家.*节目.*00:01:13/);
 assert((await watch.speak({...tv,text:''},signal)).skipped);
 const sofa={...tv,watchId:'bridge-relay',observation:{version:1}};
 const relay=await watch.speak({...sofa,text:'同住者，你看这个'},signal);
 assert.deepEqual(relay.replies.map(x=>x.speaker),['roommate','primaryResident']);
 assert.deepEqual(events.slice(-2).map(x=>x.id),['remote','local']);
 assert.match(events.at(-1).text,/同伴刚说的话.*reply from remote/);
 await watch.speak(sofa,signal);
 assert.deepEqual(events.slice(-2).map(x=>x.id),['local','remote']);
 assert.match(events.at(-1).text,/近期沙发对话.*同伴刚说的话.*reply from local/);
 await api({op:'save',settings:{...s,session:'alternate'}});
 people='roommate';
 const beforeSolo=events.length;
 assert.equal((await watch.speak(tv,signal)).line,'reply from alternate');
 assert.equal((await watch.speak(sofa,signal)).line,'reply from alternate');
 assert.deepEqual(events.slice(beforeSolo).map(e=>e.id),['alternate','alternate']);
 assert.match(events.at(-1).text,/^（陪看：你和玩家/);
 const pane=await bridge.dialogue({op:'open'},signal);
 assert.ok(pane.key);assert.deepEqual(pane.rows,[]);
 const msg={op:'send',key:pane.key,id:'12345678-1234-4abc-8701-123456789abc',text:'走到哪里了？'};
 await bridge.dialogue(msg,signal);
 const turn=await bridge.dialogue({op:'poll',key:pane.key},signal);
 assert.equal(turn.turn.state,'done');assert.equal(turn.turn.answer,'reply from alternate');
 assert.equal(events.at(-1).id,'alternate');assert.equal(events.at(-1).text,msg.text);
 const count=events.length;
 await bridge.dialogue(msg,signal);assert.equal(events.length,count);
 await stop();
 assert(!(await api()).online);
 const n=events.length;
 assert((await watch.speak(tv,signal)).offline);
 assert.equal(events.length,n);
 people='primaryResident';assert.equal((await watch.speak(tv,signal)).line,'reply from local');
 const idle={x:4,z:7,motion:'idle'};
 assert.equal(encounter(idle,{...idle,x:5}),'living');
 for(const field of [{motion:'walk'},{handset:'read'},{x:12},{watchTV:true},{entryAction:'shoes'}])assert(!encounter(idle,{...idle,...field}));
 console.log('Paired endpoints, queue identity, signed replay filter, activity/visit/touch, dialogue budget across reload, TV turn-taking and offline isolation passed.');
}finally{if(server.listening)await stop()}
