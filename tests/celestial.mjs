/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {celestial} from '../web/celestial.mjs';

const cycleDistance=(a,b)=>Math.min(Math.abs(a-b),1-Math.abs(a-b));
test('Sky follows the local clock and decimal-hour previews preserve the source date',t=>{
 const start=new Date(2026,11,25,6,46,59,800).getTime();
 t.mock.timers.enable({apis:['Date'],now:start});
 const source=new Date();
 assert.deepEqual(celestial(),celestial(source));
 assert.deepEqual(celestial(source,6.8),celestial(new Date(2026,11,25,6,48)));
 assert.deepEqual(celestial(source,0),celestial(new Date(2026,11,25)));
 assert.deepEqual(celestial(source,22.5),celestial(new Date(2026,11,25,22,30)));
 assert.equal(source.getTime(),start);
 t.mock.timers.tick(600000);
 assert.ok(celestial().sun[1]>celestial(source).sun[1]);
});

test('Changing local day and year preserves continuous unit directions',()=>{
 const end=new Date(2026,11,31,23,59,59,900),after=new Date(2027,0,1,0,0,0,100);
 const a=celestial(end),b=celestial(after);
 assert.deepEqual(celestial(end,24),celestial(new Date(2027,0,1)));
 for(const body of ['sun','moon']){
  assert.ok(Math.hypot(...a[body].map((v,i)=>v-b[body][i]))<.00002);
 }
 assert.ok(cycleDistance(a.phase,b.phase)<1e-6);
 for(let day=0;day<365;day++)for(const hour of [0,6,12,18]){
  const c=celestial(new Date(2026,0,1+day,hour));
  for(const body of [c.sun,c.moon])assert.ok(Math.abs(Math.hypot(...body)-1)<1e-12);
  assert.ok(c.phase>=0&&c.phase<1&&c.illumination>=0&&c.illumination<=1);
 }
});

test('Lunar quarters match UTC ephemeris and cycle continuously through conjunction',()=>{
 // Fred Espenak, https://astropixels.com/ephemeris/phasescat/phases2001.html
 const phases=[['2025-03-06T16:32Z',.25],['2025-03-14T06:55Z',.5],
  ['2025-03-22T11:30Z',.75],['2025-03-29T10:58Z',0],['2025-12-04T23:14Z',.5]];
 for(const [instant,target] of phases){
  const {phase,illumination}=celestial(new Date(instant));
  assert.ok(cycleDistance(phase,target)<.001,instant);
  assert.ok(Math.abs(illumination-(.5-.5*Math.cos(2*Math.PI*target)))<.006,instant);
 }
 const before=celestial(new Date('2025-03-29T09:58Z'));
 const after=celestial(new Date('2025-03-29T11:58Z'));
 assert.ok(before.phase>.99&&after.phase<.01);
 assert.ok(Math.abs(before.illumination-after.illumination)<.001);
});

test('Sun and bright Moon rise in the east and set in the west, with seasonal daylight',()=>{
 const equinox=new Date(2025,2,20);
 const morning=celestial(equinox,7).sun,evening=celestial(equinox,17).sun;
 assert.ok(morning[0]>.9&&morning[1]>0&&evening[0]<-.9&&evening[1]>0);
 assert.ok(celestial(equinox,12).sun[2]>.35&&celestial(equinox,0).sun[1]<0);
 const summer=new Date(2025,5,21),winter=new Date(2025,11,21);
 for(const h of [6,18])assert.ok(celestial(summer,h).sun[1]>0&&celestial(winter,h).sun[1]<0);
 const rising=celestial(new Date(2025,2,13,20)).moon;
 const setting=celestial(new Date(2025,2,14,4)).moon;
 assert.ok(rising[0]>.6&&rising[1]>0&&setting[0]<-.6&&setting[1]>0);
});
