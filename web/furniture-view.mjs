/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {awake,checkpoint,slice,progress} from './home-runtime.mjs';
import {bindFixture,fixtureKind,fixtureMaterials} from './home-light.mjs';
import {groundBounce} from './resident-ground.mjs';
import {measureLoaded} from './model-weight.mjs';
import {starterMesh} from './starter-mesh.mjs';
import {original,recovery,serialOriginal,conserve} from './model-cache.mjs';
import {loadDisplayBuffer,readStarter,hasPack,largeSource} from './display-model.mjs';
import {footprint,imageUrl,radians} from './layout.mjs';
import {measureScreen,screenPose} from './tv-panel.mjs';
import * as T from './vendor/three.mjs';

// The stock glTFs use only B for metalness and G for roughness.
// Preserve both 8-bit samples at full resolution. Only pack opaque, linear
// maps that have no other consumers. Do not touch imported materials.
export function surfaceRG(rgba){
 const rg=new Uint8Array(rgba.length/2);
 for(let i=0,j=0;i<rgba.length;i+=4){
  if(rgba[i+3]!==255)return null;
  rg[j++]=rgba[i+2];rg[j++]=rgba[i+1];
 }
 return rg;
}
function compactSurface(root){
 const meshes=[];root.traverse(o=>{if(o.isMesh)meshes.push(o)});
 if(meshes.length!==1)return;
 const mat=meshes[0].material,tex=mat?.metalnessMap;
 if(!mat?.isMeshStandardMaterial||!tex||tex!==mat.roughnessMap||tex.colorSpace||tex.flipY||!tex.image?.close||
    Object.values(mat).filter(t=>t?.isTexture&&t.source===tex.source).length!==2)return;
 const {width,height}=tex.image;
 const canvas=new OffscreenCanvas(width,height);
 try{
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(tex.image,0,0);
  const data=surfaceRG(ctx.getImageData(0,0,width,height).data);
  if(!data)return;
  const out=new T.DataTexture().copy(tex);
  out.source=new T.Source({width,height,data});
  out.format=T.RGFormat;out.unpackAlignment=1;
  out.userData.homeMetalRed=true;out.needsUpdate=true;
  mat.metalnessMap=mat.roughnessMap=out;
  tex.image.close();tex.dispose();
 }catch{/* The unmodified glTF material remains usable without canvas readback. */}
 finally{canvas.width=canvas.height=1}
}

// A template owns its geometry and textures. Each placed copy owns its transform and skeleton.
function modelLibrary(group,changed,report,preload,lightInstance,hold){
 // Use the real mesh underside. A rotated bounding-box corner can be well below a rounded cushion.
 function lowestVertex(model,pitch,roll){
  if(!pitch&&!roll)return 0;
  if(!model.points){
   model.template.updateMatrixWorld(true);
   const parts=[],v=new T.Vector3();
   model.template.traverse(mesh=>{
    if(!mesh.isMesh)return;
    const pos=mesh.geometry.attributes.position,count=pos.count,points=new Float32Array(count*3);
    if(model.staticArrays&&pos.itemSize===3&&!pos.isInterleavedBufferAttribute){
     const p=pos.array,m=mesh.matrixWorld.elements;
     for(let i=0;i<p.length;i+=3){
      const x=p[i],y=p[i+1],z=p[i+2];
      points[i]=m[0]*x+m[4]*y+m[8]*z+m[12];
      points[i+1]=m[1]*x+m[5]*y+m[9]*z+m[13];
      points[i+2]=m[2]*x+m[6]*y+m[10]*z+m[14];
     }
     parts.push(points);return;
    }
    for(let i=0;i<count;i++){mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld);v.toArray(points,i*3)}
    parts.push(points);
   });
   model.points=parts;
  }
  const dx=Math.cos(pitch)*Math.sin(roll),dy=Math.cos(pitch)*Math.cos(roll),dz=-Math.sin(pitch);
  let low=Infinity;
  for(const points of model.points)for(let i=0;i<points.length;i+=3)low=Math.min(low,points[i]*dx+points[i+1]*dy+points[i+2]*dz);
  return low;
 }

 const templates=new Map(),instances=new Map();
 const glow=new Map();let reflection=.44;
 function lightLevel(id){
  if(!glow.has(id))glow.set(id,{value:0});
  return glow.get(id);
 }
 function lightTemplate(template){
  template.traverse(n=>{if(n.isMesh)for(const mat of [].concat(n.material)){
   if(mat.isMeshStandardMaterial){groundBounce(mat);if(!mat.envMap)mat.envMapIntensity=reflection}
  }});
 }
 const pending=[],waiters=[];let running=0,complete=0,scheduled=false;
 function schedule(){
  if(hold||scheduled)return;
  scheduled=true;
  const run=()=>{scheduled=false;pump()};
  if(original&&!conserve)queueMicrotask(run);else setTimeout(run,0);
 }
 function pump(){
  if(!awake()){void checkpoint().then(schedule);return}
  // Keep network and heap capacity for both rigs and the media player.
  const large=(globalThis.navigator?.hardwareConcurrency||4)>=8&&(globalThis.navigator?.deviceMemory||8)>=8;
  const lanes=recovery||serialOriginal?1:conserve?(original?1:2):large?(original?5:7):2;
  while(running<lanes&&pending.length){
   const job=pending.shift();if(job.signal.aborted)continue;
   running++;job.load().finally(()=>{
    running--;complete++;
    const total=complete+running+pending.length;
    progress('布置家具 · '+complete+' / '+total,14+Math.round(57*complete/total));
    schedule();
   });
  }
  if(!running&&!pending.length&&complete){
   complete=0;changed();
   if(!pending.length)for(const done of waiters.splice(0))done();
  }
 }
 // Clone each item's transform and skeleton off-scene. A single sync commits the batch.
 let targets=new Map();
 function makeInstance(model,hash,id){
  const root=model.modelInstance(model.template);root.userData.id=id;
  const {width,height,depth}=model.dimensions;
  const localBounds=new T.Box3(new T.Vector3(-width/2,0,-depth/2),new T.Vector3(width/2,height,depth/2));
  const materials=model.fixture?fixtureMaterials(root,lightLevel(id)):null;
  return {root,hash,localBounds,bounds:new T.Box3(),materials,dispose(copy){
   model.disposeInstance(copy);
   if(materials)for(const mat of materials)mat.dispose();
  }};
 }
 function releaseCopies(entry){
  for(const copy of entry.copies.values())copy.dispose(copy.root);
  entry.copies.clear();
 }
 async function stageCopies(entry,hash,model){
  let start=performance.now();
  for(const item of targets.get(hash)||[]){
   if(templates.get(hash)!==entry)break;
   entry.copies.set(item.id,makeInstance(model,hash,item.id));
   const pitch=radians(item.pitch??0),roll=radians(item.roll??0);
   if(!model.points&&(pitch||roll))lowestVertex(model,pitch,roll);
   if(performance.now()-start>5){await slice();start=performance.now()}
  }
 }
 function fetchTemplate(asset,span){
  const hash=asset.model.hash,entry={controller:new AbortController(),loaded:null,copies:new Map()};templates.set(hash,entry);
  const load=async()=>{try{
   const {signal}=entry.controller;
   const [{loadModel,disposeModel,modelInstance,disposeInstance},stock]=await Promise.all([
    import('./glb-model.mjs'),readStarter(hash,span,signal)
   ]);
   if(!awake())await checkpoint();
   signal.throwIfAborted();
   const buffer=asset.model.builtin?null:stock?.model??await loadDisplayBuffer(hash,signal);
   if(!stock)await slice();signal.throwIfAborted();
   let stockHD=false;
   if(!stock&&original&&hasPack&&globalThis.OffscreenCanvas){
    const {starterIndex}=await import('./starter-index.mjs').catch(()=>({starterIndex:{}}));
    stockHD=Object.hasOwn(starterIndex,hash);
   }
   const model=asset.model.builtin?starterMesh(asset.model):await loadModel(buffer,{span,hash,stockHD,planes:stock?.maps,box:stock?.bounds});
   if(templates.get(hash)!==entry){disposeModel(model.template);return}
   if(stockHD)compactSurface(model.template);
   if(asset.model.triangles===undefined)measureLoaded(hash,model.template);
   lightTemplate(model.template);
   const fixture=fixtureKind(asset.name);bindFixture(model,fixture);
   const libraryModel={...model,staticArrays:!!stock,fixture,disposeModel,modelInstance,disposeInstance};
   await stageCopies(entry,hash,libraryModel);
   // In HD, free each upload before admitting more decoded data.
   // Smaller textures may queue behind the GPU.
   const queued=preload?.(model.template);
   if(original||conserve)await queued;
   if(templates.get(hash)!==entry){disposeModel(model.template);return}
   entry.loaded=libraryModel;
  }catch(error){if(templates.get(hash)===entry){entry.failed=true;report(asset.name+'：'+error.message+'。当前显示预览图。')}}};
  pending.push({signal:entry.controller.signal,load,raw:hold&&largeSource(hash)});schedule();
  return entry;
 }
 function remove(id,instance){
  instance.root.removeFromParent();instance.dispose(instance.root);instances.delete(id);
 }
 return {
  releaseQueue(){
   // Decode uncached, potentially very large sources before filling VRAM
   // with the fitted furniture. Sorting jobs never changes scene order.
   pending.sort((a,b)=>Number(b.raw)-Number(a.raw));
   hold=false;schedule();
  },
  ready:()=>pending.length||running||complete?new Promise(done=>waiters.push(done)):Promise.resolve(),
  preview:asset=>!asset.model||templates.get(asset.model.hash)?.failed,
  glow(id,value){lightLevel(id).value=value},
  setReflection(value){
   if(Math.abs(reflection-value)<.005)return;
   reflection=value;for(const entry of templates.values())if(entry.loaded)lightTemplate(entry.loaded.template);
   for(const item of instances.values())if(item.materials){
    for(const mat of item.materials)if(!mat.envMap)mat.envMapIntensity=value;
   }
  },
  surfaces(){return instances.values()},
  instance(id){return instances.get(id)},
  bounds(id){return instances.get(id)?.bounds},
  screen(id){
   const instance=instances.get(id);if(!instance)return null;
   const model=templates.get(instance.hash).loaded;
   model.panel??=measureScreen(model.template,model.dimensions);
   instance.root.updateWorldMatrix(true,false);
   return screenPose(model.panel,instance.root.matrixWorld);
  },
  sync(items,assets){
   const used=new Set(),active=new Set(),spans=new Map();targets=new Map();
   for(const item of items){
    const m=assets.get(item.assetId)?.model;if(!m)continue;
    const span=item.size*Math.max(1,m.height/m.width,m.depth/m.width);
    if(!targets.has(m.hash))targets.set(m.hash,[]);
    targets.get(m.hash).push(item);
    spans.set(m.hash,Math.max(span,spans.get(m.hash)||0));
   }
   for(const item of items){
    const asset=assets.get(item.assetId);if(!asset?.model)continue;
    const hash=asset.model.hash;used.add(hash);
    const entry=templates.get(hash)||fetchTemplate(asset,spans.get(hash));if(!entry.loaded)continue;
    const model=entry.loaded;let instance=instances.get(item.id);
    if(instance&&instance.hash!==hash){remove(item.id,instance);instance=null}
    if(!instance){
     instance=entry.copies.get(item.id)||makeInstance(model,hash,item.id);
     entry.copies.delete(item.id);instances.set(item.id,instance);lightInstance?.(instance.root);group.add(instance.root);
    }
    active.add(item.id);
    const pitch=radians(item.pitch??0),roll=radians(item.roll??0),scale=item.size/model.dimensions.width;
    if(instance.pitch!==pitch||instance.roll!==roll){
     instance.lowest=lowestVertex(model,pitch,roll);instance.pitch=pitch;instance.roll=roll;
    }
    const root=instance.root;
    root.rotation.set(pitch,-radians(item.rotation??0),roll,'YXZ');
    root.scale.setScalar(scale);
    const center=new T.Vector3(0,model.dimensions.height*scale/2,0).applyQuaternion(root.quaternion);
    root.position.set(item.x-center.x,(item.y??0)+.004-instance.lowest*scale,item.z-center.z);
    root.updateMatrix();instance.bounds.copy(instance.localBounds).applyMatrix4(root.matrix);
   }
   for(const [id,instance] of instances)if(!active.has(id))remove(id,instance);
   for(const [hash,entry] of templates){
    if(entry.loaded||!used.has(hash))releaseCopies(entry);
    if(used.has(hash))continue;
    templates.delete(hash);entry.controller.abort();if(entry.loaded)entry.loaded.disposeModel(entry.loaded.template);
   }
   for(const id of glow.keys())if(!active.has(id)&&!items.some(i=>i.id===id))glow.delete(id);
   return active;
  }
 };
}

export function furnitureScene(scene,camera,stage,controls,render,preload,lightInstance,hold=false){
 const group=new T.Group();scene.add(group);
 const geometry=new T.PlaneGeometry(1,1);
 const outline=new T.LineLoop(new T.BufferGeometry().setFromPoints([
  new T.Vector3(-.5,0,-.5),new T.Vector3(.5,0,-.5),new T.Vector3(.5,0,.5),new T.Vector3(-.5,0,.5)
 ]),new T.LineBasicMaterial({color:0x416d59}));scene.add(outline);outline.visible=false;
 const ray=new T.Raycaster(),floor=new T.Plane(new T.Vector3(0,1,0),0),hit=new T.Vector3();
 const meshes=new Map(),textures=new Map(),loader=new T.TextureLoader();
 let state={assets:[],items:[],selected:''};
 const models=modelLibrary(group,()=>{update();render()},controls.report,preload,lightInstance,hold);
 function update(next=state){
  state=next;const active=new Set(),used=new Set();outline.visible=false;
  const assets=new Map(state.assets.map(a=>[a.id,a]));
  const solid=models.sync(state.items,assets);
  for(const item of state.items){
   const asset=assets.get(item.assetId);if(!asset)continue;
   const {w,d}=footprint(asset,item.size,item.pitch,item.roll);
   if(item.id===state.selected){outline.visible=true;outline.position.set(item.x,(item.y??0)+.025,item.z);outline.scale.set(w,1,d);outline.rotation.y=-radians(item.rotation??0)}
   if(solid.has(item.id)||!models.preview(asset))continue;
   for(const view of Object.values(asset.views))used.add(view.hash);
   active.add(item.id);
   let mesh=meshes.get(item.id);
   if(!mesh){
    mesh=new T.Mesh(geometry,new T.MeshBasicMaterial({transparent:true,alphaTest:.025,side:T.DoubleSide,toneMapped:false}));
    mesh.userData.id=item.id;meshes.set(item.id,mesh);group.add(mesh);
   }
   mesh.userData.asset=asset;mesh.userData.item=item;
  }
  for(const [id,mesh] of meshes)if(!active.has(id)){group.remove(mesh);mesh.material.dispose();meshes.delete(id)}
  for(const [hash,tex] of textures)if(!used.has(hash)){tex.dispose();textures.delete(hash)}
 }
 function orient(az){
  const faces=['front','right','back','left'];
  for(const mesh of meshes.values()){
   const {asset,item}=mesh.userData,angle=radians(item.rotation??0);
   let face=0,best=-Infinity;
   for(let n=0;n<faces.length;n++){
    if(!asset.views[faces[n]])continue;
    const score=Math.cos(az+angle-n*Math.PI/2);
    if(score>best){best=score;face=n}
   }
   const view=asset.views[faces[face]];
   if(!textures.has(view.hash)){
    const tex=loader.load(imageUrl(view),render);tex.colorSpace=T.SRGBColorSpace;textures.set(view.hash,tex);
   }
   const texture=textures.get(view.hash);
   if(mesh.material.map!==texture){mesh.material.map=texture;mesh.material.needsUpdate=true}
   const {w,d}=footprint(asset,item.size),h=w/asset.views.front.aspect;
   mesh.scale.set(face%2?d:w,h,1);mesh.rotation.y=face*Math.PI/2-angle;
   mesh.position.set(item.x,(item.y??0)+h/2+.015,item.z);
  }
 }
 function aim(e){
  const box=stage.getBoundingClientRect();
  ray.setFromCamera({x:(e.clientX-box.left)*2/box.width-1,y:1-(e.clientY-box.top)*2/box.height},camera);
 }
 function point(){return ray.ray.intersectPlane(floor,hit)?{x:hit.x,z:hit.z}:null}
 function pick(e,walls,doorsOnly=false,residentDistance){
  aim(e);
  const barrier=ray.intersectObjects(walls.children,true).find(hit=>controls.editing()&&hit.object.userData.windowId||hit.object.userData.doorTarget||!hit.object.material.transparent);
  const window=controls.editing()?barrier?.object.userData.windowId:null;
  const person=residentDistance?.(ray.ray)??Infinity;
  if(!Number.isFinite(person)&&doorsOnly&&!window&&!barrier?.object.parent.userData.doorId)return {};
  // Three's raycaster includes invisible descendants of a hidden group.
  const target=ray.intersectObjects(group.children,true).find(({object})=>{
   for(let n=object;n&&n!==group;n=n.parent)if(!n.visible)return false;
   return true;
  });
  if(person<Math.min(barrier?.distance??Infinity,target?.distance??Infinity))return {resident:true};
  if(barrier&&(!target||barrier.distance<target.distance))return {window,door:barrier.object.parent.userData.doorId};
  if(!target)return {};
  let placed=target.object;while(placed.parent&&placed.parent!==group)placed=placed.parent;
  return {item:placed.userData.id,point:camera.isPerspectiveCamera?{x:target.point.x,z:target.point.z}:point()};
 }
 let pointer=null;
 const downward=new T.Raycaster(),down=new T.Vector3(0,-1,0);
 return {
  useCamera(value){camera=value},update(next){update(next);render()},orient,pick,glow:models.glow,setReflection:models.setReflection,
  releaseQueue:models.releaseQueue,ready:models.ready,instance:models.instance,
  tvScreen(id){
   const solid=models.screen(id);if(solid)return solid;
   const sprite=meshes.get(id);if(!sprite||sprite.userData.asset.model)return null;
   sprite.updateWorldMatrix(true,false);
   return screenPose({center:new T.Vector3(0,0,.005),right:new T.Vector3(.485,0,0),up:new T.Vector3(0,.475,0)},sprite.matrixWorld);
  },
  blocksScreen(id,ray){
   for(const {root,bounds} of models.surfaces()){
    if(root.visible&&root.userData.id!==id&&ray.ray.intersectsBox(bounds)&&ray.intersectObject(root,true).length)return true;
   }
   for(const [other,mesh] of meshes)if(other!==id&&ray.intersectObject(mesh).length)return true;
   return false;
  },
  anchorSelection(){
   if(!state.selected||!controls.menuVisible())return;
   const box=models.bounds(state.selected)??(meshes.has(state.selected)?new T.Box3().setFromObject(meshes.get(state.selected)):null);
   if(!box)return;
   const screen=stage.getBoundingClientRect(),v=new T.Vector3(),projected=new T.Box2();
   if(camera.isPerspectiveCamera){
    box.getCenter(v).project(camera);
    if(Math.abs(v.z)>1||!Number.isFinite(v.x+v.y)){controls.dismiss();return}
    if(Math.abs(v.x)>1.85||Math.abs(v.y)>2){controls.dismiss();return}
    controls.anchor(screen.left+T.MathUtils.clamp((1+v.x)*screen.width/2,8,screen.width-8),
     screen.top+T.MathUtils.clamp((1-v.y)*screen.height/2,Math.min(280,screen.height*.60),screen.height-88));return;
   }
   for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])for(const z of [box.min.z,box.max.z]){
    v.set(x,y,z).project(camera);projected.expandByPoint(v);
   }
   controls.anchor(screen.left+(1+(projected.min.x+projected.max.x)/2)*screen.width/2,screen.top+(1-projected.max.y)*screen.height/2);
  },
  surfaceAt(x,z,exclude,only){
   downward.set(new T.Vector3(x,100,z),down);
   let best=null;
   for(const {root,bounds} of models.surfaces()){
    if(!root.visible||(only&&root.userData.id!==only)||root.userData.id===exclude||x<bounds.min.x||x>bounds.max.x||z<bounds.min.z||z>bounds.max.z)continue;
    root.updateWorldMatrix(true,true);
    const hit=downward.intersectObject(root,true)[0];
    if(hit&&(!best||hit.point.y>best.y))best={id:root.userData.id,y:hit.point.y};
   }
   if(!best)return null;
   const item=state.items.find(i=>i.id===best.id),asset=state.assets.find(a=>a.id===item?.assetId);
   return {id:best.id,y:Math.max(0,best.y-.004),name:asset?.name||'家具'};
  },
  down(e,hit){
   if(pointer!==null)return true;
   if(!hit.item||!controls.start(hit.item,hit.point,e))return false;
   pointer=e.pointerId;stage.setPointerCapture(pointer);return true;
  },
  move(e){if(e.pointerId!==pointer)return false;aim(e);controls.move(point(),e);return true},
  end(e){if(e.pointerId===pointer){pointer=null;controls.end(e.type!=='pointerup',e)}}
 };
}
