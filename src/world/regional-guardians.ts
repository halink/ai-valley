import {knownStationDuration} from './migration.js';
import type {DecisionContext,FormalOpportunity,ModelDecision,Resident,World} from '../shared/types.js';
import type {RegionalCareAction,RegionalCareHandoff} from '../shared/regional-guardians.js';
import {emitLedgerEvent} from './events.js';
import {foodValue,foodTransaction} from './food.js';
import {foodStockFresh} from './public-food-reserves.js';
import {calendar,DAY,knownAgeYears} from './time.js';

const contact=(w:World,id:string)=>w.migration?.contacts.find(c=>c.id===id);
const actor=(w:World,id:string)=>contact(w,id)?.person??w.residents.find(p=>p.id===id);
const years=(w:World,p:Resident)=>knownAgeYears(p.bornAt,w.minute)??-1;
function atHome(w:World,p:Resident|undefined,origin:string){
 if(!p||p.status!=='alive'||p.residency!=='outside')return false;
 const c=contact(w,p.id);return !!c&&!c.journey&&c.origin===origin&&(c.phase==='offered'||c.phase==='home')&&(!p.regionalLocation||p.regionalLocation.origin===origin&&p.regionalLocation.progress===p.regionalLocation.duration);
}
function adult(w:World,p:Resident|undefined,origin:string){return !!p&&atHome(w,p,origin)&&years(w,p)>=18&&p.health>0&&p.canDecide&&p.canExpress;}
function kid(w:World,p:Resident|undefined,origin:string){
 if(!p||!atHome(w,p,origin)||p.health<=0||p.refusesCare)return false;
 const age=years(w,p);return age>=0&&age<18&&(age<6||p.canDecide&&p.canExpress);
}
function hasMeal(w:World,p:Resident){return (p.inventory.water??0)>=1&&(p.inventory.meal??0)>=1&&foodStockFresh(w,'person:'+p.id,'meal');}
function terms(w:World,from:Resident,to:Resident|undefined,child:Resident|undefined,origin:string){
 if(!to||!child||from.id===to.id||!kid(w,child,origin)||!child.guardianIds.includes(from.id)||!child.guardianIds.includes(to.id)||!hasMeal(w,to))return false;
 return new Set(child.guardianIds).size===child.guardianIds.length&&child.guardianIds.every(id=>adult(w,actor(w,id),origin));
}
function current(w:World,h:RegionalCareHandoff){
 const g=actor(w,h.departingId),c=actor(w,h.childId),recipient=actor(w,h.caregiverId);
 return !!g&&!!c&&!!recipient&&terms(w,g,recipient,c,h.origin)&&c.guardianIds.length===h.guardianIds.length&&h.guardianIds.every(id=>c.guardianIds.includes(id))&&
   (years(w,c)<6||h.signers.includes(c.id));
}
function protectedAtHome(w:World,h:RegionalCareHandoff){
 const c=actor(w,h.childId),g=actor(w,h.caregiverId);
 return !!c&&c.guardianIds.includes(h.caregiverId)&&atHome(w,c,h.origin)&&years(w,c)>=0&&years(w,c)<18&&adult(w,g,h.origin);
}
function facts(w:World,h:RegionalCareHandoff,text:string,participants:string[]){
 const distance=knownStationDuration(w,h.origin);const e=emitLedgerEvent(w,{kind:'care',actors:participants,place:{x:-1,y:-1},...(distance===null?{}:{regionalLocation:{origin:h.origin,routeId:'regional-home:'+h.origin,progress:distance,duration:distance}}),text:h.origin+' · '+text});h.facts.push({id:e.id,at:w.minute,text:e.text});h.version++;
 for(const id of participants){const p=actor(w,id);if(p&&p.canExpress&&atHome(w,p,h.origin)){p.memories=[...p.memories,{eventId:e.id,receivedAt:w.minute,source:'self' as const,text:e.text}].slice(-80);p.revision++;}}
}
export function childCoveredAtOrigin(w:World,departingId:string,childId:string,travellers=[departingId]){
 return w.migration?.regionalCare?.some(h=>h.status==='active'&&h.departingId===departingId&&h.childId===childId&&h.expiresAt>w.minute&&!travellers.includes(h.caregiverId)&&current(w,h)&&protectedAtHome(w,h))??false;
}
export function noteGuardianLeft(w:World,id:string){
 for(const h of w.migration?.regionalCare??[])if(!h.townHomeId&&h.status==='active'&&h.departingId===id&&protectedAtHome(w,h)){
  h.status='departed';facts(w,h,(actor(w,id)?.name??'原监护人')+'实际启程，孩子仍在原居地由已接受的现任监护人照料。',[id,h.caregiverId,h.childId]);}
}
export function closeGuardianPost(w:World,id:string){
 for(const h of w.migration?.regionalCare??[])if(!h.townHomeId&&h.departingId===id&&['offered','active'].includes(h.status)){
  h.status='withdrawn';facts(w,h,'原提议人决定本次留在原居地，收回本次出发安排。',[id]);}
}
export function advanceRegionalCare(w:World){
 for(const h of w.migration?.regionalCare??[]){
  if(h.townHomeId)continue;
  if(h.status==='offered'||h.status==='active'){
   if(w.minute>=h.expiresAt||!current(w,h)){h.status=w.minute>=h.expiresAt?'expired':'interrupted';facts(w,h,'原交班期限或到场、监护、意愿、粮水条件变化，本单不再授权另行启程。',[]);}
  }else if(h.status==='departed'&&atHome(w,actor(w,h.departingId),h.origin)){h.status='completed';facts(w,h,'原出行监护人实际回到原居地，本次留守约定结束。',[]);
  }else if(h.status==='departed'&&!protectedAtHome(w,h)){
   h.status='interrupted';facts(w,h,'留守照护的实际条件已变化。现有监护身份与财物保留，须另行落实到场照护。',[]);
  }
 }
}
export function regionalCareChoices(w:World,p:Resident):FormalOpportunity[]{
 if(p.status!=='alive'||p.residency!=='outside'||!p.canDecide||!p.canExpress)return [];
 const rc=contact(w,p.id),out:FormalOpportunity[]=[],state=w.migration!.regionalCare?.filter(h=>!h.townHomeId)??[],name=(id:string)=>actor(w,id)?.name??id;
 const add=(a:RegionalCareAction,label:string)=>out.push({id:'regional-care.'+a.operation+'.'+(a.handoffId??a.childId+'.'+a.caregiverId),label,action:a});
 if(rc?.phase==='offered'&&adult(w,p,rc.origin))for(const cc of w.migration!.contacts){
  const c=actor(w,cc.id);if(!c||!c.guardianIds.includes(p.id)||c.guardianIds.length<2||state.some(h=>h.childId===c.id&&(['offered','active','departed'].includes(h.status)||h.departingId===p.id&&h.postAt===rc.offeredAt)))continue;
  for(const to of c.guardianIds.filter(id=>id!==p.id))if(terms(w,p,actor(w,to),c,rc.origin))add({type:'regionalCare',operation:'propose',childId:c.id,caregiverId:to},'我想另行访谷，提出由同在'+rc.origin+'的现任监护人'+name(to)+'留守照料'+c.name+'。各方另答，交接后仍要另选是否启程。');
 }
 for(const h of state){
  if(!h.signers.includes(p.id)&&p.id!==h.childId)continue;
  const a=(operation:RegionalCareAction['operation']):RegionalCareAction=>({type:'regionalCare',operation,childId:h.childId,caregiverId:h.caregiverId,handoffId:h.id,version:h.version});
  if(['offered','active'].includes(h.status)&&h.expiresAt>w.minute&&atHome(w,p,h.origin)){
   if(h.signed.includes(p.id))add(a('wait'),'保留本人的原答复，再等30分钟。原期限不延长。');
   if(h.signed.includes(p.id))add(a('withdraw'),'本人撤回这份留守交班同意，原监护关系保留。');
   else if(h.status==='offered')add(a('refuse'),'本人谢绝这次由'+name(h.caregiverId)+'留守的安排，各人留在原处。');
   if(h.status==='offered'&&current(w,h)){
    if(h.signers.includes(p.id)&&!h.signed.includes(p.id))add(a('sign'),'本人同意由'+name(h.caregiverId)+'在'+h.origin+'留守照料'+name(h.childId)+'；接班人还须当面确认。');
    if(p.id===h.caregiverId&&h.signers.every(id=>h.signed.includes(id)))add(a('receive'),'我本人在孩子与其他现任监护人身边确认接班，继续在原居地照护。');
   }
  }
  if(!['active','departed'].includes(h.status)||!protectedAtHome(w,h))continue;
  const c=actor(w,h.childId)!;
  if(p.id===h.caregiverId&&hasMeal(w,p)&&!h.meal)add(a('offerMeal'),'本人取随身一份原餐食和一份水给留守孩子；能答复的孩子自行决定是否接受。');
  if(p.id===c.id&&h.meal?.status==='offered'&&w.minute<h.meal.expiresAt){
   add(a('declineMeal'),'本人谢绝这次餐食，原照护与亲缘保留。');
   if(hasMeal(w,actor(w,h.caregiverId)!))add(a('eatMeal'),'本人接受并实际吃饮照护人带来的一份原餐食和水。');
  }
 }
 return out;
}
function feed(w:World,h:RegionalCareHandoff,g:Resident,c:Resident){
 if(!hasMeal(w,g))return false;
 const value=foodValue(w,'person:'+g.id,'meal');foodTransaction(w,()=>{g.inventory.meal!--;g.inventory.water!--;});c.hunger=Math.max(0,c.hunger-value);g.revision++;c.revision++;
 h.meal!.status='accepted';facts(w,h,c.name+'实际吃饮了'+g.name+'的一份自有餐食和清水。',[g.id,c.id]);return true;
}
export function applyRegionalCare(w:World,p:Resident,revision:number,d:ModelDecision){
 const a=d.actions[0];if(p.revision!==revision||d.actions.length!==1||a?.type!=='regionalCare'||!regionalCareChoices(w,p).some(row=>{const v=row.action;return v.type==='regionalCare'&&v.operation===a.operation&&v.handoffId===a.handoffId&&v.version===a.version&&v.childId===a.childId&&v.caregiverId===a.caregiverId;}))return {ok:false,error:'实际照护地点、当事人、同意或本次条款已经变化'};
 const state=w.migration!.regionalCare??=[],c=actor(w,a.childId)!,g=actor(w,a.caregiverId)!;
 if(a.operation==='propose'){
  const signers=[...new Set([...c.guardianIds,...(years(w,c)>=6?[c.id]:[])])],origin=contact(w,p.id)!.origin;
  const h:RegionalCareHandoff={id:'regional-handoff:'+p.id+':'+p.revision+':'+w.minute,origin,departingId:p.id,caregiverId:g.id,childId:c.id,guardianIds:[...c.guardianIds],signers,signed:[p.id],version:0,status:'offered',createdAt:w.minute,postAt:contact(w,p.id)!.offeredAt!,expiresAt:w.minute+120,facts:[]};
  state.push(h);facts(w,h,p.name+'提出让'+g.name+'留在'+origin+'照料'+c.name+'，本人另行考虑访谷。',signers);for(const id of signers){actor(w,id)!.decisionDue=w.minute;}
 }else{
  const h=state.find(v=>v.id===a.handoffId)!;
  if(a.operation==='wait'){p.intention=d.intention.slice(0,160);p.lastDecisionAt=w.minute;p.decisionDue=w.minute+30;p.revision++;w.revision++;return {ok:true};}
  if(a.operation==='sign'){h.signed.push(p.id);facts(w,h,p.name+'本人同意这次具体留守交班，尚未因此离开。',[p.id]);if(h.signers.every(id=>h.signed.includes(id)))g.decisionDue=w.minute;}
  else if(a.operation==='receive'){h.status='active';h.receivedAt=w.minute;h.expiresAt=w.minute+DAY;facts(w,h,g.name+'在'+c.name+'身边亲自确认接班。原有各位监护身份、财物与住处继续保留。',h.signers);actor(w,h.departingId)!.decisionDue=w.minute;}
  else if(a.operation==='withdraw'||a.operation==='refuse'){h.status=a.operation==='refuse'?'declined':'withdrawn';facts(w,h,p.name+'本人'+(a.operation==='refuse'?'拒绝':'撤回')+'这次留守交班，单据不授权离开。',[p.id]);}
  else if(a.operation==='offerMeal'){h.meal={offeredAt:w.minute,expiresAt:w.minute+30,status:'offered'};facts(w,h,g.name+'当面给'+c.name+'提出一份原餐食与清水。',[g.id,c.id]);if(years(w,c)<6)feed(w,h,g,c);else c.decisionDue=w.minute;}
  else if(a.operation==='eatMeal'){if(!feed(w,h,g,c))return {ok:false,error:'原餐食或水已不在'};}
  else{h.meal!.status='declined';facts(w,h,c.name+'谢绝此次供餐，原照护安排继续。',[c.id]);}
 }
 p.intention=d.intention.slice(0,160);p.lastDecisionAt=w.minute;p.decisionDue=w.minute+30;p.revision++;w.revision++;return {ok:true};
}
export function regionalHomeContext(w:World,p:Resident,choices:FormalOpportunity[]):DecisionContext{
 const origin=contact(w,p.id)!.origin;
 return {outside:{origin,notice:'你在'+origin+'亲自办理同一原居地的现任监护交班。只替本人答复。',choices},actor:{id:p.id,name:p.name,at:{...p.at},homeId:p.homeId,traits:p.traits,inventory:{...p.inventory},skills:p.skills,energy:p.energy,hunger:p.hunger,health:p.health,intention:p.intention,lastFailure:p.lastFailure},minute:w.minute,season:calendar(w.minute).season,weather:w.weather,bounds:{width:w.map.width,height:w.map.height},people:[],buildings:[],resources:[],plots:[],offers:[],proposals:[],knownLand:[],memories:p.memories.slice(-4)};
}
