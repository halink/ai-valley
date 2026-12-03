import type {TrackAction,TrackShape,WildPrint} from '../shared/wild-tracks.js';
import type {WildBeast} from '../shared/frontier-hazards.js';
import {beastNames,disasterContains} from '../shared/frontier-hazards.js';
import type {FormalOpportunity,Resident,Vec,World} from '../shared/types.js';
import {canObserve} from './knowledge.js';
import {aboardFerry} from './ferry.js';
import {coLocated} from './proximity.js';
import {emitEvent,emitLedgerEvent} from './events.js';
import {distance,same,walkable} from './navigation.js';
import {DAY} from './time.js';

const state=(w:World)=>w.frontierHazards?.tracks;
const valid=(w:World)=>!!w.frontierSeasons&&w.frontierSeasons.worldId===w.id;
const ground=(w:World,p:Vec)=>w.map.tiles[p.y*w.map.width+p.x];
const shape=(b:WildBeast):TrackShape=>b.species==='boar'||b.species==='deer'?'蹄印':b.species==='duck'?'蹼印':'爪印';
const flooded=(w:World,at:Vec)=>!!w.frontierHazards?.disasters.some(d=>d.kind==='flashFlood'&&d.phase==='active'&&disasterContains(d,at));
const coords=(at:Vec)=>'（'+at.x+','+at.y+'）';
export function expireWildTracks(w:World){
 const s=state(w);if(!s)return;
 const floods=w.frontierHazards!.disasters.filter(d=>d.kind==='flashFlood'&&d.phase==='active');
 if(floods.length||s.prints.some(p=>p.expiresAt<=w.minute))s.prints=s.prints.filter(p=>p.expiresAt>w.minute&&!floods.some(d=>disasterContains(d,p.at)));
 if(s.readings.some(v=>v.observedAt+DAY<=w.minute))s.readings=s.readings.filter(v=>v.observedAt+DAY>w.minute);
}
/** Samples one genuine adjacent step per animal per three hours, on a surface that can hold a print. */
export function noteWildStep(w:World,b:WildBeast,from:Vec){
 if(!valid(w)||b.status!=='alive'||distance(from,b.at)!==1||w.minute-(b.lastTrackAt??-Infinity)<180)return;
 if(!['grass','soil','sand','path'].includes(ground(w,b.at))||flooded(w,b.at))return;
 const s=w.frontierHazards!.tracks??={prints:[],readings:[]},at={...b.at},mark=shape(b),expiresAt=w.minute+360;
 const e=emitLedgerEvent(w,{kind:'hazard',actors:[],animalIds:[b.id],place:at,trackFact:{phase:'laid',from:{...from},at,shape:mark,expiresAt},
  text:(b.givenName??beastNames[b.species])+'从'+coords(from)+'走到'+coords(at)+'，地面留下'+mark+'。'});
 s.prints.push({id:e.id,animalId:b.id,at,laidAt:w.minute,expiresAt,shape:mark});b.lastTrackAt=w.minute;
}
function canSeePrint(w:World,r:Resident,p:WildPrint,range:number){
 return valid(w)&&canObserve(w,r)&&!r.inside&&!aboardFerry(w,r.id)&&p.expiresAt>w.minute&&distance(r.at,p.at)<=range&&!flooded(w,p.at)&&walkable(w,p.at);
}
function faceToFace(w:World,r:Resident,id:string){
 const p=w.residents.find(x=>x.id===id);
 return p&&p.id!==r.id&&canObserve(w,r)&&r.canExpress&&canObserve(w,p)&&coLocated(w,r,p,2)&&!aboardFerry(w,r.id)&&!aboardFerry(w,p.id)?p:undefined;
}
function ownReadings(w:World,r:Resident){
 return (state(w)?.readings??[]).filter(v=>v.personId===r.id&&v.observedAt+DAY>w.minute);
}
export function trackTarget(w:World,r:Resident,a:TrackAction):{target:Vec;duration:number;error?:string}{
 const s=state(w),fail=(error:string)=>({target:{...r.at},duration:0,error});
 if(!valid(w)||!s||!canObserve(w,r))return fail('本人当前无法观察或转述兽迹');
 if(a.operation==='inspectTrack'){
  const p=s.prints.find(p=>p.id===a.printId);
  if(!p||!canSeePrint(w,r,p,2)||ownReadings(w,r).some(v=>!v.sourceReading&&v.printId===p.id))return fail('眼前没有这条仍可辨认且未亲查的兽迹');
  return {target:{...p.at},duration:3};
 }
 const v=ownReadings(w,r).find(v=>v.id===a.readingId&&!v.sourceReading),p=faceToFace(w,r,a.listenerId);
 if(!v||!p||ownReadings(w,p).some(t=>t.printId===v.printId))return fail('需要本人亲查的近期兽迹和仍在面前、尚未听过该处兽迹的听者');
 return {target:{...r.at},duration:1};
}
export function completeTrack(w:World,r:Resident,a:TrackAction){
 const error=trackTarget(w,r,a).error;if(error)return error;
 const s=state(w)!;
 if(a.operation==='inspectTrack'){
  const p=s.prints.find(p=>p.id===a.printId)!;
  if(!same(r.at,p.at))return '须亲自走到兽迹所在格查看';
  const e=emitEvent(w,{kind:'hazard',actors:[r.id],witnesses:[r.id],place:{...p.at},animalIds:[p.animalId],trackFact:{phase:'read',printId:p.id,observerId:r.id,observedAt:w.minute,at:{...p.at}},
   text:r.name+'在'+coords(p.at)+'亲自查见地面的'+p.shape+'。单凭印痕无法辨明个体或判断它现在是否仍在附近。'});
  s.readings.push({id:e.id,printId:p.id,animalId:p.animalId,observerId:r.id,personId:r.id,observedAt:w.minute,receivedAt:w.minute,at:{...p.at},shape:p.shape});return null;
 }
 const v=s.readings.find(v=>v.id===a.readingId)!,p=faceToFace(w,r,a.listenerId)!;
 const e=emitEvent(w,{kind:'conversation',actors:[r.id,p.id],witnesses:[r.id,p.id],place:{...r.at},animalIds:[v.animalId],trackFact:{phase:'heard',printId:v.printId,sourceReading:v.id,observerId:r.id,observedAt:v.observedAt,at:{...v.at}},
  text:r.name+'当面告诉'+p.name+'：「我在第'+v.observedAt+'分钟亲自在'+coords(v.at)+'查见'+v.shape+'。路过可以留意，那里的现况还要再看。」'});
 s.readings.push({...v,id:e.id,personId:p.id,receivedAt:w.minute,sourceReading:v.id});p.revision++;p.decisionDue=w.minute;return null;
}
export function trackNotes(w:World,r:Resident){
 const v=ownReadings(w,r).at(-1);if(!v)return '';
 const speaker=w.residents.find(p=>p.id===v.observerId)?.name??'亲查者';
 return (v.sourceReading?speaker+'当面转告你，':'你亲自查过，')+'第'+v.observedAt+'分钟在'+coords(v.at)+'见到'+v.shape+'。动物现在的位置和危险程度尚待核实。';
}
export function trackChoices(w:World,r:Resident):FormalOpportunity[]{
 const s=state(w);if(!valid(w)||!s||!canObserve(w,r))return [];
 const list:FormalOpportunity[]=[];
 const add=(id:string,label:string,action:TrackAction)=>{if(!trackTarget(w,r,action).error)list.push({id:'track.'+id,label,action});};
 const seen=ownReadings(w,r);
 const marks=s.prints.filter(p=>canSeePrint(w,r,p,2)&&!seen.some(v=>v.printId===p.id&&!v.sourceReading)).sort((a,b)=>distance(r.at,a.at)-distance(r.at,b.at)||b.laidAt-a.laidAt);
 for(const p of marks.slice(0,2))add('inspect.'+p.id,'去眼前'+coords(p.at)+'花3分钟查看一处地面印痕。',{type:'frontierHazard',operation:'inspectTrack',printId:p.id});
 const own=seen.filter(v=>!v.sourceReading).reverse();
 const start=Math.floor(w.minute/15)%Math.max(1,own.length);
 const v=own[start];
 const peers=v?w.residents.filter(p=>faceToFace(w,r,p.id)&&!ownReadings(w,p).some(k=>k.printId===v.printId)):[];
 const offset=Math.floor(w.minute/15)%Math.max(1,peers.length);
 if(v)for(const p of peers.slice(offset).concat(peers.slice(0,offset)).slice(0,2))
  add('share.'+v.id+'.'+p.id,'当面对'+p.name+'转告本人曾在'+coords(v.at)+'查见'+v.shape+'，请对方留意。',{type:'frontierHazard',operation:'tellTrack',readingId:v.id,listenerId:p.id});
 const hearsay=[...seen].reverse().find(v=>v.sourceReading&&!own.some(first=>first.printId===v.printId));
 if(hearsay&&!r.inside&&distance(r.at,hearsay.at)>2)list.push({id:'track.visit.'+hearsay.id,label:'按转告的位置亲自前往'+coords(hearsay.at)+'，到场再检查是否还有痕迹。',action:{type:'move',to:{...hearsay.at}}});
 return list;
}
