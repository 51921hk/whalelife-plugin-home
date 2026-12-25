/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {environmentAt,plainSky,updateSky} from './web/home-weather.mjs';
import {activityTarget} from './web/resident-activity.mjs';
import {roomAt} from './web/resident-path.mjs';
import {windowTarget} from './web/resident-agenda.mjs';
import {distance,present,reserve,physical,slot} from './web/roommates.mjs';
import {body,reply} from './bridge-peer.ts';

export function createWeather(ctx,serialize,refresh){
 const file='home-weather-v1.json';
 let saved=plainSky();
 const read=now=>environmentAt(saved,now);
 async function init(){
  const v=await ctx.config.read(file);
  if(v&&Number.isSafeInteger(v.revision)&&Number.isFinite(v.since)){
   const copy=plainSky();
   for(const key of ['weather','auto','lights','plants']){
    try{updateSky(copy,{key,value:v[key]},0);copy[key]=v[key]}catch{}
   }
   saved={...copy,revision:v.revision,since:v.since};
  }
 }
 const handler=async(req,res)=>{
  res.setHeader?.('Cache-Control','no-store');
  try{
   const cmd=req.method==='GET'?null:req.method==='POST'&&/^application\/json/.test(req.headers['content-type']||'')?await body(req,1024):false;
   if(cmd===false)return reply(res,{error:'请求格式不正确'},400);
   let sent;
   const result=await serialize(async()=>{
    if(cmd){
     const v=updateSky(saved,cmd,Date.now());
     await ctx.config.save(file,v);saved=v;sent=refresh(Date.now());
    }
    return read(Date.now());
   });
   // Never hold the shared command queue while waiting for the peer:
   // a presence response can itself contain a command requiring this queue.
   if(sent){
    let timer;
    try{await Promise.race([sent,new Promise(done=>{timer=setTimeout(done,450)})])}
    finally{clearTimeout(timer)}
   }
   reply(res,result);
  }catch(e){reply(res,{error:'天气或装饰未保存，请重试'},400)}
 };
 ctx.web.page('/plugins/home/weather',handler);ctx.web.api('/plugins/home/weather',handler);
 return {init,read};
}

// Score only destinations the existing seat resolver would actually grant.
// The final path and reservation are still made by the normal movement code.
export function nearbyChoices(i,actors,objects,windows,allow=true){
 const other=actors[1-i],p=other.pose;
 if(!present(p))return null;
 const room=roomAt(p.x,p.z),occupied=[p,other.trip?.legs.at(-1)?.target].filter(present);
 const near=new Set(),blocked=new Set(),cooking=p.kind==='cook'&&p.motion==='idle'&&!p.leaving;
 const canJoin=i&&allow&&!p.sleeping&&!p.leaving&&!p.blocked&&p.motion!=='lie'&&!other.protected;
 for(const kind of ['sofa','meal','window','desk','cook']){
  if(kind==='window'&&!windows.length)continue;
  const data={activityKind:kind,activity:'',sleep:'awake'};
  const list=i&&kind==='desk'?objects.filter(o=>roomAt(o.x,o.z)==='guest'):objects;
  const goal=activityTarget(data,list);
  if(kind==='window')windowTarget(goal,windows,!!i);
  const target=reserve(i?'companion':'primary',goal,data,list,occupied);
  const seats=['sofa','meal','desk'].includes(kind);
  const unavailable=!target||seats&&!target.support||occupied.some(o=>
    slot(target)&&slot(target)===slot(o)||target.support&&o.support&&distance(o,target)<.8||
    kind==='window'&&distance(o,target)<.84);
  const matches=canJoin&&((target?.room===room&&room!=='bath'&&room!=='utility')||kind==='meal'&&cooking);
  const keys=kind==='sofa'?['sofa','phoneBili','phoneRead','phoneChat','tv','tvPick']:[kind];
  if(unavailable||matches)for(const k of keys)(unavailable?blocked:near).add(k);
 }
 const dining=!!canJoin&&p.kind==='meal'&&!p.waitMeal&&isSeated(p)&&!!p.support;
 return {near,blocked,dining,waiting:!!canJoin&&cooking&&near.has('meal')};
}

const common=new Set(['living','dining','foyer','passage']);
const unavailable=new Set(['bathroom','wash','wardrobe','groom','entryMirror','bed','sleep','nap','away','shoes','doorstep','desk','blocked','pause']);
const isSeated=p=>p.motion==='sit'&&(p.transfer??1)>=1;
const clear=p=>present(p)&&!unavailable.has(p.kind)&&!p.sleeping&&!p.touch&&!p.habit&&!p.entryAction&&!p.blocked&&!p.leaving&&
 !p.companion&&!p.mirror&&(p.motion==='walk'||p.motion==='idle'||isSeated(p));
export function occasion(poses,views){
 if(!poses.every(clear))return '';
 const [a,b]=poses,[x,y]=views.map(v=>v.roomId);
 const separation=distance(physical(a),physical(b));
 if(separation<.8)return '';
 if(isSeated(a)&&isSeated(b)&&slot(a)&&slot(b)&&slot(a)!==slot(b)){
  if(a.kind==='sofa'&&b.kind==='sofa'&&a.support.id===b.support.id&&separation<2.6)return 'sofa';
  if(a.kind==='meal'&&b.kind==='meal'&&!a.waitMeal&&!b.waitMeal&&x===y&&separation<3.4)return 'meal';
 }
 if(separation<6&&poses.some(p=>p.kind==='cook'&&p.motion==='idle')&&poses.some(p=>isSeated(p)&&p.kind==='meal'&&p.waitMeal))return 'kitchen';
 if(!common.has(x)||!common.has(y)||separation>3.35||poses.some(p=>p.handset||p.watchTV||p.worktop||isSeated(p)&&p.kind!=='sofa'))return '';
 // Living and dining are divided by the media wall. Only the hall is open.
 if(x!==y&&(x==='living'||y==='living'||separation>1.75))return '';
 return poses.some(p=>p.motion==='walk')?(separation<=1.85?'pass':''):'hello';
}
const lines={
 pass:[['嗨，','回头聊呀。'],['借过一下～','好，慢点走。']],
 hello:[['嗨，','正好碰上你。'],['忙完啦？','嗯，歇一会儿。'],['今天过得怎么样？','还不错呀。']],
 sofa:[['这里坐着真舒服。','我也这么觉得。'],['挨着坐会儿吧。','好呀。']],
 meal:[['一起吃吧。','好，慢慢吃。'],['开动啦！','嗯，一起吃。']],
 kitchen:[['饭快好啦。','我在餐桌这儿等你。']]
};
export function createCompany(book,rng=Math.random){
 let current=null,next=0,last='',checked=0;
 return function update(poses,views,now,allowed){
  const kind=allowed?occasion(poses,views):'';
  if(current&&now<current.end&&kind&&
     (current.kind===kind||['pass','hello'].includes(current.kind)&&['pass','hello'].includes(kind)))return current;
  current=null;
  if(!kind){last='';return null}
  if(kind===last&&now<checked||now<next)return null;
  checked=now+90000;last=kind;
  if(!book.canMeet(now,kind))return null;
  if(rng()>=(kind==='pass'?.23:.16))return null;
  const names=views.map((v,i)=>String(v.modelName||['主住户','同住者'][i]).replace(/[\x00-\x1f<>]/g,'').trim().slice(0,16));
  if(names[0]===names[1])names.splice(0,2,'主住户','同住者');
  const first=kind==='kitchen'?Number(poses[1].kind==='cook'):rng()<.5?0:1;
  const pool=lines[kind],words=[...pool[Math.floor(rng()*pool.length)]];
  if(words[0]==='嗨，')words[0]+=names[1-first]+'！';
  const text={hello:'碰面聊了两句',pass:'擦肩时打了招呼',sofa:'在沙发上并排坐了一会儿',meal:'在餐桌旁一起用餐',kitchen:'在厨房和餐桌旁搭了几句话'}[kind];
  book.meet(now,kind,names,text);next=now+20*60000;
  return current={kind,first,words,names,at:now,end:now+(kind==='pass'?3200:6800)};
 };
}
