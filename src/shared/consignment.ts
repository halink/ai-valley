import type {Item,Vec} from './types.js';
import type {FoodLot} from './food.js';
export type ConsignmentOperation='inspectConsign'|'offerConsign'|'acceptConsign'|'declineConsign'|'deliverConsign'|'withdrawConsign'|'collectConsign';
export const consignmentOperation=(s:string):s is ConsignmentOperation=>['inspectConsign','offerConsign','acceptConsign','declineConsign','deliverConsign','withdrawConsign','collectConsign'].includes(s);
export interface ConsignmentSale {reference:string;buyerId:string;at:number;quantity:number;gross:number;ownerProceeds:number;commission:number;levy:number;lots:FoodLot[];}
export interface Consignment {
 id:string;businessId:string;buildingId:string;site:Vec;depositor:string;merchant:string;item:Item;promised:number;unitPrice:number;unitCommission:number;
 status:'offered'|'accepted'|'listed'|'held'|'sold'|'ended';offeredAt:number;signBy:number;acceptedAt:number|null;depositedAt:number|null;expiresAt:number|null;
 knowledge?:Record<string,{status:Consignment['status'];sales:number}>;listingId:string|null;deposited:number;lots:FoodLot[];sales:ConsignmentSale[];collected:number;estateQuantity:number;estateSource?:string;endedAt:number|null;reason:string|null;eventIds:string[];
}
