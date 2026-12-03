import type {Action,Vec,World} from './types.js';
export type PregnancyPreparationAction={type:'pregnancyPreparation';receiptId:string}&(
 | {operation:'planRecovery';arrangementId:string;buildingId:string;bed:number;right:'home'|'commons'|'lease';contract:string|null}
 | {operation:'declineRecovery';arrangementId:string}
 | {operation:'endRecovery';arrangementId:string}
 | {operation:'prepare';buildingId:string;providerId:string|null}
 | {operation:'bringBabyHome';arrangementId:string;phase?:'delivery'}
 | {operation:'stopBabyReturn';arrangementId:string}
 | {operation:'accept'|'decline'|'withdraw'|'deliverMeal'|'attend';arrangementId:string}
);
export interface PregnancyPreparation {
 id:string;gestatorId:string;conceivedAt:number;dueAt:number;buildingId:string;bed:number;door:Vec;providerId:string|null;
 createdAt:number;expiresAt:number;acceptedAt:number|null;stops:{personId:string;at:number}[];
 deliveredMeals:number;restMinutes:number;attendanceMinutes:number;lastAttendedAt:number|null;labLastAttendance?:number;eventIds:string[];
 homeTrips?:Array<{guardianId:string;childId:string;homeId:string;bed:number;pickedAt:number;endedAt:number|null;result:'carrying'|'arrived'|'stopped';events:string[]}>;
 clinicBirths?:Array<{appointmentId:string;eventId:string;birthEventId:string;childId:string;at:number;doctorId:string;buildingId:string;actualBuildingId:string|null;attended:boolean;worked:number;paid:number}>;
 birth:null|{at:number;childId:string;actualBuildingId:string|null;atPlannedBed:boolean;providerPresent:boolean};
}
export interface PregnancyPreparationState {experiment?:import('./pregnancy-experiment.js').PregnancyExperiment;birthRecords?:import('./postpartum.js').PostpartumBirth[];recoveries?:import('./postpartum.js').PostpartumRecovery[];arrangements:PregnancyPreparation[];receipts:{id:string;actorId:string;at:number;operation:PregnancyPreparationAction['operation']}[];}
export const clinicChild=(c:PregnancyPreparation)=>c.clinicBirths?.[0]?.childId;
export const newbornInArms=(w:World,id:string)=>w.pregnancyPreparation?.arrangements.some(c=>c.homeTrips?.some(t=>t.childId===id&&t.result==='carrying'))??false;
export function isPregnancyWithdrawal(a:Action):a is Extract<PregnancyPreparationAction,{arrangementId:string}>&{operation:'withdraw'|'decline'|'stopBabyReturn'|'endRecovery'} {return a.type==='pregnancyPreparation'&&(a.operation==='withdraw'||a.operation==='decline'||a.operation==='stopBabyReturn'||a.operation==='endRecovery');}
