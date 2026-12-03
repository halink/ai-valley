import type {Cultivar} from './mvp-agriculture.js';
import type {SoilAmounts} from './mvp-soil.js';

export interface FrontierField {
 amounts:SoilAmounts&{cropUse:string};
 generation:number;
 harvestRound:number;
}
export interface FrontierSeasons {
 body?:import('./frontier-body.js').FrontierBody;
 version:1;
 worldId:string;
 adoptedUs:string;
 lastUs:string;
 fields:Record<string,FrontierField>;
 grants:Record<Cultivar,{id:string;initial:number;stock:number;claims:Record<string,string>}>;
 /** One filled daily meter is 1,440,000,000 micro-minutes of accumulated need. */
 thirst:Record<string,number>;
}
export interface FrontierSupply {
 carriedSafe:number;
 bucketSafe:number;
 minutesToDrink:number|null;
 lowestWaterReserve:boolean;
 windowDays:number;
 targetNutrition:number;
 availableNutrition:number;
 shortage:number;
 seasonal:boolean;
 note:string;
}
export const seasonalDefinition=(c:Cultivar)=>'crop/frontier-'+c+'@1';
