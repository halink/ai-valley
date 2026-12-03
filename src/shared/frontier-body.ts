export const FRONTIER_BODY='frontier/body-water-rest@1';
export const FRONTIER_BODY_HEALTH='frontier/body-water-rest@2';
export interface BodyReading {
 firstQualified:number|null;mode:'waiting'|'self'|'guardian';reason:string;proof:string|null;proofIndex:number|null;
 sleepPermille:number;heat:number;hotAt:number|null;extraThirstUs:number;remainder:number;heatEnergy:number;
 alertUs:number;fatigue:number;day:number;dailyFatigue:number;thirstHealth?:{total:number;today:number};
}
export interface FrontierBody {
 version:1;worldId:string;definition:typeof FRONTIER_BODY|typeof FRONTIER_BODY_HEALTH;requestedAt:number;enabledAt:number;suspendedAt:number|null;people:Record<string,BodyReading>;
}
export function heatPermille(deciC:number,humidity:number):number{
 const temperature=Math.max(0,Math.min(1,(deciC-240)/100));
 const wet=Math.max(0,Math.min(1,(humidity-350)/450));
 return Math.round(1000*temperature*wet);
}
