import type {Vec,World} from './types.js';

export const QUARRY_ID='mvp-basin:northeast-quarry@1';
export const QUARRY_STOCK='rock-412-142';
export const QUARRY_STONE=8;
export const QUARRY_LEG=151;
export const QUARRY_FOOT={x:412,y:143};
export const QUARRY_CAPACITY=65;
export const QUARRY_HAMMER_KG=5;
export const STONE_KG=25;
export type QuarryAction={type:'basinQuarry';operation:'survey'|'makeHammer'}|{type:'basinQuarry';operation:'extract';quantity:1|2;toolId:string};
export interface QuarryTool {id:string;owner:string;made:number;uses:number}
export interface QuarryTrip {
 operation:'survey'|'extract';quantity:number;toolId:string|null;started:number;elapsed:number;
 carried:number;gained:number;worked:boolean;at:Vec;
}
export interface BasinQuarry {remaining:number;seen:Record<string,{at:number;remaining:number}>;tools:QuarryTool[];
 receipts:{owner:string;toolId:string;at:number;quantity:number;remaining:number}[];trips:Record<string,QuarryTrip>}
export const quarryPace=(kg:number)=>1+Math.floor(kg/25)/2;
export const quarryWork=(t:QuarryTrip)=>t.operation==='survey'?10:20*t.quantity;
export const quarrySettlement=(t:QuarryTrip)=>QUARRY_LEG*quarryPace(t.carried)+quarryWork(t);
export const quarryDuration=(t:QuarryTrip)=>quarrySettlement(t)+QUARRY_LEG*quarryPace(t.carried+STONE_KG*(t.worked?t.gained:t.quantity));
/** Four-neighbour route in the immutable 5401 catalog, outside the old valley footprint. */
export function quarryStep(index:number):Vec{
 let n=Math.max(0,Math.min(QUARRY_LEG,Math.floor(index))),x=365,y=243;
 for(const [dx,dy,len] of [[0,1,2],[1,0,23],[0,-1,1],[1,0,24],[0,-1,101]]){const k=Math.min(n,len);x+=dx*k;y+=dy*k;n-=k;}
 return {x,y};
}
export function quarryPosition(t:QuarryTrip){
 const workEnd=quarrySettlement(t),n=t.elapsed<workEnd?t.elapsed/quarryPace(t.carried):QUARRY_LEG-Math.floor((t.elapsed-workEnd)/quarryPace(t.carried+STONE_KG*t.gained));
 return quarryStep(n);
}
export function validateBasinQuarry(w:World){
 const state=w.mvpBasin?.quarry;
 const bad=():never=>{throw Error('mvp_basin_invalid_quarry');};
 if(state===undefined){if(w.residents.some(r=>r.regionalLocation?.routeId===QUARRY_ID))bad();return;}
 if(!state)bad();
 const time=(v:number)=>Number.isFinite(v)&&v>=w.mvpBasin!.openedAt&&v<=w.minute;
 const qty=(v:number,max:number)=>Number.isSafeInteger(v)&&v>=0&&v<=max;
 const person=(id:string)=>w.residents.find(r=>r.id===id);
 if(!qty(state.remaining,QUARRY_STONE)||!state.trips||!state.seen||!Array.isArray(state.tools)||!Array.isArray(state.receipts))bad();
 let stock=QUARRY_STONE;
 for(const [i,t]of state.tools.entries())if(t.id!==QUARRY_ID+':hammer:'+(i+1)||!person(t.owner)||!time(t.made)||!qty(t.uses,4))bad();
 const spent=new Map<string,number>();let prev=-1;
 for(const line of state.receipts){
  const tool=state.tools.find(t=>t.id===line.toolId&&t.owner===line.owner);stock-=line.quantity;
  if(!tool||!time(line.at)||line.at<tool.made||line.at<prev||!qty(line.quantity,2)||line.quantity===0||line.remaining!==stock||stock<0)bad();
  spent.set(line.toolId,(spent.get(line.toolId)??0)+line.quantity);prev=line.at;
 }
 if(stock!==state.remaining||state.tools.some(t=>t.uses+(spent.get(t.id)??0)!==4))bad();
 for(const [id,s]of Object.entries(state.seen))if(!person(id)||!time(s.at)||!qty(s.remaining,QUARRY_STONE)||s.remaining<stock)bad();
 for(const [id,t]of Object.entries(state.trips)){
  const p=person(id),loc=p?.regionalLocation,pos=quarryPosition(t),dur=quarryDuration(t);
  if(!p||p.residency!=='outside'||!loc||loc.routeId!==QUARRY_ID||!time(t.started)||!['survey','extract'].includes(t.operation)||!qty(t.quantity,2)||!qty(t.carried,QUARRY_CAPACITY)||t.carried+t.quantity*STONE_KG>QUARRY_CAPACITY||
     (t.operation==='survey'?t.quantity!==0||t.toolId!==null:t.quantity===0||!state.tools.some(tool=>tool.id===t.toolId&&tool.owner===id&&tool.made<=t.started))||
     typeof t.worked!=='boolean'||!qty(t.gained,t.quantity)||t.gained>0&&!t.worked||!Number.isFinite(t.elapsed)||t.elapsed<0||t.elapsed>dur||loc.duration!==dur||loc.progress!==t.elapsed||!t.at||t.at.x!==pos.x||t.at.y!==pos.y||
     p.at.x!==21||p.at.y!==35||p.inside!==null||p.status==='alive'&&((t.elapsed>=quarrySettlement(t))!==t.worked||p.activity?.action.type!=='basinQuarry'||p.activity.action.operation!==t.operation)||
     t.gained>0&&!state.receipts.some(row=>row.owner===id&&row.toolId===t.toolId&&row.quantity===t.gained&&row.at>=t.started))bad();
 }
 for(const p of w.residents)if(p.regionalLocation?.routeId===QUARRY_ID&&!state.trips[p.id])bad();
}
