export type StationHomeOperation='read'|'offer'|'sign'|'refuse'|'meet'|'sleep'|'visit'|'stop'|'resume'|'turnBack'|'eat'|'keep'|'takeChild'|'putChildDown'|'shareRations'|'settleChild';
export interface StationHomeAction {type:'stationHome';operation:StationHomeOperation;houseId:string;agreementId?:string;carriedChildId?:string;pickup?:StationDependent['last']}
export interface StationDependent {carrier:string|null;held:boolean;assentEvent?:string;rations?:{id:string;at:number;guardian:string;route:string;progress:number;lots:{quantity:number;producedAt:number;expiresAt:number}[];water:2}[];fedAt?:number;feeding?:{guardian:string;began:number;route:string;progress:number};last?:{at:import('./types.js').Vec;inside:string|null;roomAt:import('./types.js').Vec|null};}
export interface StationMember {dependent?:StationDependent;id:string;oldBed:number;bed:number;guardians:string[];signed:number|null;ready:number|null;vote?:'continue'|'reverse';mealDue?:number}
export interface StationTenancy {
 id:string;source:string;opened:number;ends:number;members:StationMember[];
 status:'offered'|'declined'|'expired'|'moving'|'atHome'|'visiting';registered?:number;
 trip?:{rationStop?:number;fedAt?:number;direction:'home'|'valley';from?:'home'|'valley';lost?:string[];returnOnly?:'home'|'valley';progress:number;duration:number;updated:number;paused:boolean};
 facts:{id:string;at:number;text:string}[];
}
export interface StationHouse {
 id:string;name:string;origin:string;owner:string;recorded:number;known:string[];
 beds:{number:number;resident:string|null;rest?:{began:number;updated:number;remaining:number}}[];
 agreements:StationTenancy[];
}
export function foundingStationHouse(minute:number):StationHouse {
 return {id:'west-post-bunkhouse',name:'西岭驿西厢',origin:'西岭驿',owner:'西岭驿公舍',recorded:minute,known:[],
  beds:[0,1,2].map(number=>({number,resident:null})),agreements:[]};
}

export const stationCarrying=(w:import('./types.js').World,id:string)=>w.stationHouse?.agreements.some(a=>['offered','moving','visiting'].includes(a.status)&&a.members.some(m=>m.dependent?.held&&(m.id===id||m.dependent.carrier===id)))??false;
