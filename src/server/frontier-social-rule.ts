import {focusNames} from '../shared/agency.js';
import type {Action,DecisionContext,Item} from '../shared/types.js';

export function frontierSocialTerms(a:Action,c:DecisionContext):Record<string,unknown> {
 switch(a.type){
 case 'offer': {
  const inventory=c.actor.inventory;
  const items:Item[]=['wood','stone','berry','grain','turnip','water'];
  const give=items.filter(i=>(inventory[i]??0)>=2).sort((i,j)=>(inventory[j]??0)-(inventory[i]??0))[0];
  const want=items.filter(i=>i!==give).sort((i,j)=>(inventory[i]??0)-(inventory[j]??0))[0];
  return give&&want?{give:{[give]:1},want:{[want]:1}}:{};
 }
 case 'household': {
  if(!['create','deposit','withdraw','proposeGift'].includes(a.operation))return {};
  return {amount:a.amount,quantity:a.quantity,...(a.operation==='create'?{name:(c.actor.name+'家的共用食柜').slice(0,30)}:{}),
   ...(a.operation==='proposeGift'?{ownPercent:a.ownPercent}:{})};
 }
 case 'social':
  if(a.operation==='start')return {text:'〔规则示例话题〕大家今天怎样安排手边的事？',minutes:a.minutes??45};
  if(a.operation==='speak')return {text:'〔规则示例发言〕我愿意先听听大家的打算。'};
  if(a.operation==='interpret')return {text:'〔规则示例看法〕我想再听对方亲口讲讲。',affection:0,trust:0,conflict:0};
  return {};
 case 'debt':
  if(a.operation==='lend')return {principal:a.principal,repayment:a.repayment,days:a.days};
  return a.operation==='repay'||a.operation==='forgive'?{amount:a.amount}:{};
 case 'agency':
  if(a.operation==='arm')return {threshold:a.threshold,days:a.days,uses:a.uses,cooldown:a.cooldown};
  if(a.operation==='reflect'&&a.focus)return {text:'〔规则示例打算〕我想多留心'+focusNames[a.focus]+'。'};
  return a.operation==='conclude'?{text:'〔规则示例回顾〕这项安排先告一段落。'}:{};
 case 'funerary':
  if(a.operation==='visit')return {text:'〔规则示例追思〕我今天来这里看望你。'};
  return a.operation==='epitaph'?{text:'〔规则示例题词〕愿在山谷相聚的日子有人记得。'}:{};
 case 'personalFoodGift':
  return a.operation==='offer'?{quantity:1}:{};
 default:return {};
 }
}
