/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {inspectGlb,maxModelBytes} from './glb-format.mjs';
import {shelves,names} from './routine-items.mjs';

export const isShoe=id=>shelves[2].items.includes(id);
export const closetKey=(id,guest=false)=>(guest?'b:':'a:')+(id||'default');
export const owner=(cfg,guest=false)=>closetKey(guest?cfg?.path:cfg?.avatar,guest);
export function locker(c,key){
 return c?.closets?.[key]||{items:[],outfit:'',shoe:''};
}
export function selections(c,key){
 const list=locker(c,key);
 const get=kind=>list.items.find(v=>v.id===list[kind]&&v.enabled&&v.kind===kind);
 return {outfit:get('outfit'),shoe:get('shoe')};
}
// Bind the release to the latest wardrobe snapshot, not the item painted
// in a possibly stale open dialog. The final commit still checks its ID.
export function dressingClaim(c,guest,shelf){
 const key=owner(c,guest),fixed=selections(c,key)[shelf===2?'shoe':'outfit'];
 return fixed?{guest,owner:key,id:fixed.id}:undefined;
}
export function followModel(c,guest,id){
 // While both roles use one model, their two wardrobes must stay independent.
 if(!id||!c.closets||id===(guest?c.avatar:c.path))return;
 const k=closetKey(id,guest),old=closetKey(id,!guest);
 if(!c.closets[k]?.items?.length&&c.closets[old]){c.closets[k]=c.closets[old];delete c.closets[old]}
}
// A selection expresses intent. Only the renderer can confirm an attachment,
// including its asset revision when the same item has just been edited.
export function wornStatus(item,selected,marker,wear){
 if(!item.enabled)return '已停用';
 const shoe=item.kind==='shoe';
 if(marker?.split('/')[shoe?1:0]===item.id+'@'+item.version)return '已穿上';
 if(!selected)return '已入柜';
 if(marker===undefined||wear?.shoe===-1&&(shoe||wear.outfit===10))return '已选用';
 return '待载入 / 等待重试';
}
export function closetSummary(cfg,guest,marker,wear,original,connected){
 const key=owner(cfg,guest),items=locker(cfg,key).items;
 const [top,foot]=marker?.split('/')||[];
 const label=(token,kind)=>items.find(v=>v.kind===kind&&v.id+'@'+v.version===token)?.name||
   (token==='body'?'原装':token==='-1'?'赤脚':names[Number(token)])||(kind==='shoe'?'原来的鞋子':'原来的衣服');
 const actual=marker==='avatar'?'当前穿着 · 原装':top&&foot?
   (connected?'正在穿':'上次穿着')+' · '+label(top,'outfit')+'  /  '+label(foot,'shoe'):
   wear?'正在确认穿着':'等待生活日程连接';
 const look=effectiveLook(selections(cfg,key),wear);
 const pending=[look.outfit,look.shoe].filter(v=>v&&wornStatus(v,true,marker??null,wear).startsWith('待载入')).map(v=>v.name);
 if(original&&marker!=='avatar')pending.push('原装');
 return actual+(pending.length?' · 待载入 / 等待重试 · '+pending.join('、'):'');
}
export function effectiveLook(look,wear){
 if(!look)return {};
 return {outfit:wear?.shoe===-1&&wear?.outfit===10?undefined:look.outfit,shoe:wear?.shoe===-1?undefined:look.shoe};
}
// A queued change follows actual navigation time, including yielding and stops.
export function stageDressing(leg,claim,item){
 if(!claim)return true;
 if(!leg||leg.target.kind!=='wardrobe'||leg.target.blocked||leg.next[isShoe(item)?'shoe':'outfit']!==item||!leg.pause)return false;
 leg.swap={...claim,item};
 return true;
}
const submitting=new WeakSet();
export async function finishDressing(leg,age,commit){
 if(!leg?.swap||!(age>=leg.pause)||leg.target.blocked||submitting.has(leg))return false;
 submitting.add(leg);
 let ok=false;
 try{ok=await commit(leg.swap);return ok}
 finally{
  if(!ok)leg.next=leg.wear;
  delete leg.swap;
  submitting.delete(leg);
 }
}
export const options={width:[75,130,100],length:[78,125,100],depth:[70,140,100],rise:[-35,35,0],front:[-45,45,0]};
export function fitting(input){
 const {kind,slot}=input;
 if(!['outfit','shoe'].includes(kind)||!Number.isInteger(slot)||!names[slot]||isShoe(slot)!==(kind==='shoe'))throw Error('请选择匹配衣服或鞋子的适配版型。');
 const data={kind,slot,turn:input.turn===true,pair:kind==='shoe'&&input.pair===true};
 for(const [k,[low,high,def]] of Object.entries(options)){
  const v=input[k]??def;
  if(!Number.isInteger(v)||v<low||v>high)throw Error('微调数值超出允许范围。');
  data[k]=v;
 }
 return data;
}
export function jointSlot(value){
 const n=String(value||'').replace(/^mixamorig[:_]?/i,'');
 if(n==='Hips')return 0;
 if(/^(?:Spine\d*|Chest|UpperChest|Neck\d*|(?:Left|Right)Shoulder)$/.test(n))return 1;
 if(n==='Head')return 2;
 const match=/^(Left|Right)(UpLeg|Thigh|Leg|Calf|Foot|ToeBase|Toe_End|Arm|ForeArm|Hand.*)$/.exec(n);
 if(!match)return -1;
 const k=match[2];
 return (match[1]==='Left'?3:9)+(/^(UpLeg|Thigh)$/.test(k)?0:/^(Leg|Calf)$/.test(k)?1:/^(Toe|Foot)/.test(k)?2:k==='Arm'?3:k==='ForeArm'?4:5);
}
// Check source values before Three normalizes weights on load. Compressed and
// sparse accessors are checked on the decoded geometry during the fitting.
function raw4(doc,bytes,index,indices){
 const a=doc.accessors[index],v=doc.bufferViews?.[a.bufferView];
 if(!v||v.buffer||doc.buffers?.[0]?.uri||a.sparse||v.extensions?.EXT_meshopt_compression)return;
 const size=({5121:1,5123:2,5126:4})[a.componentType];
 if(!size||indices&&(size===4||a.normalized)||!indices&&size!==4&&!a.normalized)throw Error('关节索引和权重的编码不符合 glTF 规范。');
 const bin=28+new DataView(bytes.buffer,bytes.byteOffset,16).getUint32(12,true);
 const offset=a.byteOffset??0,stride=v.byteStride??4*size;
 const last=offset+stride*(a.count-1)+size*4,start=bin+(v.byteOffset??0);
 if(!Number.isInteger(stride)||stride<4*size||!Number.isInteger(offset)||offset<0||last>v.byteLength||start+last>bytes.byteLength)throw Error('蒙皮数据超出缓冲区。');
 const data=new DataView(bytes.buffer,bytes.byteOffset+start,last);
 const scale=indices?1:size===1?1/255:1/65535;
 return (vertex,channel)=>{
  const at=offset+stride*vertex+size*channel;
  return size===4?data.getFloat32(at,true):(size===2?data.getUint16(at,true):data.getUint8(at))*scale;
 };
}
function validateWeights(doc,bytes,p,skin,count,kind,used){
 if(p.extensions?.KHR_draco_mesh_compression)return false;
 const a=p.attributes;
 const I=raw4(doc,bytes,skin?a.JOINTS_0:a._BONES,true);
 const W=raw4(doc,bytes,skin?a.WEIGHTS_0:a._INFLUENCE,false);
 if(!I||!W)return false;
 const joints=skin?.joints?.map(i=>jointSlot(doc.nodes[i]?.name));
 for(let v=0;v<count;v++){
  let sum=0;
  for(let j=0;j<4;j++){
   const w=W(v,j);
   if(!Number.isFinite(w)||w<0||w>1.001)throw Error('有顶点权重无效，请先重新绑定。');
   if(w<.00001)continue;
   const bone=I(v,j),id=skin?joints[bone]:bone;
   if(!Number.isInteger(id)||id<0||id>14)throw Error('无法对应的骨骼 '+(doc.nodes?.[skin?.joints?.[bone]]?.name||bone)+'。');
   if(kind==='shoe'&&!(id>=3&&id<=5||id>=9&&id<=11))throw Error('鞋子必须只绑定腿和脚。');
   if(kind==='outfit'&&id===2&&w>.2)throw Error('检测到头部权重，请只导出衣服，不要包含人物本体。');
   if(w>.02)used.add(id);
   sum+=w;
  }
  if(sum<.8||sum>1.2)throw Error('存在没有绑定的顶点或未归一化的权重。');
 }
 return true;
}
export function inspectCloth(bytes,kind,pair=false){
 if(!['shoe','outfit'].includes(kind))throw Error('请先选择衣服或鞋子。');
 if(bytes.byteLength>maxModelBytes)throw Error('衣鞋文件不能超过 64 MiB。');
 let doc;
 try{doc=inspectGlb(bytes)}catch(e){throw Error(e.message.replace('家具网格','衣鞋网格'))}
 const {nodes=[],meshes=[],skins=[],accessors=[],bufferViews=[]}=doc;
 if(!nodes.length||nodes.length>2048||meshes.length>48||doc.materials?.length>32)throw Error('衣鞋节点或材质数超限，请合并网格与材质。');
 for(const v of bufferViews){
  if(!doc.buffers?.[v.buffer]||!(v.byteLength>0)||(v.byteOffset??0)<0||(v.byteOffset??0)+v.byteLength>doc.buffers[v.buffer].byteLength)throw Error('数据块损坏，请重新导出。');
 }
 const parents=new Map();
 for(const [i,n] of nodes.entries())for(const j of n.children||[]){
  if(!nodes[j]||parents.has(j))throw Error('骨骼或节点层级无效。');
  parents.set(j,i);
 }
 for(let i=0;i<nodes.length;i++){
  let depth=0;for(let a=i;parents.has(a);a=parents.get(a))if(++depth>150)throw Error('骨架循环或层级过深。');
 }
 const types=new Set(),joints=new Set(),nodesBySlot=new Map();
 const used=new Set();
 let points=0,triangles=0,complete=true;
 for(const n of nodes){
  if(n.mesh==null)continue;
  const mesh=meshes[n.mesh];
  if(!mesh?.primitives?.length)throw Error('找不到有效的衣鞋网格。');
  for(const p of mesh.primitives){
   const a=p.attributes||{},pos=accessors[a.POSITION];
   if((p.mode??4)!==4||!pos||pos.type!=='VEC3'||!Number.isSafeInteger(pos.count)||pos.count<3)throw Error('需要三角面网格与有效顶点。');
   const count=accessors[p.indices??a.POSITION]?.count;
   if(!Number.isSafeInteger(count)||count<3||count%3)throw Error('三角面索引不完整。');
   points+=pos.count;triangles+=count/3;
   if(points>600000||triangles>400000)throw Error('单件请控制在 40 万三角面、60 万顶点以内。');
   if(a.JOINTS_1!=null||a.WEIGHTS_1!=null)throw Error('每个顶点最多支持四项骨骼影响。');
   const native=a._BONES!=null||a._INFLUENCE!=null;
   const skinned=n.skin!=null||a.JOINTS_0!=null||a.WEIGHTS_0!=null;
   if(native&&skinned)throw Error('检测到两套权重，请只保留一套。');
   types.add(native?'home':skinned?'mixamo':'static');
   if(!native&&!skinned)continue;
   for(const attr of native?['_BONES','_INFLUENCE']:['JOINTS_0','WEIGHTS_0']){
    const ac=accessors[a[attr]];
    if(!ac||ac.count!==pos.count||ac.type!=='VEC4')throw Error('蒙皮不完整，缺少或损坏的 '+attr+'。');
   }
   if(native){
    if(!validateWeights(doc,bytes,p,null,pos.count,kind,used))complete=false;
    continue;
   }
   const skin=skins[n.skin];
   if(!skin?.joints?.length||skin.joints.length>512)throw Error('未找到有效的蒙皮关节表。');
   if(skin.inverseBindMatrices!=null&&accessors[skin.inverseBindMatrices]?.count!==skin.joints.length)throw Error('逆绑定矩阵与骨骼数量不一致。');
   if(!validateWeights(doc,bytes,p,skin,pos.count,kind,used))complete=false;
   for(const j of skin.joints){
    if(!nodes[j])throw Error('蒙皮引用了缺失的关节。');
    const name=nodes[j].name,slot=jointSlot(name);
    if(slot>=0)joints.add(slot);
    if(!/^(?:mixamorig[:_]?)?(?:Hips|Spine|(?:Left|Right)(?:UpLeg|Thigh|Leg|Calf|Arm|ForeArm|Foot|Hand))$/.test(name))continue;
    if(nodesBySlot.has(slot)&&nodesBySlot.get(slot)!==j)throw Error('同名关节重复，请使用同一套人形骨架。');
    nodesBySlot.set(slot,j);
   }
  }
 }
 if(!points||types.size!==1)throw Error('请导出独立衣鞋，不能混用未绑定与已蒙皮的网格。');
 const binding=[...types][0];
 if(binding==='static'&&skins.length)throw Error('文件有骨架但网格未绑定，请修复蒙皮或只导出静态网格。');
 if(binding==='mixamo'){
  if(kind==='shoe'&&!nodesBySlot.has(5)&&!nodesBySlot.has(11))throw Error('鞋子缺少 LeftFoot 或 RightFoot 脚骨。');
  if(kind==='outfit'){
   const missing=['Hips','Spine'].filter((_,i)=>!nodesBySlot.has(i));
   if(missing.length)throw Error('服装缺少 '+missing.join('、')+'。请保留 Mixamo 主干骨骼。');
  }
  for(const [a,b] of [[0,1],[0,3],[0,9],[3,4],[9,10],[4,5],[10,11],[1,6],[1,12],[6,7],[12,13],[7,8],[13,14]]){
   if(!nodesBySlot.has(a)||!nodesBySlot.has(b))continue;
   let v=nodesBySlot.get(b);
   while(parents.has(v)&&v!==nodesBySlot.get(a))v=parents.get(v);
   if(v!==nodesBySlot.get(a))throw Error('骨骼父子关系异常，请检查 '+nodes[v]?.name+' 与 '+nodes[nodesBySlot.get(b)].name+'。');
  }
 }
 if(complete&&binding!=='static'){
  if(kind==='shoe'&&(!(used.has(5)||used.has(11))||pair!==!!(used.has(5)&&used.has(11))))throw Error('脚骨权重与所选的单只或双鞋模式不符。');
  if(kind==='outfit'&&!used.has(0)&&!used.has(1))throw Error('缺少躯干权重。');
  if(kind==='outfit'&&binding==='mixamo'&&(!used.has(6)||!used.has(12)))throw Error('左右臂缺少有效权重，请保留 LeftArm 与 RightArm。');
 }
 return {binding,points,triangles,materials:doc.materials?.length||0,joints:joints.size};
}

// Recompute only on a settings revision, never scan the closet in the draw loop.
let pair=[{},{}];
syncLooks(null);
export function syncLooks(c){
 pair=[false,true].map(guest=>{
  const look=selections(c,owner(c,guest));
  return {...look,bare:{outfit:look.outfit},empty:{}};
 });
}
export function currentLook(guest,wear){
 const look=pair[+guest];
 return wear?.shoe!==-1?look:wear.outfit===10?look.empty:look.bare;
}
