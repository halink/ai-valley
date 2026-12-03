import {wasBasinOwner} from './basin-deeds.js';
import type {Plot,Vec,World} from './types.js';

export const BASIN_FIELD='mvp-basin:south-field@1';
export const BASIN_FIELD_AT:Readonly<Vec>={x:366,y:244};
export const fieldWorkMinutes={inspect:3,claim:8,sow:15,irrigate:8,reap:15} as const;
export type FieldOperation=keyof typeof fieldWorkMinutes;
export type BasinFarmAction={type:'basinFarm';operation:FieldOperation;generation?:number};
export type FieldCrop=NonNullable<Plot['crop']>;
export interface FarmSighting {
 at:number;ownerId:string|null;generation:number;crop:FieldCrop|null;
}
export interface FarmTrip {
 operation:FieldOperation;generation?:number;at:Vec;elapsed:number;startedAt:number;worked:boolean;gained:number;
}
export interface BasinFarm {
 version:1;ownerId:string|null;grantedAt:number|null;generation:number;crop:FieldCrop|null;
 seen:Record<string,FarmSighting>;trips:Record<string,FarmTrip>;harvested:number;
}
export function farmLegPosition(elapsed:number,work:number):Vec {
 const step=Math.floor(Math.max(0,Math.min(2,Math.floor(elapsed),4+work-Math.floor(elapsed))));
 return {x:365+(step===2?1:0),y:243+(step>=1?1:0)};
}
export function validateBasinFarm(w:World):void {
 const book=w.mvpBasin?.farm;if(book===undefined){if(w.residents.some(r=>r.regionalLocation?.routeId===BASIN_FIELD))throw Error('mvp_basin_missing_farm');return;}
 const invalid=()=>{throw Error('mvp_basin_invalid_farm');};
 const time=(n:number)=>Number.isFinite(n)&&n>=w.mvpBasin!.openedAt&&n<=w.minute;
 const count=(n:number)=>Number.isSafeInteger(n)&&n>=0;
 const people=new Map(w.residents.map(r=>[r.id,r]));
 const validCrop=(crop:FieldCrop|null,generation:number,now:number)=>crop===null||!!crop&&generation>0&&time(crop.planted)&&crop.planted<=now&&
  w.definitions[crop.definition]?.id==='crop/turnip'&&count(crop.growth)&&crop.growth<=Number(w.definitions[crop.definition].data.growthDays)&&
  Number.isSafeInteger(crop.wateredDay)&&crop.wateredDay>=-1&&crop.wateredDay<=Math.floor(now/1440)&&
  count(crop.lastGrowthDay)&&crop.lastGrowthDay<=Math.floor(now/1440);
 if(!book||book.version!==1||!count(book.generation)||!count(book.harvested)||!book.seen||!book.trips||
   (book.ownerId===null?book.grantedAt!==null||book.generation!==0||book.crop!==null||book.harvested!==0:
   !people.has(book.ownerId)||book.grantedAt===null||!time(book.grantedAt))||!validCrop(book.crop,book.generation,w.minute))invalid();
 for(const [id,s] of Object.entries(book.seen))if(!people.has(id)||!s||!time(s.at)||s.ownerId!==null&&!wasBasinOwner(w,'field',s.ownerId,s.at)||!count(s.generation)||s.generation>book.generation||!validCrop(s.crop,s.generation,s.at))invalid();
 if(book.ownerId&&book.seen[book.ownerId]?.ownerId!==book.ownerId)invalid();
 for(const [id,t] of Object.entries(book.trips)){
  if(!t||!Object.hasOwn(fieldWorkMinutes,t.operation))invalid();
  const r=people.get(id),work=fieldWorkMinutes[t.operation],at=farmLegPosition(t.elapsed,work);
  if(!r||!time(t.startedAt)||!Number.isFinite(t.elapsed)||t.elapsed<0||t.elapsed>4+work||t.at?.x!==at.x||t.at?.y!==at.y||
   (['sow','irrigate','reap'].includes(t.operation)?!count(t.generation!):t.generation!==undefined)||
   typeof t.worked!=='boolean'||r.status==='alive'&&t.worked!==(t.elapsed>=2+work)||!count(t.gained)||t.gained>book.harvested||
   t.gained>0&&(!t.worked||t.operation!=='reap')||r.residency!=='outside'||r.regionalLocation?.routeId!==BASIN_FIELD||
   r.regionalLocation.progress!==t.elapsed||r.regionalLocation.duration!==4+work||r.at.x!==21||r.at.y!==35||r.inside!==null||
   r.status==='alive'&&!(r.activity?.action.type==='basinDeed'&&r.activity.action.parcel==='field'&&t.operation==='inspect')&&(r.activity?.action.type!=='basinFarm'||r.activity.action.operation!==t.operation||r.activity.action.generation!==t.generation))invalid();
 }
 for(const r of w.residents)if(r.regionalLocation?.routeId===BASIN_FIELD&&!book.trips[r.id])invalid();
}
