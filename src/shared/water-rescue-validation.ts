import type {Vec,World} from './types.js';

const invalid=():never=>{throw Error('water_rescue_invalid_record');};
const same=(a:Vec,b:Vec)=>a.x===b.x&&a.y===b.y;
const statuses=new Set(['immersed','landed','dead']);
// Compact save preflight runs before the separately stored terrain is loaded.
const point=(w:World,p:Vec)=>p&&Number.isInteger(p.x)&&Number.isInteger(p.y)&&p.x>=0&&p.y>=0&&(!w.map||p.x<w.map.width&&p.y<w.map.height);

export function validateWaterRescues(w:World){
 const rows=w.frontierHazards?.waterRescues;if(rows===undefined)return;
 if(!Array.isArray(rows)||w.frontierSeasons?.worldId!==w.id||w.mode!=='formal'||w.scenario!=='frontier')invalid();
 const ids=new Set<string>(),occupied=new Set<string>();
 for(const c of rows){
  if(!c||typeof c.id!=='string'||c.id!==`immersion:${c.damageEventId}:${c.personId}`||ids.has(c.id)||!statuses.has(c.status)||!point(w,c.at)||!point(w,c.enteredAt)||!c.disasterId||!c.damageEventId||!c.dockId)invalid();
  if(!w.infrastructure?.assets.some(d=>d.id===c.dockId&&d.kind==='dock'&&d.tiles.some(t=>t.before==='water'&&same(t.at,c.enteredAt))))invalid();
  if(!Number.isFinite(c.startedAt)||c.startedAt<0||!Number.isFinite(c.lastAt)||c.lastAt<c.startedAt||c.lastAt>w.minute||!Number.isFinite(c.nextDriftAt)||c.nextDriftAt<c.startedAt)invalid();
  if(!Array.isArray(c.eventIds)||!c.eventIds.length||c.eventIds.some(id=>typeof id!=='string'||!id))invalid();
  const p=w.residents.find(p=>p.id===c.personId);
  if(!p)invalid();
  if(c.status==='immersed'||c.status==='dead'){
   if(!p||!same(p.at,c.at)||p.inside||p.roomAt||p.residency==='outside'||p.regionalLocation||w.map&&w.map.tiles[c.at.y*w.map.width+c.at.x]!=='water'||w.ferries?.trips.some(t=>t.aboard.includes(c.personId)))invalid();
   if(c.status==='immersed'?(p?.status!=='alive'||occupied.has(c.personId)||c.endedAt!==undefined):p?.status!=='dead'||w.estates.find(e=>e.personId===c.personId)?.location?.waterRescueId!==c.id)invalid();
   occupied.add(c.personId);
  }
  if(c.status!=='immersed'&&(!Number.isFinite(c.endedAt)||c.endedAt!<c.startedAt||c.endedAt!>w.minute||c.request))invalid();
  if(c.request&&(!c.eventIds.includes(c.request.eventId)||c.request.helperId===c.personId||c.refused||!point(w,c.request.bank)||!point(w,c.request.water)||!same(c.at,c.request.water)))invalid();
  ids.add(c.id);
 }
}

export function assertWaterRescueAdvance(before:World,after:World){
 for(const c of before.frontierHazards?.waterRescues??[]){
  const n=after.frontierHazards?.waterRescues?.find(r=>r.id===c.id);
  if(!n||c.personId!==n.personId||c.disasterId!==n.disasterId||c.dockId!==n.dockId||c.damageEventId!==n.damageEventId||c.startedAt!==n.startedAt||!same(c.enteredAt,n.enteredAt)||c.lastAt>n.lastAt||!c.eventIds.every((id,i)=>id===n.eventIds[i]))invalid();
  if(n&&c.status!=='immersed'&&(n.status!==c.status||n.endedAt!==c.endedAt||n.helperId!==c.helperId||!same(n.at,c.at)))invalid();
 }
}
