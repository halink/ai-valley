import type {IndustryAction} from '../shared/industry.js';
import {roomLayout} from '../shared/rooms.js';
import type {Building,Resident,World} from '../shared/types.js';
import {emitEvent} from './events.js';
import {recordLivestockNourishment} from './frontier-nutrients.js';
import {industryDefinition} from './industry-rules.js';
import {animalNames,livestockInsideBarn} from './livestock-life.js';
import {distance,same} from './navigation.js';

export const barnFeedCapacity=4;
export const barnFeedDeliveryLimit=2;
export function barnFeedStock(w:World,id:string):number {
 return w.industry?.barnFeed?.[id]?.lots.reduce((n,lot)=>n+lot.remaining,0)??0;
}
const slot=(w:World,b:Building)=>roomLayout(w,b).slots.find(s=>s.key==='feed-trough');

export function barnFeedReason(w:World,r:Resident,a:IndustryAction,b:Building|undefined):string|null {
 if(!b||b.kind!=='barn'||b.condition<=0||!r.knownBuildings.includes(b.id)||distance(r.at,b.door)>12)return '须实际接近已知且完好的畜舍';
 const herd=w.industry!.animals.filter(n=>n.status==='alive'&&livestockInsideBarn(n,b));
 if(b.ownerId!==r.id&&(b.ownerId!=='commons'||!herd.some(n=>n.ownerId===r.id)))return '须由畜舍主人或在公共畜舍有实际在场牲畜的主人投料';
 if(!herd.length)return '这处畜舍当前没有实际在栏牲畜';
 const quantity=a.feedQuantity;
 if(!Number.isSafeInteger(quantity)||quantity!<1||quantity!>barnFeedDeliveryLimit||a.animalId||a.pastureId)return '每次只能给这一处共用食槽投入 1 至 2 份饲料';
 if((r.inventory.fodder??0)<quantity!)return '本人没有足量实际饲料';
 return barnFeedStock(w,b.id)+quantity!>barnFeedCapacity?'公共食槽本次没有足够空位':null;
}

export function completeBarnFeed(w:World,r:Resident,b:Building,quantity:number):string|null {
 const place=slot(w,b);
 if(!place||!same(r.at,b.door)||r.inside!==b.id||!r.roomAt||!same(r.roomAt,place.at))return '须由本人走进原畜舍并实际到达食槽';
 const industry=w.industry!,trough=(industry.barnFeed??={})[b.id]??={delivered:0,consumed:0,lots:[]};
 const id='barn-feed:'+industry.nextSerial++;
 r.inventory.fodder=(r.inventory.fodder??0)-quantity;
 const event=emitEvent(w,{kind:'production',actors:[r.id],place:{...b.door},roomId:b.id,roomAt:{...place.at},
  text:`${r.name}把本人${quantity}份饲料实际送到${b.name}的公共食槽（${id}），由实际在栏且饥饿的牲畜取食。`});
 trough.lots.push({id,donorId:r.id,deliveredAt:w.minute,deliveryEventId:event.id,quantity,remaining:quantity,meals:[]});
 trough.delivered+=quantity;
 trough.lots=trough.lots.filter((lot,index,lots)=>lot.remaining>0||index>=lots.length-24);
 return null;
}

/** Trough food moves out one serving at a time, only into an animal at this site. */
export function advanceBarnFeed(w:World):Set<string>|undefined {
 const s=w.industry;if(!s?.barnFeed)return;
 const fed=new Set<string>();
 for(const [id,trough] of Object.entries(s.barnFeed)){
  const available=trough.lots.filter(lot=>lot.remaining>0&&lot.deliveredAt<w.minute);
  if(!available.length)continue;
  const barn=w.buildings.find(b=>b.id===id&&b.kind==='barn'&&b.condition>0),place=barn&&slot(w,barn);
  if(!barn||!place)continue;
  const animals=s.animals.filter(n=>n.status==='alive'&&n.health>0&&n.lastMinute<w.minute&&livestockInsideBarn(n,barn));
  animals.sort((a,b)=>b.hunger-a.hunger||(a.lastCaredAt??-Infinity)-(b.lastCaredAt??-Infinity)||a.id.localeCompare(b.id));
  for(const n of animals){
   const lot=available[0];if(!lot)break;
   const relief=industryDefinition(w,n.definition).rules.animalFeedRelief;
   if(!(relief>0)||n.hunger<Math.max(15,relief))continue;
   n.hunger-=relief;n.lastCaredAt=w.minute;
   lot.remaining--;trough.consumed++;
   recordLivestockNourishment(w,n,relief);
   const event=emitEvent(w,{kind:'production',actors:[n.ownerId],animalIds:[n.id],place:{...barn.door},roomId:barn.id,roomAt:{...place.at},
    text:`${barn.name}的${animalNames[n.kind]}（${n.id}）从公共食槽实际吃下${lot.id}的一份饲料。`});
   lot.meals.push({animalId:n.id,at:w.minute,eventId:event.id,relief});
   if(lot.remaining===0)available.shift();
   n.activity={kind:'forage',reason:'实际从公共食槽吃下一份饲料',target:{...barn.door},targetId:lot.id};
   fed.add(n.id);
  }
 }
 return fed;
}
