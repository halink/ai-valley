import {currentParcel,parcelDoor,type RegisteredParcel} from '../shared/land-partitions.js';
import {inLand,type LandApplication} from '../shared/land-rights.js';
import type {ParcelLease,PastureLeaseTerms} from '../shared/parcel-leases.js';
import {parcelLeases} from '../shared/parcel-leases.js';
import {retainedOutdoorSites} from '../shared/land-use.js';
import type {Resident,World} from '../shared/types.js';
import {landSiteError} from './land-rights.js';
import {distance,findPath,same} from './navigation.js';

export type PastureLeaseSite=Pick<ParcelLease,'id'|'parcel'|'tenantId'|'pasture'>;
export const pastureWidth=4,pastureHeight=3;
export function sameLeaseBoundary(p:RegisteredParcel,saved:RegisteredParcel){
 return p.x===saved.x&&p.y===saved.y&&p.width===saved.width&&p.height===saved.height&&same(parcelDoor(p),parcelDoor(saved));
}
function checkedSite(l:PastureLeaseSite,registeredAt:number|null,expiresAt:number|null):LandApplication{
 const site=l.pasture!,door=parcelDoor(l.parcel);
 // Read-only shape for the existing site verifier, not a public application.
 return {id:l.id,applicantId:l.tenantId,boardId:'',boardName:'',boardDoor:{...door},at:{...site.at},width:pastureWidth,height:pastureHeight,door:{...site.door},
  purpose:'pasture',definition:'land/pasture@1',barnId:site.barnId,springId:site.springId,privateParcelIndex:l.parcel.parcelIndex,
  registeredAt,expiresAt,status:registeredAt===null?'surveyed':'registered',days:1,surveyedAt:0,postedAt:null,noticeUntil:null,closesAt:null,
  electorate:[],votes:{},objections:[],protectedAccess:{buildingIds:[],springIds:[],projectIds:[]},eventIds:[],reason:null};
}
export function activePastureLease(w:World,id:string|undefined){
 const l=parcelLeases(w).find(l=>l.id===id&&l.pasture&&l.status==='active'&&l.endsAt!==undefined&&l.endsAt>w.minute);
 if(!l)return;
 const p=currentParcel(w,l.parcel.parcelIndex);
 return p&&sameLeaseBoundary(p,l.parcel)&&w.residents.some(r=>r.id===l.tenantId&&r.status==='alive'&&r.residency==='resident')?l:undefined;
}
export function pastureLeaseRight(l:ParcelLease){
 return checkedSite(l,l.acceptedAt??null,l.endsAt??null);
}
export function pastureLeaseSiteError(w:World,l:PastureLeaseSite,tenant:Resident,access=false){
 const t=l.pasture,p=l.parcel;
 if(!t||!t.at||!t.door||![t.at.x,t.at.y,t.door.x,t.door.y].every(Number.isSafeInteger)||
  !inLand(p,t.at)||!inLand(p,{x:t.at.x+pastureWidth-1,y:t.at.y+pastureHeight-1})||!inLand(p,t.door)||
  t.door.x!==t.at.x+Math.floor(pastureWidth/2)||t.door.y!==t.at.y+pastureHeight||
  !tenant.knownBuildings.includes(t.barnId)||!tenant.knownResources.includes(t.springId))return '须在原私地圈定4×3格与地内入口，并指定承租人已知的畜舍和泉水';
 return landSiteError(w,checkedSite(l,null,null),access,l);
}
export function pastureLeaseProposal(w:World,p:RegisteredParcel,tenant:Resident):PastureLeaseTerms|undefined{
 const barns=w.buildings.filter(b=>b.kind==='barn'&&b.condition>0&&tenant.knownBuildings.includes(b.id)&&
  (b.ownerId==='commons'||b.ownerId===tenant.id||b.residents.includes(tenant.id)));
 const springs=w.resources.filter(s=>s.kind==='spring'&&tenant.knownResources.includes(s.id));
 if(!barns.length||!springs.length)return;
 for(let y=p.y;y<p.y+p.height-pastureHeight;y++)for(let x=p.x;x+pastureWidth<=p.x+p.width;x++){
  const at={x,y},door={x:x+2,y:y+pastureHeight};
  const spring=springs.find(s=>distance(s.at,door)<=80&&findPath(w,door,s.at,true,80)!==null);
  if(!spring)continue;
  for(const barn of barns){
   if(distance(barn.door,door)>80)continue;
   const pasture={at,door,barnId:barn.id,springId:spring.id};
   if(!pastureLeaseSiteError(w,{id:'pasture-lease-candidate',parcel:p,tenantId:tenant.id,pasture},tenant))return pasture;
  }
 }
}
export function pastureLeaseStillOccupied(w:World,l:ParcelLease){
 const site=l.pasture!,area={...site.at,width:pastureWidth,height:pastureHeight};
 return !!w.industry?.pastureProjects?.some(p=>p.landRightId===l.id&&!['completed','removed'].includes(p.status))||
  !!w.industry?.pastures?.some(p=>p.landRightId===l.id&&(p.status!=='retired'||p.fenced||(p.trough?.water??0)>0))||
  !!w.industry?.animals.some(n=>(n.status==='alive'||n.product>0)&&!n.inside&&n.at&&(inLand(area,n.at)||same(site.door,n.at)))||
  retainedOutdoorSites(w).some(p=>inLand(area,p)||same(site.door,p));
}
