import type {Vec} from './types.js';

export type GardenBounds={x:number;y:number;width:number;height:number};
export type GardenFeatureKind='moon_gate'|'screen_wall'|'covered_walk'|'rockery'|'bamboo'|'waterside_pavilion'|'garden_bridge';
export type GardenPlantKind='bamboo'|'pine'|'wisteria'|'willow'|'plum'|'osmanthus'|'lotus'|'reed';
export type GardenPavilionStyle='square'|'waterside'|'half'|'hexagonal';
export interface GardenRange {
 name:string;
 bounds:GardenBounds;
 facing:'north'|'south'|'east'|'west';
 form:'gatehouse'|'wing'|'studio'|'waterside';
 /** Walkable threshold on the side facing the courtyard. */
 door:Vec;
 /** Physical through-passage inside a gatehouse. */
 passage?:Vec[];
}
export interface GardenCourtPaving {
 bounds:GardenBounds;
 pattern:'slabs'|'brick'|'pebbles';
}
export interface GardenCompound {
 id:string;
 name:string;
 bounds:GardenBounds;
 entry:Vec;
 door:Vec;
 /** The walk from the lane through the compound to the main door. */
 route:Vec[];
}
export interface GardenFeature {
 kind:GardenFeatureKind;
 at:Vec;
 /** The long axis of the structure. A moon gate is crossed perpendicular to its wall. */
 axis:'x'|'y';
 name?:string;
 /** Open water under a founded high-arch bridge. The ground tile is its pedestrian deck. */
 navigableBelow?:true;
}
export interface GardenCourt {
 name:string;
 bounds:GardenBounds;
 entry:Vec;
 exit?:Vec;
 /** Consecutive walkable cells, starting and ending at the entrance. */
 loop?:Vec[];
 /** A suggested walk from the lane through the courtyard to its main vista. */
 route?:Vec[];
 water?:Vec;
 shore?:Vec;
 rock?:Vec;
 plant:Vec;
 plantKind:GardenPlantKind;
 plantName:string;
 pavilion?:Vec;
 pavilionStyle?:GardenPavilionStyle;
 pavilionName?:string;
 style?:'garden-court'|'work-yard'|'water-court';
 view?:{name:string;from:Vec;at:Vec};
 use:{name:string;at:Vec;resourceId?:string};
}
export interface GardenDistrict {
 id:string;
 name:string;
 at:Vec;
 description:string;
 bounds:GardenBounds;
 garden?:GardenCourt;
}
export interface GardenTemple {
 name:string;
 hall:GardenBounds;
 court:GardenBounds;
 gate:Vec;
 /** Stable saved name for the walkable landing in front of the main hall. */
 altar:Vec;
}
export interface SuzhouGardenLayout {
 version:1;
 baseSize:Vec;
 features:GardenFeature[];
 districts:GardenDistrict[];
 compounds?:GardenCompound[];
 ranges?:GardenRange[];
 courtyardPaving?:GardenCourtPaving[];
 floodBanks:Vec[];
 lakeAreas?:GardenBounds[];
 publicAreas?:GardenBounds[];
 temple?:GardenTemple;
}
export const insideGardenBounds=(box:GardenBounds,p:Vec)=>p.x>=box.x&&p.y>=box.y&&p.x<box.x+box.width&&p.y<box.y+box.height;
const gardenBoundsOverlap=(a:GardenBounds,b:GardenBounds)=>a.x<b.x+b.width&&b.x<a.x+a.width&&a.y<b.y+b.height&&b.y<a.y+a.height;
export function templeGround(garden:SuzhouGardenLayout|undefined,p:Vec){
 const temple=garden?.temple;
 return !!temple&&(insideGardenBounds(temple.hall,p)||insideGardenBounds(temple.court,p));
}
export function templeGroundOverlaps(garden:SuzhouGardenLayout|undefined,box:GardenBounds){
 const temple=garden?.temple;
 return !!temple&&(gardenBoundsOverlap(temple.hall,box)||gardenBoundsOverlap(temple.court,box));
}
