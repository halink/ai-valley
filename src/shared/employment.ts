import type {Inventory} from './types.js';

export type EmploymentRole='cook'|'seedkeeper'|'carpenter'|'smith'|'miller'|'dairyworker'|'weaver'|'preserver'|'herbalist';
export interface EmploymentTerms {
 role:EmploymentRole;
 /** Coins for a complete shift, or per finished batch when pieceLimit is set. */
 wage:number;
 pieceLimit?:number;
 startMinute:number;
 durationMinutes:number;
 days:number;
}
export function dailyEmploymentCap(t:EmploymentTerms):number {return t.wage*(t.pieceLimit??1);}
export interface EmploymentShiftHours {startMinute:number;durationMinutes:number;}
export interface EmploymentShiftChange {
 version:number;buildingId:string;firstDay:number;previous:EmploymentShiftHours;hours:EmploymentShiftHours;
 offeredAt:number;expiresAt:number;reviewedAt?:number;resolvedAt?:number;
 status:'offered'|'accepted'|'declined'|'withdrawn'|'expired';eventIds:string[];
}
export interface EmploymentAction {
 type:'employment';
 operation:'post'|'apply'|'withdrawApplication'|'select'|'reject'|'accept'|'decline'|'cancelPost'|'work'|'quit'|'dismiss'|'renew'|'offerShift'|'reviewShift'|'acceptShift'|'declineShift'|'withdrawShift';
 buildingId?:string;
 businessId?:string;
 postId?:string;
 contractId?:string;
 applicantId?:string;
 terms?:EmploymentTerms;
 minutes?:number;
 shiftVersion?:number;
 shiftDay?:number;
 shiftHours?:EmploymentShiftHours;
}
export interface EmploymentApplication {residentId:string;appliedAt:number;status:'pending'|'withdrawn'|'rejected'|'selected'|'declined'|'expired'|'hired';}
export interface EmploymentPost {
 recipeDefinition?:string;recipe?:import('./industry.js').CraftRecipe;
 id:string;businessId:string;employerId:string;buildingId:string;terms:EmploymentTerms;
 postedAt:number;expiresAt:number;status:'open'|'offered'|'filled'|'closed';
 applications:EmploymentApplication[];
 offer:null|{workerId:string;offeredAt:number;expiresAt:number;account:string;serial:number;notifiedAt?:number};
 offerSerial:number;renewalOf?:string;
}
export interface EmploymentDay {
 day:number;worked:number;paid:number;produced:number;firstArrival:number|null;lastWork:number|null;
 pieceReceipts?:{batch:number;paid:number;eventId:string;coinRef:string;at:number}[];
}
export interface EmploymentContract {endKnownBy?:string[];
 recipeDefinition?:string;recipe?:import('./industry.js').CraftRecipe;
 id:string;postId:string;businessId:string;employerId:string;workerId:string;buildingId:string;
 terms:EmploymentTerms;acceptedAt:number;startDay:number;endDay:number;
 account:string;reserved:number;paid:number;refunded:number;
 status:'active'|'completed'|'quit'|'dismissed'|'ended';endedAt:number|null;reason:string|null;
 attendance:EmploymentDay[];
 batch:null|{inventory:Inventory;progress:number;minutes:number;output:Inventory};
 shiftChanges?:EmploymentShiftChange[];
}
/** The signed future schedule must not reinterpret a shift already owed under the old schedule. */
export function employmentTermsOn(c:EmploymentContract,day:number):EmploymentTerms {
 const next=c.shiftChanges?.find(change=>change.status==='accepted'&&change.firstDay>day);
 return next?{...c.terms,...next.previous}:c.terms;
}
export interface EmploymentState {
 posts:EmploymentPost[];contracts:EmploymentContract[];nextSerial:number;
 totals:{paid:number;worked:number;produced:number;hired:number};
}
