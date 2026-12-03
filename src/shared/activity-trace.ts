import type {Action,Vec} from './types.js';

export interface ActivityTrace {
 planId:string;
 step:number;
 phase:'selected'|'travel'|'working'|'completed'|'interrupted'|'ended'|'scheduled';
 actionType:Action['type'];
 operation?:string;
 disasterId?:string;
 blockedAt?:Vec;
}

const actions:Readonly<Partial<Record<Action['type'],string>>>={
 accept:'接受交换',adoption:'办理收养',infantEstate:'办理幼儿原宅单项修护',childStay:'接应幼儿临时借宿',receptionMail:'递送同住变更原信',mealProxy:'办理备餐委托',adultPresence:'陪伴照看',agency:'安排生活协助',
 basinQuarry:'东北矿口勘采',basinFamily:'全户合迁西坡',basinDeed:'到地界办理权契',basinHome:'南口西坡住宅',basinFarm:'南口耕地往返',basinWood:'踏查南口林缘',build:'营造房屋',buildingMigration:'搬迁建筑',bury:'安葬',
 businessRelocation:'迁移商铺',care:'照护',civic:'办理公共事务',commons:'取用公共服务',
 construction:'参与工程',culture:'参与聚会',debt:'处理借贷',design:'绘制或研习图纸',
 economy:'经营买卖',education:'参与教学',emergencyCare:'安排紧急照护',employment:'办理聘约',
 familyConsent:'答复家人',familyRelocation:'商议家庭迁居',ferry:'办理渡运',foreignTrade:'办理镇外贸易',
 frontierHazard:'应对灾情',fosterChild:'接养孩子',funerary:'办理身后事',health:'安排诊疗',
 homeReply:'回复同住邀请',household:'办理家务',industry:'从事生产',inviteHome:'邀请同住',
 landRights:'办理用地',lastWish:'留下或查阅心愿',learn:'学艺',leave:'离谷',
 lodge:'借宿',longCare:'参与长期照护',mvpAgedFruitEat:'吃落果',mvpAgedFruitPickup:'捡落果',
 offer:'提出交换',outsideAid:'办理谷外接应',personalFoodGift:'分享食物',pregnancyPreparation:'做孕期准备',
 premises:'办理场地租用',production:'加工物资',promise:'核对约定',propose:'与人商议',
 publicDuty:'值守',regionSurvey:'外出勘察',respond:'回应提议',separate:'商议分开',
 settle:'安家',shareFoodSource:'告知食物来源',social:'与人来往',socialAppointment:'安排会面',
 stayOutside:'在谷外停留',tendChild:'照料孩子',travelToValley:'朝山谷赶路',travelWithFamily:'与家人同行',
 visitorJourney:'行旅',waterSupply:'办理供水',move:'步行',wait:'自选停留',
 talk:'当面交谈',sleep:'睡觉',eat:'进食',cook:'做饭',
 plant:'播种',water:'浇田',harvest:'收获',gather:'采集',
 travelWithChild:'带孩子入谷',
};

export function activityDescription(a:Action):string {
 if(a.type==='wait')return `自选停留 ${a.minutes} 分钟`;
 if(a.type==='sleep')return `休息 ${a.minutes} 分钟`;
 if(a.type==='socialAppointment'&&a.operation==='wait')return '在约定地点等候';
 if(a.type==='waterSupply'&&['drink','drinkPublic','drinkCarried'].includes(a.operation))return '饮水';
 if(a.type==='waterSupply'&&a.operation==='setRainBucket')return '到檐下安放雨桶';
 if(a.type==='waterSupply'&&a.operation==='takeRainBucket')return '到檐下取回原雨桶';
 if(a.type==='design'&&a.operation==='guideWater')return '在田边用器引水';
 if(a.type==='commons'&&a.operation==='borrowFamilyBeds')return '与孩子一起借宿';
 if(a.type==='production'&&a.operation==='plantCrop')return '播种';
 if(a.type==='production'&&a.operation==='saveCultivar')return '留种';
 return actions[a.type]??'办理已选事项';
}
