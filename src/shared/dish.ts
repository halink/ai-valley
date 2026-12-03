export interface DishOrigin {eventId:string;name:string;cookId:string;at:number}
export interface DishPortion {quantity:number;origin?:DishOrigin}
export interface DishUse {operation:'ate'|'gave';fromId:string;toId:string;quantity:number;origin:DishOrigin}
