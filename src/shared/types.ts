/** Authoritative state. Minutes always mean world minutes; wall-clock never ages a resident. */
export type Vec = {x:number;y:number};
/** Outside-map position, never a local tile or an accessible valley stock. */
export interface RegionalLocation {routeId:string;origin:string;progress:number;duration:number;}
export type Season = 'spring'|'summer'|'autumn'|'winter';
export type Item = import('./items.js').GoodsKey;
export type Inventory = Partial<Record<Item,number>>;
export type Tile = 'grass'|'path'|'water'|'sand'|'cliff'|'soil'|'bridge'|'road';
export type BuildingKind = 'home'|'lodge'|'workshop'|'clinic'|'school'|'barn'|'greenhouse'|'store';
export interface Building {lastHazardDamage?:{disasterId:string;eventId:string};id:string;kind:BuildingKind;name:string;at:Vec;width:number;height:number;door:Vec;ownerId:string|'commons';definition:string;capacity:number;residents:string[];condition:number;conversions?:Array<{projectId:string;from:BuildingKind;to:BuildingKind;oldDefinition:string;definition:string;completedAt:number}>;extensions?:Array<{projectId:string;definition:string;completedAt:number;addedArea:number}>;}
/** A remembered address is not a live feed of the building or its household. */
export interface KnownBuilding {
 id:string;kind:BuildingKind;name:string;door:Vec;ownerId?:string;
 observed?:{atMinute:number;condition:number;capacity?:number;ownResidence?:boolean;ownBed?:boolean};
}
export interface Resource {foodItem?:'fruit';id:string;kind:'tree'|'rock'|'bush'|'spring';at:Vec;amount:number;max:number;regrowthDays:number;lastHarvest:number;floodDamage?:{disasterId:string;at:number;clearedAt:number|null};}
export interface Plot {id:string;at:Vec;ownerId:string;crop:null|{seasonalGrowth?:string;mvpCrop?:{version:1;instanceId:string;cultivar:import('./mvp-agriculture.js').Cultivar};definition:string;planted:number;growth:number;wateredDay:number;lastGrowthDay:number};}
export interface PartnershipEnd {kind:'dating'|'married';startedAt:number|null;marriedAt:number|null;endedAt:number|null;reason:'death';deceasedId:string|null;}
export interface Relation {partnerSince?:number;marriedAt?:number;pastPartnerships?:Array<PartnershipEnd&{eventId:string}>;targetId:string;affection:number;trust:number;conflict:number;lastInterpretation?:import('./social-life.js').PersonalInterpretation;kin?:'parent'|'child'|'sibling';adoptive?:'parent'|'child'|'sibling';partner?:'dating'|'married';evidence:string[];}
export interface Memory {speechText?:string;speechTone?:import('./speech-tone.js').SpeechTone;eventId:string;receivedAt:number;source:'witness'|'heard'|'self';text:string;}
export type PopulationChange = 'visit'|'endVisit'|'settle'|'moveHome'|'depart'|'birth'|'death'|'dating'|'marriage'|'separate'|'adult'|'guardian'|'adoption';
export interface PersonObservation {id:string;at:Vec;inside:string|null;roomAt:Vec|null;atMinute:number;}
export type Action = DomainAction & {observedTarget?:PersonObservation};
type DomainAction = import('./mvp-seasonal.js').SeasonalInspectAction
 | {type:'mvpShelter'}
 | {type:'mvpAgedFruitPickup';effectId:string;discoveryId:string}
 | {type:'mvpAgedFruitEat';effectId:string;dining?:{buildingId:string;key:string;seat:Vec}}
 | import('./mvp-preservation.js').PreservationAction
 | import('./mvp-seeds.js').MvpSeedAction
 | import('../world/mvp-pantry.js').MvpKitchenAction
 | import('./mvp-woodcraft.js').MvpWoodcraftAction
 | import('./basin-household.js').BasinFamilyAction
 | import('./basin-home.js').BasinHomeAction
 | import('./basin-deeds.js').BasinDeedAction
 | import('./basin-quarry.js').QuarryAction
 | import('./basin-farm.js').BasinFarmAction
 | import('./mvp-basin.js').BasinWoodAction
 | import('./mvp-agriculture.js').AgricultureAction
 | import('./social-appointments.js').SocialAppointmentAction
 | import('./food-source-sharing.js').ShareFoodSourceAction
 | import('../world/bridge-knowledge.js').BridgeReport
 | import('./personal-food-gifts.js').PersonalFoodGiftAction
 | import('./adult-presence.js').AdultPresenceAction
 | import('./pregnancy-preparation.js').PregnancyPreparationAction
 | import('./region-survey.js').RegionSurveyAction
 | import('./water-supply.js').WaterSupplyAction
 | import('./emergency-care.js').EmergencyCareAction
 | import('./outside-aid.js').OutsideAidAction
 | import('./designs.js').DesignAction
 | import('./frontier-hazards.js').FrontierHazardAction
 | import('./water-rescue.js').WaterRescueAction
 | import('./ferry.js').FerryAction
 | import('./building-migration.js').BuildingMigrationAction
 | {type:'promise';operation:'inspect'|'withdraw';promiseId:string}
 | import('./culture.js').CultureAction
 | import('./social-life.js').SocialAction
 | import('./household.js').HouseholdAction
 | import('./debt.js').DebtAction
 | import('./adoption.js').AdoptionAction
 | import('./family-relocation.js').FamilyRelocationAction
 | import('./infant-estate.js').InfantEstateAction
 | import('./temporary-child-stay.js').ChildStayAction
 | import('./reception-letter.js').ReceptionMailAction
 | import('./meal-proxy.js').MealProxyAction
 | import('./agency.js').AgencyAction
 | import('./funerary.js').FuneraryAction
 | import('./last-wishes.js').LastWishAction
 | import('./long-care.js').LongCareAction
 | import('./health.js').HealthAction
 | import('./industry.js').IndustryAction
 | import('./education.js').EducationAction
 | import('./land-rights.js').LandRightsAction
 | import('./construction.js').ConstructionAction
 | import('./employment.js').EmploymentAction
 | import('./foreign-trade.js').ForeignAction
 | import('./business-relocation.js').BusinessRelocationAction
 | import('./premises.js').PremisesAction
 | import('./economy.js').EconomyAction
 | import('./civic.js').CivicAction
 | import('./commons.js').CommonsAction
 | import('./production.js').ProductionAction
 | import('./public-duties.js').PublicDutyAction
 | import('./station-house.js').StationHomeAction
 | import('./regional-rescue.js').RegionalRescueAction
 | import('./regional-guardians.js').RegionalCareAction
 | {type:'travelWithFamily';partnerId:string}
 | import('./wild-intake.js').WildIntakeAction
 | import('./station-transfer.js').StationTransferAction
 | import('./visitor-journey.js').VisitorJourneyAction
 | {type:'travelWithChild';childId:string}
 | {type:'replyChildVisit';offerId:string;accept:boolean} | {type:'keepChildVisitOffer';offerId:string}
 | {type:'travelToValley'} | {type:'stayOutside'}
 | {type:'inviteHome';targetId:string} | {type:'homeReply';targetId:string;accept:boolean}
 | {type:'familyConsent';targetId:string;accept:boolean;offerId?:string}
 | {type:'tendChild'|'fosterChild';targetId:string}
 | {type:'move';to:Vec}
 | {type:'wait';minutes:number;mvpAtTable?:true}
 | {type:'gather';resourceId:string;quantity:number}
 | {type:'plant'|'water'|'harvest';plotId:string;expectedInstanceId?:string;fieldGeneration?:number}
 | {type:'mvpDrink'}
 | {type:'eat';item:Item;mvpAtTable?:true}
 | {type:'sleep';minutes:number;buildingId?:string;postpartumBirthId?:string}
 | {type:'cook';dishName?:string;quantity:number;buildingId?:string}
 | {type:'talk';targetId:string;text:string;tone:import('./speech-tone.js').SpeechTone}
 | {type:'build';kind:BuildingKind;at:Vec}
 | {type:'offer';targetId:string;give:Inventory;want:Inventory}
 | {type:'accept';offerId:string;offerTerms?:OfferTerms}
 | {type:'care';targetId:string;proposalId?:string}
 | {type:'learn';targetId:string;skill:'farming'|'building'|'care'}
 | {type:'propose';targetId:string;proposal:'dating'|'marriage'|'child'|'care'}
 | {type:'respond';proposalId:string;accept:boolean}
 | {type:'separate';targetId:string}
 | {type:'bury';targetId:string;wishId?:string}
 | {type:'leave'}
 | {type:'lodge';buildingId:string}
 | {type:'settle';buildingId:string};
export interface Plan {traceNextStep?:number;id:string;actorId:string;actorRevision:number;createdAt:number;definition:string;intention:string;actions:Action[];}
export interface Activity {treeRiteWork?:{treeId:string;site:Vec;lastHarvest:number;minutes:number};trace?:{step:number;travelled?:boolean;worked?:boolean};mvpAgedEatWorkStartedAt?:number;mvpPreservationExecutionId?:string;mvpPreservationWorked?:number;mvpShelterEnteredAt?:number;mvpAgricultureExecutionId?:string;mvpWaterExecutionId?:string;mvpBed?:{buildingId:string;index:number};appointmentStartedAt?:number;appointmentWork?:{from:number;through:number;minutes:number};foodSourceShareWork?:{from:number;through:number;minutes:number};foodGiftWork?:{from:number;through:number;minutes:number};presenceWork?:{from:number;through:number;minutes:number;provider:PersonObservation;person:PersonObservation};room?:import('./rooms.js').RoomJourney;planId:string;action:Action;startedAt:number;remaining:number;path:Vec[];target:Vec;definition:string;cargo?:{bodyId:string;graveId?:string;storageId?:string;storageSlot?:number;pickedUp:boolean;pickupRemaining?:number};travelProgress?:number;}
export type CompletedAction = {type:Action['type'];at:number;minutes?:number;energy?:number};
export interface Resident {bridgeKnowledge?:import('../world/bridge-knowledge.js').BridgeKnowledge[];dishPortions?:import('./dish.js').DishPortion[];mvpSeasonalKnowledge?:import('./mvp-seasonal.js').SeasonalKnowledge;foodSourceKnowledge?:import('./food-source-sharing.js').FoodSourceKnowledge;regionalLocation?:RegionalLocation;knownDocks?:string[];physiologyDefinition?:string;
 decisionProtection?:import('./decision-protection.js').DecisionProtection;
 recentActions?:CompletedAction[];
 adoptiveParents?:string[];
 agency?:import('./agency.js').AgencyState;
 partnerDeathNotices?:Record<string,{eventId:string;sourceEventId:string;receivedAt:number}>;
 deathKnowledge?:Record<string,{eventId:string;source:'witness'|'document';confirmedAt:number;location:{at:Vec;roomId:string|null;roomAt?:Vec|null;atMinute:number;eventId:string}|null}>;
 mvpHallKnowledge?:import('./mvp-hall-knowledge.js').HallKnowledge;
 mvpPantryKnowledge?:import('../world/mvp-pantry.js').MvpPantryKnowledge;
 body?:{reservedBy:string|null;carriedBy:string|null;storedAt:string|null;storageSlot?:number|null};
 roomAt?:Vec|null;
 id:string;name:string;appearance:{hair:number;shirt:number;skin:number};at:Vec;inside:string|null;
 bornAt:number;status:'alive'|'dead';residency:'resident'|'visitor'|'outside';homeId:string|null;traits:string[];
 hunger:number;energy:number;health:number;inventory:Inventory;coins:number;skills:{farming:number;building:number;care:number};
 relations:Relation[];memories:Memory[];knownPeople:string[];knownResources:string[];knownBuildings:string[];
 plan:Plan|null;activity:Activity|null;intention:string;revision:number;decisionDue:number;lastDecisionAt:number;lastFailure:string|null;
 preconceptionMeals?:Record<string,import('./nutrition-at-birth.js').PersonalMeal>;
 parents:string[];guardianIds:string[];pregnancy:null|{meals?:import('./nutrition-at-birth.js').NutritionAtBirth;otherParentId:string;conceivedAt:number;dueAt:number;definition:string};
 canDecide:boolean;canExpress:boolean;refusesCare:boolean;deathAt:number|null;deathCause?:'oldAge'|'illHealth'|'accident';
 deathDetail?:string;
 lifeStage?:'infant'|'child'|'teen'|'adult'|'elder';
 homeInvitation?:{hostId:string;buildingId:string;expiresAt:number;event?:string};
 guardianOffer?:{id?:string;createdAt?:number;volunteerId:string;guardianId?:string;guardianApproved:boolean;childApproved:boolean;childApprovedAt?:number|null;expiresAt:number};
}
export interface MiracleWitnessFact {
 sourceEventId:string;
 effectType:string;
 origin:'player'|'guardian';
 at:Vec;
 witnessIds:string[];
 summary:string;
}
export interface WorldEvent {
 waterRescue?:import('./water-rescue.js').WaterRescueFact;
 aidRelay?:string;
 trackFact?:import('./wild-tracks.js').TrackFact;
 birthNutrition?:import('./nutrition-at-birth.js').NutritionAtBirth&{birthId:string};
 infantEstate?:string;
 temporaryChildStay?:string;
 receptionLetter?:string;
 mealProxySignature?:{version:1;stage:'designate'|'accept';mandateId:string;terms:string};
 custodyEntry?:{mandateId:string;shareId:string;recordId:string;targetId:string;coins:number;operation:string};
 faunaReadings?:Record<string,import('./fauna-reading.js').FaunaReading>;
 wildIntake?:{status:import('./wild-intake.js').WildIntake['status'];health:number;hunger:number;thirst?:number;energy?:number;walked:number};
 wildlifeStep?:{from:Vec;to:Vec};
 wildlifeRoute?:{phase:'departed'|'arrived'|'blocked';fromRegion:string;toRegion?:string};
 activityTrace?:import('./activity-trace.js').ActivityTrace;
 frontierSpiritEffect?:import('../world/valley-spirit-intervention.js').ValleySpiritEffectFact;
 /** Completed personal actions at an actual seat, never evidence of a social response. */
 mvpHall?:{kind:'sat'|'ateAtTable'};
 mvpStove?:{phase:'started'|'occupied'|'interrupted'|'completed';buildingId:string;slot:'kitchen';planId:string;activityStartedAt:number;dishName:string;ingredients:Inventory};
 miracleWitness?:MiracleWitnessFact;
 leaseId?:string;
 occasionId?:string;publicPaymentId?:string;publicPayment?:import('./public-payment-review.js').PublicPaymentBasis;
 reserveShopPickup?:import('./reserve-shop-supply.js').ReserveShopPickupFact;
 economicRecord?:{projectId:string}|{offerId:string;shipmentId?:string}|{reserveCreditId:string}|{storagePrototypeId:string}|{marketCargoId:string};
 basinDeed?:{parcel:import('./basin-deeds.js').BasinParcel;at:Vec};
 basinQuarry?:{at:Vec;quantity:number;remaining:number};
 basinField?:{at:Vec;plotId:string;operation:import('./basin-farm.js').FieldOperation;ok:boolean;holderId:string|null;generation:number;harvested:number};
 stationPassage?:{journeyId:string;station:string;progress:number;duration:number;transferId?:string};stationHome?:{houseId:string;agreementId?:string;bed?:number};
 basinFamily?:{agreementId:string;buildingId:string;at?:Vec};
 basinHome?:{buildingId:string;at:Vec;operation:import('./basin-home.js').CabinOperation;phase:'observed'|'claimed'|'supplied'|'completed'|'declined'|'moved'|'rested'|'failed';materials?:Inventory;oldHomeId?:string};
 basinWork?:{at:Vec;sourceId:string;operation:'survey'|'gather';quantity:number;remaining:number};
 mvpWoodcraft?:import('./mvp-woodcraft.js').MvpWoodcraftEventFact;
 valleySpiritEffect?:import('../world/valley-spirit-intervention.js').ValleySpiritEffectFact;socialAppointmentArrival?:import('./social-appointments.js').SocialAppointmentArrivalFact;mvpFruitFall?:{version:1;effectId:string};mvpMeal?:import('./mvp-meals.js').MvpMealFact;dishBatch?:{origin:import('./dish.js').DishOrigin;quantity:number};dishUses?:import('./dish.js').DishUse[];mvpDish?:{name:string;ingredients:Inventory;servings:number};agriculture?:{executionId:string;operation:string;cultivar:import('./mvp-agriculture.js').Cultivar;plotId:string|null;epoch:string|null;instanceId:string|null};soilWater?:{executionId:string;plotId:string;actorId:string;amount:'30'};workCompleted?:import('./work-completion.js').WorkCompleted;foodSourceShare?:{speakerId:string;listenerId:string;source:import('./food-source-sharing.js').FoodSourceSight};speechText?:string;speechTone?:import('./speech-tone.js').SpeechTone;waterSupply?:import('./water-history.js').WaterSupplyFact;hazardFact?:{disasterId:string;phase:'warning'|'active'|'ended'|'damage'|'injury'|'retreat'|'shelter'|'repair';targetId?:string;before?:number;after?:number};regionalLocation?:RegionalLocation;relationshipEnd?:PartnershipEnd;decisionProtection?:{phase:'started'|'ended';state:import('./decision-protection.js').DecisionProtection;after:{health:number;hunger:number;energy:number}};designId?:string;observerOnly?:boolean;animalIds?:string[];interpretation?:import('./social-life.js').RecordedInterpretation;bodyLocation?:{personId:string;at:Vec;roomId:string|null;roomAt?:Vec|null};roomId?:string|null;roomAt?:Vec|null;id:string;at:number;populationChange?:PopulationChange;kind:'production'|'education'|'duty'|'arrival'|'action'|'conversation'|'relationship'|'birth'|'death'|'burial'|'departure'|'construction'|'trade'|'system'|'care'|'hazard';actors:string[];place:Vec;text:string;witnesses:string[];conversationId?:string;audit?:{rule:string;authority:string;evidence:string;scope:string[];resources:Inventory;providerId:string;termination:string};}
export interface Offer {id:string;actorId:string;targetId:string;give:Inventory;want:Inventory;expiresAt:number;status:'open'|'accepted'|'expired';definition:string;}
/** The exact proposal selected by an acceptor, independent of later world edits. */
export type OfferTerms=Omit<Offer,'status'>;
export interface Proposal {id:string;actorId:string;targetId:string;kind:'dating'|'marriage'|'child'|'care';createdAt:number;expiresAt:number;status:'open'|'accepted'|'declined'|'expired';definition:string;}
export interface Grave {reservedBy?:string|null;condition?:number;lastMaintainedAt?:number;epitaph?:string;id:string;at:Vec;personId:string|null;buriedAt:number|null;}
export interface EstateParcel {id:string;ownerId:string;inventory:Inventory;location:{at:Vec;inside:string|null;roomAt:Vec|null;label?:string;regional?:RegionalLocation;waterRescueId?:string};createdAt:number;source:string;claimId:string|null;}
export interface EstateCashSupplement {reference:string;amount:number;receivedAt:number;claimPrefix?:string;}
export interface Estate {spouseIds?:string[];location?:EstateParcel['location'];parcels?:EstateParcel[];cashDistributionCoinSerial?:number;cashSupplements?:EstateCashSupplement[];personId:string;inventory:Inventory;coins:number;status:'protected'|'settled';heirs:string[];}
export interface ModelCharge {startedAt:number;input:number;output:number;finishedAt?:number;}
/** Bounded opt-in receipt for an explicitly rejected, already counted local
 * request start. It does not represent a model call, decision, refund or bill. */
export interface ModelAdmissionCancellation {actorId:string;model:string;requestNumber:number;revision:number;atMs:number;monotonicNs:string;
 count:number;baselineRequests:number;baselineCancellations:number;previousReceiptHash:string|null;}
export interface ModelMetrics {residentDecisions?:import('./resident-decision.js').ResidentDecisionReceipt[];selfHostedCooldowns?:Record<string,{observedAt:number;blockedUntil:number;limitCount:number}>;admissionCancellation?:ModelAdmissionCancellation;regionalDecisions?:number;localDecisions?:number;requests:number;successes:number;failures:number;inputTokens:number;outputTokens:number;lastLatencyMs:number;unmeteredFailures?:number;lastError:string|null;inFlight:string[];/** Durable world-local account intent, not a resident/decision identifier. */valleySpiritInFlight?:{requestNumber:number;model:string};/** Subset of aggregate account metrics, not an independent request budget. */valleySpiritUsage?:{requests:number;successes:number;failures:number;inputTokens:number;outputTokens:number};/** Successful spirit replies without complete reported usage. */valleySpiritUnmetered?:number;model:string;configured:boolean;lastAttemptModel?:string;usageWindow?:Record<string,ModelCharge[]>;routing?:{primary:string;primaryConfigured:boolean;backup:string;backupConfigured:boolean};}
export type ValleySpiritState = 'resting'|'observing'|'gliding'|'blessing'|'guarding'|'conversing';
export type ValleySpiritMode = 'roam'|'stay'|'follow';
export interface ValleySpiritMiracle {
 eventId:string;kind:string;origin:'player'|'guardian';
 at:Vec;atMinute:number;label:string;targetId?:string;
}
export interface ValleySpiritBody {
 version:1;
 at:Vec;
 target:Vec;
 facing:number;
 state:ValleySpiritState;
 mode:ValleySpiritMode;
 focusTargetId:string|null;
 /** Saved outdoor return point, shared by temple maps and legacy wayside shrines. */
 shrineAt:Vec;
 stateUntilMinute?:number;
 lastMiracle?:ValleySpiritMiracle;
}
export interface ValleySpiritGuardianScope {
 health:boolean;
 thirst:boolean;
 hunger:boolean;
 building:boolean;
 ecology:boolean;
}
export type ValleySpiritCounselKind = 'resident_need'|'dry_soil'|'building_wear'|'low_supply'|'woodcraft_need'|'woodcraft_done'|'weather_shift'|'quiet_blessing';
export interface ValleySpiritCounselItem {
 id:string;
 day:number;
 atMinute:number;
 kind:ValleySpiritCounselKind;
 title:string;
 body:string;
 suggestedCommand?:string;
 locate?:{at:Vec;targetId?:string;kind?:'spirit'|'resident'|'building'|'resource'|'plot'|'tile';label:string};
}
export interface ValleySpiritCounselState {
 version:1;
 day:number;
 items:ValleySpiritCounselItem[];
}
export interface World {frontierSeasons?:import('./frontier-seasons.js').FrontierSeasons;mvpBasin?:import('./mvp-basin.js').MvpBasin;formalBerryFixtureAnchor?:{version:1;count:number;digest:string};formalRainProvenance?:import('../world/formal-rain-provenance.js').FormalRainProvenance;mvpSeasonalModelVersion?:1;mvpPreservation?:import('./mvp-preservation.js').MvpPreservation;mvpAgriculture?:import('./mvp-agriculture.js').MvpAgriculture;mvpSoil?:import('./mvp-soil.js').MvpSoilState;mvpClimate?:import('./mvp-climate.js').MvpClimateState;/** Disposable hypothesis, never a persistent live world. */simulationOnly?:{version:1};mvpResources?:import('./mvp-resources.js').MvpResources;mvpSeeds?:import('./mvp-seeds.js').MvpSeeds;mvpRooms?:{version:1;adoptedAt:number};mvpDrinking?:import('./mvp-drinking.js').MvpDrinking;ferries?:import('./ferry.js').FerryState;buildingMigrations?:import('./building-migration.js').BuildingUpgrade[];regions?:Array<{id:string;name:string;openedAt:number;width:number;height:number;access:Vec;sourceIds:string[];fishKeys:string[]}>;
 pregnancyPreparation?:import('./pregnancy-preparation.js').PregnancyPreparationState;
 mvpPantry?:import('../world/mvp-pantry.js').MvpPantry;
 mvpWoodcraft?:import('./mvp-woodcraft.js').MvpWoodcraftState;
 valleySpiritGuard?:{enabled:boolean;lastCheckedAt?:number;scope?:ValleySpiritGuardianScope};
 valleySpiritBody?:ValleySpiritBody;
 valleySpiritClockPaused?:true;
 valleySpiritAdvance?:{until:number;pauseAtEnd:boolean};
 regionSurveys?:import('./region-survey.js').RegionSurveyState;
 waterSupply?:import('./water-supply.js').WaterSupplyState;
 socialAppointments?:import('./social-appointments.js').SocialAppointments;
 personalFoodGifts?:import('./personal-food-gifts.js').PersonalFoodGifts;
 infantEstatePetitions?:import('./infant-estate.js').InfantEstatePetition[];
 receptionLetters?:import('./reception-letter.js').ReceptionLetter[];
 mealMandates?:import('./meal-proxy.js').MealMandate[];
 adultPresence?:import('./adult-presence.js').AdultPresenceState;
 emergencyCare?:import('./emergency-care.js').EmergencyCareState;
 outsideAid?:import('./outside-aid.js').OutsideAidState;
 scenario?:'frontier';
 designs?:import('./designs.js').DesignState;
 frontierHazards?:import('./frontier-hazards.js').FrontierHazardState;
 frontierSpirit?:import('./frontier-spirit.js').FrontierSpiritState;
 frontierSpiritAdvance?:{until:number;pauseAtEnd:boolean};
 culture?:import('./culture.js').CultureState;
 social?:import('./social-life.js').SocialLife;
 household?:import('./household.js').HouseholdState;
 debt?:import('./debt.js').DebtState;
 adoption?:import('./adoption.js').AdoptionState;
 familyRelocation?:import('./family-relocation.js').FamilyRelocationState;
 infrastructure?:import('./infrastructure.js').InfrastructureState;
 funerary?:import('./funerary.js').FuneraryState;
 lastWishes?:import('./last-wishes.js').LastWishesState;
 longCare?:import('./long-care.js').LongCareState;
 health?:import('./health.js').HealthState;
 food?:import('./food.js').FoodState;
 rooms?:import('./rooms.js').RoomState;
 industry?:import('./industry.js').IndustryState;
 education?:import('./education.js').EducationState;
 landRights?:import('./land-rights.js').LandRightsState;
 construction?:import('./construction.js').ConstructionState;
 employment?:import('./employment.js').EmploymentState;
 foreignTrade?:import('./foreign-trade.js').ForeignTradeState;
 economy?:import('./economy.js').EconomyState;
 civic?:import('./civic.js').CivicState;
 commons?:import('./commons.js').CommonsState;
 production?:import('./production.js').ProductionState;
 stationHouse?:import('./station-house.js').StationHouse;
 migration?:import('../world/migration.js').MigrationState;
 duties?:import('./public-duties.js').PublicDuties;
 population?:import('./demography.js').PopulationBook;
 schemaVersion:1|2|3;id:string;revision:number;seed:number;mode:'validation'|'formal';minute:number;lastWallAt:number;
 clock:{paused:boolean;reason:string|null;realMinutesPerDay:number};weather:'sun'|'rain';
 map:{width:number;height:number;tiles:Tile[];name:string;entrance:Vec;settlement?:Vec;mvpGarden?:import('./mvp-hamlet.js').MvpGardenLayout;suzhouGarden?:import('./suzhou-garden.js').SuzhouGardenLayout};
 residents:Resident[];buildings:Building[];resources:Resource[];plots:Plot[];graves:Grave[];
 events:WorldEvent[];offers:Offer[];proposals:Proposal[];estates:Estate[];processed:string[];
 definitions:Record<string,ContentDefinition>;activeDefinitions:Record<string,string>;metrics:ModelMetrics;
}
export interface ContentDefinition {id:string;version:number;kind:'building'|'recipe'|'action'|'life';dependencies:string[];cost?:Inventory;minutes?:number;data:Record<string,unknown>;}
export interface FormalOpportunity {id:string;label:string;action:Action;chooseDuration?:boolean;}
export interface DecisionContext {
 waterRescue?:{immersed:boolean;choices:FormalOpportunity[]};
 frontierThirst?:number;
 frontierWeather?:string;
 frontierBodyNote?:string;
 frontierSupply?:import('./frontier-seasons.js').FrontierSupply;
 mvpSingleStep?:true;
 mvpSeasonal?:import('./mvp-seasonal.js').SeasonalPersonalContext;
 mvpSeeds?:{buildingId:string;stock:number|null;initial?:number;claimed:number;saved:number;personal?:{lastSeen?:import('./mvp-hall-knowledge.js').HallReading;shortageAt?:number}};
 mvpKitchen?:{buildingId:string;dining?:{onSite:boolean;seatUsable:boolean;stoveInUse?:boolean};pantry?:{ingredients:Item[];initial:Inventory;stock:Inventory|null;lastSeen?:import('../world/mvp-pantry.js').MvpPantryKnowledge;priorShortageAt?:number}};
 basinFamily?:{action:import('./basin-household.js').BasinFamilyAction;label:string}[];
 basinHome?:import('./basin-home.js').BasinHomeAction[];
 basinDeed?:Array<{label:string;action:import('./basin-deeds.js').BasinDeedAction}>;
 basinFieldMemory?:string;
 basinFarm?:import('./basin-farm.js').BasinFarmAction[];
 basinQuarry?:FormalOpportunity[];
 basinWood?:import('./mvp-basin.js').BasinWoodAction;
 mvpWoodcraft?:{buildingId:string;onSite:boolean;personal?:true;fixtures:Array<{id:import('./mvp-woodcraft.js').MvpWoodcraftFixtureId;name:string;condition:number;woodCost:number;workMinutes:number;lastSeenAt?:number}>};
 mvpReserve?:import('../server/mvp-reserve.js').MvpReserveFacts;
 mvpDrinking?:{thirst:number;canDrink:boolean};
 mvpInterpretations?:FormalOpportunity[];
 relationshipMemories?:import('./relationship-memory.js').RelationshipMemories;
 foreign?:{origin:string;notice:string;choices:FormalOpportunity[]};
 outside?:{origin:string;awayFromHome?:boolean;notice:string;choices:FormalOpportunity[]};
 formal?:{/** Current read-only harvest/meal forecasts, never saved authority. */harvestMeals?:{atMinute:number;plots:Array<{plotId:string;minutes:number}>};socialAppointmentNotes?:string;personalFoodGiftNotes?:string;/** Current narrow selfcare menu; independent of display-only knownAge. */unknownAgeSelfCare?:FormalOpportunity[];personalFoodProcessing?:import('./personal-food-processing.js').PersonalFoodProcessing;personalFoodFreshness?:import('./personal-food-freshness.js').PersonalFoodFreshness;foodCoverage?:import('./food-coverage.js').ResidentFoodCoverage;aboard?:boolean;passenger?:boolean;expressiveEvacuationOnly?:boolean;careWithdrawalOnly?:boolean;waterRecoveryOnly?:boolean;familyTravelling?:boolean;frontier?:boolean;suzhouGarden?:boolean;age:number;/** Display only; null means unknown, absent supports old decision contexts. */knownAge?:number|null;productiveFarming?:boolean;familyNotes?:string;hasBed?:boolean;sleepRecoveryPerHour?:number;planSteps?:number;opportunities:FormalOpportunity[]};
 actor:Pick<Resident,'id'|'name'|'traits'|'hunger'|'energy'|'health'|'inventory'|'skills'|'intention'|'at'|'homeId'|'lastFailure'|'recentActions'> & {coins?:number;agency?:Resident['agency'];barterEligible?:boolean};
 bounds:{width:number;height:number};minute:number;season:Season;weather:World['weather'];
 people:Array<Pick<Resident,'id'|'name'|'at'|'intention'|'status'> & {inside?:string|null;roomAt?:Vec|null;relation:Relation|null;talkEligible?:boolean;interactionEligible?:boolean;barterEligible?:boolean;talkDistance?:number;bodyObservation?:import('./body-observation.js').BodyObservation}>;
 mvpKnownSources?:Array<{id:string;kind:Resource['kind'];foodItem?:'fruit';at:Vec}>;
 buildings:KnownBuilding[];resources:Array<Pick<Resource,'id'|'at'|'kind'|'amount'|'foodItem'>&{waterBlocked?:boolean}>;plots:Array<Pick<Plot,'id'|'at'|'ownerId'>&{crop:Pick<NonNullable<Plot['crop']>,'definition'|'growth'|'wateredDay'>|null;observed?:import('./crop-observation.js').CropObservation}>;knownLand:Array<{id:string;at:Vec}>;offers:Offer[];proposals:Proposal[];memories:Memory[];
}
export interface ModelDecision {intention:string;actions:Action[];}
export interface Snapshot {mapRevision?:string;world:World;valleySpiritCounsel?:ValleySpiritCounselState;foodCoverage?:import('./food-coverage.js').SettlementFoodCoverage;serverTime:string;version:string;capabilities:{active:string[];pending:string[]};}
