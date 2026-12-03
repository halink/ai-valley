import type {World} from './types.js';
import {type ParcelPartition,type RegisteredParcel} from './land-partitions.js';
import {inLand} from './land-rights.js';

const fail=():never=>{throw Error('frontier_partition_register_invalid');};
const rect=(p:{x:number;y:number;width:number;height:number})=>[p.x,p.y,p.width,p.height];
const sameRect=(a:RegisteredParcel,b:RegisteredParcel)=>rect(a).every((n,i)=>n===rect(b)[i]);
export function validatePartitionRegister(w:World){
 const list=w.landRights?.partitions;if(list===undefined)return;
 if(!w.production?.jointTitles||!Array.isArray(list))fail();
 const seed=w.definitions['land/start@1']?.data.parcels as RegisteredParcel[];
 if(!Array.isArray(seed))fail();
 const original=new Map<number,RegisteredParcel>(seed.map((q,i)=>[i,{...q,parcelIndex:i}]));
 const disposed=new Set<number>(),open=new Set<number>(),active=(p:ParcelPartition)=>p.status==='measuring'||p.status==='offered';
 const stamp=(n:number)=>Number.isFinite(n)&&n>=0&&n<=w.minute;
 const tokens=(s:string)=>typeof s==='string'&&/^[1-9]\d*$/.test(s);
 for(const [i,p] of list.entries()){
  if(!p||p.id!=='partition-'+(i+1)||!p.parent||!['x','y'].includes(p.axis)||!['measuring','offered','registered','refused','invalid','expired'].includes(p.status)||!stamp(p.openedAt)||p.until!==p.openedAt+4320||!Array.isArray(p.holders)||!p.holders.length||!Array.isArray(p.blocks)||p.blocks.length<2||!p.readers||!p.signatures||!Array.isArray(p.eventIds)||!tokens(p.denominator))fail();
  const source=original.get(p.parent.parcelIndex);if(!source||!sameRect(source,p.parent)||disposed.has(p.parent.parcelIndex))fail();
  const names=p.holders.map(h=>h.personId);
  if(!names.includes(p.proposer)||new Set(names).size!==names.length||p.holders.some(h=>!tokens(h.units)||!w.residents.some(r=>r.id===h.personId))||p.holders.reduce((n,h)=>n+BigInt(h.units),0n)!==BigInt(p.denominator))fail();
  if(Object.entries(p.readers).some(([id,n])=>!names.includes(id)||p.measuredAt===null||!stamp(n)||n<p.measuredAt)||Object.entries(p.signatures).some(([id,n])=>!Object.hasOwn(p.readers,id)||!stamp(n)||n<p.readers[id]))fail();
  if(active(p)?p.endedAt!==null:p.endedAt===null||!stamp(p.endedAt)||p.endedAt<p.openedAt)fail();
  if(p.measuredAt!==null&&(!stamp(p.measuredAt)||p.measuredAt<p.openedAt)||['offered','registered'].includes(p.status)&&p.measuredAt===null||p.status==='measuring'&&p.measuredAt!==null)fail();
  const axis=p.axis,other=axis==='x'?'y':'x',size=axis==='x'?'width':'height',across=axis==='x'?'height':'width';let cursor=p.parent[axis];
  for(const b of p.blocks){
   if(!b||!names.includes(b.ownerId)||!p.holders.some(h=>h.personId===b.ownerId&&h.units===b.units)||b[axis]!==cursor||b[other]!==p.parent[other]||b[across]!==p.parent[across]||!Number.isSafeInteger(b[size])||b[size]<1)fail();cursor+=b[size];
   if(p.measuredAt!==null){
    const g=b.access;if(!g||!Number.isSafeInteger(g.x)||!Number.isSafeInteger(g.y)||g.x<0||g.y<0||w.map&&(g.x>=w.map.width||g.y>=w.map.height))fail();
    const gate=g!;const dx=Math.max(b.x-gate.x,0,gate.x-b.x-b.width+1),dy=Math.max(b.y-gate.y,0,gate.y-b.y-b.height+1);
    if(dx+dy!==1||gate.x>=p.parent.x&&gate.x<p.parent.x+p.parent.width&&gate.y>=p.parent.y&&gate.y<p.parent.y+p.parent.height)fail();
   }
   if(p.status==='registered'){
    if(b.parcelIndex===undefined||!Number.isSafeInteger(b.parcelIndex)||b.parcelIndex<seed.length||original.has(b.parcelIndex))fail();
    original.set(b.parcelIndex!,{...b,parcelIndex:b.parcelIndex!,fromPartition:p.id});
   }else if(b.parcelIndex!==undefined)fail();
  }
  if(cursor!==p.parent[axis]+p.parent[size]||names.some(id=>!p.blocks.some(b=>b.ownerId===id)))fail();
  if(p.fixtures!==undefined){
   if(!Array.isArray(p.fixtures)||new Set(p.fixtures.map(f=>f.kind+':'+f.id)).size!==p.fixtures.length)fail();
   for(const f of p.fixtures){
    const b=p.blocks[f.block];
    if(!b||!Number.isSafeInteger(f.block)||b.ownerId!==f.ownerId||!f.id||!['home','field'].includes(f.kind)||!f.at||!f.access||
     ![f.width,f.height,f.at.x,f.at.y,f.access.x,f.access.y].every(Number.isSafeInteger)||f.width<1||f.height<1||
     !inLand(b,f.at)||!inLand(b,{x:f.at.x+f.width-1,y:f.at.y+f.height-1})||inLand(p.parent,f.access)&&!inLand(b,f.access))fail();
    if(f.kind==='field'&&(f.width!==1||f.height!==1||f.at.x!==f.access.x||f.at.y!==f.access.y||f.crop!==null&&(!f.crop?.definition||!stamp(f.crop.planted))))fail();
    if(f.kind==='home'&&(!Number.isSafeInteger(f.beds)||f.beds!<0||!Array.isArray(f.residents)||new Set(f.residents).size!==f.residents.length||f.residents.some(id=>!w.residents.some(r=>r.id===id))))fail();
    if(f.yard&&(!rect({...p.parent,...f.yard}).every(Number.isSafeInteger)||f.yard.width<1||f.yard.height<1||!inLand(b,f.yard)||!inLand(b,{x:f.yard.x+f.yard.width-1,y:f.yard.y+f.yard.height-1})))fail();
   }
  }
  if(active(p)){if(open.has(p.parent.parcelIndex))fail();open.add(p.parent.parcelIndex);}
  if(p.status==='registered'){
   if(names.some(id=>!Object.hasOwn(p.signatures,id))||p.titleId&&!w.production!.jointTitles!.titles.some(t=>t.id===p.titleId&&t.partitionedBy===p.id))fail();
   disposed.add(p.parent.parcelIndex);
  }
 }
 for(let index=0;index<original.size;index++)if(!original.has(index))fail();
}
export function assertPartitionAdvance(before:World,after:World){
 const prev=before.landRights?.partitions,next=after.landRights?.partitions;if(!prev)return;
 if(!next||next.length<prev.length)fail();
 for(const [i,p] of prev.entries()){
  if(JSON.stringify(p.fixtures)!==JSON.stringify(next![i]?.fixtures))fail();
  const n=next![i];if(n.id!==p.id||p.parent.parcelIndex!==n.parent.parcelIndex||p.openedAt!==n.openedAt||p.proposer!==n.proposer||JSON.stringify(p.holders)!==JSON.stringify(n.holders)||p.denominator!==n.denominator||p.axis!==n.axis||p.reverse!==n.reverse||p.measuredAt!==null&&p.measuredAt!==n.measuredAt||Object.entries(p.signatures).some(([id,at])=>n.signatures[id]!==at)||p.endedAt!==null&&JSON.stringify(p)!==JSON.stringify(n))fail();
 }
}
