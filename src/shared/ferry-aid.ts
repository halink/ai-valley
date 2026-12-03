import type {HeldFerryContact} from './ferry.js';

export type HeldFerryEndpoint=Omit<HeldFerryContact,'patientId'>;
export interface BoatAidMeeting {donor:HeldFerryEndpoint;receiver:HeldFerryContact;}
export type BoatAidOperation='offerBoatAid'|'acceptBoatAid'|'declineBoatAid'|'withdrawBoatAid';
export interface BoatAidPacket {
 id:string;donorId:string;helperId:string;meeting:BoatAidMeeting;
 offeredAt:number;expiresAt:number;receivedAt?:number;
 status:'offered'|'received'|'inUse'|'used'|'released'|'refused'|'withdrawn'|'expired';
}
