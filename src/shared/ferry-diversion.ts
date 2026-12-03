import type {Vec} from './types.js';
export interface FreightPriceChange {
 cargoId:string;shipmentId:string;payerId:string;loaderId:string;loadedAt:number;oldFee:number;newFee:number;
}
export interface FerryDiversion {
 id:string;fromDockId:string;toDockId:string;boatAt:Vec;landing:Vec;water:Vec;cargoIds:string[];signers:string[];
 freightPrice?:{rate:number;changes:FreightPriceChange[]};
 proposedBy:string;createdAt:number;expiresAt:number;answers:Record<string,{accept:boolean;at:number}>;
 eventIds:string[];
 status:'open'|'agreed'|'declined'|'expired'|'cancelled'|'applied';endedAt:number|null;appliedAt:number|null;
}
export type DiversionOperation='offerDiversion'|'offerPricedDiversion'|'acceptDiversion'|'refuseDiversion'|'withdrawDiversion'|'sailDiversion';
