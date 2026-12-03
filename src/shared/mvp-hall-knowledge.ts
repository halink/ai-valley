import type {MvpWoodcraftFixtureId} from './mvp-woodcraft.js';

export interface HallReading {
 at:number;
 value:number;
 source:'sight'|'receipt';
}

export interface HallWoodReading extends HallReading {
 name:string;
 woodCost:number;
 workMinutes:number;
}

export interface HallKnowledge {
 worldId:string;
 observerId:string;
 buildingId:string;
 seed?:HallReading;
 seedShortageAt?:number;
 wood?:Partial<Record<MvpWoodcraftFixtureId,HallWoodReading>>;
}
