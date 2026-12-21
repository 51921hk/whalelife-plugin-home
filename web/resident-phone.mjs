/*! SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import * as T from './vendor/three.mjs';
import {videoSource} from './device.mjs';
import {screenPose,projectScreen} from './tv-panel.mjs';
import {modelBytes} from './model-cache.mjs';
import {loadModel} from './glb-model.mjs';

import {showPage,novel,bookName,novelTitle,novelIndex,pageAge} from './home-state.mjs';
import {groupScreen} from './living-panel.mjs';
export const usingPhone=p=>!!p?.handset&&!p.leaving&&(p.motion==='idle'||p.motion==='sit'&&p.transfer>=.90);

function screenContent(){
 const canvas=document.createElement('canvas');canvas.width=224;canvas.height=448;
 const ctx=canvas.getContext('2d'),texture=new T.CanvasTexture(canvas);
 texture.colorSpace=T.SRGBColorSpace;texture.generateMipmaps=false;texture.minFilter=T.LinearFilter;
 let clip=null,key='',cards=[],requested=0,pending=false,failed=false,revision=0;
 function text(t,x,y,size,color,weight=400){
  ctx.fillStyle=color;ctx.font=weight+' '+size+'px "Microsoft YaHei",sans-serif';ctx.fillText(t,x,y);
 }
 function box(x,y,w,h,r,fill){ctx.fillStyle=fill;ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill()}
 function wrapped(t,x,y,size,limit,lines){
  const chars=Array.from(t);
  for(let i=0;i<lines&&chars.length;i++)text(chars.splice(0,limit).join(''),x,y+size*1.5*i,size,'#33414b');
 }
 async function popular(){
  const now=performance.now();if(pending||requested&&now-requested<(failed?60000:600000))return;
  pending=true;requested=now;
  try{
   const r=await fetch('./bili-videos?q=&page=1',{signal:AbortSignal.timeout(9000)});
   if(!r.ok)throw Error();const data=await r.json();
   if(!Array.isArray(data.cards)||!data.cards.length)throw Error();
   cards=data.cards.filter(c=>typeof c.title==='string');failed=!cards.length;
  }catch{failed=true}finally{pending=false;revision++}
 }
 let lastToken=null,offset=0;
 function draw(mode,age,token){
  if(token!==lastToken){lastToken=token;offset=parseInt(token?.slice(0,4),16)||0;key=''}
  if(mode==='phoneBili')void popular();
  const page=mode==='phoneRead'?novelIndex(token,age):Math.max(0,Math.floor(age/(mode==='phoneChat'?3.7:5)));
  const next=mode+'/'+page+'/'+revision+(mode==='phoneChat'?groupScreen.version:'');if(next===key)return clip;key=next;clip=null;
  const read=mode==='phoneRead',bili=mode==='phoneBili';
  const bg=read?'#faf1de':bili?'#fff7fa':'#edf3ed',ink=read?'#5e493b':bili?'#c63870':'#365d4e';
  ctx.fillStyle=bg;ctx.fillRect(0,0,224,448);
  text(read?'《'+bookName+'》':bili?'哔哩哔哩':(groupScreen.name||'群消息').slice(0,10),14,34,18,ink,650);
  ctx.fillStyle=ink;ctx.fillRect(14,51,196,2);
  if(!read)showPage(token,'');
  if(read){
   const i=page,[heading,...body]=novel[i];
   showPage(token,novelTitle(token,age));
   text(heading,15,119,25,ink,650);body.forEach((line,j)=>text(line,15,175+j*38,18,'#594e42'));
   text((i+1)+' / '+novel.length,90,402,15,ink);
  }else if(bili){
   text('热门视频',14,93,25,ink,650);
   if(cards.length&&page%8>=2&&page%8<=5){
    const card=cards[(offset+Math.floor(page/8)*8+1)%cards.length];clip=videoSource(card.id);showPage(token,card.title);
    text('视频',14,148,18,ink);box(0,172,224,131,4,'#372f38');
    wrapped(card.title,14,337,17,11,2);text((card.author||'').slice(0,12),14,403,14,ink);
   }else if(cards.length){
    showPage(token,cards[(offset+page)%cards.length].title);
    for(let i=0;i<3;i++){const c=cards[(offset+page+i)%cards.length],y=116+i*94;
     box(12,y,200,84,12,'#fff');wrapped(c.title,20,y+24,16,11,2);text((c.author||'').slice(0,12),20,y+71,13,'#836678')}
   }else text(failed?'列表暂时未连接':'正在取回热门视频…',16,166,17,ink);
  }else{
   const rows=groupScreen.rows.slice(-4);
   if(!rows.length)wrapped(groupScreen.status,14,110,16,11,4);
   rows.forEach(({name:author,text:msg,self:mine},i)=>{
    const x=mine?36:12,y=78+i*83;text(author.slice(0,12),x,y,12,ink);
    box(x,y+6,174,51,11,mine?'#bde1c6':'#ffffff');wrapped(msg,x+8,y+27,15,10,2);
   });
  }
  box(77,432,70,4,2,ink);texture.needsUpdate=true;return clip;
 }
 return {texture,draw};
}

// The muted player sits behind the transparent WebGL canvas. The small depth-tested
// aperture reveals it only through the glass, so hands and furniture occlude it.
function handsetPlayer(stage,face,redraw){
 const panel={center:new T.Vector3(0,-.0045,.001),right:new T.Vector3(.033,0,0),up:new T.Vector3(0,.033*9/16,0)};
 const material=new T.ShaderMaterial({blending:T.NoBlending,
  vertexShader:'void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:'void main(){gl_FragColor=vec4(0.);}'});
 const aperture=new T.Mesh(new T.PlaneGeometry(.066,.066*9/16),material);
 aperture.position.copy(panel.center);aperture.visible=false;aperture.renderOrder=8;face.add(aperture);
 let pending=null,frame=null,current='',loaded=false;
 function stop(){pending?.abort();pending=null;
  if(frame){frame.pause();frame.removeAttribute('src');frame.load();frame.remove()}frame=null;current='';loaded=false;aperture.visible=false}
 function project(clip,camera){
  if(!clip||stage.hidden||document.hidden){if(frame)stop();return}
  face.updateWorldMatrix(true,false);
  const projected=projectScreen(screenPose(panel,face.matrixWorld),camera,stage,()=>false);
  if(!projected){aperture.visible=false;if(frame)frame.hidden=true;return}
  if(current!==clip.page){
   stop();current=clip.page;const host=document.createElement('video');frame=host;
   host.className='handset-video';host.title='主住户手机里的哔哩哔哩视频';host.tabIndex=-1;
   host.setAttribute('aria-hidden','true');host.muted=true;host.defaultMuted=true;host.playsInline=true;host.loop=true;
   const ctl=pending=new AbortController();
   host.onplaying=()=>{if(frame===host){loaded=true;redraw()}};
   host.onerror=()=>{if(frame===host){loaded=false;redraw()}};
   // A blocked embed must never cover the phone card or spawn a third-party frame.
   void fetch('./media-shelf?resolve='+encodeURIComponent(clip.page),{signal:ctl.signal})
    .then(r=>r.ok?r.json():null).then(data=>{
     if(frame!==host||!data?.url)return;
     host.src=data.url;return host.play();
    }).catch(()=>{});
   host.hidden=true;host.style.width=projected.w+'px';host.style.height=projected.h+'px';stage.prepend(host);
  }
  frame.style.transform=projected.transform;frame.hidden=!loaded;aperture.visible=loaded;
 }
 return {project,stop};
}

// On the bundled short-fingered rig a seated torso turn can move a tip
// across the bezel even with correctly spaced wrists. Cache hand indices
// once and solve a one-dimensional interval only while holding the phone.
export function bezelFit(template){
 const mesh=template.getObjectByProperty('isSkinnedMesh',true);
 if(mesh?.skeleton?.bones.length!==50)return null;
 const {position,skinIndex,skinWeight}=mesh.geometry.attributes;
 const ids=[],hands=mesh.skeleton.bones.map(b=>/Hand/.test(b.name));
 for(let i=0;i<position.count;i++){
  if(position.getY(i)>.44||Math.abs(position.getZ(i))<.208)continue;
  let w=0;
  for(let j=0;j<4;j++)if(hands[skinIndex.getComponent(i,j)])w+=skinWeight.getComponent(i,j);
  if(w>.29)ids.push(i);
 }
 if(!ids.length||ids.length>1800)return null;
 const m=new T.Matrix4(),v=new T.Vector3();
 let last=0;
 return grip=>{
  mesh.updateWorldMatrix(true,false);grip.updateWorldMatrix(true,false);
  m.copy(grip.matrixWorld).invert().multiply(mesh.matrixWorld);
  const pad=.03935,limit=.014;
  let lo=-limit,hi=limit;
  for(const i of ids){
   mesh.getVertexPosition(i,v).applyMatrix4(m);
   // Fade the constraint just outside the case to avoid an abrupt snap
   // when a thumb scrolls past an edge.
   const free=Math.max(0,Math.abs(v.z)-.0074,Math.abs(v.y-.036)-.0804);
   if(v.x<0)lo=Math.max(lo,v.x+pad-free*1.6);
   else hi=Math.min(hi,v.x-pad+free*1.6);
  }
  const next=lo<=hi?T.MathUtils.clamp(last*.91,lo,hi):(lo+hi)*.5;
  last=T.MathUtils.clamp(next,-limit,limit);
  grip.translateX(last*grip.scale.x);
 };
}

export function handheld(actor,template,stage,redraw){
 let fitBezel;
 const hands=['RightHand','LeftHand'].map(n=>template.getObjectByName(n));
 const head=template.getObjectByName('Head'),eyes=new T.Vector3(),mid=new T.Vector3(),local=new T.Vector3();
 const direction={yaw:0,pitch:0};
 // The avatar's wrist is not its gripping surface. Gather the pads once,
 // then measure against the two rails of the handset in its local frame.
 // The phone is attached to the right pad; the other hand follows laterally.
 const base=template.getObjectByProperty('isSkinnedMesh',true);
 const pad=[[],[]],space=new T.Matrix4(),sample=new T.Vector3(),shift=new T.Vector3();
 let reach,initialised=false;
 function attach(){
  if(!base?.skeleton)return;
  const a=base.geometry.attributes;
  if(!initialised){
   const side=base.skeleton.bones.map(b=>/^RightHand/.test(b.name)?0:/^LeftHand/.test(b.name)?1:-1);
   const reduced=a.position.count>70000,seen=new Set();
   for(let i=0;i<a.position.count;i++){
    const b=a.skinIndex.getX(i),k=side[b];
    if(k<0||a.skinWeight.getX(i)<.25||a._wear_keep&&a._wear_keep.getX(i)<.5)continue;
    if(reduced){
     // Retain the thumb contour; one support per small cell elsewhere.
     sample.fromBufferAttribute(a.position,i);
     const d=/Thumb/.test(base.skeleton.bones[b].name)?300:110;
     const cell=b*16777216+Math.round(sample.x*d)*65536+Math.round(sample.y*d)*256+Math.round(sample.z*d);
     if(seen.has(cell))continue;
     seen.add(cell);
    }
    pad[k].push(i);
   }
   initialised=true;
  }
  // Seat the lower bezel between the opposed thumb pads; index fingers
  // wrap toward the back rather than hovering below the screen.
  grip.translateZ(-.036);
  grip.translateY(.005);
  grip.updateWorldMatrix(true,false);
  base.updateWorldMatrix(true,false);
  space.copy(grip.matrixWorld).invert().multiply(base.matrixWorld);
  function rail(k){
   let gap=Infinity;
   for(const j of pad[k]){
    base.getVertexPosition(j,sample).applyMatrix4(space);
    const z=Math.abs(sample.z),y=sample.y;
    if(z>.0075||y<-.043||y>.111)continue;
    const edge=(k?-sample.x:sample.x)-.0385;
    gap=Math.min(gap,edge);
   }
   return gap;
  }
  const right=rail(0),left=rail(1);
  if(Math.abs(right)<.036){
   // Divide tight clearances across both rails immediately. The next pose
   // corrects the wrist span, so no fingertip has to pass through the case.
   const offset=Math.abs(left)<.038?Math.max(-left+.00038,right-.00057):right-.00057;
   shift.set(Math.min(offset,right+.00012)*grip.scale.x,0,0).applyQuaternion(grip.quaternion);
   grip.position.add(shift);
   // Correct the support wrist on the next solve, never stretch fingers
   // or rescale the phone. Ignore transients while the arms are rising.
   if(Math.abs(left)<.038){
    const error=(left+right-.00135)*.5*grip.scale.x;
    reach=T.MathUtils.clamp((reach??.131)-T.MathUtils.clamp(.52*error,-.004,.004),.09,.156);
   }
  }
 }
 function points(){
  for(let i=0;i<2;i++){
   // The wrist joint is at the cuff. Move into the fleshy part of each palm.
   const p=i?local:mid;p.set(i?.022:-.022,-.018,.024);hands[i].localToWorld(p);actor.worldToLocal(p);
  }
  mid.lerp(local,.5);
  // Compensate the asymmetric thumb reach. Both aim and pose use this centre.
  mid.z+=.020;mid.x+=.0005;
  eyes.set(0,.113,.110);head.localToWorld(eyes);actor.worldToLocal(eyes);
  return eyes.sub(mid);
 }
 function aim(){const d=points();direction.yaw=Math.atan2(-d.x,-d.z);direction.pitch=Math.atan2(d.y,Math.hypot(d.x,d.z));return direction}
 const grip=new T.Group();grip.scale.setScalar(1.66);grip.name='主住户手持手机';grip.visible=false;actor.add(grip);
 let display,player,clip,loading=false,retry=0;
 function stop(){clip=null;player?.stop()}
 window.addEventListener('pagehide',stop);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
 async function prepare(){
  if(loading||performance.now()<retry)return;loading=true;
  try{
   const {template}=await loadModel(await modelBytes('./models/handset.glb'));template.traverse(o=>{if(o.isMesh)o.castShadow=false});
   const panel=screenContent(),face=new T.Mesh(new T.PlaneGeometry(.066,.133),new T.MeshBasicMaterial({map:panel.texture,toneMapped:false}));
   face.position.set(0,.082,.0073);face.name='手机屏幕';template.add(face);template.position.y=-.044;
   grip.add(template);display=panel;player=handsetPlayer(stage,face,redraw);redraw();
  }catch{retry=performance.now()+15000}finally{loading=false}
 }
 function pose(p){
  if(!usingPhone(p)){grip.visible=false;if(clip)stop();return}
  if(!display){void prepare();return}
  // Track the evaluated palm after joint limits and arm avoidance, in metres.
  const d=points();grip.position.copy(mid);
  const pitch=T.MathUtils.clamp(Math.atan2(d.y,Math.hypot(d.x,d.z)),40*Math.PI/180,55*Math.PI/180);
  grip.rotation.set(-pitch,Math.atan2(d.x,d.z),.005*Math.sin(p.age*1.2),'YXZ');
  if(fitBezel===undefined)fitBezel=bezelFit(template);
  fitBezel?.(grip);
  attach();grip.visible=true;clip=display.draw(p.handset,p.handset==='phoneRead'?pageAge(p.activityToken):p.age,p.activityToken);
 }
 return {pose,aim,get span(){return reach??.131},project(camera){player?.project(clip,camera)},stop};
}
