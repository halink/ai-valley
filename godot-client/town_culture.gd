extends RefCounted

const Goods = preload("res://town_economy.gd")
const KINDS := {"wedding":"婚礼","festival":"节庆","memorial":"追思"}
const STATUS := {"planned":"筹备中","held":"举行中","finished":"已结束","unheld":"未举行","cancelled":"已取消"}
const SEASONS := ["春","夏","秋","冬"]
const SCHOOL_SUBJECTS := {"farming":"农事","building":"建造","care":"基础照护"}
const SAILING_STATUS := {"posted":"已公示","sailing":"行船中","held":"已停船","docked":"已靠岸","completed":"已结束","cancelled":"已取消"}

static func occasion_id(event: Dictionary) -> String:
	var id: Variant = event.get("occasionId")
	if id == null and event.get("kind") == "conversation":
		id = event.get("conversationId")
	return id if id is String and id.begins_with("occasion:") else ""

static func name_for(book, id: Variant) -> String:
	return book._name(book.people, id, "姓名未记载")

static func date_label(value: Variant) -> String:
	if not (value is int or value is float): return "日期未记载"
	var minute := floori(float(value))
	var day := floori(minute / 1440.0)
	return "第%d年%s%02d日 %02d:%02d" % [floori(day / 112.0) + 1, SEASONS[posmod(floori(day / 28.0),4)],posmod(day,28) + 1, floori(posmod(minute,1440)/60.0),posmod(minute,60)]

static func attendance(book, entry: Dictionary, status: String) -> String:
	var minutes: Variant = entry.get("minutes")
	var outcome := "已报名"
	if entry.get("withdrawnAt") != null:
		outcome = "已退出 · " + book._clock(entry.withdrawnAt)
	elif minutes is float or minutes is int:
		if minutes > 0: outcome = "已到场"
		elif status in ["finished","unheld"]: outcome = "报名后缺席"
		elif status == "cancelled": outcome = "取消前未到场"
		else: outcome = "已报名，尚未到场"
	var line := "%s　%s　报名 %s" % [name_for(book,entry.get("personId")),outcome,book._clock(entry.get("acceptedAt"))]
	if entry.get("firstAttendedAt") != null: line += "　到场 " + book._clock(entry.firstAttendedAt)
	return line + "　在场 %s 分钟，举行后 %s 分钟" % [book._num(minutes),book._num(entry.get("celebratedMinutes"))]

static func describe(book, e: Dictionary, recent: Array, source: Dictionary) -> String:
	var lines := PackedStringArray(["主办　"+name_for(book,e.get("hostId"))])
	if not source.is_empty():
		var basis: String = {"hosted":"本人实办","attended":"本人实际参加","learned":"本人接受过亲授"}.get(e.get("repeat",{}).get("basis"),"原场依据")
		lines.append("重办自「%s」　%s，%s" % [source.get("name",""),date_label(source.get("openedAt")),basis])
	if e.get("kind")=="wedding": lines.append("共同主办　%s　%s" % [name_for(book,e.get("cohostId")),"已同意" if e.get("cohostAccepted")==true else "未有现行同意"])
	if e.get("kind")=="memorial": lines.append("追思对象　"+name_for(book,e.get("subjectId")))
	lines.append("地点　%s %s" % [book._name(book.facilities,e.get("buildingId"),"场所未记载"),Goods.cell(e.get("at"))])
	lines.append("提出　%s\n预约　%s 至 %s　容量 %s 人" % [book._clock(e.get("createdAt")),book._clock(e.get("start")),book._clock(e.get("end")),book._num(e.get("capacity"))])
	if e.get("openedAt") != null: lines.append("实际开始　"+book._clock(e.openedAt))
	if e.get("endedAt") != null: lines.append("结案　%s　%s" % [book._clock(e.endedAt),str(e.get("reason","原因未记载"))])
	var prep: Dictionary = e.get("preparation",{})
	lines.append("\n布置　%s / %s 分钟　需 %s" % [book._num(prep.get("worked")),book._num(prep.get("minutes")),Goods.amounts(prep.get("required"))])
	if prep.get("supplierId") is String: lines.append("布置供料　%s　尚在现场 %s" % [name_for(book,prep.supplierId),Goods.amounts(prep.get("held"))])
	if prep.get("completedAt") != null:
		lines.append("布置完成　"+book._clock(prep.completedAt))
		if prep.get("clearedAt") != null: lines.append("已收拾　"+book._clock(prep.clearedAt))
		elif e.get("status") in ["finished","cancelled","unheld"]: lines.append("布置待收拾")
	lines.append("\n报名与到场")
	for entry in book._objects(e.get("participants")): lines.append(attendance(book,entry,str(e.get("status",""))))
	for answer in book._objects(e.get("declines")): lines.append("%s　%s 自行谢绝这次重办" % [date_label(answer.get("at")),name_for(book,answer.get("personId"))])
	lines.append("\n茶点与余料")
	var contributions: Array = book._objects(e.get("contributions"))
	if contributions.is_empty(): lines.append("当前登记无现场供应。")
	var donors := {}
	for c in contributions:
		var name_label := name_for(book,c.get("donorId"))
		if c.get("proposalId") is String: name_label += "（公款采购）"
		donors[c.get("id")]=name_label
		lines.append("%s　送达 %s　交入 %s　现余 %s" % [name_label,book._clock(c.get("at")),Goods.amounts(c.get("supplied")),Goods.amounts(c.get("inventory"))])
	for t in book._objects(e.get("taken")):
		var origin := "　来自 %s" % donors[t.contributionId] if donors.has(t.get("contributionId")) else ""
		lines.append("%s 领取 %s × 1　%s%s" % [name_for(book,t.get("personId")),Goods.item(t.get("item")),book._clock(t.get("at")),origin])
	for speech in book._objects(e.get("statements")):
		lines.append("现场原话　%s，%s：“%s”" % [book._clock(speech.get("at")),name_for(book,speech.get("speakerId")),str(speech.get("text",""))])
	var sponsor: Dictionary = e.get("sponsorship",{})
	if not sponsor.is_empty():
		lines.append("\n公共赞助　" + str(sponsor.get("proposalId","")))
		lines.append("列名供货　%s　限 %s 份，每份 %s 钱　期限至 %s" % [name_for(book,sponsor.get("hostId")),book._num(sponsor.get("quantity")),book._num(sponsor.get("unitPrice")),book._clock(sponsor.get("expiresAt"))])
		lines.append("预算 %s 钱　实付 %s 钱　退回 %s 钱" % [book._num(sponsor.get("limit")),book._num(sponsor.get("spent")),book._num(sponsor.get("refunded"))])
		for receipt in book._objects(sponsor.get("receipts")):
			var coin_id := str(receipt.get("coinId",""))
			lines.append("%s　%s%s" % [book._clock(receipt.get("at")),str(receipt.get("text","")),"　钱账 "+coin_id if not coin_id.is_empty() else ""])
	if not recent.is_empty(): lines.append(Goods.originals(book,recent))
	else: lines.append("\n当前快照没有关联到此活动的原文。")
	return "\n".join(lines)

static func schedule(book, events: Array, by_id: Dictionary, grouped: Dictionary) -> void:
	var timeline: Array[Dictionary] = []
	for e in events:
		if not (e.get("id") is String and (e.get("start") is float or e.get("start") is int)): continue
		var source: Dictionary = by_id.get(e.get("repeat",{}).get("sourceId"),{})
		var title := "%s · %s%s　%s　%s" % [KINDS.get(e.get("kind"),"活动"),str(e.get("name","名称未记载")),"（重办）" if not source.is_empty() else "",STATUS.get(e.get("status"),"状态未记载"),date_label(e.start)]
		timeline.append({"time":e.start,"live":e.get("status") in ["planned","held"],"id":"occasion/"+e.id,"title":title,
			"detail":describe(book,e,grouped.get(e.id,[]),source),"facility":e.get("buildingId"),"at":e.get("at"),"site":"活动场所","source":str(source.get("id",""))})
	for lesson in book._objects(book.world.get("education",{}).get("lessons")):
		if not (lesson.get("id") is String and (lesson.get("start") is float or lesson.get("start") is int)): continue
		var name: String = SCHOOL_SUBJECTS.get(lesson.get("subject"),"课程")
		var state: String = {"scheduled":"已公示","finished":"已结课","cancelled":"已取消"}.get(lesson.get("status"),"状态未记载")
		var note := "教师　%s\n场所　%s\n约定　%s 至 %s\n已授课　%s 分钟" % [name_for(book,lesson.get("teacherId")),book._name(book.facilities,lesson.get("buildingId"),"未记载"),date_label(lesson.start),date_label(lesson.get("end")),book._num(lesson.get("taught"))]
		timeline.append({"time":lesson.start,"live":lesson.get("status")=="scheduled","id":"calendar/lesson/"+lesson.id,
			"title":"课堂 · %s　%s　%s" % [name,state,date_label(lesson.start)],"detail":note,"facility":lesson.get("buildingId"),"site":"课堂"})
	var docks: Dictionary = book._index(book.world.get("infrastructure",{}).get("assets"))
	for trip in book._objects(book.world.get("ferries",{}).get("trips")):
		if not (trip.get("id") is String and (trip.get("departAt") is float or trip.get("departAt") is int)): continue
		var origin: Dictionary = docks.get(trip.get("sourceId"),{})
		var destination: Dictionary = docks.get(trip.get("destinationId"),{})
		var route := "%s → %s" % [origin.get("name","原码头"),destination.get("name","原目的港")]
		var note := "班次　%s\n承运人　%s\n原预约　%s\n实际到岸　%s" % [route,name_for(book,trip.get("operatorId")),date_label(trip.departAt),date_label(trip.get("arrivedAt"))]
		timeline.append({"time":trip.departAt,"live":trip.get("phase") in ["posted","sailing","held","docked"],"id":"calendar/ferry/"+trip.id,
			"title":"船班 · %s　%s　%s" % [route,SAILING_STATUS.get(trip.get("phase"),"状态未记载"),date_label(trip.departAt)],"detail":note,"at":origin.get("access"),"site":"原码头"})
	for plot in book._objects(book.world.get("plots")):
		var crop: Variant = plot.get("crop")
		if not crop is Dictionary or not (crop.get("planted") is float or crop.get("planted") is int): continue
		var note := "播种　%s\n田主　%s\n地点　%s" % [date_label(crop.planted),name_for(book,plot.get("ownerId")),Goods.cell(plot.get("at"))]
		timeline.append({"time":crop.planted,"live":false,"id":"calendar/crop/"+str(plot.get("id")),
			"title":"播种 · %s　%s" % [Goods.cell(plot.get("at")),date_label(crop.planted)],"detail":note,"at":plot.get("at"),"site":"在田作物"})
	for harvest in book._objects(book.world.get("events")):
		if harvest.get("workCompleted",{}).get("action") != "harvest" or not harvest.get("id") is String: continue
		timeline.append({"time":harvest.at,"live":false,"id":"calendar/harvest/"+harvest.id,
			"title":"实收 · %s　%s" % [Goods.cell(harvest.get("place")),date_label(harvest.at)],"detail":str(harvest.get("text","")),"at":harvest.get("place"),"site":"原收获地"})
	timeline.sort_custom(func(a: Dictionary,b: Dictionary) -> bool:
		if a.live != b.live: return a.live
		if a.time == b.time: return a.id < b.id
		return a.time < b.time if a.live else a.time > b.time
	)
	var today := date_label(book.world.get("minute")).get_slice(" ",0)
	var summary := "现行约定及举行中的活动按时刻在前。往期记事从近到远。播种取仍在田的真实作物，实收取近期工作原件。"
	if timeline.is_empty(): summary = "这一刻尚无已登记的活动、课程、班次或在田作物。"
	book._add("calendar/today","生活历 · "+today,summary)
	for row in timeline:
		book._add(row.id,row.title,row.detail,row.get("facility"),"",row.get("at"),row.site,str(row.get("source","")))

static func populate(book) -> void:
	var grouped := {}
	for event in book._objects(book.world.get("events")):
		var key := occasion_id(event)
		if key.is_empty() or not event.get("text") is String: continue
		if not grouped.has(key): grouped[key]=[]
		grouped[key].append(event)
	var state: Dictionary = book.world.get("culture",{})
	var events: Array = book._objects(state.get("settledEvents"))
	events.append_array(book._objects(state.get("events")))
	var by_id := {}
	var words := {}
	for e in events:
		by_id[e.get("id")] = e
		for speech in book._objects(e.get("statements")): words[speech.get("id")] = speech
	schedule(book,events,by_id,grouped)
	for t in book._objects(state.get("teachings")):
		var source: Dictionary = by_id.get(t.get("sourceId"),{})
		var speech: Dictionary = words.get(t.get("statementId"),{})
		if source.is_empty() or speech.is_empty(): continue
		var status := str({"offered":"待答复","accepted":"亲自接受","declined":"本人谢绝"}.get(t.get("status"),""))
		if t.get("status") == "offered" and book.world.get("minute",0) >= t.get("expiresAt",0): status = "已逾期"
		var lines := PackedStringArray(["原场次　%s　%s" % [source.get("name",""),book._clock(source.get("openedAt"))],
			"当场原话　%s：“%s”" % [name_for(book,t.get("teacherId")),speech.get("text","")],
			"当面传给　%s　%s" % [name_for(book,t.get("learnerId")),book._clock(t.get("offeredAt"))]])
		if t.get("responseAt") != null: lines.append("本人答复　%s　%s" % [book._clock(t.responseAt),status])
		book._add("teaching/"+str(t.get("id")),"节庆传授 · %s　%s" % [source.get("name",""),status],"\n".join(lines),source.get("buildingId"),"",source.get("at"),"原聚会场所")
	for c in book._objects(state.get("customs")):
		var source: Dictionary = by_id.get(c.get("sourceId"),{})
		var adopted: Dictionary = by_id.get(c.get("occasionId"),{})
		var original: Dictionary = words.get(c.get("statementId"),{})
		var practice: Dictionary = words.get(c.get("practiceId"),{})
		if source.is_empty() or adopted.is_empty() or original.is_empty() or practice.is_empty(): continue
		var lines := PackedStringArray(["原场次　%s　%s" % [source.get("name",""),book._clock(source.get("openedAt"))],
			"%s 当时说：“%s”" % [name_for(book,original.get("speakerId")),original.get("text","")],
			"传授记录　"+str(c.get("teachingId",""))])
		for t in book._objects(state.get("teachings")):
			if t.get("id") == c.get("teachingId"): lines.append("亲授　%s　接受学习　%s" % [book._clock(t.get("offeredAt")),book._clock(t.get("responseAt"))])
		lines.append("另场采纳　%s　%s" % [adopted.get("name",""),book._clock(c.get("at"))])
		lines.append("%s 当时说：“%s”" % [name_for(book,c.get("practitionerId")),practice.get("text","")])
		book._add("custom/"+str(c.get("practiceId")),"地方习俗 · "+str(adopted.get("name","")),"\n".join(lines),adopted.get("buildingId"),"",adopted.get("at"),"采纳场所")
