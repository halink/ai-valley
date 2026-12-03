import type {Item} from './types.js';
import type {CoinEntry} from './economy.js';

export type PaymentReviewStep='file'|'deposit'|'refuseDeposit'|'authorizeReturn'|'revokeReturn'|'withdraw'|'uphold'|'returnFunds'|'decline';
export interface PaymentReviewAction {
 type:'civic';operation:'reviewTicket';ticketId:string;step:PaymentReviewStep;version:number;amount?:number;
}
type PublicPaymentFunding =
 | {kind:'delivery'|'repair'|'service';budgetId:string;reserveId?:never}
 | {kind:'reserveDelivery';reserveId:string;receiptId:string;budgetId?:never}
 | {kind:'reserveShopDelivery';reserveId:string;receiptId:string;businessId:string;originBuildingId:string;cargoId:string;pickupEventId:string;budgetId?:never}
 | {kind:'reserveCredit';reserveId:string;creditId:string;receiptId:string;budgetId?:never};
export type PublicPaymentBasis = PublicPaymentFunding & {
 proposalId:string;payeeId:string;unitPrice:number;quantity:number;item?:Item;
};
export type PublicPaymentTicket = PublicPaymentBasis & {
 id:string;proposerId:string;buildingId:string;at:number;subject:string;sourceFact:string;sourceSummary:string;knownBy:string[];parties:string[];coin:CoinEntry;
 review?:{applicantId:string;amount:number;account:string;held:number;returnAuthorized:boolean;refusedDeposit?:boolean;createdAt:number;expiresAt:number;version:number;
 status:'open'|'confirmed'|'returned'|'expired'|'withdrawn';closedAt?:number;reviewerId?:string;declinedBy:string[];repaid:number;released:number;
 history:Array<{at:number;actorId?:string;eventId:string;text:string;coinIds:string[]}>};
};
