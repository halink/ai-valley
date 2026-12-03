import {validatePregnancyExperiment,assertPregnancyExperimentAdvance} from './pregnancy-experiment-validation.js';
import {validateRecoveries,assertRecoveryAdvance} from './postpartum-validation.js';
import type {PostpartumBirth} from './postpartum.js';
import type {World} from './types.js';

const bad=()=>{throw Error('invalid_clinic_birth_record');};
const time=(n:unknown)=>typeof n==='number'&&Number.isFinite(n);
const money=(n:unknown)=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0;
const name=(value:unknown):value is string=>typeof value==='string'&&value.trim().length>0;
const meter=(value:number)=>Number.isFinite(value)&&value>=0&&value<=100;
function validateBirthConditions(b:PostpartumBirth,minute:number){
 const v=b.conditions;
 if(!v)return;
 if(!name(b.id)||!time(b.at)||b.at>minute||!name(b.childId)||!name(b.parentId)||b.childId===b.parentId)bad();
 if(![v.health,v.hunger,v.energy].every(meter)||v.thirst!==null&&!meter(v.thirst))bad();
 if(!time(v.carriedNutrition)||v.carriedNutrition<0||!money(v.carriedWater))bad();
 if(v.buildingId!==null&&!name(v.buildingId)||v.bed!==null&&(!money(v.bed)||v.buildingId===null))bad();
 if(v.siteName!==undefined&&!name(v.siteName))bad();
 if(v.atMap&&(!money(v.atMap.x)||!money(v.atMap.y)||v.atRoute))bad();
 if(v.atRoute){
  const r=v.atRoute;
  if(!name(r.routeId)||!name(r.origin)||!time(r.progress)||!time(r.duration)||r.duration<=0||r.progress<0||r.progress>r.duration)bad();
 }
 if(v.drinking){
  const {from,portions,receiptIds}=v.drinking;
  if(!time(from)||from>b.at||!money(portions)||!Array.isArray(receiptIds)||!receiptIds.every(name)||new Set(receiptIds).size!==receiptIds.length)bad();
 }
 if(!Array.isArray(v.cases)||v.cases.some(c=>!c||!name(c.id)||!['illness','injury'].includes(c.kind)||!time(c.severity)||c.severity<0))bad();
}
export function validateClinicBirths(w:World){
 validateRecoveries(w);validatePregnancyExperiment(w);
 const birthIds=new Set<string>();
 for(const b of w.pregnancyPreparation?.birthRecords??[]){
  if(birthIds.has(b.id))bad();
  birthIds.add(b.id);
  validateBirthConditions(b,w.minute);
 }
 const plans=w.pregnancyPreparation?.arrangements??[],inArms=new Set<string>();
 for(const a of w.health?.appointments??[]){
  if(!a.birthCare)continue;
  const c=plans.find(c=>c.id===a.birthCare!.preparationId);
  if(!w.frontierSeasons||!c||c.providerId!==a.doctorId||c.gestatorId!==a.patientId||c.conceivedAt!==a.birthCare.conceivedAt||c.dueAt!==a.birthCare.dueAt||a.start>=c.dueAt||a.end<=c.dueAt)bad();
 }
 for(const c of plans){
  const births=c.clinicBirths??[],appointments=new Set<string>();
  for(const b of births){
   const advanced=b.at<c.dueAt&&w.pregnancyPreparation?.experiment?.labors.some(a=>a.parentId===c.gestatorId&&a.conceivedAt===c.conceivedAt&&a.dueAt===c.dueAt&&a.birth?.id===b.birthEventId&&a.birth.at===b.at&&a.birth.childId===b.childId);
   if(!b.appointmentId||appointments.has(b.appointmentId)||b.doctorId!==c.providerId||!time(b.at)||b.at> w.minute||b.at<c.dueAt&&!advanced||!b.childId||b.childId!==births[0].childId)bad();
   if(!time(b.worked)||b.worked<0||!money(b.paid)||typeof b.attended!=='boolean'||b.attended&&(b.actualBuildingId!==b.buildingId||b.worked<=0))bad();
   if(!c.eventIds.includes(b.eventId)||!c.eventIds.includes(b.birthEventId)||b.eventId===b.birthEventId)bad();
   appointments.add(b.appointmentId);
  }
  for(const t of c.homeTrips??[]){
   if(!births.length||t.childId!==births[0].childId||!t.guardianId||!t.homeId||!money(t.bed)||!time(t.pickedAt)||t.pickedAt<births[0].at||t.pickedAt>w.minute)bad();
   if(!['carrying','stopped','arrived'].includes(t.result)||(t.result==='carrying')!==(t.endedAt===null)||t.endedAt!==null&&(!time(t.endedAt)||t.endedAt<t.pickedAt||t.endedAt>w.minute))bad();
   if(!Array.isArray(t.events)||!t.events.length||t.events.some(id=>!c.eventIds.includes(id)))bad();
   if(t.result==='carrying'){if(inArms.has(t.childId))bad();inArms.add(t.childId);}
  }
 }
}
export function assertClinicBirthAdvance(before:World,after:World){
 assertRecoveryAdvance(before,after);assertPregnancyExperimentAdvance(before,after);
 const births=new Map((after.pregnancyPreparation?.birthRecords??[]).map(b=>[b.id,b]));
 for(const b of before.pregnancyPreparation?.birthRecords??[])if(b.conditions&&JSON.stringify(births.get(b.id))!==JSON.stringify(b))bad();
 for(const old of before.pregnancyPreparation?.arrangements??[]){
  if(!old.clinicBirths?.length)continue;
  const c=after.pregnancyPreparation?.arrangements.find(p=>p.id===old.id);
  if(!c||!old.clinicBirths.every((b,i)=>JSON.stringify(c.clinicBirths?.[i])===JSON.stringify(b)))bad();
  for(const [i,trip] of (old.homeTrips??[]).entries()){
   const next=c!.homeTrips?.[i];
   if(!next||next.childId!==trip.childId||next.guardianId!==trip.guardianId||next.homeId!==trip.homeId||next.pickedAt!==trip.pickedAt||next.bed!==trip.bed||!trip.events.every((e,j)=>next.events[j]===e))bad();
   if(trip.result!=='carrying'&&(trip.result!==next!.result||trip.endedAt!==next!.endedAt))bad();
  }
 }
}
