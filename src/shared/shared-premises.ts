import type {Building,Resident,World} from './types.js';
import {roomLayout,roomPath} from './rooms.js';
import {knownAgeYears} from '../world/time.js';

export interface SharedSite {
 use:'hostBeds'|'homeCounter';hostBeds:Record<string,number>;guardians:Record<string,string[]>;guestBeds:number[];
 required:string[];signatures:Record<string,number>;size:[number,number,number];
}
const peopleHere=(w:World,b:Building)=>w.residents.filter(r=>r.status==='alive'&&r.homeId===b.id);
const sorted=(ids:string[])=>ids.slice().sort();
const same=(a:string[],b:string[])=>a.length===b.length&&a.every((v,i)=>v===b[i]);
function guards(w:World,r:Resident){return sorted(r.guardianIds.filter(id=>w.residents.some(p=>p.id===id&&p.status==='alive')));}
function holderBeds(w:World,b:Building){
 const existing=w.rooms?.beds[b.id]??{},beds:Record<string,number>={};
 for(const id of b.residents){const n=existing[id];if(Number.isInteger(n)&&n>=0&&n<b.capacity&&!Object.values(beds).includes(n))beds[id]=n;}
 for(const id of b.residents){if(Object.hasOwn(beds,id))continue;let n=0;while(Object.values(beds).includes(n))n++;if(n>=b.capacity)return null;beds[id]=n;}
 return beds;
}
/** Rebuild from the actual room without querying lease rights, which themselves use this check. */
export function sharedSite(w:World,b:Building,use:SharedSite['use'],guests:number):SharedSite|null{
 if(w.mode!=='formal'||b.kind!=='home'||b.condition<=0||b.ownerId==='commons'||!w.rooms||!b.residents.length||!b.residents.includes(b.ownerId))return null;
 const occupants=peopleHere(w,b),ids=sorted(b.residents);
 if(!same(ids,sorted(occupants.map(r=>r.id))))return null;
 const beds=holderBeds(w,b),layout=roomLayout(w,b);if(!beds)return null;
 const table=layout.slots.find(s=>s.key==='table');
 if(!table||roomPath(layout,layout.entry,table.at)===null)return null;
 const occupied={...layout,blocked:[...layout.blocked,table.at]},required=new Set<string>([b.ownerId]),guardians:Record<string,string[]>={};
 for(const r of occupants){
  const age=knownAgeYears(r.bornAt,w.minute),bed=layout.slots.find(s=>s.key==='bed:'+beds[r.id]);
  if(age===null||!bed||roomPath(use==='homeCounter'?occupied:layout,layout.entry,bed.at)===null)return null;
  if(age>=6)required.add(r.id);
  if(age>=18)continue;
  const gs=guards(w,r);if(!gs.length||gs.some(id=>(knownAgeYears(w.residents.find(p=>p.id===id)?.bornAt,w.minute)??0)<18))return null;
  guardians[r.id]=gs;gs.forEach(id=>required.add(id));
 }
 const names=sorted([...required]);
 const guestBeds=layout.slots.filter(s=>s.kind==='bed'&&!Object.values(beds).includes(Number(s.key.slice(4)))&&roomPath(layout,layout.entry,s.at)!==null).map(s=>Number(s.key.slice(4))).slice(0,guests);
 if(guestBeds.length!==guests)return null;
 return {use,hostBeds:beds,guardians,guestBeds,required:names,signatures:{},size:[b.width,b.height,b.capacity]};
}
export function sameSharedSite(w:World,b:Building,original:SharedSite,active=false):boolean{
 const current=sharedSite(w,b,original.use,original.guestBeds.length);
 return !!current&&current.size.every((n,i)=>n===original.size[i])&&same(current.required,original.required)&&
  current.required.every(id=>!active||Number.isFinite(original.signatures[id]))&&
  Object.keys(current.hostBeds).length===Object.keys(original.hostBeds).length&&Object.entries(current.hostBeds).every(([id,bed])=>original.hostBeds[id]===bed)&&
  current.guestBeds.every((bed,i)=>bed===original.guestBeds[i])&&Object.entries(current.guardians).every(([id,gs])=>same(gs,original.guardians[id]??[]));
}
