/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
import {lidPalette} from './resident-rest.mjs';
import {Vector2} from './vendor/three.mjs';

// The stock avatar's eyes are painted onto its face. Work in the original
// bind space (millimetres), before skinning. The UV ranges below exclude the
// fringe, ribbons and side locks even when seen from below or lying down.
const common = `
uniform vec2 lidPose,eyeGaze;
varying vec3 faceRest;
bool facePatch(vec2 v) {
 return (v.x > .598 && v.x < .689 && v.y > .717 && v.y < .807) ||
        (v.x > .650 && v.x < .747 && v.y > .062 && v.y < .158) ||
        (v.x > .679 && v.x < .773 && v.y > .394 && v.y < .467) ||
        (v.x > .807 && v.x < .859 && v.y > .586 && v.y < .668) ||
        (v.x > .900 && v.x < .954 && v.y > .274 && v.y < .307) ||
        (v.x < .033 && v.y > .127 && v.y < .152);
}
`;
const lids = `
uniform vec3 complexion[2];
float applyLids(inout vec3 albedo) {
 float closure = lidPose.x;
 if (closure <= 0.) return 0.;
 float x = abs(faceRest.x), y = faceRest.y;
 if (faceRest.z < 167. || x < 18. || x > 109. || y < 630. || y > 709.) return 0.;
 // The fringe is on separate islands, including an overlap at the brow.
 if (!facePatch(vMapUv)) return 0.;

 // Blink and sleep have a relaxed downward arc. A pat lifts the cheeks
 // and turns the arc up. The eyes close from both edges, upper lid first.
 float u = (x - 62.) / 33.;
 float arch = max(-.28, 1. - u*u);
 float crease = mix(666. - 8.5*arch, 661. + 11.*arch, lidPose.y) + 1.8*u;
 float upper = mix(680. + 21.5*arch, crease, closure);
 float lower = mix(656. - 14.*arch, crease, closure)+6.*closure*(1.-closure)*u*u;
 float seal = smoothstep(.89, 1., closure);
 float inside = smoothstep(upper - 1.6, upper + 1.6, y) + 1. - smoothstep(lower - 4.3, lower + 4.3, y);
 float cover = mix(min(inside,1.), 1., seal);
 // Clear the old painted lash tips as the new line begins its descent.
 cover = max(cover, smoothstep(.68, 1.04, abs(u))*smoothstep(0.,.32,closure));
 float area = smoothstep(19.,31.,x)*(1. - smoothstep(98.,109.,x)) *
              smoothstep(630.,645.,y)*(1. - smoothstep(703.,708.,y));
 float amount = cover * area * smoothstep(0.,.16,closure);
 vec3 lid = mix(complexion[0],complexion[1],step(0.,faceRest.x));
 // Retain the painted warm cheek gradient. Neutral whites and the
 // dark iris remain covered, including during partial closure.
 float cheek=smoothstep(.38,.65,albedo.r)*smoothstep(.025,.08,albedo.r-albedo.g)
             *(1.-smoothstep(.11,.24,distance(lid,albedo)));
 float edge=1.-smoothstep(643.,662.,y);
 amount*=1.-cheek*edge*.96;
 lid=mix(lid,albedo,cheek*.48);
 lid*=1.-.037*exp(-.012*(y-upper)*(y-upper));
 float wing = smoothstep(.60,1.12,u);
 float line = upper + mix(3.4, .85, closure*(1.-lidPose.y))*wing;
 float width = (2.68 + .54*u + 1.2*(1. - closure)) * smoothstep(-1.04,-.48,u) * (1.-smoothstep(.61,1.13,u));
 float ink = (1. - smoothstep(max(0.,width-.85),width+.82,abs(y-line))) * smoothstep(0.,.65,width);
 // Small, tapered outer lash in the same colour as the original liner.
 float flick = 1. - smoothstep(.25,1.45,abs(y-line+2.-16.*(u-.69)));
 ink = max(ink, flick*smoothstep(.66,.75,u)*(1.-smoothstep(.84,.98,u)));
 albedo = mix(albedo, lid, amount);
 albedo = mix(albedo, vec3(.06,.033,.052), ink*smoothstep(0.,.12,closure));
 return max(amount*smoothstep(630.,651.,y), ink*smoothstep(0.,.12,closure));
}
`;

// A second resident can reuse the same base map after its full-size
// decoded bitmap has been released. Cache two colours, not the whole image.
const palettes=new WeakMap();
export function stockEyelids(template) {
 const mesh=template.getObjectByProperty('isSkinnedMesh',true);
 const material=mesh?.material;
 if(!material?.isMeshStandardMaterial || !material.map) return null;
 // tailPose already gave this resident its own material. Both residents
 // share the compiled program, but never a live expression uniform.
 const compile=material.onBeforeCompile, key=material.customProgramCacheKey();
 const source=material.map.source;
 if(!palettes.has(source))palettes.set(source,lidPalette(mesh,true));
 const pose=new Vector2(),gaze=new Vector2(),complexion={value:palettes.get(source).map(t=>t.clone())};
 material.customProgramCacheKey=()=>key+'/eyelids-v2';
 material.onBeforeCompile=function(shader,...args){
  compile.call(this,shader,...args);
  shader.uniforms.lidPose={value:pose};shader.uniforms.eyeGaze={value:gaze};shader.uniforms.complexion=complexion;
  // Ease the raised lash geometry onto a shallow facial curve as it
  // closes. Replace the raised contours in the normal map as well.
  shader.vertexShader=common+shader.vertexShader.replace(
   '#include <beginnormal_vertex>', `#include <beginnormal_vertex>
   faceRest=position.zyx*1000.;
   float lidEase=0.;
   float lx=abs(faceRest.x), ly=faceRest.y;
   if (lidPose.x>0. && lx<110. && faceRest.z>167. && ly>627. && ly<710. && facePatch(uv)) {
    lidEase=smoothstep(0.,.175,lidPose.x)*smoothstep(16.,33.,lx)*
     (1.-smoothstep(106.,110.,lx))*smoothstep(627.,642.,ly)*(1.-smoothstep(701.,710.,ly));
    vec3 surface=normalize(vec3(1.,.005*(ly-681.),-.008*faceRest.x));
    objectNormal=mix(objectNormal,surface,lidEase);
   }`)
   .replace('#include <begin_vertex>',`#include <begin_vertex>
    float surfaceZ=229.-.0045*lx*lx-.0025*(ly-681.)*(ly-681.);
    transformed.x=mix(transformed.x,surfaceZ*.001,lidEase);
    if(faceRest.z>167. && facePatch(uv)){
     float eye=smoothstep(20.,44.,lx)*(1.-smoothstep(79.,107.,lx))*
        smoothstep(636.,652.,ly)*(1.-smoothstep(679.,702.,ly));
     vec2 delta=eyeGaze*eye*vec2(-.008,.005);
     transformed.zy+=delta;
     transformed.x-=dot(delta,vec2(.009*faceRest.x,.005*(ly-681.)));
    }`);
  shader.fragmentShader=shader.fragmentShader.replace('void main() {',common+lids+'\nvoid main() {')
   .replace('#include <map_fragment>', '#include <map_fragment>\nfloat lidMask=applyLids(diffuseColor.rgb);')
   .replace('#include <normal_fragment_maps>', 'vec3 lidNormal=normal;\n#include <normal_fragment_maps>\nnormal=normalize(mix(normal,lidNormal,lidMask));');
 };
 return (amount,x=0,y=0,pat=0)=>{
  pose.set(amount,pat);
  gaze.set(x,y).clampScalar(-1,1).multiplyScalar(1-amount);
 };
}

