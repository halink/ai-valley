import type {FormalOpportunity,Resident,World} from '../shared/types.js';
import type {AidNotice,OutsideAidAction,VisitorAidJourney} from '../shared/outside-aid.js';
import type {VisitorJourney} from '../shared/visitor-journey.js';
import {ageYears} from './time.js';
import {emitEvent,emitLedgerEvent} from './events.js';
import {same,walkable} from './navigation.js';
import {receiveAidMail} from './outside-aid-mail.js';

export const firstAidStation='苇塘渡';
export const nextAidStation='西岭驿';
const ownNotices=(w:World)=>w.outsideAid?.notices??[];
const contact=(w:World,id:string)=>w.migration?.contacts.find(c=>c.id===id);
const resident=(w:World,id:string)=>w.residents.find(r=>r.id===id)??contact(w,id)?.person;
export const aidLetter=(w:World,id?:string)=>ownNotices(w).find(n=>n.id===id);
const enabled=(w:World)=>w.frontierSeasons?.worldId===w.id&&w.scenario==='frontier';
const adult=(w:World,p:Resident)=>p.status==='alive'&&p.health>0&&p.canDecide&&p.canExpress&&ageYears(p.bornAt,w.minute)>=18;
const atGate=(w:World,p:Resident)=>p.residency!=='outside'&&p.inside===null&&same(p.at,w.map.entrance)&&walkable(w,p.at);
const inReplyTime=(w:World,n:AidNotice)=>n.postedAt<=w.minute&&w.minute<n.expiresAt;
const targetWarehouse=(w:World)=>w.foreignTrade?.merchants.find(m=>m.origin===nextAidStation);

function atOriginalStation(w:World,p:Resident){
 const c=contact(w,p.id),at=p.regionalLocation;
 if(!c||c.origin!==firstAidStation||c.journey||!['home','offered'].includes(c.phase)||p.residency!=='outside'||!adult(w,p))return false;
 return at?at.origin===firstAidStation&&at.progress===at.duration:c.person===p;
}
function keepMemory(w:World,p:Resident,id:string,message:string) {
 if(!adult(w,p))return;
 p.memories.push({eventId:id,receivedAt:w.minute,source:'self',text:message});
 if(p.memories.length>80)p.memories.splice(0,p.memories.length-80);
 p.revision++;
}
function fact(w:World,n:AidNotice,p:Resident,message:string,other?:Resident) {
 const first=w.outsideAid?.visitorJourneys?.find(j=>j.id===n.relay?.firstJourneyId);
 const regionalLocation=p.regionalLocation??(first?{routeId:first.id,origin:first.origin,progress:first.duration,duration:first.duration}:undefined);
 const text=`${message}〔原信 ${n.id}〕`;
 const e=p.residency==='outside'
  ?emitLedgerEvent(w,{kind:'care',actors:[p.id,...(other?[other.id]:[])],place:{x:-1,y:-1},...(regionalLocation?{regionalLocation:{...regionalLocation}}:{}),aidRelay:n.id,text})
  :emitEvent(w,{kind:'care',actors:[p.id],place:{...p.at},aidRelay:n.id,text});
 n.eventIds.push(e.id);
 if(p.residency==='outside')keepMemory(w,p,e.id,text);
 if(other)keepMemory(w,other,e.id,text);
 return e;
}
export const isAidRelayGate=(a:OutsideAidAction)=>a.operation==='authorizeAidRelay'||a.operation==='depositAidRelay';
export function aidRelayGateReason(w:World,p:Resident,a:OutsideAidAction):string|null {
 const n=aidLetter(w,a.noticeId);
 if(!enabled(w)||!n||!adult(w,p)||!atGate(w,p)||!same(n.at,p.at))return '须为有能力的成年本人，持原件或亲到原谷口看见原信';
 if(a.operation==='authorizeAidRelay')return n.requesterId===p.id&&!n.hall&&!n.relay&&!n.mail&&inReplyTime(w,n)&&n.withdrawnAt===null&&targetWarehouse(w)?null:'本人没有仍待送出且未写转捎权限的谷口原件';
 if(a.operation==='depositAidRelay')return n.relay?.status==='gateHeld'&&n.relay.holderId===p.id?null:'只有实际带原件抵达谷口的人能放下该信';
 return '此处无相应食品原信手续';
}
export function completeAidRelayGate(w:World,p:Resident,a:OutsideAidAction) {
 const problem=aidRelayGateReason(w,p,a);if(problem)return problem;
 const n=aidLetter(w,a.noticeId)!;
 if(a.operation==='authorizeAidRelay'){
  const e=fact(w,n,p,`${p.name}在谷口为本人的食品求助写下转捎许可：经苇塘渡实际交另一名当地成年人，再回谷口转西岭驿。各段由本人自愿，原截止第${n.expiresAt}分钟。`);
  n.relay={authorizedAt:w.minute,authorizationId:e.id,status:'authorized',firstStation:firstAidStation,finalStation:nextAidStation,merchantId:targetWarehouse(w)!.id};
 }else{
  const relay=n.relay!;
  relay.status=inReplyTime(w,n)&&n.withdrawnAt===null?'gate':'closed';
  relay.depositId=fact(w,n,p,`${p.name}把${n.requesterName}的同一封食品原信亲手放到谷口，${relay.status==='gate'?'原期限仍有效；是否去西岭驿须另选':'原信已到期或已在谷口撤回，只存实际到达记录'}。`).id;
 }
 return null;
}
export function aidRelayGateChoices(w:World,p:Resident):FormalOpportunity[]{
 if(!enabled(w)||!atGate(w,p)||!adult(w,p))return [];
 return ownNotices(w).flatMap(n=>{
  const operation=n.relay?'depositAidRelay':'authorizeAidRelay';
  const action:OutsideAidAction={type:'outsideAid',operation,noticeId:n.id};
  if(aidRelayGateReason(w,p,action))return [];
  const label=n.relay?`亲手把从苇塘渡带回的${n.requesterName}原信放在谷口，原期限照旧；下段须再选。`:'在本人的原信写准许：苇塘渡居民可以实际接手，再经谷口送给原西岭驿行栈；随时可在原谷口撤回。';
  return [{id:'aid.relay.'+operation+'.'+n.id,label,action}];
 });
}
export function holdingAidAtGate(w:World,p:Resident){return ownNotices(w).some(n=>n.relay?.status==='gateHeld'&&n.relay.holderId===p.id);}
export function heldAidAtStation(w:World,p:Resident){
 return ownNotices(w).find(n=>n.relay?.status==='heldAtFirst'&&n.relay.holderId===p.id&&inReplyTime(w,n)&&atOriginalStation(w,p));
}
export function relayCanStart(w:World,n:AidNotice,p:Resident){
 return enabled(w)&&n.relay?.status==='authorized'&&contact(w,p.id)?.origin===firstAidStation&&atGate(w,p)&&inReplyTime(w,n)&&n.withdrawnAt===null&&targetWarehouse(w)?.id===n.relay.merchantId;
}
export function beginFirstAidRelay(n:AidNotice,p:Resident,j:VisitorAidJourney){
 const relay=n.relay!;
 relay.status='outFirst';relay.firstCarrierId=p.id;relay.holderId=p.id;relay.firstJourneyId=j.id;
}
export function firstRelayArrival(w:World,n:AidNotice,p:Resident,j:VisitorAidJourney) {
 const relay=n.relay;
 if(!relay||relay.firstJourneyId!==j.id||relay.status!=='outFirst'||relay.holderId!==p.id||j.origin!==relay.firstStation||j.progress!==j.duration)return false;
 relay.status='firstStation';relay.firstArrivalId=fact(w,n,p,`${p.name}把${n.requesterName}的原信实际带到苇塘渡，尚由本人保管。当地无此原信具名商行，须由另一位当地成年人另选是否接手。`).id;
 return true;
}
export function firstRelayStopped(n:AidNotice,j:VisitorAidJourney,returned:boolean) {
 const relay=n.relay;
 if(relay?.status!=='outFirst'||relay.firstJourneyId!==j.id)return;
 relay.status=returned?'authorized':'interrupted';
 if(returned){delete relay.holderId;delete relay.firstJourneyId;delete relay.firstCarrierId;}
}
export const isAidRelayStation=(a:OutsideAidAction)=>['offerAidRelay','acceptAidRelay','declineAidRelay','travelAidRelay'].includes(a.operation);

export function aidRelayStationChoices(w:World,p:Resident):FormalOpportunity[]{
 if(!enabled(w)||!atOriginalStation(w,p))return [];
 const rows:FormalOpportunity[]=[];
 const add=(n:AidNotice,operation:OutsideAidAction['operation'],label:string,targetId?:string)=>{
  rows.push({id:'aid.relay.'+operation+'.'+n.id+(targetId?'.'+targetId:''),label,action:{type:'outsideAid',operation,noticeId:n.id,...(targetId?{targetId}:{})}});
 };
 for(const n of ownNotices(w)){
  const relay=n.relay;if(!relay||!inReplyTime(w,n))continue;
  if(relay.status==='firstStation'&&relay.holderId===p.id){
   for(const c of w.migration?.contacts??[]){
    if(c.id===p.id||c.origin!==firstAidStation)continue;
    const other=resident(w,c.id);
    if(other&&atOriginalStation(w,other))add(n,'offerAidRelay',`当面问实际同站的${other.name}是否愿意接过${n.requesterName}的原信，再自行决定是否带回谷口。截止第${n.expiresAt}分钟。`,other.id);
   }
  }
  if(relay.status==='offered'&&relay.offeredTo===p.id&&relay.holderId){
   const holder=resident(w,relay.holderId);
   if(holder&&atOriginalStation(w,holder)){
    add(n,'acceptAidRelay',`当面接过${holder.name}手上的实名原信，只答应保管，去不去谷口再自行决定。`);
    add(n,'declineAidRelay',`当面谢绝${holder.name}转交的原信，由其按原址保管。`);
   }
  }
  if(relay.status==='heldAtFirst'&&relay.holderId===p.id){
   add(n,'travelAidRelay','带同一封原信沿苇塘渡原驿路前往谷口，按本人的逐段决定实际走，谷口须亲手放下原信。');
   add(n,'declineAidRelay','本人决定不带信回谷口，把原件留在苇塘渡实际原处。');
  }
 }
 return rows;
}
export function matchAidRelayStation(w:World,p:Resident,a:OutsideAidAction) {
 return aidRelayStationChoices(w,p).some(o=>o.action.type==='outsideAid'&&o.action.operation===a.operation&&o.action.noticeId===a.noticeId&&o.action.targetId===a.targetId);
}
export function completeAidRelayStation(w:World,p:Resident,a:OutsideAidAction):void {
 const n=aidLetter(w,a.noticeId)!,relay=n.relay!;
 if(a.operation==='offerAidRelay'){
  const other=resident(w,a.targetId!)!;
  relay.status='offered';relay.offeredTo=other.id;
  relay.offerId=fact(w,n,p,`${p.name}在苇塘渡把${n.requesterName}的原信展示给${other.name}，请其独立决定是否接手。原信留在本人手中。`,other).id;
  other.decisionDue=w.minute;
 }else if(a.operation==='acceptAidRelay'){
  const prior=resident(w,relay.holderId!)!;
  relay.status='heldAtFirst';relay.holderId=p.id;
  relay.handoffId=fact(w,n,p,`${p.name}在苇塘渡自愿从${prior.name}手里接到同一封原信。是否出行由本人再选，原期限和求助人没有改变。`,prior).id;
 }else if(a.operation==='declineAidRelay'){
  const prior=relay.holderId!==p.id?resident(w,relay.holderId!):undefined;
  relay.status='closed';relay.closeId=fact(w,n,p,`${p.name}实际谢绝${prior?'接手':'续带'}食品求助原件，原信留在苇塘渡，未向西岭驿发出。`,prior).id;
 }
}
export function beginAidRelayReturn(w:World,p:Resident,noticeId:string,j:VisitorJourney){
 const n=aidLetter(w,noticeId)!,relay=n.relay!;
 relay.returnJourneyId=j.id;relay.status='returning';
 fact(w,n,p,`${p.name}带着同一封原信从苇塘渡沿已有驿路向谷口出发，每段由本人再选。`);
}
export function visitAidRelayGate(w:World,p:Resident,j:VisitorJourney|undefined){
 if(!j||j.progress!==0||!atGate(w,p))return;
 for(const n of ownNotices(w)){
  const relay=n.relay;
  if(!relay||relay.holderId!==p.id)continue;
  if(relay.status==='returning'&&relay.returnJourneyId===j.id){
   relay.status='gateHeld';relay.gateArrivalId=fact(w,n,p,`${p.name}从苇塘渡实到谷口，原信仍由本人保管。须亲手放下才成为当地可查看的原件。`).id;
  }else if((relay.status==='outSecond'||relay.status==='interrupted')&&relay.secondJourneyId===j.id){
   relay.status='gateHeld';delete relay.depositId;delete relay.secondJourneyId;n.mail=null;
   relay.gateArrivalId=fact(w,n,p,`${p.name}从西岭驿路折返到谷口，未送到商行的原信由本人带回，须重新亲手放下。`).id;
  }
 }
}
export function aidRelayForSecond(w:World,p:Resident,station:string,noticeId?:string) {
 if(!enabled(w)||station!==nextAidStation||!atGate(w,p)||!targetWarehouse(w))return;
 return ownNotices(w).find(n=>(noticeId===undefined||n.id===noticeId)&&n.relay?.holderId===p.id&&n.relay.status==='gate'&&!!n.relay.depositId&&n.withdrawnAt===null&&inReplyTime(w,n)&&n.relay.merchantId===targetWarehouse(w)!.id);
}
export function beginSecondAidRelay(w:World,n:AidNotice,p:Resident,j:VisitorJourney){
 const relay=n.relay!;
 relay.status='outSecond';relay.secondJourneyId=j.id;
 n.mail={carrierKind:'visitor',merchantId:relay.merchantId,courierId:p.id,journeyId:j.id,pickedAt:w.minute,receivedAt:null,reply:null};
 fact(w,n,p,`${p.name}在谷口亲自取上从苇塘带来的原信，沿已读的西岭驿实际驿路逐段送出。`);
}
export function finishAidRelayRoad(w:World,p:Resident,j:VisitorJourney,stopped=false){
 for(const n of ownNotices(w)){
  const relay=n.relay;
  if(!relay||relay.holderId!==p.id)continue;
  if(relay.status==='returning'&&relay.returnJourneyId===j.id&&(stopped||j.direction==='home'&&j.progress===j.duration)){
   relay.status=stopped?'interrupted':'heldAtFirst';
   if(!stopped)delete relay.returnJourneyId;
   fact(w,n,p,stopped?'捎信人在原驿路离世，求助原信仍在实际位置，未到谷口。':p.name+'实际原路折回苇塘渡，仍保管原信，尚未交到谷口。');
  }else if(relay.status==='outSecond'&&relay.secondJourneyId===j.id&&(stopped||j.origin===relay.finalStation&&j.direction==='home'&&j.progress===j.duration)){
   if(stopped){relay.status='interrupted';fact(w,n,p,'捎信人在西岭驿路实际离世，未交出原件。');continue;}
   const m=targetWarehouse(w);
   if(n.mail?.journeyId!==j.id||n.mail.merchantId!==relay.merchantId)continue;
   if(!m||m.id!==relay.merchantId||m.person.status!=='alive'){
    relay.status='interrupted';
    fact(w,n,p,`${p.name}走完西岭驿原路后，才发觉具名商行当前不能接信，原件仍随身，可实际折返谷口。`);
    continue;
   }
   receiveAidMail(w,n,'具名转捎人'+p.name,p);
   relay.status='received';
  }
 }
}
