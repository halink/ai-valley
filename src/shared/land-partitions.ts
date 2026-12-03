import type {Vec,World} from './types.js';
import type {PrivateLandParcel} from './land-transfers.js';

export type PartitionOperation='measurePartition'|'finishMeasure'|'readPartition'|'agreePartition'|'refusePartition'|'registerPartition';
export const partitionOperation=(op:string):op is PartitionOperation=>['measurePartition','finishMeasure','readPartition','agreePartition','refusePartition','registerPartition'].includes(op);
export interface RegisteredParcel extends PrivateLandParcel {parcelIndex:number;fromPartition?:string;}
export interface PartitionBlock extends PrivateLandParcel {parcelIndex?:number;units:string;}
export interface PartitionFixture {
 kind:'home'|'field';id:string;ownerId:string;block:number;at:Vec;width:number;height:number;access:Vec;
 yard?:{x:number;y:number;width:number;height:number};residents?:string[];beds?:number;crop?:{definition:string;planted:number}|null;
}
export interface ParcelPartition {
 id:string;parent:RegisteredParcel;titleId?:string;holders:{personId:string;units:string}[];denominator:string;proposer:string;
 marks?:{northwest?:Vec;southeast?:Vec};
 axis:'x'|'y';reverse:boolean;openedAt:number;until:number;measuredAt:number|null;endedAt:number|null;
 status:'measuring'|'offered'|'registered'|'refused'|'expired'|'invalid';reason:string|null;
 blocks:PartitionBlock[];fixtures?:PartitionFixture[];readers:Record<string,number>;signatures:Record<string,number>;eventIds:string[];
}
export const parcelDoor=(p:PrivateLandParcel):Vec=>p.access??{x:p.x+Math.floor(p.width/2),y:p.y+p.height};
export const pendingPartition=(w:World,index:number)=>w.landRights?.partitions?.find(p=>p.parent.parcelIndex===index&&['measuring','offered'].includes(p.status)&&p.until>w.minute);
export function currentParcels(w:World):RegisteredParcel[]{
 const seed=(w.definitions['land/start@1']?.data.parcels??[]) as PrivateLandParcel[];
 const sources:RegisteredParcel[]=seed.map((p,parcelIndex)=>({...p,parcelIndex}));
 const retired=new Set<number>();
 for(const p of w.landRights?.partitions??[])if(p.status==='registered'){
  retired.add(p.parent.parcelIndex);
  for(const b of p.blocks)sources.push({x:b.x,y:b.y,width:b.width,height:b.height,ownerId:b.ownerId,access:b.access,parcelIndex:b.parcelIndex!,fromPartition:p.id});
 }
 return sources.filter(p=>!retired.has(p.parcelIndex)).map(p=>({...p,ownerId:w.production?.parcelOwners[p.parcelIndex]??p.ownerId}));
}
export const currentParcel=(w:World,index:number)=>currentParcels(w).find(p=>p.parcelIndex===index);
