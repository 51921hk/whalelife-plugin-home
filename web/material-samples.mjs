/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
// Scale is in metres. Wall detail IDs also preserve the original public texture routes.
export const wallInk='#795841';
export const surfaces={
 oak:{detail:'oak',metres:1.7,relief:0.43,tone:'#b79772'},
 walnut:{detail:'walnut',metres:2.25,relief:0.42,tone:'#805d49'},
 parquet:{detail:'parquet',metres:3.4,relief:0.4,tone:'#b28a5e'},
 stone:{detail:'stone',metres:4.8,relief:0.56,tone:'#cfbfa6'},
 limestone:{detail:'limestone',metres:2.5,tone:'#f8dfba'},
 tile:{detail:'tile',metres:3,relief:0.4,tone:'#a6b2a9'},
 terrazzo:{detail:'terrazzo',metres:2,relief:0.43,tone:'#c5bbaa'},
 marble:{detail:'marble',metres:4.8,relief:0.26,tone:'#e4e1d8'},
 cement:{detail:'cement',metres:2.25,relief:0.33,tone:'#b9afa0'},
 ivory:{detail:'plaster',metres:2.15,tone:'#faebd5'},
 sage:{detail:'plaster',metres:2.15,tone:'#d2d2b3'},
 clay:{detail:'clay',metres:2.25,tone:'#f9ceaa'},
 panel:{detail:'panel',metres:1.45,tone:'#f5d2a0'},
 linen:{detail:'linen',metres:0.75,tone:'#f2e0c4'}
};
export const tones=Object.fromEntries(Object.entries(surfaces).map(([id,s])=>[id,s.tone]));
export const texturePath=(id,kind)=>'./surfaces/'+id+'-'+kind+'.webp';
export const previewUrl=id=>texturePath(id,'sample');
