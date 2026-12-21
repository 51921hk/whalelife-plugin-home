/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {gardenMap} from './courtyard.mjs';
import {veneer} from './door-craft.mjs';

self.onmessage=({data:id})=>{
 try{
  const map=id==='yard'?gardenMap():veneer(id,id==='bath'||id==='utility',id==='entry');
  const bitmap=map.image.transferToImageBitmap();
  self.postMessage({id,bitmap},[bitmap]);
 }catch{self.postMessage({id})}
};
