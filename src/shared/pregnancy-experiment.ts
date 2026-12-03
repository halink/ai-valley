export const PREGNANCY_EXPERIMENT='gestation-care-lab@1';
export const PREGNANCY_LAB_ID='valley-frontier-local-gestation-lab-';
export interface LaborObservation {
 parentId:string;conceivedAt:number;dueAt:number;caseId:string;from:number;through:number;
}
export interface ExperimentalLabor extends LaborObservation {
 startedAt:number;hunger:number;thirst:number;caseSource:string;caseSeverity:number;startId:string;
 care:Array<{agreementId:string;providerId:string;minutes:number;lastAt:number}>;
 meal?:import('./nutrition-at-birth.js').PersonalMeal;
 extraHunger:number;lastAt:number;endedByDeath?:{at:number;deathId:string;recordId:string};birth?:{at:number;id:string;childId:string;recordId:string};
}
export interface PregnancyExperiment {
 definition:typeof PREGNANCY_EXPERIMENT;worldId:string;enabledAt:number;
 watching:Record<string,LaborObservation>;labors:ExperimentalLabor[];
}
