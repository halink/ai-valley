import type {IncomingMessage,ServerResponse} from 'node:http';
import {townSupplies} from './town-supplies.js';
import {wishToolLabel} from '../world/last-wishes.js';
import {knownAgeYears} from '../world/time.js';
import type {Resident,World,WorldEvent} from '../shared/types.js';
import {observerSocialAppointmentEvent} from '../shared/social-appointments.js';
import {HistoryQueryError,parseHistoryQuery} from './history-query.js';
import {publicJournalText} from './journal-chronicle.js';
import type {WorldStore} from './store.js';

function biography(w:World,r:Resident,store:WorldStore) {
 const archive=store.personArchive(w.id,r.id);
 const personName=(id:string)=>publicJournalText(w.residents.find(p=>p.id===id)?.name)||'姓名未记载';
 const partners=archive.partners.slice();
 for(const relation of r.relations){
  if(relation.partner&&!partners.some(p=>p.personId===relation.targetId&&p.endedAt===null)){
   partners.push({personId:relation.targetId,kind:relation.partner,startedAt:relation.partnerSince??null,marriedAt:relation.marriedAt??null,endedAt:null,sourceEvents:[]});
  }
 }
 const home=w.buildings.find(b=>b.id===r.homeId);
 const buildingName=(id:string|null)=>id?(publicJournalText(w.buildings.find(b=>b.id===id)?.name)||'原址建筑'):'室外原址';
 const birthConditions=(w.pregnancyPreparation?.birthRecords??[]).filter(b=>b.conditions&&(b.childId===r.id||b.parentId===r.id)).map(b=>({at:b.at,parent:personName(b.parentId),child:personName(b.childId),site:publicJournalText(b.conditions!.siteName)||buildingName(b.conditions!.buildingId),...b.conditions}));
 const clinicBirths=(w.pregnancyPreparation?.arrangements??[]).flatMap(p=>(p.clinicBirths??[]).filter(b=>[p.gestatorId,b.childId,b.doctorId].includes(r.id)).map(b=>({at:b.at,parent:personName(p.gestatorId),child:personName(b.childId),doctor:personName(b.doctorId),clinic:buildingName(b.buildingId),actual:buildingName(b.actualBuildingId),attended:b.attended,worked:b.worked,paid:b.paid})));
 const stationFamilies=(w.stationHouse?.agreements??[]).filter(a=>a.members.some(m=>m.id===r.id)&&a.members.some(m=>m.dependent)).map(a=>{const m=a.members.find(m=>m.dependent)!,d=m.dependent!;return {house:w.stationHouse!.name,source:buildingName(a.source),status:a.status,child:personName(m.id),bed:m.bed,carrier:d.carrier?personName(d.carrier):null,signed:a.members.filter(m=>m.signed!==null).map(m=>personName(m.id)),registered:a.registered??null,rations:(d.rations??[]).map(v=>({...v,provider:personName(v.guardian)})),facts:a.facts.slice(-12).map(e=>({...e,text:publicJournalText(e.text)}))};});
 const recoveries=(w.pregnancyPreparation?.recoveries??[]).filter(c=>c.parentId===r.id).map(c=>({status:c.status,child:personName(c.birth.childId),birthAt:c.birth.at,birthId:c.birth.id,chosenAt:c.chosenAt,endAt:c.endAt??null,expiresAt:c.expiresAt,home:c.place?buildingName(c.place.buildingId):null,bed:c.place?.bed??null,
  rest:c.rest??null,meal:c.meal?{...c.meal,source:publicJournalText(c.meal.source)}:null,water:c.water?{...c.water,actor:personName(c.water.actorId),source:publicJournalText(c.water.source)}:null,events:c.events.map(e=>({id:e.id,at:e.at,text:publicJournalText(e.text)}))}));
 const homecomings=(w.pregnancyPreparation?.arrangements??[]).flatMap(p=>(p.homeTrips??[]).filter(t=>[t.childId,t.guardianId,p.gestatorId].includes(r.id)).map(t=>({child:personName(t.childId),guardian:personName(t.guardianId),home:buildingName(t.homeId),bed:t.bed,pickedAt:t.pickedAt,endedAt:t.endedAt,result:t.result})));
 const wishes=(w.lastWishes?.records??[]).filter(c=>c.personId===r.id&&c.signedAt!==null&&r.status==='dead').map(c=>({
  witness:personName(c.witnessId),signedAt:c.signedAt,status:c.status,
  beneficiary:c.beneficiaryId?personName(c.beneficiaryId):null,requested:c.amount,paid:c.gift.amount,gift:c.gift.status,
  tools:(c.toolGifts??[]).map(t=>({name:publicJournalText(wishToolLabel(t)),status:t.status,reason:publicJournalText(t.reason)})),
  bequests:(c.bequests??[]).map(t=>({name:publicJournalText(t.label),site:t.site,beneficiary:personName(t.beneficiaryId),status:t.status,reason:publicJournalText(t.reason),at:t.settledAt})),
  burialForm:c.burialForm,treeMarks:c.treeMarks?.map(m=>({actor:personName(m.actorId),treeId:m.treeId,site:m.site,at:m.at,eventId:m.eventId})),treeRefusals:Object.keys(c.treeRefusals??{}).map(personName),
  burial:c.burial?{reason:publicJournalText(c.burial.reason),treeMarkId:c.burial.treeMarkId,graveId:c.burial.graveId,actor:personName(c.burial.actorId),followed:c.burial.followed,at:c.burial.at}:null
 }));
 return {id:r.id,name:personName(r.id),age:knownAgeYears(r.bornAt,r.deathAt??w.minute),bornAt:r.bornAt,deathAt:r.deathAt,deathCause:r.deathCause,status:r.status,residency:r.residency,
  careReliefs:(w.emergencyCare?.agreements??[]).flatMap(c=>(c.reliefNotes??[]).filter(n=>[c.providerId,c.childId,n.to].includes(r.id)).map(n=>{
   const next=w.emergencyCare?.agreements.find(v=>v.id===n.nextId);
   return {from:personName(c.providerId),child:personName(c.childId),to:personName(n.to),at:n.at,expires:c.expiresAt,mealAt:c.receipts.find(v=>v.eventId===n.sourceMeal)?.at,declined:!!n.declinedId,
    next:next?{at:next.createdAt,expires:next.expiresAt,reviewedAt:next.reviewedAt,acceptedAt:next.acceptedAt,firstMeal:next.receipts[0]?.at,meals:next.meals}:null};
  })),
  infantEstates:(w.infantEstatePetitions??[]).filter(p=>[p.child,p.worker,p.applicant,p.reviewer,p.estate].includes(r.id)).map(p=>{
   const c=w.production?.protectedCustody?.mandates.find(c=>c.id===p.mandate),work=c?.records.find(k=>k.operation==='custodyRepair');
   return {child:personName(p.child),applicant:personName(p.applicant),worker:personName(p.worker),reviewer:p.reviewer?personName(p.reviewer):null,home:buildingName(p.home),station:p.station,ends:p.ends,
    status:c?.status??p.status,qualification:p.qualification,proofs:p.proofs.map(f=>({person:personName(f.personId),event:f.eventId})),spent:c?.spent??0,work:work?{at:work.at,wood:work.materials.wood,stone:work.materials.stone,coin:work.voucher?.coin.id}:null,
    history:p.history.map(f=>({at:f.at,text:publicJournalText(f.text)}))};
  }),
  childStays:(w.emergencyCare?.childStays??[]).filter(s=>[s.provider,s.child,s.reviewer,...s.guardians].includes(r.id)).map(s=>({
   provider:personName(s.provider),child:personName(s.child),reviewer:personName(s.reviewer),hall:buildingName(s.hall),offeredAt:s.offeredAt,ends:s.ends,
   bed:s.bed,bedEnds:s.bedEnds,status:s.status,reason:s.reason,pickedAt:s.pickedAt,returned:s.returnedTo?personName(s.returnedTo):null,meals:w.emergencyCare?.agreements.find(c=>c.id===s.agreementId)?.meals??0
  })),
  receptionLetters:(w.receptionLetters??[]).filter(m=>[m.host,m.guest,m.holder,m.request?.carrier,m.delivery?.carrier,...m.declined].includes(r.id)).map(m=>({
   host:personName(m.host),guest:personName(m.guest),house:buildingName(m.house),offeredAt:m.offeredAt,ends:m.ends,originalVacancies:m.offerVacancies,change:m.change,closed:m.closed,
   holding:m.holder?personName(m.holder):null,delivery:m.delivery?{...m.delivery,carrier:personName(m.delivery.carrier)}:null,wait:m.wait,choice:m.choice,
   expired:w.minute>=m.ends
  })),
  mealMandates:(w.mealMandates??[]).filter(m=>m.principalId===r.id||m.agentId===r.id).map(m=>({principal:personName(m.principalId),agent:personName(m.agentId),status:m.status,offeredAt:m.offeredAt,acceptedAt:m.acceptedAt,expiresAt:m.expiresAt,reason:m.reason?publicJournalText(m.reason):null,receipt:m.receipt?{at:m.receipt.at,site:m.receipt.site,room:buildingName(m.receipt.roomId),lots:m.receipt.lots.map(l=>({quantity:l.quantity,producedAt:l.producedAt,expiresAt:l.expiresAt}))}:null})),
  jointTitles:(w.production?.jointTitles?.titles??[]).filter(t=>t.estate===r.id||t.interests.some(i=>i.personId===r.id)).map(t=>({label:t.label,site:t.site,denominator:t.denominator,holders:t.interests.map(i=>({name:personName(i.personId),units:i.units,registered:i.registeredAt!==null})),closed:t.purchasedBy?personName(t.purchasedBy):null,partition:t.partitionedBy??null,offers:t.buyouts.map(o=>({buyer:personName(o.buyer),price:o.price,status:o.status,signed:Object.keys(o.signatures).map(personName)}))})),
  stationPassages:(w.migration?.contacts.find(c=>c.id===r.id)?.passages??[]).map(p=>({
   source:p.source,sourceMinutes:p.sourceMinutes,startedAt:p.startedAt,gate:p.gate,gateAt:p.gateAt,status:p.status,destination:p.destination,destinationIsHome:p.destinationIsHome,
   destinationMinutes:p.destinationMinutes,departedAt:p.departedAt,visitedAt:p.visitedAt,returnStartedAt:p.returnStartedAt,backAt:p.backAt,
   firstEvents:p.firstEvents,events:p.events,location:r.regionalLocation?.routeId===p.secondId?r.regionalLocation:undefined
  })),
  birthConditions,clinicBirths,homecomings,recoveries,stationFamilies,wishes,supplies:townSupplies(w,r),home:home?publicJournalText(home.name):null,parents:r.parents.map(personName),adoptiveParents:(r.adoptiveParents??[]).map(personName),
  children:w.residents.filter(child=>child.parents.includes(r.id)||child.adoptiveParents?.includes(r.id)).map(child=>personName(child.id)),
  guardians:r.guardianIds.map(personName),partners:partners.map(p=>({name:personName(p.personId),kind:p.kind,startedAt:p.startedAt,marriedAt:p.marriedAt,endedAt:p.endedAt,endReason:p.endReason}))};
}

function publicArchiveRow(w:World,source:WorldEvent,needle?:string){
 const event=observerSocialAppointmentEvent(source),text=publicJournalText(event.text,4096);
 if(!text||needle&&!text.toLowerCase().includes(needle.toLowerCase()))return null;
 const at=event.place;
 const place=!event.regionalLocation&&at&&Number.isFinite(at.x)&&Number.isFinite(at.y)&&at.x>=0&&at.y>=0&&at.x<w.map.width&&at.y<w.map.height?at:null;
 const disasterId=event.hazardFact?.disasterId??event.activityTrace?.disasterId;
 const dishes=new Map((event.dishUses??[]).map(u=>[u.origin.eventId,u.origin.name]));if(event.dishBatch)dishes.set(event.dishBatch.origin.eventId,event.dishBatch.origin.name);
 return {id:event.id,...(dishes.size?{dishes:Array.from(dishes,([id,name])=>({id,name:publicJournalText(name)}))}:{}),...(disasterId?{disasterId}:{}),...(event.activityTrace?.blockedAt?{blockedAt:event.activityTrace.blockedAt}:{}),...(event.activityTrace?{planId:event.activityTrace.planId,step:event.activityTrace.step}:{}),at:event.at,kind:event.kind,text,place,actors:event.actors.map(id=>({id,name:publicJournalText(w.residents.find(p=>p.id===id)?.name)})).filter(p=>p.name)};
}

export function townArchiveRequest(req:IncomingMessage,res:ServerResponse,readWorld:()=>World,store:WorldStore):boolean {
 const path='/ai-town/api/town-archive';
 if((req.url??'').split('?')[0]!==path)return false;
 const send=(code:number,value:unknown)=>{
  res.writeHead(code,{'Cache-Control':'no-store','Content-Type':'application/json; charset=utf-8'});
  res.end(req.method==='HEAD'?undefined:JSON.stringify(value));
 };
 if(req.method!=='GET'&&req.method!=='HEAD'){send(405,{error:'read_only'});return true;}
 try{
  const query=new URL(req.url!,'http://localhost').searchParams;
  const w=readWorld();
  if(query.getAll('world').length!==1||query.get('world')!==w.id){send(409,{error:'world_changed'});return true;}
  query.delete('world');
  if(query.has('event')){
   const id=query.get('event')!;
   if(query.size!==1||!id.trim()||id.length>512||/[\p{Cc}\p{Cf}]/u.test(id))throw new HistoryQueryError('invalid_archive_event');
   const original=store.publicHistoryEvent(w.id,id);
   const event=original&&original.at<=w.minute?publicArchiveRow(w,original):null;
   if(!event){send(404,{error:'record_not_found'});return true;}
   send(200,{worldId:w.id,revision:w.revision,minute:w.minute,event});return true;
  }
  const checkAfter=query.has('checkAfter')?Number(query.get('checkAfter')):undefined;
  if(checkAfter!==undefined&&(!/^\d+$/.test(query.get('checkAfter')!)||!Number.isSafeInteger(checkAfter)||query.getAll('checkAfter').length!==1||query.has('cursor')))throw new HistoryQueryError('invalid_archive_head');
  query.delete('checkAfter');
  const q=parseHistoryQuery(query);
  const r=q.personId?w.residents.find(p=>p.id===q.personId):undefined;
  if(q.personId&&!r){send(404,{error:'person_not_found'});return true;}
  if(checkAfter!==undefined){
   let cursor:string|undefined;
   do{
    const page=store.historyPage(w.id,{...q,publicOnly:true,cursor,limit:24},checkAfter);
    if(page.events.some(event=>publicArchiveRow(w,event,q.q))){send(200,{worldId:w.id,revision:w.revision,newer:true});return true;}
    cursor=page.nextCursor??undefined;
   }while(cursor);
   send(200,{worldId:w.id,revision:w.revision,newer:false});return true;
  }
  const page=store.historyPage(w.id,{...q,publicOnly:true,limit:Math.min(24,q.limit??20)});
  const rows=page.events.map(event=>publicArchiveRow(w,event,q.q)).filter(event=>event!==null);
  send(200,{worldId:w.id,revision:w.revision,minute:w.minute,head:q.cursor?null:store.journalBounds(w.id).head,person:r&&!q.cursor?biography(w,r,store):null,events:rows,nextCursor:page.nextCursor});
 }catch(error){send(error instanceof HistoryQueryError?400:503,{error:error instanceof HistoryQueryError?'invalid_filter':'archive_unavailable'});}
 return true;
}
