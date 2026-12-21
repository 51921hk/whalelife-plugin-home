/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {width,depth,ceiling} from './house.mjs';

import {starterLayout,icon} from './starter.mjs';
export const initialLayout=starterLayout;
export const sides=['front','left','right','back'];
export function imageUrl(view){if(view.builtin)return icon(view);return './furniture-image?id='+view.hash}
// Positive angles turn clockwise when the plan is viewed from above.
export const degrees=value=>((Math.round((value%360)*100)+36000)%36000)/100;
export const radians=value=>value*Math.PI/180;
export const tiltDegrees=n=>Math.max(-180,Math.min(180,Math.round(n*100)/100));
export function extents(asset,size,pitch=0,roll=0){
 const w=size,d=asset.model?Math.max(.01,size*asset.model.depth/asset.model.width):size*Math.max(.2,Math.min(2,(asset.views.left||asset.views.right)?.aspect/asset.views.front.aspect||.65));
 const h=size*(asset.model?asset.model.height/asset.model.width:1/asset.views.front.aspect);
 if(!asset.model||(!pitch&&!roll))return {w,d,h};
 const x=radians(pitch),z=radians(roll),cx=Math.abs(Math.cos(x)),sx=Math.abs(Math.sin(x)),cz=Math.abs(Math.cos(z)),sz=Math.abs(Math.sin(z));
 const tiltedH=w*sz+h*cz;
 return {w:w*cz+h*sz,d:d*cx+tiltedH*sx,h:d*sx+tiltedH*cx};
}
function occupiedBounds(asset,size,rotation,pitch,roll){
 const {w,d}=extents(asset,size,pitch,roll),angle=radians(rotation);
 const cos=Math.abs(Math.cos(angle)),sin=Math.abs(Math.sin(angle));
 return {w:w*cos+d*sin,d:w*sin+d*cos};
}
export function maxItemSize(asset,rotation=0,pitch=0,roll=0){
 const bounds=occupiedBounds(asset,1,rotation,pitch,roll);
 return Math.floor((Math.min(6,width/bounds.w,depth/bounds.d)+1e-9)*100)/100;
}
export function footprint(asset,size,pitch=0,roll=0){const {w,d}=extents(asset,size,pitch,roll);return {w,d}}
export function maxElevation(asset,size,pitch=0,roll=0){
 return Math.max(0,Math.floor((ceiling-extents(asset,size,pitch,roll).h+1e-9)*1000)/1000);
}
export function fitItem(asset,item){
 const {w,d}=occupiedBounds(asset,item.size,item.rotation??0,item.pitch,item.roll);
 const clamp=(n,lo,hi)=>Math.round(Math.min(hi,Math.max(lo,n))*1000)/1000;
 return {...item,y:clamp(item.y??0,0,maxElevation(asset,item.size,item.pitch,item.roll)),x:clamp(item.x,w/2,width-w/2),z:clamp(item.z,d/2,depth-d/2)};
}
