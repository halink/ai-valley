import type {Vec} from './types.js';
export interface InfantEstatePetition {
 id:string;child:string;estate:string;applicant:string;worker:string;home:string;site:Vec;station:'西岭驿';
 proofs:{personId:string;eventId:string}[];createdAt:number;ends:number;cost:3;
 status:'filed'|'accepted'|'posted'|'outbound'|'atPost'|'examined'|'signed'|'active'|'refused'|'withdrawn'|'expired';
 workerFact?:string;shipment?:string;reviewer?:string;qualification?:string;examined?:string;signature?:string;returnFact?:string;mandate?:string;
 history:{id:string;at:number;text:string}[];
}
export type InfantEstateAction=
 |{type:'infantEstate';operation:'file';sequence:number;child:string;estate:string;home:string;worker:string}
 |{type:'infantEstate';operation:'accept'|'post'|'inspect'|'sign'|'decline'|'visit'|'deliver'|'withdraw';petition:string};
