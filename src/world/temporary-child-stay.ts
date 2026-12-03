import type {Building,FormalOpportunity,Resident,World} from '../shared/types.js';
import type {ChildStayAction,TemporaryChildStay} from '../shared/temporary-child-stay.js';
import {commonsStay} from '../shared/commons.js';
import {stationCarrying} from '../shared/station-house.js';
import {newbornInArms} from '../shared/pregnancy-preparation.js';
import {travellingFamily,familyPassenger} from '../shared/family-relocation.js';
import {roomLayout} from '../shared/rooms.js';
import {knownAgeYears} from './time.js';
import {careChildVisible,childCareGapEvidence} from './child-care-evidence.js';
import {connectedForReview} from './emergency-care.js';
import {commonsTableAccess} from './commons-observation.js';
import {freeCommonsBed} from './commons.js';
import {coLocated} from './proximity.js';
import {same,findPath} from './navigation.js';
import {aboardFerry} from './ferry.js';
import {passenger} from './medical-transport.js';
import {recordResidentMovement} from './completed-movement.js';
import {movementRate} from './health.js';
import {emitEvent,emitLedgerEvent} from './events.js';

type Stay=TemporaryChildStay;
const stays=(w:World)=>w.emergencyCare?.childStays??[];
const person=(w:World,id:string)=>w.residents.find(r=>r.id===id);
const hall=(w:World,id:string)=>w.buildings.find(b=>b.id===id&&b.kind==='lodge'&&b.ownerId==='commons'&&b.condition>0);
const here=(r:Resident|undefined):r is Resident=>!!r&&r.status==='alive'&&r.residency!=='outside';
const able=(w:World,r:Resident|undefined):r is Resident=>here(r)&&r.canDecide&&r.canExpress&&r.health>0&&(knownAgeYears(r.bornAt,w.minute)??-1)>=18;
const infant=(w:World,r:Resident|undefined):r is Resident=>here(r)&&(knownAgeYears(r.bornAt,w.minute)??Infinity)<6&&!r.refusesCare&&!r.canExpress;
const otherTransit=(w:World,r:Resident)=>!!(aboardFerry(w,r.id)||passenger(w,r.id)||familyPassenger(w,r.id)||travellingFamily(w,r.id)||newbornInArms(w,r.id)||stationCarrying(w,r.id));
const care=(w:World,id:string)=>w.emergencyCare?.agreements.find(c=>c.id===id);
const open=(s:Stay)=>!['returned','declined','stopped'].includes(s.status);
const beside=(w:World,a:Resident,b:Resident)=>careChildVisible(w,a,b)&&coLocated(w,a,b,2);
const at=(r:Resident,b:Building,key:string,w:World)=>r.inside===b.id&&!!r.roomAt&&roomLayout(w,b).slots.some(s=>s.key===key&&same(s.at,r.roomAt!));
function facts(w:World,s:Stay,r:Resident,others:string[],text:string){
 const event=emitEvent(w,{kind:'care',actors:[r.id,...others.filter(id=>id!==r.id)],place:{...r.at},text,temporaryChildStay:s.id});
 s.facts.push(event.id);return event;
}
function canWatch(w:World,s:Stay){
 const c=care(w,s.agreementId),p=person(w,s.child),r=person(w,s.provider),q=person(w,s.reviewer);
 return !!c&&c.status==='active'&&w.minute<s.ends&&c.expiresAt===s.ends&&c.providerId===s.provider&&c.reviewerId===s.reviewer&&c.childId===s.child&&c.receipts.length>0
  &&infant(w,p)&&p.health>30&&movementRate(w,p)>0&&p.guardianIds.length===s.guardians.length&&s.guardians.every(id=>p.guardianIds.includes(id)&&!able(w,person(w,id)))&&!p.homeId
  &&able(w,r)&&r.residency==='visitor'&&r.health>30&&r.energy>=10&&movementRate(w,r)>0&&!otherTransit(w,r)&&!otherTransit(w,p)&&!p.activity&&!p.plan
  &&(!s.lease||commonsStay(w,p,s.hall)?.id===s.lease)
  &&able(w,q)&&![r.id,p.id,...p.guardianIds].some(id=>connectedForReview(w,q.id,id))&&!!hall(w,s.hall);
}
function offerSite(w:World,r:Resident,a:Extract<ChildStayAction,{operation:'offer'}>){
 const n=w.emergencyCare?.helpNotices?.find(n=>n.id===a.noticeId),c=care(w,a.agreementId),b=hall(w,a.hall);
 if(!n||!c||!b||!r.knownBuildings.includes(b.id)||n.withdrawnAt!==null||n.expiresAt<=w.minute||c.providerId!==r.id||c.childId!==n.childId||!w.frontierSeasons)return;
 const receipt=n.readers.find(x=>x.personId===r.id&&x.reply?.choice==='visit'&&x.outsideReceipt&&x.visitAt!==null&&x.withdrawnAt===null);
 if(!receipt||receipt.visitAt===null||receipt.visitAt>c.createdAt||!n.outbound?.attempts.some(a=>a.status==='delivered'&&a.recipientId===r.id&&a.shipmentId===receipt.outsideReceipt!.shipmentId))return;
 const p=person(w,c.childId),q=person(w,c.reviewerId);
 if(!p||!q||r.inside||p.inside||!same(r.at,n.boardAt)||!same(p.at,n.boardAt)||!beside(w,r,p)||!beside(w,r,q)||!beside(w,q,p)||!childCareGapEvidence(w,r,p)||commonsStay(w,p))return;
 if(stays(w).some(s=>s.agreementId===c.id||s.child===p.id&&open(s)))return;
 const s:Stay={id:'child-stay:'+c.id,agreementId:c.id,noticeId:n.id,provider:r.id,child:p.id,reviewer:q.id,guardians:[...p.guardianIds],hall:b.id,origin:{...n.boardAt},offeredAt:w.minute,ends:c.expiresAt,status:'offered',readers:[],facts:[]};
 return canWatch(w,s)?s:undefined;
}
function canReturn(w:World,s:Stay,r:Resident){
 const p=person(w,s.child),helper=person(w,s.provider);
 return s.pickedAt!==undefined&&s.status!=='returned'&&infant(w,p)&&able(w,r)&&s.guardians.includes(r.id)&&p.guardianIds.includes(r.id)&&able(w,helper)&&beside(w,r,p)&&beside(w,helper,p)&&beside(w,r,helper)&&!otherTransit(w,p);
}
export function childStayChoices(w:World,r:Resident):FormalOpportunity[]{
 if(!w.frontierSeasons||!able(w,r))return [];
 const out:FormalOpportunity[]=[];
 const add=(a:ChildStayAction,label:string)=>out.push({id:'child-stay.'+a.operation+'.'+('stayId'in a?a.stayId:a.agreementId+'.'+a.hall),label,action:a});
 if(r.residency==='visitor')for(const c of w.emergencyCare?.agreements??[]){if(c.providerId!==r.id||!c.receipts.length||c.status!=='active')continue;
  for(const n of w.emergencyCare?.helpNotices??[]){if(n.childId!==c.childId)continue;for(const b of w.buildings.filter(b=>r.knownBuildings.includes(b.id)&&b.ownerId==='commons'&&b.kind==='lodge')){
   const a:ChildStayAction={type:'childStay',operation:'offer',agreementId:c.id,noticeId:n.id,hall:b.id};
   if(offerSite(w,r,a))add(a,'另请原复核人同意：从谷口抱送'+person(w,c.childId)!.name+'到'+b.name+'办理一张临时空床，期限止于原照护约');
  }}
 }
 for(const s of stays(w)){
  const p=person(w,s.child),helper=person(w,s.provider),q=person(w,s.reviewer),b=hall(w,s.hall);
  if(!p||!helper||!q)continue;
  const choice=(op:Exclude<ChildStayAction['operation'],'offer'>,label:string)=>add({type:'childStay',operation:op,stayId:s.id},label);
  if(s.status==='offered'&&r.id===q.id&&canWatch(w,s)&&beside(w,r,p)&&beside(w,r,helper)&&childCareGapEvidence(w,r,p)){
   choice('approve','独立同意具名访客把'+p.name+'抱至'+b!.name+'登记现有空床');choice('decline','当面谢绝这次临时借宿与抱送');
  }
  if(r.id===s.provider&&s.status==='approved'&&canWatch(w,s)&&coLocated(w,r,p,0)&&!r.inside&&same(r.at,s.origin))choice('carry','在原谷口接起'+p.name+'，沿实路抱到'+b!.name+'桌台，届时核验空床');
  if(r.id===s.provider&&s.status==='registered'&&canWatch(w,s)&&coLocated(w,r,p,0)&&b&&commonsStay(w,p,b.id)?.id===s.lease)choice('bedside','将身边的'+p.name+'抱至已经登记的第'+(s.bed!+1)+'张床');
  if(open(s)&&[s.provider,s.reviewer].includes(r.id)&&(r.id===s.provider||beside(w,r,p)))choice('stop','停止本次临时接送，孩子留在实际所在地点');
  if(s.pickedAt!==undefined&&s.status!=='returned'&&s.guardians.includes(r.id)&&p.guardianIds.includes(r.id)){
   if(!s.readers.includes(r.id)&&!r.inside&&same(r.at,s.origin))choice('read','在谷口亲读留给原监护人的接送存根，核对原定公共共屋地址');
   if(b&&s.readers.includes(r.id)&&r.inside!==b.id)choice('visit','按已读存根到'+b.name+'桌台寻访，实际到场再查孩子');
   if(b&&s.bed!==undefined&&s.readers.includes(r.id)&&!s.bedReaders?.includes(r.id)&&at(r,b,'table',w))choice('readBed','在原共屋桌台查孩子当时实际登记的床号');
   if(b&&s.bedReaders?.includes(r.id)&&!beside(w,r,p))choice('visitBed','按桌台原票走到具名临时床旁探访');
   if(canReturn(w,s,r)&&s.handback?.guardian!==r.id)choice('requestReturn','在孩子与原接应人身边提出亲自接回当下照护');
  }
  if(r.id===s.provider&&s.handback){const g=person(w,s.handback.guardian);if(g&&canReturn(w,s,g))choice('return','与在场原监护人'+g.name+'当面交接'+p.name+'，结束本次临时代照');}
 }
 return out;
}
function stop(w:World,s:Stay,reason:string){
 if(!open(s))return;s.status='stopped';s.reason=reason;const p=person(w,s.child);if(!p)return;
 const e=emitLedgerEvent(w,{kind:'care',actors:[s.child,s.provider],place:{...p.at},roomId:p.inside,roomAt:p.roomAt??null,temporaryChildStay:s.id,text:'临时接送停止，'+p.name+'留在实际位置。'+reason+'。原监护关系与登记床期按原账。'});s.facts.push(e.id);
}
export function childStayTravelError(w:World,r:Resident,a:ChildStayAction){
 if(!('stayId'in a))return null;
 const s=stays(w).find(s=>s.id===a.stayId);if(a.operation!=='carry'&&a.operation!=='bedside')return null;if(!s)return '原接送单不存在';
 const p=person(w,s.child);
 if(s.provider!==r.id||!canWatch(w,s)||!p||!coLocated(w,r,p,0))return '照护授权、同路位置或身体情况改变';
 if(a.operation==='carry')return (a.inTransit?s.status==='carrying':s.status==='approved')&&!commonsStay(w,p)?null:'原抱送或住宿条件改变';
 const b=hall(w,s.hall);
 return s.status==='registered'&&b&&commonsStay(w,p,b.id)?.id===s.lease&&!w.residents.some(v=>v.id!==r.id&&v.id!==p.id&&at(v,b,'bed:'+s.bed,w))?null:'原登记床位已失效或正在被他人占用';
}
export function childStayTarget(w:World,r:Resident,a:ChildStayAction){
 const sameAction=(o:FormalOpportunity)=>{const b=o.action;return b.type==='childStay'&&a.operation===b.operation&&(a.operation==='offer'?b.operation==='offer'&&a.noticeId===b.noticeId&&a.agreementId===b.agreementId&&a.hall===b.hall:'stayId'in b&&b.stayId===a.stayId&&!a.inTransit);};
 const allowed=childStayChoices(w,r).some(sameAction),s='stayId'in a&&stays(w).find(s=>s.id===a.stayId);
 const b=s&&hall(w,s.hall),target=b&&['visit','visitBed'].includes(a.operation)?b.door:r.at;
 return {target:{...target},duration:a.operation==='visit'?3:2,error:allowed?undefined:'这份原信、照护、当事人或当面地点已改变'};
}
export function completeChildStay(w:World,r:Resident,a:ChildStayAction):string|null{
 const s0='stayId'in a?stays(w).find(s=>s.id===a.stayId):undefined,b=s0&&hall(w,s0.hall);
 const moving=a.operation==='carry'&&a.inTransit||a.operation==='bedside';
 if(moving){const err=childStayTravelError(w,r,a);if(err)return err;}
 else if(a.operation==='visitBed'){if(!s0||!b||!s0.bedReaders?.includes(r.id)||!s0.guardians.includes(r.id)||!person(w,s0.child)?.guardianIds.includes(r.id)||r.inside!==b.id||!r.roomAt||!roomLayout(w,b).slots.some(x=>x.key==='bed:'+s0.bed&&Math.abs(x.at.x-r.roomAt!.x)+Math.abs(x.at.y-r.roomAt!.y)<=1))return '须持桌台原票亲到床旁';}
 else if(a.operation==='visit'){if(!s0||!b||!s0.readers.includes(r.id)||!s0.guardians.includes(r.id)||!person(w,s0.child)?.guardianIds.includes(r.id)||!at(r,b,'table',w))return '须持原存根亲到桌台';}
 else{const err=childStayTarget(w,r,a).error;if(err)return err;}
 if(a.operation==='offer'){
  const s=offerSite(w,r,a)!;(w.emergencyCare!.childStays??=[]).push(s);
  facts(w,s,r,[s.reviewer,s.child],r.name+'在谷口另请独立复核人签认，只抱送'+person(w,s.child)!.name+'去'+hall(w,s.hall)!.name+'临时借床，照护仍以原四餐及期限为限。');return null;
 }
 const s=s0!,p=person(w,s.child)!;
 switch(a.operation){
 case 'approve':s.status='approved';facts(w,s,r,[s.provider,p.id],r.name+'在原址独立同意这次具名抱送与临时借床。');break;
 case 'decline':s.status='declined';facts(w,s,r,[s.provider,p.id],r.name+'拒绝这次抱送及借宿，原有限喂养另行办理。');break;
 case 'stop':stop(w,s,r.name+'撤回了接送安排');break;
 case 'carry':if(!a.inTransit){
   const path=b&&findPath(w,r.at,b.door);if(!path||!r.activity||r.activity.action!==a)return '原谷口到共屋无可行道路';
   a.inTransit=true;r.activity.path=path;r.activity.target={...b!.door};r.activity.remaining=2;r.activity.travelProgress=0;s.pickedAt=w.minute;s.status='carrying';s.lastPosition={at:{...p.at},inside:p.inside,roomAt:p.roomAt?{...p.roomAt}:null};
   facts(w,s,r,[p.id],r.name+'在谷口实际接起'+p.name+'，给原监护人留下前往'+b!.name+'的存根。原账没有预留床位。');break;
  }else{
   if(!b||!at(r,b,'table',w)||commonsTableAccess(w,r,b)!=='open'||!coLocated(w,r,p,0))return '须带同一孩子抵达可用的公共桌台';
   const bed=freeCommonsBed(w,p,b);if(bed===null){stop(w,s,'到场时已无真实空床');return null;}
   const ends=Math.min(s.ends,...(w.commons?.stays??[]).filter(x=>x.residentId===p.id&&x.expiresAt>w.minute).map(x=>x.expiresAt));
   if(!w.commons||ends<=w.minute){stop(w,s,'实际可借期限已过');return null;};s.bed=bed;s.bedEnds=ends;s.lease=s.id+':bed';s.status='registered';
   w.commons.stays.push({id:s.lease,residentId:p.id,buildingId:b.id,bed,startedAt:w.minute,expiresAt:ends,endedAt:null,reason:null});
   facts(w,s,r,[p.id],r.name+'抱着'+p.name+'实到'+b.name+'桌台，登记第'+(bed+1)+'床至第'+ends+'分钟。原住户、户籍与监护不变。');break;
  }
 case 'bedside':{
  const slot=b&&roomLayout(w,b).slots.find(x=>x.key==='bed:'+s.bed);
  if(!b||!slot||!r.roomAt||r.inside!==b.id||!p.roomAt||!coLocated(w,r,p,0)||Math.abs(r.roomAt.x-slot.at.x)+Math.abs(r.roomAt.y-slot.at.y)!==1)return '须实际抱到登记床位旁';
  recordResidentMovement(w,p.id,p.roomAt,slot.at,b.id);p.roomAt={...slot.at};
  s.status='bedside';facts(w,s,r,[p.id],r.name+'实际将'+p.name+'安置在'+b.name+'第'+(s.bed!+1)+'床。');break;
 }
 case 'read':s.readers.push(r.id);if(!r.knownBuildings.includes(s.hall))r.knownBuildings.push(s.hall);facts(w,s,r,[],r.name+'亲读原谷口存根，得知原拟接待地点；尚未得知当前结果。');break;
 case 'visit':facts(w,s,r,[],r.name+'实际抵达原定共屋桌台，'+(beside(w,r,p)?'现场看见了孩子。':'未在身边见到孩子。'));break;
 case 'readBed':(s.bedReaders??=[]).push(r.id);facts(w,s,r,[],r.name+'在原共屋桌台读到孩子实际登记的第'+(s.bed!+1)+'张床，须到场寻找。');break;
 case 'visitBed':facts(w,s,r,[],r.name+'走到原床旁探访，'+(beside(w,r,p)?'现场见到孩子。':'此时没有在床旁找到孩子。'));break;
 case 'requestReturn':s.handback={guardian:r.id,event:facts(w,s,r,[s.provider,p.id],r.name+'当面提出接回'+p.name+'。').id};break;
 case 'return':s.returnedTo=s.handback!.guardian;s.status='returned';facts(w,s,r,[s.returnedTo,p.id],r.name+'与'+person(w,s.returnedTo)!.name+'在孩子身边实际交回临时照料。原借床沿用约定期限。');break;
 }
 return null;
}
export function syncChildStay(w:World){
 for(const s of stays(w)){
  if(!open(s))continue;
  if(!canWatch(w,s)){stop(w,s,'原照护、身体、监护或期限已失效');continue;}
  const r=person(w,s.provider)!,p=person(w,s.child)!,a=r.activity?.action;
  if(s.status==='carrying'&&!(a?.type==='childStay'&&a.operation==='carry'&&a.stayId===s.id&&a.inTransit)){stop(w,s,'抱送已在当前地点中断');continue;}
  if(s.status==='carrying'||s.status==='registered'&&a?.type==='childStay'&&a.operation==='bedside'&&a.stayId===s.id){
   const last=s.lastPosition;
   if(!last||!same(p.at,last.at)||p.inside!==last.inside||!!p.roomAt!==!!last.roomAt||p.roomAt&&last.roomAt&&!same(p.roomAt,last.roomAt)){stop(w,s,'接送人与孩子实际位置已分开');continue;}
   p.at={...r.at};p.inside=r.inside;p.roomAt=r.roomAt?{...r.roomAt}:null;
   s.lastPosition={at:{...p.at},inside:p.inside,roomAt:p.roomAt?{...p.roomAt}:null};
  }
 }
}
