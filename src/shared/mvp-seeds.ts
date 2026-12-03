/** Finite, persisted MVP seed reserve. No daily replenishment. */
export interface MvpSeeds {
 version:1; adoptedAt:number; initial:8; stock:number;
 claimed:Record<string,number>; saved:Record<string,number>;
}
/** Omitted quantity preserves the one-unit action in old saved plans. */
export type MvpSeedAction={type:'mvpCollectSeed';quantity?:number}|{type:'mvpSaveSeed';quantity?:number};
