import type {FormalOpportunity,Resident,World} from '../shared/types.js';
import type {InfantEstatePetition as Petition,InfantEstateAction as Decision} from '../shared/infant-estate.js';
import type {ForeignShipment} from '../shared/foreign-trade.js';
import {DAY,knownAgeYears} from './time.js';
import {coLocated} from './proximity.js';
import {distance,same} from './navigation.js';
import {canObserve,deathProof} from './knowledge.js';
import {estateHeirs} from './production.js';
import {canFundInfantRepair,openInfantRepair} from './protected-custody.js';
import {custodyReviewQualification,independentCustodyExaminer,independentCustodyParties} from './custody-appeal.js';
import {childHelpAtOrigin} from './child-help-mail.js';
import {knownStationDuration} from './migration.js';
import {emitEvent,emitLedgerEvent} from './events.js';

const all=(w:World)=>w.infantEstatePetitions??[];
const local=(w:World,id:string)=>w.residents.find(r=>r.id===id);
const adult=(w:World,r:Resident|undefined):r is Resident=>!!r&&r.status==='alive'&&r.health>0&&r.canDecide&&r.canExpress&&(knownAgeYears(r.bornAt,w.minute)??-1)>=18;
const eligibleChild=(w:World,r:Resident|undefined):r is Resident=>{
 const age=r&&knownAgeYears(r.bornAt,w.minute);
 return !!r&&r.status==='alive'&&r.residency!=='outside'&&age!=null&&age<6&&!r.canExpress&&!r.refusesCare;
};
const open=(p:Petition)=>!['active','expired','withdrawn','refused'].includes(p.status);
const lookup=(w:World,id:string)=>all(w).find(q=>q.id===id);
const site=(p:Petition,r:Resident)=>r.residency!=='outside'&&!r.inside&&distance(r.at,p.site)<=1;
const independentParties=(w:World,p:Petition)=>[p.child,p.applicant,p.worker,p.estate,...p.proofs.map(f=>f.personId),...estateHeirs(w,p.estate)];
function witnessProofs(w:World,r:Resident,child:Resident,estate:string){
 const family=child.guardianIds.length?child.guardianIds:[...child.parents,...(child.adoptiveParents??[])];
 if(!family.length)return;
 const proofs=[];
 for(const id of new Set([...family,estate])){
  const d=deathProof(w,r,id,true);
  if(local(w,id)?.status!=='dead'||!d||d.kind!=='death'||d.actors[0]!==id||!d.witnesses.includes(r.id))return;
  proofs.push({personId:id,eventId:d.id});
 }
 return proofs;
}
function originalFacts(w:World,p:Petition){
 const child=local(w,p.child),applicant=local(w,p.applicant),b=w.buildings.find(b=>b.id===p.home);
 if(!eligibleChild(w,child)||!adult(w,applicant)||!b||!same(b.door,p.site)||!b.residents.includes(child.id)||child.homeId!==p.home)return false;
 const proof=witnessProofs(w,applicant,child,p.estate);
 return !!proof&&proof.length===p.proofs.length&&proof.every(d=>p.proofs.some(k=>k.personId===d.personId&&k.eventId===d.eventId));
}
export function infantGrantValid(w:World,id:string){
 const p=lookup(w,id),worker=p&&local(w,p.worker),q=p?.reviewer&&local(w,p.reviewer);
 if(!p||!q||!adult(w,worker)||!originalFacts(w,p)||!sealed(w,p)||p.cost!==3||p.ends!==p.createdAt+3*DAY||w.minute>=p.ends)return false;
 const signedAtPost=(id:string|undefined)=>!!id&&p.history.some(f=>f.id===id)&&w.events.some(e=>e.id===id&&e.infantEstate===p.id&&e.actors[0]===q.id&&e.observerOnly&&e.regionalLocation?.origin===p.station&&e.regionalLocation.progress===e.regionalLocation.duration);
 if(!signedAtPost(p.examined)||!signedAtPost(p.signature)||!signedAtPost(p.returnFact))return false;
 const beneficiaries=[p.child,p.estate,...p.proofs.map(d=>d.personId),...estateHeirs(w,p.estate)];
 return independentCustodyExaminer(w,q,independentParties(w,p))&&!!custodyReviewQualification(w,q)
  &&independentCustodyExaminer(w,local(w,p.applicant)!,[...beneficiaries,p.worker])&&independentCustodyExaminer(w,worker,[...beneficiaries,p.applicant]);
}
function file(w:World,r:Resident,a:Extract<Decision,{operation:'file'}>){
 const p=local(w,a.child),worker=local(w,a.worker),b=w.buildings.find(b=>b.id===a.home);
 if(a.sequence!==all(w).length+1||!w.frontierSeasons||!adult(w,r)||!canObserve(w,r)||!eligibleChild(w,p)||!adult(w,worker)||!canObserve(w,worker)||worker.id===r.id||!b||b.ownerId!==a.estate||p.homeId!==b.id||
  !coLocated(w,p,worker,2)||!coLocated(w,p,r,2)||!coLocated(w,worker,r,2)||p.inside||r.inside||distance(r.at,b.door)>1||distance(p.at,b.door)>1||distance(worker.at,b.door)>1)return;
 const proofs=witnessProofs(w,r,p,a.estate),parties=[p.id,a.estate,...(proofs??[]).map(d=>d.personId),...estateHeirs(w,a.estate)];
 if(!proofs||!independentCustodyExaminer(w,r,[...parties,worker.id])||!independentCustodyExaminer(w,worker,[...parties,r.id])||!canFundInfantRepair(w,p,a.estate,b.id)||all(w).some(t=>open(t)&&t.child===p.id&&t.estate===a.estate&&t.ends>w.minute))return;
 return {id:'infant-estate:'+w.id+':'+(all(w).length+1),child:p.id,estate:a.estate,applicant:r.id,worker:worker.id,home:b.id,site:{...b.door},station:'西岭驿',proofs,createdAt:w.minute,ends:w.minute+3*DAY,cost:3,status:'filed',history:[]} satisfies Petition;
}
function record(w:World,p:Petition,r:Resident|undefined,text:string){
 const duration=r?.residency==='outside'&&childHelpAtOrigin(w,r,p.station)?knownStationDuration(w,p.station):null;
 const reached=r?.regionalLocation??(duration===null?undefined:{routeId:'station:'+p.station,origin:p.station,progress:duration,duration});
 const data={kind:'production' as const,actors:r?[r.id]:[],place:r&&r.residency!=='outside'?{...r.at}:{x:-1,y:-1},infantEstate:p.id,text,
  ...(r?.residency==='outside'&&reached?{regionalLocation:{...reached}}:{})};
 const e=r&&r.residency!=='outside'?emitEvent(w,data):emitLedgerEvent(w,data);p.history.push({id:e.id,at:e.at,text:e.text});
 if(r?.residency==='outside'){r.memories.push({eventId:e.id,receivedAt:w.minute,source:'self',text});if(r.memories.length>80)r.memories.shift();r.revision++;r.decisionDue=w.minute;}
 return e.id;
}
const qualifiedAtPost=(w:World,p:Petition,r:Resident)=>childHelpAtOrigin(w,r,p.station)&&independentCustodyParties(w,r,independentParties(w,p))&&custodyReviewQualification(w,r);
function sealed(w:World,p:Petition){
 const s=w.foreignTrade?.shipments.find(s=>s.id===p.shipment),m=s&&w.foreignTrade?.merchants.find(m=>m.id===s.merchantId);
 return !!s&&s.side==='export'&&m?.origin===p.station&&p.history.some(f=>f.id===p.workerFact)&&w.events.some(e=>e.id===p.workerFact&&e.infantEstate===p.id&&e.actors[0]===p.worker&&e.witnesses.includes(p.applicant))&&p.proofs.length>0&&p.proofs.every(f=>w.events.some(e=>e.id===f.eventId&&e.kind==='death'&&e.actors[0]===f.personId&&e.witnesses.includes(p.applicant)));
}
function outsideOps(w:World,r:Resident,p:Petition):Decision['operation'][]{
 if(w.minute>=p.ends||!['atPost','examined','signed'].includes(p.status)||!qualifiedAtPost(w,p,r)||!sealed(w,p))return [];
 if(p.status==='atPost')return ['inspect','decline'];
 if(r.id!==p.reviewer)return [];
 return p.status==='examined'?['sign','decline']:['visit'];
}
export function infantEstateRemote(w:World,r:Resident){return all(w).some(p=>outsideOps(w,r,p).length>0);}
export function infantEstateChoices(w:World,r:Resident):FormalOpportunity[]{
 if(!w.frontierSeasons||!adult(w,r))return [];
 const out:FormalOpportunity[]=[];
 function add(a:Decision,label:string){out.push({id:'infant-estate.'+a.operation+'.'+('petition'in a?a.petition:[a.estate,a.child,a.worker].join('.')),label,action:a});}
 if(r.residency!=='outside'&&!r.inside){
  for(const b of w.buildings.filter(b=>b.kind==='home'&&b.condition>0&&b.condition<=80&&distance(r.at,b.door)<=1)){
   for(const id of b.residents){const child=local(w,id);if(!eligibleChild(w,child)||!b.ownerId)continue;
    for(const worker of w.residents){if(worker===r||!adult(w,worker)||!coLocated(w,r,worker,2))continue;
     const a:Decision={type:'infantEstate',operation:'file',sequence:all(w).length+1,child:id,estate:b.ownerId,home:b.id,worker:worker.id};
     if(file(w,r,a))add(a,'出示本人亲见的死亡原件，替'+child.name+'提请一次修护'+b.name+'，请'+worker.name+'实做，报销至多3钱；送西岭驿独立复核');
    }
   }
  }
 }
 for(const p of all(w)){
  if(!open(p)||w.minute>=p.ends)continue;
  const name=local(w,p.child)?.name??'原幼儿',home=w.buildings.find(b=>b.id===p.home)?.name??'原宅';
  const op=(operation:Exclude<Decision['operation'],'file'>,label:string)=>add({type:'infantEstate',operation,petition:p.id},label);
  if(r.residency==='outside'){
   for(const choice of outsideOps(w,r,p)){
    if(choice==='inspect')op(choice,'在西岭驿亲查'+name+'的原宅修护卷：'+home+'、'+p.proofs.length+'份死亡原件、原劳动者署名和3钱上限');
    if(choice==='sign')op(choice,'按已查原件签认'+name+'名下一次修屋，回原址交卷前不得支款');
    if(choice==='decline')op(choice,'谢绝在西岭驿为这份幼儿修护卷签字');
    if(choice==='visit')op(choice,'亲带已签原卷分段访谷，再到原址交给劳动者');
   }
   continue;
  }
  const child=local(w,p.child),worker=local(w,p.worker),applicant=local(w,p.applicant);
  if(r.id===p.applicant&&p.status==='accepted'&&(w.foreignTrade?.knownStationIds.includes(r.id)||!r.inside&&distance(r.at,w.map.entrance)<=2))op('post','带原封卷去谷口，托下一趟西岭驿既有外运实送');
  if([p.applicant,p.worker].includes(r.id))op('withdraw','撤回本人在这份单项修护中的参与');
  if(p.status==='filed'&&worker===r&&child&&applicant&&site(p,r)&&coLocated(w,r,child,2)&&coLocated(w,r,applicant,2)&&originalFacts(w,p))op('accept','本人在原址另签自备2木1石、60分钟修护，完工只报销3钱');
  if(p.status==='signed'&&p.returnFact&&p.reviewer===r.id&&r.residency==='visitor'&&r.canDecide)op('deliver','持西岭驿签妥原卷到'+home+'门口，亲手交给具名劳动者');
 }
 return out;
}
export function advanceInfantEstatePetitions(w:World){
 for(const p of all(w))if(open(p)&&w.minute>=p.ends){p.status='expired';record(w,p,undefined,'三日原期限届满，未办结的单项修护申请停止，原屋与现金仍归原受保护份额。');}
}
export function infantEstateTarget(w:World,r:Resident,a:Decision){
 const allowed=infantEstateChoices(w,r).some(row=>{const b=row.action;return b.type==='infantEstate'&&b.operation===a.operation&&(a.operation==='file'?b.operation==='file'&&b.sequence===a.sequence&&b.home===a.home&&b.worker===a.worker&&b.child===a.child&&b.estate===a.estate:'petition'in b&&a.petition===b.petition);});
 const p='petition'in a?lookup(w,a.petition):undefined;
 return {target:{...(a.operation==='post'?w.map.entrance:a.operation==='deliver'&&p?p.site:r.at)},duration:a.operation==='deliver'?5:3,error:allowed?undefined:'原件、当事人或这份限额申请已变化'};
}
export function completeInfantEstate(w:World,r:Resident,a:Decision):string|null{
 const err=infantEstateTarget(w,r,a).error;if(err)return err;
 if(a.operation==='file'){
  const p=file(w,r,a)!;(w.infantEstatePetitions??=[]).push(p);record(w,p,r,r.name+'亲自提请对'+local(w,p.child)!.name+'使用的原宅作一次修护，出示原死亡凭证 '+p.proofs.map(f=>f.eventId).join('、')+'，劳动者'+local(w,p.worker)!.name+'须另签。幼儿未签字，原现金份额最多支3钱。');return null;
 }
 const p=lookup(w,a.petition)!;
 switch(a.operation){
 case 'accept':p.status='accepted';p.workerFact=record(w,p,r,r.name+'在受损原宅旁核实实物，签认只做一次修护，自备2木1石、60分钟、完工报销3钱。');break;
 case 'withdraw':p.status='withdrawn';record(w,p,r,r.name+'撤回本人参与，原份额仍受保全。');break;
 case 'post':if(r.inside||!same(r.at,w.map.entrance))return '须亲到原谷口交封';p.status='posted';record(w,p,r,r.name+'将原死亡凭证、原宅地址与劳动者签字的卷宗交到谷口，等候西岭驿外运。');break;
 case 'inspect':p.status='examined';p.reviewer=r.id;p.qualification=custodyReviewQualification(w,r);p.examined=record(w,p,r,r.name+'在西岭驿逐项查验'+p.proofs.map(f=>f.eventId).join('、')+'、原宅及劳动者回执 '+p.workerFact+'。复核资历：'+p.qualification+'。尚未签署。');break;
 case 'sign':p.status='signed';p.signature=record(w,p,r,r.name+'在西岭驿签妥同一份额、同一房屋、一次修护和3钱上限的原卷，须本人送至原址。');break;
 case 'decline':p.status='refused';p.reviewer=r.id;record(w,p,r,r.name+'在西岭驿谢绝这份修护复核，未授予用款权限。');break;
 case 'deliver':{
  const child=local(w,p.child),worker=local(w,p.worker);
  if(!child||!worker||!same(r.at,p.site)||r.inside||!site(p,worker)||!coLocated(w,r,worker,2)||!infantGrantValid(w,p.id)||!canFundInfantRepair(w,child,p.estate,p.home))return '原宅现场无人接卷，或凭证、预算、实际需要、权属或独立资格已变化';
  const mandate=openInfantRepair(w,p);p.mandate=mandate.id;p.status='active';record(w,p,r,r.name+'持同一签卷实到原宅交给'+worker.name+'，只可执行原单修护一次。');break;
 }
 case 'visit':return '须按实际驿路另选亲自出发';
 }
 return null;
}
/** Register the original paper on the same departure that starts the signed traveller's return. */
export function departWithInfantPetition(w:World,r:Resident,id:string){
 const p=lookup(w,id),c=w.migration?.contacts.find(c=>c.id===r.id);
 if(p?.status==='signed'&&p.reviewer===r.id&&c?.journey?.staged&&c.origin===p.station&&c.journey.leftAt===w.minute)
  p.returnFact=record(w,p,r,r.name+'亲自从西岭驿携同一份签卷上路，向原宅劳动者交卷。');
}
export function carryInfantEstateMail(w:World,s:ForeignShipment,stage:'depart'|'arrive'|'return',at:number){
 if(s.side!=='export'||!w.frontierSeasons||w.foreignTrade?.merchants.find(m=>m.id===s.merchantId)?.origin!=='西岭驿')return;
 for(const p of all(w)){
  if(p.ends<=w.minute)continue;
  if(stage==='depart'&&p.status==='posted'&&p.history.at(-1)!.at<=at){p.status='outbound';p.shipment=s.id;record(w,p,undefined,'既有西岭外运 '+s.id+' 实过谷口，带走封卷。');}
  if(p.status!=='outbound'||p.shipment!==s.id)continue;
  if(stage==='return'){p.status='posted';delete p.shipment;record(w,p,undefined,'原货运折返谷口，未送到封卷。');}
  if(stage==='arrive'){p.status='atPost';record(w,p,undefined,'原货运 '+s.id+' 实抵西岭驿，封卷在站，等待合资格者自行查阅。');}
 }
}
