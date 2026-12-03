import type {Item,Vec} from './types.js';
export type WaterMailOperation='askWater'|'requestWater'|'refuseWater'|'signWater'|'declineWater';
export interface WaterLetter {
 id:string;merchantId:string;payerId:string;offerId:string;shipmentId:string;observedTripId:string;
 sourceId:string;destinationId:string;sourceName:string;destinationName:string;sourceAt:Vec;station:Vec;
 quantity:number;item:Item;fee:number;departAt:number;originalExpires:number;posted:number;expires:number;routeMinutes:number;
 phase:'outLand'|'outRegion'|'merchant'|'backRegion'|'backLand'|'dock'|'signed'|'declined'|'expired';
 at:Vec|null;path:Vec[];updated:number;due:number|null;received?:number;reply?:{apply:boolean;at:number};delivered?:number;
 cargoId?:string;signedTripId?:string;closed?:number;eventIds:string[];
}
