import type {FoodLot} from './food.js';
import type {Vec} from './types.js';

export type MealProxyAction=
 | {type:'mealProxy';operation:'designate';mandateId:string;agentId:string;days:1|7}
 | {type:'mealProxy';operation:'accept';mandateId:string}
 | {type:'mealProxy';operation:'withdraw';mandateId:string}
 | {type:'mealProxy';operation:'receive';mandateId:string;caseId:string};

export interface MealMandate {
 id:string;principalId:string;agentId:string;principalBorn:number;agentBorn:number;days:1|7;
 offeredAt:number;expiresAt:number;acceptedAt:number|null;endedAt:number|null;
 status:'offered'|'active'|'withdrawn'|'expired'|'completed'|'ended';
 offerEvent:string;acceptEvent:string|null;eventIds:string[];reason:string|null;
 receipt?:{eventId:string;at:number;site:Vec;roomId:string|null;caseId:string;lots:FoodLot[]};
}
