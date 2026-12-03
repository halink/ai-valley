extends Control

signal dismissed
signal page_requested(day: int, person: String, category: String, cursor: String)
signal archive_requested(person: String)
signal field_site_requested(site: Dictionary)

const Art = preload("res://valley_interface_style.gd")
const PINE = preload("res://art/journal-pine-v1.png")
const LinkedBasin = preload("res://linked_basin.gd")
const INK := Color("3c3327")
const OCHRE := Color("7a6647")
const SEAL := Color("943f31")
const MOSS := Color("4b5b47")
const CATEGORIES := {"all":"全部记事", "cooking":"灶堂菜品", "work":"田间与劳作", "social":"交往与关系", "life":"山居人生", "routine":"日常合记"}

var lettering: Font
var book: Control
var pages: HBoxContainer
var scene_art: TextureRect
var detail_stack: VBoxContainer
var detail_heading: Label
var detail_time: Label
var detail_text: Label
var detail_scroll: ScrollContainer
var scroll: ScrollContainer
var highlights_card: PanelContainer
var highlights_rows: VBoxContainer
var featured_rows: VBoxContainer
var daily_rows: VBoxContainer
var day_label: Label
var range_label: Label
var status_label: Label
var zero_state: Label
var previous_day: Button
var next_day: Button
var first_button: Button
var latest_button: Button
var jump_button: Button
var date_edit: LineEdit
var close_button: Button
var refresh_button: Button
var more_button: Button
var person_filter: OptionButton
var category_filter: OptionButton
var archive_button: Button
var archive_available := false
var field_site_button: Button
var field_site_available := false
var detail_site: Dictionary = {}

# Only explicit reads change this page. Each accepted append uses the same
# server cursor; live world polling never moves a row or a reader's selection.
var connected := false
var current_world_id := ""
var people_options: Array[Dictionary] = []
var current_day := 0
var first_day := 0
var last_day := 0
var source_scope := ""
var loaded_person := ""
var loaded_category := "all"
var next_cursor := ""
var pending := {}
var retry_query := {}
var status_message := ""
var has_error := false
var records := {}
var highlights: Array[Dictionary] = []
var buttons := {}
var selected_id := ""

func _ready() -> void:
	mouse_filter = Control.MOUSE_FILTER_STOP
	var veil := ColorRect.new()
	veil.color = Art.VEIL
	veil.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(veil)
	veil.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)

	book = Art.book_cover()
	book.mouse_filter = Control.MOUSE_FILTER_STOP
	add_child(book)
	pages = HBoxContainer.new()
	pages.add_theme_constant_override("separation", 54)
	book.add_child(pages)
	pages.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	pages.offset_left = 33
	pages.offset_right = -33
	pages.offset_top = 25
	pages.offset_bottom = -22
	_add_left_page()
	_add_right_page()
	resized.connect(_place_book)
	_sync_controls()
	hide()

func _label(parent: Control, caption: String, font_size: int, color := INK, serif := false) -> Label:
	var label := Label.new()
	label.text = caption
	label.add_theme_font_size_override("font_size", font_size)
	label.add_theme_color_override("font_color", color)
	if serif: label.add_theme_font_override("font", lettering if lettering != null else Art.prose())
	label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	parent.add_child(label)
	return label

func _heading(parent: Control, caption: String, font_size: int, color := INK) -> Label:
	var title := _label(parent, caption, font_size, color)
	title.add_theme_font_override("font", Art.hand())
	return title

func _line(parent: Control, color := SEAL) -> void:
	var stroke := Panel.new()
	stroke.add_theme_stylebox_override("panel", Art.brush(Color(color, .53)))
	stroke.custom_minimum_size = Vector2(62, 3)
	stroke.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
	stroke.mouse_filter = Control.MOUSE_FILTER_IGNORE
	parent.add_child(stroke)

func _button(parent: Control, caption: String, help: String, action: Callable) -> Button:
	var button := Button.new()
	button.text = caption
	button.tooltip_text = help
	button.accessibility_name = help
	button.theme_type_variation = "QuietButton"
	button.custom_minimum_size.y = 34
	button.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	button.pressed.connect(action)
	parent.add_child(button)
	return button

func _page() -> VBoxContainer:
	var page := VBoxContainer.new()
	page.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	page.add_theme_constant_override("separation", 9)
	pages.add_child(page)
	return page

func _add_left_page() -> void:
	var page := _page()
	_heading(page, "山居手记", 38)
	var subtitle := _label(page, "栖谷 · 生活编年", 15, SEAL)
	subtitle.add_theme_font_override("font", Art.hand())
	var navigation := HBoxContainer.new()
	navigation.add_theme_constant_override("separation", 4)
	page.add_child(navigation)
	previous_day = _button(navigation, "‹", "翻阅前一日", _turn_day.bind(-1))
	previous_day.custom_minimum_size.x = 36
	day_label = _label(navigation, "", 24, INK, true)
	day_label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	day_label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	day_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	next_day = _button(navigation, "›", "翻阅后一日", _turn_day.bind(1))
	next_day.custom_minimum_size.x = 36
	var jump := HBoxContainer.new()
	jump.add_theme_constant_override("separation", 3)
	page.add_child(jump)
	first_button = _button(jump, "卷首", "翻到可查的最早日期", _go_first)
	date_edit = LineEdit.new()
	date_edit.placeholder_text = "输入日序"
	date_edit.accessibility_name = "要翻阅的游戏日序"
	date_edit.tooltip_text = "输入游戏日序，按回车或翻页"
	date_edit.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	date_edit.custom_minimum_size = Vector2(66, 34)
	date_edit.alignment = HORIZONTAL_ALIGNMENT_CENTER
	date_edit.max_length = 13
	date_edit.text_submitted.connect(func(_value: String): _jump_day())
	jump.add_child(date_edit)
	jump_button = _button(jump, "翻页", "翻到所填日期", _jump_day)
	latest_button = _button(jump, "今日", "读取当前游戏日的最新页", _go_latest)
	range_label = _label(page, "", 13, OCHRE, true)
	range_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	archive_button = _button(page, "继续读山谷档案  ›", "查看所选人物或全镇的档案", func():
		archive_requested.emit(_selection(person_filter, ""))
	)
	archive_button.hide()
	_line(page)

	var margin := Control.new()
	margin.size_flags_vertical = Control.SIZE_EXPAND_FILL
	page.add_child(margin)
	scene_art = TextureRect.new()
	scene_art.texture = PINE
	scene_art.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	scene_art.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	scene_art.mouse_filter = Control.MOUSE_FILTER_IGNORE
	scene_art.modulate = Color(1, 1, 1, .89)
	margin.add_child(scene_art)
	scene_art.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	scene_art.offset_left = 5
	scene_art.offset_right = -6
	scene_art.offset_bottom = -6
	detail_stack = VBoxContainer.new()
	detail_stack.add_theme_constant_override("separation", 7)
	margin.add_child(detail_stack)
	detail_stack.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var record_header := HBoxContainer.new()
	detail_stack.add_child(record_header)
	detail_heading = _heading(record_header, "记事正文", 23, SEAL)
	detail_heading.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	field_site_button = _button(record_header, "到东畦原址", "在接续流域定位这条记事的实际田界", func(): field_site_requested.emit(detail_site))
	field_site_button.hide()
	_button(record_header, "收起", "收起记事正文", _pick_row.bind(""))
	detail_time = _label(detail_stack, "", 14, OCHRE, true)
	detail_time.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	detail_scroll = ScrollContainer.new()
	detail_scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	detail_scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	detail_stack.add_child(detail_scroll)
	detail_text = _label(detail_scroll, "", 17, INK, true)
	detail_text.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	detail_text.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	detail_text.add_theme_constant_override("line_spacing", 7)
	detail_stack.hide()

func _filter(parent: Control, description: String) -> OptionButton:
	var options := OptionButton.new()
	options.accessibility_name = description
	options.tooltip_text = description
	options.custom_minimum_size.y = 34
	options.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	options.fit_to_longest_item = false
	options.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	options.add_theme_font_override("font", Art.prose())
	options.add_theme_font_size_override("font_size", 16)
	options.add_theme_color_override("font_color", INK)
	options.add_theme_color_override("font_hover_color", SEAL)
	options.add_theme_color_override("font_pressed_color", SEAL)
	options.add_theme_color_override("font_disabled_color", OCHRE)
	options.add_theme_stylebox_override("normal", Art.brush(Color(OCHRE, .10), Vector2(9, 4)))
	options.add_theme_stylebox_override("hover", Art.brush(Color(MOSS, .14), Vector2(9, 4)))
	options.add_theme_stylebox_override("pressed", Art.brush(Color(SEAL, .13), Vector2(9, 4)))
	options.add_theme_stylebox_override("disabled", Art.brush(Color(OCHRE, .05), Vector2(9, 4)))
	options.add_theme_stylebox_override("focus", Art.brush(Color(SEAL, .6), Vector2.ZERO, true))
	var menu := options.get_popup()
	menu.add_theme_stylebox_override("panel", Art.leaf(Vector4(10, 7, 10, 7)))
	menu.add_theme_stylebox_override("hover", Art.brush(Color(MOSS, .16)))
	menu.add_theme_font_override("font", Art.prose())
	menu.add_theme_color_override("font_color", INK)
	menu.add_theme_color_override("font_hover_color", SEAL)
	options.item_selected.connect(_filters_changed)
	parent.add_child(options)
	return options

func _add_right_page() -> void:
	var page := _page()
	var header := HBoxContainer.new()
	page.add_child(header)
	var title := _heading(header, "谷中见闻", 28)
	title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	refresh_button = _button(header, "重读", "重新读取这一天的记录", _refresh)
	close_button = _button(header, "合上", "合上手记（Esc）", dismiss)
	var filters := HBoxContainer.new()
	filters.add_theme_constant_override("separation", 6)
	page.add_child(filters)
	person_filter = _filter(filters, "按居民筛选")
	person_filter.add_item("全谷居民")
	person_filter.set_item_metadata(0, "")
	category_filter = _filter(filters, "按记事类别筛选")
	for key in CATEGORIES:
		var index := category_filter.item_count
		category_filter.add_item(CATEGORIES[key])
		category_filter.set_item_metadata(index, key)
	_line(page)
	scroll = ScrollContainer.new()
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	scroll.follow_focus = true
	page.add_child(scroll)
	var index := VBoxContainer.new()
	index.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	index.add_theme_constant_override("separation", 12)
	scroll.add_child(index)
	highlights_card = PanelContainer.new()
	highlights_card.add_theme_stylebox_override("panel", Art.leaf(Vector4(10, 8, 10, 8), Color("f7efdc")))
	index.add_child(highlights_card)
	var hl_stack := VBoxContainer.new()
	hl_stack.add_theme_constant_override("separation", 5)
	highlights_card.add_child(hl_stack)
	_heading(hl_stack, "今日要闻", 20, SEAL)
	highlights_rows = VBoxContainer.new()
	highlights_rows.add_theme_constant_override("separation", 3)
	hl_stack.add_child(highlights_rows)
	highlights_card.hide()
	featured_rows = _section(index, "值得记下", SEAL)
	daily_rows = _section(index, "日常合记", MOSS)
	zero_state = _label(page, "", 18, OCHRE, true)
	zero_state.size_flags_vertical = Control.SIZE_EXPAND_FILL
	zero_state.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	zero_state.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	zero_state.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART

	status_label = _label(page, "", 14, OCHRE, true)
	status_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	more_button = _button(page, "续读本日 ↓", "读取这一天的下一页记事", _load_more)
	more_button.size_flags_horizontal = Control.SIZE_SHRINK_END

func _section(parent: VBoxContainer, title: String, color: Color) -> VBoxContainer:
	var section := VBoxContainer.new()
	section.add_theme_constant_override("separation", 3)
	parent.add_child(section)
	_heading(section, title, 19, color)
	var rows := VBoxContainer.new()
	rows.add_theme_constant_override("separation", 3)
	section.add_child(rows)
	section.hide()
	return rows

func _place_book() -> void:
	if book == null: return
	book.size = Vector2(minf(1060, maxf(0, size.x - 54)), minf(642, maxf(0, size.y - 82)))
	book.position = (size - book.size) * 0.5
	book.queue_redraw()

func open() -> void:
	show()
	_place_book()
	_sync_controls()
	close_button.grab_focus()
	if current_day == 0 and pending.is_empty(): _request_page(0)

func dismiss() -> void:
	if not visible: return
	hide()
	pending.clear()
	_sync_controls()
	dismissed.emit()

func show_archive_entry(available: bool) -> void:
	if archive_available == available: return
	archive_available = available
	archive_button.visible = available
	archive_button.disabled = not connected

func _gui_input(event: InputEvent) -> void:
	if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
		if not book.get_rect().has_point(event.position): dismiss()

func set_context(people: Array[Dictionary], is_connected: bool, world_id: String) -> void:
	var world_changed := world_id != current_world_id
	var next_connected := is_connected and not world_id.is_empty()
	if not world_changed and connected == next_connected and (not next_connected or people == people_options): return
	if world_changed:
		current_world_id = world_id
		current_day = 0
		first_day = 0
		last_day = 0
		source_scope = ""
		loaded_person = ""
		loaded_category = "all"
		next_cursor = ""
		pending.clear()
		retry_query.clear()
		status_message = ""
		has_error = false
		category_filter.select(0)
		date_edit.clear()
		_clear_records()
	if not is_connected and not pending.is_empty():
		# The transport cancels on disconnect; a retry is an explicit read.
		retry_query = pending.duplicate()
		pending.clear()
		status_message = "读取中断，可以重新翻阅。"
		has_error = true
		_restore_loaded_filters()
	if world_changed or (is_connected and people != people_options):
		var previous := "" if world_changed else _selection(person_filter, "")
		people_options = people.duplicate(true)
		person_filter.clear()
		person_filter.add_item("全谷居民")
		person_filter.set_item_metadata(0, "")
		var match_index := 0
		for person in people:
			var id := str(person.get("id", ""))
			if id.is_empty(): continue
			var slot := person_filter.item_count
			person_filter.add_item(str(person.get("name", "未署名")))
			person_filter.set_item_metadata(slot, id)
			if id == previous: match_index = slot
		person_filter.select(match_index)
	connected = next_connected
	_sync_controls()
	if world_changed and visible and connected: _request_page(0)

func _selection(options: OptionButton, fallback: String) -> String:
	return str(options.get_item_metadata(options.selected)) if options.selected >= 0 else fallback

func _select(options: OptionButton, value: String) -> void:
	for index in range(options.item_count):
		if options.get_item_metadata(index) == value:
			options.select(index)
			return
	options.select(0)

func _restore_loaded_filters() -> void:
	if current_day > 0:
		_select(person_filter, loaded_person)
		_select(category_filter, loaded_category)

func _filters_changed(_index: int) -> void:
	_request_page(current_day)

func _turn_day(delta: int) -> void:
	var target := current_day + delta
	if target >= first_day and target <= last_day and target > 0: _request_page(target)

func _go_first() -> void:
	if first_day > 0: _request_page(first_day)

func _go_latest() -> void:
	_request_page(0)

func _jump_day() -> void:
	if not connected or not pending.is_empty(): return
	var text := date_edit.text.strip_edges()
	if not text.is_valid_int() or text.to_int() < first_day or text.to_int() > last_day:
		status_message = "请填写第 %d 日至第 %d 日之间的日序。" % [first_day, last_day]
		has_error = true
		_sync_controls()
		return
	_request_page(text.to_int())

func _refresh() -> void:
	if not retry_query.is_empty():
		_request(retry_query.duplicate())
	else:
		_request_page(current_day)

func _load_more() -> void:
	if not next_cursor.is_empty():
		_request({"day":current_day, "person":loaded_person, "category":loaded_category, "cursor":next_cursor})

func _request_page(day: int) -> void:
	_request({"day":day, "person":_selection(person_filter, ""), "category":_selection(category_filter, "all"), "cursor":""})

func _request(query: Dictionary) -> void:
	if not visible or not connected or not pending.is_empty(): return
	pending = query
	retry_query.clear()
	status_message = ""
	has_error = false
	_sync_controls()
	page_requested.emit(query.day, query.person, query.category, query.cursor)

func apply_page(page: Dictionary) -> void:
	if not visible or not connected or pending.is_empty() or page.get("worldId") != current_world_id: return
	var day := int(page.get("day", 0))
	if day < 1 or (pending.day > 0 and day != pending.day):
		show_page_error("回传的日期不符，请重新翻阅。")
		return
	var append: bool = not pending.cursor.is_empty()
	if append and (day != current_day or page.get("scope") != source_scope):
		show_page_error("本页来源已改变，请重新翻阅。")
		return
	var retain := selected_id if day == current_day and pending.person == loaded_person and pending.category == loaded_category else ""
	var scroll_top := scroll.scroll_vertical if not retain.is_empty() else 0
	var detail_top := detail_scroll.scroll_vertical if not retain.is_empty() else 0
	if not append:
		_clear_records()
		loaded_person = pending.person
		loaded_category = pending.category
		current_day = day
		date_edit.text = str(day)
		_apply_highlights(page.get("highlights"))
	first_day = int(page.get("firstDay", day))
	last_day = int(page.get("lastDay", day))
	source_scope = str(page.get("scope", "recent"))
	var cursor: Variant = page.get("nextCursor")
	next_cursor = cursor if cursor is String else ""
	for entry: Dictionary in page.get("records", []):
		if records.has(entry.id): continue
		records[entry.id] = entry
		var rows := featured_rows if entry.featured else daily_rows
		rows.get_parent().show()
		buttons[entry.id] = _record_view(rows, entry)
	pending.clear()
	retry_query.clear()
	status_message = ""
	has_error = false
	if not append:
		_pick_row(retain)
		_scroll_to(scroll_top, detail_top)
		_restore_loaded_filters()
	_sync_controls()

func _scroll_to(list_top: int, detail_top: int) -> void:
	scroll.set_deferred("scroll_vertical", list_top)
	detail_scroll.set_deferred("scroll_vertical", detail_top)

func show_page_error(message: String, restart := false) -> void:
	if not visible or pending.is_empty(): return
	retry_query = pending.duplicate()
	if restart:
		# Recent sessions can lose the old day altogether. Restart from
		# today's fresh page rather than reissuing an expired cursor.
		retry_query.day = 0
		retry_query.cursor = ""
	pending.clear()
	status_message = message + ("重试将从今日重新翻阅。" if restart else "")
	has_error = true
	_restore_loaded_filters()
	_sync_controls()

func _clear_records() -> void:
	for child in highlights_rows.get_children():
		highlights_rows.remove_child(child)
		child.queue_free()
	highlights.clear()
	highlights_card.hide()
	for rows in [featured_rows, daily_rows]:
		for child in rows.get_children():
			rows.remove_child(child)
			child.queue_free()
		rows.get_parent().hide()
	records.clear()
	buttons.clear()
	_pick_row("")

func _apply_highlights(raw: Variant) -> void:
	if not raw is Array or raw.is_empty():
		highlights_card.hide()
		return
	for item in raw:
		if not item is Dictionary: continue
		var hl: Dictionary = item
		highlights.append(hl)
		_highlight_view(hl)
	highlights_card.visible = not highlights.is_empty()

func _highlight_color(kind: String) -> Color:
	match kind:
		"miracle_witness": return Art.JADE
		"woodcraft": return OCHRE
		"harvest": return MOSS
		_: return SEAL

func _highlight_view(hl: Dictionary) -> Button:
	var badge := str(hl.get("badge", "要闻"))
	var time_text := str(hl.get("time", ""))
	var line_text := str(hl.get("line", ""))
	var row := _button(highlights_rows, "", "%s · %s · %s" % [time_text, badge, line_text], _pick_highlight.bind(hl))
	row.theme_type_variation = "JournalRow"
	row.custom_minimum_size.y = 38
	var box := HBoxContainer.new()
	box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	box.add_theme_constant_override("separation", 8)
	row.add_child(box)
	box.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	box.offset_left = 6
	box.offset_right = -6
	box.offset_top = 4
	box.offset_bottom = -4
	var tag := _heading(box, badge, 14, _highlight_color(str(hl.get("kind", ""))))
	tag.custom_minimum_size.x = 58
	tag.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	var clock_lbl := _label(box, time_text, 13, OCHRE, true)
	clock_lbl.custom_minimum_size.x = 42
	clock_lbl.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	var headline := _label(box, line_text, 15, INK, true)
	headline.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	headline.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	headline.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	return row

func _pick_highlight(hl: Dictionary) -> void:
	var id := str(hl.get("id", ""))
	if records.has(id):
		_pick_row(id)
		return
	if buttons.has(selected_id):
		buttons[selected_id].set_pressed_no_signal(false)
	selected_id = ""
	detail_heading.text = "记事正文" if hl.has("original") else "要闻摘要"
	detail_time.text = "第 %d 日 · %s · %s" % [current_day, str(hl.get("time", "")), str(hl.get("category", hl.get("badge", "要闻")))]
	detail_text.text = str(hl.get("original", hl.get("line", "")))
	_set_detail_site(hl.get("site"))
	detail_scroll.set_deferred("scroll_vertical", 0)
	detail_stack.show()
	scene_art.hide()

func _sync_controls() -> void:
	var loading := not pending.is_empty()
	var has_day := current_day > 0
	var ready_to_read := connected and not loading
	day_label.text = "第 %d 日" % current_day if has_day else "尚未翻页"
	if has_day:
		var label := "存档回溯" if source_scope == "archive" else "近期见闻 · 历史范围有限"
		range_label.text = "%s · 第 %d–%d 日%s" % [label, first_day, last_day, " · 已离线" if not connected else ""]
	else:
		range_label.text = "按游戏日翻阅记事" if connected else "未连接山谷"
	previous_day.disabled = not ready_to_read or not has_day or current_day <= first_day
	next_day.disabled = not ready_to_read or not has_day or current_day >= last_day
	first_button.disabled = previous_day.disabled
	latest_button.disabled = not ready_to_read
	date_edit.editable = ready_to_read and has_day
	jump_button.disabled = not date_edit.editable
	person_filter.disabled = not ready_to_read
	category_filter.disabled = not ready_to_read
	refresh_button.disabled = not ready_to_read
	refresh_button.text = "重试" if not retry_query.is_empty() else "重读"
	more_button.visible = not next_cursor.is_empty()
	more_button.disabled = not ready_to_read
	archive_button.disabled = not connected
	scroll.visible = not records.is_empty() or not highlights.is_empty()
	zero_state.visible = records.is_empty() and highlights.is_empty()
	zero_state.text = ("正在翻阅…" if loading else ("这一天没有符合筛选的记事。" if has_day else ("尚未读取手记。" if connected else "等待山谷连接。")))
	if loading:
		status_label.text = "正在续读本日…" if not pending.cursor.is_empty() else ("正翻阅第 %d 日…" % pending.day if pending.day > 0 else "正在翻阅今日…")
	elif not status_message.is_empty():
		status_label.text = status_message + ("  仍显示已读取页。" if has_day else "")
	elif has_day:
		status_label.text = "已读 %d 条 · 翻阅时不会自动翻动" % records.size() if connected else "离线 · 保留此前读到的记事"
	else:
		status_label.text = ""
	status_label.visible = not status_label.text.is_empty()
	status_label.add_theme_color_override("font_color", SEAL if has_error else OCHRE)

func _record_view(rows: VBoxContainer, entry: Dictionary) -> Button:
	var label := "%s · %s · %s" % [entry.time, entry.category, entry.line]
	var row := _button(rows, "", label, _pick_row.bind(entry.id))
	row.theme_type_variation = "JournalRow"
	row.custom_minimum_size.y = 69 if entry.featured else 60
	row.toggle_mode = true
	var content := HBoxContainer.new()
	content.mouse_filter = Control.MOUSE_FILTER_IGNORE
	content.add_theme_constant_override("separation", 12)
	row.add_child(content)
	content.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	content.offset_left = 8
	content.offset_right = -9
	content.offset_top = 6
	content.offset_bottom = -5
	var stamp := VBoxContainer.new()
	stamp.mouse_filter = Control.MOUSE_FILTER_IGNORE
	stamp.custom_minimum_size.x = 64
	stamp.add_theme_constant_override("separation", 1)
	content.add_child(stamp)
	_label(stamp, entry.time, 16, SEAL if entry.featured else MOSS, true)
	_label(stamp, "%s · %d 则" % [entry.category, entry.count] if entry.count > 1 else entry.category, 12, OCHRE)
	var sentence := _label(content, entry.line, 18 if entry.featured else 16, INK, true)
	sentence.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	sentence.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	sentence.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	sentence.max_lines_visible = 2
	sentence.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	sentence.add_theme_constant_override("line_spacing", 4)
	return row

func show_field_site_entry(available: bool) -> void:
	field_site_available = available
	field_site_button.visible = available and not detail_site.is_empty()

func _set_detail_site(site: Variant) -> void:
	detail_site = site if LinkedBasin.is_field_journal_site(site) else {}
	field_site_button.visible = field_site_available and not detail_site.is_empty()

func _pick_row(id: String) -> void:
	var previous := selected_id
	selected_id = id if records.has(id) else ""
	if buttons.has(previous): buttons[previous].set_pressed_no_signal(false)
	if not selected_id.is_empty():
		var entry: Dictionary = records[selected_id]
		buttons[selected_id].set_pressed_no_signal(true)
		detail_heading.text = "本组合记 · %d 则" % entry.count if entry.count > 1 else "记事正文"
		detail_time.text = "第 %d 日 · %s · %s" % [entry.day, entry.time, entry.category]
		detail_text.text = entry.original
		_set_detail_site(entry.get("site"))
		if previous != selected_id: detail_scroll.set_deferred("scroll_vertical", 0)
	else:
		_set_detail_site(null)
	detail_stack.visible = not selected_id.is_empty()
	scene_art.visible = selected_id.is_empty()
