/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
const clamp = n => Math.max(0, Math.min(1, n));
const two = n => String(n).padStart(2, '0');
const dateFormat = new Intl.DateTimeFormat('zh-CN', {month:'long', day:'numeric', weekday:'long'});

export function sunInfo(date = new Date()) {
 const hour = date.getHours() + date.getMinutes()/60 + date.getSeconds()/3600;
 const progress = clamp((hour - 6) / 12);
 const daylight = hour >= 6 && hour < 18;
 const altitude = daylight ? Math.sin(progress * Math.PI) : 0;
 const phase = hour < 5 ? '深夜' : hour < 7 ? '清晨' : hour < 11 ? '上午' :
  hour < 13 ? '正午' : hour < 17 ? '下午' : hour < 19 ? '黄昏' : hour < 23 ? '夜晚' : '深夜';
 return {hour, progress, daylight, altitude, phase, glow: daylight ? clamp(1-altitude/.38) : 0};
}
export const formatClock = (d=new Date()) => two(d.getHours())+':'+two(d.getMinutes());
export const formatSeconds = (d=new Date()) => formatClock(d)+':'+two(d.getSeconds());
export const formatDate = (d=new Date()) => dateFormat.format(d);
