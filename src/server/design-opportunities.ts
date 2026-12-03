import {designLessonConflict,knownDesignLessons} from '../world/education.js';
import {itemKeys,itemLabels} from '../shared/items.js';
import {storable,storedCount} from '../shared/storage-prototype.js';
import {prototypeFish} from '../shared/prototypes.js';
import {buildablePrototype,designedToolNames,parseDrawing} from '../shared/designs.js';
import type {DesignAction} from '../shared/designs.js';
import type {Building,FormalOpportunity,Resident,World} from '../shared/types.js';
import {designStockLabel,designTarget,gardenRoofRequired,knownDesignWorkspaces,knowsDesign,mayDesign,mayDraw} from '../world/resident-designs.js';
import {guideWaterChoices} from '../world/irrigation-prototype.js';
import {distance} from '../world/navigation.js';

const toolFields='name、purpose、tool（rod钓竿/axe斧/pick镐/spear猎矛）、frame（wood原木/plank木板）、fitting（钓竿用fiber纤维/cloth布；其余用stone石料/bar铁锭）、reinforcement（0–3）';
const buildingFields=(roof:string)=>`name、purpose、template（home住宅/lodge旅舍/workshop工坊/clinic诊所/school校舍/barn畜舍/greenhouse温室/store商铺）、width（4–10）、height（4–8）、roof（${roof}）、structure（timber木构/masonry石构/mixed混合）`;
export function designOpportunities(w:World,r:Resident):FormalOpportunity[]{
 if(!mayDesign(w,r))return [];
 const list:FormalOpportunity[]=guideWaterChoices(w,r);
 const lessons=knownDesignLessons(w,r);
 const desks=knownDesignWorkspaces(w,r);
 const local=(b:Building)=>distance(r.at,b.door)<=18;
 const blocked=(b:Building,minutes:number)=>{
  const start=w.minute+distance(r.at,b.door);
  return designLessonConflict(w,lessons,start,start+minutes,b.id);
 };
 // Keep the usual local entry point. A known alternative becomes relevant when the local desk is booked.
 const chooseDesk=(minutes:number,sites=desks)=>sites.some(local)?sites.find(b=>!blocked(b,minutes)):undefined;
 const add=(id:string,label:string,action:DesignAction)=>{
  const target=designTarget(w,r,action);if(target.error)return;
  const site='buildingId' in action?desks.find(b=>b.id===action.buildingId):undefined;
  const family='designId' in action?w.designs?.records.find(d=>d.id===action.designId)?.spec.kind:undefined;
  const variant=family==='irrigation'?'irrigation.':family==='storage'?'storage.':'';
  if(!site||!blocked(site,target.duration))list.push({id:'design.'+variant+id,label,action});
 };
 const workspace=desks.find(local);
 if(workspace&&mayDraw(w,r)){
  const tool=chooseDesk(35),building=chooseDesk(55);
  if(tool)list.push({id:'design.draw.tool',label:`去${tool.name}画一件自己设想的可用工具（35分钟）。填写 drawing 对象，含${toolFields}。材料与工时取决于设计，画图后须自行备料制作。`,action:{type:'design',operation:'draw',buildingId:tool.id,kind:'tool'}});
  if(building&&r.skills.building>=1)list.push({id:'design.draw.prototype',label:`去${building.name}画自己组合的便携晾鱼原型（55分钟）。填写 drawing：name、purpose、frame（wood/plank）、mesh（fiber/cloth）、cover（none/cloth）、processes（无遮盖为["hang","airDry"]，有遮盖为["hang","shelter","airDry"]）、batchSize（2–6份鲜鱼）、trialMinutes（60–360）。实物承重、天气、白昼与食品期限决定实际结果，名称不能创造效果。`,action:{type:'design',operation:'draw',buildingId:building.id,kind:'prototype'}});
  if(building&&r.skills.building>=1)list.push({id:'design.draw.storage',label:`去${building.name}画原桌台的储物箱（55分钟）。填写 drawing：name、purpose、frame（wood原木/plank木板）、joint（fiber纤维/bar铁锭）、dividers（0–2）、processes（["support","store"]）。材料、分格和实际完工决定容量，食品沿用原批次期限。`,action:{type:'design',operation:'draw',buildingId:building.id,kind:'storage'}});
  if(building){
   const roofs=gardenRoofRequired(w)?'blue青瓦/slate黛瓦':'wood/clay/blue/thatch/green/slate';
   list.push({id:'design.draw.building',label:`去${building.name}画一处自己设想的场所（55分钟）。填写 drawing 对象，含${buildingFields(roofs)}。画成后可按新图纸提议真实选址、备料和分阶段施工。`,action:{type:'design',operation:'draw',buildingId:building.id,kind:'building'}});
  }
  if(building&&r.skills.building>=1&&w.frontierSeasons?.worldId===w.id)list.push({id:'design.irrigation.draw',label:`去${building.name}画支架与相邻田格的便携引水器（55分钟）。填写 drawing：name、purpose、frame（wood/plank）、channel（plank）、binding（fiber/cloth）、processes（["support","guideWater"]）。把本人原桶的一份清水引入眼前有权使用的田。`,action:{type:'design',operation:'draw',buildingId:building.id,kind:'irrigation'}});
 }
 const halls=desks.filter(b=>b.kind==='lodge'&&b.ownerId==='commons'),hall=chooseDesk(12,halls);
 const records=w.designs?.records??[];
 if(workspace)for(const d of records.filter(d=>knowsDesign(r,d)&&d.spec.kind==='tool').slice(-5).reverse()){
  if(d.spec.kind!=='tool')continue;
  const workspace=chooseDesk(d.spec.minutes);if(!workspace)continue;
  add('fabricate.'+d.id,`在${workspace.name}按已知图纸制作并优先使用「${d.name}」${designedToolNames[d.spec.tool]}，实际用${designStockLabel(d.spec.materials)}和${d.spec.minutes}分钟，${d.spec.durability}耐用、${d.spec.level}级`,{type:'design',operation:'fabricate',buildingId:workspace.id,designId:d.id});
 }
 const rotate=<T>(rows:T[],limit:number,period=30)=>{const offset=Math.floor(w.minute/period)%Math.max(1,rows.length);return Array.from({length:Math.min(rows.length,limit)},(_,i)=>rows[(offset+i)%rows.length]);};
 const prototypeRecords=records.filter(d=>knowsDesign(r,d)&&buildablePrototype(d.spec));
 const unfinished=w.designs?.prototypes?.find(p=>p.ownerId===r.id&&p.status==='assembling');
 const unfinishedDesign=prototypeRecords.find(d=>d.id===unfinished?.designId);
 const selectedPrototypes=[...(unfinishedDesign?[unfinishedDesign]:[]),...rotate(prototypeRecords.filter(d=>d.id!==unfinishedDesign?.id),unfinishedDesign?3:4)];
 if(workspace)for(const d of selectedPrototypes){
  if(!buildablePrototype(d.spec))continue;
  const spec=d.spec;
  const revisionDesk=chooseDesk(55);
  if(revisionDesk&&d.publication&&d.spec.kind==='prototype'&&!d.spec.mounting)add('reviseRack.'+d.id,`按本人已学的「${d.name}」另绘外墙双层挂网改良图；需重做实测并单独公开。`,{type:'design',operation:'reviseRack',buildingId:revisionDesk.id,designId:d.id});
  const own=w.designs?.prototypes?.filter(p=>(p.ownerId===r.id||p.rackProjectId)&&p.designId===d.id)??[];
  const pending=own.find(p=>p.status==='assembling');
  const site=pending?w.buildings.find(b=>b.id===pending.buildingId):chooseDesk(spec.minutes);
  if(site)add((spec.kind==='storage'?'storage.':'')+'assemble.'+d.id,`${pending?'续做':'备料试作'}「${d.name}」：${designStockLabel(d.spec.materials)}，${d.spec.minutes}分钟；已做${pending?.worked??0}分钟。只用本人实际材料，制作不等于有效`,{type:'design',operation:'assemble',designId:d.id,buildingId:site.id,...(pending?{prototypeId:pending.id}:{})});
  const shownAssets=[...(pending?[pending]:[]),...rotate(own.filter(p=>p.status!=='discarded'&&p.id!==pending?.id),pending?2:3,30*Math.max(1,prototypeRecords.length))];
  for(const p of shownAssets){
   if(spec.kind==='irrigation'){
    const desk=chooseDesk(5);
    if(desk)add('abandon.'+p.id,`到${desk.name}决定停止使用「${d.name}」，记录保留原材料及工时`,{type:'design',operation:'abandonPrototype',buildingId:desk.id,designId:d.id,prototypeId:p.id});
    continue;
   }
   if(spec.kind==='storage'){
    const site=w.buildings.find(b=>b.id===p.buildingId);
    if(site&&p.storage&&p.status==='ready'){
     const items=itemKeys.filter(storable),count=storedCount(p.storage.inventory);
     for(const operation of ['putStock','takeStock'] as const){
      const put=operation==='putStock',stock=put?r.inventory:p.storage.inventory;
      if(put&&count>=spec.capacity)continue;
      for(const item of rotate(items.filter(i=>(stock[i]??0)>=1),4,15))
       add('storage.'+operation+'.'+p.id+'.'+item,`到${site.name}原桌台${put?'存入':'取出'}「${d.name}」中的1份${itemLabels[item]}（箱中实有${count}/${spec.capacity}份，原食品期限照旧）`,
        {type:'design',operation,buildingId:site.id,designId:d.id,prototypeId:p.id,item});
     }
    }
    const desk=chooseDesk(5);if(desk)add('storage.abandon.'+p.id,`到${desk.name}决定不再继续这个没有存物的「${d.name}」，原箱部件和工时照原账`,
     {type:'design',operation:'abandonPrototype',buildingId:desk.id,designId:d.id,prototypeId:p.id});
    continue;
   }
   const t=w.designs?.trials?.find(t=>t.prototypeId===p.id&&t.status==='working');
   const place=t||p.rackProjectId?w.buildings.find(b=>b.id===(t?.buildingId??p.buildingId)):chooseDesk(spec.trialMinutes);
   // Missing legacy sites prevent resumed physical use, not the owner's decision at a different authorized desk.
   if(p.status==='ready'&&place){
    const inputs=t?Object.keys(t.input) as typeof prototypeFish[number][]:prototypeFish.filter(i=>(r.inventory[i]??0)>=spec.batchSize);
    for(const input of inputs)add('trial.'+p.id+'.'+input,`在${place.name}门外${t?'续做已投入鲜鱼的':'实际试用'}「${d.name}」：${spec.batchSize}份${itemLabels[input]}，照看${spec.trialMinutes}分钟（已做${t?.worked??0}）；承重${spec.capacity}份，耐用${p.durability}。只累计晴天白昼干燥，失败消耗已投鱼和耐用`,{type:'design',operation:'trial',buildingId:place.id,designId:d.id,prototypeId:p.id,input,...(t?{trialId:t.id}:{})});
   }
   const discardAt=p.rackProjectId?p.buildingId:chooseDesk(5)?.id;if(!discardAt)continue;
   add('abandon.'+p.id,p.rackProjectId?'放弃本人留在双层架上的在制品；原料已消耗，安装设备保留':`到${workspace.name}桌台决定不再继续「${d.name}」原型，原址部件与试用记录仍保留，不清理、不返还物资`,{type:'design',operation:'abandonPrototype',buildingId:discardAt,designId:d.id,prototypeId:p.id});
  }
 }
 for(const c of w.designs?.rackProjects??[])if(c.ownerId===r.id&&['approved','working','installed'].includes(c.status)){
  const d=records.find(d=>d.id===c.designId),b=w.buildings.find(b=>b.id===c.buildingId);if(!d||!b)continue;
  for(const [op,label] of [['mountRack','实际安装双层挂网'],['stopRack','终止安装，收回尚未交付的部件'],['dismantleRack','拆回原架和仍可用的1木板、1纤维']] as const){
   add(op+'.'+c.id,`去${b.name}${label}「${d.name}」，安装已做${c.worked}/45分钟。`,{type:'design',operation:op,buildingId:b.id,designId:d.id,projectId:c.id});
  }
 }
 if(hall){
  for(const d of rotate(records.filter(d=>d.authorId===r.id&&!d.publication&&!designTarget(w,r,{type:'design',operation:'publish',buildingId:hall.id,designId:d.id}).error),3))
   add((d.spec.kind==='storage'?'storage.':'')+'publish.'+d.id,`到${hall.name}留存自己「${d.name}」图纸。别人须自行去桌台学习，图纸公开不代表出钱、制作或施工`,{type:'design',operation:'publish',buildingId:hall.id,designId:d.id});
 }
 for(const hall of halls.filter(local)){
  for(const d of rotate(records.filter(d=>d.publication?.buildingId===hall.id&&!knowsDesign(r,d)),4)){
   const author=w.residents.find(p=>p.id===d.authorId)?.name??'原作者';
   add((d.spec.kind==='storage'?'storage.':'')+'study.'+d.id,`到${hall.name}阅读${author}公开的「${d.name}」图纸（25分钟），读完才获得实际做法`,{type:'design',operation:'study',buildingId:hall.id,designId:d.id});
  }
 }
 const usable=w.industry?.tools.filter(t=>t.ownerId===r.id&&!t.location&&t.durability>0)??[];
 for(const t of usable.filter((t,index)=>usable.findIndex(other=>other.kind===t.kind)<index).slice(-3)){
  const title=records.find(d=>d.id===t.designId)?.name??designedToolNames[t.kind];
  add('equip.'+t.id,`换用随身的「${title}」（${t.level}级、剩余耐用${t.durability}）`,{type:'design',operation:'equip',toolId:t.id});
 }
 return list;
}
export function parseDesignChoice(action:DesignAction,data:Record<string,unknown>):DesignAction{
 if(action.operation!=='draw')return structuredClone(action);
 const drawing=parseDrawing(action.kind,data.drawing);
 if(!drawing)throw new Error('invalid_resident_drawing');
 return {...action,drawing};
}
