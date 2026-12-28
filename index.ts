/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {createHash} from 'node:crypto';
import type { Context } from "whalelife";
import type { ServerResponse } from "node:http";
import { createReadStream } from "node:fs";
import { pipeline } from "node:stream/promises";
import { readFile, stat } from "node:fs/promises";
import { normalizeLook } from "./web/house.mjs";

import { surfaces } from "./web/material-samples.mjs";
import {mediaRoutes} from './living-media.mjs';
import { bilibiliRoutes } from "./bilibili.ts";
import {body as chatBody,reply as chatReply,createDialogue} from './bridge-peer.ts';
import {createBridge} from './bridge.ts';
import {modelStore} from './model-store.ts';
import {household} from './household.ts';
import {createResidents} from './residents.mjs';
import {startLife} from './life/index.ts';
import {touchSession} from './touch-session.ts';
import {roomChanges} from "./room.ts";
import { furnitureRoutes } from "./furniture.ts";

const base = "/plugins/home/";
import {hdIndex} from './web/hd-index.mjs';
import {starterIndex} from './web/starter-index.mjs';
const routes: Record<string,string> = {"routine-config.mjs":"routine-config.mjs","routine-panel.mjs":"routine-panel.mjs","home-state.mjs":"home-state.mjs","studio":"studio.html","preferences":"preferences.html","preferences.mjs":"preferences.mjs","sun.mjs":"sun.mjs","studio.css":"studio.css","house.mjs":"house.mjs","scene.mjs":"scene.mjs","app.mjs":"app.mjs","plan.mjs":"plan.mjs","vendor/three.mjs":"vendor/three.mjs","layout.mjs":"layout.mjs","furniture-view.mjs":"furniture-view.mjs","furniture.mjs":"furniture.mjs","furniture-images.mjs":"furniture-images.mjs"};
for(const file of ["permissions.mjs","home-ui.css","watch-gesture.mjs","motion-blend.mjs","motion-gestures.mjs","motion-props.mjs","routine-items.mjs","watch-frames.mjs","watch-controls.mjs","bridge-panel.mjs","household.mjs","household-panel.mjs","guest-model.mjs","roommates.mjs","passage.mjs","entry.mjs","home-runtime.mjs","model-cache.mjs","home-circuits.mjs","home-habits.mjs","zone-light.mjs","room-irradiance.mjs","touch-panel.mjs","resident.mjs","resident-activity.mjs","resident-path.mjs","resident-model.mjs","room-live.mjs","tv-browse.mjs","display-glb.mjs","display-model.mjs","texture-worker.mjs","finish-worker.mjs","display-worker.mjs","tv-panel.mjs","collision.mjs","pointer.mjs","device.mjs","television.mjs","architectural-materials.mjs","material-samples.mjs","material-panel.mjs","glb-model.mjs","glb-format.mjs","meshopt-worker.mjs","vendor/BufferGeometryUtils.mjs","vendor/DRACOLoader.mjs","vendor/GLTFLoader.mjs","vendor/SkeletonUtils.mjs","vendor/meshopt_decoder.mjs","vendor/draco_decoder.js"])routes[file]=file;
for (const file of ["player-talk.mjs","player-seat.mjs","first-person.css","first-person.mjs","first-walk.mjs","first-body.mjs","dialogue.mjs","dialogue.css","liquid.css","studio-shelf.mjs","journal.mjs","journal.css","home-weather.mjs","patio.mjs","weather-panel.mjs","weather.css"])routes[file]=file;
for (const [id,{detail}] of Object.entries(surfaces)) {
  if (id==="liquid") continue; // Generated in the renderer, including its swatch.
  for(const suffix of [id+"-color",id+"-sample",detail+"-normal",detail+"-rough"]){
    const file="surfaces/"+suffix+".webp";routes[file]=file;
  }
}
for (const file of ["living-panel.mjs","living-player.mjs","resident-phone.mjs","resident-stroll.mjs","agenda-panel.mjs","resident-agenda.mjs","home-period.mjs","home-light.mjs","courtyard.mjs","garden-life.mjs","street-map.mjs","door-craft.mjs","resident-expression.mjs","avatar-channels.mjs","resident-eyes.mjs","motion-fit.mjs","resident-contact.mjs","resident-spring.mjs","resident-ground.mjs","resident-space.mjs","resident-anchor.mjs","resident-nav.mjs","resident-rig.mjs","resident-stride.mjs","model-weight.mjs","room-frame.mjs","window-panel.mjs","wardrobe.mjs","closet-panel.mjs"])routes[file]=file;
for(const name of ['precision-policy','resident-lod','classic-guest-model','classic-resident-model','classic-resident-contact','classic-resident-rig','classic-resident-stride','wear','resident-rest','outfit-fit'])routes[name+'.mjs']=name+'.mjs';
for(let i=0;i<17;i++)for(const ext of ['webp','glb']){
 const file='wardrobe/'+i+'.'+ext;routes[file]=file;
}
for(const file of ['generate-lod.mjs','lod-worker.mjs','lod-build.mjs','lod-resize.mjs','lod-textures.mjs','lod-reduce.mjs','lod-pack.mjs','vendor/meshopt_simplifier.mjs'])routes[file]=file;
for(const file of ['closet-rules.mjs','closet-fit.mjs','closet-view.mjs','fitting-room.mjs','fitting-room.css','model-rules.mjs','model-panel.mjs','model-panel.css','layer-fit.mjs','layer-spring.mjs'])routes[file]=file;
routes['models/handset.glb']='models/handset.glb';
routes['vista.mjs']='vista.mjs';
for(const file of ['vista-kit.mjs','vista-homes.mjs','vista-street.mjs','vista-fence.mjs','villa.mjs','villa-roof.mjs','foliage.mjs','garden-air.mjs','celestial.mjs','sky.mjs'])routes[file]=file;
routes['models/default.glb']='models/大肥鱼.glb';
for(const name of ['mixamo.mjs','starter.mjs','starter-mesh.mjs'])routes[name]=name;
routes["surfaces/window-light.rgba16"]="surfaces/window-light.rgba16.gz";
function reply(res:ServerResponse,status:number,value:unknown) {
  res.writeHead(status,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});
  res.end(JSON.stringify(value));
}
import {installMotions} from './motion-store.ts';
for(const file of ['first-controls.mjs','vending.mjs','vista-drinks.mjs','drink-panel.mjs','drink-menu.mjs','drink-panel.css','motion-file.mjs','custom-motion.mjs','motion-panel.mjs','motion-panel.css'])routes[file]=file;
export function apply(ctx:Context) {
  const motions=installMotions(ctx);
  const library=modelStore(ctx);
  // Optional fixed local files. Never publish model paths or accept arbitrary filenames.
  const localRig=(name:string)=>new URL('./data/rig/'+name+'.glb',import.meta.url);
  const enabled=(name:string)=>stat(localRig(name)).then(f=>f.isFile()&&f.size>0,()=>false);
  for(const name of ['primary','companion'])ctx.web.page(base+'models/'+name+'.glb',async(req,res,{signal})=>{
    const path=localRig(name),info=await stat(path).catch(()=>null);
    if(!info?.isFile()){res.writeHead(404);res.end();return}
    res.writeHead(200,{'Content-Type':'model/gltf-binary','Content-Length':info.size,'Cache-Control':'private, no-store'});
    await pipeline(createReadStream(path),res,{signal});
  });
  // Optional local motion data only. Missing bank is a supported installation.
  ctx.web.page(base+"motion-bank.json",async (_,res,{signal})=>{
    const installed=new URL("./web/motion-bank.json",import.meta.url);
    const path=await stat(installed).then(()=>installed,()=>library.bank());
    const info=await stat(path).catch(()=>null);
    res.setHeader("Cache-Control","no-cache");
    res.setHeader("Content-Type","application/json");
    if(!info?.isFile()||info.size>8000000){res.end("null");return}
    res.end(await readFile(path,{signal}).catch(()=>"null"));
  });
  for(const name of ['starter-cache.mjs','starter-index.mjs','starter-worker.mjs'])routes[name]=name;
  for(const id of ['main','bath','guest','entry','utility','yard']){
    const file='starter/art'+id+'.bin';routes[file]=file;
  }
  routes['hd-index.mjs']='hd-index.mjs';
  for(const spec of Object.values(hdIndex)){
    if(!/^[a-f0-9]{64}$/.test(spec[3]))continue;
    const file='starter/hd-'+spec[3]+'.bin';routes[file]=file;
  }
  for(const hash of Object.keys(starterIndex)){
    if(!/^[a-f0-9]{64}$/.test(hash))continue;
    const file='starter/'+hash+'.bin';
    routes[file]=file;
  }
  for (const [route,file] of Object.entries(routes)) {
    ctx.web.page(base+route,async (req,res,{signal})=>{
      const path=new URL("./web/"+file,import.meta.url);
      if(file.startsWith("starter/hd-")){
        const info=await stat(path).catch(()=>null);
        if(!info){res.writeHead(204);res.end();return}
        res.writeHead(200,{"Content-Type":"application/octet-stream","Content-Length":info.size,"Cache-Control":"private, max-age=31536000, immutable","X-Content-Type-Options":"nosniff"});
        await pipeline(createReadStream(path,{highWaterMark:512*1024}),res,{signal});return;
      }
      if(file.startsWith("starter/")){
        const data=await readFile(path,{signal}).catch(()=>null);
        if(!data){res.writeHead(204);res.end();return}
        res.writeHead(200,{"Content-Type":"application/octet-stream","Content-Length":data.length,"Cache-Control":"private, max-age=31536000, immutable","X-Content-Type-Options":"nosniff"});
        res.end(data);return;
      }
      if(file.endsWith(".glb")){
        const info=await stat(path),tag='"'+info.size+'-'+info.mtimeMs+'"';
        res.setHeader("ETag",tag);res.setHeader("Cache-Control","private, no-cache");
        if(req.headers["if-none-match"]===tag){res.writeHead(304);res.end();return}
        if(route==="models/default.glb"&&new URL(req.url||"/","http://localhost").searchParams.get("render")==="1"){
          const source=await readFile(path,{signal});
          if(createHash("sha256").update(source).digest("hex")==="e7ed74aa1ceb7f50e397ed5ba421d694bf96cba7c1ecd68adca6dc1ef970cedc"){
            const display=await readFile(new URL("./web/starter/main.bin",import.meta.url),{signal}).catch(()=>null);
            if(display&&createHash("sha256").update(display).digest("hex")==="619aafd68ed833ce3bf238f57eb33eb5b2a8dc2ead0eda48691cba43b126602a"){
              res.writeHead(200,{"Content-Type":"model/gltf-binary","X-Home-Fit":"619aafd68ed833ce3bf238f57eb33eb5b2a8dc2ead0eda48691cba43b126602a","Content-Length":display.length,"X-Content-Type-Options":"nosniff"});
              res.end(display);return;
            }
          }
        }
        res.setHeader("Content-Type","model/gltf-binary");res.setHeader("Content-Length",info.size);
        res.setHeader("X-Content-Type-Options","nosniff");
        await pipeline(createReadStream(path),res,{signal});return;
      }
      const data=await readFile(path, {signal});
      res.setHeader("Content-Type",file.endsWith(".webp")?"image/webp":/\.m?js$/.test(file)?"text/javascript; charset=utf-8":file.endsWith(".css")?"text/css; charset=utf-8":"text/html; charset=utf-8");
      if(file.endsWith(".gz")){res.setHeader("Content-Encoding","gzip");res.setHeader("Content-Type","application/octet-stream")}
      res.setHeader("X-Content-Type-Options","nosniff");res.setHeader("Cache-Control","no-cache");
      if(file.endsWith(".html"))res.setHeader("Referrer-Policy","no-referrer");
      if(file.endsWith(".html"))res.setHeader("Content-Security-Policy","default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://i0.hdslb.com https://i1.hdslb.com https://i2.hdslb.com; connect-src 'self' blob: data:; worker-src 'self' blob:; media-src 'self' blob: https: http:; frame-src https://player.bilibili.com; object-src 'none'; frame-ancestors 'self'; base-uri 'none'");
      if(file==="meshopt-worker.mjs"||file==="lod-worker.mjs")res.setHeader("Content-Security-Policy","default-src 'self'; script-src 'self' 'wasm-unsafe-eval'");
      if(route==="studio"){
        const state=await library.state();
        const classic=!state.custom&&await enabled('primary');
        const pair=classic&&await enabled('companion');
        const zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
        res.end(data.toString("utf8")
          .replace('<!-- starter-cache -->','<link rel="modulepreload" href="./hd-index.mjs"><link rel="modulepreload" href="./starter-index.mjs"><link rel="modulepreload" href="./starter-cache.mjs">')
          .replace('<html lang="zh-CN">','<html lang="zh-CN" data-home-pack="1" data-welcome="'+Number(state.intro)+'" data-classic="'+(pair?"pair":classic?"primary":"off")+'" data-zone="'+zone+'">'));
      }else res.end(data);
    },route==="studio"?{title:"家",settings:true,navigation:true}:undefined);
  }
  const life=startLife(ctx);
  const guestTask=household(ctx,life.agenda.rhythm,library);
  life.agenda.rhythm.route(ctx,guestTask.vitals);
  touchSession(ctx);
  const changed=roomChanges(ctx);
  const readLayout=furnitureRoutes(ctx,changed);
  const bridge=createBridge(ctx,guestTask);
  const residents=createResidents(ctx,life,guestTask,bridge,readLayout,motions);
  const dialogue=createDialogue(ctx,residents.read,()=>guestTask.selected?.(false)?.persona);
  ctx.web.api(base+'dialogue',async(req,res,{signal})=>{
    let cmd;
    try{cmd=await chatBody(req,8192)}catch{return chatReply(res,{error:'需要有效的对话请求'},400)}
    if(!['primary','companion'].includes(cmd?.resident)||!['open','send','poll','stop','recent'].includes(cmd?.op)||cmd.op==='recent'&&cmd.resident!=='primary')
      return chatReply(res,{error:'请确认对话对象和操作'},400);
    try{
      await residents.ready;
      signal.throwIfAborted();
      const value=cmd.resident==='companion'?await bridge.dialogue(cmd,signal):await dialogue(cmd);
      chatReply(res,value);
    }catch{
      chatReply(res,{error:cmd.resident==='companion'?'同住者暂时离线，未转发给主住户':'暂时无法连接主会话，请稍后再试'});
    }
  });
  bilibiliRoutes(ctx);mediaRoutes(ctx,bridge);
  async function load() {
    const value=await ctx.config.read("house.json");
    if(!value||!Object.keys(value).length)return {revision:0,look:normalizeLook(JSON.parse(await readFile(new URL('./library/finishes.json',import.meta.url),'utf8')))};
    if(typeof value.revision!=="number"||!Number.isSafeInteger(value.revision)||value.revision<0)throw Error("无法识别存档版本");
    return {revision:value.revision,look:normalizeLook(value.look)};
  }
  ctx.web.page(base+"settings",async (_,res)=>reply(res,200,await load()));
  let tail=Promise.resolve();
  ctx.web.api(base+"settings",async(req,res,{signal})=>{
    if(req.headers["content-type"]?.split(";")[0].trim()!=="application/json")return reply(res,415,{error:"请提交 JSON 格式。"});
    let len=0;const chunks:Buffer[]=[];
    for await(const chunk of req){const bytes=Buffer.from(chunk);len+=bytes.length;if(len>8192)return reply(res,413,{error:"设置过大。"});chunks.push(bytes)}
    let look:ReturnType<typeof normalizeLook>,revision:number,legacy:boolean,noWindows:boolean,editing:boolean;
    try{const value=JSON.parse(Buffer.concat(chunks).toString("utf8"));look=normalizeLook(value.look);legacy=value.look.version<3;noWindows=value.look.windows===undefined;editing=value.editing===true;revision=value.revision;if(!Number.isSafeInteger(revision)||revision<0)throw Error("版本无效")}
    catch{return reply(res,400,{error:"房屋设置无效。"})}
    const next=tail.then(async()=>{
      signal.throwIfAborted();const old=await load();
      if(old.revision!==revision)return reply(res,409,{error:"另一窗口已保存修改。请载入新版本后再编辑。"});
      if(noWindows)look.windows=old.look.windows;
      if(!editing&&JSON.stringify(old.look.windows)!==JSON.stringify(look.windows))return reply(res,403,{error:"请先开启编辑。"});
      if(legacy)look.wallFinishes=old.look.wallFinishes;
      const value={revision:revision+1,look};signal.throwIfAborted();await ctx.config.save("house.json",value);changed("settings",value.revision);reply(res,200,value);
    });tail=next.catch(()=>{});await next;
  });
}
