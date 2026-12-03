import type {World} from './types.js';

const invalid=():never=>{throw Error('invalid_station_dependent_agreement');};
const equal=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
export function validateStationDependents(w:World){
 for(const a of w.stationHouse?.agreements??[]){
  const infants=a.members.filter(m=>m.dependent);if(!infants.length)continue;
  const m=infants[0],d=m.dependent!;
  if(infants.length!==1||!m.guardians.length||m.guardians.includes(m.id)||m.guardians.some(id=>!a.members.some(g=>g.id===id)))invalid();
  if(m.signed===null?d.assentEvent!==undefined:!Number.isFinite(m.signed)||m.signed<a.opened||m.signed>w.minute||!d.assentEvent||!a.facts.some(f=>f.id===d.assentEvent&&f.at===m.signed)||d.held||d.feeding)invalid();
  if(d.carrier!==null&&(!m.guardians.includes(d.carrier)||!a.members.some(g=>g.id===d.carrier&&g.signed!==null)))invalid();
  if(d.held&&!d.carrier||d.feeding&&(d.feeding.guardian!==d.carrier||!Number.isFinite(d.feeding.began)||d.feeding.began>w.minute||!Number.isFinite(d.feeding.progress)||d.feeding.progress<0))invalid();
  const ids=new Set<string>();
  for(const v of d.rations??[]){
   if(!v.id||ids.has(v.id)||!a.facts.some(e=>e.id===v.id&&e.at===v.at)||!m.guardians.includes(v.guardian)||!v.route||!Number.isFinite(v.at)||v.at>w.minute||!Number.isFinite(v.progress)||v.progress<0||v.water!==2)invalid();
   if(!Array.isArray(v.lots)||Math.abs(v.lots.reduce((n,l)=>n+l.quantity,0)-2)>1e-7||v.lots.some(l=>!Number.isFinite(l.quantity)||l.quantity<=0||!Number.isFinite(l.producedAt)||!Number.isFinite(l.expiresAt)||l.producedAt>v.at||l.expiresAt<=v.at))invalid();
   ids.add(v.id);
  }
 }
}
export function assertStationDependentAdvance(before:World,after:World){
 for(const a of before.stationHouse?.agreements??[]){
  const m=a.members.find(m=>m.dependent),d=m?.dependent;if(!m||!d)continue;
  const next=after.stationHouse?.agreements.find(n=>n.id===a.id),n=next?.members.find(v=>v.id===m.id);
  if(!next||!n?.dependent||a.opened!==next.opened||a.source!==next.source||m.bed!==n.bed||m.oldBed!==n.oldBed||m.signed!==null&&m.signed!==n.signed||!equal(m.guardians,n.guardians)||a.registered!==undefined&&a.registered!==next.registered)invalid();
  if(d.assentEvent!==undefined&&d.assentEvent!==n!.dependent!.assentEvent||!(d.rations??[]).every((v,i)=>equal(v,n!.dependent!.rations?.[i]))||!a.facts.every((v,i)=>equal(v,next!.facts[i])))invalid();
 }
}
