import type {BirthConditions} from '../shared/postpartum.js';
import {goods,itemKeys} from '../shared/items.js';
import {foodValue} from './food.js';
import {frontierThirst} from './frontier-seasons.js';
import {DAY} from './time.js';
import type {Appointment,HealthAction} from '../shared/health.js';
import {roomLayout} from '../shared/rooms.js';
import type {Action,Resident,World,WorldEvent} from '../shared/types.js';
import {emitLedgerEvent} from './events.js';
import {same} from './navigation.js';

export function isClinicStop(w:World,a:Action):a is HealthAction&{appointmentId:string;operation:'cancel'|'decline'}{
 return a.type==='health'&&typeof a.appointmentId==='string'&&['cancel','decline'].includes(a.operation)&&
  !!w.health?.appointments.some(c=>c.id===a.appointmentId&&c.birthCare);
}
/** Captured only during the birth tick. Old events never acquire today's bodily state or inventory. */
export function conditionsAtBirth(w:World,r:Resident):BirthConditions {
 const building=w.buildings.find(b=>b.id===r.inside);
 const bed=building&&r.roomAt?roomLayout(w,building).slots.find(slot=>slot.kind==='bed'&&same(slot.at,r.roomAt!)):undefined;
 const supply=w.waterSupply,from=supply?Math.max(supply.adoptedAt,w.minute-DAY):w.minute;
 const drinks=supply?.receipts.filter(receipt=>receipt.recipientId===r.id&&receipt.at>w.minute-DAY&&receipt.at>=from&&receipt.at<=w.minute);
 const route=r.regionalLocation;
 const siteName=building?.name??(route?'往'+route.origin+'途中（距谷口'+route.progress+'/'+route.duration+'分钟）':r.residency==='outside'?'镇外原址':'室外（'+r.at.x+', '+r.at.y+'）');
 const location=route?{atRoute:{...route}}:r.residency!=='outside'?{atMap:{...r.at}}:{};
 return {...location,buildingId:r.inside,siteName,bed:bed?Number(bed.key.slice(4)):null,health:r.health,energy:r.energy,hunger:r.hunger,thirst:frontierThirst(w,r)??null,
  carriedNutrition:itemKeys.reduce((n,item)=>goods[item].food>0?n+foodValue(w,'person:'+r.id,item,r.inventory[item]??0):n,0),carriedWater:r.inventory.water??0,
  drinking:drinks?{from,portions:drinks.reduce((n,receipt)=>n+receipt.quantity,0),receiptIds:drinks.map(receipt=>receipt.id)}:null,
  cases:(w.health?.cases??[]).filter(c=>c.personId===r.id&&c.stage!=='resolved').map(c=>({id:c.id,kind:c.kind,severity:c.severity}))};
}

export function birthPreparation(w:World,id:string,doctorId:string,patientId:string){
 const c=w.pregnancyPreparation?.arrangements.find(c=>c.id===id);
 if(!w.frontierSeasons||!c||c.providerId!==doctorId||c.gestatorId!==patientId||c.acceptedAt===null||c.stops.length||c.expiresAt<=w.minute||c.birth)return;
 const patient=w.residents.find(r=>r.id===patientId);
 if(patient?.pregnancy?.conceivedAt===c.conceivedAt&&patient.pregnancy.dueAt===c.dueAt&&!patient.refusesCare)return c;
}
export function birthOfferReason(w:World,r:Resident,a:HealthAction,window:number,signingMinutes=0){
 if(!a.birthPreparationId)return null;
 const c=birthPreparation(w,a.birthPreparationId,r.id,a.targetId??'');
 if(!c)return '须先由孕育者当面指定、照护者接受同一孕期准备，两人仍能另约一次诊所接产';
 const b=w.buildings.find(b=>b.id===a.buildingId);
 if(b?.kind!=='clinic'||b.capacity<1)return '接产须有实际诊所、床位和照护工位';
 const start=w.minute+(a.startsIn??0);
 if(start+signingMinutes>=c.dueAt||start+window<=c.dueAt)return '约定的到诊时段须能覆盖原预产时间';
 if(w.health?.appointments.some(v=>v.birthCare?.preparationId===c.id&&['offered','accepted'].includes(v.status)))return '同一孕期准备已有待回应或履行中的接产预约';
 return null;
}
export function actuallyAttended(w:World,parent:Resident,c:Appointment){
 const b=w.buildings.find(b=>b.id===c.buildingId),doctor=w.residents.find(r=>r.id===c.doctorId);
 if(!b||!doctor||c.lastAt!==w.minute||!c.materialsUsed||c.worked<=0||!['accepted','completed'].includes(c.status))return false;
 if(doctor.status!=='alive'||doctor.residency==='outside'||!doctor.canDecide||!doctor.canExpress||!parent.canDecide||!parent.canExpress||parent.refusesCare)return false;
 if(parent.inside!==b.id||doctor.inside!==b.id||!parent.roomAt||!doctor.roomAt)return false;
 const {slots}=roomLayout(w,b),bed=slots.find(s=>s.key==='bed:0'),care=slots.find(s=>s.key==='care');
 return !!bed&&!!care&&same(parent.roomAt,bed.at)&&same(doctor.roomAt,care.at);
}
export function recordClinicBirth(w:World,parent:Resident,child:Resident,conceivedAt:number,birth:WorldEvent){
 for(const c of w.health?.appointments??[]){
  if(c.patientId!==parent.id||c.birthCare?.conceivedAt!==conceivedAt||c.acceptedAt===null)continue;
  const plan=w.pregnancyPreparation?.arrangements.find(p=>p.id===c.birthCare!.preparationId);
  if(!plan||plan.clinicBirths?.some(b=>b.appointmentId===c.id))continue;
  const attended=actuallyAttended(w,parent,c),doctor=w.residents.find(r=>r.id===c.doctorId),site=w.buildings.find(b=>b.id===c.buildingId),actual=w.buildings.find(b=>b.id===parent.inside);
  const message=attended?(doctor?.name??c.doctorId)+'在'+(site?.name??c.buildingId)+'的照护工位接产':(site?.name??c.buildingId)+'的接产预约在出生当时没有双方共同履行';
  const event=emitLedgerEvent(w,{kind:'care',actors:[parent.id,child.id,...(attended?[c.doctorId]:[])],place:{...parent.at},roomId:parent.inside,roomAt:parent.roomAt?{...parent.roomAt}:null,text:parent.name+'的孩子'+child.name+'出生在'+(actual?.name??'室外原址')+'。'+message+'。出生时已共同照护'+c.worked+'分钟，已付'+c.paid+'钱。'});
  (plan.clinicBirths??=[]).push({appointmentId:c.id,eventId:event.id,birthEventId:birth.id,childId:child.id,at:w.minute,doctorId:c.doctorId,buildingId:c.buildingId,actualBuildingId:parent.inside,attended,worked:c.worked,paid:c.paid});
  plan.eventIds.push(birth.id,event.id);
 }
}
