import type {Vec} from './types.js';
export type HallAidOperation='readHallReceipt'|'visitHallPost'|'postAtHall'|'writeChildRequest'|'assentChildRequest'|'refuseChildRequest'|'fileChildRequest'|'cancelChildRequest'|'pickUpHallLetter'|'returnHallLetter'|'placeGateLetter'|'declineHallLetter'|'setDownHallLetter';
export interface HallAidDraft {
 id:string;authorId:string;childId:string;childName?:string;buildingId:string;basis:'guardian'|'immediate';createdAt:number;expiresAt:number;
 at:Vec;inside:string|null;roomAt:Vec|null;status:'awaiting'|'held'|'declined'|'withdrawn'|'filed'|'expired';guardianIds:string[];needsAssent:boolean;assentedAt?:number;noticeId?:string;facts:string[];
}
export interface HallAidLetter {
 buildingId:string;authorId:string;draftId?:string;recordedAt:number;writtenAt:Vec;status:'hall'|'carried'|'gate'|'outbound'|'received'|'stranded';
 holderId?:string;knownBy?:string[];declinedBy:string[];stranded?:{at:Vec;inside:string|null;roomAt:Vec|null};history:{id:string;at:number;text:string}[];
}
