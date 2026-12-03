import type {DecisionContext,ModelDecision,World} from '../shared/types.js';
import {submitPlan} from '../world/engine.js';
import {knownAgeYears} from '../world/time.js';
import {applyOutsideDecision,outsideCandidate,outsideDecisionContext} from '../world/migration.js';
import {applyForeignDecision,foreignCandidates,foreignDecisionContext} from '../world/foreign-trade.js';
import {decisionChoices,decisionContext} from './decisions.js';
import {parseChoice,type ActionChoice} from './affordances.js';
import {frontierSocialTerms} from './frontier-social-rule.js';
import {foreignChoiceFields} from './foreign-opportunities.js';
import {waterRecoveryOnly} from '../world/water-support.js';

function selection(c:ActionChoice,context:DecisionContext){
 const {minute,season}=context;
 const a=c.action,data:Record<string,unknown>={choice:c.id,...frontierSocialTerms(c.action,context)};
 if(c.chooseDuration)data.minutes=a.type==='sleep'?180:15;
 if(c.chooseQuantity)data.quantity=1;
 if(a.type==='talk')data.text='〔规则示例问候〕你好，今天过得怎么样？';
 if(a.type==='economy'){
  for(const field of ['quantity','price','amount','maxTotal','minTotal'] as const)if(a[field]!==undefined)data[field]=a[field];
 }
 if(a.type==='household'){
  if(['create','deposit','withdraw','proposeGift'].includes(a.operation))Object.assign(data,{amount:a.amount,quantity:a.quantity});
  if(a.operation==='create')data.name=a.name;
  if(a.operation==='proposeGift')data.ownPercent=a.ownPercent;
 }
 if(a.type==='design'&&a.operation==='draw'&&a.kind==='tool')data.drawing={name:'溪岸细线竿',purpose:'在已知河岸钓鱼',tool:'rod',frame:'wood',fitting:'fiber',reinforcement:1};
 if(a.type==='design'&&a.operation==='draw'&&a.kind==='building')data.drawing={name:'河畔木作间',purpose:'在谷内备料和劳动',template:'workshop',width:5,height:4,roof:'blue',structure:'timber'};
 if(a.type==='foreignTrade')for(const field of foreignChoiceFields(a))data[field]=field==='price'?2:1;
 if(a.type==='lastWish'&&a.operation==='declare'){data.text=a.text??'记得共同生活的日子';if(a.beneficiaryId)data.amount=a.amount??0;}
 if(a.type==='socialAppointment'){
  if(a.operation==='offer')Object.assign(data,{startsIn:90,windowMinutes:30});
  if(a.operation==='wait')data.minutes=15;
 }
 if(a.type==='design'&&a.operation==='draw'&&a.kind==='prototype'){
  data.drawing={name:`溪边木挂架·${Math.floor(minute/1440)+1}日稿`,purpose:'〔规则示例图纸〕用自制木架晾晒自有鲜鱼',frame:'wood',mesh:'fiber',cover:'none',processes:['hang','airDry'],batchSize:2,trialMinutes:150};
 }
 if(a.type==='design'&&a.operation==='draw'&&a.kind==='storage'){
  data.drawing={name:`分格木箱·${Math.floor(minute/1440)+1}日稿`,purpose:'〔规则示例图纸〕在原桌台存取本人实际食物和种子',frame:'wood',joint:'fiber',dividers:1,processes:['support','store']};
 }
 if(a.type==='design'&&a.operation==='draw'&&a.kind==='irrigation'){
  data.drawing={name:`田边短导槽·${Math.floor(minute/1440)+1}日稿`,purpose:'〔规则示例图纸〕把自有桶水导入相邻的本人田地',frame:'wood',channel:'plank',binding:'fiber',processes:['support','guideWater']};
 }
 if(a.type==='culture'){
  if(a.operation==='propose')Object.assign(data,a.repeatOf
   ?{name:a.name,startsIn:a.startsIn,windowMinutes:a.windowMinutes,capacity:a.capacity}
   :{name:a.kind==='wedding'?'家人喜宴':a.kind==='memorial'?'家人追思':{spring:'春日看苗',summer:'夏日河畔会',autumn:'秋日晒种',winter:'冬日话家常'}[season],startsIn:180,windowMinutes:90,capacity:6});
  if(a.operation==='prepare'||a.operation==='attend')data.minutes=30;
  if(a.operation==='supply'||a.operation==='supplySponsored')data.quantity=1;
  if(a.operation==='practiceCustom')data.text='〔规则示例发言〕'+(a.text??'我想在这场聚会沿用曾学的做法。');
  if(a.operation==='open')data.text='〔规则示例发言〕大家到场了，我们开始吧。';
  if(a.operation==='speak')data.text='〔规则示例发言〕今天能在这里见面，我很高兴。';
 }
 return data;
}

/** A repeatable rule demonstration, with the same observation, parser and settlement as a resident plan. */
function choose(context:DecisionContext):ModelDecision|undefined {
 const choices=decisionChoices(context);
 if(!choices.length)return;
 const actor=context.actor;
 const start=(Math.floor(context.minute/15)+Array.from(actor.id).reduce((sum,ch)=>sum+ch.charCodeAt(0),0))%choices.length;
 const rotated=choices.slice(start).concat(choices.slice(0,start));
 // The parser numbers the final menu. Match disclosed directions by action and coordinates.
 const local=context.formal?.opportunities??[];
 const forWater=local.filter(c=>c.id==='move.known-spring'||c.id==='visit.water'||c.id.startsWith('waterSource.'));
 const forFood=local.filter(c=>c.id.startsWith('foodSource.inspect.')||c.id.startsWith('foodSource.heard.'));
 const matchesDirection=(a:ActionChoice['action'],options:typeof local)=>a.type==='move'&&options.some(o=>o.action.type==='move'&&o.action.to.x===a.to.x&&o.action.to.y===a.to.y);
 const drawingWork=local.some(c=>c.action.type==='design'&&['assemble','trial','publish','reviseRack','mountRack'].includes(c.action.operation));
 const dryingTime=context.weather!=='rain'&&context.minute%1440>=480&&context.minute%1440<=840;
 const priority=(c:ActionChoice)=>{
  const a=c.action,s=context.frontierSupply;
  if(a.type==='waterRescue'&&['climb','pull','ask'].includes(a.operation))return a.operation==='ask'?-1:-2;
  if(a.type==='waterSupply'&&(a.operation==='confirmRecoveryDrink'||a.operation==='assistDrink'&&a.confirmationId))return 1;
  if(actor.hunger>=55&&a.type==='eat')return 0;
  if(actor.energy<=35&&a.type==='sleep')return 1;
  if(!s)return 15;
  if(a.type==='waterSupply'&&a.operation==='serveCarriedChild')return 2;
  if((context.frontierThirst??0)>=50&&a.type==='waterSupply'&&['drinkCarried','drink','drinkPublic'].includes(a.operation))return 3;
  if(s.lowestWaterReserve){
   if(a.type==='gather'&&forWater.some(c=>c.action.type==='gather'&&c.action.resourceId===a.resourceId))return 4;
   if(matchesDirection(a,forWater))return 5;
  }
  if(a.type==='harvest')return 6;
  if(context.formal?.foodCoverage?.lowFood){
   if(a.type==='gather'&&context.resources.some(p=>p.id===a.resourceId&&p.kind==='bush')||a.type==='commons'&&a.operation==='takeFood')return 7;
   if(matchesDirection(a,forFood))return 8;
  }
  if(a.type==='production'&&a.operation==='plantCrop'&&a.fieldPlan)return 9;
  if(a.type==='production'&&a.operation==='collectCultivar'&&a.fieldPlan?.every(t=>!t.replace))return 10;
  if(actor.hunger<35&&actor.energy>=70&&(context.frontierThirst??0)<50){
   if(a.type==='design'&&['publish','mountRack','reviseRack','study'].includes(a.operation)||
      a.type==='civic'&&a.operation==='propose'&&a.measure.kind==='installRack')return 11;
   if(a.type==='design'&&a.operation==='trial'&&dryingTime)return 12;
   if(a.type==='design'&&a.operation==='assemble'&&(a.prototypeId||!local.some(c=>c.action.type==='design'&&c.action.operation==='trial'&&c.action.designId===a.designId)))return 13;
   if(a.type==='design'&&a.operation==='draw'&&a.kind==='prototype'&&!drawingWork&&(actor.inventory.wood??0)>=4&&(actor.inventory.fiber??0)>=2)return 14;
  }
  return 15;
 };
 rotated.sort((a,b)=>priority(a)-priority(b));
 for(const choice of rotated){
  // The local driver has one authored reflection per focus. A resident already pursuing it can choose another activity.
  const candidate=choice.action;
  if(candidate.type==='waterRescue'&&candidate.operation==='refuse'||context.formal?.waterRecoveryOnly&&candidate.type==='waterSupply'&&candidate.operation==='revokeAssist')continue;
  if(candidate.type==='agency'&&candidate.operation==='reflect'&&actor.agency?.goals.some(g=>g.status==='active'&&g.focus===candidate.focus))continue;
  let result:ModelDecision;
  try{result=parseChoice(JSON.stringify(selection(choice,context)),choices);}
  catch{continue;} // An authored proposal or drawing may require terms this driver cannot supply.
  return {...result,intention:'本地规则 · '+result.intention};
 }
}

export function advanceFrontierRuleDecisions(w:World):void {
 for(const r of w.residents){
  if(r.status!=='alive'||r.residency==='outside'||(!(r.canDecide&&r.canExpress)&&!waterRecoveryOnly(w,r))||r.plan||r.activity||r.decisionDue>w.minute)continue;
  const age=knownAgeYears(r.bornAt,w.minute);
  if(age!==null&&age<6)continue;
  const result=choose(decisionContext(w,r));
  if(!result)continue;
  const accepted=submitPlan(w,{id:`${w.id}:rules:${r.id}:${r.revision}:${w.minute}`,actorId:r.id,actorRevision:r.revision,
   createdAt:w.minute,definition:w.activeDefinitions['action/routine']??'action/routine@1',...result});
  if(!accepted.ok)r.lastFailure=accepted.error??null;
 }
 // One guardian's reply can settle another traveller's only pending choice in this same minute.
 const dueOutsideIds=outsideCandidate(w).map(r=>r.id);
 for(const id of dueOutsideIds){
  const [r]=outsideCandidate(w,id);
  if(!r)continue;
  const decision=choose(outsideDecisionContext(w,r));
  if(decision)applyOutsideDecision(w,r.id,r.revision,decision);
 }
 for(const r of foreignCandidates(w)){
  const decision=choose(foreignDecisionContext(w,r));
  if(decision)applyForeignDecision(w,r.id,r.revision,decision);
 }
}
