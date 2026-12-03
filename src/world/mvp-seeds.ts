import {atHallStation,ordinaryHallKnowledge,rememberSeedReceipt} from './mvp-hall-knowledge.js';
import {foodFlowInputs,recordFoodFlow} from './food-consumption-evidence.js';
import type {World,Resident,Action} from '../shared/types.js';
import {hasMvpHamlet,MVP_HALL} from '../shared/mvp-hamlet.js';
import {roomLayout,roomPath} from '../shared/rooms.js';
import {emitEvent} from './events.js';
import {hasMvpKitchen} from './mvp-pantry.js';

export const isMvpSeedAction=(a:Action):a is Extract<Action,{type:'mvpCollectSeed'|'mvpSaveSeed'}>=>a.type==='mvpCollectSeed'||a.type==='mvpSaveSeed';
type SeedAction=Extract<Action,{type:'mvpCollectSeed'|'mvpSaveSeed'}>;
const quantityOK=(n:number)=>Number.isSafeInteger(n)&&n>=0;
export function mvpSeedQuantity(a:SeedAction):number {
 return a.quantity===undefined?1:Number.isSafeInteger(a.quantity)&&a.quantity>0?a.quantity:0;
}
export function mvpSeedDuration(a:SeedAction):number {
 const minutes=mvpSeedQuantity(a)*(a.type==='mvpCollectSeed'?10:30);
 return Number.isSafeInteger(minutes)&&minutes>0?minutes:0;
}
export function mvpSeedActionReason(w:World,a:SeedAction):string|null {
 const quantity=mvpSeedQuantity(a);
 if(!quantity||!mvpSeedDuration(a))return '种子或留种用根菜数量须为可安全计算的正整数';
 // Historical climate / sealed experiments continue to use their one-unit actions.
 if(quantity!==1&&!hasMvpKitchen(w))return '此处种台仍需逐份劳动';
 if(a.type==='mvpCollectSeed'&&w.mvpSeeds&&quantity>w.mvpSeeds.initial)return '领取数量超过灶堂最初有限种源';
 return null;
}
export function validateMvpSeeds(w:World):void {
 const s=w.mvpSeeds;if(s===undefined)return;
 const record=(v:unknown):v is Record<string,number>=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.entries(v).every(([id,n])=>w.residents.some(r=>r.id===id)&&Number.isSafeInteger(n)&&n>=0);
 if(!s||!hasMvpHamlet(w)||w.mvpRooms?.version!==1||s.version!==1||s.initial!==8||!Number.isFinite(s.adoptedAt)||s.adoptedAt<0||s.adoptedAt>w.minute||!Number.isSafeInteger(s.stock)||s.stock<0||s.stock>8||!record(s.claimed)||!record(s.saved)||s.stock+Object.values(s.claimed).reduce((a,b)=>a+b,0)!==8)throw Error('godot_mvp_invalid_seed_reserve');
}
export function adoptMvpSeeds(w:World):boolean {
 if(!hasMvpHamlet(w)||w.mvpRooms?.version!==1)return false;
 validateMvpSeeds(w);if(w.mvpSeeds)return false;
 // There is no population to provision when upgrading an empty settlement.
 if(!w.residents.some(r=>r.status==='alive'&&r.residency!=='outside'))return false;
 w.mvpSeeds={version:1,adoptedAt:w.minute,initial:8,stock:8,claimed:{},saved:{}};
 emitEvent(w,{kind:'action',actors:[],place:{...w.buildings.find(b=>b.id===MVP_HALL)!.door},text:'山居灶堂备下8份有限芜菁种子，可到种台领取；此种源不自动补充。'});
 return true;
}
export function mvpSeedPlace(w:World){
 if(!hasMvpHamlet(w)||w.mvpRooms?.version!==1||!w.mvpSeeds)return null;
 const building=w.buildings.find(b=>b.id===MVP_HALL);if(!building||building.condition<=0)return null;
 const layout=roomLayout(w,building),slot=layout.slots.find(s=>s.key==='mvp-seed');
 return slot?{building,layout,at:slot.at}:null;
}
/** A known address permits an attempt, not remote inspection of shared stock. */
export function mvpSeedReason(w:World,r:Resident,a:Extract<Action,{type:'mvpCollectSeed'|'mvpSaveSeed'}>,onSite=false):string|null {
 const invalid=mvpSeedActionReason(w,a);if(invalid)return invalid;
 const place=mvpSeedPlace(w);
 if(!place||r.status!=='alive'||r.residency==='outside'||!r.canDecide||!r.canExpress||!r.knownBuildings.includes(MVP_HALL))return '当前没有可使用的山居灶堂种台';
 const from=r.inside===MVP_HALL?r.roomAt:place.layout.entry;
 if(!from||place.layout.blocked.some(p=>p.x===from.x&&p.y===from.y)||roomPath(place.layout,from,place.at)===null)return '灶堂种台的实际室内路线不可达';
 if(onSite&&(r.inside!==MVP_HALL||r.at.x!==place.building.door.x||r.at.y!==place.building.door.y||r.roomAt?.x!==place.at.x||r.roomAt?.y!==place.at.y))return '尚未实际到达灶堂种台';
 if(onSite&&hasMvpKitchen(w)&&!w.rooms!.claims.some(c=>c.buildingId===MVP_HALL&&c.key==='mvp-seed'&&c.group===r.id&&c.people.includes(r.id)))return '这处实际工位正在被另一项劳动占用';
 const n=mvpSeedQuantity(a),s=w.mvpSeeds!,seed=r.inventory.seed??0;
 if(!quantityOK(seed)||!quantityOK(seed+n*(a.type==='mvpCollectSeed'?1:2)))return '本人种子库存或劳动量无效';
 if(a.type==='mvpSaveSeed'){
  const held=r.inventory.turnip??0;
  if(!quantityOK(held)||held<n)return n===1?'留种需要本人一份实际芜菁':'留种需要本人足量实际芜菁';
  if(!quantityOK(s.saved[r.id]??0)||!quantityOK((s.saved[r.id]??0)+n))return '留种数量无效';
 }else{
  if(!quantityOK(s.claimed[r.id]??0)||!quantityOK((s.claimed[r.id]??0)+n))return '领取数量无效';
  if((onSite||(ordinaryHallKnowledge(w)?atHallStation(w,r,'seed'):r.inside===MVP_HALL))&&s.stock<n)return n===1?'灶堂有限种源已领完':'灶堂有限种源已不足，须重新选择';
 }
 return null;
}
export function completeMvpSeed(w:World,r:Resident,a:Extract<Action,{type:'mvpCollectSeed'|'mvpSaveSeed'}>):string|null {
 const error=mvpSeedReason(w,r,a,true);if(error)return error;
 const s=w.mvpSeeds!,n=mvpSeedQuantity(a);
 const inputs=a.type==='mvpSaveSeed'?foodFlowInputs(w,'person:'+r.id,{turnip:n},1):undefined;
 if(a.type==='mvpCollectSeed'){
  s.stock-=n;rememberSeedReceipt(w,r,s.stock);s.claimed[r.id]=(s.claimed[r.id]??0)+n;r.inventory.seed=(r.inventory.seed??0)+n;
 }else{
  r.inventory.turnip!-=n;r.inventory.seed=(r.inventory.seed??0)+2*n;s.saved[r.id]=(s.saved[r.id]??0)+n;
 }
 const event=emitEvent(w,{kind:'production',actors:[r.id],place:{...r.at},roomId:r.inside,roomAt:{...r.roomAt!},text:a.type==='mvpCollectSeed'?`${r.name}在灶堂种台领取${n}份芜菁种子，有限种源余${s.stock}份。`:`${r.name}在灶堂种台用本人${n}份芜菁完成留种，得到${2*n}份种子。`});
 if(a.type==='mvpSaveSeed'&&inputs&&r.activity)recordFoodFlow(w,{type:'processed',action:'saveSeed',at:w.minute,residentId:r.id,eventId:event.id,planId:r.activity.planId,container:'person:'+r.id,definition:r.activity.definition,inputs,output:{seed:2*n}});
 return null;
}
