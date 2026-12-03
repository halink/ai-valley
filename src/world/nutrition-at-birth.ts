import type {Item,Resident,World,WorldEvent} from '../shared/types.js';
import type {FoodLot} from '../shared/food.js';
import type {NutritionAtBirth,PersonalMeal} from '../shared/nutrition-at-birth.js';
import {itemLabels} from '../shared/items.js';
import {emitLedgerEvent} from './events.js';

/** Called by successful ordinary eating while the original FEFO ledger still contains the consumed portion. */
export function notePersonalMeal(w:World,r:Resident,e:WorldEvent,item:Item,nutrition:number,hungerBefore:number){
 if(w.frontierSeasons?.worldId!==w.id)return;
 const pending=r.pregnancy?[]:w.proposals.filter(p=>p.kind==='child'&&p.actorId===r.id&&p.status==='open'&&p.createdAt<=w.minute&&p.expiresAt>w.minute);
 if(!r.pregnancy&&!pending.length)return;
 const lots:FoodLot[]=[];let left=1;
 const original=[...(w.food?.lots['person:'+r.id]?.[item]??[])].sort((a,b)=>a.expiresAt-b.expiresAt||a.producedAt-b.producedAt);
 for(const l of original){
  if(left<=1e-9)break;
  if(!Number.isFinite(l.quantity)||l.quantity<=0||!Number.isFinite(l.producedAt)||l.producedAt>w.minute||!Number.isFinite(l.expiresAt)||l.expiresAt<=w.minute||!w.definitions[l.definition])break;
  const quantity=Math.min(left,l.quantity);lots.push({...structuredClone(l),quantity});left-=quantity;
 }
 const meal:PersonalMeal={eventId:e.id,at:w.minute,personId:r.id,item,quantity:1,nutrition,hungerBefore,hungerAfter:r.hunger,...(left<=1e-9?{lots}:{})};
 if(r.pregnancy)(r.pregnancy.meals??={}).during=meal;
 else r.preconceptionMeals=Object.fromEntries(pending.map(proposal=>[proposal.id,meal]));
}
export function noteBirthMeals(w:World,r:Resident,child:Resident,birth:WorldEvent,food:NutritionAtBirth|undefined){
 if(w.frontierSeasons?.worldId!==w.id||!food?.before&&!food?.during)return;
 const source=(meal:PersonalMeal)=>meal.lots?.map(l=>`${l.quantity}份出自第${l.producedAt}分钟的${l.dish?'「'+l.dish.name+'」':'食物批次'}`).join('、')??'原批次未记载';
 const stage=(meal:PersonalMeal,label:string)=>`${label}的最近一次本人实吃在第${meal.at}分钟，${itemLabels[meal.item]}1份，${source(meal)}，食物营养${meal.nutrition.toFixed(1)}，进食前后饥饿各为${meal.hungerBefore.toFixed(1)}和${meal.hungerAfter.toFixed(1)}`;
 const parts=[];if(food.before)parts.push(stage(food.before,'孕育提议待答复期间'));if(food.during)parts.push(stage(food.during,'本次孕期'));
 emitLedgerEvent(w,{kind:'care',actors:[r.id,child.id],place:{...r.at},roomId:r.inside,roomAt:r.roomAt??null,birthNutrition:{birthId:birth.id,...food},
  text:`${child.name}出生时登记${r.name}的进食回执。${parts.join('。')}。`});
}
