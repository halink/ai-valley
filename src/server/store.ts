import {assertFrontierSeasonsAdvance,validateFrontierSeasons} from '../world/frontier-seasons.js';
import {validateRainwater} from '../world/rainwater.js';
import {validateWetFootings} from '../world/road-wet-footing.js';
import {frontierSpiritFacts} from '../shared/frontier-spirit.js';
import {assertValleySpiritEffectAdvance} from '../world/valley-spirit-intervention.js';
import {assertInitialOrdinaryFreshGenesisCommit,readInitialOrdinaryFreshGenesis,recordInitialOrdinaryFreshGenesis,type OrdinaryFreshGenesisLease} from './ordinary-fresh-genesis.js';
import {digestOrdinaryDue,hasOrdinaryDevelopmentDue,readOrdinaryDevelopmentDue} from './ordinary-g2-development-due.js';
import {ownsOrdinaryDevelopmentV3Pin,readOrdinaryDevelopmentV3,type OrdinaryDevelopmentV3Pin} from './ordinary-g2-development-v3.js';
import {assertOrdinaryG2DevelopmentPath,guardOrdinaryG2DevelopmentOriginCommit,inspectOrdinaryG2DevelopmentOrigin,type OrdinaryG2DevelopmentOrigin} from './ordinary-g2-development-origin.js';
import {openOrdinaryNativeShelterLease,type OrdinaryNativeShelterOptions} from './ordinary-native-shelter-custody.js';
import {openOrdinaryNativeSpeechLease,type OrdinaryNativeSpeechOptions} from './ordinary-native-speech-custody.js';
import {appendDisposableNativeSpeech} from './disposable-native-addressed-speech.js';
import {advanceDisposableNativeAgedSourceFlow,advanceDisposableNativeAgedTransfer,assertDisposableNativeAgedTransferStorage,isDisposableNativeAgedTransferPin,hasDisposableNativeAgedTransfer,type Eating,readDisposableNativeAgedTransfer,writeDisposableNativeAgedTransfer,type DisposableNativeAgedTransferPin} from './disposable-native-aged-transfer.js';
import {assertDisposableRulesSavePath,guardDisposableRulesSaveCommit,readDisposableRulesSaveMarker,type DisposableRulesSaveAuthority} from './disposable-native-rules-save.js';
import {advanceOrdinaryNativeEmptyGround,pinOrdinaryAgedGround,type OrdinaryAgedGroundPin} from './valley-spirit-ordinary-aged-ground.js';
import {runtimeOwnershipAnchor,type RuntimeOwnership} from './runtime-lock.js';
import {openRulesNativeMultiFruitLease,type RulesNativeMultiFruitPin,advanceRulesNativeFruitLot,appendRulesNativeFruitRenewal,pinRulesNativeFruitRenewal,type RulesNativeFruitRenewalPin} from './valley-spirit-rules-fruit-renewal.js';
import {appendFormalAddressedSpeech,readFormalAddressedSpeech} from './valley-spirit-formal-speech-custody.js';
import {appendFormalAppointmentChoices,readFormalAppointmentChoice} from './valley-spirit-formal-choice-custody.js';
import {nativeFormalAppointmentChoice} from '../world/social-appointments.js';
import {appendNativeMvpMealCustodyV2,openOrdinaryNativeMealLease,readNativeMvpMealV2Receipt,type OrdinaryNativeMealOptions,type ValleySpiritMvpMealWitness} from './valley-spirit-meal-custody.js';
import {readMvpMealFact} from '../shared/mvp-meals.js';
import {assertAgedBirthSqlAuthority,readOwnedSealedAgedHeldFruit,readOwnedSealedAgedHeldFruitExpiry,readOwnedSealedAgedHeldFruitEaten,readOwnedSealedMvpAgedFruitFairness,readOwnedSealedMvpAgedStockFlow,readOwnedSealedAgedBirthReceipt,readOwnedSealedAgedFruitDiscovery,readOwnedSealedAgedFruitExpiry,readOwnedSealedAgedFruitSight,rejectSealedAgedBirthOnGenericPath} from './valley-spirit-aged-birth-archive.js';
import {makeAgedBirthExecutionTerms,makeAgedBirthReviewTerms,verifiesAgedBirthReview} from './valley-spirit-aged-birth-review.js';
import {agedG1ReviewTerms,initializeAgedG1ReviewEpoch,
 readAgedG1ReviewEpoch,verifiesAgedG1Review} from './valley-spirit-aged-g1-review.js';
import {buildSealedMvpAgedG1Basis} from './valley-spirit-aged-g1.js';
import {makeSealedAgedPlacementTerms,sealedAgedPlacementAgeDigest,sealedAgedPlacementScope,verifiesSealedAgedPlacementEncoding} from './valley-spirit-aged-placement-terms.js';
import {valleySpiritFruitFallOpportunityId} from '../shared/valley-spirit-effects.js';
import {resolveMvpRainEpisode} from '../world/mvp-rain-provenance.js';
import {projectSealedMvpFairness} from './valley-spirit-mvp-fairness-read.js';
import {ValleySpiritShadowQueue} from './valley-spirit-shadow-queue.js';
import {minuteToClimateUs} from '../world/mvp-climate.js';
import {makeSealedMvpSourceAgeTerms,verifySealedMvpSourceAge} from './valley-spirit-mvp-source-age.js';
import {readCurrentSealedMvpSourceCommitment,readCurrentSealedMvpSourceCredit} from './valley-spirit-mvp-source-credit.js';
import {isAtomicNativeAddressedSpeechMinute,isAtomicNativeMealMinute,readAtomicNativeShelterEntries,readAtomicNativeRulesRenewal,isSameSaveNativeWeatherMinute} from './godot-mvp.js';
import {appendNativeWeatherCredit,nativeWeatherHourTransition} from './valley-spirit-weather-credit.js';
import {probeMvpFallenFruitAdjacentEngineEdge} from './valley-spirit-mvp-fallen-fruit-approach.js';
import {formalDueCurrent,readFormalDueRows} from './valley-spirit-formal-due.js';
import {formalShadowApprovalBasis,formalShadowScope,initializeFormalShadowCustody,readFormalShadowRows} from './valley-spirit-formal-shadow-custody.js';
import {projectCommittedFormalBerryFairness} from './valley-spirit-formal-berry-fairness.js';
import {projectDeveloperFormalBerryDiscovery} from './valley-spirit-formal-berry-discovery.js';
import {validateFormalBerryDetachedLedger} from './valley-spirit-formal-berry-draft.js';
import {FORMAL_BERRY_EFFECT_SCHEMA,assertFormalBerryMirrorHeader,formalBerryFixtureScope,type FormalBerryFixtureEffect} from './valley-spirit-formal-berry-authority.js';
import {assertFormalRainProvenanceCommit,forgetFormalRainStep} from '../world/formal-rain-provenance.js';
import {appendValleySpiritFormalArrivalCustody,readValleySpiritFormalArrivalCustody,verifyValleySpiritFormalArrivalCustody,type ValleySpiritFormalArrivalReceipt} from './valley-spirit-formal-arrival-custody.js';
import {formalAddressedSpeechProof,type AddressedSpeechObservation} from '../world/addressed-speech.js';
import {appendValleySpiritSpeechCustody,readValleySpiritSpeechCustody,verifyValleySpiritSpeechCustody} from './valley-spirit-speech-custody.js';
import type {ValleySpiritLifeReceipt} from './valley-spirit-life-facts.js';
import {createHash} from 'node:crypto';
import {readSeasonalLedger,writeSeasonalLedger,type SeasonalLedger} from './seasonal-model-ledger.js';
import {assertSeasonalKnowledgeAdvance} from '../world/mvp-seasonal-knowledge.js';
import {rejectMvpClimateForModels} from '../world/mvp-climate-state.js';
import {assertMvpRainProvenanceAdvance} from '../world/mvp-rain-provenance.js';
import {assertMvpSpiritEffectsAdvance,projectMvpSpiritActiveGround,validMvpSpiritFixtureCapacity} from '../world/mvp-spirit-effects.js';
import {assertMvpFallenFruitFixtureTransition} from './valley-spirit-resident-fruit-fixture.js';
import {inspectMvpGroundFruitPlacement,type MvpGroundFruitCapacity} from '../world/mvp-ground-fruit.js';
import type {Biography,HistoryPage,HistoryQuery} from '../shared/history.js';
import {normalizeHistory,historyKey,readHistoryCursor,makeHistoryCursor} from './history-query.js';
import {DatabaseSync} from 'node:sqlite';
import {lstatSync,mkdirSync} from 'node:fs';
import {dirname} from 'node:path';
import {gzipSync,gunzipSync} from 'node:zlib';
import {terrainRevision} from './landscape.js';
import type {World,WorldEvent,Resource} from '../shared/types.js';
import {AtomicDailySnapshots} from './acceptance-daily-store.js';
import type {DailySnapshotConfig} from './acceptance-daily-snapshots.js';
import {attachReceiptHistory} from '../world/receipts.js';
import {assertDeveloperMvpEffectArchive,assertWorldCompatibility,assertStagedDisposableEatingCompatibility,decodeExactOrdinaryDevelopmentV3World,decodeExactDisposableSavedWorld,decodeSavedWorld,preflightWorldSave} from './save-preflight.js';
import {claimDeveloperMvpSpiritFixtureOwner,isDeveloperMvpSpiritFixtureOwner,type DeveloperMvpSpiritFixtureOwner} from './valley-spirit-fixture-files.js';
function decodeAgedBirthPredecessor(state:Uint8Array):World {
 return decodeSavedWorld(state,true) as unknown as World;
}
export function readSealedMvpAgedStockFlow(owner:DeveloperMvpSpiritFixtureOwner,worldId:string){
 return readOwnedSealedMvpAgedStockFlow(owner,decodeAgedBirthPredecessor,worldId);
}
export function readSealedMvpAgedFruitFairness(owner:DeveloperMvpSpiritFixtureOwner,worldId:string){
 return readOwnedSealedMvpAgedFruitFairness(owner,decodeAgedBirthPredecessor,worldId);
}
export function readSealedMvpAgedBirthReceipt(owner:DeveloperMvpSpiritFixtureOwner){
 return readOwnedSealedAgedBirthReceipt(owner,decodeAgedBirthPredecessor);
}
export function readSealedMvpAgedFruitSight(owner:DeveloperMvpSpiritFixtureOwner,worldId:string,residentId:string){
 return readOwnedSealedAgedFruitSight(owner,decodeAgedBirthPredecessor,worldId,residentId);
}
export function readSealedMvpAgedFruitExpiry(owner:DeveloperMvpSpiritFixtureOwner){
 return readOwnedSealedAgedFruitExpiry(owner,decodeAgedBirthPredecessor);
}
export function readSealedMvpAgedFruitDiscovery(owner:DeveloperMvpSpiritFixtureOwner,worldId:string,residentId:string){
 return readOwnedSealedAgedFruitDiscovery(owner,decodeAgedBirthPredecessor,worldId,residentId);
}
export function readSealedMvpAgedHeldFruit(owner:DeveloperMvpSpiritFixtureOwner,worldId:string,residentId:string){
 return readOwnedSealedAgedHeldFruit(owner,decodeAgedBirthPredecessor,worldId,residentId);
}
export function readSealedMvpAgedHeldFruitExpiry(owner:DeveloperMvpSpiritFixtureOwner,worldId:string,residentId:string){
 return readOwnedSealedAgedHeldFruitExpiry(owner,decodeAgedBirthPredecessor,worldId,residentId);
}
export function readSealedMvpAgedHeldFruitEaten(owner:DeveloperMvpSpiritFixtureOwner,worldId:string,residentId:string){
 return readOwnedSealedAgedHeldFruitEaten(owner,decodeAgedBirthPredecessor,worldId,residentId);
}
export interface AppendedHistory {
 events: WorldEvent[];
 processed: string[];
}
const publicHistoryPredicate="json_extract(e.body,'$.kind') != 'system' AND (COALESCE(json_extract(e.body,'$.observerOnly'),0)=0 OR json_type(e.body,'$.occasionId')='text' OR json_type(e.body,'$.hazardFact.disasterId')='text' OR json_type(e.body,'$.economicRecord')='object' OR json_type(e.body,'$.activityTrace')='object' OR json_type(e.body,'$.stationPassage')='object' OR json_type(e.body,'$.receptionLetter')='text' OR json_type(e.body,'$.temporaryChildStay')='text' OR json_type(e.body,'$.infantEstate')='text' OR json_type(e.body,'$.wildIntake')='object' OR json_type(e.body,'$.birthNutrition')='object' OR json_type(e.body,'$.aidRelay')='text') AND json_type(e.body,'$.audit') IS NULL AND json_type(e.body,'$.decisionProtection') IS NULL AND json_type(e.body,'$.valleySpiritEffect') IS NULL AND json_type(e.body,'$.frontierSpiritEffect') IS NULL";
const recentFacts=180;
const conversationMinutes=45;
function referencedFacts(world:Pick<World,'production'|'economy'|'civic'|'frontierSpirit'|'socialAppointments'|'personalFoodGifts'|'receptionLetters'|'infantEstatePetitions'|'mealMandates'|'adultPresence'|'health'|'residents'|'designs'|'waterSupply'|'foreignTrade'|'funerary'|'adoption'|'familyRelocation'|'outsideAid'|'emergencyCare'|'landRights'|'regionSurveys'|'pregnancyPreparation'|'lastWishes'|'migration'|'frontierHazards'|'construction'>):Set<string>{
 const people=[...world.residents,...(world.migration?.contacts.flatMap(c=>c.person?[c.person]:[])??[]),...(world.foreignTrade?.merchants.map(merchant=>merchant.person)??[])];
 const custody=(world.production?.protectedCustody?.mandates??[]).flatMap(c=>[...(c.childPetition?.events.map(e=>e.id)??[]),...(c.childPetition?.deaths.map(p=>p.eventId)??[]),...c.records.flatMap(k=>k.voucher?[k.voucher.eventId,...(k.appeal?.history.map(h=>h.id)??[]),...(k.appeal?.paper?.arrivalFact?[k.appeal.paper.arrivalFact]:[])]:[])]);
 const openCreditReceipts=new Set(world.civic?.paymentTickets?.flatMap(t=>t.kind==='reserveCredit'&&(!t.review||t.review.status==='open')?[t.creditId]:[])??[]);
 const creditFacts=(world.civic?.reserveCredits??[]).flatMap(c=>c.status==='owed'||openCreditReceipts.has(c.id)?c.eventIds:[]);
 const reserveShopFacts=(world.civic?.reserves??[]).flatMap(p=>p.receipts.flatMap(r=>r.shopPayment?[r.eventId,r.shopPayment.pickupEventId].filter((id):id is string=>!!id):[]));
 for(const c of world.civic?.reserveShopCargo??[])if(c.pickupEventId&&(c.status==='carried'||c.status==='sealed'))reserveShopFacts.push(c.pickupEventId);
 const freightSplitFacts=(world.foreignTrade?.shipments??[]).flatMap(s=>s.split?[s.split.eventId]:[]);
  const designTeachingFacts=(world.designs?.records??[]).flatMap(d=>(d.teaching??[]).map(t=>t.eventId));
 const liveWaterReceipts=new Set((world.waterSupply?.vessels??[]).flatMap(v=>v.amount>0?[v.springReceipt,v.rawReceipt].filter(Boolean):[]));
 const flumeFacts=(world.designs?.irrigations??[]).flatMap(v=>[v.eventId,...(v.spring?[v.spring.eventId]:[]),...(v.rawOrigin?[v.rawOrigin.eventId]:[])]);
 for(const p of world.construction?.projects??[])if(p.wetFootingReceipt){
  flumeFacts.push(p.wetFootingReceipt.eventId);
  if(p.wetFootingReceipt.origin)flumeFacts.push(p.wetFootingReceipt.origin.eventId);
 }
 for(const r of world.waterSupply?.receipts??[])if(r.eventId&&liveWaterReceipts.has(r.id))flumeFacts.push(r.eventId);
 const reliefFacts=(world.emergencyCare?.agreements??[]).flatMap(c=>(c.reliefNotes??[]).flatMap(n=>[n.eventId,n.sourceMeal,...(n.declinedId?[n.declinedId]:[])]));
 const bridgeFacts=people.flatMap(r=>(r.bridgeKnowledge??[]).flatMap(k=>[k.eventId,...(k.heard?[k.heard.eventId]:[]),...(k.personallySeen?[k.personallySeen.eventId]:[])]));
 const recovery=world.pregnancyPreparation;
 const laborFacts=(recovery?.experiment?.labors??[]).flatMap(c=>[c.startId,...[c.meal?.eventId,c.birth?.id,c.birth?.recordId,c.endedByDeath?.deathId,c.endedByDeath?.recordId].filter((id):id is string=>!!id)]);
 const recoveryFacts=(recovery?.recoveries??[]).flatMap(c=>[c.birth.id,...c.events.map(e=>e.id),...[c.meal?.id,c.meal?.dishId,c.water?.id].filter((id):id is string=>!!id)]);
 const waterRescueFacts=(world.frontierHazards?.waterRescues??[]).flatMap(c=>[c.damageEventId,...c.eventIds]);
 const marketCargoFacts=(world.economy?.marketCargo??[]).flatMap(c=>c.eventIds);
 return new Set([...marketCargoFacts,...waterRescueFacts,...bridgeFacts,...custody,...freightSplitFacts,...designTeachingFacts,...creditFacts,...reserveShopFacts,...flumeFacts,...reliefFacts,...(recovery?.birthRecords??[]).map(b=>b.id),...recoveryFacts,...laborFacts,...(world.civic?.paymentTickets??[]).filter(t=>!t.review||t.review.status==='open').map(t=>t.sourceFact),...frontierSpiritFacts(world),...(world.socialAppointments?.records??[]).flatMap(c=>c.eventIds),...(world.personalFoodGifts?.gifts??[]).flatMap(c=>c.eventIds),...(world.emergencyCare?.childStays??[]).flatMap(s=>s.facts),...(world.infantEstatePetitions??[]).flatMap(p=>[...p.history.map(f=>f.id),...p.proofs.map(f=>f.eventId)]),...(world.receptionLetters??[]).flatMap(m=>m.facts),...(world.mealMandates??[]).flatMap(c=>c.eventIds),...(world.adultPresence?.records??[]).flatMap(c=>c.eventIds),...(world.health?.transports??[]).flatMap(t=>t.arrivalEventId?[t.arrivalEventId]:[]),...(world.migration?.regionalRescues??[]).flatMap(h=>h.facts.map(f=>f.id)),...(world.migration?.contacts??[]).flatMap(c=>c.journey?.staged?.eventIds??[]),...(world.lastWishes?.records??[]).flatMap(c=>c.eventIds),...(world.pregnancyPreparation?.arrangements??[]).flatMap(c=>c.eventIds),...(world.regionSurveys?.surveys??[]).flatMap(s=>s.eventIds),...(world.landRights?.applications??[]).flatMap(a=>a.eventIds),...(world.landRights?.leases??[]).flatMap(l=>l.facts.map(f=>f.id)),...(world.landRights?.partitions??[]).flatMap(a=>a.eventIds),...(world.economy?.consignments??[]).flatMap(c=>c.eventIds),...(world.landRights?.transfers?.sales??[]).flatMap(s=>s.eventIds),...(world.emergencyCare?.agreements??[]).flatMap(c=>c.receipts.map(r=>r.eventId)),...(world.emergencyCare?.helpNotices??[]).flatMap(n=>n.eventIds),...(world.outsideAid?.visitorJourneys??[]).flatMap(j=>j.eventIds),...(world.outsideAid?.notices??[]).flatMap(n=>n.eventIds),...(world.outsideAid?.deliveries??[]).flatMap(d=>d.eventIds),...(world.familyRelocation?.agreements??[]).flatMap(c=>[...c.signatures.map(s=>s.eventId),...(c.revocations??[]).map(s=>s.eventId),...c.members.flatMap(m=>m.arrivalEventId?[m.arrivalEventId]:[])]),...(world.funerary?.notices??[]).flatMap(n=>[n.eventId,n.sourceEventId]),...(world.adoption?.agreements??[]).flatMap(c=>[...c.signatures.map(s=>s.eventId),...(c.registrationEventId?[c.registrationEventId]:[])]),...people.flatMap(r=>[...r.memories.map(m=>m.eventId),...(r.foodSourceKnowledge?.heard??[]).map(c=>c.eventId),...(r.foodSourceKnowledge?.shared??[]).map(c=>c.eventId),...r.relations.flatMap(t=>t.lastInterpretation?[t.lastInterpretation.sourceEventId,t.lastInterpretation.recordEventId]:[]),...Object.values(r.partnerDeathNotices??{}).flatMap(k=>[k.eventId,k.sourceEventId]),...Object.values(r.deathKnowledge??{}).flatMap(k=>[k.eventId,...(k.location?[k.location.eventId]:[])])]),...(world.funerary?.certificates??[]).flatMap(c=>[c.proofEventId,c.registrationEventId])]);
}

/** Keep the observer window, all recent conversation partners and evidence for living memories. */
export function workingEvents(world:World):WorldEvent[]{
 const references=referencedFacts(world);
 const start=world.events.length-recentFacts;
 return world.events.filter((event,index)=>index>=start || event.at>=world.minute-conversationMinutes || references.has(event.id));
}

/** One durable commit contains the entire fact-state and its event ledger. */
export class WorldStore {
 private db:DatabaseSync;
 private dailySnapshots?:AtomicDailySnapshots;
 private separateLedgers = new Set<string>();
 private terrainKeys = new Set<string>();
 private resourceBases = new Map<string, Resource[]>();
 private readonly exactReceipt;
 private readonly receiptPrefix;
 private readonly allowMvpClimate:boolean;
 private readonly nativeWeatherCredit:boolean;
 readonly #ordinaryNativeShelter?:ReturnType<typeof openOrdinaryNativeShelterLease>;
 readonly #ordinaryNativeSpeech?:ReturnType<typeof openOrdinaryNativeSpeechLease>;
 readonly #ordinaryNativeMeal?:ReturnType<typeof openOrdinaryNativeMealLease>;
 readonly #disposableAgedTransfer?:DisposableNativeAgedTransferPin;
 readonly #privateDisposableSave?:DisposableRulesSaveAuthority;
 private readonly nativeEmptyGround?:Readonly<{owner:RuntimeOwnership;pin:OrdinaryAgedGroundPin}>;
 readonly #ordinaryG2V3?:OrdinaryDevelopmentV3Pin;
 readonly #ordinaryFreshGenesis?:OrdinaryFreshGenesisLease;
 readonly #ordinaryG2DevelopmentOrigin?:OrdinaryG2DevelopmentOrigin;
 private readonly nativeMultiFruit?:ReturnType<typeof openRulesNativeMultiFruitLease>;
 private readonly nativeRulesFruitRenewal:RulesNativeFruitRenewalPin|null;
 private readonly allowFormalRainProvenance:boolean;
 private readonly formalAppointmentChoiceCustody:boolean;
 private readonly formalAddressedSpeechCustody:boolean;
 private readonly seasonalModel:boolean;
 private readonly mvpSpiritEffectFixture?:MvpGroundFruitCapacity;
 private readonly sealedAgedBirthExecution:boolean;
 private readonly developerSpiritFixtureOwner?:DeveloperMvpSpiritFixtureOwner;
 readonly #formalDualWeatherOwner?:DeveloperMvpSpiritFixtureOwner;
 private agedG1ObservedEpoch:number|undefined;
 private agedG1EpochIsolated=false;
 constructor(path:string,options:{ordinaryFreshGenesis?:OrdinaryFreshGenesisLease;formalRainProvenance?:true;formalAppointmentChoiceCustody?:true;formalAddressedSpeechCustody?:true;dailySnapshots?:DailySnapshotConfig;allowMvpClimate?:boolean;seasonalModel?:true;mvpSpiritEffectFixture?:MvpGroundFruitCapacity;developerSpiritFixtureOwner?:DeveloperMvpSpiritFixtureOwner;nativeWeatherCredit?:true;nativeRulesFruitRenewal?:RulesNativeFruitRenewalPin;nativeMultiFruit?:Readonly<{owner:RuntimeOwnership;pin:RulesNativeMultiFruitPin}>;ordinaryG2DevelopmentOrigin?:OrdinaryG2DevelopmentOrigin;ordinaryG2V3?:OrdinaryDevelopmentV3Pin;nativeEmptyGround?:Readonly<{owner:RuntimeOwnership;pin:OrdinaryAgedGroundPin}>;sealedAgedBirthExecution?:true;privateDisposableSave?:DisposableRulesSaveAuthority;disposableAgedTransfer?:DisposableNativeAgedTransferPin;ordinaryNativeMeal?:Readonly<{owner:RuntimeOwnership;pin:OrdinaryNativeMealOptions}>;ordinaryNativeSpeech?:Readonly<{owner:RuntimeOwnership;pin:OrdinaryNativeSpeechOptions}>;ordinaryNativeShelter?:Readonly<{owner:RuntimeOwnership;pin:OrdinaryNativeShelterOptions}>}={}){
  this.allowMvpClimate=options.allowMvpClimate===true;
  if(options.ordinaryFreshGenesis!==undefined){
   if(!this.allowMvpClimate||Object.keys(options).some(k=>k!=='ordinaryFreshGenesis'&&k!=='allowMvpClimate'))
    throw Error('ordinary_fresh_genesis_store_scope');
   this.#ordinaryFreshGenesis=options.ordinaryFreshGenesis;
  }
  this.allowFormalRainProvenance=options.formalRainProvenance===true&&!this.allowMvpClimate&&!options.seasonalModel;
  this.seasonalModel=options.seasonalModel===true;
  this.nativeWeatherCredit=options.nativeWeatherCredit===true;
  const fixture=options.mvpSpiritEffectFixture;
  const owner=options.developerSpiritFixtureOwner;
  if(options.privateDisposableSave!==undefined){
   if(!this.allowMvpClimate||this.seasonalModel||owner!==undefined||fixture!==undefined||options.dailySnapshots!==undefined||
    options.formalAppointmentChoiceCustody||options.formalAddressedSpeechCustody||options.nativeWeatherCredit||options.sealedAgedBirthExecution)
    throw Error('disposable_native_rules_store_scope');
   assertDisposableRulesSavePath(options.privateDisposableSave,path);
   this.#privateDisposableSave=options.privateDisposableSave;
  }
  if(options.disposableAgedTransfer!==undefined){
   if(!isDisposableNativeAgedTransferPin(options.disposableAgedTransfer)||!this.#privateDisposableSave||options.nativeEmptyGround||!pinRulesNativeFruitRenewal(options.nativeRulesFruitRenewal)?.lotShelfLifeGameMinutes)throw Error('disposable_native_aged_transfer_scope');
   this.#disposableAgedTransfer=options.disposableAgedTransfer;
  }
  this.formalAppointmentChoiceCustody=options.formalAppointmentChoiceCustody===true;
  if(this.formalAppointmentChoiceCustody&&(this.allowMvpClimate||this.seasonalModel||fixture!==undefined||owner!==undefined||this.nativeWeatherCredit||options.sealedAgedBirthExecution))
   throw Error('formal_appointment_choice_custody_scope');
  this.formalAddressedSpeechCustody=options.formalAddressedSpeechCustody===true;
  if(this.formalAddressedSpeechCustody&&(this.allowMvpClimate||this.seasonalModel||fixture!==undefined||owner!==undefined||this.nativeWeatherCredit||options.sealedAgedBirthExecution))
   throw Error('formal_addressed_speech_scope');
  if(options.nativeEmptyGround!==undefined){
   const {owner:runtimeOwner,pin:rawPin}=options.nativeEmptyGround,pin=pinOrdinaryAgedGround(rawPin);
   const authority=runtimeOwnershipAnchor(runtimeOwner);
   if(!authority||authority.database!==path||!pin||!this.allowMvpClimate||this.seasonalModel||owner||fixture||options.dailySnapshots)
    throw Error('ordinary_native_empty_ground_requires_rules_owner');
   authority.assertOwned();
   this.nativeEmptyGround=Object.freeze({owner:runtimeOwner,pin});
  }
  this.nativeRulesFruitRenewal=pinRulesNativeFruitRenewal(options.nativeRulesFruitRenewal);
  if(options.nativeRulesFruitRenewal!==undefined&&(!this.nativeRulesFruitRenewal||!this.allowMvpClimate||this.seasonalModel||owner||fixture||
     this.nativeWeatherCredit||options.sealedAgedBirthExecution||options.dailySnapshots))
   throw Error('rules_native_renewal_scope');
  if(options.ordinaryG2V3!==undefined){
   if(!ownsOrdinaryDevelopmentV3Pin(options.ordinaryG2V3)||!options.ordinaryG2DevelopmentOrigin||!options.nativeMultiFruit)
    throw Error('ordinary_g2_dev_v3_store_scope');
   this.#ordinaryG2V3=options.ordinaryG2V3;
  }
  if(options.ordinaryG2DevelopmentOrigin!==undefined){
   if(!this.allowMvpClimate||this.seasonalModel||owner||fixture||options.privateDisposableSave||options.disposableAgedTransfer||
    options.nativeEmptyGround||options.nativeRulesFruitRenewal||options.nativeWeatherCredit||options.dailySnapshots||
    options.ordinaryNativeMeal||options.ordinaryNativeSpeech||options.ordinaryNativeShelter||options.formalAppointmentChoiceCustody||
    options.formalAddressedSpeechCustody||options.formalRainProvenance||options.sealedAgedBirthExecution)
    throw Error('ordinary_g2_development_store_scope');
   assertOrdinaryG2DevelopmentPath(options.ordinaryG2DevelopmentOrigin,path);
   this.#ordinaryG2DevelopmentOrigin=options.ordinaryG2DevelopmentOrigin;
  }
  if(options.nativeMultiFruit){
   if(!this.allowMvpClimate||this.seasonalModel||owner||fixture||options.nativeRulesFruitRenewal||options.nativeEmptyGround||
      options.privateDisposableSave||options.disposableAgedTransfer||options.dailySnapshots||options.nativeWeatherCredit||
      options.ordinaryNativeMeal||options.ordinaryNativeSpeech||options.ordinaryNativeShelter||options.sealedAgedBirthExecution)
    throw Error('ordinary_multi_fruit_scope');
   this.nativeMultiFruit=openRulesNativeMultiFruitLease(options.nativeMultiFruit.owner,path,options.nativeMultiFruit.pin);
  }
  this.sealedAgedBirthExecution=options.sealedAgedBirthExecution===true;
  if(this.sealedAgedBirthExecution&&(!owner?.agedG1ReviewerKeyPem||!owner.agedPlacementKeyPem||!owner.sourceAge))
   throw Error('sealed_aged_birth_execution_owner_required');
  if(this.nativeWeatherCredit&&(!owner||owner.formalApprovalKeyPem||owner.formalWeatherPurpose||owner.rulesMealWorldId))throw Error('native_weather_credit_requires_sealed_validation_owner');
  if(owner!==undefined){
   if(!isDeveloperMvpSpiritFixtureOwner(owner)||owner.database!==path||
    (owner.formalApprovalKeyPem||owner.formalWeatherPurpose?!this.allowFormalRainProvenance:!this.allowMvpClimate)||
    (owner.formalWeatherPurpose&&this.formalAppointmentChoiceCustody)||
    fixture!==undefined||this.seasonalModel||options.dailySnapshots!==undefined)
    throw Error('mvp_spirit_fixture_requires_private_disk_owner');
   claimDeveloperMvpSpiritFixtureOwner(owner);
   this.developerSpiritFixtureOwner=owner;
   if(!owner.formalApprovalKeyPem&&!owner.formalWeatherPurpose)this.mvpSpiritEffectFixture=owner.capacity;
  }
  if(fixture!==undefined){
   // Never permit this developer authority against a real or files-backed save.
   if(path!==':memory:'||!this.allowMvpClimate||this.seasonalModel||options.dailySnapshots!==undefined||
    !validMvpSpiritFixtureCapacity(fixture))throw Error('mvp_spirit_fixture_requires_disposable_memory');
   this.mvpSpiritEffectFixture=Object.freeze({...fixture});
  }
  const savedHeader=preflightWorldSave(path,{ordinaryFreshGenesis:this.#ordinaryFreshGenesis,rejectClimate:!this.allowMvpClimate,allowSeasonalModel:this.seasonalModel,developerSpiritFixtureOwner:owner,nativeEmptyGround:this.nativeEmptyGround?.pin,privateDisposableSave:this.#privateDisposableSave,privateDisposableAgedTransfer:this.#disposableAgedTransfer,ordinaryG2DevelopmentOrigin:this.#ordinaryG2DevelopmentOrigin,ordinaryG2V3:this.#ordinaryG2V3,
   inspectOptionalAlmanac:this.#privateDisposableSave?(db,w)=>{
    if(hasDisposableNativeAgedTransfer(db)){
     if(!this.#disposableAgedTransfer)throw Error('disposable_native_aged_transfer_pin_required');
     const entry=readDisposableNativeAgedTransfer(db,this.#privateDisposableSave!,this.#disposableAgedTransfer,w as unknown as World),renewal=this.nativeRulesFruitRenewal;
     if(!entry||!renewal?.lotShelfLifeGameMinutes||entry.receipt.sourceId!==renewal.sourceId||
      BigInt(entry.receipt.expiresUs)-BigInt(entry.receipt.bornUs)!==BigInt(renewal.lotShelfLifeGameMinutes)*1_000_000n)
      throw Error('disposable_native_aged_transfer_renewal_policy');
    }
   }:undefined,
   validateWorld:(this.formalAppointmentChoiceCustody||this.formalAddressedSpeechCustody)?w=>{
    if(w.mode!=='formal')throw Error(this.formalAppointmentChoiceCustody?'formal_appointment_choice_custody_scope':'formal_addressed_speech_scope');
   }:undefined});
  if(options.ordinaryNativeShelter){
   const {owner:runtimeOwner,pin}=options.ordinaryNativeShelter;
   if(owner||fixture||this.#privateDisposableSave||this.seasonalModel||!this.allowMvpClimate||this.nativeEmptyGround||
    this.nativeRulesFruitRenewal||this.nativeWeatherCredit||options.dailySnapshots||options.ordinaryNativeMeal||options.ordinaryNativeSpeech||
    savedHeader?.id!==pin.worldId||savedHeader.mode!=='validation')
    throw Error('ordinary_native_shelter_store_scope');
   this.#ordinaryNativeShelter=openOrdinaryNativeShelterLease(runtimeOwner,path,pin);
  }
  if(options.ordinaryNativeSpeech){
   const {owner:runtimeOwner,pin}=options.ordinaryNativeSpeech;
   if(owner||fixture||this.#privateDisposableSave||this.seasonalModel||!this.allowMvpClimate||this.nativeEmptyGround||
    this.nativeRulesFruitRenewal||this.nativeWeatherCredit||options.dailySnapshots||options.ordinaryNativeMeal||
    savedHeader?.id!==pin.worldId||savedHeader.mode!=='validation')
    throw Error('ordinary_native_speech_store_scope');
   this.#ordinaryNativeSpeech=openOrdinaryNativeSpeechLease(runtimeOwner,path,pin);
  }
  if(options.ordinaryNativeMeal){
   const {owner:runtimeOwner,pin}=options.ordinaryNativeMeal;
   if(owner||fixture||this.#privateDisposableSave||this.seasonalModel||!this.allowMvpClimate||this.nativeEmptyGround||
    this.nativeRulesFruitRenewal||this.nativeWeatherCredit||options.dailySnapshots||savedHeader?.id!==pin.worldId||savedHeader.mode!=='validation')
    throw Error('ordinary_native_meal_store_scope');
   this.#ordinaryNativeMeal=openOrdinaryNativeMealLease(runtimeOwner,path,pin);
  }
  if(savedHeader&&this.nativeRulesFruitRenewal&&(savedHeader.mode!=='validation'||savedHeader.id!==this.nativeRulesFruitRenewal.worldId||
     (savedHeader.mvpClimate as World['mvpClimate'])?.spiritEffects||(savedHeader.mvpClimate as World['mvpClimate'])?.spiritFruitSettlement))
   throw Error('rules_native_renewal_world_scope');
  if(savedHeader?.formalRainProvenance&&!this.allowFormalRainProvenance)throw Error('formal_rain_store_scope');
  owner?.assertOwned();
  const needsDeveloperSeal=!!owner&&lstatSync(path,{bigint:true}).size===0n;
  if(path!==':memory:'&&!owner)mkdirSync(dirname(path),{recursive:true,mode:0o700});
  this.db=new DatabaseSync(path);
  try{
  if(this.#ordinaryG2DevelopmentOrigin){
   assertOrdinaryG2DevelopmentPath(this.#ordinaryG2DevelopmentOrigin,path);
   const marker=inspectOrdinaryG2DevelopmentOrigin(this.db,savedHeader?this.#ordinaryG2DevelopmentOrigin:undefined,!!this.#ordinaryG2V3);
   if(savedHeader&&marker!==savedHeader.id)throw Error('ordinary_g2_development_world');
  }else inspectOrdinaryG2DevelopmentOrigin(this.db);
  assertDisposableNativeAgedTransferStorage(this.db,!!this.#privateDisposableSave&&isDisposableNativeAgedTransferPin(this.#disposableAgedTransfer));
  this.db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON;');
  if(needsDeveloperSeal)this.db.exec('BEGIN IMMEDIATE');
  this.db.exec(`
   CREATE TABLE IF NOT EXISTS worlds (id TEXT PRIMARY KEY,revision INTEGER NOT NULL,state BLOB NOT NULL);
   CREATE TABLE IF NOT EXISTS terrain (hash TEXT PRIMARY KEY, body BLOB NOT NULL);
   CREATE TABLE IF NOT EXISTS resource_bases (world_id TEXT PRIMARY KEY, body BLOB NOT NULL);
   CREATE TABLE IF NOT EXISTS events (id TEXT PRIMARY KEY,world_id TEXT NOT NULL,at REAL NOT NULL,body TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS receipts (world_id TEXT NOT NULL, receipt TEXT NOT NULL, PRIMARY KEY(world_id,receipt));
   CREATE INDEX IF NOT EXISTS event_world ON events(world_id);
   CREATE INDEX IF NOT EXISTS event_time ON events(world_id,at,id);
   CREATE INDEX IF NOT EXISTS event_disaster ON events(world_id,json_extract(body,'$.hazardFact.disasterId'));
   CREATE TABLE IF NOT EXISTS archive_meta (key TEXT PRIMARY KEY,value TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS event_people (world_id TEXT NOT NULL,person_id TEXT NOT NULL,event_id TEXT NOT NULL,event_seq INTEGER NOT NULL,PRIMARY KEY(event_id,person_id),FOREIGN KEY(event_id) REFERENCES events(id));
   CREATE INDEX IF NOT EXISTS event_person_sequence ON event_people(world_id,person_id,event_seq);
   CREATE TABLE IF NOT EXISTS event_animals (world_id TEXT NOT NULL,animal_id TEXT NOT NULL,event_id TEXT NOT NULL,event_seq INTEGER NOT NULL,PRIMARY KEY(event_id,animal_id),FOREIGN KEY(event_id) REFERENCES events(id));
   CREATE INDEX IF NOT EXISTS event_animal_sequence ON event_animals(world_id,animal_id,event_seq);
   CREATE TRIGGER IF NOT EXISTS immutable_event BEFORE UPDATE ON events WHEN NEW.body <> OLD.body BEGIN SELECT RAISE(ABORT, 'event_id_conflict'); END;`);
  if(needsDeveloperSeal){
   this.db.exec('CREATE TABLE mvp_spirit_developer_fixture (version INTEGER NOT NULL CHECK(version=1), seal TEXT NOT NULL)');
   this.db.prepare('INSERT INTO mvp_spirit_developer_fixture VALUES (1,?)').run(owner!.seal);
   if(owner!.formalApprovalKeyPem)this.db.exec(FORMAL_BERRY_EFFECT_SCHEMA);
   if(owner!.formalShadowKeyPem)initializeFormalShadowCustody(this.db);
   if(owner!.agedG1ReviewerKeyPem)initializeAgedG1ReviewEpoch(this.db,owner!.seal);
   this.db.exec('COMMIT');
  }
  if(owner?.agedG1ReviewerKeyPem)try{
   this.agedG1ObservedEpoch=readAgedG1ReviewEpoch(this.db,owner.seal);
  }catch{this.agedG1EpochIsolated=true;}
  if(!this.db.prepare("SELECT value FROM archive_meta WHERE key='event_people_v1'").get()){
   this.db.exec('BEGIN IMMEDIATE');try{this.db.exec("INSERT OR IGNORE INTO event_people(world_id,person_id,event_id,event_seq) SELECT e.world_id,a.value,e.id,e.rowid FROM events e,json_each(e.body,'$.actors') a WHERE typeof(a.value)='text'");this.db.prepare('INSERT INTO archive_meta(key,value) VALUES(?,?)').run('event_people_v1','1');this.db.exec('COMMIT');}catch(error){this.db.exec('ROLLBACK');throw error;}
  }
  // Index only explicit archived identities, never infer animals from prose or current state.
  if(!this.db.prepare("SELECT value FROM archive_meta WHERE key='event_animals_v1'").get()){
   this.db.exec('BEGIN IMMEDIATE');try{this.db.exec("INSERT OR IGNORE INTO event_animals(world_id,animal_id,event_id,event_seq) SELECT e.world_id,a.value,e.id,e.rowid FROM events e,json_each(e.body,'$.animalIds') a WHERE json_type(e.body,'$.animalIds')='array' AND a.type='text'");this.db.prepare('INSERT INTO archive_meta(key,value) VALUES(?,?)').run('event_animals_v1','1');this.db.exec('COMMIT');}catch(error){this.db.exec('ROLLBACK');throw error;}
  }
  if(options.dailySnapshots)this.dailySnapshots=new AtomicDailySnapshots(this.db,options.dailySnapshots);
  this.exactReceipt=this.db.prepare('SELECT 1 FROM receipts WHERE world_id=? AND receipt=?');
  this.receiptPrefix=this.db.prepare('SELECT receipt FROM receipts WHERE world_id=? AND receipt>=? AND receipt<? ORDER BY rowid LIMIT 1');
  if(owner?.formalWeatherPurpose?.accountKeyPem)this.#formalDualWeatherOwner=owner;
  }catch(error){this.db.close();throw error;}
 }
 private resourceBase(id:string): Resource[] | undefined {
  let base=this.resourceBases.get(id);
  if (!base) {
   const row=this.db.prepare('SELECT body FROM resource_bases WHERE world_id=?').get(id) as {body:Uint8Array}|undefined;
   if (row) {base=JSON.parse(gunzipSync(row.body).toString());this.resourceBases.set(id,base!);}
  }
  return base;
 }
 private readEvents(world:World, working:boolean):WorldEvent[]{
  if(!working){
   const records=this.db.prepare('SELECT body FROM events WHERE world_id=? ORDER BY rowid').all(world.id) as {body:string}[];
   return records.map(record=>JSON.parse(record.body));
  }
  // Ask the time and identity indexes directly; never deserialize the entire town chronicle on restart.
  type FactRow={seq:number;body:string};
  const recent=this.db.prepare('SELECT rowid AS seq,body FROM events WHERE world_id=? ORDER BY rowid DESC LIMIT ?')
    .all(world.id,recentFacts) as FactRow[];
  const forConversations=this.db.prepare('SELECT rowid AS seq,body FROM events WHERE world_id=? AND at>=?')
    .all(world.id,world.minute-conversationMinutes) as FactRow[];
  const remembered=this.db.prepare('SELECT rowid AS seq,body FROM events WHERE world_id=? AND id IN (SELECT value FROM json_each(?))')
    .all(world.id,JSON.stringify([...referencedFacts(world)])) as FactRow[];
  const bySequence=new Map([...recent,...forConversations,...remembered].map(row=>[row.seq,row]));
  return [...bySequence.values()].sort((a,b)=>a.seq-b.seq).map(record=>JSON.parse(record.body));
 }
 load(working=false):World|null {return this.readWorld(working,false);}
 loadForRuntime():World|null {return this.readWorld(true,true);}
 useIndexedReceipts(world:World):void {
  const id=world.id;
  attachReceiptHistory(world,{
   has:receipt=>!!this.exactReceipt.get(id,receipt),
   // Replacing the final colon with its next ASCII character bounds this literal prefix.
   first:prefix=>(this.receiptPrefix.get(id,prefix,prefix.slice(0,-1)+';') as {receipt:string}|undefined)?.receipt,
  });
 }
 private decodeWorldBody(body:unknown){
  return this.#privateDisposableSave&&this.#disposableAgedTransfer?
   decodeExactDisposableSavedWorld(body,this.db,this.#privateDisposableSave,this.#disposableAgedTransfer):
   this.#ordinaryG2DevelopmentOrigin&&this.#ordinaryG2V3?decodeExactOrdinaryDevelopmentV3World(body,this.db,this.#ordinaryG2DevelopmentOrigin,this.#ordinaryG2V3):
   decodeSavedWorld(body,!!this.mvpSpiritEffectFixture);
 }
 private readWorld(working:boolean,indexedReceipts:boolean):World|null {
  this.developerSpiritFixtureOwner?.assertOwned();
  this.assertDeveloperSpiritSeal();
  assertDisposableNativeAgedTransferStorage(this.db,!!this.#privateDisposableSave&&isDisposableNativeAgedTransferPin(this.#disposableAgedTransfer));
  if(this.developerSpiritFixtureOwner)rejectSealedAgedBirthOnGenericPath(this.db);
  // Unknown/reserved tables cannot be adopted by an already-open ordinary
  // writer either. The new private file remains blank until its initial CAS.
  if(!this.#ordinaryG2DevelopmentOrigin)inspectOrdinaryG2DevelopmentOrigin(this.db);
  const row=this.db.prepare('SELECT state FROM worlds ORDER BY rowid DESC LIMIT 1').get() as {state:string|Uint8Array}|undefined;
  if (!row) return null;
  const g2World=this.#ordinaryG2DevelopmentOrigin?inspectOrdinaryG2DevelopmentOrigin(this.db,this.#ordinaryG2DevelopmentOrigin,!!this.#ordinaryG2V3):null;
  if(g2World&&this.db.prepare('SELECT id FROM main.worlds LIMIT 2').all().length!==1)throw Error('ordinary_g2_development_world');
  const saved=this.decodeWorldBody(row.state) as unknown as World & {terrainKey?:string;resourceChanges:Array<[number,Resource]>;resourceCount:number;ledgerVersion?:1};
  if(g2World&&(saved.id!==g2World||saved.mode!=='validation'||Object.hasOwn(saved,'simulationOnly')||
   Object.hasOwn(saved,'mvpSeasonalModelVersion')||Object.hasOwn(saved.mvpClimate??{},'spiritEffects')||
   Object.hasOwn(saved.mvpClimate??{},'spiritFruitSettlement')))throw Error('ordinary_g2_development_world');
  if(g2World&&this.#ordinaryG2DevelopmentOrigin&&this.#ordinaryG2V3){
   const placed=readOrdinaryDevelopmentV3(this.db,this.#ordinaryG2DevelopmentOrigin,this.#ordinaryG2V3,saved as unknown as World);
   readOrdinaryDevelopmentDue(this.db,this.#ordinaryG2DevelopmentOrigin,this.#ordinaryG2V3,saved as unknown as World,placed?digestOrdinaryDue(placed.receipt):undefined);
  }
  if(!this.allowMvpClimate)rejectMvpClimateForModels(saved);
  if(saved.formalRainProvenance&&!this.allowFormalRainProvenance)throw Error('formal_rain_store_scope');
  if(!this.seasonalModel&&saved.mvpSeasonalModelVersion!==undefined)throw Error('seasonal_model_store_required');
  if(!saved.terrainKey){this.readFormalBerryArchive(saved);return saved;}
  const {terrainKey,resourceChanges,resourceCount,ledgerVersion,...world}=saved;
  const terrain=this.db.prepare('SELECT body FROM terrain WHERE hash=?').get(terrainKey) as {body:Uint8Array}|undefined;
  const base=this.resourceBase(world.id);
  if (!terrain || !base) throw new Error('missing_saved_landscape');
  world.map=JSON.parse(gunzipSync(terrain.body).toString());
  if(terrainRevision(world.map)!==terrainKey)throw new Error('saved_terrain_checksum_mismatch');
  this.terrainKeys.add(terrainKey);
  world.resources=structuredClone(base.slice(0,resourceCount));
  for(const [index,value] of resourceChanges) world.resources[index]=value;
  if(ledgerVersion===1){
   world.events=this.readEvents(world as World,working);
   if(indexedReceipts){
    world.processed=[];
    this.useIndexedReceipts(world as World);
   }else{
    const rows=this.db.prepare('SELECT receipt FROM receipts WHERE world_id=? ORDER BY rowid').all(world.id) as {receipt:string}[];
    world.processed=rows.map(row=>row.receipt);
   }
   this.separateLedgers.add(world.id);
  }
  this.readFormalBerryArchive(world as World);
  validateFrontierSeasons(world as World);
  validateRainwater(world as World);
  validateWetFootings(world as World);
  return world as World;
 }
 private encode(world:World):Buffer {
  if(world.mode!=='formal') return gzipSync(JSON.stringify(world),{level:1});
  const {map,resources,events:_events,processed:_receipts,...state}=world;
  const terrainKey=terrainRevision(map);
  if(!this.terrainKeys.has(terrainKey))
    this.db.prepare('INSERT OR IGNORE INTO terrain(hash,body) VALUES(?,?)').run(terrainKey,gzipSync(JSON.stringify(map)));
  // Capture precisely the JSON that can persist, once, before diffing. This
  // detaches nested extension data from caller-owned objects and ensures an
  // unchanged legacy field list cannot hide new/removed persistent fields.
  const resourceJson=JSON.stringify(resources);
  const persistedResources:Resource[]=JSON.parse(resourceJson);
  let base=this.resourceBase(world.id);
  if(!base) {
   this.db.prepare('INSERT INTO resource_bases(world_id,body) VALUES(?,?)').run(world.id,gzipSync(resourceJson));
   // Do not cache an uncommitted base: rollback must leave retry free to create
   // the base again. Existing caches were read from committed storage.
   base=persistedResources;
  }
  const resourceChanges:Array<[number,Resource]>=[];
  for(let i=0;i<persistedResources.length;i++){
   const r=persistedResources[i],b=base[i];
   // Object key order can conservatively add a redundant delta, never omit a
   // changed JSON value. Arrays retain their meaningful order. No field allowlist.
   if(!b||JSON.stringify(r)!==JSON.stringify(b))resourceChanges.push([i,r]);
  }
  return gzipSync(JSON.stringify({...state,ledgerVersion:1,terrainKey,resourceCount:persistedResources.length,resourceChanges}),{level:1});
 }
 /** Internal same-head read for formal shadow analysis; no external route. */
 readCommittedFormalRainHead(worldId:string,id:string){
  if(!this.allowFormalRainProvenance)return null;
  try{
   const w=this.load();
   if(!w||w.id!==worldId||w.mode!=='formal')return null;
   const found=w.formalRainProvenance?.closed.find(e=>e.episodeId===id);
   return found?{world:w,episode:structuredClone(found)}:null;
  }catch{return null;}
 }
 readCommittedFormalRainEpisode(worldId:string,id:string){
  return this.readCommittedFormalRainHead(worldId,id)?.episode??null;
 }
 seasonalLedger(world:World){if(!this.seasonalModel)throw Error('seasonal_model_store_required');return readSeasonalLedger(this.db,world,true);}
 private readFormalBerryArchive(w:World):readonly FormalBerryFixtureEffect[]{
  const owner=this.developerSpiritFixtureOwner;
  if(!owner?.formalApprovalKeyPem){
   if(Object.hasOwn(w,'formalBerryFixtureAnchor'))throw Error('formal_berry_fixture_requires_owner');
   return [];
  }
  owner.assertOwned();
  const rows=assertFormalBerryMirrorHeader(this.db,owner,w.id,w.formalBerryFixtureAnchor,w.revision,w.minute);
  if(rows.length&&!validateFormalBerryDetachedLedger(w,{schemaVersion:1,worldId:w.id,
   rainAdoptedMinute:w.formalRainProvenance?.adoptedMinute??-1,capacity:owner.capacity,drafts:rows.map(r=>r.receipt)}))
   throw Error('formal_berry_fixture_archive_lineage');
  return rows;
 }
 /** Read-only internal audit of the exact sealed fixture head. The same
  * SQLite snapshot is used for world, plan receipts and the effect archive. */
 readDeveloperFormalBerryFairness(worldId:string){
  const owner=this.developerSpiritFixtureOwner;
  if(!owner?.formalApprovalKeyPem)return {status:'unavailable',code:'not-a-sealed-formal-fixture'} as const;
  try{
   owner.assertOwned();this.db.exec('BEGIN');
   try{
    const world=this.readWorld(false,false);
    let shadow:ReturnType<typeof readFormalShadowRows>|undefined;
    if(world?.id===worldId&&owner.formalShadowKeyPem){
     try{shadow=readFormalShadowRows(this.db,owner,world);}catch{/* isolate unreadable independent G1 storage */}
    }
    const audit=world?.id===worldId?projectCommittedFormalBerryFairness(world,this.readFormalBerryArchive(world),shadow?.flatMap(r=>r.proposal?[r.proposal]:[])):
     {status:'unavailable',code:'no-matching-formal-head'} as const;
    this.db.exec('COMMIT');return audit;
   }catch(error){this.db.exec('ROLLBACK');throw error;}
  }catch{return {status:'unavailable',code:'invalid-formal-custody'} as const;}
 }
 /** Separate reviewed closed-rain projection, not a G2 signing route. */
 formalShadowPermissionScope():string|null{
  const owner=this.developerSpiritFixtureOwner;
  if(!owner?.formalShadowKeyPem)return null;
  owner.assertOwned();this.assertDeveloperSpiritSeal();return formalShadowScope(owner);
 }
 readDeveloperFormalShadowProposals(worldId:string){
  const owner=this.developerSpiritFixtureOwner;
  if(!owner?.formalShadowKeyPem)return {status:'disabled'} as const;
  try{
   owner.assertOwned();this.db.exec('BEGIN');
   try{
    const w=this.readWorld(false,false);
    if(!w||w.id!==worldId){this.db.exec('COMMIT');return {status:'unavailable'} as const;}
    const rows=readFormalShadowRows(this.db,owner,w),current=rows.at(-1)?.permission.terms;
    const proposals=rows.flatMap(row=>{
     const p=row.proposal;if(!p)return [];
     const permissionCurrent=p.permissionVersion===current?.version&&current.decision==='allow'&&w.minute<p.expiresAt&&
      !w.clock.paused&&w.weather==='sun'&&!w.formalRainProvenance?.open&&w.formalRainProvenance?.closed.at(-1)?.episodeId===p.episodeId;
     return [{proposal:p,permissionCurrent,
      approvalBasisDigest:permissionCurrent&&p.atRevision===w.revision&&p.atMinute===w.minute?formalShadowApprovalBasis(row):null}];
    });
    this.db.exec('COMMIT');return {status:'ready' as const,proposals};
   }catch(error){this.db.exec('ROLLBACK');throw error;}
  }catch{return {status:'unavailable'} as const;}
 }
 readDeveloperFormalDueIntent(worldId:string,id:string){
  const owner=this.developerSpiritFixtureOwner;
  if(!owner?.formalShadowKeyPem)return {status:'disabled'} as const;
  try{
   owner.assertOwned();this.db.exec('BEGIN');
   try{
    const w=this.readWorld(false,false);
    if(!w||w.id!==worldId){this.db.exec('COMMIT');return {status:'unavailable'} as const;}
    const shadow=readFormalShadowRows(this.db,owner,w),row=readFormalDueRows(this.db,w,shadow).find(r=>r.intent.id===id);
    const result=row?{status:formalDueCurrent(w,row.intent,shadow.at(-1),this.readFormalBerryArchive(w)),
     intent:row.intent,lastCheckpoint:row.checkpoint}:{status:'unavailable'} as const;
    this.db.exec('COMMIT');return result;
   }catch(error){this.db.exec('ROLLBACK');throw error;}
  }catch{return {status:'unavailable'} as const;}
 }
 /** Explicit private resident projection; reads only committed ground. */
 readDeveloperFormalBerryDiscovery(worldId:string,residentId:string){
  const owner=this.developerSpiritFixtureOwner;
  if(!owner?.formalApprovalKeyPem||typeof residentId!=='string'||residentId.length>200)return [];
  try{
   const world=this.readWorld(false,false);
   if(!world||world.id!==worldId)return [];
   return projectDeveloperFormalBerryDiscovery(world,this.readFormalBerryArchive(world),residentId);
  }catch{return [];}
 }
 formalBerryFixtureApprovalScope():string|null {
  const owner=this.developerSpiritFixtureOwner;
  if(!owner?.formalApprovalKeyPem)return null;
  owner.assertOwned();this.assertDeveloperSpiritSeal();return formalBerryFixtureScope(owner);
 }
 private assertWritable(world:World,privateEating?:Eating):void {
  if(this.#privateDisposableSave&&(world.mode!=='validation'||!world.id.startsWith('godot-mvp-')))throw Error('disposable_native_rules_store_scope');
  this.developerSpiritFixtureOwner?.assertOwned();
  if(this.developerSpiritFixtureOwner?.rulesSpeechWorldId&&world.id!==this.developerSpiritFixtureOwner.rulesSpeechWorldId)
   throw Error('mvp_rules_private_speech_world');
  if(this.developerSpiritFixtureOwner?.rulesMealWorldId&&world.id!==this.developerSpiritFixtureOwner.rulesMealWorldId)
   throw Error('mvp_rules_private_meal_world');
  if(privateEating&&this.#privateDisposableSave&&this.#disposableAgedTransfer)
   assertStagedDisposableEatingCompatibility(world,privateEating);
  else assertWorldCompatibility(world,!!this.mvpSpiritEffectFixture);
  if(this.formalAppointmentChoiceCustody&&world.mode!=='formal')throw Error('formal_appointment_choice_custody_scope');
  if(this.formalAddressedSpeechCustody&&world.mode!=='formal')throw Error('formal_addressed_speech_scope');
  if(this.nativeRulesFruitRenewal&&(world.mode!=='validation'||world.id!==this.nativeRulesFruitRenewal.worldId||
     world.mvpClimate?.spiritEffects||world.mvpClimate?.spiritFruitSettlement))
   throw Error('rules_native_renewal_world_scope');
  if(Object.hasOwn(world,'formalBerryFixtureAnchor')&&!this.developerSpiritFixtureOwner?.formalApprovalKeyPem)
   throw Error('formal_berry_fixture_requires_owner');
  if(this.developerSpiritFixtureOwner){
   const weatherOnly=this.developerSpiritFixtureOwner.formalWeatherPurpose;
   if(weatherOnly&&(world.id!==weatherOnly.worldId||Object.hasOwn(world,'simulationOnly')))throw Error('formal_weather_preparation_world_scope');
   if(this.developerSpiritFixtureOwner.formalApprovalKeyPem||weatherOnly){
    if(world.mode!=='formal'||!/^valley-formal-[A-Za-z0-9_-]{1,180}$/.test(world.id)||world.mvpClimate)
     throw Error('formal_berry_fixture_invalid_world');
   }else if(world.mode!=='validation'||!world.id.startsWith('godot-mvp-')||!world.mvpClimate?.rainProvenance)
    throw Error('mvp_spirit_fixture_invalid_world');
  }
  if(!this.allowMvpClimate)rejectMvpClimateForModels(world);
  if(world.formalRainProvenance&&!this.allowFormalRainProvenance)throw Error('formal_rain_store_scope');
  if(!this.seasonalModel&&world.mvpSeasonalModelVersion!==undefined)throw Error('seasonal_model_store_required');
 }
 commit(world:World,previousRevision:number|null,appended?:AppendedHistory,seasonalLedger?:SeasonalLedger):void{
  validateFrontierSeasons(world);
  validateRainwater(world);
  validateWetFootings(world);
  this.commitTransaction(world,previousRevision,appended,seasonalLedger);
 }
 readOrdinaryNativeShelterAtHead(world:World){
  if(!this.#ordinaryNativeShelter)return null;
  try{
   this.db.exec('BEGIN');
   try{return this.#ordinaryNativeShelter.latest(this.db,world);}
   finally{this.db.exec('ROLLBACK');}
  }catch{return null;}
 }
 readOrdinaryNativeSpeechAtHead(world:World,eventId:string){
  if(!this.#ordinaryNativeSpeech)return null;
  try{
   this.db.exec('BEGIN');
   try{return this.#ordinaryNativeSpeech.readAtHead(this.db,world,eventId);}
   finally{this.db.exec('ROLLBACK');}
  }catch{return null;}
 }
 readOrdinaryNativeMealAtHead(world:World,eventId:string){
  if(!this.#ordinaryNativeMeal)return null;
  try{
   this.db.exec('BEGIN');
   try{return this.#ordinaryNativeMeal.readAtHead(this.db,world,eventId);}
   finally{this.db.exec('ROLLBACK');}
  }catch{return null;}
 }
 readCommittedMvpAddressedSpeech(worldId:string,eventId:string):ValleySpiritLifeReceipt|null{
  if(this.developerSpiritFixtureOwner)rejectSealedAgedBirthOnGenericPath(this.db);
  return this.allowMvpClimate&&!this.seasonalModel?readValleySpiritSpeechCustody(this.db,worldId,eventId):null;
 }
 verifyCommittedMvpAddressedSpeech(receipt:Readonly<ValleySpiritLifeReceipt>):boolean{
  if(this.developerSpiritFixtureOwner)rejectSealedAgedBirthOnGenericPath(this.db);
  return this.allowMvpClimate&&!this.seasonalModel&&verifyValleySpiritSpeechCustody(this.db,receipt);
 }
 readCommittedFormalAddressedSpeech(worldId:string,eventId:string){
  if(!this.formalAddressedSpeechCustody)return null;
  this.db.exec('BEGIN');
  try{return readFormalAddressedSpeech(this.db,worldId,eventId);}
  finally{this.db.exec('ROLLBACK');}
 }
 readCommittedFormalAppointmentChoice(worldId:string,eventId:string){
  if(!this.formalAppointmentChoiceCustody)return null;
  this.db.exec('BEGIN');
  try{return readFormalAppointmentChoice(this.db,worldId,eventId);}
  finally{this.db.exec('ROLLBACK');}
 }
 readCommittedFormalArrival(worldId:string,eventId:string):ValleySpiritFormalArrivalReceipt|null{
  return !this.allowMvpClimate&&!this.seasonalModel?readValleySpiritFormalArrivalCustody(this.db,worldId,eventId):null;
 }
 verifyCommittedFormalArrival(receipt:Readonly<ValleySpiritFormalArrivalReceipt>):boolean{
  return !this.allowMvpClimate&&!this.seasonalModel&&verifyValleySpiritFormalArrivalCustody(this.db,receipt);
 }
 readOrdinaryFreshGenesisCheckpoint(pin:OrdinaryFreshGenesisLease){
  if(pin!==this.#ordinaryFreshGenesis||this.db.isTransaction)throw Error('ordinary_fresh_genesis_not_owner');
  return readInitialOrdinaryFreshGenesis(this.db,pin);
 }
 private commitTransaction(world:World,previousRevision:number|null,appended?:AppendedHistory,seasonalLedger?:SeasonalLedger,
  proof?:AddressedSpeechObservation,mealWitnesses?:readonly ValleySpiritMvpMealWitness[],disposableSpeech=false):readonly ValleySpiritLifeReceipt[]{
  if(!this.#disposableAgedTransfer)this.assertWritable(world);
  let speech:readonly ValleySpiritLifeReceipt[];
  this.db.exec('BEGIN IMMEDIATE');
  try{
   if(this.#ordinaryFreshGenesis)assertInitialOrdinaryFreshGenesisCommit(this.db,this.#ordinaryFreshGenesis,world,previousRevision);
   let lifecycle;
   if(this.#privateDisposableSave&&hasDisposableNativeAgedTransfer(this.db)){
    const before=this.readWorld(false,false),pin=this.#disposableAgedTransfer;
    const native=before?readAtomicNativeRulesRenewal(before,world):null;
    if(!before||!pin||before.revision!==previousRevision||!native)
     throw Error('disposable_native_aged_transfer_native_minute');
    const entry=readDisposableNativeAgedTransfer(this.db,this.#privateDisposableSave,pin,before);
    if(!entry)throw Error('disposable_native_aged_transfer_missing');
    // A revoked weather provenance grant stops external readback; it
    // cannot make an already committed physical lot invisible to residents.
    lifecycle=advanceDisposableNativeAgedSourceFlow(
     advanceDisposableNativeAgedTransfer(entry,before,world,native.groundObserved,native.groundPickup,native.agedEatingScope,native.agedEaten,native.agedApproach),
     before,world,native.flow);
   }
   if(this.#disposableAgedTransfer)this.assertWritable(world,lifecycle?.eating);
   speech=this.writeDraftWithCustody(world,previousRevision,appended,seasonalLedger,proof,
    !!this.developerSpiritFixtureOwner?.rulesSpeechWorldId||disposableSpeech,mealWitnesses,disposableSpeech);
   if(disposableSpeech)appendDisposableNativeSpeech(this.db,this.#privateDisposableSave!,world,speech);
   if(lifecycle&&this.#privateDisposableSave&&this.#disposableAgedTransfer){
    writeDisposableNativeAgedTransfer(this.db,this.#privateDisposableSave,lifecycle,false);
    readDisposableNativeAgedTransfer(this.db,this.#privateDisposableSave,this.#disposableAgedTransfer,world);
   }
   if(this.#privateDisposableSave&&readDisposableRulesSaveMarker(this.db,this.#privateDisposableSave)!==world.id)throw Error('save_disposable_rules_marker');
   if(this.#ordinaryFreshGenesis)recordInitialOrdinaryFreshGenesis(this.db,this.#ordinaryFreshGenesis);
   this.db.exec('COMMIT');
  }catch(error){this.db.exec('ROLLBACK');throw error;}
  forgetFormalRainStep(world);
  if(world.mode==='formal'){this.terrainKeys.add(terrainRevision(world.map));this.separateLedgers.add(world.id);}
  return speech;
 }
 /** Same write and receipt custody for normal and sealed-internal transactions. */
 private writeDraftWithCustody(world:World,previousRevision:number|null,appended?:AppendedHistory,seasonalLedger?:SeasonalLedger,
  proof?:AddressedSpeechObservation,strict=false,mealWitnesses?:readonly ValleySpiritMvpMealWitness[],disposableSpeech=false):readonly ValleySpiritLifeReceipt[]{
  const previous=this.writeCommit(world,previousRevision,appended,seasonalLedger);
  const nativeRenewal=this.nativeRulesFruitRenewal;
  if(nativeRenewal&&previous&&world.id===nativeRenewal.worldId){
   const marker=readAtomicNativeRulesRenewal(previous,world);
   const renewal=marker?.renewal.filter(w=>w.sourceId===nativeRenewal.sourceId)??[];
   const flow=nativeRenewal.lotShelfLifeGameMinutes?marker?.flow:null;
   if(flow||!nativeRenewal.lotShelfLifeGameMinutes&&renewal.length===1){
    this.db.exec('SAVEPOINT optional_native_rules_fruit_renewal');
    try{
     if(flow)advanceRulesNativeFruitLot(this.db,nativeRenewal,previous,world,flow);
     else appendRulesNativeFruitRenewal(this.db,nativeRenewal,previous,world,renewal[0]);
     this.db.exec('RELEASE optional_native_rules_fruit_renewal');
    }catch{
     this.db.exec('ROLLBACK TO optional_native_rules_fruit_renewal');
     this.db.exec('RELEASE optional_native_rules_fruit_renewal');
     if(this.#disposableAgedTransfer)throw Error('disposable_native_aged_renewal_custody');
    }
   }
  }

  if(this.nativeMultiFruit&&previous){
   const flow=readAtomicNativeRulesRenewal(previous,world)?.flow;
   if(flow){
    this.db.exec('SAVEPOINT optional_native_rules_multi_fruit');
    try{
     this.nativeMultiFruit.append(this.db,previous,world,flow);
     this.db.exec('RELEASE optional_native_rules_multi_fruit');
    }catch{
     this.db.exec('ROLLBACK TO optional_native_rules_multi_fruit');
     this.db.exec('RELEASE optional_native_rules_multi_fruit');
     this.nativeMultiFruit.isolate();
    }
   }
  }

  if(this.nativeEmptyGround){
   if(!previous)throw Error('ordinary_native_empty_ground_existing_save_required');
   const {owner,pin}=this.nativeEmptyGround;
   advanceOrdinaryNativeEmptyGround(this.db,owner,pin,previous,world,!!readAtomicNativeRulesRenewal(previous,world));
  }

  if(this.#ordinaryNativeShelter&&previous){
   const entries=readAtomicNativeShelterEntries(previous,world);
   if(entries?.length){
    this.db.exec('SAVEPOINT optional_ordinary_native_shelter');
    try{
     this.#ordinaryNativeShelter.append(this.db,previous,world,entries);
     this.db.exec('RELEASE optional_ordinary_native_shelter');
    }catch{
     this.db.exec('ROLLBACK TO optional_ordinary_native_shelter');
     this.db.exec('RELEASE optional_ordinary_native_shelter');
     this.#ordinaryNativeShelter.isolate();
    }
   }
  }
  if(this.#ordinaryNativeMeal&&mealWitnesses){
   this.db.exec('SAVEPOINT optional_ordinary_native_meal');
   try{
    const before=new Set(previous?.events.map(e=>e.id)??[]);
    const expected=new Set(world.events.filter(e=>!before.has(e.id)&&readMvpMealFact(e.mvpMeal)?.kind==='ate').map(e=>e.id));
    if(mealWitnesses.length!==expected.size||new Set(mealWitnesses.map(r=>r.eventId)).size!==mealWitnesses.length||
     mealWitnesses.some(r=>!expected.has(r.eventId))||expected.size&&(!previous||!isAtomicNativeMealMinute(previous,world)))
     throw Error('ordinary_native_meal_missing_proof');
    this.#ordinaryNativeMeal.append(this.db,world,mealWitnesses);
    this.db.exec('RELEASE optional_ordinary_native_meal');
   }catch{
    this.db.exec('ROLLBACK TO optional_ordinary_native_meal');
    this.db.exec('RELEASE optional_ordinary_native_meal');
    this.#ordinaryNativeMeal.isolate();
   }
  }
  if(this.developerSpiritFixtureOwner?.rulesMealWorldId){
   const prior=new Set(previous?.events.map(e=>e.id)??[]), expected=new Set(world.events.filter(e=>
    !prior.has(e.id)&&readMvpMealFact(e.mvpMeal)?.kind==='ate').map(e=>e.id));
   const witnesses=mealWitnesses??[];
   if(witnesses.length!==expected.size||new Set(witnesses.map(r=>r.eventId)).size!==witnesses.length||
      witnesses.some(r=>!expected.has(r.eventId)))throw Error('mvp_private_meal_witness_missing');
   if(expected.size){
    if(!previous||!isAtomicNativeMealMinute(previous,world))throw Error('mvp_private_meal_native_minute_required');
    const rows=appendNativeMvpMealCustodyV2(this.db,world,witnesses);
    if(rows.size!==expected.size||[...expected].some(id=>{
     const verified=readNativeMvpMealV2Receipt(this.db,world.id,id);
     return !verified||verified.receiptId!==rows.get(id)?.receiptId;
    }))throw Error('mvp_private_meal_custody_unconfirmed');
   }
  }

  if(this.nativeWeatherCredit&&previousRevision!==null&&world.mode==='validation'){
   this.developerSpiritFixtureOwner!.assertOwned();
   if(this.developerSpiritFixtureOwner!.rulesWeatherAccountScope!==undefined&&previous&&
      nativeWeatherHourTransition(previous.minute,world.minute)&&!isSameSaveNativeWeatherMinute(previous,world))
    throw Error('mvp_same_save_native_weather_proof_required');
   this.db.exec('SAVEPOINT optional_native_weather_credit');
   try{
    appendNativeWeatherCredit(this.db,previous,world,previousRevision,this.developerSpiritFixtureOwner!.rulesWeatherHourCredit===true);
    this.db.exec('RELEASE optional_native_weather_credit');
   }catch{
    this.db.exec('ROLLBACK TO optional_native_weather_credit');
    this.db.exec('RELEASE optional_native_weather_credit');
    if(strict)throw Error('mvp_adjacent_weather_custody_unavailable');
   }
  }
  // Only this purpose-pinned runtime demands speech custody for every new
  // native addressed event. Group, ecological and unreceived speech are not
  // inferred from text or broad conversation category.
  const speechStrict=strict&&(!!this.developerSpiritFixtureOwner?.rulesSpeechWorldId||disposableSpeech);
  const addressedIds=new Set<string>();
  if(speechStrict){
   const priorIds=new Set(previous?.events.map(e=>e.id)??[]);
   for(const e of world.events){
    if(!priorIds.has(e.id)&&e.kind==='conversation'&&e.conversationId?.startsWith(`conversation-${world.id}-`)&&
       e.actors.length===2&&e.witnesses?.length===1&&e.witnesses[0]===e.actors[0])addressedIds.add(e.id);
   }
   const expected=proof?.receipts??[];
   if(expected.length!==addressedIds.size||new Set(expected.map(r=>r.eventId)).size!==expected.length||
      expected.some(r=>!addressedIds.has(r.eventId)))throw Error('mvp_rules_private_speech_proof_missing');
  }
  let speech:readonly ValleySpiritLifeReceipt[]=[];
  if(this.#ordinaryNativeSpeech&&previous&&proof?.receipts.length){
   this.db.exec('SAVEPOINT optional_ordinary_native_speech');
   try{
    if(!isAtomicNativeAddressedSpeechMinute(previous,world,proof))throw Error('ordinary_native_speech_missing_commit_proof');
    this.#ordinaryNativeSpeech.append(this.db,previous,world,proof);
    this.db.exec('RELEASE optional_ordinary_native_speech');
   }catch{
    this.db.exec('ROLLBACK TO optional_ordinary_native_speech');
    this.db.exec('RELEASE optional_ordinary_native_speech');
    this.#ordinaryNativeSpeech.isolate();
   }
  }else if(!this.#ordinaryNativeSpeech&&Array.isArray(proof?.receipts)&&proof.receipts.length){
   this.db.exec('SAVEPOINT optional_speech_custody');
   try{
    speech=appendValleySpiritSpeechCustody(this.db,world,previousRevision,proof);
    this.db.exec('RELEASE optional_speech_custody');
   }catch{
    // Unknown optional custody must not corrupt or block the world log.
    this.db.exec('ROLLBACK TO optional_speech_custody');
    this.db.exec('RELEASE optional_speech_custody');
    if(strict)throw Error('mvp_adjacent_speech_custody_unavailable');
    speech=[];
   }
  }
  if(speechStrict){
   const written=new Set(speech.map(r=>r.receiptId));
   if(speech.length!==addressedIds.size||written.size!==speech.length||[...addressedIds].some(eventId=>{
    const receipt=readValleySpiritSpeechCustody(this.db,world.id,eventId);
    return !receipt||!written.has(receipt.receiptId);
   }))throw Error('mvp_rules_private_speech_custody_unconfirmed');
  }
  if(!this.allowMvpClimate&&!this.seasonalModel&&world.mode==='formal'&&appended?.events.some(e=>Object.hasOwn(e,'socialAppointmentArrival'))){
   this.db.exec('SAVEPOINT optional_formal_arrival_custody');
   try{
    appendValleySpiritFormalArrivalCustody(this.db,world,previousRevision,appended.events);
    this.db.exec('RELEASE optional_formal_arrival_custody');
   }catch{
    this.db.exec('ROLLBACK TO optional_formal_arrival_custody');
    this.db.exec('RELEASE optional_formal_arrival_custody');
   }
  }
  if(this.formalAppointmentChoiceCustody&&world.mode==='formal'&&previousRevision!==null&&
   appended?.events.some(e=>nativeFormalAppointmentChoice(world,e))){
   this.db.exec('SAVEPOINT optional_formal_choice_custody');
   try{
    appendFormalAppointmentChoices(this.db,world,previousRevision,appended.events);
    this.db.exec('RELEASE optional_formal_choice_custody');
   }catch{
    this.db.exec('ROLLBACK TO optional_formal_choice_custody');
    this.db.exec('RELEASE optional_formal_choice_custody');
   }
  }
  if(this.formalAddressedSpeechCustody&&previous&&world.mode==='formal'&&appended?.events.some(e=>formalAddressedSpeechProof(world,e))){
   this.db.exec('SAVEPOINT optional_formal_speech_custody');
   try{
    appendFormalAddressedSpeech(this.db,world,previous,appended.events);
    this.db.exec('RELEASE optional_formal_speech_custody');
   }catch{
    this.db.exec('ROLLBACK TO optional_formal_speech_custody');
    this.db.exec('RELEASE optional_formal_speech_custody');
   }
  }
  return speech;
 }
 /** Sealed-only audit, no publication and no active resident knowledge.
  * A stable private sidecar under the same owner is not a cross-file ACID
  * snapshot or proof of historically complete/signed proposal coverage. */
 readDeveloperMvpFruitFairness(worldId:string){
  if(!this.developerSpiritFixtureOwner||this.developerSpiritFixtureOwner.formalApprovalKeyPem)return {status:'unavailable',code:'not-a-sealed-mvp-fixture'} as const;
  try{
   const port=this.developerMvpSpiritShadowReadPort()!;
   this.db.exec('BEGIN');
   try{
    const w=this.readWorld(false,false);
    if(!w||w.id!==worldId){this.db.exec('COMMIT');return {status:'unavailable',code:'no-matching-mvp-head'} as const;}
    assertDeveloperMvpEffectArchive(this.db,w);
    let proposals=null;
    try{
     proposals=new ValleySpiritShadowQueue(port.database,w.id,port.assertOwned)
      .readPrivateProposalDirections(Number(minuteToClimateUs(w.minute)));
    }catch{/* a missing or unreadable separate queue does not undo actual receipts */}
    const result=projectSealedMvpFairness(w,proposals);
    this.db.exec('COMMIT');return result;
   }catch(error){this.db.exec('ROLLBACK');throw error;}
  }catch{return {status:'unavailable',code:'invalid-mvp-custody'} as const;}
 }
 /** Internal read-only seam. Memory fixtures and ordinary/production saves
  * cannot attest an installed private shadow capability. */
 developerMvpSpiritShadowReadPort(){
  const owner=this.developerSpiritFixtureOwner;
  if(!isDeveloperMvpSpiritFixtureOwner(owner)||owner.formalApprovalKeyPem)return null;
  const assertOwned=()=>{owner.assertOwned();this.assertDeveloperSpiritSeal();};
  assertOwned();
  return Object.freeze({
   database:owner.database,scopeId:createHash('sha256').update(owner.seal).digest('hex'),capacity:Object.freeze({...owner.capacity}),assertOwned,
   readHead:()=>{assertOwned();return this.readWorld(false,false);},
  });
 }
 hasMvpSpiritEffectFixture():boolean{return this.mvpSpiritEffectFixture!==undefined;}
 readDeveloperMvpFruitSourceCredit(worldId:string){
  const owner=this.developerSpiritFixtureOwner;
  if(!owner||owner.formalApprovalKeyPem)return null;
  owner.assertOwned();this.assertDeveloperSpiritSeal();this.db.exec('BEGIN');
  try{
   const w=this.readWorld(false,false);
   const result=w&&w.id===worldId?readCurrentSealedMvpSourceCredit(this.db,owner.seal,w):null;
   this.db.exec('COMMIT');return result;
  }catch(error){this.db.exec('ROLLBACK');throw error;}
 }
 /** A read of the canonical signing input or verification of detached age
  * metadata. Neither result authorizes any effect or modifies the world. */
 readDeveloperMvpFruitSourceAge(worldId:string,proof?:unknown){
  const owner=this.developerSpiritFixtureOwner;
  if(!owner?.sourceAge||owner.formalApprovalKeyPem)return null;
  owner.assertOwned();this.assertDeveloperSpiritSeal();this.db.exec('BEGIN');
  try{
   const w=this.readWorld(false,false);
   const credit=w&&w.id===worldId?readCurrentSealedMvpSourceCommitment(this.db,owner.seal,w):null;
   const terms=credit?makeSealedMvpSourceAgeTerms(credit.worldId,credit.creditId,credit.bornUs,owner.sourceAge.policy):null;
   const result=terms?(proof===undefined?{status:'signing-input' as const,terms}:
    verifySealedMvpSourceAge(owner.sourceAge.keyPem,terms,proof)?{status:'verified-age-metadata' as const,terms}:null):null;
   this.db.exec('COMMIT');return result;
  }catch(error){this.db.exec('ROLLBACK');throw error;}
 }
 /** Separate, exact G1 advisory snapshot; it never verifies a caller
  * supplied assessment digest or upgrades legacy signature-only terms. */
 readDeveloperMvpAgedG1Basis(worldId:string,proposalId:string,ageProof:unknown){
  const owner=this.developerSpiritFixtureOwner;
  if(!owner?.sourceAge||!owner.agedPlacementKeyPem||owner.formalApprovalKeyPem)return null;
  try{
   const proof=structuredClone(ageProof);
   owner.assertOwned();this.assertDeveloperSpiritSeal();this.db.exec('BEGIN');
   try{
    const w=this.readWorld(false,false);
    if(!w||w.id!==worldId){this.db.exec('COMMIT');return null;}
    assertDeveloperMvpEffectArchive(this.db,w);
    const result=buildSealedMvpAgedG1Basis(this.db,owner,w,proposalId,proof);
    this.db.exec('COMMIT');return result;
   }catch(error){this.db.exec('ROLLBACK');throw error;}
  }catch{return null;}
 }
 private checkedAgedG1ReviewEpoch(seal:string){
  if(this.agedG1EpochIsolated)throw Error('aged_g1_review_epoch_isolated');
  const epoch=readAgedG1ReviewEpoch(this.db,seal);
  if(this.agedG1ObservedEpoch!==undefined&&epoch<this.agedG1ObservedEpoch){
   this.agedG1EpochIsolated=true;
   throw Error('aged_g1_review_epoch_rewound_on_open_handle');
  }
  return epoch;
 }
 /** Reviewer-only signature, re-derived from current independently
  * verified age, rain, candidate and live grant inside one owned snapshot. */
 readDeveloperMvpAgedG1Review(worldId:string,proposalId:string,ageProof:unknown,review?:unknown){
  const owner=this.developerSpiritFixtureOwner,key=owner?.agedG1ReviewerKeyPem;
  if(!owner||!key)return null;
  try{
   const age=structuredClone(ageProof),signed=structuredClone(review);
   owner.assertOwned();this.db.exec('BEGIN');
   try{
    const w=this.readWorld(false,false);
    if(!w||w.id!==worldId){this.db.exec('COMMIT');return null;}
    assertDeveloperMvpEffectArchive(this.db,w);
    const basis=buildSealedMvpAgedG1Basis(this.db,owner,w,proposalId,age);
    const epoch=this.checkedAgedG1ReviewEpoch(owner.seal);
    const terms=basis?agedG1ReviewTerms(basis,epoch):null;
    const result=!terms?null:signed===undefined?{status:'review-signing-input' as const,terms,executionAuthorized:false as const}:
     verifiesAgedG1Review(key,terms,signed)?{status:'review-verified' as const,terms,executionAuthorized:false as const}:null;
    this.db.exec('COMMIT');this.agedG1ObservedEpoch=epoch;return result;
   }catch(error){this.db.exec('ROLLBACK');throw error;}
  }catch{return null;}
 }
 private deriveAgedBirthTerms(owner:DeveloperMvpSpiritFixtureOwner,w:World,proposalId:string,age:unknown,g1:unknown,
  request:unknown,epoch:number){
  const effects=w.mvpClimate?.spiritEffects,settlement=w.mvpClimate?.spiritFruitSettlement;
  const basis=effects?.version===1&&effects.applied.length===0&&effects.ground.items.length===0&&
   settlement&&settlement.discoveries.length===0&&settlement.pickups.length===0?
    buildSealedMvpAgedG1Basis(this.db,owner,w,proposalId,age):null;
  return basis&&verifiesAgedG1Review(owner.agedG1ReviewerKeyPem!,agedG1ReviewTerms(basis,epoch),g1)?
   makeAgedBirthReviewTerms(basis,epoch,g1,request):null;
 }
 /** Explicit private opt-in only. Sign again in the distinct execution
  * domain; a birth review signature can never authorize a write. */
 readDeveloperMvpAgedBirthExecutionTerms(worldId:string,proposalId:string,ageProof:unknown,g1Proof:unknown,request:unknown){
  const owner=this.developerSpiritFixtureOwner;
  if(!this.sealedAgedBirthExecution||!owner)return null;
  try{
   const input=structuredClone({ageProof,g1Proof,request});
   owner.assertOwned();this.assertDeveloperSpiritSeal();this.db.exec('BEGIN');
   try{
    assertAgedBirthSqlAuthority(this.db);
    const w=this.readWorld(false,false),epoch=this.checkedAgedG1ReviewEpoch(owner.seal);
    if(w&&w.id===worldId)assertDeveloperMvpEffectArchive(this.db,w);
    const terms=w?.id===worldId?this.deriveAgedBirthTerms(owner,w,proposalId,input.ageProof,input.g1Proof,input.request,epoch):null;
    this.db.exec('COMMIT');this.agedG1ObservedEpoch=epoch;
    return terms?{status:'execution-signing-input' as const,terms:makeAgedBirthExecutionTerms(terms)}:null;
   }catch(error){this.db.exec('ROLLBACK');throw error;}
  }catch{return null;}
 }
 /** Triple-key review of one exact sealed candidate, still non-executable.
  * The genuine age, current permission, assessment and reviewer epoch are
  * revalidated from the same read snapshot; no ground schema is adopted. */
 readDeveloperMvpAgedBirthReview(worldId:string,proposalId:string,ageProof:unknown,g1Proof:unknown,request:unknown,review?:unknown){
  const owner=this.developerSpiritFixtureOwner;
  if(!owner?.agedG1ReviewerKeyPem||!owner.agedPlacementKeyPem||!owner.sourceAge||owner.formalApprovalKeyPem)return null;
  try{
   const input=structuredClone({ageProof,g1Proof,request,review});
   owner.assertOwned();this.assertDeveloperSpiritSeal();this.db.exec('BEGIN');
   try{
    const w=this.readWorld(false,false);
    if(!w||w.id!==worldId){this.db.exec('COMMIT');return null;}
    assertDeveloperMvpEffectArchive(this.db,w);
    const effects=w.mvpClimate?.spiritEffects,settlement=w.mvpClimate?.spiritFruitSettlement;
    const basis=effects?.version===1&&effects.applied.length===0&&effects.ground.items.length===0&&
     settlement&&settlement.discoveries.length===0&&settlement.pickups.length===0?
      buildSealedMvpAgedG1Basis(this.db,owner,w,proposalId,input.ageProof):null;
    const epoch=this.checkedAgedG1ReviewEpoch(owner.seal);
    const terms=basis&&verifiesAgedG1Review(owner.agedG1ReviewerKeyPem,agedG1ReviewTerms(basis,epoch),input.g1Proof)?
     makeAgedBirthReviewTerms(basis,epoch,input.g1Proof,input.request):null;
    const result=!terms?null:input.review===undefined?{status:'birth-review-signing-input' as const,terms,executionAuthorized:false as const}:
     verifiesAgedBirthReview(owner.agedPlacementKeyPem,terms,input.review)?
      {status:'birth-review-verified' as const,terms,executionAuthorized:false as const}:null;
    this.db.exec('COMMIT');this.agedG1ObservedEpoch=epoch;return result;
   }catch(error){this.db.exec('ROLLBACK');throw error;}
  }catch{return null;}
 }
 /** Canonical custody handoff only. The assessment digest is caller-carried
  * and strictly unverified until an aged G1 authority is implemented. */
 readDeveloperMvpAgedPlacementTerms(
  worldId:string,request:Readonly<{rainEventId:string;target:{x:number;y:number};proposalId:string;approvalId:string;
   claimedAssessmentDigest:string;firstUs:string;untilUs:string}>,ageProof:unknown,encodingProof?:unknown,
 ){
  const owner=this.developerSpiritFixtureOwner;
  if(!owner?.sourceAge||!owner.agedPlacementKeyPem||owner.formalApprovalKeyPem)return null;
  owner.assertOwned();this.assertDeveloperSpiritSeal();this.db.exec('BEGIN');
  try{
   const w=this.readWorld(false,false);
   const result=(()=>{
    if(!w||w.id!==worldId||w.clock.paused||!w.mvpClimate)return null;
    assertDeveloperMvpEffectArchive(this.db,w);
    const credit=readCurrentSealedMvpSourceCommitment(this.db,owner.seal,w);
    const age=credit&&makeSealedMvpSourceAgeTerms(worldId,credit.creditId,credit.bornUs,owner.sourceAge!.policy);
    if(!credit||!age||!verifySealedMvpSourceAge(owner.sourceAge!.keyPem,age,ageProof))return null;
    const rain=resolveMvpRainEpisode(w,request.rainEventId),ground=projectMvpSpiritActiveGround(w);
    const placement=ground&&inspectMvpGroundFruitPlacement(w,ground,credit.sourceId,request.target,owner.capacity);
    if(!rain||!placement)return null;
    const sourceInstanceId=placement.source.resourceInstanceId;
    const terms=makeSealedAgedPlacementTerms({
     fixtureScopeId:sealedAgedPlacementScope(owner.seal),worldId,worldRevision:w.revision,atUs:w.mvpClimate.lastUs,
     creditId:credit.creditId,ageTermsDigest:sealedAgedPlacementAgeDigest(age),bornUs:age.bornUs,expiresUs:age.expiresUs,
     sourceId:credit.sourceId,sourceInstanceId,rainEventId:rain.rainEventId,targetId:placement.target.id,
     proposalId:request.proposalId,opportunityId:valleySpiritFruitFallOpportunityId(worldId,rain.rainEventId,sourceInstanceId),
     approvalId:request.approvalId,claimedAssessmentDigest:request.claimedAssessmentDigest,firstUs:request.firstUs,untilUs:request.untilUs,
    });
    if(!terms)return null;
    return encodingProof===undefined?{status:'signing-input-g1-unverified' as const,terms}:
     verifiesSealedAgedPlacementEncoding(owner.agedPlacementKeyPem!,terms,encodingProof)
      ?{status:'signature-valid-g1-unverified' as const,terms}:null;
   })();
   this.db.exec('COMMIT');return result;
  }catch(error){this.db.exec('ROLLBACK');throw error;}
 }
 /** Developer-only detached probe, not a world tick or write. The engine
  * cannot bypass other custody via this API: its complete draft is discarded. */
 probeDeveloperMvpFallenFruitAdjacentEdge(worldId:string){
  const owner=this.developerSpiritFixtureOwner;
  const unavailable={status:'unavailable'} as const;
  if(!owner||owner.formalApprovalKeyPem)return unavailable;
  try{
   owner.assertOwned();this.db.exec('BEGIN');
   try{
    const w=this.readWorld(false,false);
    if(!w||w.id!==worldId){this.db.exec('COMMIT');return unavailable;}
    assertDeveloperMvpEffectArchive(this.db,w);
    const result=probeMvpFallenFruitAdjacentEngineEdge(w);
    this.db.exec('COMMIT');return result;
   }catch(error){this.db.exec('ROLLBACK');throw error;}
  }catch{return unavailable;}
 }
 private writeCommit(world:World,previousRevision:number|null,appended?:AppendedHistory,seasonalLedger?:SeasonalLedger):World|null {
  this.assertDeveloperSpiritSeal();
  if(this.#ordinaryG2DevelopmentOrigin){
   if(world.mode!=='validation'||Object.hasOwn(world,'simulationOnly')||Object.hasOwn(world,'mvpSeasonalModelVersion')||
    Object.hasOwn(world.mvpClimate??{},'spiritEffects')||Object.hasOwn(world.mvpClimate??{},'spiritFruitSettlement'))
    throw Error('ordinary_g2_development_world');
   if(this.#ordinaryG2V3&&previousRevision!==null&&hasOrdinaryDevelopmentDue(this.db))
    throw Error('ordinary_g2_development_due_stop');
   guardOrdinaryG2DevelopmentOriginCommit(this.db,this.#ordinaryG2DevelopmentOrigin,world.id,previousRevision===null);
  }else inspectOrdinaryG2DevelopmentOrigin(this.db);
  assertDisposableNativeAgedTransferStorage(this.db,!!this.#privateDisposableSave&&isDisposableNativeAgedTransferPin(this.#disposableAgedTransfer));
  if(this.developerSpiritFixtureOwner)rejectSealedAgedBirthOnGenericPath(this.db);
  if(this.developerSpiritFixtureOwner){
   const ids=this.db.prepare('SELECT id FROM worlds ORDER BY rowid LIMIT 2').all();
   if(ids.length>1||ids.length===1&&ids[0].id!==world.id)throw Error('mvp_spirit_fixture_world_changed');
  }
  if(this.#privateDisposableSave){
   const ids=this.db.prepare('SELECT id FROM worlds ORDER BY rowid LIMIT 2').all();
   if(ids.length>1||ids.length===1&&ids[0].id!==world.id)throw Error('disposable_native_rules_world_changed');
  }
  // The dedicated local launcher seeds one town per file. Two simultaneous first
  // launches select different UUIDs, so the check must share the write transaction.
  if(previousRevision===null&&world.mode==='formal'&&world.id.startsWith('valley-frontier-local-')&&
     this.db.prepare('SELECT 1 FROM worlds WHERE id<>? LIMIT 1').get(world.id))throw Error('frontier_save_already_initialized');
  const row=this.db.prepare('SELECT revision,state FROM worlds WHERE id=?').get(world.id) as {revision:number;state:string|Uint8Array}|undefined;
  const stored=row?this.decodeWorldBody(row.state):null;
  if(stored)assertFrontierSeasonsAdvance(stored as unknown as World,world);
  if(stored){if(stored.schemaVersion===3&&world.schemaVersion!==3)throw Error('shelter_schema_downgrade');if(stored.mvpSeasonalModelVersion===1&&(!this.seasonalModel||world.mvpSeasonalModelVersion!==1))throw Error('seasonal_model_dependency_downgrade');assertSeasonalKnowledgeAdvance(stored as unknown as World,world);if(Object.prototype.hasOwnProperty.call(stored,'mvpPreservation')&&!world.mvpPreservation)throw Error('preservation_dependency_downgrade');if(Object.prototype.hasOwnProperty.call(stored,'mvpSoil')&&(!world.mvpSoil||(world.mvpClimate?.schemaVersion??0)<2))throw Error('soil_dependency_downgrade');if(Object.prototype.hasOwnProperty.call(stored,'mvpAgriculture')&&(!world.mvpAgriculture||world.mvpClimate?.schemaVersion!==3))throw Error('agriculture_dependency_downgrade');if(!this.allowMvpClimate)rejectMvpClimateForModels(stored);}
  if((row?.revision??null)!==previousRevision)throw new Error('stale_world_revision');
  assertValleySpiritEffectAdvance(stored as unknown as World|null,world);
  if(this.#privateDisposableSave)guardDisposableRulesSaveCommit(this.db,this.#privateDisposableSave,world.id,!row);
  if(JSON.stringify(stored?.formalBerryFixtureAnchor)!==JSON.stringify(world.formalBerryFixtureAnchor))
   throw Error('formal_berry_fixture_anchor_transition');
  assertFormalRainProvenanceCommit(stored as unknown as World|null,world,this.allowFormalRainProvenance);
  if(this.allowMvpClimate)assertMvpRainProvenanceAdvance(stored as unknown as World|null,world);
  if(this.mvpSpiritEffectFixture)assertMvpSpiritEffectsAdvance(stored as unknown as World|null,world,this.mvpSpiritEffectFixture);
  if(this.mvpSpiritEffectFixture)assertMvpFallenFruitFixtureTransition(stored as unknown as World|null,world);
  const prior=this.seasonalModel?readSeasonalLedger(this.db,stored as unknown as World|null,true):null;
  if(!!(seasonalLedger??prior)!==(world.mvpSeasonalModelVersion===1))throw Error('seasonal_model_ledger_marker_mismatch');
  if(seasonalLedger){if(!this.seasonalModel)throw Error('seasonal_model_store_required');writeSeasonalLedger(this.db,seasonalLedger,prior,world);}
  else if(prior?.requests.at(-1)?.state==='intent')throw Error('seasonal_model_unresolved_request');
  const insert=this.db.prepare('INSERT INTO events(id,world_id,at,body) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body WHERE events.body<>excluded.body');
  // Full-state callers validate every fact. The runtime supplies a transaction-local suffix only after
  // the first checkpoint in this format. Old inline histories migrate on the first successful commit.
  const ledger=world.mode==='formal'&&this.separateLedgers.has(world.id)&&appended?appended:world;
  const indexPerson=this.db.prepare("INSERT OR IGNORE INTO event_people(world_id,person_id,event_id,event_seq) SELECT e.world_id,a.value,e.id,e.rowid FROM events e,json_each(e.body,'$.actors') a WHERE e.id=? AND typeof(a.value)='text'");
  const indexAnimal=this.db.prepare("INSERT OR IGNORE INTO event_animals(world_id,animal_id,event_id,event_seq) SELECT e.world_id,a.value,e.id,e.rowid FROM events e,json_each(e.body,'$.animalIds') a WHERE e.id=? AND json_type(e.body,'$.animalIds')='array' AND a.type='text'");
  for(const event of ledger.events){insert.run(event.id,world.id,event.at,JSON.stringify(event));indexPerson.run(event.id);indexAnimal.run(event.id);}
  if(world.mode==='formal'){
   const receipt=this.db.prepare('INSERT OR IGNORE INTO receipts(world_id,receipt) VALUES(?,?)');
   for(const id of ledger.processed)receipt.run(world.id,id);
  }
  this.db.prepare('INSERT INTO worlds(id,revision,state) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,state=excluded.state').run(world.id,world.revision,this.encode(world));
  this.dailySnapshots?.committed(world,previousRevision);
  return stored as unknown as World|null;
 }
 private assertDeveloperSpiritSeal():void {
  if(!this.developerSpiritFixtureOwner)return;
  const seals=this.db.prepare('SELECT * FROM mvp_spirit_developer_fixture LIMIT 2').all();
  if(seals.length!==1||Object.keys(seals[0]).length!==2||seals[0].version!==1||
   seals[0].seal!==this.developerSpiritFixtureOwner.seal)throw Error('mvp_spirit_fixture_seal_changed');
 }
 dailySnapshotReport(){
  if(!this.dailySnapshots)throw new Error('daily_snapshots_not_enabled');
  const world=this.loadForRuntime();if(!world)throw new Error('daily_snapshot_world_missing');
  return this.dailySnapshots.report(world);
 }
 enableFrontierSpiritReceipts():void{
  this.db.exec("CREATE UNIQUE INDEX IF NOT EXISTS frontier_spirit_commands ON events(world_id,json_extract(body,'$.frontierSpiritEffect.commandId')) WHERE json_type(body,'$.frontierSpiritEffect')='object'");
 }
 frontierSpiritReceipt(worldId:string,commandId:string):WorldEvent|undefined{
  const row=this.db.prepare("SELECT body FROM events WHERE world_id=? AND json_type(body,'$.frontierSpiritEffect')='object' AND json_extract(body,'$.frontierSpiritEffect.commandId')=?").get(worldId,commandId) as {body:string}|undefined;
  return row?JSON.parse(row.body) as WorldEvent:undefined;
 }
 history(worldId:string,before:number,limit=100):WorldEvent[]{
  if(this.developerSpiritFixtureOwner)rejectSealedAgedBirthOnGenericPath(this.db);
  const rows=this.db.prepare('SELECT body FROM events WHERE world_id=? AND at<? ORDER BY at DESC,id DESC LIMIT ?').all(worldId,before,Math.min(200,limit)) as Array<{body:string}>;
  return rows.map(row=>JSON.parse(row.body));
 }
 journalBounds(worldId:string):{oldestMinute:number|null;head:number}{
  if(this.developerSpiritFixtureOwner)rejectSealedAgedBirthOnGenericPath(this.db);
  const oldest=this.db.prepare('SELECT at FROM events WHERE world_id=? AND at>=0 AND at<=? ORDER BY at LIMIT 1').get(worldId,Number.MAX_SAFE_INTEGER) as {at:number}|undefined;
  const latest=this.db.prepare('SELECT rowid FROM events WHERE world_id=? ORDER BY rowid DESC LIMIT 1').get(worldId) as {rowid:number}|undefined;
  return {oldestMinute:oldest?.at??null,head:latest?.rowid??0};
 }
 *journalDay(worldId:string,from:number,to:number,head:number):Iterable<WorldEvent>{
  if(this.developerSpiritFixtureOwner)rejectSealedAgedBirthOnGenericPath(this.db);
  // Use the existing world/time index; never materialize the entire ledger.
  const rows=this.db.prepare('SELECT body FROM events WHERE world_id=? AND at>=? AND at<? AND rowid<=? ORDER BY at DESC,rowid DESC').iterate(worldId,from,to,head);
  for(const row of rows)yield JSON.parse(row.body as string) as WorldEvent;
 }
 publicHistoryEvent(worldId:string,eventId:string):WorldEvent|undefined {
  if(this.developerSpiritFixtureOwner)rejectSealedAgedBirthOnGenericPath(this.db);
  const row=this.db.prepare('SELECT body FROM events e WHERE e.world_id=? AND e.id=? AND '+publicHistoryPredicate).get(worldId,eventId) as {body:string}|undefined;
  return row?JSON.parse(row.body) as WorldEvent:undefined;
 }
 historyPage(worldId:string,input:HistoryQuery={},afterSequence=0):HistoryPage {
  if(this.developerSpiritFixtureOwner)rejectSealedAgedBirthOnGenericPath(this.db);
  const q=normalizeHistory(input),key=historyKey(q),before=readHistoryCursor(q.cursor,worldId,key);
  const identity=q.animalId??q.personId,table=q.animalId?'event_animals':'event_people',column=q.animalId?'animal_id':'person_id';
  const source=identity?`${table} p JOIN events e ON e.id=p.event_id AND e.world_id=p.world_id`:'events e',sequence=identity?'p.event_seq':'e.rowid',where=identity?['p.world_id=?',`p.${column}=?`,'p.event_seq<?']:['e.world_id=?','e.rowid<?'],args:Array<string|number>=identity?[worldId,identity,before]:[worldId,before];
  if(afterSequence>0){where.push(sequence+'>?');args.push(afterSequence);}
  if(q.animalId&&q.personId){where.push('EXISTS (SELECT 1 FROM event_people person WHERE person.world_id=e.world_id AND person.event_id=e.id AND person.person_id=?)');args.push(q.personId);}
  if(q.dishId){where.push("(json_extract(e.body,'$.dishBatch.origin.eventId')=? OR EXISTS(SELECT 1 FROM json_each(e.body,'$.dishUses') u WHERE json_extract(u.value,'$.origin.eventId')=?))");args.push(q.dishId,q.dishId);}
  if(q.disasterId){where.push("(json_extract(e.body,'$.hazardFact.disasterId')=? OR json_extract(e.body,'$.activityTrace.disasterId')=?)");args.push(q.disasterId,q.disasterId);}
  if(q.kind){where.push("json_extract(e.body,'$.kind')=?");args.push(q.kind);}
  if(q.timelineOnly)where.push("json_type(e.body,'$.activityTrace')='object'");
  if(q.planId){where.push("json_extract(e.body,'$.activityTrace.planId')=?");args.push(q.planId);}
  if(q.occasionId){
   where.push("(json_extract(e.body,'$.occasionId')=? OR (json_extract(e.body,'$.kind')='conversation' AND json_extract(e.body,'$.conversationId')=?))");
   args.push(q.occasionId,q.occasionId);
  }
  if(q.conversationId){where.push("json_extract(e.body,'$.conversationId')=?");args.push(q.conversationId);}
  if(q.q){where.push("json_extract(e.body,'$.text') LIKE ? ESCAPE '\\'");args.push('%'+q.q.replace(/[\\%_]/g,c=>'\\'+c)+'%');}
  if(q.from!==undefined){where.push('e.at>=?');args.push(q.from);}if(q.to!==undefined){where.push('e.at<?');args.push(q.to);}
  if(q.populationOnly)where.push("json_extract(e.body,'$.populationChange') IS NOT NULL");
  if(q.publicOnly)where.push(publicHistoryPredicate);
  if(q.waterOnly)where.push("json_extract(e.body,'$.waterSupply.version') = 1");
  args.push(q.limit+1);const rows=this.db.prepare('SELECT '+sequence+' AS seq,e.body FROM '+source+' WHERE '+where.join(' AND ')+' ORDER BY '+sequence+' DESC LIMIT ?').all(...args) as Array<{seq:number;body:string}>;
  const hasMore=rows.length>q.limit,selected=rows.slice(0,q.limit);return {worldId,events:selected.map(row=>JSON.parse(row.body)),hasMore,nextCursor:hasMore?makeHistoryCursor(selected.at(-1)!.seq,worldId,key):null};
 }
 personArchive(worldId:string,id:string){
  if(this.developerSpiritFixtureOwner)rejectSealedAgedBirthOnGenericPath(this.db);
  const row=this.db.prepare('SELECT count(*) AS count,min(e.at) AS first,max(e.at) AS last FROM event_people p JOIN events e ON e.id=p.event_id WHERE p.world_id=? AND p.person_id=?').get(worldId,id) as {count:number;first:number|null;last:number|null};
  const changes=this.db.prepare("SELECT e.body FROM event_people p JOIN events e ON e.id=p.event_id WHERE p.world_id=? AND p.person_id=? AND (json_extract(e.body,'$.populationChange') IN ('dating','marriage','separate') OR json_extract(e.body,'$.relationshipEnd') IS NOT NULL) ORDER BY e.rowid").all(worldId,id) as {body:string}[];
  const partners:Biography['partners']=[];for(const row of changes){const e=JSON.parse(row.body) as WorldEvent,other=e.actors.find(actor=>actor!==id);if(!other)continue;const current=[...partners].reverse().find(p=>p.personId===other&&p.endedAt===null&&!p.endReason);if(e.relationshipEnd){const end=e.relationshipEnd;if(current){current.kind=end.kind;current.marriedAt??=end.marriedAt;current.endedAt=end.endedAt;current.endReason=end.reason;current.sourceEvents.push(e.id);}else partners.push({personId:other,kind:end.kind,startedAt:end.startedAt,marriedAt:end.marriedAt,endedAt:end.endedAt,endReason:end.reason,sourceEvents:[e.id]});}else if(e.populationChange==='separate'){if(current){current.endedAt=e.at;current.sourceEvents.push(e.id);}else partners.push({personId:other,kind:'unspecified',startedAt:null,endedAt:e.at,sourceEvents:[e.id]});}else if(e.populationChange==='marriage'){if(current){current.kind='married';current.marriedAt=e.at;current.sourceEvents.push(e.id);}else partners.push({personId:other,kind:'married',marriedAt:e.at,startedAt:null,endedAt:null,sourceEvents:[e.id]});}else partners.push({personId:other,kind:'dating',startedAt:e.at,endedAt:null,sourceEvents:[e.id]});}
  return {recordCount:row.count,firstRecordAt:row.first,lastRecordAt:row.last,partners};
 }
 /** Match the existing exclusive owner by identity without lending the store connection. */
 assertFormalDualWeatherFixtureOwner(owner:DeveloperMvpSpiritFixtureOwner):void{
  if(!isDeveloperMvpSpiritFixtureOwner(owner)||this.#formalDualWeatherOwner!==owner)
   throw Error('formal_dual_weather_store_scope');
  owner.assertOwned();
 }
 close(){this.db.close();this.developerSpiritFixtureOwner?.release();}
}
