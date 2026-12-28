/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
// All persisted intervals are seconds. Only the editor converts minutes.
export const periods={dawn:'清晨',afternoon:'午后',dusk:'黄昏',night:'夜晚'};
export const tempos={slow:1.5,normal:1,quick:.7};
export const targets=['all','primary','companion'];
export const motionCategory=kind=>kind==='window'?'standing':['sofa','terrace'].includes(kind)?'leisure':null;
export const templates={sofa:'客厅 · 沙发坐姿',desk:'书桌 · 电脑椅坐姿',window:'窗边 · 站立',terrace:'露台 · 长凳坐姿',stroll:'室内 · 多点散步',garden:'庭院 · 小径散步',nap:'卧室 · 床铺休息',meal:'餐厅 · 餐椅用餐',cook:'厨房 · 台面料理'};
export const sections=[
 ['短动作',10,20,{wash:'洗漱',groom:'镜前梳理',entryMirror:'整理仪容',shoes:'玄关换鞋',bathroom:'去卫生间'}],
 ['散步终点',8,15,{stroll:'室内走走',garden:'庭院散步'}],
 ['日常',180,360,{meal:'餐桌用餐',cook:'料理与茶点',wardrobe:'衣柜换装',tidy:'整理归置',window:'窗边发呆',terrace:'露台休息'}],
 ['休闲',480,900,{sofa:'沙发阅读',desk:'使用电脑',phoneRead:'手机看小说',phoneBili:'手机刷 B 站',phoneChat:'手机看群聊'}],
 ['观影',600,1200,{tv:'客厅看电视'}],
 ['外出',1500,2700,{outing:'短暂出门'}],
 ['午休',1200,2400,{nap:'上床小憩'}],
 ['选片等待上限',25,25,{tvPick:'电视选片'}]
];
export const catalog=Object.fromEntries(sections.flatMap(([section,min,max,group])=>Object.entries(group).map(([kind,label])=>[kind,{section,label,min,max,unit:min<60?1:60}])));
const entry=({min,max})=>({min,max,enabled:true,weight:1});
// Hours are local to the host. Apply weights once, so later edits remain effective.
export const profiles={
 balanced:['默认均衡',7,23,{}],
 owl:['夜猫子',9,24,{desk:1.65,phoneRead:1.8,tv:1.4,garden:.7}],
 early:['晨型人',6,22,{garden:2,wash:1.4,terrace:1.65,nap:.7}],
 cinema:['宅家追剧',8,23,{tv:3,tvPick:2,sofa:1.6,outing:.45}],
 cook:['料理达人',7,23,{cook:2.5,meal:1.65,outing:1.4}],
 neat:['爱干净',7,22,{wash:1.6,tidy:2.75,groom:1.85}],
 sleepy:['贪睡',9,22,{nap:2.8,sofa:1.45,desk:.65,terrace:1.4}]
};
export const hours=cfg=>profiles[cfg?.profile]||profiles.balanced;
export function nightAt(cfg,h){const [,wake,bed]=hours(cfg);return h<wake||h>=bed}
export function applyProfile(cfg,id){
 if(!Object.hasOwn(profiles,id))throw Error('请选择有效预设');
 cfg.profile=id;
 for(const [k,v] of Object.entries(cfg.items))v.weight=profiles[id][3][k]??1;
 return cfg;
}
export const defaults=()=>({profile:'balanced',incidents:true,encounters:true,closeness:'balanced',low:2,high:4,tempo:'normal',items:Object.fromEntries(Object.entries(catalog).map(([k,v])=>[k,entry(v)]))});
export const blank=()=>({revision:0,all:defaults(),primary:null,companion:null,custom:[]});
export function optionsFor(doc,role){
 return {...(doc[role]||doc.all),custom:doc.custom.filter(a=>a.scope==='all'||a.scope===role)};
}
export function limits(kind){return kind==='tvPick'?[5,120]:catalog[kind]?.unit===1?[5,300]:[60,10800]}
function check(ok,message='日程设置格式不正确'){if(!ok)throw Object.assign(Error(message),{status:400})}
const int=(v,a,b)=>Number.isSafeInteger(v)&&v>=a&&v<=b;
function interval(item,key){
 const [lo,hi]=limits(key);
 check(int(item?.min,lo,hi)&&int(item?.max,item.min,hi),(catalog[key]?.label||'自定义活动')+'的最短时长不能超过最长时长，且须在允许范围内');
 check(typeof item.enabled==='boolean'&&Number.isFinite(item.weight)&&item.weight>=.1&&item.weight<=10,'频率倍率须在 0.1 到 10 之间');
 return {min:item.min,max:item.max,enabled:item.enabled,weight:item.weight};
}
function config(p){
 check(int(p?.low,1,6)&&int(p.high,p.low,6),'每日件数须在 1 到 6 之间，且下限不能超过上限');
 check(Object.hasOwn(tempos,p.tempo)&&p.items);
 const items=Object.fromEntries(Object.keys(catalog).map(k=>[k,interval(p.items[k]??(k==='outing'?entry(catalog[k]):null),k)]));
 check(items.stroll.enabled||items.tidy.enabled,'室内走走和整理归置至少保留一个，保证没有家具时也能正常活动');
 const profile=p.profile??'balanced';check(Object.hasOwn(profiles,profile));
 const closeness=p.closeness??'balanced';
 check(['solo','balanced','close'].includes(closeness),'陪伴倾向无效');
 check(p.encounters===undefined||typeof p.encounters==='boolean','双人偶遇开关无效');
 return {profile,closeness,encounters:p.encounters!==false,incidents:p.incidents!==false,low:p.low,high:p.high,tempo:p.tempo,items};
}
export function validate(raw){
 check(int(raw?.revision,0,Number.MAX_SAFE_INTEGER)&&Array.isArray(raw.custom)&&raw.custom.length<=64,'配置损坏或自定义活动超过 64 项');
 const seen=new Set();
 const custom=raw.custom.map(e=>{
  check(typeof e.id==='string'&&/^c-[a-f0-9-]{36}$/.test(e.id)&&!seen.has(e.id),'活动编号不正确');seen.add(e.id);
  check(targets.includes(e.scope)&&Object.hasOwn(templates,e.kind)&&Array.isArray(e.periods)&&e.periods.length>0&&e.periods.every(k=>Object.hasOwn(periods,k)),'请选择有效的模板、住户和允许时段');
  check(typeof e.title==='string'&&e.title.trim().length>0&&e.title.length<=40&&typeof e.note==='string'&&e.note.length<=140&&!/[\x00-\x1f<>]/.test(e.title+e.note),'请填写 1 到 40 字的名称，描述最多 140 字');
  if(e.motionId!=null)check(motionCategory(e.kind)&&typeof e.motionId==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(e.motionId),'动作编号无效，或此模板不支持自定义动作');
  return {id:e.id,...(e.motionId?{motionId:e.motionId}:{}),title:e.title.trim(),note:e.note.trim(),kind:e.kind,scope:e.scope,periods:[...new Set(e.periods)],...interval(e,'custom')};
 });
 return {revision:raw.revision,all:config(raw.all),primary:raw.primary==null?null:config(raw.primary),companion:raw.companion==null?null:config(raw.companion),custom};
}
// Validation may reorder keys. Compare the factory fields, independent
// of insertion order, without forcing validation of an in-progress form.
function matchesDefaults(value,expected){
 if(typeof expected!=='object')return value===expected;
 return Object.entries(expected).every(([key,v])=>matchesDefaults(value?.[key],v));
}
export function reset(doc,role){
 if(role==='all')return {...blank(),revision:doc.revision};
 if(!targets.includes(role))throw Error('请选择住户');
 const other=role==='primary'?'companion':'primary';
 const factory=defaults();
 return {...doc,[role]:matchesDefaults(doc.all,factory)?null:factory,
  custom:doc.custom.filter(e=>e.scope!==role).map(e=>e.scope==='all'?{...e,scope:other}:e)};
}
export const itemOf=(cfg,a)=>a?.customId?cfg.custom.find(x=>x.id===a.customId):cfg.items[a?.kind];
// One stable draw per assignment, including after a reload or a hot change.
export function seconds(a,cfg=defaults()){
 if(a.kind==='sleep')return Infinity;
 if(a.kind==='idle')return 15;
 const row=itemOf(cfg,a)||catalog[a.kind]||catalog.tidy;
 const fraction=(parseInt(a.token?.slice(0,8),16)>>>0)/4294967296;
 const factor=tempos[cfg.tempo];
 return Math.round(row.min*factor)+Math.floor(fraction*(Math.round(row.max*factor)-Math.round(row.min*factor)+1));
}
export function setClock(a,cfg){
 if(!a||a.kind==='sleep')return;
 a.duration=seconds(a,cfg);
 if(a.beganAt)a.endsAt=a.beganAt+a.duration*1000;
}
export function markArrived(a,token,now){
 if(!a||a.token!==token||a.beganAt||!a.duration)return false;
 a.beganAt=now;a.endsAt=now+a.duration*1000;
 return true;
}
