import {frontierSleepFactor} from './frontier-body.js';
import {isDeepStrictEqual} from 'node:util';
import {physiologyDefaults,mvpPhysiologyDefaults,laterLifeSleepFactor} from '../shared/physiology.js';
import type {ContentDefinition,Resident,World} from '../shared/types.js';
import {processDefinition} from './process-definitions.js';
import {ageYears} from './time.js';
import {hasMvpKitchen} from './mvp-pantry.js';
export const physiologyDefinition=(w:World,key?:string)=>processDefinition(w,'life/physiology',physiologyDefaults,'life',key);
export function initializePhysiology(w:World){physiologyDefinition(w,'life/physiology@1');for(const r of [...w.residents,...(w.migration?.contacts.flatMap(c=>c.person?[c.person]:[])??[])])r.physiologyDefinition??='life/physiology@1';}
export function physiology(w:World,r:Resident){const rules=physiologyDefinition(w,r.physiologyDefinition??'life/physiology@1').rules;const factor=laterLifeSleepFactor(ageYears(r.bornAt,w.minute),rules)*frontierSleepFactor(w,r);return factor===1?rules:{...rules,sleepEnergy:rules.sleepEnergy*factor};}

const id='life/physiology',baseline=id+'@1';
export function ordinaryMvpPhysiology(w:World){return hasMvpKitchen(w)&&!Object.hasOwn(w,'simulationOnly')&&!Object.hasOwn(w,'formalRainProvenance')&&!Object.hasOwn(w,'formalBerryFixtureAnchor');}
const nativeDefinition=(version:number):ContentDefinition=>({id,version,kind:'life',dependencies:[],data:{...mvpPhysiologyDefaults}});
const isNative=(d:ContentDefinition|undefined)=>d!==undefined&&d.version>=2&&isDeepStrictEqual(d,nativeDefinition(d.version));
/** Only the ordinary public world's startup/fresh-world creation adopts the
 * new balance. Never overwrite a non-baseline definition, rebind a corpse,
 * alter an existing choice, or credit health, food or energy on adoption. */
export function adoptMvpPhysiology(w:World):boolean {
 if(!ordinaryMvpPhysiology(w))return false;
 const current=w.activeDefinitions[id],old=w.definitions[baseline];
 if(current!==undefined&&current!==baseline&&!isNative(w.definitions[current]))return false;
 if(old!==undefined&&(old.id!==id||old.version!==1||old.kind!=='life'||old.dependencies.length||!isDeepStrictEqual({...physiologyDefaults,...old.data},physiologyDefaults)))return false;
 const candidates=w.residents.filter(r=>r.status==='alive'&&(r.physiologyDefinition===undefined||r.physiologyDefinition===baseline));
 if(!candidates.length)return false;
 let binding=current&&current!==baseline?current:undefined;
 if(!binding){
  binding=Object.keys(w.definitions).find(key=>isNative(w.definitions[key])&&key===id+'@'+w.definitions[key].version);
  if(!binding){let version=2;while(Object.hasOwn(w.definitions,id+'@'+version))version++;
   binding=id+'@'+version;w.definitions[binding]=nativeDefinition(version);
  }
 }
 physiologyDefinition(w,baseline);
 w.activeDefinitions[id]=binding;
 for(const r of candidates)r.physiologyDefinition=binding;
 return true;
}
