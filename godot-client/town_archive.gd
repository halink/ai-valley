extends PanelContainer

signal site_selected(at: Dictionary)
signal original_site_selected(at: Dictionary)
signal original_dismissed
const Art = preload("res://valley_interface_style.gd")
const KINDS := {"全部":"","行动过程":"timeline","家庭与迁居":"population","往来":"relationship","对话":"conversation","交易":"trade","照护":"care","营造":"construction","生产":"production","教学":"education","公共事务":"duty","灾情":"hazard"}
var person := OptionButton.new()
var subject := OptionButton.new()
var search := LineEdit.new()
var title := Label.new()
var text := RichTextLabel.new()
var end_note := Label.new()
var older := Button.new()
var site := Button.new()
var supply_places := OptionButton.new()
var supply_locate := Button.new()
var plan_button := Button.new()
var dish_id := ""
var dishes := MenuButton.new()
var plan_id := ""
var disaster_id := ""
var disaster_button := Button.new()
var listing := ItemList.new()
var query_button := Button.new()
var world_id := ""
var endpoint := ""
var people := {}
var records: Array = []
var profile := ""
var cursor := ""
var request: HTTPRequest
var original_dialog := AcceptDialog.new()
var original_body := RichTextLabel.new()
var original_locator: Button
var original_request: HTTPRequest
var original_id := ""
var original_place: Dictionary = {}
var occasion := ""
var unfilter := Button.new()
var current_person := ""
var current_kind := ""
var current_search := ""
var available := false
var live_revision := 0
var checked_revision := -1
var ledger_head := -1
var newer := false
var view_key := ""
var reading := {}
var back := Button.new()
var latest := Button.new()
var check_timer := Timer.new()
var probe: HTTPRequest
var view_stack: Array[String] = []
var view_sequence := 0
var reading_supply := false

func _ready() -> void:
	add_child(original_dialog)
	original_dialog.title = "记录原文"
	original_dialog.ok_button_text = "返回镇务条目"
	original_dialog.transient = true
	original_dialog.exclusive = true
	var original_theme := Art.theme()
	original_theme.set_stylebox("panel", "AcceptDialog", Art.leaf(Vector4(18, 14, 18, 13), Color(1.05, 1.03, 1.0)))
	original_dialog.theme = original_theme
	original_dialog.get_ok_button().theme_type_variation = "JadeButton"
	original_body.custom_minimum_size = Vector2(460,210)
	original_body.selection_enabled = true
	original_body.add_theme_font_override("normal_font", Art.prose())
	original_body.add_theme_color_override("default_color", Art.INK)
	original_body.add_theme_color_override("font_selected_color", Art.INK)
	original_body.add_theme_color_override("selection_color", Color(Art.JADE_WASH, .40))
	original_dialog.add_child(original_body)
	original_locator = original_dialog.add_button("看发生地点",false,"locate")
	original_locator.theme_type_variation = "PaperButton"
	original_locator.hide()
	original_dialog.custom_action.connect(func(action: String):
		if action != "locate" or original_place.is_empty() or not available: return
		var at := original_place.duplicate()
		close_original()
		original_site_selected.emit(at)
	)
	original_dialog.visibility_changed.connect(func():
		if original_dialog.visible: return
		_cancel_original()
		original_id = ""
		original_place.clear()
		original_dismissed.emit()
	)
	add_theme_stylebox_override("panel", Art.folio())
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	offset_left = 24
	offset_top = 78
	offset_right = -24
	offset_bottom = -62
	var page := VBoxContainer.new()
	add_child(page)
	var header := HBoxContainer.new()
	page.add_child(header)
	title.text = "山谷档案"
	title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	title.add_theme_font_override("font", Art.hand())
	title.add_theme_font_size_override("font_size", 22)
	title.add_theme_color_override("font_color", Art.INK)
	header.add_child(title)
	back.text = "回上次阅读"
	back.pressed.connect(_previous_view)
	header.add_child(back)
	unfilter.text = "看全镇"
	unfilter.pressed.connect(func(): open(""))
	header.add_child(unfilter)
	latest.text = "回到最新"
	latest.pressed.connect(func(): _load_page("", _current_filters()))
	header.add_child(latest)
	var close_button := Button.new()
	close_button.text = "合上"
	header.add_child(close_button)
	close_button.pressed.connect(dismiss)
	var choices := HFlowContainer.new()
	page.add_child(choices)
	person.accessibility_name = "选择人物"
	subject.accessibility_name = "记录类型"
	for key: String in KINDS:
		subject.add_item(key)
		subject.set_item_metadata(subject.item_count - 1, KINDS[key])
	for control in [person, subject, search, query_button]: choices.add_child(control)
	search.placeholder_text = "搜索记录原文"
	search.custom_minimum_size.x = 200
	search.max_length = 100
	query_button.text = "查找"
	query_button.pressed.connect(_search)
	search.text_submitted.connect(func(_value: String): _search())
	person.item_selected.connect(func(_index: int): _search())
	subject.item_selected.connect(func(_index: int): _search())
	listing.accessibility_name = "历次记录"
	listing.add_theme_stylebox_override("panel", Art.leaf(Vector4(9, 6, 9, 6), Color(.98,.97,.93)))
	listing.add_theme_stylebox_override("selected", Art.brush(Color(Art.JADE_WASH,.58)))
	listing.add_theme_stylebox_override("selected_focus", Art.brush(Color(Art.JADE_WASH,.62)))
	listing.add_theme_color_override("font_color", Art.INK)
	listing.add_theme_color_override("font_selected_color", Art.INK)
	listing.add_theme_constant_override("v_separation", 5)
	listing.add_theme_font_size_override("font_size", 17)
	listing.custom_minimum_size.y = 60
	listing.size_flags_vertical = Control.SIZE_EXPAND_FILL
	page.add_child(listing)
	listing.item_selected.connect(_select)
	text.bbcode_enabled = false
	text.add_theme_font_override("normal_font", Art.prose())
	text.add_theme_font_size_override("normal_font_size", 18)
	text.selection_enabled = true
	text.custom_minimum_size.y = 60
	text.size_flags_vertical = Control.SIZE_EXPAND_FILL
	text.add_theme_color_override("default_color", Art.INK)
	page.add_child(text)
	var nav := HFlowContainer.new()
	page.add_child(nav)
	site.text = "看发生地点"
	older.text = "更早记录"
	nav.add_child(site)
	plan_button.text = "看这次安排的全过程"
	plan_button.pressed.connect(_show_plan)
	nav.add_child(plan_button)
	disaster_button.text = "查相关灾情"
	nav.add_child(disaster_button)
	dishes.text = "查这锅菜的去向"
	nav.add_child(dishes)
	dishes.get_popup().id_pressed.connect(func(index: int):
		var origin: Variant = dishes.get_popup().get_item_metadata(index)
		if origin is String: _open_related("", "", "", origin)
	)
	disaster_button.pressed.connect(func():
		var indices := listing.get_selected_items()
		if not indices.is_empty():
			var id: Variant = records[indices[0]].get("disasterId")
			if id is String: _open_related("", "", id, "")
	)
	nav.add_child(supply_places)
	supply_places.accessibility_name = "补给地点"
	supply_places.fit_to_longest_item = false
	supply_places.custom_minimum_size.x = 150
	supply_places.hide()
	supply_locate.text = "看补给地点"
	supply_locate.hide()
	nav.add_child(supply_locate)
	supply_places.item_selected.connect(_read_supply)
	supply_locate.pressed.connect(func():
		var pick: Variant = supply_places.get_selected_metadata()
		if pick is Dictionary and pick.get("at") is Dictionary:
			dismiss()
			site_selected.emit(pick.at)
	)
	nav.add_child(older)
	nav.add_child(end_note)
	end_note.add_theme_color_override("font_color", Art.FADED)
	site.pressed.connect(_locate)
	older.pressed.connect(func(): _load_page(cursor))
	check_timer.wait_time = 8.0
	check_timer.timeout.connect(_check_latest)
	add_child(check_timer)
	hide()

func sync(w: Dictionary, url: String, connected := true) -> void:
	var id := str(w.get("id", ""))
	if not connected and url == endpoint and (id.is_empty() or id == world_id):
		if available:
			available = false
			_cancel()
			_cancel_probe()
			original_locator.disabled = true
			check_timer.stop()
			_set_controls("连接中断，保留已读原页。" if ledger_head >= 0 else "连接中断，档案尚未读取。")
		return
	var revision := int(w.get("revision", 0))
	if id != world_id or url != endpoint or (connected and revision < live_revision):
		dismiss()
		reading.clear()
		view_stack.clear()
		view_key = ""
		_clear_page()
		people.clear()
	world_id = id if connected else ""
	endpoint = url
	var reconnected := connected and not available and not id.is_empty()
	available = connected and not id.is_empty()
	original_locator.disabled = not available
	live_revision = revision
	if reconnected and visible:
		_set_controls()
		check_timer.start()
		_check_latest()
	var names := {}
	for resident in w.get("residents", []):
		if resident is Dictionary and resident.get("id") is String: names[resident.id] = str(resident.get("name", "姓名未记载"))
	if names == people: return
	people = names
	person.clear()
	person.add_item("全镇")
	person.set_item_metadata(0, "")
	for key: String in names:
		person.add_item(names[key])
		person.set_item_metadata(person.item_count - 1, key)
		if current_person == key: person.select(person.item_count - 1)

func open(id := "", occasion_id := "", selected_plan := "", selected_disaster := "", selected_dish := "") -> void:
	if world_id.is_empty() or not available: return
	view_stack.clear()
	_show_view(JSON.stringify([id, occasion_id, selected_plan, selected_disaster, selected_dish]))

func _open_related(id: String, selected_plan: String, selected_disaster: String, selected_dish: String) -> void:
	if not visible or not available: return
	view_stack.append(view_key)
	_show_view(JSON.stringify([id, "", selected_plan, selected_disaster, selected_dish]))

func _previous_view() -> void:
	if not view_stack.is_empty(): _show_view(view_stack.pop_back())

func _show_view(key: String) -> void:
	_remember_page()
	_cancel()
	_cancel_probe()
	view_sequence += 1
	view_key = key
	var source: Array = JSON.parse_string(key)
	occasion = source[1]
	plan_id = source[2]
	disaster_id = source[3]
	dish_id = source[4]
	title.text = "一次安排的经过" if not plan_id.is_empty() else ("活动原始记录" if not occasion.is_empty() else "山谷档案")
	if not disaster_id.is_empty(): title.text = "灾情与应对经过"
	if not dish_id.is_empty(): title.text = "一锅菜的制作与去向"
	unfilter.visible = not dish_id.is_empty() or not occasion.is_empty() or not plan_id.is_empty() or not disaster_id.is_empty()
	back.visible = not view_stack.is_empty()
	show()
	var saved: Dictionary = reading.get(key, {})
	_clear_page()
	if saved.is_empty():
		current_person = source[0]
		current_kind = ""
		current_search = ""
		_apply_filters()
		_load_page("")
		search.grab_focus()
	else:
		_use_filters(saved.filters)
		ledger_head = saved.head
		checked_revision = saved.checked_revision
		newer = saved.newer
		profile = saved.profile
		cursor = saved.cursor
		_put_supply(saved.supplies)
		_render(saved.records, saved.selected)
		var target: int = saved.supply_selected
		if target >= 0 and target < supply_places.item_count:
			supply_places.select(target)
		if saved.supply_open and target >= 0: _read_supply(target)
		_restore_scroll(view_sequence, saved.list_top, saved.detail_top)
		listing.grab_focus()
		_set_controls()
		_check_latest()
	if available: check_timer.start()

func dismiss() -> void:
	close_original()
	_remember_page()
	_cancel()
	_cancel_probe()
	check_timer.stop()
	view_sequence += 1
	hide()

func close_original() -> bool:
	if not original_dialog.visible: return false
	original_dialog.hide()
	return true

func _cancel_original() -> void:
	if original_request == null: return
	original_request.cancel_request()
	original_request.queue_free()
	original_request = null

func open_original(id: String, return_label := "返回镇务条目") -> void:
	if id.is_empty(): return
	_cancel_original()
	original_id = id
	original_place.clear()
	original_locator.hide()
	original_dialog.ok_button_text = return_label
	var known_world := not world_id.is_empty() and not endpoint.is_empty()
	original_body.text = "正在读取原文…" if known_world else "此山谷的公开档案不可用。"
	original_dialog.popup_centered(Vector2i(520,280))
	if not known_world: return
	var expected_world := world_id
	var expected_endpoint := endpoint
	original_request = HTTPRequest.new()
	original_request.accept_gzip = not OS.has_feature("web")
	original_request.timeout = 8
	original_request.body_size_limit = 64 * 1024
	add_child(original_request)
	var active := original_request
	original_request.request_completed.connect(func(result: int, code: int, _headers: PackedStringArray, body: PackedByteArray):
		if active != original_request: return
		original_request = null
		active.queue_free()
		if expected_world != world_id or expected_endpoint != endpoint or id != original_id or not original_dialog.visible: return
		if result == HTTPRequest.RESULT_SUCCESS and code == 404:
			original_body.text = "这条记录没有可查的公开原文。"
			return
		var data: Variant = JSON.parse_string(body.get_string_from_utf8()) if result == HTTPRequest.RESULT_SUCCESS and code == 200 else null
		if not data is Dictionary or data.get("worldId") != expected_world or not data.get("event") is Dictionary or data.event.get("id") != id or not data.event.get("text") is String:
			original_body.text = "原文未能读取，可以再试一次。"
			return
		original_body.text = _event_text(data.event)
		if data.event.get("place") is Dictionary:
			original_place = data.event.place
			original_locator.show()
	)
	var url := expected_endpoint + "/ai-town/api/town-archive?world=" + expected_world.uri_encode() + "&event=" + id.uri_encode()
	if original_request.request(url) != OK:
		_cancel_original()
		original_body.text = "原文未能读取，可以再试一次。"

func _cancel() -> void:
	if is_instance_valid(request):
		request.cancel_request()
		request.queue_free()
	request = null

func _cancel_probe() -> void:
	if is_instance_valid(probe):
		probe.cancel_request()
		probe.queue_free()
	probe = null

func _clear_page() -> void:
	ledger_head = -1
	checked_revision = -1
	newer = false
	profile = ""
	cursor = ""
	_put_supply([])
	_render([], "")

func _current_filters() -> Dictionary:
	return {"person": current_person, "kind": current_kind, "search": current_search}

func _use_filters(filters: Dictionary) -> void:
	current_person = filters.person
	current_kind = filters.kind
	current_search = filters.search
	_apply_filters()

func _apply_filters() -> void:
	person.select(maxi(0, people.keys().find(current_person) + 1))
	subject.select(maxi(0, KINDS.values().find(current_kind)))
	search.text = current_search

func _remember_page() -> void:
	if not visible or view_key.is_empty() or ledger_head < 0: return
	var routes: Array = []
	for i in range(supply_places.item_count): routes.append(supply_places.get_item_metadata(i))
	var index := supply_places.selected
	reading.erase(view_key)
	reading[view_key] = {"filters":_current_filters(), "head":ledger_head, "checked_revision":checked_revision, "newer":newer,
		"profile":profile, "cursor":cursor, "records":records, "selected":_selected_record(),
		"supplies":routes, "supply_selected":index, "supply_open":reading_supply,
		"list_top":listing.get_v_scroll_bar().value, "detail_top":text.get_v_scroll_bar().value}
	if reading.size() > 24: reading.erase(reading.keys()[0])

func _restore_scroll(expected: int, list_top: float, detail_top: float) -> void:
	await get_tree().process_frame
	if expected != view_sequence or not visible: return
	listing.get_v_scroll_bar().value = list_top
	text.get_v_scroll_bar().value = detail_top

func _search() -> void:
	_load_page("", {"person":str(person.get_selected_metadata()), "kind":str(subject.get_selected_metadata()), "search":search.text.strip_edges()})

func _archive_url(filters: Dictionary) -> String:
	var url := endpoint + "/ai-town/api/town-archive?world=" + world_id.uri_encode() + "&limit=20"
	if disaster_id != "": url += "&disaster=" + disaster_id.uri_encode()
	if dish_id != "": url += "&dish=" + dish_id.uri_encode()
	if plan_id != "": url += "&plan=" + plan_id.uri_encode()
	if occasion != "": url += "&occasion=" + occasion.uri_encode()
	if filters.person != "": url += "&person=" + filters.person.uri_encode()
	if filters.kind == "timeline": url += "&timeline=1"
	elif filters.kind == "population": url += "&population=1"
	elif filters.kind != "": url += "&kind=" + filters.kind.uri_encode()
	if filters.search != "": url += "&q=" + filters.search.uri_encode()
	return url

func _load_page(page: String, filters: Dictionary = {}) -> void:
	if not available or not visible: return
	_cancel()
	_cancel_probe()
	var target := _current_filters() if filters.is_empty() else filters
	var url := _archive_url(target)
	if page != "": url += "&cursor=" + page.uri_encode()
	request = HTTPRequest.new()
	request.accept_gzip = not OS.has_feature("web")
	request.timeout = 8
	request.body_size_limit = 512 * 1024
	add_child(request)
	var active := request
	request.request_completed.connect(func(result: int, code: int, _headers: PackedStringArray, body: PackedByteArray):
		if active != request: return
		request = null
		active.queue_free()
		var data: Variant = JSON.parse_string(body.get_string_from_utf8()) if result == HTTPRequest.RESULT_SUCCESS and code == 200 else null
		if not data is Dictionary or data.get("worldId") != world_id or not data.get("events") is Array or (page.is_empty() and not data.get("head") is float):
			_apply_filters()
			_set_controls("档案未能读取，可点查找重试。")
			return
		view_sequence += 1
		_use_filters(target)
		if page.is_empty():
			ledger_head = int(data.head)
			checked_revision = int(data.revision)
			newer = false
			_put_supply([])
			profile = _biography(data.person) if data.get("person") is Dictionary else ""
		cursor = str(data.nextCursor) if data.get("nextCursor") is String else ""
		_render(data.events, "")
		_restore_scroll(view_sequence, 0, 0)
		_set_controls()
		_check_latest()
	)
	_set_controls("正在读取…")
	if request.request(url) != OK:
		_cancel()
		_apply_filters()
		_set_controls("连接中断，可点查找重试。")

func _set_controls(message := "") -> void:
	query_button.disabled = not available
	older.disabled = not available or request != null or cursor.is_empty()
	latest.text = "有新记录 · 回到最新" if newer else "回到最新"
	latest.visible = ledger_head >= 0
	latest.disabled = not available or request != null
	if message.is_empty():
		message = "这一页没有相符记录。" if records.is_empty() else "本页 %d 条" % records.size()
	end_note.text = message

func _check_latest() -> void:
	if not visible or not available or newer or ledger_head < 0 or live_revision <= checked_revision or request != null or probe != null: return
	var url := _archive_url(_current_filters()) + "&checkAfter=" + str(ledger_head)
	probe = HTTPRequest.new()
	probe.accept_gzip = not OS.has_feature("web")
	probe.timeout = 8
	probe.body_size_limit = 8 * 1024
	add_child(probe)
	var active := probe
	probe.request_completed.connect(func(result: int, code: int, _headers: PackedStringArray, body: PackedByteArray):
		if active != probe: return
		probe = null
		active.queue_free()
		if result != HTTPRequest.RESULT_SUCCESS or code != 200: return
		var data: Variant = JSON.parse_string(body.get_string_from_utf8())
		if not data is Dictionary or data.get("worldId") != world_id or not data.get("newer") is bool: return
		checked_revision = int(data.revision)
		newer = data.newer
		_set_controls()
	)
	if probe.request(url) != OK: _cancel_probe()

func _selected_record() -> String:
	var selected := listing.get_selected_items()
	return str(records[selected[0]].id) if not selected.is_empty() else ""

func _render(rows: Array, selected: String) -> void:
	reading_supply = false
	records = rows
	listing.clear()
	var pick := 0
	for row in records:
		if row.id == selected: pick = listing.item_count
		listing.add_item(_clock(row.at) + " · " + str(row.text))
	plan_button.hide()
	dishes.hide()
	disaster_button.hide()
	site.hide()
	text.text = profile
	if not records.is_empty():
		listing.select(pick)
		_select(pick)

func _clock(minute: Variant) -> String:
	var t := floori(float(minute))
	return "第%d日 %02d:%02d" % [floori(t / 1440.0) + 1, floori(posmod(t, 1440) / 60.0), posmod(t, 60)]

func _biography(p: Dictionary) -> String:
	var lines := PackedStringArray([str(p.name) + (" · 已离世" if p.status == "dead" else " · 谷外" if p.residency == "outside" else " · 在谷")])
	if p.get("age") is float or p.get("age") is int: lines[0] += " · %d 岁" % floori(p.age)
	if p.get("home") is String: lines.append("登记住处　" + p.home)
	for group in [["parents", "父母"], ["adoptiveParents", "养父母"], ["children", "子女"], ["guardians", "监护人"]]:
		if p.get(group[0]) is Array and not p[group[0]].is_empty(): lines.append(group[1] + "　" + "、".join(p[group[0]]))
	for partner in p.get("partners", []):
		var kind: String = {"dating":"交往","married":"婚姻"}.get(partner.kind, "伴侣关系")
		var line := kind + "　" + str(partner.name)
		if partner.get("startedAt") != null: line += " · 始于" + _clock(partner.startedAt)
		if partner.get("endedAt") != null: line += " · 止于" + _clock(partner.endedAt)
		lines.append(line)
	if p.get("deathAt") != null: lines.append("离世于" + _clock(p.deathAt))
	for shift in p.get("careReliefs",[]):
		lines.append("%s　%s在%s身旁向%s交班，交代了%s亲手给过的一餐。原班至%s。" % [_clock(shift.at),shift.from,shift.child,shift.to,_clock(shift.mealAt),_clock(shift.expires)])
		if shift.declined: lines.append("%s当面谢绝了这次接班。" % shift.to)
		if shift.get("next") is Dictionary:
			lines.append("%s　%s另立下一班，至%s，已实际喂养%d次。" % [_clock(shift.next.at),shift.to,_clock(shift.next.expires),int(shift.next.meals)])
			if shift.next.get("reviewedAt") != null: lines.append("独立复核于%s完成。" % _clock(shift.next.reviewedAt))
			if shift.next.get("firstMeal") != null: lines.append("新班第一餐实际送达于%s。" % _clock(shift.next.firstMeal))
	for grant in p.get("infantEstates",[]):
		lines.append("幼儿原宅修护　%s替%s出示%d份死亡原件，请%s修护%s，固定上限3钱。" % [grant.applicant,grant.child,grant.proofs.size(),grant.worker,grant.home])
		for proof in grant.proofs: lines.append("%s的凭证　%s" % [proof.person,proof.event])
		if grant.get("reviewer") is String: lines.append("%s驿站复核人　%s" % [grant.station,grant.reviewer])
		if grant.get("qualification") is String: lines.append(grant.qualification)
		for fact in grant.history: lines.append(_clock(fact.at)+"　"+str(fact.text))
		if grant.get("work") is Dictionary: lines.append("%s实投%d木%d石，原份额报销%d钱。付款原票　%s" % [_clock(grant.work.at),int(grant.work.wood),int(grant.work.stone),int(grant.spent),str(grant.work.get("coin",""))])
	for stay in p.get("childStays",[]):
		var state: String = {"offered":"待独立复核","approved":"已同意","carrying":"抱送途中","registered":"已登记借床","bedside":"已实际到床","stopped":"已停止","declined":"已谢绝","returned":"已当面交还"}.get(stay.status,"原记录")
		lines.append("幼儿临时接应　%s为%s接信来访，%s独立复核；原约至%s，实际供餐%d次。%s。" % [stay.provider,stay.child,stay.reviewer,_clock(stay.ends),int(stay.meals),state])
		if stay.get("pickedAt") != null: lines.append("%s从谷口实际接出，原定地点%s。" % [_clock(stay.pickedAt),stay.hall])
		if stay.get("bed") != null: lines.append("%s第%d床有实际临时借床登记，有效至%s。" % [stay.hall,int(stay.bed)+1,_clock(stay.get("bedEnds",stay.ends))])
		if stay.get("reason") is String: lines.append(stay.reason)
		if stay.get("returned") is String: lines.append("原监护人%s当面接回照料。" % stay.returned)
	for letter in p.get("receptionLetters", []):
		lines.append("%s　%s邀%s同住%s，当时空%d床，有效至%s，入住时再核床。" % [_clock(letter.offeredAt), letter.host, letter.guest, letter.house, int(letter.originalVacancies), _clock(letter.ends)])
		if letter.get("closed") is Dictionary: lines.append("%s受邀者%s。" % [_clock(letter.closed.at), "已实际入住" if letter.closed.result == "accepted" else "已婉拒"])
		elif letter.get("change") is Dictionary:
			lines.append("%s房主撤回邀请，当时空%d床。" % [_clock(letter.change.at),int(letter.change.vacancies)])
			if letter.get("delivery") is Dictionary:
				lines.append("%s　%s在%s距谷口%0.1f分钟处亲手将原信交给%s。" % [_clock(letter.delivery.at),letter.delivery.carrier,letter.delivery.station,float(letter.delivery.progress),letter.guest])
			elif letter.change.get("witnessedByGuest",false): lines.append("受邀者当面见证撤回。")
			elif letter.get("holding") is String: lines.append("原信由%s携带，尚未交给受邀者。" % letter.holding)
			else: lines.append("原信尚在房主处。")
			if letter.get("wait") is Dictionary: lines.append("%s受邀者先在路标停步休息。" % _clock(letter.wait.at))
			if letter.get("choice") is Dictionary: lines.append("%s受邀者本人选择%s。" % [_clock(letter.choice.at),"原路折返" if letter.choice.operation == "turnBack" else "继续原行程"])
		if letter.get("expired",false): lines.append("原邀请期限已过。")
	for trip in p.get("stationPassages", []):
		lines.append("驿路　%s从%s出发，沿%d分钟驿程，于%s抵达谷口（%d,%d）。" % [_clock(trip.startedAt), trip.source, int(trip.sourceMinutes), _clock(trip.gateAt), int(trip.gate.x), int(trip.gate.y)])
		if trip.get("departedAt") != null:
			lines.append("%s从谷口接走%s的驿路，基准%d分钟。" % [_clock(trip.departedAt), trip.destination, int(trip.destinationMinutes)])
		if trip.get("visitedAt") != null: lines.append("%s抵达%s%s。" % [_clock(trip.visitedAt), trip.destination, "原居地" if trip.get("destinationIsHome", false) else "作客"])
		if trip.get("returnStartedAt") != null: lines.append("%s从%s启程回谷口。" % [_clock(trip.returnStartedAt), trip.destination])
		if trip.get("backAt") != null: lines.append("%s沿原路回到谷口。" % _clock(trip.backAt))
		if trip.status == "declined": lines.append("本人决定在谷口结束这次中转。")
		if trip.status == "interrupted": lines.append("旅程在最后实走位置中断。")
		if trip.get("location") is Dictionary:
			lines.append("当前在%s驿路，距谷口 %0.1f / %d 分钟。" % [trip.location.origin, float(trip.location.progress), int(trip.location.duration)])
	for trip in p.get("homecomings", []):
		var result := "正在路上"
		if trip.result == "arrived": result = "%s抵达%s第%d张床" % [_clock(trip.endedAt),trip.home,int(trip.bed)+1]
		elif trip.result == "stopped": result = _clock(trip.endedAt)+"途中停步"
		lines.append("%s　%s开始抱送%s，%s。" % [_clock(trip.pickedAt),trip.guardian,trip.child,result])
	for family in p.get("stationFamilies",[]):
		lines.append("全户迁居　%s → %s，幼儿%s保有第%d号床约。亲签 %s。" % [family.source,family.house,family.child,int(family.bed)+1,"、".join(family.signed)])
		if family.get("carrier") is String: lines.append("具名抱送　"+family.carrier)
		for ration in family.rations: lines.append("%s　%s与幼儿各实吃一餐、饮水一份。原件 %s。" % [_clock(ration.at),ration.provider,ration.id])
		for fact in family.get("facts",[]): lines.append("%s　%s" % [_clock(fact.at),fact.text])
		if family.get("registered") != null: lines.append("%s　全户已分别到站登记原床号。" % _clock(family.registered))
	for c in p.get("recoveries",[]):
		var state: String = {"active":"本人进行中","completed":"已达个人目标","declined":"本人谢绝","withdrawn":"本人撤回","expired":"已结束"}.get(c.status,"已有记录")
		lines.append("%s　%s出生后，本人休养 · %s" % [_clock(c.chosenAt),c.child,state])
		if c.get("home") is String: lines.append("本人选择　%s第%d张床，至%s。" % [c.home,int(c.bed)+1,_clock(c.expiresAt)])
		if c.get("rest") is Dictionary: lines.append("实际睡眠　%s 至 %s，%.1f 分钟；体力 +%.2f，健康 +%.2f。" % [_clock(c.rest.from),_clock(c.rest.until),float(c.rest.minutes),float(c.rest.energyGain),float(c.rest.healthGain)])
		if c.get("meal") is Dictionary: lines.append("%s　本人进食 · %s，饥饿缓解 %.1f。原件 %s" % [_clock(c.meal.at),c.meal.source,float(c.meal.relief),c.meal.id])
		if c.get("water") is Dictionary: lines.append("%s　实际饮水 %d 份 · %s。%s经手 %s，原票 %s" % [_clock(c.water.at),int(c.water.amount),c.water.source,c.water.get("body",""),c.water.actor,c.water.receiptId])
	for reading in p.get("birthConditions", []):
		var bed_note := "" if reading.get("bed") == null else "第%d张床" % (int(reading.bed)+1)
		lines.append("%s　%s生产时位于%s%s，健康%.1f，体力%.1f，饥饿%.1f。" % [_clock(reading.at),reading.parent,reading.site,bed_note,float(reading.health),float(reading.energy),float(reading.hunger)])
		var supply_line := "当时随身有%.1f营养和%d份清水。" % [float(reading.carriedNutrition),int(reading.carriedWater)]
		if reading.get("drinking") is Dictionary: supply_line += "从%s到生产，有%d份饮水回执。" % [_clock(reading.drinking.from),int(reading.drinking.portions)]
		if reading.get("cases") is Array and not reading.cases.is_empty(): supply_line += "当时有%d项尚未结束的伤病。" % reading.cases.size()
		lines.append(supply_line)
	for birth in p.get("clinicBirths", []):
		lines.append("%s　%s的孩子%s出生在%s。" % [_clock(birth.at),birth.parent,birth.child,birth.actual])
		if birth.attended: lines.append("%s在%s接产。出生时已共同照护%d分钟，已付%d钱。" % [birth.doctor,birth.clinic,int(birth.worked),int(birth.paid)])
		else: lines.append("与%s在%s的接产预约未能在出生当刻共同履行。此前实际照护%d分钟，已付%d钱。" % [birth.doctor,birth.clinic,int(birth.worked),int(birth.paid)])
	for mandate in p.get("mealMandates",[]):
		var state: String = {"offered":"待本人另签","active":"双方已签","withdrawn":"已撤回","expired":"已到期","completed":"一份已交付","ended":"已停止"}.get(mandate.status,"状态未记载")
		lines.append("一次备餐委托 · %s　%s于%s指定%s，到期 %s" % [state,mandate.principal,_clock(mandate.offeredAt),mandate.agent,_clock(mandate.expiresAt)])
		if mandate.get("acceptedAt") != null: lines.append("受托人当面接受于"+_clock(mandate.acceptedAt))
		if mandate.get("reason") is String: lines.append(str(mandate.reason))
		if mandate.get("receipt") is Dictionary:
			var rec: Dictionary = mandate.receipt
			lines.append("%s　%s在%s (%d, %d) 将自备熟餐一份交入%s背包。" % [_clock(rec.at),mandate.agent,rec.room,int(rec.site.x),int(rec.site.y),mandate.principal])
			for lot in rec.lots: lines.append("原批次 %s 份　制成 %s　到期 %s" % [str(lot.quantity),_clock(lot.producedAt),_clock(lot.expiresAt)])
	for wish in p.get("wishes", []):
		var state := str({"active":"生效","revoked":"已撤回","superseded":"由后书替代"}.get(wish.status,"已登记"))
		lines.append("身后文书　%s · %s见证于%s" % [state,wish.witness,_clock(wish.signedAt)])
		if wish.get("beneficiary") is String and int(wish.requested) > 0:
			lines.append("给%s的现金上限 %d 钱，实际支付 %d 钱。" % [wish.beneficiary,int(wish.requested),int(wish.paid)])
		for tool in wish.get("tools", []):
			var detail := str({"pending":"待登记","registered":"已登记权属","declined":"已拒绝","unfulfilled":"未履行"}.get(tool.status,""))
			lines.append(str(tool.name) + " · " + detail + (" · " + str(tool.reason) if not str(tool.reason).is_empty() else ""))
		for entry in wish.get("bequests", []):
			var detail := str({"pending":"待登记","registered":"已登记权属","declined":"已拒绝","unfulfilled":"未履行"}.get(entry.status,"已记录"))
			var location := ""
			if entry.get("site") is Dictionary: location = "（%d, %d）" % [int(entry.site.x),int(entry.site.y)]
			lines.append("%s%s → %s · %s%s" % [entry.name,location,entry.beneficiary,detail,(" · " + entry.reason) if entry.get("reason") else ""])
		if wish.get("burialForm") == "treeBand":
			lines.append("本人所愿　林缘系带安葬")
			for mark in wish.get("treeMarks",[]):
				lines.append("%s于%s在原树 (%d,%d) 用一份布系带，工时30分钟。" % [mark.actor,_clock(mark.at),int(mark.site.x),int(mark.site.y)])
			for name in wish.get("treeRefusals",[]): lines.append(str(name)+"谢绝办理林缘葬式。")
		if wish.get("burial") is Dictionary:
			lines.append("%s在%s办理安葬。%s" % [wish.burial.actor,_clock(wish.burial.at),str(wish.burial.get("reason",""))])
	for title in p.get("jointTitles",[]):
		var parts:=PackedStringArray()
		for stake in title.holders: parts.append("%s %s/%s（%s）" % [stake.name,stake.units,title.denominator,"已登记" if stake.registered else "保全"])
		lines.append("共有产权 · %s (%s,%s)　%s" % [title.label,title.site.x,title.site.y,"、".join(parts)])
		if title.get("partition") is String: lines.append("原共有地已分界独立登记　"+str(title.partition))
		if title.get("closed")!=null: lines.append("整项产权已登记给 "+str(title.closed))
		for offer in title.offers: lines.append("收购人 %s · 每单位 %s 钱 · %s · 已签 %s" % [offer.buyer,offer.price,{"open":"已提出","purchased":"已实付过户","refused":"已拒绝","expired":"已过期","cancelled":"已终止"}.get(offer.status,offer.status),"、".join(offer.signed)])
	var supplies: Variant = p.get("supplies")
	if supplies is Dictionary:
		lines.append("粮水账 · " + _clock(supplies.at))
		if supplies.needsCare: lines.append("当前取食需要现场照护。")
		else: lines.append("随身食品 %0.1f 营养。计入有权领取的现货、路程与保质期，预计可供 %0.2f 天。" % [float(supplies.carried),float(supplies.days)])
		for stop in supplies.get("stops", []):
			lines.append("取货路线　%s（%d,%d），从现在起约 %d 分钟。" % [stop.label,int(stop.at.x),int(stop.at.y),ceili(float(stop.minutes))])
		lines.append(str(supplies.seasonNote))
	_put_supply(supplies.get("routes", []) if supplies is Dictionary else [])
	return "\n".join(lines)

func _put_supply(routes: Array) -> void:
	supply_places.clear()
	for route in routes:
		supply_places.add_item(str(route.label))
		supply_places.set_item_metadata(supply_places.item_count-1,route)
	supply_places.visible = supply_places.item_count > 0
	supply_locate.visible = supply_places.visible

func _read_supply(index: int) -> void:
	var pick: Variant = supply_places.get_item_metadata(index)
	if pick is Dictionary:
		reading_supply = true
		text.text = profile + "\n\n" + str(pick.label) + "\n" + str(pick.detail)

func _select(index: int) -> void:
	if index < 0 or index >= records.size(): return
	reading_supply = false
	var row: Dictionary = records[index]
	text.text = (profile + "\n\n" if not profile.is_empty() else "") + _event_text(row)
	var popup := dishes.get_popup()
	popup.clear()
	for origin in row.get("dishes",[]):
		if origin is Dictionary and origin.get("id") is String and origin.get("name") is String:
			popup.add_item(origin.name)
			popup.set_item_metadata(popup.item_count-1,origin.id)
	dishes.visible = dish_id.is_empty() and popup.item_count>0
	disaster_button.visible = disaster_id.is_empty() and row.get("disasterId") is String
	site.visible = row.get("place") is Dictionary
	plan_button.visible = plan_id.is_empty() and row.get("planId") is String

func _event_text(row: Dictionary) -> String:
	var names := PackedStringArray()
	for actor in row.get("actors", []): names.append(str(actor.name))
	var body := _clock(row.get("at")) + (" · " + "、".join(names) if not names.is_empty() else "") + "\n" + str(row.get("text"))
	if row.get("blockedAt") is Dictionary: body += "\n路阻在（%d, %d）。" % [int(row.blockedAt.x),int(row.blockedAt.y)]
	return body

func _show_plan() -> void:
	var pick := listing.get_selected_items()
	if pick.is_empty() or pick[0] >= records.size(): return
	var id: Variant = records[pick[0]].get("planId")
	if id is String and not id.is_empty(): _open_related(current_person, id, "", "")

func _locate() -> void:
	var pick := listing.get_selected_items()
	if pick.is_empty() or pick[0] >= records.size(): return
	var at: Variant = records[pick[0]].get("place")
	if at is Dictionary:
		dismiss()
		site_selected.emit(at)
