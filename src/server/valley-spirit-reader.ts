import {ValleySpiritAlmanac,type ValleySpiritAlmanacAuthority} from './valley-spirit-almanac.js';
import type {SqliteValleySpiritAlmanacReader} from './valley-spirit-almanac-store.js';
import type {ValleySpiritJournal} from './valley-spirit.js';
export function parseValleySpiritAlmanacId(params:URLSearchParams):string|null {
 if([...params.keys()].length!==1)return null;
 const id=params.get('entryId');
 return id&&/^valley-almanac-[a-f0-9]{64}$/.test(id)?id:null;
}
type JournalReader=Pick<ValleySpiritJournal,'publicWeatherPermission'|'resolveSource'|'publicNarrationInput'>;
export interface ValleySpiritPublicReaders {
 almanac(entryId:string):ReturnType<ValleySpiritAlmanac['get']>;
 latestAlmanac():
  {status:'ready';worldId:string;permissionVersion:number;entry:NonNullable<ReturnType<ValleySpiritAlmanac['get']>>}|
  {status:'objective-only';worldId:string;permissionVersion:number}|{status:'unavailable'};
}
/** Intentionally has no transport, generation, store/write or scheduling seam. */
export function createValleySpiritPublicReaders(journal:JournalReader,reader?:Pick<SqliteValleySpiritAlmanacReader,'read'>&Partial<Pick<SqliteValleySpiritAlmanacReader,'matchesReviewedSources'|'withPublicationSnapshot'|'readHistoryForPresentation'>>):ValleySpiritPublicReaders {
 const authority:ValleySpiritAlmanacAuthority={
  permission:()=>journal.publicWeatherPermission(),
  resolve:ref=>journal.resolveSource(ref),
  readCurrent:refs=>journal.publicNarrationInput(refs),
  matchesReviewedSources:entry=>{
   const current=journal.publicNarrationInput(entry.packet.points.map(p=>p.sourceRef));
   return !!current&&current.worldId===entry.packet.worldId&&current.permissionVersion===entry.packet.permissionVersion&&
    reader?.matchesReviewedSources?.(entry,current.records)===true;
  },
 };
 const almanac=reader?new ValleySpiritAlmanac({read:()=>reader.readHistoryForPresentation?.()??reader.read(),replace:()=>false},authority):null;
 const publication=<T>(read:()=>T):T|null=>{
  try{return reader?.withPublicationSnapshot?reader.withPublicationSnapshot(read):read();}catch{return null;}
 };
 return {
  almanac:id=>publication(()=>almanac?.get(id)??null),
  latestAlmanac:()=>{
   const observed=journal.publicNarrationInput();
   if(!observed)return {status:'unavailable'};
   const {worldId,permissionVersion}=observed;
   const entry=publication(()=>almanac?.latest(worldId,permissionVersion)??null);
   const current=journal.publicWeatherPermission();
   if(!current?.publicWeather||current.version!==permissionVersion)return {status:'unavailable'};
   return entry?{status:'ready',worldId,permissionVersion,entry}:{status:'objective-only',worldId,permissionVersion};
  },
 };
}
