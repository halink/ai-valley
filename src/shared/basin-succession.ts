import {knownAgeYears} from '../world/time.js';
import type {World} from './types.js';
import type {BasinDeeds,BasinParcel} from './basin-deeds.js';

export type BasinSuccessionAction={type:'basinDeed';parcel:BasinParcel}&(
 {operation:'nominate';deceased:string;recipient:string}|
 {operation:'assentSuccession'|'refuseSuccession'|'registerSuccession';agreementId:string});
export interface BasinSuccession {
 id:string;parcel:BasinParcel;deceased:string;recipient:string;proposer:string;heirs:string[];
 opened:number;ends:number;closed:number|null;status:'open'|'refused'|'registered'|'expired';refusedBy?:string;
 readers:Record<string,{at:number;complete:boolean}>;signatures:Record<string,{at:number;deathEvent:string}>;
}
export function validateBasinSuccession(w:World,book:BasinDeeds){
 const rows=book.successions;
 const invalid=():never=>{throw Error('mvp_basin_invalid_succession');};
 if(rows===undefined){if(book.changes.some(c=>c.evidence.startsWith(w.id+':basin-succession:')))invalid();return;}
 if(!Array.isArray(rows))invalid();
 const person=(id:string)=>w.residents.find(p=>p.id===id);
 const time=(n:number)=>Number.isFinite(n)&&n>=w.mvpBasin!.openedAt&&n<=w.minute;
 const active=new Set<string>();
 for(const [i,a]of rows.entries()){
  if(!a||a.id!==w.id+':basin-succession:'+(i+1)||!['cabin','field'].includes(a.parcel)||person(a.deceased)?.status!=='dead'||!w.estates.some(e=>e.personId===a.deceased)||
    !Array.isArray(a.heirs)||a.heirs.length<2||new Set(a.heirs).size!==a.heirs.length||a.heirs.some(id=>!person(id)||id===a.deceased)||!a.heirs.includes(a.proposer)||!a.heirs.includes(a.recipient)||
    !time(a.opened)||a.ends!==a.opened+1440||!['open','expired','refused','registered'].includes(a.status)||
    (a.status==='open'?a.closed!==null:a.closed===null||!time(a.closed)||a.closed<a.opened)||!a.readers||!a.signatures)invalid();
  for(const [id,read]of Object.entries(a.readers))if(!a.heirs.includes(id)||!read||!time(read.at)||read.at<a.opened||a.closed!==null&&read.at>a.closed||typeof read.complete!=='boolean')invalid();
  for(const [id,sign]of Object.entries(a.signatures)){
   if(!a.heirs.includes(id)||!a.readers[id]||!sign||!time(sign.at)||sign.at<a.opened||sign.at>=a.ends||a.closed!==null&&sign.at>a.closed||(knownAgeYears(person(id)?.bornAt,sign.at)??0)<18||typeof sign.deathEvent!=='string'||!sign.deathEvent)invalid();
   const event=w.events.find(e=>e.id===sign.deathEvent);if(event&&(event.kind!=='death'||event.actors[0]!==a.deceased||!event.witnesses.includes(id)))invalid();
  }
  if(a.status==='open'){if(active.has(a.parcel))invalid();active.add(a.parcel);}
  if(a.status==='refused'?!a.refusedBy||!a.heirs.includes(a.refusedBy)||!a.readers[a.refusedBy]:a.refusedBy!==undefined)invalid();
  const transfer=book.changes.filter(c=>c.evidence===a.id);
  if(a.status==='registered'?(transfer.length!==1||transfer[0].mode!=='inherit'||transfer[0].parcel!==a.parcel||transfer[0].from!==a.deceased||transfer[0].to!==a.recipient||transfer[0].at!==a.closed||a.heirs.some(id=>!a.signatures[id])):transfer.length>0)invalid();
 }
 for(const c of book.changes)if(c.evidence.startsWith(w.id+':basin-succession:')&&!rows.some(a=>a.id===c.evidence&&a.status==='registered'))invalid();
}
