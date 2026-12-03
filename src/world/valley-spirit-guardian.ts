import {createHash} from 'node:crypto';
import type {World} from '../shared/types.js';
import {emitLedgerEvent} from './events.js';
import {applyValleySpiritEffect,supportsValleySpiritEffects,type ValleySpiritEffectResult} from './valley-spirit-intervention.js';
import {SPIRIT_MANUAL_PAUSE} from './valley-spirit-s3.js';
import {GUARDIAN_INTERVAL,selectGuardianRelief} from './valley-spirit-guardian-policy.js';

export const SPIRIT_MANUAL_PAUSE_REASON=SPIRIT_MANUAL_PAUSE;

/** Deterministic, explicitly enabled, low-frequency upkeep on the caller's
 * ordinary mutable draft. Record the check waterline even when no aid is due.
 * A failed trial cannot partially alter the ordinary world or hold its clock. */
export function runValleySpiritGuardian(w:World):ValleySpiritEffectResult|undefined {
 const policy=w.valleySpiritGuard;
 if(!policy?.enabled||w.clock.paused||!supportsValleySpiritEffects(w)||
  policy.lastCheckedAt!==undefined&&w.minute-policy.lastCheckedAt<GUARDIAN_INTERVAL)return;
 w.valleySpiritGuard={...policy,lastCheckedAt:w.minute};
 try{
  const effect=selectGuardianRelief(w);if(!effect)return;
  const trial=structuredClone(w);
  const digest=createHash('sha256').update(JSON.stringify(['guardian/v1',w.id,w.minute,effect])).digest('hex');
  const result=applyValleySpiritEffect(trial,`guardian:${digest}`,effect,digest,'guardian');
  if(result.status==='applied'||result.status==='scheduled')Object.assign(w,trial);
  return result;
 }catch{/* No change except the already-recorded check waterline. */return;}
}

/** A pending finite advance is a cap on NORMAL engine time, not a rewrite of
 * world.minute. The runtime still applies all ordinary pause and model guards. */
export function capValleySpiritAdvance(w:World,requested:number):number {
 const pending=w.valleySpiritAdvance;
 return pending?Math.max(0,Math.min(requested,pending.until-w.minute)):requested;
}

/** Commit the actual finish and optional manual pause with the tick that
 * reached it. Explicit manual pause already cancels pending commands. */
export function finishValleySpiritAdvance(w:World):boolean {
 const pending=w.valleySpiritAdvance;
 if(!pending||w.minute<pending.until)return false;
 delete w.valleySpiritAdvance;
 if(pending.pauseAtEnd){
  w.valleySpiritClockPaused=true;
  if(!w.clock.paused){w.clock.paused=true;w.clock.reason=SPIRIT_MANUAL_PAUSE_REASON;}
 }
 emitLedgerEvent(w,{kind:'system',actors:[],place:w.map.entrance,text:`谷灵安排的有限时间推进已实际到达目标游戏分钟${Number(pending.until.toFixed(6))}${pending.pauseAtEnd?'，随后手动暂停世界':''}。`});
 return true;
}
