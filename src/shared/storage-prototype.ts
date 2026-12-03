import type {Inventory,Item} from './types.js';
import {goods} from './items.js';

export interface StorageDrawing {
 kind:'storage';name:string;purpose:string;frame:'wood'|'plank';
 joint:'fiber'|'bar';dividers:0|1|2;processes:['support','store'];
}
export interface StorageSpec extends Omit<StorageDrawing,'name'|'purpose'> {
 definition:'invention/storage@1';materials:Inventory;minutes:number;capacity:number;durability:number;
}
export type StorageAction={type:'design';operation:'putStock'|'takeStock';buildingId:string;designId:string;prototypeId:string;item:Item};
export interface StorageBox {
 inventory:Inventory;
 firstReturn?:{at:number;item:Item;eventId:string};
 estateSeal?:{at:number;eventId:string};
}

export const storageContainer=(id:string)=>'prototype-storage:'+id;
export const storable=(item:Item)=>Object.hasOwn(goods,item)&&(goods[item].food>0||['seed','springSeed','summerSeed','winterSeed','fiber','cloth'].includes(item));
export const storedCount=(inventory:Inventory)=>Object.values(inventory).reduce((total,n)=>total+(n??0),0);

export function parseStorageDrawing(d:Record<string,unknown>):StorageDrawing|null {
 const fields=['kind','name','purpose','frame','joint','dividers','processes'];
 if(Object.keys(d).some(key=>!fields.includes(key))||d.kind!==undefined&&d.kind!=='storage')return null;
 const label=(value:unknown,limit:number):value is string=>typeof value==='string'&&value.trim().length>0&&value.trim().length<=limit&&!/[\u0000-\u001f\u007f]/.test(value);
 if(!label(d.name,24)||!label(d.purpose,80))return null;
 if(d.frame!=='wood'&&d.frame!=='plank'||d.joint!=='fiber'&&d.joint!=='bar')return null;
 if(d.dividers!==0&&d.dividers!==1&&d.dividers!==2)return null;
 if(!Array.isArray(d.processes)||d.processes.length!==2||d.processes[0]!=='support'||d.processes[1]!=='store')return null;
 return {kind:'storage',name:d.name.trim(),purpose:d.purpose.trim(),frame:d.frame,joint:d.joint,dividers:d.dividers,processes:['support','store']};
}
export function storageSpec(d:StorageDrawing):StorageSpec {
 const {kind,frame,joint,dividers,processes}=d;
 return {kind,frame,joint,dividers,processes:[...processes],definition:'invention/storage@1',
  materials:{[frame]:4+dividers,[joint]:2},minutes:65+dividers*10+(joint==='bar'?15:0),
  capacity:(frame==='plank'?4:3)+dividers,durability:1};
}
