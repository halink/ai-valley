import {decideWildSource,holdingWildIntake,wildSourceChoices} from './wild-intake.js';
import {recordTransferGate} from './station-transfer.js';
import {advanceStationHome,applyStationOutside,stationHomeChoices,stationOutsideControlled} from './station-house.js';
import {advanceRegionalRescues,applyRegionalRescue,rescueCandidate,rescueContext,rescueControls} from './regional-rescue.js';
import {pendingHallLetter} from './hall-food-mail.js';
import {advanceTownGuardians,markTownGuardianLeft,townChildCovered} from './town-guardian-handoff.js';
import {advanceRegionalCare,applyRegionalCare,childCoveredAtOrigin,closeGuardianPost,noteGuardianLeft,regionalCareChoices,regionalHomeContext} from './regional-guardians.js';
import {advanceYouthVisits,applyYouthStage,pendingYouthOffer,proposeYouthVisit,replyYouthVisit,withdrawYouthOffer,youthOffer,youthReplyContext,youthStageCandidate,youthStageContext,youthVisitChoice} from './assenting-dependent-visit.js';
import {cargoHandler} from './public-food-procurement.js';
import {beginDependentVisit,dependentContacts,dependentVisitChoice,dependentVisitDecision,advanceDependentVisits} from './dependent-visit.js';
import {foodTransaction} from './food.js';
import {childHelpPending,childHelpOutsideChoices,isChildHelpReply,childHelpReplyNotice,recordChildHelpReply} from './child-help-mail.js';
import {startAdultFamilyJourney,adultFamilyJourneyContext,applyAdultFamilyJourneyDecision,advanceAdultFamilyJourneys} from './adult-family-journey.js';
import {ordinaryVisitorJourney,visitorStageMinutes} from '../shared/visitor-journey.js';
import {infantEstateRemote,infantEstateChoices,completeInfantEstate,departWithInfantPetition} from './infant-estate.js';
import {custodyStationChoices,custodyAppealReason,completeCustodyAppeal,isCustodyStationDecision,departWithCustodyAppeal,custodyAppealReachedGate} from './custody-appeal.js';
import {receptionChoices,receiveOnRoad,knownReception} from './reception-letter.js';
import {startVisitorJourney,advanceVisitorJourney,applyVisitorJourneyDecision,visitorJourneyCandidate,visitorJourneyContext} from './visitor-journey.js';
import {advanceVisitorAid,applyVisitorAidDecision,visitorAidCandidate,visitorAidContext} from './visitor-aid.js';
import {aidRelayStationChoices,beginAidRelayReturn,completeAidRelayStation,holdingAidAtGate,heldAidAtStation,isAidRelayStation,matchAidRelayStation,visitAidRelayGate} from './outside-aid-relay.js';
import {physiologyDefinition,physiology} from './physiology.js';
import type {Building, DecisionContext, FormalOpportunity, ModelDecision, Resident, World} from '../shared/types.js';
import {emitEvent} from './events.js';
import {ageMortalityDue,recordDeath} from './life.js';
import {distance, findPath, walkable} from './navigation.js';
import {ageYears, calendar, DAY, YEAR} from './time.js';
import {gateDirectoryNote,journeySupplyNote,observeGateDirections,visibleGateDirectory} from './visitor-guidance.js';

/** A person first enters the town register at the gate. Afterwards that same resident record is canonical. */
interface RoadContact {
  passages?:import('../shared/station-transfer.js').StationPassage[];
  familyId?:string;familyConsentUntil?:number;
  childVisitOffer?:{id:string;guardianId:string;childId:string;duration:number;postedAt:number;expiresAt:number};
  id:string;
  name:string;
  origin:string;
  person?:Resident;
  phase:'home'|'offered'|'travelling'|'inTown'|'carryingMail';
  offeredAt:number|null;
  lastDecisionAt:number|null;
  lastChoice:'stay'|'travel'|null;
  futureAt:number;
  journey:{leftAt:number;arriveAt:number;nextCheckAt:number;blocked:boolean;staged?:import('../shared/visitor-journey.js').VisitorJourney}|null;
}
export interface MigrationState {
  contacts:RoadContact[];
  nextPostAt:number;
  nextSerial:number;
  lastSeason:number;
  lastLifeAt:number;
  regionalRescues?:import('../shared/regional-rescue.js').RegionalRescue[];
  assentingHouseholdPosted?:boolean;coGuardianHouseholdPosted?:boolean;regionalCare?:import('../shared/regional-guardians.js').RegionalCareHandoff[];
}

const postInterval=(w:World)=>(w.scenario==='frontier'?5:2)*DAY;
const reconsiderAfter=14*DAY;
const seasonLength=28*DAY;
const stations=[
  {name:'西岭驿',minutes:24},
  {name:'苇塘渡',minutes:65},
  {name:'长桥集',minutes:115},
];
const surnames=Array.from('唐任柳江傅魏谷邵柯余孟杜裴石宁桑郁贺季卢');
const firstNames=['苇','桥','荷','岭','溪','枫','棠','川','弦','葵','棣','苓','棉','筠','禹','奚','槐','姜','澄'];
const dispositions=['常留意土地与水源，愿不愿搬家要看亲身感受','熟悉修补木器，对陌生环境保持谨慎','珍惜邻里互助，也喜欢独自在路上旅行','对学校与照护感兴趣，希望自己选择住处','喜欢耕作，往往先访一访才考虑久住','关心自己的手艺有没有用武之地，也留恋原来的家'];
const positionKey=(seed:number, serial:number)=>((Math.imul(seed+607,48271)^Math.imul(serial+11,2654435761))>>>0);

function createContact(w:World,serial:number):RoadContact{
  const hash=positionKey(w.seed,serial);
  const origin=stations[serial%stations.length].name;
  const id=`regional-${w.seed}-${serial+1}`;
  const name=surnames[(w.seed+serial*7)%surnames.length]+firstNames[(w.seed+serial*5+Math.floor(serial/surnames.length))%firstNames.length];
  const person:Resident={physiologyDefinition:physiologyDefinition(w).definition,
    id,name,at:{...w.map.entrance},inside:null,homeId:null,residency:'outside',status:'alive',
    appearance:{hair:[0x483430,0x453031,0x554443][hash%3],skin:[0xf0bc94,0xd69d70,0xe6b589][(hash>>>4)%3],shirt:[0x427c8d,0x885b7d,0xac7140,0x557443][(hash>>>7)%4]},
    bornAt:w.minute-(21+(hash%30))*YEAR-(hash%112)*DAY,traits:[dispositions[serial%dispositions.length]],
    hunger:18+hash%13,energy:80+hash%14,health:89+hash%9,
    inventory:{meal:2+(hash%3),water:3,berry:5+(hash%3),seed:2},coins:12+(hash%16),
    skills:{farming:(hash>>>5)%4,building:(hash>>>8)%3,care:(hash>>>10)%3},
    knownBuildings:[],knownPeople:[],knownResources:[],relations:[],memories:[],intention:'',
    plan:null,activity:null,decisionDue:w.minute,lastDecisionAt:-1,lastFailure:null,revision:0,
    parents:[],guardianIds:[],pregnancy:null,canDecide:true,canExpress:true,refusesCare:false,deathAt:null,
  };
  return {id,name,origin,person,phase:'home',offeredAt:null,lastDecisionAt:null,lastChoice:null,futureAt:w.minute,journey:null};
}

/** A regional household is a finite source of existing people, not a travel or settlement decision. */
function createRegionalFamily(w:World,serial:number):RoadContact[]{const a=createContact(w,serial),b=createContact(w,serial+1);a.familyId=b.familyId='regional-family:'+a.id;b.origin=a.origin;for(const [own,other]of [[a,b],[b,a]]){if(w.frontierSeasons)own.person!.inventory.cloth=1;own.person!.knownPeople.push(other.id);own.person!.relations.push({targetId:other.id,kin:'sibling',affection:0,trust:0,conflict:0,evidence:[]});}return [a,b];}
function createVisitingParent(w:World,serial:number,childAge=3):RoadContact[]{
 const parent=createContact(w,serial),child=createContact(w,serial+1),g=parent.person!,c=child.person!;
 child.origin=parent.origin;c.name=g.name.slice(0,1)+c.name.slice(1);child.name=c.name;
 c.bornAt=w.minute-childAge*YEAR;c.parents=[g.id];c.guardianIds=[g.id];c.canDecide=childAge>=6;c.canExpress=childAge>=6;
 c.traits=[childAge<6?'三岁的幼儿，日常进食和出行由本人监护人照料':'喜欢和家人去新地方，是否跟随监护人出行由本人决定'];c.coins=0;c.inventory=childAge>=6?{meal:2,water:2}:{};c.skills={farming:0,building:0,care:0};
 g.knownPeople.push(c.id);c.knownPeople=[g.id];g.relations.push({targetId:c.id,kin:'child',affection:50,trust:40,conflict:0,evidence:[]});
 c.relations=[{targetId:g.id,kin:'parent',affection:50,trust:40,conflict:0,evidence:[]}];
 // This family brings its dated hand-carried stock once, when it first hears the regional post.
 g.inventory.cloth=1;g.inventory.meal=20;g.inventory.water=20;parent.phase='offered';parent.offeredAt=w.minute;
 return [parent,child];
}
function createCoGuardians(w:World,serial:number):RoadContact[]{
 const [from,cc]=createVisitingParent(w,serial,9),other=createContact(w,serial+2),g=from.person!,to=other.person!,child=cc.person!;
 other.origin=from.origin;to.knownPeople.push(g.id,child.id);g.knownPeople.push(to.id);child.knownPeople.push(to.id);
 child.parents.push(to.id);child.guardianIds.push(to.id);
 to.relations.push({targetId:child.id,kin:'child',affection:45,trust:40,conflict:0,evidence:[]});
 child.relations.push({targetId:to.id,kin:'parent',affection:45,trust:40,conflict:0,evidence:[]});
 return [from,cc,other];
}
function travelCompanion(w:World,c:RoadContact){return c.familyId&&!c.journey?w.migration?.contacts.find(t=>t.id!==c.id&&t.familyId===c.familyId&&t.origin===c.origin&&t.phase==='offered'&&!t.journey&&availableTraveller(w,t)):undefined;}
function personFor(w:World,contact:RoadContact):Resident|undefined{
  return contact.person ?? w.residents.find(r=>r.id===contact.id);
}
function availableTraveller(w:World,contact:RoadContact):Resident|undefined{
  const p=personFor(w,contact);
  return p?.status==='alive'&&p.health>0&&p.residency==='outside'&&p.canDecide&&p.canExpress&&ageYears(p.bornAt,w.minute)>=18?p:undefined;
}
function newReturnContact(w:World,person:Resident):RoadContact {
  return {id:person.id,name:person.name,origin:stations[0].name,phase:'home',offeredAt:null,
    lastDecisionAt:null,lastChoice:null,futureAt:w.minute+postInterval(w),journey:null};
}

/** Older worlds can join the regional post on their current date; never backfill imaginary visits. */
export function initializeMigration(w:World):void {
  if(w.mode!=='formal'||w.migration)return;
  const contacts=[0,1,2].map(index=>createContact(w,index));
  for(const p of w.residents.filter(p=>p.residency==='outside'&&p.status==='alive')){
    contacts.push(newReturnContact(w,p));
    // Previous versions kept a bed occupied after departure. Its independent legal owner stays recorded.
    const previous=w.buildings.find(b=>b.id===p.homeId);
    if(previous) previous.residents=previous.residents.filter(id=>id!==p.id);
    p.homeId=null;
  }
  if(w.scenario!=='frontier'){contacts[0].phase='offered';contacts[0].offeredAt=w.minute;}
  w.migration={contacts,nextSerial:3,nextPostAt:w.minute+postInterval(w),lastSeason:Math.floor(w.minute/seasonLength),lastLifeAt:w.minute};
}

/** Moving out relinquishes the bed, not title to the house or relations to the people in it. */
export function recordDeparture(w:World,person:Resident,keepBed=false):void{
  if(w.mode!=='formal')return;
  initializeMigration(w);
  markTownGuardianLeft(w,person);
  const contacts=w.migration!.contacts;
  let contact=contacts.find(r=>r.id===person.id);
  if(!contact){contact=newReturnContact(w,person);contacts.push(contact);}
  contact.phase='home';contact.futureAt=w.minute+postInterval(w);contact.journey=null;
  if(keepBed)return;
  const home=w.buildings.find(b=>b.id===person.homeId);
  if(home)home.residents=home.residents.filter(id=>id!==person.id);
  person.homeId=null;
}

export function canDepart(w:World,person:Resident,departingAidId?:string,companions?:ReadonlySet<string>):string|null{
 if(holdingWildIntake(w,person))return '仍在谷内照料谷外野兔，须办理现场放归后再离谷';
 if(holdingAidAtGate(w,person))return '本人已把原件带到谷口，须先亲手寄存这封信，再另选驿路';
 const regionalPaper=heldAidAtStation(w,person);
 if(regionalPaper&&regionalPaper.id!==departingAidId)return '本人现保管原食品来信，须另选带回谷口或留在苇塘原处';
 if(!companions&&person.residency!=='outside'&&w.stationHouse?.agreements.some(a=>a.status==='visiting'&&a.members.some(m=>m.id===person.id)))return '本人西岭驿床权仍在。回西厢须走实际驿路，在谷口另行会合';
 const held=pendingHallLetter(w,person);if(held&&held!==departingAidId)return '本人携有共屋实名食品原信，须实际退回、在谷口交存或本人决定持原件沿原驿路送出';
 if(w.mode==='formal'&&w.foreignTrade?.shipments.some(s=>s.publicReserveId&&cargoHandler(s)===person.id&&s.publicCarrier&&!s.publicCarrier.sealed&&s.goods>0))return '本人正携运公共储备粮，须先实际交至原共屋，不能携公粮离谷';
  if(ageYears(person.bornAt,w.minute)<18&&!companions?.has(person.id))return '儿童独立离镇需要有效监护与实际同行安排';
  if(w.mode!=='formal')return null;
  if(person.pregnancy)return '孕育期间需要先落实镇外接产与同行照护，当前不能独自启程';
  // A traveller returning toward a child in town is not departing from that child.
  // Dependents actually at their regional origin are checked by the native departure action.
  if(w.frontierSeasons&&person.residency==='outside')return null;
  const dependents=w.residents.filter(child=>child.status==='alive'&&child.residency!=='outside'&&ageYears(child.bornAt,w.minute)<18&&child.guardianIds.includes(person.id));
  for(const child of dependents){
    if(companions?.has(child.id))continue;
    if(w.frontierSeasons&&person.residency!=='outside'){if(!townChildCovered(w,person.id,child.id))return child.name+'仍需镇内现任监护人在原住处亲自接班';continue;}
    const available=child.guardianIds.some(id=>{
      const other=w.residents.find(p=>p.id===id);
      return other&&other.id!==person.id&&other.status==='alive'&&other.residency!=='outside'&&other.canDecide&&other.canExpress&&ageYears(other.bornAt,w.minute)>=18&&(!child.homeId||other.homeId===child.homeId);
    });
    if(!available)return `${child.name}仍由本人独自监护，须先交接给在镇监护人`;
  }
  return null;
}

export function outsideCandidate(w:World,onlyId?:string):Resident[]{
  const candidates:Resident[]=[];
  for(const c of w.migration?.contacts??[]){
    if(onlyId!==undefined&&c.id!==onlyId)continue;
    const candidate=personFor(w,c);if(candidate&&stationOutsideControlled(w,candidate)){if(rescueCandidate(w,candidate)||!rescueControls(w,candidate)&&candidate.decisionDue<=w.minute&&stationHomeChoices(w,candidate).length)candidates.push(candidate);continue;}if(candidate&&rescueCandidate(w,candidate)){candidates.push(candidate);continue;}if(candidate&&rescueControls(w,candidate))continue;
    if(c.journey?.staged?.dependent?.assenting){const p=personFor(w,c);if(p&&youthStageCandidate(w,p))candidates.push(p);continue;}
    if(c.childVisitOffer){const p=personFor(w,c);if(p&&youthOffer(w,p)){candidates.push(p);continue;}}
    if(c.journey?.staged){if(c.journey.staged.dependent&&c.journey.staged.dependent.guardianId!==c.id)continue;const p=personFor(w,c);if(p&&visitorJourneyCandidate(w,p))candidates.push(p);continue;}
    if(c.phase==='carryingMail'){const p=personFor(w,c);if(p&&visitorAidCandidate(w,p))candidates.push(p);continue;}
    if(candidate&&aidRelayStationChoices(w,candidate).length&&candidate.decisionDue<=w.minute){candidates.push(candidate);continue;}
    const local=personFor(w,c),care=local&&regionalCareChoices(w,local);
    if(local&&care?.length&&c.phase!=='offered'){if(local.decisionDue<=w.minute)candidates.push(local);continue;}
    if(local&&care?.some(x=>x.action.type==='regionalCare'&&x.action.operation!=='propose')&&local.decisionDue>w.minute)continue;
    const p=availableTraveller(w,c);
    if(c.phase!=='offered'&&(!p||!childHelpPending(w,p).length&&!infantEstateRemote(w,p)&&!custodyStationChoices(w,p).length))continue;
    if(p&&pendingYouthOffer(w,p)&&p.decisionDue>w.minute)continue;
    if(p&&(!c.familyConsentUntil||p.decisionDue<=w.minute))candidates.push(p);
  }
  return candidates;
}
export function postedStationRoutes(w:World){return stations.map(s=>({name:s.name,minutes:stationDuration(w,s.name)}));}
export function knownStationDuration(w:World,origin:string):number|null{const station=stations.find(station=>station.name===origin);return station?station.minutes+(w.scenario==='frontier'?180:0):null;}
export function stationDuration(w:World,origin:string){return knownStationDuration(w,origin)??65+(w.scenario==='frontier'?180:0);}

export function outsideDecisionContext(w:World,person:Resident):DecisionContext{
  if(stationOutsideControlled(w,person)){if(rescueControls(w,person))return rescueContext(w,person);const ctx=regionalHomeContext(w,person,stationHomeChoices(w,person));ctx.outside!.notice='你与原同住人正在办理西岭驿西厢的个人床位、同行或回访。当前地点距谷口'+person.regionalLocation!.progress+'/'+person.regionalLocation!.duration+'分钟路程。';return rescueContext(w,person,ctx);}
  if(rescueControls(w,person))return rescueContext(w,person);
  const base=baseOutsideContext(w,person);
  if(!base&&!rescueCandidate(w,person))throw new Error('outside_opportunity_expired');
  return rescueContext(w,person,base);
}
function baseOutsideContext(w:World,person:Resident):DecisionContext|undefined{
  const journey=ordinaryVisitorJourney(w,person);
  if(journey){
   if(journey.dependent?.assenting)return youthStageContext(w,person);
   if(journey.family)return adultFamilyJourneyContext(w,person);
   const context=visitorJourneyContext(w,person);
   if(!journey.dependent){context.outside!.choices.push(...receptionChoices(w,person));context.outside!.notice+=' '+knownReception(w,person);}
   if(journey.dependent){
    const child=w.migration?.contacts.find(c=>c.id===journey.dependent!.childId);
    context.outside!.notice+=` 你正在亲自护送${child?.name??'原约定幼儿'}。继续与折返时孩子随你处在同一地点，两人每120分钟实际从你的随身粮水进食；谷口没有预留床位。`;
   }
   return context;
  }
  if(youthOffer(w,person))return youthReplyContext(w,person);
  if(w.migration?.contacts.some(c=>c.id===person.id&&c.phase==='carryingMail')&&visitorAidCandidate(w,person))return visitorAidContext(w,person);
  const care=regionalCareChoices(w,person);
  const custody=custodyStationChoices(w,person);
  const relay=aidRelayStationChoices(w,person);
  const contact=w.migration!.contacts.find(c=>c.id===person.id&&(c.phase==='offered'||childHelpPending(w,person).length||infantEstateRemote(w,person)||custody.length||relay.length));
  if(!contact&&care.length)return regionalHomeContext(w,person,care);
  if(!contact)return;
  const returning=!contact.person;
  const choices:FormalOpportunity[]=contact.phase==='offered'?[
    {id:'stay.outside',label:contact.journey?.blocked?'原路返回居地，结束这一次旅程':'留在原居地，婉拒本次来访',action:{type:'stayOutside'}},
    {id:'travel.valley',label:contact.journey?.blocked?'留在路口等待下次查路，再试着入谷':`从${contact.origin}沿西南林道${returning?'重访':'访问'}山谷，本次先走${visitorStageMinutes(stationDuration(w,contact.origin))}分钟再由本人另选，抵达后自己决定去留`,action:{type:'travelToValley'}},
  ]:[];
  const childTravel=dependentVisitChoice(w,person,stationDuration(w,contact.origin))??youthVisitChoice(w,person,stationDuration(w,contact.origin));
  if(dependentContacts(w,person).some(c=>!childCoveredAtOrigin(w,person.id,c.id))){const i=choices.findIndex(v=>v.action.type==='travelToValley');if(i>=0)choices.splice(i,1);}
  choices.push(...wildSourceChoices(w,person,choices.some(o=>o.action.type==='travelToValley')));
  choices.push(...care);if(childTravel)choices.push(childTravel);
  const pending=pendingYouthOffer(w,person);if(pending)choices.push({id:'travel.wait-child.'+pending.id,label:'维持原邀约到原定期限，等待孩子自行答复；也可选择留在原居地撤回邀约。',action:{type:'keepChildVisitOffer',offerId:pending.id}});
  choices.push(...childHelpOutsideChoices(w,person),...infantEstateChoices(w,person));
  choices.push(...custody);
  choices.push(...relay);
  const relative=travelCompanion(w,contact);if(relative)choices.push({id:'travel.family.'+relative.id,label:`我愿意与亲属${relative.name}一同沿原路线探访，双方独立同意才启程，首段最多${visitorStageMinutes(stationDuration(w,contact.origin))}分钟；每段再分别同意，按较慢速度，途中各自进食休息或明确离队，不代替照护；抵达后各自选择住宿`,action:{type:'travelWithFamily',partnerId:relative.id}});
  const travelMinutes=contact.journey?.blocked?30:stationDuration(w,contact.origin);
  const helpNotice=childHelpPending(w,person).slice(0,4).map(n=>`你实际收到${n.reporterName}在第${n.createdAt}分钟记录的${n.childName}求助，原址（${n.location.at.x},${n.location.at.y}）${n.location.inside?'室内':'室外'}，第${n.expiresAt}分钟到期。原信不证明当前需要，不传递新的位置、监护死亡证据或进入权。`).join('');
  const notice=helpNotice+`你现在 ${Math.floor(ageYears(person.bornAt,w.minute))} 岁。`+(contact.journey?.blocked
    ?`你在谷口遇到路阻，眼前暂时不能通行。若本人选择继续等待，约${travelMinutes}分钟后再检查入口；也可选择返回。`
    :`${contact.phase==='offered'?`你在${contact.origin}读到本次驿路公示。`:`你在${contact.origin}有一份实际送达的原件可处理。`}西南林道通往${w.map.name}，路程约${travelMinutes}分钟。可自行探访，在当地打听住处和工作；公示没有承诺床位、收入或居民同意。单人来访本次只走${visitorStageMinutes(travelMinutes)}分钟，之后可本人另选继续、随身进食、原地休息或原路返回。`)
    +journeySupplyNote(w,person,travelMinutes);
  return {
    actor:{id:person.id,name:person.name,traits:person.traits,hunger:person.hunger,energy:person.energy,health:person.health,inventory:{...person.inventory},skills:{...person.skills},intention:person.intention,at:{...person.at},homeId:person.homeId,lastFailure:person.lastFailure},
    outside:{origin:contact.origin,notice,choices},minute:w.minute,season:calendar(w.minute).season,weather:w.weather,bounds:{width:w.map.width,height:w.map.height},
    buildings:[],resources:[],people:[],plots:[],offers:[],proposals:[],knownLand:[],memories:person.memories.slice(-3),
  };
}

export function applyOutsideDecision(w:World,id:string,revision:number,decision:ModelDecision):{ok:boolean;error?:string}{
  const rc=w.migration?.contacts.find(c=>c.id===id),local=rc&&personFor(w,rc);
  const intake=decision.actions[0];
  if(local&&intake?.type==='wildIntake'){
   if(local.revision!==revision||decision.actions.length!==1||!outsideCandidate(w).some(p=>p.id===id))return {ok:false,error:'驿路当事人或本人选择已变化'};
   const offered=outsideDecisionContext(w,local).outside!.choices.some(o=>o.action.type==='wildIntake'&&o.action.operation===intake.operation&&o.action.animalId===intake.animalId);
   return decideWildSource(w,local,intake,offered,()=>applyOutsideDecision(w,id,revision,{...decision,actions:[{type:'travelToValley'}]}));
  }
  if(local&&decision.actions[0]?.type==='regionalRescue')return applyRegionalRescue(w,local,revision,decision);
  if(local&&rescueControls(w,local))return {ok:false,error:'须先停止当前接应或搬运才能另行走其他路程'};
  const aidRelay=intake?.type==='outsideAid'&&isAidRelayStation(intake)?intake:undefined;
  if(aidRelay){
   if(!local||local.revision!==revision||decision.actions.length!==1||!matchAidRelayStation(w,local,aidRelay))return {ok:false,error:'本人所见的原信、原站在场者或原期限已变化'};
   if(aidRelay.operation!=='travelAidRelay'){
    completeAidRelayStation(w,local,aidRelay);
    local.intention=decision.intention.slice(0,160);local.lastDecisionAt=w.minute;local.decisionDue=w.minute+1;
    return {ok:true};
   }
  }
  if(local&&intake?.type==='infantEstate'){
   if(revision!==local.revision||decision.actions.length!==1||!['inspect','sign','decline','visit'].includes(intake.operation)||!infantEstateChoices(w,local).some(x=>x.action.type==='infantEstate'&&x.action.operation===intake.operation&&'petition'in x.action&&'petition'in intake&&x.action.petition===intake.petition))return {ok:false,error:'本人所在驿站、原件或核验签署时机已变化'};
   if(intake.operation!=='visit'){const error=completeInfantEstate(w,local,intake);if(error)return {ok:false,error};local.lastFailure=null;local.lastDecisionAt=w.minute;local.intention=decision.intention.slice(0,160);return {ok:true};}
  }
  if(local&&intake?.type==='receptionMail')return receiveOnRoad(w,local,revision,decision);
  const custody=isCustodyStationDecision(intake)?intake:undefined;
  if(custody){
   if(!local||decision.actions.length!==1||local.revision!==revision||custodyAppealReason(w,local,custody))return {ok:false,error:'原站、独立资格或本人所见原卷已变化'};
   if(custody.appealStep!=='carryRemote'){
    const error=completeCustodyAppeal(w,local,custody,()=>{});if(error)return {ok:false,error};
    local.intention=decision.intention.slice(0,160);local.lastDecisionAt=w.minute;local.decisionDue=w.minute+5;local.revision++;w.revision++;
    return {ok:true};
   }
  }
  if(local&&stationOutsideControlled(w,local))return applyStationOutside(w,local,revision,decision);
  const staged=w.migration?.contacts.find(c=>c.id===id&&c.journey?.staged),traveller=staged&&personFor(w,staged);if(traveller&&staged?.journey?.staged?.dependent?.assenting)return applyYouthStage(w,traveller,revision,decision);if(traveller&&staged?.journey?.staged?.dependent)return dependentVisitDecision(w,traveller,revision,decision);if(traveller)return staged!.journey!.staged!.family?applyAdultFamilyJourneyDecision(w,traveller,revision,decision):applyVisitorJourneyDecision(w,traveller,revision,decision);
  const carrying=w.migration?.contacts.find(c=>c.id===id&&c.phase==='carryingMail'),carrier=carrying&&personFor(w,carrying);if(carrier)return applyVisitorAidDecision(w,carrier,revision,decision);
  const requested=decision.actions[0];
  if(requested?.type==='regionalCare'){const rc=w.migration?.contacts.find(c=>c.id===id),p=rc&&personFor(w,rc);return p?applyRegionalCare(w,p,revision,decision):{ok:false,error:'原居地当事人不在'};}
  if(requested?.type==='replyChildVisit'){const child=w.migration?.contacts.find(c=>c.id===id),p=child&&personFor(w,child);return p?replyYouthVisit(w,p,revision,decision,g=>canDepart(w,g)):{ok:false,error:'没有该名镇外孩子'};}
  const c=w.migration?.contacts.find(contact=>contact.id===id&&(contact.phase==='offered'||requested&&isChildHelpReply(requested)||requested?.type==='infantEstate'&&requested.operation==='visit'||custody?.appealStep==='carryRemote'||aidRelay?.operation==='travelAidRelay'));
  const person=c&&availableTraveller(w,c);
  const help=person&&requested&&isChildHelpReply(requested)?childHelpReplyNotice(w,person,requested):undefined;
  if(requested&&isChildHelpReply(requested)&&!help)return {ok:false,error:'本人没有仍在原期限内且尚未答复的实际已收求助'};
  const action=requested?.type==='infantEstate'&&requested.operation==='visit'||custody?.appealStep==='carryRemote'||aidRelay?.operation==='travelAidRelay'?{type:'travelToValley' as const}:help?{type:requested.type==='emergencyCare'&&requested.operation==='travelHelp'?'travelToValley' as const:'stayOutside' as const}:requested;
  if(!c||!person||person.revision!==revision)
    return {ok:false,error:'外部人物或驿路机会已经变化'};
  if(action?.type==='keepChildVisitOffer'){
   const offer=pendingYouthOffer(w,person);if(decision.actions.length!==1||!offer||offer.id!==action.offerId)return {ok:false,error:'原同行提议已变化'};
   person.intention=decision.intention.slice(0,160);person.decisionDue=offer.expiresAt;person.lastDecisionAt=w.minute;person.revision++;w.revision++;return {ok:true};
  }
  if(decision.actions.length!==1||!(action?.type==='travelToValley'||action?.type==='stayOutside'||action?.type==='travelWithFamily'||action?.type==='travelWithChild'))return {ok:false,error:'请选择本人当前可以决定的驿路事项'};
  if(action.type==='travelWithChild'){
   const blocked=canDepart(w,person);
   if(blocked||!(beginDependentVisit(w,person,action.childId,stationDuration(w,c.origin))||proposeYouthVisit(w,person,action.childId,stationDuration(w,c.origin))))return {ok:false,error:blocked??'当前不能按原约定携幼儿来访'};
   person.intention=decision.intention.slice(0,160);person.lastDecisionAt=w.minute;w.revision++;return {ok:true};
  }
  if(action.type==='travelToValley'&&dependentContacts(w,person).some(c=>!childCoveredAtOrigin(w,person.id,c.id)))return {ok:false,error:'镇外未成年子女仍需本人照护，须落实同行或留守照护。'};
  if(action.type==='travelToValley'&&!c.journey){const error=canDepart(w,person,aidRelay?.noticeId);if(error)return {ok:false,error};}
  const relative=travelCompanion(w,c);if(action.type==='travelWithFamily'&&relative?.id!==action.partnerId)return {ok:false,error:'亲属或本次具体同行机会已变化'};
  if(action.type==='travelWithFamily'){for(const p of [person,personFor(w,relative!)!]){const error=canDepart(w,p);if(error)return {ok:false,error};const child=[...w.residents,...w.migration!.contacts.flatMap(c=>c.person?[c.person]:[])].find(child=>child.status==='alive'&&child.residency==='outside'&&ageYears(child.bornAt,w.minute)<18&&child.guardianIds.includes(p.id)&&!childCoveredAtOrigin(w,p.id,child.id,[person.id,relative!.id]));if(child)return {ok:false,error:`${child.name}的镇外照护与接送尚未落实，成人同行不能代替儿童安排`};}}
  if(help){
    recordChildHelpReply(w,person,help,action.type==='stayOutside'?'decline':'visit');
    if(action.type==='stayOutside'){person.intention=decision.intention.slice(0,160);person.lastDecisionAt=w.minute;person.revision++;w.revision++;return {ok:true};}
  }
  c.lastChoice=action.type==='stayOutside'?'stay':'travel';c.lastDecisionAt=w.minute;
  person.intention=decision.intention.slice(0,160);person.lastDecisionAt=w.minute;person.revision++;
  if(action.type==='travelWithFamily'){const other=personFor(w,relative!)!;if((relative!.familyConsentUntil??0)>w.minute){startAdultFamilyJourney(w,person,other,c.origin,stationDuration(w,c.origin));noteGuardianLeft(w,person.id);noteGuardianLeft(w,other.id);other.revision++;}else{c.familyConsentUntil=w.minute+120;person.decisionDue=w.minute+30;}w.revision++;return {ok:true};}
  delete c.familyConsentUntil;if(relative?.familyConsentUntil){delete relative.familyConsentUntil;const other=personFor(w,relative);if(other){other.decisionDue=w.minute;other.revision++;}}
  if(action.type==='stayOutside'){
    closeGuardianPost(w,person.id);withdrawYouthOffer(w,person);c.phase='home';c.futureAt=w.minute+reconsiderAfter;c.journey=null;
  }else{
    c.phase='travelling';
    const arrival=w.minute+stationDuration(w,c.origin);
    c.journey=c.journey?{...c.journey,nextCheckAt:w.minute+30,blocked:false}:{leftAt:w.minute,arriveAt:arrival,nextCheckAt:w.minute+visitorStageMinutes(stationDuration(w,c.origin)),blocked:false,staged:startVisitorJourney(w,person,c.origin,stationDuration(w,c.origin))};
    if(requested?.type==='infantEstate'&&requested.operation==='visit')departWithInfantPetition(w,person,requested.petition);
    if(aidRelay?.operation==='travelAidRelay')beginAidRelayReturn(w,person,aidRelay.noticeId!,c.journey.staged!);
    if(custody?.appealStep==='carryRemote'&&c.journey.staged)departWithCustodyAppeal(w,person,custody,c.journey.staged);
    noteGuardianLeft(w,person.id);
  }
  w.revision++;
  return {ok:true};
}

function publicInn(w:World):Building|undefined{
  let nearest:Building|undefined;
  for(const b of w.buildings)if(b.kind==='lodge'&&b.ownerId==='commons'&&(!nearest||distance(b.door,w.map.entrance)<distance(nearest.door,w.map.entrance)))nearest=b;
  return nearest;
}
export function passableEntry(w:World,inn:Building|undefined=publicInn(w)):boolean{
  const gate=w.map.entrance;
  if(!walkable(w,gate))return false;
  if(inn)return findPath(w,gate,inn.door)!==null;
  return [[1,0],[-1,0],[0,1],[0,-1]].some(([dx,dy])=>walkable(w,{x:gate.x+dx,y:gate.y+dy}));
}

function tryEntry(w:World,c:RoadContact){
  const person=personFor(w,c);
  if(!person||person.status!=='alive'||person.residency!=='outside'){c.phase=person?.residency==='outside'?'home':'inTown';c.journey=null;return;}
  const inn=publicInn(w);
  if(!passableEntry(w,inn)){
    c.journey!.blocked=true;c.phase='offered';c.offeredAt=w.minute;person.revision++;
    return;
  }
  const firstVisit=Boolean(c.person),completed=c.journey?.staged;
  person.at={...w.map.entrance};delete person.regionalLocation;person.inside=null;person.homeId=null;person.residency='visitor';
  person.decisionDue=w.minute;person.plan=null;person.activity=null;person.lastFailure=null;person.revision++;
  observeGateDirections(w,person);
  if(firstVisit)w.residents.push(person);
  delete c.person;c.phase='inTown';c.journey=null;
  const sign=visibleGateDirectory(w,person);
  const event=emitEvent(w,{kind:'arrival',populationChange:'visit',actors:[person.id],place:{...person.at},
    text:`${person.name}${completed?.transferId?'沿'+completed.origin+'驿路走回谷口，':'从'+c.origin+'沿西南林道'}${firstVisit?'来到':'重返'}${w.map.name}，目前是访客。${sign?gateDirectoryNote(sign):''}`});
  recordTransferGate(w,person,completed,event.id);
  visitAidRelayGate(w,person,completed);
  custodyAppealReachedGate(w,person,completed,event);
}

/** Publication creates a chance to learn about the road. Only an accepted individual decision starts travel. */
export function advanceMigration(w:World):void{
  if(w.mode!=='formal'||w.clock.paused)return;
  initializeMigration(w);
  const state=w.migration!;
  advanceVisitorAid(w);
  const before=state.lastLifeAt??w.minute;
  if(Math.floor(before/DAY)!==Math.floor(w.minute/DAY)){
    for(const c of state.contacts){
      const p=c.person;
      if(p?.status==='alive'&&ageMortalityDue(w.seed,p,before,w.minute,physiology(w,p))){
        if(c.journey?.staged){recordDeath(w,p,'oldAge');}else{p.status='dead';p.deathAt=w.minute;p.deathCause='oldAge';p.canDecide=false;p.canExpress=false;p.revision++;c.phase='home';c.journey=null;}
      }
    }
  }
  state.lastLifeAt=w.minute;
  advanceRegionalCare(w);advanceTownGuardians(w);
  const rescues=advanceRegionalRescues(w,c=>tryEntry(w,c),()=>passableEntry(w));
  const stationTravellers=advanceStationHome(w,id=>{const c=state.contacts.find(c=>c.id===id);if(c)tryEntry(w,c);},rescues);
  const youths=advanceYouthVisits(w,c=>tryEntry(w,c),()=>passableEntry(w),rescues);
  const dependents=advanceDependentVisits(w,c=>tryEntry(w,c),()=>passableEntry(w),rescues);
  const familyHandled=advanceAdultFamilyJourneys(w,id=>{const c=state.contacts.find(c=>c.id===id);if(c)tryEntry(w,c);},rescues);
  for(const c of state.contacts){
    if(stationTravellers.has(c.id)||rescues.has(c.id)||familyHandled.has(c.id)||dependents.has(c.id)||youths.has(c.id))continue;
    if(c.journey?.staged){const p=personFor(w,c);if(p)advanceVisitorJourney(w,p,()=>tryEntry(w,c));continue;}
    if(c.phase==='travelling'&&c.journey&&c.journey.nextCheckAt<=w.minute)tryEntry(w,c);
    if(c.phase!=='offered')continue;
    const p=personFor(w,c);
    if(p?.status==='alive'&&p.residency==='outside')continue;
    c.phase=p&&p.residency!=='outside'?'inTown':'home';
    c.offeredAt=null;c.journey=null;delete c.familyConsentUntil;
  }
  if(w.minute<state.nextPostAt)return;
  state.nextPostAt=w.minute+postInterval(w);
  if(w.frontierSeasons&&state.nextSerial===3){
   foodTransaction(w,()=>{state.contacts.push(...createVisitingParent(w,state.nextSerial));state.nextSerial+=2;});
  }
  else if(w.frontierSeasons&&!state.assentingHouseholdPosted){
   foodTransaction(w,()=>{state.contacts.push(...createVisitingParent(w,state.nextSerial,10));state.nextSerial+=2;state.assentingHouseholdPosted=true;});
  }
  else if(w.frontierSeasons&&!state.coGuardianHouseholdPosted){
   foodTransaction(w,()=>{state.contacts.push(...createCoGuardians(w,state.nextSerial));state.nextSerial+=3;state.coGuardianHouseholdPosted=true;});
  }
  const season=Math.floor(w.minute/seasonLength);
  // One new regional acquaintance at each seasonal fair, independent of beds, deaths and the town census.
  if(season>state.lastSeason){
    if(season%2===0){state.contacts.push(...createRegionalFamily(w,state.nextSerial));state.nextSerial+=2;}else state.contacts.push(createContact(w,state.nextSerial++));
    state.lastSeason=season;
  }
  // A temporary incapacity can suspend a traveller's own decision without blocking the post.
  if(state.contacts.some(c=>c.phase==='offered'&&!c.journey?.staged?.transferId&&availableTraveller(w,c)))return;
  const eligible=state.contacts.filter(c=>c.phase==='home'&&c.futureAt<=w.minute&&availableTraveller(w,c))
    .sort((a,b)=>a.futureAt-b.futureAt||a.id.localeCompare(b.id));
  if(eligible[0]){const first=eligible[0];for(const c of first.familyId?eligible.filter(c=>c.familyId===first.familyId):[first]){c.phase='offered';c.offeredAt=w.minute;const p=personFor(w,c);if(p)p.decisionDue=w.minute;}}
}

export function settlementDirections(w:World,person:Resident):FormalOpportunity[]{
  if(person.residency!=='visitor'||person.status!=='alive'||!person.canDecide||!person.canExpress)return [];
  const sign=visibleGateDirectory(w,person);
  const lodging=w.buildings.filter(b=>b.kind==='lodge'&&b.ownerId==='commons'&&(person.knownBuildings.includes(b.id)||sign?.hall?.id===b.id))
    .sort((a,b)=>distance(a.door,person.at)-distance(b.door,person.at))[0];
  if(!lodging)return [];
  if(distance(lodging.door,person.at)>8||person.inside!==null&&person.inside!==lodging.id)return [{id:'visit.inn',label:`按已知地址去${lodging.name}门外（${lodging.door.x},${lodging.door.y}）了解住宿与供给，至少${distance(lodging.door,person.at)}格；路况、空床、余粮与值守情况到场再核实`,action:{type:'move',to:{...lodging.door}}}];
  if(!person.homeId && lodging.residents.length<lodging.capacity)return [{id:'visit.lodge',label:`在${lodging.name}借用一张空床短住，保留访客身份`,action:{type:'lodge',buildingId:lodging.id}}];
  return [];
}
