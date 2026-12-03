import type {Action,FormalOpportunity,Resident,World,WorldEvent} from '../shared/types.js';
import type {ProductionAction,ProtectedCustodyMandate as Mandate,ProtectedCustodyRecord as Entry} from '../shared/production.js';
import type {CustodyAppealStep,CustodyVoucher} from '../shared/custody-appeal.js';
import type {ForeignShipment} from '../shared/foreign-trade.js';
import type {VisitorJourney} from '../shared/visitor-journey.js';
import type {CoinEntry} from '../shared/economy.js';
import {roomLayout} from '../shared/rooms.js';
import {connectedForReview} from './emergency-care.js';
import {estateHeirs} from './production.js';
import {emitEvent,emitLedgerEvent} from './events.js';
import {distance,same,walkable} from './navigation.js';
import {nearLocation} from './proximity.js';
import {childHelpAtOrigin} from './child-help-mail.js';
import {knownStationDuration} from './migration.js';
import {accountBalance,moveCoins} from './economy.js';
import {hasReceipt} from './receipts.js';
import {DAY,knownAgeYears} from './time.js';

const person=(w:World,id:string)=>w.residents.find(p=>p.id===id);
const local=(r:Resident)=>r.status==='alive'&&r.residency!=='outside'&&r.canDecide&&r.canExpress;
const all=(w:World)=>w.production?.protectedCustody?.mandates??[];
const halls=(w:World,r:Resident)=>w.buildings.filter(b=>b.kind==='lodge'&&b.ownerId==='commons'&&b.condition>0&&r.knownBuildings.includes(b.id));
const atDesk=(w:World,r:Resident,id:string)=>{const b=halls(w,r).find(b=>b.id===id),desk=b&&roomLayout(w,b).slots.find(s=>s.key==='table');return !!desk&&r.inside===id&&!!r.roomAt&&distance(r.roomAt,desk.at)<=1;};
const share=(w:World,c:Mandate)=>w.production?.inheritances[c.estateId]?.shares.find(s=>s.id===c.shareId&&s.heirId===c.childId&&s.claimedAt===null);
const originalSignature=(coin:Pick<CoinEntry,'reference'|'from'|'to'|'amount'|'reason'>)=>'coin:'+JSON.stringify(coin.reference)+':'+JSON.stringify([coin.from,coin.to,coin.amount,coin.reason]);
const escrow=(v:CustodyVoucher)=>'escrow:custody-appeal:'+v.coin.id;
const packetOrigin='西岭驿';
function original(w:World,c:Mandate,k:Entry,e:WorldEvent,coin:CoinEntry){
 if(!c.shareId||!k.coins||coin.reference!==k.id||coin.at!==k.at||coin.amount!==Math.abs(k.coins)||
  e.audit?.rule!=='estate/protected-custody@1'||e.audit.evidence!==c.id||e.audit.providerId!==c.providerId||
  e.at!==k.at||!e.actors.includes(k.actorId))return false;
 if(e.custodyEntry){
  const x=e.custodyEntry;if(x.mandateId!==c.id||x.shareId!==c.shareId||x.recordId!==k.id||x.targetId!==k.targetId||x.coins!==k.coins||x.operation!==k.operation)return false;
 }else{
  const site=k.operation==='custodyBuy'?w.estates.flatMap(t=>t.parcels??[]).find(p=>p.id===k.targetId)?.location:c.locations[k.targetId];
  if(!site||site.at.x!==e.place.x||site.at.y!==e.place.y||(e.roomId??null)!==site.inside)return false;
 }
 const expense=k.coins<0,estate='estate:'+c.estateId,actor='resident:'+k.actorId;
 return coin.from===(expense?estate:actor)&&coin.to===(expense?actor:estate)&&
  (expense?k.actorId===c.providerId&&coin.reason==='已批准且实际投入的代管维护报销':k.operation==='custodyBuy'&&coin.reason==='代管易腐产物收入归受保护份额')&&hasReceipt(w,originalSignature(coin));
}
export function sealCustodyVoucher(w:World,c:Mandate,k:Entry,e:WorldEvent){
 const coin=w.economy?.ledger.find(t=>t.reference===k.id);
 if(!coin||!c.shareId||!k.coins)return;
 e.custodyEntry={mandateId:c.id,shareId:c.shareId,recordId:k.id,targetId:k.targetId,coins:k.coins,operation:k.operation};
 if(original(w,c,k,e,coin))k.voucher={eventId:e.id,text:e.text,coin:{...coin},shareId:c.shareId!,
  site:{at:{...e.place},inside:e.roomId??null,roomAt:e.roomAt?{...e.roomAt}:null},holders:[]};
}
function voucher(w:World,c:Mandate,k:Entry):CustodyVoucher|undefined {
 const v=k.voucher;
 if(v){
  const e=w.events.find(e=>e.id===v.eventId);
  if(!e||v.text!==e.text||v.shareId!==c.shareId||v.site.at.x!==e.place.x||v.site.at.y!==e.place.y||
   v.site.inside!==(e.roomId??null)||v.site.roomAt?.x!==e.roomAt?.x||v.site.roomAt?.y!==e.roomAt?.y)return;
  return original(w,c,k,e,v.coin)?v:undefined;
 }
 // Earlier saves have no stored event pointer. An ambiguous same-minute match never becomes evidence.
 const coin=w.economy?.ledger.find(t=>t.reference===k.id);if(!coin)return;
 const events=w.events.filter(e=>original(w,c,k,e,coin)&&
  (k.coins<0?e.text.includes('报销'+Math.abs(k.coins)+'钱，累计'):e.text.includes('支付'+k.coins+'钱给孩子受保护份额')));
 if(events.length!==1)return;const e=events[0];
 return {eventId:e.id,text:e.text,coin:{...coin},shareId:c.shareId!,site:{at:{...e.place},inside:e.roomId??null,roomAt:e.roomAt?{...e.roomAt}:null},holders:[]};
}
function family(w:World,r:Resident,c:Mandate){
 const child=person(w,c.childId);if(!child)return false;
 return [child.id,...child.guardianIds,...child.parents,...(child.adoptiveParents??[])].includes(r.id);
}
export function independentCustodyExaminer(w:World,r:Resident,parties:Iterable<string>){
 if(!local(r)||(knownAgeYears(r.bornAt,w.minute)??-1)<18||
  (r.residency==='visitor'&&!w.migration?.contacts.some(x=>x.id===r.id&&x.phase==='inTown')))return false;
 return independentCustodyParties(w,r,parties);
}
/** Conflicts remain the same when an authenticated paper reaches a real external station. */
export function independentCustodyParties(w:World,r:Resident,parties:Iterable<string>){
 for(const id of parties){const p=person(w,id);if(connectedForReview(w,r.id,id)||p?.guardianIds.includes(r.id)||r.guardianIds.includes(id)||r.homeId&&r.homeId===p?.homeId)return false;}
 return true;
}
export function custodyReviewQualification(w:World,r:Resident,mandateId?:string){
 const duty=w.civic?.paymentTickets?.find(t=>t.review?.reviewerId===r.id&&['confirmed','returned'].includes(t.review.status));
 if(duty)return '曾实际复核公共付款票 '+duty.id;
 const hearing=all(w).flatMap(m=>m.records).find(k=>k.appeal?.reviewerId===r.id&&['returned','upheld'].includes(k.appeal.status));
 if(hearing)return '曾独立办结代管原票复核 '+(hearing.voucher?.coin.id??hearing.id);
 const prior=all(w).find(m=>m.id!==mandateId&&m.reviewerId===r.id&&m.reviewedAt!==null&&m.records.some(k=>k.coins!==0));
 if(prior)return '曾复核并已有实际收支的另一委托 '+prior.id;
 // Interim visitors can acquire this qualification in town through actual priced, settled market work.
 const trade=w.economy?.trades?.find(t=>{
  if(t.actorId!==r.id||t.quantity<=0||t.gross!==t.quantity*t.unitPrice||t.gross<=0)return false;
  const sale=t.operation==='buy',consignor=t.consignmentId?w.economy?.consignments?.find(c=>c.id===t.consignmentId)?.depositor:undefined;
  const from=sale?'resident:'+r.id:w.economy?.listings.find(l=>l.id===t.listingId)?.escrowId;
  if(!from||t.consignmentId&&!consignor)return false;
  const coin={reference:t.id+(consignor?':consignor':sale?':sale':':delivery'),from,
   to:sale?consignor?'resident:'+consignor:'business:'+t.businessId:'resident:'+r.id,
   amount:consignor?t.ownerProceeds??0:t.gross,reason:consignor?'寄售原货主货款':sale?'商品销售':'居民接单交货'};
  return coin.amount>0&&hasReceipt(w,originalSignature(coin));
 });
 if(trade&&Math.max(r.skills.building,r.skills.farming,r.skills.care)>=1)return '本人曾在商铺交割 '+trade.quantity+' 份、货款 '+trade.gross+' 钱，成交原号 '+trade.id;
}
function parties(w:World,c:Mandate,k:Entry){
 const child=person(w,c.childId);
 return new Set([c.estateId,c.providerId,c.reviewerId,c.childId,k.actorId,k.appeal!.applicantId,...c.guardianIds,...(child?.guardianIds??[]),...estateHeirs(w,c.estateId)]);
}
function qualified(w:World,r:Resident,c:Mandate,k:Entry){
 const v=k.appeal;if(!v||v.declined.includes(r.id)||!independentCustodyExaminer(w,r,parties(w,c,k)))return;
 return v.examined.find(e=>e.id===r.id)?.qualification??custodyReviewQualification(w,r,c.id);
}
function record(w:World,c:Mandate,k:Entry,text:string,r?:Resident,ref?:string,transit?:'gate'|'station'){
 const v=k.appeal!,b=w.buildings.find(b=>b.id===v.buildingId),desk=b&&roomLayout(w,b).slots.find(s=>s.key==='table');
 const outside=r?.residency==='outside'||transit==='station',duration=outside?knownStationDuration(w,packetOrigin):null;
 const regional=outside?(r?.regionalLocation??(duration!==null?{routeId:'station:'+packetOrigin,origin:packetOrigin,progress:duration,duration}:undefined)):undefined;
 const data={kind:'production' as const,actors:r?[r.id]:[],place:outside?{x:-1,y:-1}:transit==='gate'?w.map.entrance:r?{...r.at}:b?.door??w.map.entrance,
  roomId:transit?null:r?r.inside:v.buildingId,roomAt:transit?null:r?r.roomAt??null:desk?.at??null,...(regional?{regionalLocation:{...regional}}:{}),
  text:c.id+'／'+k.voucher!.coin.id+' · '+text};
 const e=r&&!outside?emitEvent(w,data):emitLedgerEvent(w,data);
 const coin=ref?w.economy?.ledger.find(t=>t.reference===ref):undefined;
 v.history.push({id:e.id,at:e.at,text:e.text,...(coin?{coinId:coin.id}:{})});v.version++;
 return e;
}
function close(w:World,c:Mandate,k:Entry,status:'upheld'|'returned'|'withdrawn'|'expired',r?:Resident){
 const a=k.appeal!,v=k.voucher!,held=a.held,s=share(w,c),payee=person(w,k.actorId);
 const returning=status==='returned',dest=returning?'estate:'+c.estateId:payee?.status==='dead'?'estate:'+k.actorId:'resident:'+k.actorId;
 if(returning&&(!s||!w.estates.some(e=>e.personId===c.estateId&&e.status==='protected')||k.coins>=0||held!==-k.coins))return '原受保护份额或本笔自愿交存的钱款已改变';
 const ref='custody-appeal:'+v.coin.id+':close';
 if(accountBalance(w,escrow(v))!==held||held&&!moveCoins(w,escrow(v),dest,held,returning?'代管争议款退回原受保护份额':'代管争议款返还原交存人',ref))return '原款或最终账户尚无法核实';
 if(returning){s!.coins+=held;a.returned=held;}
 if(r&&(returning||status==='upheld'))a.reviewerId=r.id;
 a.held=0;a.status=status;
 if(a.paper&&a.paper.status!=='delivered')a.paper.status='closed';
 const label={upheld:'查明原履约及钱账，书面维持原给付',returned:'查明原履约及交存同意，将 '+held+' 钱退回孩子原份额 '+c.shareId,withdrawn:'申请人亲自撤回此票异议',expired:'办理期限届满，未作独立裁定'}[status];
 record(w,c,k,label+(!returning&&held?'；'+held+' 钱已归还原交存人或其遗产':'')+'。旧委托维持结束。',r,held?ref:undefined);return null;
}
export function advanceCustodyAppeals(w:World){
 for(const c of all(w))for(const k of c.records){
  const a=k.appeal;if(a?.status!=='open')continue;
  if(a.held&&person(w,k.actorId)?.status==='dead'&&k.voucher){
   const ref='custody-appeal:'+k.voucher.coin.id+':estate-release';
   if(moveCoins(w,escrow(k.voucher),'estate:'+k.actorId,a.held,'代管争议交存人身故，原款归其遗产',ref)){
    const amount=a.held;a.held=0;a.refusedDeposit=true;
    record(w,c,k,'交存人身故，'+amount+' 钱实际归入其原遗产。仍可核对原工作与给付。',undefined,ref);
   }
  }
  if(a.expiresAt<=w.minute){close(w,c,k,'expired');continue;}
  const p=a.paper;
  if(p?.status==='carrying'&&p.reviewerId){
   const carrier=person(w,p.reviewerId);
   if(carrier&&childHelpAtOrigin(w,carrier,packetOrigin)){
    p.status='signed';delete p.journeyId;delete p.departedAt;
    record(w,c,k,carrier.name+'携签妥的纸卷实走折回西岭驿，尚未交到原共屋。',carrier);
    carrier.decisionDue=w.minute;carrier.revision++;
   }
  }
 }
}
const steps=new Set<CustodyAppealStep>(['visit','collect','file','inspect','decline','deposit','refuseDeposit','revokeDeposit','withdraw','uphold','return']);
const remoteSteps=['sealRemote','postRemote','inspectRemote','declineRemote','upholdRemote','returnRemote','carryRemote','deliverRemote'] as const;
const stationSteps=['inspectRemote','declineRemote','upholdRemote','returnRemote','carryRemote'] as const;
type RemoteStep=typeof remoteSteps[number];
const findings=(w:World)=>all(w).flatMap(c=>c.records.filter(k=>k.appeal?.status==='open'&&k.appeal.expiresAt>w.minute).map(k=>({c,k,review:k.appeal!})));
function paperFact(w:World,k:Entry,id:string|undefined){
 const fact=k.appeal?.history.find(e=>e.id===id);
 return fact&&w.events.find(e=>e.id===id&&e.at===fact.at&&e.text===fact.text);
}
function atPaperStation(e:WorldEvent|undefined){
 const regional=e?.regionalLocation;
 return regional?.origin===packetOrigin&&regional.progress===regional.duration;
}
export function isCustodyStationDecision(a:Action|undefined):a is ProductionAction {
 return !!a&&a.type==='production'&&a.operation==='custodyAppeal'&&stationSteps.some(step=>step===a.appealStep);
}
function remoteReason(w:World,r:Resident,c:Mandate,k:Entry,v:CustodyVoucher,step:RemoteStep){
 const a=k.appeal!,p=a.paper;
 if(!w.frontierSeasons)return '只有正式流域可选择此条递卷路';
 if(step==='sealRemote')return !p&&a.applicantId===r.id&&local(r)&&atDesk(w,r,a.buildingId)?null:'须由原申请人亲到原共屋桌台封同一原票';
 const seal=paperFact(w,k,p?.sealedFact);
 if(!p||p.sealedVoucher!==v.coin.id||p.sealedWork!==v.eventId||!seal||seal.actors[0]!==a.applicantId||seal.roomId!==a.buildingId)return '远程封卷与原票不再相符';
 if(step==='postRemote')return p.status==='sealed'&&a.applicantId===r.id&&local(r)&&w.foreignTrade&&same(w.map.entrance,w.foreignTrade.station)?null:'只有原申请人可把本人封妥的卷宗交往谷口';
 if(step==='deliverRemote'){
  const signature=paperFact(w,k,p.signature),departure=paperFact(w,k,p.returnedWith);
  const arrival=w.events.find(e=>e.id===p.arrivalFact&&e.kind==='arrival'&&e.at===p.arrivedAtGate&&e.actors[0]===r.id&&same(e.place,w.map.entrance));
  if(p.status!=='arrived'||p.reviewerId!==r.id||!p.verdict||!atPaperStation(signature)||signature?.actors[0]!==r.id||
   !atPaperStation(departure)||departure?.actors[0]!==r.id||departure.at!==p.departedAt||arrival?.populationChange!=='visit'||
   !qualified(w,r,c,k)||!halls(w,r).some(b=>b.id===a.buildingId))return '须持本人签妥并沿同一次原驿路带回的结论亲到原共屋';
  if(p.verdict==='returned'&&(!p.depositCoin||!a.history.some(f=>f.coinId===p.depositCoin)||k.coins>=0||a.held!==-k.coins||!share(w,c)||accountBalance(w,escrow(v))!==a.held))return '原收款人的自愿交存、原份额或实际钱款已改变';
  return null;
 }
 if(!atPaperStation(paperFact(w,k,p.stationFact)))return '原卷尚无实际到达西岭驿的原件';
 if(!childHelpAtOrigin(w,r,packetOrigin)||a.declined.includes(r.id)||!independentCustodyParties(w,r,parties(w,c,k)))return '须有实际在西岭驿能办理本票、且无直接利益冲突的成年人';
 const qualifiedNow=a.examined.find(e=>e.id===r.id)?.qualification??custodyReviewQualification(w,r,c.id);
 if(!qualifiedNow)return '缺少实际审核或市场交割资历';
 if(step==='inspectRemote')return p.status==='atPost'?null:'没有已实际送达西岭驿且待查验的原卷';
 if(step==='declineRemote')return p.status==='atPost'||p.status==='examined'&&p.reviewerId===r.id?null:'未轮到本人处置这份封卷';
 if(p.reviewerId!==r.id)return '只有实际查验的具名外站人可继续';
 if(step==='carryRemote')return p.status==='signed'?null:'须亲自签妥原件，再另选实际出发';
 if(p.status!=='examined')return '须先本人当面查验同一封卷';
 return step==='returnRemote'&&!p.depositCoin?'封卷内没有原交存回执，只有具名本人另签的款项可返还':null;
}
const custodyKeys=['type','operation','custodyId','recordId','appealStep','appealVersion','buildingId'];
export function custodyAppealReason(w:World,r:Resident,a:ProductionAction):string|null{
 if(a.appealStep==='visit'){
  const interested=all(w).some(m=>[m.providerId,m.reviewerId,m.childId,...m.guardianIds].includes(r.id));
  return w.mode==='formal'&&local(r)&&(knownAgeYears(r.bornAt,w.minute)??-1)>=6&&
   Object.keys(a).every(k=>['type','operation','appealStep','buildingId'].includes(k))&&halls(w,r).some(b=>b.id===a.buildingId)&&
   (interested||custodyReviewQualification(w,r))?null:'须本人知道共屋，并有自己的登记委托或实际核账资历';
 }
 const c=all(w).find(m=>m.id===a.custodyId),k=c?.records.find(t=>t.id===a.recordId),step=a.appealStep;
 const abroad=remoteSteps.find(x=>x===step);
 if(w.mode!=='formal'||!step||!c||!k||!k.coins||!abroad&&(!local(r)||(knownAgeYears(r.bornAt,w.minute)??-1)<6||!steps.has(step))||
  Object.keys(a).some(key=>!custodyKeys.includes(key)))return '没有本人可办的具名原票';
 const v=voucher(w,c,k);if(!v)return '原工单、收支回执与受保护份额无法相互核实';
 const opened=k.appeal;
 if(abroad){
  if(!opened||opened.status!=='open'||opened.expiresAt<=w.minute||a.appealVersion!==opened.version||a.buildingId!==opened.buildingId)return '原复核案件已变化或到期';
  return remoteReason(w,r,c,k,v,abroad);
 }
 if(step==='collect'||step==='file'){
  if(opened||w.minute>=k.at+7*DAY||!family(w,r,c)||!share(w,c))return '原票超期、已登记或不是本人及现有孩子的受保护份额';
  if(step==='collect')return !a.buildingId&&a.appealVersion===undefined&&!v.holders.includes(r.id)&&nearLocation(w,r,v.site,1)?null:'须亲自在原收支位置核对本人可取的票据';
  return a.appealVersion===undefined&&v.holders.includes(r.id)&&halls(w,r).some(b=>b.id===a.buildingId)?null:'须持自己在原址核对的票据去已知共屋';
 }
 if(!opened||opened.status!=='open'||opened.expiresAt<=w.minute||a.appealVersion!==opened.version||a.buildingId!==opened.buildingId||
  !atDesk(w,r,opened.buildingId))return '须本人到原共屋桌台查当前记录';
 if(step==='withdraw')return opened.applicantId===r.id?null:'只有原申请人可撤回';
 if(['deposit','refuseDeposit','revokeDeposit'].includes(step)){
  if(k.coins>=0||k.actorId!==r.id)return '只有原维护款收款人可处置自己的该笔钱';
  if(step==='revokeDeposit')return opened.held>0?null:'本人没有待裁可取回的交存款';
  if(opened.held||opened.refusedDeposit)return '本人已经答复该次交存';
  return step==='refuseDeposit'||r.coins>=-k.coins?null:'手中钱款不足以交存本票的原支出';
 }
 if(!qualified(w,r,c,k))return '缺少独立身份、到访记录或实际审核／交割资历';
 const examined=opened.examined.some(e=>e.id===r.id);
 if(step==='inspect')return examined?'本人已查验本票':null;
 if(step==='decline')return null;
 if(!examined)return '须先本人在桌台核对原件';
 if(step==='return'&&(k.coins>=0||opened.held!==-k.coins||!share(w,c)))return '只有原收款人自愿封存的原支出才能按原份额返还';
 return null;
}
export function custodyAppealTarget(w:World,r:Resident,a:ProductionAction){
 const error=custodyAppealReason(w,r,a),b=a.buildingId&&w.buildings.find(b=>b.id===a.buildingId);
 return {target:{...(a.appealStep==='postRemote'?w.map.entrance:b?b.door:r.at)},duration:a.appealStep==='inspect'?10:3,...(error?{error}:{})};
}
function completeRemote(w:World,r:Resident,c:Mandate,k:Entry,v:CustodyVoucher,step:RemoteStep):string|null{
 const a=k.appeal!,p=a.paper,add=(text:string)=>record(w,c,k,text,r);
 switch(step){
 case 'sealRemote':{
  if(!atDesk(w,r,a.buildingId))return '须亲到原共屋桌台封卷';
  const coin=k.coins<0&&a.held===-k.coins&&accountBalance(w,escrow(v))===a.held?w.economy?.ledger.find(x=>x.reference==='custody-appeal:'+v.coin.id+':hold'):undefined;
  a.paper={status:'sealed',sealedVoucher:v.coin.id,sealedWork:v.eventId,...(coin?{depositCoin:coin.id}:{})};
  a.paper.sealedFact=add(r.name+'亲自封原票 '+v.coin.id+'、原履约 '+v.eventId+(coin?' 和本人自愿交存票 '+coin.id:'，卷内尚无交存票')+'，案件仍至第 '+a.expiresAt+' 分钟。').id;return null;
 }
 case 'postRemote':
  if(r.inside||!same(r.at,w.map.entrance)||!walkable(w,r.at))return '须实际把封卷交到谷口';
  p!.status='posted';p!.postedAt=w.minute;add(r.name+'实到谷口，把原封卷交给下一趟西岭驿现有外运。');return null;
 case 'inspectRemote':{
  const qualification=a.examined.find(e=>e.id===r.id)?.qualification??custodyReviewQualification(w,r,c.id)!;
  p!.reviewerId=r.id;p!.status='examined';
  if(!a.examined.some(e=>e.id===r.id))a.examined.push({id:r.id,qualification,external:true});
  add(r.name+'在西岭驿查验原票 '+v.coin.id+'、原履约 '+v.eventId+' 和钱账 '+v.coin.reference+'。资历：'+qualification+'。');return null;
 }
 case 'declineRemote':
  a.declined.push(r.id);delete p!.reviewerId;p!.status='atPost';add(r.name+'在西岭驿谢绝裁定，原卷留站。');return null;
 case 'upholdRemote':
 case 'returnRemote':
  p!.status='signed';p!.verdict=step==='returnRemote'?'returned':'upheld';
  p!.signature=add(r.name+'在西岭驿签妥'+(step==='returnRemote'?'依原许可返还原交存款':'维持原款')+'的书面意见，须本人沿原路带回共屋核验。').id;return null;
 case 'deliverRemote':{
  if(!atDesk(w,r,a.buildingId))return '须亲到原共屋桌台交回具名结论';
  const error=close(w,c,k,p!.verdict!,r);
  if(!error){p!.status='delivered';add(r.name+'亲自将西岭驿签妥原卷交回原共屋。签章原件 '+p!.signature+'，原裁定和实际钱款已当面核对。');}
  return error;
 }
 case 'carryRemote':return '须由本人依原驿路另选出发';
 }
}
export function completeCustodyAppeal(w:World,r:Resident,a:ProductionAction,stop:(c:Mandate)=>void){
 const err=custodyAppealReason(w,r,a);if(err)return err;
 if(a.appealStep==='visit'){
  if(!a.buildingId||!atDesk(w,r,a.buildingId))return '须实际走到已知共屋的登记桌';
  emitEvent(w,{kind:'production',actors:[r.id],place:r.at,text:r.name+'到共屋桌台查看可由本人办理的代管原票。'});return null;
 }
 const c=all(w).find(m=>m.id===a.custodyId)!,k=c.records.find(t=>t.id===a.recordId)!,v=k.voucher??=voucher(w,c,k)!;
 if(a.appealStep==='collect'){
  v.holders.push(r.id);emitEvent(w,{kind:'production',actors:[r.id],place:r.at,text:r.name+'在原址核对并取得 '+v.coin.id+' 副联（'+Math.abs(k.coins)+'钱），对应原件 '+v.eventId+'。'});return null;
 }
 const abroad=remoteSteps.find(x=>x===a.appealStep);
 if(abroad)return completeRemote(w,r,c,k,v,abroad);
 if(!a.buildingId||!atDesk(w,r,a.buildingId))return '须实际抵达共屋桌台';
 if(a.appealStep==='file'){
  k.appeal={applicantId:r.id,buildingId:a.buildingId,at:w.minute,expiresAt:w.minute+4*DAY,version:0,status:'open',held:0,returned:0,examined:[],declined:[],history:[]};
  stop(c);record(w,c,k,r.name+'出示原副联，对'+(k.coins<0?'支出':'收入')+Math.abs(k.coins)+'钱申请复核。原履约：'+v.text,r);return null;
 }
 const review=k.appeal!;
 switch(a.appealStep){
 case 'inspect':{const q=qualified(w,r,c,k)!;review.examined.push({id:r.id,qualification:q,external:r.residency==='visitor'});record(w,c,k,r.name+'查验原票 '+v.coin.id+'、原文 '+v.eventId+' 与钱账 '+v.coin.reference+'。资历：'+q+'。',r);return null;}
 case 'decline':review.declined.push(r.id);record(w,c,k,r.name+'亲自谢绝担任本案复核人。',r);return null;
 case 'refuseDeposit':review.refusedDeposit=true;record(w,c,k,r.name+'谢绝交存原维护报销，钱款仍归本人。',r);return null;
 case 'deposit':{const ref='custody-appeal:'+v.coin.id+':hold';if(!moveCoins(w,'resident:'+r.id,escrow(v),-k.coins,'本人交存并同意经独立复核退回原份额',ref))return '未能实际交存';review.held=-k.coins;record(w,c,k,r.name+'亲自交存 '+review.held+' 钱并同意可经独立裁定退回原份额。',r,ref);return null;}
 case 'revokeDeposit':{const ref='custody-appeal:'+v.coin.id+':release';if(!moveCoins(w,escrow(v),'resident:'+r.id,review.held,'本人撤回代管争议交存',ref))return '未能归还自己原交存的钱';review.held=0;review.refusedDeposit=true;record(w,c,k,r.name+'撤回同意并取回本单交存款。',r,ref);return null;}
 case 'withdraw':return close(w,c,k,'withdrawn',r);
 case 'uphold':return close(w,c,k,'upheld',r);
 case 'return':return close(w,c,k,'returned',r);
 default:return '没有该办理步骤';
 }
}
const labels:Record<CustodyAppealStep,string>={
 visit:'到本人已知的共屋桌台查可办的代管原票，远处的办理情况未知',collect:'在眼前原址查原件、取本人可持的副联',file:'持副联到已知共屋对这一笔提出异议，原委托停止',
 inspect:'自愿在桌台核对劳动原文、份额和钱账，单独决定是否裁定',decline:'当面谢绝担任本单复核人',
 deposit:'本人交存这笔原报销，并同意经独立复核可退回原份额',refuseDeposit:'本人谢绝交存这笔原报销',
 revokeDeposit:'本人撤回返还同意，取回这笔交存款',withdraw:'亲自撤回本单异议',
 uphold:'查验后书面维持原给付',return:'按原收款人同意将这笔已交存原支出实际退回孩子原份额',
 sealRemote:'本人到原共屋桌台封存这份副联、履约凭据和已有交存票，请西岭驿独立审核',
 postRemote:'把本人已封的原件亲送到谷口，交既有西岭驿外运捎带',
 inspectRemote:'亲查实际送到西岭驿的原票、原履约与封卷内钱账',
 declineRemote:'本人谢绝在西岭驿复核，卷宗留在原站',
 upholdRemote:'签署保留原给付的意见，原件须实际送回共屋核对',
 returnRemote:'签署依原票返还自愿交存款的意见，送回共屋核验后才能动原款',
 carryRemote:'亲带西岭驿本人签妥的纸卷分段入谷，实走到原共屋交回',
 deliverRemote:'亲送西岭驿原签卷到共屋桌台，按原份额和实际钱账核对并结案'};
function filedAction(c:Mandate,k:Entry,step:CustodyAppealStep,buildingId?:string):ProductionAction{
 return {type:'production',operation:'custodyAppeal',custodyId:c.id,recordId:k.id,appealStep:step,...(buildingId?{buildingId}:{}),...(k.appeal?{appealVersion:k.appeal.version}:{})};
}
function appealChoice(w:World,r:Resident,c:Mandate,k:Entry,step:CustodyAppealStep,buildingId?:string){
 const action=filedAction(c,k,step,buildingId);
 if(custodyAppealReason(w,r,action))return;
 return {id:'custody-appeal.'+step+'.'+k.id+(buildingId?'.'+buildingId:''),label:labels[step]+' · '+(k.coins<0?'支出':'收入')+Math.abs(k.coins)+'钱／'+(k.voucher?.coin.id??k.id),action};
}
export function custodyAppealChoices(w:World,r:Resident):FormalOpportunity[]{
 const out:FormalOpportunity[]=[];
 for(const b of halls(w,r)){
  const a:ProductionAction={type:'production',operation:'custodyAppeal',appealStep:'visit',buildingId:b.id};
  if(!atDesk(w,r,b.id)&&!custodyAppealReason(w,r,a))out.push({id:'custody-appeal.visit.'+b.id,label:labels.visit,action:a});
 }
 for(const c of all(w))for(const k of c.records){
  if(!k.coins||!k.appeal&&w.minute>=k.at+7*DAY)continue;
  const add=(step:CustodyAppealStep,b?:string)=>{
   const choice=appealChoice(w,r,c,k,step,b);
   if(choice)out.push(choice);
  };
  if(k.appeal?.status==='open'){
   const b=k.appeal.buildingId;
   if(atDesk(w,r,b))for(const step of steps)if(step!=='visit'&&step!=='collect'&&step!=='file')add(step,b);
   for(const step of ['sealRemote','postRemote','deliverRemote'] as const)add(step,b);
  }
  else if(local(r)&&family(w,r,c)){add('collect');for(const b of halls(w,r))add('file',b.id);}
 }
 return out;
}

export function custodyStationChoices(w:World,r:Resident):FormalOpportunity[]{
 if(!childHelpAtOrigin(w,r,packetOrigin))return [];
 return findings(w).flatMap(({c,k,review})=>stationSteps.flatMap(step=>{
  const choice=review.paper&&appealChoice(w,r,c,k,step,review.buildingId);
  return choice?[choice]:[];
 }));
}

export function carryCustodyAppealMail(w:World,s:ForeignShipment,stage:'depart'|'arrive'|'return',at:number){
 if(!w.frontierSeasons||s.side!=='export'||w.foreignTrade?.merchants.find(m=>m.id===s.merchantId)?.origin!==packetOrigin)return;
 for(const {c,k,review} of findings(w)){
  const p=review.paper;
  if(!p)continue;
  if(stage==='depart'&&p.status==='posted'&&p.postedAt!==undefined&&p.postedAt<=at){
   p.status='outbound';p.shipmentId=s.id;record(w,c,k,'原信随既有西岭驿外运 '+s.id+' 实过谷口。',undefined,undefined,'gate');
  }
  if(p.status!=='outbound'||p.shipmentId!==s.id)continue;
  if(stage==='return'){
   p.status='posted';delete p.shipmentId;record(w,c,k,'原货运未抵西岭驿，封卷实退到谷口。',undefined,undefined,'gate');
  }
  if(stage!=='arrive')continue;
  p.status='atPost';p.arrivedAtStation=w.minute;
  p.stationFact=record(w,c,k,'既有外运 '+s.id+' 实抵西岭驿，原封卷在站候审。',undefined,undefined,'station').id;
  for(const contact of w.migration?.contacts??[]){
   const candidate=contact.person??person(w,contact.id);
   if(candidate&&custodyStationChoices(w,candidate).length){
    candidate.decisionDue=Math.min(w.minute,candidate.decisionDue);candidate.revision++;
   }
  }
 }
}

export function departWithCustodyAppeal(w:World,r:Resident,a:ProductionAction,j:VisitorJourney){
 const filed=findings(w).find(({c,k})=>c.id===a.custodyId&&k.id===a.recordId),p=filed?.review.paper;
 if(!filed||!p||p.status!=='signed'||p.reviewerId!==r.id||j.origin!==packetOrigin)return;
 p.status='carrying';p.journeyId=j.id;p.departedAt=w.minute;
 p.returnedWith=record(w,filed.c,filed.k,r.name+'携本票亲自从西岭驿沿既有驿路上路。',r).id;
}

export function custodyAppealReachedGate(w:World,r:Resident,j:VisitorJourney|undefined,event:WorldEvent){
 if(!j||j.origin!==packetOrigin||j.direction!=='valley'||j.progress!==0||j.dependent||j.family)return;
 for(const {c,k,review} of findings(w)){
  const p=review.paper;
  if(p?.status!=='carrying'||p.reviewerId!==r.id||p.journeyId!==j.id)continue;
  p.status='arrived';p.arrivedAtGate=w.minute;p.arrivalFact=event.id;
  if(!r.knownBuildings.includes(review.buildingId))r.knownBuildings.push(review.buildingId);
  record(w,c,k,r.name+'携同一签卷实际抵达谷口，须前往原共屋交还。',r);
 }
}
