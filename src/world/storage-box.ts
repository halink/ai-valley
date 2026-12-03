import {storable,storageContainer,storedCount} from '../shared/storage-prototype.js';
import type {StorageAction} from '../shared/storage-prototype.js';
import type {ResidentDesign} from '../shared/designs.js';
import {itemLabels} from '../shared/items.js';
import type {Resident,World} from '../shared/types.js';
import {routeFood} from './food-routes.js';
import {foodTransaction} from './food.js';
import {emitEvent,emitLedgerEvent} from './events.js';
import {estateBuildingLocation,estateStock} from './estate-custody.js';

const asset=(w:World,a:StorageAction)=>w.designs?.prototypes?.find(p=>p.id===a.prototypeId);

export function storageSiteInUse(w:World,id:string):boolean {
 return w.estates.some(e=>e.parcels?.some(p=>p.location.inside===id&&
  (p.source.startsWith('storage:')||p.source.startsWith('storage-supplement:'))&&storedCount(p.inventory)>0))||
  !!w.designs?.prototypes?.some(p=>p.buildingId===id&&(
  (p.storage?storedCount(p.storage.inventory)>0:false)||
  p.status==='assembling'&&w.residents.some(r=>r.id===p.ownerId&&r.status==='alive')&&
  w.designs!.records.some(d=>d.id===p.designId&&d.spec.kind==='storage')
  ));
}

/** Ledger custody records the existing stock at its desk. Heirs still act on site. */
export function sealStorageEstate(w:World,onlyOwner?:string):void {
 for(const p of w.designs?.prototypes??[]){
  if(onlyOwner!==undefined&&p.ownerId!==onlyOwner)continue;
  const state=p.storage;
  if(!state||storedCount(state.inventory)<=0||!w.estates.some(e=>e.personId===p.ownerId))continue;
  const b=w.buildings.find(b=>b.id===p.buildingId);
  if(!b)continue;
  const location=estateBuildingLocation(w,b.id,`「${b.name}」原桌台储物箱遗物`,true);
  const source=(w.production?.inheritances[p.ownerId]?'storage-supplement:':'storage:')+p.id;
  foodTransaction(w,()=>{
   const stock=estateStock(w,p.ownerId,source,location)!;
   for(const item of Object.keys(state.inventory) as Array<keyof typeof stock>){
    const n=state.inventory[item]??0;if(n>0)stock[item]=(stock[item]??0)+n;
   }
   const quantity=storedCount(state.inventory);
   const parcelId='estate-stock:'+p.ownerId+':'+source;
   routeFood(w,storageContainer(p.id),parcelId,state.inventory);
   state.inventory={};
   const event=emitLedgerEvent(w,{kind:'production',actors:[p.ownerId],place:{...location.at},roomId:location.inside,roomAt:location.roomAt,
    designId:p.designId,economicRecord:{storagePrototypeId:p.id},text:`原桌台这只私有储物箱实存的${quantity}份物品已在${b.name}按原批次封存。继承登记后由实物权利人到场领取。`});
   state.estateSeal={at:w.minute,eventId:event.id};
  });
 }
}

export function storageBoxReason(w:World,r:Resident,a:StorageAction,d:ResidentDesign):string|null {
 const p=asset(w,a);
 if(d.spec.kind!=='storage'||!p?.storage||p.designId!==d.id||p.ownerId!==r.id||p.buildingId!==a.buildingId||p.status!=='ready')
  return '须到本人原位置的已造木箱，保持相同图纸及使用权';
 if(!storable(a.item))return '木箱只收可食物、种子、纤维和布料';
 if(a.operation==='putStock')return storedCount(p.storage.inventory)>=d.spec.capacity?'本人木箱已满'
  :(r.inventory[a.item]??0)<1?'本人当前没有完整一份该物':null;
 return (p.storage.inventory[a.item]??0)>=1?null:'这只木箱没有完整一份该物';
}

export function completeStorageBox(w:World,r:Resident,a:StorageAction,d:ResidentDesign):string|null {
 const error=storageBoxReason(w,r,a,d);if(error)return error;
 const p=asset(w,a)!;
 const state=p.storage!,put=a.operation==='putStock';
 const from=put?r.inventory:state.inventory;
 const into=put?state.inventory:r.inventory;
 const person='person:'+r.id,box=storageContainer(p.id);
 foodTransaction(w,()=>{
  routeFood(w,put?person:box,put?box:person,{[a.item]:1});
  from[a.item]=from[a.item]!-1;
  into[a.item]=(into[a.item]??0)+1;
 });
 const action=put?'存入':'取出';
 const event=emitEvent(w,{kind:'production',actors:[r.id],place:{...r.at},designId:d.id,text:
  r.name+'在原桌台从自己的「'+d.name+'」'+action+'实物一份'+itemLabels[a.item]+'。箱内现有'+storedCount(state.inventory)+'份，食品按原批次到期。'});
 if(!put)state.firstReturn??={at:w.minute,item:a.item,eventId:event.id};
 return null;
}
