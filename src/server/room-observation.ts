import {roomLayout} from '../shared/rooms.js';
import type {World} from '../shared/types.js';
/** Derived from the same authoritative layout as indoor pathing; never saved. */
export function roomObservation(world:World){
 const nineGardens=world.map.suzhouGarden?.districts.some(d=>d.garden!==undefined)??false;
 const observable=nineGardens?world.buildings:world.buildings.filter(b=>b.kind==='home'||b.kind==='lodge');
 return {worldId:world.id,revision:world.revision,rooms:observable.map(b=>({buildingId:b.id,...roomLayout(world,b)}))};
}
