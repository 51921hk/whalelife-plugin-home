/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import * as T from './vendor/three.mjs';

const tau=Math.PI*2;
const random=seed=>()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
const cut=.34;
function mipmap(pixels,n){
 const map=new T.DataTexture(pixels,n,n);
 map.generateMipmaps=true;map.minFilter=T.LinearMipmapLinearFilter;
 map.magFilter=T.LinearFilter;map.needsUpdate=true;
 return map;
}

// Four different sprays, painted from the rear twigs out to the sunlit tips.
// Transparent texels stay black. Divide by coverage after trilinear sampling
// so the edge of a distant leaf does not turn into a ring of black pixels.
export function botanicalAtlas(){
 const n=512,s=n/2,pixels=new Uint8ClampedArray(n*n*4),rng=random(8723);
 for(let tile=0;tile<4;tile++){
  const origin=4*((tile%2)*s+(tile>>1)*s*n);
  function paint(x,y,r,g,b){
   const i=origin+4*(x+n*y);
   pixels[i]=r;pixels[i+1]=g;pixels[i+2]=b;pixels[i+3]=255;
  }
  function twig(x,y,u,v,width){
   const dx=u-x,dy=v-y,steps=Math.ceil(Math.hypot(dx,dy)*s*1.27);
   for(let i=0;i<=steps;i++){
    const t=i/steps,h=width*(1-.71*t);
    const X=(x+t*dx)*s,Y=(y+t*dy)*s;
    for(let j=Math.ceil(Y-h);j<=Y+h;j++)for(let k=Math.ceil(X-h);k<=X+h;k++)
     if((j-Y)**2+(k-X)**2<=h*h)paint(k,j,97+8*(k-X),84,48);
   }
  }
  function leaf(x,y,u,v,r,level,petal=false){
   // Each side of the midrib has its own curved vein fan and exposure.
   const dx=u-x,dy=v-y,q=1/(dx*dx+dy*dy),bend=(rng()-.5)*.66,scale=Math.sqrt(q)/r;
   const bright=petal?1:level*(.69+.49*rng()),warm=rng(),side=rng()<.5?-1:1;
   const low=Math.max(2,Math.floor((Math.min(v,y)-1.4*r)*s));
   const top=Math.min(s-3,(Math.max(v,y)+1.4*r)*s);
   const left=Math.max(2,Math.floor((Math.min(u,x)-1.4*r)*s));
   const right=Math.min(s-3,(Math.max(u,x)+1.4*r)*s);
   for(let j=low;j<=top;j++)for(let k=left;k<=right;k++){
    const a=k/s-x,b=j/s-y,t=(a*dx+b*dy)*q;
    if(t<=0||t>=1)continue;
    const shape=4*t*(1-t),width=(petal?Math.sqrt(shape):.6*shape+.4*Math.sqrt(shape))*(1+.21*(t-.5));
    const f=(b*dx-a*dy)*scale-shape*bend,h=Math.abs(f);
    if(h>width)continue;
    if(petal){
     paint(k,j,255,198+53*t,108+warm*43+71*t);
     continue;
    }
    const vein=Math.abs((9+t*5-h*.92+h*h*.26)%1-.5);
    const rib=Math.max(0,1-h*11)+.32*Math.max(0,1-vein*14);
    const light=bright*(.79+.35*t+.101*side*Math.sign(f)-.074*h+.33*rib+.08*rng());
    paint(k,j,(94+36*warm)*light+rib*19,(134+23*warm)*light+rib*14,(83-15*warm)*light);
   }
  }
  const rosette=(x,y,r)=>{
   const a=rng()*tau;
   for(let k=0;k<5;k++){
    const w=a+tau*k/5;
    leaf(x,y,x+r*Math.cos(w),y+r*Math.sin(w),r*.384,1,true);
   }
   for(let j=-2;j<=2;j++)for(let k=-2;k<=2;k++)
    if(j*j+k*k<6)paint(Math.floor(x*s)+k,Math.floor(y*s)+j,231,154,38);
  };
  // Offset the growth axis of the four cutouts to break up repeated silhouettes.
  const root=.49+.07*rng();
  for(let i=0;i<9;i++){
   const a=(i%2?1:-1)*(8-i)*.167+.22*(rng()-.5);
   const x=root,y=.04+.16*rng(),u=.5+.39*Math.sin(a),v=.32+(.48+.072*rng())*Math.cos(a);
   twig(x,y,u,v,1.77);
   for(let k=0;k<10;k++){
    const t=(k+.28*rng())*.092;
    const X=x+(u-x)*t,Y=y+(v-y)*t;
    const b=a+(k%2?1:-1)*(.77+.66*rng());
    const length=.13+.095*rng();
    const end=T.MathUtils.clamp(X+length*Math.sin(b),.046,.954);
    const tip=T.MathUtils.clamp(Y+length*Math.cos(b),.055,.946);
    if(Math.hypot(end-X,tip-Y)>.05)
     leaf(X,Y,end,tip,(.038+.032*rng())*(tile===3?.81:1),.64+i*.026+.36*t);
   }
   leaf(u,v,u+.115*Math.sin(a),v+.108*Math.cos(a),.036,.95+.19*rng());
  }
  if(tile===1)rosette(.414,.603,.046);
  if(tile===2){
   rosette(.32,.61,.053);rosette(.395,.645,.037);rosette(.64,.79,.043);
  }
 }
 return mipmap(new Uint8Array(pixels.buffer),n);
}
function barkGrain(){
 const size=128,rng=random(65),pixels=new Uint8ClampedArray(size*size*4);
 for(let j=0;j<size;j++)for(let i=0;i<size;i++){
  const s=tau*i/size,t=tau*j/size;
  const u=s+.06*Math.sin(t+3*s)+.04*Math.sin(4*t-s)+.012*Math.sin(7*t+5*s);
  const fissure=Math.sin(12*u)+.34*Math.sin(18*u+t)+.43*Math.sin(37*u-t);
  const k=.95+.049*Math.sin(7*u+t)+.098*fissure-.16*Math.max(0,-.72-fissure)+.108*rng();
  pixels.set([128*k,92*k,67*k,255],4*(i+j*size));
 }
 const map=mipmap(new Uint8Array(pixels.buffer),size);
 map.wrapS=map.wrapT=T.RepeatWrapping;return map;
}

// One instance is a folded, radial whorl of six intersecting cards. The
// upper two lean across the crown, so it still has a canopy from above.
// UVs are in the base mesh for identical alpha contours in the depth pass.
function whorl(){
 const xyz=[],uv=[],normals=[],indices=[];
 const n=2;
 for(let i=0;i<6;i++){
  const angle=i*2.4,dx=Math.cos(angle),dz=Math.sin(angle);
  const tilt=[.17,.4,.23,.52,1.19,1.37][i],a=Math.cos(tilt),b=Math.sin(tilt);
  for(let y=0;y<=n;y++)for(let x=0;x<=n;x++){
   const u=x/n,v=y/n;
   const q=(2*u-1)*(.9-.07*(i%2)),h=(2*v-1)*.94;
   const fold=.14+.14*(1-q*q)+.05*Math.sin(i+v*4);
   const push=fold*a+h*b,Y=h*a-fold*b+(i>=4?.57:.01);
   const X=push*dx-q*dz,Z=push*dz+q*dx,len=Math.hypot(X,Y,Z);
   const start=xyz.length/3,up=start+n+1;
   xyz.push(X,Y,Z);normals.push(X/len,Y/len,Z/len);
   const tile=[0,1,3,2,1,3][i];
   uv.push(.5*((tile&1)+u),.5*((tile>>1)+v));
   if(x<n&&y<n)indices.push(start,start+1,up,up,start+1,up+1);
  }
 }
 const geo=new T.BufferGeometry();
 geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
 geo.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
 geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
 geo.setIndex(indices);
 return geo;
}


// Slow travelling gusts are shared by both sides of the fence. Card bases
// stay attached, while the smaller, quicker ripple is strongest at the tips.
// Pose directly in the vertex shader; instance matrices never need re-uploading.
const leafBreeze=`
 uniform float windClock,wetRoad;
 vec3 leafOffset(vec3 p){
  if(windClock<=0.)return vec3(0.);
  vec3 anchor=instanceMatrix[3].xyz;
  float phase=dot(anchor,vec3(.79,.34,.53));
  float gust=sin(windClock*1.63-phase)+.42*sin(windClock*2.62-.45*phase+.65);
  float tip=smoothstep(-.73,.89,p.y);
  float flutter=sin(windClock*4.46+phase*3.23+dot(p,vec3(.8,1.2,-.53)));
  float height=smoothstep(.03,2.2,anchor.y);
  float strength=(.009+.011*height)*(.25+.75*tip)*(1.+.33*wetRoad);
  return strength*vec3(gust+.21*tip*flutter,.12*flutter*tip,.39*gust-.22*flutter);
 }
`;

// Both views use the same masks. The house garden keeps its actual sun
// shadows. Distant street vegetation uses the village's baked lamp field.
function gardenSurface(map,sky,leaves){
 const m=new T.MeshStandardMaterial({map,alphaTest:leaves?cut:0,side:leaves?T.DoubleSide:T.FrontSide,
  roughness:.98,metalness:0,envMapIntensity:.055});
 m.customProgramCacheKey=()=>leaves?'garden-sprays-wind':'garden-twigs';
 m.onBeforeCompile=shader=>{
  if(leaves){
   shader.uniforms.windClock=sky.windClock;shader.uniforms.wetRoad=sky.wetRoad;
   // Use the same deformation for projection and for receiving garden shadows.
   // These instance transforms consist only of rotation and positive scale.
   shader.vertexShader=leafBreeze+shader.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    if(windClock>0.){
     vec3 breeze=leafOffset(position);
     mat3 basis=mat3(instanceMatrix);
     transformed+=(breeze*basis)/vec3(dot(basis[0],basis[0]),dot(basis[1],basis[1]),dot(basis[2],basis[2]));
    }`);
  }
  shader.uniforms.snow=sky.snow;shader.uniforms.lanterns=sky.lanterns;
  shader.fragmentShader='uniform float snow,lanterns;\n'+shader.fragmentShader
   .replace('#include <map_fragment>',`
    vec4 texel=texture2D(map,vMapUv);
    vec3 pigment=texel.rgb/max(texel.a,.001);
    diffuseColor*=vec4(pow(max(vec3(0.),pigment),vec3(2.2)),texel.a);`)
   .replace('#include <normal_fragment_maps>',leaves?'normal*=faceDirection;':'')
   .replace('#include <emissivemap_fragment>',`
    vec3 up=normal*mat3(viewMatrix);
    float exposure=.85+.21*up.y;
    float softCap=snow*smoothstep(.14,.87,up.y+.72*(pigment.g-.45));
    diffuseColor.rgb*=exposure;
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.82,.875,.93),softCap*.92);
    totalEmissiveRadiance+=vec3(.147,.202,.297)*diffuseColor.rgb*lanterns*exposure;
   `);
 };
 return m;
}
function villageSurface(map,sky,leaves){
 const uniforms={...sky,paintMap:{value:map},cutout:{value:leaves?cut:0}};
 const vertexShader=(leaves?leafBreeze:'')+`
  varying vec2 coord;
  varying vec3 dye,lightGain,haze;
  varying vec2 cap;
  uniform float lightness,cloud,sunset,twilight,lanterns,snow;
  uniform sampler2D gardenField;
  uniform vec3 mist,solarKey;
  void main(){
   vec4 world=modelMatrix*instanceMatrix*vec4(position,1.);
   ${leaves?'world.xyz+=leafOffset(position);':''}
   vec3 n=normalize(mat3(instanceMatrix)*normal);
   float dist=distance(world.xyz,cameraPosition);
   vec2 uvField=(world.xz-vec2(9.9,7.7))/64.+.5;
   vec4 field=texture2D(gardenField,clamp(uvField,0.,1.));
   float pool=lanterns*field.g*(.3+.7/(1.+world.y*world.y));
   float side=max(.0,dot(n,solarKey));
   float top=clamp(.5+.5*n.y,.0,1.);
   float ground=1.-smoothstep(-.14,.56,world.y);
   float light=(.48+.49*top+.21*side)*(1.-.27*ground*field.r);
   vec3 day=mix(vec3(1.065,1.014,.961),vec3(.79,.86,.91),cloud);
   vec3 night=vec3(.41,.51,.70);
   vec3 gain=mix(night,day,lightness)+vec3(.21,.11,.03)*twilight;
   gain+=pool*vec3(.95,.59,.285);
   float fog=1.-exp(-(.010+.009*cloud+.004*snow)*max(.0,dist-6.));
   lightGain=gain*light*(1.-fog);haze=mist*fog;
   dye=instanceColor;cap=vec2(n.y,.025*pool);
   coord=uv;
   gl_Position=projectionMatrix*viewMatrix*world;
  }`;
 const fragmentShader=`
  varying vec2 coord;
  varying vec3 dye,lightGain,haze;
  varying vec2 cap;
  uniform float snow,cutout;
  uniform sampler2D paintMap;
  void main(){
   vec4 pigment=texture2D(paintMap,coord);
   if(pigment.a<cutout)discard;
   vec3 brush=pigment.rgb/pigment.a;
   float petal=smoothstep(.83,.97,brush.r)*smoothstep(.36,.68,brush.b);
   vec3 color=brush*mix(dye,vec3(1.055,1.05,1.063),petal);
   float powder=snow*smoothstep(.18,.76,cap.x+.79*(brush.g-.49));
   color=mix(color,vec3(.79,.864,.91)*(.85+.29*brush.g),.97*powder);
   vec3 c=clamp(color*lightGain+haze+vec3(.84,.38,.16)*cap.y,0.,1.);
   gl_FragColor=vec4(mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c)),1.);
   #include <colorspace_fragment>
  }`;
 const m=new T.ShaderMaterial({uniforms,vertexShader,fragmentShader,
  side:leaves?T.DoubleSide:T.FrontSide,alphaTest:leaves?cut:0,toneMapped:false});
 m.map=map;
 return m;
}

const up=new T.Vector3(0,1,0),tmp=new T.Matrix4(),q=new T.Quaternion(),direction=new T.Vector3();
// Both layers share one pair of texture uploads. Releasing a street preview
// must leave the garden and any other open preview intact.
let atlas,bark,owners=0;
export function plantings(seed=891){
 const rng=random(seed),sprays=[],twigs=[];
 function cluster(x,y,z,w,h,d,c,brightness){
  const dye=new T.Color().setRGB((c>>16&255)/111,(c>>8&255)/140,(c&255)/80);
  dye.multiplyScalar(brightness*(.89+.19*rng()));
  const rotation=new T.Euler((rng()-.5)*.43,rng()*tau,(rng()-.5)*.46,'YXZ');
  tmp.compose(new T.Vector3(x,y,z),q.setFromEuler(rotation),new T.Vector3(w,h,d));
  sprays.push([tmp.clone(),dye]);
 }
 function branch(a,b,r){
  direction.subVectors(b,a);
  const h=direction.length();
  if(h<.001)return;
  q.setFromUnitVectors(up,direction.normalize());
  tmp.compose(a.clone().lerp(b,.5),q,new T.Vector3(r,h+r*.38,r));
  const dye=new T.Color().setRGB(1,.985,.928).multiplyScalar(.82+.2*rng());
  twigs.push([tmp.clone(),dye]);
 }
 function crown([x,y,z],w,h,d,c,detail=false){
  const middle=detail?.79:1;
  cluster(x,y,z,w*middle,h*middle,d*middle,c,.95);
  if(!detail||w<.18)return;
  // New shoots fan out from the centre of each border shrub, at staggered
  // heights. No repeated flat top when viewed down the length of a planter.
  const offset=rng()*tau;
  for(let i=0;i<6;i++){
   const a=offset+i*2.4,r=.42+.23*rng(),scale=.39+.25*rng();
   const dy=i===5?.58:.05+.46*rng();
   cluster(x+r*w*Math.cos(a),y+h*dy,z+r*d*Math.sin(a),w*scale,h*scale,d*scale,
    i%2?c:0x718e55,1.04+.17*dy);
  }
 }
 const point=(p,a,d,y)=>new T.Vector3(p.x+Math.cos(a)*d,p.y+y,p.z+Math.sin(a)*d);
 function tree([x,y,z],h){
  const foot=new T.Vector3(x,y,z),a=tau*rng();
  const knee=point(foot,a,.021*h,.183*h),fork=point(knee,a+1.96,.026*h,.205*h);
  const rise=point(fork,a+.93,.032*h,.126*h);
  branch(foot,knee,h*.037);branch(knee,fork,h*.026);branch(fork,rise,h*.018);
  const colors=[0x6d8958,0x778e58,0x56765a,0x88965b,0x647d4f];
  for(let i=0;i<8;i++){
   const t=i*2.4+a,central=i===7;
   const reach=central?.026:h*(.173+.074*rng());
   const dy=central?.457*h:h*(.213+.196*rng());
   // Alternate upper and lower attachments along the living trunk.
   const offset=((i*5)%8)/7;
   const joint=offset<.4?knee.clone().lerp(fork,.61+offset):fork.clone().lerp(rise,(offset-.4)/.6);
   const tip=point(fork,t,reach,dy);
   const elbow=point(joint,t+.41,.53*reach,(tip.y-joint.y)*.26);
   const arch=point(elbow,t-.34,.254*reach,(tip.y-elbow.y)*.49);
   branch(joint,elbow,h*(central?.012:.013));branch(elbow,arch,h*.009);branch(arch,tip,h*.0065);
   const tone=colors[i%colors.length];
   cluster(tip.x,tip.y,tip.z,h*.136,h*.135,h*.138,tone,.87);
   for(let j=0;j<4;j++){
    const b=t+(j-.95)*1.72+.24*rng();
    const bud=point(tip,b,h*(.082+.039*rng()),h*(-.038+.075*rng()));
    const base=arch.clone().lerp(tip,.03+.46*rng());
    const d=h*(.078+.038*rng());
    branch(base,bud,h*.0052);
    cluster(bud.x,bud.y,bud.z,d,d*(.74+.38*rng()),d,colors[(i+j)%5],1.08);
   }
  }
 }
 function mount(group,sky,garden=false){
  atlas??=botanicalAtlas();bark??=barkGrain();
  const shader=garden?gardenSurface:villageSurface;
  sky={windClock:{value:0},wetRoad:{value:0},...sky};
  function batch(name,geometry,material,instances){
   const mesh=new T.InstancedMesh(geometry,material,instances.length);
   mesh.name=name;mesh.castShadow=mesh.receiveShadow=garden;
   mesh.renderOrder=garden?1:102;mesh.raycast=()=>{};
   for(let i=0;i<instances.length;i++){
    const [matrix,color]=instances[i];mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,color);
   }
   instances.length=0;
   group.add(mesh);
   return mesh;
  }
  const trunk=batch('bark',new T.CylinderGeometry(.61,1,1,7,1,true),shader(bark,sky,false),twigs);
  const leaves=batch('foliage',whorl(),shader(atlas,sky,true),sprays);
  leaves.userData.windLeaves=true;
  owners++;
  let released=false;
  return {dispose(){
   if(released)return;
   released=true;
   for(const m of [trunk,leaves]){
    m.removeFromParent();m.dispose();m.geometry.dispose();m.material.dispose();
   }
   if(--owners===0){atlas.dispose();bark.dispose();atlas=bark=null}
  }};
 }
 return {crown,tree,mount};
}
