import type {Item} from './types.js';

export interface ReserveCreditMeasure {
 kind:'reserveCredit';
 buildingId:string;
 reserveId:string;
 supplierId:string;
 quantity:number;
 unitPrice:number;
 durationDays:number;
}

export interface ReserveCreditAction {
 type:'civic';
 operation:'acceptReserveCredit'|'declineReserveCredit'|'withdrawReserveCredit'|'deliverReserveCredit'|'payReserveCredit';
 creditId:string;
}

export interface ReserveCredit {
 id:string;
 proposalId:string;
 reserveId:string;
 buildingId:string;
 supplierId:string;
 item:Item;
 quantity:number;
 unitPrice:number;
 durationDays:number;
 deliveryUntil:number;
 status:'offered'|'accepted'|'declined'|'withdrawn'|'expired'|'owed'|'paid';
 offeredAt:number;
 acceptedAt:number|null;
 delivery?:{at:number;eventId:string;receiptId:string;dueAt:number};
 payment?:{at:number;eventId:string;reference:string;account:string};
 eventIds:string[];
}
