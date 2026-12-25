/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {readFile,writeFile,mkdir,lstat,realpath} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {dirname,join,resolve,relative,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';

const source=await realpath(fileURLToPath(new URL('..',import.meta.url)));
const inventory='tools/release-files.json';
const files=JSON.parse(await readFile(join(source,inventory),'utf8'));
const output=process.argv[2]&&resolve(process.argv[2]);
const outside=(root,path)=>{const s=relative(root,path);return isAbsolute(s)||s==='..'||s.startsWith('../')||s.startsWith('..\\')};
if(!output||!outside(source,output)||!outside(source,await realpath(dirname(output))))throw Error('请在仓库以外指定一个新的导出目录。');
await mkdir(output);
files[inventory]=null;
// An explicit allowlist. Runtime data and additions never become public by directory recursion.
const runtime=process.argv.includes('--runtime');
let count=0;
for(const [key,digest] of Object.entries(files)){
 if(runtime&&(key.startsWith('tests/')||key.endsWith('.test.mjs')))continue;
 const file=join(source,key),to=join(output,key);
 if(!/^[\p{L}\p{N}._/-]+$/u.test(key)||key.split('/').some(p=>!p||p==='.'||p==='..')||
  /(^|\/)(data|home-models|avatars|config|node_modules|backup|\.git|\.env)(\/|$)|motion-bank\.json$|\.local\.|\.display$/i.test(key)||
  outside(source,file)||outside(output,to)||!(await lstat(file)).isFile()||await realpath(file)!==file)throw Error('拒绝导出 '+key);
 const b=await readFile(file);
 if((digest||/\.(glb|webp|bin|gz|json)$/i.test(key)&&key!==inventory)&&createHash('sha256').update(b).digest('hex')!==digest)throw Error('未核准的资源或资源内容变化 '+key);
 await mkdir(dirname(to),{recursive:true});
 await writeFile(to,b,{flag:'wx'});count++;
}
console.log('完成导出，共 '+count+' 项。');
