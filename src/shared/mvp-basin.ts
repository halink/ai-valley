import {validateBasinQuarry,type BasinQuarry} from './basin-quarry.js';
import {validateBasinDeeds,type BasinDeeds} from './basin-deeds.js';
import {validateBasinHome,type BasinHome} from './basin-home.js';
import {validateBasinFarm,type BasinFarm} from './basin-farm.js';
import type {Vec,World} from './types.js';

export const MVP_BASIN_V1_CATALOG = "c679db72aeb2d0ad91df6910753eddbfd807593042fc209545d0f843b81fe5a2";

export const BASIN_STOCK=9;
export const BASIN_SOURCE='tree-370-260';
export const BASIN_LEG=21;
export const BasinRouteId='mvp-basin:south-wood@1';
export interface BasinTrip {operation:'survey'|'gather';at:Vec;elapsed:number;startedAt:number;worked:boolean;gained:number}
export type BasinWoodAction={type:'basinWood';operation:'survey'|'gather'};
export function basinPosition(trip:BasinTrip):Vec {
 const work=trip.operation==='survey'?2:12;
 const index=Math.max(0,Math.floor(Math.min(BASIN_LEG,trip.elapsed,2*BASIN_LEG+work-trip.elapsed)));
 return {x:365+Math.max(0,index-17),y:243+Math.min(index,17)};
}

export interface MvpBasin {
 version:1; seed:5401; catalog:string; sourceRevision:number; openedAt:number;
 origin:{x:344;y:208}; portal:{x:21;y:35};
 quarry?:BasinQuarry;
 deeds?:BasinDeeds;
 house?:BasinHome;
 farm?:BasinFarm;
 wood?:{amount:number;seen:Record<string,{at:number;amount:number}>;trips:Record<string,BasinTrip>};
}

export function validateMvpBasin(w:World):void {
 const basin=w.mvpBasin;
 if(basin===undefined)return;
 if(w.mode!=='validation'||!w.id.startsWith('godot-mvp-')||w.simulationOnly||w.map?.width!==48||w.map.height!==36||
   !basin||basin.version!==1||basin.seed!==5401||basin.catalog!==MVP_BASIN_V1_CATALOG||basin.origin?.x!==344||basin.origin?.y!==208||
   basin.portal?.x!==21||basin.portal.y!==35||w.map.tiles[35*48+21]!=='path'||
   !Number.isSafeInteger(basin.sourceRevision)||basin.sourceRevision<0||basin.sourceRevision>=w.revision||
   !Number.isFinite(basin.openedAt)||basin.openedAt<0||basin.openedAt>w.minute)throw Error('mvp_basin_incompatible');
 validateBasinQuarry(w);validateBasinDeeds(w);validateBasinFarm(w);validateBasinHome(w);
 if(!basin.wood){if(w.residents.some(r=>r.regionalLocation?.routeId===BasinRouteId))throw Error('mvp_basin_missing_journey');return;}
 const book=basin.wood;
 const amount=(n:number)=>Number.isSafeInteger(n)&&n>=0&&n<=BASIN_STOCK;
 if(!amount(book.amount)||!book.seen||!book.trips||!Array.isArray(w.residents))throw Error('mvp_basin_invalid_wood');
 const people=new Map(w.residents.map(r=>[r.id,r]));
 for(const [id,s] of Object.entries(book.seen))if(!people.has(id)||!s||!Number.isFinite(s.at)||s.at>w.minute||s.at<basin.openedAt||!amount(s.amount))throw Error('mvp_basin_invalid_sighting');
 for(const [id,t] of Object.entries(book.trips)){
  const r=people.get(id),total=2*BASIN_LEG+(t?.operation==='survey'?2:12);
  if(!r||!t||!['survey','gather'].includes(t.operation)||!Number.isFinite(t.elapsed)||t.elapsed<0||t.elapsed>total||
   !Number.isFinite(t.startedAt)||t.startedAt<basin.openedAt||t.startedAt>w.minute||!Number.isSafeInteger(t.gained)||t.gained<0||t.gained>2||
   typeof t.worked!=='boolean'||!t.at||t.at.x!==basinPosition(t).x||t.at.y!==basinPosition(t).y||
   (r?.status==='alive'&&t.worked!==(t.elapsed>=total-BASIN_LEG))||t.gained&&(!t.worked||t.operation!=='gather')||
   r.residency!=='outside'||r.regionalLocation?.routeId!==BasinRouteId||r.regionalLocation.progress!==t.elapsed||r.regionalLocation.duration!==total||
   r.at.x!==21||r.at.y!==35||r.inside!==null||r.status==='alive'&&(r.activity?.action.type!=='basinWood'||r.activity.action.operation!==t.operation))
   throw Error('mvp_basin_invalid_journey');
 }
 for(const r of w.residents)if(r.regionalLocation?.routeId===BasinRouteId&&!book.trips[r.id])throw Error('mvp_basin_missing_journey');
}
