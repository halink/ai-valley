import type {Vec} from './types.js';
export type JointAsset='home'|'plot'|'parcel';
export interface JointInterest {personId:string;units:string;sourceEstate:string;registeredAt:number|null}
export interface Buyout {
 id:string;buyer:string;price:number;at:number;until:number;known:Record<string,number>;signatures:Record<string,number>;
 status:'open'|'refused'|'purchased'|'expired'|'cancelled';endedAt:number|null;reason:string|null;
}
export interface JointTitle {
 id:string;assetKind:JointAsset;assetId:string;label:string;site:Vec&{width?:number;height?:number};estate:string;
 openedAt:number;registryId:string;denominator:string;interests:JointInterest[];readers:Record<string,number>;buyouts:Buyout[];purchasedBy:string|null;partitionedBy?:string;
 succession:{estate:string;at:number;heirs:string[];units:string;denominator:string}[];
}
export interface JointDesignation {id:string;ownerId:string;assetKind:JointAsset;assetId:string;label:string;site:JointTitle['site'];at:number;registryId:string;endedAt:number|null;outcome:'pending'|'withdrawn'|'registered'|'unavailable'}
export interface JointTitles {version:1;worldId:string;adoptedAt:number;designations:JointDesignation[];titles:JointTitle[]}
export type JointOperation='designateJoint'|'withdrawJoint'|'readTitle'|'offerBuyout'|'consentBuyout'|'refuseBuyout'|'closeBuyout';
export const jointOperation=(value:string):value is JointOperation=>['designateJoint','withdrawJoint','readTitle','offerBuyout','consentBuyout','refuseBuyout','closeBuyout'].includes(value);
