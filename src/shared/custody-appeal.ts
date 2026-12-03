import type {CoinEntry} from './economy.js';
import type {Vec} from './types.js';

export type CustodyAppealStep='visit'|'collect'|'file'|'inspect'|'decline'|'deposit'|'refuseDeposit'|'revokeDeposit'|'withdraw'|'uphold'|'return'
 |'sealRemote'|'postRemote'|'inspectRemote'|'declineRemote'|'upholdRemote'|'returnRemote'|'carryRemote'|'deliverRemote';
export interface CustodyAppealPaper {
 status:'sealed'|'posted'|'outbound'|'atPost'|'examined'|'signed'|'carrying'|'arrived'|'delivered'|'closed';
 postedAt?:number;shipmentId?:string;reviewerId?:string;
 sealedVoucher:string;sealedWork:string;depositCoin?:string;
 verdict?:'upheld'|'returned';journeyId?:string;signature?:string;
 arrivedAtStation?:number;departedAt?:number;arrivedAtGate?:number;
 sealedFact?:string;stationFact?:string;returnedWith?:string;arrivalFact?:string;
}
export interface CustodyVoucher {
 eventId:string;text:string;shareId:string;coin:CoinEntry;
 site:{at:Vec;inside:string|null;roomAt:Vec|null};holders:string[];
}
export interface CustodyAppeal {
 applicantId:string;buildingId:string;at:number;expiresAt:number;version:number;
 status:'open'|'upheld'|'returned'|'withdrawn'|'expired';held:number;returned:number;
 examined:Array<{id:string;qualification:string;external:boolean}>;declined:string[];
 refusedDeposit?:boolean;reviewerId?:string;
 paper?:CustodyAppealPaper;
 history:Array<{id:string;at:number;text:string;coinId?:string}>;
}
