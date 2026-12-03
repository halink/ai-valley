import type {Vec,World,WorldEvent} from './types.js';
import type {RegisteredParcel} from './land-partitions.js';

export type ParcelLeaseOperation='offerFieldLease'|'offerPastureLease'|'acceptFieldLease'|'declineFieldLease'|'withdrawFieldLease'|'prepareLeasedField'|'inspectFieldLease'|'returnPastureLease';
export const parcelLeaseOperation=(op:string):op is ParcelLeaseOperation=>['offerFieldLease','offerPastureLease','acceptFieldLease','declineFieldLease','withdrawFieldLease','prepareLeasedField','inspectFieldLease','returnPastureLease'].includes(op);
export interface PastureLeaseTerms {at:Vec;door:Vec;barnId:string;springId:string;}
export interface ParcelLease {
 id:string;parcel:RegisteredParcel;ownerId:string;tenantId:string;access:Vec;fieldAt:Vec;days:number;rent:number;
 status:'offered'|'active'|'retained'|'ended'|'expired'|'declined'|'withdrawn'|'invalid';
 offeredAt:number;replyUntil:number;acceptedAt?:number;endsAt?:number;paidReceipt?:string;fieldId?:string;endedAt?:number;
 pasture?:PastureLeaseTerms;
 knownStatus?:Record<string,ParcelLease['status']>;facts:{id:string;at:number;text:string}[];
}
export const parcelLeases=(w:World)=>w.landRights?.leases??[];
export const protectedLease=(w:World,index:number)=>parcelLeases(w).find(l=>l.parcel.parcelIndex===index&&['active','retained'].includes(l.status));
export const leasedField=(w:World,id:string|undefined)=>id?parcelLeases(w).find(l=>l.fieldId===id):undefined;
export function noteLeasedFieldFact(w:World,id:string,event:WorldEvent){
 const l=leasedField(w,id);if(l)l.facts.push({id:event.id,at:event.at,text:event.text});
}
export function canSowField(w:World,id:string,who:string){
 const l=leasedField(w,id);return !l||l.status==='active'&&l.endsAt!==undefined&&w.minute<l.endsAt&&l.tenantId===who;
}
export interface SaleUse {
 leaseId:string;tenantId:string;cropOwnerId:string;fieldAt:Vec;endsAt:number;rent:number;harvestOnly:boolean;
}
export function parcelSaleUse(w:World,index:number):SaleUse|undefined{
 const l=protectedLease(w,index);if(!l||l.pasture||l.endsAt===undefined)return;
 return {leaseId:l.id,tenantId:l.tenantId,cropOwnerId:w.plots.find(p=>p.id===l.fieldId)?.ownerId??l.tenantId,fieldAt:{...l.fieldAt},endsAt:l.endsAt,rent:l.rent,harvestOnly:l.status==='retained'||w.minute>=l.endsAt};
}

export function validateParcelLeases(w:World){
 const list=parcelLeases(w),occupied=new Set<number>();
 for(const [i,l] of list.entries()){
  const paid=l.acceptedAt!==undefined,p=l.parcel;
  if(!w.frontierSeasons||l.id!==(l.pasture?'pasture-lease:':'field-lease:')+w.id+':'+(i+1)||!Number.isSafeInteger(p.parcelIndex)||p.parcelIndex<0||p.ownerId!==l.ownerId||l.tenantId===l.ownerId||
   !Number.isSafeInteger(l.days)||l.days<1||l.days>28||!Number.isSafeInteger(l.rent)||l.rent<1||l.rent>100000||!Number.isFinite(l.offeredAt)||
   l.replyUntil!==l.offeredAt+1440||l.fieldAt.x<p.x||l.fieldAt.y<p.y||l.fieldAt.x>=p.x+p.width||l.fieldAt.y>=p.y+p.height)throw Error('invalid_private_lease_terms');
  if(paid!==['active','retained','ended'].includes(l.status)||paid&&(l.acceptedAt!<l.offeredAt||l.acceptedAt!>=l.replyUntil||l.endsAt!==l.acceptedAt!+1440*l.days||l.paidReceipt!==l.id+':rent')||
    !paid&&(l.endsAt!==undefined||l.paidReceipt!==undefined||l.fieldId!==undefined))throw Error('invalid_private_lease_payment');
  if(['active','retained'].includes(l.status)){if(occupied.has(p.parcelIndex))throw Error('duplicate_private_parcel_use');occupied.add(p.parcelIndex);}
  if(l.pasture){
   const {at,door,barnId,springId}=l.pasture;
   if(l.fieldId||![at?.x,at?.y,door?.x,door?.y].every(Number.isSafeInteger)||at.x<p.x||at.y<p.y||at.x+4>p.x+p.width||at.y+3>=p.y+p.height||
    door.x!==at.x+2||door.y!==at.y+3||l.fieldAt.x!==at.x||l.fieldAt.y!==at.y||typeof barnId!=='string'||!barnId||typeof springId!=='string'||!springId)throw Error('invalid_private_pasture_site');
  }
  if(l.fieldId!==undefined){
   if(l.fieldId!=='lease-field:'+l.id)throw Error('invalid_private_lease_field');
   const f=w.plots.find(v=>v.id===l.fieldId);
   if(l.status==='ended'?!!f:!f||f.at.x!==l.fieldAt.x||f.at.y!==l.fieldAt.y||l.status==='active'&&f.ownerId!==l.tenantId)throw Error('invalid_private_lease_field_register');
  }
 }
}
export function assertParcelLeaseAdvance(before:World,after:World){
 const prior=parcelLeases(before),next=parcelLeases(after);if(!prior.length)return;
 const immutable=(l:ParcelLease)=>[l.id,l.parcel.parcelIndex,l.parcel.x,l.parcel.y,l.parcel.width,l.parcel.height,l.ownerId,l.tenantId,l.access.x,l.access.y,l.fieldAt.x,l.fieldAt.y,l.offeredAt,l.replyUntil,l.days,l.rent,
  l.pasture&&[l.pasture.at.x,l.pasture.at.y,l.pasture.door.x,l.pasture.door.y,l.pasture.barnId,l.pasture.springId]];
 for(const [i,l] of prior.entries()){
  const k=next[i];if(!k||JSON.stringify(immutable(l))!==JSON.stringify(immutable(k))||l.acceptedAt!==undefined&&(l.acceptedAt!==k.acceptedAt||l.endsAt!==k.endsAt||l.paidReceipt!==k.paidReceipt)||
    l.fieldId!==undefined&&l.fieldId!==k.fieldId||l.endedAt!==undefined&&l.endedAt!==k.endedAt||l.status==='active'&&!['active','ended','retained'].includes(k.status)||
    l.status==='retained'&&!['retained','ended'].includes(k.status)||!['offered','active','retained'].includes(l.status)&&l.status!==k.status||
    l.facts.some((f,j)=>f.id!==k.facts[j]?.id||f.at!==k.facts[j]?.at||f.text!==k.facts[j]?.text))throw Error('private_lease_evidence_changed');
 }
}
