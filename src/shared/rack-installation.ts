import type {Inventory} from './types.js';
export type RackMeasure={kind:'installRack';buildingId:string;ownerId:string;designId:string;prototypeId:string};
export interface RackProject {
 id:string;buildingId:string;ownerId:string;designId:string;prototypeId:string;proposalId:string;
 status:'approved'|'working'|'installed'|'cancelled'|'dismantled';approvedAt:number;endedAt:number|null;
 worked:number;lastAt:number;held:Inventory;returned:Inventory;installedAt:number|null;
}
export type RackAction=
 | {type:'design';operation:'reviseRack';designId:string;buildingId:string}
 | {type:'design';operation:'mountRack'|'stopRack'|'dismantleRack';buildingId:string;designId:string;projectId:string};
export const rackOperation=(a:{operation:string}):a is RackAction=>['reviseRack','mountRack','stopRack','dismantleRack'].includes(a.operation);
export const rackParts={plank:2,fiber:2} as const;
export const rackWorkMinutes=45;
