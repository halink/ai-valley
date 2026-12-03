extends RefCounted

const Parcels = preload("res://town_parcels.gd")
const COLORS := {"产权": Color("#955649"), "限期用地": Color("#986fa4"), "工地": Color("#d18932"), "农田": Color("#54773c"), "水源": Color("#227c8c"), "灾情": Color("#bf4d3e")}

static func site(kind: String, at: Dictionary, title: String, description: String, width := 1, height := 1) -> Dictionary:
	return {"kind":kind,"box":Rect2i(int(at.x),int(at.y),width,height),"title":title,"note":description,"color":COLORS[kind]}

static func collect(w: Dictionary, layer: int) -> Array[Dictionary]:
	var sites: Array[Dictionary] = []
	var people := {"commons":"全镇公有"}
	for r: Dictionary in w.get("residents", []): people[r.id] = str(r.name)
	if layer == 1:
		for p in Parcels.records(w):
			if p.has("retiredBy"): continue
			var note := Parcels.owner_name(w,people,str(p.currentOwner))
			if p.has("fromPartition"): note += " · 分界 "+str(p.fromPartition)+" · 入口 "+Parcels.cell(p.access)
			sites.append(site("产权",p,"建设用地 #%d" % [int(p.parcelIndex)+1],note,int(p.width),int(p.height)))
		for a: Dictionary in w.get("landRights",{}).get("applications",[]):
			if a.status != "review" and (a.status != "registered" or float(a.get("expiresAt",0)) <= float(w.minute)): continue
			var note := str(people.get(a.applicantId,"申请人未记载"))
			if a.has("privateParcelIndex"): note += " · 私有地 #%d 牧用" % [int(a.privateParcelIndex)+1]
			if a.get("revision") is Dictionary: note += " · "+str({"renew":"原约续期","amend":"已改用途","handover":"已接手工程"}.get(a.revision.get("kind"),"复核"))
			sites.append(site("限期用地",a.at,"待复核地块" if a.status == "review" else "已登记的限期用地",note,int(a.width),int(a.height)))
		for job: Dictionary in w.get("construction",{}).get("projects",[]):
			if job.get("reserved") != true: continue
			sites.append(site("工地",job.at,str(job.name),"施工保留范围",int(job.width),int(job.height)))
	elif layer == 2:
		for p: Dictionary in w.get("plots",[]):
			var crop: Variant = p.get("crop")
			var detail := "空田"
			if crop is Dictionary:
				var definition: Dictionary = w.get("definitions",{}).get(crop.get("definition",""),{})
				detail = str(definition.get("data",{}).get("name","已播种")) + " · 生长进度 " + str(crop.get("growth",0))
			sites.append(site("农田",p.at,str(people.get(p.get("ownerId"),"未登记"))+"的田",detail))
		for s: Dictionary in w.get("resources",[]):
			if s.get("kind") != "spring": continue
			var damaged: Variant = s.get("floodDamage")
			var note := "淤塞，等候清理" if damaged is Dictionary and damaged.get("clearedAt") == null else "实存 %d 份清水" % int(s.get("amount",0))
			sites.append(site("水源",s.at,"井泉",note))
	return sites
