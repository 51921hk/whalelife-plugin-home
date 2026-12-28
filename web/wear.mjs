/*! SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import * as T from './vendor/three.mjs';
import {groundBounce} from './resident-ground.mjs';
import {modelBytes} from './model-cache.mjs';
import {loadModel,disposeModel} from './glb-model.mjs';

const smooth=T.MathUtils.smoothstep;
function legMaterial(skirt){
 const skin=new T.MeshStandardMaterial({vertexColors:true,roughness:.85});
 // Match the face's diffuse fill without a second pass or a scene light.
 skin.onBeforeCompile=s=>{
  // Keep the hidden part of each leg within the front panel. Restrict
  // only the liner, blending out below the hem and for folded thighs.
  if(skirt)s.vertexShader=s.vertexShader.replace('#include <skinning_vertex>',`
   #include <skinning_vertex>
   if(position.y>.179){
    mat4 pelvisBind=bindMatrixInverse*getBoneMatrix(0.)*bindMatrix;
    vec3 hip=(pelvisBind*vec4(0.,.324,.074,1.)).xyz;
    float lift=max(abs((bindMatrixInverse*getBoneMatrix(3.))[1].z),abs((bindMatrixInverse*getBoneMatrix(9.))[1].z));
    float fabric=smoothstep(.185,.244,position.y)*(1.-smoothstep(.59,.94,lift));
    float span=clamp((.306-position.y)*.22+.040,.039,.070);
    transformed.z=mix(transformed.z,clamp(transformed.z,hip.z-span,hip.z+span),fabric);
   }`);
  s.fragmentShader=s.fragmentShader.replace('#include <tonemapping_fragment>',`
   #include <tonemapping_fragment>
   vec3 bounced=diffuseColor.rgb*vec3(1.,.985,.977);
   float legLift=.39;
   #ifdef HOME_MATERIAL_LIFT
    legLift*=HOME_MATERIAL_LIFT;
   #endif
   gl_FragColor.rgb+=max(vec3(0.),bounced-gl_FragColor.rgb)*legLift;
  `);
 };
 skin.customProgramCacheKey=()=>skirt?'skirt-lining-2':'home-skin-fill';
 groundBounce(skin);return skin;
}
const cuts=new WeakMap();
function transitionMaterial(mat){
 const cut={value:new T.Vector2(0,0)},before=mat.onBeforeCompile,cacheKey=mat.customProgramCacheKey();
 cuts.set(mat,cut);
 mat.customProgramCacheKey=()=>cacheKey+'/dress-transition';
 mat.onBeforeCompile=function(shader,...args){
  before.call(this,shader,...args);shader.uniforms.changeCut=cut;
  shader.vertexShader='varying vec2 dressCoord;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ndressCoord=position.xy;');
  shader.fragmentShader='uniform vec2 changeCut; varying vec2 dressCoord;\n'+shader.fragmentShader.replace('#include <clipping_planes_fragment>',`
   #include <clipping_planes_fragment>
   if(changeCut.y!=0.){
    float noise=fract(52.982*fract(dot(floor(gl_FragCoord.xy),vec2(.06711,.00584))));
    float phase=abs(changeCut.y)>1.5 ? (dressCoord.x>0.?0.:.71)+noise*.27 :
      clamp((.61-dressCoord.y)*1.53,0.,.89)+noise*.10;
    if(changeCut.y>0.?phase>changeCut.x:phase<=changeCut.x)discard;
   }`);
 };
}

// Warm both real leg variants, including the draw-time D3D vertex layout.
// A single clipped quad per variant is submitted only on the first frame.
// These materials hold program references independent of the outgoing outfit.
export function legPrograms(){
 const root=new T.Group(),geometry=new T.PlaneGeometry(1,1);
 const skeleton=new T.Skeleton(Array.from({length:10},()=>new T.Bone()));
 geometry.setAttribute('color',new T.Float32BufferAttribute(new Float32Array(12).fill(1),3));
 geometry.setAttribute('skinIndex',new T.Uint8BufferAttribute(new Uint8Array(16),4));
 geometry.setAttribute('skinWeight',new T.Float32BufferAttribute([1,0,0,0,1,0,0,0,1,0,0,0,1,0,0,0],4));
 root.position.y=-256;
 for(const skirt of [false,true]){
  const mat=legMaterial(skirt);transitionMaterial(mat);
  const mesh=new T.SkinnedMesh(geometry,mat);mesh.bind(skeleton,new T.Matrix4());
  mesh.bindMode=T.DetachedBindMode;mesh.receiveShadow=true;mesh.frustumCulled=false;root.add(mesh);
 }
 return {root,finish(){
  root.removeFromParent();geometry.dispose();skeleton.dispose();
 }};
}
// Keep the original shoe opening and garment overlap. The leg is built once
// per change of clothes, using the same height and skin-weight samples.
export function legContour(y,bottom,top){
 const old=.023+.007*smooth(y,.053,.15)+.01*smooth(y,.17,.28);
 const join=top>.2?smooth(y,bottom,bottom+.046):0;
 const calf=.021+.009*smooth(y,.077,.147)-.002*smooth(y,.147,.18);
 const radius=calf+.015*smooth(y,.174,.279);
 const thigh=smooth(y,.143,.266);
 return {radius:old+(radius-old)*join,
  offset:.075-.017*smooth(y,.04,.324)-join*(.003*smooth(y,.088,.168)+.0045*thigh),
  depth:1+join*(.048-.036*thigh)};
}
// The original mesh bakes the uniform, socks and shoes into the body.
// Fill only the regions visible between each new hem and shoe opening.
function stockings(outfit,shoe,add,customBoot){
 const bottom=({0:.155,2:.125,4:.194,15:.136,16:.17})[shoe]??.044;
 const top=({9:.098,10:.085,12:.09})[outfit]??.30;
 const skin=legMaterial([5,6,7,8,11,13,14].includes(outfit));
 for(const side of [1,-1]){
  const leg=side===1?3:9;
  if(top>bottom){
   const ring=[],section=[];
   for(let i=0;i<=16;i++){
    const y=bottom+(top-bottom)*i/16;
    const s=legContour(y,bottom,top);section.push(s);const radius=s.radius;
    // Keep the synthesized ankle inside the sock rim of a fitted shoe.
    const cuff=customBoot&&bottom>.08?.69+.31*smooth(y,bottom+.009,bottom+.048):shoe===0||shoe===4?.78+.22*smooth(y,bottom,bottom+.055):1;
    ring.push(new T.Vector2(radius*cuff,y));
   }
   const geo=new T.LatheGeometry(ring,24),p=geo.attributes.position;
   const indices=[],weights=[];
   for(let i=0;i<p.count;i++){
    const y=p.getY(i),thigh=smooth(y,.132,.223),foot=1-smooth(y,.043,.084);
    const shape=section[i%ring.length];
    p.setX(i,p.getX(i)+side*shape.offset);p.setZ(i,p.getZ(i)*shape.depth+.074);
    indices.push(leg,leg+1,leg+2,0);weights.push(thigh,1-thigh-foot,foot,0);
   }
   // Match normals at the lathe seam after shifting the ring centres.
   geo.computeVertexNormals();
   const normals=geo.attributes.normal,v=new T.Vector3(),end=normals.count-ring.length;
   for(let i=0;i<ring.length;i++){
    v.fromBufferAttribute(normals,i).add(new T.Vector3().fromBufferAttribute(normals,end+i)).normalize();
    normals.setXYZ(i,v.x,v.y,v.z);normals.setXYZ(end+i,v.x,v.y,v.z);
   }
   geo.setAttribute('skinIndex',new T.Uint8BufferAttribute(indices,4));
   geo.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4));
   // A matching liner follows the upper legs beneath a moving skirt.
   const shorts=({5:0x242330,6:0xfff2d8,7:0xfff1de,8:0x374661,11:0x302c46,13:0x752338,14:0xf5e5d9})[outfit];
   const colors=[],plain=new T.Color(0xffdfd0),liner=new T.Color(shorts??0xffdfd0);
   const hem=outfit===14?.274:.244;
   for(let i=0;i<p.count;i++)colors.push(...(p.getY(i)>hem?liner:plain).toArray());
   geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
   add(geo,skin);
  }
  if(shoe===-1||shoe===1||shoe===3){
   const geo=new T.SphereGeometry(1,24,16).scale(.032,.022,.054)
    .translate(.075*side,shoe===3?.045:shoe===1?.034:.028,.094);
   const count=geo.attributes.position.count;
   const color=new T.Color(0xffdfd0),rgb=new Float32Array(count*3);
   for(let i=0;i<count;i++)color.toArray(rgb,i*3);
   geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
   geo.setAttribute('skinIndex',new T.Uint8BufferAttribute(new Uint8Array(count*4).fill(leg+2),4));
   const weights=new Float32Array(count*4);for(let i=0;i<count;i++)weights[i*4]=1;
   geo.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4));add(geo,skin);
  }
 }
 return skin;
}
function otherFoot(source){
 const g=source.clone().scale(-1,1,1),idx=g.index.array;
 for(let i=0;i<idx.length;i+=3)[idx[i+1],idx[i+2]]=[idx[i+2],idx[i+1]];
 const joints=g.attributes.skinIndex.array;
 for(let i=0;i<joints.length;i++)if(joints[i]>=3&&joints[i]<=5)joints[i]+=6;
 return g;
}
// A shoe carried across an outfit change (or an unchanged jacket while
// changing shoes) shares its material. It must stay fully visible once.
export function changeLayers(outgoing,incoming){
 const same=new Set(incoming.children.map(o=>o.material)),stable=new Set();
 for(const mesh of outgoing.children)if(same.has(mesh.material)){
  stable.add(mesh.material);mesh.visible=false;
 }
 const changing=g=>[...new Set(g.children.map(o=>o.material).filter(m=>!stable.has(m)))];
 return {remove:changing(outgoing),add:changing(incoming)};
}
export function dresser(template,stage,redraw,spring,fit=null,layered=false){
 const base=fit?.base??template.getObjectByProperty('isSkinnedMesh',true);
 const lapPose={value:0},cache=new Map(),dressed={value:false},compile=base.material.onBeforeCompile;
 if(fit)fit.install(dressed);else base.material.onBeforeCompile=shader=>{
  compile(shader);
  shader.uniforms.dressed=dressed;
  if(base.geometry.hasAttribute('_wear_keep')){
   shader.vertexShader='attribute float _wear_keep; varying float wearKeep;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nwearKeep=_wear_keep;');
   shader.fragmentShader='uniform bool dressed; varying float wearKeep;\n'+shader.fragmentShader.replace('float eyelid=0.;','if(dressed && wearKeep<.50)discard;\nfloat eyelid=0.;');
   return;
  }
  shader.fragmentShader='uniform bool dressed;\n'+shader.fragmentShader.replace('float eyelid=0.;',`
   if(dressed && restFace.y<.571){
    float ax=abs(restFace.x);
    bool hair=(restFace.z<-.004 && restFace.y>.22) ||
      (restFace.y>.50 && ax>.094 && restFace.z>.097 && diffuseColor.g-diffuseColor.b>.06);
    bool hand=restFace.z>.004 && ax>.175 && .77*(ax-.082)-.64*(restFace.y-.541)>.173;
    if(!hair && !hand)discard;
   }
   if(dressed && restFace.y>=.571 && restFace.y<.590 && restFace.z>.008 &&
      abs(restFace.x)<.094 && diffuseColor.r-diffuseColor.b<.04)discard;
   float eyelid=0.;`);
 };
 let group,skin,extra=[],key='',current='',revision=0,retry=0,visible=[];
 const notice=stage.dataset.tryOn?null:document.getElementById('resident-model-status');
 const keyOf=item=>typeof item==='object'?item.id+'@'+item.version:item;
 function get(item){
  const k=keyOf(item);
  if(cache.has(k)){
   const result=cache.get(k);cache.delete(k);cache.set(k,result);return result;
  }
  const pending=(async()=>{
   if(typeof item==='object'){
    const {prepareCloth,privateBytes}=await import('./closet-fit.mjs');
    const data=await prepareCloth(item.buffer||await privateBytes(item.id),item);
    for(const part of data.parts)decorate(part.g,part.material,item.slot);
    return data;
   }
   const id=item;
   const buffer=await modelBytes('./wardrobe/'+id+'.glb',{signal:AbortSignal.timeout(25000)});
   const {template}=await loadModel(buffer);
   const {geometry:g,material}=template.getObjectByProperty('isMesh',true);
   g.setAttribute('skinIndex',g.getAttribute('_bones'));g.deleteAttribute('_bones');
   g.setAttribute('skinWeight',g.getAttribute('_influence'));g.deleteAttribute('_influence');
   decorate(g,material,id);
   return {template,g,material,parts:[{g,material}]};
  })().catch(e=>{if(cache.get(k)===pending)cache.delete(k);throw e});
  cache.set(k,pending);return pending;
 }
 function decorate(g,material,id){
   // Lower only the central collar rim; preserve shoulder and sleeve vertices.
   if(id>=5&&id<=14){
    const pos=g.attributes.position;
    for(let i=0;i<pos.count;i++){const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
     const rim=smooth(y,.499,.548)*(1-smooth(y,.60,.65))*(1-smooth(Math.abs(x),.052,.115))*(1-smooth(Math.abs(z-.074),.060,.12));
     if(!layered){if(rim)pos.setY(i,y-.010*rim)}
     else{
      if(rim)pos.setY(i,y+(id===13?.002:.011)*rim);
      const cuff=smooth(Math.abs(x),.154,.222)*(1-smooth(y,.45,.49));
      const ease=1-smooth(Math.abs(x),.124,.175);
      if(Math.abs(x)>.085&&y>.376&&y<.546){
       const cap=smooth(Math.abs(x),.085,.12)*smooth(y,.423,.48)*ease;
       pos.setX(i,x+Math.sign(x)*(.009*cap+.004*cuff));
       pos.setY(i,pos.getY(i)+.006*cap-.003*cuff);
      }
     }
    }
    pos.needsUpdate=true;
   }
   const skirt=[5,6,7,8,11,13,14].includes(id);
   material.customProgramCacheKey=()=>skirt?'lap':'standard-clothing';
   material.onBeforeCompile=s=>{
    // When both thighs bend together, lay the front panel across the lap.
    // Rotating a flared hem rigidly with a thigh would flip it up vertically.
    if(skirt){s.uniforms.lapPose=lapPose;s.vertexShader='uniform float lapPose;\n'+s.vertexShader}
    if(skirt)s.vertexShader=s.vertexShader.replace('#include <skinning_vertex>',`
     #include <skinning_vertex>
     vec3 pelvis=(bindMatrixInverse * getBoneMatrix(0.) * bindMatrix * vec4(0.,.324,.074,1.)).xyz;
     float seated=lapPose;
     // A walking knee pushes the fabric in front of it. Move the
     // continuous front panel, including the centre seam, not the leg.
     vec3 kL=(bindMatrixInverse*getBoneMatrix(3.)*bindMatrix*vec4(.069,.183,.074,1.)).xyz;
     vec3 kR=(bindMatrixInverse*getBoneMatrix(9.)*bindMatrix*vec4(-.069,.183,.074,1.)).xyz;
     float panel=smoothstep(.069,.115,position.z)*(1.-smoothstep(.263,.350,position.y));
     float reachL=max(0.,kL.z-pelvis.z)*(1.-smoothstep(.076,.167,abs(transformed.x-kL.x)));
     float reachR=max(0.,kR.z-pelvis.z)*(1.-smoothstep(.076,.167,abs(transformed.x-kR.x)));
     float stride=max(reachL,reachR);
     float front=smoothstep(-.045,.055,position.z-.074);
     float knee=pelvis.z+.063+stride*clamp((.339-position.y)/.131,.09,1.);
     transformed.z+=max(0.,knee-transformed.z)*panel*(1.-seated);
     transformed.y-=panel*(1.-seated)*smoothstep(.015,.10,stride)*.010;
     // Bend a continuous panel around the outside of the thighs. Use the
     // unposed hem coordinate so adjacent pleats on different skinning
     // islands agree. Fade the side panel around the hips, not at the knee.
     float frontArc=smoothstep(-.067,.037,position.z-.074);
     float skirtY=position.y;
     float drop=clamp(.351-skirtY,0.,.164);
     float rim=smoothstep(.080,.144,abs(position.x));
     float fall=1.-smoothstep(.245,.290,skirtY);
     float lap=.052+.24*(position.z-.145)-.048*rim-.028*fall;
     float drape=seated*(1.-smoothstep(.306,.370,skirtY));
     float reach=.039+drop*.96+.22*(position.z-.142);
     vec3 seam=vec3(position.x*(1.+.052*rim),mix(-.052,lap,frontArc),
       mix(max(-.071,position.z-.054),reach,frontArc));
     transformed=mix(transformed,pelvis+seam,drape);
    `);
    s.fragmentShader=s.fragmentShader.replace('#include <tonemapping_fragment>',
      `#include <tonemapping_fragment>
       float clothLift=.34;
       #ifdef HOME_MATERIAL_LIFT
        clothLift*=HOME_MATERIAL_LIFT;
       #endif
       gl_FragColor.rgb=mix(gl_FragColor.rgb,diffuseColor.rgb,clothLift);`);
   };
   if(id>=5&&id<=14)spring?.bind(g,material,'sleeve',id);
   groundBounce(material);transitionMaterial(material);
 }
 // The saved outfit commits once. Keep the outgoing meshes only for
 // the short visual handoff. The same bind-space cut is used for the
 // garment, footwear and generated lower legs, including bare feet.
 let handoff=null;
 function release(old){
  old.group.removeFromParent();old.extra.forEach(g=>g.dispose());old.skin?.dispose();
 }
 function settle(progress=1){
  if(!handoff)return;
  const {old,mode,remove,add}=handoff,done=progress>=1;
  for(const mat of remove)cuts.get(mat)?.value.set(progress,done?0:-mode);
  for(const mat of add)cuts.get(mat)?.value.set(progress,done?0:mode);
  if(done){release(old);handoff=null}
 }
 change.animate=(pose,dt)=>{
  lapPose.value=pose?.motion==='sit'?smooth(pose.transfer??1,.24,.87):0;
  if(!handoff)return;
  const shoes=handoff.mode===2;
  if(!pose||pose.motion!=='idle'||(shoes?pose.shoePhase==null:pose.kind!=='wardrobe'))return settle();
  handoff.elapsed+=Math.max(0,dt);
  settle(shoes?smooth(pose.shoePhase,.46,.84):smooth(handoff.elapsed,0,.52));
 };
 change.original=()=>{
  settle();
  if(!fit||key==='original')return;
  key='original';revision++;retry=0;current='';visible=[];
  group?.removeFromParent();extra.forEach(g=>g.dispose());skin?.dispose();extra=[];group=skin=null;
  fit.neck.visible=dressed.value=false;stage.dataset.residentWear='avatar';redraw();document.dispatchEvent(new Event('home:wear-visible'));
 };
 // Only prepare an outfit that is already scheduled. No wardrobe state is changed.
 change.dispose=()=>{
  change.original();revision++;
  for(const res of cache.values())res.then(a=>disposeModel(a.template),()=>{});
  cache.clear();if(fit)fit.base.skeleton.dispose();
 };
 change.prime=async wear=>{
  if(fit?.generic)return;
  if(!wear)return;
  const spare=new T.Group();spare.visible=false;
  for(const id of [wear.outfit,wear.shoe]){
   if(id<0||visible.includes(id))continue;
   try{
    const {g,material}=await get(id);
    const piece=new T.SkinnedMesh(g,material);piece.bind(base.skeleton,base.bindMatrix);
    // Detached binding preserves the clipped primer's world transform.
    // Do not compute a full skinned bounding sphere for a single warm draw.
    piece.bindMode=T.DetachedBindMode;piece.frustumCulled=false;piece.boundingSphere=new T.Sphere();
    piece.receiveShadow=true;spare.add(piece);
   }catch{} // A later wardrobe action retries a missing garment normally.
  }
  return spare.children.length?spare:null;
 };
 return change;
 function change(wear,pose,look={}){
  if(!wear)return;
  if(fit?.generic&&!look.outfit&&!look.shoe)return change.original();
  const onlyShoes=fit?.generic&&!look.outfit;
  const top=look.outfit||wear.outfit,boot=wear.shoe===-1?-1:look.shoe||wear.shoe;
  const outfit=look.outfit?.slot??wear.outfit,shoe=boot?.slot??boot;
  const id=(onlyShoes?'body':keyOf(top))+'/'+keyOf(boot);
  if(key===id&&(!retry||performance.now()<retry))return;
  key=id;retry=0;const token=++revision;
  if(notice)notice.textContent='';
  if(current===key)return;
  const parts=[onlyShoes?'body':keyOf(top),keyOf(boot)];
  return Promise.all([onlyShoes?null:get(top),shoe===-1?null:get(boot)]).then(([clothes,shoes])=>{
   if(token!==revision)return;
   settle();
   const old=group?{group,extra,skin}:null,previous=visible;extra=[];
   group=new T.Group();
   const attach=(g,mat,local=false)=>{
    if(local)extra.push(g);
    const mesh=new T.SkinnedMesh(g,mat);mesh.bind(base.skeleton,base.bindMatrix);
    mesh.receiveShadow=true;mesh.frustumCulled=false;group.add(mesh);
   };
   for(const part of clothes?.parts||[])attach(part.g,part.material);
   for(const part of shoes?.parts||[]){
    attach(part.g,part.material);
    if(!shoes.pair)attach(otherFoot(part.g),part.material,true);
   }
   skin=onlyShoes?null:stockings(outfit,shoe,(g,m)=>attach(g,m,true),look.shoe);
   if(skin)transitionMaterial(skin);
   if(old){
    const mode=pose?.kind==='wardrobe'&&previous[0]!==parts[0]?1:
     pose?.kind==='shoes'&&pose.shoePhase!=null&&previous[1]!==parts[1]?2:0;
    if(mode){
     handoff={mode,old,elapsed:0,...changeLayers(old.group,group)};settle(0);
    }else release(old);
   }
   base.parent.add(group);if(fit)fit.neck.visible=!onlyShoes;if(fit?.generic)fit.onlyShoes.value=!!onlyShoes;dressed.value=true;visible=parts;current=id;
   // Commit only after mounting. A failed or superseded load must leave the
   // previous attachment key available to the scene observer.
   stage.dataset.residentWear=id;redraw();document.dispatchEvent(new Event('home:wear-visible'));
   return {outfit:clothes?.stats,shoe:shoes?.stats};
  }).catch(error=>{
   if(stage.dataset.tryOn){key='';throw error}
   if(token!==revision)return;
   if(!current){
    stage.dataset.residentWear='avatar';
    document.dispatchEvent(new Event('home:wear-visible'));
   }
   retry=performance.now()+12000;
   if(notice)notice.textContent='衣装暂时无法载入，正在重试。';
  }).finally(()=>{
   if(token!==revision)return;
   for(const [item,res] of cache){
    if(cache.size<=(stage.dataset.tryOn?2:5))break;
    if(!visible.includes(item)&&!handoff){cache.delete(item);res.then(a=>disposeModel(a.template),()=>{})}
   }
  });
 };
}
