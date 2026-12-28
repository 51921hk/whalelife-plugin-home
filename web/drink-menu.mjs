/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {roomAt} from './resident-path.mjs';
import {physical,present} from './roommates.mjs';
// Shared by the street display, inventory, and transient conversation topics.
export const drinks=[
 ['coffee','冰美式',false,'深烘焙，微苦回甘','#7e5141','清苦的咖啡香，精神了一点。'],
 ['peach','蜜桃气泡水',false,'白桃果香，细密气泡','#e98b90','细小的气泡带着一丝桃香。'],
 ['matcha','抹茶拿铁',false,'青茶与柔和奶香','#72986a','茶香过后是柔和的奶味。'],
 ['oolong','乌龙茶',false,'清爽焙香，无糖','#ba823d','茶味清爽，嘴里还留着焙香。'],
 ['berry','草莓牛奶',false,'酸甜果粒，口感绵密','#db6184','草莓的小酸味刚好中和了奶甜。'],
 ['corn','热玉米浓汤',true,'甜玉米粒，浓郁醇香','#daa12c','喝到几粒甜玉米，暖乎乎的。'],
 ['cocoa','热可可',true,'黑巧与烘烤榛果香','#915843','热可可的香气停在鼻尖。'],
 ['lemon','蜂蜜柠檬茶',true,'温润蜜香，清新微酸','#c8a343','温热的蜜香里透着柠檬的清新。']
].map(([id,name,hot,flavor,color,sip])=>Object.freeze({id,name,hot,flavor,color,sip}));
export const drinkById=id=>drinks.find(d=>d.id===id);

const unavailable=new Set(['lying','sleep','nap','bathroom','bath','wardrobe','shoes','doorstep']);
export function offerable(p){
 if(!present(p)||p.outing||p.motion==='lie'||unavailable.has(p.kind))return false;
 const q=physical(p),room=roomAt(q.x,q.z);
 return !!room&&room!=='bath';
}
