import type {MarketTrade} from './economy.js';
import type {FoodLot} from './food.js';
import type {Vec} from './types.js';

export interface MarketCargo {
 id:string;purchase:MarketTrade;shopName:string;lots:FoodLot[];eventIds:string[];
 goods:number;status:'carried'|'atDock'|'aboard'|'unloaded'|'collected'|'estate';
 at:Vec;pickedUpAt?:number;pickedUpBy?:string;
}
export const marketCargoContainer=(id:string)=>'market-cargo:'+id;
