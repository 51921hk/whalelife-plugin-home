/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import * as T from './vendor/three.mjs';
import {GLTFLoader} from './vendor/GLTFLoader.mjs';
import {DRACOLoader} from './vendor/DRACOLoader.mjs';
import {clone} from './vendor/SkeletonUtils.mjs';
import {limitTextures,original,recovery,serialOriginal,conserve} from './model-cache.mjs';
import {imageSize,stockChannels} from './display-glb.mjs';
import {slice} from './home-runtime.mjs';
import {inspectGlb,maxModelBytes} from './glb-format.mjs';

const draco=new DRACOLoader().setDecoderPath(new URL('./vendor/',import.meta.url).href).setDecoderConfig({type:'js'}).setWorkerLimit(2);
let worker,sequence=0;const jobs=new Map();
const meshopt={supported:true,decodeGltfBufferAsync(count,stride,source,mode,filter){
 if(!Number.isSafeInteger(count*stride)||count*stride>256*1024*1024)throw Error('模型解码后过大。');
 if(!worker){
  worker=new Worker(new URL('./meshopt-worker.mjs',import.meta.url),{type:'module'});
  worker.onmessage=({data})=>{const job=jobs.get(data.id);if(!job)return;jobs.delete(data.id);if(data.error)job.reject(Error(data.error));else job.resolve(data.out)};
  worker.onerror=()=>{for(const job of jobs.values())job.reject(Error('Meshopt 解码失败。'));jobs.clear();worker.terminate();worker=null};
 }
 const id=++sequence;
 return new Promise((resolve,reject)=>{jobs.set(id,{resolve,reject});worker.postMessage({id,count,stride,source:source.slice(),mode,filter})});
}};

export function disposeModel(root){
 const geometries=new Set(),materials=new Set(),textures=new Set(),bitmaps=new Set(),skeletons=new Set();
 root.traverse(node=>{
  if(node.geometry)geometries.add(node.geometry);if(node.skeleton)skeletons.add(node.skeleton);
  if(node.material)for(const m of [].concat(node.material))materials.add(m);
 });
 for(const m of materials){for(const t of Object.values(m))if(t?.isTexture)textures.add(t);m.dispose()}
 for(const t of textures){if(t.image?.close)bitmaps.add(t.image);t.dispose()}
 for(const image of bitmaps)image.close();
 for(const g of geometries)g.dispose();for(const s of skeletons)s.dispose();
}
// Resize at image decode, before the GLTF material receives the image. The
// loader's sampler, UV, color space and source-cache handling stay intact.
// Source GLBs are immutable. Cache only oversized, already-fitted texture
// islands. A hit avoids decoding a 4K/8K source just to render a small prop.
// Never mix an imported asset, a different display derivative or the HD mode.
const lanes=[];
let ticket=0;
function fittedBitmap(bytes,type,opts,key){
 const data=new Blob([bytes],{type});
 const decode=()=>createImageBitmap(data,opts);
 if(!globalThis.Worker||!globalThis.OffscreenCanvas)return decode();
 // Keep the original browser resize/filter for full-room furniture. Move
 // the large JPEG decode away from input and renderer work.
 if(original&&opts.resizeWidth&&!conserve)return workerImage({bytes:data,type,opts,exact:true},decode);
 if(!key)return decode();
 return workerImage({bytes:data,type,opts,key:key.href},decode);
}
function workerImage(message,decode){
 const capacity=Math.min(4,Math.max(1,Math.floor((navigator.hardwareConcurrency||4)/3)));
 let lane=lanes.find(x=>!x.jobs.size);
 if(!lane&&lanes.length<capacity)try{
  const worker=new Worker(new URL('./texture-worker.mjs',import.meta.url),{type:'module'});
  const channel={worker,jobs:new Map(),timeout:null,release};
  function release(){
   worker.terminate();
   const i=lanes.indexOf(channel);if(i>=0)lanes.splice(i,1);
   for(const done of channel.jobs.values())done();
   channel.jobs.clear();clearTimeout(channel.timeout);
  }
  worker.onmessage=e=>{
   const {id,image}=e.data;if(!channel.jobs.has(id)){image?.close?.();return}
   channel.jobs.get(id)(image);channel.jobs.delete(id);
   if(!channel.jobs.size)channel.timeout=setTimeout(release,original?480:4500);
  };
  worker.onmessageerror=worker.onerror=e=>{e.preventDefault();release()};
  lanes.push(channel);lane=channel;
 }catch{return decode()}
 lane??=lanes.reduce((a,b)=>a.jobs.size<=b.jobs.size?a:b);
 const id=++ticket;
 clearTimeout(lane.timeout);
 return new Promise((ok,no)=>{
  // A stalled worker or cache must not keep the loading curtain up.
  const timeout=setTimeout(()=>{
   lane.jobs.delete(id);decode().then(ok,no);
   if(!lane.jobs.size)lane.release();
  },12000);
  lane.jobs.set(id,image=>{clearTimeout(timeout);image?ok(image):decode().then(ok,no)});
  try{lane.worker.postMessage({id,...message})}
  catch{clearTimeout(timeout);lane.jobs.delete(id);decode().then(ok,no);if(!lane.jobs.size)lane.release()}
 });
}
// One budget per page, shared by the furniture, both residents and their
// wardrobe. Count source pixels too: a reduced PNG may still need a full
// decode. One oversized image may run on its own, never starve at the gate.
export function imageQueue(slots,pixels){
 const queue=[];
 let count=0,used=0;
 function pump(){
  while(queue.length&&count<slots){
   const {cost,run,ok,no}=queue[0];
   if(count&&cost+used>pixels)return;
   queue.shift();count++;used+=cost;
   Promise.resolve().then(run).then(ok,no).finally(()=>{count--;used-=cost;pump()});
  }
 }
 return (cost,run)=>new Promise((ok,no)=>{queue.push({cost,run,ok,no});pump()});
}
const small=recovery||serialOriginal||(globalThis.navigator?.deviceMemory||8)<=4;
// With no fitted copy a room can contain dozens of 8K JPEG furniture
// sources. On larger desktops allow at most two of these reductions or
// three smaller images. One 8K colour map may overlap one 4K detail job.
const wide=original&&!small&&(globalThis.navigator?.hardwareConcurrency||4)>=8&&(globalThis.navigator?.deviceMemory||8)>=8;
const pixelBudget=(wide?128:small||original?16:32)*1024*1024;
const activeDecode=imageQueue(small?(original?1:2):3,pixelBudget);
const carefulDecode=imageQueue(1,16*1024*1024);
const decodeImage=(cost,read)=>(conserve?carefulDecode:activeDecode)(cost,read);

function fittedImages(parser,span,hash,resident,manager,length,planes,embedded,surfaces){
 const {json}=parser,load=parser.loadImageSource;
 const detail=new Set(),color=new Set();
 for(const m of json.materials||[]){
  const p=m.pbrMetallicRoughness||{};
  for(const [map,set] of [[m.normalTexture,detail],[p.metallicRoughnessTexture,detail],[m.occlusionTexture,detail],[p.baseColorTexture,color],[m.emissiveTexture,color]]){
   const index=json.textures?.[map?.index]?.source;if(index!==undefined)set.add(index);
  }
 }
 // The colour map can decode in parallel with the independent linear maps.
 parser.loadImageSource=function(index,loader){
  if(surfaces&&index!==0)return surfaces.then(packed=>image.call(this,index,loader,packed));
  return image.call(this,index,loader,planes);
 };
 function image(index,loader,planes){
  const body=embedded||this.extensions.KHR_binary_glTF?.body;
  const img=json.images[index],v=json.bufferViews?.[img.bufferView];
  // Raw RGBA planes also work in browsers using TextureLoader instead of ImageBitmapLoader.
  if((!planes&&(!body||!loader.isImageBitmapLoader))||v?.buffer!==0||json.buffers[0].uri||v.extensions?.EXT_meshopt_compression)
   return load.call(this,index,loader);
  if(this.sourceCache[index])return this.sourceCache[index].then(tex=>tex.clone());
  if(planes?.[index]){
   const {data,width,height}=planes[index];
   const tex=new T.DataTexture(data,width,height);
   if(planes[index].metal){
    tex.format=T.RedFormat;tex.unpackAlignment=1;tex.userData.homeMetalRed=true;
   }
   tex.generateMipmaps=true;tex.userData.mimeType=img.mimeType;tex.needsUpdate=true;
   return this.sourceCache[index]=Promise.resolve(tex);
  }
  const start=v.byteOffset??0;
  if(!Number.isSafeInteger(start)||start<0||!Number.isSafeInteger(v.byteLength)||v.byteLength<1||start+v.byteLength>body.byteLength)
   return load.call(this,index,loader);
  const bytes=embedded?embedded.subarray(start,start+v.byteLength):new Uint8Array(body,start,v.byteLength),size=imageSize(bytes,img.mimeType);
  const base=recovery?(span&&span<1.6?512:1024):
   original&&resident?Infinity:!span||original?2048:span<=.65?512:span<1.6?1024:2048;
  const max=span&&!original&&detail.has(index)&&!color.has(index)?Math.max(512,base/2):base;
  const opts={colorSpaceConversion:'none',premultiplyAlpha:'none'};
  let key=null;
  if(size&&Math.max(...size)>max){
   const ratio=max/Math.max(...size);
   opts.resizeWidth=Math.max(1,Math.round(size[0]*ratio));opts.resizeHeight=Math.max(1,Math.round(size[1]*ratio));
   opts.resizeQuality='medium';
   if(hash&&!original&&Math.max(...size)>=2048)key=new URL('./furniture-model?id='+hash+
    '&fit='+[index,length,v.byteLength,max].join('-'),location.href);
  }
  // Read the BIN chunk already owned by the parser. No object URL, no
  // second fetch, no per-texture copy of the complete GLB. Keep Three's
  // source cache, sampler, UV, colour-space and material setup intact.
  // The worker asks ImageDecoder for a reduced JPEG directly. The
  // normal path and all PNGs are still charged at full resolution.
  const reducedJPEG=key&&img.mimeType==='image/jpeg'&&globalThis.ImageDecoder&&globalThis.Worker&&globalThis.OffscreenCanvas;
  const cost=reducedJPEG?Math.min(size[0]*size[1],8*1024*1024):size?size[0]*size[1]:8*1024*1024;
  const charge=wide&&resident&&cost===64*1024*1024?pixelBudget-16*1024*1024:
   wide&&cost>16*1024*1024&&(!opts.resizeWidth||img.mimeType!=='image/jpeg')?pixelBudget:cost;
  const job=decodeImage(charge,async()=>{
   let image;
   try{image=await fittedBitmap(bytes,img.mimeType,opts,key)}
   catch{
    // Let the decoder relinquish scratch buffers, then retry directly once.
    await new Promise(resolve=>setTimeout(resolve,64));
    image=await fittedBitmap(bytes,img.mimeType,opts,null);
   }
   const texture=new T.Texture(image);
   texture.needsUpdate=true;texture.userData.mimeType=img.mimeType;
   return texture;
  });
  return this.sourceCache[index]=job.catch(error=>{
   // GLTFLoader converts a rejected texture to null. Keep the existing
   // whole-model failure signal rather than showing a silently white mesh.
   manager.itemError('embedded-image-'+index);throw error;
  });
 };
 return {name:'HomeFittedImages'};
}
// Exact posed bounds, with a yield budget for the resident's skinned vertices.
async function residentBounds(scene){
 const box=new T.Box3(),point=new T.Vector3(),parts=[];
 scene.traverse(o=>{if(o.geometry)parts.push(o)});
 if(parts.some(o=>o.isInstancedMesh||!o.geometry.attributes.position))return box.setFromObject(scene,true);
 let start=performance.now();
 for(const mesh of parts){
  const attr=mesh.geometry.attributes.position;
  for(let i=0;i<attr.count;i++){
   if(mesh.isMesh)mesh.getVertexPosition(i,point);else point.fromBufferAttribute(attr,i);
   box.expandByPoint(point.applyMatrix4(mesh.matrixWorld));
   if((i&2047)===0&&performance.now()-start>=6){await slice();start=performance.now()}
  }
 }
 return box;
}
function packedAttributes(header,buffer){
 const base=28+new DataView(buffer).getUint32(12,true),out=[];
 for(const a of header.accessors){
  const view=header.bufferViews[a.bufferView];
  const size={SCALAR:1,VEC2:2,VEC3:3}[a.type];
  const Type=a.componentType===5126?Float32Array:a.componentType===5125?Uint32Array:null;
  const offset=a.byteOffset??0;
  if(!size||!Type||!view||view.buffer!==0||view.byteStride||view.extensions||
    a.sparse||a.normalized||offset+a.count*size*4>view.byteLength)return;
  const start=base+(view.byteOffset??0)+offset;
  if(start%4)return;
  out.push(new T.BufferAttribute(new Type(buffer,start,a.count*size),size));
 }
 return out;
}

// Do not hold two copies of the GLB binary chunk while decoding a room.
// The plain GLB bufferView contract is range-checked before slicing.
function embeddedBuffer(json,buffer){
 if(json.buffers?.length!==1||json.buffers[0].uri||!json.bufferViews?.length||
    json.extensionsUsed?.some(e=>!['KHR_materials_volume','KHR_materials_specular','FB_ngon_encoding'].includes(e)))return;
 const view=new DataView(buffer),start=28+view.getUint32(12,true);
 if(start>buffer.byteLength||view.getUint32(start-4,true)!==0x004e4942||
    view.getUint32(start-8,true)!==buffer.byteLength-start)return;
 const bytes=new Uint8Array(buffer,start);
 for(const v of json.bufferViews){
  const offset=v.byteOffset??0;
  if(v.buffer!==0||v.extensions||!Number.isSafeInteger(offset)||offset<0||
     !Number.isSafeInteger(v.byteLength)||v.byteLength<=0||offset+v.byteLength>bytes.length)return;
 }
 return bytes;
}
// A stock rig may also have a full-size linear pair. Only join maps with
// identical sampling and no additional texture consumers. The skin, colour
// image, UVs and material values still come from the original GLB.
export function rigPair(json){
 const m=json.materials?.[0],p=m?.pbrMetallicRoughness;
 if(!p||json.materials.length!==1||json.textures?.length!==3||json.images?.length!==3||
    m.occlusionTexture||m.emissiveTexture||p.extensions||m.alphaMode&&m.alphaMode!=='OPAQUE')return false;
 for(const [key,x] of Object.entries(m.extensions||{})){
  if(key!=='KHR_materials_specular'||Object.keys(x).some(k=>k!=='specularColorFactor'&&k!=='specularFactor'))return false;
 }
 return [p.baseColorTexture,p.metallicRoughnessTexture,m.normalTexture].every((map,i)=>{
  const t=json.textures[i],image=json.images[i];
  const samp=t?.sampler===undefined?{}:json.samplers?.[t.sampler];
  return map?.index===i&&!map.texCoord&&!map.extensions&&t?.source===i&&!t.extensions&&samp&&
    !samp.extensions&&(samp.magFilter??9729)===9729&&(samp.minFilter??9987)===9987&&
    (samp.wrapS??10497)===10497&&(samp.wrapT??10497)===10497&&
    !image?.uri&&Number.isInteger(image?.bufferView)&&['image/png','image/jpeg'].includes(image.mimeType);
 });
}
async function fullSurface(json,body,rig=false){
 const edge=rig?4096:2048;
 if(!globalThis.Worker||!globalThis.OffscreenCanvas||!globalThis.createImageBitmap||!(rig?rigPair(json):stockChannels(json)))return;
 const blobs=[];let largest=0;
 for(const image of json.images.slice(1)){
  const v=json.bufferViews[image.bufferView];
  if(!v)return;
  const start=v.byteOffset??0,bytes=body.subarray(start,start+v.byteLength);
  const size=imageSize(bytes,image.mimeType);
  if(!size||size[0]!==size[1]||size[0]<edge||size[0]>(rig?edge:8192))return;
  largest=Math.max(largest,size[0]*size[1]);
  blobs.push([new Blob([bytes],{type:image.mimeType}),size[0]>edge]);
 }
 const pair=await decodeImage(Math.max(largest,12*1024*1024),()=>workerImage({blobs,edge},async()=>null));
 if(!pair)return;
 const [red,normal]=pair;
 if(red.length!==edge*edge||normal.length!==red.length*4)return;
 return [null,{width:edge,height:edge,data:red,metal:true},{width:edge,height:edge,data:normal}];
}
export async function loadModel(buffer,{bundledResident=false,span=0,hash=null,planes=null,box=null,stockHD=false}={}){
 // A bundled 8K RGB texture alone occupies 192 MiB with PNG compression disabled.
 const header=inspectGlb(new Uint8Array(buffer),bundledResident?256*1024*1024:maxModelBytes);
 const manager=new T.LoadingManager();let missing=false;manager.onError=()=>{missing=true};
 manager.setURLModifier(url=>{if(!/^(blob:|data:)/i.test(url))throw Error('请将外部资源嵌入 GLB。');return url});
 const loader=new GLTFLoader(manager).setDRACOLoader(draco).setMeshoptDecoder(meshopt);
 const embedded=!planes&&(stockHD||bundledResident)&&embeddedBuffer(header,buffer);
 const channels=original&&(stockHD||bundledResident&&!conserve)&&embedded&&fullSurface(header,embedded,bundledResident).catch(()=>null);
 if(embedded)loader.register(parser=>{
  parser.loadBufferView=i=>{
   const v=header.bufferViews[i],start=v.byteOffset??0;
   return Promise.resolve(buffer.slice(embedded.byteOffset+start,embedded.byteOffset+start+v.byteLength));
  };
  return {name:'HomeEmbeddedViews'};
 });
 if(planes||typeof createImageBitmap==='function')loader.register(parser=>fittedImages(parser,span,hash,bundledResident,manager,buffer.byteLength,planes,embedded,channels));
 // The verified unskinned furniture archive stores aligned arrays. Let
 // Three build the nodes, materials and samplers, referencing the original
 // buffers directly instead of slicing the entire BIN for every attribute.
 const arrays=planes&&packedAttributes(header,buffer);
 if(arrays)loader.register(parser=>{
  parser.loadAccessor=i=>Promise.resolve(arrays[i]);
  return {name:'HomeStaticArrays'};
 });
 const gltf=await loader.parseAsync(arrays||embedded?header:buffer,'');
 const scene=gltf.scene,exclude=[];
 if(planes?.[1]?.metal||channels&&await channels)scene.traverse(o=>{
  if(o.isMesh)for(const mat of [].concat(o.material)){
   mat.normalMap.userData.homeSurface=true;
   mat.roughnessMap=mat.normalMap;
  }
 });
 if(!planes){await limitTextures(scene,bundledResident);await slice()}
 scene.traverse(node=>{if(node.isLight||node.isCamera)exclude.push(node);if(node.isMesh){node.castShadow=true;node.receiveShadow=true}});
 // Imported cameras and lights must not change the room, but their children can be furniture.
 for(const node of exclude){
  const parent=node.parent;if(!parent)continue;
  if(node.children.length){
   const pivot=new T.Group();pivot.position.copy(node.position);pivot.quaternion.copy(node.quaternion);pivot.scale.copy(node.scale);
   parent.add(pivot);for(const child of [...node.children])pivot.add(child);
  }
  node.removeFromParent();
 }
 // Mesh nodes can precede their skeleton in the GLB's scene.
 scene.updateMatrixWorld(true);
 const fixed=box??(bundledResident&&buffer.homePose);
 const bounds=fixed?new T.Box3(new T.Vector3().fromArray(fixed),new T.Vector3().fromArray(fixed,3)):
  bundledResident?await residentBounds(scene):new T.Box3().setFromObject(scene,true);
 const size=bounds.getSize(new T.Vector3());
 if(missing||bounds.isEmpty()||![size.x,size.y,size.z].every(Number.isFinite)||size.x<=0){
  disposeModel(scene);throw Error(missing?'模型内有贴图无法读取，请重新导出。':'模型缺少可摆放的几何尺寸。');
 }
 const root=new T.Group();root.add(scene);
 root.position.set(-(bounds.min.x+bounds.max.x)/2,-bounds.min.y,-(bounds.min.z+bounds.max.z)/2);
 const template=new T.Group();template.add(root);
 return {template,animations:gltf.animations,dimensions:{width:size.x,height:size.y,depth:size.z}};
}
export function modelInstance(template){return clone(template)}
export function disposeInstance(instance){instance.traverse(n=>{if(n.isSkinnedMesh)n.skeleton.dispose()})}

function thumbnails(template,dim){
 const scene=new T.Scene(),canvas=document.createElement('canvas');
 let renderer;
 try{renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true,preserveDrawingBuffer:true})}catch{}
 scene.add(template,new T.HemisphereLight(0xfffaf0,0xbac1c2,2.1));
 const light=new T.DirectionalLight(0xfff4e3,2.4);light.position.set(3,5,4);scene.add(light);
 const radius=Math.max(dim.width,dim.height,dim.depth);
 function capture(top){
  const camera=new T.OrthographicCamera(-1,1,1,-1,radius*.001,radius*12);
  const center=new T.Vector3(0,dim.height/2,0);
  const dir=top?new T.Vector3(0,1,0):new T.Vector3(1,.72,1.4).normalize();
  if(top)camera.up.set(0,0,-1);
  camera.position.copy(center).addScaledVector(dir,radius*4);camera.lookAt(center);camera.updateMatrixWorld();
  const box=new T.Box3();
  for(const x of [-dim.width/2,dim.width/2])for(const y of [0,dim.height])for(const z of [-dim.depth/2,dim.depth/2])box.expandByPoint(new T.Vector3(x,y,z).applyMatrix4(camera.matrixWorldInverse));
  const w=Math.max(radius*.001,box.max.x-box.min.x)*1.06,h=Math.max(radius*.001,box.max.y-box.min.y)*1.06;
  const px=Math.max(1,Math.round(320*w/Math.max(w,h))),py=Math.max(1,Math.round(320*h/Math.max(w,h)));
  let image;
  if(renderer){
   Object.assign(camera,{left:-w/2,right:w/2,bottom:-h/2,top:h/2});camera.updateProjectionMatrix();
   renderer.setSize(px,py,false);renderer.render(scene,camera);image=canvas;
  }else{
   image=document.createElement('canvas');image.width=px;image.height=py;
   const c=image.getContext('2d');c.fillStyle='#e5ebdf';c.fillRect(0,0,px,py);c.fillStyle='#435d4e';c.textAlign='center';
   c.font=Math.min(42,py*.55,px*.38)+'px sans-serif';c.fillText('GLB',px/2,py*.63);
  }
  return {aspect:px/py,webp:image.toDataURL('image/webp',.9).split(',')[1]};
 }
 try{return {front:capture(false),top:capture(true)}}finally{template.removeFromParent();if(renderer){renderer.dispose();renderer.forceContextLoss()}}
}
export async function prepareModel(file){
 if(file.size>maxModelBytes)throw Error('GLB 文件超过 64 MiB。');
 const {template,dimensions}=await loadModel(await file.arrayBuffer());
 try{return {dimensions,views:thumbnails(template,dimensions)}}finally{disposeModel(template)}
}
