/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
// Fictional site at 25° N on the local UTC offset's central meridian.
// No location lookup. The horizon follows civil time (including DST changes).
// Geometric sky, no refraction, terrain horizon or eclipse darkening. The
// truncated lunar series is for visual use near the present epoch.
const rad=Math.PI/180, sin=Math.sin, cos=Math.cos;
const north=sin(25*rad),equator=cos(25*rad);
const angle=deg=>(deg%360)*rad;

// Days from J2000.0. Solar approximation and mean sidereal time adapted
// from USNO Astronomical Applications, /faq/sun_approx and /faq/GAST.
export function celestial(date=new Date(),hour){
 let time=date;
 if(Number.isFinite(hour)){
  time=new Date(date.getTime());
  time.setHours(0,0,0,Math.round(hour*3600000));
 }
 const d=time.getTime()/86400000-10957.5;
 const meridian=angle(280.46061837+360.98564736629*d-time.getTimezoneOffset()/4);
 const tilt=angle(23.4393-.0000003563*d);
 const anomaly=angle(357.529+.98560028*d);
 const solar=angle(280.459+.98564736*d+1.915*sin(anomaly)+.020*sin(2*anomaly));

 // Leading lunar terms (Meeus, Astronomical Algorithms, ch. 47). Include
 // evection and variation to avoid the drift of a fixed synodic-month clock.
 const t=d+69/86400; // approximate terrestrial time in the current era
 const mean=angle(218.3164477+13.17639648*t);
 const m=angle(134.9633964+13.06499295*t); // anomaly
 const f=angle(93.2720950+13.22935024*t);  // argument of latitude
 const e=angle(297.8501921+12.19074912*t); // elongation
 const lunar=mean+rad*(6.289*sin(m)+1.274*sin(2*e-m)+.658*sin(2*e)
  +.214*sin(2*m)-.185*sin(anomaly)-.114*sin(2*f)+.059*sin(2*e-2*m)
  +.057*sin(2*e-anomaly-m)+.053*sin(2*e+m)+.046*sin(2*e-anomaly)
  -.041*sin(anomaly-m)-.035*sin(e)-.030*sin(anomaly+m)+.015*sin(2*e-2*f));
 const lat=rad*(5.128*sin(f)+.280*sin(m+f)+.277*sin(m-f)+.173*sin(2*e-f)
  +.055*sin(2*e-m+f)+.046*sin(2*e-m-f)+.033*sin(2*e+f)+.017*sin(2*m+f));
 const km=385001-20905*cos(m)-3699*cos(2*e-m)-2956*cos(2*e)-570*cos(2*m);
 const delta=lunar-solar;
 const phase=delta/(Math.PI*2);
 const dot=cos(lat)*cos(delta),ratio=km/149597871;
 const illumination=.5+.5*(ratio-dot)/Math.sqrt(1+ratio*ratio-2*ratio*dot);
 // Ecliptic -> equatorial -> local East, Up, South. Subtract the observer's
 // displacement in body-distance units before normalizing (lunar parallax).
 function horizon(lon,beta,parallax){
  const x=cos(beta)*cos(lon),u=cos(beta)*sin(lon),v=sin(beta);
  const y=u*cos(tilt)-v*sin(tilt),z=u*sin(tilt)+v*cos(tilt);
  const w=x*cos(meridian)+y*sin(meridian),east=y*cos(meridian)-x*sin(meridian);
  const up=w*equator+z*north-parallax,south=w*north-z*equator;
  const length=Math.hypot(east,up,south);
  return [east/length,up/length,south/length];
 }
 return {sun:horizon(solar,0,0),moon:horizon(lunar,lat,6371/km),
  phase:phase-Math.floor(phase),illumination:Math.max(0,Math.min(1,illumination))};
}
