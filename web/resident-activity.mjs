/*! SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {sofaMode} from './routine-items.mjs';
import {habitTarget,habitNames} from './home-habits.mjs';
import {rooms,center} from './house.mjs';
import {workSurface} from './resident-anchor.mjs';
import {roomAt} from './resident-path.mjs';

// This double bed has a quilt, matching pillows and a headboard in one mesh.
export const quiltBed='28ac06830b59d58d1593aa84a3526e5608eecbd53386605780cc7d1fc6db4713';
const locations={'客厅':'living','厨房':'kitchen','卧室':'main','主卧':'main','电脑房':'desk','书房':'desk','窗边':'window','玄关':'foyer','客房':'guest','餐厅':'dining','卫生间':'bath','家政间':'utility','盥洗室':'utility'};
import {gardenKind,gardenTarget} from './garden-life.mjs';
function forActivity(title){
 if(title==='在屋里走走')return 'stroll';
 if(/出门|散步|便利店|在外/.test(title))return 'away';
 if(/午睡|睡觉|躺/.test(title))return 'bed';
 if(/吃(?:早|午|晚)?[饭餐]|用餐|就餐/.test(title))return 'meal';
 if(/做.*饭|下厨|烹饪|半岛台|料理台|台面/.test(title))return 'cook';
 if(/吃.*饭|用餐/.test(title))return 'meal';
 if(/窗边/.test(title))return 'window';
 if(/衣柜|挑.*(?:衣|穿)|换衣|试新衣/.test(title))return 'wardrobe';
 if(/洗澡|洗脸|淋浴/.test(title))return 'bath';
 if(/galgame|游戏|电脑|日记|书房|看书/i.test(title))return 'desk';
 if(/沙发|看剧|视频|直播|新番|喝茶|B\s*站/i.test(title))return 'sofa';
 if(/客厅|唱.*歌/.test(title))return 'living';
 return '';
}
const areaFor={stroll:'living',away:'foyer',window:'living',wardrobe:'main',meal:'dining',cook:'kitchen',bed:'main',sofa:'living'};
const placeName={away:'外出',window:'窗边',desk:'书桌旁',wardrobe:'衣柜旁',meal:'餐桌旁',cook:'厨房',bed:'主卧',sofa:'客厅'};
// Advertise a meal only if an actual dining pair is present.
export function diningPlace(objects){
 for(const table of objects.filter(o=>/餐桌(?!蕾丝|垫|布)/.test(o.name))){
  const dist=o=>Math.hypot(o.x-table.x,o.z-table.z);
  const seat=objects.filter(o=>o!==table&&/椅|凳/.test(o.name)&&dist(o)<2.6)
   .sort((a,b)=>Number(/餐椅/.test(b.name))-Number(/餐椅/.test(a.name))||dist(a)-dist(b))[0];
  if(seat)return {table,seat};
 }
}
// Resolve the exact placed instance. The regular meal/desk heuristics can
// select a different chair and would start eating or typing unprompted.
export function seatType(name=''){
 const s=name.trim();
 if(/靠垫|坐垫|抱枕|椅垫|椅背|凳垫|沙发垫|沙发巾|沙发毯|沙发套|沙发靠|沙发旁|座套|椅套|扶手套|柜|模型摆件|cushion|pillow|cover/i.test(s))return '';
 if(/沙发|sofa|couch/i.test(s))return 'sofa';
 if(/椅|凳|坐墩|chair|stool|ottoman|bench/i.test(s))return 'seat';
 return '';
}
export function seatTarget(objects,id,televisionId){
 const s=objects.find(o=>o.id===id),kind=s&&seatType(s.name);
 if(!kind||s.w<.30||s.d<.27||s.h<.24||s.y>.46)return null;
 const room=roomAt(s.x,s.z);if(!room)return null;
 const near=(rx,limit)=>objects.filter(o=>o!==s&&roomAt(o.x,o.z)===room&&rx.test(o.name))
  .map(o=>({o,d:Math.hypot(o.x-s.x,o.z-s.z)})).filter(v=>v.d<limit).sort((a,b)=>a.d-b.d)[0]?.o;
 const face=kind==='sofa'?(objects.find(o=>o.id===televisionId&&roomAt(o.x,o.z)===room)||near(/平板电视|电视机/,8)):
  /餐椅|餐凳|dining/i.test(s.name)?near(/餐桌(?!垫|布|蕾丝)/,2.6):
  /电脑椅|办公椅|工学|书桌|desk|office/i.test(s.name)?near(/书桌|电脑桌|笔记本电脑/,2.2):null;
 const yaw=face?Math.atan2(face.x-s.x,face.z-s.z):s.yaw;
 const edge=Math.max(.04,s.d*.5-.155);
 return {kind,room,support:s,pose:'sit',yaw,x:s.x+edge*Math.sin(yaw),z:s.z+edge*Math.cos(yaw),
  place:s.name,label:'坐下休息',...(kind==='sofa'?{sofaMode:'rest'}:{})};
}
export function activityTarget(life,objects){
 const garden=gardenKind(life.activityKind)?life.activityKind:life.customId?null:/露台.*(?:长凳|休息|坐)|庭院长凳/.test(life.activity)?'terrace':/(?:庭院|院子).*(?:散步|走走|溜达)/.test(life.activity)?'garden':null;
 if(garden&&!life.movedDuringActivity&&life.sleep!=='asleep')return {...gardenTarget(garden,life.activity,life.bedroom==='guest'),...(life.motionId?{motionId:life.motionId}:{}),activityToken:life.activityToken};
 const habit=life.activityKind||(/照镜子|对镜|整理头发|整理仪容/.test(life.activity)?'groom':null);
 if(!life.movedDuringActivity&&life.sleep!=='asleep'&&Object.hasOwn(habitNames,habit)){
  const target=habitTarget(habit,life.activity,objects,life.activityToken);
  if(target)return target;
 }
 const actual=locations[life.location]||(/外|便利店|散步/.test(life.location)?'away':null);
 const kinds={tvPick:'living',stroll:'stroll',phoneRead:'sofa',phoneChat:'sofa',phoneBili:'sofa',tv:'sofa',sofa:'sofa',nap:'bed',sleep:'bed',meal:'meal',dining:'meal',cook:'cook',wardrobe:'wardrobe',desk:'desk',window:'window',tidy:'living'};
 let kind=kinds[life.activityKind]||forActivity(life.activity)||actual;
 if(!life.customId&&['cook','tidy'].includes(life.activityKind)&&forActivity(life.activity)==='meal')kind='meal';
 if(kind==='living'&&life.activityKind==='tidy'){if(/客房/.test(life.activity))kind='guest';else if(/玄关/.test(life.activity))kind='foyer';else if(/餐区/.test(life.activity))kind='dining'}
 if(!kind)kind='foyer';
 const desk=objects.find(o=>/笔记本电脑|电脑显示器/.test(o.name))||objects.find(o=>/书桌|电脑桌/.test(o.name));
 const deskRoom=desk?roomAt(desk.x,desk.z)||'guest':'guest';
 const plannedRoom=kind==='desk'?deskRoom:areaFor[kind]||kind;
 const lastMove=life.movedDuringActivity&&actual&&actual!==kind&&actual!==plannedRoom;
 if(lastMove)kind=actual;
 if(life.sleep==='asleep')kind='bed';
 let room=areaFor[kind]||kind,pose='idle',yaw=0,support=null,point=null;
 const inRoom=(o,r)=>roomAt(o.x,o.z)===r;
 const find=(rx,r)=>objects.find(o=>rx.test(o.name)&&(!r||inRoom(o,r)));
 if(kind==='desk')room=deskRoom;
 const centerOf=r=>{const [x,z]=center(rooms.find(o=>o.id===r));return {x,z}};
 const near=(ref,rx,range,r)=>objects.filter(o=>rx.test(o.name)&&(!r||inRoom(o,r))).map(o=>[o,Math.hypot(ref.x-o.x,ref.z-o.z)]).filter(([,d])=>d<range).sort((a,b)=>a[1]-b[1])[0]?.[0];
 function chair(seat,look){
  if(!seat)return;
  pose='sit';support=seat;room=roomAt(seat.x,seat.z)||room;
  yaw=look?Math.atan2(look.x-seat.x,look.z-seat.z):seat.yaw;
  const edge=Math.max(.04,seat.d/2-.155);
  point={x:seat.x+edge*Math.sin(yaw),z:seat.z+edge*Math.cos(yaw)};
 }
 if(kind==='away'){point={x:12.18,z:12.12};pose='away'}
 if(kind==='desk'&&desk){point=desk;chair(near(desk,/座椅|椅|凳/,2.2,room),desk)}
 if(kind==='meal'){const place=diningPlace(objects);if(place)chair(place.seat,place.table)}
 if(kind==='sofa')chair(find(/沙发(?!垫|巾|靠)/,'living')||find(/休闲椅/,'living'),objects.find(o=>o.id===life.televisionId)||find(/平板电视|电视机/,'living'));
 if(kind==='bed'){
  room=life.bedroom==='guest'?'guest':'main';support=find(/双人床|床架|床垫|单人床|大床/,room);pose=support?'lie':'idle';
  if(support){
   yaw=support.yaw+(support.w>support.d?Math.PI/2:0);
   const length=Math.max(support.w,support.d);
   const side=support.model===quiltBed?length*.174:support.model==='builtin-bed'?support.w*.204:0;
   const along=support.model===quiltBed?length*.152:0;
   point={x:support.x+side*Math.cos(yaw)+along*Math.sin(yaw),z:support.z-side*Math.sin(yaw)+along*Math.cos(yaw)};
  }
 }
 if(kind==='cook'){
  if(/半岛台|料理台|台面/.test(life.activity))point=find(/半岛台|料理台/,'kitchen');
  point=point||find(/灶台|灶具/,'kitchen')||find(/半岛台|料理台/,'kitchen');
 }
 if(kind==='bath')point=find(/花洒|淋浴|洗手盆/,'bath');
 if(kind==='wardrobe')point=find(/衣柜/,'main');
 if(kind==='window'){point={x:.65,z:7.55};yaw=-Math.PI/2}
 if(!point)point=centerOf(room);
 const label=life.sleep==='asleep'?'睡觉':lastMove||!life.activity?(life.sleep==='sleepy'?'有点困':'休息'):life.activity;
 const handset=!lastMove&&kind==='sofa'&&['phoneRead','phoneChat','phoneBili'].includes(life.activityKind)?life.activityKind:null;
 // A compact reference survives seat reservation and the itinerary.
 const keyboard=kind==='desk'&&desk&&/笔记本/.test(desk.name)?
  {id:desk.id,x:desk.x,z:desk.z,y:desk.y+.033,d:Math.min(desk.d,desk.w)}:null;
 const watchTV=life.activityKind==='tv'&&!lastMove;
 const mode=sofaMode({kind,label,handset,watchTV,sofaMode:life.sofaMode});
 return {keyboard,...(mode?{sofaMode:mode}:{}),waitMeal:kind==='meal'&&(life.waitMeal??(!life.customId&&label==='坐在餐桌旁等开饭')),watchTV,handset,...(life.motionId?{motionId:life.motionId}:{}),activityToken:life.activityToken,x:point.x,z:point.z,room,pose,yaw,support,worktop:kind==='cook'&&point.id?workSurface(point,objects):null,sleeping:life.sleep==='asleep'||life.activityKind==='nap'||!life.customId&&/午睡|睡觉/.test(label),lookAt:!support&&point.id?{x:point.x,z:point.z}:null,kind,label,place:kind==='bed'&&room==='guest'?'客房':placeName[kind]||rooms.find(r=>r.id===room).name};
}
