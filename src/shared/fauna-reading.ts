import type {Vec} from './types.js';
import type {FishSpecies,FishSpeciesStock} from './fish-species.js';

export interface FaunaReading {
 at?:Vec;
 roomId?:string|null;
 roomAt?:Vec|null;
 ownerId?:string;
 health?:number;
 thirst?:number;
 hunger?:number;
 fish?:Partial<Record<FishSpecies,FishSpeciesStock>>;
 total?:number;
 description:string;
}
