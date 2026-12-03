import type {Vec} from './types.js';

export interface WaterRescueAction {
 type:'waterRescue';operation:'climb'|'ask'|'refuse'|'pull';incidentId:string;water:Vec;bank:Vec;helperId?:string;
}

export interface WaterRescue {
 id:string;personId:string;disasterId:string;dockId:string;damageEventId:string;enteredAt:Vec;at:Vec;
 startedAt:number;lastAt:number;nextDriftAt:number;status:'immersed'|'landed'|'dead';eventIds:string[];
 request?:{helperId:string;water:Vec;bank:Vec;eventId:string};refused?:true;
 endedAt?:number;helperId?:string;
}

export interface WaterRescueFact {
 incidentId:string;phase:'fell'|'drifted'|'asked'|'refused'|'climbed'|'pulled'|'died';personId:string;from?:Vec;
}
