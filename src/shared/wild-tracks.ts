import type {Vec} from './types.js';
export type TrackShape='蹄印'|'爪印'|'蹼印';
export interface WildPrint {id:string;animalId:string;at:Vec;laidAt:number;expiresAt:number;shape:TrackShape;}
export interface TrackReading {id:string;printId:string;animalId:string;observerId:string;personId:string;observedAt:number;receivedAt:number;at:Vec;shape:TrackShape;sourceReading?:string;}
export interface WildTracks {prints:WildPrint[];readings:TrackReading[];}
export type TrackAction={type:'frontierHazard';operation:'inspectTrack';printId:string}|{type:'frontierHazard';operation:'tellTrack';readingId:string;listenerId:string};
export type TrackFact=
 | {phase:'laid';from:Vec;at:Vec;shape:TrackShape;expiresAt:number}
 | {phase:'read'|'heard';printId:string;observerId:string;observedAt:number;at:Vec;sourceReading?:string};
