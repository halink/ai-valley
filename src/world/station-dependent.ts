import type {Resident,World} from '../shared/types.js';
import type {StationMember,StationTenancy} from '../shared/station-house.js';
import {knownAgeYears} from './time.js';
import {same} from './navigation.js';
import {newbornInArms} from '../shared/pregnancy-preparation.js';
import {familyPassenger,travellingFamily} from '../shared/family-relocation.js';
import {aboardFerry} from './ferry.js';
import {passenger} from './medical-transport.js';
import {movementRate} from './health.js';
import {roomLayout} from '../shared/rooms.js';
import {coLocated} from './proximity.js';
import {hasDependentRations} from './dependent-visit.js';

const get=(w:World,id:string)=>w.residents.find(p=>p.id===id);
export const livingStationChild=(w:World,a:StationTenancy)=>a.members.find(m=>m.dependent&&get(w,m.id)?.status==='alive');
export const underSix=(w:World,p:Resident)=>{const age=knownAgeYears(p.bornAt,w.minute);return age!==null&&age<6&&!p.canExpress&&!p.canDecide;};
export function needsStationCare(w:World,m:StationMember){
 const child=get(w,m.id);
 return !!m.dependent&&m.signed===null&&!!child&&underSix(w,child);
}
export function stationGuardian(w:World,a:StationTenancy,m:StationMember,g:Resident|undefined):g is Resident{
 const child=get(w,m.id),holder=m.dependent;
 return !!g&&!!holder&&!!child&&child.status==='alive'&&child.health>0&&!child.refusesCare&&needsStationCare(w,m)&&child.guardianIds.includes(g.id)&&m.guardians.includes(g.id)&&a.members.some(s=>s.id===g.id&&s.signed!==null)&&
  g.status==='alive'&&g.canDecide&&g.canExpress&&(knownAgeYears(g.bornAt,w.minute)??0)>=18&&g.health>30&&g.energy>=10&&movementRate(w,g)>0;
}
export function stationSignatures(w:World,a:StationTenancy){return a.members.every(m=>needsStationCare(w,m)?m.guardians.every(id=>a.members.some(g=>g.id===id&&g.signed!==null)):m.signed!==null);}
export function childAddress(w:World,a:StationTenancy,g:Resident,m:StationMember){
 const child=get(w,m.id);
 if(child&&coLocated(w,g,child,6))return {at:{...child.at},inside:child.inside,roomAt:child.roomAt?{...child.roomAt}:null};
 if(m.dependent?.last&&m.dependent.carrier===g.id)return m.dependent.last;
 const home=w.buildings.find(b=>b.id===a.source);
 if(!home)return;
 const bed=roomLayout(w,home).slots.find(s=>s.key==='bed:'+m.oldBed);
 if(bed)return {at:{...home.door},inside:home.id,roomAt:{...bed.at}};
}
export function canTakeStationChild(w:World,a:StationTenancy,g:Resident,m:StationMember){
 const child=get(w,m.id);if(!child||!stationGuardian(w,a,m,g)||!stationSignatures(w,a)||m.dependent?.held||child.activity||child.plan||child.residency==='outside')return false;
 if([g,child].some(p=>aboardFerry(w,p.id)||passenger(w,p.id)||travellingFamily(w,p.id)||familyPassenger(w,p.id)||newbornInArms(w,p.id)))return false;
 if(w.emergencyCare?.childStays?.some(s=>s.pickedAt!==undefined&&!['returned','stopped','declined'].includes(s.status)&&[s.child,s.provider].some(id=>[g.id,child.id].includes(id))))return false;
 if(w.health?.transports.some(t=>t.phase==='carrying'&&[g.id,child.id].includes(t.carrierId)))return false;
 if(w.familyRelocation?.agreements.some(c=>c.members.some(n=>n.escorting&&[g.id,child.id].some(id=>[n.caregiverId,n.personId].includes(id)))))return false;
 if(w.pregnancyPreparation?.arrangements.some(c=>c.homeTrips?.some(t=>t.result==='carrying'&&t.guardianId===g.id)))return false;
 return !!childAddress(w,a,g,m);
}
export function colocatedStationChild(w:World,m:StationMember,g:Resident){
 const p=get(w,m.id);if(!p)return false;
 if(g.residency!=='outside')return same(g.at,p.at)&&coLocated(w,g,p,0);
 const gl=g.regionalLocation,cl=p.regionalLocation;
 return !!gl&&!!cl&&p.residency==='outside'&&gl.routeId===cl.routeId&&gl.progress===cl.progress;
}
export function readyStationRations(w:World,g:Resident,minutes=0){
 return hasDependentRations(w,g,2,w.minute+minutes);
}
export function syncStationChild(w:World){
 const a=w.stationHouse?.agreements.find(c=>['offered','visiting'].includes(c.status)),m=a&&livingStationChild(w,a),held=m?.dependent;
 if(!a||!m||!held?.held||!held.carrier)return;
 const g=get(w,held.carrier),p=get(w,m.id);
 if(!p||!g||!stationGuardian(w,a,m,g)||g.residency==='outside'||p.residency==='outside'){held.held=false;m.ready=null;return;}
 const action=g.activity?.action;
 const last=held.last,aligned=last&&same(p.at,last.at)&&p.inside===last.inside&&(!p.inside||p.roomAt&&last.roomAt&&same(p.roomAt,last.roomAt));
 if(!aligned||action&&(action.type!=='stationHome'||!['takeChild','meet','putChildDown'].includes(action.operation))||(!action&&!colocatedStationChild(w,m,g))){held.held=false;m.ready=null;return;}
 p.at={...g.at};p.inside=g.inside;p.roomAt=g.roomAt?{...g.roomAt}:null;
 held.last={at:{...g.at},inside:g.inside,roomAt:g.roomAt?{...g.roomAt}:null};
}

export function stationRationLots(w:World,g:Resident){
 let remaining=2;const lots=[];
 const source=[...(w.food?.lots['person:'+g.id]?.meal??[])].sort((a,b)=>a.expiresAt-b.expiresAt||a.producedAt-b.producedAt);
 for(const l of source){if(remaining<=0)break;const quantity=Math.min(remaining,l.quantity);if(quantity<=0)continue;lots.push({quantity,producedAt:l.producedAt,expiresAt:l.expiresAt});remaining-=quantity;}
 return lots;
}
