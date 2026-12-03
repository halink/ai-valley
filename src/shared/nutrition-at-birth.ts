import type {Item} from './types.js';
import type {FoodLot} from './food.js';

/** One actual portion from the gestator's own inventory. A missing original lot stays unknown. */
export interface PersonalMeal {
 eventId:string;at:number;personId:string;item:Item;quantity:1;nutrition:number;hungerBefore:number;hungerAfter:number;
 lots?:FoodLot[];
}
export interface NutritionAtBirth {proposalId?:string;before?:PersonalMeal;during?:PersonalMeal;}
