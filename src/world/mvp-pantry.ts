import {goods,itemKeys,itemLabels} from '../shared/items.js';
import {hasMvpHamlet,MVP_HALL} from '../shared/mvp-hamlet.js';
import {roomLayout,roomPath} from '../shared/rooms.js';
import type {Action,Inventory,Item,Resident,World} from '../shared/types.js';
import {emitEvent} from './events.js';

export interface MvpPantry {version:1;initial:Inventory;stock:Inventory}
export type MvpKitchenAction = {type:'mvpTakeIngredients';ingredients:Inventory}|{type:'mvpCookIngredients';ingredients:Inventory};
// Two seasons of ingredients for the four-resident settlement (15,480 food units).
// This cache has no renewal mechanism and is not granted to existing saves.
const startingStock:Inventory={grain:720,turnip:160,driedFish:140,water:360};
const startingKeys=Object.keys(startingStock) as Item[];
export const mvpCookingIngredientKeys:readonly Item[]=Object.freeze(itemKeys.filter(i=>i==='water'||goods[i].food>0&&i!=='meal'&&i!=='bread'&&i!=='preserve'));
const plain=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&(Object.getPrototypeOf(value)===Object.prototype||Object.getPrototypeOf(value)===null);
const entries=(bag:Inventory)=>Object.entries(bag) as [Item,number][];
export const isMvpKitchenAction=(a:Action):a is Extract<Action,MvpKitchenAction>=>a.type==='mvpTakeIngredients'||a.type==='mvpCookIngredients';

/** Ordinary room-based hamlets, including new pantry-enabled rule worlds.
 * Old model saves gain free cooking without a grant; old climate/seasonal
 * engineering experiments and sealed evidence worlds keep their rules. */
export function hasMvpKitchen(w:World):boolean {
 if(!hasMvpHamlet(w)||w.mvpRooms?.version!==1||!w.rooms||Object.hasOwn(w,'mvpSeasonalModelVersion'))return false;
 const climate=w.mvpClimate;
 if(!climate)return w.schemaVersion===1&&!w.mvpAgriculture&&!w.mvpSoil&&!w.mvpPreservation;
 // A real pantry marks a new ordinary rule world. The historical rain-id
 // and spirit settlement protocols must never adopt this alternate cooking path.
 return !!w.mvpPantry&&(w.schemaVersion===1||w.schemaVersion===3&&climate.schemaVersion===3)&&
  !Object.hasOwn(climate,'rainProvenance')&&!Object.hasOwn(climate,'spiritEffects')&&!Object.hasOwn(climate,'spiritFruitSettlement');
}
export function validateMvpPantry(w:World):void {
 if(!Object.hasOwn(w,'mvpPantry'))return;
 const p=w.mvpPantry;
 if(!hasMvpKitchen(w)||!plain(p)||p.version!==1||!plain(p.initial)||!plain(p.stock)||
  Object.keys(p.initial).length!==startingKeys.length||Object.keys(p.stock).length!==startingKeys.length||
  startingKeys.some(k=>!Object.hasOwn(p.initial,k)||p.initial[k]!==startingStock[k]||!Object.hasOwn(p.stock,k)||!Number.isSafeInteger(p.stock[k])||p.stock[k]!<0||p.stock[k]!>startingStock[k]!))throw Error('godot_mvp_invalid_pantry');
}
/** Only called while constructing a fresh ordinary MVP world. Loading a save never calls this. */
export function initializeMvpPantry(w:World):boolean {
 if(!hasMvpKitchen(w))return false;
 validateMvpPantry(w);if(w.mvpPantry)return false;
 const hall=w.buildings.find(b=>b.id===MVP_HALL&&b.kind==='lodge'&&b.ownerId==='commons'&&b.condition>0);
 if(!hall)return false;
 w.mvpPantry={version:1,initial:{...startingStock},stock:{...startingStock}};
 emitEvent(w,{kind:'action',actors:[],place:{...hall.door},text:`山居灶堂备下有限食材：${describe(startingStock)}，供居民自行领取、烹煮；不再补充。`});
 return true;
}
export function validMvpIngredients(bag:unknown):bag is Inventory {
 if(!plain(bag))return false;
 const values=Object.entries(bag);
 return values.length>0&&Reflect.ownKeys(bag).length===values.length&&values.every(([k,n])=>mvpCookingIngredientKeys.includes(k as Item)&&typeof n==='number'&&Number.isSafeInteger(n)&&n>0)&&values.reduce((sum,[,n])=>sum+(n as number),0)<=12;
}
/** No fixed recipe: usable actual nutrition determines whole meal portions; water is optional. */
export function mvpCookYield(bag:unknown):number {
 if(!validMvpIngredients(bag))return 0;
 const portions=Math.floor(entries(bag).reduce((sum,[k,n])=>sum+goods[k].food*n,0)/goods.meal.food);
 return portions>=1&&portions<=6?portions:0;
}
const describe=(bag:Inventory)=>entries(bag).map(([k,n])=>`${n}份${itemLabels[k]}`).join('、');
const count=(bag:Inventory,k:Item)=>bag[k]??0;
const quantityOK=(n:number)=>Number.isSafeInteger(n)&&n>=0;
export function mvpKitchenPlace(w:World,a:MvpKitchenAction){
 if(!hasMvpKitchen(w)||(a.type==='mvpTakeIngredients'&&!w.mvpPantry))return null;
 const building=w.buildings.find(b=>b.id===MVP_HALL&&b.kind==='lodge'&&b.ownerId==='commons'&&b.condition>0);
 if(!building)return null;
 const layout=roomLayout(w,building),key=a.type==='mvpTakeIngredients'?'mvp-pantry':'kitchen',slot=layout.slots.find(s=>s.key===key);
 return slot?{building,layout,key,at:slot.at}:null;
}
/** A remembered hall address permits an attempt, not remote access to its stock. */
export function mvpKitchenReason(w:World,r:Resident,a:MvpKitchenAction,onSite=false):string|null {
 const place=mvpKitchenPlace(w,a);
 if(!place||r.status!=='alive'||r.residency==='outside'||!r.canDecide||!r.canExpress||!r.knownBuildings.includes(MVP_HALL))return '当前没有可使用的灶堂食材柜或灶台';
 if(!validMvpIngredients(a.ingredients))return '请选择1至12份实际食材，数量须为正整数';
 const from=r.inside===MVP_HALL?r.roomAt:place.layout.entry;
 if(!from||place.layout.blocked.some(p=>p.x===from.x&&p.y===from.y)||place.layout.blocked.some(p=>p.x===place.at.x&&p.y===place.at.y)||roomPath(place.layout,from,place.at)===null)return '灶堂实际室内路线不可达';
 if(onSite&&(r.inside!==MVP_HALL||r.at.x!==place.building.door.x||r.at.y!==place.building.door.y||r.roomAt?.x!==place.at.x||r.roomAt?.y!==place.at.y))return '尚未实际到达食材柜或灶台';
 if(onSite&&!w.rooms!.claims.some(c=>c.buildingId===MVP_HALL&&c.key===place.key&&c.group===r.id&&c.people.includes(r.id)))return '食材柜或灶台正在被使用';
 if(a.type==='mvpTakeIngredients'){
  if(entries(a.ingredients).some(([k,n])=>!Object.hasOwn(w.mvpPantry!.initial,k)||!quantityOK(count(r.inventory,k))||!quantityOK(count(r.inventory,k)+n)))return '食材柜不提供所选食材或携带数量无效';
  if((onSite||r.inside===MVP_HALL)&&entries(a.ingredients).some(([k,n])=>!quantityOK(count(w.mvpPantry!.stock,k))||count(w.mvpPantry!.stock,k)<n))return '灶堂有限食材已不足，须重新选择';
 }else{
  const portions=mvpCookYield(a.ingredients);
  if(!portions)return '所选食材无法制成1至6份餐食';
  if(entries(a.ingredients).some(([k,n])=>!quantityOK(count(r.inventory,k))||count(r.inventory,k)<n)||!quantityOK(count(r.inventory,'meal'))||!quantityOK(count(r.inventory,'meal')+portions))return '本人实际携带食材不足或餐食库存无效';
 }
 return null;
}
export function completeMvpKitchen(w:World,r:Resident,a:MvpKitchenAction):string|null {
 const error=mvpKitchenReason(w,r,a,true);if(error)return error;
 let description:string;
 if(a.type==='mvpTakeIngredients'){
  for(const [k,n] of entries(a.ingredients)){w.mvpPantry!.stock[k]=count(w.mvpPantry!.stock,k)-n;r.inventory[k]=count(r.inventory,k)+n;}
  description=`${r.name}在灶堂食材柜领取了${describe(a.ingredients)}。`;
 }else{
  for(const [k,n] of entries(a.ingredients))r.inventory[k]=count(r.inventory,k)-n;
  const portions=mvpCookYield(a.ingredients);r.inventory.meal=count(r.inventory,'meal')+portions;
  description=`${r.name}在灶堂用${describe(a.ingredients)}烹制了${portions}份餐食。`;
 }
 emitEvent(w,{kind:'production',actors:[r.id],place:{...r.at},roomId:r.inside,roomAt:{...r.roomAt!},text:description});
 return null;
}
