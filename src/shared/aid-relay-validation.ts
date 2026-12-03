import type {AidRelay} from './outside-aid.js';
import type {World} from './types.js';

const statuses=new Set<AidRelay['status']>(['authorized','outFirst','firstStation','offered','heldAtFirst','returning','gateHeld','gate','outSecond','received','closed','interrupted']);
const invalid=():never=>{throw Error('invalid_aid_relay');};

/** An optional relay extends one original request and refers only to its recorded custody and road legs. */
export function validateAidRelays(w:World){
 for(const n of w.outsideAid?.notices??[]){
  const r=n.relay;if(r===undefined)continue;
  if(!r||!statuses.has(r.status)||w.mode!=='formal'||w.scenario!=='frontier'||w.frontierSeasons?.worldId!==w.id||n.hall||n.need!=='food'||n.knownPeople!==1)invalid();
  if(r.firstStation!=='苇塘渡'||r.finalStation!=='西岭驿'||!w.foreignTrade?.merchants.some(m=>m.id===r.merchantId&&m.origin===r.finalStation))invalid();
  if(!Number.isFinite(n.postedAt)||!Number.isFinite(n.expiresAt)||!Number.isFinite(r.authorizedAt)||r.authorizedAt<n.postedAt||r.authorizedAt>=n.expiresAt||r.authorizedAt>w.minute||!r.authorizationId)invalid();
  const events=[r.authorizationId,r.firstArrivalId,r.offerId,r.handoffId,r.gateArrivalId,r.depositId,r.closeId];
  if(!Array.isArray(n.eventIds)||events.some(id=>id!==undefined&&(typeof id!=='string'||!n.eventIds.includes(id))))invalid();
  if(r.status==='authorized'){
   if(n.mail||r.firstJourneyId||r.firstCarrierId||r.holderId)invalid();
   continue;
  }
  const first=w.outsideAid?.visitorJourneys?.find(j=>j.id===r.firstJourneyId);
  if(!first||first.noticeId!==n.id||first.additionalNoticeId||first.origin!==r.firstStation||first.merchantId!==r.merchantId||first.personId!==r.firstCarrierId||!r.holderId)invalid();
  if(r.handoffId?!r.offeredTo||r.holderId!==r.offeredTo||r.firstCarrierId===r.holderId:r.firstCarrierId!==r.holderId)invalid();
  if(r.status==='offered'&&(!r.offerId||!r.offeredTo||r.offeredTo===r.firstCarrierId))invalid();
  if(r.status==='returning'&&!r.returnJourneyId||r.status==='gate'&&!r.depositId)invalid();
  if(n.mail){
   const second=!!r.secondJourneyId;
   if(n.mail.carrierKind!=='visitor'||n.mail.merchantId!==r.merchantId||n.mail.courierId!==(second?r.holderId:r.firstCarrierId)||n.mail.journeyId!==(second?r.secondJourneyId:r.firstJourneyId)||r.status==='received'!==(n.mail.receivedAt!==null))invalid();
  }
  if((r.status==='outSecond'||r.status==='received')&&(!n.mail||!r.secondJourneyId||!r.depositId))invalid();
 }
}

export function assertAidRelayAdvance(before:World,after:World){
 for(const n of before.outsideAid?.notices??[]){
  const r=n.relay;if(!r)continue;
  const next=after.outsideAid?.notices.find(v=>v.id===n.id),s=next?.relay;
  if(!next||!s||s.authorizationId!==r.authorizationId||s.authorizedAt!==r.authorizedAt||s.firstStation!==r.firstStation||s.finalStation!==r.finalStation||s.merchantId!==r.merchantId||next.requesterId!==n.requesterId||next.requesterName!==n.requesterName||next.postedAt!==n.postedAt||next.expiresAt!==n.expiresAt||next.at.x!==n.at.x||next.at.y!==n.at.y||!n.eventIds.every((id,i)=>id===next.eventIds[i]))invalid();
 }
}
