import type {World} from './types.js';
export interface RegionalRescueAction {
 type:'regionalRescue';operation:'appoint'|'accept'|'decline'|'cancel'|'goToMarker'|'approach'|'pickUp'|'emergency'|'carry'|'wait'|'offerHandoff'|'signHandoff'|'refuseHandoff'|'receiveHandoff';
 patientId:string;carrierId:string;destination:'valley'|'home';recordId?:string;version?:number;successorId?:string;handoffId?:string;
}
export interface RoadHandoff {
 id:string;fromId:string;toId:string;patientJourney:string;fromJourney:string;toJourney:string;progress:number;offeredAt:number;expiresAt:number;
 basis:'patientConsent'|'onsiteEmergency';status:'offered'|'declined'|'expired'|'interrupted'|'received';patientSignedAt?:number;receivedAt?:number;eventIds:string[];
}
export interface RegionalRescue {
 id:string;patientId:string;carrierId:string;origin:string;duration:number;marker:number;destination:'valley'|'home';basis:'appointment'|'emergency';
 status:'offered'|'agreed'|'searching'|'carrying'|'delivered'|'cancelled'|'declined'|'expired'|'interrupted';createdAt:number;expiresAt:number;version:number;
 firstCarrierId?:string;handoffs?:RoadHandoff[];guardianId?:string;patientCouldDecideAtPickup?:boolean;acceptedAt?:number;patientJourney?:string;carrierJourney?:string;pickedAt?:number;stage?:{remaining:number;updatedAt:number};facts:Array<{id:string;at:number;text:string}>;
}

export function regionalRescueStage(w:World,id:string){return w.migration?.regionalRescues?.some(h=>!!h.stage&&(h.status==='searching'&&h.carrierId===id||h.status==='carrying'&&[h.patientId,h.carrierId].includes(id)))??false;}
