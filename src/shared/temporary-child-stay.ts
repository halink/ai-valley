import type {Vec} from './types.js';

/** Separately witnessed permission to bring one infant to a named public lodge. */
export interface TemporaryChildStay {
 id:string;noticeId:string;agreementId:string;provider:string;reviewer:string;child:string;guardians:string[];hall:string;
 origin:Vec;offeredAt:number;ends:number;status:'offered'|'approved'|'carrying'|'registered'|'bedside'|'stopped'|'declined'|'returned';
 pickedAt?:number;bed?:number;bedEnds?:number;lease?:string;handback?:{guardian:string;event:string};returnedTo?:string;
 lastPosition?:{at:Vec;inside:string|null;roomAt:Vec|null};
 bedReaders?:string[];readers:string[];reason?:string;facts:string[];
}
export type ChildStayAction=
 | {type:'childStay';operation:'offer';agreementId:string;noticeId:string;hall:string}
 | {type:'childStay';operation:'approve'|'decline'|'carry'|'bedside'|'read'|'visit'|'readBed'|'visitBed'|'requestReturn'|'return'|'stop';stayId:string;inTransit?:true};
