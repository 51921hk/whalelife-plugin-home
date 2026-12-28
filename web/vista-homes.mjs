/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
// All dimensions in metres. Each plot uses a local frame with the street
// at positive z. Both sides and the projecting wing catch oblique views.
const timber=1,stone=2,plaster=3,tile=4,brick=5,pavers=7,glass=9,light=10;
const eaves=0x715447,iron=0x4f5452,trim=0xe3ceaf,sill=0xcdb492,shadow=0x514744;
const finishes=[
 // plaster, wing, shutters, terracotta, base
 [0xe5c9a0,0xd1a47e,0x526f6a,0x9a5641,0xab8060],
 [0xd0a18a,0xe0c6ac,0x6c6958,0x885146,0x997461],
 [0xe6d8c4,0xcaa077,0x567175,0xa56649,0xac9282],
 [0xb8bda5,0xe8d9ba,0x59645f,0x6b6060,0x9e816a],
 [0xdbb284,0xe5c6aa,0x775a51,0x975338,0xb79070]
];
const rooms=[0xffc070,0xffd59a,0xf0bd8e,0xffdbac,0xc3dfeb,0xf6aa6c];

export function houses(kit,sides){
 const {box,quad,rod,crown,tree,tri,vertex}=kit;
 const chimneys=[];
 const ground=-.25;
 function face(a,b,c,color,surface){
  tri(vertex(a,color,surface),vertex(b,color,surface),vertex(c,color,surface));
 }
 let state=74671;
 const rnd=()=>((state=Math.imul(state,1664525)+1013904223>>>0)/4294967296);
 const choose=a=>a[Math.floor(rnd()*a.length)];
 // Use separate panels for each slope so the ridges and the eave returns
 // remain visible even when the roof is seen end-on.
 function roof(f,w,d,e,h,hip,clay,far){
  const a=w/2+.32,b=d/2+.37,c=a-hip;
  quad(f(-a,e-.104,-b),f(a,e-.104,-b),f(a,e-.104,b),f(-a,e-.104,b),eaves,timber,0,.67);
  for(const sign of [-1,1]){
   const z=b*sign;
   quad(f(-a,e,z),f(a,e,z),f(c,h,0),f(-c,h,0),clay,tile);
   box(f,0,e-.125,z-sign*.035,2*a,.132,.098,eaves,timber);
   if(!hip){
    face(f(a*sign,e,-b),f(a*sign,e,b),f(a*sign,h,0),trim,plaster);
   }else{
    const r=f(c*sign,h,0);
    face(f(a*sign,e,-b),f(a*sign,e,b),r,clay,tile);
    box(f,a*sign,e-.125,0,.075,.13,2*b,eaves,timber);
    if(!far)for(const k of [-1,1])rod(f(a*sign,e,b*k),r,.064,clay,tile,0,6);
   }
  }
  box(f,0,h-.036,0,2*c+.12,.106,.17,clay,tile);
  // Brick chimney with a stone shoulder, dark ventilation slit and cap.
  const x=(rnd()<.5?-1:1)*w*.32,z=d*(rnd()*.3-.18),top=h+.18+rnd()*.38;
  box(f,x,e,z,.49,top-e,.43,0xaa7459,brick);
  box(f,x,top,z,.58,.085,.51,sill,stone);
  box(f,x,top+.085,z,.4,.158,.37,shadow);
  box(f,x,top+.243,z,.62,.09,.56,clay,tile);
  // The main chimney in the first row, after rotation and lot mirroring.
  if(!far)chimneys.push(f(x,top+.333,z));
 }
 function pane(f,x,y,z,w,h,lit){
  const l=x-w/2,r=x+w/2;
  // One UV field behind the mullions. Curtains span the entire opening.
  quad(f(l,y,z),f(r,y,z),f(r,y+h,z),f(l,y+h,z),
   lit?choose(rooms):0x51646d,glass,lit?.56+rnd()*.44:0);
 }
 function windowBay(f,x,y,z,w,h,lit,style,paint){
  const detailed=style!=='side',frame=style==='french'?paint:trim;
  box(f,x,y-.08,z+.011,w+.18,h+.17,.048,shadow,timber);
  pane(f,x,y,z+.046,w,h,lit);
  for(const sign of [-1,1]){
   box(f,x+sign*(w/2+.025),y-.038,z+.065,.079,h+.092,.117,frame,timber);
  }
  box(f,x,y+h-.012,z+.061,w+.17,.09,.12,frame,timber);
  box(f,x,y-.079,z+.081,w+.34,.092,.248,sill,stone);
  box(f,x,y,z+.066,.046,h,.054,frame,timber);
  if(!detailed)return;
  box(f,x,y+h*.742,z+.072,w,.043,.057,frame,timber);
  box(f,x,y+h+.08,z+.053,w+.32,.094,.183,trim,stone);
  if(style==='shutter')for(const sign of [-1,1]){
   const u=x+sign*(w/2+.319);
   box(f,u,y,z+.072,.42,h,.056,paint,timber);
   box(f,u,y+.09,z+.105,.315,h-.18,.022,0x474c45,timber);
   for(let k=1;k<7;k++)box(f,u,y+(k-.21)*h/7,z+.128,.313,.096,.048,paint,timber);
  }
  if(style==='flower'){
   box(f,x,y-.162,z+.23,w+.12,.21,.23,0xae684b,stone);
   box(f,x,y-.005,z+.23,w+.16,.05,.27,0xd08964,stone);
   for(let i=-3;i<=3;i++){
    const u=x+i*w/7;
    crown(f(u,y+.085,z+.24),.153,.124,.121,choose([0x89a05e,0x668658,0x607956]));
    crown(f(u+.04,y+.19+rnd()*.04,z+.27),.072,.066,.077,choose([0xf4d8ad,0xca735b,0xe59984]));
   }
  }
 }
 function balcony(f,x,y,z,paint){
  box(f,x,y-.185,z+.518,2.98,.21,1.06,sill,stone);
  box(f,x,y-.061,z+.525,3.056,.081,1.125,trim,stone);
  for(const sign of [-1,1]){
   const u=x+1.39*sign;
   box(f,u,y+.13,z+.52,.04,.044,1.0,iron);
   for(let i=1;i<=4;i++)box(f,u,y,z+i*.2,.032,.94,.032,iron);
   box(f,u,y+.918,z+.51,.093,.074,1.05,paint,timber);
   const b=x+1.12*sign;
   rod(f(b,y-.755,z+.045),f(b,y-.155,z+.86),.063,eaves,timber,0,5);
  }
  for(let i=-8;i<=8;i++){
   const thick=i%4===0?.056:.027;
   box(f,x+i*.174,y,z+1.019,thick,.95,thick,iron);
  }
  box(f,x,y+.905,z+1.019,2.888,.087,.107,paint,timber);
  box(f,x,y+.715,z+1.019,2.79,.033,.041,iron);
  box(f,x,y+.133,z+1.019,2.79,.041,.043,iron);
 }
 function entrance(f,x,z,clay,paint){
  box(f,x,ground,z+.37,1.82,.239,.79,sill,stone);
  box(f,x,ground,z+.26,1.62,.305,.56,trim,stone);
  box(f,x,.048,z+.056,1.32,2.34,.121,trim,stone);
  box(f,x,.048,z+.123,1.142,2.222,.048,eaves,timber);
  box(f,x,.085,z+.155,.98,2.107,.042,paint,timber);
  for(const k of [-1,1]){
   box(f,x+.22*k,.215,z+.179,.366,.718,.035,shadow,timber);
   pane(f,x+.22*k,1.165,z+.183,.354,.886,true);
  }
  box(f,x+.376,.96,z+.228,.143,.038,.109,0xc49b5c);
  for(const k of [-1,1]){
   const u=x+k*.90;
   rod(f(u,1.938,z+.06),f(u,2.42,z+.821),.057,eaves,timber,0,5);
   box(f,u,2.392,z+.445,.092,.109,.86,eaves,timber);
  }
  box(f,x,2.39,z+.943,2.37,.107,.19,eaves,timber);
  quad(f(x-1.2,2.486,z+1.06),f(x+1.2,2.486,z+1.06),f(x+1.2,2.87,z),f(x-1.2,2.87,z),clay,tile);
  box(f,x-.912,1.58,z+.102,.163,.274,.153,0xffc586,light,.86);
  box(f,x-.912,1.85,z+.108,.246,.071,.22,iron);
 }
 function forecourt(f,entry,depth,w,gate,paint){
  const z=depth-14.99;
  box(f,gate,ground,(z+entry)/2,1.48,.124,z-entry+.49,0xcdbeab,pavers);
  kit.light(f(gate-.91,0,entry+.19),1.72);
  for(const sign of [-1,1]){
   const post=gate+sign*.833,edge=sign*w/2;
   const len=Math.abs(post-edge);
   box(f,post,ground,z,.327,1.313,.31,0xb89c83,brick);
   box(f,post,1.04,z,.4,.088,.392,trim,stone);
   box(f,(post+edge)/2,ground,z,len,.866,.205,0xb69f87,brick);
   box(f,(post+edge)/2,.614,z,len+.038,.108,.272,trim,stone);
   for(let i=.43;i<len-.11;i+=.61){
    const h=.31+rnd()*.265;
    crown(f(post+sign*i,.45,z-.535),.46,h+.03,.44,choose([0x687d57,0x859963,0x768662]));
   }
  }
  // A small gate with visible air between the boards.
  for(let k=-4;k<=4;k++)
   box(f,gate+k*.145,-.115,z,.113,.802+.133*(1-k*k/16),.073,paint,timber);
  box(f,gate,.492,z-.061,1.295,.077,.063,eaves,timber);
  tree(f,-Math.sign(gate)*(w/2-.816),z-1.349,2.67+1.48*rnd());
 }
 function villa(base,x,lot,index,mirror){
  const depth=18.29+rnd()*1.67+(index%4===0?1.18:0);
  const f=(u,y,z=0)=>base(x+mirror*u,y,z-depth);
  const w=lot*.67+rnd()*.62,d=6.07+.84*rnd();
  const eave=5.61+rnd()*.53+(index%3===1?.55:0),storey=2.94+rnd()*.124;
  const [wall,wing,shutters,clay,sock]=finishes[index%finishes.length];
  const bayWidth=w*.484,a=(w-bayWidth)/2,b=-bayWidth/2;
  const lip=1.44;
  const balconyFront=index%3!==1,door=balconyFront?b:a;
  box(f,0,ground,-d/2,w,eave-ground,d,wall,plaster);
  box(f,0,ground,-d/2,w+.07,.49,d+.079,sock,stone);
  box(f,0,storey-.176,-d/2,w+.084,.107,d+.092,trim,stone);
  box(f,0,eave-.265,-d/2,w+.14,.19,d+.18,trim,plaster);
  roof((u,y,z)=>f(u,y,z-d/2),w,d,eave,eave+1.63+rnd()*.437,index%4?1.44:0,clay,false);
  // Offset bay under its own transverse gable. Its roof reaches through
  // the main slope and terminates inside the taller main ridge.
  const top=eave-.263+.411*rnd();
  box(f,a,ground,lip/2-.038,bayWidth,top-ground,lip+.104,wing,index%3===0?brick:plaster);
  box(f,a,ground,lip/2,bayWidth+.078,.57,lip+.095,sock,stone);
  box(f,a,storey-.18,lip/2,bayWidth+.086,.115,lip+.08,trim,plaster);
  if(index%3===2){
   roof((u,y,z)=>f(a+u,y,z+lip-1.46),bayWidth,2.92,top,top+.961,1.19,clay,true);
  }else{
   const hw=bayWidth/2+.25,peak=top+1.16;
   face(f(a-hw,top,lip),f(a+hw,top,lip),f(a,peak,lip),wing,plaster);
   for(const k of [-1,1]){
    const u=a+k*hw;
    quad(f(u,top,lip+.34),f(u,top,-2.56),f(a,peak,-2.56),f(a,peak,lip+.34),clay,tile);
    box(f,u,top-.113,lip/2,.084,.115,lip+.685,eaves,timber);
    rod(f(u,top,lip+.34),f(a,peak,lip+.34),.086,trim,timber,0,5);
   }
   box(f,a,peak-.025,(lip+.34-2.56)/2,.135,.093,lip+.34+2.56,clay,tile);
   box(f,a,top-.102,lip+.024,bayWidth+.184,.124,.163,trim,stone);
   if(index%2===0){
    // Painted bargeboard truss and short king post above the attic vent.
    box(f,a,top-.054,lip+.145,bayWidth+.112,.121,.084,shutters,timber);
    box(f,a,top+.53,lip+.149,.12,.583,.096,shutters,timber);
    for(const k of [-1,1])rod(f(a+k*1.23,top,lip+.15),f(a,top+.87,lip+.15),.064,shutters,1,0,5);
   }
   box(f,a,top+.15,lip+.045,.579,.391,.087,shadow,timber);
   for(let i=0;i<3;i++)box(f,a,top+.16+i*.13,lip+.101,.562,.054,.062,shutters,timber);
  }
  for(const [u,z] of [[a,lip],[b,0]]){
   if(u===door){
    entrance(f,u,z,clay,shutters);
    windowBay(f,u,storey+.805,z,1.382,1.39,rnd()<.41,'shutter',shutters);
    if(index%4!==1){
     // Scalloped canvas sunshade, fastened below the lintel.
     const y=storey+2.28,span=1.96/11;
     for(let j=0;j<11;j++){
      const x=u-.98+j*span,p=j%2?0xf4e2bd:(index%2?0x98644c:0x647e72);
      quad(f(x,y,z+.15),f(x+span,y,z+.15),f(x+span,y-.29,z+.69),f(x,y-.29,z+.69),p);
      quad(f(x,y-.29,z+.69),f(x+span,y-.29,z+.69),f(x+span,y-.412,z+.69),f(x,y-.412,z+.69),p);
      face(f(x,y-.412,z+.69),f(x+span,y-.412,z+.69),f(x+span*.5,y-.443,z+.69),p,0);
     }
     for(const k of [-1,1])rod(f(u+.953*k,y-.72,z+.15),f(u+.953*k,y-.29,z+.687),.018,iron);
    }
   }else{
    balcony(f,u,storey,z,shutters);
    windowBay(f,u,storey+.062,z,1.79,2.104,true,'french',shutters);
    windowBay(f,u,.84,z,1.941,1.47,rnd()<.68,'flower',shutters);
   }
  }
  for(const k of [-1,1]){
   const side=(u,y,z)=>f(k*(w/2+z),y,-d/2+u);
   for(const h of [.92,storey+.83])for(const u of [-1.44,1.44])
    windowBay(side,u,h,0,1.069,1.286,rnd()<.39,'side',shutters);
   const p=k*(w/2+.063),z=k<0?.056:lip+.095;
   rod(f(p,-.14,z),f(p,eave-.1,z),.051,0x756555);
   for(const h of [.332,2.666,4.862])box(f,p,h,z,.119,.056,.134,iron);
  }
  forecourt(f,door===a?lip:0,depth,lot-.238,door,shutters);
 }
 // The next lane reads mostly as rooflines between the foreground houses.
 // Keep three-dimensional walkouts and casements, omit the small fittings.
 function beyond(base,x,index){
  const v=-29.2-rnd()*3.55,w=5.415+rnd()*.95,d=5.2;
  const f=(u,y,z=0)=>base(x+u,y,v+z);
  const [wall,wing,paint,clay]=finishes[index%finishes.length];
  const eave=6.09+rnd()*1.808;
  box(f,0,ground,-d/2,w,eave-ground,d,wall,plaster);
  box(f,-1.304,ground,.329,2.45,eave-ground,.697,wing,plaster);
  roof((u,y,z)=>f(u,y,z-d/2+.425),w,d+.873,eave,eave+1.68,1.46,clay,true);
  for(const [u,z] of [[-1.32,.689],[1.18,0]]){
   for(const h of [.844,eave-2.282]){
    pane(f,u,h,z+.024,1.346,1.348,rnd()<.54);
    box(f,u,h,z+.059,.055,1.383,.064,paint,timber);
    box(f,u,h-.109,z+.064,1.546,.106,.215,trim,stone);
   }
  }
  const y=eave-2.483;
  box(f,-1.32,y,1.107,2.398,.14,.888,sill,stone);
  box(f,-1.32,y+.891,1.501,2.39,.08,.067,paint,timber);
  for(let k=-3;k<=3;k++)box(f,-1.32+k*.375,y+.13,1.5,.063,.762,.068,paint,timber);
  box(f,1.18,2.473,.424,2.032,.16,.889,clay,tile);
  box(f,0,ground,2.473,w,.964,.232,trim,stone);
 }
 let serial=0;
 for(const {side,length,f} of sides){
  const count=length>22?5:4,pitch=(length+25.6)/count;
  for(let j=0;j<count;j++){
   const x=(j-(count-1)*.5)*pitch;
   const mirror=(j%2===0)===(side==='south'||side==='west')?1:-1;
   villa(f,x,pitch,serial++,mirror);
  }
  const n=length>22?9:8,step=(length+53.6)/n;
  for(let j=0;j<n;j++)beyond(f,(j-(n-1)*.5)*step,serial+j);
 }
 return chimneys;
}
