import type {FormalOpportunity,Resident,World,WorldEvent} from '../shared/types.js';
import {PREGNANCY_EXPERIMENT,PREGNANCY_LAB_ID,type ExperimentalLabor,type LaborObservation} from '../shared/pregnancy-experiment.js';
import {goods,itemKeys} from '../shared/items.js';
import {frontierThirst} from './frontier-seasons.js';
import {actuallyAttended} from './birth-care.js';
import {pregnancyPlace} from './pregnancy-preparation.js';
import {same} from './navigation.js';
import {emitEvent,emitLedgerEvent} from './events.js';
import {physiology} from './physiology.js';
import {knownAgeYears} from './time.js';

export function createPregnancyLab(w:World){
 if(!w.id.startsWith(PREGNANCY_LAB_ID)||w.mode!=='formal'||!w.frontierSeasons||w.scenario!=='frontier'||w.simulationOnly||w.residents.some(r=>r.pregnancy))throw Error('须从独立孕产实验世界新建');
 w.pregnancyPreparation??={arrangements:[],receipts:[]};
 w.pregnancyPreparation.experiment={definition:PREGNANCY_EXPERIMENT,worldId:w.id,enabledAt:w.minute,watching:{},labors:[]};
 emitLedgerEvent(w,{kind:'system',actors:[],place:w.map.entrance,text:'这个独立新谷选择了孕产实验。临近原预产期时，只记录本人实际持续的病案与随身食水短缺。'});
}
const experiment=(w:World)=>w.id.startsWith(PREGNANCY_LAB_ID)&&w.pregnancyPreparation?.experiment?.worldId===w.id?w.pregnancyPreparation.experiment:undefined;
function support(w:World,p:Resident){
 if(p.refusesCare||!p.canExpress||!p.canDecide||p.residency==='outside')return;
 const g=p.pregnancy!;
 const c=w.health?.appointments.find(c=>c.patientId===p.id&&c.birthCare?.conceivedAt===g.conceivedAt&&actuallyAttended(w,p,c));
 if(c?.birthCare?.labLastShared)return {agreementId:c.id,providerId:c.doctorId,worked:c.birthCare.labLastShared};
 const h=w.pregnancyPreparation?.arrangements.find(h=>h.gestatorId===p.id&&h.conceivedAt===g.conceivedAt&&h.acceptedAt!==null&&!h.stops.length&&h.expiresAt>w.minute&&h.lastAttendedAt===w.minute);
 if(!h?.providerId)return;
 const site=pregnancyPlace(w,h),provider=w.residents.find(r=>r.id===h.providerId);
 if(site&&p.inside===h.buildingId&&p.roomAt&&same(p.roomAt,site.bed)&&provider?.status==='alive'&&provider.canDecide&&provider.canExpress&&provider.health>30&&provider.energy>=10&&provider.skills.care>=1&&provider.inside===h.buildingId&&provider.roomAt&&same(provider.roomAt,site.care))return {agreementId:h.id,providerId:provider.id,worked:h.labLastAttendance??0};
}
function updateLabor(w:World,p:Resident,a:ExperimentalLabor,dt:number){
 const elapsed=Math.min(dt,w.minute-a.lastAt);if(elapsed<=0)return;
 a.lastAt=w.minute;
 const meal=p.pregnancy?.meals?.during;
 if(!a.meal&&meal&&meal.personId===p.id&&meal.at>a.startedAt&&meal.at<=w.minute&&meal.nutrition>=6)a.meal=structuredClone(meal);
 const assistance=support(w,p);
 if(assistance&&assistance.worked>0){
  let entry=a.care.find(c=>c.agreementId===assistance.agreementId);
  if(!entry){entry={agreementId:assistance.agreementId,providerId:assistance.providerId,lastAt:w.minute,minutes:0};a.care.push(entry);}
  entry.lastAt=w.minute;entry.minutes+=Math.min(elapsed,assistance.worked);
 }
 // Only a limited game hunger cost can accrue. This experiment cannot push a person over their existing danger threshold.
 const added=Math.max(0,Math.min(6-a.extraHunger,elapsed/5,physiology(w,p).hungerDanger-1-p.hunger));
 p.hunger+=added;a.extraHunger+=added;
}
function unresolved(w:World,p:Resident){return experiment(w)?.labors.find(c=>c.parentId===p.id&&c.conceivedAt===p.pregnancy?.conceivedAt&&!c.birth&&!c.endedByDeath);}
const careMinutes=(a:ExperimentalLabor)=>a.care.reduce((sum,c)=>sum+c.minutes,0);

/** Native birth owns identity, guardianship, assets and the real site. Only this explicitly chosen new-world rule can vary its time. */
export function pregnancyBirthDue(w:World,p:Resident,dt:number){
 const g=p.pregnancy!,lab=experiment(w),ordinary=g.dueAt<=w.minute;
 if(!lab)return ordinary;
 let a=unresolved(w,p);
 if(!a){
  if(ordinary||w.minute<g.dueAt-180||p.residency==='outside'||(knownAgeYears(p.bornAt,w.minute)??-1)<18){delete lab.watching[p.id];return ordinary;}
  const thirst=frontierThirst(w,p);
  const illness=w.health?.cases.find(c=>c.personId===p.id&&c.resolvedAt===null&&['acute','critical'].includes(c.stage)&&c.severity>=30);
  const edible=itemKeys.some(k=>goods[k].food>0&&(p.inventory[k]??0)>=1);
  const water=(p.inventory.water??0)>=1||w.waterSupply?.vessels.some(v=>v.ownerId===p.id&&v.quality==='safe'&&v.amount>=1);
  if(!illness||edible||water||p.hunger<70||thirst===undefined||thirst<70){delete lab.watching[p.id];return false;}
  let watch:LaborObservation|undefined=lab.watching[p.id];
  if(!watch||watch.conceivedAt!==g.conceivedAt||watch.caseId!==illness.id||Math.abs(watch.through-(w.minute-dt))>1e-7){
   watch={parentId:p.id,conceivedAt:g.conceivedAt,dueAt:g.dueAt,caseId:illness.id,from:w.minute,through:w.minute};lab.watching[p.id]=watch;
  }
  watch.through=w.minute;
  if(w.minute-watch.from<60||w.minute<g.dueAt-60)return false;
  const e=emitEvent(w,{kind:'care',actors:[p.id],place:{...p.at},text:p.name+'在孕产实验中开始了较费力的产程。原预产为第'+g.dueAt+'分钟，已有病案'+illness.id+'，随身无可立即食用的食物和清水且持续高饥渴已满60分钟。'});
  a={...watch,startedAt:w.minute,startId:e.id,hunger:p.hunger,thirst,caseSource:illness.source,caseSeverity:illness.severity,care:[],extraHunger:0,lastAt:w.minute};
  lab.labors.push(a);delete lab.watching[p.id];
 }
 updateLabor(w,p,a,dt);
 return w.minute-a.startedAt>=30-Math.min(8,careMinutes(a)/2)-(a.meal?4:0)-1e-8;
}
export function endExperimentalPregnancy(w:World,p:Resident,conceivedAt:number,death:WorldEvent){
 const lab=experiment(w);if(!lab)return;
 if(lab.watching[p.id]?.conceivedAt===conceivedAt)delete lab.watching[p.id];
 const course=lab.labors.find(c=>c.parentId===p.id&&c.conceivedAt===conceivedAt&&!c.birth&&!c.endedByDeath);if(!course)return;
 const e=emitLedgerEvent(w,{kind:'care',actors:[p.id],place:{...death.place},roomId:death.roomId,roomAt:death.roomAt,...(death.regionalLocation?{regionalLocation:death.regionalLocation}:{}),text:p.name+'在实验产程中因原有身体规则离世，结束本次孕育，未分娩。原死讯 '+death.id+'；已经发生的照护和进食保留。'});
 course.endedByDeath={at:death.at,deathId:death.id,recordId:e.id};
}
export function recordExperimentalBirth(w:World,p:Resident,child:Resident,conceivedAt:number,birth:WorldEvent){
 const a=experiment(w)?.labors.find(c=>c.parentId===p.id&&c.conceivedAt===conceivedAt&&!c.birth&&!c.endedByDeath);if(!a)return;
 const e=emitLedgerEvent(w,{kind:'care',actors:[p.id,child.id],place:{...birth.place},roomId:birth.roomId,roomAt:birth.roomAt,text:p.name+'的孩子'+child.name+'在第'+birth.at+'分钟实际出生，原预产为第'+a.dueAt+'分钟。实验产程'+(birth.at-a.startedAt)+'分钟，已履约的现场照护'+careMinutes(a).toFixed(1)+'分钟，额外饥饿累计'+a.extraHunger.toFixed(1)+'。'+(a.meal?'本人实际吃下的一餐原件 '+a.meal.eventId:'产程中尚无达到当次营养目标的本人进食凭证')+'。'});
 a.birth={id:birth.id,childId:child.id,at:birth.at,recordId:e.id};
}
export function laborFoodOptions(w:World,p:Resident):FormalOpportunity[]{
 const a=unresolved(w,p);if(!a||a.meal||p.residency==='outside'||!p.canDecide||!p.canExpress)return [];
 return itemKeys.filter(k=>(p.inventory[k]??0)>=1&&goods[k].food>0).map(item=>({id:'gestationLab.eat.'+item,label:'我在这次产程中实际吃一份自己的'+goods[item].name,action:{type:'eat',item}}));
}
