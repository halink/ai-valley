import type {RegionalLocation,Vec} from './types.js';
export type RecoveryOperation='planRecovery'|'declineRecovery'|'endRecovery';
export interface BirthConditions {
 atMap?:Vec;atRoute?:RegionalLocation;
 personalMeals?:import('./nutrition-at-birth.js').NutritionAtBirth;
 buildingId:string|null;siteName?:string;bed:number|null;health:number;energy:number;hunger:number;thirst:number|null;carriedNutrition:number;carriedWater:number;
 drinking:null|{from:number;portions:number;receiptIds:string[]};cases:Array<{id:string;kind:'illness'|'injury';severity:number}>;
}
export interface PostpartumBirth {conditions?:BirthConditions;id:string;at:number;parentId:string;childId:string;}
export interface RecoveryBed {buildingId:string;bed:number;right:'home'|'commons'|'lease';contract:string|null;}
export interface PostpartumRecovery {
 birth:PostpartumBirth;parentId:string;chosenAt:number;expiresAt:number;place:RecoveryBed|null;
 status:'active'|'completed'|'declined'|'withdrawn'|'expired';endAt?:number;
 rest?:{planId:string;startedAt:number;from:number;until:number;minutes:number;energyGain:number;healthGain:number;eventId?:string};
 meal?:{id:string;at:number;item:'meal';lots:Array<{quantity:number;producedAt:number;expiresAt:number}>;from:string;relief:number;dishId?:string;source:string};
 water?:{id:string;at:number;receiptId:string;source:string;body?:string;amount:number;actorId:string};
 events:Array<{id:string;at:number;text:string;atMap:Vec;inside:string|null}>;
}
