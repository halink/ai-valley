import type {Vec} from './types.js';
import type {AnimalActivity} from './animal-behavior.js';

export type FrontierHazardAction =
 | import('./wild-tracks.js').TrackAction
 | {type:'frontierHazard';operation:'shareWarning';dangerId:string;warningId:string;listenerId:string}
 | {type:'frontierHazard';operation:'carryWarning';dangerId:string;warningId:string;buildingId:string}
 | {type:'frontierHazard';operation:'shelter';dangerId:string;buildingId:string}
 | {type:'frontierHazard';operation:'retreat';dangerId:string;to:Vec}
 | {type:'frontierHazard';operation:'repair';buildingId:string}
 | {type:'frontierHazard';operation:'clearSpring';sourceId:string;damageId:string};

export const beastNames = {boar:'野猪',wolf:'灰狼',deer:'鹿',hare:'野兔',fox:'赤狐',duck:'野鸭'} as const;
/** Existing physical loot rule, shared with the finite source-evidence validator. */
export const huntedMeatYield = {boar:5,wolf:2,deer:6,hare:1,fox:2,duck:1} as const;
export const disasterNames = {flashFlood:'河水暴涨',windstorm:'山谷风暴'} as const;

export type WildlifeAlert = {attackAt:number}&(
 {residentId:string;animalId?:never;preyId?:never}|{animalId:string;residentId?:never;preyId?:never}|
 {preyId:string;residentId?:never;animalId?:never});
export interface RegionalWildSite {
 regionId:string;foodId:string;at:Vec;waterAt:Vec;springId?:string;coverId?:string;
}
export interface RegionalWildJourney {
 fromId:string;fromName:string;toName:string;site:RegionalWildSite;reason:string;startedAt:number;path:Vec[];
}
export interface WildBeast {
 lastTrackAt?:number;
 id:string;species:keyof typeof beastNames;at:Vec;den:Vec;givenName?:string;sourceStation?:string;
 nextMoveAt:number;cooldownUntil:number;
 regionalHome?:RegionalWildSite;regionalJourney?:RegionalWildJourney;
 health:number;hunger:number;bornAt:number;status:'alive'|'dead';deathAt?:number;
 deathCause?:'hunted'|'starvation'|'oldAge'|'thirst'|'predation'|'disease';
 thirst?:number;energy?:number;sex?:'female'|'male';activity?:AnimalActivity;
 path?:{to:Vec;steps:Vec[]};pregnancy?:{dueAt:number;sireId:string};
 alert?:WildlifeAlert;
 habitatId?:string;motherId?:string;sireId?:string;lastBredAt?:number;
 migration?:{fromId:string;toId:string;startedAt:number;reason:string};nextMigrationAt?:number;
 disease?:{since:number;severity:number;cause:'contact'|'stress';sourceId?:string};diseaseExposure?:number;
}

export interface PredatorHabitat {
 id:string;species:'wolf'|'fox';at:Vec;capacity:number;
 registered:number;born:number;deaths:number;arrived:number;departed:number;
}
export interface PredatorEcology {
 version:1;registeredAt:number;lastReviewAt:number;habitats:PredatorHabitat[];
}

export type LocalWildSpecies='boar'|'deer'|'hare'|'duck';
/** Counts start at registration, not at the beginning of an unknown saved history. */
export interface WildlifePopulation {
 version:1;registeredAt:number;lastReviewAt:number;
 species:Record<LocalWildSpecies,{capacity:number;registered:number;born:number;deaths:number;tamed:number;introduced?:number}>;
}

export interface WildFoodPatch {
 id:string;kind:'roots'|'smallGame'|'browse'|'seeds';at:Vec;amount:number;capacity:number;progress:number;
}

export interface HazardWarning {
 id:string;recipientId:string;speakerId?:string;sourceId?:string;witnessId:string;observedAt:number;at:Vec;phase:'warning'|'active';receivedAt:number;
}
export interface FrontierDisaster {
 reports?:HazardWarning[];
 id:string;kind:keyof typeof disasterNames;at:Vec;radius:number;
 phase:'warning'|'active'|'ended';warningAt:number;startsAt:number;endsAt:number;
 intensity:number;warned:string[];exposure:Record<string,number>;lastSteppedAt?:number;
 /** Absent on legacy records: retain their original radial geometry. */
 footprint?:Vec[];
 closedArea?:{forecast:number;reached:number;rows:Array<[number,number,number]>};
 wave?:{cadence:number;bands:Vec[][];reached:number};
 weatherEvidence?:{from:number;through:number;rainfall:number;runoff:number;wind:number;strongWindMinutes:number;waterAt?:Vec;watershed?:{riseDm:number;bedDm:number;upstream:number}|{windDirection:'east'|'west'}};
}

export interface WeatherHazards {
 version:1;enabled:boolean;registeredAt:number;lastAt:number;sampledFrom?:number;
 profile?:'watershed@1';headwater?:number;
 dryMinutes?:number;lowWaterSince?:number;
 rainfall:number;runoff:number;strongWindMinutes:number;wind:number;
 nextFloodAt:number;nextStormAt:number;
}

/** Geometry is shared by human, wildlife, fishing and navigation rules. */
const footprints=new WeakMap<Vec[],Map<number,Set<number>>>();
export function disasterContains(d:FrontierDisaster,at:Vec):boolean {
 if(d.closedArea)return d.closedArea.rows.some(([y,first,last])=>at.y===y&&at.x>=first&&at.x<=last);
 if(!d.footprint)return Math.abs(d.at.x-at.x)+Math.abs(d.at.y-at.y)<=d.radius;
 let rows=footprints.get(d.footprint);
 if(!rows){
  rows=new Map();
  for(const p of d.footprint){let row=rows.get(p.y);if(!row){row=new Set();rows.set(p.y,row);}row.add(p.x);}
  footprints.set(d.footprint,rows);
 }
 return rows.get(at.y)?.has(at.x)??false;
}

export interface FrontierHazardState {
 waterRescues?:import('./water-rescue.js').WaterRescue[];
 tracks?:import('./wild-tracks.js').WildTracks;
 wildIntake?:import('./wild-intake.js').WildIntake;
 beasts:WildBeast[];disasters:FrontierDisaster[];shore:Vec|null;woodland:Vec;
 nextDisasterAt:number;nextSerial:number;
 foodPatches:WildFoodPatch[];nextBeastSerial:number;ecologyVersion?:number;
 lastRegionalSeason?:number;predatorEcology?:PredatorEcology;wildlifePopulation?:WildlifePopulation;lastWildlifeAt?:number;
 weather?:WeatherHazards;
 totals:{injuries:number;accidentalDeaths:number;damagedBuildings:number;damagedPlots:number;repairs:number;
  livestockAttacks:number;livestockKilled:number;wildlifeDeaths:number;hunted:number};
}
