/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
// Bind once, per instance. Imported meshes can split lids, lashes, brows,
// clothing and fasteners across primitives with different target orders.
const limit=(v,lo=-1,hi=1)=>Number.isFinite(v)?Math.max(lo,Math.min(hi,v)):0;
const unit=x=>limit(x,0,1);
const smooth=(v,a,b)=>{const t=unit((v-a)/(b-a));return t*t*(3-2*t)};
const pulse=(t,a,b,c,d)=>smooth(t,a,b)*(1-smooth(t,c,d));
const names=new Map();
function aliases(key,s){for(const name of s.split(' '))names.set(name,key)}
aliases('blink','blink eyeblink eyesclosed eyeclose closeeyes まばたき 眨眼 闭眼 閉眼');
aliases('wink','wink winkleft winkright winkl winkr ウィンク 单眼眨眼 单眼闭合');
aliases('smile','smile mouthsmile happy joy 笑い 微笑 开心');
aliases('worry','worry worried sad sorrow troubled concern 担忧 难过 悲伤');
aliases('stern','stern angry anger annoyed 不悦 生气 怒り');
aliases('surprise','surprise surprised shock shocked amazed 惊讶 びっくり');
aliases('star','star stareyes eyestar sparkleeyes 星星眼 星眼');
aliases('left','lookl lookleft eyelookleft eyesleft gazeleft 向左看 左看');
aliases('right','lookr lookright eyelookright eyesright gazeright 向右看 右看');
aliases('up','looku lookup eyelookup eyesup gazeup 上看');
aliases('down','lookd lookdown eyelookdown eyesdown gazedown 下看');
aliases('hair','sway hairsway hairtipsway hairendsway hairbounce fringesway bangsway 发梢 发梢摆动 头发摆动');
aliases('skirt','breeze skirtbreeze skirtbounce skirtsway hemsway hemflutter pleatsway 裙摆 裙摆摆动');
const compact=s=>s.toLowerCase().replace(/[\s_.:\-]/g,'');
const side=s=>s==='left'||s==='l'?'L':s?'R':'';
export function channelName(raw){
 const n=compact(raw).replace(/^(?:blendshapes?|morphtarget|expression|faceexp)/,'');
 if(names.has(n))return names.get(n);
 let m=/^(?:eye)?blink(left|right|l|r)$/.exec(n);
 if(m)return 'blink'+side(m[1]);
 if(/^(?:mouth)?smile(left|right|l|r)$/.test(n))return 'smile';
 // In/out is relative to each eye. A resident faces local +Z, left is +X.
 m=/^eyelook(in|out|up|down)(left|right|l|r)$/.exec(n);
 if(m)return m[1]==='up'||m[1]==='down'?m[1]:(side(m[2])==='L')===(m[1]==='out')?'left':'right';
 // Allow author namespaces on cord controls, but never match 'record' etc.
 const tail=raw.trim().toLowerCase().match(/(?:^|[:._\s/-])((?:drawstring|drawcord|hoodiecord|cord|抽绳)(?:[_ .-]?(?:left|right|l|r|左|右))?)$/);
 if(tail){
  const suffix=compact(tail[1]).replace(/^(drawstring|drawcord|hoodiecord|cord|抽绳)/,'');
  return 'cord'+(suffix==='左'?'L':suffix==='右'?'R':side(suffix));
 }
 return names.get(compact(raw.split(/[:/]/).pop()));
}

// Semi-implicit, underdamped springs with bounded substeps. No particle
// objects, collision scans, frame callbacks or geometry uploads.
function spring(hz,damping,cap){
 let value=0,speed=0;
 const w=2*Math.PI*hz;
 return (target,dt)=>{
  if(dt<0||dt>.3){value=speed=0;return 0}
  const steps=Math.max(1,Math.ceil(dt*120)),h=dt/steps;
  for(let i=0;i<steps;i++){
   speed+=((target-value)*w*w-2*damping*w*speed)*h;
   value+=speed*h;
   if(Math.abs(value)>cap){value=limit(value,-cap,cap);speed=0}
  }
  return value;
 };
}
const dynamic=['hair','skirt','cord','cordL','cordR'];
function recoil(keys,v){
 const springs=[];
 for(const [i,key] of dynamic.entries())if(keys.has(key)){
  springs.push({key,step:spring([2.55,2.1,2.9,2.78,3.12][i],[.50,.60,.45,.45,.43][i],[.78,.68,.81,.81,.81][i])});
 }
 let yaw=null,gaze=0,lean=0,pitch=0,x,z;
 function reset(){
  yaw=null;gaze=lean=pitch=0;
  for(const s of springs)v[s.key]=s.step(0,-1);
 }
 function update(p,dt,heading,head,tilt,nodAngle=0){
  const jumped=yaw!==null&&((p.x-x)**2+(p.z-z)**2>.45**2);
  x=p.x;z=p.z;
  if(jumped||!Number.isFinite(dt)||dt>.2||dt<0){reset();return}
  if(!dt)return;
  const turning=yaw!==null,delta=heading-(yaw??heading);
  const turn=limit(Math.atan2(Math.sin(delta),Math.cos(delta))/Math.max(.006,dt)/3);
  // Idle eye tracking deliberately wanders by a few degrees. Couple only
  // appreciable head motion to the fabric, so a resting pose can settle.
  const rate=turning?(head-gaze+(tilt-lean)*.7+(nodAngle-pitch)*.4)/Math.max(.006,dt):0;
  const nod=limit(rate*.5)*smooth(Math.abs(rate),.11,.34);
  yaw=heading;gaze=head;lean=tilt;pitch=nodAngle;
  const moving=p.motion==='walk',walk=moving?unit(p.effort??p.pace??1):0;
  const phase=p.phase??0,stride=Math.sin(phase)*walk;
  const weight=moving?limit(p.acceleration/3):0;
  const skirt=p.motion==='sit'?1-.90*unit(p.transfer??1):1;
  for(const s of springs){
   let target;
   if(s.key==='hair')target=.31*stride-.48*turn-.37*nod+.12*weight;
   else if(s.key==='skirt')target=(.36*stride-.38*turn+.15*weight)*skirt;
   else target=.33*stride-.54*turn-.12*nod+.18*weight+(s.key==='cordL'?.057:s.key==='cordR'?-.057:0)*Math.cos(phase)*walk;
   v[s.key]=s.step(limit(target),dt);
  }
 }
 return {reset,update};
}

// Eye bones are optional. prepareRig has already put them in common axes.
// A keyed direction always wins over rotating the same axis a second time.
function eyeDriver(eyes,keys){
 if(!eyes.length)return;
 const x=!keys.has('left')&&!keys.has('right'),y=!keys.has('up')&&!keys.has('down');
 if(!x&&!y)return;
 if(x){keys.add('left');keys.add('right')}
 if(y){keys.add('up');keys.add('down')}
 const base=eyes.map(b=>b.quaternion.clone());
 const axis=eyes[0].rotation.clone(),offset=base[0].clone();
 return v=>{
  offset.setFromEuler(axis.set(y?(v.down-v.up)*.22:0,x?(v.left-v.right)*.30:0,0,'YXZ'));
  for(let i=0;i<eyes.length;i++)eyes[i].quaternion.copy(offset).multiply(base[i]);
 };
}

export function avatarChannels(root){
 const keys=new Set(),slots=[],eyes=[],v=Object.create(null);
 root.traverse(m=>{
  if(m.isBone&&/^(?:(?:left|right)eye|eye(?:left|right|l|r))$/.test(compact(m.name)))eyes.push(m);
  const a=m.morphTargetInfluences;
  if(!a?.length)return;
  const bound=new Set();
  for(const [raw,i] of Object.entries(m.morphTargetDictionary||{})){
   const key=channelName(raw);
   if(!key||!Number.isInteger(i)||i<0||i>=a.length||bound.has(i))continue;
   bound.add(i);keys.add(key);slots.push({a,i,key,base:limit(a[i])});
  }
 });
 const gaze=eyeDriver(eyes,keys);
 if(keys.has('blinkL')||keys.has('blinkR'))keys.add('blink');
 const splitWink=keys.has('blinkL')&&keys.has('blinkR')&&!keys.has('wink');
 if(splitWink)keys.add('wink');
 const physics=dynamic.some(k=>keys.has(k))?recoil(keys,v):null;
 const faceKeys=['blink','wink','smile','surprise','stern','worry','star','left','right','up','down'];
 let hello=0;
 function commit(){
  v.blinkL=unit(v.blink+(splitWink?v.wink:0));v.blinkR=v.blink;
  for(const s of slots){
   const n=v[s.key]||0;
   s.a[s.i]=s.base+(n>=0?1-s.base:1+s.base)*n;
  }
  gaze?.(v);
 }
 function neutral(){for(const k of faceKeys)v[k]=0}
 function reset(){hello=0;neutral();physics?.reset();commit()}
 function preview(key){
  reset();
  if(!keys.has(key)||!faceKeys.includes(key))return;
  v[key]=['left','right','up','down'].includes(key)?.76:1;commit();
 }
 function face(blink,x,y,smile=0,poke=0,p,dt,facing,head,tilt,pitch){
  if(!p){reset();v.blink=unit(blink);commit();return}
  physics?.update(p,dt,facing,head,tilt,pitch);
  hello=p.hello?hello+dt:0;
  const age=p.touchAge??0,gift=p.touch?.gift;
  const wink=keys.has('wink')&&!p.touch&&p.hello?pulse(hello,.36,.47,.64,.85):0;
  const star=keys.has('star')&&gift?pulse(age,.14,.30,.86,1.16):0;
  const surprise=keys.has('surprise')&&poke?pulse(age,.19,.37,.55,.83):0;
  const stern=keys.has('stern')&&poke?pulse(age,.72,.99,1.27,1.77)*.60:0;
  const worry=keys.has('worry')&&p.waitMeal&&p.motion==='sit'&&!p.touch?pulse((p.age||0)%31,1.4,2.1,3.3,4.4)*.55:0;
  v.blink=unit(gift&&keys.has('star')?blink*(1-smile):blink);
  const open=1-v.blink;
  v.wink=wink*open;v.star=star*open;
  const room=open*(1-wink)*(1-star);
  v.surprise=surprise*room;v.stern=stern*room;v.worry=worry*room;
  v.smile=unit(smile*(gift?.72:1)+(p.hello?smooth(hello,0,.30)*(1-smooth(hello,1.35,2))*.67:0));
  const focus=room*(1-.56*surprise);
  const dx=limit(x)*focus*.78,dy=limit(y)*focus*.76;
  v.left=Math.max(0,dx);v.right=Math.max(0,-dx);
  v.up=Math.max(0,dy);v.down=Math.max(0,-dy);
  commit();
 }
 face.canBlink=keys.has('blink');
 function body(p,dt,yaw){
  physics.update(p,dt,yaw,0,0);
  commit();
 }
 return {keys,face:keys.size?face:null,body:physics?body:null,preview,reset};
}
