import type {Inventory,Resident,World} from '../shared/types.js';
import type {ResidentDesign} from '../shared/designs.js';
import type {RackAction,RackMeasure} from '../shared/rack-installation.js';
import {rackParts,rackWorkMinutes} from '../shared/rack-installation.js';
import {prototypeValidated} from './prototypes.js';
import {knownAgeYears,DAY} from './time.js';
import {same} from './navigation.js';
import {emitEvent} from './events.js';

const knows=(r:Resident,d:ResidentDesign)=>d.authorId===r.id||d.learnedBy.includes(r.id);
const hasParts=(bag:Inventory)=>Object.entries(rackParts).every(([item,n])=>(bag[item as keyof Inventory]??0)>=n);
const projects=(w:World)=>w.designs?.rackProjects??[];
const activeTrial=(w:World,id:string)=>w.designs?.trials?.find(t=>t.prototypeId===id&&t.status==='working');
export function rackSiteInUse(w:World,id:string){return projects(w).some(p=>p.buildingId===id&&['approved','working','installed'].includes(p.status));}
export function rackMeasureError(w:World,m:RackMeasure):string|null {
 const r=w.residents.find(p=>p.id===m.ownerId),d=w.designs?.records.find(d=>d.id===m.designId),p=w.designs?.prototypes?.find(p=>p.id===m.prototypeId);
 if(!r||r.status!=='alive'||r.residency==='outside'||!r.canDecide||!r.canExpress||(knownAgeYears(r.bornAt,w.minute)??0)<18||r.skills.building<1||
   !d||d.spec.kind!=='prototype'||!d.previousDesignId||!knows(r,d)||!p||p.ownerId!==r.id||p.designId!==d.previousDesignId||p.status!=='ready'||p.durability<=0||p.rackProjectId)return '须有本人已掌握的双层改良图和归本人所有、可用的原版实物';
 const site=w.buildings.find(b=>b.id===m.buildingId);
 if(!site||site.kind!=='lodge'||site.ownerId!=='commons'||site.condition<=0||!r.knownBuildings.includes(site.id))return '须由实际共屋准许使用外墙工作位置';
 if(rackSiteInUse(w,site.id)||projects(w).some(c=>c.prototypeId===p.id&&['approved','working','installed'].includes(c.status)))return '本处外墙或这件原架已有安装约定';
 if(w.construction?.projects.some(c=>c.base?.id===site.id&&!['completed','cancelled','abandoned','removed'].includes(c.status))||w.buildingMigrations?.some(c=>c.buildingId===site.id&&['offered','accepted'].includes(c.status)))return '该共屋已有未完改建';
 return null;
}
export function authorizeRack(w:World,m:RackMeasure,proposalId:string){
 const error=rackMeasureError(w,m);if(error)return error;
 const state=w.designs!;
 (state.rackProjects??=[]).push({id:'rack-install:'+state.nextSerial++,buildingId:m.buildingId,ownerId:m.ownerId,designId:m.designId,prototypeId:m.prototypeId,
  proposalId,status:'approved',approvedAt:w.minute,endedAt:null,worked:0,lastAt:w.minute,held:{},returned:{},installedAt:null});
 return null;
}
export function rackTarget(w:World,r:Resident,a:RackAction,d:ResidentDesign){
 if(d.spec.kind!=='prototype'||!knows(r,d)||r.skills.building<1)return {error:'本人没有掌握原型工艺或一级建造技能',minutes:0};
 if(a.operation==='reviseRack'){
  const unavailable=d.spec.mounting||!d.publication||!prototypeValidated(w,d)||w.designs?.records.some(v=>v.authorId===r.id&&(v.previousDesignId===d.id||w.minute-v.createdAt<DAY));
  return {error:unavailable?'须从本人掌握、已实测发表的原版晾架派生，且今天尚未绘图、本人未为此原版画过双层图':null,minutes:55};
 }
 const c=projects(w).find(p=>p.id===a.projectId),p=w.designs?.prototypes?.find(p=>p.id===c?.prototypeId);
 if(!c||c.ownerId!==r.id||c.buildingId!==a.buildingId||c.designId!==d.id||!p||p.ownerId!==r.id)return {error:'没有本人在原址的安装授权与实物',minutes:0};
 if(a.operation==='stopRack')return {error:['approved','working'].includes(c.status)?null:'只有在动工前或尚未交付时可以终止安装',minutes:5};
 const hall=w.buildings.find(b=>b.id===c.buildingId);
 if(hall?.kind!=='lodge'||hall.ownerId!=='commons'||hall.condition<=0)return {error:'原授权场所现已不可用',minutes:0};
 if(activeTrial(w,p.id))return {error:'原架还有实际试用批次，须由当事人完成或放弃',minutes:0};
 if(a.operation==='dismantleRack')return {error:c.status==='installed'&&p.rackProjectId===c.id?null:'该处没有本人依授权安装的双层架',minutes:30};
 return {error:['approved','working'].includes(c.status)&&p.designId===d.previousDesignId&&p.status==='ready'&&p.durability>0&&(c.status==='working'||hasParts(r.inventory))?null:'须有原架与本人实际持有的两块木板、两束纤维',minutes:Math.max(1,rackWorkMinutes-c.worked)};
}
export function workRack(w:World,r:Resident,a:RackAction,d:ResidentDesign,dt:number):string|null {
 const target=rackTarget(w,r,a,d);if(target.error)return target.error;
 if(a.operation!=='reviseRack'&&(r.inside!==null||!same(r.at,w.buildings.find(b=>b.id===a.buildingId)!.door)))return '须亲自到原共屋外墙的工作位置';
 if(a.operation!=='mountRack')return null;
 const c=projects(w).find(p=>p.id===a.projectId)!;
 if(c.status==='approved'){
  r.inventory.plank!-=rackParts.plank;r.inventory.fiber!-=rackParts.fiber;c.held={...rackParts};c.status='working';c.lastAt=w.minute-dt;
  emitEvent(w,{kind:'construction',actors:[r.id],place:{...r.at},designId:d.id,text:`${r.name}把2块木板、2束纤维投入共屋外墙的双层挂网安装。`});
 }
 c.worked+=Math.max(0,Math.min(dt,w.minute-c.lastAt,rackWorkMinutes-c.worked));c.lastAt=w.minute;return null;
}
export function completeRack(w:World,r:Resident,a:RackAction,d:ResidentDesign):string|null {
 const check=rackTarget(w,r,a,d);if(check.error)return check.error;
 if(d.spec.kind!=='prototype')return '原型图纸不可用';
 let text:string,designId=d.id;
 if(a.operation==='reviseRack'){
  const state=w.designs!,id='design:'+w.id+':'+state.nextSerial++,batch=Math.min(6,d.spec.batchSize+2);
  const spec={...structuredClone(d.spec),mounting:'doubleRack' as const,batchSize:batch,capacity:d.spec.capacity+2,trialMinutes:Math.max(d.spec.trialMinutes,120+(batch-2)*20)};
  state.records.push({id,previousDesignId:d.id,revisionNumber:2,authorId:r.id,name:d.name.slice(0,19)+'·双层挂网',purpose:'用固定木撑分两层挂鱼，增加承重与单批实物容量',createdAt:w.minute,createdIn:a.buildingId,publication:null,learnedBy:[],spec});
  designId=id;text=`${r.name}根据「${d.name}」另绘双层挂网图，原图作者、已学过原图的人及在制品沿用各自记录。`;
 }else{
  const c=projects(w).find(p=>p.id===a.projectId)!,p=w.designs!.prototypes!.find(p=>p.id===c.prototypeId)!;
  if(a.operation==='mountRack'){
   if(c.worked<rackWorkMinutes)return '双层挂网安装工时尚不足';
   c.status='installed';c.installedAt=w.minute;p.rackProjectId=c.id;p.designId=d.id;p.buildingId=c.buildingId;
   text=`${r.name}用2块木板、2束纤维和45分钟劳动，把原架装到共屋外墙成为双层挂网；已学本版的居民可带自有鲜鱼使用。`;
  }else{
   const mounted=c.status==='installed';c.returned=mounted?{plank:1,fiber:1}:{...c.held};
   for(const [item,n] of Object.entries(c.returned))r.inventory[item as keyof Inventory]=(r.inventory[item as keyof Inventory]??0)+n!;
   c.held={};c.endedAt=w.minute;c.status=mounted?'dismantled':'cancelled';
   if(mounted){delete p.rackProjectId;p.designId=d.previousDesignId!;}
   text=mounted?`${r.name}耗时30分钟拆下双层挂网，取回原架和1块木板、1束纤维；原架保留剩余耐用。`:`${r.name}终止安装，取回现场暂存的${c.returned.plank??0}块木板及${c.returned.fiber??0}束纤维，已做${c.worked}分钟另记。`;
  }
 }
 emitEvent(w,{kind:'construction',actors:[r.id],place:{...r.at},designId,text});return null;
}
