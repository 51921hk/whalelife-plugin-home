/*! SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
// node tests/optional/resident-motion.mjs [path/to/furniture-layout.json]
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as T from '../../web/vendor/three.mjs';
import {furnishingsForResident} from '../../web/resident-path.mjs';
import {navigator,clearance} from '../../web/resident-nav.mjs';
import {activityTarget} from '../../web/resident-activity.mjs';
import {closets,desired} from '../../web/wardrobe.mjs';
import {follow,itinerary as plan} from '../../web/resident.mjs';
import {track,stride,turnLimit} from '../../web/classic-resident-stride.mjs';
import {gestures} from '../../web/classic-resident-model.mjs';
import {armGuard} from '../../web/classic-resident-contact.mjs';
import {legContour} from '../../web/wear.mjs';
import {rigControl,limitsFor} from '../../web/classic-resident-rig.mjs';

const itinerary=(here,dest,objects,cabs,want,speed)=>plan(here,dest,objects,cabs,want,speed,true,null,1,true);
// Fit to the original shoe opening for every height, including boots.
// Check that the upper legs never meet or pull inward at ankle level.
for(const bottom of [.044,.125,.136,.155,.17,.194]){
 const ring=legContour(bottom,bottom,.30),smooth=T.MathUtils.smoothstep;
 assert.equal(ring.radius,.023+.007*smooth(bottom,.053,.15)+.01*smooth(bottom,.17,.28));
 assert.equal(ring.offset,.075-.017*smooth(bottom,.04,.324));
 assert.equal(ring.depth,1);
 for(let i=0;i<=32;i++){
  const p=legContour(bottom+(.30-bottom)*i/32,bottom,.30);
  assert(p.radius>0&&p.offset-p.radius>.005&&p.depth>=1);
 }
}
assert(legContour(.13,.044,.30).radius>legContour(.08,.044,.30).radius);
assert(legContour(.25,.044,.30).radius>legContour(.13,.044,.30).radius);
const buf=fs.readFileSync(new URL('../../data/rig/primary.glb',import.meta.url)),glb=JSON.parse(buf.toString('utf8',20,20+buf.readUInt32LE(12)));
const actor=new T.Group(),template=new T.Group();actor.add(template);template.scale.setScalar(1.48);
const bones=glb.nodes.map(n=>{const b=new T.Bone();b.name=n.name;if(n.translation)b.position.fromArray(n.translation);if(n.rotation)b.quaternion.fromArray(n.rotation);return b});
glb.nodes.forEach((n,i)=>n.children?.forEach(c=>bones[i].add(bones[c])));
template.add(bones[glb.skins[0].skeleton]);const ctrl=rigControl(template);
const rel=new T.Quaternion(),euler=new T.Euler(),temp=new T.Vector3(),q=new T.Quaternion();
const known=bones.filter(b=>limitsFor(b.name));
assert.equal(known.length,15);
function bounded(){
 for(const b of known){
  assert(Math.abs(b.quaternion.lengthSq()-1)<1e-7,b.name);
  euler.setFromQuaternion(b.quaternion,'ZYX');const lim=limitsFor(b.name);
  for(const [i,v] of [euler.x,euler.y,euler.z].entries())assert(v>=lim[i][0]-1e-7&&v<=lim[i][1]+1e-7,b.name+' '+v);
 }
}
// Use the shipped bind, so a synthetic vertical arm cannot hide an
// incorrect hinge direction or mirrored shoulder. Test both table sides.
const base=new T.SkinnedMesh();template.add(base);
const hands=gestures(template),guard=armGuard(template),spine=template.getObjectByName('Spine');
const arms=['Left','Right'].map((side,i)=>{
 const joint=k=>template.getObjectByName(side+k),upper=joint('Arm');
 return {side:i?-1:1,upper,elbow:joint('ForeArm'),hand:joint('Hand'),anchor:upper.position.clone()};
});
ctrl.relax({motion:'idle'});ctrl.finish();
for(const side of ['Left','Right']){
 const clavicle=template.getObjectByName('mixamorig:'+side+'Shoulder');
 // The test template has identity local rotations for all embedded helpers.
 assert(Math.abs(2*Math.acos(clavicle.quaternion.w)*180/Math.PI-2.25)<.001);
 assert.equal(Math.sign(clavicle.quaternion.z),side==='Left'?-1:1);
}
for(const a of arms){
 const e=spine.worldToLocal(a.elbow.getWorldPosition(new T.Vector3()));
 const w=spine.worldToLocal(a.hand.getWorldPosition(new T.Vector3()));
 const u=e.clone().sub(a.anchor),v=w.clone().sub(e);
 const side=Math.atan2(a.side*u.x,-u.y)*180/Math.PI;
 const bend=Math.atan2(u.z*v.y-u.y*v.z,u.y*v.y+u.z*v.z)*180/Math.PI;
 assert(side>=8&&side<=12&&bend>=6&&bend<=10);
 console.log('Standing arm',a.side,{side,bend});
}
const stance=template.getObjectByName('LeftFoot').getWorldPosition(temp).distanceTo(template.getObjectByName('RightFoot').getWorldPosition(new T.Vector3()));
assert(stance>.17&&stance<.20);
console.log('Standing ankle spacing in metres',stance);
ctrl.restore();
let at=0,minGap=Infinity,minBend=Infinity,peakFlare=-Infinity;
for(const outfit of [9,14,8])for(const obstacle of [0,-1,1]){
 const nearby=obstacle?[{id:'table',x:obstacle*.784,y:0,z:.1,w:1,d:1,h:.83,c:1,s:0}]:[];
 for(const kind of ['idle','walk','sofa','phoneRead','groom','wash','entryMirror','cook','meal','desk','wardrobe','shoes']){
  const motion=kind==='walk'?'walk':['sofa','phoneRead','meal','desk'].includes(kind)?'sit':'idle';
  const p={motion,kind,label:kind==='desk'?'电脑':'',wear:{outfit},transfer:1,nearby,
   handset:kind==='phoneRead'?kind:null,angular:0,acceleration:0,effort:1,
   feet:[{x:.11,z:.11,yaw:0,lift:0},{x:-.11,z:.11,yaw:0,lift:0}]};
  for(let i=0;i<120;i++){
   ctrl.restore();p.phase=i*Math.PI/30;
   if(motion==='walk')ctrl.walk(p,actor);else ctrl.relax(p);
   at+=1/60;hands.apply(p,actor,at);guard(p,1/60);ctrl.finish(motion!=='walk');bounded();
   for(const a of arms){
    assert(a.anchor.equals(a.upper.position));
    const e=spine.worldToLocal(a.elbow.getWorldPosition(new T.Vector3()));
    const w=spine.worldToLocal(a.hand.getWorldPosition(new T.Vector3()));
    const upper=e.clone().sub(a.anchor),lower=w.clone().sub(e);
    const gap=upper.x*a.side;
    const bend=Math.atan2(upper.z*lower.y-upper.y*lower.z,upper.y*lower.y+upper.z*lower.z);
    minGap=Math.min(gap,minGap);minBend=Math.min(minBend,bend);
    assert(bend>0,kind+' reversed elbow '+bend);
    assert(gap>.008,kind+' lateral gap '+gap);
    if(i>36&&['idle','walk','sofa'].includes(kind)){
     assert(bend>.03,kind+' flexion '+bend);
     const tip=spine.worldToLocal(a.hand.localToWorld(new T.Vector3(.070*a.side,-.040,.027)));
     peakFlare=Math.max(peakFlare,(tip.x-w.x)*a.side);
     assert((tip.x-w.x)*a.side<.012,kind+' hand flare '+peakFlare);
    }
   }
  }
 }
}
console.log('Arms', {minGap,minBend,peakFlare});
ctrl.restore();base.removeFromParent();
for(let i=0;i<160;i++){
 for(const b of known)b.quaternion.setFromEuler(euler.set(i*.71,i*.98,i*.37,'XYZ'));
 ctrl.finish();bounded();
}
const foot=['LeftFoot','RightFoot'].map(n=>template.getObjectByName(n)),dir=new T.Vector3();
let frames=0,minMargin=1e3,peak=0,plant=0,maxTilt=0,tiltReport,drift=0,worst,prev=null;
function measure(p,t,nav){
 for(const f of p.feet)f.floor=0;
 actor.position.set(p.x,.003,p.z);actor.rotation.set(0,p.yaw,0);ctrl.walk(p,actor);const raw=foot.map(f=>new T.Euler().setFromQuaternion(f.quaternion,"ZYX").toArray().slice(0,3).map(v=>Math.round(v*180/Math.PI)));ctrl.finish(false);bounded();
 const m=nav?.margin(p)??10;
 minMargin=Math.min(m,minMargin);assert(m>=clearance-1e-6);
 peak=Math.max(peak,Math.abs(p.angular));assert(peak<=turnLimit+1e-6);
 const world=[];
 p.feet.forEach((f,i)=>{
  const pos=foot[i].getWorldPosition(temp).clone();world.push(pos);
  if(f.swing)return;
  const err=Math.hypot(pos.x-f.x,pos.z-f.z,pos.y-.003-.059*1.48);
  if(err>plant){plant=err;worst=[p.x,p.z,p.angular,p.phase,i]}
  foot[i].getWorldQuaternion(q);dir.set(0,1,0).applyQuaternion(q);
  const tilt=Math.acos(Math.min(1,dir.y))*180/Math.PI;if(tilt>maxTilt){maxTilt=tilt;tiltReport=[raw[i],p.pace,p.angular,i]}
  if(prev&&!prev.p.feet[i].swing&&Math.hypot(prev.p.feet[i].x-f.x,prev.p.feet[i].z-f.z)<1e-6)drift=Math.max(drift,pos.distanceTo(prev.world[i]));
 });
 prev={p,world};frames++;
}
const box=(x,z,w,d,yaw=0)=>({id:'obstacle',x,z,w,d,y:0,h:2,c:Math.cos(yaw),s:Math.sin(yaw),name:'柜子'});
const nav=navigator([box(3,3,1.4,2,.43)]);
const path=nav.route({x:1,z:2.5},{x:5,z:3.5,room:'kitchen'});assert(path);
assert(!nav.safe(path[0],path.at(-1)));for(let i=1;i<path.length;i++)assert(nav.safe(path[i-1],path[i]));
assert.equal(navigator([box(10,3,22,1)]).route({x:2,z:1},{x:2,z:4.8,room:'kitchen'}),null);
for(const sample of [path,[{x:1,z:1},{x:1.12,z:1}],[{x:1,z:1}]]){
 const keys=track(sample,Math.PI,0,1.2);
 for(let t=0;t<keys.at(-1).t;t+=1/60)measure(stride(keys,t),t,nav);
}
const geometry=process.argv[2]?furnishingsForResident(JSON.parse(fs.readFileSync(process.argv[2]))):[];
const actual=navigator(geometry),cabs=closets(geometry);
let here;
for(const [activity,sleep,hour] of [['窗边','awake',9],['出门散步','awake',16],['沙发看剧','awake',21],['睡觉','asleep',23],['化妆，挑今天穿什么','awake',8],['电脑游戏','awake',10],['吃午饭','awake',12]]){
 const l={sleep,activity,updatedAt:new Date(2026,11,5,hour).toISOString()},d=activityTarget(l,geometry);
 const legs=itinerary(here,d,geometry,cabs,desired(l,d),1.2),trip={began:0,legs};
 assert(legs.length);assert(legs.every(l=>!l.target.blocked),activity);
 for(const leg of legs)for(let i=1;i<leg.path.length;i++)assert(actual.safe(leg.path[i-1],leg.path[i]),activity);
 for(let t=0;t<legs.reduce((s,l)=>s+l.duration+l.pause,0)+.1;t+=1/60){
  const p=follow(trip,t);
  if(p.motion==='walk')measure(p,t,actual);else prev=null;
 }
 here=follow(trip,1e5);
}
const awake={sleep:'awake',location:'主卧',activity:'窗边',updatedAt:new Date(2026,11,5,9).toISOString()};
const walkTrip={began:0,legs:itinerary(here,activityTarget(awake,geometry),geometry,cabs,here.wear,.84)};
let mid;
for(let t=0;t<30;t+=.025){const p=follow(walkTrip,t);if(p?.motion==='walk'&&p.pace>.67&&p.feet.some(f=>f.lift>.015)){mid=p;break}}
assert(mid);
const other={...awake,activity:'出门散步'},dest=activityTarget(other,geometry);
const redirect={began:0,legs:itinerary(mid,dest,geometry,cabs,desired(other,dest),.84)};
assert(redirect.legs[0].brake);
const resumed=follow(redirect,0);assert.equal(mid.x,resumed.x);assert.equal(mid.z,resumed.z);
assert.deepEqual(resumed.feet.map(f=>[f.x,f.z]),mid.feet.map(f=>[f.x,f.z]));
const persisted=JSON.parse(JSON.stringify(redirect));
for(let t=0;t<redirect.legs[0].duration+.3;t+=1/60){
 const p=follow(redirect,t),reload=follow(persisted,t);
 assert.equal(p.x,reload.x);assert.equal(p.z,reload.z);if(p.motion==='walk')measure(p,t,actual);
}
assert(plant<.0005,'The planted ankle drifted from its world target');
assert(drift<.0005,'Stance moved between frames');
assert(maxTilt<3,'Sole tilted during stance');
console.log({frames,minMargin,peak,plant,maxTilt,tiltReport,drift,worst});


