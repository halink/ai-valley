extends CanvasLayer

signal overview_requested
signal resident_requested(id: String)
signal residence_requested
signal building_requested(id: String)
signal doorway_requested(id: String)
signal outside_requested
signal locate_requested
signal follow_changed(enabled: bool)
signal zoom_requested(factor: float)
signal reconnect_requested(origin: String)
signal place_labels_changed(enabled: bool)
signal journal_page_requested(day: int, person: String, category: String, cursor: String)
signal journal_dismissed
signal spirit_archive_requested
signal spirit_almanac_requested
signal spirit_dialogue_requested(message: String, token: String, request_id: String)
signal spirit_dialogue_abandoned(request_id: String)
signal ask_spirit_about_requested(target_id: String)
signal spirit_focus_cleared
signal spirit_locate_requested
signal spirit_follow_changed(enabled: bool)
signal spirit_locate_target_requested(locate: Dictionary)
signal spirit_pane_visibility_changed(opened: bool)
signal spirit_counsel_dismissed(id: String)
signal audio_enabled_changed(enabled: bool)
signal audio_volume_changed(volume: float)

const Art = preload("res://valley_interface_style.gd")
const ValleyJournal = preload("res://valley_journal.gd")
const ValleyRelationships = preload("res://valley_relationships.gd")
const EnvironmentPreview = preload("res://environment_preview.gd")
const Snapshot = preload("res://snapshot.gd")

# Place-register category sketches, in the palette of the scene meshes.
class RoofSketch extends Control:
	var kind := ""

	func _draw() -> void:
		var at := Vector2((size.x - 64.0) * .5, (size.y - 50.0) * .5)
		# Resource sketches identify a category, never current stock or availability.
		if kind == "bush":
			_shape(at, [Vector2(7,40),Vector2(30,34),Vector2(58,40),Vector2(36,47)], Color(.26,.21,.13,.16))
			draw_line(at + Vector2(32,42), at + Vector2(30,24), Color("78634b"), 4, true)
			_shape(at, [Vector2(8,33),Vector2(5,24),Vector2(14,15),Vector2(24,16),Vector2(31,6),Vector2(42,12),Vector2(43,19),Vector2(54,19),Vector2(59,30),Vector2(48,40),Vector2(24,39)], Color("697953"))
			_shape(at, [Vector2(10,25),Vector2(17,17),Vector2(25,20),Vector2(33,10),Vector2(39,16),Vector2(33,26),Vector2(20,32)], Color("879066"))
			for berry in [Vector2(20,25), Vector2(36,29), Vector2(45,22)]:
				draw_circle(at + berry, 3.2, Color("935b53"), true, -1, true)
				draw_circle(at + berry + Vector2(-.7,-.8), .8, Color("c59a80"), true, -1, true)
			return
		if kind == "spring":
			_shape(at, [Vector2(4,31),Vector2(16,18),Vector2(40,15),Vector2(60,26),Vector2(57,38),Vector2(34,46),Vector2(11,41)], Color("88877a"))
			_shape(at, [Vector2(10,30),Vector2(22,23),Vector2(43,21),Vector2(53,28),Vector2(48,36),Vector2(30,40),Vector2(15,36)], Color("759994"))
			_shape(at, [Vector2(5,27),Vector2(11,16),Vector2(20,17),Vector2(24,25),Vector2(14,29)], Color("b0aa95"))
			_shape(at, [Vector2(41,18),Vector2(47,12),Vector2(56,17),Vector2(58,26),Vector2(48,25)], Color("a19e8b"))
			draw_line(at + Vector2(22,29), at + Vector2(40,27), Color("cad2bc"), 1.5, true)
			draw_line(at + Vector2(28,35), at + Vector2(43,32), Color("b3c6b6"), 1.5, true)
			return
		if kind == "garden":
			# A place-register sketch, not a claim about this plot's crop state.
			_shape(at, [Vector2(3,30),Vector2(33,13),Vector2(62,28),Vector2(32,47)], Color("947359"))
			_shape(at, [Vector2(3,30),Vector2(32,47),Vector2(62,28),Vector2(61,33),Vector2(32,51),Vector2(4,35)], Color("6f5744"))
			for offset in [Vector2(19,29), Vector2(32,22), Vector2(33,36), Vector2(47,28)]:
				draw_line(at + offset, at + offset + Vector2(0,-9), Color("5e7250"), 2, true)
				_shape(at + offset, [Vector2(0,-5),Vector2(-8,-11),Vector2(-6,-4),Vector2(0,-2)], Color("78855c"))
				_shape(at + offset, [Vector2(0,-5),Vector2(6,-13),Vector2(9,-9),Vector2(0,-2)], Color("596e50"))
			return
		if kind == "temple":
			_shape(at, [Vector2(5,43),Vector2(59,43),Vector2(56,47),Vector2(8,47)], Color("968d7a"))
			_shape(at, [Vector2(14,23),Vector2(50,23),Vector2(50,41),Vector2(14,41)], Color("c5a787"))
			for x in [16,25,39,48]:
				draw_line(at + Vector2(x,22), at + Vector2(x,41), Color("973e33"), 2.4, true)
			_shape(at, [Vector2(3,30),Vector2(17,21),Vector2(47,21),Vector2(61,30),Vector2(44,28),Vector2(20,28)], Color("526462"))
			_shape(at, [Vector2(10,22),Vector2(23,12),Vector2(41,12),Vector2(54,22),Vector2(41,20),Vector2(23,20)], Color("6c7770"))
			_shape(at, [Vector2(26,38),Vector2(38,38),Vector2(43,47),Vector2(21,47)], Color("b6ab95"))
			return
		if kind == "shrine":
			_shape(at, [Vector2(10,42),Vector2(32,37),Vector2(54,42),Vector2(33,48)], Color(.26,.21,.13,.16))
			_shape(at, [Vector2(18,38),Vector2(46,38),Vector2(49,43),Vector2(15,43)], Color("918d80"))
			_shape(at, [Vector2(22,22),Vector2(42,22),Vector2(42,38),Vector2(22,38)], Color("a9a495"))
			_shape(at, [Vector2(27,25),Vector2(37,25),Vector2(37,35),Vector2(27,35)], Color("4f544d"))
			draw_circle(at + Vector2(32, 31), 3.0, Color("e8c57f"), true, -1, true)
			_shape(at, [Vector2(14,22),Vector2(32,12),Vector2(50,22),Vector2(45,24),Vector2(19,24)], Color("6c6b60"))
			draw_circle(at + Vector2(18, 39), 3.0, Color("697953"), true, -1, true)
			draw_circle(at + Vector2(46, 39), 2.6, Color("78855c"), true, -1, true)
			return
		var tile := Color("6c6b60") if kind == "lodge" else Color("6c795e")
		if kind in ["store", "workshop", "barn"]: tile = Color("9b735d")
		_shape(at, [Vector2(4,41), Vector2(34,46), Vector2(62,33), Vector2(61,39), Vector2(33,50), Vector2(5,45)], Color(.26,.21,.13,.16))
		_shape(at, [Vector2(10,24),Vector2(36,21),Vector2(37,43),Vector2(10,37)], Color("d2bb96"))
		_shape(at, [Vector2(36,21),Vector2(56,15),Vector2(55,31),Vector2(37,43)], Color("a28d6e"))
		_shape(at, [Vector2(5,23),Vector2(24,10),Vector2(45,9),Vector2(40,29)], tile)
		_shape(at, [Vector2(24,10),Vector2(44,4),Vector2(62,17),Vector2(40,29)], tile.darkened(.18))
		draw_line(at + Vector2(5, 24), at + Vector2(40, 30), Color("79634b"), 2, true)
		draw_line(at + Vector2(24, 10), at + Vector2(44, 4), tile.lightened(.18), 2, true)
		draw_line(at + Vector2(25, 28), at + Vector2(25, 40), Color("685340"), 4 if kind == "lodge" else 3, true)
		draw_line(at + Vector2(36, 30), at + Vector2(37, 44), Color("725b43"), 2, true)

	func _shape(origin: Vector2, points: Array[Vector2], color: Color) -> void:
		var path := PackedVector2Array()
		for point in points: path.append(point + origin)
		draw_colored_polygon(path, color)

class SpiritEmblem extends Control:
	var state := "observing"

	func _draw() -> void:
		var c := size * 0.5
		var halo := Art.GOLD_WASH if state in ["blessing", "guarding"] else Art.JADE_WASH
		draw_circle(c, 16.5, Color(halo, .22), true, -1, true)
		draw_arc(c, 15.0, 0.0, TAU, 28, Color(Art.JADE, .42), 1.4, true)
		var cloak := PackedVector2Array([
			c + Vector2(0, -11), c + Vector2(8, -2), c + Vector2(10, 9),
			c + Vector2(0, 12), c + Vector2(-10, 9), c + Vector2(-8, -2)
		])
		draw_colored_polygon(cloak, Color("eef1e6"))
		draw_polyline(PackedVector2Array([c + Vector2(-8, -2), c + Vector2(0, -11), c + Vector2(8, -2)]), Art.JADE, 1.8, true)
		var core := Color("e8c57f") if state != "resting" else Color("d8b97c")
		draw_circle(c + Vector2(0, 1), 4.0, Color(core, .92), true, -1, true)
		draw_circle(c + Vector2(0, 1), 1.8, Color("fff7df"), true, -1, true)

const GUARDIAN_SCOPE_ORDER := ["health", "thirst", "hunger", "building", "ecology"]
const GUARDIAN_SCOPE_LABELS := {"health": "健康", "thirst": "口渴", "hunger": "饥饿", "building": "设施", "ecology": "生态"}

var root: Control
var environment_plate: PanelContainer
var environment_view: EnvironmentPreview
var brand: VBoxContainer
var clock_label: Label
var dock: HBoxContainer
var lens: HBoxContainer
var tools: HBoxContainer
var source_plate: PanelContainer
var source_label: Label
var settings_button: Button
var feedback: PanelContainer
var feedback_label: Label
var crumb: PanelContainer
var crumb_exit: Button
var crumb_title: Label
var crumb_caption: Label
var drawer: PanelContainer
var drawer_title: Label
var directory_back: Button
var scroll: ScrollContainer
var panes := {}
var dock_buttons := {}
var spirit_text: Label
var spirit_archive_button: Button
var spirit_almanac_button: Button
var spirit_almanac_text: Label
var spirit_archive_text: Label
var spirit_body_card: PanelContainer
var spirit_emblem: SpiritEmblem
var spirit_body_title: Label
var spirit_body_meta: Label
var spirit_last_miracle_row: HBoxContainer
var spirit_last_miracle_label: Label
var spirit_last_miracle_locate: Button
var spirit_last_miracle_payload: Dictionary = {}
var spirit_locate_button: Button
var spirit_follow_button: Button
var spirit_summon_button: Button
var spirit_return_button: Button
var spirit_roam_button: Button
var spirit_body_present := false
var spirit_temple_name := ""
var spirit_body_state := ""
var spirit_body_mode := "roam"
var spirit_following := false
var spirit_counsel_card: PanelContainer
var spirit_counsel_index_button: Button
var spirit_counsel_dismiss_button: Button
var spirit_counsel_title: Label
var spirit_counsel_body: Label
var spirit_counsel_accept_button: Button
var spirit_counsel_locate_button: Button
var spirit_counsel_items: Array[Dictionary] = []
var spirit_counsel_index := 0
var spirit_counsel_signature := ""
var spirit_sandbox_button: Button
var spirit_sandbox_panel: PanelContainer
var spirit_sandbox_flow: HFlowContainer
var spirit_sandbox_buttons: Array[Button] = []
var spirit_sandbox_signature := ""
var spirit_dialogue_box: VBoxContainer
var spirit_dialogue_intro: Label
var spirit_focus_bar: PanelContainer
var spirit_focus_label: Label
var spirit_focus_clear: Button
var spirit_focus_id := ""
var spirit_focus_kind := ""
var spirit_focus_name := ""
var spirit_dialogue_history: RichTextLabel
var spirit_suggestion_bar: PanelContainer
var spirit_suggestion_label: Label
var spirit_suggestion_confirm: Button
var spirit_suggestion_dismiss: Button
var spirit_suggested_command := ""
var spirit_locate_bar: PanelContainer
var spirit_locate_label: Label
var spirit_locate_action: Button
var spirit_latest_locate: Dictionary = {}
var spirit_chips_flow: HFlowContainer
var spirit_chip_buttons: Array[Button] = []
var spirit_chips_signature := ""
var spirit_dialogue_message: LineEdit
var spirit_dialogue_token: LineEdit
var spirit_dialogue_send: Button
var spirit_dialogue_abandon: Button
var spirit_dialogue_status: Label
var spirit_guard_panel: PanelContainer
var spirit_guard_box: VBoxContainer
var spirit_guard_status: Label
var spirit_guard_latest: Label
var spirit_guard_toggle: Button
var spirit_guard_scope_flow: HFlowContainer
var spirit_guard_scope_buttons := {}
var spirit_guard_apply_scope: Button
var spirit_guard_history_list: VBoxContainer
var spirit_guard_enabled := false
var spirit_guard_committed_scope := {"health": true, "thirst": true, "hunger": true, "building": true, "ecology": true}
var spirit_guard_draft_scope := {"health": true, "thirst": true, "hunger": true, "building": true, "ecology": true}
var spirit_guard_history_signature := ""
var spirit_notes: VBoxContainer
var spirit_notes_button: Button
var spirit_names := PackedStringArray()
var spirit_example_at := Vector2i(20, 10)
var spirit_supported_effects: Variant = null
var spirit_dialogue_available := false
var spirit_dialogue_busy := false
var spirit_dialogue_token_required := false
var spirit_dialogue_token_allowed := false
var spirit_dialogue_interventions := false
var spirit_dialogue_pending := ""
var spirit_dialogue_request_id := ""
var spirit_dialogue_retry := false
var spirit_dialogue_pending_hash := ""
var spirit_dialogue_entries: Array[Dictionary] = []
var spirit_pane_open := false
var people_list: VBoxContainer
var places_list: VBoxContainer
var journal: ValleyJournal
var relationships: ValleyRelationships
var town_archive := preload("res://town_archive.gd").new()
var route_book := preload("res://town_routes.gd").new()
var route_button: Button
var archive_general: Button
var archive_person: Button
var town_book: ValleyTownAffairs
var relation_entry: Button
var residence_entry: Button
var relation_opener: Button
var relation_original_opener: Control
var run_label: Label
var summary_label: Label
var endpoint: LineEdit
var audio_toggle: Button
var audio_slider: HSlider
var audio_volume_label: Label
var syncing_audio := false
var resident_portrait: Dictionary
var resident_title: Label
var resident_location: Label
var resident_action: Label
var resident_body: Label
var resident_detail: Label
var detail_body: VBoxContainer
var detail_button: Button
var locate_button: Button
var follow_button: Button
var resident_ask_spirit_button: Button
var place_card: PanelContainer
var place_name: Label
var place_note: Label
var entry_button: Button
var place_ask_spirit_button: Button
var connector: Line2D
var door_marker: Polygon2D
var hover_card: PanelContainer
var hover_label: Label
var event_strip: PanelContainer
var recent_label: Label
var fade: ColorRect
var fade_tween: Tween

var active_pane := ""
var resident_id := ""
var room_open := false
var place_id := ""
var place_anchor := Vector2.ZERO
var place_anchor_visible := false
var place_side := 0
var people_rows := {}
var places_rows := {}
var layout_queued := false

func _ready() -> void:
	layer = 2
	root = Control.new()
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	root.theme = Art.theme()
	add_child(root)
	fade = ColorRect.new()
	fade.color = Color(Art.CREAM, 0)
	fade.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(fade)
	fade.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_build_navigation()
	_build_drawer()
	_build_scene_cards()
	town_book = preload("res://town_affairs.gd").new()
	root.add_child(town_book)
	town_book.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	town_book.offset_left = 30
	town_book.offset_top = 45
	town_book.offset_right = -30
	town_book.offset_bottom = -60
	town_book.hide()
	town_book.dismissed.connect(_close_town)
	town_book.occasion_selected.connect(func(id: String):
		_close_town()
		town_archive.open("", id)
	)
	town_book.disaster_selected.connect(func(id: String):
		_close_town()
		town_archive.open("", "", "", id)
	)
	town_book.site_selected.connect(func(at: Dictionary):
		_close_town()
		spirit_locate_target_requested.emit({"at": at})
	)
	town_book.facility_selected.connect(func(id: String):
		_close_town()
		building_requested.emit(id)
	)
	root.add_child(route_book)
	route_book.site_selected.connect(func(at: Dictionary): spirit_locate_target_requested.emit({"at": at}))
	root.add_child(town_archive)
	town_archive.site_selected.connect(func(at: Dictionary): spirit_locate_target_requested.emit({"at": at}))
	town_book.event_selected.connect(town_archive.open_original)
	town_archive.original_dismissed.connect(func():
		if relationships.visible:
			if is_instance_valid(relation_original_opener) and relation_original_opener.is_visible_in_tree():
				relation_original_opener.grab_focus()
			else:
				relationships.close_button.grab_focus()
		elif town_book.original_button.is_visible_in_tree():
			town_book.original_button.grab_focus()
		relation_original_opener = null
	)
	town_archive.original_site_selected.connect(func(at: Dictionary):
		if relationships.visible:
			relationships.dismiss()
		else:
			_close_town()
		spirit_locate_target_requested.emit({"at": at})
	)
	journal = ValleyJournal.new()
	journal.lettering = Art.prose()
	root.add_child(journal)
	journal.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	journal.page_requested.connect(func(day: int, person: String, category: String, cursor: String):
		journal_page_requested.emit(day, person, category, cursor)
	)
	journal.archive_requested.connect(func(person: String):
		journal.dismiss()
		town_archive.open(person)
	)
	journal.field_site_requested.connect(_open_linked_field_site)
	journal.dismissed.connect(func():
		dock_buttons.events.set_pressed_no_signal(false)
		dock_buttons.events.grab_focus()
		journal_dismissed.emit()
	)
	relationships = ValleyRelationships.new()
	root.add_child(relationships)
	relationships.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	relationships.original_requested.connect(_open_relationship_original)
	relationships.dismissed.connect(func():
		town_archive.close_original()
		dock_buttons.relations.set_pressed_no_signal(false)
		if is_instance_valid(relation_opener) and relation_opener.is_visible_in_tree():
			relation_opener.grab_focus()
	)
	root.resized.connect(_queue_layout)
	_queue_layout()

func _panel(style: StyleBox) -> PanelContainer:
	var panel := PanelContainer.new()
	panel.mouse_force_pass_scroll_events = false
	panel.add_theme_stylebox_override("panel", style)
	root.add_child(panel)
	return panel

func _label(parent: Control, value: String, font_size := 15, color := Art.INK, wrap := false) -> Label:
	var label := Label.new()
	label.text = value
	label.add_theme_font_size_override("font_size", font_size)
	label.add_theme_color_override("font_color", color)
	label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	if wrap: label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	parent.add_child(label)
	return label

func _heading(parent: Control, value: String, font_size: int, color := Art.INK) -> Label:
	var title := _label(parent, value, font_size, color)
	title.add_theme_font_override("font", Art.hand())
	return title

func _button(parent: Control, value: String, callback: Callable, kind := "QuietButton", font_size := 17) -> Button:
	var button := Button.new()
	button.text = value
	button.theme_type_variation = kind
	button.add_theme_font_size_override("font_size", font_size)
	button.custom_minimum_size.y = 40
	button.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	button.pressed.connect(callback)
	parent.add_child(button)
	return button

func _brush_rule(parent: Control, color := Art.CLAY, width := 65.0) -> void:
	var rule := Panel.new()
	rule.add_theme_stylebox_override("panel", Art.brush(Color(color, .60)))
	rule.custom_minimum_size = Vector2(width, 3)
	rule.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
	rule.mouse_filter = Control.MOUSE_FILTER_IGNORE
	parent.add_child(rule)

func _build_navigation() -> void:
	brand = VBoxContainer.new()
	brand.add_theme_constant_override("separation", 2)
	brand.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(brand)
	var wordmark := _heading(brand, "栖谷", 43)
	_brush_rule(brand, Art.CLAY, 29)
	clock_label = _label(brand, "等待世界时间", 16, Art.INK)
	for ink in [wordmark, clock_label]:
		ink.add_theme_color_override("font_outline_color", Color(Art.CREAM, .82))
		ink.add_theme_constant_override("outline_size", 2)

	environment_plate = _panel(Art.leaf(Vector4(10, 8, 12, 8)))
	environment_plate.mouse_filter = Control.MOUSE_FILTER_IGNORE
	environment_view = EnvironmentPreview.new()
	environment_plate.add_child(environment_view)
	environment_plate.visible = false

	dock = HBoxContainer.new()
	dock.add_theme_constant_override("separation", 5)
	root.add_child(dock)
	var overview := _button(dock, "全景", func(): overview_requested.emit(), "WoodButton", 20)
	overview.custom_minimum_size = Vector2(81, 44)
	overview.tooltip_text = "回到山谷全景（R）"
	for item in [["people", "居民"], ["relations", "往来"], ["places", "场所"], ["events", "手记"], ["town", "镇务"], ["spirit", "谷灵"]]:
		var key: String = item[0]
		var button := _button(dock, item[1], _toggle_pane.bind(key), "WoodButton", 20)
		button.custom_minimum_size = overview.custom_minimum_size
		button.toggle_mode = true
		dock_buttons[key] = button
	dock_buttons.people.tooltip_text = "查看居民名录与位置"
	dock_buttons.relations.tooltip_text = "查看人物关系"
	dock_buttons.relations.accessibility_name = "人物往来"
	dock_buttons.places.tooltip_text = "查看建筑、菜园、资源与谷灵居所"
	dock_buttons.events.tooltip_text = "翻阅山居手记编年"
	dock_buttons.town.tooltip_text = "查阅溪岚谷的议事、工程、家户与生态"
	dock_buttons.town.hide()
	dock_buttons.spirit.tooltip_text = "向谷灵问山、查看化身与守护（G 定位谷灵）"

	lens = HBoxContainer.new()
	lens.add_theme_constant_override("separation", 3)
	root.add_child(lens)
	for spec in [["−", "缩小（Q / -）", 1.18], ["＋", "放大（E / +）", .85]]:
		var control := _button(lens, spec[0], func(): zoom_requested.emit(spec[2]), "WoodButton", 15)
		control.custom_minimum_size = Vector2(34, 35)
		control.tooltip_text = spec[1]
		control.accessibility_name = spec[1]

	tools = HBoxContainer.new()
	tools.add_theme_constant_override("separation", 13)
	root.add_child(tools)
	source_plate = PanelContainer.new()
	source_plate.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	source_plate.add_theme_stylebox_override("panel", Art.brush(Color("e7d6b3"), Vector2(9, 3)))
	tools.add_child(source_plate)
	source_label = _heading(source_plate, "", 15, Art.CLAY)
	source_plate.hide()
	settings_button = _button(tools, "设置", _toggle_pane.bind("settings"), "WoodButton", 18)
	settings_button.custom_minimum_size = Vector2(77, 38)
	settings_button.toggle_mode = true

	feedback = _panel(Art.leaf(Vector4(15, 7, 16, 8)))
	feedback_label = _heading(feedback, "", 16, Art.CLAY)
	feedback.hide()

	crumb = _panel(Art.cedar(Vector4(9, 3, 17, 4)))
	var crumb_row := HBoxContainer.new()
	crumb.add_child(crumb_row)
	crumb_exit = _button(crumb_row, "出屋", func(): outside_requested.emit(), "LightButton", 16)
	crumb_exit.tooltip_text = "返回山谷（Esc）"
	crumb_title = _heading(crumb_row, "", 21, Art.CREAM)
	crumb_caption = _label(crumb_row, "", 14, Art.CREAM)
	crumb.hide()

	event_strip = _panel(Art.leaf(Vector4(7, 4, 12, 6)))
	var story := _button(event_strip, "", _toggle_pane.bind("events"), "QuietButton")
	story.tooltip_text = "翻阅山居手记"
	var annotation := HBoxContainer.new()
	annotation.mouse_filter = Control.MOUSE_FILTER_IGNORE
	story.add_child(annotation)
	annotation.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	annotation.offset_left = 7
	annotation.offset_right = -6
	_heading(annotation, "记", 18, Art.CLAY)
	recent_label = _label(annotation, "", 14, Art.INK)
	recent_label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	recent_label.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	event_strip.hide()

func _build_drawer() -> void:
	drawer = _panel(Art.folio())
	drawer.custom_minimum_size.x = 368
	var stack := VBoxContainer.new()
	stack.add_theme_constant_override("separation", 8)
	drawer.add_child(stack)
	var header := HBoxContainer.new()
	stack.add_child(header)
	drawer_title = _heading(header, "", 28)
	drawer_title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	drawer_title.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	directory_back = _button(header, "‹ 名录", _toggle_pane.bind("people"), "QuietButton", 16)
	header.move_child(directory_back, 0)
	_button(header, "合上", close_drawer, "QuietButton", 16).tooltip_text = "合上册页"
	_brush_rule(stack)
	scroll = ScrollContainer.new()
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	scroll.mouse_force_pass_scroll_events = false
	stack.add_child(scroll)
	var gutter := MarginContainer.new()
	gutter.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	gutter.add_theme_constant_override("margin_right", 10)
	scroll.add_child(gutter)
	var contents := VBoxContainer.new()
	contents.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	gutter.add_child(contents)
	for pane in ["resident", "people", "places", "settings", "guide", "spirit"]:
		var content := VBoxContainer.new()
		contents.add_child(content)
		content.hide()
		content.minimum_size_changed.connect(_queue_layout)
		panes[pane] = content
	_build_resident_pane(panes.resident)
	people_list = panes.people
	places_list = panes.places
	_label(people_list, "暂无居民记录", 15, Art.FADED)
	_label(places_list, "暂无场所记录", 15, Art.FADED)
	_build_settings(panes.settings)
	_build_valley_guide(panes.guide)
	_build_spirit_dialogue(panes.spirit)
	spirit_notes_button = _button(panes.spirit, "天气手记  ＋", _toggle_spirit_notes, "QuietButton", 14)
	spirit_notes_button.custom_minimum_size.y = 30
	spirit_notes_button.alignment = HORIZONTAL_ALIGNMENT_LEFT
	spirit_notes = VBoxContainer.new()
	panes.spirit.add_child(spirit_notes)
	spirit_archive_button = _button(spirit_notes, "天气档案", func(): spirit_archive_requested.emit(), "QuietButton", 16)
	spirit_archive_button.tooltip_text = "读取最近 24 个已结束的游戏小时"
	spirit_archive_button.hide()
	spirit_archive_text = _label(spirit_notes, "", 15, Art.INK)
	spirit_archive_text.autowrap_mode = TextServer.AUTOWRAP_ARBITRARY
	spirit_archive_text.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	spirit_archive_text.hide()
	spirit_text = _label(spirit_notes, "谷灵记录尚未连接", 15, Art.INK)
	spirit_text.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	spirit_text.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	spirit_almanac_button = _button(spirit_notes, "查看年鉴", func(): spirit_almanac_requested.emit(), "PaperButton", 16)
	spirit_almanac_button.hide()
	spirit_almanac_text = _label(spirit_notes, "", 15, Art.INK, true)
	spirit_almanac_text.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	spirit_almanac_text.hide()
	set_spirit_dialogue_context(false, false, false, false, false)
	drawer.hide()

func _build_spirit_dialogue(pane: VBoxContainer) -> void:
	pane.add_theme_constant_override("separation", 6)
	spirit_body_card = PanelContainer.new()
	spirit_body_card.add_theme_stylebox_override("panel", Art.leaf(Vector4(9, 6, 9, 6), Color("eff4eb")))
	pane.add_child(spirit_body_card)
	var body_stack := VBoxContainer.new()
	body_stack.add_theme_constant_override("separation", 5)
	spirit_body_card.add_child(body_stack)
	var body_top := HBoxContainer.new()
	body_top.add_theme_constant_override("separation", 8)
	body_stack.add_child(body_top)
	spirit_emblem = SpiritEmblem.new()
	spirit_emblem.custom_minimum_size = Vector2(32, 32)
	spirit_emblem.mouse_filter = Control.MOUSE_FILTER_IGNORE
	body_top.add_child(spirit_emblem)
	var body_info := VBoxContainer.new()
	body_info.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	body_info.add_theme_constant_override("separation", 1)
	body_top.add_child(body_info)
	spirit_body_title = _heading(body_info, "谷灵 · 静候山中", 19, Art.JADE)
	spirit_body_meta = _label(body_info, "", 12, Art.FADED, true)
	spirit_last_miracle_row = HBoxContainer.new()
	spirit_last_miracle_row.add_theme_constant_override("separation", 5)
	body_stack.add_child(spirit_last_miracle_row)
	spirit_last_miracle_label = _label(spirit_last_miracle_row, "", 12, Art.GOLD_INK, true)
	spirit_last_miracle_label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	spirit_last_miracle_locate = _button(spirit_last_miracle_row, "定位", func():
		if not spirit_last_miracle_payload.is_empty():
			spirit_locate_target_requested.emit(spirit_last_miracle_payload)
	, "ChipButton", 12)
	spirit_last_miracle_locate.custom_minimum_size = Vector2(44, 24)
	spirit_last_miracle_locate.tooltip_text = "将镜头移至最近神迹发生处"
	spirit_last_miracle_row.hide()
	var body_actions := HFlowContainer.new()
	body_actions.add_theme_constant_override("h_separation", 4)
	body_actions.add_theme_constant_override("v_separation", 4)
	body_stack.add_child(body_actions)
	spirit_locate_button = _button(body_actions, "定位", func(): spirit_locate_requested.emit(), "PaperButton", 13)
	spirit_locate_button.custom_minimum_size = Vector2(52, 28)
	spirit_locate_button.tooltip_text = "在山谷中定位谷灵（G）"
	spirit_follow_button = _button(body_actions, "跟随", func(): spirit_follow_changed.emit(spirit_follow_button.button_pressed), "PaperButton", 13)
	spirit_follow_button.toggle_mode = true
	spirit_follow_button.custom_minimum_size = Vector2(56, 28)
	spirit_follow_button.tooltip_text = "镜头随谷灵在山谷间巡游"
	spirit_summon_button = _button(body_actions, "唤来此处", func(): _send_quick_command("来这里"), "ChipButton", 12)
	spirit_summon_button.custom_minimum_size = Vector2(64, 28)
	spirit_summon_button.tooltip_text = "请谷灵飞至当前关注对象附近"
	spirit_summon_button.hide()
	spirit_roam_button = _button(body_actions, "巡游", func(): _send_quick_command("自由巡游"), "ChipButton", 12)
	spirit_roam_button.custom_minimum_size = Vector2(48, 28)
	spirit_roam_button.tooltip_text = "让谷灵恢复自由巡游"
	spirit_roam_button.hide()
	spirit_return_button = _button(body_actions, "回石龛", func(): _send_quick_command(_spirit_home_command()), "ChipButton", 12)
	spirit_return_button.custom_minimum_size = Vector2(56, 28)
	spirit_return_button.tooltip_text = "请谷灵返回山灵石龛栖息"
	spirit_return_button.hide()
	spirit_body_card.hide()

	spirit_counsel_card = PanelContainer.new()
	spirit_counsel_card.add_theme_stylebox_override("panel", Art.leaf(Vector4(9, 5, 9, 5), Color("f7efdc")))
	pane.add_child(spirit_counsel_card)
	var counsel_stack := VBoxContainer.new()
	counsel_stack.add_theme_constant_override("separation", 3)
	spirit_counsel_card.add_child(counsel_stack)
	var counsel_head := HBoxContainer.new()
	counsel_head.add_theme_constant_override("separation", 4)
	counsel_stack.add_child(counsel_head)
	var counsel_heading := _heading(counsel_head, "山灵巡山建言", 15, Art.GOLD_INK)
	counsel_heading.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	spirit_counsel_index_button = _button(counsel_head, "1/2 ›", _cycle_spirit_counsel, "QuietButton", 12)
	spirit_counsel_index_button.custom_minimum_size = Vector2(42, 24)
	spirit_counsel_index_button.tooltip_text = "切换下一条巡山建言"
	spirit_counsel_index_button.hide()
	spirit_counsel_dismiss_button = _button(counsel_head, "已知晓", _dismiss_current_counsel, "QuietButton", 12)
	spirit_counsel_dismiss_button.custom_minimum_size = Vector2(48, 24)
	spirit_counsel_dismiss_button.tooltip_text = "收起此条巡山建言"
	spirit_counsel_title = _label(counsel_stack, "", 13, Art.INK, true)
	spirit_counsel_body = _label(counsel_stack, "", 12, Art.FADED, true)
	var counsel_actions := HFlowContainer.new()
	counsel_actions.add_theme_constant_override("h_separation", 5)
	counsel_actions.add_theme_constant_override("v_separation", 4)
	counsel_stack.add_child(counsel_actions)
	spirit_counsel_accept_button = _button(counsel_actions, "应允施法", _accept_current_counsel, "JadeButton", 13)
	spirit_counsel_accept_button.custom_minimum_size = Vector2(76, 26)
	spirit_counsel_accept_button.tooltip_text = "确认并由你正式发出此条神谕"
	spirit_counsel_locate_button = _button(counsel_actions, "定位", _locate_current_counsel, "PaperButton", 12)
	spirit_counsel_locate_button.custom_minimum_size = Vector2(52, 26)
	spirit_counsel_locate_button.tooltip_text = "将镜头移至建言对应的山谷位置"
	spirit_counsel_card.hide()

	spirit_dialogue_intro = _label(pane, "", 12, Art.MOSS, true)

	spirit_dialogue_box = VBoxContainer.new()
	spirit_dialogue_box.add_theme_constant_override("separation", 5)
	pane.add_child(spirit_dialogue_box)

	spirit_focus_bar = PanelContainer.new()
	spirit_focus_bar.add_theme_stylebox_override("panel", Art.brush(Color(Art.JADE_WASH, .20), Vector2(9, 4)))
	spirit_dialogue_box.add_child(spirit_focus_bar)
	var focus_row := HBoxContainer.new()
	focus_row.add_theme_constant_override("separation", 6)
	spirit_focus_bar.add_child(focus_row)
	spirit_focus_label = _label(focus_row, "", 13, Art.JADE)
	spirit_focus_label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	spirit_focus_label.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	spirit_focus_clear = _button(focus_row, "×", func(): spirit_focus_cleared.emit(), "QuietButton", 14)
	spirit_focus_clear.custom_minimum_size = Vector2(26, 26)
	spirit_focus_clear.tooltip_text = "取消当前关注对象"
	spirit_focus_clear.accessibility_name = "取消当前关注对象"
	spirit_focus_bar.hide()

	spirit_dialogue_history = RichTextLabel.new()
	spirit_dialogue_history.custom_minimum_size = Vector2(0, 150)
	spirit_dialogue_history.add_theme_font_override("normal_font", Art.prose())
	spirit_dialogue_history.add_theme_font_size_override("normal_font_size", 14)
	spirit_dialogue_history.add_theme_color_override("default_color", Art.INK)
	spirit_dialogue_history.add_theme_constant_override("line_separation", 3)
	spirit_dialogue_history.add_theme_stylebox_override("normal", Art.leaf(Vector4(9, 8, 10, 8), Color(1.08, 1.06, 1.03)))
	spirit_dialogue_history.bbcode_enabled = false
	spirit_dialogue_history.scroll_following = true
	spirit_dialogue_history.selection_enabled = true
	spirit_dialogue_history.mouse_force_pass_scroll_events = true
	spirit_dialogue_history.accessibility_name = "谷灵对话与事实来源"
	spirit_dialogue_box.add_child(spirit_dialogue_history)

	spirit_suggestion_bar = PanelContainer.new()
	spirit_suggestion_bar.add_theme_stylebox_override("panel", Art.leaf(Vector4(9, 7, 9, 7), Color("f7ecd4")))
	spirit_dialogue_box.add_child(spirit_suggestion_bar)
	var suggestion_stack := VBoxContainer.new()
	suggestion_stack.add_theme_constant_override("separation", 5)
	spirit_suggestion_bar.add_child(suggestion_stack)
	spirit_suggestion_label = _label(suggestion_stack, "", 13, Art.GOLD_INK, true)
	var suggestion_actions := HBoxContainer.new()
	suggestion_actions.add_theme_constant_override("separation", 6)
	suggestion_stack.add_child(suggestion_actions)
	spirit_suggestion_confirm = _button(suggestion_actions, "确认执行建议", _confirm_spirit_suggestion, "JadeButton", 14)
	spirit_suggestion_confirm.custom_minimum_size.y = 32
	spirit_suggestion_confirm.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	spirit_suggestion_dismiss = _button(suggestion_actions, "忽略", _clear_spirit_suggestion, "QuietButton", 13)
	spirit_suggestion_dismiss.custom_minimum_size = Vector2(54, 32)
	spirit_suggestion_bar.hide()

	spirit_locate_bar = PanelContainer.new()
	spirit_locate_bar.add_theme_stylebox_override("panel", Art.brush(Color(Art.JADE_WASH, .18), Vector2(9, 4)))
	spirit_dialogue_box.add_child(spirit_locate_bar)
	var locate_row := HBoxContainer.new()
	locate_row.add_theme_constant_override("separation", 6)
	spirit_locate_bar.add_child(locate_row)
	spirit_locate_label = _label(locate_row, "", 13, Art.JADE)
	spirit_locate_label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	spirit_locate_label.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	spirit_locate_action = _button(locate_row, "定位", func():
		if not spirit_latest_locate.is_empty():
			spirit_locate_target_requested.emit(spirit_latest_locate)
	, "PaperButton", 13)
	spirit_locate_action.custom_minimum_size = Vector2(56, 28)
	spirit_locate_action.tooltip_text = "将镜头移至此次回应对应的山谷位置"
	spirit_locate_bar.hide()

	spirit_chips_flow = HFlowContainer.new()
	spirit_chips_flow.add_theme_constant_override("h_separation", 5)
	spirit_chips_flow.add_theme_constant_override("v_separation", 5)
	spirit_dialogue_box.add_child(spirit_chips_flow)

	spirit_dialogue_token = LineEdit.new()
	spirit_dialogue_token.secret = true
	spirit_dialogue_token.max_length = 256
	spirit_dialogue_token.placeholder_text = "访问权限码（仅本次连接）"
	spirit_dialogue_token.accessibility_name = "谷灵访问权限码"
	spirit_dialogue_box.add_child(spirit_dialogue_token)
	spirit_dialogue_message = LineEdit.new()
	spirit_dialogue_message.max_length = 500
	spirit_dialogue_message.placeholder_text = "问山谷里发生的事…"
	spirit_dialogue_message.custom_minimum_size.y = 34
	spirit_dialogue_message.accessibility_name = "向谷灵提问"
	spirit_dialogue_box.add_child(spirit_dialogue_message)
	spirit_dialogue_message.text_submitted.connect(func(_text: String): _submit_spirit_dialogue())
	spirit_dialogue_message.text_changed.connect(func(_text: String): _refresh_spirit_dialogue_input())
	spirit_dialogue_token.text_changed.connect(func(_text: String): _refresh_spirit_dialogue_input())
	var actions := HBoxContainer.new()
	spirit_dialogue_box.add_child(actions)
	spirit_dialogue_status = _label(actions, "", 12, Art.FADED, true)
	spirit_dialogue_status.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	spirit_dialogue_send = _button(actions, "问一问", _submit_spirit_dialogue, "WoodButton", 15)
	spirit_dialogue_send.custom_minimum_size.y = 34
	spirit_dialogue_abandon = _button(spirit_dialogue_box, "不再核对上一请求（可能已生效）", _abandon_spirit_dialogue, "QuietButton", 13)
	spirit_dialogue_abandon.hide()

	spirit_guard_panel = PanelContainer.new()
	spirit_guard_panel.add_theme_stylebox_override("panel", Art.leaf(Vector4(9, 6, 9, 6), Color("f5efe2")))
	pane.add_child(spirit_guard_panel)
	spirit_guard_box = VBoxContainer.new()
	spirit_guard_box.add_theme_constant_override("separation", 4)
	spirit_guard_panel.add_child(spirit_guard_box)
	var guard_row := HBoxContainer.new()
	spirit_guard_box.add_child(guard_row)
	spirit_guard_status = _label(guard_row, "自主守护 · 未开启", 14, Art.MOSS)
	spirit_guard_status.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	spirit_guard_toggle = _button(guard_row, "开启守护", _toggle_spirit_guard, "PaperButton", 13)
	spirit_guard_toggle.custom_minimum_size = Vector2(74, 28)
	_label(spirit_guard_box, "授权后谷灵在危急时按勾选项主动救济；居民仍自主决定。", 12, Art.FADED, true)
	spirit_guard_scope_flow = HFlowContainer.new()
	spirit_guard_scope_flow.add_theme_constant_override("h_separation", 4)
	spirit_guard_scope_flow.add_theme_constant_override("v_separation", 4)
	spirit_guard_box.add_child(spirit_guard_scope_flow)
	for key in GUARDIAN_SCOPE_ORDER:
		var scope_btn := _button(spirit_guard_scope_flow, GUARDIAN_SCOPE_LABELS[key], _on_guard_scope_toggled.bind(key), "ChipButton", 12)
		scope_btn.toggle_mode = true
		scope_btn.button_pressed = true
		scope_btn.custom_minimum_size = Vector2(44, 25)
		scope_btn.tooltip_text = "切换「%s」自主守护范围" % GUARDIAN_SCOPE_LABELS[key]
		spirit_guard_scope_buttons[key] = scope_btn
	spirit_guard_apply_scope = _button(spirit_guard_box, "应用守护范围", _apply_spirit_guard_scope, "JadeButton", 13)
	spirit_guard_apply_scope.custom_minimum_size.y = 30
	spirit_guard_apply_scope.hide()
	spirit_guard_history_list = VBoxContainer.new()
	spirit_guard_history_list.add_theme_constant_override("separation", 3)
	spirit_guard_box.add_child(spirit_guard_history_list)
	spirit_guard_history_list.hide()
	spirit_guard_latest = _label(spirit_guard_box, "", 12, Art.FADED, true)
	spirit_guard_latest.hide()
	spirit_guard_panel.hide()

	spirit_sandbox_button = _button(pane, "造物调参  ＋", _toggle_spirit_sandbox, "QuietButton", 14)
	spirit_sandbox_button.custom_minimum_size.y = 30
	spirit_sandbox_button.alignment = HORIZONTAL_ALIGNMENT_LEFT
	spirit_sandbox_button.tooltip_text = "展开或收起造物沙盒数值、地形与时钟调参模板"
	spirit_sandbox_button.hide()
	spirit_sandbox_panel = PanelContainer.new()
	spirit_sandbox_panel.add_theme_stylebox_override("panel", Art.leaf(Vector4(9, 6, 9, 6), Color("f2eadb")))
	pane.add_child(spirit_sandbox_panel)
	var sandbox_stack := VBoxContainer.new()
	sandbox_stack.add_theme_constant_override("separation", 5)
	spirit_sandbox_panel.add_child(sandbox_stack)
	_label(sandbox_stack, "沙盒调参模板：点选后填入输入框，可修改数值或坐标再发送；不干预居民自主决定。", 12, Art.FADED, true)
	spirit_sandbox_flow = HFlowContainer.new()
	spirit_sandbox_flow.add_theme_constant_override("h_separation", 4)
	spirit_sandbox_flow.add_theme_constant_override("v_separation", 4)
	sandbox_stack.add_child(spirit_sandbox_flow)
	spirit_sandbox_panel.hide()

	_brush_rule(pane, Art.MOSS, 47)

func _toggle_spirit_sandbox() -> void:
	spirit_sandbox_panel.visible = not spirit_sandbox_panel.visible
	spirit_sandbox_button.text = "造物调参  " + ("−" if spirit_sandbox_panel.visible else "＋")
	_queue_layout()

func _toggle_spirit_notes() -> void:
	spirit_notes.visible = not spirit_notes.visible
	spirit_notes_button.text = "天气手记  " + ("−" if spirit_notes.visible else "＋")
	_queue_layout()

func set_spirit_dialogue_context(available: bool, token_required: bool, token_allowed: bool, model_enabled: bool, interventions: bool, effects: Variant = null) -> void:
	spirit_supported_effects = effects
	spirit_dialogue_available = available
	spirit_dialogue_token_required = token_required
	spirit_dialogue_token_allowed = token_allowed
	spirit_dialogue_interventions = interventions
	spirit_guard_enabled = false
	spirit_guard_committed_scope = {"health": true, "thirst": true, "hunger": true, "building": true, "ecology": true}
	spirit_guard_draft_scope = spirit_guard_committed_scope.duplicate()
	spirit_guard_history_signature = ""
	spirit_guard_panel.hide()
	spirit_guard_latest.hide()
	spirit_guard_history_list.hide()
	spirit_guard_apply_scope.hide()
	spirit_dialogue_busy = false
	spirit_dialogue_pending = ""
	spirit_dialogue_pending_hash = ""
	spirit_dialogue_request_id = ""
	spirit_dialogue_retry = false
	spirit_dialogue_entries.clear()
	spirit_suggested_command = ""
	spirit_suggestion_bar.hide()
	spirit_latest_locate = {}
	spirit_locate_bar.hide()
	spirit_dialogue_message.clear()
	spirit_dialogue_token.clear()
	spirit_dialogue_box.visible = available
	spirit_dialogue_token.visible = available and token_required and token_allowed
	spirit_notes.visible = not available
	spirit_notes_button.text = "天气手记  " + ("−" if spirit_notes.visible else "＋")
	spirit_sandbox_button.visible = available and interventions
	spirit_sandbox_panel.hide()
	spirit_sandbox_button.text = "造物调参  ＋"
	if resident_ask_spirit_button != null: resident_ask_spirit_button.visible = available
	if place_ask_spirit_button != null:
		place_ask_spirit_button.visible = available
		var place_actions := place_ask_spirit_button.get_parent() as Control
		if place_actions != null: place_actions.visible = entry_button.visible or place_ask_spirit_button.visible
	spirit_dialogue_intro.text = "当前连接尚未开放谷灵问答，可翻阅已有客观手记。"
	if available:
		var mode := "模型理解 · 忙碌时使用客观事实" if model_enabled else "本地事实问答"
		spirit_dialogue_intro.text = mode + (" · 可施展神力，居民仍自主决定。" if interventions else " · 仅查询，不会改变世界。")
	spirit_dialogue_status.text = "需通过 HTTPS 访问后才能输入权限码。" if available and token_required and not token_allowed else ("输入访问权限码后提问" if available and token_required else "听听山谷的近况")
	_refresh_spirit_placeholder()
	_sync_guard_scope_buttons()
	_rebuild_spirit_chips()
	_rebuild_spirit_sandbox()
	_render_spirit_counsel()
	_render_spirit_dialogue()
	_refresh_spirit_dialogue_input()
	_queue_layout()

func show_spirit_counsel(items: Array) -> void:
	var sig_parts := PackedStringArray()
	var cleaned: Array[Dictionary] = []
	for item in items:
		if not item is Dictionary: continue
		var entry: Dictionary = item
		cleaned.append(entry)
		sig_parts.append(JSON.stringify([entry.get("id"), entry.get("title"), entry.get("body"), entry.get("suggestedCommand"), entry.get("locate")]))
	var sig := ";".join(sig_parts)
	if sig == spirit_counsel_signature: return
	spirit_counsel_signature = sig
	spirit_counsel_items = cleaned
	if spirit_counsel_index >= spirit_counsel_items.size():
		spirit_counsel_index = 0
	_render_spirit_counsel()
	_refresh_spirit_dialogue_input()
	_queue_layout()

func _render_spirit_counsel() -> void:
	var has_items := not spirit_counsel_items.is_empty()
	spirit_counsel_card.visible = has_items
	if dock_buttons.has("spirit"):
		var btn: Button = dock_buttons.spirit
		btn.text = "谷灵·" if has_items else "谷灵"
		btn.tooltip_text = "向谷灵问山（有新的巡山建言 · G 定位谷灵）" if has_items else "向谷灵问山、查看化身与守护（G 定位谷灵）"
	if not has_items: return
	spirit_counsel_index = clampi(spirit_counsel_index, 0, spirit_counsel_items.size() - 1)
	var item: Dictionary = spirit_counsel_items[spirit_counsel_index]
	spirit_counsel_index_button.visible = spirit_counsel_items.size() > 1
	spirit_counsel_index_button.text = "%d/%d ›" % [spirit_counsel_index + 1, spirit_counsel_items.size()]
	spirit_counsel_title.text = str(item.get("title", "山谷见闻"))
	spirit_counsel_body.text = str(item.get("body", ""))
	var cmd := str(item.get("suggestedCommand", "")).strip_edges()
	spirit_counsel_accept_button.visible = spirit_dialogue_available and spirit_dialogue_interventions and not cmd.is_empty()
	spirit_counsel_accept_button.tooltip_text = "确认发送：「%s」" % cmd if not cmd.is_empty() else ""
	var loc: Variant = item.get("locate")
	spirit_counsel_locate_button.visible = loc is Dictionary and Snapshot.valid_position((loc as Dictionary).get("at"))

func _cycle_spirit_counsel() -> void:
	if spirit_counsel_items.size() <= 1: return
	spirit_counsel_index = (spirit_counsel_index + 1) % spirit_counsel_items.size()
	_render_spirit_counsel()
	_refresh_spirit_dialogue_input()
	_queue_layout()

func _dismiss_current_counsel() -> void:
	if spirit_counsel_items.is_empty(): return
	var item: Dictionary = spirit_counsel_items[clampi(spirit_counsel_index, 0, spirit_counsel_items.size() - 1)]
	var id := str(item.get("id", ""))
	if not id.is_empty():
		spirit_counsel_dismissed.emit(id)

func _accept_current_counsel() -> void:
	if spirit_counsel_items.is_empty() or spirit_counsel_accept_button.disabled: return
	var item: Dictionary = spirit_counsel_items[clampi(spirit_counsel_index, 0, spirit_counsel_items.size() - 1)]
	var cmd := str(item.get("suggestedCommand", "")).strip_edges()
	if not cmd.is_empty():
		_send_quick_command(cmd)

func _locate_current_counsel() -> void:
	if spirit_counsel_items.is_empty(): return
	var item: Dictionary = spirit_counsel_items[clampi(spirit_counsel_index, 0, spirit_counsel_items.size() - 1)]
	var loc: Variant = item.get("locate")
	if loc is Dictionary and Snapshot.valid_position((loc as Dictionary).get("at")):
		spirit_locate_target_requested.emit(loc as Dictionary)

func _prefill_sandbox_command(template: String) -> void:
	if not spirit_dialogue_available or spirit_dialogue_busy or spirit_dialogue_retry: return
	spirit_dialogue_message.text = template
	spirit_dialogue_status.text = "已填入调参模板，可调整数值或坐标后发送。"
	_refresh_spirit_dialogue_input()
	if spirit_dialogue_message.editable:
		spirit_dialogue_message.grab_focus()
		spirit_dialogue_message.caret_column = template.length()

func set_spirit_people(current: Dictionary) -> void:
	var names := PackedStringArray()
	for person in current.get("residents", []):
		if person is Dictionary and person.get("status") == "alive" and person.get("residency") != "outside" and person.get("regionalLocation") == null and person.get("name") is String:
			names.append(person.name)
	var point := Vector2i(20, 10)
	var site: Variant = current.get("map", {}).get("settlement")
	if current.get("scenario") == "frontier" and Snapshot.valid_position(site):
		point = Vector2i(int(site.x), int(site.y)) + Vector2i(0, 16)
	if names == spirit_names and point == spirit_example_at: return
	spirit_names = names
	spirit_example_at = point
	_rebuild_spirit_sandbox()

func _supports_spirit_effect(effect: String) -> bool:
	return spirit_dialogue_interventions and (spirit_supported_effects == null or effect in spirit_supported_effects)

func _rebuild_spirit_sandbox() -> void:
	var target_name := spirit_focus_name if spirit_focus_kind == "resident" and spirit_names.has(spirit_focus_name) else (spirit_names[0] if not spirit_names.is_empty() else "")
	var other_name := ""
	for person in spirit_names:
		if person != target_name:
			other_name = person
			break
	var at := "(%d,%d)" % [spirit_example_at.x, spirit_example_at.y]
	var sig := JSON.stringify([target_name, other_name, at, spirit_supported_effects, spirit_dialogue_interventions, spirit_dialogue_available])
	if sig == spirit_sandbox_signature: return
	spirit_sandbox_signature = sig
	for child in spirit_sandbox_flow.get_children():
		spirit_sandbox_flow.remove_child(child)
		child.queue_free()
	spirit_sandbox_buttons.clear()
	if not spirit_dialogue_available or not spirit_dialogue_interventions: return
	var specs: Array = [
		["调健康", "把%s的健康设为90" % target_name, "填入居民身体状态调参模板", "resident.body"],
		["调关系", "把%s对%s的好感设为70" % [target_name, other_name], "填入有向关系数值调参模板", "resident.relationship"],
		["改地块", "把%s地块改为草地" % at, "填入地形修改模板", "land.set"],
		["建房屋", "在%s新建住宅，命名为清风屋" % at, "请填写实地选定的建址", "building.create"],
		["暂停时钟", "暂停世界时间", "填入暂停世界时间指令", "clock.pause"],
		["恢复时钟", "恢复世界时间", "填入恢复世界时间指令", "clock.pause"],
		["调日长", "把游戏一天设为20现实分钟", "填入调节游戏日长模板", "clock.speed"],
		["推进时间", "推进世界时间15分钟", "填入有限时间推进模板", "clock.advance"],
		["拆除指引", "拆除", "选择要拆除的空置神力建筑并确认", "building.remove"],
	]
	for spec in specs:
		if not _supports_spirit_effect(spec[3]): continue
		if spec[3] == "resident.body" and target_name.is_empty(): continue
		if spec[3] == "resident.relationship" and other_name.is_empty(): continue
		var btn := _button(spirit_sandbox_flow, str(spec[0]), _prefill_sandbox_command.bind(str(spec[1])), "ChipButton", 12)
		btn.custom_minimum_size.y = 26
		btn.tooltip_text = str(spec[2]) + "：「%s」" % str(spec[1])
		spirit_sandbox_buttons.append(btn)

func _refresh_spirit_placeholder() -> void:
	if spirit_dialogue_message == null: return
	if spirit_focus_id.is_empty():
		spirit_dialogue_message.placeholder_text = "问山谷近况，或施展神力…" if spirit_dialogue_interventions else "问山谷里发生的事…"
	else:
		spirit_dialogue_message.placeholder_text = "关于「%s」问谷灵或下达神谕…" % spirit_focus_name.left(12)

func _spirit_home_command() -> String:
	return "回山灵石龛" if spirit_temple_name.is_empty() else "回" + spirit_temple_name

func _spirit_home_button_label() -> String:
	return "回石龛" if spirit_temple_name.is_empty() else _spirit_home_command()

func show_spirit_body(body: Dictionary, following_name: String, is_following: bool, temple_name := "") -> void:
	if spirit_temple_name != temple_name:
		spirit_temple_name = temple_name
		spirit_return_button.text = _spirit_home_button_label()
		spirit_return_button.tooltip_text = "请谷灵返回山灵石龛栖息" if temple_name.is_empty() else "请谷灵回" + temple_name + "静息"
		_rebuild_spirit_chips()
	spirit_body_present = not body.is_empty()
	spirit_body_card.visible = spirit_body_present
	if not spirit_body_present:
		spirit_following = false
		spirit_last_miracle_payload = {}
		spirit_last_miracle_row.hide()
		_refresh_spirit_dialogue_input()
		_queue_layout()
		return
	var next_state := str(body.get("state", "observing"))
	var next_mode := str(body.get("mode", "roam"))
	var changed := next_state != spirit_body_state or next_mode != spirit_body_mode or is_following != spirit_following
	spirit_body_state = next_state
	spirit_body_mode = next_mode
	spirit_following = is_following
	if spirit_emblem.state != spirit_body_state:
		spirit_emblem.state = spirit_body_state
		spirit_emblem.queue_redraw()
	spirit_body_title.text = "谷灵 · " + Snapshot.spirit_state_label(spirit_body_state, not spirit_temple_name.is_empty())
	var mode_text := Snapshot.spirit_mode_label(spirit_body_mode)
	if spirit_body_mode == "follow" and not following_name.is_empty():
		mode_text = "随行 " + following_name
	var at: Dictionary = body.get("at", {})
	var shrine: Dictionary = body.get("shrineAt", {})
	var position_label := "%s · 坐标 (%.1f, %.1f)" % [mode_text, float(at.get("x", 0)), float(at.get("y", 0))]
	if spirit_temple_name.is_empty():
		spirit_body_meta.text = position_label + " · 石龛 (%d, %d)" % [int(round(float(shrine.get("x", 0)))), int(round(float(shrine.get("y", 0))))]
	else:
		spirit_body_meta.text = (mode_text if next_state == "resting" else position_label) + " · 居所 " + spirit_temple_name
	var miracle: Variant = body.get("lastMiracle")
	if miracle is Dictionary and Snapshot.valid_position(miracle.get("at")):
		var label_text := str(miracle.get("label", "神迹位置")).left(28)
		spirit_last_miracle_payload = {"at": miracle.at, "targetId": str(miracle.get("targetId", "")), "label": label_text}
		var prefix := "最近守护" if miracle.get("origin") == "guardian" else "最近神迹"
		spirit_last_miracle_label.text = prefix + " · " + label_text
		spirit_last_miracle_row.show()
	else:
		spirit_last_miracle_payload = {}
		spirit_last_miracle_row.hide()
	spirit_follow_button.set_pressed_no_signal(is_following)
	spirit_follow_button.text = "跟随中" if is_following else "跟随"
	if changed: _refresh_spirit_dialogue_input()
	_queue_layout()

func set_spirit_focus(id: String, kind: String, label: String) -> void:
	if spirit_focus_id == id and spirit_focus_kind == kind and spirit_focus_name == label: return
	spirit_focus_id = id
	spirit_focus_kind = kind
	spirit_focus_name = label
	spirit_focus_bar.visible = not id.is_empty()
	spirit_focus_label.text = "当前关注：" + label
	spirit_focus_label.tooltip_text = spirit_focus_label.text
	_refresh_spirit_placeholder()
	_rebuild_spirit_chips()
	_rebuild_spirit_sandbox()
	_refresh_spirit_dialogue_input()
	_queue_layout()

func _rebuild_spirit_chips() -> void:
	var sig := JSON.stringify([spirit_focus_kind, spirit_focus_name, spirit_supported_effects, spirit_dialogue_interventions, spirit_dialogue_available, spirit_temple_name])
	if sig == spirit_chips_signature: return
	spirit_chips_signature = sig
	for child in spirit_chips_flow.get_children():
		spirit_chips_flow.remove_child(child)
		child.queue_free()
	spirit_chip_buttons.clear()
	if not spirit_dialogue_available: return
	var specs: Array = []
	if spirit_focus_kind == "resident" and not spirit_focus_name.is_empty():
		specs.append(["近况如何", "%s现在在做什么？" % spirit_focus_name])
		if spirit_dialogue_interventions:
			specs.append(["唤谷灵来此", "来这里", "spirit.move"])
			specs.append(["谷灵跟随", "跟随%s" % spirit_focus_name, "spirit.follow"])
			specs.append(["添5浆果", "给%s增加5份浆果" % spirit_focus_name, "resource.create"])
		specs.append(["往来关系", "%s的人际关系怎样？" % spirit_focus_name])
	elif spirit_focus_kind == "building" and not spirit_focus_name.is_empty():
		specs.append(["建筑状况", "%s现在状况和屋内有谁？" % spirit_focus_name])
		if spirit_dialogue_interventions:
			specs.append(["唤谷灵来此", "去%s" % spirit_focus_name, "spirit.move"])
			if "灶堂" in spirit_focus_name or "共屋" in spirit_focus_name or "公屋" in spirit_focus_name:
				specs.append(["添10浆果", "给%s增加10份浆果" % spirit_focus_name, "resource.create"])
			specs.append(["修复建筑", "修复%s" % spirit_focus_name, "building.repair"])
	elif spirit_focus_kind == "plot":
		specs.append(["田地情况", "这块田现在状态怎么样？"])
		if spirit_dialogue_interventions:
			specs.append(["神力润田", "给这块田浇水", "soil.water"])
			specs.append(["唤谷灵来此", "来这里", "spirit.move"])
	elif spirit_focus_kind == "resource":
		specs.append(["余量多少", "这里还有多少资源？"])
		if spirit_dialogue_interventions:
			specs.append(["唤谷灵来此", "来这里", "spirit.move"])
	elif spirit_focus_kind == "spirit":
		specs.append(["谷灵近况", "谷灵你在哪？"])
		if spirit_dialogue_interventions:
			specs.append(["祈雨60分", "让山谷下雨60分钟", "weather.set"])
			specs.append(["放晴60分", "让山谷放晴60分钟", "weather.set"])
			specs.append(["自由巡游", "自由巡游", "spirit.roam"])
			specs.append([_spirit_home_button_label(), _spirit_home_command(), "spirit.roam"])
		specs.append(["查看守护", "查看自主守护"])
	else:
		specs.append(["天气近况", "现在天气怎样？"])
		specs.append(["谷灵在哪", "谷灵你在哪？"])
		specs.append(["最近见闻", "最近发生了什么？"])
		if spirit_dialogue_interventions:
			specs.append(["祈雨60分", "让山谷下雨60分钟", "weather.set"])
			specs.append(["共屋添浆果", "给共屋增加10份浆果", "resource.create"])
			specs.append(["查看守护", "查看自主守护"])
	for spec in specs:
		if spec.size() > 2 and not _supports_spirit_effect(spec[2]): continue
		var chip := _button(spirit_chips_flow, str(spec[0]), _send_quick_command.bind(str(spec[1])), "ChipButton", 13)
		chip.custom_minimum_size.y = 28
		chip.tooltip_text = "发送：「%s」" % str(spec[1])
		spirit_chip_buttons.append(chip)

func _refresh_spirit_dialogue_input() -> void:
	var ready := spirit_dialogue_available and not spirit_dialogue_busy and (not spirit_dialogue_token_required or spirit_dialogue_token_allowed)
	var unresolved := spirit_dialogue_retry and (not spirit_dialogue_pending.is_empty() or not spirit_dialogue_pending_hash.is_empty())
	var retype := unresolved and spirit_dialogue_pending.is_empty()
	var message := spirit_dialogue_message.text.strip_edges()
	var matches_hash := not retype or message.sha256_text() == spirit_dialogue_pending_hash
	var token_ok := not spirit_dialogue_token_required or not spirit_dialogue_token.text.strip_edges().is_empty()
	var quick_ok := ready and not unresolved and token_ok
	spirit_dialogue_message.editable = ready and (not unresolved or retype)
	spirit_dialogue_token.editable = not spirit_dialogue_busy
	spirit_dialogue_send.text = "请稍候" if spirit_dialogue_busy else ("核对／重试" if unresolved else "问一问")
	spirit_dialogue_abandon.visible = spirit_dialogue_available and unresolved and not spirit_dialogue_busy
	spirit_dialogue_send.disabled = not ready or message.is_empty() or not matches_hash or not token_ok
	spirit_focus_clear.disabled = spirit_dialogue_busy or unresolved
	for chip in spirit_chip_buttons:
		chip.disabled = not quick_ok
	for sbtn in spirit_sandbox_buttons:
		sbtn.disabled = not ready or unresolved
	spirit_counsel_accept_button.disabled = not quick_ok
	var can_move_spirit := spirit_dialogue_available and spirit_dialogue_interventions
	spirit_summon_button.visible = can_move_spirit and not spirit_focus_id.is_empty() and spirit_focus_id != "valley-spirit"
	spirit_summon_button.disabled = not quick_ok
	spirit_roam_button.visible = can_move_spirit and spirit_body_mode != "roam"
	spirit_roam_button.disabled = not quick_ok
	spirit_return_button.visible = can_move_spirit and (spirit_body_state != "resting" or spirit_body_mode != "roam")
	spirit_return_button.disabled = not quick_ok
	spirit_suggestion_confirm.disabled = not quick_ok
	spirit_suggestion_dismiss.disabled = spirit_dialogue_busy
	spirit_guard_toggle.disabled = not quick_ok
	spirit_guard_apply_scope.disabled = not quick_ok
	for btn: Button in spirit_guard_scope_buttons.values():
		btn.disabled = spirit_dialogue_busy or unresolved
	_queue_layout()

func _sync_guard_scope_buttons() -> void:
	for key in GUARDIAN_SCOPE_ORDER:
		if spirit_guard_scope_buttons.has(key):
			spirit_guard_scope_buttons[key].set_pressed_no_signal(spirit_guard_draft_scope.get(key, true) == true)
	spirit_guard_apply_scope.visible = spirit_guard_enabled and spirit_guard_draft_scope != spirit_guard_committed_scope

func _on_guard_scope_toggled(key: String) -> void:
	var btn: Button = spirit_guard_scope_buttons.get(key)
	if btn == null: return
	var next_scope := spirit_guard_draft_scope.duplicate()
	next_scope[key] = btn.button_pressed
	var any_enabled := false
	for k in GUARDIAN_SCOPE_ORDER:
		if next_scope.get(k, false) == true:
			any_enabled = true
			break
	if not any_enabled:
		btn.set_pressed_no_signal(true)
		spirit_dialogue_status.text = "至少保留一项守护范围；若想停用请点关闭守护。"
		return
	spirit_guard_draft_scope = next_scope
	_sync_guard_scope_buttons()
	_queue_layout()

func _selected_guard_scope_labels() -> PackedStringArray:
	var labels := PackedStringArray()
	for key in GUARDIAN_SCOPE_ORDER:
		if spirit_guard_draft_scope.get(key, true) == true:
			labels.append(GUARDIAN_SCOPE_LABELS[key])
	return labels

func _all_guard_scopes_selected() -> bool:
	for key in GUARDIAN_SCOPE_ORDER:
		if spirit_guard_draft_scope.get(key, true) != true: return false
	return true

func show_spirit_guard(available: bool, enabled: bool, latest: String, scope: Dictionary = {}, history: Array = []) -> void:
	var show_guard := available and spirit_dialogue_available and spirit_dialogue_interventions
	var normalized_scope := {}
	for key in GUARDIAN_SCOPE_ORDER:
		normalized_scope[key] = scope.get(key, true) == true if not scope.is_empty() else true
	var hist_sig := str(history.size()) + ":" + (str(history[0].get("eventId", "")) if not history.is_empty() and history[0] is Dictionary else "")
	var same_state := spirit_guard_panel.visible == show_guard and spirit_guard_enabled == enabled and spirit_guard_latest.text == latest and spirit_guard_committed_scope == normalized_scope and spirit_guard_history_signature == hist_sig
	if same_state: return
	var scope_dirty := spirit_guard_draft_scope != spirit_guard_committed_scope
	var enabled_changed := spirit_guard_enabled != enabled
	spirit_guard_enabled = enabled
	spirit_guard_committed_scope = normalized_scope
	if not scope_dirty or enabled_changed or not spirit_guard_panel.visible:
		spirit_guard_draft_scope = normalized_scope.duplicate()
	spirit_guard_panel.visible = show_guard
	spirit_guard_status.text = "自主守护 · 已开启" if enabled else "自主守护 · 未开启"
	spirit_guard_status.add_theme_color_override("font_color", Art.JADE if enabled else Art.MOSS)
	spirit_guard_toggle.text = "关闭守护" if enabled else "开启守护"
	_sync_guard_scope_buttons()
	spirit_guard_history_signature = hist_sig
	for child in spirit_guard_history_list.get_children():
		spirit_guard_history_list.remove_child(child)
		child.queue_free()
	var added_rows := 0
	for item in history.slice(0, 3):
		if not item is Dictionary or not item.get("text") is String: continue
		var row := HBoxContainer.new()
		row.add_theme_constant_override("separation", 5)
		spirit_guard_history_list.add_child(row)
		var prefix := ""
		var at_minute: Variant = item.get("atMinute")
		if (at_minute is int or at_minute is float) and is_finite(at_minute) and at_minute >= 0:
			var whole := int(floor(at_minute))
			prefix = "第%d日 %02d:%02d · " % [int(whole / 1440) + 1, int((whole % 1440) / 60), whole % 60]
		var text_label := _label(row, (prefix + str(item.text)).left(72), 12, Art.INK, true)
		text_label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		if Snapshot.valid_position(item.get("at")):
			var locate_payload := {"at": item.at, "targetId": str(item.get("targetId", "")), "label": "守护记录"}
			var loc_btn := _button(row, "定位", func(): spirit_locate_target_requested.emit(locate_payload), "ChipButton", 11)
			loc_btn.custom_minimum_size = Vector2(42, 24)
			loc_btn.tooltip_text = "将镜头移至此次守护发生处"
		added_rows += 1
	spirit_guard_history_list.visible = added_rows > 0
	spirit_guard_latest.visible = added_rows == 0 and not latest.is_empty()
	spirit_guard_latest.text = latest
	_refresh_spirit_dialogue_input()

func _toggle_spirit_guard() -> void:
	if spirit_guard_toggle.disabled or not spirit_guard_panel.visible: return
	if spirit_guard_enabled:
		_send_quick_command("关闭自主守护")
	elif _all_guard_scopes_selected():
		_send_quick_command("开启自主守护")
	else:
		_send_quick_command("开启自主守护：" + "、".join(_selected_guard_scope_labels()))

func _apply_spirit_guard_scope() -> void:
	if spirit_guard_apply_scope.disabled or not spirit_guard_panel.visible or not spirit_guard_enabled: return
	_send_quick_command("调整守护范围：" + "、".join(_selected_guard_scope_labels()))

func _confirm_spirit_suggestion() -> void:
	if spirit_suggested_command.is_empty() or spirit_suggestion_confirm.disabled: return
	var cmd := spirit_suggested_command
	_clear_spirit_suggestion()
	_send_quick_command(cmd)

func _clear_spirit_suggestion() -> void:
	spirit_suggested_command = ""
	spirit_suggestion_bar.hide()
	_queue_layout()

func _send_quick_command(command: String) -> void:
	if not spirit_dialogue_available or spirit_dialogue_busy or spirit_dialogue_retry: return
	if spirit_dialogue_token_required and (not spirit_dialogue_token_allowed or spirit_dialogue_token.text.strip_edges().is_empty()):
		spirit_dialogue_status.text = "请先输入有效的访问权限码。"
		if spirit_dialogue_token.visible: spirit_dialogue_token.grab_focus()
		return
	spirit_dialogue_message.text = command
	_refresh_spirit_dialogue_input()
	_submit_spirit_dialogue()

func _submit_spirit_dialogue() -> void:
	if spirit_dialogue_send.disabled: return
	var token := spirit_dialogue_token.text.strip_edges() if spirit_dialogue_token_required and spirit_dialogue_token_allowed else ""
	var message := spirit_dialogue_pending if spirit_dialogue_retry and not spirit_dialogue_pending.is_empty() else spirit_dialogue_message.text.strip_edges()
	if spirit_dialogue_retry:
		if spirit_dialogue_request_id.is_empty() or message.sha256_text() != spirit_dialogue_pending_hash: return
	else:
		spirit_dialogue_request_id = Crypto.new().generate_random_bytes(16).hex_encode()
	spirit_dialogue_requested.emit(message, token, spirit_dialogue_request_id)

func _abandon_spirit_dialogue() -> void:
	if spirit_dialogue_busy or not spirit_dialogue_retry: return
	spirit_dialogue_abandoned.emit(spirit_dialogue_request_id)
	spirit_dialogue_pending = ""
	spirit_dialogue_pending_hash = ""
	spirit_dialogue_request_id = ""
	spirit_dialogue_retry = false
	spirit_dialogue_message.clear()
	spirit_dialogue_status.text = "上一请求可能已经生效，请先核对实际世界再发新指令。"
	_refresh_spirit_dialogue_input()

func recover_spirit_dialogue(message: String, request_id: String, message_hash: String) -> void:
	spirit_dialogue_pending = message
	spirit_dialogue_pending_hash = message_hash
	spirit_dialogue_request_id = request_id
	spirit_dialogue_retry = true
	spirit_dialogue_message.text = message
	_clear_spirit_suggestion()
	if message.is_empty():
		spirit_dialogue_status.text = "刷新前的请求结果未确认。请重新输入完全相同的原句后核对；本机未保存原文。"
	else:
		_append_spirit_dialogue("question", "你", spirit_focus_name, message, "上一请求未确认结果", Art.CLAY)
		spirit_dialogue_status.text = "重试将核对同一请求，不重新施加已完成的神力。"
	_refresh_spirit_dialogue_input()

func begin_spirit_dialogue(message: String) -> void:
	if not spirit_dialogue_retry or message != spirit_dialogue_pending:
		_append_spirit_dialogue("question", "你", spirit_focus_name, message, "", Art.CLAY)
	spirit_dialogue_pending = message
	spirit_dialogue_pending_hash = message.sha256_text()
	spirit_dialogue_retry = false
	spirit_dialogue_busy = true
	_clear_spirit_suggestion()
	spirit_dialogue_status.text = "谷灵正在查阅…"
	_refresh_spirit_dialogue_input()

func finish_spirit_dialogue(answer: String, stamp: String, sources: Array[String], kind := "facts", tag := "", suggested_command := "", locate: Dictionary = {}) -> void:
	spirit_dialogue_busy = false
	spirit_dialogue_retry = false
	spirit_dialogue_pending = ""
	spirit_dialogue_pending_hash = ""
	spirit_dialogue_request_id = ""
	spirit_dialogue_message.clear()
	var evidence := stamp
	if not sources.is_empty(): evidence += "\n事实来源：" + "、".join(sources)
	var speaker := "谷灵"
	var color := Art.MOSS
	match kind:
		"miracle":
			speaker = "谷灵 · " + (tag if not tag.is_empty() else "神迹生效")
			color = Art.GOLD_INK
		"guardian":
			speaker = "谷灵 · 自主守护"
			color = Art.JADE
		"model":
			speaker = "谷灵 · 解读"
			color = Art.JADE
		"suggestion":
			speaker = "谷灵 · 建议确认"
			color = Art.GOLD_INK
		"error":
			speaker = "谷灵 · 未施加"
			color = Art.CLAY
		_:
			speaker = "谷灵 · 事实"
			color = Art.MOSS
	_append_spirit_dialogue(kind, speaker, "", answer, evidence, color)
	if not suggested_command.is_empty() and spirit_dialogue_interventions:
		spirit_suggested_command = suggested_command
		spirit_suggestion_label.text = "建议执行：「%s」" % suggested_command
		spirit_suggestion_bar.show()
	else:
		_clear_spirit_suggestion()
	if not locate.is_empty() and Snapshot.valid_position(locate.get("at")):
		spirit_latest_locate = locate
		spirit_locate_label.text = "位置：" + str(locate.get("label", "山谷位置"))
		spirit_locate_label.tooltip_text = spirit_locate_label.text
		spirit_locate_bar.show()
	else:
		spirit_latest_locate = {}
		spirit_locate_bar.hide()
	spirit_dialogue_status.text = "按实际结果反馈，可继续问。"
	_refresh_spirit_dialogue_input()

func fail_spirit_dialogue(reason: String, known_not_applied := false) -> void:
	spirit_dialogue_busy = false
	if known_not_applied:
		spirit_dialogue_pending = ""
		spirit_dialogue_pending_hash = ""
		spirit_dialogue_request_id = ""
	spirit_dialogue_retry = not spirit_dialogue_pending.is_empty() or not spirit_dialogue_pending_hash.is_empty()
	spirit_dialogue_status.text = reason
	_refresh_spirit_dialogue_input()

func _append_spirit_dialogue(kind: String, speaker: String, tag: String, text: String, evidence: String, color: Color) -> void:
	spirit_dialogue_entries.append({"kind":kind, "speaker":speaker, "tag":tag, "text":text, "evidence":evidence, "color":color})
	while spirit_dialogue_entries.size() > 24: spirit_dialogue_entries.pop_front()
	_render_spirit_dialogue()

func _render_spirit_dialogue() -> void:
	spirit_dialogue_history.clear()
	if spirit_dialogue_entries.is_empty():
		spirit_dialogue_history.scroll_following = false
		spirit_dialogue_history.push_color(Art.MOSS)
		spirit_dialogue_history.add_text("可点下方快捷词，或直接向谷灵发问" + ("与施法：\n· 现在天气怎样？　· 谷灵你在哪？　· 下点雨吧\n谷灵以真实世界事实与实际效果回应。" if spirit_dialogue_interventions else "：\n· 现在天气怎样？　· 谷灵你在哪？\n谷灵以实际世界事实回应。"))
		spirit_dialogue_history.pop()
		spirit_dialogue_history.scroll_to_line(0)
		return
	spirit_dialogue_history.scroll_following = true
	for entry in spirit_dialogue_entries:
		spirit_dialogue_history.push_color(entry.color)
		spirit_dialogue_history.push_font(Art.hand())
		spirit_dialogue_history.add_text(entry.speaker)
		spirit_dialogue_history.pop()
		spirit_dialogue_history.pop()
		if not str(entry.get("tag", "")).is_empty():
			spirit_dialogue_history.push_color(Art.JADE)
			spirit_dialogue_history.push_font_size(12)
			spirit_dialogue_history.add_text("  〔关注：%s〕" % str(entry.tag))
			spirit_dialogue_history.pop()
			spirit_dialogue_history.pop()
		spirit_dialogue_history.add_text("\n" + entry.text + "\n")
		if not entry.evidence.is_empty():
			spirit_dialogue_history.push_color(Art.FADED)
			spirit_dialogue_history.push_font_size(12)
			spirit_dialogue_history.add_text(entry.evidence + "\n")
			spirit_dialogue_history.pop()
			spirit_dialogue_history.pop()
		spirit_dialogue_history.add_text("\n")

func _build_resident_pane(pane: VBoxContainer) -> void:
	pane.add_theme_constant_override("separation", 12)
	var identity := HBoxContainer.new()
	identity.add_theme_constant_override("separation", 15)
	pane.add_child(identity)
	resident_portrait = _portrait(identity, Vector2(112, 115))
	var names := VBoxContainer.new()
	names.alignment = BoxContainer.ALIGNMENT_CENTER
	names.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	names.add_theme_constant_override("separation", 5)
	identity.add_child(names)
	resident_title = _heading(names, "", 28)
	resident_title.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	resident_location = _label(names, "", 15, Art.FADED, true)
	resident_action = _label(pane, "", 16, Art.MOSS, true)
	resident_body = _label(pane, "", 14, Art.FADED, true)
	resident_body.hide()
	var actions := HBoxContainer.new()
	actions.add_theme_constant_override("separation", 6)
	pane.add_child(actions)
	locate_button = _button(actions, "定位", func(): locate_requested.emit(), "WoodButton", 16)
	locate_button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	follow_button = _button(actions, "跟随", func(): follow_changed.emit(follow_button.button_pressed), "PaperButton", 16)
	follow_button.toggle_mode = true
	follow_button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	resident_ask_spirit_button = _button(actions, "问谷灵", func(): ask_spirit_about_requested.emit(resident_id), "JadeButton", 16)
	resident_ask_spirit_button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	resident_ask_spirit_button.tooltip_text = "围绕这位居民向谷灵发问或施展神力"
	resident_ask_spirit_button.visible = spirit_dialogue_available
	_brush_rule(pane, Art.MOSS, 47)
	residence_entry = _button(pane, "", func(): residence_requested.emit())
	residence_entry.alignment = HORIZONTAL_ALIGNMENT_LEFT
	residence_entry.hide()
	relation_entry = _button(pane, "人物往来  ›", func(): _open_relations(relation_entry, resident_id))
	relation_entry.alignment = HORIZONTAL_ALIGNMENT_LEFT
	archive_person = _button(pane, "人物生平与记录  ›", func(): town_archive.open(resident_id))
	archive_person.hide()
	detail_button = _button(pane, "随身物品与经历  ＋", _toggle_resident_detail)
	detail_button.alignment = HORIZONTAL_ALIGNMENT_LEFT
	detail_body = VBoxContainer.new()
	pane.add_child(detail_body)
	resident_detail = _label(detail_body, "", 15, Art.INK, true)
	detail_body.hide()

func _build_settings(pane: VBoxContainer) -> void:
	run_label = _label(pane, "", 15, Art.FADED, true)
	summary_label = _label(pane, "", 14, Art.FADED, true)
	route_button = _button(pane, "实地测路  ›", route_book.open)
	route_button.hide()
	archive_general = _button(pane, "翻查全镇档案  ›", func(): town_archive.open())
	archive_general.hide()
	_button(pane, "初次入谷 · 游玩指南", _toggle_pane.bind("guide"), "PaperButton", 17)
	_brush_rule(pane, Art.MOSS, 46)
	var labels := Button.new()
	labels.theme_type_variation = "PaperButton"
	labels.text = "资源与菜园标记　已隐藏"
	labels.custom_minimum_size.y = 42
	labels.toggle_mode = true
	labels.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	labels.toggled.connect(func(on: bool):
		labels.text = "资源与菜园标记　" + ("已显示" if on else "已隐藏")
		place_labels_changed.emit(on)
	)
	pane.add_child(labels)
	audio_toggle = Button.new()
	audio_toggle.theme_type_variation = "PaperButton"
	audio_toggle.text = "山谷声景　已开启"
	audio_toggle.tooltip_text = "开启或静音溪流、风雨与谷灵清音（首次点击画面后启用）"
	audio_toggle.custom_minimum_size.y = 38
	audio_toggle.toggle_mode = true
	audio_toggle.button_pressed = true
	audio_toggle.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	audio_toggle.toggled.connect(func(on: bool):
		audio_toggle.text = "山谷声景　" + ("已开启" if on else "已静音")
		if audio_slider != null: audio_slider.editable = on
		if not syncing_audio: audio_enabled_changed.emit(on)
	)
	pane.add_child(audio_toggle)
	var vol_row := HBoxContainer.new()
	vol_row.add_theme_constant_override("separation", 8)
	pane.add_child(vol_row)
	_label(vol_row, "音量", 14, Art.INK)
	audio_slider = HSlider.new()
	audio_slider.min_value = 0.0
	audio_slider.max_value = 1.0
	audio_slider.step = 0.05
	audio_slider.value = 0.45
	audio_slider.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	audio_slider.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	audio_slider.accessibility_name = "山谷声景音量"
	audio_slider.tooltip_text = "调节山谷声景与谷灵清音音量"
	audio_slider.value_changed.connect(func(val: float):
		if audio_volume_label != null: audio_volume_label.text = "%d%%" % roundi(val * 100.0)
		if not syncing_audio: audio_volume_changed.emit(val)
	)
	vol_row.add_child(audio_slider)
	audio_volume_label = _label(vol_row, "45%", 13, Art.FADED)
	audio_volume_label.custom_minimum_size.x = 36
	audio_volume_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	_label(pane, "拖动或 WASD／方向键平移，滚轮或 Q／E 缩放。\n点地图上的人物、建筑或谷灵查看。\nG 定位谷灵，R 回到全景，Esc 返回或合上册页。", 14, Art.FADED, true)
	endpoint = LineEdit.new()
	endpoint.text = "http://127.0.0.1:3414"
	if OS.has_feature("web"): endpoint.hide()
	pane.add_child(endpoint)
	_button(pane, "重新连接", func(): reconnect_requested.emit(endpoint.text), "WoodButton")
	_button(pane, "溪岚谷图志  ›", _open_frontier_atlas)
	basin_button = _button(pane,"从南口踏查流域  ›",_open_linked_basin)
	basin_button.hide()

func _build_valley_guide(pane: VBoxContainer) -> void:
	for route in [
		["去见一位居民", "从名录选一个名字，再点跟随。看他走到哪里、什么时候真正开始做事。", "people"],
		["去看大家共用的屋子", "从场所选共屋或灶堂，找到门口，再进屋看看谁在场。", "places"],
		["读今天的手记", "选一天和一位居民，点要闻看原文。某天没有做饭，烹饪页就会留空。", "events"],
		["看看两个人的往来", "从往来选择居民，看看谁认识谁、谁说过哪些话，以及各自的看法。", "relations"],
		["找谷灵问山", "可以去谷灵的居所查看，也可在谷灵页查看巡山建言。", "spirit"],
	]:
		_label(pane, route[1], 16, Art.INK, true)
		_button(pane, route[0], _toggle_pane.bind(route[2]), "PaperButton", 16)
	_button(pane, "回到观察设置", _toggle_pane.bind("settings"), "QuietButton", 15)

func _build_scene_cards() -> void:
	connector = Line2D.new()
	connector.width = 1.4
	connector.antialiased = true
	connector.default_color = Color("7d6244")
	root.add_child(connector)
	door_marker = Polygon2D.new()
	door_marker.color = Art.CLAY
	door_marker.polygon = PackedVector2Array([Vector2(0,-4),Vector2(4,0),Vector2(0,4),Vector2(-4,0)])
	root.add_child(door_marker)
	place_card = _panel(Art.cedar(Vector4(13, 7, 13, 10)))
	place_card.custom_minimum_size.x = 210
	var content := VBoxContainer.new()
	content.add_theme_constant_override("separation", 5)
	place_card.add_child(content)
	var header := HBoxContainer.new()
	content.add_child(header)
	place_name = _heading(header, "", 23, Art.CREAM)
	place_name.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	place_name.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var close := _button(header, "收", func(): building_requested.emit(""), "LightButton", 15)
	close.tooltip_text = "收起场所信息"
	close.accessibility_name = "收起场所信息"
	close.custom_minimum_size = Vector2(34, 34)
	place_note = _label(content, "", 14, Art.CREAM, true)
	var place_actions := HBoxContainer.new()
	place_actions.add_theme_constant_override("separation", 6)
	content.add_child(place_actions)
	entry_button = _button(place_actions, "进入室内", func(): doorway_requested.emit(place_id), "PaperButton", 15)
	entry_button.custom_minimum_size.y = 34
	entry_button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	place_ask_spirit_button = _button(place_actions, "问谷灵", func(): ask_spirit_about_requested.emit(place_id), "PaperButton", 15)
	place_ask_spirit_button.custom_minimum_size.y = 34
	place_ask_spirit_button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	place_ask_spirit_button.tooltip_text = "围绕此处向谷灵发问或施展神力"
	place_ask_spirit_button.visible = spirit_dialogue_available
	place_card.hide()
	place_card.minimum_size_changed.connect(_queue_layout)
	connector.hide()
	door_marker.hide()

	hover_card = _panel(Art.leaf(Vector4(9, 5, 10, 6)))
	hover_card.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hover_label = _heading(hover_card, "", 15)
	hover_card.hide()

func _portrait(parent: Control, footprint: Vector2) -> Dictionary:
	var frame := Control.new()
	frame.custom_minimum_size = footprint
	frame.mouse_filter = Control.MOUSE_FILTER_IGNORE
	parent.add_child(frame)
	var illustration := TextureRect.new()
	illustration.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	illustration.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	illustration.mouse_filter = Control.MOUSE_FILTER_IGNORE
	frame.add_child(illustration)
	illustration.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var name_stamp := PanelContainer.new()
	name_stamp.add_theme_stylebox_override("panel", Art.brush(Color(Art.CLAY, .18)))
	name_stamp.mouse_filter = Control.MOUSE_FILTER_IGNORE
	frame.add_child(name_stamp)
	name_stamp.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	name_stamp.offset_left = 9
	name_stamp.offset_right = -9
	name_stamp.offset_top = 9
	name_stamp.offset_bottom = -9
	var initial := _heading(name_stamp, "", 27, Art.CLAY)
	initial.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	initial.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	return {"image": illustration, "fallback": name_stamp, "initial": initial}

func _paint_portrait(view: Dictionary, id: String, name_text: String) -> void:
	var picture := Art.portrait(id)
	view.image.texture = picture
	view.image.visible = picture != null
	view.fallback.visible = picture == null
	view.initial.text = name_text.left(1)

func _directory_row(list: VBoxContainer, id: String, action: Signal, is_person: bool) -> Dictionary:
	var row := _button(list, "", func(): action.emit(id), "DirectoryEntry")
	row.custom_minimum_size.y = 87 if is_person else 67
	var content := HBoxContainer.new()
	content.mouse_filter = Control.MOUSE_FILTER_IGNORE
	content.add_theme_constant_override("separation", 14)
	row.add_child(content)
	content.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	content.offset_left = 7
	content.offset_right = -9
	content.offset_top = 4
	content.offset_bottom = -4
	var view := {}
	if is_person:
		view.portrait = _portrait(content, Vector2(73, 78))
	else:
		var house := RoofSketch.new()
		house.mouse_filter = Control.MOUSE_FILTER_IGNORE
		house.custom_minimum_size.x = 70
		content.add_child(house)
		view.roof = house
	var column := VBoxContainer.new()
	column.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	column.alignment = BoxContainer.ALIGNMENT_CENTER
	column.add_theme_constant_override("separation", 3)
	column.mouse_filter = Control.MOUSE_FILTER_IGNORE
	content.add_child(column)
	var who := _heading(column, "", 24)
	who.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	var where := _label(column, "", 15, Art.FADED)
	where.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	view.button = row
	view.title = who
	view.note = where
	return view

func _queue_layout() -> void:
	if layout_queued: return
	layout_queued = true
	_layout.call_deferred()

func set_audio_state(enabled: bool, volume: float) -> void:
	syncing_audio = true
	if audio_toggle != null:
		audio_toggle.set_pressed_no_signal(enabled)
		audio_toggle.text = "山谷声景　" + ("已开启" if enabled else "已静音")
	if audio_slider != null:
		audio_slider.value = clampf(volume, 0.0, 1.0)
		audio_slider.editable = enabled
	if audio_volume_label != null:
		audio_volume_label.text = "%d%%" % roundi(clampf(volume, 0.0, 1.0) * 100.0)
	syncing_audio = false

func _layout() -> void:
	layout_queued = false
	var size := root.size
	brand.position = Vector2(29, 18)
	environment_plate.position = Vector2(24, 119)
	environment_plate.reset_size()
	tools.position = Vector2(size.x - tools.size.x - 22, 20)
	dock.position = Vector2((size.x - dock.size.x) * .5, size.y - dock.size.y - 21)
	lens.position = Vector2(size.x - lens.size.x - 22, size.y - lens.size.y - 22)
	event_strip.position = Vector2(22, size.y - event_strip.size.y - 21)
	var nav_gap := dock.position.x - event_strip.position.x
	var recent := event_strip.get_child(0) as Button
	var ink_width := Art.prose().get_string_size(recent_label.text, HORIZONTAL_ALIGNMENT_LEFT, -1, 14).x
	recent.custom_minimum_size.x = clampf(minf(nav_gap - 30, ink_width + 42), 110, 360)
	event_strip.reset_size()
	event_strip.visible = nav_gap >= 180 and not recent_label.text.is_empty()
	crumb.reset_size()
	crumb.position = Vector2((size.x - crumb.size.x) * .5, 20)
	feedback.reset_size()
	feedback.position = Vector2((size.x - feedback.size.x) * .5, crumb.position.y + crumb.size.y + 8 if room_open else 24)
	if spirit_dialogue_history != null:
		var has_counsel := spirit_counsel_card != null and spirit_counsel_card.visible
		var target_history_h := (86.0 if has_counsel else 118.0) if size.y <= 760 else (104.0 if has_counsel else 148.0)
		if not is_equal_approx(spirit_dialogue_history.custom_minimum_size.y, target_history_h):
			spirit_dialogue_history.custom_minimum_size.y = target_history_h
	if drawer.visible:
		var content: Control = panes.get(_visible_pane())
		var drawer_top := 74.0
		var max_bottom := minf(dock.position.y, lens.position.y) - 12.0
		if content != null:
			var max_scroll_h := maxf(80.0, max_bottom - drawer_top - 116.0)
			scroll.custom_minimum_size.y = clampf(content.get_combined_minimum_size().y + 6.0, 33.0, max_scroll_h)
			drawer.reset_size()
		drawer.position = Vector2(size.x - drawer.size.x - 22, drawer_top)
	place_card.reset_size()
	_layout_place()

func _toggle_pane(pane: String) -> void:
	if town_archive.visible: town_archive.dismiss()
	if route_book.visible: route_book.dismiss()
	if pane == "town":
		if town_book.visible:
			_close_town()
		else:
			journal.dismiss()
			relationships.dismiss()
			town_book.show()
			town_book.category.grab_focus()
			dock_buttons.town.set_pressed_no_signal(true)
		return
	if town_book.visible: _close_town()
	if pane == "events":
		if journal.visible:
			journal.dismiss()
		else:
			relationships.dismiss()
			set_hover("", Vector2.ZERO)
			journal.open()
			dock_buttons.events.set_pressed_no_signal(true)
		return
	if pane == "relations":
		if relationships.visible: relationships.dismiss()
		else: _open_relations(dock_buttons.relations)
		return
	active_pane = "" if active_pane == pane else pane
	set_hover("", Vector2.ZERO)
	_refresh_drawer()

func _open_relations(opener: Button, person_id := "") -> void:
	journal.dismiss()
	if town_book.visible: _close_town()
	set_hover("", Vector2.ZERO)
	relation_opener = opener
	relationships.open(person_id)
	dock_buttons.relations.set_pressed_no_signal(true)

func _open_relationship_original(event_id: String) -> void:
	relation_original_opener = get_viewport().gui_get_focus_owner()
	town_archive.open_original(event_id, "返回往来")

func _visible_pane() -> String:
	if not active_pane.is_empty(): return active_pane
	return "resident" if not resident_id.is_empty() else ""

func _refresh_drawer() -> void:
	var visible_pane := _visible_pane()
	var titles := {"people":"居民名录", "places":"场所", "settings":"观察设置", "guide":"初次入谷", "spirit":"谷灵 · 问山"}
	drawer_title.text = titles.get(visible_pane, "")
	directory_back.visible = visible_pane == "resident"
	settings_button.set_pressed_no_signal(active_pane == "settings")
	for key in panes:
		panes[key].visible = key == visible_pane
	for key in dock_buttons:
		dock_buttons[key].set_pressed_no_signal(key == active_pane
			or (key == "events" and journal.visible) or (key == "relations" and relationships.visible))
	drawer.visible = not visible_pane.is_empty()
	scroll.scroll_vertical = 0
	var next_spirit_open := visible_pane == "spirit"
	if next_spirit_open != spirit_pane_open:
		spirit_pane_open = next_spirit_open
		spirit_pane_visibility_changed.emit(spirit_pane_open)
	_queue_layout()

func open_spirit_pane(focus_input := false) -> void:
	journal.dismiss()
	relationships.dismiss()
	active_pane = "spirit"
	set_hover("", Vector2.ZERO)
	_refresh_drawer()
	if focus_input and spirit_dialogue_message.visible and spirit_dialogue_message.editable:
		spirit_dialogue_message.grab_focus.call_deferred()

func is_book_open() -> bool:
	return route_book.visible or town_archive.visible or journal.visible or relationships.visible or town_book.visible

func close_drawer() -> void:
	if not active_pane.is_empty():
		active_pane = ""
		_refresh_drawer()
	elif not resident_id.is_empty():
		resident_requested.emit("")

func has_drawer() -> bool:
	return drawer.visible

func select_resident(id: String) -> void:
	if id != resident_id:
		resident_id = id
		detail_body.hide()
		detail_button.text = "随身物品与经历  ＋"
	active_pane = ""
	_refresh_drawer()

func show_resident(person: Dictionary, location: String, action: String, details: String, available: bool, following: bool, residence := "", body: Dictionary = {}) -> void:
	if person.is_empty(): return
	var name_text := Snapshot.resident_name(person)
	_paint_portrait(resident_portrait, str(person.id), name_text)
	resident_title.text = name_text
	resident_location.text = location
	resident_action.text = action
	resident_body.text = str(body.get("line", ""))
	resident_body.visible = not resident_body.text.is_empty()
	resident_body.add_theme_color_override("font_color", Art.CLAY if body.get("risk") == true else Art.FADED)
	resident_detail.text = details
	residence_entry.visible = not residence.is_empty()
	residence_entry.text = residence + "  ›"
	residence_entry.accessibility_name = "查看住处 " + residence
	locate_button.disabled = not available
	follow_button.disabled = not available
	follow_button.set_pressed_no_signal(following)
	follow_button.text = "跟随中" if following else "跟随"
	_queue_layout()

func _toggle_resident_detail() -> void:
	detail_body.visible = not detail_body.visible
	detail_button.text = "随身物品与经历  " + ("−" if detail_body.visible else "＋")
	_queue_layout()

func update_directory(people: Dictionary, places: Dictionary) -> void:
	_update_rows(people_list, people, people_rows, resident_requested, true)
	_update_rows(places_list, places, places_rows, building_requested, false)

func _update_rows(list: VBoxContainer, entries: Dictionary, rows: Dictionary, action: Signal, is_person: bool) -> void:
	if rows.keys() != entries.keys():
		for child in list.get_children():
			list.remove_child(child)
			child.queue_free()
		rows.clear()
		if entries.is_empty():
			_label(list, "暂无居民记录" if is_person else "暂无场所记录", 15, Art.FADED)
		for id in entries:
			rows[id] = _directory_row(list, id, action, is_person)
	if entries.is_empty(): return
	for id in entries:
		var entry: Dictionary = entries[id]
		var view: Dictionary = rows[id]
		view.title.text = entry.title
		view.note.text = entry.note
		view.button.accessibility_name = str(entry.title) + "，" + str(entry.note)
		view.button.tooltip_text = view.button.accessibility_name
		if is_person:
			_paint_portrait(view.portrait, id, entry.title)
		elif view.roof.kind != entry.kind:
			view.roof.kind = entry.kind
			view.roof.queue_redraw()
	_queue_layout()

func show_place(id: String, title: String, note: String, can_enter: bool, entry_caption := "进入室内") -> void:
	if id != place_id:
		place_id = id
		place_anchor_visible = false
		place_side = 0
		active_pane = ""
		_refresh_drawer()
	place_name.text = title
	place_name.tooltip_text = title
	place_note.custom_minimum_size.x = 266 if "\n" in note else 0
	place_note.text = note
	entry_button.text = entry_caption
	entry_button.visible = can_enter
	if place_ask_spirit_button != null:
		place_ask_spirit_button.visible = spirit_dialogue_available
		var place_actions := place_ask_spirit_button.get_parent() as Control
		if place_actions != null: place_actions.visible = entry_button.visible or place_ask_spirit_button.visible
	place_card.visible = not id.is_empty() and not room_open and place_anchor_visible
	_queue_layout()

func position_place(at: Vector2, on_screen: bool) -> void:
	if on_screen == place_anchor_visible and place_anchor.distance_squared_to(at) < .16 and place_card.visible == (on_screen and not place_id.is_empty()):
		return
	place_anchor_visible = on_screen
	place_anchor = at
	_layout_place()

func _layout_place() -> void:
	place_card.visible = place_anchor_visible and not room_open and not place_id.is_empty()
	connector.visible = place_card.visible
	door_marker.visible = place_card.visible
	if not place_card.visible: return
	if place_side == 0: place_side = -1 if place_anchor.x < root.size.x * .5 else 1
	var left_edge := place_anchor.x - place_card.size.x - 30
	var right_edge := place_anchor.x + 30
	var right_limit := root.size.x - 22
	if drawer.visible: right_limit = drawer.position.x - 12
	var left := right_edge
	if (place_side < 0 and left_edge >= 22) or right_edge + place_card.size.x > right_limit:
		left = left_edge
	left = clampf(left, 22, root.size.x - place_card.size.x - 22)
	var top := place_anchor.y + 20
	var floor := dock.position.y - 12
	if top + place_card.size.y > floor:
		top = place_anchor.y - place_card.size.y - 20
	top = clampf(top, 80, maxf(80, floor - place_card.size.y))
	var left_hud := brand.get_rect()
	if environment_plate.visible:
		left_hud = left_hud.merge(environment_plate.get_rect())
	left_hud = left_hud.grow(8)
	var candidate := Rect2(Vector2(left, top), place_card.size)
	if candidate.intersects(left_hud):
		if left_hud.end.y + 6 + place_card.size.y <= floor:
			top = left_hud.end.y + 6
		elif left_hud.end.x + 8 + place_card.size.x <= right_limit:
			left = left_hud.end.x + 8
	place_card.position = Vector2(left, top)
	var attachment := Vector2(place_anchor.x, place_anchor.y)
	if place_anchor.y < top: attachment.y = top
	elif place_anchor.y > top + place_card.size.y: attachment.y = top + place_card.size.y
	attachment.x = clampf(attachment.x, left + 9, left + place_card.size.x - 9)
	connector.points = PackedVector2Array([place_anchor, attachment])
	door_marker.position = place_anchor

func show_room(title: String, caption: String, exit_caption := "出屋") -> void:
	room_open = not title.is_empty()
	crumb.visible = room_open
	crumb_title.text = title
	crumb_caption.text = caption
	crumb_exit.text = exit_caption
	_queue_layout()

func close_book() -> bool:
	if town_archive.close_original(): return true
	if route_book.visible:
		route_book.dismiss()
		return true
	if town_archive.visible:
		town_archive.dismiss()
		return true
	if town_book.visible:
		_close_town()
		return true
	if relationships.visible:
		relationships.dismiss()
		return true
	if journal.visible:
		journal.dismiss()
		return true
	return false

func _close_town() -> void:
	town_archive.close_original()
	town_book.hide()
	dock_buttons.town.set_pressed_no_signal(false)
	if dock_buttons.town.is_visible_in_tree(): dock_buttons.town.grab_focus()

func show_town_snapshot(current: Dictionary, endpoint_url: String, connected := true) -> void:
	_sync_linked_basin(current)
	var visible_here: bool = current.get("scenario") == "frontier"
	var previous_map: Variant = route_book.world.get("map")
	route_book.sync(current if visible_here else {},endpoint_url)
	if is_instance_valid(frontier_atlas) and frontier_atlas.visible and not is_same(previous_map, route_book.world.get("map")):
		frontier_atlas.set_live_garden_map(route_book.world.get("map", {}))
	route_button.visible = visible_here
	archive_person.visible = visible_here
	archive_general.visible = visible_here
	town_archive.sync(current if visible_here else {}, endpoint_url, connected)
	journal.show_archive_entry(visible_here)
	dock_buttons.town.visible = visible_here
	if connected or town_archive.world_id.is_empty():
		if not visible_here and town_book.visible: _close_town()
		town_book.set_snapshot(current if visible_here else {})

func show_relations(world: Dictionary, history: Variant, connected: bool) -> void:
	relationships.present(world, history, connected)

func show_recent_record(line: String) -> void:
	if recent_label.text == line: return
	recent_label.text = line
	_queue_layout()

func set_journal_context(people: Array[Dictionary], connected: bool, world_id: String) -> void:
	journal.set_context(people, connected, world_id)

func is_journal_open() -> bool:
	return journal.visible

func apply_journal_page(page: Dictionary) -> void:
	journal.apply_page(page)

func show_journal_error(message: String, restart := false) -> void:
	journal.show_page_error(message, restart)

func show_environment(value: Dictionary, minute: float, stale: bool) -> void:
	environment_view.present(value, minute, stale)
	environment_plate.visible = environment_view.visible
	_queue_layout()

func show_transport(clock: String, status_text: String, world_summary: String, source: String) -> void:
	clock_label.text = clock.replace(" · ", "　")
	source_label.text = source
	source_plate.visible = not source.is_empty()
	tools.reset_size()
	run_label.text = status_text
	summary_label.text = world_summary
	brand.reset_size()
	_queue_layout()

func show_feedback(message: String) -> void:
	feedback_label.text = message
	feedback.visible = not message.is_empty()
	_queue_layout()

func set_hover(caption: String, at: Vector2) -> void:
	hover_card.visible = not caption.is_empty()
	if caption.is_empty(): return
	hover_label.text = caption
	hover_card.reset_size()
	hover_card.position = Vector2(minf(at.x + 13, root.size.x - hover_card.size.x - 10), maxf(10, at.y - hover_card.size.y - 11))

func covers_screen_point(at: Vector2) -> bool:
	if journal.visible or relationships.visible: return true
	for surface in [brand, dock, lens, tools, feedback, crumb, drawer, place_card, event_strip]:
		if surface != null and surface.visible and surface.get_global_rect().has_point(at): return true
	return false

func clear_fade() -> void:
	if fade_tween != null: fade_tween.kill()
	fade_tween = null
	fade.color = Color(Art.CREAM, 0)

func dissolve() -> void:
	clear_fade()
	fade.color.a = .68
	fade_tween = create_tween()
	fade_tween.tween_property(fade, "color:a", 0.0, .24).set_trans(Tween.TRANS_SINE)

func pass_doorway(departure: float, arrival: float, swap_scene: Callable, finished: Callable) -> void:
	clear_fade()
	fade.color = Color(Art.INK, 0)
	var cover := minf(.19, departure)
	fade_tween = create_tween().set_trans(Tween.TRANS_SINE)
	fade_tween.tween_interval(departure - cover)
	fade_tween.tween_property(fade, "color:a", .9, cover)
	fade_tween.tween_callback(swap_scene)
	fade_tween.tween_property(fade, "color:a", 0.0, .24)
	fade_tween.tween_interval(maxf(arrival - .24, 0.0))
	fade_tween.tween_callback(finished)

func show_spirit(text: String) -> void:
	if spirit_text.text != text:
		spirit_text.text = text
		_queue_layout()

func show_spirit_archive(available: bool, busy: bool, text: String) -> void:
	spirit_archive_button.visible = available
	spirit_archive_button.disabled = busy
	if spirit_archive_text.text != text or spirit_archive_text.visible != (not text.is_empty()):
		spirit_archive_text.text = text
		spirit_archive_text.visible = not text.is_empty()
		_queue_layout()


func show_spirit_almanac(available: bool, busy: bool, text: String) -> void:
	spirit_almanac_button.visible = available
	spirit_almanac_button.disabled = busy
	if spirit_almanac_text.text != text or spirit_almanac_text.visible != (not text.is_empty()):
		spirit_almanac_text.text = text
		spirit_almanac_text.visible = not text.is_empty()
		_queue_layout()

var frontier_atlas: PopupPanel

func _open_frontier_atlas() -> void:
	if not is_instance_valid(frontier_atlas):
		frontier_atlas = preload("res://frontier_atlas.gd").new()
		root.add_child(frontier_atlas)
		frontier_atlas.garden_location_requested.connect(func(at: Vector2i):
			frontier_atlas.hide()
			spirit_locate_target_requested.emit({"at": {"x": at.x, "y": at.y}})
		)
		frontier_atlas.garden_walk_requested.connect(func(from_id: String, to_id: String):
			frontier_atlas.hide()
			route_book.open_between(from_id, to_id)
		)
	frontier_atlas.set_live_garden_map(route_book.world.get("map", {}))
	var area := Vector2i(root.get_viewport_rect().size)
	var extent := Vector2i(870,690).min(Vector2i(Vector2(area)*.92))
	frontier_atlas.min_size = extent
	frontier_atlas.max_size = extent
	frontier_atlas.popup(Rect2i((area-extent)/2,extent))

const LinkedBasin = preload("res://linked_basin.gd")
var basin_button: Button
var basin_window: LinkedBasin
var basin_snapshot: Dictionary = {}

func _sync_linked_basin(current: Dictionary) -> void:
	var linked := LinkedBasin.compatible(current)
	basin_button.visible = linked
	journal.show_field_site_entry(linked)
	basin_snapshot = current if linked else {}
	if is_instance_valid(basin_window):
		if not linked or basin_window.world_id != current.id:
			basin_window.hide()
			basin_window.queue_free()
			basin_window = null
		else: basin_window.update_world(current)

func _open_linked_basin() -> void:
	if basin_snapshot.is_empty(): return
	if not is_instance_valid(basin_window):
		basin_window = LinkedBasin.new()
		root.add_child(basin_window)
	basin_window.present(basin_snapshot,Vector2i(root.get_viewport_rect().size))

func _open_linked_field_site(site: Dictionary) -> void:
	if basin_snapshot.get("id") != journal.current_world_id or not LinkedBasin.is_field_journal_site(site): return
	_open_linked_basin()
	basin_window.observe(Vector2i(site.at.x,site.at.y))
	basin_window.popup_hide.connect(func():
		if journal.field_site_button.is_visible_in_tree(): journal.field_site_button.grab_focus()
	,CONNECT_ONE_SHOT)
