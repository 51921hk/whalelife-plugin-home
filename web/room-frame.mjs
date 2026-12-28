/*! SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import * as T from './vendor/three.mjs';
import {recovery} from './model-cache.mjs';

// Reuse both colour and depth while the camera rests. The dynamic pass
// still depth-tests against the room. Keep layer 0 intact for picking.
export function roomFrame(renderer,scene,baseCamera,actor){
 const plate=new T.Scene(),screen=new T.Camera();
 const copy=new T.ShaderMaterial({
  uniforms:{image:{value:null},depth:{value:null}},depthFunc:T.AlwaysDepth,toneMapped:false,
  vertexShader:'varying vec2 coord;void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}',
  fragmentShader:'varying vec2 coord;uniform sampler2D image;uniform sampler2D depth;void main(){gl_FragColor=texture2D(image,coord);gl_FragDepth=texture2D(depth,coord).x;}'
 });
 const plane=new T.Mesh(new T.PlaneGeometry(2,2),copy);plane.frustumCulled=false;plate.add(plane);
 let target,checked=false,valid=false,key='',changed=0,failed=false;
 function invalidate(){valid=false;changed=performance.now()}
 renderer.domElement.addEventListener('webglcontextrestored',()=>{checked=false;invalidate()});
 function layers(o,moving=false,eye=false){
  moving=moving||eye&&(o.userData.movingSky||o.userData.windLeaves)||o===actor||o.userData.playerBody||o.userData.housemate||o.userData.tvPicture||o.userData.movingDoor||o.userData.typingOffset||o.morphTargetInfluences?.length||o.material?.transparent;
  o.layers.mask=o.isLight?7:moving?5:3;
  for(const child of o.children)layers(child,moving,eye);
 }
 function draw(view,animate,first=false,eye){
  const camera=eye||baseCamera;
  const {width:w,height:h}=renderer.domElement;
  if(view!==key||renderer.shadowMap.needsUpdate){invalidate();key=view}
  if(w*h>8000000||!animate||(!first&&performance.now()-changed<110)||!renderer.capabilities.isWebGL2||failed){
   renderer.render(scene,camera);return;
  }
  if(!target||target.width!==w||target.height!==h){
   target?.dispose();checked=false;
   target=new T.WebGLRenderTarget(w,h,{minFilter:T.NearestFilter,magFilter:T.NearestFilter,
    samples:!recovery&&w*h<=4500000?Math.min(4,renderer.capabilities.maxSamples):0});
   // r160's display-target path keeps the exact same tone mapping and
   // transfer function as the canvas. Copy the encoded RGBA8 bytes as-is.
   target.isXRRenderTarget=true;
   target.texture.colorSpace=renderer.outputColorSpace;target.texture.internalFormat='RGBA8';
   target.depthTexture=new T.DepthTexture(w,h,T.UnsignedIntType);
   copy.uniforms.image.value=target.texture;copy.uniforms.depth.value=target.depthTexture;
   valid=false;
  }
  try{
   if(!valid){
    layers(scene,false,camera.isPerspectiveCamera);camera.layers.set(1);renderer.setRenderTarget(target);
    // Changing light levels invalidates the colour, not the framebuffer.
    // Rechecking completeness on every update forced a synchronous GPU wait.
    if(!checked){
     const gl=renderer.getContext();
     if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Framebuffer unavailable');
     checked=true;
    }
    renderer.render(scene,camera);renderer.setRenderTarget(null);valid=true;
   }
   // A newly loaded outfit may have joined the moving subtree.
   layers(actor,true);for(const child of scene.children)if(child.userData.housemate&&child.visible)layers(child,true);
   renderer.render(plate,screen);renderer.autoClear=false;camera.layers.set(2);
   renderer.render(scene,camera);
  }catch(e){failed=true;console.warn('家 · 恢复直接绘制',e)}
  finally{camera.layers.set(0);renderer.autoClear=true;renderer.setRenderTarget(null)}
  if(failed){target.dispose();renderer.render(scene,camera)}
 }
 function prepare(){
  if(!renderer.capabilities.isWebGL2)return;
  if(renderer.compileAsync)return renderer.compileAsync(plate,screen);
  renderer.compile(plate,screen);
 }
 return {prepare,draw,invalidate,refreshLayers(){valid=false}};
}

// Static wall boxes already have metre-scaled UVs. Batch their faces by
// finish for camera drags and shadow passes. Leave interactive parts intact.
export function batchWalls(group){
 const buckets=new Map();
 for(const box of [...group.children]){
  if(!box.isMesh||box.userData.windowId||box.material.transparent)continue;
  const {geometry:g,position,scale}=box,{position:p,normal:n,uv}=g.attributes;
  for(const {start,count,materialIndex} of g.groups){
   const mat=Array.isArray(box.material)?box.material[materialIndex]:box.material;
   if(!buckets.has(mat))buckets.set(mat,{pos:[],norm:[],uv:[]});
   const bucket=buckets.get(mat);
   for(let k=start;k<start+count;k++){
    const i=g.index.getX(k);
    bucket.pos.push(position.x+p.getX(i)*scale.x,position.y+p.getY(i)*scale.y,position.z+p.getZ(i)*scale.z);
    bucket.norm.push(n.getX(i),n.getY(i),n.getZ(i));bucket.uv.push(uv.getX(i),uv.getY(i));
   }
  }
  group.remove(box);
  if(box.userData.finishedWall)g.dispose();
 }
 for(const [mat,data] of buckets){
  const geometry=new T.BufferGeometry();
  for(const [key,values,itemSize] of [['position',data.pos,3],['normal',data.norm,3],['uv',data.uv,2]])
   geometry.setAttribute(key,new T.Float32BufferAttribute(values,itemSize));
  const mesh=new T.Mesh(geometry,mat);mesh.userData.finishedWall=true;
  mesh.castShadow=mesh.receiveShadow=true;group.add(mesh);
 }
}
