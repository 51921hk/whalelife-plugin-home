/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import * as T from './vendor/three.mjs';

import {yard,porch,posts,deck,bench} from './garden-life.mjs';
export {yard,porch};
// Elliptical planting pockets: tree, edge shrubs, and broken limestone mulch.
const beds=[[-1.14,-1.03,1.07,1.03,true],[20.85,-1.00,1.12,.95,false],
 [20.86,13.63,1.09,1.17,true],[-.92,14.77,1.21,.34,false]];
const tau=Math.PI*2;
function random(seed){
 return ()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
}
export function gardenMap(){
 const rand=random(7821),size=1024,k=size/yard.w,l=size/yard.d;
 const canvas=typeof document==='undefined'?new OffscreenCanvas(1,1):document.createElement('canvas');canvas.width=canvas.height=size;
 const g=canvas.getContext('2d',{alpha:false});
 g.fillStyle='#c3c9b0';g.fillRect(0,0,size,size);
 // Non-repeating washes and granulation, authored once at startup.
 const noise=typeof document==='undefined'?new OffscreenCanvas(1,1):document.createElement('canvas'),brush=noise.getContext('2d');
 g.imageSmoothingQuality='high';
 for(const [density,strength] of [[6,.165],[17,.092],[59,.066],[179,.057],[512,.066],[1024,.089]]){
  noise.width=density;noise.height=Math.ceil(density*.72);
  const p=brush.createImageData(noise.width,noise.height),a=p.data;
  for(let i=0;i<a.length;i+=4){
   const t=rand()-.5;
   a[i]=188+123*t;a[i+1]=194+102*t;a[i+2]=168+90*t+rand()*22;a[i+3]=255;
  }
  brush.putImageData(p,0,0);g.globalAlpha=strength;g.drawImage(noise,0,0,size,size);
 }
 g.globalAlpha=1;g.setTransform(k,0,0,l,-yard.x*k,-yard.z*l);
 function spot(x,z,w,d,color,opacity){
  g.save();g.translate(x,z);g.scale(w,d);
  const gradient=g.createRadialGradient(0,0,0,0,0,1);
  gradient.addColorStop(0,color);gradient.addColorStop(1,color+'00');
  g.globalAlpha=opacity;g.fillStyle=gradient;g.fillRect(-1,-1,2,2);g.restore();
 }
 function path(x,z,w,d,r){g.beginPath();g.roundRect(x,z,w,d,r)}
 function contact(rect,r,scale=1){
  const [x,z,w,d]=rect;
  // Multiple Gaussian penumbrae without transparent meshes in the dynamic pass.
  g.save();g.shadowColor='#382813';g.fillStyle='#554633';
  for(const [blur,a] of [[.39,.24],[.155,.44],[.04,.65]]){
   g.shadowBlur=blur*k*scale;g.globalAlpha=a;path(x,z,w,d,r);g.fill();
  }
  g.restore();
 }
 for(let i=0;i<172;i++)spot(rand()*25-2.6,rand()*17.8-2.4,.38+rand()*2,.26+rand()*1.2,i%3?'#868f66':'#f8dfad',.055+rand()*.12);
 for(let i=0;i<17500;i++){
  const x=rand()*25-2.6,z=rand()*17.8-2.4;
  if(x>0&&x<19.8&&z>0&&z<12.36)continue;
  g.fillStyle=i%2?'#646e4728':'#fff7d949';
  g.fillRect(x,z,.012+rand()*.03,.012+rand()*.018);
 }
 g.strokeStyle='#b0a58a';g.lineWidth=.105;path(-.22,-.22,20.24,12.8,.035);g.stroke();
 const stones=['#d5cdb4','#bdb59c','#e8ddc6','#a79d83','#c0b6a0'];
 function fleck(x,z,r){
  g.fillStyle=stones[Math.floor(rand()*stones.length)];
  g.beginPath();g.ellipse(x,z,r,r*(.48+rand()*.42),rand()*tau,0,tau);g.fill();
 }
 for(let i=0;i<4600;i++){
  const e=rand()*.168+.18;
  if(i%3)fleck(rand()*20.27-.23,i%2?-e:12.36+e,.015+rand()*.035);
  else fleck(i%2?-e:19.8+e,rand()*12.8-.22,.017+rand()*.034);
 }
 for(const [x,z,w,d] of beds){
  spot(x,z,1.29*w,1.28*d,'#59462b',.65);
  for(let i=0;i<310;i++){
   const a=rand()*tau,f=Math.sqrt(rand())*(1+Math.sin(3*a)*.09);
   fleck(x+Math.cos(a)*w*f,z+Math.sin(a)*d*f,.025+rand()*.045);
  }
  spot(x,z,w,d,'#342d17',.82);
 }
 for(const [x,z,rad] of shrubs())spot(x,z,rad*1.6,rad*1.42,'#262716',.82);
 for(const [x,z] of posts)spot(x,z,.32,.28,'#4d371f',.9);
 contact([-.18,-.18,20.16,12.72],.015,1.45);
 for(const rect of deck)contact(rect,.024,.88);
 for(const rect of porch)contact(rect,rect[5],rect[4]<-.15?.43:.85);
 const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4;
 return texture;
}
function* shrubs(){
 const offsets=[[-.54,.14,.41],[.47,-.38,.46],[.49,.27,.33],[.04,.4,.39],[-.21,-.34,.36],[-.13,.06,.46]];
 for(const [x,z,w,d,tree] of beds){
  if(d<.5){for(let i=-2;i<=2;i++)yield [x+i*.422,z+.035*Math.sin(i*5),.225+.065*Math.cos(i*4)];continue}
  for(const [u,v,r] of offsets.slice(0,tree?5:6))yield [x+u*w,z+v*d,r];
 }
}

// Batch by finish, not by board, stem or leaf. All positions are in world metres.
function geometryBatch(group,name,material,projection='stone'){
 const pos=[],rgb=[],uv=[],normal=[],color=new T.Color(),v=new T.Vector3(),e=new T.Vector3();
 function vertex(p,c,n,s){
  pos.push(p.x,p.y,p.z);normal.push(n.x,n.y,n.z);color.set(c).multiplyScalar(s);rgb.push(color.r,color.g,color.b);
  if(projection==='grass')uv.push((p.x-yard.x)/yard.w,1-(p.z-yard.z)/yard.d);
  else if(projection==='long')uv.push(p.z,p.x+p.y);
  else uv.push(Math.abs(n.x)>.85?p.z:p.x,Math.abs(n.y)>.55?p.z:p.y);
 }
 function triangle(a,b,c,col,tint=1){
  v.subVectors(b,a).cross(e.subVectors(c,a)).normalize();
  vertex(a,col,v,tint);vertex(b,col,v,tint);vertex(c,col,v,tint);
 }
 function slab(x,z,w,d,bottom,top,r,col,bevel=.01,steps=3){
  const mx=x+w/2,mz=z+d/2;
  function ring(inset,y){
   const points=[];
   for(let i=0;i<4;i++){
    const cx=mx+(i===0||i===3?1:-1)*(w/2-r),cz=mz+(i<2?1:-1)*(d/2-r);
    for(let j=0;j<=steps;j++){
     const a=(i+j/steps)*Math.PI*.5;
     points.push(new T.Vector3(cx+Math.cos(a)*(r-inset),y,cz+Math.sin(a)*(r-inset)));
    }
   }
   return points;
  }
  const b=Math.min(bevel,(top-bottom)*.45,r*.8);
  const base=ring(0,bottom),shoulder=ring(0,top-b),cap=ring(b,top);
  const center=new T.Vector3(mx,top,mz);
  for(let i=0;i<cap.length;i++){
   const n=(i+1)%cap.length;
   triangle(center,cap[n],cap[i],col);
   triangle(base[i],shoulder[i],shoulder[n],col,.82);triangle(base[i],shoulder[n],base[n],col,.82);
   triangle(shoulder[i],cap[i],cap[n],col,1.03);triangle(shoulder[i],cap[n],shoulder[n],col,1.03);
  }
 }
 function finish(){
  const geo=new T.BufferGeometry();
  for(const [key,data,n] of [['position',pos,3],['color',rgb,3],['normal',normal,3],['uv',uv,2]])
   geo.setAttribute(key,new T.Float32BufferAttribute(data,n));
  const mesh=new T.Mesh(geo,material);mesh.name=name;mesh.castShadow=mesh.receiveShadow=true;group.add(mesh);
 }
 return {vertex,triangle,slab,finish};
}

function plant(leaves,wood){
 const rand=random(29931);
 const ball=new T.IcosahedronGeometry(1,2),p=ball.attributes.position;
 const point=new T.Vector3(),n=new T.Vector3(),col=new T.Color(),axis=new T.Vector3();
 const shades=[0x79896b,0x657757,0x96a284],tips=[0x93a176,0x879368,0xa8b088];
 function branch(a,b,w,t){
  const dir=new T.Vector3().subVectors(b,a).normalize();
  const u=new T.Vector3().crossVectors(dir,new T.Vector3(0,0,1)).normalize(),v=new T.Vector3().crossVectors(dir,u);
  for(let i=0;i<8;i++){
   const end=(j,c,r)=>c.clone().addScaledVector(u,Math.cos(j*tau/8)*r).addScaledVector(v,Math.sin(j*tau/8)*r);
   const l=end(i,a,w),r=end(i+1,a,w),h=end(i,b,t),s=end(i+1,b,t);
   wood.triangle(l,r,h,0x836345);wood.triangle(h,r,s,0x836345);
  }
 }
 function lobe(x,y,z,rx,ry,rz,tone,bloom=false){
  const phase=rand()*7;
  const radius=n=>1+.115*Math.sin(5*n.x+3*n.y+phase)*Math.cos(5*n.z+phase)+.044*Math.sin(8*n.y+4*n.x);
  // Continuous radial displacement at coincident vertices prevents cracks on the ico seams.
  for(let i=0;i<p.count;i++){
   n.fromBufferAttribute(p,i);
   const f=radius(n);
   point.set(x+n.x*rx*f,y+n.y*ry*f,z+n.z*rz*f);
   const k=.79+.26*n.y+.09*Math.cos(phase+n.z*6)+.08*Math.sin(11*n.x+6*n.y+phase)*Math.sin(n.z*11);
   n.set(n.x/rx,n.y/ry,n.z/rz).normalize();
   leaves.vertex(point,tone,n,k);
  }
  // Small three-dimensional sprays break the outline. No camera-facing leaf cards.
  const count=Math.ceil(rx*ry*410);
  for(let i=0;i<count;i++){
   const a=rand()*tau,h=rand()*1.44-.48,q=Math.sqrt(1-h*h);
   n.set(Math.sin(a)*q,h,Math.cos(a)*q);
   const f=radius(n)-.038,size=.022+rand()*.035;
   const origin=new T.Vector3(x+rx*n.x*f,y+ry*h*f,z+rz*n.z*f);
   axis.set(Math.cos(a),0,-Math.sin(a));
   const along=new T.Vector3().crossVectors(n,axis).multiplyScalar(size*.67);
   const ridge=origin.clone().addScaledVector(n,.67*size);
   const left=origin.clone().addScaledVector(axis,-size),right=origin.clone().addScaledVector(axis,size);
   const top=origin.clone().add(along),bottom=origin.clone().sub(along);
   col.set(bloom&&rand()<.065?0xe3d8ad:tips[i%3]).multiplyScalar(.7+.2*rand()+.15*h);
   leaves.triangle(left,bottom,ridge,col,.8);leaves.triangle(bottom,right,ridge,col,.9);
   leaves.triangle(right,top,ridge,col);leaves.triangle(top,left,ridge,col,.94);
  }
 }
 for(const [x,z,r] of shrubs()){
  const h=r*(1.18+rand()*.35);
  lobe(x,-.2+h*.48,z,r,h*.54,r*.84,shades[Math.floor(rand()*3)],true);
  for(let j=0;j<4;j++){
   const a=j*tau/4+rand();
   lobe(x+Math.sin(a)*r*.59,-.2+h*(.36+rand()*.35),z+Math.cos(a)*r*.51,r*.51,r*.47,r*.5,shades[j%3],true);
  }
 }
 for(const [x,z,,,tree] of beds){
  if(!tree)continue;
  const foot=new T.Vector3(x,-.215,z),fork=new T.Vector3(x+.075,.54,z-.055);
  branch(foot,fork,.085,.057);
  for(let i=0;i<6;i++){
   const a=i*2.4+.4,spread=i===5?.075:.39+rand()*.24;
   const apex=new T.Vector3(x+spread*Math.cos(a),i===5?1.53:1.02+rand()*.37,z+spread*Math.sin(a));
   const elbow=fork.clone().lerp(apex,.56);elbow.y-=.12;
   branch(fork,elbow,.035,.023);branch(elbow,apex,.025,.012);
   lobe(apex.x,apex.y,apex.z,.36,.315,.345,shades[i%3]);
   for(let j=0;j<4;j++){
    const b=a+j*1.54;
    const tip=apex.clone().add(new T.Vector3(Math.cos(b)*.26,.21*rand()-.06,Math.sin(b)*.24));
    branch(elbow,tip,.014,.005);
    lobe(tip.x,tip.y,tip.z,.195,.18,.196,shades[(i+j)%3]);
   }
  }
 }
 ball.dispose();
}

// Keep pools on opaque surfaces. The yard has no light objects, alpha planes or animation loop.
function wash(material,night,drift){
 material.onBeforeCompile=shader=>{
  shader.uniforms.gardenNight=night;shader.uniforms.gardenDrift=drift;
  shader.vertexShader='varying vec3 gardenPos;\n'+shader.vertexShader.replace('#include <begin_vertex>',
   '#include <begin_vertex>\ngardenPos = position;');
  shader.fragmentShader='varying vec3 gardenPos; uniform float gardenNight; uniform float gardenDrift;\n'+
   shader.fragmentShader.replace('#include <emissivemap_fragment>',`
   #include <emissivemap_fragment>
   vec2 q=gardenPos.xz;
   float a=sin(.49*q.x+.19*q.y+gardenDrift);
   float b=cos(.32*q.y-.24*q.x-.64*gardenDrift);
   diffuseColor.rgb*=1.0-(1.0-gardenNight)*.048*smoothstep(-.9,1.1,a+b);
   float pool=0.0;
   ${posts.map(([x,z])=>'pool+=exp2(-3.85*dot(q-vec2('+x+','+z+'),q-vec2('+x+','+z+')));').join('\n')}
   totalEmissiveRadiance+=vec3(.58,.275,.075)*pool*gardenNight*gardenNight*(.35+diffuseColor.rgb);
  `);
 };
 material.customProgramCacheKey=()=>'yard-wash-v1';
}
// Keep the original shadow catcher, with a rounded falloff just beyond the rim.
// Low sunlight still casts its full shadow on the deck and the paving.
export function shadowCatcher(){
 const {x,z,w,d,r}=yard;
 const mat=new T.ShadowMaterial({opacity:.12});
 mat.onBeforeCompile=shader=>{
  shader.uniforms.outline={value:new T.Vector3(w/2-r,d/2-r,r)};
  shader.vertexShader='varying vec2 footprint;\n'+shader.vertexShader.replace('#include <begin_vertex>',
   '#include <begin_vertex>\nfootprint=position.xy;');
  shader.fragmentShader='varying vec2 footprint; uniform vec3 outline;\n'+shader.fragmentShader.replace('#include <tonemapping_fragment>',`
   vec2 q=abs(footprint)-outline.xy;
   float edge=length(max(q,0.0))+min(max(q.x,q.y),0.0)-outline.z;
   gl_FragColor.a=gl_FragColor.a*(1.0-smoothstep(.03,1.8,edge))+.12*exp(-max(0.0,edge)*8.0);
   #include <tonemapping_fragment>
  `);
 };
 const plane=new T.Mesh(new T.PlaneGeometry(w+4,d+4),mat);
 plane.rotation.x=-Math.PI/2;plane.position.set(x+w/2,-.37,z+d/2);plane.receiveShadow=true;
 return plane;
}
export function buildCourtyard(palette,paint){
 const group=new T.Group();group.name='courtyardGroup';
 const night={value:0},drift={value:0};
 function surface(map){
  return new T.MeshStandardMaterial({map:map||null,vertexColors:true,transparent:false,
   metalness:0,roughness:.95,envMapIntensity:.11});
 }
 const limestone=surface(palette.finish('stone').map),oak=surface(palette.finish('oak').map);
 const grass=surface(paint?paint('yard',gardenMap):gardenMap()),leaf=surface(),metal=surface(),glow=surface();
 for(const m of [limestone,oak,grass])wash(m,night,drift);
 glow.emissive.set('#ffd59a');glow.emissiveIntensity=0;
 const base=geometryBatch(group,'limestone',limestone),lawn=geometryBatch(group,'lawn',grass,'grass');
 const timber=geometryBatch(group,'deck',oak),side=geometryBatch(group,'return',oak,'long');
 const shrubs=geometryBatch(group,'foliage',leaf),bronze=geometryBatch(group,'branches and posts',metal);
 const lamps=geometryBatch(group,'opal glass',glow);
 const {x,z,w,d,r}=yard;
 base.slab(x+.045,z+.045,w-.09,d-.09,-.369,-.323,r-.045,0xbfae9d,.016,14);
 base.slab(x,z,w,d,-.325,-.206,r,0xfff8e8,.036,14);
 lawn.slab(x+.112,z+.112,w-.224,d-.224,-.213,yard.y,r-.112,0xffffff,.003,14);
 for(const [i,[sx,sz,sw,sd,top,radius]] of porch.entries())
  base.slab(sx,sz,sw,sd,-.211,top,radius,0xfff7e8,i<2?.014:.005,6);
 for(const [index,[sx,sz,sw,sd]] of deck.entries()){
  const long=index===0,batch=long?side:timber;
  batch.slab(sx,sz,sw,sd,-.208,-.123,.02,0x98745a);
  const span=(long?sw:sd)-.09,count=Math.round(span/.148),pitch=span/count;
  for(let i=0;i<count;i++){
   const s=.045+i*pitch,p=pitch-.008;
   batch.slab(sx+(long?s:.04),sz+(long?.04:s),long?p:sw-.08,long?sd-.08:p,-.129,-.09,.006,
    [0xfff9eb,0xf7eddf,0xf1e5d4,0xfff4e4][i%4],.003,1);
  }
  for(const edge of [0,1]){
   batch.slab(sx+edge*(sw-.04),sz,.04,sd,-.19,-.094,.006,0xc1a78c,.004,1);
   batch.slab(sx+.04,sz+edge*(sd-.04),sw-.08,.04,-.19,-.094,.006,0xc1a78c,.004,1);
  }
 }
 // One simple slatted seat at the shaded end, clear of the window and doorway.
 for(const s of [-.62,.62])timber.slab(.19+s,13.045,.099,.393,-.091,.301,.014,0xbc9473);
 for(let i=0;i<4;i++)timber.slab(bench.x-bench.w/2,bench.z-.227+i*.116,bench.w,.104,.295,bench.seatY,.014,0xe6c197,.007);
 plant(shrubs,bronze);
 for(const [u,v,y] of posts){
  const part=(batch,w,h,k,tint)=>batch.slab(u-w/2,v-w/2,w,w,y+h,y+k,.014,tint,.004);
  part(bronze,.208,0,.032,0x4e4338);part(bronze,.145,.025,.344,0x675546);
  part(bronze,.172,.317,.345,0x9d7953);part(lamps,.145,.345,.456,0xfff2cd);
  part(bronze,.176,.456,.48,0x514334);
 }
 for(const b of [base,lawn,timber,side,shrubs,bronze,lamps])b.finish();
 // Sample the breeze only on an existing static pass. No invalidation, RAF or timer.
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 group.children[0].onBeforeRender=()=>{drift.value=reduced.matches?0:performance.now()*.000057};
 return {group,daylight(day){
  night.value=1-day;
  glow.emissiveIntensity=2.2*night.value*night.value;
 }};
}
