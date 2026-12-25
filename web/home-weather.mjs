/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
// Local simulation, independent of camera, time-of-day preview and device location.
export const skies={sun:'晴',cloud:'阴',rain:'雨',snow:'雪'};
export const weatherInfo={sun:'晴天，天空晴朗',cloud:'阴天，云层遮住了日光',rain:'下雨，庭院里有雨丝',snow:'下雪，庭院里飘着雪花'};
export const wet=k=>k==='rain'||k==='snow';
export const plainSky=()=>({revision:0,weather:'sun',auto:false,lights:false,plants:false,since:0});
export const weatherPeriod=2*3600000;
const cycle=['sun','cloud','rain','cloud','snow','sun','cloud','rain'];
export function environmentAt(source,now){
 const v={...source};
 if(v.auto){
  const step=Math.max(0,Math.floor((now-v.since)/weatherPeriod));
  v.weather=cycle[(cycle.indexOf(v.weather)+step)%cycle.length];
 }
 return v;
}
export function updateSky(prev,cmd,now){
 const {key,value}=cmd||{};
 if(!['weather','auto','lights','plants'].includes(key)||
  (key==='weather'?typeof value!=='string'||!Object.hasOwn(skies,value):typeof value!=='boolean'))
  throw Error('请选择已有天气或装饰开关');
 const v={...prev};
 if(key==='weather'||key==='auto'){
  v.weather=environmentAt(prev,now).weather;v.since=now;
  if(key==='weather')v.auto=false;
 }
 v[key]=value;v.revision++;
 return v;
}
export const outdoor=k=>k==='garden'||k==='terrace';
export function freeFactor(k,sky,pair,preference='balanced'){
 if(wet(sky)&&outdoor(k)||pair?.blocked?.has(k))return 0;
 const inside=wet(sky)?k==='window'?2.8:['sofa','phoneRead','tv','tvPick','phoneBili'].includes(k)?1.75:1:1;
 const social=pair?.near?.has(k)?({solo:0.55,balanced:2.1,close:6}[preference]??1):1;
 return inside*social;
}
