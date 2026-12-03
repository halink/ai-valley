import {bedPosition,familyIndoorPath,expandedCabin,householdBed,validateCabinHouseholds,type CabinAgreement,type CabinAnnex} from './basin-household.js';
import {wasBasinOwner} from './basin-deeds.js';
import type {Building,Inventory,Vec,World} from './types.js';

export const BASIN_HOME='mvp-basin:west-cabin@1';
export const CABIN_DEFINITION='building/basin-cabin@1';
export const cabinSite={x:360,y:246,width:4,height:3};
export const cabinDoor={x:362,y:249};
export const cabinLeg=9;
export const cabinWork={inspect:4,claim:8,annex:45,household:20,foundation:25,frame:45,move:18,decline:4,sleep:126} as const;
export type CabinOperation=keyof typeof cabinWork;
export type BasinHomeAction={type:'basinHome';operation:CabinOperation};
export type CabinStage='foundation'|'frame';
export const cabinParts:Record<CabinStage,Inventory>={foundation:{stone:2,wood:2},frame:{wood:4}};
export interface CabinWork {stage:CabinStage;actorId:string;at:number;materials:Inventory;minutes:number;completedAt:number|null}
export interface CabinTrip {operation:CabinOperation;at:Vec;elapsed:number;startedAt:number;work:number;settled:boolean;paid:boolean;bed?:number;agreementId?:string}
export interface BasinHome {
 annex?:CabinAnnex;households?:CabinAgreement[];version:1;seen:Record<string,{at:number;ownerId:string|null}>;ownerId:string|null;grantedAt:number|null;
 work:CabinWork[];building:Building|null;deliveredAt:number|null;declinedAt:number|null;
 pastMoves?:{residentId:string;oldHomeId:string;at:number}[];pastDeclines?:{personId:string;at:number}[];
 move:{residentId:string;oldHomeId:string;at:number}|null;trips:Record<string,CabinTrip>;
}
export function cabinPosition(elapsed:number,work:number):Vec{
 const step=Math.floor(Math.max(0,Math.min(cabinLeg,elapsed,2*cabinLeg+work-elapsed)));
 return {x:365-Math.max(0,step-6),y:243+Math.min(6,step)};
}
export function cabinTripPosition(t:CabinTrip):Vec{
 if(t.operation==='household'||t.operation==='sleep'&&t.bed!==undefined)return bedPosition(t,t.bed??0,cabinLeg)??cabinPosition(t.elapsed,t.work);
 if(t.operation!=='move'&&t.operation!=='sleep')return cabinPosition(t.elapsed,t.work);
 const step=Math.floor(Math.min(3,t.elapsed-cabinLeg,cabinLeg+t.work-t.elapsed));
 return step<=0?cabinPosition(t.elapsed,t.work):{x:362-(step===3?1:0),y:249-Math.min(2,step)};
}
export function validateBasinHome(w:World){
 const h=w.mvpBasin?.house;
 const bad=():never=>{throw Error('mvp_basin_invalid_home');};
 if(!h){if(w.residents.some(r=>r.regionalLocation?.routeId===BASIN_HOME||r.homeId===BASIN_HOME))bad();return;}
 const person=(id:string)=>w.residents.find(r=>r.id===id);
 const time=(n:unknown):n is number=>typeof n==='number'&&Number.isFinite(n)&&n>=w.mvpBasin!.openedAt&&n<=w.minute;
 if(h.version!==1||!h.seen||!h.trips||!Array.isArray(h.work)||h.work.length>2||Object.entries(h.seen).some(([id,s])=>!person(id)||!s||!time(s.at)||s.ownerId!==null&&!wasBasinOwner(w,'cabin',s.ownerId,s.at)))bad();
 if(h.ownerId===null?(h.grantedAt!==null||h.work.length>0||h.building!==null):!person(h.ownerId)||!time(h.grantedAt)||h.seen[h.ownerId]?.ownerId!==h.ownerId)bad();
 for(const [i,entry] of h.work.entries()){
  const stage=i===0?'foundation':'frame',parts=cabinParts[stage];
  if(!entry||entry.stage!==stage||!wasBasinOwner(w,'cabin',entry.actorId,entry.at)||!time(entry.at)||!entry.materials||
     Object.keys(entry.materials).length!==Object.keys(parts).length||Object.entries(parts).some(([k,v])=>entry.materials[k as keyof Inventory]!==v)||
     !Number.isFinite(entry.minutes)||entry.minutes<0||entry.minutes>cabinWork[stage]||
     (entry.minutes===cabinWork[stage]?!time(entry.completedAt):entry.completedAt!==null)||i>0&&(h.work[0].completedAt===null||entry.at<h.work[0].completedAt))bad();
 }
 validateCabinHouseholds(w,h);
 const b=h.building,expanded=h.annex?.completed!=null;
 if(!!b!==(h.work[1]?.completedAt!=null)||b&&(b.id!==BASIN_HOME||b.ownerId!==h.ownerId||b.kind!=='home'||b.definition!==(expanded?expandedCabin:CABIN_DEFINITION)||b.condition<=0||b.capacity!==(expanded?3:1)||
     b.width!==(expanded?6:4)||b.height!==3||b.at.x!==(expanded?358:360)||b.at.y!==246||b.door.x!==362||b.door.y!==249||!Array.isArray(b.residents)||
     !time(h.deliveredAt)||h.deliveredAt!==h.work[1].completedAt)||!b&&h.deliveredAt!==null)bad();
 if(h.declinedAt!==null&&(!b||!time(h.declinedAt)))bad();
 for(const m of h.pastMoves??[])if(!time(m.at)||person(m.residentId)?.status!=='dead'||!wasBasinOwner(w,'cabin',m.residentId,m.at)||!w.buildings.some(b=>b.id===m.oldHomeId))bad();
 for(const d of h.pastDeclines??[])if(!time(d.at)||!wasBasinOwner(w,'cabin',d.personId,d.at))bad();
 if(h.move){
  const r=person(h.move.residentId);
  if(!b||!time(h.move.at)||h.move.at<h.deliveredAt!||!r||r.id!==h.ownerId||!w.buildings.some(old=>old.id===h.move!.oldHomeId)||b.residents[0]!==r.id||new Set(b.residents).size!==b.residents.length||b.residents.some(id=>householdBed(h,id)===null||person(id)?.status==='alive'&&(person(id)?.homeId!==b.id||w.buildings.some(old=>old.residents.includes(id))))||
     r.status==='alive'&&(r.homeId!==BASIN_HOME||w.buildings.some(old=>old.residents.includes(r.id))))bad();
 }else{
  const retained=b?.residents??[];
  if(retained.length&&(!(h.pastMoves?.length)||!w.mvpBasin?.deeds?.successions?.some(a=>a.parcel==='cabin'&&a.status==='registered')||
     new Set(retained).size!==retained.length||retained.some(id=>{const p=person(id);return !p||householdBed(h,id)===null||p.homeId!==BASIN_HOME||p.status==='alive'&&w.buildings.some(b=>b.residents.includes(id));})))bad();
  if(w.residents.some(r=>r.homeId===BASIN_HOME&&r.status==='alive'&&!retained.includes(r.id)))bad();
 }
 for(const [id,t] of Object.entries(h.trips)){
  const r=person(id);if(!r||!t||!Object.hasOwn(cabinWork,t.operation)||!time(t.startedAt)||!Number.isFinite(t.work)||t.work<=0||t.work>cabinWork[t.operation]+(t.operation==='sleep'&&t.bed!==undefined&&[0,1,2].includes(t.bed)?2*(familyIndoorPath(t.bed).length-3):0)||!Number.isFinite(t.elapsed)||t.elapsed<0||t.elapsed>2*cabinLeg+t.work)bad();
  if(t.operation==='household'&&!h.households?.some(a=>a.id===t.agreementId&&a.members.some(m=>m.id===id&&m.bed===t.bed)&&['travel','arrived','failed'].includes(a.status)))bad();
  if(t.bed!==undefined&&(!Number.isInteger(t.bed)||t.bed<0||t.bed>2||t.operation==='sleep'&&r?.status==='alive'&&householdBed(h,id)!==t.bed))bad();
  const at=cabinTripPosition(t),route=r!.regionalLocation;
  if(!t.at||t.at.x!==at.x||t.at.y!==at.y||typeof t.settled!=='boolean'||typeof t.paid!=='boolean'||!route||route.routeId!==BASIN_HOME||route.progress!==t.elapsed||
     route.duration!==2*cabinLeg+t.work||r!.residency!=='outside'||r!.at.x!==21||r!.at.y!==35||r!.inside!==null||
     r!.status==='alive'&&!(r!.activity?.action.type==='basinFamily'&&r!.activity.action.operation==='depart'&&r!.activity.action.agreementId===t.agreementId&&t.operation==='household')&&!(r!.activity?.action.type==='basinDeed'&&r!.activity.action.parcel==='cabin'&&t.operation==='inspect')&&(r!.activity?.action.type!=='basinHome'||r!.activity.action.operation!==t.operation||t.settled!==(t.elapsed>=cabinLeg+t.work)))bad();
 }
 for(const r of w.residents)if(r.regionalLocation?.routeId===BASIN_HOME&&!h.trips[r.id]||r.homeId===BASIN_HOME&&householdBed(h,r.id)===null&&!(r.status==='dead'&&(h.pastMoves?.some(m=>m.residentId===r.id)||h.households?.some(a=>a.status==='arrived'&&a.members.some(m=>m.id===r.id)))))bad();
}
