import {protectedLease} from '../shared/parcel-leases.js';
import type {ConstructionProject} from '../shared/construction.js';
import type {ProjectReview} from '../shared/land-rights.js';
import type {Resident,World} from '../shared/types.js';
import {inLand,landOverlap,type LandApplication,type LandRightsAction} from '../shared/land-rights.js';
import {distance,same,walkable} from './navigation.js';
import {currentParcel} from '../shared/land-partitions.js';
import {accountBalance} from './economy.js';
import {ageYears,DAY} from './time.js';
import {sameLeaseBoundary,type PastureLeaseSite} from './pasture-lease-right.js';

const inside=(a:LandApplication,t:{x:number;y:number})=>inLand({...a.at,width:a.width,height:a.height},t);
export const eligibleSuccessor=(w:World,r:Resident|undefined):r is Resident=>!!r&&r.status==='alive'&&r.residency==='resident'&&r.canDecide&&r.canExpress&&ageYears(r.bornAt,w.minute)>=18;
export const originalRight=(w:World,a:LandApplication)=>w.landRights?.applications.find(p=>p.id===a.revision?.originalId);
const invested=(w:World,id:string)=>w.construction?.projects.filter(p=>p.landRightId===id&&['paused','abandoned'].includes(p.status)&&!p.base&&!p.buildingId&&p.mode==='new'&&(Object.values(p.incorporated).some(n=>n!>0)||p.stock.some(l=>l.quantity>0)||p.labor.some(l=>l.minutes>0)))??[];

function projectInventory(p:ConstructionProject):ProjectReview {
 const {stage,stages,incorporated,stock,claims,labor,workers,grants,spentWages,spentSupplies,demolitionMinutes,applications}=p;
 return structuredClone({stage,stages,incorporated,stock,claims,labor,workers,grants,spentWages,spentSupplies,demolitionMinutes,applications});
}

export function retainedLandUse(w:World,a:LandApplication):boolean {
 return !!w.industry?.pastures?.some(p=>p.landRightId===a.id&&p.status!=='retired')||
  !!w.industry?.pastureProjects?.some(p=>p.landRightId===a.id&&!['completed','removed'].includes(p.status))||
  w.buildings.some(b=>landOverlap(a,b))||w.plots.some(p=>inside(a,p.at))||
  !!w.construction?.projects.some(p=>landOverlap(a,p)&&(p.stock.length||p.claims.length||!['removed','cancelled'].includes(p.status)&&(Object.values(p.incorporated).some(n=>n!>0)||p.labor.some(l=>l.minutes>0)||p.workers.some(c=>c.reserved>c.paid+c.refunded)||p.grants.some(g=>g.remaining>0))));
}

export function attachLandTerms(w:World,r:Resident,action:LandRightsAction,a:LandApplication):LandApplication|null {
 if(action.revisionKind||action.revisionOf){
  const old=w.landRights?.applications.find(p=>p.id===action.revisionOf),kind=action.revisionKind;
  if(!w.frontierSeasons||!old||!kind||!['renew','amend','handover'].includes(kind)||old.applicantId!==r.id||!same(old.at,a.at))return null;
  a.revision={kind,originalId:old.id,previousOwner:r.id};a.privateParcelIndex=old.privateParcelIndex;
  if(kind!=='amend'){if(a.purpose!==old.purpose)return null;Object.assign(a,{definition:old.definition,width:old.width,height:old.height,door:{...old.door},barnId:old.barnId,pastureId:old.pastureId,springId:old.springId});}
  if(kind==='handover'){
   const successor=w.residents.find(s=>s.id===action.buyerId),projects=invested(w,old.id);
   if(!eligibleSuccessor(w,successor)||successor.id===r.id||successor.inside||distance(successor.at,old.door)>8||projects.length!==1)return null;
   a.revision.successor=successor.id;a.revision.projectId=projects[0].id;a.revision.project=projectInventory(projects[0]);
  }
 }else if(action.parcelIndex!==undefined){
  if(!w.frontierSeasons||a.purpose!=='pasture'||!Number.isSafeInteger(action.parcelIndex))return null;a.privateParcelIndex=action.parcelIndex;
 }
 return a;
}

export function privatePastureError(w:World,a:LandApplication,lease?:PastureLeaseSite):string|null {
 const idx=a.privateParcelIndex;if(idx===undefined)return null;
 const held=protectedLease(w,idx);
 if(held&&held.id!==lease?.id)return '原地有已承诺的临时用权，不能另行围牧';
 const p=currentParcel(w,idx);
 if(a.purpose!=='pasture'||!p||!(lease?lease.parcel.parcelIndex===idx&&lease.tenantId===a.applicantId&&sameLeaseBoundary(p,lease.parcel):p.ownerId===a.applicantId)||!inLand(p,a.at)||!inLand(p,{x:a.at.x+a.width-1,y:a.at.y+a.height-1}))return '私地牧场须在唯一产权或具名租契范围内，共有份额不可单独处分';
 if(w.production?.inheritances&&Object.values(w.production.inheritances).some(i=>i.shares.some(s=>s.claimedAt===null&&s.parcels.includes(idx))))return '私地尚有未领取的继承权';
 if(w.landRights?.transfers?.sales.some(s=>s.parcelIndex===idx&&s.status==='offered'&&s.expiresAt>w.minute))return '原私地报价仍在等待答复，须先自主结清';
 if(a.revision?.kind==='renew'&&a.registeredAt===null)return null;
 if(w.industry?.trees.some(t=>t.status!=='cut'&&inside(a,t.at))||w.industry?.animals.some(n=>n.status==='alive'&&!n.inside&&n.at&&inside(a,n.at)))return '选定草地仍有树木或未迁出牲畜';
 return null;
}

export function revisionError(w:World,a:LandApplication):string|null {
 const t=a.revision,old=originalRight(w,a);if(!t)return null;
 if(!old||old.supersededBy||old.applicantId!==t.previousOwner||old.applicantId!==a.applicantId||!['registered','review'].includes(old.status))return '原登记已释放、已交接或权利人变化，须重新勘察';
 if(w.landRights?.applications.some(b=>b.id!==a.id&&b.revision?.originalId===old.id&&['surveyed','notice','voting','approved'].includes(b.status)))return '原地已有待决复核，须先处理原案';
 if(!same(a.at,old.at)||a.width>old.width||a.height>old.height||!walkable(w,a.door))return '只能复核原址范围，并须保留可达出入口';
 if(t.kind==='amend')return a.purpose===old.purpose?'改约应明确不同用途':retainedLandUse(w,old)?'现有住户、农田、设施、工资或投入仍在原址，不能改变用途':null;
 if(a.definition!==old.definition||a.width!==old.width||a.height!==old.height||!same(a.door,old.door))return '原用途或边界发生变化，不能按原约续办';
 if(t.kind==='renew')return null;
 const p=invested(w,old.id).find(p=>p.id===t.projectId);
 if(old.status!=='review'||!p||invested(w,old.id).length!==1||p.ownerId!==t.previousOwner||p.managerId!==t.previousOwner||!eligibleSuccessor(w,w.residents.find(r=>r.id===t.successor)))return '须由原权利人移交一个已经到期保全的私人未完工程，并有能独立决定的接手人';
 if(JSON.stringify(t.project)!==JSON.stringify(projectInventory(p)))return '原公示的工时、领料、欠付或工作安排已经变化，须重新清点公议';
 if(w.buildings.some(b=>landOverlap(old,b))||w.plots.some(q=>inside(old,q.at))||w.construction?.projects.some(q=>q.id!==p.id&&landOverlap(old,q)&&(q.reserved||q.claims.length||q.stock.length))||w.industry?.pastures?.some(y=>y.status!=='retired'&&y.tiles.some(t=>inside(old,t))))return '原址仍有住户、农田、牧场或其他工程权利，不能随移交改名';
 if(p.workers.some(c=>['active','offered'].includes(c.status)||c.reserved>c.paid+c.refunded)||p.grants.some(g=>g.remaining>0)||accountBalance(w,p.account)>0)return '原工钱、施工预约或出资尚未清结，不得移交';
 return null;
}

/** Ratify once after the existing notice, ballot and physical reinspection. */
export function applyLandRevision(w:World,a:LandApplication):void {
 const t=a.revision,old=originalRight(w,a);if(!t||!old)return;
 old.status='superseded';old.supersededBy=a.id;old.reason='已按另一份经过独立公议的具体登记接续：'+a.id;
 if(t.kind==='renew')a.expiresAt=Math.max(w.minute,old.expiresAt??w.minute)+a.days*DAY;
 if(t.kind==='handover')a.applicantId=t.successor!;
 for(const p of w.construction?.projects??[])if(p.landRightId===old.id&&!['removed','cancelled','completed'].includes(p.status)){
  p.landRightId=a.id;
  if(t.kind==='handover'&&p.id===t.projectId){
   for(const lot of [...p.stock,...p.claims])if(lot.source==='owner')lot.source='resident:'+t.previousOwner;
   for(const app of p.applications)if(app.status==='pending'||app.status==='selected')app.status='expired';
   p.ownerId=a.applicantId;p.managerId=a.applicantId;p.updatedAt=w.minute;
  }
 }
 for(const yard of w.industry?.pastures??[])if(yard.landRightId===old.id&&yard.status!=='retired'){
  yard.landRightId=a.id;yard.expiresAt=a.expiresAt!;if(yard.status==='expired')yard.status='resting';
 }
 for(const p of w.industry?.pastureProjects??[])if(p.landRightId===old.id&&p.status!=='removed'&&p.status!=='completed'){
  p.landRightId=a.id;
  // A renewed land term does not revive an independently expired seven-day work order.
  p.expiresAt=Math.min(a.expiresAt!,p.createdAt+7*DAY);
 }
}
