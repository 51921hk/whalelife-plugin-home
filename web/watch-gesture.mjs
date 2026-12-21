/*! SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
// Per-page response cues. No text, timers, audio or session state here.
const windows=[null,null];
export function clearTalk(){windows.fill(null)}
export function cueTalk(replies,guestKey,time=performance.now()){
 clearTalk();
 for(const r of replies){
  const n=r.line?.trim().length;if(!n)continue;
  const end=time+Math.min(8000,1800+95*n);
  windows[Number(r.speaker===guestKey)]={start:time,end};time=end+220;
 }
}
export function talking(guest,time){
 const period=windows[Number(guest)];
 return !!period&&time>=period.start&&time<period.end;
}
