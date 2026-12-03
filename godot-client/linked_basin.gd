extends PopupPanel
## A separate observer camera on the linked world's continuous terrain.
const View = preload("res://valley_3d.gd")
const Data = preload("res://basin_catalog.tres")
const Art = preload("res://valley_interface_style.gd")
const ORIGIN := Vector2i(344,208)
const GATE := Vector2i(365,241)
const QUARRY := Vector2i(412,143)
const FIELD := Vector2i(366,244)
const FIELD_ID := "mvp-basin:south-field@1"
const FIELD_ACTIONS := {"inspect":"勘田","claim":"申请耕作权","sow":"播种","irrigate":"浇灌","reap":"收成"}
const CABIN_DOOR := Vector2i(362,249)
const CABIN_AREA := Rect2i(360,246,4,3)
const CABIN_ACTIONS := {"annex":"扩建西寝间","household":"全户同行入住","inspect":"勘看宅地","claim":"登记宅地","foundation":"做地基","frame":"搭梁上顶","move":"搬入西坡小屋","decline":"保留原住址","sleep":"回新屋就寝"}
const EXTENT := Vector2i(640,480)
const CODE := {"g":"grass","w":"water","c":"cliff","s":"sand"}
var view: View
var screen: SubViewportContainer
var status: Label
var travelers: Label
var traveler_cells: Array[Vector2i] = []
var quarry_button: Button
var quarry_details := ""
var quarry_book := ""
var field_button: Button
var field_details := ""
var cabin_button: Button
var cabin_deed: AcceptDialog
var cabin_text: RichTextLabel
var field_book := ""
var cabin_book := ""
var open_parcel := "cabin"
var cabin_built := false
var watch_button: Button
var catalog: Dictionary
var tiles: Array = []
var navigation := AStarGrid2D.new()
var overlays: Dictionary = {}
var observer := GATE
var marker: MeshInstance3D
var path: Array[Vector2i] = []
var step_time := 0.0
var last_terrain: Array = []
var world_id := ""
var last_revision := -1
var initialized := false
var message := ""

static func compatible(local: Dictionary) -> bool:
	var record: Variant = local.get("mvpBasin")
	return record is Dictionary and record.get("version") == 1 and record.get("catalog") == Data.get_meta("digest") and local.get("map",{}).get("width") == 48 and local.map.get("height") == 36

static func is_field_journal_site(site: Variant) -> bool:
	if not site is Dictionary or site.get("kind") != "linkedBasinField" or site.get("version") != 1: return false
	var at: Variant = site.get("at")
	return at is Dictionary and at.get("x") == FIELD.x and at.get("y") == FIELD.y

func _ready() -> void:
	wrap_controls = false
	theme = get_parent().theme.duplicate()
	theme.set_stylebox("panel","PopupPanel",Art.leaf(Vector4(12,10,12,10)))
	var stack := VBoxContainer.new()
	add_child(stack)
	var bar := HBoxContainer.new()
	stack.add_child(bar)
	var title_label := Label.new()
	title_label.text = "溪岚谷  ·  南口踏查"
	title_label.add_theme_font_size_override("font_size",21)
	title_label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	bar.add_child(title_label)
	quarry_button = _button(bar,"东北矿口",_open_quarry)
	quarry_button.hide()
	field_button = _button(bar,"南口田契",func(): _open_parcel("field"))
	field_button.hide()
	cabin_button = _button(bar,"西坡宅契",_open_deed)
	cabin_button.hide()
	cabin_deed = AcceptDialog.new()
	cabin_deed.title = "南口西坡 · 宅契与营造记录"
	add_child(cabin_deed)
	cabin_text = RichTextLabel.new()
	cabin_text.custom_minimum_size = Vector2(342,220)
	cabin_text.selection_enabled = true
	cabin_deed.add_child(cabin_text)
	watch_button = _button(bar,"看巡行居民",func():
		if not traveler_cells.is_empty(): view.frame_point(traveler_cells[0].x,traveler_cells[0].y)
	)
	_button(bar,"近看",func(): view.zoom(.72))
	_button(bar,"远看",func(): view.zoom(1.55))
	_button(bar,"回南口",func(): observe(GATE))
	_button(bar,"合上",hide)
	screen = SubViewportContainer.new()
	screen.stretch = true
	screen.size_flags_vertical = Control.SIZE_EXPAND_FILL
	screen.focus_mode = Control.FOCUS_ALL
	screen.accessibility_name = "溪岚谷踏查，方向键步行，点地面寻路"
	stack.add_child(screen)
	var viewport := SubViewport.new()
	viewport.own_world_3d = true
	screen.add_child(viewport)
	view = View.new()
	viewport.add_child(view)
	marker = MeshInstance3D.new()
	var pin := CylinderMesh.new()
	pin.height = .07
	pin.top_radius = .45
	pin.bottom_radius = .45
	var material := StandardMaterial3D.new()
	material.albedo_color = Color("cb6541")
	pin.material = material
	marker.mesh = pin
	view.add_child(marker)
	screen.gui_input.connect(_map_input)
	status = Label.new()
	status.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	status.add_theme_font_size_override("font_size",15)
	stack.add_child(status)
	travelers = Label.new()
	travelers.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	stack.add_child(travelers)
	catalog = JSON.parse_string(Marshalls.base64_to_raw(Data.get_meta("atlas")).decompress_dynamic(2*1024*1024,FileAccess.COMPRESSION_GZIP).get_string_from_utf8())
	navigation.region = Rect2i(Vector2i.ZERO,EXTENT)
	navigation.diagonal_mode = AStarGrid2D.DIAGONAL_MODE_NEVER
	navigation.default_estimate_heuristic = AStarGrid2D.HEURISTIC_MANHATTAN
	navigation.default_compute_heuristic = AStarGrid2D.HEURISTIC_MANHATTAN
	navigation.update()
	tiles.resize(EXTENT.x*EXTENT.y)
	var raw: String = catalog.tiles
	for i in tiles.size():
		tiles[i] = CODE[raw[i]]
		if tiles[i] in ["cliff","water"]: navigation.set_point_solid(Vector2i(i%EXTENT.x,i/EXTENT.x),true)
	for r in catalog.resources:
		if r.kind in ["tree","rock"]: navigation.set_point_solid(Vector2i(r.at.x,r.at.y),true)
	popup_hide.connect(func(): path.clear(); set_process(false); view.set_process(false))

func _button(parent: HBoxContainer,caption: String,action: Callable) -> Button:
	var button := Button.new()
	button.text = caption
	button.pressed.connect(action)
	parent.add_child(button)
	return button

static func project(p: Dictionary) -> Dictionary:
	return {"x":p.x+ORIGIN.x,"y":p.y+ORIGIN.y}

func _open_quarry() -> void:
	open_parcel="quarry"
	observe(QUARRY)
	cabin_deed.title="东北矿口 · 勘采记录"
	cabin_text.text=quarry_book
	cabin_deed.popup_centered(Vector2i(440,300))

func _open_deed() -> void:
	_open_parcel("cabin")

func _open_parcel(parcel: String) -> void:
	open_parcel=parcel
	observe(FIELD if parcel=="field" else CABIN_DOOR)
	cabin_deed.title="南口东畦 · 田契与收成" if parcel=="field" else "南口西坡 · 宅契与营造记录"
	cabin_text.text=field_book if parcel=="field" else cabin_book
	cabin_deed.popup_centered(Vector2i(440,300))

func _right_lines(local: Dictionary, parcel: String) -> PackedStringArray:
	var names := {}
	for person in local.residents: names[person.id]=person.name
	var lines := PackedStringArray()
	var deeds: Dictionary=local.mvpBasin.get("deeds",{})
	for c in deeds.get("changes",[]):
		if c.parcel==parcel: lines.append("第 %s 分钟　%s → %s　%s" % [c.at,names.get(c.from,c.from),names.get(c.to,c.to),"实地继承" if c.mode=="inherit" else "双方让受"])
	for a in deeds.get("successions",[]):
		if a.parcel!=parcel: continue
		var status: String={"open":"待各人签署或受领人登记","registered":"指定人已到场登记","refused":"已拒绝","expired":"原件失效"}.get(a.status,"")
		lines.append("共同承继　%s → %s　%s" % [names.get(a.deceased,a.deceased),names.get(a.recipient,a.recipient),status])
		for id in a.heirs:
			var sign_at = a.signatures.get(id)
			var person: String = str(names.get(id,id))
			if sign_at is Dictionary: lines.append("%s　实地签于 %s 分钟，死亡证据 %s" % [person,sign_at.at,sign_at.deathEvent])
			elif a.get("refusedBy")==id: lines.append(person+"　本人拒绝")
			elif a.readers.has(id): lines.append(person+"　已读，尚未同意")
			else: lines.append(person+"　尚未到场阅约")
		if a.get("refusedBy") is String: lines.append("拒绝或撤回者　"+str(names.get(a.refusedBy,a.refusedBy)))
	for o in deeds.get("offers",[]):
		if o.parcel==parcel and o.status!="accepted":
			var state: String={"open":"待本人查阅或决定","refused":"受让人拒绝","withdrawn":"已撤回","expired":"已失效"}.get(o.status,"")
			if o.status=="open" and int(local.minute)>=int(o.ends): state="已过期"
			lines.append("第 %s 分钟　%s 让给 %s　%s" % [o.posted,names.get(o.from,o.from),names.get(o.to,o.to),state])
	return lines

func _cabin_record(local: Dictionary, home: Dictionary) -> void:
	var names := {}
	for person in local.residents: names[person.id] = str(person.name)
	var lines := PackedStringArray(["南口西坡　门 (362,249)　宅地 4 × 3","从南口踏上干道，南行六格，西行三格。"])
	if home.get("grantedAt") != null: lines.append("首登世界第 %s 分钟　现权利人 %s" % [home.grantedAt,names.get(home.ownerId,home.ownerId)])
	else: lines.append("已有现场勘地记录，尚未授予用地。")
	for stage in home.get("work",[]):
		lines.append("%s　%s　木材 %d　石料 %d　实际工时 %s 分钟" % ["地基" if stage.stage=="foundation" else "梁架、屋顶与床",names.get(stage.actorId,stage.actorId),stage.materials.get("wood",0),stage.materials.get("stone",0),stage.minutes])
	if home.get("deliveredAt")!=null: lines.append("房屋交付　世界第 %s 分钟　可住一人" % home.deliveredAt)
	var annex: Variant = home.get("annex")
	if annex is Dictionary:
		lines.append("西寝间　%s　实投 %s 木、%s 石　%s / 45 分钟" % [names.get(annex.actorId,annex.actorId),annex.materials.get("wood",0),annex.materials.get("stone",0),annex.worked])
		if annex.get("completed")!=null: lines.append("现宅 6 × 3　已交付三张独立床，门口沿原路。")
	for a in home.get("households",[]):
		var state: String={"open":"待逐人同意或南口会合","travel":"沿原路同行","arrived":"全户已到，各自取得床位","refused":"已拒绝或撤回","failed":"未能合迁"}.get(a.status,"")
		lines.append("全户合迁　"+state)
		for m in a.members:
			var signed := "待本人签署" if m.get("signed")==null else "亲自同意于第 %s 分钟" % m.signed
			lines.append("%s　第 %d 床　%s" % [names.get(m.id,m.id),int(m.bed)+1,signed])
			for id in m.get("guardians",[]): lines.append("在册监护人　"+str(names.get(id,id)))
		if a.get("reason") is String: lines.append(a.reason)
	if home.get("declinedAt")!=null: lines.append("保留原住址　世界第 %s 分钟" % home.declinedAt)
	var move: Variant = home.get("move")
	if move is Dictionary:
		var old := str(move.oldHomeId)
		for item in local.buildings:
			if item.id==move.oldHomeId: old=str(item.name)
		lines.append("入住　%s　原住 %s　迁入时间 %s" % [names.get(move.residentId,move.residentId),old,move.at])
	for event in local.get("events",[]):
		if event.get("basinHome") is Dictionary or event.get("basinFamily") is Dictionary: lines.append("第 %s 分钟　%s" % [event.at,event.text])
	for move_record in home.get("pastMoves",[]): lines.append("原住户　%s　迁入第 %s 分钟" % [names.get(move_record.residentId,move_record.residentId),move_record.at])
	lines.append_array(_right_lines(local,"cabin"))
	cabin_book = "\n".join(lines)
	if open_parcel=="cabin": cabin_text.text=cabin_book

func _project_collection(collection: Array) -> Array:
	var out := []
	for object in collection:
		var copy: Dictionary = object.duplicate(false)
		copy.at = project(object.at)
		if object.get("door") is Dictionary: copy.door = project(object.door)
		out.append(copy)
	return out

func present(local: Dictionary,area: Vector2i) -> void:
	if not compatible(local): return
	var extent := Vector2i(1030,740).min(Vector2i(Vector2(area)*.94))
	min_size = extent
	max_size = extent
	popup(Rect2i((area-extent)/2,extent))
	set_process(true)
	view.set_process(true)
	update_world(local)
	screen.grab_focus()

func update_world(local: Dictionary) -> void:
	if not visible: return
	if not compatible(local) or not world_id.is_empty() and local.id != world_id:
		hide()
		return
	if last_revision == int(local.revision): return
	world_id = local.id
	last_revision = int(local.revision)
	var terrain_changed: bool = last_terrain != local.map.tiles
	if terrain_changed:
		last_terrain = local.map.tiles.duplicate()
		for i in last_terrain.size():
			var p := ORIGIN + Vector2i(i%48,i/48)
			tiles[p.y*EXTENT.x+p.x] = last_terrain[i]
	var solids := {}
	for r in local.resources:
		if r.kind in ["rock","tree"] and r.amount > 0: solids[ORIGIN+Vector2i(r.at.x,r.at.y)] = true
	for b in local.buildings:
		for y in int(b.height):
			for x in int(b.width): solids[ORIGIN+Vector2i(int(b.at.x)+x,int(b.at.y)+y)] = true
	if terrain_changed or solids != overlays:
		overlays = solids
		for i in last_terrain.size():
			var p := ORIGIN + Vector2i(i%48,i/48)
			navigation.set_point_solid(p,last_terrain[i] in ["water","cliff"] or solids.has(p))
		for p in path:
			if navigation.is_point_solid(p):
				path.clear()
				message = "通路发生变化，请重新选点"
				break
	var presented := local.duplicate(false)
	presented.basinObserverView = true
	presented.mapRevision = "basin:"+str(hash(last_terrain))
	presented.map = {"width":EXTENT.x,"height":EXTENT.y,"tiles":tiles,"settlement":project(local.map.entrance),"entrance":project(local.map.entrance)}
	var wood: Dictionary = local.mvpBasin.get("wood",{})
	var quarry: Dictionary = local.mvpBasin.get("quarry",{})
	quarry_button.visible = not quarry.get("seen",{}).is_empty()
	quarry_details = ""
	if quarry_button.visible:
		var readings := PackedStringArray(["东北矿口（412,143）　岩层剩 %d / 8 份　南口步程 151 格" % int(quarry.remaining)])
		for tool in quarry.tools:
			var worker = local.residents.filter(func(p): return p.id==tool.owner)
			readings.append("%s的采石锤余 %d 份" % [worker[0].name if not worker.is_empty() else "原作工人",int(tool.uses)])
		quarry_details=readings[0]
		for receipt in quarry.receipts:
			var worker = local.residents.filter(func(p): return p.id==receipt.owner)
			readings.append("第 %s 分钟　%s实采 %d 份，岩层余 %d 份" % [receipt.at,worker[0].name if not worker.is_empty() else "原作工人",int(receipt.quantity),int(receipt.remaining)])
		quarry_book="\n".join(readings)
		if open_parcel=="quarry": cabin_text.text=quarry_book
		quarry_button.tooltip_text=quarry_details
	var home: Dictionary = local.mvpBasin.get("house",{})
	cabin_button.visible = not home.get("seen",{}).is_empty()
	if cabin_button.visible: _cabin_record(local,home)
	cabin_built = home.get("building") is Dictionary
	var used: bool = not home.get("work",[]).is_empty()
	var area := Rect2i(358,246,6,3) if home.get("annex") is Dictionary else CABIN_AREA
	for y in range(area.position.y,area.end.y):
		for x in range(area.position.x,area.end.x): navigation.set_point_solid(Vector2i(x,y),used)
	if used and path.any(func(p): return area.has_point(p)):
		path.clear()
		message = "西坡宅地已经动工，请从宅门绕行"
	presented.resources = catalog.resources + _project_collection(local.resources)
	if not quarry.is_empty():
		for i in catalog.resources.size():
			if presented.resources[i].id=="rock-412-142":
				var seam: Dictionary = presented.resources[i].duplicate(false)
				seam.amount = quarry.remaining
				presented.resources[i] = seam
				break
	if not wood.is_empty():
		for i in catalog.resources.size():
			if presented.resources[i].id=="tree-370-260":
				var stock: Dictionary = presented.resources[i].duplicate(false)
				stock.amount = wood.amount
				presented.resources[i] = stock
				navigation.set_point_solid(Vector2i(stock.at.x,stock.at.y),int(stock.amount)>0)
				break
	var lines := PackedStringArray()
	traveler_cells.clear()
	for k in ["buildings","graves","plots","residents"]: presented[k] = _project_collection(local.get(k,[]))
	if cabin_built: presented.buildings.append(home.building)
	var farm: Dictionary = local.mvpBasin.get("farm",{})
	field_details = ""
	field_button.visible = not farm.get("seen",{}).is_empty()
	if field_button.visible:
		var holder := "尚无人持权"
		for person in presented.residents:
			if person.id == farm.ownerId: holder = "耕作权 · "+str(person.name)
		var state := "当前空畦"
		if farm.crop is Dictionary:
			var required: int = int(local.definitions[farm.crop.definition].data.growthDays)
			state = "芜菁成熟" if int(farm.crop.growth)>=required else "芜菁生长 %d/%d 有效日" % [farm.crop.growth,required]
			state += " · 今日已浇" if int(farm.crop.wateredDay)==floori(float(local.minute)/1440.0) else " · 今日未浇"
		field_details = "南口东畦　%s　%s　历次实收 %d 份芜菁" % [holder,state,farm.harvested]
		var rights := _right_lines(local,"field")
		field_book=field_details+"\n"+"\n".join(rights)
		if open_parcel=="field": cabin_text.text=field_book
		if not rights.is_empty(): field_details += "　最近登记："+rights[-1]
		field_button.tooltip_text = field_details+"\n"+"\n".join(rights)
		presented.plots.append({"id":FIELD_ID,"at":{"x":FIELD.x,"y":FIELD.y},"ownerId":farm.ownerId,"crop":farm.crop,"landName":"南口东畦"})
	# Room positions stay in their own coordinate system. Only active outdoor path positions move.
	for person in presented.residents:
		var cabin_trip: Variant = home.get("trips",{}).get(person.id)
		var mine_trip: Variant = quarry.get("trips",{}).get(person.id)
		var trip: Variant = mine_trip if mine_trip is Dictionary else cabin_trip if cabin_trip is Dictionary else farm.get("trips",{}).get(person.id,wood.get("trips",{}).get(person.id))
		if trip is Dictionary and person.status=="alive":
			person.at=trip.at
			person.basinObserverPosition=true
			traveler_cells.append(Vector2i(trip.at.x,trip.at.y))
			if person.get("activity") is Dictionary and person.activity.action.get("type")=="basinDeed":
				lines.append("%s · 地界办理权契 (%d,%d)" % [person.name,trip.at.x,trip.at.y])
			elif mine_trip is Dictionary:
				lines.append("%s · 东北矿口%s (%d,%d) · 随身石料 %d" % [person.name,"踏查" if trip.operation=="survey" else "采石往返",trip.at.x,trip.at.y,int(person.inventory.get("stone",0))])
			elif cabin_trip is Dictionary:
				lines.append("%s · %s (%d,%d)" % [person.name,CABIN_ACTIONS.get(trip.operation,"前往西坡"),trip.at.x,trip.at.y])
			elif FIELD_ACTIONS.has(trip.operation):
				lines.append("%s · %s (%d,%d) · 随身芜菁 %d" % [person.name,FIELD_ACTIONS[trip.operation],trip.at.x,trip.at.y,int(person.inventory.get("turnip",0))])
			else:
				lines.append("%s · %s (%d,%d) · 随身木材 %d" % [person.name,("勘察" if trip.operation=="survey" else "采木往返"),trip.at.x,trip.at.y,int(person.inventory.get("wood",0))])
		if person.get("activity") is Dictionary and not person.get("inside"):
			var activity: Dictionary = person.activity.duplicate(false)
			if activity.get("target") is Dictionary: activity.target = project(activity.target)
			if activity.get("path") is Array: activity.path = activity.path.map(func(p):return project(p))
			person.activity = activity
	travelers.text = "　".join(lines)
	travelers.tooltip_text = travelers.text
	travelers.visible = not lines.is_empty()
	watch_button.visible = not lines.is_empty()
	if local.get("valleySpiritBody") is Dictionary:
		var body: Dictionary = local.valleySpiritBody.duplicate(true)
		for k in ["at","target","shrineAt"]: body[k] = project(body[k])
		if body.get("lastMiracle") is Dictionary: body.lastMiracle.at = project(body.lastMiracle.at)
		presented.valleySpiritBody = body
	view.show_world(presented,"",false)
	if not initialized:
		initialized = true
		view.center(presented,true)
		observe(GATE)
	_status()

func observe(at: Vector2i) -> void:
	path.clear()
	observer = at
	message = ""
	_follow()
	_status()

func _follow() -> void:
	marker.position = Vector3(observer.x,.08,observer.y)
	view.fit_view = false
	view.focus = Vector3(observer.x,.7,observer.y)

func route_to(at: Vector2i) -> void:
	path.clear()
	if not navigation.region.has_point(at) or navigation.is_point_solid(at) or navigation.is_point_solid(observer):
		message = "地形或设施挡住此格"
	else:
		path = navigation.get_id_path(observer,at)
		if path.is_empty(): message = "当前没有陆路相通"
		else:
			path.pop_front()
			message = ""
	_status()

func _status() -> void:
	var local_text := ""
	var p := observer-ORIGIN
	if Rect2i(0,0,48,36).has_point(p): local_text = "  ·  旧谷 (%d,%d)" % [p.x,p.y]
	status.text = "踏查位置 (%d,%d)%s　%s" % [observer.x,observer.y,local_text,message if not message.is_empty() else ("剩余 %d 格" % path.size() if not path.is_empty() else "点地面沿陆路前往，方向键逐格，滚轮缩放")]
	if observer==QUARRY and not quarry_details.is_empty() and path.is_empty() and message.is_empty(): status.text = quarry_details
	if observer==FIELD and not field_details.is_empty() and path.is_empty() and message.is_empty(): status.text = "(366,244)　"+field_details
	status.tooltip_text = status.text

func _map_input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed:
		var directions := {KEY_UP:Vector2i.UP,KEY_DOWN:Vector2i.DOWN,KEY_LEFT:Vector2i.LEFT,KEY_RIGHT:Vector2i.RIGHT}
		if not directions.has(event.keycode): return
		var at := observer+Vector2i(directions[event.keycode])
		if navigation.region.has_point(at) and not navigation.is_point_solid(at): observe(at)
		else:
			message = "此格不可步行"
			_status()
	elif event is InputEventMouseButton and event.pressed:
		if event.button_index == MOUSE_BUTTON_WHEEL_UP: view.zoom(.75)
		elif event.button_index == MOUSE_BUTTON_WHEEL_DOWN: view.zoom(1.35)
		elif event.button_index == MOUSE_BUTTON_LEFT:
			screen.grab_focus()
			var hit: Variant = Plane(Vector3.UP,0).intersects_ray(view.camera.project_ray_origin(event.position),view.camera.project_ray_normal(event.position))
			if hit is Vector3:
				var cell := Vector2i(roundi(hit.x),roundi(hit.z))
				if cabin_built and (CABIN_AREA.has_point(cell) or cell==CABIN_DOOR): _open_deed()
				else: route_to(cell)
		else: return
	else: return
	screen.accept_event()

func _process(delta: float) -> void:
	if path.is_empty(): return
	step_time += minf(delta,.2)*24
	while step_time >= 1 and not path.is_empty():
		step_time -= 1
		observer = path.pop_front()
		_follow()
	if path.is_empty(): step_time=0
	_status()
