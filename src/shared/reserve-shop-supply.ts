import type {CoinEntry} from './economy.js';
import type {FoodLot} from './food.js';
import type {Inventory,Item,Vec} from './types.js';

export type ReserveShopAction =
 | {type:'civic';operation:'pickupReserveShopCargo';businessId:string;buildingId:string;reserveId:string;quantity:number}
 | {type:'civic';operation:'deliverReserveShopCargo';cargoId:string;buildingId:string}
 | {type:'civic';operation:'returnReserveShopCargo';cargoId:string;buildingId:string}
 | {type:'civic';operation:'sealReserveShopCargo';cargoId:string}
 | {type:'civic';operation:'collectReserveShopCargo';cargoId:string};

export interface ReserveShopNotice {ownerId:string;businessId:string;originBuildingId:string;reserveId:string;seenAt:number;}
export interface ReserveShopCargo extends ReserveShopNotice {
 id:string;item:Item;quantity:number;inventory:Inventory;pickedAt:number;
 status:'carried'|'sealed'|'delivered'|'returned'|'reclaimed'|'spoiled'|'estate';
 sealedAt?:Vec;
 pickupEventId?:string;pickupTable?:Vec;originalLots?:FoodLot[];
}
export interface ReserveShopPickupFact {cargoId:string;businessId:string;operatorId:string;originBuildingId:string;originOwnerId:string;reserveId:string;quantity:number;item:Item;lots:FoodLot[];}
export interface ReserveShopPayment {
 cargoId:string;businessId:string;operatorId:string;originBuildingId:string;coin:CoinEntry;
 pickupEventId?:string;pickupTable?:Vec;deliveryTable?:Vec;lots?:FoodLot[];
}
export const reserveShopContainer=(id:string)=>'reserve-shop-cargo:'+id;

export function isReserveShopAction(a:{type:string;operation?:string}):a is ReserveShopAction {
 return a.type==='civic'&&['pickupReserveShopCargo','deliverReserveShopCargo','returnReserveShopCargo','sealReserveShopCargo','collectReserveShopCargo'].includes(a.operation??'');
}
