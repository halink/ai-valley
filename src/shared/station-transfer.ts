import type {Vec} from './types.js';

export interface StationTransferAction {
 type:'stationTransfer';operation:'read'|'depart'|'decline';passageId:string;destination?:string;aidNoticeId?:string;
}
export interface StationPassage {
 id:string;personId:string;source:string;sourceMinutes:number;startedAt:number;gate:Vec;gateAt:number;
 firstEvents:string[];events:string[];
 status:'gate'|'declined'|'outward'|'atStation'|'returning'|'backAtGate'|'interrupted';
 known?:{name:string;minutes:number}[];destination?:string;destinationMinutes?:number;secondId?:string;
 destinationIsHome?:true;departedAt?:number;visitedAt?:number;returnStartedAt?:number;returnEventId?:string;backAt?:number;
}
