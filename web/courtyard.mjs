/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import * as T from './vendor/three.mjs';

import {plantings} from './foliage.mjs';
import {yard,porch,posts,deck,bench,beds} from './garden-life.mjs';
export {yard,porch};
// Elliptical planting pockets: tree, edge shrubs, and broken limestone mulch.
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
 for(let i=0;i<172;i++)spot(yard.x+rand()*yard.w,yard.z+rand()*yard.d,.38+rand()*2,.26+rand()*1.2,i%3?'#868f66':'#f8dfad',.055+rand()*.12);
 for(let i=0;i<17500;i++){
  const x=yard.x+rand()*yard.w,z=yard.z+rand()*yard.d;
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

function plant(group,sky){
 const rand=random(29931),plants=plantings(8312);
 const shades=[0x79896b,0x657757,0x93a371];
 for(const [x,z,r] of shrubs()){
  const h=r*(1.18+rand()*.35);
  plants.crown([x,-.179+h*.48,z],r,h*.53,r*.86,shades[Math.floor(rand()*3)],true);
 }
 for(const [x,z,,,tree] of beds)if(tree)plants.tree([x,-.215,z],2.05);
 return plants.mount(group,sky,true);
}

// Raised cut stones follow the four straight grass margins and the rounded
// corners. Keep the narrow dark joints and return the last tread to the gate.
function edging(batch){
 const r=yard.r-.172,rand=random(8401),V=(x,y,z)=>new T.Vector3(x,y,z);
 const colors=[0xe0cbae,0xdcc6a8,0xdec8ab,0xe4d3bb];
 const pick=()=>colors[Math.floor(rand()*colors.length)];
 for(let k=0;k<4;k++){
  const x=yard.x+(k===0||k===3?yard.w-yard.r:yard.r),z=yard.z+(k<2?yard.d-yard.r:yard.r);
  const span=(k%2?yard.d:yard.w)-2*yard.r;
  const n=Math.round(span/.735),s=span/n;
  for(let j=0;j<n;j++){
   const u=yard.x+yard.r+j*s,v=yard.z+yard.r+j*s;
   if(k===0&&u<12.98&&u+s>11.35)continue;
   if(k%2)batch.slab(x+(k===1?-r:r)-.048,v+.006,.096,s-.012,-.219,-.191,.011,pick(),.005,1);
   else batch.slab(u+.006,z+(k===0?r:-r)-.048,s-.012,.096,-.219,-.191,.011,pick(),.005,1);
  }
  // Radial segments overlap the stone lip, not the rectangular walk surface.
  for(let j=0;j<8;j++){
   const at=(t,m,y)=>{
    const a=(k*8+t)*tau/32;
    return V(x+Math.cos(a)*m,y,z+Math.sin(a)*m);
   };
   const a=j+.024,b=j+.976,c=pick(),y=-.191;
   const A=at(a,r-.048,y),B=at(a,r+.048,y),C=at(b,r+.048,y),D=at(b,r-.048,y);
   batch.triangle(A,D,C,c);batch.triangle(A,C,B,c);
   for(const [p,q] of [[B,C],[D,A]]){
    const l=p.clone().setY(-.219),h=q.clone().setY(-.219);
    batch.triangle(l,p,q,c,.75);batch.triangle(l,q,h,c,.75);
   }
  }
 }
 for(const [x,z,w,d] of beds){
  for(let j=0;j<62;j++){
   const a=tau*(j+rand()*.35)/62,scale=.8+.19*rand();
   const u=x+w*scale*Math.cos(a),v=z+d*scale*Math.sin(a),s=.016+.034*rand();
   const top=V(u,v>17.46?-.188:-.196+.023*rand(),v),c=pick();
   const p=i=>V(u+s*Math.cos(tau*i/5+a),-.205,v+.77*s*Math.sin(tau*i/5+a));
   for(let i=0;i<5;i++)batch.triangle(top,p(i+1),p(i),c,.76+.22*rand());
  }
 }
}

function stud(batch,x,z,y){
 const center=new T.Vector3(x,y+.00065,z);
 const p=i=>new T.Vector3(x+.005*Math.cos(tau*i/6),y+.0003,z+.005*Math.sin(tau*i/6));
 for(let i=0;i<6;i++)batch.triangle(center,p(i+1),p(i),0x705338,.75+i*.04);
}

// Keep pools on opaque surfaces. The yard has no light objects, alpha planes or animation loop.
function wash(material,night,drift,weather,permeable,lawn,field){
 material.onBeforeCompile=shader=>{
  shader.uniforms.gardenNight=night;shader.uniforms.gardenDrift=drift;
  shader.uniforms.gardenSky=weather;
  shader.uniforms.borderField=field;
  shader.vertexShader='varying vec3 gardenPos;\n'+shader.vertexShader.replace('#include <begin_vertex>',
   '#include <begin_vertex>\ngardenPos = position;');
  shader.fragmentShader='varying vec3 gardenPos; uniform sampler2D borderField; uniform vec3 gardenSky; uniform float gardenNight; uniform float gardenDrift;\n'+
   shader.fragmentShader.replace('#include <emissivemap_fragment>',`
   #include <emissivemap_fragment>
   vec2 q=gardenPos.xz;
   float a=sin(.49*q.x+.19*q.y+gardenDrift);
   float b=cos(.32*q.y-.24*q.x-.64*gardenDrift);
   diffuseColor.rgb*=1.0-(1.0-gardenNight)*.048*smoothstep(-.9,1.1,a+b);
   float pool=0.0;
   ${posts.map(([x,z])=>'pool+=exp2(-3.85*dot(q-vec2('+x+','+z+'),q-vec2('+x+','+z+')));').join('\n')}
   vec3 facing=normal*mat3(viewMatrix);
   vec2 entry=vec2(abs(q.x-12.18)-.97,q.y-12.74);
   pool+=.34*exp2(-1.42*dot(entry,entry));
   float grain=.5+.25*sin(dot(q,vec2(26.,-13.)))+.25*sin(dot(q,vec2(14.,24.)));
   if(gardenSky.z>.0){
    vec2 border=texture2D(borderField,(q-vec2(9.9,7.7))/64.+.5).rg;
    pool+=.36*gardenSky.z*border.g;
    diffuseColor.rgb*=1.-.36*border.r*gardenSky.z;
   }
   ${lawn?`
   // Irregular bands of pea gravel below the stepping stones, over the
   // baked lawn. No additional surfaces in the visitor's walk corridor.
   vec2 p=q*41.;
   vec2 g=floor(p);
   vec3 seed=fract(g.xyx*vec3(.1031,.1030,.0973));
   seed+=dot(seed,seed.yzx+33.33);
   float tone=fract((seed.x+seed.y)*seed.z);
   float path=1.-smoothstep(.49,.68,abs(q.x-12.18)+.076*(tone-.5));
   float lip=smoothstep(13.77,13.91,q.y);
   float grit=smoothstep(.45,.5,length(fract(p)-.5));
   diffuseColor.rgb*=vec3(.64,.77,.50)*(.89+.15*tone);
   diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.32,.97,1.29)*(.65+.84*tone-.36*grit),path*lip);
   `:''}
   float cover=gardenSky.y*smoothstep(.23,.84,facing.y+.27*(grain-.5));
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.85,.91,.98),cover*.88);
   totalEmissiveRadiance+=vec3(.115,.166,.254)*cover*gardenNight;
   ${permeable?'':`
   float wet=gardenSky.x*max(.0,facing.y)*(.71+.28*grain);
   roughnessFactor-=.36*wet;
   diffuseColor.rgb*=1.-.21*wet;
   totalEmissiveRadiance+=vec3(.045,.079,.146)*wet*pow(1.-max(.0,dot(normal,normalize(vViewPosition))),2.);
   pool*=1.+.24*wet;`}
   totalEmissiveRadiance+=vec3(.58,.275,.075)*pool*gardenNight*gardenNight*(.35+diffuseColor.rgb);
  `);
 };
 material.customProgramCacheKey=()=>lawn?'yard-grass-v2':permeable?'yard-bed-v2':'yard-wash-v2';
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
export function buildCourtyard(palette){
 const group=new T.Group();group.name='courtyardGroup';
 const night={value:0},drift={value:0};
 function surface(map){
  return new T.MeshStandardMaterial({map:map||null,vertexColors:true,transparent:false,
   metalness:0,roughness:.95,envMapIntensity:.11});
 }
 const limestone=surface(palette.finish('stone').map),oak=surface(palette.finish('oak').map);
 // The immutable starter pack contains a 25 × 17.8 m contact map.
 // Reprojecting it over a different footprint would expose the dark
 // underside of the house, deck and steps in the middle of the lawn.
 const grass=surface(gardenMap()),metal=surface(),glow=surface();
 const weather={value:new T.Vector3()},field={value:null};
 for(const m of [limestone,oak,grass,metal])wash(m,night,drift,weather,m===grass,m===grass,field);
 glow.emissive.set('#ffd59a');glow.emissiveIntensity=0;
 const base=geometryBatch(group,'limestone',limestone),lawn=geometryBatch(group,'lawn',grass,'grass');
 const timber=geometryBatch(group,'deck',oak),side=geometryBatch(group,'return',oak,'long');
 const bronze=geometryBatch(group,'studs and posts',metal);
 const lamps=geometryBatch(group,'opal glass',glow);
 const {x,z,w,d,r}=yard;
 base.slab(x+.045,z+.045,w-.09,d-.09,-.369,-.323,r-.045,0xbfae9d,.016,14);
 base.slab(x,z,w,d,-.325,-.206,r,0xfff8e8,.036,14);
 lawn.slab(x+.112,z+.112,w-.224,d-.224,-.213,yard.y,r-.112,0xffffff,.003,14);
 edging(base);
 for(const [i,[sx,sz,sw,sd,top,radius]] of porch.entries())
  base.slab(sx,sz,sw,sd,-.211,top,radius,0xfff7e8,i<2?.014:.005,6);
 // Recessed bronze nosing on each riser, below the actual walking plane.
 for(const [sx,sz,sw,sd,top] of porch.slice(0,2)){
  base.slab(sx+.065,sz+sd-.003,sw-.13,.006,top-.06,top-.042,.002,0xac8b66,.001,1);
  base.slab(sx+.064,sz+sd-.004,sw-.128,.009,top-.043,top-.039,.002,0xe5d0ac,.001,1);
 }
 for(const [index,[sx,sz,sw,sd]] of deck.entries()){
  const long=index===0,batch=long?side:timber;
  batch.slab(sx,sz,sw,sd,-.208,-.123,.02,0x98745a);
  const span=(long?sw:sd)-.09,count=Math.round(span/.148),pitch=span/count;
  for(let i=0;i<count;i++){
   const s=.045+i*pitch,p=pitch-.008;
   // Break joints over alternating joists; countersunk fixings at both ends.
   const spanEnd=(long?sd:sw)-.04,breaks=[.04];
   for(let k=[1.11,2.06,.63,1.39][i%4];k<spanEnd-.5;k+=2.5)breaks.push(k);
   breaks.push(spanEnd);
   for(let j=1;j<breaks.length;j++){
    const a=breaks[j-1]+.003,b=breaks[j]-.003;
    batch.slab(sx+(long?s:a),sz+(long?a:s),long?p:b-a,long?b-a:p,-.129,-.09,.006,
     [0xfff9eb,0xf7eddf,0xf1e5d4,0xfff4e4][(i+j)%4],.003,1);
    for(const run of [a+.048,b-.048])for(const off of [s+.022,s+p-.022])
     stud(bronze,sx+(long?off:run),sz+(long?run:off),-.09);
   }
  }
  for(const edge of [0,1]){
   batch.slab(sx+edge*(sw-.04),sz,.04,sd,-.19,-.094,.006,0xc1a78c,.004,1);
   batch.slab(sx+.04,sz+edge*(sd-.04),sw-.08,.04,-.19,-.094,.006,0xc1a78c,.004,1);
  }
 }
 // One simple slatted seat at the shaded end, clear of the window and doorway.
 for(const s of [-.62,.62])timber.slab(.19+s,13.045,.099,.393,-.091,.301,.014,0xbc9473);
 for(let i=0;i<4;i++){
  timber.slab(bench.x-bench.w/2,bench.z-.227+i*.116,bench.w,.104,.295,bench.seatY,.014,0xe6c197,.007);
  for(const s of [-.62,.62])stud(bronze,bench.x+s,bench.z-.175+i*.116,bench.seatY);
 }
 for(const [u,v,y] of posts){
  const part=(batch,w,h,k,tint)=>batch.slab(u-w/2,v-w/2,w,w,y+h,y+k,.014,tint,.004);
  part(bronze,.208,0,.032,0x4e4338);part(bronze,.171,.029,.054,0x72604e);
  part(bronze,.143,.052,.344,0x594a3e);
  part(bronze,.153,.065,.074,0x9d7953);part(bronze,.153,.3,.307,0x9d7953);
  part(bronze,.172,.317,.341,0x453931);part(bronze,.15,.341,.348,0x9d7953);
  // A recessed opal diffuser, two open louvres and four projecting uprights.
  part(lamps,.111,.348,.451,0xfff2cd);
  for(const a of [-1,1])for(const b of [-1,1])
   bronze.slab(u+a*.067-.006,v+b*.067-.006,.012,.012,y+.34,y+.453,.002,0x725536,.001,1);
  for(const h of [.377,.412])part(bronze,.152,h,h+.007,0x5f5041);
  part(bronze,.189,.451,.468,0x514334);part(bronze,.154,.466,.48,0x76624b);
 }
 for(const b of [base,lawn,timber,side,bronze,lamps])b.finish();
 const snow={value:0},windClock={value:0},wetRoad={value:0};
 const foliage=plant(group,{snow,lanterns:night,windClock,wetRoad});
 // Reuse the scene clock. The ground only drifts on existing static passes.
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 group.children[0].onBeforeRender=()=>{drift.value=reduced.matches?0:performance.now()*.000057};
 function wind(seconds,sky='sun'){
  windClock.value=reduced.matches||!Number.isFinite(seconds)?0:Math.max(0,seconds);
  wetRoad.value=sky.rain??+(sky==='rain');
 }
 return {group,dispose:foliage.dispose,wind,daylight(day,sky='sun',border,eye=0){
  snow.value=sky.snow??+(sky==='snow');
  weather.value.set(sky.rain??+(sky==='rain'),snow.value,border?eye:0);
  field.value=border||null;
  night.value=1-day;
  glow.emissiveIntensity=2.2*night.value*night.value;
 }};
}
