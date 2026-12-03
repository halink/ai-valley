import {successionChoices,readSuccessions,handleSuccession,successionLabel} from './basin-succession.js';
import type {Action,Resident,World} from '../shared/types.js';
import type {BasinConveyance,BasinDeedAction,BasinDeeds,BasinOffer,BasinParcel} from '../shared/basin-deeds.js';
import {BASIN_FIELD,BASIN_FIELD_AT} from '../shared/basin-farm.js';
import {BASIN_HOME,cabinDoor} from '../shared/basin-home.js';
import {canLeaveSouthGate,checkSouthGate,southGate,witnessRegionalWork} from './basin-journey.js';
import {knownAgeYears} from './time.js';
import {deathProof} from './knowledge.js';
import {estateHeirs} from './production.js';
import {pendingEstateReturns} from './estate-pending.js';
import {hasEstateDebt} from './debt.js';
import {emitLedgerEvent} from './events.js';

const person=(w:World,id:string)=>w.residents.find(r=>r.id===id);
const site=(w:World,parcel:BasinParcel)=>parcel==='field'?w.mvpBasin?.farm:w.mvpBasin?.house;
const book=(w:World):BasinDeeds=>w.mvpBasin!.deeds??={version:1,offers:[],changes:[]};
const isOpen=(o:BasinOffer,minute:number)=>o.status==='open'&&o.ends>minute;
const capable=(w:World,r:Resident|undefined)=>!!r&&r.status==='alive'&&r.canDecide&&r.canExpress&&(knownAgeYears(r.bornAt,w.minute)??0)>=18;
const title=(parcel:BasinParcel)=>parcel==='field'?'南口东畦':'西坡宅';
const name=(w:World,id:string)=>person(w,id)?.name??'居民';
function condition(w:World,p:BasinParcel,inherit:boolean,retainResidents=false):string|null{
 if(p==='field')return !inherit&&w.mvpBasin?.farm?.crop?'田中有原持权人的芜菁，须先收割才可自愿让田':null;
 const h=w.mvpBasin?.house;if(!h?.building||h.work.some(c=>c.completedAt===null))return '宅屋尚未完整交付，施工材料与工时留原处';
 if(h.annex&&h.annex.completed===null||h.households?.some(a=>a.status==='open'||a.status==='travel'))return '原宅尚有在建寝间或未结家庭合迁约';
 if(!retainResidents&&h.building.residents.some(id=>!inherit||person(w,id)?.status!=='dead'))return '屋内仍有登记住户及床位，不能变更产权';
 return null;
}
function inheritance(w:World,r:Resident,id:string):string|null{
 if(!deathProof(w,r,id)||person(w,id)?.status!=='dead'||!w.estates.some(e=>e.personId===id&&e.status==='protected'))return '须本人实际取得死亡证据，原遗产仍受保全';
 if(pendingEstateReturns(w,id)||hasEstateDebt(w,id))return '原遗产尚有待返还权益或债务';
 const heirs=estateHeirs(w,id);
 if(heirs.length!==1||heirs[0]!==r.id||!capable(w,r))return '仅唯一明确的成年法定继承人可独立登记整项权利，其他份额受保护';
 return null;
}
export function basinDeedChoices(w:World,r:Resident):BasinDeedAction[]{
 if(!canLeaveSouthGate(w,r))return [];
 const offers=w.mvpBasin?.deeds?.offers??[],out:BasinDeedAction[]=[];
 for(const parcel of ['field','cabin'] as const){
  const s=site(w,parcel)?.seen[r.id];if(!s?.ownerId)continue;
  out.push(...successionChoices(w,r,parcel));
  if(s.ownerId===r.id&&!offers.some(o=>o.parcel===parcel&&o.from===r.id&&o.known[r.id]==='open'&&o.ends>w.minute)){
   for(const id of r.knownPeople)if(id!==r.id&&!deathProof(w,r,id))out.push({type:'basinDeed',parcel,operation:'offer',recipient:id});
  }
  if(s.ownerId!==r.id&&deathProof(w,r,s.ownerId)&&!inheritance(w,r,s.ownerId))out.push({type:'basinDeed',parcel,operation:'inherit',deceased:s.ownerId});
  for(const o of offers.filter(o=>o.parcel===parcel&&o.known[r.id]==='open'&&o.ends>w.minute)){
   if(o.from===r.id)out.push({type:'basinDeed',parcel,operation:'withdraw',offerId:o.id});
   if(o.to===r.id)for(const operation of ['accept','decline'] as const)out.push({type:'basinDeed',parcel,operation,offerId:o.id});
  }
 }
 return out;
}
/** Discretionary idle-time rule. Neither market notices nor deaths reach a resident remotely. */
export function chooseBasinDeedRule(w:World,r:Resident):{action:Action;reason:string}|null{
 if(!canLeaveSouthGate(w,r))return null;
 const options=basinDeedChoices(w,r);
 for(const a of options){
  if(a.operation==='registerSuccession')return {action:a,reason:'本人亲读原件时全体已签，亲赴原址办理承继'};
  if(a.operation==='assentSuccession'){
   const offer=w.mvpBasin?.deeds?.successions?.find(e=>e.id===a.agreementId);
   const agree=offer&&(offer.recipient===r.id||r.relations.some(v=>v.targetId===offer.recipient&&(v.partner==='married'||v.trust>0)));
   const selected=agree?a:options.find(o=>o.operation==='refuseSuccession'&&o.agreementId===a.agreementId);
   if(selected)return {action:selected,reason:agree?'本人按亲读的原件同意指定受领人':'本人决定保留当前份额，拒绝这份处分'};
  }
  if(a.operation==='nominate'&&a.recipient===r.id&&!w.mvpBasin?.deeds?.successions?.some(e=>e.parcel===a.parcel&&e.deceased===a.deceased&&e.proposer===r.id))return {action:a,reason:'已亲自核实死亡和原址，向其他份额人提出一份由本人承继的具体方案'};
  if(a.operation==='inherit')return {action:a,reason:'本人已有死亡证据，亲赴原地申请独立承继'};
  if(a.operation==='accept'||a.operation==='decline'){
   const wish=a.parcel==='field'?(r.inventory.seed??0)>0:r.homeId!==BASIN_HOME;
   if((a.operation==='accept')===wish)return {action:a,reason:wish?'本人查过这项要约，决定取得可使用的地权':'本人已查过要约，决定留用原有生活安排'};
  }
 }
 const spouse=r.relations.find(rel=>rel.partner==='married'&&r.knownPeople.includes(rel.targetId))?.targetId;
 const prior=w.mvpBasin?.deeds?.offers??[];
 const grant=options.find(a=>a.operation==='offer'&&a.recipient===spouse&&
  !prior.some(o=>o.from===r.id&&o.parcel===a.parcel)&&
  (a.parcel==='field'?w.mvpBasin?.farm?.seen[r.id]?.crop===null&&r.skills.building>r.skills.farming&&w.plots.some(p=>p.ownerId===r.id):
   w.mvpBasin?.house?.declinedAt!=null&&r.homeId!==BASIN_HOME));
 if(grant)return {action:grant,reason:'本人保有原有住处或菜园，自愿到地界登记一项给伴侣的要约，是否接受由对方决定'};
 for(const parcel of ['field','cabin'] as const){
  const sight=site(w,parcel)?.seen[r.id];if(!sight?.ownerId||sight.ownerId===r.id||w.minute-sight.at<720)continue;
  if(!r.knownPeople.includes(sight.ownerId))continue;
  return {action:parcel==='field'?{type:'basinFarm',operation:'inspect'}:{type:'basinHome',operation:'inspect'},reason:'闲时重访半日前亲见的熟人用地，查阅留在地界的登记'};
 }
 return null;
}
export function deedLabel(w:World,a:BasinDeedAction):string{
 const land=title(a.parcel);
 if(a.operation==='nominate'||a.operation==='assentSuccession'||a.operation==='refuseSuccession'||a.operation==='registerSuccession')return land+' · '+successionLabel(w,a);
 if(a.operation==='offer')return '到'+land+'登记把整项权利无偿让给'+name(w,a.recipient)+'的要约，等本人到场查阅和选择';
 if(a.operation==='inherit')return '带本人取得的死亡证据到'+land+'申请承继'+name(w,a.deceased)+'的原权利';
 return '到'+land+({accept:'独立接受已查阅的让权要约',decline:'拒绝已查阅的让权要约',withdraw:'撤回本人尚未成交的要约'}[a.operation]);
}
export function basinDeedReason(w:World,r:Resident,a:BasinDeedAction,atGate=false):string|null{
 const keys=Object.keys(a).sort().join(',');
 const selected=basinDeedChoices(w,r).some(c=>Object.keys(c).sort().join(',')===keys&&Object.entries(c).every(([k,v])=>a[k as keyof BasinDeedAction]===v));
 return selected?checkSouthGate(w,r,atGate):'本人尚无这项勘察、要约、死亡证据或办理权限';
}
function record(w:World,r:Resident,p:BasinParcel,text:string){
 const event=emitLedgerEvent(w,{kind:'action',actors:[r.id],place:{...southGate},regionalLocation:{...r.regionalLocation!},
  basinDeed:{parcel:p,at:{...(p==='field'?BASIN_FIELD_AT:cabinDoor)}},text:r.name+'在'+title(p)+'地界'+text+'。'});
 witnessRegionalWork(w,r,event);return event;
}
export function readBasinDeeds(w:World,r:Resident,p:BasinParcel):void{
 readSuccessions(w,r,p,text=>record(w,r,p,text));
 for(const o of w.mvpBasin?.deeds?.offers??[]){
  if(o.parcel!==p||r.id!==o.from&&r.id!==o.to)continue;
  if(o.status==='open'&&(w.minute>=o.ends||person(w,o.from)?.status==='dead'||person(w,o.to)?.status==='dead')){
   o.status='expired';o.closed=w.minute;
  }
  if(o.known[r.id]!==o.status){o.known[r.id]=o.status;record(w,r,p,'查见登记给'+name(w,o.to)+'的要约'+({open:'仍可由本人决定',refused:'已被拒绝',withdrawn:'已撤回',expired:'已失效',accepted:'已成交'}[o.status]));}
 }
}
function transfer(w:World,c:BasinConveyance){
 const s=site(w,c.parcel)!;s.ownerId=c.to;
 if(c.parcel==='cabin'){
  const h=w.mvpBasin!.house!;h.building!.ownerId=c.to;
  if(h.move&&person(w,h.move.residentId)?.status==='dead'){
   (h.pastMoves??=[]).push(h.move);h.move=null;h.building!.residents=h.building!.residents.filter(id=>person(w,id)?.status==='alive');
  }
  if(h.declinedAt!==null){(h.pastDeclines??=[]).push({personId:c.from,at:h.declinedAt});h.declinedAt=null;}
 }
 book(w).changes.push(c);
}
export function finishBasinDeed(w:World,r:Resident,a:BasinDeedAction):void{
 const p=a.parcel,s=site(w,p);
 const fail=(why:string)=>{record(w,r,p,'办理未成，'+why);};
 const place=r.regionalLocation?.routeId,trip=p==='field'?w.mvpBasin?.farm?.trips[r.id]:w.mvpBasin?.house?.trips[r.id];
 const anchor=p==='field'?BASIN_FIELD_AT:cabinDoor;
 if(!s||!s.seen[r.id]||!trip||trip.at.x!==anchor.x||trip.at.y!==anchor.y||place!==(p==='field'?BASIN_FIELD:BASIN_HOME))return fail('本人未到原登记地');
 const b=book(w);
 if(a.operation==='nominate'||a.operation==='assentSuccession'||a.operation==='refuseSuccession'||a.operation==='registerSuccession'){
  const alreadyRead=a.operation==='nominate'||!!b.successions?.find(t=>t.id===a.agreementId)?.readers[r.id];
  readBasinDeeds(w,r,p);
  if(!alreadyRead)return fail('须先在原址读到该原件，另行决定');
  handleSuccession(w,r,a,b,condition(w,p,true,true),text=>record(w,r,p,text),change=>transfer(w,change));return;
 }
 readBasinDeeds(w,r,p);
 if(a.operation==='inherit'){
  const issue=inheritance(w,r,a.deceased)??condition(w,p,true);
  if(issue||s.ownerId!==a.deceased)return fail(issue??'原权属已变化');
  transfer(w,{parcel:p,from:a.deceased,to:r.id,at:w.minute,mode:'inherit',evidence:deathProof(w,r,a.deceased)!.id});
  record(w,r,p,'依本人死亡证据和唯一成年法定份额，承继'+name(w,a.deceased)+'的权利');return;
 }
 if(a.operation==='offer'){
  const issue=condition(w,p,false);
  if(issue||s.ownerId!==r.id||!capable(w,person(w,a.recipient))||!r.knownPeople.includes(a.recipient)||a.recipient===r.id||b.offers.some(o=>o.parcel===p&&isOpen(o,w.minute)))return fail(issue??'权属、受让人或既有要约条件变化');
  b.offers.push({id:w.id+':basin-deed:'+(b.offers.length+1),parcel:p,from:r.id,to:a.recipient,posted:w.minute,ends:w.minute+1440,closed:null,status:'open',known:{[r.id]:'open'}});
  record(w,r,p,'登记向'+name(w,a.recipient)+'无偿转让整项权利，有效一日');return;
 }
 if(!('offerId' in a))return fail('此项必须引用对应的让权原件');
 const o=b.offers.find(o=>o.parcel===p&&o.id===a.offerId);
 if(!o||!isOpen(o,w.minute)||s.ownerId!==o.from||!capable(w,person(w,o.from))||o.known[r.id]!=='open')return fail('原要约已结束、未查阅或原权属变化');
 if(a.operation==='withdraw'?o.from!==r.id:o.to!==r.id)return fail('本人不是对应的签署人');
 if(a.operation==='accept'){
  const issue=condition(w,p,false);if(issue)return fail(issue);
  transfer(w,{parcel:p,from:o.from,to:r.id,at:w.minute,mode:'gift',evidence:o.id});
 }
 o.status=a.operation==='accept'?'accepted':a.operation==='decline'?'refused':'withdrawn';o.closed=w.minute;o.known[r.id]=o.status;
 record(w,r,p,a.operation==='accept'?'独立接受并登记取得原权利，户籍、库存及原宅照旧':a.operation==='decline'?'独立拒绝了原要约':'撤回了本人的原要约');
}
