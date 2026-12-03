extends PanelContainer

signal locate_requested(entity: String)
const Art = preload("res://valley_interface_style.gd")
var entries := {}
var world_id := ""
var endpoint := ""
var entity := ""
var choice := OptionButton.new()
var info := RichTextLabel.new()
var history := RichTextLabel.new()
var older := Button.new()
var refresh := Button.new()
var locate_button := Button.new()
var cursor := ""
var request: HTTPRequest
var list_signature := -1

func _ready() -> void:
	name = "AnimalArchive"
	set_anchors_and_offsets_preset(Control.PRESET_TOP_RIGHT)
	offset_left=-405
	offset_right=-20
	offset_top=94
	offset_bottom=528
	add_theme_stylebox_override("panel",Art.leaf(Vector4(12,10,12,10)))
	var column:=VBoxContainer.new()
	add_child(column)
	var header:=HBoxContainer.new()
	column.add_child(header)
	var title:=Label.new()
	title.text="动物与水域"
	title.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	header.add_child(title)
	var close_button:=Button.new()
	close_button.text="关闭"
	header.add_child(close_button)
	close_button.pressed.connect(dismiss)
	choice.fit_to_longest_item=false
	column.add_child(choice)
	choice.item_selected.connect(func(index:int):open(str(choice.get_item_metadata(index))))
	for box in [info,history]:
		box.bbcode_enabled=false
		box.size_flags_vertical=Control.SIZE_EXPAND_FILL
		box.scroll_active=true
		box.selection_enabled=true
		column.add_child(box)
	var nav:=HBoxContainer.new()
	column.add_child(nav)
	for b in [locate_button,refresh,older]:nav.add_child(b)
	locate_button.text="定位"
	refresh.text="最近记录"
	older.text="更早记录"
	locate_button.pressed.connect(func(): locate_requested.emit(entity))
	refresh.pressed.connect(func(): load_history(""))
	older.pressed.connect(func(): load_history(cursor))
	hide()

func sync(records:Dictionary,world:String,url:String) -> void:
	if world!=world_id or url!=endpoint:
		dismiss()
		list_signature=-1
	world_id=world
	endpoint=url
	entries=records
	if not visible:return
	if not entries.has(entity):
		dismiss()
		return
	_catalog()
	_details()

func _catalog() -> void:
	var keys:=entries.keys()
	var sig:=hash(keys)
	if sig!=list_signature:
		choice.clear()
		for id in keys:
			var e:Dictionary=entries[id]
			choice.add_item(str(e.group)+" · "+str(e.name)+" · "+str(id))
			choice.set_item_metadata(choice.item_count-1,id)
		list_signature=sig
	var index:=keys.find(entity)
	if index>=0:choice.select(index)

func _details() -> void:
	var e:Dictionary=entries[entity]
	info.text=str(e.detail)
	locate_button.disabled=not e.show and not e.has("area_at")
	refresh.visible=e.has("archive")
	older.visible=refresh.visible
	history.visible=refresh.visible

func open(id:String) -> void:
	if not entries.has(id):return
	cancel_request()
	show()
	entity=id
	_catalog()
	_details()
	history.text=""
	cursor=""
	if entries[id].has("archive"):load_history("")

func dismiss() -> void:
	cancel_request()
	entity=""
	cursor=""
	hide()

func cancel_request() -> void:
	if is_instance_valid(request):
		request.cancel_request()
		request.queue_free()
	request=null

func load_history(page:String) -> void:
	if entity.is_empty() or world_id.is_empty():return
	cancel_request()
	request=HTTPRequest.new()
	request.accept_gzip=not OS.has_feature("web")
	request.timeout=8
	request.body_size_limit=512*1024
	add_child(request)
	var owner:=request
	var archive_id := str(entries[entity].archive) if entries[entity].get("archive") is String else entity
	request.request_completed.connect(func(result:int,code:int,_headers:PackedStringArray,body:PackedByteArray):
		if owner!=request:return
		request=null
		owner.queue_free()
		refresh.disabled=false
		if result!=HTTPRequest.RESULT_SUCCESS or code!=200:
			history.text="动物年表读取失败，可重新读取。"
			return
		var data:Variant=JSON.parse_string(body.get_string_from_utf8())
		if not data is Dictionary or data.get("worldId")!=world_id or not data.get("events") is Array:
			history.text="年表与当前世界不一致。"
			return
		var lines:=PackedStringArray()
		for ev in data.events:
			if ev is Dictionary and ev.get("animalIds") is Array and archive_id in ev.animalIds and ev.get("text") is String:
				var minute:=int(ev.at)
				lines.append("第%d日 %02d:%02d  %s" % [1+floori(minute/1440.0),floori((minute%1440)/60.0),minute%60,ev.reading.description if ev.get("reading") is Dictionary else ev.text])
		history.text="尚无带此身份的年表事件。" if lines.is_empty() else "\n\n".join(lines)
		cursor=data.nextCursor if data.get("nextCursor") is String else ""
		older.disabled=cursor.is_empty()
	)
	refresh.disabled=true
	older.disabled=true
	history.text="读取动物年表…"
	var url:=endpoint+"/ai-town/api/history/page?animal="+archive_id.uri_encode()+"&limit=12&world="+world_id.uri_encode()
	if not page.is_empty():url+="&cursor="+page.uri_encode()
	if request.request(url)!=OK:
		cancel_request()
		refresh.disabled=false
		history.text="暂时无法连接动物年表。"
