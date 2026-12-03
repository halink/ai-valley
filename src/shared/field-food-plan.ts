import type {Cultivar} from './mvp-agriculture.js';
import type {Vec} from './types.js';

export const fieldFoodTerms={startInDays:[1,7],days:[1,7],seedCount:[1,6],mealBatches:[1,3]} as const;
export type FieldFoodTerms={ -readonly [K in keyof typeof fieldFoodTerms]:number };
export const fieldFoodTermKeys=Object.keys(fieldFoodTerms) as Array<keyof FieldFoodTerms>;
export function validFieldFoodTerm(key:keyof FieldFoodTerms,value:unknown):value is number {
 const [min,max]=fieldFoodTerms[key];
 return typeof value==='number'&&Number.isSafeInteger(value)&&value>=min&&value<=max;
}
export interface FieldFoodPlan {
 id:string;ownerId:string;plotId:string;at:Vec;leaseId:string|null;
 seed:Cultivar;meal:Cultivar;seedCount:number;mealBatches:number;
 createdAt:number;startsDay:number;endsDay:number;initialHarvestRound:number;status:'active'|'cancelled'|'lostField'|'expired'|'completed';
 mealsMade:number;plantedAt?:number;lastWorkEventId?:string;endedAt?:number;
}
