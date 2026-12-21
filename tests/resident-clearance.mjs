/*! SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import assert from 'node:assert/strict';
import {navigator} from '../web/resident-nav.mjs';
import {coreRadius,comfortRadius} from '../web/resident-space.mjs';
import {track,stride} from '../web/resident-stride.mjs';
import {workSurface} from '../web/resident-anchor.mjs';
import {gltfTriangles,weightHint} from '../web/model-weight.mjs';

function box(id,x,z,w,d){
 return {id,name:'柜子',x,z,w,d,h:1.25,y:0,c:1,s:0};
}
function passage(width){
 const middle=3.451,left=middle-width/2,right=middle+width/2;
 return [box('left',left/2,3,left,2),box('right',(right+21)/2,3,21-right,2)];
}
for(const width of [.64,.54]){
 const objects=passage(width),start={x:3.60,z:1.00},end={x:3.55,z:5.20,room:'kitchen'};
 const nav=navigator(objects);
 assert.equal(navigator(objects.map(o=>({...o,name:'同尺寸柜子'}))),nav);
 assert.notEqual(navigator(objects.map(o=>({...o,z:o.z+.2}))),nav);
 const route=nav.route(start,end);
 if(width<2*coreRadius){assert.equal(route,null);console.log('54 cm: blocked');continue}
 assert(route);
 const keys=track(route,0,0,.84,nav.speedAt);
 let min=1,maxSpeed=0,count=0;
 for(let t=0;t<keys.at(-1).t;t+=1/120){
  const p=stride(keys,t);
  if(p.z>2.1&&p.z<3.9){
   min=Math.min(min,nav.margin(p));maxSpeed=Math.max(maxSpeed,p.pace);count++;
  }
 }
 assert(count>100&&min>=coreRadius&&min<comfortRadius&&maxSpeed<=.48);
 console.log('64 cm:',{count,min,maxSpeed});
}
const cabinet=box('center',3,3,1.2,1.8),open=navigator([cabinet]);
const wideRoute=open.route({x:1,z:2.3},{x:5,z:3.6,room:'kitchen'});
for(let i=1;i<wideRoute.length;i++)assert(open.safe(wideRoute[i-1],wideRoute[i],comfortRadius-.035));
// A tabletop fixture inherits its host cabinet. Other furniture remains
// solid during the short alignment and during a chair transfer.
const counter={...box('counter',3.15,2.85,1.8,.8),h:.85,c:Math.cos(.47),s:Math.sin(.47)};
const hob={...box('hob',counter.x,counter.z,.52,.36),h:.08,y:.85};
assert.equal(workSurface(hob,[counter,hob]),counter);
const kitchen=navigator([counter,hob]),work=kitchen.poses({worktop:counter,lookAt:hob,pose:'idle'})[0];
assert(work&&kitchen.safe(work.anchor,work));
assert(Math.abs(kitchen.margin(work)-.298)<1e-6);
assert(Math.abs(Math.hypot(work.x-work.anchor.x,work.z-work.anchor.z)-.227)<1e-6);
const seat=box('seat',3.1,3.25,1.8,.84),parcel=box('parcel',3.1,3.25,.29,.29);
const lounge=navigator([seat,parcel]),poses=lounge.poses({support:seat,x:seat.x,z:seat.z,pose:'sit',yaw:0});
assert(poses.length>0);
for(const pose of poses){
 assert(!lounge.safe(pose.anchor,pose));
 assert(lounge.safe(pose.anchor,pose,coreRadius,seat.id));
 assert(Math.hypot(pose.x-parcel.x,pose.z-parcel.z)>coreRadius);
}
const doc={scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0,children:[1]},{mesh:0,extensions:{EXT_mesh_gpu_instancing:{attributes:{TRANSLATION:2}}}}],
 meshes:[{primitives:[{indices:0},{mode:5,attributes:{POSITION:1}},{mode:1,indices:0}]}],accessors:[{count:300000},{count:6},{count:3}]};
assert.equal(gltfTriangles(doc),400016);
assert.match(weightHint({triangles:gltfTriangles(doc)}),/面数较高/);assert.equal(weightHint({hash:'legacy'}),'');
console.log('Wide detour, geometry cache and triangle diagnostics passed.');
