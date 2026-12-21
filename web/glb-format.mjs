/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
export const maxModelBytes=64*1024*1024;
const requiredExtensions=new Set([
 'KHR_draco_mesh_compression','EXT_meshopt_compression','KHR_mesh_quantization','EXT_mesh_gpu_instancing',
 'KHR_lights_punctual','KHR_texture_transform','EXT_texture_webp','EXT_texture_avif',
 ...['clearcoat','ior','sheen','specular','transmission','iridescence','anisotropy','unlit','volume','emissive_strength'].map(s=>'KHR_materials_'+s),
 'EXT_materials_bump'
]);
export function inspectGlb(bytes,byteLimit=maxModelBytes){
 const fail=message=>{throw Error(message)};
 if(bytes.byteLength>byteLimit)fail('GLB 文件超过 '+byteLimit/(1024*1024)+' MiB。');
 if(bytes.byteLength<20)fail('GLB 文件不完整。');
 const header=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 if(header.getUint32(0,true)!==0x46546c67||header.getUint32(4,true)!==2)fail('请选择 glTF 2.0 二进制模型（.glb）。');
 if(header.getUint32(8,true)!==bytes.length)fail('GLB 文件长度无效，请重新导出。');
 let json,binLength=0;
 for(let pos=12;pos<bytes.length;){
  if(pos+8>bytes.length)fail('GLB 数据块不完整。');
  const len=header.getUint32(pos,true),type=header.getUint32(pos+4,true),end=pos+8+len;
  if(len%4||end>bytes.length)fail('GLB 数据块长度无效。');
  if(pos===12){
   if(type!==0x4e4f534a)fail('GLB 缺少模型描述。');
   try{json=JSON.parse(new TextDecoder().decode(bytes.subarray(pos+8,end)))}catch{fail('GLB 模型描述无效。')}
  }else if(type===0x004e4942)binLength=len;
  pos=end;
 }
 if(json?.asset?.version!=='2.0'||!json.meshes?.length)fail('需要含有家具网格的 glTF 2.0 文件。');
 for(const ext of json.extensionsRequired||[])if(!requiredExtensions.has(ext))fail('模型使用了暂未支持的扩展 '+ext+'，请用标准材质和 PNG/JPG 贴图重新导出。');
 for(const entry of [...json.buffers||[],...json.images||[]]){
  if(entry.uri!==undefined&&(typeof entry.uri!=='string'||!/^data:(?:image\/(?:png|jpeg|webp|avif)|application\/(?:octet-stream|gltf-buffer));base64,/i.test(entry.uri)))fail('请在导出 GLB 时嵌入贴图和缓冲区。');
 }
 for(const buf of json.buffers||[]){
  if(!buf.uri&&!buf.extensions?.EXT_meshopt_compression?.fallback&&buf.byteLength>binLength)fail('GLB 内嵌几何数据不完整。');
 }
 return json;
}
