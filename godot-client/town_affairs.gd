class_name ValleyTownAffairs
extends PanelContainer

signal occasion_selected(occasion_id: String)
signal disaster_selected(disaster_id: String)
signal site_selected(at: Dictionary)
signal facility_selected(building_id: String)
signal event_selected(event_id: String)
signal dismissed

const Art = preload("res://valley_interface_style.gd")
const Culture = preload("res://town_culture.gd")
const StationHouse = preload("res://town_station_house.gd")
const WaterMail = preload("res://town_water_mail.gd")
const Records = preload("res://town_economy.gd")
const CATEGORIES := ["议事", "营造", "家户", "生态", "商路", "节庆"]
const EMPTY := ["当前快照还没有公共事务记录。", "当前快照还没有工程或设施记录。", "当前快照还没有家户或迁居记录。", "当前快照还没有生态记录。","当前快照还没有对外报价或货运记录。","当前世界还没有登记节庆、婚礼或追思。"]
const MEASURES := {"installRack":"共屋设备安装","service":"公共服务","salesTax":"销售税","repair":"公共维修","construction":"工程拨款","careSupport":"照护资助","pension":"养老给付","education":"助学","foodReserve":"储备口粮","reserveCredit":"公粮赊购","festivalSponsor":"节庆餐食赞助","fixtureRemoval":"设备拆卸"}
const STATES := {"open":"表决中","approved":"已通过","rejected":"未通过","unfunded":"资金或条件不足","proposed":"已提议","planned":"已计划","active":"进行中","paused":"暂停","abandoned":"搁置","cancelled":"已取消","completed":"已完成","removed":"已拆除","accepted":"已接受","travelling":"在途中","arrived":"已抵达","expired":"已到期","warning":"预警","ended":"已结束"}
const SPECIES := {"boar":"野猪","wolf":"灰狼","deer":"鹿","hare":"野兔","fox":"赤狐","duck":"野鸭"}
const EVENT_KINDS := {"duty":"公共值班","trade":"交易","construction":"营造","birth":"出生","death":"离世","burial":"安葬","arrival":"来访","departure":"离谷","relationship":"关系","care":"照护","hazard":"灾情","production":"生产"}
const MAX_RECENT_EVENTS := 40

var world: Dictionary = {}
var facilities := {}
var people := {}
var rows: Array[Dictionary] = []
var category: OptionButton
var listing: ItemList
var detail: RichTextLabel
var occasion_archive: Button
var source_occasion: Button
var locator: Button
var original_button: Button
var close: Button
var selected := ""
var record_index: Dictionary = {}

func _ready() -> void:
	add_theme_stylebox_override("panel", Art.leaf(Vector4(14, 12, 14, 12), Color(1.09, 1.07, 1.02)))
	var page := VBoxContainer.new()
	page.add_theme_constant_override("separation", 6)
	add_child(page)
	var bar := HBoxContainer.new()
	page.add_child(bar)
	var title := Label.new()
	title.text = "镇务簿"
	title.add_theme_font_override("font", Art.hand())
	title.add_theme_font_size_override("font_size", 22)
	title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	bar.add_child(title)
	category = OptionButton.new()
	category.accessibility_name = "镇务类别"
	for category_name in CATEGORIES: category.add_item(category_name)
	bar.add_child(category)
	close = Button.new()
	close.text = "合上"
	close.accessibility_name = "合上镇务簿"
	bar.add_child(close)
	close.pressed.connect(func(): dismissed.emit())
	listing = ItemList.new()
	listing.accessibility_name = "镇务条目"
	listing.size_flags_vertical = Control.SIZE_EXPAND_FILL
	listing.custom_minimum_size.y = 48
	listing.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	listing.add_theme_stylebox_override("panel", Art.leaf(Vector4(6, 4, 6, 4), Color(.96, .95, .90)))
	listing.add_theme_stylebox_override("selected", Art.brush(Color(Art.JADE_WASH, .55)))
	listing.add_theme_stylebox_override("selected_focus", Art.brush(Color(Art.JADE_WASH, .65)))
	listing.add_theme_color_override("font_color", Art.INK)
	listing.add_theme_color_override("font_selected_color", Art.INK)
	page.add_child(listing)
	detail = RichTextLabel.new()
	detail.accessibility_name = "条目详情与事件原文"
	detail.bbcode_enabled = false
	detail.selection_enabled = true
	detail.add_theme_font_override("normal_font", Art.prose())
	detail.add_theme_font_size_override("normal_font_size", 17)
	detail.add_theme_color_override("default_color", Art.INK)
	detail.custom_minimum_size.y = 48
	detail.size_flags_vertical = Control.SIZE_EXPAND_FILL
	page.add_child(detail)
	locator = Button.new()
	locator.text = "查看所在设施"
	locator.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
	var actions := HBoxContainer.new()
	page.add_child(actions)
	actions.add_child(locator)
	original_button = Button.new()
	original_button.text = "查原文"
	actions.add_child(original_button)
	original_button.pressed.connect(func():
		var picks := listing.get_selected_items()
		if not picks.is_empty() and not str(rows[picks[0]].event).is_empty(): event_selected.emit(rows[picks[0]].event)
	)
	occasion_archive = Button.new()
	occasion_archive.text = "完整活动档案"
	actions.add_child(occasion_archive)
	occasion_archive.pressed.connect(func():
		if selected.begins_with("occasion/"): occasion_selected.emit(selected.trim_prefix("occasion/"))
		elif selected.begins_with("disaster/"): disaster_selected.emit(selected.trim_prefix("disaster/"))
		else:
			var picks := listing.get_selected_items()
			if not picks.is_empty() and rows[picks[0]].has("source_disaster"): disaster_selected.emit(rows[picks[0]].source_disaster)
	)
	source_occasion = Button.new()
	source_occasion.text = "查重办所据的原场"
	source_occasion.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
	page.add_child(source_occasion)
	source_occasion.pressed.connect(_open_source_occasion)
	locator.pressed.connect(_locate)
	category.item_selected.connect(func(_index: int):
		selected = ""
		_refresh()
	)
	listing.item_selected.connect(_select)
	visibility_changed.connect(func():
		if is_visible_in_tree(): _refresh()
	)
	_refresh()

func set_snapshot(payload: Dictionary) -> void:
	var next: Variant = payload.get("world", payload)
	if not next is Dictionary: next = {}
	if world.get("id", null) != next.get("id", null):
		selected = ""
	world = next
	if is_node_ready() and is_visible_in_tree(): _refresh()

func _objects(value: Variant) -> Array[Dictionary]:
	var found: Array[Dictionary] = []
	if value is Array:
		for item in value:
			if item is Dictionary: found.append(item)
	return found

func _index(items: Variant) -> Dictionary:
	var found := {}
	for item in _objects(items):
		if item.get("id") is String and item.id != "": found[item.id] = item
	return found

func _clock(value: Variant) -> String:
	if not (value is float or value is int): return "时间未记载"
	var m := floori(float(value))
	return "第 %d 天 %02d:%02d" % [floori(m/1440.0)+1, floori(posmod(m,1440)/60.0), posmod(m,60)]

func _name(index: Dictionary, id: Variant, fallback: String) -> String:
	if not id is String or not index.has(id): return fallback
	return str(index[id].get("name", fallback))

func _num(value: Variant) -> String:
	if not (value is int or value is float): return "未记载"
	if float(value) == floorf(float(value)): return str(int(value))
	return String.num(float(value), 2)

func _add(key: String, title: String, body: String, facility: Variant = null, event: String = "", site: Variant = null, site_name := "地点", origin_occasion := "") -> void:
	rows.append({"id":key,"title":title,"body":body,"facility":facility if facilities.has(facility) else "","event":event,"site":site if _valid_site(site) else null,"site_name":site_name,"origin_occasion":origin_occasion})

func _valid_site(at: Variant) -> bool:
	if not at is Dictionary or not Records.Snapshot.valid_position(at): return false
	var map: Dictionary = world.get("map",{})
	return at.x==floor(at.x) and at.y==floor(at.y) and at.x>=0 and at.y>=0 and at.x<map.get("width",0) and at.y<map.get("height",0)

func _refresh() -> void:
	if category == null: return
	var scroll := listing.get_v_scroll_bar().value
	var prior_titles := PackedStringArray()
	for row in rows: prior_titles.append(row.title)
	rows.clear()
	facilities = _index(world.get("buildings"))
	people = _index(world.get("residents"))
	if world.get("mode") == "formal":
		record_index = Records.record_index(self) if category.selected in [1,4] else {}
		match category.selected:
			0: _civic()
			1: _projects()
			2: _households()
			3: _ecology()
			4:
				Records.trade(self,record_index)
				WaterMail.populate(self)
			5: Culture.populate(self)
		_recent_events(category.selected)
	var titles := PackedStringArray()
	var chosen := -1
	for i in rows.size():
		titles.append(rows[i].title)
		if rows[i].id == selected: chosen = i
	if prior_titles != titles:
		listing.clear()
		for title in titles: listing.add_item(title)
		listing.get_v_scroll_bar().set_deferred("value", scroll)
	if rows.is_empty():
		selected = ""
		detail.text = "等待正式世界快照。" if world.is_empty() else (EMPTY[category.selected] if world.get("mode") == "formal" else "镇务簿需连接正式世界。")
		locator.hide()
		original_button.hide()
		occasion_archive.hide()
		source_occasion.hide()
		return
	if chosen < 0: chosen = 0
	listing.select(chosen)
	_show_details(chosen)

func _show_details(index: int) -> void:
	if index < 0 or index >= rows.size(): return
	var row := rows[index]
	var body := String(row.title) + "\n\n" + String(row.body)
	if detail.text != body: detail.text = body
	selected = row.id
	original_button.visible = not str(row.event).is_empty()
	var is_disaster := selected.begins_with("disaster/") or row.has("source_disaster")
	occasion_archive.visible = selected.begins_with("occasion/") or is_disaster
	occasion_archive.text = "灾情与应对记录" if is_disaster else "完整活动档案"
	source_occasion.visible = not str(row.get("origin_occasion","")).is_empty()
	locator.visible = row.facility != "" or row.site != null
	if row.site != null: locator.text = "定位 · " + str(row.site_name) + " " + Records.cell(row.site)
	elif locator.visible: locator.text = "定位 · " + _name(facilities, row.facility, "设施")

func _select(index: int) -> void:
	_show_details(index)

func _open_source_occasion() -> void:
	var picks := listing.get_selected_items()
	if picks.is_empty(): return
	var source := str(rows[picks[0]].get("origin_occasion",""))
	if source.is_empty(): return
	for i in rows.size():
		if rows[i].id != "occasion/" + source: continue
		listing.select(i)
		_show_details(i)
		listing.ensure_current_is_visible()
		return

func _locate() -> void:
	var picks := listing.get_selected_items()
	if picks.is_empty(): return
	var row := rows[picks[0]]
	if row.site != null:
		site_selected.emit(row.site)
		return
	var id: String = row.facility
	if facilities.has(id): facility_selected.emit(id)

func _civic() -> void:
	Records.food_reserves(self)
	Records.reserve_credits(self)
	Records.shop_reserve_sales(self)
	var civic: Dictionary = world.get("civic", {})
	var econ: Dictionary = world.get("economy", {})
	if econ.has("treasury"):
		var totals: Dictionary = civic.get("totals", {})
		_add("treasury","公共金库","库款 %s 钱\n累计捐款 %s 钱，工资 %s 钱，采购 %s 钱。" % [_num(econ.treasury),_num(totals.get("donations")),_num(totals.get("wages")),_num(totals.get("procurement"))])
	for p in _objects(civic.get("proposals")):
		var measure: Dictionary = p.get("measure",{})
		var votes: Dictionary = p.get("votes",{})
		var desc := "%s提出，%s截止。\n已投赞成 %d 票，反对 %d 票。" % [_name(people,p.get("proposerId"),"未记名居民"),_clock(p.get("closesAt")),votes.values().count(true),votes.values().count(false)]
		if measure.get("kind") == "festivalSponsor":
			var name_label := str(measure.get("occasionId",""))
			var culture: Dictionary = world.get("culture",{})
			var occasions: Array = _objects(culture.get("events")) + _objects(culture.get("settledEvents"))
			for e in occasions:
				if e.get("id") == measure.get("occasionId"): name_label = str(e.get("name",name_label))
			desc += "\n场次　%s　现场供货人　%s\n采购上限　%s 份餐食，每份 %s 钱" % [name_label,_name(people,measure.get("hostId"),"未记名"),_num(measure.get("quantity")),_num(measure.get("unitPrice"))]
		if p.get("executionError") is String: desc += "\n" + String(p.executionError)
		_add("civic/"+str(p.id),"%s · %s" % [MEASURES.get(measure.get("kind"),"公共议案"),STATES.get(p.get("status"),"状态未记载")],desc,p.get("buildingId"))
	for ticket in _objects(civic.get("paymentTickets")):
		var coin: Dictionary = ticket.get("coin",{})
		var code := str(ticket.get("id",""))
		var funding := "公粮储备　"+str(ticket.get("reserveId")) if ticket.has("reserveId") else "预算　"+str(ticket.get("budgetId",""))
		var payee_title := "店账经办人" if ticket.get("kind") == "reserveShopDelivery" else "收款人"
		var lines := PackedStringArray(["议案　%s　%s" % [ticket.get("proposalId",""),funding],
			"%s　%s　%s" % [payee_title,_name(people,ticket.get("payeeId"),"原收款人"),_clock(ticket.get("at"))],
			"%s　%s × %s 钱，实付 %s 钱" % [ticket.get("subject","履约"),_num(ticket.get("quantity")),_num(ticket.get("unitPrice")),_num(coin.get("amount"))],
			"原履约　%s" % ticket.get("sourceSummary",""),"原钱账　%s → %s" % [coin.get("from",""),coin.get("to","")]])
		if ticket.has("receiptId"): lines.append("入库原单　"+str(ticket.receiptId))
		if ticket.has("creditId"): lines.append("赊购单　"+str(ticket.creditId))
		var review: Dictionary = ticket.get("review",{})
		var review_status := str({"open":"复核中","withdrawn":"已撤回","confirmed":"原款确认","returned":"已返库","expired":"到期释放"}.get(review.get("status"),"已履约"))
		if not review.is_empty():
			lines.append("申请人　%s　期限 %s" % [_name(people,review.get("applicantId"),"原申请人"),_clock(review.get("expiresAt"))])
			lines.append("争议 %s 钱，曾交存 %s 钱，放还 %s 钱，返库 %s 钱。" % [_num(review.get("amount")),_num(review.get("held")),_num(review.get("released")),_num(review.get("repaid"))])
			if review.get("reviewerId") is String: lines.append("独立复核　"+_name(people,review.reviewerId,"原复核人"))
			for entry in _objects(review.get("history")):
				lines.append("%s　%s" % [_clock(entry.get("at")),entry.get("text","")])
				var coin_ids: Array = entry.get("coinIds",[])
				if not coin_ids.is_empty(): lines.append("钱账　"+"、".join(coin_ids))
		_add("payment/"+code,"公共票 %s · %s　%s" % [code,ticket.get("subject","履约"),review_status],"\n".join(lines),ticket.get("buildingId"),str(ticket.get("sourceFact","")))
	for budget in _objects(civic.get("budgets")):
		_add("budget/"+str(budget.id),"专款 · "+_name(facilities,budget.get("buildingId"),"公共场所"),
			"%s至%s\n已付工资 %s / %s 钱；材料已付 %s / %s 钱。" % [_clock(budget.get("startsAt")),_clock(budget.get("expiresAt")),_num(budget.get("paidWages")),_num(budget.get("wageLimit")),_num(budget.get("spentSupplies")),_num(budget.get("suppliesLimit"))],budget.get("buildingId"))
	for b: Dictionary in facilities.values():
		if b.get("ownerId") == "commons":
			_add("commons/"+str(b.id),"公用 · "+str(b.name),"公用设施　%s\n登记容量 %s　完好度 %s。" % [str(b.name),_num(b.get("capacity")),_num(b.get("condition"))],b.id)

func _projects() -> void:
	Records.designs_and_land(self,record_index)
	Records.storage_designs(self,record_index)
	var regions := _index(world.get("regions"))
	var terrain_names := {"woodland":"林坡","rockledge":"岩台","backwater":"回水湾"}
	var survey_status := {"surveyed":"已勘地","notice":"公示中","voting":"表决中","approved":"待返回接入","opened":"已接入","objected":"有人异议","rejected":"未通过","expired":"已过期","cancelled":"已撤回"}
	for survey in _objects(world.get("regionSurveys",{}).get("surveys")):
		var terrain: String = terrain_names.get(survey.get("terrain",""),"草地入口")
		var registered: Dictionary = regions.get(survey.id,{})
		var info := PackedStringArray(["勘察人　"+_name(people,survey.get("applicantId"),"未记名"),"勘察于　"+_clock(survey.get("surveyedAt")),"原边界　"+Records.cell(survey.get("at")),"进展　"+str(survey_status.get(survey.get("status"),"未登记"))])
		if not registered.is_empty(): info.append("接入于　%s　新区入口 %s　登记自然来源 %d 处" % [_clock(registered.get("openedAt")),Records.cell(registered.get("access")),registered.get("sourceIds",[]).size()])
		if survey.get("reason") is String: info.append(survey.reason)
		_add("survey/"+str(survey.id),"边界勘察 · "+terrain,"\n".join(info),null,"",registered.get("access",survey.get("at")),"新区入口" if registered.has("access") else "勘察点")
	for project in _objects(world.get("construction",{}).get("projects")):
		var lines := PackedStringArray(["%s　经办人 %s" % [STATES.get(project.get("status"),"状态未记载"),_name(people,project.get("managerId"),"未记载")]])
		for stage in _objects(project.get("stages")):
			lines.append("%s　%s / %s 分钟" % [stage.get("name","工序"),_num(stage.get("worked")),_num(stage.get("minutes"))])
		lines.append(Records.project_details(self,project,record_index))
		if project.get("reason") is String: lines.append(project.reason)
		var id: Variant = project.get("buildingId")
		if not facilities.has(id):
			id = project.get("boardId")
			if facilities.has(id) and not _valid_site(project.get("at")): lines.append("下方定位到这项工程的公告处。")
		var original := str(project.get("wetFootingReceipt",{}).get("eventId",""))
		_add("project/"+str(project.id),"工程 · "+str(project.name),"\n".join(lines),id,original,project.get("at"),"工地")
	for b: Dictionary in facilities.values():
		var door: Dictionary = b.get("door", {})
		var site := "门口 (%s, %s)" % [_num(door.get("x")),_num(door.get("y"))]
		_add("building/"+str(b.id),str(b.name),"%s\n完好度 %s　登记容量 %s" % [site,_num(b.get("condition")),_num(b.get("capacity"))],b.id)

func _custody_receipts() -> void:
	for mandate in _objects(world.get("production",{}).get("protectedCustody",{}).get("mandates")):
		var petition: Dictionary = mandate.get("childPetition",{})
		if not petition.is_empty():
			var called := _name(people,mandate.get("childId"),"孩子")
			var lines := PackedStringArray(["%s 申请由 %s 完成一次%s，原份额最多支付 %s 钱。" % [called,_name(people,mandate.get("providerId"),"劳动者"),"浇水" if petition.get("operation")=="custodyWater" else "住屋修护",_num(mandate.get("expenseCap"))]])
			for proof in _objects(petition.get("deaths")): lines.append("原凭证　%s　%s" % [_name(people,proof.get("personId"),"原登记人"),proof.get("eventId")])
			if petition.has("qualification"): lines.append("独立见证　%s%s　%s" % ["到访者" if petition.get("external") else "镇民",_name(people,mandate.get("reviewerId"),"见证人"),petition.qualification])
			var latest := ""
			for fact in _objects(petition.get("events")):
				lines.append("%s　%s" % [_clock(fact.get("at")),fact.get("text")])
				latest=str(fact.id)
			var where: Dictionary = mandate.get("locations",{}).get(petition.get("targetId"),{})
			_add("custody-petition/"+str(mandate.id),called+" · 一次必要维护","\n".join(lines),where.get("inside"),latest,where.get("at"),"维护原址")
		for entry in _objects(mandate.get("records")):
			var voucher: Dictionary = entry.get("voucher",{})
			if voucher.is_empty(): continue
			var child := _name(people,mandate.get("childId"),"孩子")
			var coin: Dictionary = voucher.get("coin",{})
			var direction := "维护支出" if entry.get("coins",0)<0 else "销售收入"
			var title := "%s的代管%s · %s钱" % [child,direction,_num(coin.get("amount"))]
			var site: Dictionary = voucher.get("site",{})
			var lines := PackedStringArray(["原委托 %s，份额 %s，原票 %s" % [mandate.id,voucher.get("shareId"),coin.get("id")],str(voucher.get("text","")),"%s → %s　%s 钱" % [coin.get("from"),coin.get("to"),_num(coin.get("amount"))]])
			_add("custody-voucher/"+str(coin.id),title,"\n".join(lines),site.get("inside"),str(voucher.get("eventId","")),site.get("at"),"原收支地点")
			var review: Dictionary = entry.get("appeal",{})
			if review.is_empty(): continue
			lines.append("%s提出异议；封存 %s 钱，已退原份额 %s 钱。" % [_name(people,review.get("applicantId"),"申请人"),_num(review.get("held")),_num(review.get("returned"))])
			for examiner in _objects(review.get("examined")):
				lines.append("%s%s实际查验。%s" % ["到访者" if examiner.get("external") else "镇民",_name(people,examiner.get("id"),"复核人"),examiner.get("qualification")])
			var last := str(voucher.get("eventId",""))
			for fact in _objects(review.get("history")):
				lines.append("%s　%s%s" % [_clock(fact.get("at")),fact.get("text"),"　钱账 "+str(fact.coinId) if fact.has("coinId") else ""])
				last = str(fact.id)
			_add("custody-review/"+str(coin.id),"共屋复核 · "+title,"\n".join(lines),review.get("buildingId"),last)

func _households() -> void:
	StationHouse.populate(self)
	_custody_receipts()
	Records.residential_leases(self)
	for notice in _objects(world.get("emergencyCare",{}).get("helpNotices")):
		var hall: Variant = notice.get("boardBuildingId")
		if not hall is String or notice.get("postedAt") == null: continue
		var status := "已撤回" if notice.get("withdrawnAt") != null else "已到期" if world.get("minute",0)>=notice.get("expiresAt",0) else "已张贴"
		var events: Array = notice.get("eventIds",[])
		var people_read := PackedStringArray()
		for reader in _objects(notice.get("readers")):
			if reader.get("personId")!=notice.get("reporterId"):
				people_read.append("%s　%s%s" % [_name(people,reader.get("personId"),"原读信人"),_clock(reader.get("readAt")),"　曾到原址" if reader.get("visitAt")!=null else ""])
		var body := "%s亲自在%s桌台留言。\n原张贴　%s　到期　%s\n%s" % [notice.get("childName","原报告人"),_name(facilities,hall,"原共屋"),_clock(notice.get("postedAt")),_clock(notice.get("expiresAt")),status]
		if not people_read.is_empty(): body += "\n现场读信\n"+"\n".join(people_read)
		_add("hall-help/"+str(notice.get("id")),"共屋照护留言 · "+str(notice.get("childName","原报告人")),body,hall,str(events.front()) if not events.is_empty() else "")
	var contacts := {}
	for contact in _objects(world.get("migration",{}).get("contacts")): contacts[contact.id] = contact
	for contact: Dictionary in contacts.values():
		var offer: Variant = contact.get("childVisitOffer")
		if offer is Dictionary and offer.get("expiresAt",0)>world.get("minute",0):
			_add("regional-offer/"+str(offer.get("id")),"亲子访谷邀约 · "+str(contact.name),"%s在%s向%s提出同行。答复期限 %s；此时两人仍在原居地。" % [_name(contacts,offer.get("guardianId"),"监护人"),contact.get("origin","原居地"),contact.name,_clock(offer.get("expiresAt"))])
		var trip: Variant = contact.get("journey")
		if not trip is Dictionary or not trip.get("staged") is Dictionary: continue
		var stage: Dictionary = trip.staged
		var family: Variant = stage.get("dependent")
		if not family is Dictionary or family.get("guardianId") != contact.id: continue
		var events: Array = stage.get("eventIds",[])
		var title := "亲子同行" if family.get("assenting",false) else "携幼访谷"
		var info := "%s 与 %s，从%s出发。\n距谷口 %s / %s 分钟路程。\n%s" % [contact.name,_name(contacts,family.get("childId"),"孩子"),stage.get("origin","原居地"),_num(stage.get("progress")),_num(stage.get("duration")),stage.get("reason") if stage.get("reason") is String else "正在走已同意的这一段。"]
		if family.get("assenting",false):
			for id in [contact.id,family.get("childId")]:
				var member: Dictionary = contacts.get(id,{})
				var itinerary: Variant = member.get("journey")
				if not itinerary is Dictionary: continue
				var own: Dictionary = itinerary.get("staged",{}).get("dependent",{})
				var reply: Variant = own.get("ready")
				if reply is Dictionary and reply.get("expiresAt",0)>world.get("minute",0):
					info+="\n%s 本段同意往%s，至%s有效。" % [member.get("name","家人"),"原居地" if reply.get("direction")=="home" else "谷口",_clock(reply.get("expiresAt"))]
		_add("regional/"+str(stage.id),title+" · "+str(contact.name),info,null,str(events.back()) if not events.is_empty() else "")
	var family_names := contacts.duplicate()
	family_names.merge(people)
	for ride in _objects(world.get("migration",{}).get("regionalRescues")):
		var statuses := {"offered":"待接应人答复","agreed":"已约定","searching":"前往原路标","carrying":"正在搬运","delivered":"实际到达","expired":"已到期","declined":"已拒绝","cancelled":"已停止","interrupted":"已中断"}
		var lines := PackedStringArray(["%s · %s" % [ride.get("origin","原驿站"),statuses.get(ride.get("status"),"")], "接应人　"+_name(family_names,ride.get("carrierId"),"家人"), "路标距谷口 %s / %s　落点 %s" % [_num(ride.get("marker")),_num(ride.get("duration")),"谷口" if ride.get("destination")=="valley" else ride.get("origin","原驿站")], "依据　"+("现场危重救护" if ride.get("basis")=="emergency" else "当事人预先约定")])
		var facts := _objects(ride.get("facts"))
		for fact in facts: lines.append("%s　%s" % [_clock(fact.get("at")),str(fact.get("text",""))])
		_add("road-rescue/"+str(ride.get("id")),"驿路接应 · "+_name(family_names,ride.get("patientId"),"当事人"),"\n".join(lines),null,str(facts.back().get("id","")) if not facts.is_empty() else "")
		for change in _objects(ride.get("handoffs")):
			var old_name := _name(family_names,change.get("fromId"),"原护送人")
			var new_name := _name(family_names,change.get("toId"),"接应人")
			var phase := str({"offered":"等待当面答复","declined":"有人拒绝或撤回","expired":"已到期","interrupted":"现场条件已变化","received":"已实际接手"}.get(change.get("status"),""))
			var body := PackedStringArray(["%s · %s，距谷口 %s / %s" % [ride.get("origin","驿路"),phase,_num(change.get("progress")),_num(ride.get("duration"))], "原护送人　%s　拟接应人　%s" % [old_name,new_name], "本次落点　"+str(ride.get("origin","驿站") if ride.get("destination")=="home" else "谷口")])
			var entries: Array = change.get("eventIds",[])
			for fact in facts:
				if entries.has(fact.get("id")): body.append("%s　%s" % [_clock(fact.get("at")),fact.get("text","")])
			_add("road-handoff/"+str(change.get("id")),"途中交接 · "+_name(family_names,ride.get("patientId"),"患者"),"\n".join(body),null,str(entries.back()) if not entries.is_empty() else "")
	for handoff in _objects(world.get("migration",{}).get("regionalCare")):
		var status := str({"offered":"待签与交接","active":"已当面接班","departed":"原监护人已启程","completed":"已返原居地","declined":"已拒绝","withdrawn":"已撤回","expired":"已到期","interrupted":"已中断"}.get(handoff.get("status"),""))
		var lines := PackedStringArray(["原居地　"+str(handoff.get("origin","")), "拟出行　%s　留守　%s　孩子　%s" % [_name(family_names,handoff.get("departingId"),"原监护人"),_name(family_names,handoff.get("caregiverId"),"接班人"),_name(family_names,handoff.get("childId"),"孩子")]])
		var signed: Array = handoff.get("signed",[])
		for id in handoff.get("signers",[]): lines.append("%s　%s" % [_name(family_names,id,"原当事人"),"本人已同意" if id in signed else "尚未同意"])
		if handoff.get("receivedAt")!=null: lines.append("当面确认接班　"+_clock(handoff.receivedAt))
		for fact in _objects(handoff.get("facts")): lines.append("%s　%s" % [_clock(fact.get("at")),str(fact.get("text",""))])
		_add("regional-care/"+str(handoff.get("id")),"留守交班 · %s　%s" % [_name(family_names,handoff.get("childId"),"孩子"),status],"\n".join(lines),handoff.get("townHomeId"),str(handoff.facts.back().id) if not handoff.get("facts",[]).is_empty() else "")
	var aid: Dictionary = world.get("outsideAid",{})
	for draft in _objects(aid.get("hallDrafts")):
		var state := str({"awaiting":"等孩子当面答复","held":"原件在记录人手中","declined":"孩子已拒绝","withdrawn":"记录人已撤回","expired":"已过期","filed":"已投到共屋桌台"}.get(draft.get("status"),""))
		var at: Dictionary = draft.get("at",{})
		var info := "记录人　%s　孩子　%s\n%s　原址（%s，%s）\n%s　%s" % [_name(people,draft.get("authorId"),"记录人"),_name(people,draft.get("childId"),"孩子"),_clock(draft.get("createdAt")),_num(at.get("x")),_num(at.get("y")),"现任监护人在场" if draft.get("basis")=="guardian" else "本人目击当次险情",state]
		if draft.has("assentedAt"): info+="\n孩子本人当面同意　"+_clock(draft.assentedAt)
		var fact_ids: Array = draft.get("facts",[])
		_add("food-help-draft/"+str(draft.id),"孩子的食品求助 · "+state,info,draft.get("buildingId"),str(fact_ids.back()) if not fact_ids.is_empty() else "",at,"当次记录原址")
	var aid_facts := _index(world.get("events"))
	for n in _objects(aid.get("notices")):
		if n.get("relay") is Dictionary:
			_aid_relay(n,aid,family_names,aid_facts)
			continue
		var letter: Variant = n.get("hall")
		if not letter is Dictionary: continue
		var place_label := str({"hall":"共屋原桌台","carried":"持信人随身","gate":"谷口交接点","outbound":"正在镇外原驿路","received":"商行实际收信","stranded":"原件留在现场"}.get(letter.get("status"),"位置未记载"))
		var lines := PackedStringArray(["原件　"+str(n.id),"求助一人　"+str(n.requesterName),"当前原件　"+place_label,"接收期限　"+_clock(n.get("expiresAt"))])
		if letter.has("holderId"): lines.append("持信人　"+_name(family_names,letter.holderId,"原持信人"))
		for fact in _objects(letter.get("history")): lines.append(_clock(fact.get("at"))+"　"+str(fact.get("text","")))
		var mail: Variant = n.get("mail")
		if mail is Dictionary:
			if mail.get("receivedAt")!=null: lines.append("实际送达　"+_clock(mail.receivedAt))
			if mail.get("reply")!=null: lines.append("商行本人答复　"+("愿预留实物" if mail.reply=="accepted" else "谢绝"))
		for shipment in _objects(aid.get("deliveries")):
			if shipment.get("noticeId")==n.id: lines.append("实物单 %s　原预留 %s　实际领取 %s" % [shipment.id,_num(shipment.get("quantity")),_num(shipment.get("collectedQuantity"))])
		var evidence: Array = n.get("eventIds",[])
		_add("hall-food-letter/"+str(n.id),"共屋食品信 · "+str(n.requesterName),"\n".join(lines),letter.get("buildingId"),str(evidence.back()) if not evidence.is_empty() else "")
	for stay in _objects(world.get("commons",{}).get("stays")):
		var guest := _name(people,stay.get("residentId"),"访客")
		var ending: String = str(stay.get("reason")) if stay.get("endedAt") != null else "使用至"+_clock(stay.get("expiresAt"))
		_add("stay/"+str(stay.id),"借宿 · "+guest,"%s在%s登记第%d床。\n%s" % [guest,_name(facilities,stay.get("buildingId"),"共屋"),int(stay.get("bed",0))+1,ending],stay.get("buildingId"))
	for agreement in _objects(world.get("familyRelocation",{}).get("agreements")):
		var members := PackedStringArray()
		for member in _objects(agreement.get("members")): members.append(_name(people,member.get("personId"),"未记名"))
		_add("move/"+str(agreement.id),("问宿 · " if agreement.get("visitHall",false) else "迁居 · ")+_name(facilities,agreement.get("buildingId"),"目的地"),
			"%s\n同行名单：%s\n启程窗口 %s 至 %s" % [STATES.get(agreement.get("status"),"状态未记载"),"、".join(members),_clock(agreement.get("departAfter")),_clock(agreement.get("departBefore"))],agreement.get("buildingId"))
	for b: Dictionary in facilities.values():
		var members := PackedStringArray()
		for id in b.get("residents",[]): members.append(_name(people,id,"未记名"))
		if not members.is_empty():
			_add("home/"+str(b.id),"住户 · "+str(b.name),"登记居住在此：%s。" % "、".join(members),b.id)

func _aid_relay(n: Dictionary, aid: Dictionary, names: Dictionary, facts: Dictionary) -> void:
	var relay: Dictionary = n.relay
	var labels := {"authorized":"谷口待取原信","outFirst":"原信在去苇塘渡途中","firstStation":"实到苇塘渡","offered":"苇塘渡当面等答复","heldAtFirst":"苇塘渡已经交接","returning":"持原信回谷口","gateHeld":"实到谷口，原件仍随身","gate":"原信已实存谷口","outSecond":"原信在去西岭驿途中","received":"西岭驿商行实收","closed":"本次转捎已结束","interrupted":"原信滞留在实际位置"}
	var lines := PackedStringArray(["原信　"+str(n.id),"原件路线　谷口 → %s → 谷口 → %s" % [relay.firstStation,relay.finalStation],"原截止　"+_clock(n.get("expiresAt")),str(labels.get(relay.get("status"),"状态未记载"))])
	if relay.has("firstCarrierId"): lines.append("首段捎信　"+_name(names,relay.firstCarrierId,"首段捎信人"))
	if relay.has("handoffId"): lines.append("苇塘渡接手　"+_name(names,relay.get("holderId"),"接手人"))
	if n.get("withdrawnAt")!=null: lines.append("原求助已撤回　"+_clock(n.withdrawnAt))
	elif n.get("expiresAt",0)<=world.get("minute",0): lines.append("已过原联络期限")
	var mail: Variant = n.get("mail")
	if mail is Dictionary and mail.get("receivedAt")!=null:
		lines.append("商行实收　"+_clock(mail.receivedAt))
		var reply := str({"accepted":"愿预留实物","declined":"谢绝"}.get(mail.get("reply"),"待商行自己答复"))
		lines.append("原信答复　"+reply)
	for shipment in _objects(aid.get("deliveries")):
		if shipment.get("noticeId")==n.id: lines.append("食物交付 %s　原预留 %s　实际领取 %s" % [shipment.id,_num(shipment.get("quantity")),_num(shipment.get("collectedQuantity"))])
	var evidence: Array = n.get("eventIds",[])
	for id in evidence:
		var entry: Dictionary = facts.get(id,{})
		if entry.get("aidRelay")==n.id: lines.append(_clock(entry.get("at"))+"　"+str(entry.get("text","")))
	_add("food-relay/"+str(n.id),"食品原信转捎 · "+str(n.requesterName),"\n".join(lines),null,str(evidence.back()) if not evidence.is_empty() else "",n.get("at"),"原谷口交接点")

func _barn_feed(events: Dictionary) -> void:
	var troughs: Dictionary = world.get("industry",{}).get("barnFeed",{})
	for building_id in troughs:
		var trough: Dictionary = troughs[building_id]
		var name := _name(facilities,building_id,"原畜舍")
		var stocked := int(trough.get("delivered",0))-int(trough.get("consumed",0))
		for lot in _objects(trough.get("lots")):
			var lines := PackedStringArray(["%s　槽内现存 %d / 4 份" % [name,stocked],"%s　%s实际投入 %d 份，原批剩 %d 份" % [_clock(lot.deliveredAt),_name(people,lot.donorId,"原投料人"),int(lot.quantity),int(lot.remaining)]])
			var delivery: Dictionary = events.get(lot.deliveryEventId,{})
			if not delivery.is_empty(): lines.append(str(delivery.get("text","")))
			var latest := str(lot.deliveryEventId)
			for meal in _objects(lot.get("meals")):
				latest = str(meal.eventId)
				var meal_event: Dictionary = events.get(meal.eventId,{})
				lines.append("%s　%s" % [_clock(meal.at),str(meal_event.get("text",str(meal.animalId)+"实际吃下一份饲料。"))])
			_add("barn-feed/"+str(lot.id),"公共食槽 · "+name,"\n".join(lines),building_id,latest)

func _ecology() -> void:
	var supply: Dictionary = world.get("waterSupply", {})
	var water_receipts := _index(supply.get("receipts"))
	for vessel in _objects(supply.get("vessels")):
		if not vessel.get("rainCollector") is Dictionary: continue
		var collector: Dictionary = vessel.rainCollector
		var placed: Dictionary = water_receipts.get(collector.get("receiptId"), {})
		var owner := _name(people, vessel.get("ownerId"), "原桶主")
		var site := _name(facilities, vessel.get("buildingId"), "原共屋")
		var details := "%s在%s室外檐口安放本人水桶。\n现存雨水 %s / %s 份，属于%s。\n安放时间 %s。取回后须经灶台煮沸。" % [owner, site, _num(vessel.get("amount")), _num(vessel.get("capacity")), owner, _clock(collector.get("installedAt"))]
		_add("rain-bucket/"+str(vessel.id), "檐下雨桶 · "+owner, details, null, str(placed.get("eventId", "")), collector.get("at"), "原檐口")
	var collected := _objects(supply.get("receipts")).filter(func(receipt: Dictionary): return receipt.get("operation") == "takeRainBucket")
	collected.reverse()
	for receipt in collected.slice(0, 6):
		var owner := _name(people, receipt.get("actorId"), "原桶主")
		_add("rain-draw/"+str(receipt.id), "取回雨桶 · "+owner, "%s在%s取回本人原水桶和%s份雨水。\n取回时间 %s。" % [owner, _name(facilities, receipt.get("buildingId"), "原共屋檐口"), _num(receipt.get("quantity")), _clock(receipt.get("at"))], null, str(receipt.get("eventId", "")), receipt.get("sourceAt"), "原檐口")
	var hazards: Dictionary = world.get("frontierHazards",{})
	var event_index := _index(world.get("events"))
	_barn_feed(event_index)
	for rescue in _objects(hazards.get("waterRescues")):
		var status := str({"immersed":"仍在水中","landed":"已实际到岸","dead":"在水中离世"}.get(rescue.get("status"),"状态未记载"))
		var lines := PackedStringArray(["%s　原落水格 %s" % [_clock(rescue.get("startedAt")),Records.cell(rescue.get("enteredAt"))],"原码头　"+str(rescue.get("dockId")),status+"　"+Records.cell(rescue.get("at"))])
		if rescue.has("helperId"): lines.append("岸上接出　"+_name(people,rescue.helperId,"在场居民"))
		var ids: Array = rescue.get("eventIds",[])
		for id in ids:
			var event: Dictionary = event_index.get(id,{})
			if not event.is_empty(): lines.append("%s　%s" % [_clock(event.get("at")),event.get("text","")])
		_add("water-rescue/"+str(rescue.id),"码头落水 · "+_name(people,rescue.get("personId"),"居民"),"\n".join(lines),null,str(ids.back()) if not ids.is_empty() else "",rescue.get("at"),"实际岸格" if rescue.get("status")=="landed" else "实际水格")
		rows.back()["source_disaster"] = str(rescue.get("disasterId"))
	for disaster in _objects(hazards.get("disasters")):
		var name_label: String = {"flashFlood":"河水暴涨","windstorm":"山谷风暴"}.get(disaster.get("kind"),"灾情")
		var at: Dictionary = disaster.get("at",{})
		var details := "中心 (%s, %s)\n预警 %s　开始 %s　计划结束 %s" % [_num(at.get("x")),_num(at.get("y")),_clock(disaster.get("warningAt")),_clock(disaster.get("startsAt")),_clock(disaster.get("endsAt"))]
		var reading: Dictionary = disaster.get("weatherEvidence",{}).get("watershed",{})
		if reading.has("riseDm"): details += "\n预计涨水 %d 分米，河床高程 %.1f 米，覆盖 %d 格。上游蓄水 %.1f 单位。" % [int(reading.riseDm),float(reading.bedDm)/10.0,int(disaster.get("closedArea",{}).get("reached",disaster.get("footprint",[]).size())),float(reading.upstream)]
		if disaster.get("wave") is Dictionary and disaster.phase=="active": details += "\n河水沿相邻低地推进，已到第 %d 段，共 %d 段。" % [int(disaster.wave.reached),disaster.wave.bands.size()]
		if reading.has("windDirection"): details += "\n阵风向%s传播，已标出 %d 格受风地。" % ["东" if reading.windDirection=="east" else "西",int(disaster.get("closedArea",{}).get("reached",disaster.get("footprint",[]).size()))]
		for report in _objects(disaster.get("reports")):
			var at_seen: Dictionary = report.get("at",{})
			var reporter := _name(people,report.get("witnessId"),"原目击者")
			var source := reporter+"亲见" if not report.has("speakerId") else _name(people,report.speakerId,"报信人")+"当面告知"+_name(people,report.get("recipientId"),"听者")
			_add("disaster-warning/"+str(report.id),name_label+" · "+source,"%s 在%s亲眼见到（%s，%s）的迹象。%s，记录于%s。" % [reporter,_clock(report.get("observedAt")),_num(at_seen.get("x")),_num(at_seen.get("y")),source,_clock(report.get("receivedAt"))],null,str(report.id),at_seen,"原见闻地点")
		_add("disaster/"+str(disaster.id),name_label+" · "+str(STATES.get(disaster.get("phase"),"阶段未记载")),details,null,"",at,"灾区中心")
	if hazards.get("beasts") is Array:
		var counts := {}
		for animal in _objects(hazards.beasts):
			if animal.get("status") == "alive":
				var species := str(animal.get("species",""))
				counts[species] = int(counts.get(species,0))+1
		var lines := PackedStringArray()
		for species in counts: lines.append("%s　%d 只" % [SPECIES.get(species,"其他"),counts[species]])
		_add("wildlife","在谷野生动物","\n".join(lines) if not lines.is_empty() else "当前没有登记在谷的存活野生动物。")
	for pasture in _objects(world.get("industry",{}).get("pastures")):
		_add("pasture/"+str(pasture.id),"牧地 · "+_name(facilities,pasture.get("barnId"),"放牧地"),
			"草料 %s / %s\n最后更新 %s" % [_num(pasture.get("forage")),_num(pasture.get("capacity")),_clock(pasture.get("lastMinute"))],pasture.get("barnId"))

func _event_category(event: Dictionary) -> int:
	var kind := str(event.get("kind",""))
	if not Culture.occasion_id(event).is_empty(): return 5
	if event.get("leaseId") is String: return 2 if world.get("economy",{}).get("leases",[]).any(func(l): return l is Dictionary and l.get("id")==event.leaseId and l.get("terms",{}).get("station")=="bed") else 4
	if event.get("economicRecord") is Dictionary and event.economicRecord.get("offerId") is String: return 4
	if event.get("designId") is String: return 1
	if event.get("frontierSpiritEffect") is Dictionary:
		var effect: Dictionary = event.frontierSpiritEffect.get("effect", {})
		var tool := str(effect.get("type", ""))
		if tool.begins_with("building."): return 1
		if tool.begins_with("resident.") or tool == "message.deliver" or people.has(effect.get("targetId")): return 2
		if tool == "resource.place" or tool == "soil.water": return 3
		return 0
	# The founding register on existing saves predates typed family events.
	if kind == "system" and str(event.get("text","")).begins_with("开局户籍："): return 2
	if kind == "duty": return 0
	if kind == "trade":
		var room_id: Variant = event.get("roomId")
		if facilities.has(room_id) and facilities[room_id].get("ownerId") == "commons": return 0
		for b: Dictionary in facilities.values():
			if b.get("ownerId") == "commons" and b.get("door") == event.get("place"): return 0
	if kind == "trade": return 4
	if kind == "construction": return 1
	if kind in ["birth","death","burial","arrival","departure","relationship","care"]: return 2
	if kind == "hazard" or event.has("hazardFact") or not _animal_ids(event).is_empty(): return 3
	return -1

func _animal_ids(event: Dictionary) -> Array:
	var ids: Variant = event.get("animalIds")
	return ids if ids is Array else []

func _add_event(event: Dictionary) -> void:
	var excerpt := str(event.text).get_slice("\n", 0).substr(0, 22)
	var event_type: String = "谷灵" if event.has("frontierSpiritEffect") else EVENT_KINDS.get(event.get("kind"),"记事")
	var title := "%s · %s　%s" % [_clock(event.get("at")),event_type,excerpt]
	var building: Variant = event.get("roomId")
	if event.get("frontierSpiritEffect") is Dictionary:
		var fact: Dictionary = event.frontierSpiritEffect
		building = fact.get("detail", {}).get("createdBuildingId", fact.get("effect", {}).get("targetId", building))
	_add("event/"+str(event.id),title,str(event.text),building,str(event.id))

func _recent_events(group: int) -> void:
	var events: Array = world.get("events",[])
	var count := 0
	for i in range(events.size()-1,-1,-1):
		var event: Variant = events[i]
		if not event is Dictionary or not event.get("id") is String or not event.get("text") is String: continue
		if _event_category(event) != group: continue
		_add_event(event)
		count += 1
		if count >= MAX_RECENT_EVENTS: break
