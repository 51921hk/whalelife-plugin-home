/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {family,matches,facets} from '../web/studio-shelf.mjs';
import {previewUrl,glassPixels} from '../web/material-samples.mjs';
import {finishView} from '../web/material-panel.mjs';
import {architecturalMaterials} from '../web/architectural-materials.mjs';
import {defaultLook,normalizeLook,finishes,wallFinishes} from '../web/house.mjs';
import {Texture,RepeatWrapping,SRGBColorSpace} from '../web/vendor/three.mjs';

test('Search and type filters are independent of saved user categories',()=>{
 const row=Object.freeze({category:'own',name:'沙发靠枕'});
 assert.equal(family(row.name),'软装');assert.equal(family('床垫'),'床具');
 assert.equal(family('弧形沙发'),'坐具');assert.equal(family('电视柜'),'收纳');
 assert.equal(family('unknown'),'其他');
 assert(matches(' 沙发　客厅 ',row.name,'客厅'));assert(matches('ＴＶ shelf','tv Shelf'));
 assert(!matches('靠枕 主卧',row.name,'客厅'));assert.equal(row.category,'own');
});
test('Filter counts reflect visible results and dropping a group releases selection',()=>{
 const rows=[{group:'a'},{group:'b'},{group:'a'}],order=[['a','A'],['b','B']];
 const result=facets(rows,order,'a');assert.equal(result.items.length,2);
 assert.deepEqual(result.buttons,[['','全部',3],['a','A',2],['b','B',1]]);
 assert.equal(facets([rows[1]],order,'a').active,'');
 const narrowed=facets([rows[1]],order,'a',rows);
 assert.equal(narrowed.active,'a');assert.deepEqual(narrowed.items,[]);
 assert.deepEqual(narrowed.buttons[1],['a','A',0]);
 assert.deepEqual(facets([],order,'b').buttons,[['','全部',0]]);
});
test('A swatch preview never mutates the saved room or claims mixed floors are uniform',()=>{
 const look=defaultLook(),v=finishView(look,'all');
 assert.equal(v.mixed,true);assert.equal(v.floors.applied,null);
 const sample=finishView(look,'living',{key:'floors',id:'liquid'});
 assert.equal(sample.floors.label,finishes.liquid);assert.equal(sample.floors.applied,'oak');
 assert.deepEqual(look,defaultLook());assert.deepEqual(normalizeLook(look),look);
 assert.equal(previewUrl('oak'),'./surfaces/oak-sample.webp');
});
test('Glass can be saved on either surface in a single room without migrating old saves',()=>{
 const look=defaultLook();look.floors.living='liquid';look.wallFinishes.guest='liquid';
 const saved=normalizeLook(JSON.parse(JSON.stringify(look)));
 assert.deepEqual(saved,look);
 assert.equal(finishView(saved,'guest').wallFinishes.label,wallFinishes.liquid);
 assert.equal(finishView(saved,'living').wallFinishes.applied,'ivory');
 assert.equal(finishView(saved,'all').wallFinishes.applied,null);
 assert.throws(()=>normalizeLook({...look,floors:{...look.floors,living:'unknown'}}));
});
test('Glass is cached, depth-writing and static with a matching periodic swatch',async()=>{
 const env=new Texture(),palette=architecturalMaterials({capabilities:{getMaxAnisotropy:()=>4}},()=>assert.fail(),env);
 const glass=palette.finish('liquid');
 assert.equal(glass,palette.finish('liquid'));assert.equal(glass.envMap,env);assert.equal(glass.name,'liquid');
 assert.equal(glass.transparent,false);assert.equal(glass.depthWrite,true);assert.equal(glass.map.wrapS,RepeatWrapping);
 assert.equal(glass.map.colorSpace,SRGBColorSpace);assert.equal(glass.normalMap.image.width,256);
 assert.deepEqual(glass.map.image.data,glassPixels(256,false).color);
 assert.equal(glassPixels(32,false).normal,null);
 palette.setDaylight(0);const dark=glass.envMapIntensity;palette.setDaylight(1);assert(glass.envMapIntensity>dark);
 assert.deepEqual(await palette.ready(),[]);glass.map.dispose();glass.normalMap.dispose();glass.dispose();env.dispose();
});

