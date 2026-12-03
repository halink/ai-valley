export interface RegionalCareAction {
 type:'regionalCare';operation:'propose'|'sign'|'receive'|'wait'|'refuse'|'withdraw'|'offerMeal'|'eatMeal'|'declineMeal';childId:string;caregiverId:string;handoffId?:string;version?:number;
}
export interface RegionalCareHandoff {
 id:string;townHomeId?:string;origin:string;departingId:string;caregiverId:string;childId:string;guardianIds:string[];signers:string[];signed:string[];version:number;
 status:'offered'|'active'|'departed'|'completed'|'declined'|'withdrawn'|'expired'|'interrupted';createdAt:number;postAt:number;expiresAt:number;receivedAt?:number;
 meal?:{offeredAt:number;expiresAt:number;status:'offered'|'accepted'|'declined'};facts:Array<{id:string;at:number;text:string}>;
}
