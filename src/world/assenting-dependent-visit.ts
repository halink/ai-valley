import type {DecisionContext,FormalOpportunity,ModelDecision,Resident,World} from '../shared/types.js';
import {ordinaryVisitorJourney,visitorStageMinutes,type VisitorJourney} from '../shared/visitor-journey.js';
import {dependentContacts,dependentFact,feedDependentPair,hasDependentRations} from './dependent-visit.js';
import {movementRate} from './health.js';
import {emitLedgerEvent} from './events.js';
import {DAY,calendar,knownAgeYears} from './time.js';
import {startVisitorJourney,advanceVisitorJourney,visitorJourneyContext,visitorJourneyLocation,waitVisitorJourney} from './visitor-journey.js';

type Road=NonNullable<World['migration']>['contacts'][number];
const road=(w:World,id:string)=>w.migration?.contacts.find(c=>c.id===id);
const resident=(w:World,c:Road)=>c.person??w.residents.find(r=>r.id===c.id);
function age(w:World,r:Resident){return knownAgeYears(r.bornAt,w.minute)??-1;}
function able(w:World,r:Resident){return r.status==='alive'&&r.health>0&&r.residency==='outside'&&r.canExpress&&r.canDecide&&movementRate(w,r)>0;}
function eligible(w:World,g:Resident,c:Resident){return age(w,g)>=18&&able(w,g)&&age(w,c)>=6&&age(w,c)<18&&able(w,c)&&!c.refusesCare&&c.guardianIds.length===1&&c.guardianIds[0]===g.id;}
function family(w:World,g:Resident){
 const gc=road(w,g.id),children=dependentContacts(w,g),cc=children.length===1?children[0]:undefined,c=cc&&resident(w,cc);
 if(!gc||!cc||!c||g.pregnancy||gc.origin!==cc.origin||gc.phase!=='offered'||gc.journey||cc.journey||cc.phase!=='home'||!eligible(w,g,c))return;
 return {gc,cc,c};
}
function supplies(w:World,g:Resident,c:Resident,duration:number){
 const minutes=duration/Math.min(movementRate(w,g),movementRate(w,c)),amount=2*(Math.floor(minutes/120)+2);
 return amount<=Number.MAX_SAFE_INTEGER&&hasDependentRations(w,g,amount,w.minute+minutes)?amount:0;
}
export function youthVisitChoice(w:World,g:Resident,duration:number):FormalOpportunity|undefined {
 const f=family(w,g);if(!f||f.cc.childVisitOffer&&f.cc.childVisitOffer.expiresAt>w.minute)return;
 const amount=supplies(w,g,f.c,duration);if(!amount)return;
 return {id:'travel.child-assent.'+f.c.id,label:'向'+f.c.name+'提出共同访谷，按较慢者步速准备共'+amount+'份餐食和清水，由本人供给。孩子在120分钟内自行选择，只有双方同意才走首段。',action:{type:'travelWithChild',childId:f.c.id}};
}
function originFact(w:World,g:Resident,c:Resident,origin:string,duration:number,text:string){
 const ev=emitLedgerEvent(w,{kind:'care',actors:[g.id,c.id],place:{x:-1,y:-1},regionalLocation:{routeId:'regional-home:'+origin,origin,progress:duration,duration},text});
 for(const p of [g,c])if(p.status==='alive'&&p.canExpress)p.memories=[...p.memories,{eventId:ev.id,receivedAt:w.minute,source:'self' as const,text}].slice(-80);
}
export function proposeYouthVisit(w:World,g:Resident,childId:string,duration:number){
 const f=family(w,g);if(!f||f.c.id!==childId||!youthVisitChoice(w,g,duration))return false;
 f.cc.childVisitOffer={id:'child-visit:'+g.id+':'+g.revision+':'+w.minute,guardianId:g.id,childId,duration,postedAt:w.minute,expiresAt:w.minute+120};
 g.decisionDue=w.minute+60;f.c.decisionDue=w.minute;g.revision++;f.c.revision++;
 originFact(w,g,f.c,f.gc.origin,duration,g.name+'在'+f.gc.origin+'当面向'+f.c.name+'提出同行。孩子须本人答复，双方尚未启程。');return true;
}
export function youthOffer(w:World,c:Resident){
 const cc=road(w,c.id),offer=cc?.childVisitOffer,gc=offer&&road(w,offer.guardianId),g=gc&&resident(w,gc);
 if(!cc||!offer||!gc||!g||offer.childId!==c.id||cc.journey||gc.journey||cc.phase!=='home'||gc.phase!=='offered'||offer.expiresAt<=w.minute||!c.canDecide||!c.canExpress||c.status!=='alive'||c.residency!=='outside')return;
 return {cc,gc,g,offer};
}
export function youthReplyContext(w:World,c:Resident):DecisionContext{
 const {g,cc,offer}=youthOffer(w,c)!;
 const choices:FormalOpportunity[]=[{id:'child-visit.decline.'+offer.id,label:'本人谢绝与'+g.name+'本次访谷，留在原居地。',action:{type:'replyChildVisit',offerId:offer.id,accept:false}}];
 if(eligible(w,g,c)&&supplies(w,g,c,offer.duration))choices.push({id:'child-visit.accept.'+offer.id,label:'本人同意与'+g.name+'走首段；下段须再分别答复，可在行路中停下。',action:{type:'replyChildVisit',offerId:offer.id,accept:true}});
 return {actor:{id:c.id,name:c.name,traits:c.traits,hunger:c.hunger,energy:c.energy,health:c.health,inventory:{...c.inventory},skills:c.skills,intention:c.intention,at:{...c.at},homeId:c.homeId,lastFailure:c.lastFailure},outside:{origin:cc.origin,notice:'现任监护人'+g.name+'打算一同访谷，原路约'+offer.duration+'分钟基准路程，由监护人携带二人粮水。抵达后仍要自行决定是否借宿。提议在第'+offer.expiresAt+'分钟到期。',choices},minute:w.minute,season:calendar(w.minute).season,weather:w.weather,bounds:{width:w.map.width,height:w.map.height},people:[],buildings:[],resources:[],plots:[],offers:[],proposals:[],knownLand:[],memories:c.memories.slice(-4)};
}
export function pendingYouthOffer(w:World,g:Resident){
 return w.migration?.contacts.find(cc=>cc.childVisitOffer?.guardianId===g.id&&cc.childVisitOffer.expiresAt>w.minute)?.childVisitOffer;
}
export function withdrawYouthOffer(w:World,g:Resident){
 for(const cc of w.migration?.contacts??[])if(cc.childVisitOffer?.guardianId===g.id){const duration=cc.childVisitOffer.duration;delete cc.childVisitOffer;const c=resident(w,cc);if(c){c.revision++;originFact(w,g,c,cc.origin,duration,g.name+'撤回本次一起访谷的提议，两人保留原有身份与物资。');}}
}
export function replyYouthVisit(w:World,c:Resident,revision:number,d:ModelDecision,canDepart:(g:Resident)=>string|null){
 const f=youthOffer(w,c),a=d.actions[0];if(!f||c.revision!==revision||d.actions.length!==1||a?.type!=='replyChildVisit'||a.offerId!==f.offer.id||typeof a.accept!=='boolean')return {ok:false,error:'本人的同行提议已经变化或过期'};
 const {g,cc,gc,offer}=f;
 if(a.accept){const error=canDepart(g);if(error||!family(w,g)||!eligible(w,g,c)||!supplies(w,g,c,offer.duration))return {ok:false,error:error??'双方监护、步速或实际粮水已经变化'};}
 c.intention=d.intention.slice(0,160);c.lastDecisionAt=w.minute;c.revision++;g.revision++;w.revision++;delete cc.childVisitOffer;
 if(!a.accept){
  gc.phase='home';gc.futureAt=w.minute+14*DAY;g.decisionDue=gc.futureAt;cc.lastChoice='stay';cc.lastDecisionAt=w.minute;
  originFact(w,g,c,cc.origin,offer.duration,c.name+'亲自谢绝本次访谷，仍与'+g.name+'在原居地。');return {ok:true};
 }
 for(const [p,rc]of [[g,gc],[c,cc]] as const){const j=startVisitorJourney(w,p,rc.origin,offer.duration,undefined,{guardianId:g.id,childId:c.id,lastRationAt:w.minute,assenting:true});
  rc.phase='travelling';rc.lastChoice='travel';rc.lastDecisionAt=w.minute;rc.journey={leftAt:w.minute,arriveAt:w.minute+offer.duration,nextCheckAt:w.minute+j.stageRemaining,blocked:false,staged:j};j.dependent!.checkAt=w.minute+j.stageRemaining/2;
 }
 const j=gc.journey!.staged!;dependentFact(w,g,c,j,c.name+'与'+g.name+'分别确认首段同行，依两人较慢速度同地行走。');feedDependentPair(w,g,c,j);return {ok:true};
}
function pair(w:World,r:Resident){
 const j=road(w,r.id)?.journey?.staged,t=j?.dependent;
 if(!j||!t?.assenting)return;
 const gc=road(w,t.guardianId),cc=road(w,t.childId),g=gc&&resident(w,gc),c=cc&&resident(w,cc),gj=gc?.journey?.staged,cj=cc?.journey?.staged;
 if(!gc||!cc||!g||!c||!gj||!cj||!cj.dependent?.assenting||gj.routeId!==cj.routeId||gj.progress!==cj.progress||gj.direction!==cj.direction)return;
 return {g,c,gc,cc,gj,cj,j,other:r.id===g.id?cj:gj};
}
export function youthStageCandidate(w:World,r:Resident){
 const f=pair(w,r);if(!f||!r.canExpress||!r.canDecide||r.status!=='alive'||r.residency!=='outside')return false;
 const j=f.j;return j.status==='travelling'&&j.dependent!.checkAt!==undefined&&j.dependent!.checkAt<=w.minute||j.status==='waiting'&&(r.decisionDue<=w.minute||j.dependent!.ready&&j.dependent!.checkAt!==undefined&&j.dependent!.checkAt<=w.minute);
}
export function youthStageContext(w:World,r:Resident){
 const f=pair(w,r)!,j=f.j,ctx=visitorJourneyContext(w,r),choices:FormalOpportunity[]=[],push=(op:'stopPair'|'keepWalking'|'continue'|'turnBack',label:string,minutes?:number)=>choices.push({id:'dependents.'+op+'.'+j.id,label,action:{type:'visitorJourney',journeyId:j.id,operation:op,...(minutes?{minutes}:{})}});
 push('stopPair','本人要求双方在实际位置停下，撤回尚未使用的本段同意。');
 if(j.status==='travelling')push('keepWalking','按本人已经同意的本段继续走，不能延长本段。');
 else if(j.dependent!.ready&&j.dependent!.ready.expiresAt>w.minute)push('keepWalking','本人保留已经给出的本段同意，原期限不延长。');
 else if(eligible(w,f.g,f.c)){
  const minutes=visitorStageMinutes(j.duration);
  if(j.direction==='home'||w.minute-j.dependent!.lastRationAt<120||hasDependentRations(w,f.g,4))push('continue','本人同意沿现在方向再走至多'+minutes+'分钟，对方也须在30分钟内同意同方向。',minutes);
  if(j.direction==='valley')push('turnBack','本人提出共同折返，双方另行同意后按实走距离返回原居地。',minutes);
 }
 ctx.outside!.choices=choices;ctx.outside!.notice+=' 同行人为'+(f.g.id===r.id?f.c.name:f.g.name)+'。同段须两人各自确认。要求停下或拒绝时都留在实际位置。';return ctx;
}
function stopPair(w:World,f:NonNullable<ReturnType<typeof pair>>,reason:string){
 for(const [p,j]of [[f.g,f.gj],[f.c,f.cj]] as const){delete j.dependent!.ready;delete j.dependent!.checkAt;j.updatedAt=w.minute;if(j.status!=='interrupted')waitVisitorJourney(w,p,j,reason);}
}
export function applyYouthStage(w:World,r:Resident,revision:number,d:ModelDecision){
 const f=pair(w,r),a=d.actions[0];
 const withdrawing=!!f&&a?.type==='visitorJourney'&&a.operation==='stopPair'&&r.status==='alive'&&r.canDecide&&r.canExpress&&(f.j.status==='travelling'||f.j.status==='waiting'&&!!f.j.dependent?.ready);
 if(!f||(!youthStageCandidate(w,r)&&!withdrawing)||revision!==r.revision||d.actions.length!==1||a?.type!=='visitorJourney'||a.journeyId!==f.j.id)return {ok:false,error:'同行段落或本人的选择时点已变化'};
 const choice=youthStageContext(w,r).outside!.choices.find(c=>c.action.type==='visitorJourney'&&c.action.operation===a.operation&&c.action.minutes===a.minutes);
 if(!choice)return {ok:false,error:'本段不能独行或替对方决定方向和时长'};
 const {j,other}=f;r.intention=d.intention.slice(0,160);r.lastDecisionAt=w.minute;r.revision++;w.revision++;
 if(a.operation==='keepWalking'){delete j.dependent!.checkAt;return {ok:true};}
 if(a.operation==='stopPair'){stopPair(w,f,r.name+'本人要求停止本段，撤回尚未用的同行同意');r.decisionDue=w.minute+30;return {ok:true};}
 const direction=a.operation==='turnBack'?'home':j.direction,minutes=a.minutes!;
 j.dependent!.ready={direction,minutes,expiresAt:w.minute+30};j.dependent!.checkAt=w.minute+15;r.decisionDue=w.minute+30;
 dependentFact(w,f.g,f.c,f.gj,r.name+'同意向'+(direction==='home'?'原居地':'谷口')+'再走至多'+minutes+'分钟，答复只保留30分钟。');
 const m=other.dependent!.ready;if(!m||m.expiresAt<=w.minute||m.direction!==direction)return {ok:true};
 for(const [p,v,rc]of [[f.g,f.gj,f.gc],[f.c,f.cj,f.cc]] as const){const span=Math.min(minutes,m.minutes);delete v.dependent!.ready;v.status='travelling';v.direction=direction;v.stageRemaining=span;v.updatedAt=w.minute;v.reason=null;v.dependent!.checkAt=w.minute+span/2;rc.phase='travelling';p.decisionDue=w.minute+span;rc.journey!.nextCheckAt=p.decisionDue;p.revision++;}
 dependentFact(w,f.g,f.c,f.gj,'双方分别同意同方向，开始已确认的下一段。');return {ok:true};
}
export function advanceYouthVisits(w:World,enter:(c:Road)=>void,canEnter:()=>boolean,rescues=new Set<string>()){
 const handled=new Set<string>();
 for(const gc of w.migration?.contacts??[]){
  if(rescues.has(gc.id))continue;
  const j=gc.journey?.staged,t=j?.dependent;if(!j||!t?.assenting)continue;
  handled.add(gc.id);if(t.guardianId!==gc.id)continue;
  const g=resident(w,gc),f=g&&pair(w,g);if(!f)continue;const {cc,c,cj}=f;handled.add(c.id);
  if(!eligible(w,g,c)){
   if(j.status==='travelling'||cj.status==='travelling'||j.dependent?.ready||cj.dependent?.ready)stopPair(w,f,'监护、表达或实际步行能力变化，双方留在原址，恢复后须重新决定');
   for(const [p,v]of [[g,j],[c,cj]] as const)if(p.status==='dead'&&v.status!=='interrupted'){v.status='interrupted';v.reason='本人在驿路原址离世';p.decisionDue=Number.MAX_SAFE_INTEGER;}
   continue;
  }
  if(j.status!=='travelling'||cj.status!=='travelling')continue;
  if(w.minute-t.lastRationAt>=120){
   if(j.direction==='valley'&&!hasDependentRations(w,g,4)){stopPair(w,f,'监护人原有粮水不足本餐与到达余量，须另行决定');continue;}
   if(hasDependentRations(w,g,2)){feedDependentPair(w,g,c,j);cj.dependent!.lastRationAt=w.minute;}
  }
  advanceVisitorJourney(w,g,()=>{
   if(!canEnter())return;cj.progress=0;visitorJourneyLocation(c,cj);
   dependentFact(w,g,c,j,g.name+'与'+c.name+'同到谷口，各自登记为访客，住宿还须各自选择。');enter(gc);enter(cc);
  },movementRate(w,c));
  if(g.residency!=='outside')continue;
  cj.direction=j.direction;cj.progress=j.progress;cj.stageRemaining=j.stageRemaining;cj.updatedAt=w.minute;visitorJourneyLocation(c,cj);
  if(gc.journey?.staged?.status==='waiting'){waitVisitorJourney(w,c,cj,'本段止步，下一段或折返须两人分别决定');delete t.checkAt;delete cj.dependent!.checkAt;}
  if(!gc.journey){cj.status='returned';cc.phase='home';cc.journey=null;cc.futureAt=w.minute+14*DAY;c.decisionDue=cc.futureAt;c.revision++;}
 }
 return handled;
}
