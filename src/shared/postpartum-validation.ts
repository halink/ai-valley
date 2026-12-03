import type {World} from './types.js';

function invalid():never {throw Error('invalid_postpartum_recovery');}
const finite=(n:unknown):n is number=>typeof n==='number'&&Number.isFinite(n);
const equal=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);

export function validateRecoveries(w:World){
 const seen=new Set<string>();
 for(const c of w.pregnancyPreparation?.recoveries??[]){
  const b=c.birth,p=c.place;
  if(!b.id||seen.has(b.id)||c.parentId!==b.parentId||b.childId===b.parentId||!b.childId)invalid();
  seen.add(b.id);
  if(!finite(b.at)||!finite(c.chosenAt)||b.at>c.chosenAt||c.chosenAt>=b.at+7*1440||c.chosenAt>w.minute||c.expiresAt!==c.chosenAt+1440)invalid();
  if(!['active','completed','declined','withdrawn','expired'].includes(c.status)||(c.status==='active')!==(c.endAt===undefined))invalid();
  if(c.endAt!==undefined&&(!finite(c.endAt)||c.endAt<c.chosenAt||c.endAt>w.minute))invalid();
  if(c.status==='declined'?(p!==null||c.rest||c.meal||c.water):!p)invalid();
  if(p&&(!p.buildingId||!Number.isSafeInteger(p.bed)||p.bed<0||!['home','commons','lease'].includes(p.right)||(p.right==='home'?p.contract!==null:!p.contract)))invalid();
  const within=(at:number)=>finite(at)&&at>=c.chosenAt&&at<=Math.min(w.minute,c.expiresAt);
  const s=c.rest,m=c.meal,v=c.water;
  if(s&&(!s.planId||!finite(s.startedAt)||s.startedAt>s.from||!within(s.from)||!within(s.until)||!finite(s.minutes)||s.minutes<=0||Math.abs(s.until-s.from-s.minutes)>1e-7||!finite(s.energyGain)||!finite(s.healthGain)))invalid();
  if(s?.eventId&&(!c.events.some(e=>e.id===s.eventId&&e.at===s.until)||s.minutes<60-1e-7))invalid();
  if(m&&(!within(m.at)||!m.id||m.from!=='person:'+c.parentId||m.item!=='meal'||!finite(m.relief)||m.relief<0||!Array.isArray(m.lots)||m.lots.some(l=>!finite(l.quantity)||l.quantity<=0||!finite(l.producedAt)||!finite(l.expiresAt)||l.producedAt>m.at||l.expiresAt<=m.at)))invalid();
  if(v&&(!within(v.at)||!v.id||!v.actorId||!v.receiptId||!finite(v.amount)||v.amount<1))invalid();
  if((c.status==='completed')!==!!(s?.eventId&&m&&v))invalid();
  if(!Array.isArray(c.events)||!c.events.length||c.events.some(e=>!e.id||!finite(e.at)||e.at<c.chosenAt||e.at>w.minute)||new Set(c.events.map(e=>e.id)).size!==c.events.length)invalid();
 }
}

export function assertRecoveryAdvance(before:World,after:World){
 const next=new Map((after.pregnancyPreparation?.recoveries??[]).map(c=>[c.birth.id,c]));
 for(const old of before.pregnancyPreparation?.recoveries??[]){
  const c=next.get(old.birth.id);
  if(!c||!equal(old.birth,c.birth)||old.parentId!==c.parentId||old.chosenAt!==c.chosenAt||old.expiresAt!==c.expiresAt||!equal(old.place,c.place))invalid();
  if(old.status!=='active'&&!equal(old,c))invalid();
  if(old.meal&&!equal(old.meal,c.meal)||old.water&&!equal(old.water,c.water)||old.rest?.eventId&&!equal(old.rest,c.rest))invalid();
  if(!old.events.every((e,i)=>equal(e,c.events[i])))invalid();
 }
}
