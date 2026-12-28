/*! SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
// Shared between the scheduler and both 3D residents. Indexes refer to the
// existing GLBs. No item is inferred from a random activity token.
export const names=["黑色小皮鞋","拖鞋","运动鞋","木鞋","棕色小皮鞋","皮草大衣","棕色夹克配高领棕色毛衣和白色长裙","红色洋装配白色短裙","卫衣配牛仔裤","红色毛衣配牛仔裤","紫色睡衣","棒球服","和服","露肩围脖jk","校服","黑色皮鞋","鹿皮绒鞋"];
export const shelves=[
 {name:'主卧衣柜',items:[14,8,13,9,10]},
 {name:'玄关衣柜',items:[5,11,7,6,12]},
 {name:'鞋柜',items:[1,0,4,2,3,15,16]}
];

export function mirrorRoom(kind,value){
 if(!value||!['wash','entryMirror','groom'].includes(kind))return value;
 return value.replace(/玄关的镜子|玄关镜子|玄关镜/g,'卫生间的镜子')
  .replace(/卫生间的镜子前/g,'卫生间镜前').replace(/在玄关整理|去玄关整理/g,s=>s[0]+'卫生间整理')
  .replace(/盥洗室照照镜子/g,'卫生间照照镜子').replace(/盥洗室整理/g,'卫生间整理');
}

export function shoeForHabit(label='',current){
 const exact=shelves[2].items.find(i=>label.includes(names[i]));
 if(exact!=null)return exact;
 if(/拖鞋|室内鞋/.test(label))return 1;
 if(/靴|鹿皮|绒鞋/.test(label))return 16;
 if(/帆布|联名鞋|运动|球鞋|跑鞋/.test(label))return 2;
 if(/木屐/.test(label))return 3;
 if(/棕|咖啡色/.test(label))return 4;
 if(/小皮鞋/.test(label))return 0;
 if(/漆皮|皮鞋/.test(label))return 15;
 if(/外出|出门|配鞋|常穿/.test(label))
  return current!==1&&shelves[2].items.includes(current)?current:2;
 if(/试试新鞋|试穿新鞋/.test(label))return 4;
 return 1;
}

const pieces=[
 [/睡裙|睡衣|睡裤|寝衣/,10],[/和服|浴衣/,12],[/皮草|毛绒大衣|毛茸茸|大衣/,5],
 [/棒球|运动外套/,11],[/连帽|卫衣|帽衫|便装|轻便的上衣/,8],
 [/围脖|露肩|围巾|jk/i,13],[/校服|制服|百褶裙/,14],
 [/针织|毛衣|开衫|暖色|牛仔/,9],[/夹克|长裙|秋装|外套/,6],
 [/礼服|洋装|连衣裙|新裙子|短裙|裙装|女仆装/,7]
];
function clothing(label){
 const exact=shelves.slice(0,2).flatMap(s=>s.items).find(i=>label.includes(names[i]));
 return exact??pieces.find(([pattern])=>pattern.test(label))?.[1];
}
export function itemPlan(kind,title='',current){
 if(kind!=='wardrobe'&&kind!=='shoes')return;
 const shoes=kind==='shoes';
 const later=/明天|明早|今晚|晚上|睡前|下周|枕头边|周末|下次/.test(title)&&!/现在换|马上换/.test(title);
 const inspect=/整理|理齐|收好|收进|摆好|摆回|摆满|放回|擦拭|擦亮|叠|排一排|检查|确认|腾出|拆开|比量|配饰|挂好|翻看|收拾|推到|对比/.test(title);
 let item=shoes?shoeForHabit(title,current):clothing(title);
 if(item==null&&!later&&!inspect&&/换装|换一套|试穿搭配|换穿搭/.test(title))item=14;
 const action=later?'prepare':inspect||item==null?'inspect':'wear';
 const shelf=shoes?2:shelves[1].items.includes(item)?1:0;
 const name=names[item];
 let note='';
 if(action==='prepare'&&name)note='备好'+name+'，暂不换上';
 if(action==='inspect')note='只整理查看，保留当前穿搭';
 if(action==='wear'&&name){
  const substitute=shoes?/靴|帆布/.test(title):/真丝|睡裙|哥特|女仆装|礼服|黑猫|亮片/.test(title);
  note=(substitute?(shoes?'鞋柜':'衣柜')+'暂无原款，改试':'换上')+name;
 }
 return {action,shelf,item,note};
}

// Raw event names remain editable and continue to participate in deduplication.
export function activityView(a){
 if(!a)return a;
 let title=mirrorRoom(a.kind,a.title),thought=mirrorRoom(a.kind,a.thought);
 const plan=itemPlan(a.kind,a.title);
 if(plan?.note){
  thought=plan.note+'。';
  if(plan.action==='prepare'&&plan.item===10)title='在衣柜备好紫色睡衣，睡前再换上';
  else if(plan.action==='wear'&&!title.includes(names[plan.item]))title=plan.note.includes('改试')?plan.note:'在'+shelves[plan.shelf].name+'前'+plan.note;
  else if(plan.action==='inspect'&&/换上|试穿|试试|试戴/.test(title))title='在衣柜查看搭配，保留当前穿搭';
 }
 return {...a,title,thought,...(plan?{wearPlan:plan}:{}),...(title!==a.title?{sourceTitle:a.title}:{})};
}

// Normalize once at the activity boundary. Older saves only carry a label.
export function sofaMode(p){
 if(p?.kind!=='sofa'||p.handset||p.watchTV)return null;
 if(p.sofaMode==='read'||p.sofaMode==='rest')return p.sofaMode;
 return /阅读|看书|读[^，。]{0,8}书|读小说|日记|漫画|翻书/.test(p.label||'')?'read':'rest';
}
// The built-in sofa activity means reading, even for titles like an album
// or anthology. A manual seat or a custom template need not mean reading.
export function plannedSofa(a){
 if(a?.kind!=='sofa')return;
 if(a.motionId)return 'rest';
 if(a.sofaMode==='read'||a.sofaMode==='rest')return a.sofaMode;
 if(!a.customId&&!/休息|打盹|坐一会|小憩|发呆/.test(a.title||''))return 'read';
 return sofaMode({kind:'sofa',label:a.title});
}
export function readsBook(p){
 if(p?.motionId)return false;
 if(p?.kind==='sofa')return sofaMode(p)==='read';
 return !p?.handset&&(p?.kind==='desk'&&!/电脑|游戏|galgame/i.test(p.label)||/看书|读书|读小说|日记/.test(p?.label));
}
// A label or a waiting phase can change without giving up the occupied seat.
export function syncActivity(p,a){
 if(!p||!a||p.kind!==a.kind||p.activityToken&&p.activityToken!==a.token)return;
 if(a.kind==='sofa'&&a.token&&p.activityToken===a.token&&!p.handset&&!p.watchTV)p.sofaMode=plannedSofa(a);
 if(a.kind==='window'||a.kind==='meal'){
  p.label=a.title;
  if(a.kind==='meal')p.waitMeal=!!a.waitMeal;
 }
}
