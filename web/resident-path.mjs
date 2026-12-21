/*! SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {width,depth,walls,rooms} from './house.mjs';
import {extents,radians} from './layout.mjs';

export function furnishingsForResident(layout){
 const byId=new Map(layout.assets.map(a=>[a.id,a]));
 return layout.items.flatMap(i=>{
  const asset=byId.get(i.assetId);if(!asset)return [];
  const {w,d,h}=extents(asset,i.size,i.pitch,i.roll),a=radians(i.rotation??0);
  return [{id:i.id,name:asset.name,model:asset.model?.hash,x:i.x,z:i.z,y:i.y??0,w,d,h,c:Math.cos(a),s:Math.sin(a),yaw:-a}];
 });
}
export function roomAt(x,z){return rooms.find(({bounds:b})=>x>=b[0]&&z>=b[1]&&x<=b[2]&&z<=b[3])?.id}

import {navigator} from './resident-nav.mjs';
export const floorRoute=(start,goal,objects)=>navigator(objects).route(start,goal);
