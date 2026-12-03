import type {Vec} from './types.js';

export interface ReceptionLetter {
 id:string;host:string;guest:string;house:string;offeredAt:number;ends:number;offerVacancies:number;
 change?:{event:string;at:number;vacancies:number;witnessedByGuest:boolean};
 closed?:{event:string;at:number;result:'accepted'|'declined'};
 request?:{carrier:string;event:string};holder?:string;declined:string[];
 delivery?:{event:string;at:number;carrier:string;station:string;progress:number;duration:number;guestTrip:string;carrierTrip:string};
 wait?:{event:string;at:number};
 choice?:{event:string;at:number;operation:'continue'|'turnBack'};
 facts:string[];issuedSite:Vec;
}
export type ReceptionMailAction=
 | {type:'receptionMail';operation:'ask';letterId:string;carrier:string}
 | {type:'receptionMail';operation:'take'|'decline'|'cancel'|'return'|'deliver';letterId:string};
