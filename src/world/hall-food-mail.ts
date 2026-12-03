import type {Action,Building,FormalOpportunity,Resident,Vec,World} from '../shared/types.js';
import type {OutsideAidAction,AidNotice} from '../shared/outside-aid.js';
import type {HallAidDraft,HallAidOperation} from '../shared/hall-aid.js';
import {roomLayout} from '../shared/rooms.js';
import {movementRate} from './health.js';
import {distance,same,walkable} from './navigation.js';
import {coLocated} from './proximity.js';
import {socialRoomAccess} from './relationships.js';
import {canObserve} from './knowledge.js';
import {emitEvent,emitLedgerEvent} from './events.js';
import {knownAgeYears,DAY} from './time.js';
import {aboardFerry} from './ferry.js';

const hallOps:ReadonlySet<string>=new Set<HallAidOperation>(['readHallReceipt','visitHallPost','postAtHall','writeChildRequest','assentChildRequest','refuseChildRequest','fileChildRequest','cancelChildRequest','pickUpHallLetter','returnHallLetter','placeGateLetter','declineHallLetter','setDownHallLetter']);
export const isHallAid=(a:OutsideAidAction)=>hallOps.has(a.operation);
const person=(w:World,id?:string)=>w.residents.find(p=>p.id===id);
const alive=(p:Resident|undefined):p is Resident=>!!p&&p.status==='alive'&&p.residency!=='outside';
const years=(w:World,p:Resident)=>knownAgeYears(p.bornAt,w.minute)??-1;
const adult=(w:World,p:Resident|undefined):p is Resident=>alive(p)&&years(w,p)>=18&&p.canDecide&&p.canExpress&&p.health>0;
const halls=(w:World,r:Resident)=>w.buildings.filter(b=>b.kind==='lodge'&&b.ownerId==='commons'&&r.knownBuildings.includes(b.id));
const note=(w:World,id?:string)=>w.outsideAid?.notices.find(n=>n.id===id);
const draft=(w:World,id?:string)=>w.outsideAid?.hallDrafts?.find(d=>d.id===id);
const originalOpen=(w:World,n:AidNotice)=>!n.mail&&n.expiresAt>w.minute;
const otherRequest=(w:World,id:string)=>w.outsideAid?.notices.some(n=>n.requesterId===id&&n.withdrawnAt===null&&n.expiresAt>w.minute);
const original=(w:World,r:Resident)=>w.outsideAid?.notices.find(n=>n.hall?.status==='carried'&&n.hall.holderId===r.id);
const legalRoom=(w:World,r:Resident)=>!r.inside||w.buildings.some(b=>b.id===r.inside&&socialRoomAccess(w,r,b));
function meet(w:World,r:Resident,p:Resident){return alive(r)&&alive(p)&&legalRoom(w,r)&&legalRoom(w,p)&&!aboardFerry(w,r.id)&&!aboardFerry(w,p.id)&&coLocated(w,r,p,2);}
function authority(w:World,r:Resident,p:Resident){
 const age=years(w,p);if(!adult(w,r)||!alive(p)||p.refusesCare||age<0||age>=18||!meet(w,r,p)||!canObserve(w,r)||age>=6&&p.canDecide&&p.canExpress&&movementRate(w,p)>0)return;
 if(p.guardianIds.includes(r.id))return 'guardian' as const;
 if(p.health<=20&&p.hunger>=12&&!p.guardianIds.some(id=>{const g=person(w,id);return adult(w,g)&&meet(w,g,p);}))return 'immediate' as const;
}
function childReady(w:World,d:HallAidDraft,r:Resident,p:Resident){
 return w.minute<d.expiresAt&&d.guardianIds.length===p.guardianIds.length&&d.guardianIds.every(id=>p.guardianIds.includes(id))&&authority(w,r,p)===d.basis&&
   same(d.at,p.at)&&p.inside===d.inside&&(!d.inside||!!p.roomAt&&!!d.roomAt&&distance(p.roomAt,d.roomAt)<=2);
}
const atDesk=(w:World,r:Resident,b:Building)=>{const t=roomLayout(w,b).slots.find(t=>t.key==='table');return b.condition>0&&r.inside===b.id&&!!r.roomAt&&!!t&&distance(r.roomAt,t.at)<=1;};
const letterFact=(w:World,n:AidNotice,r:Resident,text:string)=>{const e=emitEvent(w,{kind:'care',actors:[r.id],place:{...r.at},text});n.eventIds.push(e.id);n.hall!.knownBy=[...new Set([...(n.hall!.knownBy??[]),...e.witnesses,r.id])];n.hall!.history.push({id:e.id,at:w.minute,text});return e;};
export function hallMailStop(w:World,r:Resident,a:Action):OutsideAidAction|null {
 if(a.type!=='outsideAid'||a.operation!=='refuseChildRequest'||Object.keys(a).some(k=>!['type','operation','draftId'].includes(k))||!alive(r)||!r.canExpress)return null;
 const d=draft(w,a.draftId),author=person(w,d?.authorId);
 return d&&d.childId===r.id&&['awaiting','held'].includes(d.status)&&w.minute<d.expiresAt&&author&&meet(w,r,author)?a:null;
}
export function hallMailStops(w:World,r:Resident):FormalOpportunity[]{
 return (w.outsideAid?.hallDrafts??[]).flatMap(d=>{const a:OutsideAidAction={type:'outsideAid',operation:'refuseChildRequest',draftId:d.id};return hallMailStop(w,r,a)?[{id:'care.stop.hall-aid.'+d.id,label:'本人当面谢绝这一次代记食品求助，原照护和财产权保留。',action:a}]:[];});
}
export function hallMailReason(w:World,r:Resident,a:OutsideAidAction):string|null {
 if(w.mode!=='formal'||!w.frontierSeasons||!w.foreignTrade||!alive(r))return '没有正式共屋与可核实的原驿路';
 if(a.operation==='refuseChildRequest')return hallMailStop(w,r,a)?null:'只有当面表达的原孩子能停止这一次尚未寄出的代记';
 if(!r.canExpress||!r.canDecide||aboardFerry(w,r.id))return '须本人能够答复，并实际在谷内';
 const b=halls(w,r).find(b=>b.id===a.buildingId),d=draft(w,a.draftId),n=note(w,a.noticeId),h=n?.hall;
 if(a.operation==='visitHallPost')return b&&!atDesk(w,r,b)&&years(w,r)>=6?null:'本人应前往自己知道的共屋桌台';
 if(a.operation==='postAtHall')return b&&years(w,r)>=6&&!otherRequest(w,r.id)?null:'本人须知道共屋，且未有同一人的有效原信';
 if(a.operation==='writeChildRequest'){
  const p=person(w,a.childId);return b&&p&&authority(w,r,p)&&!otherRequest(w,p.id)&&!w.outsideAid?.hallDrafts?.some(d=>d.childId===p.id&&['awaiting','held'].includes(d.status)&&d.expiresAt>w.minute)?null:'缺少本人实际在场、孩子的有限监护或眼前急迫情况，或已有原件';
 }
 if(a.operation==='assentChildRequest'){
  const author=person(w,d?.authorId);return d?.status==='awaiting'&&d.childId===r.id&&r.canDecide&&r.canExpress&&author&&childReady(w,d,author,r)?null:'须由能答复的原孩子在原现场面对记录人同意';
 }
 if(a.operation==='cancelChildRequest')return d?.authorId===r.id&&['awaiting','held'].includes(d.status)?null:'原记录人可收回尚未寄出的记录';
 if(a.operation==='fileChildRequest')return d?.authorId===r.id&&d.status==='held'&&w.minute<d.expiresAt&&!otherRequest(w,d.childId)&&b?.id===d.buildingId&&(!d.needsAssent||d.assentedAt!==undefined)?null:'须携带本人原记录与必要的孩子同意到原共屋';
 if(a.operation==='readHallReceipt')return n&&h&&b?.id===h.buildingId&&atDesk(w,r,b)&&years(w,r)>=6&&!h.knownBy?.includes(r.id)?null:'须在原共屋桌台亲眼读到该份原始存根';
 if(!n||!h||!adult(w,r))return '缺少这封共屋原件或携信人的能力';
 if(a.operation==='returnHallLetter')return h.status==='carried'&&h.holderId===r.id&&b?.id===h.buildingId?null:'只有原持信人可亲自送回原共屋';
 if(a.operation==='setDownHallLetter')return h.status==='carried'&&h.holderId===r.id?null:'只有本人能在原地放下亲自保管的原信';
 if(a.operation==='placeGateLetter')return h.status==='carried'&&h.holderId===r.id&&originalOpen(w,n)?null:'须携仍有效的这封原信实际去谷口交接';
 if(!b||b.id!==h.buildingId||!atDesk(w,r,b)||!originalOpen(w,n)||h.status!=='hall'||h.declinedBy.includes(r.id))return '桌前没有本人可再答复的这份原信';
 if(a.operation==='pickUpHallLetter'&&original(w,r))return '请先安置本人已有的原信';
 return a.operation==='pickUpHallLetter'||a.operation==='declineHallLetter'?null:'不属于共屋原件的行动';
}
export function hallMailTarget(w:World,r:Resident,a:OutsideAidAction){
 const error=hallMailReason(w,r,a),hall=halls(w,r).find(b=>b.id===a.buildingId);
 const where=a.operation==='placeGateLetter'?w.foreignTrade?.station:['readHallReceipt','visitHallPost','postAtHall','fileChildRequest','returnHallLetter','pickUpHallLetter','declineHallLetter'].includes(a.operation)?hall?.door:r.at;
 return {target:{...where??r.at},duration:1,...(error?{error}:{})};
}
function post(w:World,r:Resident,p:Pick<Resident,'id'|'name'>,b:Building,d?:HallAidDraft){
 const state=w.outsideAid!,id='aid-notice:'+w.id+':'+state.nextSerial++,n:AidNotice={id,requesterId:p.id,requesterName:p.name,knownPeople:1,need:'food',at:{...w.foreignTrade!.station},postedAt:w.minute,expiresAt:d?.expiresAt??w.minute+3*DAY,withdrawnAt:null,mail:null,eventIds:[],
  hall:{buildingId:b.id,authorId:r.id,recordedAt:d?.createdAt??w.minute,writtenAt:{...d?.at??r.at},...(d?{draftId:d.id}:{}),status:'hall',declinedBy:[],history:[]}};
 state.notices.push(n);letterFact(w,n,r,r.name+'在'+b.name+'桌台放下食品求助原件 '+id+'，只为'+p.name+'一人，领取点在谷口。'+(d?'依据第'+d.createdAt+'分钟的当面记录。':'本人自述。')+'须由实际来桌前的成年人自愿捎带。');
 if(d){d.noticeId=id;d.status='filed';}
}
export function completeHallMail(w:World,r:Resident,a:OutsideAidAction){
 if(a.operation==='visitHallPost'){const b=halls(w,r).find(b=>b.id===a.buildingId);return b&&atDesk(w,r,b)?null:'须亲自走到已知共屋的桌台';}
 const error=hallMailReason(w,r,a);if(error)return error;
 const st=w.outsideAid!,b=halls(w,r).find(b=>b.id===a.buildingId),d=draft(w,a.draftId),n=note(w,a.noticeId),h=n?.hall;
 if(['postAtHall','fileChildRequest','returnHallLetter','pickUpHallLetter','declineHallLetter'].includes(a.operation)&&(!b||!atDesk(w,r,b)))return '尚未实际抵达指定共屋桌台';
 if(a.operation==='readHallReceipt'){
  const e=emitEvent(w,{kind:'care',actors:[r.id],witnesses:[r.id],place:{...r.at},text:r.name+'在共屋原桌台读到食品信 '+n!.id+' 的存根：'+n!.requesterName+'一人，谷口联系，截止第'+n!.expiresAt+'分钟。桌台存根尚无远处答复。'});h!.knownBy=[...new Set([...(h!.knownBy??[]),r.id])];n!.eventIds.push(e.id);return null;
 }
 if(a.operation==='postAtHall'){post(w,r,r,b!);return null;}
 if(a.operation==='writeChildRequest'){
  const p=person(w,a.childId)!,basis=authority(w,r,p)!,needsAssent=p.canExpress;
  const e=emitEvent(w,{kind:'care',actors:[r.id],witnesses:[r.id,p.id],place:{...r.at},text:r.name+'在'+p.name+'身边记录当次一人食品求助。'+(needsAssent?'等待孩子本人当面答复。':'现场孩子无法表达，记录只限原见闻与食品，后续接待另办。')});
  const data:HallAidDraft={id:'aid-draft:'+w.id+':'+st.nextSerial++,authorId:r.id,childId:p.id,childName:p.name,buildingId:b!.id,basis,createdAt:w.minute,expiresAt:w.minute+3*DAY,at:{...p.at},inside:p.inside,roomAt:p.roomAt?{...p.roomAt}:null,status:needsAssent?'awaiting':'held',guardianIds:[...p.guardianIds],needsAssent,facts:[e.id]};
  (st.hallDrafts??=[]).push(data);p.revision++;p.decisionDue=w.minute;return null;
 }
 if(a.operation==='assentChildRequest'||a.operation==='refuseChildRequest'||a.operation==='cancelChildRequest'){
  d!.status=a.operation==='assentChildRequest'?'held':a.operation==='refuseChildRequest'?'declined':'withdrawn';if(a.operation==='assentChildRequest')d!.assentedAt=w.minute;
  const e=emitEvent(w,{kind:'care',actors:[r.id],witnesses:[r.id,d!.authorId,d!.childId],place:{...r.at},text:r.name+(a.operation==='assentChildRequest'?'当面同意这份实名食品求助记录。':a.operation==='refuseChildRequest'?'当面拒绝这份记录，不授权寄出原件。':'撤回尚未寄出的原件。')});d!.facts.push(e.id);return null;
 }
 if(a.operation==='fileChildRequest'){post(w,r,person(w,d!.childId)??{id:d!.childId,name:d!.childName??d!.childId},b!,d);return null;}
 if(a.operation==='setDownHallLetter'){h!.status='stranded';h!.stranded={at:{...r.at},inside:r.inside,roomAt:r.roomAt?{...r.roomAt}:null};delete h!.holderId;letterFact(w,n!,r,r.name+'决定就地放下这封原信，原件留在当前实位，尚未投递。');return null;}
 if(a.operation==='placeGateLetter'){
  if(r.inside||!same(r.at,w.foreignTrade!.station)||!walkable(w,r.at))return '原信仍在本人手中，须实到谷口交接点';
  h!.status='gate';delete h!.holderId;letterFact(w,n!,r,r.name+'把从共屋取出的那封原件 '+n!.id+'亲自送至谷口，待有原商路的具名访客本人决定是否捎信出谷。');return null;
 }
 if(a.operation==='returnHallLetter'){h!.status='hall';delete h!.holderId;letterFact(w,n!,r,r.name+'亲自把同一封信送回原共屋桌台。');}
 else if(a.operation==='pickUpHallLetter'){h!.status='carried';h!.holderId=r.id;letterFact(w,n!,r,r.name+'在共屋桌台本人自愿接过原件 '+n!.id+'。信现随本人，未出谷也未交予商人。');}
 else{h!.declinedBy.push(r.id);letterFact(w,n!,r,r.name+'在共屋看到原件后婉拒本次捎信，原信留在桌台。');}
 return null;
}
export function hallMailChoices(w:World,r:Resident,suggestRequest=true):FormalOpportunity[]{
 const out:FormalOpportunity[]=[];if(!w.frontierSeasons||!w.outsideAid||!alive(r))return out;
 const add=(a:OutsideAidAction,label:string)=>{if(!hallMailReason(w,r,a))out.push({id:'hall-aid.'+a.operation+'.'+(a.noticeId??a.draftId??a.childId??a.buildingId),label,action:a});};
 for(const b of halls(w,r).slice(0,2)){
  const at=(operation:OutsideAidAction['operation']):OutsideAidAction=>({type:'outsideAid',operation,buildingId:b.id});
  add(at('visitHallPost'),'亲自到'+b.name+'桌台看看有无食品求助原信，到场才知道。');
  if(suggestRequest||atDesk(w,r,b))add(at('postAtHall'),'去'+b.name+'桌台留下本人一人食品求助，三日内在谷口联系，由来桌前的人决定是否捎带。');
  for(const p of w.residents)if(p.id!==r.id&&authority(w,r,p))add({...at('writeChildRequest'),childId:p.id},'当面为不能独自出行的'+p.name+'记录这一次食品请求，送往'+b.name+'。');
  for(const n of w.outsideAid.notices)if(n.hall?.buildingId===b.id){
   add({...at('readHallReceipt'),noticeId:n.id},'亲自在原桌台阅读'+n.requesterName+'一人的求助存根和原定联络期限。');
   add({...at('pickUpHallLetter'),noticeId:n.id},'本人在桌前自愿接过'+n.requesterName+'一人的原信，另选送往谷口或亲自退回。');
   add({...at('declineHallLetter'),noticeId:n.id},'本人阅读'+n.requesterName+'的一封原信后谢绝此次捎带。');
   add({...at('returnHallLetter'),noticeId:n.id},'亲自返回'+b.name+'退还手上原件。');
  }
 }
 for(const d of w.outsideAid.hallDrafts??[]){add({type:'outsideAid',operation:'assentChildRequest',draftId:d.id},'本人当面同意把这一次原址食品求助送往共屋。');add({type:'outsideAid',operation:'cancelChildRequest',draftId:d.id},'本人撤回这份尚未寄出的原记录。');add({type:'outsideAid',operation:'fileChildRequest',draftId:d.id,buildingId:d.buildingId},'本人把这次真实现场记录实际送到原共屋桌台，等其他人自己决定是否带走。');}
 const held=original(w,r);if(held)add({type:'outsideAid',operation:'setDownHallLetter',noticeId:held.id},'本人就地放下原信，停止此次携带，信留在当前实际位置。');if(held)add({type:'outsideAid',operation:'placeGateLetter',noticeId:held.id},'本人将随身原件实际送至谷口；仍须具名访客本人独立决定是否出谷。');
 return out;
}
export function advanceHallMail(w:World){
 for(const d of w.outsideAid?.hallDrafts??[]){
  if(!['awaiting','held'].includes(d.status))continue;
  if(w.minute>=d.expiresAt){d.status='expired';continue;}
  const child=person(w,d.childId),author=person(w,d.authorId);
  if(d.status!=='held'||d.needsAssent||!child?.canExpress||!author||!meet(w,author,child)||!canObserve(w,author))continue;
  d.needsAssent=true;d.status=authority(w,author,child)===d.basis?'awaiting':'withdrawn';
  const e=emitEvent(w,{kind:'care',actors:[author.id],witnesses:[author.id,child.id],place:{...author.at},text:author.name+'当面见到孩子已能表达，原代记件须由孩子在场确认或重新提出。'});d.facts.push(e.id);child.revision++;child.decisionDue=w.minute;
 }
 for(const n of w.outsideAid?.notices??[]){const h=n.hall;if(!h||h.status!=='carried')continue;const r=person(w,h.holderId);if(!r||r.status!=='dead')continue;
  h.status='stranded';h.stranded={at:{...r.at},inside:r.inside,roomAt:r.roomAt??null};const e=emitLedgerEvent(w,{kind:'care',actors:[],place:{...r.at},roomId:r.inside,text:'食品求助原件 '+n.id+' 随原持信人留在实际原址，尚未交信。'});h.history.push({id:e.id,at:w.minute,text:e.text});n.eventIds.push(e.id);}
}
export function pendingHallLetter(w:World,r:Resident){return original(w,r)?.id;}
