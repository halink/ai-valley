extends RefCounted

const STATUS := {"offered":"等待逐人签署","declined":"已拒绝或撤回","expired":"原约关闭","moving":"驿路途中","atHome":"居于西厢","visiting":"回谷探访"}

static func populate(book) -> void:
	var h = book.world.get("stationHouse")
	if not h is Dictionary: return
	var lines := PackedStringArray(["地点　%s　　产权　%s" % [h.origin,h.owner],"开档登记　%s" % book._clock(h.recorded)])
	for bed in h.get("beds",[]):
		var id = bed.get("resident")
		var occupant: String = book._name(book.people,id,"原住户") if id is String else "空床"
		var sleeping: String = "　留宿中，余 %s 分钟" % book._num(bed.rest.remaining) if bed.get("rest") is Dictionary else ""
		lines.append("%d 号床　%s%s" % [int(bed.number)+1,occupant,sleeping])
	book._add("station-house/"+str(h.id),str(h.name)+" · 房与床","\n".join(lines))
	for a in h.get("agreements",[]):
		var source: String = book._name(book.facilities,a.source,"原宅")
		var details := PackedStringArray(["原宅　%s　　目的地　%s" % [source,h.name]])
		for m in a.members:
			var guards := PackedStringArray()
			for id in m.guardians: guards.append(book._name(book.people,id,"监护人"))
			var consent := "本人已签" if m.get("signed") != null else "尚未亲签"
			if m.get("dependent") is Dictionary:
				consent = "幼儿由在册监护人分别签约"
				if m.dependent.get("carrier") is String: consent += "，具名抱送 "+book._name(book.people,m.dependent.carrier,"原监护人")
				for food in m.dependent.get("rations", []):
					for lot in food.lots: details.append("%s　原批次%s份，制作%s，到期%s；供给者%s，两人合用清水2份。原件 %s" % [book._clock(food.at),book._num(lot.quantity),book._clock(lot.producedAt),book._clock(lot.expiresAt),book._name(book.people,food.guardian,"监护人"),food.id])
			details.append("%s　原 %d 号床 → 西厢 %d 号床　%s%s" % [book._name(book.people,m.id,"原住户"),int(m.oldBed)+1,int(m.bed)+1,consent,"　同行监护 "+ "、".join(guards) if not guards.is_empty() else ""])
		if a.get("trip") is Dictionary:
			details.append("距谷口 %s / %s 分钟，向%s%s" % [book._num(a.trip.progress),book._num(a.trip.duration),"西岭驿" if a.trip.direction=="home" else "谷口","，已停步" if a.trip.paused else ""])
		for f in a.facts: details.append("%s　%s" % [book._clock(f.at),f.text])
		book._add("station-agreement/"+str(a.id),str(h.name)+" · "+str(STATUS.get(a.status,a.status)),"\n".join(details),a.source,str(a.facts.back().id) if not a.facts.is_empty() else "")
