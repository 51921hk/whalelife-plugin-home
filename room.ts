/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {randomUUID} from "node:crypto";
import type {Context} from "whalelife";
import {circuits,holdMs} from './web/home-circuits.mjs';
import {doorLeaves} from "./web/house.mjs";
import {isTelevision,videoSource} from "./web/device.mjs";

const doors:string[]=(doorLeaves as {id?:string}[]).map(leaf=>String(leaf.id));
type Tv={id:string,session:string,mode:"video"|"web",video:string,startedAt:number,keyword:string,page:number};
export type Room={revision:number,opened:string[],tv:Tv|null,lights?:Record<string,{on:boolean,until:number}>};
type World={room?:Room,revision:number,items:{id:string,assetId:string,video?:string,device?:string}[],assets:{id:string,name:string}[]};
export const roomOf=(state:World):Room=>state.room??{revision:0,opened:[],tv:null};

export function changeRoom(state:World,c:Record<string,unknown>){
 const room=roomOf(state);
 if(c.type==="light"){
  if(typeof c.id!=="string"||!Object.hasOwn(circuits,c.id)||typeof c.on!=="boolean")throw Error("无效的灯光分区。");
  room.lights={...room.lights,[c.id]:{on:c.on,until:Date.now()+holdMs}};
 }else if(c.type==="light-reset"){
  room.lights={};
 }else if(c.type==="door"){
  if(typeof c.open!=="boolean"||typeof c.id!=="string"||(c.id!=="all"&&!doors.includes(c.id)))throw Error("门扇无效。");
  room.opened=doors.filter(id=>c.id==="all"||id===c.id?c.open:room.opened.includes(id));
 }else if(c.type==="tv-forget-local"){
  const source=videoSource(c.video);
  if(source?.kind!=="local")throw Error("仅能移除本地视频。");
  // Compare the source, not just the television id. A later tune must win.
  let modified=false;
  for(const item of state.items)if(item.video===source.page){delete item.video;modified=true}
  if(modified)state.revision++;
  if(room.tv?.video===source.page)room.tv.video="";
  else if(!modified)return room;
 }else if(c.type==="tv-open"){
  const item=state.items.find(i=>i.id===c.id),asset=state.assets.find(a=>a.id===item?.assetId);
  if(!item||!asset||!isTelevision(item,asset)||typeof c.session!=="string"||!/^[a-f0-9-]{16,64}$/i.test(c.session))throw Error("电视无效。");
  if(room.tv?.id===item.id)return room;
  room.tv={id:item.id,session:c.session,mode:"video",video:c.standby===true?"":item.video||"",startedAt:Date.now(),keyword:"",page:1};
 }else{
  const tv=room.tv;
  if(!["tv-off","tv-tune","tv-mode"].includes(String(c.type)))throw Error("房间操作无效。");
  if(!tv||tv.id!==c.id||tv.session!==c.session)return room;
  if(c.type==="tv-off")room.tv=null;
  else if(c.type==="tv-tune"){
   const item=state.items.find(i=>i.id===tv.id),source=videoSource(c.video);if(!item||!source)throw Error("视频地址无效。");
   if(item.video!==source.page){item.video=source.page;state.revision++}
   Object.assign(tv,{video:source.page,mode:"video",startedAt:Date.now()});
  }else{
   if((c.mode!=="web"&&c.mode!=="video")||typeof c.keyword!=="string"||c.keyword.length>100||typeof c.page!=="number"||!Number.isInteger(c.page)||c.page<1||c.page>50)throw Error("电视页面无效。");
   if(tv.mode!=="video"&&c.mode==="video")tv.startedAt=Date.now();
   Object.assign(tv,{mode:c.mode,keyword:c.keyword,page:c.page});
  }
 }
 room.revision++;state.room=room;return room;
}
export type Changed=(kind:"room"|"furniture"|"settings",revision:number)=>void;
// Short, cancellable long polls work through the authenticated plugin bridge on both supported hosts.
export function roomChanges(ctx:Context):Changed{
 const epoch=randomUUID(),versions={room:-1,furniture:-1,settings:-1};let seq=0;
 const waiters=new Set<()=>void>();
 ctx.web.page("/plugins/home/room-changes",async(req,res,{signal})=>{
  const cursor=new URL(req.url||"/","http://localhost").searchParams.get("cursor");
  if(cursor===epoch+"."+seq&&!signal.aborted)await new Promise<void>(resolve=>{
   const done=()=>{clearTimeout(timer);waiters.delete(done);signal.removeEventListener("abort",done);resolve()};
   const timer=setTimeout(done,18000);waiters.add(done);signal.addEventListener("abort",done,{once:true});
  });
  if(signal.aborted||res.destroyed)return;
  res.writeHead(200,{"Content-Type":"application/json","Cache-Control":"no-store"});res.end(JSON.stringify({cursor:epoch+"."+seq,epoch,...versions}));
 });
 return (kind,revision)=>{versions[kind]=revision;seq++;for(const done of [...waiters])done()};
}
