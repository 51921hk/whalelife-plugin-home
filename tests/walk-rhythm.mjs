/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import assert from 'node:assert/strict';
import {track,stride,turnLimit} from '../web/resident-stride.mjs';

const dt=1/120;
const line=(ratio,distance=8,x=4,z=1)=>track([{x,z},{x,z:z+distance}],0,0,.84,null,null,null,ratio);
const steps=p=>p.phase/Math.PI;
const end=keys=>stride(keys,keys.at(-1).t);
function sample(keys){
 const poses=[];
 for(let t=0;t<keys.at(-1).t;t+=dt)poses.push(stride(keys,t));
 for(let j=1;j<poses.length;j++){
  const a=poses[j-1],b=poses[j];
  assert(steps(b)>=steps(a)&&Math.abs(b.angular)<=turnLimit+1e-6);
  for(const [i,f] of b.feet.entries()){
   assert(Number.isFinite(f.x+f.z+f.yaw+f.lift)&&f.lift>=0);
   const prev=a.feet[i];
   if(!f.swing&&!prev.swing)assert(Math.hypot(f.x-prev.x,f.z-prev.z)<1e-6,'stance slipped');
  }
 }
 return poses;
}
for(const ratio of [1,.87,.72,1.04]){
 const keys=line(ratio);
 const cruise=sample(keys).filter(p=>p.z>2.5&&p.z<7.5);
 const a=cruise[0],b=cruise.at(-1);
 const count=steps(b)-steps(a),cadence=count/((cruise.length-1)*dt);
 const pitch=(b.z-a.z)/count;
 assert(pitch>.27*ratio&&pitch<=.30*ratio,'tiny or overstretched stride');
 assert(cadence>2.1&&cadence<3,'walking cadence');
 assert(a.pace>.66*Math.sqrt(ratio),'slowed the whole route instead of increasing step length');
 const short=line(ratio,.10),stop=end(short);
 assert.equal(Math.round(steps(stop)),2,'one step and gather');
 assert(short.at(-1).t>.65&&short.at(-1).t<1);
 assert(stop.feet.every(f=>Math.abs(f.z-stop.z)<1e-5&&f.lift<1e-6));
 const turn=track([{x:4,z:1}],0,Math.PI,.84,null,null,null,ratio);
 const pivot=sample(turn);
 assert(pivot.every(p=>p.pace===0));
 assert(steps(end(turn))<9);
 const viaPorch=line(ratio,3,12.18,11.3);
 const path=sample(viaPorch);
 const level=path.filter(p=>p.z>11.9&&p.z<12.6);
 const stair=path.filter(p=>p.z>13.2&&p.z<14);
 assert(Math.max(...stair.map(p=>p.pace))<Math.max(...level.map(p=>p.pace))*.75);
 assert.deepEqual(end(JSON.parse(JSON.stringify(keys))),end(keys));
}

