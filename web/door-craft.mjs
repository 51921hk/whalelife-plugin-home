/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import * as T from './vendor/three.mjs';

// Draw a unique veneer for each leaf, in the plane of the door (hinge on the left).
// Scale the full-height artwork once. Cutaway views crop it rather than compressing it.
export function veneer(id,wet,entry){
 const canvas=typeof document==='undefined'?new OffscreenCanvas(1,1):document.createElement('canvas');canvas.width=512;canvas.height=1152;
 const c=canvas.getContext('2d',{alpha:false}),w=512,h=1152;
 let seed=id.charCodeAt(0)*119+id.length;
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 const gradient=(x,y,u,v,...colors)=>{
  const g=c.createLinearGradient(x,y,u,v);
  colors.forEach((s,i)=>g.addColorStop(i/(colors.length-1),s));return g;
 };
 const fill=(x,y,a,b,style)=>{c.fillStyle=style;c.fillRect(x,y,a,b)};
 const stroke=(path,s,line=1)=>{c.strokeStyle=s;c.lineWidth=line;c.stroke(path)};
 const rect=(l,t,r,b,radius=0)=>{const p=new Path2D();p.roundRect(l,t,r-l,b-t,radius);return p};
 const base=entry?['#97654a','#c98e5e','#ad734e']:wet?['#ba916b','#ebc99a','#c29a75']:['#c79d70','#edc998','#dbb583'];
 fill(0,0,w,h,gradient(0,0,w,0,...base));
 // Quarter-sawn ribbons and a few cathedral grain lines. No tiled pattern or network fetch.
 const pixels=c.getImageData(0,0,w,h),data=pixels.data;
 const bands=Array.from({length:128},()=>rand()*12-6);
 for(let y=0;y<h;y++){
  const jitter=2.3*Math.sin(y*.009)+1.1*Math.sin(y*.015);
  for(let x=0;x<w;x++){
   const u=x+jitter*Math.sin(x*.047)+5*Math.sin(y*.004+x*.027);
   const grain=3.7*Math.sin(u*.38)+1.7*Math.sin(u*2.35)+3.1*Math.sin(u*.085)+
    bands[Math.max(0,Math.min(127,Math.floor(u*.25)))]+(rand()-.5)*11;
   const k=(y*w+x)*4;
   data[k]+=grain;data[k+1]+=grain*.93;data[k+2]+=grain*.81;
  }
 }
 c.putImageData(pixels,0,0);
 const shadow='#523420aa',cream='#fff0c091',brass='#efc980';
 for(const x of [36,472]){fill(x,0,3,h,shadow);fill(x+3,0,2,h,cream)}
 const flutes=(l,t,r,b,pitch,glazed)=>{
  for(let x=l;x<r;x+=pitch){
   fill(x,t,pitch,b-t,gradient(x,0,x+pitch,0,...(glazed?
    ['#41575069','#fafff5ad','#fffdf207','#42565036']:['#4e2d1b90','#fdd9a333','#fff1c936','#542f1e54'])));
  }
 };
 function inset(p){
  stroke(p,'#573b2848',19);stroke(p,cream,13);stroke(p,'#69452c',8);stroke(p,brass,3);
 }
 // Inlaid fan of ginkgo leaves. The two bedrooms use mirrored botanical marquetry.
 function sprig(x,y,k){
  c.save();c.translate(x,y);c.scale(k,Math.abs(k));
  for(const [angle,len,r] of [[-.86,75,31],[-.24,106,46],[.56,84,34]]){
   c.save();c.rotate(angle);
   const stem=new Path2D();stem.moveTo(0,0);stem.quadraticCurveTo(-11,-len*.4,0,-len);
   stroke(stem,'#6b452978',5);stroke(stem,brass,2.6);
   const leaf=new Path2D();leaf.moveTo(0,-len);
   leaf.bezierCurveTo(-r*.08,-len-r*.53,-r*.87,-len-r*.45,-r*.94,-len-r*.78);
   leaf.quadraticCurveTo(-r*.45,-len-r*1.52,0,-len-r*1.27);
   leaf.quadraticCurveTo(r*.57,-len-r*1.48,r*.94,-len-r*.78);
   leaf.bezierCurveTo(r*.8,-len-r*.43,r*.14,-len-r*.59,0,-len);
   c.fillStyle=gradient(-r,0,r,0,'#af7d48','#ffe7aa','#c99755');c.fill(leaf);stroke(leaf,'#76523299',2);
   for(let i=-3;i<=3;i++){
    const ray=new Path2D();ray.moveTo(0,-len);ray.lineTo(i*r*.24,-len-r*(1.19-.11*Math.abs(i)));stroke(ray,'#88613a88',1.2);
   }
   c.restore();
  }
  c.restore();
 }
 if(wet){
  const frame=rect(83,79,378,861,[142,142,8,8]);
  inset(frame);c.save();c.clip(frame);
  fill(78,65,303,810,gradient(0,81,0,866,...(id==='bath'?['#9daea7','#e0e6d7','#acbfb8','#899c92']:['#baa98d','#f2e5c8','#d4c7a9','#b29c82'])));
  fill(72,70,322,800,gradient(140,150,388,480,'#ffffff00','#fffef44d','#ffffff00'));
  flutes(78,72,383,795+72,11,true);c.restore();
  stroke(frame,'#765637',4);
  inset(rect(83,906,378,1065,8));
 }else if(entry){
  flutes(47,0,167,h,12,false);
  fill(171,0,9,h,'#523324');fill(174,0,3,h,brass);
  for(const y of [182,960]){fill(180,y,290,4,shadow);fill(180,y+3,290,1,brass)}
  const ring=new Path2D();ring.arc(309,365,97,0,Math.PI*2);
  stroke(ring,shadow,6);stroke(ring,brass,3);sprig(307,414,.76);
  fill(0,1114,w,28,gradient(0,1114,0,1142,'#482f20','#926e41','#66482c'));
 }else{
  const insetShape=rect(75,66,400,804,[162,162,10,10]);
  inset(insetShape);inset(rect(75,851,400,1061,9));
  c.save();c.clip(insetShape);fill(75,66,325,739,'#fce7ba26');
  flutes(74,583,402,806,12,false);fill(75,580,325,4,shadow);fill(75,584,325,2,brass);
  sprig(239,400,id==='main'?1.12:-.95);c.restore();
 }
 for(const x of [0,503])fill(x,0,9,h,'#58351d42');
 fill(0,0,w,h,gradient(0,0,0,h,'#21160732','#ffebc300','#fff8ea0a','#34210924'));
 const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4;
 return texture;
}

// The pull, roses, latch and hinge barrels are merged into a single metal pass.
// Retain direct mesh children so the original door hit target and pivot still work.
function fittings(len,h,entry){
 const pos=[],norm=[],color=[],p=new T.Vector3(),n=new T.Vector3();
 function part(geo,x,y,z,tint,axis){
  if(axis==='z')geo.rotateX(Math.PI/2);
  if(axis==='x')geo.rotateZ(Math.PI/2);
  const rgb=new T.Color(tint);
  for(let i=0;i<geo.index.count;i++){
   const j=geo.index.getX(i);p.fromBufferAttribute(geo.attributes.position,j);
   n.fromBufferAttribute(geo.attributes.normal,j);
   pos.push(x+p.x,y+p.y,z+p.z);norm.push(n.x,n.y,n.z);color.push(rgb.r,rgb.g,rgb.b);
  }
  geo.dispose();
 }
 const pin=(x,y,z,r,l,c,axis='y')=>part(new T.CylinderGeometry(r,r,l,14),x,y,z,c,axis);
 const bar=(x,y,z,w,a,d,c)=>part(new T.BoxGeometry(w,a,d),x,y,z,c);
 const gold=0xe6b56e,dark=0x69452b,bright=0xffda8f;
 for(const y of [.18,.608,1.03,1.84])if(y<h-.065){
  pin(.002,y,0,.025,.105,dark);pin(.002,y+.03,0,.026,.02,gold);
 }
 for(const s of [-1,1]){
  const x=len-.098;
  if(h>.98){
   for(const y of [.91,.798]){
    pin(x,y,s*.023,.038,.009,dark,'z');
    pin(x,y,s*.030,.032,.010,gold,'z');
   }
   pin(x,.798,s*.036,.013,.003,dark,'z');
   bar(x,.798,s*.039,.004,.019,.003,bright);
   pin(x,.91,s*.054,.016,.047,bright,'z');
   pin(x-.063,.91,s*.072,.014,.153,gold,'x');
   pin(x-.078,.91,s*.072,.0148,.09,dark,'x');
   if(entry){pin(len*.604,1.686,s*.024,.018,.01,gold,'z');pin(len*.604,1.686,s*.031,.011,.006,0x34291f,'z')}
  }
  // A thin cap and a lower kick strip remain visible in section.
  bar(len/2,h-.017,s*.022,len-.012,.012,.003,dark);
  bar(len/2,.058,s*.022,len-.016,.012,.003,gold);
  if(entry)bar(len*.342,h/2,s*.022,.006,h-.028,.003,gold);
 }
 const geo=new T.BufferGeometry();
 for(const [k,a] of [['position',pos],['normal',norm],['color',color]])geo.setAttribute(k,new T.Float32BufferAttribute(a,3));
 return geo;
}

export function doorLibrary(paint){
 const maps=new Map(),parts=new Map();
 const brass=new T.MeshStandardMaterial({vertexColors:true,metalness:.45,roughness:.48,envMapIntensity:.32});
 return function mount(group,id,len,h){
  if(!maps.has(id)){
   const make=()=>veneer(id,id==='bath'||id==='utility',id==='entry');
   const map=paint?paint(id,make):make();
   maps.set(id,new T.MeshStandardMaterial({map,roughness:.88,metalness:0,envMapIntensity:.16,
    emissiveMap:map,emissive:0xffebce,emissiveIntensity:.066}));
  }
  const key=id+'-'+h;
  if(!parts.has(key)){
   const geo=new T.BoxGeometry(len,h-.018,.042),{uv,normal}=geo.attributes;
   geo.translate(len/2,h*.5,0);
   for(let i=0;i<uv.count;i++){
    const u=uv.getX(i),v=uv.getY(i);
    if(Math.abs(normal.getZ(i))>.5)uv.setXY(i,normal.getZ(i)>0?u:1-u,v*(h-.018)/2.067);
    else if(Math.abs(normal.getY(i))>.5)uv.setXY(i,u,.022+v*.015);
    else uv.setXY(i,.014+u*.05,v);
   }
   parts.set(key,[geo,fittings(len,h,id==='entry')]);
  }
  const [leaf,hardware]=parts.get(key);
  for(const m of [new T.Mesh(leaf,maps.get(id)),new T.Mesh(hardware,brass)]){
   m.castShadow=m.receiveShadow=true;group.add(m);
  }
 };
}
