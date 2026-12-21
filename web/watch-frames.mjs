/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */

const clean=s=>String(s||'').replace(/<[^>]{0,180}>/g,'').replace(/\s+/g,' ').trim().slice(0,240);
function seconds(str){
 const a=str.replace(',','.').split(':').map(Number);
 return a.reduce((s,v)=>s*60+v,0);
}
export function parseCaptions(input){
 const result=[];
 for(const block of input.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').split(/\n[ \t]*\n/)){
  const m=block.match(/^(?:[ \t]*)(\d{1,3}:\d\d(?::\d\d)?[,.]\d{1,3})\s*-->\s*(\d{1,3}:\d\d(?::\d\d)?[,.]\d{1,3})[^\n]*\n([\s\S]+)/m);
  if(!m)continue;
  const a=seconds(m[1]),b=seconds(m[2]),t=clean(m[3]);
  if(t&&b>a)result.push({a,b,t});
  if(result.length>=30000)break;
 }
 return result.sort((a,b)=>a.a-b.a);
}
export async function subtitleFile(file){
 if(!/\.(vtt|srt)$/i.test(file.name)||file.size>4*1024*1024)throw Error('请选择 4 MB 以内的 SRT 或 VTT 字幕。');
 const bytes=await file.arrayBuffer();
 let text;
 try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes)}catch{text=new TextDecoder('gb18030').decode(bytes)}
 const cues=parseCaptions(text);
 if(!cues.length)throw Error('没有找到有效的字幕时间轴。');
 return {name:file.name,cues};
}
export function recentLines(video,file){
 const at=video?.currentTime;
 if(!Number.isFinite(at))return [];
 const lines=[];
 const add=(a,b,t)=>{if(a<=at&&b>=at-25&&t)lines.push({time:a,end:b,text:clean(t)})};
 if(file?.cues){
  const rows=file.cues;
  let lo=0,hi=rows.length;
  while(lo<hi){const mid=(lo+hi)>>>1;if(rows[mid].a<=at)lo=mid+1;else hi=mid}
  for(let i=lo-1;i>=0&&i>=lo-100;i--){const r=rows[i];add(r.a,r.b,r.t)}
 }else try{
  for(const track of video.textTracks||[]){
   if(!['captions','subtitles'].includes(track.kind))continue;
   const list=track.cues;
   for(let i=0;i<(list?.length||0);i++){const c=list[i];if(c.startTime>at)break;add(c.startTime,c.endTime,c.text)}
   if(lines.length)break;
  }
 }catch{}
 return lines.sort((a,b)=>a.time-b.time).slice(-16);
}

// Sample on a media-time tick, never in the WebGL render loop. Only one encode
// may be outstanding. A late callback cannot repopulate a retired generation.
export function watchFrames(){
 let enabled=false,owner=null,epoch=0,busy=false,waiting=null,blocked='',last=-Infinity;
 const frames=[];
 function clear(){
  epoch++;
  if(waiting!==null)owner?.cancelVideoFrameCallback?.(waiting);
  frames.length=0;last=-Infinity;owner=null;busy=false;waiting=null;blocked='';
 }
 function enable(value){enabled=!!value;if(!enabled)clear()}
 function offer(video){
  if(!enabled||!video||video.paused||video.ended||video.seeking||video.readyState<2||!video.videoWidth)return;
  if(owner!==video||video.currentTime<last-.35){clear();owner=video}
  if(blocked||busy||video.currentTime-last<2.16)return;
  const ticket=epoch;busy=true;
  const grab=async(_,meta)=>{
   if(ticket!==epoch)return;
   waiting=null;
   let canvas;
   try{
    if(!enabled||video.paused||video.seeking||video.ended||video.readyState<2)return;
    const time=meta?.mediaTime??video.currentTime;
    if(time-last>4.5)frames.length=0;
    last=time;
    const start=performance.now(),scale=Math.min(1,640/Math.max(video.videoWidth,video.videoHeight));
    const width=Math.max(1,Math.round(video.videoWidth*scale)),height=Math.max(1,Math.round(video.videoHeight*scale));
    canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
    canvas.getContext('2d',{alpha:false}).drawImage(video,0,0,width,height);
    const draw=performance.now()-start;
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.72));
    if(ticket!==epoch)return;
    if(!blob||blob.size>240000)throw Error();
    const image=await new Promise((resolve,reject)=>{
     const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(blob);
    });
    if(ticket!==epoch)return;
    if(frames.length===4)frames.shift();
    frames.push({time:Math.round(time*1000)/1000,width,height,image,draw,ms:performance.now()-start});
   }catch(e){
    if(ticket===epoch){frames.length=0;blocked=e?.name==='SecurityError'?'跨域限制，无法读取画面':'画面暂不可读'}
   }finally{
    if(canvas){canvas.width=canvas.height=0}
    if(ticket===epoch)busy=false;
   }
  };
  if(video.requestVideoFrameCallback)waiting=video.requestVideoFrameCallback(grab);
  else void grab();
 }
 function read(video,iframe){
  if(iframe)return {reason:'跨域播放器，无法读取画面或核实进度',frames:[]};
  const list=video===owner&&enabled&&!video?.seeking&&!video?.paused?frames.filter(f=>f.time<=video.currentTime+.12&&f.time>=video.currentTime-12):[];
  return {reason:blocked,frames:list};
 }
 return {offer,enable,clear,read};
}

