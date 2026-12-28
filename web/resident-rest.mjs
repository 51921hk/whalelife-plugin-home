/*! SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import * as T from './vendor/three.mjs';
import {quiltBed} from './resident-activity.mjs';

const smooth=T.MathUtils.smoothstep;
// Bed-local units: length 1, width .828, head at -.5. Keep the pillows,
// bed rails and tucked edges still while lifting the folds over the sleeper.
function lift(x,y,z){
 const profile=.137-.054*smooth(z,-.085,.19);
 const width=.191-.033*smooth(z,.02,.20);
 const across=Math.exp(-Math.pow(Math.abs((x-.174)/width),3));
 return profile*across*smooth(y,.17,.225)*smooth(z,-.205,-.106)*
  (1-smooth(z,.20,.355))*(1-smooth(Math.abs(x),.34,.407));
}
function drape(source){
 const geometry=source.clone(),pos=geometry.attributes.position,norm=geometry.attributes.normal;
 const breath=new T.Float32BufferAttribute(new Float32Array(3*pos.count),3);
 // Relative fold-back target. Pull only the free part of the quilt
 // towards the foot; pillow, seam, mattress and bed frame stay fixed.
 const fold=new T.Float32BufferAttribute(new Float32Array(3*pos.count),3);
 // A raised lip passes over the toes before the centre of the duvet settles.
 const lip=new T.Float32BufferAttribute(new Float32Array(3*pos.count),3);
 const normal=new T.Vector3(),e=.0002;
 for(let i=0;i<pos.count;i++){
  const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i),dy=lift(x,y,z);
  const edge=smooth(y,.182,.233)*smooth(z,-.219,-.137)*(1-smooth(z,.26,.398))*(1-smooth(Math.abs(x),.28,.405));
  const pull=Math.max(0,.27-z)*.79;
  const span=1-smooth(Math.abs(x-.133),.136,.28);
  lip.setY(i,.084*span*edge*(1-smooth(z,.04,.235)));
  fold.setXYZ(i,0,-dy+edge*(.014+.014*Math.sin(z*45)),edge*pull);
  if(dy<1e-6)continue;
  pos.setY(i,y+dy);
  breath.setY(i,dy*.031*(1-smooth(z,-.062,.1)));
  // Transform the original smooth normals, including duplicated UV seam vertices.
  const slope=(lift(x,y+e,z)-lift(x,y-e,z))/(2*e);
  const ny=norm.getY(i)/(1+slope);
  normal.set(norm.getX(i)-ny*(lift(x+e,y,z)-lift(x-e,y,z))/(2*e),
             ny,norm.getZ(i)-ny*(lift(x,y,z+e)-lift(x,y,z-e))/(2*e)).normalize();
  norm.setXYZ(i,normal.x,normal.y,normal.z);
 }
 geometry.morphTargetsRelative=true;geometry.morphAttributes.position=[breath,fold,lip];
 geometry.computeBoundingBox();geometry.computeBoundingSphere();return geometry;
}

// Resident's hair and painted eyes share a single skinned mesh. Shade the eyelids
// in bind coordinates so they follow the head and leave the original maps intact.
// Sample the character's own cheek/temple UVs once at load, in the
// same colour space as map_fragment. Keep independent palettes per face.
// A trimmed median rejects lashes, freckles and fringe islands.
export function lidPalette(mesh,stock=false){
 const {map,color}=mesh.material,base=color?.clone?.()??new T.Color();
 const fallback=base.clone().multiply(new T.Color(0xf5dbc5));
 const tones=[fallback.clone(),fallback.clone()];
 const a=mesh.geometry?.attributes;
 if(!a?.uv||!map?.image||typeof document==='undefined')return tones;
 const size=512,canvas=document.createElement('canvas');
 try{
  canvas.width=canvas.height=size;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(map.image,0,0,size,size);
  const data=ctx.getImageData(0,0,size,size).data;
  const bins=[[[],[],[]],[[],[],[]]],v=new T.Vector2();
  for(let i=0;i<a.position.count;i++){
   const y=a.position.getY(i);
   if(y<(stock?.606:.629)||y>(stock?.644:.657))continue;
   const x=stock?a.position.getZ(i):a.position.getX(i);
   const z=stock?a.position.getX(i):a.position.getZ(i);
   if(z<(stock?.17:.109)||z>(stock?.26:.195)||Math.abs(x)<.033||Math.abs(x)>.122)continue;
   v.fromBufferAttribute(a.uv,i);map.transformUv(v);
   const t=4*(Math.floor(v.x*size)+size*Math.floor(v.y*size));
   const r=data[t],g=data[t+1],b=data[t+2];
   if(!(r>174&&g>130&&b>110&&g-b<49&&r-b>6&&r-g<70))continue;
   const set=bins[x<0?0:1];set[0].push(r);set[1].push(g);set[2].push(b);
  }
  for(let i=0;i<2;i++){
   const a=bins[i][0].length>=5?bins[i]:bins[1-i];if(!a[0].length)continue;
   const mid=a.map(values=>values.sort((a,b)=>a-b)[values.length>>1]/255);
   tones[i].setRGB(...mid,T.SRGBColorSpace).multiply(base);
  }
 }catch{}finally{canvas.width=canvas.height=1}
 return tones;
}
export function eyelids(template){
 const feeling={value:new T.Vector2()},closed={value:0},gaze={value:new T.Vector2()};
 template.traverse(node=>{
  if(!node.isMesh)return;
  const complexion={value:lidPalette(node)};
  const skull={value:node.skeleton?.bones.findIndex(b=>b.name==='Head')??-1};
  node.material.onBeforeCompile=shader=>{
   Object.assign(shader.uniforms,{eyesClosed:closed,eyeGaze:gaze,feeling,complexion,skull});
   // Warp the original iris and sclera together in bind space, tapering to
   // zero at the lashes. The authored 8K UVs stay attached to the surface.
   shader.vertexShader='varying vec3 restFace; varying vec3 lidNormal; varying vec2 lashUV; uniform vec2 eyeGaze; uniform float eyesClosed; uniform int skull;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    restFace=position;
    float eyeX=abs(position.x),eyeY=position.y;
    float eyeWindow=smoothstep(.021,.048,eyeX)*(1.-smoothstep(.111,.142,eyeX))
     *smoothstep(.653,.672,eyeY)*(1.-smoothstep(.712,.735,eyeY))
     *smoothstep(.094,.125,position.z)*(1.-smoothstep(.185,.21,position.z));
    lidNormal=normalize(normalMatrix*mat3(skinMatrix)*vec3(position.x*5.6,(position.y-.688)*3.8,1.));
    float lidReach=smoothstep(.021,.046,eyeX)*(1.-smoothstep(.142,.163,eyeX))
     *smoothstep(.624,.658,eyeY)*(1.-smoothstep(.744,.773,eyeY))
     *smoothstep(.080,.097,position.z)*(1.-smoothstep(.181,.209,position.z));
    float lidT=(eyeX-.08)/.05;
    float seam=.686+.008*lidT*lidT+.002*lidT;
    transformed.y+=eyesClosed*lidReach*(seam-position.y)*.12;
    transformed.z+=eyesClosed*lidReach*(.185-2.9*position.x*position.x-position.z)*.998;
    restFace.y=transformed.y;
    transformed.xy+=eyeGaze*vec2(.019,.012)*eyeWindow*(1.-eyesClosed);
   `).replace('#include <project_vertex>',`
    #include <project_vertex>
    lashUV=restFace.xy;
    // The raised lash and the face have different weights. Project both to
    // one head-local surface along the orthographic camera ray. Restrict
    // the projection to the front view to avoid stretching at the temples.
    #ifdef USE_SKINNING
    if(skull>=0&&eyesClosed>.003&&eyeY>.575&&eyeY<.805&&eyeX<.186&&position.z>.060){
     mat4 base=modelViewMatrix*bindMatrixInverse*getBoneMatrix(float(skull))*bindMatrix;
     mat3 inv=inverse(mat3(base));
     vec3 q=inv*(mvPosition.xyz-base[3].xyz);
     vec3 ray=normalize(inv[2]);
     vec2 slope=ray.xy/max(.55,ray.z);
     vec2 plane=q.xy-slope*(q.z-.166);
     float sx=clamp(plane.x,-.165,.165);
     vec2 uvLid=plane+slope*(.019-2.9*sx*sx)/max(.60,1.+5.8*sx*slope.x);
     lashUV=mix(lashUV,uvLid,smoothstep(.55,.82,ray.z));
    }
    #endif
   `);
   shader.fragmentShader='varying vec3 restFace; varying vec3 lidNormal; varying vec2 lashUV; uniform vec3 complexion[2]; uniform vec2 feeling; uniform float eyesClosed;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
    #include <map_fragment>
    float eyelid=0.;
    if(eyesClosed>.003 && restFace.z>.093 && restFace.z<.212){
     float x=abs(restFace.x), y=restFace.y;
     float mask=smoothstep(.012,.034,x)*(1.-smoothstep(.159,.177,x))
               *smoothstep(.618,.649,y)*(1.-smoothstep(.753,.776,y));
     // Exclude golden strands at the temples and on the forehead.
     mask*=1.-smoothstep(.23,.32,diffuseColor.g-diffuseColor.b);
     float t=(abs(lashUV.x)-.080)/.050;
     float border=length(vec2((x-.083)/.089,(y-.705)/.079));
     mask*=1.-smoothstep(.69+.06*feeling.x,1.16+.05*feeling.x,border);
     float curve=.686+.008*t*t+.002*t+feeling.x*(.013-.019*t*t);
     // Cover the iris before the curved lash can detach from the lid.
     float closeT=1.-pow(1.-clamp(eyesClosed,0.,1.),1.38);
     float lower=.765-.135*closeT;
     mask*=smoothstep(lower-.007,lower+.007,y);
     curve=mix(lower+.005+.003*t*t,curve,smoothstep(.76,.96,closeT));
     // Project the same curve on both sides of the raised, painted lash.
     float d=lashUV.y-curve;
     float fringe=clamp(.65*fwidth(d),.0008,.00165);
     float ink=(1.-smoothstep(.00218-fringe,.00218+fringe,abs(d)))*(1.-smoothstep(.68,1.11+.06*feeling.x,abs(t)));

     vec3 skin=mix(complexion[0],complexion[1],smoothstep(-.025,.025,restFace.x));
     // Preserve adjacent skin texture at the soft boundary, never the iris.
     float flesh=1.-smoothstep(.028,.105,distance(diffuseColor.rgb,skin));
     skin=mix(skin,diffuseColor.rgb,.82*flesh);
     // A lash is continuous even across a tiny amber UV seam.
     mask=max(mask,ink*smoothstep(.81,.98,closeT)*smoothstep(.115,.14,restFace.z));
     eyelid=mask;
     diffuseColor.rgb=mix(diffuseColor.rgb,mix(skin,vec3(.073,.023,.018),ink),mask);
    }
    if(feeling.x+feeling.y>.001 && restFace.z>.103 && restFace.z<.213){
     vec2 q=vec2(abs(restFace.x),restFace.y);
     float tint=1.-smoothstep(.1,1.,length((q-vec2(.094,.648))/vec2(.051,.024)));
     diffuseColor.rgb=mix(diffuseColor.rgb,vec3(1.,.255,.275),tint*(.26*feeling.x+.52*feeling.y));
     float smile=.616+10.*q.x*q.x;
     float line=(1.-smoothstep(.0006,.0025,abs(q.y-smile)))*(1.-smoothstep(.015,.026,q.x));
     diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.28,.065,.044),line*feeling.x);
    }`).replace('#include <normal_fragment_maps>',`
     
     #include <normal_fragment_maps>
     normal=normalize(mix(normal,normalize(lidNormal),eyelid));
    `).replace('#include <tonemapping_fragment>',`
     #include <tonemapping_fragment>
     vec3 c=diffuseColor.rgb;
     float warmSkin=smoothstep(.38,.72,c.r)*smoothstep(.19,.39,c.b)
       *(1.-smoothstep(.18,.30,c.g-c.b))*smoothstep(.012,.09,c.r-c.g);
     float skinLift=.34+.07*warmSkin;
     #ifdef HOME_MATERIAL_LIFT
      skinLift*=HOME_MATERIAL_LIFT;
     #endif
     gl_FragColor.rgb=mix(gl_FragColor.rgb,c,skinLift);
    `);
  };
 });
 return (blink,x=0,y=0,pat=0,poke=0)=>{feeling.value.set(pat,poke);closed.value=blink;gaze.value.set(x,y)};
}

export function bedRest(furniture,refreshShadows){
 let owner=null,mesh,flat;
 function clear(){
  if(!owner)return;
  mesh.geometry.dispose();mesh.geometry=flat;
  delete mesh.morphTargetInfluences;delete mesh.morphTargetDictionary;mesh.updateMorphTargets();
  owner=mesh=flat=null;refreshShadows();
 }
 function place(actor,body,s,sleeping,scale=1,t=1){
  const bed=s?.model===quiltBed?furniture.instance(s.id):null;
  if(owner!==bed)clear();
  if(!bed)return false;
  const {root}=bed;
  if(owner!==bed){
   mesh=root.getObjectByProperty('isMesh',true);
   if(!mesh)return false;
   flat=mesh.geometry;mesh.geometry=drape(flat);mesh.updateMorphTargets();owner=bed;refreshShadows();
  }
  const breathing=sleeping&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
  mesh.morphTargetInfluences[0]=breathing ? .5-.5*Math.cos((Date.now()%4500)*2*Math.PI/4500):0;
  const opening=smooth(t,.05,.37),closing=smooth(t,.801,.996);
  const open=opening*(1-closing);
  mesh.morphTargetInfluences[2]=smooth(t,.69,.831)*(1-smooth(t,.846,.997));
  mesh.morphTargetInfluences[1]=open;
  mesh.morphTargetInfluences[0]*=1-open;
  root.updateWorldMatrix(true,false);
  actor.position.set(.174,.174+.134*(1-scale),.152-.39*(1-scale)).applyMatrix4(root.matrixWorld);
  actor.quaternion.copy(root.quaternion);
  body.scale.setScalar(root.scale.x/2.415);
  body.rotation.x=-Math.PI/2+.312;body.position.set(0,0,0);
  return true;
 }
 return {place,clear};
}
