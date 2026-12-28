/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import * as T from './vendor/three.mjs';
import {zoneOf} from './house.mjs';
import {precinct} from './street-map.mjs';

// One stream of camera-facing quads. The overhead view uses only the four
// courtyard strips. Street drops wrap in world space outside the fence and
// fade before reaching the edge of the moving first-person catchment.
function precipitation(){
 const geo=new T.InstancedBufferGeometry(),plane=new T.PlaneGeometry(2,2);
 geo.setIndex(plane.index);geo.setAttribute('position',plane.attributes.position);
 const coords=[];let seed=3192;
 const {cx,cz,halfWidth,halfDepth}=precinct;
 const west=cx-halfWidth,east=cx+halfWidth,north=cz-halfDepth,south=cz+halfDepth;
 const bounds=[cx,cz,halfWidth,halfDepth].map(n=>n.toFixed(3)).join(',');
 const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 for(let i=0;i<1320;i++){
  const u=random(),v=random(),side=i%10;
  const x=side<6?west+(east-west)*u:side<8?west+(-.64-west)*u:20.43+(east-20.43)*u;
  const z=side<6?(side<4?13.04+v*(south-13.04):north+v*(-.66-north)):v*13.70-.66;
  coords.push(x,z,random(),random());
 }
 for(let i=0;i<660;i++)coords.push(random()*14,south+1+random()*14,random(),random());
 geo.setAttribute('seed',new T.InstancedBufferAttribute(new Float32Array(coords),4));geo.instanceCount=coords.length/4;
 const material=new T.ShaderMaterial({
  depthWrite:false,depthTest:true,transparent:true,toneMapped:false,
  uniforms:{clock:{value:0},rain:{value:0},snow:{value:0},pixel:{value:.014}},
  vertexShader:`
   attribute vec4 seed;
   uniform float clock,rain,snow,pixel;
   varying vec2 st;
   varying float fade,flake;
   void main(){
    // Only change the speed/shape of a particle while its alpha is zero.
    // Blending speed times an absolute clock would make the entire sky jump.
    float rank=.06+.88*fract(seed.z*31.43+seed.w*73.79);
    vec2 strength=vec2(rain-rank,snow-(1.-rank));
    flake=step(strength.x,strength.y);
    float density=smoothstep(0.,.06,max(strength.x,strength.y))*(.4+.6*max(rain,snow));
    float t=fract(seed.z+clock*mix(1.48,.192,flake)*(.68+.49*seed.w));
    float sway=sin(1.46*clock+seed.z*132.)*flake;
    vec3 p=vec3(seed.x+.155*sway+.23*(t-.5),3.9-4.02*t,seed.y+.093*sway);
    const vec4 garden=vec4(${bounds});
    if(seed.y>garden.y+garden.w+.5){
     vec2 offset=mod(p.xz-cameraPosition.xz+7.,14.)-7.;
     p.xz=cameraPosition.xz+offset;
     vec2 edge=abs(p.xz-garden.xy)-garden.zw;
     density*=smoothstep(-.2,.3,max(edge.x,edge.y))*(1.-smoothstep(5.,7.,length(offset)));
     if(projectionMatrix[2][3]>=0.)density=0.;
    }
    if(density<=0.){gl_Position=vec4(2.,2.,2.,1.);st=vec2(0.);fade=0.;return;}
    // In cutaway mode a drop on the near side can project onto the
    // living room. Stop it where the viewing ray crosses the footprint.
    vec3 back=vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]);
    vec2 ray=-back.xz/max(.015,back.y);
    vec2 inv=mix(vec2(-1.),vec2(1.),step(vec2(0.),ray))/max(abs(ray),vec2(.00001));
    vec2 entry=(vec2(-.14)-p.xz)*inv, exitP=(vec2(19.94,12.50)-p.xz)*inv;
    vec2 lo=min(entry,exitP),hi=max(entry,exitP);
    float edge=max(lo.x,lo.y);
    float outside=edge>min(hi.x,hi.y)?1.:1.-smoothstep(edge-.07,edge+.12,p.y);
    if(projectionMatrix[2][3]<0.)outside=1.;
    vec4 eye=viewMatrix*vec4(p,1.);
    vec2 axis=(viewMatrix*vec4(-.215,1.,.12,0.)).xy;
    vec2 along=normalize(axis+vec2(.0001,0.));
    float r=max(.014+.018*seed.w,pixel*(.93+.64*seed.w));
    float w=mix(max(.006,pixel*.69),r,flake);
    float h=mix(max(.066,length(axis)*(.135+.082*seed.w)),r,flake);
    eye.xy+=along*position.y*h+vec2(along.y,-along.x)*position.x*w;
    gl_Position=projectionMatrix*eye;
    st=position.xy;
    fade=density*outside*smoothstep(.0,.08,t)*(1.-smoothstep(.88,1.,t))*(.50+.5*seed.w);
   }`,
  fragmentShader:`
   varying vec2 st;
   varying float fade,flake;
   void main(){
    float r=dot(st,st);
    float alpha=mix((1.-smoothstep(.0,1.,r))*(.52-.24*st.y),1.-smoothstep(.19,1.,r),flake);
    gl_FragColor=vec4(mix(vec3(.69,.85,.96),vec3(.99,.986,1.),flake),alpha*fade);
   }`
 });
 const mesh=new T.Mesh(geo,material);mesh.frustumCulled=false;
 mesh.name='窗外降水';mesh.visible=false;mesh.renderOrder=3;
 return mesh;
}

// Bake local geometry, shading and colour once per accessory, without a
// texture, point light, shadow pass or entry in the furniture/picking tree.
function batch(name,unlit,draw){
 const vertices=[],colors=[],matrix=new T.Matrix4(),point=new T.Vector3(),color=new T.Color();
 const box=new T.BoxGeometry(),leaf=new T.IcosahedronGeometry(.5,1),pot=new T.CylinderGeometry(.5,.39,1,10);
 function add(shape,x,y,z,w,h,d,tint,rx=0,ry=0,rz=0){
  const g=shape==='leaf'?leaf:shape==='pot'?pot:box;
  matrix.makeRotationFromEuler(new T.Euler(rx,ry,rz)).scale(new T.Vector3(w,h,d)).setPosition(x,y,z);
  color.set(tint);
  for(let i=0,n=g.index?.count??g.attributes.position.count;i<n;i++){
   point.fromBufferAttribute(g.attributes.position,g.index?g.index.getX(i):i).applyMatrix4(matrix);
   vertices.push(point.x,point.y,point.z);colors.push(color.r,color.g,color.b);
  }
 }
 draw(add);box.dispose();leaf.dispose();pot.dispose();
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
 g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.computeVertexNormals();
 const m=unlit?new T.MeshBasicMaterial({vertexColors:true,toneMapped:false}):
  new T.MeshStandardMaterial({vertexColors:true,roughness:.96,metalness:0,envMapIntensity:.1,emissive:0x14120d});
 const mesh=new T.Mesh(g,m);mesh.name=name;return mesh;
}
function garland(){
 return batch('露台暖光串',true,add=>{
  const z=12.79,wood=0x755743,cable=0x5e5044;
  for(const x of [-1.16,1.47,5.22]){
   add('stick',x,1.016,z,.052,2.21,.052,wood);
   add('stick',x,.04,z,.13,.26,.13,0x554b42);
   add('pot',x,2.13,z,.085,.07,.085,0xc9965d);
  }
  for(const [start,width] of [[-1.16,2.63],[1.47,3.75]]){
   const height=t=>2.079-1.15*t*(1-t);
   for(let j=0;j<32;j++){
    const t=j/32,x=start+width*(t+1/64),delta=height(t+1/32)-height(t);
    add('stick',x,height(t)+delta/2,z,width/32+.01,.018,.018,cable,0,0,Math.atan2(delta,width/32));
    if(j%4!==2)continue;
    const y=height(t)-.078;
    add('stick',x,y+.034,z,.026,.099,.026,cable);
    add('pot',x,y,z,.056,.049,.056,0xb28353);
    add('leaf',x,y-.063,z,.1,.124,.1,0xffbd61);
    add('leaf',x,y-.071,z+.01,.092,.099,.1,0xfff0b1);
   }
  }
 });
}
function foliage(windows){
 return batch('窗台小绿植',false,add=>{
  for(const w of windows){
   const wall=zoneOf(w.zone)?.wall;
   if(!wall||w.b-w.a<1||w.sill<.38||w.zone.startsWith('utility-'))continue;
   const along=wall.axis==='x',sign=['south','east'].includes(wall.outer)?1:-1;
   const u=w.a+.39,outer=wall.at+.236*sign,y=w.sill;
   const at=(s,h,n)=>along?[u+s,y+h,outer+sign*n]:[outer+sign*n,y+h,u+s];
   // Two small brackets still support the box when a wall is cut away.
   for(const off of [-.24,.24])add('stick',...at(off,-.09-y/2,-.072),.033,y+.035,.038,0x7a6853);
   add('stick',...at(0,-.075,0),along?.71:.31,.08,along?.31:.71,0xb48962);
   for(let j=-1;j<=1;j++){
    const x=j*.216,H=j===0?.205:.143;
    add('pot',...at(x,H/2-.03,0),.19,H,.19,j===0?0xdba882:0xf5e4c8);
    add('pot',...at(x,H-.033,0),.164,.014,.164,0x524336);
    for(let k=0;k<7;k++){
     const a=k*2.4+j,tilt=.4+.125*k;
     add('leaf',...at(x+Math.cos(a)*.068,H+.034+(.09-.012*k),Math.sin(a)*.06),
      .067,.213,.085,[0x9cad76,0x829d76,0x638563][k%3],Math.sin(a)*tilt,0,-Math.cos(a)*tilt);
    }
   }
  }
 });
}
export function patio(scene,windows){
 const layer=new T.Group();layer.name='庭院时节';
 const stream=precipitation(),lights=garland(),u=stream.material.uniforms;
 let plants=foliage(windows),active=false;
 lights.visible=plants.visible=false;
 scene.add(layer);layer.add(stream,plants,lights);
 function climate({rain,snow}){
  u.rain.value=rain;u.snow.value=snow;
  stream.visible=active=rain+snow>0;
 }
 return {
  configure(v,blend){
   lights.visible=v.lights;plants.visible=v.plants;
   climate(blend||{rain:+(v.weather==='rain'),snow:+(v.weather==='snow')});
  },
  windows(wins){
   const old=plants;plants=foliage(wins);plants.visible=old.visible;layer.remove(old);layer.add(plants);
   old.geometry.dispose();old.material.dispose();
  },
  tick(t,size,reduce,blend){
   if(blend)climate(blend);
   if(!active)return;
   u.clock.value=reduce?0:t*.001;u.pixel.value=size;
  },
  get wet(){return active}
 };
}
