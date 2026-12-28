/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {physical} from './roommates.mjs';
import {drinks,drinkById,offerable} from './drink-menu.mjs';
import {roomAt} from './resident-path.mjs';

const $=id=>document.getElementById(id);
const giftTip=()=>matchMedia('(pointer:coarse)').matches?'回屋后靠近住户，轻点「递给」送出饮品。':'回屋后走到住户身边，按 F 递给对方。';
const markup=`
<header><div><small>南街　/　饮品站</small><h2 id="drink-title">街角自动贩卖机</h2></div>
<button type="button" id="drink-close" aria-label="关闭">×</button></header>
<div id="drink-tip"></div><div id="drink-shelf" aria-label="选择饮品"></div>
<div id="drink-receipt"></div>
<button type="button" id="drink-other" hidden></button>
<p role="status" id="drink-message"></p>
<footer><button id="drink-sip">现在喝</button><button id="drink-take">带回家</button></footer>`;
// Relief, seal, a two-colour label and a separate motif for each flavour.
const motifs=[
 '<path d="M11 32h13v3a6 6 0 0 1-13 0zM24 33c5-1 5 5 0 5M14 29l1-3m4 3 1-3"/>',
 '<path d="M18 30c-9-6-12 7 0 12 12-5 9-18 0-12m0 0q0-5 6-5-1 4-6 5l-3 7"/>',
 '<path d="M10 41l13-13M12 39q-4-11 14-13-1 16-14 13l6-1m-2-3v-4"/>',
 '<path d="M9 33h16q-8 16-16 0zm4 8h9m-5-11q-2-4 5-5-1 5-5 5z"/>',
 '<path d="M18 42q-14-14 0-13 14-1 0 13M14 26l4 3 4-3m-6 7h.1m4 1h.1m-2 3h.1"/>',
 '<path d="M13 35q0-10 5-10t5 10m-5 4V27m-4 3h8m-9 3h10m-5 9q-8-3-9-10 7 2 9 10 1-8 9-10-1 7-9 10z"/>',
 '<path d="M10 32h15v3q-7 14-15 0zM25 33q6 1-2 6M13 29q5-5 8-2l2 2m-6 7h1"/>',
 '<circle cx="18" cy="34" r="8"/><path d="M18 28v12m-5-9 10 6m0-6-10 6"/>'
];
function can(d){
 const i=drinks.indexOf(d);
 return `<svg viewBox="0 0 36 60" aria-hidden="true" width="34" height="56" fill="none">
 <ellipse cx="18" cy="56" rx="12" ry="2" fill="#343321" opacity=".12"/>
 <rect x="7" y="5" width="22" height="50" rx="5" fill="${d.color}"/>
 <path d="M7 17Q18 12 29 19V24Q18 17 7 21Z" fill="#fff2cb" opacity=".9"/>
 <path d="M8 13L10 7H26L28 13M9 52H27" fill="#f5e5bb" opacity=".36"/>
 <path d="M11 6H25M11 54H25" stroke="#879086" stroke-width="2.5" stroke-linecap="round"/>
 <path d="M11 10V49" stroke="white" stroke-width="2.5" opacity=".24"/><path d="M26 11V49" stroke="black" stroke-width="3" opacity=".09"/>
 <g stroke="#fffdf4" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.3">${motifs[i]}</g>
 </svg>`;
}
export function installDrinks({client,player,people,climate,feedback}){
 const dlg=document.createElement('dialog');dlg.id='drink-panel';dlg.setAttribute('aria-labelledby','drink-title');
 dlg.innerHTML=markup;document.body.append(dlg);
 const bag=$('first-drink'),shelf=$('drink-shelf'),sip=$('drink-sip'),take=$('drink-take'),message=$('drink-message');
 let inventory={revision:-1,held:null},choice=drinks[0],busy=false,other=false,shop=false;
 const change=$('drink-other');
 change.onclick=()=>{if(!busy){other=!other;render()}};
 const name=(which=other)=>$(which?'guest-name':'primary-name').textContent.trim()||(which?'同住者':'主住户');
 for(const d of drinks){
  const button=document.createElement('button');button.type='button';
  button.dataset.can=d.id;button.className=d.hot?'hot':'cold';
  button.innerHTML=can(d)+'<span><strong>'+d.name+'</strong><small>'+d.flavor+'</small></span><i>'+(d.hot?'热':'冷')+'</i>';
  button.onclick=()=>{choice=d;message.textContent='';render()};
  shelf.append(button);
 }
 function render(){
  const held=drinkById(inventory.held),d=held||choice;
  bag.hidden=!held;bag.textContent=held?'手持 · '+held.name:'';
  if(!dlg.open)return;
  $('drink-title').textContent=held?'手里的饮品':'街角自动贩卖机';
  shelf.hidden=!!held;
  for(const b of shelf.children)b.setAttribute('aria-pressed',String(b.dataset.can===d.id));
  $('drink-receipt').innerHTML=can(d)+'<span><small>'+(held?'随身携带':'已选择')+' · '+(d.hot?'热饮':'冷饮')+'</small><strong>'+d.name+'</strong></span>';
  const chilly=['rain','snow'].includes(climate().weather);
  $('drink-tip').textContent=held?(shop?'一次只能携带一份饮品，喝掉或送出后再来选吧。':giftTip()):
   chilly?'外面有点冷，来杯热饮暖暖手吧。':'挑一份喜欢的饮品，或带回家给住户。';
  sip.disabled=busy;take.disabled=busy;change.hidden=true;change.disabled=busy;
  if(held){
   const p=player(),targets=people();
   const near=i=>{
    if(!p||!offerable(targets[i]))return false;
    const q=physical(targets[i]);
    return roomAt(p.x,p.z)===roomAt(q.x,q.z)&&Math.hypot(q.x-p.x,q.z-p.z)<=2.35;
   };
   if(!busy&&!near(+other)&&near(+!other))other=!other;
   if(near(0)&&near(1)){
    change.textContent='改送给'+name(!other);change.hidden=false;
   }
   take.textContent=near(+other)?'递给'+name():'继续携带';take.dataset.op=near(+other)?'give':'close';
  }else {take.dataset.op='buy';take.textContent='带回家'}
 }
 function adopt(v){
  if(!v||v.revision<inventory.revision)return;
  inventory=v;render();
 }
 document.addEventListener('home:drink',e=>adopt(e.detail));
 function open(type,target=false){
  if(!player()||busy)return;
  other=!!target;shop=type==='vending';
  if(!shop&&!inventory.held)return;
  choice=drinks[['rain','snow'].includes(climate().weather)?6:0];
  message.textContent='';if(!dlg.open)dlg.showModal();
  render();$('drink-close').focus({preventScroll:true});
 }
 bag.onclick=()=>open('bag');
 $('drink-close').onclick=()=>dlg.close();
 window.addEventListener('home:suspend',()=>dlg.close());
 document.addEventListener('home:walk-end',()=>dlg.close());
 async function submit(op){
  if(op==='close')return dlg.close();
  const p=player();
  if(!p||busy||!dlg.open)return;
  const held=drinkById(inventory.held),d=held||choice,recipient=other?'companion':'primary';
  busy=true;render();shelf.inert=true;message.textContent='正在确认…';
  try{
   const result=await client.drink({op,id:d.id,revision:inventory.revision,player:{x:p.x,z:p.z},...(op==='give'?{resident:recipient}:{})});
   adopt(result?.drink);
   if(!result?.ok){message.textContent=result?.error||'状态已变化，请再试一次。';return}
   if(!held)window.dispatchEvent(new CustomEvent('home:dispense',{detail:{id:d.id}}));
   if(op==='give')document.dispatchEvent(new CustomEvent('home:gift',{detail:{resident:recipient,id:d.id}}));
   message.textContent='';dlg.close();
   feedback(op==='buy'?'取到了'+d.name+'，'+giftTip():
    op==='give'?name(recipient==='companion')+'开心地接过了'+d.name+'。':d.sip);
  }catch{message.textContent='暂时无法确认，请稍后再试。'}
  finally{busy=false;shelf.inert=false;render()}
 }
 sip.onclick=()=>void submit('sip');
 take.onclick=()=>void submit(take.dataset.op);
 return open;
}
