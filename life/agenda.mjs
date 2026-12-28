/*! Copyright (c) 2026 WhaleLife contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {randomUUID} from 'node:crypto';
import {activityView,itemPlan} from '../web/routine-items.mjs';
const groups={
 wash:['在台盆前认真洗脸','洗漱后整理发梢','洗净双手再梳理刘海','洗脸后检查一下发饰','在镜前做一次基础护理'],
 groom:['对镜理好蝴蝶发饰','梳顺两侧的碎发','对镜检查今天的仪容','在盥洗室整理刘海','对镜整理领口'],
 bathroom:['去卫生间后洗净双手','用完卫生间后整理台盆','去卫生间顺便看看洗手液'],
 shoes:['在玄关试试常穿的鞋','给明天的穿搭配鞋','在换鞋凳边换好拖鞋','换一双舒服的鞋'],
 entryMirror:['出门前照镜子','在玄关整理衣领','对着玄关镜检查搭配','换装后整理发饰'],
 meal:['到餐桌吃一份水果小食','在餐桌慢慢享用三明治','坐下来尝一份烤蔬菜','在餐桌吃一份松饼','在餐厅品尝南瓜汤','在餐桌享用一碗意面','坐下吃一份酸奶麦片','在餐厅享用蘑菇烩饭'],
 cook:['做一份蘑菇烩饭','烤迷迭香小土豆','调一碗南瓜浓汤','做番茄罗勒意面','试做柠檬司康','煎苹果肉桂薄饼','准备菌菇三明治','做奶油玉米炖菜'],
 wardrobe:['搭一套雨天穿搭','按颜色整理针织衫','给周末挑一套外出装','整理常穿的夹克','试配裙子和皮鞋','给换季衣物分层','给睡衣腾出一格','挑一套暖色穿搭'],
 desk:['整理旅行照片','写一页读书摘记','给插画草稿配色','做一份周末歌单','剪一小段生活录像','整理电脑桌面','记录本月读书清单','在电脑上排版食谱'],
 tidy:['整理客厅的阅读角','打理窗边的小角落','清点客房待洗织物','归整玄关零碎物件','给餐区做一次清洁','给书桌周围除尘','把客房收拾好','给客厅花草做记录'],
 sofa:['重读喜欢的短篇','摘抄一段散文','读完手头那章小说','翻一册旅行画集','读一本植物图鉴','看看旧相册','翻阅家居杂志','读一期美食专栏'],
 tv:['追一集新番','看一段古典音乐现场','看一集自然纪录片','重看喜欢的动画片段','看一段烘焙演示','看一集旅行节目','看收藏的电影访谈','看一段舞台录像']
};
const intention={meal:'去餐桌旁坐好，慢慢吃。',cook:'先到料理台看看，再动手准备。',wardrobe:'想站到衣柜前，慢慢挑选。',desk:'想去书桌前坐好，把注意力留给手头这件事。',tidy:'想先把这片地方收拾舒服。',sofa:'想在沙发上坐定，安静读一会儿。',tv:'节目已经在播放了，想去沙发上接着看。'};
const free={
 wash:['洗脸，整理头发','先在台盆洗漱，再到盥洗室照照镜子。'],
 groom:['在盥洗室整理头发','蝴蝶发饰有点歪，想对着镜子理一理。'],
 bathroom:['去一下卫生间','先去趟卫生间，出来再洗手。'],
 shoes:['在玄关换鞋','去换鞋凳边，把鞋子换好。'],
 entryMirror:['去玄关整理仪容','想照照玄关的镜子，理一理衣领。'],
 tvPick:['给客厅电视选片','想从片单里挑一集，在客厅慢慢看。'],
 desk:['用电脑整理最近的照片','想坐到电脑前，把手头的事理一理。'],
 sofa:['在沙发上读一会儿书','想找个舒服的位置，读几页书。'],
 window:['去窗边发会儿呆','想看看窗外，让眼睛休息一会儿。'],
 wardrobe:['看看衣柜里的搭配','想再试试今天的衣服搭不搭。'],
 nap:['去床上小憩','有点累了，想躺一会儿。'],
 meal:['在餐桌吃点小食','想坐下来吃点东西。'],
 cook:['在半岛台做一点心','想给自己做点好吃的。'],
 tv:['坐在沙发上看电视','电视正在播放，想去沙发上看一会儿。'],
 sleep:['换睡衣，上床睡觉','夜深了，想换上睡衣钻进被窝。'],
 tidy:['整理客厅的角落','想把身边的东西归拢一下。'],
 stroll:['在屋里走走','想从这边绕过去，走一圈再决定做什么。'],
 phoneRead:['用手机看小说','想读完手机里那篇没看完的故事。'],
 phoneBili:['用手机逛 B 站','想翻翻热门视频，看看今天大家在看什么。'],
 phoneChat:['看看群里的消息','想看看大家聊到哪儿了。']
};
// Enough distinct themes for 36 days at four events per day, even without a washstand or a dining table.
const extra={
 cook:['焗一盘番茄土豆','做豆腐味噌汤','烤蜂蜜吐司','蒸一碗鸡蛋羹','做芒果奶冻','煮红豆小圆子','烤抹茶曲奇','切一份柑橘沙拉','做香蕉松饼','煎三文鱼','煮时蔬乌冬','做一盘寿司卷','拌黄瓜凉面','烤芝士饭团','煮一锅蔬菜粥','打草莓奶昔','做莓果酸奶杯'],
 wardrobe:['把常用围巾叠好','搭一套海边度假的衣服','整理换季外套','挑一件轻便的上衣','为晚餐挑衣服','把家居服按薄厚收好','挑一套看展的衣服','收拾衣柜里的配饰','搭配明天的针织衫','试一套蓝白搭配','挑适合散步的外套','整理衣架上的裙装','检查常穿衣服的纽扣','搭一套野餐穿搭','选一件拍照好看的外套','整理衣柜上层的毛衣','把下周要穿的衣服分好'],
 desk:['做一张旅行地图','整理收藏的网页','归档上学期的笔记','排一页电子相册','更新近期书单','为照片加上日期','写一封电子明信片','清点待看的电影','做一张桌面壁纸','查查花草养护方法','给新歌单选封面','整理绘画素材','给文件夹重新命名','写一段旅行手记','规划下周菜单','整理电脑里的草图','备份常用文档'],
 tidy:['擦拭茶几','给沙发靠垫换个位置','把杂志按日期码好','整理床头的小物','检查客厅的绿植','整理玄关柜台面','清点厨房调料','收拾桌面的文具','把毛毯叠整齐','整理床边的书','归拢散落的充电线','给电视柜除尘','把常用餐具摆整齐','清理窗台','把换洗的织物分类','理顺客厅的窗帘','给靠枕拍松'],
 sofa:['读一篇科幻故事','翻阅城市散步指南','读一本推理小说','看一章田园随笔','读一本小镇游记','翻翻插画年鉴','重温喜欢的漫画','看一本建筑画册','读几页诗集','读一篇人物专访','翻看旅行纪念册','读一则民间故事','挑一本周末要读的书','读一章音乐家的传记','看一篇天文科普','翻看手作教程','重读旧日记'],
 tv:['看一段钢琴独奏','看一集美食纪录片','看一场舞台剧','补看收藏的访谈','看一段绘画示范','看一集旅行日志','重温喜欢的音乐会','找一部轻松的喜剧','看一段手工教程','看一集海洋纪录片','看一段芭蕾舞演出','挑一部动画短片','看一集城市漫游','找一段电影赏析','追一集悬疑剧','看一段摄影分享','看一集宠物日常']
};

const profiles={
 primary:{actorName:'主住户',groups,extra,intention,free,afterCook:{title:'到餐桌享用刚做好的料理',thought:'做好了，趁热坐下来吃吧。'}},
 companion:{
  actorName:'同住者',
  groups:{...structuredClone(groups),
   desk:['给旅行日记挑封面','为周末的小旅行查路线','给相册写一段前言','把新画的插图排版','整理桌面文件夹','给收藏的曲子分类','为雨天选几首歌','给相册挑几张照片'],
   sofa:['在沙发上翻一本短篇集','读一章侦探小说','在沙发上记下一个故事开头','翻看新一期漫画','翻翻上个月的照片','在沙发上翻阅猫咪图鉴','重读最喜欢的一篇游记','翻一翻画册的彩页'],
   tidy:['把客房书架收拾好','整理客房床头柜','给客房的小盆栽浇水','把客房枕头拍松','把客房的窗台擦干净','理好床边的杂志','整理客房书桌','叠好客房里的薄毯']},
  extra:structuredClone(extra),intention:{...intention,wardrobe:'去客房衣柜看看。'},
  free:{...free,sofa:['在沙发上看漫画','想接着读上次没看完的那一话。'],desk:['整理电脑上的相片','把旅行照片挑一挑吧。']},
  afterCook:{title:'把点心带到桌边慢慢吃',thought:'坐下尝尝刚做好的点心。'}
 }
};
// Relative preferences. Availability, sleep, energy and repetition still apply.
Object.assign(profiles.primary,{
 bias:{desk:1.85,wardrobe:1.65,groom:1.3,entryMirror:1.25,shoes:1.15,cook:1.35,meal:1.1,
  phoneBili:1.4,phoneChat:1.25,tv:1.15,tvPick:1.15,sofa:.82,window:.95,stroll:1.15,nap:.8,tidy:.95,phoneRead:.8},
 byPhase:{dawn:{groom:1.2,wardrobe:1.25},afternoon:{desk:1.15,cook:1.2},dusk:{tv:1.35,tvPick:1.35}}
});
Object.assign(profiles.companion,{
 bias:{sofa:2.1,phoneRead:1.85,tidy:1.9,tv:1.65,tvPick:1.65,nap:1.5,desk:.8,
  wardrobe:.85,phoneChat:.4,phoneBili:.85,window:.38,stroll:.65,entryMirror:.75,shoes:.85,groom:.9,cook:.92,meal:1.05},
 byPhase:{dawn:{sofa:1.3},afternoon:{desk:1.25,tidy:1.35},dusk:{tv:1.5,tvPick:1.5,sofa:1.2}}
});
export const residentRoles=Object.freeze(Object.keys(profiles));
for(const [i,pr] of Object.values(profiles).entries()){
 // Both homes share the architecture. Their residents prefer different times and stops.
 pr.groups.garden=i?['沿着庭院的汀步散步','到院里看看树影','去庭院绕一小圈']:['沿南边草坪散步','到庭院里看看小树','绕过门廊去院里透透气'];
 pr.groups.terrace=i?['去木露台坐一会儿','在长凳上听风休息','坐在露台边看树影']:['坐在木露台的长凳上休息','去客厅窗外的长凳歇脚','到露台上坐坐'];
 pr.free.garden=[pr.groups.garden[0],i?'趁光线柔和，去院子里转转。':'坐得有点久，去院子里走一圈吧。'];
 pr.free.terrace=[pr.groups.terrace[0],i?'长凳靠窗那一边正好很安静。':'去露台吹吹风，歇会儿再回来。'];
 Object.assign(pr.bias,{garden:i?.88:1.35,terrace:i?1.45:1});
 Object.assign(pr.byPhase.dusk,{garden:i?1.8:1.1,terrace:i?1.45:1.1});
 for(const [kind,titles] of Object.entries(pr.extra))pr.groups[kind].push(...titles);
 pr.pool=Object.entries(pr.groups).flatMap(([kind,titles])=>titles.map(title=>({kind,title})));
}
import {catalog,itemOf,setClock} from '../web/routine-config.mjs';
const allowed=(cfg,kind)=>!cfg||cfg.items[kind]?.enabled!==false;
const customEvent=e=>({customId:e.id,...(e.motionId?{motionId:e.motionId}:{}),kind:e.kind,title:e.title,thought:e.note,periods:e.periods});
const permits=(e,phase)=>!e.customId||e.periods?.includes(phase);
const quantity=(cfg,rng)=>cfg?cfg.low+Math.floor(rng()*(cfg.high-cfg.low+1)):2+Math.floor(rng()*3);
const profileOf=(p,role)=>profiles[(role||p?.role)==='companion'?'companion':'primary'];
export const kinds=[...Object.keys(profiles.primary.groups),'stroll','phoneRead','phoneBili','phoneChat'];
const phaseOf=h=>h<5||h>=20?'night':h<10?'dawn':h<17?'afternoon':'dusk';
const pad=n=>String(n).padStart(2,'0');
export const localDay=d=>[d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-');
const clock=n=>pad(Math.floor(n/60))+':'+pad(n%60);
const byTime=(a,b)=>a.at.localeCompare(b.at);
const live=e=>e.state==='pending'||e.state==='doing';
export const validSlot=(periods,at)=>periods?.includes(phaseOf(Number(at?.slice(0,2))));
export function reschedule(e,now){
 if(!e.customId||validSlot(e.periods,e.at))return;
 const [h,m]=e.at.split(':').map(Number);
 const start=Math.max(h*60+m,now.getHours()*60+now.getMinutes());
 for(let minute=start;minute<1440;minute+=60-minute%60){
  if(validSlot(e.periods,clock(minute))){e.at=clock(minute);return}
 }
 e.state='expired';
}
function issue(message,status=400){throw Object.assign(new Error(message),{status})}
function choose(items,rng){return items[Math.floor(rng()*items.length)]}
export const residentLabels=residentRoles.map(k=>profiles[k].actorName);
function suggestion(p,rng,avoid=[],role,cfg,phase){
 const pr=profileOf(p,role),pool=pr.pool.filter(o=>allowed(cfg,o.kind));
 if(cfg){
  for(const a of cfg.custom)if(a.enabled&&(!phase||a.periods.includes(phase)))pool.push(customEvent(a));
  // A small pool can have fewer enabled titles than the daily quota.
  if(!pool.length&&cfg.items.stroll.enabled)pool.push({kind:'stroll',title:pr.free.stroll[0]});
 }
 const forbidden=new Set(p.history.flatMap(day=>day.used));
 const offered=o=>o.customId||!['wash','groom','bathroom','shoes','entryMirror','meal','garden','terrace'].includes(o.kind)||!p.homeAvailable||p.homeAvailable.includes(o.kind);
 const fresh=pool.filter(o=>offered(o)&&!forbidden.has(o.title)&&!p.events.some(e=>e.title===o.title));
 const unused=fresh.filter(o=>!p.used.includes(o.title));
 const historic=new Set(p.history.flatMap(day=>day.events.map(e=>e.title)));
 const archive=new Set((p.archive||p.history).flatMap(day=>day.used));
 const unseen=unused.filter(o=>!archive.has(o.title));
 const list=unseen.length?unseen:unused.length?unused:fresh.length?fresh:pool.filter(o=>offered(o)&&!historic.has(o.title)&&!p.events.some(e=>e.title===o.title));
 if(!list.length&&cfg){
  const candidates=pool.filter(offered);
  const freshToday=candidates.filter(o=>!p.events.some(e=>live(e)&&e.title===o.title));
  list.push(...(freshToday.length?freshToday:candidates));
  if(!list.length&&cfg.items.stroll.enabled)list.push({kind:'stroll',title:pr.free.stroll[0]});
 }
 if(!list.length)issue('近期主题已用完，可以自定义一件事。',409);
 // Prefer unused activity families today, then vary the first activity across days.
 const varied=list.filter(o=>!avoid.includes(o.kind)),choices=varied.length?varied:list;
 if(!cfg)return choose(choices,rng);
 const counts=new Map();
 for(const o of choices)counts.set(o.kind,(counts.get(o.kind)||0)+1);
 const weight=o=>(itemOf(cfg,o)?.weight||1)/(o.customId?1:counts.get(o.kind));
 let n=rng()*choices.reduce((sum,o)=>sum+weight(o),0);
 return choices.find(o=>(n-=weight(o))<0)||choices.at(-1);
}
function add(p,s,at,edited=false){
 const e={id:randomUUID(),...s,at,state:'pending',edited};p.events.push(e);
 if(!p.used.includes(e.title))p.used.push(e.title);
 return e;
}
import {hours,nightAt} from '../web/routine-config.mjs';
function generate(p,n,rng,cfg){
 const [,wake,bed]=hours(cfg),start=(wake+1)*60,span=(bed-2)*60-start;
 const last=p.history.at(-1),avoid=p.events.filter(live).map(e=>e.kind);
 for(let i=0;i<n;i++){
  const mins=start+Math.floor((i+.15+rng()*.63)*span/n);
  const g=suggestion(p,rng,i===0&&last?.events.length?[...avoid,last.events[0].kind]:avoid,p.role,cfg,phaseOf(mins/60));
  add(p,g,clock(mins));avoid.push(g.kind);
 }
 p.events.sort(byTime);
}
export function openDay(old,now=new Date(),rng=Math.random,role=old?.role||'primary',cfg){
 const date=localDay(now),targetRole=role==='companion'?'companion':'primary';if(old?.date===date&&(old.role||'primary')===targetRole)return old;
 const start=new Date(now);start.setDate(start.getDate()-35);
 // Keep the previous seven-day field for v1 readers and extend deduplication separately.
 const archive=old?[...(old.archive||old.history),{date:old.date,events:old.events,used:old.used,changes:old.changes}].filter(d=>d.date>=localDay(start)&&d.date<date).slice(-35):[];
 const cutoff=new Date(now);cutoff.setDate(cutoff.getDate()-7);
 const history=archive.filter(d=>d.date>=localDay(cutoff)).slice(-7);
 const p={version:1,role:targetRole,date,revision:1,editVersion:1,history,archive,homeAvailable:old?.homeAvailable||null,events:[],used:[],changes:[],active:null,recent:old?.recent?.slice(-8)||[],phase:null,adjusted:false};
 generate(p,quantity(cfg,rng),rng,cfg);return p;
}
const record=(p,op,id,now)=>{const e=p.events.find(x=>x.id===id);p.changes.push({op,id,title:e?.title,time:e?.at,at:now.toISOString()});if(p.changes.length>120)p.changes.shift()};
function release(p){if(p.active?.event){const e=p.events.find(o=>o.id===p.active.event);if(e?.state==='doing')e.state='pending'}p.active=null}
export function editAgenda(p,cmd,now=new Date(),rng=Math.random,role,cfg){
 // Only confirmed additions have receipts. Keep them with this resident's
 // day, out of published rows and archives. A lost reply may be retried with
 // either the old revision or a freshly fetched one.
 let receipt;
 if(cmd.op==='add'&&cmd.requestId!==undefined&&cmd.date===p.date){
  const {requestId}=cmd;
  if(typeof requestId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(requestId))issue('日程请求编号无效。');
  const key=JSON.stringify([cmd.customId,cmd.kind,cmd.title,cmd.at,cmd.video]);
  const prior=p.addReceipts?.find(r=>r.requestId===requestId);
  if(prior){
   if(prior.key!==key)issue('本次添加的内容已变更，请重新打开日程。',409);
   return false;
  }
  receipt={requestId,key};
 }
 if(cmd.date!==p.date||(cmd.editVersion===undefined?cmd.revision!==p.revision:cmd.editVersion!==(p.editVersion||1)))issue('计划已更新，请核对最新安排后再保存。',409);
 const {op}=cmd,e=p.events.find(x=>x.id===cmd.id);let changedId=cmd.id;
 if(!['add','edit','replace','cancel','done','first','regenerate'].includes(op))issue('未知的日程操作。');
 if(!['add','regenerate'].includes(op)&&!e)issue('找不到这件事。',404);
 if(op==='add'||op==='edit'){
  const title=typeof cmd.title==='string'?cmd.title.trim():'',video=String(cmd.video||'').trim();
  const custom=cmd.customId&&cfg?.custom.find(o=>o.id===cmd.customId&&o.enabled);
  if(cmd.customId&&!custom)issue('原活动已停用、删除或不适用，请更换活动或取消安排。');
  if(op==='edit'&&e.state==='expired'&&custom){
   const next={customId:custom.id,periods:custom.periods,at:clock(now.getHours()*60+now.getMinutes())};
   reschedule(next,now);
   if(next.state==='expired')issue('今天已无可用时段，请调整日程设置或更换活动。');
   if(cmd.at<next.at)issue('请从 '+next.at+' 起选择允许的时间。');
  }
  if(custom&&!validSlot(custom.periods,cmd.at))issue('请选择这项活动允许的时间。');
  const kind=custom?custom.kind:eventKind(cmd.kind,title);
  if(!title||title.length>60||!custom&&!kinds.includes(kind)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(cmd.at))issue('请填写 1 至 60 字的名称、活动和有效时间。');
  if(video&&(cmd.kind!=='tv'||!/^BV[0-9a-zA-Z]{10}$/.test(video)))issue('指定视频请填写完整的 BV 号。');
  const entry=custom?{...customEvent(custom),title,ownTitle:title!==custom.title,video:''}:{title,kind,video,customId:undefined,motionId:undefined,periods:undefined,thought:undefined,ownTitle:undefined};
  if(op==='add'){if(p.events.length>=64)issue('今日记录已满。');changedId=add(p,entry,cmd.at,true).id}
  else{if(p.active?.event===e.id)release(p);Object.assign(e,entry,{at:cmd.at,edited:true,...(e.state==='expired'?{state:'pending'}:{})});if(!p.used.includes(title))p.used.push(title)}
 }else if(op==='first'){
  if(!live(e))issue('这件事已经结束了。');
  const at=clock(now.getHours()*60+now.getMinutes());
  if(e.customId&&!validSlot(e.periods,at))issue('当前不在该活动允许的时段内，已保留原安排。');
  e.at=at;e.edited=true;p.first=e.id;
 }else if(op==='regenerate'){
  // Replan only automatic appointments that haven't started. A TV picker
  // reserves a pending row through forEvent before it becomes "doing".
  const reserved=[p.first,p.active?.event,p.active?.forEvent];
  p.events=p.events.filter(x=>x.state==='done'||x.state==='doing'||
   (x.edited&&x.state!=='cancelled')||(x.state==='pending'&&reserved.includes(x.id)));
  const pending=new Set(p.events.filter(live).map(x=>x.id));
  if(p.first&&!pending.has(p.first))delete p.first;
  if([p.active?.event,p.active?.forEvent].some(id=>id&&!pending.has(id)))release(p);
  // Expired manual entries can be edited later. They take storage but do
  // not count towards today's quota, as in the agenda progress indicator.
  const remaining=quantity(cfg,rng)-p.events.filter(x=>x.state!=='expired').length;
  generate(p,Math.max(0,Math.min(remaining,64-p.events.length)),rng,cfg);
 }else if(op==='replace'){
  const s=suggestion(p,rng,p.events.filter(o=>o.id!==e.id&&live(o)).map(o=>o.kind),role,cfg,phaseOf(Number(e.at.slice(0,2))));
  if(p.active?.event===e.id)release(p);Object.assign(e,{customId:undefined,motionId:undefined,periods:undefined,thought:undefined,ownTitle:undefined},s,{video:'',state:'pending',edited:true});p.used.push(s.title);
 }else{
  if(p.active?.event===e.id)release(p);e.state=op==='done'?'done':'cancelled';e.edited=true;
 }
 p.events.sort(byTime);p.revision++;p.editVersion=(p.editVersion||1)+1;record(p,op,changedId||'',now);
 if(receipt)p.addReceipts=[...(p.addReceipts||[]).slice(-127),receipt];
 return true;
}
// Normalize legacy cooking entries without touching archived days or unrelated titles.
function eventKind(kind,title){
 if(['stroll','tidy','sofa'].includes(kind)){
  if(/露台.*(?:长凳|休息|坐)|庭院长凳/.test(title))return 'terrace';
  if(/(?:庭院|院子).*(?:散步|走走|溜达)/.test(title))return 'garden';
 }
 if(kind==='dining'||kind==='meal')return 'meal';
 return (kind==='cook'||kind==='tidy'||!kind)&&/吃(?:早|午|晚)?[饭餐]|用餐|就餐/.test(title)?'meal':kind;
}
// A switch and its intermediate playback reports can be coalesced while the
// previous pulse is in flight. Check the final report against the appointment,
// including older snapshots where the active copy did not carry the BV.
export function watchEnded(p,tv){
 const a=p.active;
 if(a?.kind!=='tv'||!a.beganAt||tv?.power!==true||tv.state!=='ended')return false;
 const requested=(a.event&&p.events.find(e=>e.id===a.event)?.video)||a.video;
 return !requested||tv.video===requested;
}
function eligible(kind,c,video=''){
 if(c.cooldown?.has(kind))return false;
 if(kind==='tidy')return true;
 if(kind==='tvPick')return c.available.includes(kind)&&c.tv?.power===false;
 if(kind==='tv')return c.available.includes('tv')&&c.tv?.power&&c.tv.state==='playing'&&(!video||c.tv.video===video);
 return c.available.includes(kind);
}
// Light phases change earlier than the sleep clock. Only a manual night
// preview may send an awake resident to bed before the real bedtime.
export function sleepDue(life,now,cfg){
 return life.sleep==='asleep'||nightAt(cfg,now.getHours());
}
import {wet,freeFactor,outdoor} from '../web/home-weather.mjs';
export function chooseFree(p,c,life,rng=Math.random,role,cfg){
 const phase=c.phase,energy=life.energy,mood=life.mood,pr=profileOf(p,role);
  if(life.sleep==='asleep')return 'sleep';
 const washPeriod=phase==='dawn'?'morning':phase==='night'?'evening':'';
 if(washPeriod&&!p.washed?.[washPeriod]&&allowed(cfg,'wash')&&eligible('wash',c))return 'wash';
 if(!c.realClock&&phase==='night'&&eligible('sleep',c))return 'sleep';
 const recentlyAte=p.recent.slice(-4).includes('meal');
 const weights={meal:recentlyAte||phase==='night'?0:phase==='afternoon'?2:5,wash:!washPeriod&&phase==='dusk'&&!p.washed?.evening?4:0,groom:phase==='dawn'?3:1.4,
  bathroom:p.recent.slice(-5).includes('bathroom')?0:1.1,shoes:phase==='dawn'?2.4:.85,entryMirror:phase==='dawn'?3:1,desk:phase==='afternoon'?5:2,sofa:mood<45?5:3,window:mood<55?5:2,wardrobe:phase==='dawn'?4:1,
  nap:p.napped&&c.realClock&&(c.noon||p.recent.at(-1)==='nap')?0:energy<40?10:phase==='afternoon'?1:.25,cook:recentlyAte?0:['dawn','dusk'].includes(phase)?2:1,tv:phase==='dusk'?7:4,tvPick:phase==='dusk'?5:2,tidy:.45,stroll:energy>65?5:2,phoneRead:energy<45?3:2,phoneBili:2,phoneChat:mood<55?3:2};
 if(phase!=='night'&&!p.recent.slice(-2).some(k=>k==='garden'||k==='terrace')){
  weights.garden=energy<32?.32:phase==='dawn'?5:3.4;
  weights.terrace=energy<48||phase==='dusk'?4:2.45;
 }
 const pair=c.company?.();
 const factor=k=>k==='meal'&&pair?.waiting&&p.recent.at(-1)==='waitMeal'?0:freeFactor(k,c.weather,pair,cfg?.closeness);
 const options=Object.entries(weights).filter(([k,w])=>w>0&&allowed(cfg,k)&&(k!=='tvPick'||allowed(cfg,'tv'))&&eligible(k,c)).map(([k,w])=>{
  w*=(cfg?.items[k]?.weight||1)*(pr.bias[k]??1)*(pr.byPhase[phase]?.[k]??1);
  if(energy<35&&['desk','wardrobe','cook','tidy'].includes(k))w*=.32;
  for(let i=0;i<p.recent.length;i++)if(p.recent[i]===k)w*=Math.min(.93,.06+.19*(p.recent.length-1-i));
  if(k.startsWith('phone')&&p.recent.slice(-2).some(v=>v.startsWith('phone')))w*=.30;
  return [k,w*factor(k)];
 }).filter(([,w])=>w>0);
 for(const a of cfg?.custom||[]){
  if(!a.enabled||!a.periods.includes(phase)||!eligible(a.kind,c))continue;
  const last=p.recent.lastIndexOf(a.id);
  if(!factor(a.kind))continue;
  options.push([a.id,factor(a.kind)*a.weight*(last<0?1:Math.min(.93,.06+.19*(p.recent.length-1-last)))]);
 }
 if(!options.length)return allowed(cfg,'tidy')&&eligible('tidy',c)?'tidy':eligible('stroll',c)?'stroll':'idle';
 let roll=rng()*options.reduce((s,o)=>s+o[1],0);
 return (options.find(o=>(roll-=o[1])<0)||options.at(-1))[0];
}
export function drive(p,c,life,now=new Date(),rng=Math.random,role,cfg){
 const token=p.active?.token;
 const changed=decide(p,c,life,now,rng,role,cfg);
 const relabel=refreshWindow(p,c.weather,role);
 if(p.active&&p.active.kind!=='sleep'&&(!p.active.duration||token!==p.active.token)){
  setClock(p.active,cfg);return true;
 }
 return changed||relabel;
}
export function refreshWindow(p,weather,role){
 const a=p.active;
 if(!weather||a?.kind!=='window'||a.customId||a.event||a.explicit)return false;
 const normal=profileOf(p,role).free.window;
 const title=weather==='rain'?'在窗边听雨':weather==='snow'?'在窗边看雪':normal[0];
 if(a.title===title||![normal[0],'在窗边听雨','在窗边看雪'].includes(a.title))return false;
 a.title=title;a.thought=wet(weather)?'在窗边停一会儿。':normal[1];p.revision++;return true;
}
function decide(p,c,life,now,rng,role,cfg){
 const pr=profileOf(p,role);
 const at=clock(now.getHours()*60+now.getMinutes()),t=now.getTime();
 const phase=c.phase||phaseOf(now.getHours());let changed=false;
 // A late tick may deliver the arrival deadline together with the phase change.
 // Settle the matching token before sleep or a phase transition can release it.
 const sleeping=life.sleep==='asleep'||(c.realClock!==false&&sleepDue(life,now,cfg)&&eligible('sleep',c)&&!(Date.parse(life.wakeUntil)>t));
 // A locked layer cannot satisfy an automatic change. Keep inspection and
 // preparation tasks; cancel only actual requests to put on a different item.
 if(c.pins?.outfit||c.pins?.shoe){
  const conflicts=e=>{
   const plan=itemPlan(e.kind,e.title);
   return plan?.action==='wear'&&!!c.pins[e.kind==='shoes'?'shoe':'outfit'];
  };
  for(const e of p.events){
   if(!live(e)||e.at>at||!conflicts(e))continue;
   if(p.active?.event===e.id)release(p);
   if(p.first===e.id)delete p.first;
   e.state='cancelled';record(p,'固定穿搭，跳过换装',e.id,now);
   p.editVersion=(p.editVersion||1)+1;changed=true;
  }
  if(p.active&&conflicts(p.active)){release(p);changed=true}
 }
 const old=p.active;let serve=false;
 // Keep the chair reservation and the action token. Only the eating phase gets
 // a meal clock, utensils and a completed meal. A timeout wins a boundary tie.
 if(!sleeping&&old?.waitMeal&&c.completed!==old.token&&(!old.endsAt||old.endsAt>t)&&c.company?.()?.dining){
  old.waitMeal=false;old.title='在餐桌用餐';old.thought='饭菜上桌了，一起吃吧。';
  if(old.beganAt)old.beganAt=t;
  setClock(old,cfg);changed=true;
 }
 if(old&&(!sleeping||old.beganAt&&old.endsAt<=t)&&c.completed===old.token&&
    (!old.event||eligible(old.kind,c,old.video)||watchEnded(p,c.tv))){
  if(old.event){const e=p.events.find(x=>x.id===old.event);if(e){e.state='done';p.editVersion=(p.editVersion||1)+1;record(p,'完成',e.id,now)}}
  if(old.kind==='wash'){
   p.washed??={};
   if(phase==='dawn')p.washed.morning=true;
   if(phase==='night'||phase==='dusk')p.washed.evening=true;
  }
  serve=old.kind==='cook'&&allowed(cfg,'meal')&&eligible('meal',c);
  p.recent.push(old.waitMeal?'waitMeal':old.customId||old.kind);p.recent=p.recent.slice(-8);p.active=null;changed=true;
 }
  if(sleeping){
   // Ignore stale completions and keep interrupted appointments pending.
   if(p.active?.resting&&p.active.kind==='sleep'&&p.phase===phase)return false;
   if(p.active?.kind==='sleep'){
    p.active.resting=true;p.active.phase=phase;
   }else{
    release(p);
    p.active={kind:'sleep',resting:true,phase,title:pr.free.sleep[0],thought:pr.free.sleep[1],token:randomUUID(),since:t};
   }
   p.phase=phase;p.revision++;return true;
  }
  if(p.active?.resting||c.realClock&&p.active?.kind==='sleep'){
   release(p);changed=true;
  }
 for(const e of p.events){
  if(live(e)&&!e.customId&&e.kind!==eventKind(e.kind,e.title)){
   if(p.active?.event===e.id)release(p);
   e.kind=eventKind(e.kind,e.title);p.editVersion=(p.editVersion||1)+1;changed=true;
  }
 }
 if(p.phase!==phase){
  const pair=p.events.filter(e=>e.state==='pending'&&!e.edited&&!e.customId&&e.at>at);
  if(p.phase&&!p.adjusted&&pair.length>=2&&(life.energy<45||rng()<.3)){
   [pair[0].at,pair[1].at]=[pair[1].at,pair[0].at];p.events.sort(byTime);p.adjusted=true;p.editVersion=(p.editVersion||1)+1;
   record(p,pr.actorName+'调整待办顺序',pair[1].id,now);changed=true;
  }
  p.phase=phase;changed=true;
 }
 if(p.active?.kind==='tidy'&&!p.active.event&&p.active.title==='在屋里走走'&&eligible('stroll',c)){
  p.active={...p.active,kind:'stroll',token:randomUUID(),since:t,thought:pr.free.stroll[1]};changed=true;
 }
 // A fallback film may be watched freely. Leave a different requested episode pending.
 if(p.active?.kind==='tvPick'&&allowed(cfg,'tv')&&eligible('tv',c)){p.active={kind:'tv',title:pr.free.tv[0],thought:pr.free.tv[1],phase,token:randomUUID(),since:t};changed=true}
 // A permitted start may finish across the boundary. An interrupted item
 // whose last valid slot is over must not linger as an impossible appointment.
 const inProgress=e=>e.id===p.active?.event&&p.active.beganAt;
 if(p.active?.customId&&!p.active.beganAt&&!permits(p.active,phase)){release(p);changed=true}
 if(c.realClock!==false){
  let moved=false;
  for(const e of p.events){
   if(e.customId&&live(e)&&!inProgress(e)&&e.at<=at&&!permits(e,phase)){
    const next={...e,at};reschedule(next,now);
    if(next.state==='expired')e.state='expired';
    else if(next.at>at){e.at=next.at;moved=true}
    else continue;
    if(p.first===e.id)delete p.first;
    p.editVersion=(p.editVersion||1)+1;changed=true;
   }
  }
  if(moved)p.events.sort(byTime);
 }
 const canStart=e=>allowed(cfg,'tvPick')&&e.kind==='tv'&&eligible('tvPick',c)&&(!p.pickUntil||p.pickUntil<=t);
 const dueList=p.events.filter(e=>live(e)&&
  (!wet(c.weather)||!outdoor(e.kind)||e.edited||e.id===p.first||e.id===p.active?.event)&&(permits(e,phase)||inProgress(e))&&e.at<=at&&(eligible(e.kind,c,e.video)||canStart(e)));
 // Consume a due dining event instead of scheduling a second meal. A player's
 // explicit first choice can interrupt the transition on any pulse.
 const first=dueList.find(e=>e.id===p.first);
 // Hold a real nap until its deadline, even across the 14:00 boundary.
 // Night sleep, explicit choices and due appointments retain priority.
 if(cfg&&c.realClock&&now.getHours()===13&&life.energy<45&&!p.napped&&eligible('nap',c)&&
    allowed(cfg,'nap')&&!(Date.parse(life.wakeUntil)>t)&&!dueList.length){
  p.napped=true;changed=true;
  if(p.active?.kind!=='nap'){
   release(p);p.active={kind:'nap',phase,title:pr.free.nap[0],thought:pr.free.nap[1],token:randomUUID(),since:t};
  }
 }
 if(cfg&&p.active?.kind==='nap'&&now.getHours()===13&&!p.napped){p.napped=true;changed=true}
 const serving=(serve||p.active?.afterCook)&&allowed(cfg,'meal')&&eligible('meal',c);
 // A pulse may arrive late after page handover. Consume 'first' once and
 // let a newly due appointment interrupt, without ping-ponging older ones.
 const since=new Date(p.active?.since||t);
 const started=clock(since.getHours()*60+since.getMinutes());
 const interrupt=cfg&&!first&&p.active?.event&&dueList.find(e=>e.state==='pending'&&e.at>started);
 const due=first||interrupt||dueList.find(e=>e.id===p.active?.event)||(serving&&dueList.find(e=>e.kind==='meal'))||dueList[0];
 if(serving&&!first&&(!cfg||!due)&&due?.kind!=='meal'){
  if(serve){
   p.active={kind:'meal',afterCook:true,title:pr.afterCook.title,thought:pr.afterCook.thought,phase,token:randomUUID(),since:t};
   changed=true;
  }
 }else if(due&&canStart(due)){
  release(p);p.pickUntil=t+120000;
  p.active={kind:'tvPick',title:pr.free.tvPick[0],thought:pr.free.tvPick[1],phase,token:randomUUID(),since:t,video:due.video||'',forEvent:due.id};
  changed=true;
 }else if(due){
  if(cfg&&first){delete p.first;changed=true}
  if(p.active?.event!==due.id){release(p);p.active={event:due.id,kind:due.kind,title:due.title,customId:due.customId,...(due.motionId?{motionId:due.motionId}:{}),periods:due.periods,video:due.video||'',thought:due.thought||pr.intention[due.kind]||pr.free[due.kind]?.[1],token:randomUUID(),since:t};due.state='doing';changed=true}
 }else if(p.active?.kind==='tvPick'&&t-p.active.since<(p.active.duration||25)*1000&&(!p.active.forEvent||p.events.some(e=>live(e)&&e.id===p.active.forEvent))&&c.tv&& !['paused','error','ended'].includes(c.tv.state)){
  // Keep choosing until the real player advances or the loading deadline expires.
 }else if(!p.active||p.active.event||(p.active.phase!==phase&&(!cfg||p.active.kind==='sleep'||c.realClock===false&&phase==='night'))||!eligible(p.active.kind,c)||p.active.kind==='tvPick'&&t-p.active.since>=(p.active.duration||25)*1000||p.active.forEvent||c.unavailable===p.active.token){
  release(p);
  const kind=chooseFree(p,{...c,phase,noon:now.getHours()===13},life,rng,role,cfg);
  const custom=cfg?.custom.find(e=>e.id===kind);
  const selected=custom?customEvent(custom):{kind,title:pr.free[kind]?.[0]||'等候通道',thought:pr.free[kind]?.[1]||''};
  if(!custom&&kind==='meal'&&c.company?.()?.waiting){
   selected.title='坐在餐桌旁等开饭';selected.thought='坐在餐桌旁，等厨房忙完。';selected.waitMeal=true;
  }
  if(!custom&&kind==='window'&&wet(c.weather)){
   selected.title=c.weather==='rain'?'在窗边听雨':'在窗边看雪';selected.thought='在窗边停一会儿。';
  }
  const pin=kind==='shoes'?c.pins?.shoe:kind==='wardrobe'?c.pins?.outfit:null;
  if(pin&&itemPlan(kind,selected.title)?.action==='wear'){
   selected.title=kind==='shoes'?'整理鞋柜':'整理衣柜';selected.thought='保留当前固定穿搭';
  }
  p.active={...selected,phase,token:randomUUID(),since:t};changed=true;
 }
 if(changed)p.revision++;
 return changed;
}
export function publicAgenda(p){return {date:p.date,revision:p.revision,editVersion:p.editVersion||1,events:p.events.map(activityView),active:activityView(p.active),changes:p.changes.slice(-4),kinds}}
