import type {Inventory,Vec,World} from './types.js';
import type {BasinHome,CabinTrip} from './basin-home.js';
import {wasBasinOwner} from './basin-deeds.js';

export type BasinFamilyAction={type:'basinFamily';operation:'propose'|'sign'|'decline'|'depart';agreementId?:string;sourceId?:string};
export interface CabinMember {id:string;bed:number;oldBed:number|null;guardians:string[];signed:number|null;ready:number|null}
export interface CabinAgreement {id:string;owner:string;source:string;offered:number;ends:number;members:CabinMember[];status:'open'|'refused'|'travel'|'arrived'|'failed';reason?:string;started?:number;closed?:number}
export interface CabinAnnex {actorId:string;at:number;materials:Inventory;worked:number;completed:number|null}
export const annexParts={wood:4,stone:2};
export const annexMinutes=45;
export const expandedCabin='building/basin-cabin@2';
export const familyBeds:Vec[]=[{x:361,y:247},{x:359,y:247},{x:360,y:247}];
export const familyIndoorPath=(bed:number):Vec[]=>bed===0?[{x:362,y:248},{x:362,y:247},familyBeds[0]]:[{x:362,y:248},{x:361,y:248},{x:360,y:248},...(bed===1?[{x:359,y:248}]:[]),familyBeds[bed]];
export function householdBed(h:BasinHome,id:string):number|null{
 if(!h.building?.residents.includes(id))return null;
 return h.households?.slice().reverse().find(a=>a.status==='arrived'&&a.members.some(m=>m.id===id))?.members.find(m=>m.id===id)?.bed??(h.move?.residentId===id?0:null);
}
export function bedPosition(t:CabinTrip,bed:number,leg:number):Vec|null{
 const path=familyIndoorPath(bed),step=Math.floor(Math.min(path.length,t.elapsed-leg,leg+t.work-t.elapsed));
 return step>0?path[step-1]:null;
}
export function validateCabinHouseholds(w:World,h:BasinHome):void{
 const fail=():never=>{throw Error('mvp_basin_invalid_household');};
 const time=(n:unknown):n is number=>typeof n==='number'&&Number.isFinite(n)&&n>=w.mvpBasin!.openedAt&&n<=w.minute;
 const person=(id:string)=>w.residents.find(r=>r.id===id);
 const annex=h.annex;
 if(annex&&(!h.building||!time(annex.at)||annex.at<h.deliveredAt!||!wasBasinOwner(w,'cabin',annex.actorId,annex.at)||
  !annex.materials||Object.keys(annex.materials).length!==2||annex.materials.wood!==4||annex.materials.stone!==2||
  !Number.isFinite(annex.worked)||annex.worked<0||annex.worked>annexMinutes||(annex.worked===annexMinutes?!time(annex.completed)||annex.completed<annex.at:annex.completed!==null)))fail();
 if(h.households!==undefined&&!Array.isArray(h.households))fail();
 const agreements=h.households??[];let live=0;
 for(const [i,a] of agreements.entries()){
  if(!a||!annex||annex.completed===null||a.id!==w.id+':cabin-family:'+(i+1)||!time(a.offered)||annex.completed>a.offered||!wasBasinOwner(w,'cabin',a.owner,a.offered)||
     !w.buildings.some(b=>b.id===a.source)||a.ends!==a.offered+1440||!['open','refused','travel','arrived','failed'].includes(a.status)||
     !Array.isArray(a.members)||a.members.length<2||a.members.length>3||a.members[0].id!==a.owner||new Set(a.members.map(m=>m.id)).size!==a.members.length||new Set(a.members.filter(m=>m.oldBed!==null).map(m=>m.oldBed)).size!==a.members.filter(m=>m.oldBed!==null).length)fail();
  if(a.status==='open'||a.status==='travel')live++;
  if((a.status==='travel'||a.status==='arrived')&&(!time(a.started)||a.started<a.offered||a.members.some(m=>m.ready===null||m.signed===null)))fail();
  if(['refused','arrived','failed'].includes(a.status)?!time(a.closed)||a.closed<a.offered:a.closed!==undefined)fail();
  for(const [bed,m] of a.members.entries()){
   if(!person(m.id)||m.bed!==bed||m.oldBed!==null&&(!Number.isInteger(m.oldBed)||m.oldBed<0)||!Array.isArray(m.guardians)||m.guardians.some(id=>!a.members.some(g=>g.id===id))||
      m.signed!==null&&(!time(m.signed)||m.signed<a.offered)||m.ready!==null&&(!time(m.ready)||m.signed===null||m.ready<m.signed)||m.signed!==null&&a.started!==undefined&&m.signed>a.started||m.ready!==null&&a.started!==undefined&&m.ready>a.started)fail();
  }
 }
 if(live>1)fail();
}
