/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {bindMotion} from './custom-motion.mjs';
import * as T from './vendor/three.mjs';
import {rigSource} from './guest-model.mjs';
import {disposeModel} from './glb-model.mjs';
import {prepareRig,tailPose} from './mixamo.mjs';
import {outfitFit as layeredOutfit,canonicalMesh} from './layer-fit.mjs';
import {springRig as layeredSpring} from './layer-spring.mjs';
import {springRig,safeSpring} from './resident-spring.mjs';
import {groundBounce} from './resident-ground.mjs';
import {eyelids} from './resident-rest.mjs';
import {stockEyelids} from './resident-eyes.mjs';
import {outfitFit} from './outfit-fit.mjs';
import {rigControl} from './resident-rig.mjs';
import {dresser} from './wear.mjs';
import {owner,selections} from './closet-rules.mjs';

// A private rig, never a clone of the live resident's shader or animation state.
export async function mannequin(canvas,cfg,guest,wear={outfit:guest?7:14,shoe:1}){
 const {template,dimensions,stock,fit}=await rigSource().fit(guest,cfg);
 const key=owner(cfg,guest);
 let change,renderer;
 function dispose(){
  change?.dispose();disposeModel(template);
  renderer?.dispose();renderer?.forceContextLoss();
 }
 try{
  if(stock&&key.slice(2)!=='default')throw Error('请先检查本机的角色模型。');
  const layered=fit==='layered'||fit==='compact',unit=.981018/dimensions.height;
  const base=layered?canonicalMesh(template):null;
  if(!stock&&!layered)for(const root of template.children){root.position.multiplyScalar(unit);root.scale.multiplyScalar(unit)}
  const anatomy=prepareRig(template),tail=stock?tailPose(template):null;
  const rig=rigControl(template,anatomy.ankle);
  if(stock)stockEyelids(template);else if(layered)eyelids(template);
  const spring=layered?safeSpring(template,layeredSpring):stock?springRig(template,template):null;
  const form=layered?layeredOutfit(template,anatomy.bones,fit==='compact'):outfitFit(template,anatomy.bones,!stock);
  canvas.dataset.tryOn='1';
  change=dresser(template,canvas,()=>{},spring,form,layered);
  if(layered)spring.bind(base.geometry,base.material,'body');
  template.traverse(m=>{if(m.isMesh)for(const mat of [].concat(m.material))groundBounce(mat)});
  const h=layered||stock?dimensions.height:.981018;
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.01,10);
  const keyLight=new T.DirectionalLight(0xfff4df,1.66),rim=new T.DirectionalLight(0xfffaf5,.78);
  keyLight.position.set(2,4,5);rim.position.set(-3,2,-4);
  scene.add(template,keyLight,rim,new T.HemisphereLight(0xfffefa,0xd9c8b5,2.05));
  let shaderError=false,serial=0;
  renderer=new T.WebGLRenderer({antialias:true,alpha:true,canvas,preserveDrawingBuffer:true});
  renderer.debug.onShaderError=()=>{shaderError=true};
  renderer.setSize(670,850,false);
  const pose={motion:'idle',age:2,transfer:1,time:1,wear};
  let az=0,sit=false,near=false,stride=0,preview,source;
  function supportsMotion(clip){
   if(clip!==source){preview=bindMotion(clip,anatomy);source=clip}
   return true;
  }
  async function dress(){
   const look=selections(cfg,key);
   if(!layered&&!look.outfit&&!look.shoe){change.original();return}
   pose.wear={outfit:look.outfit?.slot??wear.outfit,shoe:look.shoe?.slot??wear.shoe};
   await change(pose.wear,pose,look);
  }
  function draw(view={}){
   if(view.az!=null)az=view.az;
   if(view.sit!=null)sit=view.sit;
   if(view.near!=null)near=view.near;
   if(view.stride!=null)stride=view.stride;
   pose.motion=sit?'sit':stride?'walk':'idle';pose.kind=sit?'sofa':'idle';
   rig.restore();
   if(stride&&!sit){
    // Sample one step with the same ankle solver. An idle preview costs no frames.
    pose.phase=stride===1?.46:Math.PI+.46;pose.effort=1;pose.acceleration=pose.angular=0;
    pose.fishStep=stock?1:0;
    pose.feet=[1,-1].map(s=>({x:s*.071,yaw:0,z:.081*s*stride,lift:s===stride?.013:0,swing:s===stride?1:0}));
    rig.walk(pose,template);
   }else rig.relax(pose);
   if(view.clip&&supportsMotion(view.clip))preview(view.elapsed||0,view.loop,true);
   rig.finish(!sit&&!stride,pose,view.clip?'custom':'',view.clip?1:1/60);rig.fingers(pose,.05,stock);
   tail?.set(sit?1:0,0);change.animate(pose,.04);
   const radius=(near?.202:.573)*h;
   const y=(near?.119:.495)*h+(sit?.04:0),z=sit?.13:.035;
   Object.assign(camera,{left:-radius*67/85,right:radius*67/85,bottom:-radius,top:radius});
   camera.position.set(Math.sin(az)*3,y+(near?.65:.22),z+Math.cos(az)*3);
   camera.lookAt(0,y,z);camera.updateProjectionMatrix();
   renderer.render(scene,camera);
   if(shaderError||renderer.getContext().isContextLost())throw Error('试穿渲染失败，请检查材质或减少贴图。');
  }
  return {dispose,draw,dress,supportsMotion,async apply(fit,buffer){
   const draft={...fit,buffer,id:'preview',version:++serial};
   const look={...selections(cfg,key),[fit.kind]:draft};
   pose.wear={outfit:look.outfit?.slot??wear.outfit,shoe:look.shoe?.slot??wear.shoe};
   const result=await change(pose.wear,pose,look);
   draw();return result[fit.kind];
  }};
 }catch(e){dispose();throw e}
}
