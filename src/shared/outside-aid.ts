import {regionalRescueStage} from './regional-rescue.js';
import {ordinaryVisitorJourney} from './visitor-journey.js';
import type {Inventory,Item,Vec,Resident,World} from './types.js';
import type {CargoRoute} from './foreign-trade.js';
export type OutsideAidAction={type:'outsideAid';operation:import('./hall-aid.js').HallAidOperation|'post'|'withdraw'|'accept'|'decline'|'dispatch'|'cancel'|'collect'|'carryMail'|'continueMail'|'returnMail'|'eatMail'|'restMail'|'authorizeAidRelay'|'depositAidRelay'|'offerAidRelay'|'acceptAidRelay'|'declineAidRelay'|'travelAidRelay';buildingId?:string;draftId?:string;childId?:string;journeyId?:string;noticeId?:string;additionalNoticeId?:string;deliveryId?:string;targetId?:string;item?:Item;quantity?:number};
export interface AidRelay {
 firstStation:'苇塘渡';finalStation:'西岭驿';merchantId:string;authorizedAt:number;authorizationId:string;
 status:'authorized'|'outFirst'|'firstStation'|'offered'|'heldAtFirst'|'returning'|'gateHeld'|'gate'|'outSecond'|'received'|'closed'|'interrupted';
 firstCarrierId?:string;firstJourneyId?:string;firstArrivalId?:string;holderId?:string;
 offeredTo?:string;offerId?:string;handoffId?:string;returnJourneyId?:string;gateArrivalId?:string;depositId?:string;secondJourneyId?:string;closeId?:string;
}
/** A request reports only its author's need, never an omniscient town census. */
export interface AidNotice {hall?:import('./hall-aid.js').HallAidLetter;relay?:AidRelay;id:string;requesterId:string;requesterName:string;at:Vec;knownPeople:number;need:'food';postedAt:number;expiresAt:number;withdrawnAt:number|null;eventIds:string[];mail:null|{carrierKind?:'freight'|'visitor';journeyId?:string;courierId:string;merchantId:string;pickedAt:number;receivedAt:number|null;reply:'accepted'|'declined'|null};}
export interface AidDelivery {id:string;noticeId:string;merchantId:string;residentId:string;item:Item;quantity:number;inventory:Inventory;status:'reserved'|'travelling'|'arrived'|'returning'|'returned'|'collected';createdAt:number;departedAt:number|null;arrivedAt:number|null;collectedAt:number|null;collectedQuantity:number|null;stationAt:Vec;route?:CargoRoute;arrivesAt:number|null;blockedSince:number|null;nextCheckAt:number;eventIds:string[];}
export interface VisitorAidJourney {needsAt?:number;pause?:{kind:'eat'|'rest';item?:Item;remaining:number};id:string;personId:string;merchantId:string;noticeId:string;additionalNoticeId?:string;origin:string;duration:number;progress:number;direction:'outbound'|'return';status:'travelling'|'waiting'|'delivered'|'relayArrived'|'returned'|'interrupted';reason:string|null;leftAt:number;updatedAt:number;endedAt:number|null;eventIds:string[];}
export interface OutsideAidState {hallDrafts?:import('./hall-aid.js').HallAidDraft[];visitorJourneys?:VisitorAidJourney[];notices:AidNotice[];deliveries:AidDelivery[];nextSerial:number;}

/** A committed walk or self-care pause is not a technical wait for a new choice. */
export function regionalDecisionWait(w:World,r:Resident):boolean{const j=ordinaryVisitorJourney(w,r);return r.residency==='outside'&&!regionalRescueStage(w,r.id)&&(!!j&&j.status==='waiting'&&!j.pause&&!j.family?.ready||!!w.outsideAid?.visitorJourneys?.some(j=>j.personId===r.id&&j.status==='waiting'&&!j.pause));}
