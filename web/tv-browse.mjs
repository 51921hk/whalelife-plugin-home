/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
const $=id=>document.getElementById(id);

export function televisionBrowser(play,locationChanged){
 const panel=$('tv-browse'),grid=$('tv-grid'),label=$('tv-list-name'),notice=$('tv-list-status');
 let keyword='',page=1,more=false,loaded=false,controller=null;
 const pageUrl=()=>keyword?'https://search.bilibili.com/all?'+new URLSearchParams({keyword,page:String(page)}):'https://www.bilibili.com/v/popular/all';
 function card(item){
  const b=document.createElement('button');b.type='button';b.className='tv-card';b.dataset.video=item.id;b.onclick=()=>play(item.id);
  const cover=document.createElement('span');cover.className='tv-cover';
  if(item.cover){
   const img=document.createElement('img');img.alt='';img.loading='lazy';img.referrerPolicy='no-referrer';
   img.onerror=()=>img.remove();img.src=item.cover;cover.append(img);
  }
  if(item.duration){const time=document.createElement('span');time.textContent=item.duration;cover.append(time)}
  const title=document.createElement('strong');title.textContent=item.title;b.title=item.title;b.append(cover,title);
  if(item.author){const author=document.createElement('small');author.textContent=item.author;b.append(author)}
  return b;
 }
 function buttons(){
  $('tv-prev').disabled=!!controller||page<=1;$('tv-next').disabled=!!controller||!more||page>=50;
  $('tv-page').textContent='第 '+page+' 页';
 }
 async function load(nextKeyword=keyword,nextPage=page,user=false){
  controller?.abort();const job=new AbortController();controller=job;
  keyword=nextKeyword;page=nextPage;loaded=false;more=false;
  label.textContent=keyword?'“'+keyword+'”的搜索结果':'B 站热门';
  notice.textContent='正在读取视频…';$('tv-retry').hidden=true;grid.replaceChildren();panel.scrollTop=0;
  buttons();locationChanged(pageUrl(),user);grid.setAttribute('aria-busy','true');
  try{
   const res=await fetch('./bili-videos?'+new URLSearchParams({q:keyword,page:String(page)}),{signal:job.signal});
   if(!res.ok)throw Error();
   const data=await res.json();if(controller!==job)return;
   grid.replaceChildren(...data.cards.map(card));loaded=true;more=data.more;
   notice.textContent=data.cards.length?'':'没有找到视频，可以换个关键词。';
  }catch{if(controller===job){notice.textContent='暂时无法读取 B 站列表，可重试或粘贴视频链接播放。';$('tv-retry').hidden=false}}
  finally{if(controller===job){controller=null;grid.removeAttribute('aria-busy');buttons()}}
 }
 $('tv-retry').onclick=()=>load();$('tv-prev').onclick=()=>load(keyword,page-1,true);$('tv-next').onclick=()=>load(keyword,page+1,true);
 return {
  enter(){if(!loaded&&!controller)void load()},
  search(text,page=1){void load(text,page,true)},
  restore(text,n){if(text!==keyword||n!==page)void load(text,n)},
  page:()=>page,
  keyword:()=>keyword,pageUrl,
  reset(){controller?.abort();controller=null;loaded=false;keyword='';page=1;more=false;grid.replaceChildren();panel.scrollTop=0}
 };
}
