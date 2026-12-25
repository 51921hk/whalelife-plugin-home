/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import * as T from './vendor/three.mjs';

// The screen glass typically has the broadest flat face. Sample both sides of
// the imported, normalized mesh so a recessed display stays inside its bezel.
export function measureScreen(template,{width,height,depth}){
 const wide=width>=depth,span=wide?width:depth,thick=wide?depth:width;
 const axis=new T.Vector3(wide?0:1,0,wide?1:0),horizontal=new T.Vector3(wide?1:0,0,wide?0:1);
 const ray=new T.Raycaster(),origin=new T.Vector3(),tolerance=Math.max(span*.003,thick*.015);
 template.updateMatrixWorld(true);
 function sample(sign,x,y){
  origin.copy(horizontal).multiplyScalar(x).addScaledVector(axis,sign*(thick/2+span*.05));origin.y=y;
  ray.set(origin,axis.clone().multiplyScalar(-sign));const hit=ray.intersectObject(template,true)[0];
  return hit?axis.dot(hit.point):null;
 }
 function face(sign){
  const depths=[];
  for(const x of [-.32,0,.32])for(const y of [.32,.56,.78]){
   const value=sample(sign,x*span,y*height);if(value!==null)depths.push(value);
  }
  depths.sort((a,b)=>a-b);const plane=depths[Math.floor(depths.length/2)]??sign*thick/2;
  const score=depths.reduce((sum,v)=>sum+1/(1+Math.abs(v-plane)/tolerance),0);
  return {sign,plane,score};
 }
 const a=face(-1),b=face(1),{sign,plane}=template.userData.displayFront?b:a.score>=b.score?a:b;
 const middle=height*.55;
 function edge(dx,dy,limit){
  // Walk out from the glass, then refine the transition into the frame or stand.
  let inside=0;
  const flat=t=>{const v=sample(sign,dx*t,middle+dy*t);return v!==null&&Math.abs(v-plane)<tolerance};
  for(let i=1;i<=10;i++){
   const at=limit*i/10;if(flat(at)){inside=at;continue}
   let outside=at;for(let j=0;j<5;j++){const mid=(inside+outside)/2;if(flat(mid))inside=mid;else outside=mid}break;
  }
  return inside;
 }
 let left=edge(-1,0,span/2),right=edge(1,0,span/2),down=edge(0,-1,middle),up=edge(0,1,height-middle);
 if(left+right<span*.45||down+up<height*.28){left=right=span*.49;down=height*.45;up=height*.4}
 const normal=axis.multiplyScalar(sign),rightward=new T.Vector3(0,1,0).cross(normal);
 const center=horizontal.clone().multiplyScalar((right-left)/2).addScaledVector(normal,sign*plane+span*.002);
 center.y=middle+(up-down)/2;
 return {center,right:rightward.multiplyScalar((right+left)*.487),up:new T.Vector3(0,(down+up)*.48,0)};
}
export function screenPose(panel,matrix){
 const center=panel.center.clone().applyMatrix4(matrix);
 const right=panel.center.clone().add(panel.right).applyMatrix4(matrix).sub(center);
 const up=panel.center.clone().add(panel.up).applyMatrix4(matrix).sub(center);
 return {center,right,up,normal:new T.Vector3().crossVectors(right,up).normalize()};
}
// The orthographic camera projects a rectangle to a parallelogram. Use the
// same projection and viewport as WebGL so a live iframe can occupy that face.
export function projectScreen(pose,camera,stage,obscured){
 if(!pose)return null;
 const {center,right,up,normal}=pose;
 const facing=camera.isPerspectiveCamera?center.clone().sub(camera.position).normalize():camera.getWorldDirection(new T.Vector3());
 if(facing.dot(normal)>-.035)return null;
 const corner=(x,y)=>center.clone().addScaledVector(right,x).addScaledVector(up,y);
 const points=[corner(-1,1),corner(1,1),corner(-1,-1),corner(1,-1)];
 const ns=points.map(p=>p.clone().project(camera));
 if(ns.every(p=>p.x<-1)||ns.every(p=>p.x>1)||ns.every(p=>p.y<-1)||ns.every(p=>p.y>1)||ns.some(p=>Math.abs(p.z)>1))return null;
 if([center,...points].some(obscured))return null;
 const [a,b,c]=ns.map(p=>({x:(p.x+1)*stage.clientWidth/2,y:(1-p.y)*stage.clientHeight/2}));
 const w=1024,h=Math.max(1,Math.round(w*up.length()/right.length()));
 if(camera.isPerspectiveCamera){
  // Project in homogeneous coordinates for a travelling eye. Dividing by W
  // at each pixel keeps the far edge of an oblique iframe on its bezel.
  const [o,u,v]=points.map(p=>{
   const k=new T.Vector4(p.x,p.y,p.z,1).applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix);
   return k.set((k.x+k.w)*stage.clientWidth/2,(k.w-k.y)*stage.clientHeight/2,0,k.w);
  });
  const m=new T.Matrix4();
  u.sub(o).multiplyScalar(1/w).toArray(m.elements,0);
  v.sub(o).multiplyScalar(1/h).toArray(m.elements,4);
  o.toArray(m.elements,12);
  return {w,h,transform:'matrix3d('+m.elements.join(',')+')'};
 }
 return {w,h,transform:'matrix('+[(b.x-a.x)/w,(b.y-a.y)/w,(c.x-a.x)/h,(c.y-a.y)/h,a.x,a.y].join(',')+')'};
}

// The picture is part of the room's depth test. A table, a door or the
// corner of a wall can cover a few pixels without blanking the whole TV.
// Keep the decoder in the original player. Three r160's VideoTexture owns
// an uncancellable callback, so use its texture contract with our own handle.
export function televisionSurface(scene,requestDraw){
 const plane=new T.Mesh(new T.PlaneGeometry(2,2),new T.MeshBasicMaterial({toneMapped:false,transparent:false,fog:false}));
 plane.name='tv-picture';plane.userData.tvPicture=true;plane.layers.mask=5;
 plane.visible=false;plane.matrixAutoUpdate=false;plane.raycast=()=>{};
 scene.add(plane);
 let element=null,callback,texture=null,part=-1;
 function detach(){
  if(element&&callback!=null)element.cancelVideoFrameCallback?.(callback);
  callback=undefined;texture?.dispose();texture=null;plane.material.map=null;
  plane.visible=false;element=null;part=-1;
 }
 function next(){
  if(!element)return;
  callback=element.requestVideoFrameCallback(next);
  if(element.readyState>=2){texture.needsUpdate=true;if(plane.visible)requestDraw()}
 }
 function update(pose,v,camera){
  if(!pose||!v||v.error||!v.videoWidth||v.readyState<2){
   if(element)detach();
   return false;
  }
  if(v!==element){
   detach();element=v;
   texture=new T.Texture(v);
   texture.isVideoTexture=true;
   texture.generateMipmaps=false;texture.minFilter=texture.magFilter=T.LinearFilter;
   texture.colorSpace=T.SRGBColorSpace;
   texture.update=()=>{
    if(element===v&&!v.requestVideoFrameCallback&&v.currentTime!==part&&v.readyState>=2){
     part=v.currentTime;texture.needsUpdate=true;
    }
   };
   texture.needsUpdate=true;plane.material.map=texture;plane.material.needsUpdate=true;
   if(v.requestVideoFrameCallback)callback=v.requestVideoFrameCallback(next);
  }
  const {center,right,up,normal}=pose;
  plane.matrix.makeBasis(right,up,normal).setPosition(center);
  plane.matrixWorldNeedsUpdate=true;
  plane.visible=(camera.isPerspectiveCamera?direction.subVectors(center,camera.position).normalize():camera.getWorldDirection(direction)).dot(normal)<-.015;
  return true;
 }
 const direction=new T.Vector3();
 // Compile with the same sRGB video define as the first live frame. The
 // marker has no image, cannot upload pixels, and never enters the draw list.
 async function prepare(compile){
  const marker=new T.Texture();
  marker.isVideoTexture=true;marker.colorSpace=T.SRGBColorSpace;
  plane.material.map=marker;
  try{await compile(plane)}
  finally{if(plane.material.map===marker)plane.material.map=null;marker.dispose()}
 }
 return {update,detach,prepare};
}

