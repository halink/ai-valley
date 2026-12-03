import type {DishOrigin,DishPortion,DishUse} from '../shared/dish.js';
import type {Resident,World,WorldEvent} from '../shared/types.js';
import {hasMvpKitchen} from './mvp-pantry.js';

const outputs=new WeakMap<World,{container:string;quantity:number;origin:DishOrigin}>();
export function clearDishOutput(w:World){outputs.delete(w);}
export function cookedLotOrigin(w:World,container:string,quantity:number){
 const batch=outputs.get(w);
 if(!batch||batch.container!==container||batch.quantity!==quantity)return;
 outputs.delete(w);return batch.origin;
}
function fourLedger(r:Resident,actual:number){
 let portions=r.dishPortions??[];
 // Stock without an evidenced movement has unknown origin. Never backfill a recipe by name or time.
 if(portions.reduce((n,p)=>n+p.quantity,0)!==actual)portions=actual>0?[{quantity:actual}]:[];
 r.dishPortions=portions;return portions;
}
export function recordDish(w:World,r:Resident,event:WorldEvent,name:string,servings:number){
 if(!Number.isSafeInteger(servings)||servings<1||!w.frontierSeasons&&!hasMvpKitchen(w))return;
 const origin={eventId:event.id,name,cookId:r.id,at:event.at};
 event.dishBatch={origin,quantity:servings};
 if(w.frontierSeasons){outputs.set(w,{container:'person:'+r.id,quantity:servings,origin});return;}
 fourLedger(r,(r.inventory.meal??0)-servings).push({quantity:servings,origin});
}
function portions(w:World,r:Resident,count:number):DishPortion[]{
 if(count<=0)return [];
 const out:DishPortion[]=[];
 if(w.frontierSeasons){
  const lots=[...(w.food?.lots['person:'+r.id]?.meal??[])].sort((a,b)=>a.expiresAt-b.expiresAt||a.producedAt-b.producedAt);
  for(const l of lots){const q=Math.min(count,l.quantity);out.push({quantity:q,origin:l.dish});count-=q;if(count<=0)break;}
 }else if(hasMvpKitchen(w)&&r.dishPortions){
  const queue=fourLedger(r,r.inventory.meal??0);
  while(count>0&&queue.length){const first=queue[0],q=Math.min(count,first.quantity);out.push({...first,quantity:q});first.quantity-=q;count-=q;if(first.quantity<=0)queue.shift();}
 }
 if(count>0)out.push({quantity:count});return out;
}
const uses=(stock:DishPortion[],fromId:string,toId:string,operation:DishUse['operation']):DishUse[]=>
 stock.flatMap(p=>p.origin?[{operation,fromId,toId,origin:p.origin,quantity:p.quantity}]:[]);
export function eatenDish(w:World,r:Resident){return uses(portions(w,r,1),r.id,r.id,'ate');}
/** Call while both people still hold the original physical stocks. Take both legs before moving either. */
export function exchangeDishes(w:World,left:Resident,right:Resident,give:number,want:number){
 if(!give&&!want)return [];
 const outgoing=portions(w,left,give),incoming=portions(w,right,want);
 if(!w.frontierSeasons&&hasMvpKitchen(w)&&(outgoing.some(p=>p.origin)||incoming.some(p=>p.origin)||left.dishPortions||right.dishPortions)){
  if(incoming.length)fourLedger(left,(left.inventory.meal??0)-give).push(...incoming);
  if(outgoing.length)fourLedger(right,(right.inventory.meal??0)-want).push(...outgoing);
 }
 return [...uses(outgoing,left.id,right.id,'gave'),...uses(incoming,right.id,left.id,'gave')];
}
export function dishOriginText(e:Pick<WorldEvent,'dishUses'>,w:World){
 const lookup=(id:string)=>w.residents.find(r=>r.id===id)?.name??'原居民';
 return (e.dishUses??[]).map(u=>`${lookup(u.toId)}${u.operation==='ate'?'吃了':'收到了'}${u.quantity}份「${u.origin.name}」，由${lookup(u.origin.cookId)}在第${Math.floor(u.origin.at/1440)+1}天${String(Math.floor(u.origin.at%1440/60)).padStart(2,'0')}:${String(Math.floor(u.origin.at%60)).padStart(2,'0')}做成。`).join('');
}
