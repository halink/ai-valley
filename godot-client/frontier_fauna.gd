extends Node3D

const Snapshot = preload("res://snapshot.gd")
const WILD := {"deer":"鹿","boar":"野猪","wolf":"灰狼","fox":"赤狐","duck":"野鸭","hare":"野兔"}
const FARM := {"chicken":"鸡","goat":"山羊","sheep":"绵羊","cow":"奶牛","duck":"家鸭"}
const FISH := {"perch":"湖鲈","carp":"河鲤","catfish":"夜鲶","bream":"雨鲂","snapper":"海鲷","cod":"寒水鳕","crucian":"冬鲫"}
const HABITATS := {"river":"河流","lake":"湖泊","coast":"海岸"}
const ACTIVITY := {"forage":"觅食","drink":"饮水","rest":"休息","flee":"躲避","hunt":"追猎","raid":"接近村落","defend":"警戒","roam":"巡视","shelter":"畜舍内","transport":"护送中","migrate":"迁徙","feeding":"觅食","resting":"休息","evadingFlood":"避洪","seekingDeepWater":"枯水寻深","isolated":"原水点已断开"}
const STATUS := {"alive":"在世","dead":"已死亡","crated":"运输笼中","released":"已出笼"}
var entries := {}
var figures := {}
var prototypes := {}
var craft
var snapshot_key := -1

static func coords(p: Variant) -> String:
	return "(%d, %d)" % [p.x,p.y] if Snapshot.valid_position(p) else "地点未知"

func update(w: Dictionary, room_id: String) -> void:
	var hazards: Dictionary = w.get("frontierHazards",{})
	var industry: Dictionary = w.get("industry",{})
	var owners:=PackedStringArray()
	for p in w.get("residents",[]):owners.append(str(p.id)+"/"+str(p.name))
	var key := hash([w.id,owners,w.get("wildlifeRegions",[]),hazards.get("beasts",[]),hazards.get("wildIntake",{}),industry.get("animals",[]),industry.get("livestockCargo",[]),industry.get("fishing",{}),room_id])
	if key == snapshot_key: return
	snapshot_key = key
	entries.clear()
	for a in hazards.get("beasts",[]):
		_animal(w,a,"野生",WILD,str(a.get("species","")),room_id)
	var intake: Variant = hazards.get("wildIntake")
	if intake is Dictionary and not entries.has(intake.id):
		var phase := str({"source":"原驿溪岸","road":"原驿路途中","valley":"已入谷待实地放归","stranded":"原址停留","dead":"已离世"}.get(intake.status,intake.status))
		var text := PackedStringArray([str(intake.name)+" · 野兔 · "+phase,"身份 "+str(intake.id),"原籍 "+str(intake.origin)])
		if intake.status == "source": text.append("溪岸现存食源 %d 份，水源 %d 份。" % [intake.sourceFood,intake.sourceWater])
		if not Snapshot.valid_position(intake.get("at")): text.append("距谷口 %.1f / %d 分钟驿程。" % [intake.progress,intake.duration])
		else: text.append("原址 "+coords(intake.at))
		if intake.get("carrierId") is String:
			var person_name := str(intake.carrierId)
			for p in w.get("residents",[]):
				if p.id == intake.carrierId: person_name = p.name
			for c in w.get("migration",{}).get("contacts",[]):
				if c.id == intake.carrierId: person_name = c.name
			text.append("经手人 "+person_name+" · 实走 %s 分钟基准里程" % intake.walked)
		if intake.get("animal") is Dictionary: text.append("健康 %.1f · 饥饿 %.1f · 口渴 %.1f" % [intake.animal.health,intake.animal.hunger,intake.animal.thirst])
		entries[intake.id]={"id":intake.id,"name":str(intake.name)+"（野兔）","group":"谷外个体","detail":"\n".join(text),"at":intake.get("at"),"style":"hare","show":false,"archive":true}
	for a in industry.get("animals",[]):
		_animal(w,a,"畜禽",FARM,str(a.get("kind","")),room_id)
	for a in industry.get("livestockCargo",[]):
		if entries.has(a.id): continue
		_animal(w,a,"运输笼",FARM,str(a.get("kind","")),room_id)
	for pool_id in industry.get("fishing",{}):
		var pool: Dictionary = industry.fishing[pool_id]
		var shoal: Variant = pool.get("shoal")
		var at: Variant = shoal.get("at") if shoal is Dictionary else null
		var id := "fish-pool:"+str(pool_id)
		var habitat := str(HABITATS.get(pool.get("habitat"),"水域"))
		var detail := PackedStringArray(["水域 "+str(pool_id)+" · "+habitat,"鱼群现存 %s 份" % str(pool.amount)])
		if shoal is Dictionary:
			detail.append("鱼群位置 "+coords(at)+" · "+str(ACTIVITY.get(shoal.get("activity"),"活动未知")))
			detail.append("栖地锚点 "+coords(shoal.get("anchor")))
		for k in pool.get("species",{}):
			var stock: Dictionary = pool.species[k]
			detail.append("%s %s 份 · 捕获 %s · 被食 %s · 繁殖 %s · 迁入/出 %s/%s" % [FISH.get(k,k),stock.amount,stock.get("caught","—"),stock.get("eaten","—"),stock.get("born","—"),stock.get("arrived","—"),stock.get("departed","—")])
		if not pool.has("species"): detail.append("现存资料没有分种记录。")
		entries[id]={"id":id,"name":habitat+"鱼群","group":"鱼群","detail":"\n".join(detail),"at":at,"style":"shoal","archive":"shoal:"+str(pool_id),"show":room_id.is_empty() and Snapshot.valid_position(at) and shoal.get("activity")!="isolated" and float(pool.amount)>0}
	for region in w.get("wildlifeRegions",[]):
		var counts := {}
		var lines := PackedStringArray(["当前在场 %d 只野生动物" % region.individuals.size()])
		for member in region.individuals:
			counts[member.species]=int(counts.get(member.species,0))+1
		for species in counts:
			lines.append(str(WILD.get(species,species))+" "+str(counts[species])+" 只")
		for member in region.individuals:
			lines.append(str(member.id)+" · "+str(WILD.get(member.species,member.species)))
		if not region.incoming.is_empty():lines.append("正前往本地区的个体 "+", ".join(PackedStringArray(region.incoming)))
		for event in region.get("recent",[]):lines.append("第 %d 分钟 · %s" % [int(event.at),str(event.text)])
		var key_id: String="wild-region:"+str(region.id)
		entries[key_id]={"id":key_id,"name":str(region.name),"group":"地区种群","detail":"\n".join(lines),"area_at":region.at,"show":false}
	for id in figures.keys():
		if not entries.has(id) or not entries[id].show:
			var item: Node3D=figures[id]
			remove_child(item)
			item.queue_free()
			figures.erase(id)
	for id in entries:
		var e: Dictionary = entries[id]
		if not e.show: continue
		if not figures.has(id):
			var unit := _figure(str(e.style))
			unit.set_meta("fauna_id",id)
			add_child(unit)
			figures[id]=unit
		var at: Dictionary = e.model_at if e.has("model_at") else e.at
		figures[id].position=Vector3(at.x,.015,at.y)

func _animal(w:Dictionary,a:Dictionary,group:String,names:Dictionary,species:String,room_id:String) -> void:
	var id := str(a.id)
	var at: Variant = a.get("at")
	var inside: Variant = a.get("inside")
	var model_at: Variant = a.get("roomAt") if inside != null else at
	var can_show: bool = group!="运输笼" and a.get("status")=="alive" and Snapshot.valid_position(model_at) and ((inside==null and room_id.is_empty()) or inside==room_id)
	var label := str(names.get(species,species))
	if a.get("givenName") is String: label = str(a.givenName)+"（"+label+"）"
	var lines := PackedStringArray([group+" · "+str(STATUS.get(a.get("status"),"状态未知")),"身份 "+id])
	if group=="运输笼":
		lines.append("登记容器 "+str(a.get("container","未知")))
	elif inside != null:
		lines.append("室内 "+str(inside)+" · "+coords(a.get("roomAt")))
	elif Snapshot.valid_position(at):
		lines.append(("最后记录的位置 " if a.get("status")=="dead" else "位置 ")+coords(at))
	if group=="野生":
		if a.get("sourceStation") is String:
			lines.append("原籍 "+str(a.sourceStation)+" · 现场放归")
			var intake: Variant = w.get("frontierHazards",{}).get("wildIntake")
			if intake is Dictionary and intake.id == id and intake.status == "released":
				lines.append("驿路实走 %d 分钟基准里程，谷内护送 %d 格。" % [intake.walked,intake.landWalked])
		for region in w.get("wildlifeRegions",[]):
			for member in region.individuals:
				if member.id==id:lines.append("当前地区 "+str(region.name))
		var journey: Variant=a.get("regionalJourney")
		if journey is Dictionary:
			lines.append("正在迁移　%s → %s\n%s\n目的位置 %s · 尚余计划步数 %d" % [journey.fromName,journey.toName,journey.reason,coords(journey.site.at),journey.path.size()])
		if a.get("regionalHome") is Dictionary:lines.append("迁入食源 "+str(a.regionalHome.foodId)+" · 饮水地点 "+coords(a.regionalHome.waterAt))
	if a.has("ownerId"):
		var owner:=str(a.ownerId)
		for p in w.get("residents",[]):
			if p.id==owner:
				owner=str(p.name)
				break
		lines.append("所有人 "+owner)
	for pair in [["den","巢穴"],["barnId","畜舍"],["pastureId","牧场"],["habitatId","栖地"],["motherId","母亲"],["sireId","父亲"]]:
		if a.has(pair[0]) and a[pair[0]] != null: lines.append(pair[1]+" "+(coords(a[pair[0]]) if pair[0]=="den" else str(a[pair[0]])))
	var state := PackedStringArray()
	for pair in [["health","健康"],["hunger","饥饿"],["thirst","口渴"],["energy","体力"],["product","可收产物"]]:
		if a.has(pair[0]): state.append("%s %.1f" % [pair[1],float(a[pair[0]])])
	if not state.is_empty(): lines.append(" · ".join(state))
	var act: Variant = a.get("activity")
	if act is Dictionary: lines.append(str(ACTIVITY.get(act.get("kind"),"活动"))+" · "+str(act.get("reason","")))
	if a.get("pregnancy") is Dictionary: lines.append("孕期 · 预计世界第 %d 分钟分娩" % int(a.pregnancy.dueAt))
	if a.get("deathAt") != null: lines.append("死亡于世界第 %d 分钟" % int(a.deathAt))
	entries[id]={"id":id,"name":label,"group":group,"detail":"\n".join(lines),"at":at,"model_at":model_at,"style":species,"show":can_show,"archive":true}

func _figure(style:String) -> Node3D:
	if not prototypes.has(style):
		var prototype:=Node3D.new()
		var fur = craft.mat({"deer":"b09767","boar":"735b4c","wolf":"8c9390","fox":"ad694d","hare":"a99a83","goat":"c8baa3","sheep":"ded2bb","cow":"aaa18b","chicken":"bc8c5b","duck":"799680"}.get(style,"a5967a"))
		var dark=craft.mat("645c4f")
		if style=="shoal":
			# A single habitat marker denotes the aggregate stock recorded in the card.
			var ring:=TorusMesh.new()
			ring.inner_radius=.39
			ring.outer_radius=.46
			ring.rings=16
			ring.ring_segments=4
			craft.mesh(prototype,ring,Vector3(0,.055,0),craft.mat("83b8b0"))
			craft.stone(prototype,Vector3(0,.105,0),Vector3(.56,.105,.23),craft.mat("587e83"),1)
		elif style in ["chicken","duck"]:
			craft.orb(prototype,Vector3(0,.29,0),Vector3(.55,.40,.38),fur)
			craft.orb(prototype,Vector3(.23,.53,0),Vector3(.26,.27,.25),fur)
			craft.box(prototype,Vector3(.39,.52,0),Vector3(.17,.07,.12),craft.mat("c89d56"))
			if style=="chicken": craft.stone(prototype,Vector3(.23,.68,0),Vector3(.15,.10,.11),craft.mat("a35243"),1)
		else:
			var small := style=="hare"
			craft.orb(prototype,Vector3(0,.61,0),Vector3(1.15,.58,.50),fur)
			craft.orb(prototype,Vector3(.49,.84,0),Vector3(.47,.38,.36),fur)
			for x in [-.31,.31]:
				for z in [-.15,.15]:craft.rod(prototype,Vector3(x,.04,z),Vector3(x,.47,z),.058,.85,dark)
			for z in [-.10,.10]:
				var tip:=Vector3(.40,1.35 if small or style=="deer" else 1.11,z*1.4)
				craft.rod(prototype,Vector3(.48,.96,z),tip,.062,.30,dark if style in ["deer","goat"] else fur)
				if style=="deer":craft.rod(prototype,tip-Vector3(0,.12,0),tip+Vector3(.12,-.03,0),.035,.23,dark)
			if style in ["fox","wolf"]:craft.rod(prototype,Vector3(-.45,.65,0),Vector3(-.94,.52,.04),.135,.38,fur)
			if style=="boar":craft.orb(prototype,Vector3(.73,.72,0),Vector3(.20,.16,.28),dark)
			if small:prototype.scale=Vector3(.52,.55,.55)
		craft.batch(prototype)
		prototypes[style]=prototype
	return prototypes[style].duplicate()

func _notification(what:int) -> void:
	if what==NOTIFICATION_PREDELETE:
		for p in prototypes.values():p.free()
