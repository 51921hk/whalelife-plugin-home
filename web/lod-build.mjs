/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {checkResident,checkResidentLod} from './model-rules.mjs';
import {reduceLod} from './lod-reduce.mjs';
import {shrinkTextures} from './lod-textures.mjs';
import {resizeTexture} from './lod-resize.mjs';

const edges=[0,2048,1024,512];

// All three choices start from the library original. The worker returns a
// disposable preview. Only the existing explicit add action can commit it.
export async function buildLod(input,level,mode='mesh',progress=()=>{},resize=resizeTexture){
 if(![1,2,3].includes(level)||!['mesh','both','texture'].includes(mode))throw Error('请选择有效的档位和生成方式。');
 const edge=mode==='mesh'?0:edges[level],originalBytes=input.byteLength;
 const summary={originalBytes,edge,changed:0,skipped:0};
 let result;
 if(mode==='texture'){
  progress(12,'检查原版模型…');
  const originalStats=checkResident(input);
  result={bytes:input,originalStats,stats:originalStats};
 }else{
  result=await reduceLod(input,level,(p,t)=>progress(edge?Math.round(10+(p-10)*.48):p,t));
 }
 summary.total=result.originalStats.images;
 if(edge){
  if(resize===resizeTexture&&(typeof OffscreenCanvas!=='function'||typeof createImageBitmap!=='function'||typeof OffscreenCanvas.prototype.convertToBlob!=='function'))
   throw Error('浏览器不支持精简贴图，请改选仅减面或手动添加。');
  const start=mode==='texture'?16:52;
  progress(start,'检查贴图尺寸…');
  const maps=await shrinkTextures(result.bytes,edge,resize,(done,total)=>{
   if(total)progress(Math.round(start+(93-start)*done/total),'精简贴图 '+done+'/'+total);
  });
  summary.changed=maps.changed;summary.skipped=maps.skipped;summary.total=maps.total;
  if(maps.changed>0){
   progress(96,'核对模型与贴图…');
   if(maps.bytes.byteLength>=result.bytes.byteLength)throw Error('贴图精简未能减小文件。');
   const stats=checkResidentLod(input,maps.bytes);
   if(stats.triangles!==result.stats.triangles||stats.images!==result.stats.images)throw Error('模型内容出现变化，已停止生成。');
   result.bytes=maps.bytes;result.stats=stats;
  }else if(mode==='texture'){
   if(!maps.total)throw Error('模型中没有可精简的贴图。');
   if(maps.skipped)throw Error('没有能安全缩小的贴图，请改选仅减面或手动添加。');
   throw Error('贴图长边均不超过 '+edge+' 像素，无需精简。');
  }
 }
 summary.bytes=result.bytes.byteLength;
 return {...result,summary};
}
