/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {Box3,Vector3} from '../web/vendor/three.mjs';
import {initialLayout,fitItem,imageUrl} from '../web/layout.mjs';
import {starterMesh} from '../web/starter-mesh.mjs';
import {obstruction} from '../web/collision.mjs';
import {inspectGlb} from '../web/glb-format.mjs';
import {jointName} from '../web/mixamo.mjs';
import {limitsFor} from '../web/resident-rig.mjs';
import {roomAt,furnishingsForResident} from '../web/resident-path.mjs';
import {zones,circuitFor} from '../web/home-circuits.mjs';
import {activityTarget} from '../web/resident-activity.mjs';
import {isTelevision} from '../web/device.mjs';

const assets=new URL('../web/models/',import.meta.url);
assert.deepEqual(readdirSync(assets).sort(),['handset.glb','大肥鱼.glb']);
const doc=inspectGlb(readFileSync(new URL('大肥鱼.glb',assets)));
const drivers=doc.skins[0].joints.map(i=>jointName(doc.nodes[i].name)).filter(limitsFor);
assert.equal(new Set(drivers).size,15);
assert.equal(jointName('mixamorigLeftUpLeg'),'LeftThigh');
assert.equal(jointName('mixamorig:RightLeg'),'RightCalf');
const a=initialLayout(),b=initialLayout();
assert.deepEqual(a,b);assert.notEqual(a.items,b.items);
assert.equal(a.revision,0);assert(!a.room?.tv);
assert.equal(new Set(a.items.map(i=>i.id)).size,a.items.length);
const library=new Map(a.assets.map(m=>[m.id,m]));
for(const asset of a.assets){
 const {model}=asset;
 assert.match(imageUrl(asset.views.front),/^data:image\/svg/);
 const {template}=starterMesh(model);
 const size=new Box3().setFromObject(template,true).getSize(new Vector3());
 for(const [component,d] of [['x','width'],['y','height'],['z','depth']])
  assert(Math.abs(size[component]-model[d])<.001,asset.name+' '+component);
}
for(const i of a.items){
 assert.deepEqual(fitItem(library.get(i.assetId),i),i);
 assert(!obstruction(a,i),i.id);
}
assert.equal(a.items.filter(i=>isTelevision(i,library.get(i.assetId))).length,1);
const objects=furnishingsForResident(a);
const switches=objects.filter(o=>o.name.includes('智能开关'));
assert.equal(switches.length,6);
assert.deepEqual(new Set(switches.map(o=>circuitFor(roomAt(o.x,o.z)))),new Set(zones));
for(const [activityKind,pose] of [['meal','sit'],['tv','sit'],['sleep','lie'],['cook','idle']]){
 const goal=activityTarget({activityKind,activity:'',sleep:'awake'},objects);
 assert.equal(goal.pose,pose);
 if(activityKind==='cook')assert(goal.worktop);
 else assert(goal.support);
}
console.log('Clean starter home:',a.assets.length,'templates,',a.items.length,'placements, 6 circuits and 15 motion drivers.');
