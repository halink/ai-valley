import type {Resident,World} from '../shared/types.js';
import type {BasinConveyance,BasinDeeds,BasinParcel} from '../shared/basin-deeds.js';
import type {BasinSuccession,BasinSuccessionAction} from '../shared/basin-succession.js';
import {deathProof} from './knowledge.js';
import {estateHeirs} from './production.js';
import {pendingEstateReturns} from './estate-pending.js';
import {hasEstateDebt} from './debt.js';
import {knownAgeYears} from './time.js';

const site=(w:World,p:BasinParcel)=>p==='field'?w.mvpBasin?.farm:w.mvpBasin?.house;
const allSigned=(a:BasinSuccession)=>a.heirs.every(id=>!!a.signatures[id]);
function heirsFor(w:World,dead:string){
 if(w.residents.find(p=>p.id===dead)?.status!=='dead'||!w.estates.some(e=>e.personId===dead)||pendingEstateReturns(w,dead)||hasEstateDebt(w,dead))return [];
 const heirs=estateHeirs(w,dead);
 if(heirs.length<2||heirs.some(id=>{const p=w.residents.find(r=>r.id===id);return !p||p.status!=='alive'||!p.canDecide||!p.canExpress||(knownAgeYears(p.bornAt,w.minute)??0)<18;}))return [];
 return heirs;
}
function valid(w:World,a:BasinSuccession){
 const heirs=heirsFor(w,a.deceased);return site(w,a.parcel)?.ownerId===a.deceased&&heirs.length===a.heirs.length&&heirs.every((id,i)=>id===a.heirs[i]);
}
export function successionChoices(w:World,r:Resident,parcel:BasinParcel):BasinSuccessionAction[]{
 const sight=site(w,parcel)?.seen[r.id],owner=sight?.ownerId;if(!owner||!sight)return [];
 const proof=deathProof(w,r,owner);if(!proof||proof.kind!=='death'||proof.actors[0]!==owner||sight.at<proof.at)return [];
 const book=w.mvpBasin?.deeds,options:BasinSuccessionAction[]=[],base={type:'basinDeed' as const,parcel};
 const a=book?.successions?.find(a=>a.parcel===parcel&&a.status==='open'&&w.minute<a.ends),read=a?.readers[r.id];
 if(a&&read&&a.heirs.includes(r.id)){
  options.push({...base,operation:'refuseSuccession',agreementId:a.id});
  if(!a.signatures[r.id])options.push({...base,operation:'assentSuccession',agreementId:a.id});
  if(r.id===a.recipient&&read.complete)options.push({...base,operation:'registerSuccession',agreementId:a.id});
 }else{
  const heirs=heirsFor(w,owner);if(!heirs.includes(r.id))return [];
  // The actor can propose a concrete disposition without learning about a competing, unread paper.
  for(const recipient of heirs)if(recipient===r.id||r.knownPeople.includes(recipient))options.push({...base,operation:'nominate',deceased:owner,recipient});
 }
 return options;
}
export function readSuccessions(w:World,r:Resident,parcel:BasinParcel,write:(text:string)=>void){
 for(const a of w.mvpBasin?.deeds?.successions??[]){
  if(a.parcel!==parcel||a.status!=='open')continue;
  if(w.minute>=a.ends||!valid(w,a)){a.status='expired';a.closed=w.minute;continue;}
  if(!a.heirs.includes(r.id)||!deathProof(w,r,a.deceased))continue;
  const complete=allSigned(a);if(a.readers[r.id]?.complete===complete)continue;
  a.readers[r.id]={at:w.minute,complete};
  write('亲读同一份共同承继原件，'+(complete?'所有份额已签，可由指定人申请登记':'各份额须分别同意')+'（'+a.id+'）');
 }
}
export function handleSuccession(w:World,r:Resident,a:BasinSuccessionAction,b:BasinDeeds,
 condition:string|null,write:(text:string)=>void,transfer:(c:BasinConveyance)=>void){
 const rows=b.successions??=[],name=(id:string)=>w.residents.find(p=>p.id===id)?.name??id;
 const fail=(s:string)=>write('办理未成，'+s);
 if(a.operation==='nominate'){
  const heirs=heirsFor(w,a.deceased),proof=deathProof(w,r,a.deceased);
  if(condition||!proof||site(w,a.parcel)?.ownerId!==a.deceased||!heirs.includes(r.id)||!heirs.includes(a.recipient)||a.recipient!==r.id&&!r.knownPeople.includes(a.recipient)||rows.some(t=>t.parcel===a.parcel&&t.status==='open'))return fail(condition??'现处已有原件，或本人、拟受领人及成年份额条件已变化');
  const entry:BasinSuccession={id:w.id+':basin-succession:'+(rows.length+1),parcel:a.parcel,deceased:a.deceased,recipient:a.recipient,proposer:r.id,heirs:[...heirs],opened:w.minute,ends:w.minute+1440,closed:null,status:'open',readers:{[r.id]:{at:w.minute,complete:false}},signatures:{}};
  rows.push(entry);write('具名提出由'+name(a.recipient)+'承继整项权利，各继承人须亲自取得死亡证据并到原地读签，一日内有效（'+entry.id+'）');return;
 }
 const entry=rows.find(t=>t.id===a.agreementId&&t.parcel===a.parcel);
 if(!entry||entry.status!=='open'||!entry.readers[r.id]||!entry.heirs.includes(r.id)||w.minute>=entry.ends)return fail('本人未亲读原件，或原件已经关闭');
 if(a.operation==='refuseSuccession'){entry.status='refused';entry.closed=w.minute;entry.refusedBy=r.id;write('亲自拒绝或撤回同一处分，全项仍在逝者名下（'+entry.id+'）');return;}
 const proof=deathProof(w,r,entry.deceased);
 if(condition||!proof||!valid(w,entry))return fail(condition??'原权利、法定份额或本人的证据变化');
 if(a.operation==='assentSuccession'){
  if(entry.signatures[r.id])return fail('本人已签过这份原件');
  entry.signatures[r.id]={at:w.minute,deathEvent:proof.id};entry.readers[r.id]={at:w.minute,complete:allSigned(entry)};
  write('依本人死亡证据，独立签署由'+name(entry.recipient)+'承继本项，其他私产各自保全（'+entry.id+'）');return;
 }
 if(entry.recipient!==r.id||!allSigned(entry))return fail('须全部有效继承人已分别签署，并由受领人自己到场');
 transfer({parcel:a.parcel,from:entry.deceased,to:r.id,at:w.minute,mode:'inherit',evidence:entry.id});
 entry.status='registered';entry.closed=w.minute;write('依全体成年份额人原签，亲自登记承继原权利，现住人、作物、其他财产各循原档（'+entry.id+'）');
}
export function successionLabel(w:World,a:BasinSuccessionAction){
 if(a.operation==='nominate')return '亲赴原址提议由'+(w.residents.find(p=>p.id===a.recipient)?.name??a.recipient)+'承继整项权利，各法定继承人另行亲签';
 return {assentSuccession:'带本人死亡证据到原址签署所读的同一处分',refuseSuccession:'到原址拒绝或撤回这一份共同处分',registerSuccession:'本人作为指定受领人复核全体签名，实地登记产权'}[a.operation];
}
