/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
// Shared dimensions in metres. No saved sessions, imported files or remote URLs.
const kit=[
 ['sofa','云朵双人沙发',2.74,1.03,1.12,1.38,8.58,90,'#90afa6'],
 ['table','圆角茶几',1.52,.46,.78,3.36,8.58,90,'#ce9970'],
 ['tv','客厅平板电视机',2.62,1.52,.13,6.94,8.58,270,'#33434a',.68],
 ['console','白橡木矮柜',3.12,.62,.52,6.82,8.58,270,'#d4a477'],
 ['pot','橡皮树盆栽',.72,1.59,.72,.65,11.1,0,'#709c73'],
 ['lamp','落地灯',.51,1.76,.51,.76,6.63,0,'#ebba77'],
 ['counter','半岛料理台',3.96,.89,1.03,2.28,5.08,180,'#809786'],
 ['sink','厨房水槽柜',4.6,.9,.78,3.1,.48,0,'#b3b694'],
 ['fridge','双门冰箱',1.02,2.12,.82,6.28,.52,0,'#d9cbb9'],
 ['dining','原木餐桌',2.16,.79,1.06,9.49,6.67,90,'#c39261'],
 ['chair','软垫餐椅',.55,.92,.57,8.45,6.12,90,'#94aba1'],
 ['bed','双人床',2.25,1.09,2.57,16.32,1.56,0,'#d99c69'],
 ['closet','卧室衣柜',3.2,2.42,.66,16.77,5.95,180,'#dcb68b'],
 ['single','客房单人床',1.53,1.03,2.4,16.78,7.85,0,'#93aeaa'],
 ['desk','电脑书桌',2.16,.81,.89,19.23,3.13,270,'#c39261'],
 ['seat','书桌座椅',.63,1.01,.64,18.26,3.13,90,'#b8a48e'],
 ['entry','玄关衣柜',1.42,2.3,.56,7.69,9.58,90,'#c6a57c'],
 ['shoe','换鞋凳鞋柜',1.46,.52,.5,7.69,11.39,90,'#a1afa2'],
 ['vanity','洗漱台镜柜',1.41,2.04,.62,8.19,.44,0,'#b9cec4'],
 ['bath','浴缸',1.0,.62,1.95,10.31,1.18,0,'#cae1dc'],
 ['switch','墙面智能开关',.23,.145,.045,7.12,6.88,270,'#e5e0d5',1.21],
 ['wc','马桶',.57,.82,.77,7.81,2.34,90,'#ebe6df'],
 ['reading','床头灯',.51,1.54,.51,14.7,.55,0,'#ebba77'],
 ['basin','洗手盆',1.28,.92,.62,12,.45,0,'#d7d5c4']
];
const extra=[
 ['switch',13.116,4.34,90,1.21],['switch',10.36,4.04,180,1.21],
 ['switch',11.38,4.04,180,1.21],['switch',11.26,12.32,180,1.21],
 ['chair',8.45,7.22,90],['chair',10.53,6.12,270],['chair',10.53,7.22,270],
 ['pot',6.56,10.95,0],['pot',14.06,.66,0],['pot',17.8,11.54,0],
 ['reading',18.18,7,0],['closet',14.88,11.87,180],
 ['desk',19.2,10.75,270],['seat',18.22,10.75,90],
 // Append to keep existing starter placement IDs stable.
 ['switch',13.116,9.18,90,1.21]
];
export function starterLayout(){
 const assets=[],items=[];
 function place(key,x,z,rotation,y=0){
  const asset=assets.find(a=>a.model.builtin===key);
  items.push({id:'default-'+key+'-'+items.length,assetId:asset.id,x,z,rotation:(360-rotation)%360,y,size:asset.model.width});
 }
 for(const [key,name,width,height,depth,x,z,rotation,color,y] of kit){
  const hash='builtin-'+key;
  const view=(side,h)=>({hash:hash+'-'+side,aspect:width/h,builtin:key,color});
  assets.push({id:hash,name,category:'general',model:{hash,builtin:key,width,height,depth},
   views:{front:view('front',height),top:view('top',depth)}});
  place(key,x,z,rotation,y);
 }
 for(const args of extra)place(...args);
 return {version:1,revision:0,categories:[{id:'general',name:'基础家具'}],assets,items};
}
export function icon(view){
 const color=kit.find(row=>row[0]===view.builtin)?.[8]||'#c5bbab';
 const inner={
  pot:'<circle cx="60" cy="38" r="27"/><circle cx="41" cy="37" r="16"/>',
  lamp:'<path d="M32 42L44 8H76L88 42Z M60 42V68H40H80" stroke-width="4"/>',
  chair:'<rect x="36" y="9" width="48" height="58" rx="10"/><path d="M36 30H84"/>',
  sofa:'<rect x="6" y="17" width="108" height="49" rx="14"/><path d="M22 66V37H98V66M60 37V66"/>',
  bed:'<rect x="24" y="4" width="72" height="72" rx="7"/><path d="M24 24H96M60 4V24"/>'
 }[view.builtin]||'<rect x="10" y="15" width="100" height="50" rx="7"/><path d="M10 26H110"/>';
 const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80" stroke="#725640" fill="'+color+'">'+inner+'</svg>';
 return 'data:image/svg+xml,'+encodeURIComponent(svg);
}
