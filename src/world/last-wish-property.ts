import {leasedField} from '../shared/parcel-leases.js';
import type {Resident,World} from '../shared/types.js';
import type {BequestKind,LastWish,LastWishAction,LastWishBequest} from '../shared/last-wishes.js';
import {toolKits} from '../shared/industry.js';
import {itemLabels} from '../shared/items.js';
import {privateParcelError} from './land-transfers.js';
import {conversionUseError} from './construction-sites.js';
import {productionParcels} from './production.js';
import {same} from './navigation.js';

type Asset=Pick<LastWishBequest,'assetKind'|'assetId'|'label'|'site'>;
export const bequestKey=(a:{assetKind?:BequestKind;assetId?:string})=>a.assetKind+'/'+a.assetId;
export const listedBequest=(c:LastWish,a:LastWishAction)=>c.bequests?.find(line=>bequestKey(line)===bequestKey(a));
/** Only assets on the author's own title, and portable tools actually held, can be described. */
export function ownWishAssets(w:World,r:Resident):Asset[]{
 const rows:Asset[]=[];
 for(const tool of w.industry?.tools??[])if(tool.ownerId===r.id&&!tool.location)rows.push({assetKind:'tool',assetId:tool.id,label:itemLabels[toolKits[tool.kind]]+' '+tool.id,site:{...r.at}});
 for(const b of w.buildings)if(b.ownerId===r.id&&b.kind==='home'&&r.knownBuildings.includes(b.id))rows.push({assetKind:'home',assetId:b.id,label:b.name,site:{...b.at,width:b.width,height:b.height}});
 for(const p of w.plots)if(p.ownerId===r.id&&!leasedField(w,p.id))rows.push({assetKind:'plot',assetId:p.id,label:'农田 '+p.id,site:{...p.at}});
 for(const p of productionParcels(w))if(p.ownerId===r.id)rows.push({assetKind:'parcel',assetId:String(p.parcelIndex),label:'登记地块 '+(p.parcelIndex+1),site:{x:p.x,y:p.y,width:p.width,height:p.height}});
 return rows;
}
export function sameWishTitle(w:World,r:Resident,line:Asset){
 const current=ownWishAssets(w,r).find(a=>bequestKey(a)===bequestKey(line));
 return !!current&&(line.assetKind==='tool'||same(line.site,current.site)&&line.site.width===current.site.width&&line.site.height===current.site.height);
}
export function bequestConflict(w:World,c:LastWish,line:LastWishBequest):string|null{
 const id=line.assetId,owner=c.personId;
 if(line.assetKind==='tool'){
  const tool=w.industry?.tools.find(t=>t.id===id);
  return tool?.ownerId===owner&&tool.location?null:'原编号工具不在逝者名下的封存位置';
 }
 if(line.assetKind==='parcel'){
  const index=Number(id),p=productionParcels(w).find(p=>p.parcelIndex===index);
  if(!w.production||String(index)!==id||!p||!same(line.site,p)||p.width!==line.site.width||p.height!==line.site.height||p.ownerId!==owner)return '原登记地块的范围或权利人已经改变';
  if(w.landRights?.transfers?.sales.some(s=>s.parcelIndex===index&&s.status==='offered'&&s.expiresAt>w.minute))return '地块已有尚待结清的原报价';
  return privateParcelError(w,index,p);
 }
 const mandates=w.production?.protectedCustody?.mandates??[];
 if(line.assetKind==='plot'){
  if(leasedField(w,id))return '此格属于限期租田，不能用文书处分他人土地';
  const p=w.plots.find(p=>p.id===id);
  if(!p||p.ownerId!==owner||!same(p.at,line.site))return '原农田地点或耕作权已经改变';
  if(p.crop||mandates.some(m=>m.scope.plots.includes(id)&&['offered','active'].includes(m.status)))return '原田仍有在地作物或未结束的受保护代管安排';
  if(w.residents.some(r=>[...(r.plan?.actions??[]),...(r.activity?[r.activity.action]:[])].some(a=>'plotId'in a&&a.plotId===id)))return '原田仍有当事人已开始或已承诺的农活';
  return null;
 }
 const b=w.buildings.find(b=>b.id===id);
 if(!b||b.kind!=='home'||b.ownerId!==owner||!same(b.at,line.site)||b.width!==line.site.width||b.height!==line.site.height)return '原住宅的权属、位置或范围已经变化';
 if(b.residents.length||w.residents.some(r=>r.homeId===id&&r.status==='alive'&&r.residency!=='outside'))return '原住宅仍有登记住户，遗赠不得迁走孩子或其他住户';
 if(mandates.some(m=>m.scope.buildings.includes(id)&&['active','offered'].includes(m.status))||w.familyRelocation?.agreements.some(m=>m.buildingId===id&&['proposed','accepted','travelling','paused','arrived'].includes(m.status)&&m.expiresAt>w.minute))return '原宅仍有受保护代管人或家人迁居安排';
 if(w.economy?.leases?.some(l=>l.buildingId===id&&['offered','active'].includes(l.status))||w.construction?.projects.some(p=>p.base?.id===id&&!['completed','removed','abandoned','cancelled'].includes(p.status))||w.buildingMigrations?.some(m=>m.buildingId===id&&['offered','accepted'].includes(m.status)))return '原宅仍有租住、施工或改版承诺';
 return conversionUseError(w,id);
}
/** After all approvals. Only legal title changes; occupants, crops, assets, and custody stay in place. */
export function registerBequest(w:World,r:Resident,line:LastWishBequest){
 const id=line.assetId;
 switch(line.assetKind){
  case 'tool':w.industry!.tools.find(t=>t.id===id)!.ownerId=r.id;break;
  case 'parcel':w.production!.parcelOwners[Number(id)]=r.id;break;
  case 'plot':w.plots.find(p=>p.id===id)!.ownerId=r.id;break;
  case 'home':w.buildings.find(b=>b.id===id)!.ownerId=r.id;if(!r.knownBuildings.includes(id))r.knownBuildings.push(id);break;
 }
 line.status='registered';line.settledAt=w.minute;line.reason='受赠人已到原登记处，完成此项权属登记';
}
