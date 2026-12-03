import type {World} from './types.js';
import {PREGNANCY_EXPERIMENT,PREGNANCY_LAB_ID} from './pregnancy-experiment.js';

const bad=():never=>{throw Error('invalid_pregnancy_experiment');};
const eq=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
export function validatePregnancyExperiment(w:World){
 const s=w.pregnancyPreparation?.experiment;if(!s)return;
 if(!w.id.startsWith(PREGNANCY_LAB_ID)||s.definition!==PREGNANCY_EXPERIMENT||w.id!==s.worldId||!w.frontierSeasons||s.enabledAt>w.minute)bad();
 if(!Number.isFinite(s.enabledAt)||!s.watching||!Array.isArray(s.labors))bad();
 const pregnancy=(id:string)=>w.residents.find(r=>r.id===id&&r.status==='alive')?.pregnancy;
 for(const [id,v] of Object.entries(s.watching)){
  const g=pregnancy(id);
  if(!g||id!==v.parentId||!v.caseId||g.conceivedAt!==v.conceivedAt||g.dueAt!==v.dueAt||![v.from,v.through,v.dueAt,v.conceivedAt].every(Number.isFinite)||v.from<s.enabledAt||v.from<v.conceivedAt||v.from<v.dueAt-180||v.through<v.from||v.through>w.minute||v.through>=v.dueAt)bad();
 }
 const keys=new Set<string>();
 for(const a of s.labors){
  const key=a.parentId+'@'+a.conceivedAt;
  if(keys.has(key)||!a.startId||!a.caseId||!a.parentId||![a.conceivedAt,a.dueAt,a.from,a.through,a.startedAt,a.lastAt,a.extraHunger,a.thirst,a.hunger,a.caseSeverity].every(Number.isFinite))bad();
  if(a.from<s.enabledAt||a.from<a.conceivedAt||a.startedAt-a.from<60||a.through!==a.startedAt||a.dueAt-a.startedAt>60||a.dueAt<=a.startedAt||a.lastAt<a.startedAt||a.lastAt>w.minute||a.extraHunger<0||a.extraHunger>6.000001)bad();
  if(a.care.some(c=>!c.providerId||!c.agreementId||!Number.isFinite(c.minutes)||c.minutes<=0||c.lastAt<a.startedAt||c.lastAt>a.lastAt)||a.care.reduce((n,c)=>n+c.minutes,0)>a.lastAt-a.startedAt+1e-7)bad();
  if(a.meal&&(a.meal.at<=a.startedAt||a.meal.at>a.lastAt||a.meal.personId!==a.parentId||a.meal.nutrition<6||!a.meal.eventId))bad();
  const terminated=a.endedByDeath;
  if(terminated&&(a.birth||!terminated.deathId||!terminated.recordId||!Number.isFinite(terminated.at)||terminated.at<a.lastAt||terminated.at>w.minute||!w.residents.some(p=>p.id===a.parentId&&p.status==='dead'&&p.deathAt===terminated.at)))bad();
  if(!a.birth&&!terminated&&(pregnancy(a.parentId)?.conceivedAt!==a.conceivedAt||pregnancy(a.parentId)?.dueAt!==a.dueAt))bad();
  if(a.birth&&(!a.birth.id||!a.birth.childId||!a.birth.recordId||a.birth.at!==a.lastAt||a.birth.at-a.startedAt<18-1e-7))bad();
  keys.add(key);
 }
}
export function assertPregnancyExperimentAdvance(before:World,after:World){
 const was=before.pregnancyPreparation?.experiment,s=after.pregnancyPreparation?.experiment;
 if(!was&&!s)return;
 if(!was||!s||was.enabledAt!==s.enabledAt||was.definition!==s.definition||was.worldId!==s.worldId)bad();
 for(const [i,p] of was!.labors.entries()){
  const n=s!.labors[i];if(!n||p.startId!==n.startId||p.startedAt!==n.startedAt||p.dueAt!==n.dueAt||p.caseId!==n.caseId||p.caseSeverity!==n.caseSeverity||p.parentId!==n.parentId||p.conceivedAt!==n.conceivedAt||p.from!==n.from||p.lastAt>n.lastAt||p.extraHunger>n.extraHunger||p.meal&&!eq(p.meal,n.meal)||(p.birth||p.endedByDeath)&&!eq(p,n))bad();
  for(const c of p.care){const entry=n.care.find(v=>v.agreementId===c.agreementId);if(!entry||entry.providerId!==c.providerId||entry.minutes<c.minutes)bad();}
 }
}
