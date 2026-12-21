/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {openDay} from '../life/agenda.mjs';

const html=fs.readFileSync(new URL('../web/studio.html',import.meta.url),'utf8');
const ids=Array.from(html.matchAll(/\sid="([^"]+)"/g),m=>m[1]);
assert.equal(new Set(ids).size,ids.length);
const tv=html.split('id="tv-dialog"')[1].split('</dialog>')[0];
for(const key of ['film-list','film-play','film-delete','film-join','film-form','film-talk','film-seconds','film-freq','tv-power'])assert(tv.includes('id="'+key+'"'),key);
const atmos=html.split('id="home-atmosphere"')[1].split('id="doors"')[0];
assert(!/film-|id="agenda"/.test(atmos));
assert(html.split('id="life-dialog"')[1].split('</dialog>')[0].includes('id="agenda"'));
const plugin=fs.readFileSync(new URL('../plugin.yaml',import.meta.url),'utf8');
assert(!/\blife\b/.test(plugin));

let day=openDay(null,new Date(2026,0,1),()=>.999);
day.homeAvailable=['desk','cook','sofa','tv','wardrobe','tidy'];
// A v1 archive is absent. Preserve every existing row when extending it.
delete day.archive;
for(let i=1;i<=80;i++){
 const prev=day;
 day=openDay(JSON.parse(JSON.stringify(day)),new Date(2026,0,i+1),()=>.999);
 assert.equal(day.archive.length,Math.min(i,35));
 assert.deepEqual(day.archive.at(-1).events,prev.events);
 const used=new Set(day.archive.flatMap(d=>d.used));
 assert.equal(day.events.length,4);
 for(const event of day.events)assert(!used.has(event.title),event.title);
}
console.log('80 consecutive days, 35-day exclusion, v1 import, TV and life panel ownership passed.');
