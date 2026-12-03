import type {World} from './types.js';

const invalid=():never=>{throw Error('invalid_child_care_relief');};

export function validateCareReliefs(w:World) {
 const agreements=w.emergencyCare?.agreements??[];
 const byId=new Map(agreements.map(c=>[c.id,c]));
 for(const prior of agreements){
  if(prior.reliefFrom&&!byId.get(prior.reliefFrom)?.reliefNotes?.some(n=>n.nextId===prior.id&&n.to===prior.providerId))invalid();
  const seen=new Set<string>();
  for(const note of prior.reliefNotes??[]){
   if(!w.frontierSeasons||seen.has(note.to)||!note.eventId||!note.to||note.to===prior.providerId||note.to===prior.childId)invalid();
   if(!Number.isFinite(note.at)||note.at<prior.createdAt||note.at>=prior.expiresAt+1440||note.at>w.minute)invalid();
   if(!prior.receipts.some(r=>r.eventId===note.sourceMeal&&r.at<=note.at&&r.providerId===prior.providerId))invalid();
   if(note.declinedId&&note.nextId)invalid();
   if(note.nextId){
    const next=byId.get(note.nextId);
    if(!next||next.reliefFrom!==prior.id||next.providerId!==note.to||next.childId!==prior.childId||next.createdAt<Math.max(prior.expiresAt,note.at))invalid();
   }
   seen.add(note.to);
  }
 }
}

export function assertCareReliefAdvance(before:World,after:World) {
 const next=new Map((after.emergencyCare?.agreements??[]).map(c=>[c.id,c]));
 for(const old of before.emergencyCare?.agreements??[]){
  if(!old.reliefNotes?.length&&!old.reliefFrom)continue;
  const current=next.get(old.id);
  if(!current||old.reliefFrom!==current.reliefFrom)invalid();
  for(const [index,note] of (old.reliefNotes??[]).entries()){
   const n=current!.reliefNotes?.[index];
   if(!n||n.to!==note.to||n.at!==note.at||n.eventId!==note.eventId||n.sourceMeal!==note.sourceMeal
    ||note.declinedId&&n.declinedId!==note.declinedId||note.nextId&&n.nextId!==note.nextId)invalid();
  }
 }
}
