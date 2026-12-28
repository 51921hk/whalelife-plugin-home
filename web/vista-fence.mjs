/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
// The fence follows the square street lot, beyond the rounded walkable plinth.
// Coordinates are in the local tangent/right, up, inward frame of each edge.
export function fence(kit,sides){
 const {frame,box,quad,rod,light}=kit;
 const stone=0xb7a48b,cream=0xdbc6a8,oak=0x976641,cedar=0xaf7e51,iron=0x433c3a,bronze=0x725543,brass=0xb58955;
 let seed=357;
 const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 // Four chamfered planes. The cap overhangs the recessed shadow course.
 function hip(f,u,y,v,w,t,h,tint,mat){
  const ring=(r,b)=>[f(u-r,b,v+r),f(u+r,b,v+r),f(u+r,b,v-r),f(u-r,b,v-r)];
  const a=ring(w/2,y),b=ring(t/2,y+h);
  for(let k=0;k<4;k++)quad(a[k],a[(k+1)%4],b[(k+1)%4],b[k],tint,mat,0,[.88,.95,1,.84][k]);
  quad(...b,tint,mat);
 }
 function lantern(f,u,y,v){
  const size=1,w=.168;
  const layer=(dy,span,h,color,mat=0,glow=0)=>box(f,u,y+dy*size,v,span*size,h*size,span*size,color,mat,glow);
  layer(0,.205,.036,iron);layer(.035,.18,.019,brass);
  layer(.053,.162,.192,0xffd79c,10,.96);
  for(const a of [-.5,.5])for(const b of [-.5,.5])
   box(f,u+w*a,y+.05*size,v+w*b,.015*size,.207*size,.015*size,iron);
  layer(.201,.18,.011,bronze);layer(.244,.221,.022,iron);
  hip(f,u,y+.266*size,v,.231*size,.069*size,.066*size,bronze,0);
  layer(.332,.061,.038,brass);
  light(f(u,y+.15*size,v),1.45);
 }
 function pier(f,u,tall,on){
  const w=tall?.33:.263,h=tall?.88:.69;
  box(f,u,-.233,0,w+.062,.237,w+.062,0xa79078,2);
  box(f,u,-.007,0,w+.018,.036,w+.018,cream,2);
  box(f,u,.029,0,w,h-.029,w,stone,2);
  for(const t of [.35,.69])box(f,u,t*h,0,w+.002,.009,w+.002,0x857565,2);
  box(f,u,h-.033,0,w+.04,.046,w+.04,0xc2a987,2);
  box(f,u,h+.013,0,w+.021,.021,w+.021,0x90765d,2);
  box(f,u,h+.034,0,w+.112,.047,w+.112,cream,2);
  hip(f,u,h+.081,0,w+.112,w-.059,.046,0xd3c1a6,2);
  if(on)lantern(f,u,h+.127,0);
 }
 function bay(f,a,b){
  const u=(a+b)*.5,w=b-a-.24;
  // Dressed limestone base and drip edge cast a fine line onto the garden.
  box(f,u,-.238,0,w,.246,.186,0xac9578,5);
  box(f,u,.008,0,w,.017,.203,0x8b7056,2);
  box(f,u,.024,0,w,.048,.235,cream,2);
  box(f,u,.128,.015,w,.069,.074,oak,1);
  box(f,u,.619,.015,w,.064,.074,oak,1);
  box(f,u,.683,.016,w,.039,.106,cedar,1);
  box(f,u,.694,.071,w,.01,.009,0x674633,1);
  // Airy rails, recessed iron collar plates and small fasteners on the
  // face toward the garden. The top edge of each stave is individually cut.
  const n=Math.max(5,Math.round(w/.166)),spacing=w/n;
  for(let i=0;i<n;i++){
   const x=u-w/2+(i+.5)*spacing;
   const tint=[0x9c6a47,0xac7953,0x91623e,0x9d6a44][i%4];
   box(f,x,.104,-.048,.057,.552,.054,tint,1);
   hip(f,x,.656,-.048,.057,.034,.019,tint,1);
  }
  for(const s of [-1,1]){
   const x=u+s*(w/2-.079);
   for(const y of [.124,.616]){
    box(f,x,y,.058,.094,.074,.014,bronze);
    box(f,x,y+.026,.067,.022,.022,.008,brass);
   }
  }
 }
 let leaves;
 function gate(frame,u){
  // A stone threshold connects the last stepping stone to the public path.
  for(let i=0;i<3;i++){
   const m=u+(i-1)*.476;
   box(frame,m,-.224,.22,.468,.041,.54,0xc7b294,2);
   quad(frame(m-.234,-.183,.2),frame(m+.234,-.183,.2),frame(m+.234,-.121,0),frame(m-.234,-.121,0),0xc7b294,2);
  }
  // Both panels run outside the piers on a flush track, clear of the
  // mailbox and the garden path. Only the two panels belong to the slider.
  box(frame,u,-.122,-.33,3.08,.007,.054,iron);
  for(const s of [-1,1]){
   box(frame,u+s*1.536,-.121,-.33,.058,.126,.073,bronze);
   box(frame,u+s*.923,.717,-.205,.136,.073,.104,iron);
  }
  const f=(x,y,z)=>frame(x,y+.051,z-.33);
  leaves=kit.separate(()=>sliders(f,u));
 }
 function sliders(f,u){
  for(const s of [-1,1]){
   const c=u+.366*s;
   for(const h of [-.119,.467,.735])box(f,c,h,0,.707,.067,.087,oak,1);
   for(const k of [-1,1])box(f,c+k*.317,-.136,.011,.079,.946,.094,cedar,1);
   for(let i=0;i<7;i++){
    const x=c+(i-3)*.078;
    box(f,x,-.102,-.045,.072,.591,.046,i%3===0?0xbc875b:cedar,1);
    box(f,x,.526,.005,.023,.223,.026,bronze);
   }
   // The braces rise from the lower hinge to the free stiles.
   rod(f(c+s*.276,-.047,.052),f(c-s*.276,.461,.052),.031,oak,1,0,4);
   for(const y of [-.119,.468]){
    const x=c+s*.234;
    box(f,x,y+.011,.066,.251,.047,.022,iron);
    for(const d of [-.083,.071])box(f,x+d,y+.025,.081,.017,.017,.012,brass);
    rod(f(c+s*.365,y,0),f(c+s*.365,y+.087,0),.021,iron);
   }
   const x=u+s*.069;
   box(f,x,.547,.067,.058,.142,.018,bronze);
   rod(f(x,.626,.069),f(x,.626,.112),.013,iron);
   rod(f(x,.626,.102),f(x+s*.105,.626,.102),.017,brass);
  }
 }
 // Rounded enamel letter box with a brass lip, envelope relief, latch and flag.
 function postbox(f,u){
  const v=.235;
  box(f,u,-.24,v,.27,.131,.25,0xb6a082,2);
  box(f,u,-.109,v,.158,.077,.147,bronze);
  box(f,u,-.032,v,.103,.662,.104,0x744d36,1);
  box(f,u,.573,v,.434,.067,.267,oak,1);
  const green=0x385d57;
  box(f,u,.638,v,.414,.33,.234,green);
  box(f,u,.639,v,.435,.023,.255,0x24413c);
  box(f,u,.708,v+.122,.323,.174,.018,0x40675f);
  box(f,u,.861,v+.137,.27,.026,.014,0x1c2d29);
  box(f,u,.892,v+.15,.31,.039,.07,brass);
  box(f,u,.966,v,.455,.026,.288,0x253e39);
  const point=(i,z)=>f(u-.229*Math.cos(i*Math.PI/10),.992+.132*Math.sin(i*Math.PI/10),v+z);
  for(let i=0;i<10;i++){
   quad(point(i,.146),point(i+1,.146),point(i+1,-.146),point(i,-.146),0x396058,0,0,.83+.17*Math.sin(i*Math.PI/10));
   for(const d of [-.146,.146])quad(point(i,d),point(i+1,d),f(u,.992,v+d),f(u,.992,v+d),green);
  }
  const top=.802,front=v+.138;
  for(const h of [top,top-.071])box(f,u,h,front,.118,.008,.008,cream);
  for(const s of [-1,1]){
   box(f,u+s*.058,top-.071,front,.008,.071,.008,cream);
   rod(f(u+s*.058,top,front),f(u,top-.039,front),.005,cream,0,0,5);
  }
  box(f,u-.221,.739,v,.025,.25,.037,bronze);
  box(f,u-.221,.989,v,.03,.065,.113,0xaa5238);
 }
 // Folded leaves and individual five-petal flowers catch light even at eye level.
 function sprig(f,x,y,z,h,color){
  const phase=rnd()*6.28,dx=(rnd()-.5)*.102;
  const bloom=y+h;
  quad(f(x-.007,y,z),f(x+.007,y,z),f(x+dx+.005,bloom,z),f(x+dx-.005,bloom,z),0x536339,8);
  for(let i=0;i<7;i++){
   const a=phase+2.4*i,ca=Math.cos(a),sa=Math.sin(a);
   const w=.016+.016*rnd(),r=.052+.064*rnd(),up=.031+.072*rnd();
   const height=y+.017+i*.024,s=x+dx*(height-y)/h;
   const p=(t,k,e)=>f(s+t*r*ca-k*w*sa,height+up*t+e,z+t*r*sa+k*w*ca);
   const leaf=[0x53704b,0x7f9759,0x728554,0x5d7648][i%4];
   for(const k of [-1,1])quad(p(0,0,0),p(.5,k,.01),p(1,0,-.017),p(.54,0,.022),leaf,8,0,k===1?.9:1.04);
  }
  const r=.028+.02*rnd();
  for(let i=0;i<5;i++){
   const a=i*Math.PI*.4+phase,ca=Math.cos(a),sa=Math.sin(a);
   const p=(t,k,e)=>f(x+dx+r*(t*ca-k*sa),bloom+r*(.7*t*sa+.7*k*ca+e),z+r*(-.7*t*sa-.7*k*ca+e));
   quad(p(0,0,0),p(.69,.5,.15),p(1,0,.38),p(.69,-.5,.15),color,8,0,.84+.16*rnd());
  }
  quad(f(x+dx-.014,bloom-.008,z+.01),f(x+dx+.014,bloom-.008,z+.01),f(x+dx+.014,bloom+.017,z+.005),f(x+dx-.014,bloom+.017,z+.005),0xe1a448);
 }
 function flowerBox(f,u,w){
  box(f,u,.296,.197,w,.174,.218,0x744e36,1);
  for(const y of [.303,.354,.405])box(f,u,y,.316,w+.022,.045,.021,0xb88156,1);
  box(f,u,.451,.197,w+.036,.039,.255,0x94633d,1);
  box(f,u,.49,.197,w-.027,.006,.19,0x524031);
  for(const s of [-1,1]){
   const x=u+s*(w/2-.09);
   box(f,x,.234,.18,.04,.063,.296,iron);
   box(f,x,.285,.333,.04,.175,.018,bronze);
   box(f,x,.291,.084,.04,.421,.022,iron);
   rod(f(x,.178,.058),f(x,.24,.24),.016,bronze,0,0,4);
   for(const y of [.313,.425])box(f,x,y,.346,.014,.015,.008,brass);
  }
  for(let j=0;j<13;j++){
   const xx=u+w*((j+.6)/13-.5),zz=.195+(rnd()-.5)*.122;
   sprig(f,xx,.496,zz,.20+.14*rnd(),[0xf2d9ab,0xd67b66,0xf5e6d1,0xda8a73,0xdeb492][j%5]);
  }
 }
 function pot(f,u,scale){
  const v=.267,h=-.226;
  const lathe=(y,r,b,q,tint)=>rod(f(u,h+y*scale,v),f(u,h+b*scale,v),r*scale,tint,2,0,12,q*scale);
  lathe(.0,.09,.042,.095,0x905131);lathe(.042,.092,.283,.137,0xc67f51);
  lathe(.25,.15,.30,.15,0xe1a775);lathe(.226,.137,.241,.138,0x9a6444);
  lathe(.299,.128,.302,.128,0x534132);
  for(let j=0;j<7;j++){
   const a=j*2.4,r=.08*scale*rnd();
   sprig(f,u+Math.cos(a)*r,h+.302*scale,v+Math.sin(a)*r,.22+.145*rnd(),j%2?0xa8a7d3:0xe7cba9);
  }
 }
 for(const {f,length,side} of sides){
  const south=side==='south',half=length/2;
  const gateX=-2.28,sections=south?[[-half,gateX-.904],[gateX+.904,half]]:[[-half,half]];
  // Every corner pier belongs to the beginning of exactly one run.
  for(const [a,b] of sections){
   const count=Math.round((b-a)/2.41),pitch=(b-a)/count;
   for(let i=0;i<count;i++){
    const u=a+i*pitch;
    const doorpost=south&&i===0&&a>-half;
    const windowLamp=i===3&&((south&&a>-half)||side==='east');
    pier(f,u,doorpost,doorpost||windowLamp||i%4===1);
    bay(f,u,u+pitch);
    const center=u+.5*pitch;
    // Maintain clearance along the entire southern walking lane, including
    // the last turn in front of the terrace bench.
    if((south&&a>-half&&(i===2||i===4))||
       (side==='north'&&(i===7||i===9))||(side==='east'&&i===2)||(side==='west'&&i===5)){
     flowerBox(f,center,.92);
    }
    if((south&&a===-half&&i===1)||(south&&a>-half&&i===3)||
       (side==='north'&&i===8)||(side==='east'&&i===3)){
     pot(f,center-.16,1.01);pot(f,center+.168,.76);
    }
   }
  }
  if(south){
   pier(f,gateX-.904,true,true);
   gate(f,gateX);postbox(f,gateX+1.438);
  }
 }
 for(const x of [11.21,13.15])light([x,1.77,12.74],1.5);
 return leaves;
}
