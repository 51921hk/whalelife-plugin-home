/*! SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
// The optional full rig keeps its bind-pose sole offset on turns.
import {track as plan} from './resident-stride.mjs';
export {acceleration,braking,turnLimit,stride} from './resident-stride.mjs';
export function track(path,initial,final,speed,speedAt,retreat,passingPoint,ratio=1){
 return plan(path,initial,final,speed,speedAt,retreat,passingPoint,ratio,true);
}
