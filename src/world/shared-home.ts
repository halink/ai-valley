import type {Building,Resident,World} from '../shared/types.js';
import type {PremisesLease,SharedHomeTerms} from '../shared/premises.js';
import {leaseBed} from '../shared/premises.js';
import {roomLayout,roomPath} from '../shared/rooms.js';
import {knownAgeYears} from './time.js';

export function householdRenters(w:World,payer:Resident):string[]{
 const home=w.buildings.find(b=>b.id===payer.homeId);
 if(!home?.residents.includes(payer.id))return [];
 return [payer.id,...home.residents.filter(id=>id!==payer.id&&w.residents.some(r=>r.id===id&&r.status==='alive'&&r.homeId===home.id))];
}

/** Occupancy is specified at offer time; the missing signatures stay missing until people act. */
export function sharedHomeTerms(w:World,b:Building,owner:Resident,payer:Resident,ids:string[],assigned?:number[]):SharedHomeTerms|null {
 const household=householdRenters(w,payer);
 if(!Array.isArray(ids)||ids.length<2||ids.length>b.capacity||ids.length!==household.length||new Set(ids).size!==ids.length||
    ids.some((id,i)=>id!==household[i]||id===owner.id||!owner.knownPeople.includes(id)))return null;
 const layout=roomLayout(w,b);
 const members=[];
 for(const [i,id] of ids.entries()){
  const bed=assigned?.[i]??i;
  const resident=w.residents.find(r=>r.id===id),slot=layout.slots.find(s=>s.key==='bed:'+bed);
  if(!resident||resident.status!=='alive'||resident.residency==='outside'||!slot||roomPath(layout,layout.entry,slot.at)===null)return null;
  const age=knownAgeYears(resident.bornAt,w.minute);
  if(age===null||age>=6&&(!resident.canDecide||!resident.canExpress))return null;
  const guardians=age<18?resident.guardianIds.filter(parent=>w.residents.some(p=>p.id===parent&&p.status==='alive')).sort():[];
  if(age<18&&(!guardians.length||guardians.some(parent=>!ids.includes(parent)||(knownAgeYears(w.residents.find(p=>p.id===parent)?.bornAt,w.minute)??0)<18)))return null;
  members.push({personId:id,bed,guardianIds:guardians,requiresAssent:age>=6,agreedAt:null});
 }
 return {originalHomeId:payer.homeId!,members};
}
export function sharedHomeReview(w:World,b:Building,l:PremisesLease):string|null {
 const terms=l.sharedHome!,owner=w.residents.find(r=>r.id===l.ownerId),payer=w.residents.find(r=>r.id===l.tenantId);
 const now=owner&&payer&&sharedHomeTerms(w,b,owner,payer,terms.members.map(m=>m.personId),l.sharedSite?.guestBeds);
 if(!now||now.originalHomeId!==terms.originalHomeId||now.members.some((m,i)=>m.bed!==terms.members[i].bed||m.requiresAssent!==terms.members[i].requiresAssent||m.guardianIds.join('|')!==terms.members[i].guardianIds.join('|')))return '原家庭名单、法定监护人或可达床位已经变化，须重新议约';
 if(w.economy?.leases?.some(other=>other.id!==l.id&&other.status==='active'&&terms.members.some(m=>leaseBed(other,m.personId)!==null)))return '名单中有人已有未结清的住宅床位租约';
 return null;
}
