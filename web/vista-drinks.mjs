/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import * as T from './vendor/three.mjs';
import {dispenser} from './vending.mjs';
import {drinks} from './drink-menu.mjs';

// Display order and colours also identify the can in the pickup hatch.
const labelInk=['#f5ca8c','#fff3b7','#fff2c4','#fceacc','#ffddda','#e87922','#ffffff','#fcd651'];
const order=[[4,5,7,6,4,6,5,7],[0,3,4,2,1,0,2,3],[1,2,0,4,3,1,3,0]];
const labels=[2,2,1020,137],poster=[2,414,630,264],payment=[648,420,369,238],hatch=[648,667,369,57];
const side=[2,692,431,329],coin=[454,698,176,141];

// One local 1024² atlas for every decal, label, luminous sign and menu strip.
// Redraw only on a new scene. The artwork and text never depend on user data.
function typography(){
 const canvas=document.createElement('canvas');canvas.width=canvas.height=1024;
 const c=canvas.getContext('2d');
 const rect=(x,y,w,h,color,r=0)=>{
  c.fillStyle=color;
  if(!r)c.fillRect(x,y,w,h);
  else {c.beginPath();c.roundRect(x,y,w,h,r);c.fill()}
 };
 const oval=(x,y,w,h,col,a=0)=>{
  c.beginPath();c.ellipse(x,y,w,h,a,0,Math.PI*2);c.fillStyle=col;c.fill();
 };
 const word=(s,x,y,px,col,weight=700)=>{
  c.fillStyle=col;c.textAlign='center';c.textBaseline='middle';
  c.font=weight+' '+px+'px "Microsoft YaHei",sans-serif';c.fillText(s,x,y);
 };
 const wave=(x,y,w,a,col)=>{
  c.fillStyle=col;c.beginPath();c.moveTo(x,y+a*2);
  c.bezierCurveTo(x+.32*w,y-2*a,x+.63*w,y+2.5*a,x+w,y);c.lineTo(x+w,y+a*4);c.lineTo(x,y+a*4);c.fill();
 };
 const teal='#146362',paper='#fff5db',ink='#153e44';
 const scenery=([x,y,w,h])=>{
  c.save();c.translate(x,y);c.scale(w/630,h/264);c.beginPath();c.rect(0,0,630,264);c.clip();
  const sky=c.createLinearGradient(0,0,0,211);
  sky.addColorStop(0,'#78c8cc');sky.addColorStop(1,'#fce6bc');rect(0,0,630,264,sky);
  oval(444,121,81,81,'#ffd093');oval(444,121,70,70,'#fc9e6b');
  for(const [x,y,w] of [[321,93,70],[367,108,93],[561,59,90],[592,72,62],[67,80,88]])rect(x-w/2,y,w,6,paper,3);
  for(const [x,y] of [[289,59],[321,44],[267,88]]){
   oval(x-4,y,6,1.7,ink,.5);oval(x+5,y,6,1.7,ink,-.5);
  }
  wave(0,108,630,31,'#66969d');wave(0,136,630,35,teal);
  rect(0,170,630,120,'#369da9');
  for(let j=0;j<18;j++)rect(356+47*Math.sin(j*4),171+j*5,86+35*Math.cos(j),3,'#fbe4ac',1);
  wave(-90,177,752,20,'#236e82');wave(-49,211,704,14,'#b4e5d6');
  wave(0,218,718,14,ink);
  c.restore();
 };
 scenery(poster);scenery(side);
 rect(0,0,1024,142,paper);
 for(let j=0;j<3;j++)wave(0,92+j*9,1024,14,['#a0dcd1','#58b5b8',teal][j]);
 oval(91,61,49,48,teal);oval(92,72,36,16,paper);
 oval(65,52,17,7,paper,.6);oval(60,57,16,5,paper,-.12);oval(111,71,3,3,ink);
 for(let j=-1;j<2;j++)oval(108+j*11,41+Math.abs(j)*6,3,8,paper,-j*.48);
 word('鲸 町 饮 品',334,61,66,teal,900);
 word('K U J I R A',649,60,34,teal,800);
 rect(764,29,4,63,'#cebd90');
 word('COLD',833,62,34,'#2d8fa5');word('+',899,62,23,teal);word('HOT',959,62,34,'#da734c');
 for(const [i,{id,name,color:col,hot}] of drinks.entries()){
  const en=id.toUpperCase(),sun=labelInk[i];
  const x=i*128;
  rect(x,153,128,194,col);
  oval(x+64,204,40,38,sun);
  if(i===0||i===6){
   oval(x+63,205,22,29,'#784331',.6);oval(x+63,205,4,27,sun,.6);
  }else{
   oval(x+64,209,24,23,col);oval(x+72,186,11,5,'#477340',-.45);
   oval(x+55,201,6,3,paper,-.72);
  }
  rect(x,250,128,47,paper);
  word(name,x+64,274,Math.min(25,112/name.length),ink,800);
  word(en,x+64,322,20,i===5||i===3?ink:'#ffffff');
  rect(x,355,128,49,hot?'#ffcead':'#c2e9ee');
  word(name,x+64,380,Math.min(24,112/name.length),hot?'#803e27':'#185565');
 }
 word('海  岸  日  和',174,503,42,ink,800);word('B Y   T H E   S E A',174,548,19,ink);
 word('鲸町',100,775,60,ink,900);
 rect(646,418,374,246,ink);rect(664,442,147,91,'#86dad1',10);
 word('欢迎选购',738,488,29,ink);
 rect(681,556,267,86,'#284c53',12);
 word('IC',732,602,44,'#a4dfcd',800);
 for(let j=0;j<4;j++){
  c.beginPath();c.arc(807,602,j*14+15,-.62,.62);c.lineWidth=6;c.strokeStyle=paper;c.stroke();
 }
 rect(646,665,373,63,ink);
 word('▼    取 饮 口    ▼',832,697,38,paper);
 rect(450,697,182,144,ink);
 word('找零',542,776,42,paper);
 const atlas=new T.CanvasTexture(canvas);
 atlas.flipY=false;atlas.anisotropy=4;
 return atlas;
}

// Build the cabinet into one buffer. Positive Z faces the player. Side lamps,
// chamfered rims and tray lips get actual depth even at grazing angles.
function builder(){
 const pos=[],paint=[],uv=[],indices=[];
 function point(p,c,e,u=0,v=0){
  pos.push(...p);paint.push(c>>16&255,c>>8&255,c&255,Math.round(e*255));uv.push(u/1024,v/1024);
 }
 function panel(a,b,d,f,c,e=0,map){
  const [x,y,w,h]=map||[0,0,0,0],i=pos.length/3;
  point(a,c,e,x,y+h);point(b,c,e,x+w,y+h);point(d,c,e,x+w,y);point(f,c,e,x,y);
  indices.push(i,i+1,i+2,i,i+2,i+3);
 }
 function face(x,y,z,w,h,c,e=0,map){
  panel([x-w/2,y,z],[x+w/2,y,z],[x+w/2,y+h,z],[x-w/2,y+h,z],c,e,map);
 }
 function block(x,y,z,w,h,depth,c,e=0,r=.005){
  const X=w*.5,Y=h*.5,R=Math.min(X,Y,r),outline=[];
  for(let j=0;j<4;j++)for(let i=0;i<=3;i++){
   const t=Math.PI/2*(j+i/3);
   outline.push([x+(j===0||j===3?1:-1)*(X-R)+R*Math.cos(t),y+Y+(j<2?1:-1)*(Y-R)+R*Math.sin(t)]);
  }
  const first=pos.length/3;
  point([x,y+Y,z],c,e);
  for(const [a,b] of outline)point([a,b,z],c,e);
  for(let i=0;i<outline.length;i++){
   const j=(i+1)%outline.length;
   indices.push(first,first+i+1,first+j+1);
   panel([...outline[i],z-depth],[...outline[j],z-depth],[...outline[j],z],[...outline[i],z],c,e);
  }
 }
 function geometry(){
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('pigment',new T.Uint8BufferAttribute(paint,4,true));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setIndex(indices);
  return g;
 }
 return {point,panel,face,block,geometry,indices};
}
function cabinet(){
 const {face,panel,block,geometry}=builder(),ivory=0xeee5d3,teal=0x286564,bronze=0xb9874e,ink=0x253438,steel=0xb3babc;
 // Shell, feet and a small overhanging cap.
 for(const x of [-.44,.44])block(x,.057,.317,.14,.105,.66,ink);
 block(0,.125,.33,1.18,1.928,.733,teal,.06,.062);
 face(0,.193,-.404,1.17,1.798,teal,.04);
 block(0,.142,.34,1.157,1.894,.02,ivory,.18,.05);
 block(0,.166,.356,1.125,1.83,.019,teal,.15,.037);
 block(0,2.004,.459,1.21,.068,.877,teal,.13,.031);
 block(0,2.002,.457,1.179,.013,.82,bronze,.27);
 // Sign and lights. Shadowed inner lining leaves a real gap behind the glass.
 block(0,1.811,.391,1.10,.185,.037,ink,.12,.026);
 block(0,1.818,.399,1.087,.169,.012,ivory,.80,.022);
 face(0,1.828,.401,1.053,.144,ivory,.86,labels);
 block(0,.828,.37,1.086,.986,.022,bronze,.38,.033);
 block(0,.837,.376,1.066,.966,.015,ink,.052,.028);
 face(0,.854,.378,1.028,.939,0xb5d8d7,.63);
 for(const s of [-1,1]){
  block(s*.524,.852,.487,.024,.942,.115,ivory,.39);
  block(s*.51,.854,.458,.006,.938,.04,0xfff5e4,.94);
 }
 for(let j=0;j<3;j++){
  const y=.857+j*.312;
  block(0,y,.482,1.02,.082,.102,ink,.28);
  block(0,y+.079,.473,1.02,.012,.101,0x9eacac,.36);
  block(0,y+.300,.475,1.02,.011,.10,0xfff5d7,.96);
  for(let i=0;i<8;i++){
   const k=order[j][i],x=(i-3.5)*.126;
   face(x,y+.044,.483,.115,.033,ivory,.79,[k*128+2,357,124,45]);
   block(x,y+.009,.488,.089,.031,.012,0x0d1b24,.04,.015);
   block(x,y+.014,.492,.078,.023,.009,drinks[k].hot?0xff9a5c:0x5fd5f0,.83,.011);
   face(x,y+.027,.493,.055,.004,0xffffff,.86);
  }
 }
 block(0,.813,.475,1.093,.036,.123,teal,.18,.012);
 block(0,1.792,.489,1.094,.032,.143,teal,.20,.014);
 // Seasonal artwork, contactless reader and coin receiver.
 block(-.179,.529,.38,.722,.271,.03,ivory,.5,.022);
 face(-.179,.54,.381,.69,.248,ivory,.52,poster);
 block(.358,.514,.389,.341,.288,.039,steel,.34,.027);
 block(.358,.529,.405,.311,.257,.025,ink,.24,.015);
 face(.358,.537,.408,.296,.23,ivory,.68,payment);
 block(.428,.643,.429,.104,.119,.023,steel,.26,.052);
 block(.428,.657,.434,.083,.091,.011,0x5b6261,.2,.041);
 block(.428,.671,.435,.012,.063,.005,0x15191c,.03);
 block(.476,.625,.451,.039,.083,.018,0xecac55,.41,.013);
 // Parcel bay with depth, rim light and separate hinged glazing.
 block(-.179,.219,.368,.718,.288,.016,ink,.07,.035);
 face(-.179,.247,.37,.651,.228,0x102026,.064);
 for(const s of [-1,1])block(-.179+s*.337,.25,.44,.029,.213,.08,0x617573,.14);
 block(-.179,.234,.441,.682,.023,.079,steel,.19);
 block(-.179,.456,.448,.689,.041,.083,ink,.14,.014);
 face(-.179,.459,.45,.238,.036,ivory,.81,hatch);
 block(-.179,.447,.436,.615,.009,.068,0xffdda2,.85);
 block(.354,.302,.395,.209,.156,.046,ink,.14,.027);
 face(.354,.391,.396,.063,.052,ivory,.69,coin);
 block(.354,.313,.422,.185,.079,.028,steel,.23,.019);
 block(.354,.327,.431,.142,.048,.019,0x262e32,.11,.014);
 for(const s of [-1,1]){
  const x=.591*s;
  panel([x,1.123,.245*s],[x,1.123,-.269*s],[x,1.529,-.269*s],[x,1.529,.245*s],ivory,.37,side);
  for(let j=0;j<2;j++){
   const z=j?.145:-.169;
   for(let i=0;i<12;i++){
    const y=.26+i*.029;
    panel([x,y,z-.116],[x,y,z+.116],[x,y+.019,z+.116],[x,y+.019,z-.116],ink,.06);
    panel([x,y+.019,z-.117],[x,y+.019,z+.117],[x+.009*s,y+.008,z+.117],[x+.009*s,y+.008,z-.117],0x5a9391,.17);
   }
  }
 }
 return geometry();
}

function bottles(){
 const {point,geometry,indices}=builder();
 // Every row reuses the same lathed shell. The instance carries its flavour,
 // neck taper and cap height. Shared rings do not smear the metal lip into ink.
 const profile=[[0,.73],[.006,.94],[.015,1],[.023,1],[.129,1],[.134,.992],[.147,.936],[.158,.908],[.163,.93],[.169,.93],[.17,.01]];
 const n=16,colors=[0x636a68,0xc7d0c8,0xe0ddd2,0xffffff,0xe3ddd1,0xe6e2dc,0x8c9a96,0xc6c9b9,0xe5e6db,0xa2aea8];
 for(let j=0;j<colors.length;j++){
  const first=j*(n+1)*2;
  for(let i=0;i<=n;i++){
   const t=(i/n-.5)*2*Math.PI;
   for(let k=0;k<=1;k++){
    const [y,r]=profile[j+k],p=[.041*r*Math.sin(t),y,.041*r*Math.cos(t)];
    if(j===3)point(p,colors[j],.97,64+59*Math.sin(t),k?155:344);
    else point(p,colors[j],.67);
   }
   if(i<n){
    const v=first+i*2;
    indices.push(v,v+1,v+2,v+1,v+3,v+2);
   }
  }
 }
 const params=order.flatMap(row=>row.flatMap(id=>[id,Number([1,3,4,7].includes(id))]));
 const g=geometry();
 g.setAttribute('flavour',new T.InstancedBufferAttribute(new Float32Array(params),2));
 return g;
}
function panes(){
 const {face,geometry}=builder();
 for(let j=0;j<3;j++)face(0,.943+j*.312,.47,1.022,.215,0xffffff,.05,[0,0,1024,1024]);
 face(-.179,.257,.438,.642,.188,0xffffff,.25,[0,0,1024,1024]);
 return geometry();
}
const vertexShader=`
 attribute vec4 pigment;
 varying vec4 tint;
 varying vec2 ink;
 varying vec3 ray;
 varying vec3 local;
 #ifdef USE_INSTANCING
 attribute vec2 flavour;
 #endif
 void main(){
  tint=pigment;
  ink=uv;
  vec4 p=vec4(position,1.);
  #ifdef USE_INSTANCING
   if(ink.y>0.)ink.x+=flavour.x*.125;
   float neck=flavour.y*smoothstep(.128,.157,p.y);
   p.xz*=1.-.54*neck;
   p.y+=.032*neck;
   p=instanceMatrix*p;
  #endif
  local=p.xyz;
  vec4 world=modelMatrix*p;
  ray=world.xyz-cameraPosition;
  gl_Position=projectionMatrix*viewMatrix*world;
 }`;
const fragmentShader=`
 uniform sampler2D art;
 uniform float lightness,cloud,lanterns,delivery,index,height;
 uniform vec3 mist,drinkTint;
 varying vec4 tint;
 varying vec2 ink;
 varying vec3 ray;
 varying vec3 local;
 void main(){
  vec3 n=normalize(cross(dFdx(ray),dFdy(ray)));
  vec3 eye=normalize(ray);
  float edge=1.-abs(dot(n,eye));
  float shine=smoothstep(.38,.98,n.y);
  vec3 paint=tint.rgb;
  float alpha=1.;
  #ifdef HATCH
   // Gently reflective panes above, a translucent flap over the collecting tray below.
   float glass=ink.x-.22*ink.y+.07*eye.x;
   float stripe=1.-smoothstep(.095,.112,abs(glass-.26));
   stripe+=.57*(1.-smoothstep(.023,.038,abs(glass-.45)));
   paint=mix(vec3(.43,.73,.83),vec3(.96,.99,1.),stripe);
   alpha=.042+.42*edge*edge+.105*stripe+.09*smoothstep(.91,1.,ink.y);
   if(tint.a>.2){
    float glint=1.-smoothstep(.03,.28,abs(ink.y-.94));
    float radiance=1.-smoothstep(.14,.74,distance(ink,vec2(.5,.89)));
    paint=mix(vec3(.28,.43,.49)+.21*glint,drinkTint*.31+vec3(.87,.74,.53),delivery);
    alpha=.24+.21*glint+.56*delivery*radiance;
    // A rolling can disappears behind the opal hatch as it closes. Reuse
    // the chosen flavour's label; no per-sale meshes, textures or timers.
    if(delivery>.001){
     vec2 roll=(ink-vec2(.49,.64-height))*vec2(3.65,2.2);
     float edgeX=abs(roll.x);
     float edgeY=abs(roll.y+.12*roll.x);
     float can=1.-smoothstep(.44,.48,max(edgeX,edgeY)+.04*smoothstep(.37,.49,edgeX));
     vec2 label=vec2(64.+128.*index+119.*(roll.y+.12*roll.x),247.-256.*roll.x)/1024.;
     vec3 liquid=texture2D(art,label).rgb;
     liquid=mix(liquid,vec3(.86,.84,.75),smoothstep(.34,.37,edgeX))*(1.04-edgeY*.79);
     liquid+=.175*(1.-smoothstep(.007,.07,abs(roll.y+.14)));
     paint=mix(paint,liquid,can);
     alpha=mix(alpha,.99,can*delivery);
    }
   }
  #else
   // Preserve the printed inks under warm shop lighting and a cool evening sky.
   if(ink.y>0.)paint=texture2D(art,ink).rgb;
   float headlight=smoothstep(.36,1.,-n.z);
   vec3 cool=vec3(.42,.52,.63)+.11*headlight;
   vec3 warm=vec3(1.05,1.015,.97)-cloud*vec3(.125,.065,.02);
   vec3 tone=mix(cool,warm,lightness);
   vec3 diffuse=paint*tone*(.79+.23*headlight+.15*n.y);
   float rim=.068*edge*edge+.046*shine;
   #ifdef USE_INSTANCING
    float side=abs(n.x);
    float stripe=1.-smoothstep(.01,.27,abs(n.x-.56));
    paint=paint*(1.065-.34*side*side)+.095*stripe;
   #else
    // The display has three backlit wells, frame shadows and narrow lamps.
    if(abs(local.x)<.51&&local.y>.85&&local.y<1.79){
     float row=fract((local.y-.857)/.312);
     float column=abs(fract(local.x/.126)-.5);
     float penumbra=1.-smoothstep(.12,.46,column);
     paint*=.92+.19*row-.13*penumbra-.07*smoothstep(.45,.51,abs(local.x));
     paint+=vec3(.12,.115,.084)*smoothstep(.53,.99,row);
    }
    float baffle=1.-smoothstep(.0,.045,.814-local.y);
    if(local.y<.814) paint*=1.-.23*baffle;
    if(local.y>1.818)paint*=1.-.13*smoothstep(1.949,2.,local.y);
    if(local.y<.235) paint*=.82;
   #endif
   vec3 opal=paint*vec3(1.054,1.024,.985);
   paint=mix(diffuse,opal,tint.a*(.65+.35*lanterns)) + rim;
   float glimmer=1.-smoothstep(.0,.26,abs(eye.x-.38));
   paint+=.034*glimmer*headlight;
   paint+=.077*headlight*lanterns*vec3(.99,.75,.44);
  #endif
  paint=mix(paint,mist,1.-exp(-(.01+.009*cloud)*max(0.,length(ray)-6.)));
  paint=clamp(paint,0.,1.);
  gl_FragColor=vec4(mix(paint/12.92,pow((paint+.055)/1.055,vec3(2.4)),step(.04045,paint)),alpha);
  #include <colorspace_fragment>
 }`;

export function drinkStand(parent,rig,render,art=typography(),bus=globalThis){
 const group=new T.Group();
 group.name='Corner drinks';group.position.set(dispenser.x,-.122,dispenser.z);
 group.rotation.y=Math.PI;
 const uniforms={lightness:rig.lightness,cloud:rig.cloud,lanterns:rig.lanterns,mist:rig.mist,
  index:{value:0},height:{value:0},delivery:{value:0},drinkTint:{value:new T.Vector3()},art:{value:art}};
 const base={uniforms,vertexShader,fragmentShader,side:T.DoubleSide,toneMapped:false};
 const steel=new T.ShaderMaterial(base);
 const clear=new T.ShaderMaterial({...base,defines:{HATCH:1},depthWrite:false,transparent:true});
 clear.forceSinglePass=true;
 const body=new T.Mesh(cabinet(),steel),shelf=new T.InstancedMesh(bottles(),steel,24),glass=new T.Mesh(panes(),clear);
 const matrix=new T.Matrix4();
 for(let j=0;j<3;j++)for(let i=0;i<8;i++)
  shelf.setMatrixAt(j*8+i,matrix.makeTranslation((i-3.5)*.126,.95+j*.312,.424));
 for(const child of [body,shelf,glass]){
  child.raycast=()=>{};child.renderOrder=100;group.add(child);
 }
 parent.add(group);
 let start=-Infinity;
 function dispense(event){
  const item=drinks.find(row=>row.id===event.detail?.id);
  if(!item)return;
  const rgb=parseInt(item.color.slice(1),16);
  uniforms.drinkTint.value.set(rgb>>16,rgb>>8&255,rgb&255).multiplyScalar(1/255);
  uniforms.index.value=drinks.indexOf(item);
  start=performance.now()*.001;render();
 }
 bus.addEventListener?.('home:dispense',dispense);
 return {
  tick(seconds,reduced){
   if(start===-Infinity)return;
   const t=Math.max(0,seconds-start);
   uniforms.delivery.value=(reduced?1:T.MathUtils.smoothstep(t,0,.15))*(1-T.MathUtils.smoothstep(t,1.6,2.3));
   uniforms.height.value=reduced?0:(1-T.MathUtils.smoothstep(t,0,.33))*.64 + .09*Math.max(0,1-Math.abs(t-.39)/.07);
   if(t>=2.3)start=-Infinity;
  },
  dispose(){
   bus.removeEventListener?.('home:dispense',dispense);
   group.removeFromParent();
   for(const child of group.children)child.geometry.dispose();
   shelf.dispose();steel.dispose();clear.dispose();art.dispose();
  }
 };
}
