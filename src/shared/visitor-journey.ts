import type {Item,Resident,World} from './types.js';

export interface VisitorJourneyAction {
 type:'visitorJourney';operation:'continue'|'continueAlone'|'turnBack'|'eat'|'drink'|'tendHare'|'rest'|'stopPair'|'keepWalking';journeyId:string;item?:Item;minutes?:number;
}
/** Distance is measured from the valley gate, matching all other regional locations. */
export interface VisitorJourney {
 id:string;routeId?:string;origin:string;duration:number;progress:number;direction:'valley'|'home';
 status:'travelling'|'waiting'|'interrupted'|'returned';stageRemaining:number;
 updatedAt:number;needsAt:number;reason:string|null;eventIds:string[];
 firstStationDeparture?:number;transferId?:string;
 pause?:{kind:'eat'|'drink'|'tendHare'|'rest';item?:Item;remaining:number};
 /** Carried children share their guardian's movement. Expressive older children sign each stage. */
 dependent?:{guardianId:string;childId:string;lastRationAt:number;assenting?:true;checkAt?:number;ready?:{direction:'valley'|'home';minutes:number;expiresAt:number}};
 /** Adult relatives can elect to travel separately. */
 family?:{id:string;companionId:string;ready?:{minutes:number;expiresAt:number}};
}
export function ordinaryVisitorJourney(w:World,r:Resident):VisitorJourney|undefined {
 const j=w.migration?.contacts.find(c=>c.id===r.id)?.journey?.staged;
 return r.residency==='outside'&&j&&['travelling','waiting'].includes(j.status)?j:undefined;
}
export const visitorStageMinutes=(duration:number)=>Math.min(30,duration/2);
