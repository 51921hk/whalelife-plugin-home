/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {environmentAt,plainSky,updateSky} from './web/home-weather.mjs';
import {body,reply} from './bridge-peer.ts';

export const refreshPeriod=20*60*1000;
const debounce=60000;
const retryPeriod=5*60*1000;
const file='home-weather-v1.json';
export function weatherCode(code){
 if([0,1].includes(code))return 'sun';
 if([2,3,45,48].includes(code))return 'cloud';
 if([71,73,75,77,85,86].includes(code))return 'snow';
 if([51,53,55,56,57,61,63,65,66,67,80,81,82,95,96,99].includes(code))return 'rain';
 return null;
}
function coordinates(o){
 const valid=(n,limit)=>Number.isFinite(n)&&Math.abs(n)<=limit;
 if(valid(o?.latitude,90)&&valid(o.longitude,180))
  return {latitude:+o.latitude.toFixed(2),longitude:+o.longitude.toFixed(2)};
}
const temperature=v=>Number.isFinite(v)&&v>=-100&&v<=70;
function place(row){
 const coords=coordinates(row);
 if(!coords)return;
 const label=[row.city||row.name,row.admin1||row.region,row.country].filter(v=>typeof v==='string'&&v.trim());
 return {...coords,label:[...new Set(label)].join(' · ').slice(0,88)};
}
async function request(url,signal,fetcher){
 const res=await fetcher(url.href,{signal:AbortSignal.any([signal,AbortSignal.timeout(4800)]),credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'});
 if(!res.ok||Number(res.headers?.get('content-length'))>128000)throw Error();
 const b=await res.text();
 if(b.length>128000)throw Error();
 return JSON.parse(b);
}
export async function candidates(cmd,signal,fetcher=fetch){
 if(cmd.op==='locate'){
  const url=new URL('https://ipwho.is/');
  url.search=new URLSearchParams({lang:'zh-CN',fields:'success,country,region,city,latitude,longitude'});
  const result=await request(url,signal,fetcher);
  return result.success===true?[place(result)].filter(Boolean):[];
 }
 const q=typeof cmd.query==='string'?cmd.query.trim():'';
 if(typeof q!=='string'||q.length<2||q.length>70||/[\x00-\x1f]/.test(q))return [];
 const url=new URL('https://geocoding-api.open-meteo.com/v1/search');
 url.search=new URLSearchParams({name:q,language:'zh',count:'6',format:'json'});
 const result=await request(url,signal,fetcher);
 return (result.results||[]).slice(0,6).map(place).filter(Boolean);
}
export async function outsideWeather(location,signal,fetcher=fetch){
 const url=new URL('https://api.open-meteo.com/v1/forecast');
 url.search=new URLSearchParams({...coordinates(location),current:'temperature_2m,weather_code',temperature_unit:'celsius'});
 const {current}=await request(url,signal,fetcher);
 const weather=weatherCode(current?.weather_code);
 if(!weather||!temperature(current?.temperature_2m))throw Error();
 return {weather,temperature:Math.round(current.temperature_2m*10)/10};
}
// The private position exists only in this instance's local config. Never spread
// it into a scene, transport packet, error string or tool response.
export function createWeather(ctx,serialize,refresh,fetcher=globalThis.fetch){
 let saved=plainSky(),pending,timer,generation=0,stopped=false,lastAttempt=-Infinity;
 const life=new AbortController();
 const stop=()=>{stopped=true;clearTimeout(timer);life.abort();pending?.abort()};
 ctx.signal?.addEventListener('abort',stop,{once:true});
 function read(now){
  const {location,checkedAt,...state}=saved;
  return environmentAt(state,now);
 }
 function schedule(delay){
  clearTimeout(timer);
  if(stopped||!saved.location)return;
  timer=setTimeout(()=>void sync(),Math.min(refreshPeriod,Math.max(0,delay)));
  timer.unref?.();
 }
 function fresh(now){
  const age=now-lastAttempt;
  return age>=0&&age<debounce;
 }
 async function sync(){
  if(stopped||pending||!saved.location||fresh(Date.now()))return;
  lastAttempt=Date.now();
  const ticket=generation,controller=new AbortController();pending=controller;
  let sample;
  try{
   try{sample=await outsideWeather(saved.location,controller.signal,fetcher)}catch{}
   let delivery;
   await serialize(async()=>{
    if(stopped||generation!==ticket)return;
    const now=Date.now(),next={...saved,revision:saved.revision+1,checkedAt:now,stale:!sample};
    if(sample)Object.assign(next,sample,{syncedAt:now,since:now});
    try{await ctx.config.save(file,next)}catch{sample=null;return}
    if(stopped||generation!==ticket)return;
    lastAttempt=now;saved=next;delivery=refresh(now);
   });
   await delivery;
  }catch{}finally{
   if(pending===controller){pending=null;schedule(sample?refreshPeriod:retryPeriod)}
  }
 }
 async function init(){
  const v=await ctx.config.read(file);
  if(!v||!Number.isSafeInteger(v.revision)||!Number.isFinite(v.since))return;
  const copy=plainSky();
  for(const key of ['weather','auto','lights','plants']){
   try{updateSky(copy,{key,value:v[key]},0);copy[key]=v[key]}catch{}
  }
  saved={...copy,revision:v.revision,since:v.since};
  const loc=coordinates(v.location);
  if(v.real===true&&loc){
   Object.assign(saved,{location:loc,real:true,auto:false,stale:!!v.stale});
   const age=Date.now()-v.syncedAt;
   if(temperature(v.temperature)&&Number.isFinite(v.syncedAt)&&age>=0){
    Object.assign(saved,{temperature:v.temperature,syncedAt:v.syncedAt});
   }
   // A restart or a new scene asks immediately, even within the 20-minute
   // polling period. Dedupe failed attempts too, including across restarts.
   lastAttempt=Number.isFinite(v.checkedAt)&&v.checkedAt<=Date.now()?v.checkedAt:saved.syncedAt??-Infinity;
   if(fresh(Date.now()))schedule((saved.stale?retryPeriod:refreshPeriod)-(Date.now()-lastAttempt));
   else void sync();
  }
 }
 async function change(cmd){
  let delivery,fetchNow=false;
  const result=await serialize(async()=>{
   const now=Date.now(),manual=cmd.key==='weather'||cmd.key==='auto';
   let next;
   if(cmd.op==='refresh'||cmd.op==='load'){
    fetchNow=!!saved.location&&!pending&&!fresh(now);
    return cmd.op==='refresh'?{...read(now),cached:!fetchNow&&!pending}:read(now);
   }
   if(cmd.op==='follow'){
    const location=coordinates(cmd);
    if(!location)return {error:'纬度限 −90 到 90，经度限 −180 到 180'};
    if(saved.location&&saved.location.latitude===location.latitude&&saved.location.longitude===location.longitude){
     fetchNow=!pending&&!fresh(now);return read(now);
    }
    next={...read(now),real:true,location,auto:false,since:now,revision:saved.revision+1};
    delete next.temperature;delete next.syncedAt;delete next.stale;fetchNow=true;
   }else{
    next=updateSky(saved,cmd,now);
    if(manual)for(const k of ['location','temperature','real','syncedAt','stale','checkedAt'])delete next[k];
   }
   try{await ctx.config.save(file,next)}catch{return {error:'未能保存天气偏好'}}
   if(manual||fetchNow){
    generation++;lastAttempt=-Infinity;clearTimeout(timer);pending?.abort();pending=null;
   }
   saved=next;delivery=refresh(now);
   return read(now);
  });
  if(fetchNow)void sync();
  if(delivery){
   let timeout;
   try{await Promise.race([delivery,new Promise(done=>{timeout=setTimeout(done,450)})])}
   finally{clearTimeout(timeout)}
  }
  return result;
 }
 const handler=async(req,res)=>{
  res.setHeader?.('Cache-Control','no-store');
  try{
   const cmd=req.method==='GET'?null:req.method==='POST'&&/^application\/json/.test(req.headers['content-type']||'')?await body(req,1024):false;
   if(cmd===false)return reply(res,{error:'请求格式不正确'},400);
   if(cmd?.op==='search'||cmd?.op==='locate'){
    try{return reply(res,{places:await candidates(cmd,life.signal,fetcher)})}
    catch{return reply(res,{error:'暂时无法查询城市，可以手动输入经纬度。'})}
   }
   reply(res,cmd?await change(cmd):read(Date.now()));
  }catch{reply(res,{error:'天气或装饰未保存，请重试'},400)}
 };
 ctx.web.page('/plugins/home/weather',handler);ctx.web.api('/plugins/home/weather',handler);
 return {init,read,sync,stop};
}
