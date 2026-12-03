import type {LastWish,LastWishAction} from '../shared/last-wishes.js';
import type {Grave,Resident,World} from '../shared/types.js';
import {emitEvent} from './events.js';
import {deathProof} from './knowledge.js';
import {distance,findPath,same} from './navigation.js';

export const TREE_RITE_MINUTES=30;
export const treeWishWorld=(w:World)=>w.mode==='formal'&&w.scenario==='frontier'&&w.frontierSeasons?.worldId===w.id;
export const treeWishText=(wish:{burialForm?:'treeBand'})=>wish.burialForm==='treeBand'?'，希望办理林缘系带安葬':'';
const meetsWish=(wish:LastWish,g:Grave)=>!wish.graveId||wish.graveId===g.id;

export function treeMarksFor(w:World,r:Resident,c:LastWish){
 if(c.burialForm!=='treeBand'||Object.hasOwn(c.treeRefusals??{},r.id))return [];
 return (c.treeMarks??[]).filter(m=>m.actorId===r.id&&w.resources.some(t=>t.id===m.treeId&&t.kind==='tree'&&
  t.amount>0&&same(t.at,m.site)&&t.lastHarvest===m.lastHarvest));
}
export function graveTreeMark(w:World,r:Resident,wish:LastWish,g:Grave){
 return treeMarksFor(w,r,wish).find(m=>meetsWish(wish,g)&&distance(m.site,g.at)<=6);
}
export function treeRiteReason(w:World,r:Resident,c:LastWish,a:LastWishAction):string|null{
 if(!treeWishWorld(w)||c.status!=='active'||c.signedAt===null||c.burialForm!=='treeBand'||!Object.hasOwn(c.readers,r.id)||
    !deathProof(w,r,c.personId)||c.burial||w.graves.some(g=>g.personId===c.personId))return '须本人核实死亡并实际读过这份仍可办理的林缘安葬意愿';
 if(Object.hasOwn(c.treeRefusals??{},r.id))return '本人已经拒绝办理这份林缘葬式';
 if(a.operation==='declineTree')return null;
 const t=w.resources.find(t=>t.id===a.treeId&&t.kind==='tree');
 if(!t||!r.knownResources.includes(t.id))return '须选择本人认识、有实际位置的活树';
 if(!w.graves.some(g=>meetsWish(c,g)&&distance(g.at,t.at)<=6))return '这株树六格内没有符合文书的原墓位';
 const prior=c.treeMarks?.some(m=>m.actorId===r.id&&m.treeId===t.id);
 if(prior&&(distance(r.at,t.at)>6||r.inside||treeMarksFor(w,r,c).some(m=>m.treeId===t.id)))return '本人已在这株原树留下系带记录，需到现场才能重新核验';
 return (r.inventory.cloth??0)>=1?null:'林缘系带需本人持有一份布料';
}

export function treeRiteTarget(w:World,r:Resident,c:LastWish,a:LastWishAction){
 const error=treeRiteReason(w,r,c,a),tree=w.resources.find(t=>t.id===a.treeId);
 if(error||!tree)return {target:r.at,duration:0,error:error??'原树未找到'};
 const path=findPath(w,r.at,tree.at,true);
 return path?{target:{...(path.at(-1)??r.at)},duration:TREE_RITE_MINUTES}:{target:r.at,duration:0,error:'到原树边的路已阻断'};
}

export function workTreeRite(w:World,r:Resident,minutes:number):string|null{
 const act=r.activity;
 if(act?.action.type!=='lastWish'||act.action.operation!=='prepareTree')return '未在办理系带';
 const id=act.action.treeId,t=w.resources.find(s=>s.id===id&&s.kind==='tree');
 if(!t||t.amount<=0||r.inside||distance(r.at,t.at)>1||(r.inventory.cloth??0)<1)return '系带劳动须在仍存的原树旁、持有本人布料';
 const work=act.treeRiteWork??={treeId:t.id,site:{...t.at},lastHarvest:t.lastHarvest,minutes:0};
 if(work.treeId!==t.id||!same(work.site,t.at)||work.lastHarvest!==t.lastHarvest)return '原树在办理期间被采动或移位，须另行核实';
 work.minutes+=Math.max(0,Math.min(minutes,act.remaining));
 return null;
}

export function completeTreeRite(w:World,r:Resident,c:LastWish,a:LastWishAction):string|null{
 const departed=w.residents.find(p=>p.id===c.personId);
 if(!departed||departed.status!=='dead')return '原逝者的身份未能核实';
 if(a.operation==='declineTree'){
  (c.treeRefusals??={})[r.id]=w.minute;
  c.eventIds.push(emitEvent(w,{kind:'burial',actors:[r.id,c.personId],place:{...r.at},text:r.name+'读过原文后谢绝为'+departed.name+'办理林缘安葬。'}).id);return null;
 }
 const work=r.activity?.treeRiteWork;
 if(!work||work.treeId!==a.treeId||work.minutes<TREE_RITE_MINUTES)return '原树旁的系带工时尚未完成';
 const tree=w.resources.find(t=>t.id===a.treeId&&t.kind==='tree');
 if(!tree||tree.amount<=0||r.inside||distance(r.at,tree.at)>1)return '须实际站在仍有活木的原树旁';
 if(!w.graves.some(g=>meetsWish(c,g)&&!g.personId&&!g.reservedBy&&distance(g.at,tree.at)<=6&&findPath(w,r.at,g.at,true)!==null))return '树旁六格内已没有符合文书、可到达的实际空墓位';
 r.inventory.cloth=(r.inventory.cloth??0)-1;
 const e=emitEvent(w,{kind:'burial',actors:[r.id,c.personId],place:{...r.at},text:`${r.name}为${departed.name}在活树（${tree.at.x},${tree.at.y}）旁用自己的1份布料系带，实际劳动${TREE_RITE_MINUTES}分钟。遗体与墓位仍待另行办理。`});
 (c.treeMarks??=[]).push({actorId:r.id,treeId:tree.id,site:{...tree.at},lastHarvest:tree.lastHarvest,at:w.minute,eventId:e.id});
 c.eventIds.push(e.id);return null;
}
