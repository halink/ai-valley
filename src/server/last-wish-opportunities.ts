import {treeWishText} from '../world/tree-burial.js';
import type {FormalOpportunity,Resident,World} from '../shared/types.js';
import type {LastWishAction} from '../shared/last-wishes.js';
import {lastWishReason,knownLastWish,wishToolLabel} from '../world/last-wishes.js';
import {bequestKey,ownWishAssets} from '../world/last-wish-property.js';
import {deathProof} from '../world/knowledge.js';
import {coLocated} from '../world/proximity.js';
import {distance} from '../world/navigation.js';
export function lastWishOpportunities(w:World,r:Resident):FormalOpportunity[]{
 const out:FormalOpportunity[]=[];
 const add=(id:string,label:string,action:LastWishAction)=>{if(!lastWishReason(w,r,action))out.push({id:'lastWish.'+id,label,action});};
 // Drafts disclose only personally known beneficiaries, not their distant live status or wealth.
 const rotate=<T>(rows:T[],limit:number)=>{const offset=Math.floor(w.minute/30)%Math.max(1,rows.length);return Array.from({length:Math.min(rows.length,limit)},(_,i)=>rows[(offset+i)%rows.length]);};
 const nearby=w.residents.filter(p=>p.id!==r.id&&coLocated(w,r,p,2));
 for(const b of w.buildings.filter(b=>b.kind==='lodge'&&b.ownerId==='commons'&&r.knownBuildings.includes(b.id)&&!r.inside&&distance(r.at,b.door)<=8).slice(0,1)){
  const witness=rotate(nearby,nearby.length).find(p=>!lastWishReason(w,r,{type:'lastWish',operation:'declare',buildingId:b.id,witnessId:p.id,amount:0,text:'记得共同生活的日子'}));
  if(witness){
   add('declare.burial.'+b.id,`亲自去${b.name}写下安葬意愿，请${witness.name}独立见证；填写text墓志1–80字，不指定执行人、不预占空墓位`,{type:'lastWish',operation:'declare',buildingId:b.id,witnessId:witness.id,amount:0,text:'记得共同生活的日子'});
   add('declare.tree.'+b.id,'本人写下林缘系带安葬意愿：由读过文书的人自己决定，带布到活树旁劳动，再另行搬运到附近空墓。由'+witness.name+'独立见证，可填text墓志。',{type:'lastWish',operation:'declare',buildingId:b.id,witnessId:witness.id,amount:0,burialForm:'treeBand',text:'愿留一带在林边'});
   for(const id of rotate(r.knownPeople.filter(id=>id!==r.id&&id!==witness.id),4)){
    const name=w.residents.find(p=>p.id===id)?.name??'已认识的居民';
    const owned=rotate(w.industry?.tools.filter(t=>t.ownerId===r.id&&!t.location)??[],4);
    const bundles=[...owned.map(t=>[t]),...(owned.length>1?[owned]:[])];
    for(const tools of bundles){
     const ids=tools.map(t=>t.id),labels=tools.map(t=>wishToolLabel({toolId:t.id,kind:t.kind}));
     add('declare.tools.'+b.id+'.'+id+'.'+ids.join('.'),`实名列给${name}的工具：${labels.join('、')}。现金上限amount可填0–200，text填1–80字墓志。由${witness.name}另行见证。每件单独接受，登记后实物在原址。`,{type:'lastWish',operation:'declare',buildingId:b.id,witnessId:witness.id,beneficiaryId:id,amount:0,toolIds:ids,text:'记得共同生活的日子'});
    }
    add('declare.gift.'+b.id+'.'+id,`亲自写给${name}的有限现金遗赠与安葬意愿，请${witness.name}另行见证。填写amount（1–200钱上限）及text（1–80字墓志）；只从清算现金至多四分之一交付，所有成年继承人另行同意，受保护未成年份额优先`,{type:'lastWish',operation:'declare',buildingId:b.id,witnessId:witness.id,beneficiaryId:id,amount:1,text:'记得共同生活的日子'});
   }
   for(const g of rotate(w.graves.filter(g=>distance(r.at,g.at)<=12),2))add('declare.grave.'+g.id,`在${b.name}写下本人见到的墓位（${g.at.x},${g.at.y}）偏好，请${witness.name}独立见证；填写text墓志，不预留、不保证今后仍空闲`,{type:'lastWish',operation:'declare',buildingId:b.id,witnessId:witness.id,amount:0,graveId:g.id,text:'记得共同生活的日子'});
  }
 }
 for(const c of w.lastWishes?.records??[]){
  if(c.personId===r.id&&c.status==='draft'&&c.expiresAt>w.minute){
   const assets=ownWishAssets(w,r);
   for(const id of r.knownPeople.filter(id=>id!==r.id&&id!==c.witnessId))for(const spec of assets){
    add('append.'+c.id+'.'+bequestKey(spec)+'.'+id,`在本人原草案中单独写明${spec.label}（${spec.site.x},${spec.site.y}）给${w.residents.find(p=>p.id===id)?.name??id}，需见证人重读新版并独立签署。只登记意愿。`,{type:'lastWish',operation:'appendBequest',wishId:c.id,assetKind:spec.assetKind,assetId:spec.assetId,beneficiaryId:id,termsRevision:c.termsRevision??0});
   }
  }
  if(c.personId===r.id)add('revoke.'+c.id,'撤回本人的这份身后意愿，保留原记录，不转移任何财产',{type:'lastWish',operation:'revoke',wishId:c.id});
  if(c.witnessId===r.id){
   add('witness.'+c.id,`亲自在立愿人仍有能力并在场时见证原文书：最多${c.amount}钱${c.beneficiaryId?'给'+(w.residents.find(p=>p.id===c.beneficiaryId)?.name??'指定居民'):''}；列名工具${c.toolGifts?.map(wishToolLabel).join('、')||'无'}；追加条目${c.bequests?.map(t=>t.label+'给'+(w.residents.find(p=>p.id===t.beneficiaryId)?.name??t.beneficiaryId)).join('、')||'无'}；${c.graveId?'希望使用墓位'+c.graveId:'希望使用真实空墓位'}${treeWishText(c)}，墓志“${c.epitaph}”。不接受执行义务`,{type:'lastWish',operation:'witness',wishId:c.id,...(c.termsRevision?{termsRevision:c.termsRevision}:{})});
   add('declineWitness.'+c.id,'拒绝本次见证邀请，不影响本人的其他承诺',{type:'lastWish',operation:'declineWitness',wishId:c.id});
  }
  const b=w.buildings.find(b=>b.id===c.buildingId);
  // No remote catalog of private wills, deaths, money or consent state.
  if(!deathProof(w,r,c.personId))continue;
  const near=!!b&&!r.inside&&distance(r.at,b.door)<=8;
  if(near)add('read.'+c.id,'亲自查阅本处已获知死亡者生前签署的身后意愿；不等于接受遗赠或承担安葬义务',{type:'lastWish',operation:'read',wishId:c.id});
  if(!Object.hasOwn(c.readers,r.id))continue;
  // Choices use the last personally read snapshot, not live distant heirs or balances.
  // An attempt may fail at the registry; rereading is the explicit way to learn a changed outcome.
  const cashPending=c.amount>0&&(c.knownGiftStatus?.[r.id]??'pending')==='pending';
  const tools=(c.toolGifts??[]).filter(t=>c.knownToolStatus?.[r.id]?.[t.toolId]==='pending'&&t.stops?.[r.id]===undefined);
  const assigned=(c.bequests??[]).filter(t=>c.knownBequests?.[r.id]?.[bequestKey(t)]==='pending'&&t.stops?.[r.id]===undefined);
  for(const t of assigned){
   const grant=(op:LastWishAction['operation'],label:string)=>out.push({id:'lastWish.'+op+'.'+c.id+'.'+bequestKey(t),label,action:{type:'lastWish',operation:op,wishId:c.id,assetId:t.assetId,assetKind:t.assetKind}});
   if(c.readHeirs?.[r.id]?.includes(r.id))grant('opposeBequest','我单独反对将'+t.label+'转给该条指定受赠人，保留本人原份额。');
   if(t.beneficiaryId===r.id){
    grant('declineBequest','我单独拒绝接受'+t.label+'，其他人的条目各自处理。');
    if(near)grant('registerBequest','我到原登记处尝试办理'+t.label+'的权属，须核验住户、原约、未成年份额及债务，不凭文书占用。');
   }
  }
  if((!cashPending&&!tools.length&&!assigned.length)||c.stops?.[r.id]!==undefined)continue;
  const offer=(op:LastWishAction['operation'],label:string)=>out.push({id:'lastWish.'+op+'.'+c.id,label,action:{type:'lastWish',operation:op,wishId:c.id}});
  const terms=`给${w.residents.find(p=>p.id===c.beneficiaryId)?.name??'原指定居民'}最多${c.amount}钱、且不超过清算净现金四分之一${c.toolGifts?.length?'，另列实名工具'+c.toolGifts.map(wishToolLabel).join('、'):''}${c.bequests?.length?'；另列'+c.bequests.map(t=>t.label+'给'+(w.residents.find(p=>p.id===t.beneficiaryId)?.name??t.beneficiaryId)).join('、'):''}`;
  if(c.readHeirs?.[r.id]?.includes(r.id)){
   for(const t of tools)out.push({id:'lastWish.refuseTool.'+c.id+'.'+t.toolId,label:`我单独反对${wishToolLabel(t)}的遗赠，其他条目保留。`,action:{type:'lastWish',operation:'refuseTool',wishId:c.id,toolId:t.toolId}});
   if(near&&!Object.hasOwn(c.approvals,r.id))offer('approveGift',`按本人上次查阅的身份，尝试独立同意${terms}；须到场核验当前继承权，交付前可反对`);
   offer('refuseGift',`作为本人上次查阅的继承人，立即反对${terms}的遗赠，保留原权益；安葬意愿独立保留`);
  }
  if(c.beneficiaryId===r.id){
   for(const t of tools)out.push({id:'lastWish.declineTool.'+c.id+'.'+t.toolId,label:`我单独拒绝${wishToolLabel(t)}的遗赠，其他条目保留。`,action:{type:'lastWish',operation:'declineTool',wishId:c.id,toolId:t.toolId}});
   if(near)for(const t of tools)out.push({id:'lastWish.acceptTool.'+c.id+'.'+t.toolId,label:`亲自到原登记处接受${wishToolLabel(t)}的权属，核对债务与家属同意；工具留在原址，须另行到场领取。`,action:{type:'lastWish',operation:'acceptTool',wishId:c.id,toolId:t.toolId}});
   if(near&&cashPending)offer('acceptGift',`自行到登记处尝试接受${terms}的遗赠；重查债务、待返还权益、保护份额及每位继承人同意，可能无法履行，不接受执行义务`);
   offer('declineGift','立即拒绝文书中尚未登记或交付的遗赠，不产生义务，不追溯已完成的交付');
  }
 }
 for(const p of w.residents){const c=knownLastWish(w,r,p.id);if(!c||!deathProof(w,r,p.id)||p.status!=='dead'||w.graves.some(g=>g.personId===p.id))continue;
  out.push({id:'lastWish.ordinaryBurial.'+c.id,label:`本人另行决定为${p.name}按普通流程搬运安葬，尝试寻找实际可达空墓位；不采用已读文书的指定墓位或墓志`,action:{type:'bury',targetId:p.id}});
  if(c.burialForm==='treeBand'){
   add('declineTree.'+c.id,'本人谢绝办理已读的林缘葬式；普通安葬仍可另选，他人仍可独立办理。',{type:'lastWish',operation:'declineTree',wishId:c.id});
   if(Object.hasOwn(c.treeRefusals??{},r.id))continue;
   const known=w.resources.filter(t=>t.kind==='tree'&&r.knownResources.includes(t.id)&&w.graves.some(g=>(!c.graveId||c.graveId===g.id)&&distance(t.at,g.at)<=6));
   for(const t of rotate(known,3))add('prepareTree.'+c.id+'.'+t.id,'去本人认识的树（'+t.at.x+','+t.at.y+'）旁为'+p.name+'系带，现场核树与墓位，花自己的1布与30分钟。',{type:'lastWish',operation:'prepareTree',wishId:c.id,treeId:t.id});
   if(!c.treeMarks?.some(m=>m.actorId===r.id))continue;
  }
  out.push({id:'lastWish.bury.'+c.id,label:`本人自愿尝试按${p.name}的原文书搬运安葬${c.burialForm==='treeBand'?'至本人系带原树附近空墓':''}${c.graveId?'至其指定实际墓位':''}并刻写墓志“${c.epitaph}”；无空位或断路则失败，不自动改选`,action:{type:'bury',targetId:p.id,wishId:c.id}});
 }
 return out;
}
