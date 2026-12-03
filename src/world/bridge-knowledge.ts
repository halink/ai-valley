import type {FormalOpportunity,Resident,Vec,World} from '../shared/types.js';
import type {InfrastructureAsset} from '../shared/infrastructure.js';
import {canObserve} from './knowledge.js';
import {canSeeOutdoorPoint} from './outdoor-observation.js';
import {coLocated} from './proximity.js';
import {distance,findPath} from './navigation.js';
import {emitEvent} from './events.js';

export interface BridgeWitness {
 bridgeId:string;at:number;eventId:string;place:Vec;
}
export interface BridgeKnowledge extends BridgeWitness {
 heard?:{from:string;at:number;eventId:string};
 personallySeen?:BridgeWitness;
}
export interface BridgeReport {type:'bridgeReport';bridgeId:string;targetId:string;}

const bridges=(w:World)=>w.frontierSeasons?w.infrastructure?.assets.filter(a=>a.kind==='bridge'&&a.retiredAt===null)??[]:[];
const known=(r:Resident,id:string)=>r.bridgeKnowledge?.find(k=>k.bridgeId===id);
const person=(w:World,id:string)=>w.residents.find(r=>r.id===id);

export function observeBridges(w:World,r:Resident){
 for(const bridge of bridges(w)){
  const previous=known(r,bridge.id);
  if(previous&&(!previous.heard||previous.personallySeen))continue;
  const ends=[bridge.tiles[0]?.at,bridge.tiles.at(-1)?.at];
  const point=ends.find(p=>p&&distance(r.at,p)<=7&&canSeeOutdoorPoint(w,r,p,7));
  if(!point)continue;
  const event=emitEvent(w,{kind:'construction',actors:[r.id],place:{...r.at},witnesses:[r.id],text:r.name+'在户外亲眼辨认了「'+bridge.name+'」位于（'+point.x+'，'+point.y+'）的桥头，将这条通路记在见闻中。'});
  const record={bridgeId:bridge.id,at:w.minute,eventId:event.id,place:{...point}};
  if(previous)previous.personallySeen=record;
  else (r.bridgeKnowledge??=[]).push(record);
 }
}

/** Physical compatibility is checked independently. Entering an unknown
 * span is gated, but occupants may walk off the span they are on. */
export function bridgeEntries(w:World,r:Resident):((from:Vec,to:Vec)=>boolean)|undefined {
 const index=(p:Vec)=>p.y*w.map.width+p.x;
 const byTile=new Map<number,{bridge:InfrastructureAsset;tiles:Set<number>}>();
 for(const bridge of bridges(w)){
  if(known(r,bridge.id))continue;
  const tiles=new Set(bridge.tiles.map(t=>index(t.at)));
  for(const cell of tiles)byTile.set(cell,{bridge,tiles});
 }
 if(!byTile.size)return undefined;
 return (from,to)=>{
  const entry=byTile.get(index(to));
  return !entry||entry.tiles.has(index(from))||!!known(r,entry.bridge.id);
 };
}

export function findResidentPath(w:World,r:Resident,start:Vec,end:Vec,adjacent=false,limit=Infinity,otherEdge?:(a:Vec,b:Vec)=>boolean){
 const enter=bridgeEntries(w,r);
 return findPath(w,start,end,adjacent,limit,enter&&otherEdge?(a,b)=>enter(a,b)&&otherEdge(a,b):enter??otherEdge);
}

function recipient(w:World,r:Resident,a:BridgeReport){
 const observation=known(r,a.bridgeId),witness=observation?.heard?observation.personallySeen:observation,other=person(w,a.targetId);
 return witness&&other&&other.id!==r.id&&r.canExpress&&other.canExpress&&r.knownPeople.includes(other.id)
  &&canObserve(w,r)&&canObserve(w,other)&&coLocated(w,r,other,2)&&!known(other,a.bridgeId)?{witness,other}:null;
}
export function bridgeReportReason(w:World,r:Resident,a:BridgeReport){
 return bridges(w).some(b=>b.id===a.bridgeId)&&recipient(w,r,a)?null:'须将本人亲眼所见的桥头当面告诉身旁尚未得知的居民';
}
export function completeBridgeReport(w:World,r:Resident,a:BridgeReport){
 const error=bridgeReportReason(w,r,a);if(error)return error;
 const {witness,other}=recipient(w,r,a)!;
 const bridge=bridges(w).find(b=>b.id===a.bridgeId)!;
 const statement='我亲眼看过「'+bridge.name+'」，桥头在（'+witness.place.x+'，'+witness.place.y+'）。';
 const event=emitEvent(w,{kind:'conversation',actors:[r.id,other.id],place:{...r.at},witnesses:[r.id,other.id],speechText:statement,
  text:r.name+'当面告诉'+other.name+'：“'+statement+'”'+other.name+'记下所据的原见闻。'});
 (other.bridgeKnowledge??=[]).push({...structuredClone(witness),heard:{from:r.id,at:w.minute,eventId:event.id}});
 const memory=other.memories.find(m=>m.eventId===event.id);if(memory)memory.source='heard';
 return null;
}
export function bridgeReports(w:World,r:Resident):FormalOpportunity[]{
 return bridges(w).flatMap(b=>!known(r,b.id)||!r.canExpress?[]:w.residents.flatMap(other=>{
  const action:BridgeReport={type:'bridgeReport',bridgeId:b.id,targetId:other.id};
  return bridgeReportReason(w,r,action)?[]:[{id:'bridge.report.'+b.id+'.'+other.id,label:'当面告诉'+other.name+'本人亲见的「'+b.name+'」桥头位置',action}];
 }));
}
