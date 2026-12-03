import type {WildBeast} from './frontier-hazards.js';
import type {Vec} from './types.js';

export interface WildIntakeAction {
 type:'wildIntake';operation:'escort'|'decline'|'read'|'release'|'tend';animalId:string;
}
export interface WildIntake {
 id:string;name:string;origin:string;duration:number;site:{resourceId:string;at:Vec};
 status:'source'|'road'|'valley'|'stranded'|'released'|'dead';
 animal?:Pick<WildBeast,'id'|'species'|'health'|'hunger'|'thirst'|'energy'|'bornAt'|'sex'>;
 sourceFood:number;sourceWater:number;declined:string[];eventIds:string[];updatedAt:number;
 carrierId?:string;journeyId?:string;progress:number;walked:number;landWalked:number;stageRecorded?:number;signReadAt?:number;at?:Vec;roomId?:string|null;releasedAt?:number;
}
