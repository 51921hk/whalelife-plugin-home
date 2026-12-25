/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
// Scale is in metres. Wall detail IDs also preserve the original public texture routes.
export const wallInk='#795841';
export const surfaces={
 liquid:{metres:4.2,tone:'#acd9d8'},
 oak:{detail:'oak',metres:1.7,relief:0.43,tone:'#b79772'},
 walnut:{detail:'walnut',metres:2.25,relief:0.42,tone:'#805d49'},
 parquet:{detail:'parquet',metres:3.4,relief:0.4,tone:'#b28a5e'},
 stone:{detail:'stone',metres:4.8,relief:0.56,tone:'#cfbfa6'},
 limestone:{detail:'limestone',metres:2.5,tone:'#f8dfba'},
 tile:{detail:'tile',metres:3,relief:0.4,tone:'#a6b2a9'},
 terrazzo:{detail:'terrazzo',metres:2,relief:0.43,tone:'#c5bbaa'},
 marble:{detail:'marble',metres:4.8,relief:0.26,tone:'#e4e1d8'},
 cement:{detail:'cement',metres:2.25,relief:0.33,tone:'#b9afa0'},
 ivory:{detail:'plaster',metres:2.15,tone:'#faebd5'},
 sage:{detail:'plaster',metres:2.15,tone:'#d2d2b3'},
 clay:{detail:'clay',metres:2.25,tone:'#f9ceaa'},
 panel:{detail:'panel',metres:1.45,tone:'#f5d2a0'},
 linen:{detail:'linen',metres:0.75,tone:'#f2e0c4'}
};
export const tones=Object.fromEntries(Object.entries(surfaces).map(([id,s])=>[id,s.tone]));
export const texturePath=(id,kind)=>'./surfaces/'+id+'-'+kind+'.webp';

// Seamless low frequency refraction and two thin caustics. The UI and the renderer
// use the same periodic field. No downloads, transmission pass or moving shader.
export function glassPixels(size,withNormals=true){
 const color=new Uint8Array(size*size*4),normal=withNormals?new Uint8Array(color.length):null;
 const {sin,cos,PI,exp}=Math,k=2*PI/size;
 for(let y=0,p=0;y<size;y++)for(let x=0;x<size;x++,p+=4){
  const u=k*x,v=k*y,a=u+sin(v+.4)*1.23,b=v+.87*cos(u-.6),c=2*u+v+.7*sin(2*v+u);
  const field=sin(a)+.58*cos(b)+.23*sin(c),tint=cos(b-a);
  const edge=exp(-85*(field-.35)**2)+.64*exp(-170*(field-.62)**2);
  const light=11*field+6*tint+edge*44;
  color[p]=Math.min(255,166+light+15*sin(b));
  color[p+1]=Math.min(255,212+light*.66);
  color[p+2]=Math.min(255,217+light*.62+7*cos(a));color[p+3]=255;
  if(normal){
   const dx=cos(a)+.50*sin(b)*sin(u-.6)+.23*cos(c)*(2+.7*cos(2*v+u));
   const dy=cos(a)*1.23*cos(v+.4)-.58*sin(b)+.23*cos(c)*(1+1.4*cos(2*v+u));
   normal[p]=128-26*dx;normal[p+1]=128-26*dy;normal[p+2]=251;normal[p+3]=255;
  }
 }
 return {color,normal};
}
let swatch;
export function previewUrl(id){
 if(id!=='liquid')return texturePath(id,'sample');
 if(!swatch){
  const canvas=document.createElement('canvas'),n=128;
  canvas.width=canvas.height=n;
  const ctx=canvas.getContext('2d'),im=ctx.createImageData(n,n);
  im.data.set(glassPixels(n,false).color);ctx.putImageData(im,0,0);swatch=canvas.toDataURL();
 }
 return swatch;
}
