import type {FormalOpportunity,Resident,World} from '../shared/types.js';
import type {RegionalCareAction,RegionalCareHandoff} from '../shared/regional-guardians.js';
import {emitEvent} from './events.js';
import {foodStockFresh} from './public-food-reserves.js';
import {foodTransaction,foodValue} from './food.js';
import {coLocated} from './proximity.js';
import {distance} from './navigation.js';
import {knownAgeYears,DAY} from './time.js';

const person=(w:World,id:string)=>w.residents.find(r=>r.id===id);
const age=(w:World,p:Resident)=>knownAgeYears(p.bornAt,w.minute)??-1;
const capable=(w:World,p:Resident|undefined):p is Resident=>!!p&&p.status==='alive'&&p.residency!=='outside'&&p.health>0&&p.canDecide&&p.canExpress&&age(w,p)>=18;
const stock=(w:World,p:Resident)=>(p.inventory.water??0)>0&&(p.inventory.meal??0)>0&&foodStockFresh(w,'person:'+p.id,'meal');
const handoffs=(w:World)=>w.migration?.regionalCare?.filter(h=>h.townHomeId)??[];
function present(w:World,p:Resident,home:string){
 const b=w.buildings.find(b=>b.id===home);
 return !!b&&b.condition>0&&p.residency!=='outside'&&p.status==='alive'&&
    (p.inside===b.id&&(b.residents.includes(p.id)||b.ownerId===p.id||b.ownerId==='commons')||!p.inside&&distance(p.at,b.door)<=2);
}
function receiving(w:World,h:RegionalCareHandoff){
 const child=person(w,h.childId),to=person(w,h.caregiverId),home=h.townHomeId;
 const building=w.buildings.find(b=>b.id===home);
 if(!home||!child||!building?.residents.includes(child.id)||!building.residents.includes(h.caregiverId)||!capable(w,to)||child.health<=0||child.refusesCare||age(w,child)<0||age(w,child)>=18||child.homeId!==home||to.homeId!==home||
    child.guardianIds.length!==h.guardianIds.length||!h.guardianIds.every(id=>child.guardianIds.includes(id))||!child.guardianIds.includes(to.id))return false;
 if(age(w,child)>=6&&(!child.canDecide||!child.canExpress||!h.signers.includes(child.id)))return false;
 return present(w,child,home)&&present(w,to,home)&&coLocated(w,to,child);
}
function together(w:World,h:RegionalCareHandoff){
 const child=person(w,h.childId);return !!child&&receiving(w,h)&&h.guardianIds.every(id=>{const p=person(w,id);return capable(w,p)&&present(w,p,h.townHomeId!)&&coLocated(w,p,child);});
}
function record(w:World,h:RegionalCareHandoff,r:Resident,text:string){
 const event=emitEvent(w,{kind:'care',actors:[r.id],place:{...r.at},text});h.facts.push({id:event.id,at:w.minute,text});h.version++;
 for(const id of h.signers){const p=person(w,id);if(p&&p.status==='alive'&&coLocated(w,r,p)){p.decisionDue=w.minute;p.revision++;}}
}
function proposal(w:World,from:Resident,child:Resident,to:Resident):RegionalCareHandoff|undefined{
 if(!child.homeId||!capable(w,from)||from.id===to.id||!child.guardianIds.includes(from.id)||!child.guardianIds.includes(to.id)||!stock(w,to))return;
 const home=w.buildings.find(b=>b.id===child.homeId);if(!home||!home.residents.includes(child.id)||!home.residents.includes(to.id))return;
 const guardians=[...new Set(child.guardianIds)],h:RegionalCareHandoff={id:'town-care:'+child.id+':'+w.minute+':'+from.revision,townHomeId:home.id,origin:home.name,departingId:from.id,caregiverId:to.id,childId:child.id,guardianIds:guardians,signers:[...guardians,...(age(w,child)>=6?[child.id]:[])],signed:[from.id],version:0,status:'offered',createdAt:w.minute,postAt:w.minute,expiresAt:w.minute+120,facts:[]};
 return together(w,h)?h:undefined;
}
export function townChildCovered(w:World,id:string,childId:string){
 return handoffs(w).some(h=>h.departingId===id&&h.childId===childId&&h.status==='active'&&h.expiresAt>w.minute&&receiving(w,h)&&stock(w,person(w,h.caregiverId)!));
}
export function markTownGuardianLeft(w:World,p:Resident){
 for(const h of handoffs(w))if(h.departingId===p.id&&h.status==='active'&&townChildCovered(w,p.id,h.childId)){
  h.status='departed';record(w,h,p,p.name+'实际从谷口离开。此前接班的监护人与孩子仍在原住处。');
 }
}
export function advanceTownGuardians(w:World){
 for(const h of handoffs(w)){
  const child=person(w,h.childId),from=person(w,h.departingId),g=person(w,h.caregiverId);
  if(!child||!g)continue;
  if((h.status==='offered'||h.status==='active')&&(w.minute>=h.expiresAt||!capable(w,from)||!receiving(w,h)||!stock(w,g)||h.status==='offered'&&!together(w,h))){
   h.status=w.minute>=h.expiresAt?'expired':'interrupted';record(w,h,child,'镇内留守约定的期限、到场、供给或照护条件已经变化，不能据此离谷。');
  }else if(h.status==='departed'){
   if(age(w,child)>=18||from&&capable(w,from)&&coLocated(w,from,child)&&present(w,from,h.townHomeId!)){h.status='completed';record(w,h,child,'孩子成年或原监护人实际返抵孩子身边，本次留守结束。');}
   else if(!capable(w,g)||!child.guardianIds.includes(g.id)||child.status!=='alive'||child.homeId!==h.townHomeId||g.homeId!==h.townHomeId){h.status='interrupted';record(w,h,child,'现任接班人的能力、监护或原同住条件变化，需亲自另行照护。');}
  }
 }
}
export function townGuardianChoices(w:World,p:Resident){
 const out:FormalOpportunity[]=[];if(!w.frontierSeasons||!w.migration||p.residency==='outside'||p.status!=='alive'||!p.canDecide||!p.canExpress)return out;
 const add=(operation:RegionalCareAction['operation'],h:RegionalCareHandoff,label:string)=>{
  const action:RegionalCareAction={type:'regionalCare',operation,childId:h.childId,caregiverId:h.caregiverId,...(operation==='propose'?{}:{handoffId:h.id,version:h.version})};
  out.push({id:'town-care.'+operation+'.'+h.childId+'.'+h.caregiverId,label,action});};
 const state=handoffs(w);
 if(capable(w,p))for(const child of w.residents.filter(r=>r.guardianIds.includes(p.id)&&age(w,r)<18)){
  if(state.some(h=>h.childId===child.id&&['offered','active','departed'].includes(h.status)))continue;
  for(const id of child.guardianIds){const other=person(w,id),h=other&&proposal(w,p,child,other);if(h)add('propose',h,'我考虑离谷，请同在原住处的'+other!.name+'留守照料'+child.name+'，各人须另外签署。');}
 }
 for(const h of state){
  if(!h.signers.includes(p.id))continue;
  if(['offered','active','departed'].includes(h.status)&&h.signed.includes(p.id))add('withdraw',h,'本人撤回镇内留守约定，现有监护身份与居住权保留。');
  if(h.status==='offered'&&w.minute<h.expiresAt&&together(w,h)){
   if(!h.signed.includes(p.id)){add('sign',h,'本人同意本次留守交班，接班人须另行当面确认。');add('refuse',h,'本人谢绝本次留守交班。');}
   if(p.id===h.caregiverId&&h.signers.every(s=>h.signed.includes(s))&&stock(w,p))add('receive',h,'我当面接班，与孩子继续留在原住处。');
  }
  if(!['active','departed'].includes(h.status)||!receiving(w,h))continue;
  if(h.caregiverId===p.id&&stock(w,p)&&(!h.meal||w.minute>=h.meal.expiresAt))add('offerMeal',h,'向孩子提供本人一份原餐与水。');
  if(h.childId===p.id&&h.meal?.status==='offered'&&h.meal.expiresAt>w.minute){
   add('declineMeal',h,'本人谢绝这份餐水。');if(stock(w,person(w,h.caregiverId)!))add('eatMeal',h,'本人吃饮眼前这份照护人自有的餐水。');}
 }
 return out;
}
export function townCareReason(w:World,p:Resident,a:RegionalCareAction){
 return townGuardianChoices(w,p).some(c=>{const v=c.action;return v.type==='regionalCare'&&v.operation===a.operation&&v.childId===a.childId&&v.caregiverId===a.caregiverId&&v.handoffId===a.handoffId&&v.version===a.version;})?null:'当事人、原住处、现场同意或留守条件已经变化';
}
export function completeTownCare(w:World,p:Resident,a:RegionalCareAction){
 const reason=townCareReason(w,p,a);if(reason)return reason;
 const child=person(w,a.childId)!,to=person(w,a.caregiverId)!;
 if(a.operation==='propose'){
  const h=proposal(w,p,child,to)!;(w.migration!.regionalCare??=[]).push(h);record(w,h,p,p.name+'当面提出本人离谷后由同住监护人'+to.name+'照料'+child.name+'。');return null;
 }
 const h=handoffs(w).find(h=>h.id===a.handoffId)!;
 if(a.operation==='sign'){h.signed.push(p.id);record(w,h,p,p.name+'本人同意这次镇内留守交班。');}
 else if(a.operation==='receive'){h.status='active';h.receivedAt=w.minute;h.expiresAt=w.minute+DAY;record(w,h,p,p.name+'在原住处亲自接班，原监护人须自己走到谷口并另行离开。');}
 else if(a.operation==='withdraw'||a.operation==='refuse'){h.status=a.operation==='withdraw'?'withdrawn':'declined';record(w,h,p,p.name+'本人撤回或谢绝本次留守安排，保留原监护与财产权利。');}
 else if(a.operation==='declineMeal'){h.meal!.status='declined';record(w,h,p,p.name+'谢绝本餐，留守交班继续。');}
 else{
  if(a.operation==='offerMeal'){h.meal={offeredAt:w.minute,expiresAt:w.minute+30,status:'offered'};record(w,h,p,p.name+'当面拿出本人一份原餐与清水，供孩子选择。');if(age(w,child)>=6)return null;}
  const value=foodValue(w,'person:'+to.id,'meal');foodTransaction(w,()=>{to.inventory.meal!--;to.inventory.water!--;});child.hunger=Math.max(0,child.hunger-value);h.meal!.status='accepted';record(w,h,child,child.name+'在原住处吃饮了'+to.name+'自有的一餐与清水。');
 }
 return null;
}
