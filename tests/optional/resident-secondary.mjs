/*! SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {springRig} from '../../web/resident-spring.mjs';
import assert from 'node:assert/strict';
import * as T from '../../web/vendor/three.mjs';
import {softAngle,limitsFor} from '../../web/classic-resident-rig.mjs';
import {boxDistance,nearestFurniture} from '../../web/classic-resident-contact.mjs';
for(const name of ['Hips','Spine','Head',...['Left','Right'].flatMap(prefix=>['Arm','ForeArm','Hand','Thigh','Calf','Foot'].map(s=>prefix+s))]){
 for(const [lo,hi] of limitsFor(name)){
  assert.equal(softAngle(0,lo,hi),0);
  let last=-Infinity;
  for(let i=0;i<=1200;i++){
   const wanted=lo+(hi-lo)*(i/400-1),angle=softAngle(wanted,lo,hi);
   assert(angle>=lo-1e-10&&angle<=hi+1e-10&&angle>=last-1e-10);last=angle;
  }
  if(hi===lo)continue;
  // Verify continuous velocity at the entrance to the damping region.
  const width=(hi-lo)*.125,e=width*1e-4;
  for(const boundary of [lo+width,hi-width]){
   const slope=(softAngle(boundary+e,lo,hi)-softAngle(boundary-e,lo,hi))/(2*e);
   assert(Math.abs(slope-1)<.001);
  }
 }
}
const p=new T.Vector3(),n=new T.Vector3(),phi=.72;
const cabinet={id:'wood',x:3,z:2,y:.15,h:.78,w:2,d:.6,c:Math.cos(phi),s:Math.sin(phi)};
p.set(3+cabinet.c*1.04,.6,2+cabinet.s*1.04);
assert(Math.abs(boxDistance(p,cabinet,n)-.04)<1e-8);
assert(n.distanceTo(new T.Vector3(cabinet.c,0,cabinet.s))<1e-8);
p.set(3,.91,2);
assert(Math.abs(nearestFurniture(p,[cabinet],.2,n)+.02)<1e-8);assert.equal(n.y,1);
assert.equal(nearestFurniture(p,[cabinet],.2,n,'wood'),.2);
p.y=1.4;assert.equal(nearestFurniture(p,[cabinet],.2,n),.2);
console.log('15 joint envelopes, continuous damping, rotated furniture side, top and support exclusion passed.');

const bytes=fs.readFileSync(new URL('../../data/rig/primary.glb',import.meta.url));
// 0.31.0 shipped GLBs only. User-imported furniture and saves are separate.
const modelChecks={
 "web/models/handset.glb": "6f0ca750259e2b9e80502e800cf16e65e5057e76f347485d606ff9fe2a68ed3c",
 "web/wardrobe/0.glb": "3dcd64c14ce0accffb3af315d7002949fbb8b7439ca367471f0ee6e06933bcad",
 "web/wardrobe/1.glb": "262350de6779339b97a713bf8af93d2173876fa35b3903adeb07b226b4c8622d",
 "web/wardrobe/10.glb": "e9df6456c34a54b8aa018abbac3aaced283fdad1cd2930e41553291ae6406de7",
 "web/wardrobe/11.glb": "079bdbd3c6f938017179277cb03424dbd852d8f8009c09a8fcdf2dd7ba601e9b",
 "web/wardrobe/12.glb": "b58ec5673b96d77eb023d600d1166ad418604ea042a11f205d1ec2dda29b13da",
 "web/wardrobe/13.glb": "9a3e6f0640fb37fc20fc505719fe8c673cb4ef4b11cae73e2a5c96ae24367bf1",
 "web/wardrobe/14.glb": "36078263609d74d489557d63ce81dc420deb91f11f256864454e3c49273fcd72",
 "web/wardrobe/15.glb": "e1bc42d51baf8bd315f258a4be23c7d18865eebc9fc97fafd39919350582e55b",
 "web/wardrobe/16.glb": "ac0da8c285f7e308944f37638b114a077ff5266b7abe76c5c3b64272668fe3cc",
 "web/wardrobe/2.glb": "69d755affa7de509efbc6e74584f7b1470cc17c17d89eb690b7e01199592729d",
 "web/wardrobe/3.glb": "b0f45ba32d90b2f209b1d53d122b3d952178cfb09e804807bb51d0093b0d7818",
 "web/wardrobe/4.glb": "a7289c0c3df98afdf7c6da4fdf3d3e232eaed9004837565131638496e3e7381e",
 "web/wardrobe/5.glb": "123aa2923f022b9c5f10c5c1f4bbd0d7978e587b70282efc6c3c37b5fd45f45c",
 "web/wardrobe/6.glb": "bf426f3758e0b463de5d5e1302df0c0f7f0dd9d39a6b23d80c5e1b0dec249781",
 "web/wardrobe/7.glb": "9c448fb8fd807ead295a184109020fdc8902cb3950aead4c60be757079c2a14b",
 "web/wardrobe/8.glb": "d45e66fa3454b4421e8d95a4705a4bf88ba5db99612e8a56a6114f95a7ff1cd5",
 "web/wardrobe/9.glb": "f83ec0247db4dc49ddfc155f0bdbb76e55472fb60d01d504acd6e11258a53f77"
};
for(const [file,expected] of Object.entries(modelChecks)){
 const source=fs.readFileSync(new URL('../../'+file,import.meta.url));
 assert.equal(createHash('sha256').update(source).digest('hex'),expected,file);
}
const doc=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)));
assert.equal(doc.skins[0].joints.length,80);
assert.equal(doc.meshes.flatMap(m=>m.primitives).flatMap(p=>p.targets||[]).length,0);
const template=new T.Group(),base=new T.SkinnedMesh(new T.BufferGeometry(),new T.MeshStandardMaterial());
const nodes=doc.nodes.map(n=>{const b=new T.Bone();b.name=n.name;if(n.translation)b.position.fromArray(n.translation);if(n.rotation)b.quaternion.fromArray(n.rotation);return b});
for(const [i,n] of doc.nodes.entries())for(const j of n.children||[])nodes[i].add(nodes[j]);
template.add(nodes[doc.skins[0].skeleton],base);template.updateMatrixWorld(true);
base.bind(new T.Skeleton(doc.skins[0].joints.map(i=>nodes[i])));template.scale.setScalar(1.48);
for(const hz of [30,60,90]){
 template.position.set(0,0,0);template.rotation.set(0,0,0);template.updateMatrixWorld(true);
 const rig=springRig(template),p={motion:'walk',wear:{outfit:12},nearby:[]};let peak=0;
 const adjacent={id:'edge',x:-1.28,z:.45,y:0,w:2,d:2,h:.81,c:1,s:0};
 for(let i=0;i<hz*3;i++){
  const t=i/hz;template.position.z=.16*t;template.rotation.y=.8*Math.sin(1.9*t);template.updateMatrixWorld(true);
  p.nearby=t>1?[adjacent]:[];rig.step(p,1/hz,false);
  for(const [j,v] of rig.offsets.entries()){
   const d=v.length()*1.48;assert(Number.isFinite(d)&&d<=([.15,.15,.016,.055,.055][j>>2])+.00001);peak=Math.max(peak,d);
  }
 }
 assert(peak>.003);rig.step({...p,motion:'lie'},1/hz,false);assert(rig.offsets.every(v=>v.lengthSq()===0));
 rig.step(p,1/hz,false);rig.step(p,1,true);assert(rig.offsets.every(v=>v.lengthSq()===0));
}
console.log('Real rig spring excursion and sleep/reduced-motion resets passed at 30/60/90 Hz.');
