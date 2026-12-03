import {goods,itemKeys} from '../shared/items.js';
import type {Resident,ValleySpiritGuardianScope,World} from '../shared/types.js';
import {frontierThirst} from './frontier-seasons.js';
import {mvpResourceItem} from './mvp-resources.js';
import type {ValleySpiritEffect} from './valley-spirit-intervention.js';
import {effectiveGuardianScope} from './valley-spirit-s3.js';
import {spiritGuardState} from '../shared/frontier-spirit.js';

export const GUARDIAN_INTERVAL=60,GUARDIAN_COOLDOWN=360;
type Candidate={effect:ValleySpiritEffect;category:string;target:string;severity:number};

export function guardianScopeAllows(w:World,scope:ValleySpiritGuardianScope|undefined,effect:ValleySpiritEffect):boolean {
 const s=effectiveGuardianScope(scope);
 if(effect.type==='resident.body'&&effect.field==='health')return s.health;
 if(effect.type==='building.repair')return s.building;
 if(effect.type==='resource.create'){
  if(w.residents.some(r=>r.id===effect.targetId)){
   if(effect.item==='water')return s.thirst;
   if(effect.item==='berry')return s.hunger;
   return false;
  }
  return s.ecology;
 }
 return false;
}

export function guardianReliefKey(effect:ValleySpiritEffect):string|undefined {
 if(effect.type==='resident.body'&&effect.field==='health')return `${effect.targetId}:body:health`;
 if(effect.type==='resource.create')return `${effect.targetId}:resource:${effect.item}`;
 if(effect.type==='building.repair')return `${effect.targetId}:building`;
}
export function guardianIncrease(before:number,limit:number,cap:number):number {
 const value=Math.min(cap,before+limit);
 // Preserve the exact cap even for fractional physiology values.
 return value-before>limit?value-1e-9:value;
}
function nutrition(r:Resident):number|null {
 let total=0;
 for(const item of itemKeys){
  if(goods[item].food<=0)continue;
  const amount=r.inventory[item]??0;
  if(!Number.isFinite(amount)||amount<0)return null;
  total+=amount*goods[item].food;
 }
 return Number.isFinite(total)?total:null;
}

/** A patrol can observe these conditions regardless of permission to intervene. */
export function residentReliefNeeds(w:World,r:Resident) {
 const thirst=w.mvpDrinking?.thirst[r.id]??frontierThirst(w,r),water=r.inventory.water??0,food=nutrition(r);
 return {
  thirstLevel:thirst??0,
  health:Number.isFinite(r.health)&&r.health>0&&r.health<=25,
  thirst:typeof thirst==='number'&&Number.isFinite(thirst)&&thirst>=80&&Number.isFinite(water)&&water>=0&&water<1,
  hunger:Number.isFinite(r.hunger)&&r.hunger>=80&&food!==null&&food<12,
 };
}

/** One deterministic conservative candidate. Both the clock scheduler and
 * the authoritative effect writer use the same current-world policy. */
export function selectGuardianRelief(w:World):ValleySpiritEffect|undefined {
 const authorization=spiritGuardState(w);
 if(!authorization?.enabled||w.clock.paused)return;
 const recent=new Set<string>();
 for(const event of w.events){
  const f=event.valleySpiritEffect??event.frontierSpiritEffect;
  if(f?.origin!=='guardian'||event.at<=w.minute-GUARDIAN_COOLDOWN)continue;
  // A guardian step cannot run again before the actual check cadence, even
  // if a caller forgot to preserve the check marker.
  if(event.at>w.minute-GUARDIAN_INTERVAL)return;
  const key=guardianReliefKey(f.effect);if(key)recent.add(key);
 }
 const scope=effectiveGuardianScope(authorization.scope);
 const out:Candidate[]=[],living=w.residents.filter(r=>r.status==='alive'&&r.health>0&&r.residency!=='outside'&&!r.regionalLocation);
 const offer=(target:string,category:string,severity:number,effect:ValleySpiritEffect)=>{
  if(!recent.has(`${target}:${category}`))out.push({target,category,severity,effect});
 };
 for(const r of living){
  const needs=residentReliefNeeds(w,r);
  if(scope.health&&needs.health)
   offer(r.id,'body:health',1000+25-r.health,{type:'resident.body',targetId:r.id,field:'health',value:guardianIncrease(r.health,15,40)});
  if(scope.thirst&&needs.thirst)
   offer(r.id,'resource:water',600+needs.thirstLevel,{type:'resource.create',targetId:r.id,item:'water',amount:1});
  if(scope.hunger&&needs.hunger)
   offer(r.id,'resource:berry',500+r.hunger,{type:'resource.create',targetId:r.id,item:'berry',amount:2});
 }
 if(scope.building)for(const b of w.buildings){
  if(Number.isFinite(b.condition)&&b.condition>=0&&b.condition<40)
   offer(b.id,'building',200+40-b.condition,{type:'building.repair',targetId:b.id,condition:guardianIncrease(b.condition,10,50)});
 }
 // Restore an existing natural source only when the corresponding valley
 // stock is also low; never refill a one-off site or a blocked flood source.
 if(scope.ecology&&living.length){
  const waterTotal=w.resources.filter(r=>r.kind==='spring').reduce((n,r)=>n+r.amount,0);
  const foodTotal=w.resources.filter(r=>r.kind==='bush').reduce((n,r)=>n+r.amount*goods[mvpResourceItem(w,r)].food,0);
  for(const source of w.resources){
   if(source.id.startsWith('valley-spirit-resource:')||source.id.startsWith('frontier-spirit-source:')||source.floodDamage&&source.floodDamage.clearedAt===null||
    !Number.isSafeInteger(source.amount)||source.amount<0||!Number.isSafeInteger(source.max)||source.max<=0||source.amount>=source.max||
    source.amount>Math.max(0,Math.min(2,Math.floor(source.max*.1))))continue;
   const item=mvpResourceItem(w,source),need=item==='water'?Number.isFinite(waterTotal)&&waterTotal<=living.length*2:
    (item==='berry'||item==='fruit')&&Number.isFinite(foodTotal)&&foodTotal<=living.length*24;
   if(!need)continue;
   offer(source.id,`resource:${item}`,100+(source.amount===0?1:0),{type:'resource.create',targetId:source.id,item,amount:Math.min(3,source.max-source.amount)});
  }
 }
 const compare=(a:string,b:string)=>a<b?-1:a>b?1:0;
 return out.sort((a,b)=>b.severity-a.severity||compare(a.target,b.target)||compare(a.category,b.category))[0]?.effect;
}
