extends Control

signal dismissed
signal original_requested(event_id: String)

const Art = preload("res://valley_interface_style.gd")
const Journal = preload("res://journal_records.gd")
const Records = preload("res://relationship_records.gd")
const Snapshot = preload("res://snapshot.gd")

class ProseLabel extends Label:
	const CLOSING := "，。、；：？！）》」』】”"
	var original := ""
	var column_width := 0.0

	func _ready() -> void:
		clip_text = true
		resized.connect(_wrap)
		_wrap.call_deferred()

	func _wrap() -> void:
		if size.x < 32.0 or is_equal_approx(size.x, column_width): return
		column_width = size.x
		var font := get_theme_font("font")
		var point := get_theme_font_size("font_size")
		var paragraph := TextParagraph.new()
		paragraph.width = column_width - point
		paragraph.break_flags = TextServer.BREAK_MANDATORY | TextServer.BREAK_WORD_BOUND | TextServer.BREAK_ADAPTIVE
		paragraph.add_string(original, font, point)
		var lines := PackedStringArray()
		for index in range(paragraph.get_line_count()):
			var span := paragraph.get_line_range(index)
			var line := original.substr(span.x, span.y - span.x).strip_edges()
			if not lines.is_empty() and not line.is_empty() and span.x > 0 and original[span.x - 1] != "\n":
				var last := lines.size() - 1
				while not line.is_empty() and line[0] in CLOSING:
					var joined := lines[last] + line[0]
					if font.get_string_size(joined, HORIZONTAL_ALIGNMENT_LEFT, -1, point).x > column_width: break
					lines[last] = joined
					line = line.substr(1)
			lines.append(line)
		text = "\n".join(lines)

const SOURCE_NAMES := {"self": "亲历", "witness": "目睹", "heard": "听闻", "divine": "谷灵神力", "conversation": "交谈"}
const PAPER_LINE := Color(0.45, 0.30, 0.17, .25)
const INSET_PAPER := Color(1.0, .96, .82, .39)
const ROSTER_PAPER := Color(.64, .43, .23, .13)
const ROW_PAPER := Color(1.0, .98, .88, .44)

var book: Panel
var close_button: Button
var connection_note: Label
var roster: PanelContainer
var query: LineEdit
var resident_grid: GridContainer
var partner_grid: GridContainer
var resident_empty: Label
var partner_empty: Label
var pair_body: VBoxContainer
var pair_message: Label
var history_title: Label
var history_message: Label
var history_scroll: ScrollContainer
var history_list: VBoxContainer
var source_filter: OptionButton
var unknown_note: Label
var partnership: Label
var portraits: Array[Dictionary] = []
var scores: Array[Array] = []
var directions: Array[Label] = []
var witness_filters: Array[Button] = []

var world: Dictionary
var history: Variant
var world_id := ""
var people := {}
var names := {}
var roster_names := {}
var partner_order: Array[String] = []
var roster_scope := ""
var resident_buttons := {}
var partner_buttons := {}
var picked: Array[String] = ["", ""]
var displayed_pair: Array[String] = []
var pair_records: Array[Dictionary] = []
var displayed_records: Array[Dictionary] = []
var rendered_records := {}
var displayed_sources: Array[String] = []
var filter_author := 0
var filter_source := ""
var render_version := 0
var connected := false

func _ready() -> void:
	mouse_filter = Control.MOUSE_FILTER_STOP
	var veil := ColorRect.new()
	veil.color = Art.VEIL
	veil.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(veil)
	veil.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	book = Panel.new()
	book.mouse_filter = Control.MOUSE_FILTER_STOP
	book.add_theme_stylebox_override("panel", Art.leaf(Vector4.ZERO, Color(1.05, 1.03, 1.0)))
	add_child(book)
	var outline := Panel.new()
	outline.mouse_filter = Control.MOUSE_FILTER_IGNORE
	outline.add_theme_stylebox_override("panel", _surface(Color.TRANSPARENT, PAPER_LINE, 6, Vector4.ZERO))
	book.add_child(outline)
	outline.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	outline.offset_left = 9
	outline.offset_right = -9
	outline.offset_top = 9
	outline.offset_bottom = -9
	var page := _column(book, 10)
	page.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	page.offset_left = 25
	page.offset_right = -25
	page.offset_top = 15
	page.offset_bottom = -21
	_build_header(page)
	var workspace := _row(page, 20)
	workspace.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_build_roster(workspace)
	var stage := _column(workspace, 12)
	pair_message = _label(stage, "", 18, Art.FADED, true)
	pair_body = _column(stage, 9)
	pair_body.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_build_pair(pair_body)
	_build_history(pair_body)
	resized.connect(_place_book)
	hide()

func _column(parent: Control, spacing: int) -> VBoxContainer:
	var column := VBoxContainer.new()
	column.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	column.add_theme_constant_override("separation", spacing)
	parent.add_child(column)
	return column

func _row(parent: Control, spacing: int) -> HBoxContainer:
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", spacing)
	parent.add_child(row)
	return row

func _label(parent: Control, caption: String, size_px: int, color := Art.INK, wrap := false) -> Label:
	var label := Label.new()
	label.text = caption
	label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	label.add_theme_font_size_override("font_size", size_px)
	label.add_theme_color_override("font_color", color)
	if wrap: label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	parent.add_child(label)
	return label

func _heading(parent: Control, caption: String, size_px: int, color := Art.INK) -> Label:
	var label := _label(parent, caption, size_px, color)
	label.add_theme_font_override("font", Art.hand())
	return label

func _surface(fill: Color, edge: Color, radius: int, insets: Vector4) -> StyleBoxFlat:
	var panel := StyleBoxFlat.new()
	panel.bg_color = fill
	panel.border_color = edge
	panel.set_border_width_all(1)
	panel.set_corner_radius_all(radius)
	panel.content_margin_left = insets.x
	panel.content_margin_top = insets.y
	panel.content_margin_right = insets.z
	panel.content_margin_bottom = insets.w
	return panel

func _line(parent: VBoxContainer, tint := PAPER_LINE) -> void:
	var line := ColorRect.new()
	line.color = tint
	line.custom_minimum_size.y = 1
	line.mouse_filter = Control.MOUSE_FILTER_IGNORE
	parent.add_child(line)

func _build_header(page: VBoxContainer) -> void:
	var header := _row(page, 12)
	var heading := _row(header, 12)
	heading.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_heading(heading, "人物往来", 37)
	connection_note = _label(heading, "连接中断 · 显示上次收到的往来", 14, Art.CLAY)
	connection_note.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	connection_note.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	connection_note.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	connection_note.tooltip_text = connection_note.text
	connection_note.hide()
	close_button = Button.new()
	close_button.text = "合上"
	close_button.tooltip_text = "合上人物往来（Esc）"
	close_button.accessibility_name = close_button.tooltip_text
	close_button.theme_type_variation = "QuietButton"
	close_button.custom_minimum_size = Vector2(72, 37)
	close_button.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	close_button.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	close_button.pressed.connect(dismiss)
	header.add_child(close_button)
	_line(page, Color(Art.CLAY, .45))

func _build_roster(parent: Control) -> void:
	roster = PanelContainer.new()
	roster.add_theme_stylebox_override("panel", _surface(ROSTER_PAPER, PAPER_LINE, 6, Vector4(11, 9, 11, 10)))
	parent.add_child(roster)
	var rail := _column(roster, 7)
	query = LineEdit.new()
	query.placeholder_text = "查找姓名"
	query.accessibility_name = "查找居民和关系对象"
	query.clear_button_enabled = true
	query.custom_minimum_size.y = 35
	query.add_theme_font_size_override("font_size", 15)
	query.add_theme_color_override("font_color", Art.INK)
	query.add_theme_color_override("font_placeholder_color", Art.FADED)
	query.add_theme_stylebox_override("normal", _surface(INSET_PAPER, PAPER_LINE, 4, Vector4(8, 3, 8, 3)))
	query.add_theme_stylebox_override("focus", _surface(Color.TRANSPARENT, Color(Art.JADE, .73), 4, Vector4(8, 3, 8, 3)))
	query.text_changed.connect(func(_text: String): _render_roster())
	rail.add_child(query)
	var scroll := _scroll(rail, true)
	var list := _column(scroll, 7)
	_heading(list, "查看居民", 21, Art.CLAY)
	resident_grid = _roster_grid(list)
	resident_empty = _label(list, "没有符合的居民", 14, Art.FADED, true)
	_line(list)
	_heading(list, "关系对象", 21, Art.JADE)
	partner_grid = _roster_grid(list)
	partner_empty = _label(list, "没有符合的关系对象", 14, Art.FADED, true)

func _roster_grid(parent: Control) -> GridContainer:
	var grid := GridContainer.new()
	grid.columns = 3
	grid.add_theme_constant_override("h_separation", 4)
	grid.add_theme_constant_override("v_separation", 4)
	parent.add_child(grid)
	return grid

func _scroll(parent: Control, follow: bool) -> ScrollContainer:
	var scroll := ScrollContainer.new()
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	scroll.follow_focus = follow
	parent.add_child(scroll)
	var bar := scroll.get_v_scroll_bar()
	bar.add_theme_stylebox_override("scroll", _surface(Color(.38, .24, .14, .12), Color.TRANSPARENT, 4, Vector4(4, 0, 4, 0)))
	bar.add_theme_stylebox_override("grabber", _surface(Color(.38, .25, .14, .43), Color.TRANSPARENT, 4, Vector4(4, 0, 4, 0)))
	bar.add_theme_stylebox_override("grabber_highlight", _surface(Color(Art.JADE, .64), Color.TRANSPARENT, 4, Vector4(4, 0, 4, 0)))
	bar.add_theme_stylebox_override("grabber_pressed", _surface(Color(Art.JADE, .78), Color.TRANSPARENT, 4, Vector4(4, 0, 4, 0)))
	return scroll

func _chip(parent: Control, caption: String, ink: Color) -> Button:
	var button := Button.new()
	button.text = caption
	button.toggle_mode = true
	button.custom_minimum_size.y = 29
	button.clip_text = true
	button.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	button.add_theme_font_size_override("font_size", 16)
	button.add_theme_color_override("font_color", Art.INK)
	button.add_theme_color_override("font_hover_color", ink)
	button.add_theme_color_override("font_pressed_color", Color("fff4db"))
	button.add_theme_color_override("font_hover_pressed_color", Color("fff4db"))
	var inset := Vector4(5, 1, 5, 1)
	button.add_theme_stylebox_override("normal", _surface(INSET_PAPER, PAPER_LINE, 4, inset))
	button.add_theme_stylebox_override("hover", _surface(Color(ink, .11), Color(ink, .57), 4, inset))
	button.add_theme_stylebox_override("pressed", _surface(Color(ink, .93), Color(ink, .88), 4, inset))
	button.add_theme_stylebox_override("hover_pressed", _surface(ink, ink, 4, inset))
	button.add_theme_stylebox_override("focus", _surface(Color.TRANSPARENT, Color(ink, .80), 4, inset))
	parent.add_child(button)
	return button

func _build_pair(page: VBoxContainer) -> void:
	var paper := PanelContainer.new()
	paper.add_theme_stylebox_override("panel", _surface(INSET_PAPER, PAPER_LINE, 6, Vector4(12, 8, 12, 8)))
	page.add_child(paper)
	var body := _column(paper, 6)
	var pair := _row(body, 10)
	portraits.append(_portrait(pair, Art.CLAY))
	var tie := _column(pair, 0)
	tie.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	tie.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	var arrow := _heading(tie, "⇄", 22, Art.FADED)
	arrow.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	partnership = _label(tie, "夫妻", 14, Art.CLAY)
	partnership.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	portraits.append(_portrait(pair, Art.JADE))
	_line(body)
	var grid := GridContainer.new()
	grid.columns = 4
	grid.add_theme_constant_override("h_separation", 8)
	grid.add_theme_constant_override("v_separation", 2)
	body.add_child(grid)
	_label(grid, "关系视角", 14, Art.FADED).size_flags_horizontal = Control.SIZE_EXPAND_FILL
	for label: String in Records.METRICS.values():
		var title := _label(grid, label, 14, Art.FADED)
		title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		title.custom_minimum_size.x = 42
		title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	for index in range(2):
		var direction := _label(grid, "", 16, Art.CLAY if index == 0 else Art.JADE)
		direction.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
		direction.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		directions.append(direction)
		var row := []
		for _key: String in Records.METRICS:
			var score := _heading(grid, "", 20)
			score.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
			row.append(score)
		scores.append(row)
	unknown_note = _label(body, "— 尚无记载", 13, Art.FADED)

func _portrait(parent: HBoxContainer, ink: Color) -> Dictionary:
	var pair := _row(parent, 8)
	pair.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var frame := Panel.new()
	frame.custom_minimum_size = Vector2(42, 46)
	frame.add_theme_stylebox_override("panel", _surface(Color(ink, .10), Color(ink, .38), 6, Vector4.ZERO))
	pair.add_child(frame)
	var image := TextureRect.new()
	image.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	image.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	image.mouse_filter = Control.MOUSE_FILTER_IGNORE
	frame.add_child(image)
	image.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var initial := _heading(frame, "", 26, ink)
	initial.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	initial.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	initial.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var label := _heading(pair, "", 26, ink)
	label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	label.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	return {"image": image, "initial": initial, "label": label}

func _build_history(page: VBoxContainer) -> void:
	var heading := _row(page, 7)
	_heading(heading, "近期往来", 25)
	history_title = _label(heading, "", 14, Art.FADED)
	history_title.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	var filters := _row(page, 5)
	for mode in range(3):
		var chip := _chip(filters, "双方" if mode == 0 else "", Art.JADE if mode == 2 else Art.CLAY)
		chip.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		chip.pressed.connect(_apply_author.bind(mode))
		witness_filters.append(chip)
	source_filter = OptionButton.new()
	source_filter.accessibility_name = "按记录来源筛选"
	source_filter.fit_to_longest_item = false
	source_filter.custom_minimum_size = Vector2(107, 29)
	source_filter.add_theme_font_size_override("font_size", 15)
	for state in ["normal", "hover", "pressed", "focus", "disabled"]:
		source_filter.add_theme_stylebox_override(state, get_theme_stylebox(state, "QuietButton"))
	source_filter.get_popup().add_theme_stylebox_override("panel", Art.leaf(Vector4(7, 5, 7, 5)))
	source_filter.get_popup().add_theme_color_override("font_color", Art.INK)
	source_filter.item_selected.connect(_apply_source)
	filters.add_child(source_filter)
	history_message = _label(page, "", 16, Art.FADED, true)
	history_scroll = _scroll(page, false)
	history_list = _column(history_scroll, 7)

func _place_book() -> void:
	book.size = Vector2(minf(1120, size.x - 38), minf(654, size.y - 57))
	book.position = (size - book.size) * .5
	roster.custom_minimum_size.x = clampf(book.size.x * .242, 180, 262)

func open(person_id := "") -> void:
	if people.has(person_id) and picked[0] != person_id:
		picked[0] = person_id
		picked[1] = ""
		if not query.text.is_empty(): query.clear()
	show()
	_place_book()
	_refresh()
	if roster.visible: query.grab_focus()
	else: close_button.grab_focus()

func dismiss() -> void:
	if not visible: return
	hide()
	dismissed.emit()

func _gui_input(event: InputEvent) -> void:
	if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
		if not book.get_rect().has_point(event.position): dismiss()

func present(next_world: Dictionary, next_history: Variant, online: bool) -> void:
	var id: String = next_world.get("id", "")
	if id != world_id:
		world_id = id
		_clear_snapshot()
	connected = online and not id.is_empty()
	if connected:
		world = next_world
		history = next_history
		people = {}
		for person in world.get("residents", []):
			people[person.id] = person
	if visible: _refresh()

func _clear_snapshot() -> void:
	world = {}
	history = null
	people.clear()
	names.clear()
	roster_names.clear()
	partner_order.clear()
	roster_scope = ""
	picked.assign(["", ""])
	displayed_pair.clear()
	pair_records.clear()
	displayed_records.clear()
	displayed_sources.clear()
	rendered_records.clear()
	resident_buttons.clear()
	partner_buttons.clear()
	filter_author = 0
	filter_source = ""
	query.text = ""
	source_filter.clear()
	render_version += 1
	for list in [resident_grid, partner_grid, history_list]:
		for child in list.get_children():
			list.remove_child(child)
			child.queue_free()
	history_scroll.scroll_vertical = 0

func _refresh() -> void:
	names = {}
	for id: String in people:
		names[id] = Snapshot.resident_name(people[id])
	var received := not world.is_empty()
	connection_note.visible = received and not connected
	pair_body.visible = received and people.size() >= 2
	pair_message.visible = not pair_body.visible
	pair_message.text = "谷中尚未记下两位居民。" if received else "等待连接山谷。"
	roster.visible = received
	if not received: return
	if not people.has(picked[0]):
		picked[0] = _initial_resident()
		picked[1] = ""
	var names_changed := names != roster_names
	var rebuild := names_changed or roster_scope != picked[0]
	if rebuild:
		roster_names = names
		roster_scope = picked[0]
		partner_order = _ranked_partners(picked[0])
	if not people.has(picked[1]) or picked[0] == picked[1]:
		picked[1] = partner_order[0] if not partner_order.is_empty() else ""
	if rebuild: _render_roster()
	_select_roster_buttons()
	if not pair_body.visible: return
	var pair_changed := displayed_pair != picked
	if pair_changed:
		filter_author = 0
		filter_source = ""
	var unknown := false
	for index in range(2):
		var who: String = picked[index]
		var toward: String = picked[1 - index]
		var portrait := portraits[index]
		var picture := Art.portrait(who)
		portrait.image.texture = picture
		portrait.initial.visible = picture == null
		portrait.initial.text = names[who].left(1)
		portrait.label.text = names[who]
		portrait.label.tooltip_text = names[who]
		directions[index].text = names[who] + " → " + names[toward]
		directions[index].tooltip_text = directions[index].text
		witness_filters[index+1].text = names[who]
		witness_filters[index+1].tooltip_text = "筛选%s发出的往来记载" % names[who]
		witness_filters[index+1].accessibility_name = witness_filters[index+1].tooltip_text
		var relation := Records.relation(people[who], toward)
		var column := 0
		for metric: String in Records.METRICS:
			var value := Records.score(relation.get(metric), 0 if metric == "conflict" else -100)
			scores[index][column].text = value
			var ink := Art.FADED
			if value.begins_with("+"): ink = Art.CLAY if metric == "conflict" else Art.JADE
			elif value.begins_with("−"): ink = Art.CLAY
			scores[index][column].add_theme_color_override("font_color", ink)
			unknown = unknown or value == "—"
			column += 1
	unknown_note.visible = unknown
	var left_relation := Records.relation(people[picked[0]], picked[1])
	var right_relation := Records.relation(people[picked[1]], picked[0])
	partnership.visible = left_relation.get("partner") == "married" and right_relation.get("partner") == "married"
	displayed_pair = picked.duplicate()
	pair_records = Records.timeline(world, history, people[picked[0]], people[picked[1]])
	_set_sources()
	_show_history(pair_changed, names_changed)

func _initial_resident() -> String:
	if people.is_empty(): return ""
	var exchanges: Variant = history.get("exchanges") if history is Dictionary else null
	if exchanges is Array:
		for exchange in exchanges:
			if exchange is Dictionary and people.has(exchange.get("speaker")) and exchange.get("listeners") is Array:
				for listener in exchange.listeners:
					if people.has(listener) and listener != exchange.speaker: return exchange.speaker
	var recent: Array = world.get("events", [])
	for index in range(recent.size() - 1, -1, -1):
		var event: Dictionary = recent[index]
		var actors: Array = event.get("actors", [])
		if event.get("kind") != "conversation" or event.get("observerOnly", false) or actors.size() < 2: continue
		if people.has(actors[0]) and people.has(actors[1]) and Records.has_exchange(world, history, actors[0], actors[1]): return actors[0]
	var records: Variant = history.get("records") if history is Dictionary else null
	if not records is Array:
		records = recent.duplicate()
		records.reverse()
	for event in records:
		if not event is Dictionary: continue
		var fact: Variant = event.get("valleySpiritEffect")
		var views := [event.get("interpretation"), fact.get("effect") if fact is Dictionary else null]
		for view in views:
			if not view is Dictionary: continue
			var start: Variant = view.get("observerId", view.get("fromId"))
			var target: Variant = view.get("targetId", view.get("toId"))
			if start != target and people.has(start) and people.has(target): return start
	var resident: String = people.keys()[0]
	var strongest := 0.0
	for id: String in people:
		var links: Variant = people[id].get("relations")
		if not links is Array: continue
		for link in links:
			if not link is Dictionary or not people.has(link.get("targetId")) or link.get("targetId") == id: continue
			var amount := _relation_magnitude(link)
			if amount <= strongest: continue
			strongest = amount
			resident = id
	return resident

func _relation_magnitude(link: Dictionary) -> float:
	var amount := 0.0
	for metric: String in Records.METRICS:
		var value: Variant = link.get(metric)
		if (value is int or value is float) and is_finite(value): amount += absf(value)
	return amount

func _ranked_partners(resident: String) -> Array[String]:
	var candidates: Array[String] = []
	var rank := {}
	for other: String in people:
		if other == resident: continue
		candidates.append(other)
		var forward := Records.relation(people[resident], other)
		var backward := Records.relation(people[other], resident)
		var impact := _relation_magnitude(forward) + _relation_magnitude(backward)
		var timeline := Records.timeline(world, history, people[resident], people[other])
		var exchanged := timeline.any(func(record: Dictionary) -> bool: return record.get("kind") == "conversation")
		var last := float(timeline[0].at) if not timeline.is_empty() else -1.0
		rank[other] = [exchanged, last, impact, names[other]]
	candidates.sort_custom(func(a: String, b: String) -> bool:
		var left: Array = rank[a]
		var right: Array = rank[b]
		if left[0] != right[0]: return left[0]
		if left[1] != right[1]: return left[1] > right[1]
		if left[2] != right[2]: return left[2] > right[2]
		if left[3] != right[3]: return str(left[3]).naturalnocasecmp_to(str(right[3])) < 0
		return a < b)
	return candidates

func _render_roster() -> void:
	var filter := query.text.strip_edges().to_lower()
	var residents := names.keys()
	residents.sort_custom(func(a: String, b: String) -> bool: return str(names[a]).naturalnocasecmp_to(str(names[b])) < 0)
	resident_buttons = _roster_items(resident_grid, residents, filter, true)
	partner_buttons = _roster_items(partner_grid, partner_order, filter, false)
	resident_empty.visible = resident_buttons.is_empty()
	partner_empty.visible = partner_buttons.is_empty()
	_select_roster_buttons()

func _roster_items(grid: GridContainer, ids: Array, filter: String, primary: bool) -> Dictionary:
	for child in grid.get_children():
		grid.remove_child(child)
		child.queue_free()
	var buttons := {}
	for id: String in ids:
		var resident_name: String = names[id]
		if not filter.is_empty() and not resident_name.to_lower().contains(filter): continue
		var button := _chip(grid, resident_name, Art.CLAY if primary else Art.JADE)
		button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		button.accessibility_name = ("查看居民 " if primary else "查看与此人的关系 ") + resident_name
		button.tooltip_text = button.accessibility_name
		button.pressed.connect(_select_person.bind(id, primary))
		buttons[id] = button
	return buttons

func _select_roster_buttons() -> void:
	for id in resident_buttons: resident_buttons[id].set_pressed_no_signal(id == picked[0])
	for id in partner_buttons: partner_buttons[id].set_pressed_no_signal(id == picked[1])

func _select_person(id: String, primary: bool) -> void:
	if not people.has(id): return
	if primary and picked[0] != id:
		picked[0] = id
		picked[1] = ""
	elif not primary:
		picked[1] = id
	var clear_search := not query.text.is_empty()
	if clear_search: query.clear()
	_refresh()
	if clear_search: _render_roster()

func _source_key(record: Dictionary) -> String:
	var source: String = record.get("source", "")
	return source if SOURCE_NAMES.has(source) else "other"

func _source_name(key: String) -> String:
	return SOURCE_NAMES.get(key, "其他记录")

func _set_sources() -> void:
	var found: Array[String] = []
	for record in pair_records:
		var key := _source_key(record)
		if not found.has(key): found.append(key)
	if found != displayed_sources or source_filter.item_count == 0:
		displayed_sources = found
		source_filter.clear()
		source_filter.add_item("所有来源")
		for key in found:
			source_filter.add_item(_source_name(key))
			source_filter.set_item_metadata(source_filter.item_count - 1, key)
	if not found.has(filter_source): filter_source = ""
	source_filter.select(found.find(filter_source) + 1 if not filter_source.is_empty() else 0)
	source_filter.disabled = found.is_empty()

func _apply_author(mode: int) -> void:
	filter_author = mode
	_show_history(true, false)

func _apply_source(index: int) -> void:
	filter_source = str(source_filter.get_item_metadata(index)) if index > 0 else ""
	_show_history(true, false)

func _show_history(reset: bool, names_changed: bool) -> void:
	for index in range(3): witness_filters[index].set_pressed_no_signal(index == filter_author)
	var filtered: Array[Dictionary] = []
	for record in pair_records:
		if filter_author > 0 and record.from != picked[filter_author-1]: continue
		if not filter_source.is_empty() and _source_key(record) != filter_source: continue
		filtered.append(record)
	history_title.text = "%d 条" % filtered.size()
	history_message.text = "暂无可查看的近期往来。" if pair_records.is_empty() else "当前筛选下没有往来记录。"
	history_message.visible = filtered.is_empty()
	history_scroll.visible = not filtered.is_empty()
	if filtered == displayed_records and not reset and not names_changed: return
	var offset := 0 if reset else history_scroll.scroll_vertical
	var anchor_id := ""
	var anchor_offset := 0
	if offset > 0:
		for child in history_list.get_children():
			if child.has_meta("record_id") and child.position.y + child.size.y > offset:
				anchor_id = child.get_meta("record_id")
				anchor_offset = offset - int(child.position.y)
				break
	for child in history_list.get_children():
		history_list.remove_child(child)
		child.queue_free()
	displayed_records = filtered
	rendered_records.clear()
	var last_day := ""
	for record in filtered:
		var stamp := Journal.world_time(record.at)
		var day := "第 %d 日" % stamp.day if stamp.day > 0 else "日期未记明"
		if day != last_day:
			var header := _row(history_list, 8)
			var mark := _heading(header, day, 17, Art.JADE)
			mark.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			last_day = day
		_add_record(record, stamp.clock if stamp.day > 0 else "")
	render_version += 1
	_restore_scroll(render_version, anchor_id, anchor_offset, offset)

func _restore_scroll(version: int, anchor: String, delta: int, fallback: int) -> void:
	await get_tree().process_frame
	if version != render_version: return
	var card: Control = rendered_records.get(anchor)
	history_scroll.scroll_vertical = int(card.position.y) + delta if card != null else fallback

func _add_record(record: Dictionary, clock: String) -> void:
	var card := PanelContainer.new()
	card.set_meta("record_id", record.id)
	card.add_theme_stylebox_override("panel", _surface(ROW_PAPER, PAPER_LINE, 5, Vector4(11, 7, 11, 8)))
	history_list.add_child(card)
	rendered_records[record.id] = card
	var section := _column(card, 4)
	var header := _row(section, 9)
	var author: String = names[record.from]
	var pigment := Art.CLAY if record.from == picked[0] else Art.JADE
	var direction := _heading(header, author + " → " + names[record.to], 19, pigment)
	direction.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	direction.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var category := _source_name(_source_key(record))
	if record.get("kind") == "interpretation":
		category = "看法" if _source_key(record) == "other" else "看法 · " + category
	var source := _label(header, category, 14, pigment)
	source.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	if not clock.is_empty(): _label(header, clock, 14, Art.FADED).vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	_add_original(header, record)
	if record.get("kind") == "conversation" or _source_key(record) == "conversation":
		var audience := int(record.get("audience", 0))
		if audience > 2: _label(section, "同场 %d 人" % audience, 14, Art.FADED)
		_add_prose(section, record.origin, Art.INK)
		return
	var change: Dictionary = record.change
	var metric_line := _change_label(change)
	if not metric_line.is_empty(): _label(section, metric_line, 14, Art.FADED, true)
	if not record.note.is_empty(): _add_prose(section, record.note, Art.INK)
	if not record.origin.is_empty():
		var prefix := "缘由"
		if record.source_at >= 0 and record.source_at != record.at:
			var origin := Journal.world_time(record.source_at)
			prefix += " · 第 %d 日 %s" % [origin.day, origin.clock]
		_add_prose(section, prefix + "　" + record.origin, Art.FADED)
	elif record.note.is_empty():
		_label(section, "原始经历暂不可查", 15, Art.FADED, true)

func _add_original(header: HBoxContainer, record: Dictionary) -> void:
	if world.get("scenario") != "frontier" or _source_key(record) == "divine": return
	var event_id: String = record.get("id", "")
	if event_id.is_empty(): return
	var button := Button.new()
	button.text = "原文 ›"
	button.theme_type_variation = "QuietButton"
	button.custom_minimum_size = Vector2(44, 25)
	button.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	button.tooltip_text = "查看这条往来的原始记录"
	button.accessibility_name = button.tooltip_text
	button.pressed.connect(func(): original_requested.emit(event_id))
	header.add_child(button)

func _add_prose(parent: Control, caption: String, ink: Color) -> void:
	var label := ProseLabel.new()
	label.original = caption.replace("〔规则示例看法〕", "").replace("〔规则示例问候〕", "").replace("〔规则示例发言〕", "").strip_edges()
	label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	label.add_theme_color_override("font_color", ink)
	label.add_theme_font_size_override("font_size", 16)
	parent.add_child(label)

func _change_label(change: Dictionary) -> String:
	if change.is_empty(): return ""
	var marks := PackedStringArray()
	for key: String in Records.METRICS:
		if change[key] != 0: marks.append(Records.METRICS[key] + " " + Records.signed(change[key]))
	return "　".join(marks)
