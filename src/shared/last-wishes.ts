import type {ToolKind} from './industry.js';
import type {Action,Vec} from './types.js';
/** In-world wishes only. A witness never becomes an executor or acquires assets. */
export interface LastWishAction {
 type:'lastWish';operation:'declare'|'witness'|'declineWitness'|'revoke'|'read'|'prepareTree'|'declineTree'|'approveGift'|'refuseGift'|'acceptGift'|'declineGift'|'acceptTool'|'declineTool'|'refuseTool'|'appendBequest'|'registerBequest'|'opposeBequest'|'declineBequest';
 burialForm?:'treeBand';treeId?:string;
 wishId?:string;assetKind?:BequestKind;assetId?:string;termsRevision?:number;toolIds?:string[];toolId?:string;buildingId?:string;witnessId?:string;beneficiaryId?:string;amount?:number;graveId?:string;text?:string;
}
export interface LastWishTool {stops?:Record<string,number>;toolId:string;kind:ToolKind;status:'pending'|'registered'|'declined'|'unfulfilled';at:number|null;reason:string|null;}
export type BequestKind='tool'|'home'|'plot'|'parcel';
export interface LastWishBequest {assetKind:BequestKind;assetId:string;beneficiaryId:string;label:string;site:Vec&{width?:number;height?:number};status:LastWishTool['status'];settledAt:number|null;reason:string|null;stops?:Record<string,number>;}
export interface LastWish {
 burialForm?:'treeBand';
 treeMarks?:{actorId:string;treeId:string;site:Vec;lastHarvest:number;at:number;eventId:string}[];
 treeRefusals?:Record<string,number>;
 termsRevision?:number;bequests?:LastWishBequest[];knownBequests?:Record<string,Record<string,LastWishTool['status']>>;

 toolGifts?:LastWishTool[];knownToolStatus?:Record<string,Record<string,LastWishTool['status']>>;
 id:string;personId:string;witnessId:string;buildingId:string;beneficiaryId:string|null;amount:number;graveId:string|null;epitaph:string;
 createdAt:number;expiresAt:number;signedAt:number|null;status:'draft'|'active'|'revoked'|'declined'|'expired'|'superseded';
 stops?:Record<string,number>;readers:Record<string,number>;readHeirs?:Record<string,string[]>;knownGiftStatus?:Record<string,LastWish['gift']['status']>;approvals:Record<string,number>;eventIds:string[];
 gift:{status:'pending'|'paid'|'declined'|'unfulfilled';amount:number;at:number|null;reason:string|null};
 burial?:{at:number;actorId:string;graveId:string;followed:boolean;reason:string;treeMarkId?:string};
}
export interface LastWishesState {records:LastWish[];nextSerial:number;}

export function isLastWishWithdrawal(a:Action):a is LastWishAction {return a.type==='lastWish'&&['revoke','declineWitness','declineTree','refuseGift','declineGift','refuseTool','declineTool','opposeBequest','declineBequest'].includes(a.operation);}
