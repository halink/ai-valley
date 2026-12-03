import type {Item} from '../shared/types.js';
import type {FerryLoad,FerryTrip} from '../shared/ferry.js';

/** Version 1 game units, including packaging. One pilot is already allowed for in the hull design. */
const cargoPacking={
 springSeed:[1,2],summerSeed:[1,2],winterSeed:[1,2],seed:[1,2],
 springRoot:[1,2],summerRoot:[1,2],winterRoot:[1,2],turnip:[1,2],
 wood:[12,25],stone:[25,5],plank:[5,15],ore:[18,6],coal:[8,12],bar:[12,3],
 water:[1,2],berry:[1,2],grain:[2,3],fruit:[1,3],meal:[1,3],fish:[2,4],
 egg:[1,3],milk:[2,3],cheese:[1,2],bread:[1,4],preserve:[2,3],gameMeat:[3,5],
 fodder:[4,55],manure:[5,9],compost:[5,9],herb:[1,4],medicine:[1,2],
 fiber:[2,36],cloth:[2,14],wool:[3,52],sapling:[3,25],
 chickCrate:[5,25],goatCrate:[48,140],sheepCrate:[60,158],duckCrate:[8,40],cowCrate:[420,980],
 axeKit:[4,12],pickKit:[5,15],rodKit:[2,12],spearKit:[3,18],
 perch:[2,4],carp:[2,4],catfish:[3,5],bream:[2,4],snapper:[2,4],cod:[3,5],crucian:[1,3],
 duckEgg:[1,3],driedFish:[1,2],
} satisfies Record<Item,[number,number]>;

export function ferryLoadProfile(capacity:number):NonNullable<FerryTrip['loadProfile']> {
 return {version:1,limit:{kg:capacity*80,litres:capacity*160},perPassenger:{kg:80,litres:100}};
}
export function shipmentLoad(item:Item,quantity:number):FerryLoad {
 const [kg,litres]=cargoPacking[item];
 return {kg:kg*quantity,litres:litres*quantity};
}
export function ferryFits(trip:FerryTrip,slots=0,extra?:FerryLoad) {
 const passengers=trip.seats.filter(s=>s.status==='aboard'||s.status==='reserved').length;
 const cargo=(trip.cargo??[]).filter(c=>c.status==='accepted'||c.status==='aboard');
 if(passengers+cargo.reduce((sum,c)=>sum+c.units,slots)>trip.capacity)return false;
 const profile=trip.loadProfile;
 if(!profile)return true;
 if(cargo.some(c=>!c.load))return false;
 let kg=passengers*profile.perPassenger.kg+(extra?.kg??0);
 let litres=passengers*profile.perPassenger.litres+(extra?.litres??0);
 for(const c of cargo){kg+=c.load!.kg;litres+=c.load!.litres;}
 return kg<=profile.limit.kg&&litres<=profile.limit.litres;
}
