import type {BoatAidMeeting,BoatAidPacket,HeldFerryEndpoint} from '../shared/ferry-aid.js';
import type {FerryAction,HeldFerryContact} from '../shared/ferry.js';
import type {FormalOpportunity,Resident,World} from '../shared/types.js';
import {emitEvent} from './events.js';
import {heldFerryContact,heldFerryEndpoint,sameHeldFerryContact} from './ferry.js';
import {rescueAuthority} from './medical-transport.js';
import {distance,same} from './navigation.js';
import {knownAgeYears} from './time.js';

const handoverMinutes=5;
const responseMinutes=30;
const useMinutes=60;
const person=(w:World,id?:string)=>w.residents.find(r=>r.id===id);
const packet=(w:World,id?:string)=>w.ferries?.aidPackets?.find(p=>p.id===id);
const adult=(w:World,r:Resident)=>r.status==='alive'&&r.canDecide&&r.canExpress&&(knownAgeYears(r.bornAt,w.minute)??0)>=18;
const sameStop=(a:HeldFerryEndpoint,b:HeldFerryEndpoint)=>!!b?.water&&a.tripId===b.tripId&&a.boatId===b.boatId&&a.holdSerial===b.holdSerial&&same(a.water,b.water);
export const isBoatAid=(a:FerryAction)=>['offerBoatAid','acceptBoatAid','declineBoatAid','withdrawBoatAid'].includes(a.operation);

function patientAtReceiver(w:World,helper:Resident,to:HeldFerryContact){
 const patient=person(w,to?.patientId),stop=heldFerryEndpoint(w,helper),contact=patient&&heldFerryContact(w,helper,patient);
 if(!patient||!stop||!contact||!sameHeldFerryContact(contact,to)||!adult(w,helper)||helper.skills.care<1||patient.canDecide&&patient.canExpress)return null;
 return rescueAuthority(w,helper,patient,undefined,false,2,'held')?patient:null;
}
function currentMeeting(w:World,donor:Resident,helper:Resident,patient:Resident):BoatAidMeeting|null {
 const from=heldFerryEndpoint(w,donor),to=heldFerryContact(w,helper,patient),receiver=heldFerryEndpoint(w,helper);
 if(!from||!to||!receiver||!adult(w,donor)||from.tripId===to.tripId||from.boatId===to.boatId||distance(from.water,to.water)!==1)return null;
 if(w.ferries!.boats.some(b=>b.id!==from.boatId&&b.id!==to.boatId&&(same(b.at,from.water)||same(b.at,to.water))))return null;
 return patientAtReceiver(w,helper,to)?{donor:from,receiver:to}:null;
}
function liveMeeting(w:World,donorId:string,helperId:string,meeting:BoatAidMeeting){
 const donor=person(w,donorId),helper=person(w,helperId),patient=person(w,meeting?.receiver?.patientId);
 const current=donor&&helper&&patient&&currentMeeting(w,donor,helper,patient);
 return !!current&&sameStop(current.donor,meeting.donor)&&sameHeldFerryContact(current.receiver,meeting.receiver);
}
function hasPacket(donor:Resident){return (donor.inventory.medicine??0)>=1&&(donor.inventory.water??0)>=1;}
function note(w:World,actor:Resident,p:BoatAidPacket,text:string,exchange=false){
 const trips=w.ferries?.trips.filter(t=>t.aboard.includes(actor.id)||(exchange&&(t.id===p.meeting.donor.tripId||t.id===p.meeting.receiver.tripId)))??[];
 const attendees=trips.flatMap(t=>t.aboard);
 emitEvent(w,{kind:'care',actors:exchange?[actor.id,actor.id===p.donorId?p.helperId:p.donorId]:[actor.id],place:{...actor.at},roomId:null,witnesses:attendees,
  text:`船间补给 ${p.id} · ${text}`});
}
function release(w:World,p:BoatAidPacket,status:'released'|'refused'|'withdrawn'|'expired',text:string,actor?:Resident){
 const owner=person(w,p.status==='offered'?p.donorId:p.helperId);
 if(!owner)return;
 const inventory=owner.status==='dead'?w.estates.find(e=>e.personId===owner.id)?.inventory:owner.inventory;
 if(!inventory)return;
 inventory.medicine=(inventory.medicine??0)+1;inventory.water=(inventory.water??0)+1;
 p.status=status;owner.revision++;
 note(w,actor??owner,p,text+`，未用的1药剂和1清水归${owner.name}，保留在原物主实际所在处。`,!!actor);
}

export function boatAidReason(w:World,r:Resident,a:FerryAction):string|null {
 if(!adult(w,r))return '须由有能力决定与表达的船上成年人亲自办理';
 if(a.operation==='offerBoatAid'){
  if(a.boatAidId||!a.personId||!a.boatAidMeeting||a.tripId!==a.boatAidMeeting.donor?.tripId||!liveMeeting(w,r.id,a.personId,a.boatAidMeeting))return '两艘原船须停在同一水道的相邻开放水格，指定照护者须仍在原患者所在船且具备本次照护权限';
  if(!hasPacket(r))return '须本人实际拥有1药剂和1清水';
  const active=(w.ferries?.aidPackets??[]).some(p=>['offered','received','inUse'].includes(p.status)&&(p.meeting.receiver.patientId===a.boatAidMeeting!.receiver.patientId||p.donorId===r.id&&p.status==='offered'));
  return active?'已有仍有效的本人递送或该患者补给':null;
 }
 const p=packet(w,a.boatAidId);
 if(!p||a.boatAidMeeting||a.personId||p.status!=='offered'||w.minute>=p.expiresAt||!liveMeeting(w,p.donorId,p.helperId,p.meeting))return '原停点、具名照护权限或补给期限已改变';
 const sender=a.operation==='withdrawBoatAid';
 return r.id===(sender?p.donorId:p.helperId)&&a.tripId===(sender?p.meeting.donor.tripId:p.meeting.receiver.tripId)?null:'须由原提议者撤回，或由原具名照护者亲自应答';
}
export function boatAidTarget(w:World,r:Resident,a:FerryAction){
 const error=boatAidReason(w,r,a);
 return {target:{...r.at},duration:error?0:handoverMinutes,...(error?{error}:{})};
}
export function workBoatAid(w:World,r:Resident,a:FerryAction){
 const activity=r.activity;
 return !activity||activity.action!==a||activity.path.length||activity.room||!same(r.at,activity.target)?'须在自己原船的水格完成现场交接工时':boatAidReason(w,r,a);
}
export function completeBoatAid(w:World,r:Resident,a:FerryAction){
 const problem=workBoatAid(w,r,a);
 if(problem)return problem;
 if(r.activity!.remaining>1e-8)return '现场交接还没有工作足5分钟';
 if(a.operation==='offerBoatAid'){
  const state=w.ferries!,p:BoatAidPacket={id:'boat-aid:'+state.nextSerial++,donorId:r.id,helperId:a.personId!,meeting:structuredClone(a.boatAidMeeting!),
   offeredAt:w.minute,expiresAt:w.minute+responseMinutes,status:'offered'};
  r.inventory.medicine!--;r.inventory.water!--;(state.aidPackets??=[]).push(p);r.revision++;
  const helper=person(w,p.helperId)!;
  note(w,r,p,`${r.name}在水格(${p.meeting.donor.water.x},${p.meeting.donor.water.y})留出本人1药剂和1清水，向相邻原船(${p.meeting.receiver.water.x},${p.meeting.receiver.water.y})的${helper.name}提出递送，等待对方独立答复。`,true);
  helper.revision++;helper.decisionDue=Math.min(helper.decisionDue,w.minute);
 }else{
  const p=packet(w,a.boatAidId)!;
  if(a.operation==='acceptBoatAid'){
   const donor=person(w,p.donorId)!;
   p.status='received';p.receivedAt=w.minute;p.expiresAt=w.minute+useMinutes;r.revision++;
   note(w,r,p,`${r.name}在本船完成5分钟交接，接过${donor.name}从相邻原船递来的1药剂和1清水，留在本船供原具名照护。照护仍须本人另选并完成。`,true);
  }else release(w,p,a.operation==='declineBoatAid'?'refused':'withdrawn',`${r.name}亲自${a.operation==='declineBoatAid'?'谢绝':'撤回'}这份相邻船只递送`,r);
 }
 return null;
}

/** A delivered kit now belongs to the recipient on their own ship; the donor may leave. */
export function receivedBoatAid(w:World,r:Resident,contact:HeldFerryContact,id?:string){
 return w.ferries?.aidPackets?.find(p=>p.helperId===r.id&&p.status==='received'&&p.expiresAt>w.minute&&
  (id===undefined||p.id===id)&&sameHeldFerryContact(contact,p.meeting.receiver)&&patientAtReceiver(w,r,contact));
}
export function usingBoatAid(w:World,r:Resident,contact:HeldFerryContact,id:string){
 const p=packet(w,id);
 return !!p&&p.status==='inUse'&&p.helperId===r.id&&sameHeldFerryContact(contact,p.meeting.receiver)&&!!patientAtReceiver(w,r,contact);
}
export function startBoatAidUse(p:BoatAidPacket){p.status='inUse';}
export function finishBoatAidUse(w:World,id:string,state:'used'|'released'){
 const p=packet(w,id);if(p?.status==='inUse')p.status=state;
}
export function advanceBoatAid(w:World){
 const state=w.ferries,packets=state?.aidPackets;if(!state||!packets?.length)return;
 for(const p of packets){
  if(p.status==='offered'&&(w.minute>=p.expiresAt||!liveMeeting(w,p.donorId,p.helperId,p.meeting)))release(w,p,'expired','两艘原船的停点、授权或递送期限已变');
  const helper=person(w,p.helperId);
  if(p.status==='received'&&(w.minute>=p.expiresAt||!helper||!patientAtReceiver(w,helper,p.meeting.receiver)))release(w,p,'released','已实际收到的补给因原定稳护机会结束转入接收人随身或遗产');
 }
 if(packets.length>100)state.aidPackets=packets.filter((p,i)=>['offered','received','inUse'].includes(p.status)||i>=packets.length-80);
}
export function boatAidChoices(w:World,r:Resident):FormalOpportunity[]{
 const from=heldFerryEndpoint(w,r);
 if(!from||!adult(w,r))return [];
 const choices:FormalOpportunity[]=[];
 const add=(id:string,label:string,a:FerryAction)=>{if(!boatAidReason(w,r,a))choices.push({id:'ferry.boat-aid.'+id,label,action:a});};
 for(const p of w.ferries?.aidPackets??[]){
  if(p.status!=='offered')continue;
  const common={type:'ferry' as const,boatAidId:p.id,tripId:from.tripId};
  if(p.helperId===r.id){
   add(p.id+'.accept',`本人在原船接过${person(w,p.donorId)?.name}从相邻原船递来的1药剂和1清水，原地实际交接5分钟。随后另选原船有限稳护`,{...common,operation:'acceptBoatAid'});
   add(p.id+'.decline','亲自在原船谢绝这份递送，药剂及清水归原赠与人',{...common,operation:'declineBoatAid'});
  }else if(p.donorId===r.id)add(p.id+'.withdraw','撤回仍未实际过手的本人补给，领回原药剂和清水',{...common,operation:'withdrawBoatAid'});
 }
 if(!hasPacket(r))return choices;
 for(const t of w.ferries!.trips){
  if(t.phase!=='held'||from.tripId===t.id)continue;
  const b=w.ferries!.boats.find(b=>b.id===t.boatId);
  if(!b||distance(from.water,b.at)!==1)continue;
  const actors=t.aboard.map(id=>person(w,id)).filter((p):p is Resident=>!!p);
  for(const helper of actors)for(const patient of actors){
   const meeting=currentMeeting(w,r,helper,patient);
   if(meeting)add(`offer.${t.id}.${helper.id}.${patient.id}`,`原地向相邻停船上的${helper.name}提出递送本人1药剂、1清水，用于同船的${patient.name}本次稳护。对方须独立接受；未过手的补给仍归本人`,{type:'ferry',operation:'offerBoatAid',tripId:from.tripId,personId:helper.id,boatAidMeeting:meeting});
  }
 }
 return choices;
}
