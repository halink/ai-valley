import type {Vec} from './types.js';
/** Physical supply ledger shared by historical supply-only worlds and versioned frontier thirst. */
export type WaterSupplyAction = import('./water-support.js').WaterSupportAction | RainBucketAction | {type:'waterSupply';receiptId:string} & (
 | {operation:'drinkCarried'} | {operation:'serveCarriedChild';targetId:string} | {operation:'craft';buildingId:string}
 | {operation:'survey';at:Vec}
 | {operation:'fillSpring';vesselId:string;sourceId:string;quantity:number}
 | {operation:'fillSurface';vesselId:string;sourceId:string;quantity:number}
 | {operation:'load';vesselId:string;quantity:number}
 | {operation:'boil';vesselId:string;buildingId:string}
 | {operation:'decant'|'drink';vesselId:string}
 | {operation:'serveChild';vesselId:string;targetId:string}
 | {operation:'donate';vesselId:string;buildingId:string}
 | {operation:'refillPublic';vesselId:string;publicVesselId:string;buildingId:string;quantity:number}
 | {operation:'drinkPublic';vesselId:string;buildingId:string}
);
export type RainBucketAction = {type:'waterSupply';receiptId:string;operation:'setRainBucket'|'takeRainBucket';vesselId:string;roofId:string};
export interface RainCollector {
 at:Vec;
 installedAt:number;
 receiptId:string;
 /** Incomplete portion measured in micro-minutes of liquid rain. */
 wetUs:number;
}
export interface WaterVessel {
 id:string;ownerId:string;buildingId:string|null;capacity:6;amount:number;quality:'safe'|'raw';createdAt:number;
 /** While placed, buildingId is the roof and the bucket is not carried. */
 rainCollector?:RainCollector;
 /** A wholly attributable fill into an empty bucket. Mixing removes this claim. */
 springReceipt?:string;
 /** A single original raw collection. Boiling preserves its collection identity. */
 rawReceipt?:string;
 /** Public access is conferred by this owner's actual donation, not by nearby treasury stock. */
 donatedBy?:string;donatedAt?:number;
}
export interface SurfaceWaterSource {id:string;at:Vec;initial:24;amount:number;surveyedAt:number;surveyedBy:string;}
export interface WaterSupplyReceipt {action:WaterSupplyAction;id:string;actorId:string;recipientId?:string;at:number;operation:WaterSupplyAction['operation'];quantity:number;vesselId?:string;sourceId?:string;buildingId?:string;eventId?:string;sourceAt?:Vec;}
export interface WaterSupplyState {version:1;adoptedAt:number;geography:Array<{width:number;height:number}>;assistance?:import('./water-support.js').WaterAssistanceAuthorization[];gifts?:import('./water-support.js').WaterVesselGift[];vessels:WaterVessel[];surfaceSources:SurfaceWaterSource[];receipts:WaterSupplyReceipt[];}

export function rawCollectionOrigin(receipt:WaterSupplyReceipt|undefined){
 if(!receipt?.eventId||!receipt.sourceAt||receipt.quantity<1)return undefined;
 const kind=receipt.operation==='fillSurface'?'surface':receipt.operation==='takeRainBucket'?'rain':undefined;
 const sourceId=kind==='surface'?receipt.sourceId:kind==='rain'?receipt.buildingId:undefined;
 if(!kind||!sourceId)return undefined;
 return {kind,sourceId,receiptId:receipt.id,eventId:receipt.eventId,at:receipt.at,site:{...receipt.sourceAt}};
}
