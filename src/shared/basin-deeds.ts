import {validateBasinSuccession,type BasinSuccession,type BasinSuccessionAction} from './basin-succession.js';
import type {World} from './types.js';
export type BasinParcel='field'|'cabin';
export type BasinDeedAction=BasinSuccessionAction|{type:'basinDeed';parcel:BasinParcel}&(
 {operation:'offer';recipient:string}|{operation:'accept'|'decline'|'withdraw';offerId:string}|{operation:'inherit';deceased:string});
export type DeedStatus='open'|'accepted'|'refused'|'withdrawn'|'expired';
export interface BasinOffer {id:string;parcel:BasinParcel;from:string;to:string;posted:number;ends:number;closed:number|null;status:DeedStatus;known:Record<string,DeedStatus>}
export interface BasinConveyance {parcel:BasinParcel;from:string;to:string;at:number;mode:'gift'|'inherit';evidence:string}
export interface BasinDeeds {version:1;successions?:BasinSuccession[];offers:BasinOffer[];changes:BasinConveyance[]}
export function wasBasinOwner(w:World,parcel:BasinParcel,id:string,at:number):boolean{
 const site=parcel==='field'?w.mvpBasin?.farm:w.mvpBasin?.house;
 if(!site?.ownerId||site.grantedAt===null||at<site.grantedAt)return false;
 const changes=w.mvpBasin?.deeds?.changes.filter(c=>c.parcel===parcel)??[];
 let owner=changes[0]?.from??site.ownerId;
 for(const c of changes){if(c.at>at)break;if(c.at===at&&owner===id)return true;owner=c.to;}
 return owner===id;
}
export function validateBasinDeeds(w:World):void{
 const state=w.mvpBasin?.deeds;if(state===undefined)return;
 const invalid=():never=>{throw Error('mvp_basin_invalid_deeds');};
 const people=w.residents.map(r=>r.id);
 const time=(t:number)=>Number.isFinite(t)&&t>=w.mvpBasin!.openedAt&&t<=w.minute;
 const status=(v:unknown)=>['open','accepted','refused','withdrawn','expired'].includes(v as string);
 if(!state||state.version!==1||!Array.isArray(state.offers)||!Array.isArray(state.changes))invalid();
 const ids=new Set<string>();
 for(const o of state.offers){
  if(!o||o.id!==w.id+':basin-deed:'+(ids.size+1)||ids.has(o.id)||!['field','cabin'].includes(o.parcel)||!people.includes(o.from)||!people.includes(o.to)||o.from===o.to||
   !time(o.posted)||o.ends!==o.posted+1440||(o.status==='open'?o.closed!==null:o.closed===null||!time(o.closed)||o.closed<o.posted)||!status(o.status)||
   !o.known||!status(o.known[o.from])||Object.entries(o.known).some(([id,v])=>![o.from,o.to].includes(id)||!status(v)))invalid();
  ids.add(o.id);
 }
 const owners=new Map<BasinParcel,string>(),events=new Set<string>();let last=-1;
 for(const c of state.changes){
  if(!c||!['field','cabin'].includes(c.parcel)||!people.includes(c.from)||!people.includes(c.to)||c.from===c.to||!time(c.at)||c.at<last||
   owners.has(c.parcel)&&owners.get(c.parcel)!==c.from||!['gift','inherit'].includes(c.mode)||typeof c.evidence!=='string'||!c.evidence)invalid();
  const key=c.parcel+'-'+c.from+'-'+c.evidence;if(events.has(key))invalid();events.add(key);
  if(c.mode==='gift'&&!state.offers.some(o=>o.id===c.evidence&&o.parcel===c.parcel&&o.from===c.from&&o.to===c.to&&o.status==='accepted'&&o.closed===c.at))invalid();
  if(c.mode==='inherit'&&(!w.estates.some(e=>e.personId===c.from)||w.residents.find(r=>r.id===c.from)?.status!=='dead'))invalid();
  last=c.at;owners.set(c.parcel,c.to);
 }
 for(const [parcel,id] of owners)if((parcel==='field'?w.mvpBasin?.farm:w.mvpBasin?.house)?.ownerId!==id)invalid();
 validateBasinSuccession(w,state);
 if(state.offers.some(o=>o.status==='accepted'&&!state.changes.some(c=>c.evidence===o.id&&c.mode==='gift')))invalid();
}
