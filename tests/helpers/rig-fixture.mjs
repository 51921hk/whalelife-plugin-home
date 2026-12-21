/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import * as T from '../../web/vendor/three.mjs';
import {prepareRig} from '../../web/mixamo.mjs';
export function motionFixture(g){
 const actor=new T.Group(),template=new T.Group();
 const bones=g.nodes.map(n=>{
  const b=new T.Bone();b.name=n.name||'';
  if(n.matrix)new T.Matrix4().fromArray(n.matrix).decompose(b.position,b.quaternion,b.scale);
  if(n.translation)b.position.fromArray(n.translation);
  if(n.rotation)b.quaternion.fromArray(n.rotation);
  if(n.scale)b.scale.fromArray(n.scale);return b;
 });
 g.nodes.forEach((n,i)=>n.children?.forEach(c=>bones[i].add(bones[c])));
 const mesh=new T.SkinnedMesh(new T.BufferGeometry(),new T.MeshStandardMaterial());
 const hips=bones.find(b=>b.name.endsWith('Hips'));
 template.add(...g.scenes[g.scene||0].nodes.map(i=>bones[i]),mesh);
 template.updateMatrixWorld(true);template.attach(hips);
 template.updateMatrixWorld(true);
 mesh.bind(new T.Skeleton(g.skins[0].joints.map(i=>bones[i])));
 const anatomy=prepareRig(template);actor.add(template);template.scale.setScalar(1.48);
 return {template,actor,bones,anatomy};
}
