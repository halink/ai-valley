import type {Inventory,Vec} from './types.js';
import type {rawCollectionOrigin,WaterVessel} from './water-supply.js';

/** A portable support and short outlet for one adjacent cultivated tile. */
export interface IrrigationDrawing {
 kind:'irrigation';name:string;purpose:string;
 frame:'wood'|'plank';channel:'plank';binding:'fiber'|'cloth';
 processes:['support','guideWater'];
}
export interface IrrigationSpec extends Omit<IrrigationDrawing,'name'|'purpose'> {
 definition:'invention/field-flume@1';materials:Inventory;minutes:number;durability:number;
}
export type IrrigationAction={type:'design';operation:'guideWater';designId:string;prototypeId:string;vesselId:string;plotId:string;fieldGeneration:number;intake:Vec;waterQuality?:WaterVessel['quality']};
export interface IrrigationUse {
 receiptId:string;eventId:string;at:number;actorId:string;designId:string;prototypeId:string;vesselId:string;
 plotId:string;fieldGeneration:number;intake:Vec;outlet:Vec;bucketBefore:number;bucketAfter:number;
 waterBefore:string;waterAfter:string;drained:string;wearBefore:number;wearAfter:number;
 waterQuality?:WaterVessel['quality'];
 spring?:{receiptId:string;eventId:string;sourceId:string;at:number;site:Vec};
 rawOrigin?:NonNullable<ReturnType<typeof rawCollectionOrigin>>;
}

export function parseIrrigationDrawing(d:Record<string,unknown>):IrrigationDrawing|null {
 const fields=['kind','name','purpose','frame','channel','binding','processes'];
 const label=(value:unknown,max:number):value is string=>typeof value==='string'&&!!value.trim()&&value.trim().length<=max&&!/[\u0000-\u001f\u007f]/.test(value);
 if(Object.keys(d).some(k=>!fields.includes(k))||d.kind!==undefined&&d.kind!=='irrigation'||!label(d.name,24)||!label(d.purpose,80))return null;
 if(d.frame!=='wood'&&d.frame!=='plank'||d.channel!=='plank'||d.binding!=='fiber'&&d.binding!=='cloth')return null;
 if(!Array.isArray(d.processes)||d.processes.length!==2||d.processes[0]!=='support'||d.processes[1]!=='guideWater')return null;
 return {kind:'irrigation',name:d.name.trim(),purpose:d.purpose.trim(),frame:d.frame,channel:'plank',binding:d.binding,processes:['support','guideWater']};
}
export function irrigationSpec(d:IrrigationDrawing):IrrigationSpec {
 const {kind,frame,channel,binding,processes}=d;
 const materials:Inventory={plank:2,[binding]:1};
 materials[frame]=(materials[frame]??0)+2;
 return {kind,frame,channel,binding,processes:[...processes],definition:'invention/field-flume@1',
  materials,minutes:55+(frame==='plank'?10:0),durability:4+(frame==='plank'?2:0)+(binding==='cloth'?1:0)};
}
export const flumeMinutes=8;
