import type {FormalOpportunity,ModelDecision,Resident,World} from '../shared/types.js';
import {ordinaryVisitorJourney,visitorStageMinutes,type VisitorJourney} from '../shared/visitor-journey.js';
import {foodStockFresh} from './public-food-reserves.js';
import {foodTransaction,foodValue} from './food.js';
import {emitLedgerEvent} from './events.js';
import {DAY,knownAgeYears} from './time.js';
import {visitorJourneyCapable,startVisitorJourney,advanceVisitorJourney,visitorJourneyLocation,waitVisitorJourney,applyVisitorJourneyDecision} from './visitor-journey.js';

type Contact=NonNullable<World['migration']>['contacts'][number];
const contact=(w:World,id:string)=>w.migration?.contacts.find(c=>c.id===id);
const person=(w:World,c:Contact)=>c.person??w.residents.find(r=>r.id===c.id);
export function dependentContacts(w:World,r:Resident){
 return (w.migration?.contacts??[]).filter(c=>{const p=person(w,c),age=p&&knownAgeYears(p.bornAt,w.minute);return p?.status==='alive'&&p.residency==='outside'&&p.guardianIds.includes(r.id)&&(age==null||age<18);});
}
function dependentsReady(w:World,r:Resident,c:Resident){
 const age=knownAgeYears(c.bornAt,w.minute);
 return visitorJourneyCapable(w,r)&&c.status==='alive'&&c.health>0&&age!==null&&age<6&&!c.refusesCare&&c.guardianIds.length===1&&c.guardianIds[0]===r.id;
}
export function hasDependentRations(w:World,r:Resident,count:number,through=w.minute){
 if((r.inventory.water??0)<count||(r.inventory.meal??0)<count)return false;
 return foodStockFresh(w,'person:'+r.id,'meal',count,through);
}
export function dependentFact(w:World,g:Resident,c:Resident,j:VisitorJourney,text:string){
 const event=emitLedgerEvent(w,{kind:'care',actors:[g.id,c.id],place:{...g.at},regionalLocation:{...g.regionalLocation!},text});
 j.eventIds.push(event.id);
 const cj=contact(w,c.id)?.journey?.staged;if(cj?.dependent?.assenting&&cj!==j)cj.eventIds.push(event.id);
 for(const actor of j.dependent?.assenting?[g,c]:[g])if(actor.status==='alive'&&actor.canExpress)actor.memories=[...actor.memories,{eventId:event.id,receivedAt:w.minute,source:'self' as const,text}].slice(-80);
}
export function feedDependentPair(w:World,g:Resident,c:Resident,j:VisitorJourney){
 const first=foodValue(w,'person:'+g.id,'meal'),second=foodValue(w,'person:'+g.id,'meal',2)-first;
 foodTransaction(w,()=>{g.inventory.meal!-=2;g.inventory.water!-=2;});
 g.hunger=Math.max(0,g.hunger-first);c.hunger=Math.max(0,c.hunger-second);g.revision++;c.revision++;
 j.dependent!.lastRationAt=w.minute;
 dependentFact(w,g,c,j,`${g.name}从自己的随身原粮取出两份餐食和两份清水，分别供自己和同行的${c.name}实际吃饮一份。`);
}
export function dependentVisitChoice(w:World,g:Resident,duration:number):FormalOpportunity|undefined{
 const own=contact(w,g.id),children=dependentContacts(w,g);
 if(!own||own.phase!=='offered'||own.journey||children.length!==1||g.pregnancy)return;
 const cc=children[0],c=person(w,cc);
 if(!c||cc.origin!==own.origin||cc.phase!=='home'||cc.journey||!dependentsReady(w,g,c))return;
 const portions=2*(Math.floor(duration/120)+2);
 if(!hasDependentRations(w,g,portions,w.minute+duration))return;
 return {id:'travel.child.'+c.id,label:`亲自抱送${c.name}从${own.origin}访谷。随身准备两人的${portions}份餐食和清水含到达余量，启程和每120分钟各吃饮一份。每段需另选，可同行折返。谷口不承诺住宿。`,action:{type:'travelWithChild',childId:c.id}};
}
export function beginDependentVisit(w:World,g:Resident,childId:string,duration:number):boolean{
 const choice=dependentVisitChoice(w,g,duration);
 if(choice?.action.type!=='travelWithChild'||choice.action.childId!==childId)return false;
 const gc=contact(w,g.id)!,cc=contact(w,childId)!,c=person(w,cc)!;
 for(const [actor,road] of [[g,gc],[c,cc]] as const){
  const j=startVisitorJourney(w,actor,road.origin,duration,undefined,{guardianId:g.id,childId,lastRationAt:w.minute});
  road.phase='travelling';road.lastChoice='travel';road.lastDecisionAt=w.minute;
  road.journey={leftAt:w.minute,arriveAt:w.minute+duration,nextCheckAt:w.minute+visitorStageMinutes(duration),blocked:false,staged:j};
 }
 const j=gc.journey!.staged!;
 dependentFact(w,g,c,j,`${g.name}按现有监护责任亲自带${c.name}从${gc.origin}探访，首段${j.stageRemaining}分钟；保留各自身份财产，接待与床位须另行到场核实。`);
 feedDependentPair(w,g,c,j);return true;
}
export function dependentVisitDecision(w:World,g:Resident,revision:number,d:ModelDecision){
 const j=ordinaryVisitorJourney(w,g),cc=j?.dependent&&contact(w,j.dependent.childId),c=cc&&person(w,cc);
 if(!j?.dependent||j.dependent.guardianId!==g.id||!c||!dependentsReady(w,g,c))return {ok:false,error:'同行监护、幼儿年龄或身体状况已变化'};
 const action=d.actions[0];
 if(action?.type==='visitorJourney'&&action.operation==='continue'&&j.direction==='valley'&&w.minute-j.dependent.lastRationAt>=120&&!hasDependentRations(w,g,4))
  return {ok:false,error:'已经到了补给时段，需要两人本餐及到达余量。可以实际折返。'};
 return applyVisitorJourneyDecision(w,g,revision,d);
}
export function advanceDependentVisits(w:World,enter:(c:Contact)=>void,canEnter:()=>boolean,rescues=new Set<string>()){
 const handled=new Set<string>();
 for(const gc of w.migration?.contacts??[]){
  if(rescues.has(gc.id))continue;
  const j=gc.journey?.staged,terms=j?.dependent;
  if(!terms||terms.assenting||terms.guardianId!==gc.id)continue;
  const cc=contact(w,terms.childId),cj=cc?.journey?.staged,g=person(w,gc),c=cc&&person(w,cc);
  handled.add(gc.id);handled.add(terms.childId);
  if(!g||!c||!cc||!cj||cj.routeId!==j.routeId||!dependentsReady(w,g,c)){
   if(g&&g.status==='dead'&&j.status!=='interrupted')advanceVisitorJourney(w,g,()=>{});
   else if(g&&j.status==='travelling')waitVisitorJourney(w,g,j,'监护或同行孩子的身体、年龄、意愿已变化，停在实际地点');
   if(cj){cj.updatedAt=w.minute;cj.status=c?.status==='dead'?'interrupted':'waiting';}continue;
  }
  if(j.status==='travelling'&&w.minute-terms.lastRationAt>=120){
   if(j.direction==='valley'&&!hasDependentRations(w,g,4)){waitVisitorJourney(w,g,j,'当前没有两人约定的餐食清水和到达余量，不能继续按原计划前进');cj.status='waiting';j.updatedAt=w.minute;continue;}
   if(hasDependentRations(w,g,2)){feedDependentPair(w,g,c,j);cj.dependent!.lastRationAt=w.minute;}
  }
  advanceVisitorJourney(w,g,()=>{
   if(!canEnter())return;
   cj.progress=0;visitorJourneyLocation(c,cj);
   dependentFact(w,g,c,j,`${g.name}与${c.name}已实际同到谷口，分别登记为访客，监护人仍须亲自安排食宿和照护。`);
   enter(gc);enter(cc);
  });
  if(g.residency!=='outside')continue;
  cj.progress=j.progress;cj.stageRemaining=j.stageRemaining;cj.direction=j.direction;cj.updatedAt=w.minute;cj.status=j.status;
  visitorJourneyLocation(c,cj);
  if(!gc.journey){cc.journey=null;cc.phase='home';cc.futureAt=w.minute+14*DAY;c.decisionDue=cc.futureAt;c.revision++;}
 }
 return handled;
}
