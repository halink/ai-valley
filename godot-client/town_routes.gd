extends PanelContainer

signal site_selected(at: Dictionary)
const Art = preload("res://valley_interface_style.gd")
const COLORS := {"grass":Color("#bbc78d"), "water":Color("#78aaaa"), "sand":Color("#e6ce97"), "cliff":Color("#9d9c8e"), "soil":Color("#af8a68"), "path":Color("#bc946a"), "road":Color("#92745a"), "bridge":Color("#8f5b38")}
const Layers = preload("res://town_land_layers.gd")
var zoom := OptionButton.new()
var overlay := OptionButton.new()
var legend := Label.new()
var locate_tile := Button.new()
var frame := Rect2()
var view := Rect2i()
var focus := Vector2i(-1,-1)
var sites: Array[Dictionary] = []
var origin := OptionButton.new()
var destination := OptionButton.new()
var result := Label.new()
var sheet := Control.new()
var refresh := Button.new()
var locate_start := Button.new()
var locate_end := Button.new()
var world: Dictionary = {}
var endpoint := ""
var land: ImageTexture
var land_key := ""
var measured: Dictionary = {}
var previous: Dictionary = {}
var request: HTTPRequest

func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	offset_left = 24
	offset_right = -24
	offset_top = 78
	offset_bottom = -64
	add_theme_stylebox_override("panel", Art.folio())
	var page := VBoxContainer.new()
	add_child(page)
	var tools := HFlowContainer.new()
	page.add_child(tools)
	var title := Label.new()
	title.text = "实地测路"
	title.add_theme_font_override("font", Art.hand())
	title.add_theme_color_override("font_color", Art.INK)
	title.add_theme_font_size_override("font_size", 21)
	tools.add_child(title)
	for item in [[origin,"起点"],[destination,"终点"]]:
		var label := Label.new()
		label.text = item[1]
		label.add_theme_color_override("font_color", Art.INK)
		tools.add_child(label)
		item[0].accessibility_name = item[1]
		item[0].fit_to_longest_item = false
		item[0].custom_minimum_size.x = 142
		tools.add_child(item[0])
	refresh.text = "测路"
	tools.add_child(refresh)
	refresh.pressed.connect(measure)
	var close_button := Button.new()
	close_button.text = "合上"
	tools.add_child(close_button)
	close_button.pressed.connect(dismiss)
	for item in ["全流域","村落","街坊"]: zoom.add_item(item)
	for item in ["通路","地权与工地","农田与井泉","灾情"]: overlay.add_item(item)
	for pair in [[zoom,"地图比例"],[overlay,"地图图层"]]:
		pair[0].accessibility_name = pair[1]
		tools.add_child(pair[0])
	zoom.item_selected.connect(func(_i: int): _map_changed())
	overlay.item_selected.connect(func(_i: int): _map_changed())
	sheet.custom_minimum_size.y = 60
	sheet.size_flags_vertical = Control.SIZE_EXPAND_FILL
	sheet.mouse_filter = Control.MOUSE_FILTER_STOP
	sheet.clip_contents = true
	sheet.gui_input.connect(_map_input)
	sheet.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
	page.add_child(sheet)
	sheet.draw.connect(_draw_map)
	legend.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	legend.add_theme_color_override("font_color",Art.INK)
	page.add_child(legend)
	result.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	result.add_theme_color_override("font_color", Art.INK)
	page.add_child(result)
	var nav := HBoxContainer.new()
	page.add_child(nav)
	locate_start.text = "去起点"
	locate_end.text = "去终点"
	nav.add_child(locate_start)
	nav.add_child(locate_end)
	locate_tile.text = "去所选格"
	nav.add_child(locate_tile)
	locate_tile.pressed.connect(func():
		if focus.x >= 0:
			dismiss()
			site_selected.emit({"x":focus.x,"y":focus.y})
	)
	locate_start.pressed.connect(func(): _locate(origin))
	locate_end.pressed.connect(func(): _locate(destination))
	for option in [origin, destination]: option.item_selected.connect(func(_index: int): measure())
	hide()

func _cancel() -> void:
	if is_instance_valid(request):
		request.cancel_request()
		request.queue_free()
	request = null

func sync(w: Dictionary, url: String) -> void:
	if world.get("id") != w.get("id") or endpoint != url:
		dismiss()
		previous.clear()
		measured = {}
		origin.clear()
		destination.clear()
		land = null
		land_key = ""
		focus = Vector2i(-1,-1)
		sites.clear()
	var updated: bool = world.get("revision") != w.get("revision")
	world = w
	endpoint = url
	if updated and visible and not world.is_empty(): _map_changed()
	if visible and land_key != world.get("mapRevision", ""):
		_paint_land()
		measured = {}
		result.text = "地图已变化，点测路重新丈量。"
		sheet.queue_redraw()

func open() -> void:
	if world.is_empty(): return
	_open_page()
	measure()

func open_between(from_id: String, to_id: String) -> void:
	if world.is_empty(): return
	_open_page()
	_request_route(from_id, to_id, true)

func _open_page() -> void:
	show()
	if focus.x < 0:
		var center: Dictionary = world.map.get("settlement",world.map.entrance)
		for b: Dictionary in world.get("buildings",[]):
			if b.id == "frontier-hall": center = b.door
		focus = Vector2i(int(center.x),int(center.y))
	_map_changed()
	_paint_land()
	origin.grab_focus()

func dismiss() -> void:
	_cancel()
	hide()

func _paint_land() -> void:
	if world.is_empty(): return
	var key: String = str(world.get("mapRevision",""))
	if land != null and land_key == key: return
	var m: Dictionary = world.map
	var width := int(m.width)
	var height := int(m.height)
	var image := Image.create_empty(width,height,false,Image.FORMAT_RGB8)
	for y in height:
		for x in width:
			image.set_pixel(x,y,COLORS.get(m.tiles[y*width+x],Color.GRAY))
	land = ImageTexture.create_from_image(image)
	land_key = key

func _id(control: OptionButton) -> String:
	if control.selected < 0: return ""
	var entry: Variant = control.get_selected_metadata()
	return str(entry.get("id","")) if entry is Dictionary else ""

func _locate(control: OptionButton) -> void:
	if control.selected < 0: return
	var item: Dictionary = control.get_selected_metadata()
	dismiss()
	site_selected.emit(item.at)

func _choices(control: OptionButton, places: Array, selected_id: String) -> void:
	control.clear()
	for item: Dictionary in places:
		if control == origin and (item.get("circuit", false) or item.get("sequence", false)): continue
		control.add_item(str(item.name))
		control.set_item_metadata(control.item_count-1,item)
		if item.id == selected_id: control.select(control.item_count-1)

func measure() -> void:
	_request_route(_id(origin), _id(destination))

func _request_route(from_id: String, to_id: String, focus_start := false) -> void:
	if world.is_empty(): return
	_cancel()
	var url := endpoint + "/ai-town/api/town-route?world=" + str(world.id).uri_encode()
	if not from_id.is_empty(): url += "&from=" + from_id.uri_encode()
	if not to_id.is_empty(): url += "&to=" + to_id.uri_encode()
	result.text = "正在核对地形、围栏和现有通路…"
	measured = {}
	sheet.queue_redraw()
	request = HTTPRequest.new()
	request.accept_gzip = not OS.has_feature("web")
	request.timeout = 8
	request.body_size_limit = 1024*1024
	add_child(request)
	var active := request
	request.request_completed.connect(func(code: int, status: int, _headers: PackedStringArray, body: PackedByteArray):
		if active != request: return
		request = null
		active.queue_free()
		var data: Variant = JSON.parse_string(body.get_string_from_utf8()) if code == HTTPRequest.RESULT_SUCCESS and status == 200 else null
		if not data is Dictionary or data.get("worldId") != world.get("id") or not data.get("places") is Array:
			result.text = "暂时无法读取路线，可重新测路。"
			return
		if data.get("mapRevision") != land_key:
			result.text = "地图已经变化，请在新地图到达后重新测路。"
			return
		_choices(origin,data.places,data.fromId)
		_choices(destination,data.places,data.toId)
		measured = data
		if focus_start and origin.selected >= 0:
			var start: Dictionary = origin.get_selected_metadata().at
			focus = Vector2i(int(start.x), int(start.y))
			zoom.select(2)
			_describe()
		var minute := int(data.minute)
		var stamp := "第%d日 %02d:%02d" % [floori(minute/1440.0)+1,floori(posmod(minute,1440)/60.0),posmod(minute,60)]
		var key := str(data.fromId) + "|" + str(data.toId)
		if not data.has("steps"):
			result.text = stamp + " · " + str(data.reason)
		else:
			result.text = "%s · 步行 %d 格，其中铺装路 %d 格、桥面 %d 格。" % [stamp,int(data.steps),int(data.road),int(data.bridge)]
			if previous.has(key):
				var diff := int(data.steps) - int(previous[key])
				if diff != 0: result.text += " 比上次实测" + ("多" if diff>0 else "少") + str(absi(diff)) + "格。"
			if data.crossings.size()>0: result.text += " 途经" + "、".join(data.crossings) + "。"
			previous[key] = int(data.steps)
		sheet.queue_redraw()
	)
	if request.request(url) != OK:
		_cancel()
		result.text = "连接中断，可重新测路。"

func _map_changed() -> void:
	sites = Layers.collect(world,overlay.selected)
	_describe()
	sheet.queue_redraw()

func _contains(d: Dictionary, tile: Vector2i) -> bool:
	if d.get("footprint") is Array:
		for p: Dictionary in d.footprint:
			if int(p.x) == tile.x and int(p.y) == tile.y: return true
		return false
	return absi(tile.x-int(d.at.x))+absi(tile.y-int(d.at.y)) <= int(d.radius)

func _describe() -> void:
	var notes := PackedStringArray()
	for s: Dictionary in sites:
		if s.box.has_point(focus): notes.append(str(s.title) + " · " + str(s.note))
	if overlay.selected == 3:
		for d: Dictionary in world.get("frontierHazards",{}).get("disasters",[]):
			if d.phase != "ended" and _contains(d,focus):
				notes.append(("洪水" if d.kind == "flashFlood" else "风暴") + ("预警" if d.phase == "warning" else "发生中"))
	if notes.is_empty():
		notes.append(["点击地图查看格坐标","此格没有登记的建设用地或在建工程","此格没有农田或井泉登记","此格没有生效的灾情或预警"][overlay.selected])
	legend.text = "（%d, %d）　%s" % [focus.x,focus.y,"　".join(notes)]

func _map_input(event: InputEvent) -> void:
	if not event is InputEventMouseButton or not event.pressed or not frame.has_point(event.position): return
	var fraction: Vector2 = (event.position-frame.position)/frame.size
	var tile := view.position + Vector2i((fraction*Vector2(view.size)).floor())
	if event.button_index == MOUSE_BUTTON_LEFT: focus = tile
	elif event.button_index == MOUSE_BUTTON_WHEEL_UP or event.button_index == MOUSE_BUTTON_WHEEL_DOWN:
		focus = tile
		zoom.select(clampi(zoom.selected+(1 if event.button_index == MOUSE_BUTTON_WHEEL_UP else -1),0,2))
	else: return
	_describe()
	sheet.queue_redraw()
	sheet.accept_event()

func _pixel(tile: Vector2) -> Vector2:
	return frame.position + (tile-Vector2(view.position))*frame.size/Vector2(view.size)

func _box(tiles: Rect2i, tint: Color) -> void:
	var overlap := tiles.intersection(view)
	if not overlap.has_area(): return
	var pixels := Rect2(_pixel(Vector2(overlap.position)),Vector2(overlap.size)*frame.size/Vector2(view.size))
	sheet.draw_rect(pixels,tint)
	if pixels.size.x >= 4 and pixels.size.y >= 4: sheet.draw_rect(pixels,tint.darkened(.28),false,1.0)

func _draw_map() -> void:
	if land == null or sheet.size.x < 1 or sheet.size.y < 1: return
	var extent := Vector2i(land.get_size())
	var span := extent if zoom.selected == 0 else Vector2i(100,75) if zoom.selected == 1 else Vector2i(38,28)
	span = span.min(extent)
	var top := (focus - span/2).max(Vector2i.ZERO).min(extent-span)
	view = Rect2i(top,span)
	var factor := minf(sheet.size.x/span.x,sheet.size.y/span.y)
	frame = Rect2((sheet.size-Vector2(span)*factor)*0.5,Vector2(span)*factor)
	sheet.draw_texture_rect_region(land,frame,Rect2(view))
	for b: Dictionary in world.get("buildings",[]):
		_box(Rect2i(int(b.at.x),int(b.at.y),int(b.width),int(b.height)),Color("#934b36"))
	for s: Dictionary in sites: _box(s.box,s.color)
	if overlay.selected == 3:
		for d: Dictionary in world.get("frontierHazards",{}).get("disasters",[]):
			if d.phase == "ended": continue
			var tint := Color("#dcaa4b99") if d.phase == "warning" else Color("#bc513d99")
			if d.get("footprint") is Array:
				for p: Dictionary in d.footprint: _box(Rect2i(int(p.x),int(p.y),1,1),tint)
			else:
				var radius := int(d.radius)
				for y in range(maxi(view.position.y,int(d.at.y)-radius),mini(view.end.y,int(d.at.y)+radius+1)):
					var dx := radius-absi(y-int(d.at.y))
					_box(Rect2i(int(d.at.x)-dx,y,2*dx+1,1),tint)
	var turns: Array = measured.get("turns",[])
	for i in range(1,turns.size()):
		var start := Vector2i(int(turns[i-1].x),int(turns[i-1].y))
		var end := Vector2i(int(turns[i].x),int(turns[i].y))
		var box := Rect2i(start.min(end),start.max(end)-start.min(end)+Vector2i.ONE)
		if not box.intersects(view): continue
		var a := _pixel(Vector2(start.clamp(view.position,view.end-Vector2i.ONE))+Vector2(0.5,0.5))
		var b := _pixel(Vector2(end.clamp(view.position,view.end-Vector2i.ONE))+Vector2(0.5,0.5))
		sheet.draw_line(a,b,Color("#fff5d8"),5.0,true)
		sheet.draw_line(a,b,Color("#75442d"),2.5,true)
	for option in [origin,destination]:
		if option.selected < 0: continue
		var at: Dictionary = option.get_selected_metadata().at
		var tile := Vector2i(int(at.x),int(at.y))
		if not view.has_point(tile): continue
		var point := _pixel(Vector2(tile)+Vector2(0.5,0.5))
		if option == origin: sheet.draw_circle(point,5,Color("#284c3b"))
		else: sheet.draw_rect(Rect2(point-Vector2(4,4),Vector2(8,8)),Color("#ad3f31"))
	if view.has_point(focus) and zoom.selected > 0:
		var point := _pixel(Vector2(focus)+Vector2(0.5,0.5))
		sheet.draw_arc(point,maxf(5.0,factor*.6),0,TAU,20,Color.WHITE,2.0,true)
