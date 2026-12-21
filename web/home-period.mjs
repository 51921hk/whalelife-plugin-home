/*! SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
export const hours={dawn:6.8,afternoon:14,dusk:18.15,night:22.5};
export const phaseName={dawn:'清晨',afternoon:'午后',dusk:'黄昏',night:'夜晚'};
export function homeHour(mode,date=new Date()){
 return hours[mode]??date.getHours()+date.getMinutes()/60+date.getSeconds()/3600;
}
export const periodOf=h=>h<5||h>=20?'night':h<10?'dawn':h<17?'afternoon':'dusk';
export const quietSeconds=60;
export const routineTasks={
 dawn:[['厨房','在灶台做早饭'],['餐厅','吃早饭'],['客厅','去窗边看看']],
 afternoon:[['书房','用电脑工作'],['客厅','在屋里走走'],['客厅','在沙发上小憩'],['客厅','用手机看小说','phoneRead'],['客厅','用手机逛 B 站','phoneBili'],['客厅','在手机群里聊天','phoneChat']],
 dusk:[['餐厅','吃晚饭'],['厨房','在半岛台料理'],['客厅','在沙发上喝茶']],
 night:[['主卧','睡觉']]
};
export function routineLife(phase,sequence,now){
 const tasks=routineTasks[phase],index=sequence%tasks.length,[location,activity,activityKind]=tasks[index];
 return {location,activity,activityKind,sleep:phase==='night'?'asleep':'awake',updatedAt:new Date(now*1000).toISOString()};
}
export function fixtureKind(name){
 if(/笔记本电脑|电脑显示器|电脑屏幕|laptop|monitor/i.test(name))return 'screen';
 if(/小夜灯|台灯|落地灯|吊灯|顶灯|壁灯|吸顶灯|床头灯|灯具|lamp|light fixture/i.test(name))return 'lamp';
 return '';
}

