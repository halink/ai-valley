extends Node3D

const Valley3D = preload("res://valley_3d.gd")
const ValleyAudio = preload("res://valley_audio.gd")
const EnvironmentPreview = preload("res://environment_preview.gd")
const ObserverHud = preload("res://observer_hud.gd")
const JournalRecords = preload("res://journal_records.gd")
const Snapshot = preload("res://snapshot.gd")
const SeedObservation = preload("res://seed_observation.gd")
const MealObservation = preload("res://meal_observation.gd")
const AgricultureObservation = preload("res://agriculture_observation.gd")
const PreservationObservation = preload("res://preservation_observation.gd")
const ValleySpirit = preload("res://valley_spirit.gd")
const ValleySpiritArchive = preload("res://valley_spirit_archive.gd")
const SoilObservation = preload("res://soil_observation.gd")
const GardenObservation = preload("res://garden_observation.gd")
const MovementFeed = preload("res://completed_movement.gd")
const ResidentMovement = preload("res://resident_movement.gd")
const JOURNAL_CATEGORIES := ["all", "cooking", "work", "social", "life", "routine"]
const JOURNAL_PAGE_BYTES := 1048576
const JOURNAL_LAST_POSSIBLE_DAY := 6254999482460

var valley: Valley3D
var audio: ValleyAudio
const FaunaPanel = preload("res://frontier_fauna_panel.gd")
var fauna_panel: FaunaPanel
var hud: ObserverHud
var movement_feed := MovementFeed.new()
var resident_movement := ResidentMovement.new()
var http: HTTPRequest
var journal_request: HTTPRequest
var timer: Timer
var world: Dictionary = {}
var environment_preview: Dictionary = {}
var soil_observation: Dictionary = {}
var agriculture_observation: Dictionary = {}
var frontier_supplies: Dictionary = {}
var preservation_observation: Dictionary = {}
var resident_weather: Dictionary = {}
var meal_observation: Variant
var valley_spirit_snapshot: Dictionary = {}
var spirit_archive_context: Dictionary = {}
var spirit_archive_request: HTTPRequest
# One ephemeral query, only while the player has opened the almanac.
const ALMANAC_POLL_MS := 2000
const ALMANAC_FRESH_MS := 4000
var spirit_almanac_open := false
var spirit_almanac_request: HTTPRequest
var spirit_almanac_next := 0
var spirit_almanac_fresh_until := 0
var spirit_dialogue_context: Dictionary = {}
var spirit_dialogue_request: HTTPRequest
var spirit_dialogue_recovery: Dictionary = {}
var relationship_history: Variant
var selected_resident := ""
var selected_building := ""
var selected_plot := ""
var selected_resource := ""
var selected_spirit := false
var selected_shrine := false
var dialogue_focus_id := ""
var last_miracle_event_id := ""
var spirit_pane_open := false
var spirit_counsel: Dictionary = {}
var dismissed_counsel_ids := {}
var seen_counsel_ids := {}
var seen_witness_ids := {}
var seen_craft_ids := {}
var active_endpoint := ""
var terrain_key := ""
var source_tag := ""
var decision_source := ""
var connected := false
var busy := false
var following := false
var following_spirit := false
var doorway_active := false
var pending_snapshot := {}
var dragging := false
var pointer_start := Vector2.ZERO
var pointer_button := MOUSE_BUTTON_NONE
var hover_checked_at := 0
var notice_until := 0

func _ready() -> void:
	get_window().title = "栖谷 · AI Valley"
	valley = Valley3D.new()
	add_child(valley)
	audio = ValleyAudio.new()
	add_child(audio)
	hud = ObserverHud.new()
	add_child(hud)
	fauna_panel=FaunaPanel.new()
	hud.add_child(fauna_panel)
	fauna_panel.locate_requested.connect(func(id:String):
		if is_instance_valid(valley.fauna) and valley.fauna.figures.has(id):
			var at:Vector3=valley.fauna.figures[id].position
			_set_follow(false)
			_set_follow_spirit(false)
			valley.frame_point(at.x,at.z)
		elif is_instance_valid(valley.fauna) and valley.fauna.entries.get(id,{}).get("area_at") is Dictionary:
			var center:Dictionary=valley.fauna.entries[id].area_at
			_set_follow(false)
			_set_follow_spirit(false)
			valley.frame_point(float(center.x),float(center.y))
	)
	hud.set_audio_state(audio.enabled, audio.master_volume)
	hud.audio_enabled_changed.connect(audio.set_enabled)
	hud.audio_volume_changed.connect(audio.set_volume)
	hud.overview_requested.connect(_recenter)
	hud.resident_requested.connect(_choose_resident)
	hud.residence_requested.connect(_view_residence)
	hud.building_requested.connect(_choose_building)
	hud.doorway_requested.connect(_enter_selected_building)
	hud.outside_requested.connect(_leave_room)
	hud.locate_requested.connect(_locate_resident)
	hud.follow_changed.connect(_set_follow)
	hud.zoom_requested.connect(valley.zoom)
	hud.reconnect_requested.connect(_connect_server)
	hud.place_labels_changed.connect(valley.set_place_labels)
	hud.journal_page_requested.connect(_request_journal_page)
	hud.journal_dismissed.connect(_cancel_journal_request)
	hud.spirit_archive_requested.connect(_request_spirit_archive)
	hud.spirit_almanac_requested.connect(_request_spirit_almanac)
	hud.spirit_dialogue_requested.connect(_request_spirit_dialogue)
	hud.spirit_dialogue_abandoned.connect(_abandon_spirit_dialogue_recovery)
	hud.ask_spirit_about_requested.connect(_ask_spirit_about)
	hud.spirit_focus_cleared.connect(_clear_dialogue_focus)
	hud.spirit_locate_requested.connect(_locate_spirit)
	hud.spirit_follow_changed.connect(_set_follow_spirit)
	hud.spirit_locate_target_requested.connect(_locate_target)
	hud.spirit_pane_visibility_changed.connect(_on_spirit_pane_visibility_changed)
	hud.spirit_counsel_dismissed.connect(_dismiss_spirit_counsel)
	http = HTTPRequest.new()
	http.timeout = 8.0
	http.body_size_limit = 33554432
	http.request_completed.connect(_received)
	add_child(http)
	timer = Timer.new()
	timer.wait_time = Valley3D.SNAPSHOT_SECONDS
	timer.timeout.connect(_poll)
	add_child(timer)
	if OS.has_feature("web"):
		_connect_server.call_deferred("")

func _connect_server(origin: String) -> void:
	var url := origin.strip_edges().trim_suffix("/")
	if OS.has_feature("web"):
		url = str(JavaScriptBridge.eval("new URL('./', window.location.href).href")).trim_suffix("/")
	if not (url.begins_with("http://") or url.begins_with("https://")) or "@" in url or "?" in url or "#" in url:
		_notice("请填写 HTTP(S) 观察地址")
		return
	http.cancel_request()
	_cancel_journal_request()
	timer.stop()
	busy = false
	connected = false
	active_endpoint = url
	terrain_key = ""
	if spirit_dialogue_recovery.is_empty(): _restore_spirit_dialogue_recovery()
	_set_archive_authority({})
	_set_spirit_dialogue_context({})
	movement_feed.reset()
	resident_movement.reset()
	valley.settle_motion()
	_set_follow(false)
	_set_follow_spirit(false)
	_reset_context()
	last_miracle_event_id = ""
	spirit_counsel = {}
	dismissed_counsel_ids.clear()
	seen_counsel_ids.clear()
	seen_witness_ids.clear()
	seen_craft_ids.clear()
	environment_preview = {}
	soil_observation = {}
	agriculture_observation = {}
	frontier_supplies = {}
	preservation_observation = {}
	resident_weather = {}
	meal_observation = null
	valley_spirit_snapshot = {}
	valley.agriculture_observation = {}
	valley.soil_observation = {}
	valley.environment_preview = {}
	valley.spirit_counsel = {}
	valley.set_spirit_conversing(false, null)
	hud.show_spirit_counsel([])
	world = {}
	relationship_history = null
	valley.room_layouts = {}
	valley.show_world(world, "")
	hud.show_feedback("正在连接山谷…")
	notice_until = 0
	_update_hud()
	timer.start()
	_poll()

func _poll() -> void:
	if busy: return
	busy = true
	var headers := PackedStringArray(["X-Valley-View: godot"])
	if not terrain_key.is_empty() and not world.is_empty():
		headers.append("X-Valley-Terrain: " + str(world.id) + "." + terrain_key)
	var error := http.request(active_endpoint + "/ai-town/api/world", headers)
	if error != OK:
		busy = false
		_connection_lost("连接中断，正在重试")

func _received(result: int, code: int, _headers: PackedStringArray, body: PackedByteArray) -> void:
	busy = false
	if result != HTTPRequest.RESULT_SUCCESS or code != 200:
		_connection_lost("连接中断，正在重试")
		return
	var parsed: Variant = JSON.parse_string(body.get_string_from_utf8())
	var reuse_map: bool = parsed is Dictionary and parsed.get("mapUnchanged") == true
	if reuse_map:
		if world.is_empty() or not parsed.get("world") is Dictionary or world.id != parsed.world.get("id") or terrain_key.is_empty() or parsed.get("mapRevision") != terrain_key or parsed.world.has("map"):
			terrain_key = ""
			_connection_lost("地形已更新，正在重新读取")
			return
		parsed.world.map = world.map
	if not Snapshot.validate(parsed, world.get("map") if reuse_map else null).is_empty():
		terrain_key = ""
		_connection_lost("收到无效的世界快照")
		return
	var buffered_world: Dictionary = pending_snapshot.get("world", {})
	var older_than_applied: bool = not world.is_empty() and world.id == parsed.world.id and parsed.world.revision < world.revision
	var older_than_buffered: bool = not buffered_world.is_empty() and buffered_world.id == parsed.world.id and parsed.world.revision < buffered_world.revision
	if older_than_applied or older_than_buffered:
		_connection_lost("收到早于当前画面的快照，正在重试")
		return
	var map: Dictionary = parsed.world.map
	var garden: Variant = map.get("suzhouGarden")
	var frontier_map: bool = (garden is Dictionary and garden.get("version") == 1) or (map.width >= 640 and map.height >= 480)
	var frontier: bool = parsed.world.get("mode") == "formal" and parsed.world.get("scenario") == "frontier" and frontier_map
	if (not frontier and parsed.world.map.width * parsed.world.map.height > 4096) or parsed.world.residents.size() > (512 if frontier else 64) or parsed.world.get("resources", []).size() > (32768 if frontier else 256) or parsed.world.get("buildings", []).size() > (2048 if frontier else 64):
		_connection_lost("地图超出当前观察范围")
		return
	if doorway_active:
		_quarantine_pending_spirit_projection(parsed)
		if _dialogue_authority(parsed) != spirit_dialogue_context: _set_spirit_dialogue_context({})
		pending_snapshot = parsed
		return
	_apply_snapshot(parsed)

func _apply_snapshot(parsed: Dictionary) -> void:
	var reset: bool = world.is_empty() or world.id != parsed.world.id
	var map_resized: bool = not reset and (world.map.width != parsed.world.map.width or world.map.height != parsed.world.map.height)
	var continuous: bool = connected and not reset
	if reset: _reset_context()
	world = parsed.world
	terrain_key = str(parsed.get("mapRevision", "")) if parsed.get("frontier") is Dictionary else ""
	if not terrain_key.is_empty(): world.mapRevision = terrain_key
	relationship_history = parsed.get("relationshipHistory")
	valley.room_layouts = Snapshot.room_views(parsed)
	var mode: Dictionary = parsed.get("mvp", {})
	decision_source = str(parsed.get("frontier", mode).get("driver", ""))
	environment_preview = EnvironmentPreview.from_snapshot(parsed)
	soil_observation = SoilObservation.from_snapshot(parsed)
	agriculture_observation = AgricultureObservation.from_snapshot(parsed)
	frontier_supplies = {}
	var seasons:Variant=parsed.get("frontier",{}).get("seasons")
	if seasons is Dictionary and seasons.get("version")==1 and world.get("frontierSeasons",{}).get("lastUs")==seasons.get("atUs"):
		if parsed.frontier.get("supplies") is Dictionary:frontier_supplies=parsed.frontier.supplies
		if EnvironmentPreview.valid(seasons.get("weather"),true):environment_preview=seasons.weather
		if seasons.get("soil") is Dictionary:soil_observation=seasons.soil
		if seasons.get("plots") is Dictionary:agriculture_observation={"plots":seasons.plots,"seedStock":seasons.get("seedStock",[])}
	preservation_observation = PreservationObservation.from_snapshot(parsed)
	meal_observation = mode.get("mealObservation")
	var perceptions: Variant = mode.get("residentWeather")
	resident_weather = perceptions if perceptions is Dictionary else {}
	valley_spirit_snapshot = {"world":{"id":world.id,"revision":world.revision,"minute":world.minute},"valleySpirit":parsed.get("valleySpirit"),"valleySpiritSessionWeather":parsed.get("valleySpiritSessionWeather")}
	if reset:
		dismissed_counsel_ids.clear()
		seen_counsel_ids.clear()
		seen_witness_ids.clear()
		seen_craft_ids.clear()
	spirit_counsel = Snapshot.spirit_counsel(parsed)
	valley.agriculture_observation = agriculture_observation.get("plots", {})
	valley.soil_observation = soil_observation
	valley.environment_preview = environment_preview
	valley.spirit_counsel = spirit_counsel
	source_tag = "世界已暂停" if mode.get("fault") == "unresolved_model_request" else ""
	if parsed.get("frontier") is Dictionary:
		var opening := "溪岚园局" if world.map.get("suzhouGarden") is Dictionary else "九人开拓"
		var driver := str({"local-rules":"本地规则", "model":"模型", "disabled":"等待模型"}.get(decision_source,""))
		source_tag = opening if driver.is_empty() else opening+" · "+driver
	connected = true
	_set_archive_authority(ValleySpiritArchive.authority(valley_spirit_snapshot))
	_set_spirit_dialogue_context(_dialogue_authority(parsed))
	hud.set_spirit_people(world)
	var guard: Variant = world.get("valleySpiritGuard")
	var guard_scope := Snapshot.spirit_guardian_scope(world)
	var capability: Variant = parsed.get("valleySpiritDialogue")
	var latest_guard := "最近守护 · " + str(capability.guardianLatest) if capability is Dictionary and capability.get("guardianLatest") is String else ""
	var guard_history: Array = []
	if capability is Dictionary and capability.get("guardianHistory") is Array:
		for item in capability.guardianHistory:
			if item is Dictionary and item.get("text") is String:
				guard_history.append(item)
	# A normal public snapshot already contains a bounded recent event tail.
	# Never require private historical data in that unauthenticated GET.
	if spirit_dialogue_context.get("guardian") == true and (latest_guard.is_empty() or guard_history.is_empty()):
		var events: Array = world.get("events", [])
		for index in range(events.size() - 1, -1, -1):
			var event: Variant = events[index]
			if not event is Dictionary: continue
			var fact: Variant = event.get("valleySpiritEffect")
			if fact is Dictionary and fact.get("origin") == "guardian" and event.get("text") is String:
				if latest_guard.is_empty():
					latest_guard = "最近可见守护 · " + str(event.text)
				if guard_history.size() < 3 and (capability == null or not capability is Dictionary or not capability.has("guardianHistory")):
					var row := {"eventId": str(event.get("id", "")), "atMinute": event.get("at", 0), "text": str(event.text)}
					if Snapshot.valid_position(event.get("place")):
						row["at"] = event.place
					guard_history.append(row)
				if not latest_guard.is_empty() and guard_history.size() >= 3:
					break
	hud.show_spirit_guard(spirit_dialogue_context.get("guardian") == true, guard is Dictionary and guard.get("enabled") == true, latest_guard, guard_scope, guard_history)
	if not continuous:
		notice_until = 0
		hud.show_feedback("")
	if reset or (map_resized and valley.room_id.is_empty()): valley.center(world, true)
	if not selected_resident.is_empty() and _resident(selected_resident).is_empty():
		_choose_resident("")
	if not selected_resource.is_empty() and _resource(selected_resource).is_empty():
		_choose_building("")
	if not selected_plot.is_empty() and _plot(selected_plot).is_empty():
		_choose_building("")
	if not selected_building.is_empty() and _building(selected_building).is_empty():
		_choose_building("")
	var spirit_body := Snapshot.spirit_body(world)
	if spirit_body.is_empty():
		if selected_spirit or following_spirit:
			selected_spirit = false
			following_spirit = false
			valley.select_spirit(false)
		if selected_shrine and _spirit_temple().is_empty():
			selected_shrine = false
			hud.show_place("", "", "", false)
	if spirit_dialogue_recovery.is_empty() and not dialogue_focus_id.is_empty() and not _focus_exists(dialogue_focus_id):
		dialogue_focus_id = ""
	var paths: Dictionary = movement_feed.observe(world, parsed.get("movement"))
	var trails := resident_movement.observe(world, parsed.get("residentMovement"), valley.room_layouts)
	if continuous and following and _follow_doorway(trails): return
	if not trails.is_empty() or not valley.room_id.is_empty():
		paths = ResidentMovement.paths_in_scene(trails, valley.room_id)
	valley.show_world(world, selected_resident, continuous, paths)
	valley.select_spirit(selected_spirit)
	var miracle: Variant = spirit_body.get("lastMiracle")
	var miracle_id := str(miracle.get("eventId", "")) if miracle is Dictionary else ""
	var world_paused: bool = world.get("clock", {}).get("paused", true) == true
	if not continuous:
		last_miracle_event_id = miracle_id
	elif not miracle_id.is_empty() and miracle_id != last_miracle_event_id:
		last_miracle_event_id = miracle_id
		if not world_paused:
			if valley.room_id.is_empty():
				valley.trigger_miracle_vfx(miracle)
			if audio != null:
				var m_kind := "guardian" if miracle.get("origin") == "guardian" else str(miracle.get("kind", ""))
				audio.play_chime("miracle:" + m_kind)
	_sync_live_events_and_counsel(continuous, world_paused)
	if following and not valley.focus_resident(selected_resident):
		_locate_resident()
	if following_spirit and (not valley.room_id.is_empty() or not valley.focus_spirit()):
		_set_follow_spirit(false)
	_sync_spirit_conversing()
	_update_hud()

func _follow_doorway(trails: Dictionary) -> bool:
	var id := selected_resident
	var path: Array = trails.get(id, [])
	if path.size() < 2 or path[0].roomId != valley.room_id: return false
	var room: String = path[-1].roomId
	if room == valley.room_id: return false
	var cut := 1
	while cut < path.size() and path[cut].roomId == valley.room_id:
		cut += 1
	for index in range(cut, path.size()):
		if path[index].roomId != room: return false
	var offset := Vector3(0, 0, .38 if room.is_empty() else -.38)
	var departure := valley.walk_doorway(id, path.slice(0, cut), offset, false)
	if departure <= 0.0: return false
	var arrival := path.slice(cut)
	var other_paths := ResidentMovement.paths_in_scene(trails, room)
	other_paths.erase(id)
	doorway_active = true
	hud.pass_doorway(departure, Valley3D.DOORWAY_PLAYBACK_SECONDS, func() -> void:
		var size := valley.camera.size
		if room.is_empty():
			valley.leave_room(world)
		else:
			valley.enter_room(world, room)
		valley.show_world(world, id, true, other_paths)
		valley.walk_doorway(id, arrival, offset, true)
		valley.match_follow_view(id, size)
		hud.set_hover("", Vector2.ZERO)
		_update_hud()
	, _finish_doorway)
	return true

func _finish_doorway() -> void:
	doorway_active = false
	var queued := pending_snapshot
	pending_snapshot = {}
	if not queued.is_empty(): _apply_snapshot(queued)

func _cancel_doorway() -> void:
	if not doorway_active: return
	doorway_active = false
	pending_snapshot = {}
	hud.clear_fade()
	valley.settle_motion()
	valley.show_world(world, selected_resident, connected)

func _connection_lost(reason: String) -> void:
	var was_connected := connected
	connected = false
	_cancel_journal_request()
	_set_archive_authority({})
	_set_spirit_dialogue_context({})
	relationship_history = null
	movement_feed.reset()
	resident_movement.reset()
	valley.settle_motion()
	valley.room_layouts = {}
	_set_follow(false)
	_set_follow_spirit(false)
	valley.set_spirit_conversing(false, null)
	if not valley.room_id.is_empty():
		valley.leave_room(world)
		valley.show_world(world, selected_resident, false)
	if was_connected: hud.set_hover("", Vector2.ZERO)
	hud.show_feedback(reason + " · 画面已过期")
	notice_until = 0
	_update_hud()

func _reset_context() -> void:
	_cancel_doorway()
	_cancel_journal_request()
	hud.close_book()
	if not valley.room_id.is_empty(): valley.leave_room(world)
	selected_resident = ""
	selected_building = ""
	selected_plot = ""
	selected_resource = ""
	selected_spirit = false
	selected_shrine = false
	if spirit_dialogue_recovery.is_empty():
		dialogue_focus_id = ""
	valley.select_spirit(false)
	valley.set_spirit_conversing(false, null)
	hud.select_resident("")
	hud.show_place("", "", "", false)
	hud.set_hover("", Vector2.ZERO)
	hud.show_room("", "")
	_set_follow(false)
	_set_follow_spirit(false)
	_sync_dialogue_focus()

func _resident(id: String) -> Dictionary:
	for person in world.get("residents", []):
		if person.id == id: return person
	return {}

func _building(id: String) -> Dictionary:
	for building in world.get("buildings", []):
		if building.get("id") == id: return building
	return {}

func _plot(id: String) -> Dictionary:
	for plot in world.get("plots", []):
		if plot is Dictionary and plot.get("id") == id: return plot
	return {}

func _choose_plot(id: String, locate := true) -> void:
	if is_instance_valid(fauna_panel):fauna_panel.dismiss()
	if not connected or _plot(id).is_empty():
		_notice("等待新的菜园信息")
		return
	_set_follow(false)
	_set_follow_spirit(false)
	selected_resident = ""
	selected_building = ""
	selected_plot = id
	selected_resource = ""
	selected_spirit = false
	selected_shrine = false
	hud.select_resident("")
	valley.select_resident("")
	valley.select_spirit(false)
	if not valley.room_id.is_empty(): _leave_room()
	if locate: valley.frame_plot(id)
	if spirit_dialogue_recovery.is_empty():
		dialogue_focus_id = id
		_sync_dialogue_focus()
	_update_place_card()

func _resource(id: String) -> Dictionary:
	for resource in world.get("resources", []):
		if resource.get("id") == id and resource.get("kind") in ["bush", "spring", "tree", "rock"]: return resource
	return {}

func _resource_title(resource: Dictionary) -> String:
	if resource.is_empty(): return "资源地点"
	var title := Snapshot.resource_place_name(world.map, resource)
	if resource.kind == "spring" and title != Snapshot.resource_name(resource.kind): return title
	return "%s · %d,%d" % [title, int(resource.at.x), int(resource.at.y)]

func _resource_stock(resource: Dictionary) -> String:
	var amount: Variant = resource.get("amount")
	if not (amount is float or amount is int) or not is_finite(float(amount)) or amount < 0:
		return "当前余量未知"
	var capacity: Variant = resource.get("max")
	var stock := "当前已耗尽" if amount == 0 else "当前余量 %s 份" % str(amount)
	if (capacity is float or capacity is int) and is_finite(float(capacity)) and capacity >= amount:
		stock += " · 容量 %s" % str(capacity)
	return stock

func _choose_resource(id: String, locate := true) -> void:
	if is_instance_valid(fauna_panel):fauna_panel.dismiss()
	if not connected or _resource(id).is_empty():
		_notice("等待新的资源信息")
		return
	_set_follow(false)
	_set_follow_spirit(false)
	selected_resident = ""
	selected_building = ""
	selected_plot = ""
	selected_resource = id
	selected_spirit = false
	selected_shrine = false
	hud.select_resident("")
	valley.select_resident("")
	valley.select_spirit(false)
	if not valley.room_id.is_empty(): _leave_room()
	if locate: valley.frame_resource(id)
	if spirit_dialogue_recovery.is_empty():
		dialogue_focus_id = id
		_sync_dialogue_focus()
	_update_place_card()

func _building_name(building: Dictionary) -> String:
	var name_text: Variant = building.get("name")
	if name_text is String and not name_text.strip_edges().is_empty():
		return name_text.strip_edges().left(30)
	return "未命名场所"

func _location(person: Dictionary) -> String:
	if person.get("status") != "alive": return Snapshot.resident_status(person)
	if person.get("regionalLocation") != null or person.get("residency") == "outside": return "在谷外"
	if Snapshot.resident_immersed(world,str(person.get("id"))): return "在水中 · 尚未到岸"
	if person.get("inside") == null: return "在室外"
	var building := _building(str(person.inside))
	return "在" + _building_name(building) if not building.is_empty() else "在室内 · 场所未知"

func _can_locate(person: Dictionary) -> bool:
	if not connected or person.is_empty() or person.get("status") != "alive":
		return false
	if person.get("regionalLocation") != null or person.get("residency") == "outside":
		return false
	if person.get("inside") == null:
		return person.at.x >= 0 and person.at.x < world.map.width and person.at.y >= 0 and person.at.y < world.map.height
	var layout: Dictionary = valley.room_layouts.get(str(person.inside), {})
	return not layout.is_empty() and Snapshot.resident_room_position(person.get("roomAt"), layout)

func _choose_resident(id: String, locate := true) -> void:
	if is_instance_valid(fauna_panel):fauna_panel.dismiss()
	if not id.is_empty() and (not connected or _resident(id).is_empty()):
		_notice("等待新的居民位置")
		return
	_set_follow(false)
	_set_follow_spirit(false)
	selected_resident = id
	selected_building = ""
	selected_plot = ""
	selected_resource = ""
	selected_spirit = false
	selected_shrine = false
	hud.show_place("", "", "", false)
	hud.select_resident(id)
	valley.select_resident(id)
	valley.select_spirit(false)
	if spirit_dialogue_recovery.is_empty():
		dialogue_focus_id = id
		_sync_dialogue_focus()
	_update_resident_card()
	if locate and _can_locate(_resident(id)): _locate_resident()

func _choose_building(id: String, locate := true) -> void:
	if id == "frontier-fauna":
		if connected and is_instance_valid(valley.fauna) and not valley.fauna.entries.is_empty():
			_open_fauna(str(valley.fauna.entries.keys()[0]))
		return
	if is_instance_valid(fauna_panel):fauna_panel.dismiss()
	if id == "valley-spirit-shrine":
		_choose_shrine(locate)
		return
	if not _resource(id).is_empty():
		_choose_resource(id, locate)
		return
	if not _plot(id).is_empty():
		_choose_plot(id, locate)
		return
	if id.is_empty():
		selected_building = ""
		selected_plot = ""
		selected_resource = ""
		selected_shrine = false
		hud.show_place("", "", "", false)
		if spirit_dialogue_recovery.is_empty() and selected_resident.is_empty() and not selected_spirit:
			dialogue_focus_id = ""
			_sync_dialogue_focus()
		return
	if not connected or _building(id).is_empty():
		_notice("等待新的场所信息")
		return
	_set_follow(false)
	_set_follow_spirit(false)
	selected_resident = ""
	selected_spirit = false
	selected_shrine = false
	hud.select_resident("")
	valley.select_resident("")
	valley.select_spirit(false)
	selected_building = id
	selected_plot = ""
	selected_resource = ""
	if not valley.room_id.is_empty():
		_leave_room()
	if locate: valley.frame_building(id)
	if spirit_dialogue_recovery.is_empty():
		dialogue_focus_id = id
		_sync_dialogue_focus()
	_update_place_card()

func _choose_spirit(locate := false) -> void:
	if is_instance_valid(fauna_panel):fauna_panel.dismiss()
	if not connected or Snapshot.spirit_body(world).is_empty():
		_notice("当前山谷尚无谷灵化身")
		return
	_set_follow(false)
	selected_resident = ""
	selected_building = ""
	selected_plot = ""
	selected_resource = ""
	selected_shrine = false
	selected_spirit = true
	hud.select_resident("")
	hud.show_place("", "", "", false)
	valley.select_resident("")
	valley.select_spirit(true)
	if not valley.room_id.is_empty():
		_leave_room()
	if locate: valley.frame_spirit()
	if spirit_dialogue_recovery.is_empty():
		dialogue_focus_id = "valley-spirit"
		_sync_dialogue_focus()
	hud.open_spirit_pane(false)
	if audio != null: audio.play_chime("select_spirit")
	_update_spirit_card()
	_sync_spirit_conversing()

func _spirit_temple() -> Dictionary:
	var temple: Variant = world.get("map",{}).get("suzhouGarden",{}).get("temple")
	return temple if temple is Dictionary else {}

func _spirit_home_name() -> String:
	return str(_spirit_temple().get("name","山灵石龛"))

func _choose_shrine(locate := true) -> void:
	if is_instance_valid(fauna_panel):fauna_panel.dismiss()
	if not connected or (_spirit_temple().is_empty() and Snapshot.spirit_body(world).is_empty()):
		_notice("当前山谷尚无谷灵栖息处")
		return
	_set_follow(false)
	_set_follow_spirit(false)
	selected_resident = ""
	selected_building = ""
	selected_plot = ""
	selected_resource = ""
	selected_spirit = false
	selected_shrine = true
	hud.select_resident("")
	valley.select_resident("")
	valley.select_spirit(false)
	if not valley.room_id.is_empty():
		_leave_room()
	if locate: valley.frame_shrine()
	if spirit_dialogue_recovery.is_empty():
		dialogue_focus_id = "valley-spirit-shrine"
		_sync_dialogue_focus()
	_update_place_card()

func _clear_selection() -> void:
	if is_instance_valid(fauna_panel):fauna_panel.dismiss()
	_set_follow(false)
	_set_follow_spirit(false)
	selected_resident = ""
	selected_building = ""
	selected_plot = ""
	selected_resource = ""
	selected_spirit = false
	selected_shrine = false
	valley.select_resident("")
	valley.select_spirit(false)
	hud.select_resident("")
	hud.show_place("", "", "", false)
	if spirit_dialogue_recovery.is_empty():
		dialogue_focus_id = ""
		_sync_dialogue_focus()
	_update_spirit_card()

func _locate_spirit() -> void:
	var body := Snapshot.spirit_body(world)
	if not connected or body.is_empty():
		_notice("当前山谷尚无谷灵化身")
		return
	if valley.temple_shelters_spirit(body):
		_choose_shrine()
		return
	_cancel_doorway()
	hud.set_hover("", Vector2.ZERO)
	if not valley.room_id.is_empty():
		valley.leave_room(world)
		hud.dissolve()
		valley.show_world(world, selected_resident, true)
		_update_place_card()
	selected_spirit = true
	valley.select_spirit(true)
	valley.frame_spirit()
	_update_spirit_card()

func _set_follow_spirit(enabled: bool) -> void:
	_cancel_doorway()
	if enabled:
		if not connected or Snapshot.spirit_body(world).is_empty():
			following_spirit = false
			_notice("谷灵当前位置暂不可见")
			_update_spirit_card()
			return
		following = false
		_update_resident_card()
		if not valley.room_id.is_empty():
			valley.leave_room(world)
			hud.dissolve()
			valley.show_world(world, selected_resident, true)
			_update_place_card()
		if valley.focus_spirit():
			following_spirit = true
			selected_spirit = true
			valley.select_spirit(true)
			valley.close_view()
		else:
			following_spirit = false
			_notice("谷灵当前位置暂不可见")
	else:
		following_spirit = false
	_update_spirit_card()

func _ask_spirit_about(target_id: String) -> void:
	if not connected: return
	if not spirit_dialogue_recovery.is_empty():
		hud.open_spirit_pane(false)
		_notice("上一请求尚未核对，暂保持原关注对象")
		return
	var next_id := target_id
	if next_id == "valley-spirit-shrine" and Snapshot.spirit_body(world).is_empty():
		next_id = ""
	elif not next_id.is_empty() and not _focus_exists(next_id):
		next_id = ""
	dialogue_focus_id = next_id
	_sync_dialogue_focus()
	hud.open_spirit_pane(true)
	_sync_spirit_conversing()

func _clear_dialogue_focus() -> void:
	if not spirit_dialogue_recovery.is_empty(): return
	dialogue_focus_id = ""
	_sync_dialogue_focus()
	_sync_spirit_conversing()

func _locate_target(locate: Dictionary) -> void:
	if not connected: return
	_cancel_doorway()
	_set_follow(false)
	_set_follow_spirit(false)
	hud.set_hover("", Vector2.ZERO)
	var kind := str(locate.get("kind", ""))
	var target_id := str(locate.get("targetId", ""))
	var entrance: Variant = _spirit_temple().get("altar")
	var at: Variant = locate.get("at")
	var at_temple_entry: bool = Snapshot.valid_position(entrance) and Snapshot.valid_position(at) and entrance.x == at.x and entrance.y == at.y
	if target_id == "valley-spirit-shrine" or at_temple_entry:
		_choose_shrine(not at_temple_entry)
		if at_temple_entry: valley.frame_point(float(at.x), float(at.y))
		return
	if kind == "spirit" or target_id == "valley-spirit":
		_locate_spirit()
		return
	if kind == "resident" and not target_id.is_empty():
		var person := _resident(target_id)
		if not person.is_empty() and _can_locate(person):
			var room: String = str(person.get("inside", "")) if person.get("inside") != null else ""
			if room != valley.room_id:
				if room.is_empty():
					valley.leave_room(world)
					hud.dissolve()
					valley.show_world(world, selected_resident, true)
					_update_place_card()
				else:
					_enter_room(room)
			if valley.focus_resident(target_id):
				valley.close_view()
				return
	if Snapshot.valid_position(locate.get("at")):
		if not valley.room_id.is_empty():
			valley.leave_room(world)
			hud.dissolve()
			valley.show_world(world, selected_resident, true)
			_update_place_card()
		valley.frame_point(float(locate.at.x), float(locate.at.y), true)

func _on_spirit_pane_visibility_changed(opened: bool) -> void:
	spirit_pane_open = opened
	_sync_spirit_conversing()

func _active_counsel_items() -> Array:
	var result: Array = []
	var items: Variant = spirit_counsel.get("items")
	if items is Array:
		for item in items:
			if item is Dictionary and not dismissed_counsel_ids.has(str(item.get("id", ""))):
				result.append(item)
	return result

func _dismiss_spirit_counsel(id: String) -> void:
	if id.is_empty(): return
	dismissed_counsel_ids[id] = true
	hud.show_spirit_counsel(_active_counsel_items())

func _sync_live_events_and_counsel(continuous: bool, world_paused: bool) -> void:
	var active_counsel := _active_counsel_items()
	hud.show_spirit_counsel(active_counsel)
	var new_counsel := false
	for item in active_counsel:
		var cid := str(item.get("id", ""))
		if cid.is_empty(): continue
		if not seen_counsel_ids.has(cid):
			seen_counsel_ids[cid] = true
			if continuous and not world_paused:
				new_counsel = true
	if new_counsel and audio != null:
		audio.play_chime("counsel")
	var events: Array = world.get("events", [])
	for index in range(maxi(0, events.size() - 24), events.size()):
		var event: Variant = events[index]
		if not event is Dictionary: continue
		var ev_id := str(event.get("id", ""))
		if ev_id.is_empty(): continue
		if event.get("miracleWitness") is Dictionary:
			if not seen_witness_ids.has(ev_id):
				seen_witness_ids[ev_id] = true
				if continuous and not world_paused:
					valley.trigger_witness_vfx(event)
					if audio != null: audio.play_chime("witness")
		if event.get("mvpWoodcraft") is Dictionary and event.get("kind") == "production":
			if not seen_craft_ids.has(ev_id):
				seen_craft_ids[ev_id] = true
				if continuous and not world_paused and valley.room_id == "mvp-home" and audio != null:
					audio.play_chime("craft")

func _focus_exists(id: String) -> bool:
	if id.is_empty(): return false
	if id in ["valley-spirit", "valley-spirit-shrine"]:
		return not Snapshot.spirit_body(world).is_empty()
	return not _resident(id).is_empty() or not _building(id).is_empty() or not _resource(id).is_empty() or not _plot(id).is_empty()

func _focus_info(id: String) -> Dictionary:
	if id.is_empty(): return {"kind": "", "label": ""}
	if id == "valley-spirit": return {"kind": "spirit", "label": "谷灵"}
	if id == "valley-spirit-shrine": return {"kind": "spirit", "label": _spirit_home_name()}
	var person := _resident(id)
	if not person.is_empty(): return {"kind": "resident", "label": Snapshot.resident_name(person)}
	var building := _building(id)
	if not building.is_empty(): return {"kind": "building", "label": _building_name(building)}
	var resource := _resource(id)
	if not resource.is_empty(): return {"kind": "resource", "label": _resource_title(resource)}
	var plot := _plot(id)
	if not plot.is_empty(): return {"kind": "plot", "label": GardenObservation.title(world, plot)}
	return {"kind": "", "label": ""}

func _focus_world_point() -> Variant:
	if dialogue_focus_id.is_empty() or dialogue_focus_id == "valley-spirit": return null
	if dialogue_focus_id == "valley-spirit-shrine":
		var body := Snapshot.spirit_body(world)
		if not body.is_empty(): return Vector2(float(body.shrineAt.x), float(body.shrineAt.y))
		return null
	var person := _resident(dialogue_focus_id)
	if not person.is_empty():
		if person.get("inside") != null:
			var b := _building(str(person.inside))
			if not b.is_empty() and Snapshot.valid_position(b.get("door")):
				return Vector2(float(b.door.x), float(b.door.y))
		elif Snapshot.valid_position(person.get("at")):
			return Vector2(float(person.at.x), float(person.at.y))
		return null
	var building := _building(dialogue_focus_id)
	if not building.is_empty() and Snapshot.valid_position(building.get("door")):
		return Vector2(float(building.door.x), float(building.door.y))
	var resource := _resource(dialogue_focus_id)
	if not resource.is_empty() and Snapshot.valid_position(resource.get("at")):
		return Vector2(float(resource.at.x), float(resource.at.y))
	var plot := _plot(dialogue_focus_id)
	if not plot.is_empty() and Snapshot.valid_position(plot.get("at")):
		return Vector2(float(plot.at.x), float(plot.at.y))
	return null

func _sync_dialogue_focus() -> void:
	if dialogue_focus_id.is_empty():
		hud.set_spirit_focus("", "", "")
		return
	var info := _focus_info(dialogue_focus_id)
	if info.kind.is_empty():
		hud.set_spirit_focus(dialogue_focus_id, "other", dialogue_focus_id.left(20))
	else:
		hud.set_spirit_focus(dialogue_focus_id, info.kind, info.label)

func _sync_spirit_conversing() -> void:
	var active := connected and valley.room_id.is_empty() and (spirit_pane_open or spirit_dialogue_request != null)
	valley.set_spirit_conversing(active, _focus_world_point() if active else null)

func _update_spirit_card() -> void:
	var body := Snapshot.spirit_body(world) if connected else {}
	var following_name := ""
	if not body.is_empty():
		var target_id: Variant = body.get("focusTargetId")
		if target_id is String and not target_id.is_empty():
			var person := _resident(target_id)
			if not person.is_empty():
				following_name = Snapshot.resident_name(person)
	hud.show_spirit_body(body, following_name, following_spirit, str(_spirit_temple().get("name", "")))

func _enter_selected_building(id: String) -> void:
	if id == "valley-spirit-shrine" and connected and selected_shrine and not _spirit_temple().is_empty():
		_enter_room(Valley3D.TEMPLE_ROOM_ID)
		return
	if not connected or id.is_empty() or id != selected_building or not valley.room_layouts.has(id):
		_notice("这个场所的室内暂不可观察")
		return
	_set_follow(false)
	_enter_room(id)

func _view_residence() -> void:
	var person := _resident(selected_resident)
	var id := str(person.get("homeId", ""))
	if not connected or not valley.room_layouts.has(id): return
	if valley.room_id == id: return
	_choose_building(id, false)
	_enter_selected_building(id)

func _enter_room(id: String) -> bool:
	if not valley.enter_room(world, id): return false
	_set_follow_spirit(false)
	hud.dissolve()
	hud.set_hover("", Vector2.ZERO)
	valley.show_world(world, selected_resident, true)
	_sync_spirit_conversing()
	_update_place_card()
	return true

func _leave_room() -> void:
	if valley.room_id.is_empty(): return
	_set_follow(false)
	valley.leave_room(world)
	hud.dissolve()
	valley.show_world(world, selected_resident, connected)
	valley.select_spirit(selected_spirit)
	_sync_spirit_conversing()
	_update_place_card()

func _recenter() -> void:
	if world.is_empty(): return
	if not valley.room_id.is_empty(): _leave_room()
	_reset_context()
	valley.select_resident("")
	valley.select_spirit(false)
	valley.center(world)

func _locate_resident() -> void:
	_cancel_doorway()
	var person := _resident(selected_resident)
	if not _can_locate(person):
		_set_follow(false)
		_notice("这位居民的位置暂不可见")
		return
	var room: String = str(person.get("inside", "")) if person.get("inside") != null else ""
	if room != valley.room_id:
		if room.is_empty():
			valley.leave_room(world)
			hud.dissolve()
			valley.show_world(world, selected_resident, true)
			_update_place_card()
		else:
			_enter_room(room)
	if valley.focus_resident(selected_resident): valley.close_view()

func _set_follow(enabled: bool) -> void:
	_cancel_doorway()
	following = enabled and _can_locate(_resident(selected_resident))
	if enabled and not following: _notice("这位居民的位置暂不可见")
	if following:
		following_spirit = false
		_update_spirit_card()
		_locate_resident()
	_update_resident_card()

# Do not leave the prior public text visible while the scene buffers an
# authority change. Clear both the rendered and the retained projections.
func _quarantine_pending_spirit_projection(parsed: Dictionary) -> void:
	var next := ValleySpiritArchive.authority(parsed)
	if ValleySpiritArchive.same_authority(spirit_archive_context, next): return
	# Keep the already applied session text until the matching scene is applied.
	if connected and spirit_archive_context.is_empty() and next.is_empty() and ValleySpirit.same_weather_session(valley_spirit_snapshot, parsed): return
	valley_spirit_snapshot = {"publicProjectionPending": true}
	_set_archive_authority({})
	hud.show_spirit(ValleySpirit.text(valley_spirit_snapshot, connected))

func _set_archive_authority(next: Dictionary) -> void:
	var stable := ValleySpiritArchive.same_authority(spirit_archive_context, next)
	spirit_archive_context = next
	if stable: return
	if spirit_archive_request != null:
		spirit_archive_request.cancel_request()
		spirit_archive_request.queue_free()
		spirit_archive_request = null
	hud.show_spirit_archive(not next.is_empty(), false, "")
	_close_spirit_almanac()

func _request_spirit_archive() -> void:
	if not connected or spirit_archive_context.is_empty() or spirit_archive_request != null: return
	var requested := ValleySpiritArchive.latest_range(spirit_archive_context)
	if requested.is_empty():
		hud.show_spirit_archive(true, false, "还没有已结束的游戏小时。")
		return
	var request := HTTPRequest.new()
	request.timeout = 6.0
	request.body_size_limit = 65536
	request.max_redirects = 0
	add_child(request)
	spirit_archive_request = request
	request.request_completed.connect(_spirit_archive_received.bind(request, spirit_archive_context.duplicate(), requested))
	hud.show_spirit_archive(true, true, "正在读取天气档案…")
	var endpoint := active_endpoint + "/ai-town/api/valley-spirit/archive?fromHour=%d&toHour=%d&limit=24" % [requested.fromHour, requested.toHour]
	if request.request(endpoint) != OK:
		_spirit_archive_received(HTTPRequest.RESULT_CANT_CONNECT, 0, PackedStringArray(), PackedByteArray(), request, spirit_archive_context, requested)

func _spirit_archive_received(result: int, code: int, _headers: PackedStringArray, body: PackedByteArray, request: HTTPRequest, grant: Dictionary, requested: Dictionary) -> void:
	if request != spirit_archive_request: return
	spirit_archive_request = null
	request.queue_free()
	if not connected or not ValleySpiritArchive.same_authority(grant, spirit_archive_context):
		hud.show_spirit_archive(false, false, "")
		return
	var text := ""
	if result == HTTPRequest.RESULT_SUCCESS and code == 200:
		text = ValleySpiritArchive.presentation(JSON.parse_string(body.get_string_from_utf8()), spirit_archive_context, requested)
	if text.is_empty(): text = "天气档案暂不可读。"
	hud.show_spirit_archive(true, false, text)

func _close_spirit_almanac() -> void:
	spirit_almanac_open = false
	spirit_almanac_fresh_until = 0
	spirit_almanac_next = 0
	if spirit_almanac_request != null:
		var old := spirit_almanac_request
		spirit_almanac_request = null
		old.cancel_request()
		old.queue_free()
	hud.spirit_almanac_button.text = "查看年鉴"
	hud.show_spirit_almanac(not spirit_archive_context.is_empty(), false, "")

func _request_spirit_almanac() -> void:
	if not connected or spirit_archive_context.is_empty() or not hud.spirit_almanac_button.is_visible_in_tree(): return
	if spirit_almanac_open:
		_close_spirit_almanac()
		return
	spirit_almanac_open = true
	hud.spirit_almanac_button.text = "收起年鉴"
	hud.show_spirit_almanac(true, false, "正在读取年鉴…")
	_poll_spirit_almanac(Time.get_ticks_msec())

func _poll_spirit_almanac(now: int) -> void:
	if not spirit_almanac_open: return
	if not connected or spirit_archive_context.is_empty() or not hud.spirit_almanac_button.is_visible_in_tree():
		_close_spirit_almanac()
		return
	if spirit_almanac_fresh_until > 0 and now >= spirit_almanac_fresh_until:
		spirit_almanac_fresh_until = 0
		hud.show_spirit_almanac(true, false, "年鉴暂不可读。")
	if spirit_almanac_request != null or now < spirit_almanac_next: return
	var request := HTTPRequest.new()
	request.timeout = 2.0
	request.body_size_limit = 65536
	request.max_redirects = 0
	add_child(request)
	spirit_almanac_request = request
	spirit_almanac_next = now + ALMANAC_POLL_MS
	var expected := spirit_archive_context.duplicate()
	request.request_completed.connect(_spirit_almanac_received.bind(request, expected, active_endpoint, now))
	if request.request(active_endpoint + "/ai-town/api/valley-spirit/almanac/latest") != OK:
		_spirit_almanac_received(HTTPRequest.RESULT_CANT_CONNECT, 0, PackedStringArray(), PackedByteArray(), request, expected, active_endpoint, now)

func _spirit_almanac_received(result: int, code: int, _headers: PackedStringArray, body: PackedByteArray, request: HTTPRequest, grant: Dictionary, endpoint: String, sent_at: int) -> void:
	if request != spirit_almanac_request: return
	spirit_almanac_request = null
	request.queue_free()
	if not spirit_almanac_open or not connected or endpoint != active_endpoint or not ValleySpiritArchive.same_authority(grant, spirit_archive_context) or not hud.spirit_almanac_button.is_visible_in_tree():
		_close_spirit_almanac()
		return
	var display := ""
	if result == HTTPRequest.RESULT_SUCCESS and code == 200 and Time.get_ticks_msec() - sent_at <= ALMANAC_POLL_MS:
		display = ValleySpiritArchive.almanac_presentation(JSON.parse_string(body.get_string_from_utf8()), spirit_archive_context)
	spirit_almanac_fresh_until = 0 if display.is_empty() else Time.get_ticks_msec() + ALMANAC_FRESH_MS
	hud.show_spirit_almanac(true, false, display if not display.is_empty() else "年鉴暂不可读。")


func _dialogue_authority(parsed: Dictionary) -> Dictionary:
	var marker: Variant = parsed.get("valleySpiritDialogue")
	var view_world: Variant = parsed.get("world")
	if not marker is Dictionary or marker.get("available") != true or not view_world is Dictionary:
		return {}
	var id: Variant = view_world.get("id")
	if not id is String or id.is_empty(): return {}
	return {"worldId":id, "endpoint":active_endpoint, "requiresToken":marker.get("requiresToken") == true, "model":marker.get("model") == true, "interventions":marker.get("interventions") == true, "guardian":marker.get("guardian") == true, "supportedEffects":marker.get("supportedEffects") if marker.get("supportedEffects") is Array else null}

func _dialogue_token_transport() -> bool:
	if active_endpoint.begins_with("https://"): return true
	# Only the explicit loopback service can receive a bearer on cleartext.
	var loopback := RegEx.new()
	loopback.compile("^http://127\\.0\\.0\\.1:[0-9]{1,5}(?:/|$)")
	return loopback.search(active_endpoint) != null

func _set_spirit_dialogue_context(next: Dictionary) -> void:
	if spirit_dialogue_context == next: return
	if spirit_dialogue_request != null:
		var previous := spirit_dialogue_request
		spirit_dialogue_request = null
		previous.cancel_request()
		previous.queue_free()
	spirit_dialogue_context = next
	if not spirit_dialogue_recovery.is_empty() and (spirit_dialogue_recovery.get("endpoint") != active_endpoint or (not next.is_empty() and spirit_dialogue_recovery.get("worldId") != next.get("worldId"))):
		_clear_spirit_dialogue_recovery()
	hud.set_spirit_dialogue_context(not next.is_empty(), next.get("requiresToken") == true, _dialogue_token_transport(), next.get("model") == true, next.get("interventions") == true, next.get("supportedEffects"))
	if not next.is_empty() and not spirit_dialogue_recovery.is_empty():
		dialogue_focus_id = str(spirit_dialogue_recovery.get("focusId", ""))
		_sync_dialogue_focus()
		hud.recover_spirit_dialogue(str(spirit_dialogue_recovery.get("message", "")), str(spirit_dialogue_recovery.requestId), str(spirit_dialogue_recovery.get("messageHash", "")))

# Per-tab, same-origin recovery metadata only; neither the permission code nor
# any dialogue text is ever written to browser storage. If storage is blocked,
# the in-memory retry remains available until the page is closed.
func _spirit_recovery_key() -> String:
	return JSON.stringify("ai-valley-pending-dialogue-v1:" + active_endpoint.sha256_text())

func _remember_spirit_dialogue_recovery() -> void:
	if not OS.has_feature("web"): return
	var metadata := {"worldId":spirit_dialogue_recovery.worldId, "endpoint":active_endpoint, "requestId":spirit_dialogue_recovery.requestId, "messageHash":spirit_dialogue_recovery.messageHash, "focusId":str(spirit_dialogue_recovery.get("focusId", ""))}
	JavaScriptBridge.eval("(function(){try{sessionStorage.setItem(" + _spirit_recovery_key() + "," + JSON.stringify(JSON.stringify(metadata)) + ")}catch(_e){}})()")

func _restore_spirit_dialogue_recovery() -> void:
	if not OS.has_feature("web"): return
	var raw: Variant = JavaScriptBridge.eval("(function(){try{return sessionStorage.getItem(" + _spirit_recovery_key() + ")||''}catch(_e){return ''}})()")
	if not raw is String or raw.length() > 4096 or raw.is_empty(): return
	var meta: Variant = JSON.parse_string(raw)
	if not meta is Dictionary or meta.size() not in [4, 5] or meta.get("endpoint") != active_endpoint or not meta.get("worldId") is String or meta.worldId.is_empty() or meta.worldId.length() > 500 or not meta.get("requestId") is String or not meta.get("messageHash") is String: return
	if meta.size() == 5 and (not meta.has("focusId") or not meta.focusId is String or meta.focusId.length() > 500): return
	var request_pattern := RegEx.new()
	request_pattern.compile("\\A[A-Za-z0-9._:-]{16,80}\\z")
	var digest_pattern := RegEx.new()
	digest_pattern.compile("\\A[0-9a-f]{64}\\z")
	if request_pattern.search(meta.requestId) == null or digest_pattern.search(meta.messageHash) == null: return
	spirit_dialogue_recovery = meta

func _clear_spirit_dialogue_recovery() -> void:
	spirit_dialogue_recovery = {}
	if OS.has_feature("web"):
		JavaScriptBridge.eval("(function(){try{sessionStorage.removeItem(" + _spirit_recovery_key() + ")}catch(_e){}})()")

func _abandon_spirit_dialogue_recovery(request_id: String) -> void:
	if spirit_dialogue_recovery.get("requestId") == request_id:
		_clear_spirit_dialogue_recovery()

func _request_spirit_dialogue(message: String, token: String, request_id: String) -> void:
	if not connected or spirit_dialogue_context.is_empty() or spirit_dialogue_request != null: return
	if spirit_dialogue_context.get("endpoint") != active_endpoint or spirit_dialogue_context.get("worldId") != world.get("id"): return
	if message.is_empty():
		hud.fail_spirit_dialogue("请输入想询问的事情。")
		return
	var recovering := not spirit_dialogue_recovery.is_empty()
	if recovering and (spirit_dialogue_recovery.get("requestId") != request_id or spirit_dialogue_recovery.get("messageHash") != message.sha256_text()):
		hud.fail_spirit_dialogue("上一请求结果未确认；请按原句和原标识核对，或明确放弃恢复。")
		return
	var headers := PackedStringArray(["Content-Type: application/json"])
	if spirit_dialogue_context.get("requiresToken") == true:
		var bearer := RegEx.new()
		bearer.compile("\\A[A-Za-z0-9._~+/-]+={0,2}\\z")
		if not _dialogue_token_transport() or token.length() < 32 or token.length() > 256 or bearer.search(token) == null:
			hud.fail_spirit_dialogue("请通过安全连接输入有效的访问权限码。")
			return
		headers.append("Authorization: Bearer " + token)
	var active_focus := str(spirit_dialogue_recovery.get("focusId", "")) if recovering else dialogue_focus_id
	if not recovering and not active_focus.is_empty() and not _focus_exists(active_focus):
		active_focus = ""
		dialogue_focus_id = ""
		_sync_dialogue_focus()
	var request := HTTPRequest.new()
	request.timeout = 40.0
	request.body_size_limit = 65536
	request.max_redirects = 0
	add_child(request)
	spirit_dialogue_request = request
	var expected := spirit_dialogue_context.duplicate()
	request.request_completed.connect(_spirit_dialogue_received.bind(request, expected, recovering))
	hud.begin_spirit_dialogue(message)
	spirit_dialogue_recovery = {"worldId":expected.worldId, "endpoint":active_endpoint, "message":message, "requestId":request_id, "messageHash":message.sha256_text(), "focusId":active_focus}
	_remember_spirit_dialogue_recovery()
	_sync_spirit_conversing()
	var body_dict := {"worldId":expected.worldId, "message":message, "requestId":request_id}
	if not active_focus.is_empty():
		body_dict["focusId"] = active_focus
	var payload := JSON.stringify(body_dict)
	if request.request(active_endpoint + "/ai-town/api/valley-spirit/dialogue", headers, HTTPClient.METHOD_POST, payload) != OK:
		_spirit_dialogue_received(HTTPRequest.RESULT_CANT_CONNECT, 0, PackedStringArray(), PackedByteArray(), request, expected, recovering)

func _spirit_dialogue_received(result: int, code: int, _headers: PackedStringArray, body: PackedByteArray, request: HTTPRequest, expected: Dictionary, recovering: bool) -> void:
	if request != spirit_dialogue_request: return
	spirit_dialogue_request = null
	request.queue_free()
	_sync_spirit_conversing()
	if not connected or expected != spirit_dialogue_context or expected.get("worldId") != world.get("id") or expected.get("endpoint") != active_endpoint:
		return
	if result != HTTPRequest.RESULT_SUCCESS:
		hud.fail_spirit_dialogue("此次查询未完成，可以重试。")
		return
	if code == 401 or code == 403:
		# This rejection only describes THIS HTTP attempt, not an earlier attempt
		# whose successful commit/reply could have been interrupted.
		hud.fail_spirit_dialogue("需要访问权限；请核对权限码后使用原请求核查。")
		return
	var response: Variant = JSON.parse_string(body.get_string_from_utf8())
	if not response is Dictionary or response.get("mode") not in ["facts", "model"] or not response.get("answer") is String:
		hud.fail_spirit_dialogue("没有收到可读的事实答复，可以重试。")
		return
	var response_world: Variant = response.get("worldId")
	if response_world != null and response_world != expected.worldId:
		hud.fail_spirit_dialogue("世界已变化，请等待新的快照。")
		return
	var answer: String = response.answer
	if answer.strip_edges().is_empty() or answer.length() > 8192:
		hud.fail_spirit_dialogue("没有收到可读的事实答复，可以重试。")
		return
	var status: Variant = response.get("status")
	if (code == 400 and status == "invalid") or (code == 503 and status == "unavailable"):
		var known_not_applied := code == 400 and not recovering
		if known_not_applied: _clear_spirit_dialogue_recovery()
		hud.fail_spirit_dialogue(answer.left(240), known_not_applied)
		return
	if code != 200 or status not in ["answered", "unknown"] or response_world != expected.worldId:
		hud.fail_spirit_dialogue("此次查询未完成，可以重试。")
		return
	var minute: Variant = response.get("atMinute")
	var revision: Variant = response.get("revision")
	var source_values: Variant = response.get("sources")
	if not _dialogue_number(minute) or not _dialogue_number(revision) or not source_values is Array or source_values.size() > 32:
		hud.fail_spirit_dialogue("答复的事实依据格式有误，可以重试。")
		return
	var sources: Array[String] = []
	for item in source_values:
		if not item is String or item.length() > 512:
			hud.fail_spirit_dialogue("答复的事实依据格式有误，可以重试。")
			return
		sources.append(item)
	var suggested_cmd := ""
	var raw_suggested: Variant = response.get("suggestedCommand")
	if raw_suggested is String:
		var trimmed: String = (raw_suggested as String).strip_edges()
		if not trimmed.is_empty() and trimmed.length() <= 240 and not ("\n" in trimmed) and not ("\r" in trimmed):
			suggested_cmd = trimmed
	var locate_dict := {}
	var raw_locate: Variant = response.get("locate")
	if raw_locate is Dictionary and Snapshot.valid_position(raw_locate.get("at")):
		locate_dict = {"at": raw_locate.at, "label": str(raw_locate.get("label", "山谷位置")).left(48)}
		if raw_locate.get("targetId") is String: locate_dict["targetId"] = raw_locate.targetId
		if raw_locate.get("kind") is String: locate_dict["kind"] = raw_locate.kind
	var stamp := Snapshot.world_summary({"minute":minute}).get_slice("\n", 0).trim_suffix("（世界时间）")
	stamp += " · 快照 %d" % int(revision)
	stamp += " · 模型解读" if response.get("mode") == "model" else " · 客观事实"
	var effect: Variant = response.get("effect")
	var kind := "model" if response.get("mode") == "model" else "facts"
	var tag := ""
	if effect is Dictionary:
		var labels := {"applied":"神力已施加", "scheduled":"神力已安排", "duplicate":"已核对原神力", "rejected":"神力未施加"}
		var eff_status := str(effect.get("status", ""))
		stamp += " · " + str(labels.get(eff_status, "效果未知"))
		if eff_status == "rejected":
			kind = "error"
			tag = "未施加"
		elif effect.get("origin") == "guardian":
			kind = "guardian"
			tag = "自主守护"
		else:
			kind = "miracle"
			tag = str({"applied":"神迹生效", "scheduled":"神迹已安排", "duplicate":"已核对原神力"}.get(eff_status, "神力反馈"))
	elif not suggested_cmd.is_empty():
		kind = "suggestion"
		tag = "建议确认"
	elif status == "unknown":
		stamp += " · 记录不足"
	_clear_spirit_dialogue_recovery()
	hud.finish_spirit_dialogue(answer, stamp, sources, kind, tag, suggested_cmd, locate_dict)
	if effect is Dictionary and effect.get("status") in ["applied", "scheduled"] and not busy:
		_poll()

func _dialogue_number(value: Variant) -> bool:
	return (value is int or value is float) and is_finite(value) and value >= 0 and value <= 9007199254740991

func _open_fauna(id:String) -> void:
	if not connected or not is_instance_valid(valley.fauna):return
	_clear_selection()
	fauna_panel.sync(valley.fauna.entries,str(world.id),active_endpoint)
	fauna_panel.open(id)

func _update_hud() -> void:
	hud.show_town_snapshot(world if connected else {}, active_endpoint, connected)
	hud.show_spirit(ValleySpirit.text(valley_spirit_snapshot, connected))
	var people := {}
	var places := {}
	for person in world.get("residents", []):
		people[person.id] = {"title": Snapshot.resident_name(person), "note": _location(person)}
	for building in world.get("buildings", []):
		var id := str(building.get("id", ""))
		if id.is_empty(): continue
		var kind := "可看室内" if valley.room_layouts.has(id) else "仅外观"
		var layout: Dictionary = valley.room_layouts.get(id, {})
		if layout.get("style") == "hall":
			kind = "四人共用 · 做饭与用餐"
			if world.has("mvpPantry"): kind = "做饭与用餐 · " + (Snapshot.pantry_summary(world) if connected else "食材余量已过期")
			var wc_sum := Snapshot.woodcraft_summary(world) if connected else ""
			if not wc_sum.is_empty(): kind += " · " + wc_sum
		elif layout.get("style") in ["grower", "craft", "family"]:
			var names := PackedStringArray()
			for resident in building.get("residents", []):
				var person := _resident(str(resident))
				if not person.is_empty(): names.append(Snapshot.resident_name(person))
			if not names.is_empty(): kind = "、".join(names) + ("的卧室" if names.size() == 1 else "同住")
		places[id] = {"title": _building_name(building), "note": kind, "kind": str(building.get("kind", ""))}
	for plot in world.get("plots", []):
		if not plot is Dictionary or str(plot.get("id", "")).is_empty(): continue
		places[plot.id] = {"title": GardenObservation.title(world, plot), "note": GardenObservation.stage(world, plot, agriculture_observation.get("plots", {}).get(plot.id, {})) if connected else "状态已过期", "kind": "garden"}
	var frontier_places: bool = world.get("scenario") == "frontier"
	if is_instance_valid(fauna_panel):
		if frontier_places and connected and is_instance_valid(valley.fauna):
			fauna_panel.sync(valley.fauna.entries,str(world.id),active_endpoint)
			places["frontier-fauna"]={"title":"动物与水域","note":"野生动物、畜禽与鱼群档案","kind":"fauna"}
		else:
			fauna_panel.dismiss()
	var home_at: Dictionary = world.get("map", {}).get("settlement", {})
	for resource in world.get("resources", []):
		var listed_garden_well: bool = world.get("map",{}).has("suzhouGarden") and resource.get("kind")=="spring"
		if frontier_places and not listed_garden_well and resource.get("id") != selected_resource and not home_at.is_empty():
			var site: Dictionary = resource.at
			if absi(int(site.x) - int(home_at.x)) + absi(int(site.y) - int(home_at.y)) > 24: continue
		if resource.get("kind") not in ["bush", "spring", "tree", "rock"]: continue
		places[resource.id] = {"title": _resource_title(resource), "note": _resource_stock(resource) if connected else "状态已过期", "kind": resource.kind}
	var spirit_body := Snapshot.spirit_body(world)
	if not _spirit_temple().is_empty():
		places["valley-spirit-shrine"] = {"title": _spirit_home_name(), "note": "谷灵居所 · 可进入正殿", "kind": "temple"}
	elif not spirit_body.is_empty():
		var shrine_note := "谷灵栖息处 · " + Snapshot.spirit_state_label(str(spirit_body.get("state", ""))) if connected else "状态已过期"
		places["valley-spirit-shrine"] = {"title": _spirit_home_name(), "note": shrine_note, "kind": "shrine"}
	hud.update_directory(people, places)
	var summary := Snapshot.world_summary(world) if connected else ""
	var clock := summary.get_slice("\n", 0).trim_suffix("（世界时间）") if connected else "世界时间未知"
	var transport := "已断开"
	if connected:
		transport = "世界已暂停" if world.clock.paused else "世界运行中"
		if world.clock.paused and notice_until == 0: hud.show_feedback("世界已暂停")
		elif notice_until == 0: hud.show_feedback("")
	hud.show_environment(environment_preview, float(world.get("minute", 0)), not connected)
	hud.show_transport(clock, transport, summary.get_slice("\n", 1), source_tag if connected else "")
	_update_resident_card()
	_update_place_card()
	_update_spirit_card()
	_sync_dialogue_focus()
	_update_history(people)
	hud.show_relations(world, relationship_history, connected)

func _update_resident_card() -> void:
	var person := _resident(selected_resident)
	if person.is_empty(): return
	var location := _location(person) if connected else "位置已过期"
	var action := Snapshot.life_action(person, world, valley.room_layouts) if connected else "等待新的世界快照"
	if action == "暂无进行中行为 · 决策状态未知": action = "暂无进行中的行动"
	var details := ""
	var body := Snapshot.body_reading(world, person) if connected else {}
	if connected:
		details = Snapshot.inventory_label(person) + "\n"
		details += Snapshot.thirst_label(world, person.id) + "\n\n"
		var receipts := Snapshot.decision_receipts(world, str(person.id))
		if not receipts.is_empty(): details += receipts + "\n\n"
		if frontier_supplies.get(person.id) is Dictionary: details += str(frontier_supplies[person.id].get("note", "")) + "\n\n"
		if not body.get("detail", "").is_empty(): details += body.detail + "\n\n"
		if world.has("mvpPantry"): details += Snapshot.personal_pantry_memory(person, world.get("minute")) + "\n\n"
		details += Snapshot.resident_weather_label(resident_weather, person, world.get("minute")) + "\n"
		if person.get("plan") is Dictionary: details += Snapshot.plan_summary(person) + "\n"
		details += PreservationObservation.details(preservation_observation, str(person.id)) + "\n\n"
		if world.get("mode") == "validation":
			# The older evidence view describes only a seasonal root-crop recipe.
			# Free cooking completion is recorded as a real production event.
			if world.has("mvpPantry") or not world.has("mvpClimate"):
				details += "领取与烹饪结果见山居手记。\n\n"
			else:
				details += MealObservation.details(meal_observation, str(person.id), world.get("minute")) + "\n\n"
		details += Snapshot.memory_summary(person)
	var home_id := str(person.get("homeId", ""))
	var residence := _building_name(_building(home_id)) if connected and valley.room_layouts.has(home_id) else ""
	hud.show_resident(person, location, action, details, _can_locate(person), following, residence, body)

func _occupants(id: String) -> int:
	var count := 0
	for person in world.get("residents", []):
		if person.get("inside") == id and person.get("status") == "alive" and person.get("regionalLocation") == null and person.get("residency") != "outside":
			count += 1
	return count

func _update_place_card() -> void:
	var building := _building(selected_building)
	var room := _building(valley.room_id)
	var temple := _spirit_temple()
	if valley.room_id == Valley3D.TEMPLE_ROOM_ID:
		hud.show_room(_spirit_home_name() + " · 正殿", "", "出殿")
	elif room.is_empty():
		hud.show_room("", "")
	else:
		var caption := "%s 人在室内" % _occupants(valley.room_id)
		if valley.room_id=="frontier-hall" and world.has("frontierSeasons") and not agriculture_observation.is_empty():
			caption += " · "+AgricultureObservation.seeds(agriculture_observation).replace("\n"," · ")
		if valley.room_id == "mvp-home":
			caption += " · " + ("三季公共种源" if world.get("mvpClimate", {}).get("schemaVersion") == 3 else SeedObservation.stock_label(world))
			if world.has("mvpPantry"): caption += " · " + (Snapshot.pantry_summary(world) if connected else "食材余量已过期")
			var wc_sum := Snapshot.woodcraft_summary(world) if connected else ""
			if not wc_sum.is_empty(): caption += " · " + wc_sum
		hud.show_room(_building_name(room), caption)
	if connected and selected_shrine:
		var spirit_body := Snapshot.spirit_body(world)
		if not temple.is_empty():
			var note := "谷灵居所\n拾级入正殿，瞻看谷灵塑像"
			if not spirit_body.is_empty(): note += "\n谷灵 · " + Snapshot.spirit_state_label(str(spirit_body.get("state", "")), true)
			hud.show_place("valley-spirit-shrine", _spirit_home_name(), note, true, "进入正殿")
			return
		if not spirit_body.is_empty():
			var shrine: Dictionary = spirit_body.shrineAt
			var note := "谷灵栖息之龛 · (%d, %d)\n当前状态：%s（%s）" % [int(round(float(shrine.x))), int(round(float(shrine.y))), Snapshot.spirit_state_label(str(spirit_body.get("state", ""))), Snapshot.spirit_mode_label(str(spirit_body.get("mode", "")))]
			var guard: Variant = world.get("valleySpiritGuard")
			if guard is Dictionary and guard.get("enabled") == true:
				note += "\n自主守护已开启"
			hud.show_place("valley-spirit-shrine", _spirit_home_name(), note, false)
			return
	if connected and not selected_resource.is_empty():
		var resource := _resource(selected_resource)
		if not resource.is_empty():
			var note := _resource_stock(resource) + Snapshot.resource_renewal(world, resource)
			hud.show_place(selected_resource, _resource_title(resource), note, false)
			return
	if connected and not selected_plot.is_empty():
		var plot := _plot(selected_plot)
		if not plot.is_empty():
			hud.show_place(selected_plot, GardenObservation.title(world, plot), GardenObservation.details(world, plot, (not environment_preview.is_empty() and environment_preview.get("legacyWeather") != true) or (world.get("mode") == "validation" and world.has("mvpClimate")), agriculture_observation.get("plots", {}).get(selected_plot, {})) + SoilObservation.details(soil_observation.get(selected_plot, {})), false)
			return
	if building.is_empty() or not connected:
		hud.show_place("", "", "", false)
		return
	var can_enter: bool = valley.room_layouts.has(selected_building)
	var note := "%s 人在室内" % _occupants(selected_building) if can_enter else "室内暂不可观察"
	if selected_building == "frontier-hall" and world.has("frontierSeasons") and not agriculture_observation.is_empty():
		note += "\n" + AgricultureObservation.seeds(agriculture_observation)
	if selected_building == "mvp-home" and world.has("mvpPantry"):
		note += "\n储备食材（余量）\n" + Snapshot.pantry_stock_lines(world) + "\n居民到柜领用，自行搭配烹饪。"
	if selected_building == "mvp-home": note += "\n" + (AgricultureObservation.seeds(agriculture_observation) if world.get("mvpClimate", {}).get("schemaVersion") == 3 else SeedObservation.details(world))
	if selected_building == "mvp-home": note += "\n" + PreservationObservation.station(preservation_observation)
	if selected_building == "mvp-home":
		var wc_detail := Snapshot.woodcraft_details(world)
		if not wc_detail.is_empty(): note += "\n" + wc_detail
	hud.show_place(selected_building, _building_name(building), note, can_enter)

func _update_history(people: Dictionary) -> void:
	var readers: Array[Dictionary] = []
	for id in people:
		readers.append({"id": id, "name": people[id].title})
	hud.set_journal_context(readers, connected, str(world.get("id", "")))
	# Only the small scene caption consumes the live snapshot. It must not
	# repaginate the book while someone is reading an archive page.
	var recent := ""
	if connected:
		var records := JournalRecords.from_world(world, decision_source, 1)
		if not records.is_empty(): recent = str(records[0].line)
	hud.show_recent_record(recent)

func _cancel_journal_request() -> void:
	if journal_request == null: return
	var previous := journal_request
	journal_request = null
	previous.cancel_request()
	previous.queue_free()

func _request_journal_page(day: int, person: String, category: String, cursor: String) -> void:
	_cancel_journal_request()
	if not connected or world.is_empty() or not hud.is_journal_open():
		hud.show_journal_error("山谷尚未连接；重连后可重读手记。")
		return
	if day < 0 or day > JOURNAL_LAST_POSSIBLE_DAY or category not in JOURNAL_CATEGORIES or person.length() > 180 or cursor.length() > 768:
		hud.show_journal_error("这页手记的日期或筛选有误。")
		return
	var requested_world: String = world.id
	var query := "worldId=%s&category=%s" % [requested_world.uri_encode(), category.uri_encode()]
	if day > 0: query += "&day=%d" % day
	if not person.is_empty(): query += "&person=" + person.uri_encode()
	if not cursor.is_empty(): query += "&cursor=" + cursor.uri_encode()
	var request := HTTPRequest.new()
	request.timeout = 8.0
	request.body_size_limit = JOURNAL_PAGE_BYTES
	request.max_redirects = 0
	add_child(request)
	journal_request = request
	request.request_completed.connect(_journal_page_received.bind(request, active_endpoint, requested_world, day))
	var uri := active_endpoint + "/ai-town/api/journal?" + query
	if request.request(uri, PackedStringArray(["Accept: application/json"])) != OK:
		_journal_page_received(HTTPRequest.RESULT_CANT_CONNECT, 0, PackedStringArray(), PackedByteArray(), request, active_endpoint, requested_world, day)

func _journal_page_received(result: int, code: int, _headers: PackedStringArray, body: PackedByteArray, request: HTTPRequest, endpoint: String, requested_world: String, requested_day: int) -> void:
	if request != journal_request: return
	journal_request = null
	request.queue_free()
	if not connected or not hud.is_journal_open() or endpoint != active_endpoint or requested_world != world.get("id"): return
	if result != HTTPRequest.RESULT_SUCCESS:
		hud.show_journal_error("手记未能读取，请重试。")
		return
	match code:
		404:
			hud.show_journal_error("此服务尚未开放手记档案；历史无法回看。")
			return
		409:
			hud.show_journal_error("这页手记已过期。", true)
			return
		400:
			hud.show_journal_error("这页已不在手记范围内，请更换日期或回到今日。")
			return
		200: pass
		_:
			hud.show_journal_error("手记暂不可读，请稍后重试。")
			return
	var page: Variant = JSON.parse_string(body.get_string_from_utf8())
	if not _journal_page_matches(page, requested_world, requested_day):
		hud.show_journal_error("收到的手记页无效，请重试。")
		return
	hud.apply_journal_page(page)

static func _journal_integer(value: Variant, low: int, high: int) -> bool:
	return (value is int or value is float) and is_finite(value) and value == floor(value) and value >= low and value <= high

static func _journal_text(value: Variant, limit: int) -> bool:
	return value is String and not value.strip_edges().is_empty() and value.length() <= limit

static func _journal_page_matches(page: Variant, requested_world: String, requested_day: int) -> bool:
	if not page is Dictionary or page.get("schemaVersion") != 1 or page.get("worldId") != requested_world or page.get("scope") not in ["archive", "recent"]:
		return false
	var day: Variant = page.get("day")
	var first: Variant = page.get("firstDay")
	var last: Variant = page.get("lastDay")
	if not _journal_integer(first, 1, JOURNAL_LAST_POSSIBLE_DAY) or not _journal_integer(last, int(first), JOURNAL_LAST_POSSIBLE_DAY) or not _journal_integer(day, int(first), int(last)):
		return false
	if day != (requested_day if requested_day != 0 else last): return false
	var rows: Variant = page.get("records")
	var cursor: Variant = page.get("nextCursor")
	if not rows is Array or rows.size() > 30 or not page.has("nextCursor"): return false
	if cursor != null and (not _journal_text(cursor, 768) or rows.is_empty()): return false
	var ids := {}
	for row in rows:
		if not row is Dictionary or row.get("day") != day or not _journal_integer(row.get("count"), 1, 12) or not row.get("featured") is bool:
			return false
		if not _journal_text(row.get("id"), 768) or ids.has(row.id) or not _journal_text(row.get("time"), 32) or not _journal_text(row.get("category"), 24) or not _journal_text(row.get("line"), 108) or not _journal_text(row.get("original"), 8192):
			return false
		ids[row.id] = true
	if page.has("highlights"):
		var raw_hl: Variant = page.get("highlights")
		if not raw_hl is Array or raw_hl.size() > 8: return false
		for hl in raw_hl:
			if not hl is Dictionary: return false
			if not _journal_text(hl.get("id"), 768) or not _journal_text(hl.get("time"), 32) or not _journal_text(hl.get("badge"), 24) or not _journal_text(hl.get("line"), 108):
				return false
			if hl.get("kind") not in ["dish", "woodcraft", "miracle_witness", "harvest", "relationship", "life"]:
				return false
			if hl.has("original") and (not _journal_text(hl.original, 8192) or not _journal_text(hl.get("category"), 24)):
				return false
	return true

func _notice(message: String) -> void:
	notice_until = Time.get_ticks_msec() + 3200
	hud.show_feedback(message)

func _typing_in_input() -> bool:
	var owner := get_viewport().gui_get_focus_owner()
	return owner is LineEdit or owner is TextEdit

func _process(delta: float) -> void:
	_poll_spirit_almanac(Time.get_ticks_msec())
	if audio != null:
		var weather_cond := str(environment_preview.get("condition", world.get("weather", "sun")))
		var wind_norm := float(environment_preview.get("windPermille", 200)) / 1000.0
		var is_paused: bool = not connected or world.is_empty() or world.get("clock", {}).get("paused", true) == true
		audio.update_environment(weather_cond, not valley.room_id.is_empty(), is_paused, valley.camera.size, wind_norm)
	if connected and not doorway_active and not hud.is_book_open() and not _typing_in_input() and not Input.is_key_pressed(KEY_CTRL) and not Input.is_key_pressed(KEY_META) and not Input.is_key_pressed(KEY_ALT):
		var pan_dir := Vector2.ZERO
		if Input.is_key_pressed(KEY_A) or Input.is_key_pressed(KEY_LEFT): pan_dir.x -= 1.0
		if Input.is_key_pressed(KEY_D) or Input.is_key_pressed(KEY_RIGHT): pan_dir.x += 1.0
		if Input.is_key_pressed(KEY_W) or Input.is_key_pressed(KEY_UP): pan_dir.y -= 1.0
		if Input.is_key_pressed(KEY_S) or Input.is_key_pressed(KEY_DOWN): pan_dir.y += 1.0
		if pan_dir != Vector2.ZERO:
			if following: _set_follow(false)
			if following_spirit: _set_follow_spirit(false)
			valley.pan_world_direction(pan_dir.normalized(), delta)
	if following and not valley.focus_resident(selected_resident) and not doorway_active:
		_set_follow(false)
	if following_spirit and not doorway_active and (not valley.room_id.is_empty() or not valley.focus_spirit()):
		_set_follow_spirit(false)
	if selected_shrine and valley.room_id.is_empty() and connected:
		var screen: Vector2 = valley.shrine_screen_position()
		hud.position_place(screen, get_viewport().get_visible_rect().grow(-10).has_point(screen))
	if not selected_resource.is_empty() and valley.room_id.is_empty() and connected:
		var screen: Vector2 = valley.resource_screen_position(selected_resource)
		hud.position_place(screen, get_viewport().get_visible_rect().grow(-10).has_point(screen))
	if not selected_plot.is_empty() and valley.room_id.is_empty() and connected:
		var screen: Vector2 = valley.plot_screen_position(selected_plot)
		hud.position_place(screen, get_viewport().get_visible_rect().grow(-10).has_point(screen))
	if not selected_building.is_empty() and valley.room_id.is_empty() and connected:
		var screen: Vector2 = valley.building_screen_position(selected_building)
		var view := get_viewport().get_visible_rect().grow(-10)
		hud.position_place(screen, view.has_point(screen))
	if notice_until != 0 and Time.get_ticks_msec() >= notice_until:
		notice_until = 0
		if connected:
			hud.show_feedback("世界已暂停" if world.clock.paused else "")
		else:
			hud.show_feedback("未连接 · 画面已过期")

func _over_controls(point: Vector2) -> bool:
	return (is_instance_valid(fauna_panel) and fauna_panel.visible and fauna_panel.get_global_rect().has_point(point)) or (hud != null and hud.covers_screen_point(point))

func _input(event: InputEvent) -> void:
	if audio != null and not audio.unlocked:
		if (event is InputEventMouseButton and event.pressed) or (event is InputEventKey and event.pressed) or (event is InputEventScreenTouch and event.pressed):
			audio.unlock()
	if event is InputEventMouseMotion and _over_controls(event.position):
		Input.set_default_cursor_shape(Input.CURSOR_ARROW)
		hud.set_hover("", Vector2.ZERO)
	if event is InputEventMouseButton and event.button_index == pointer_button and not event.pressed and _over_controls(event.position):
		_end_pointer()

func _end_pointer() -> void:
	Input.set_default_cursor_shape(Input.CURSOR_ARROW)
	dragging = false
	pointer_button = MOUSE_BUTTON_NONE

func _notification(what: int) -> void:
	if what == NOTIFICATION_APPLICATION_FOCUS_OUT: _end_pointer()

func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed:
		if event.keycode == KEY_ESCAPE:
			var focus_owner := get_viewport().gui_get_focus_owner()
			if focus_owner is LineEdit or focus_owner is TextEdit:
				var has_text := (focus_owner is LineEdit and not (focus_owner as LineEdit).text.is_empty()) or (focus_owner is TextEdit and not (focus_owner as TextEdit).text.is_empty())
				focus_owner.release_focus()
				if has_text:
					get_viewport().set_input_as_handled()
					return
			if not hud.close_book():
				if not valley.room_id.is_empty(): _leave_room()
				elif hud.has_drawer(): hud.close_drawer()
				elif following or following_spirit:
					_set_follow(false)
					_set_follow_spirit(false)
				elif not selected_resident.is_empty() or not selected_building.is_empty() or not selected_plot.is_empty() or not selected_resource.is_empty() or selected_spirit or selected_shrine:
					_clear_selection()
			get_viewport().set_input_as_handled()
			return
		if not event.echo and not event.ctrl_pressed and not event.meta_pressed and not event.alt_pressed and not _typing_in_input() and not hud.is_book_open():
			match event.keycode:
				KEY_Q, KEY_MINUS, KEY_KP_SUBTRACT:
					valley.zoom(1.18)
					get_viewport().set_input_as_handled()
					return
				KEY_E, KEY_EQUAL, KEY_PLUS, KEY_KP_ADD:
					valley.zoom(.85)
					get_viewport().set_input_as_handled()
					return
				KEY_R:
					hud.set_hover("", Vector2.ZERO)
					_recenter()
					get_viewport().set_input_as_handled()
					return
				KEY_G:
					_locate_spirit()
					get_viewport().set_input_as_handled()
					return
	if event is InputEventMouse and _over_controls(event.position): return
	if event is InputEventMouseButton:
		if event.pressed and event.button_index in [MOUSE_BUTTON_WHEEL_UP, MOUSE_BUTTON_WHEEL_DOWN]:
			valley.zoom(.87 if event.button_index == MOUSE_BUTTON_WHEEL_UP else 1.15)
		if event.button_index in [MOUSE_BUTTON_LEFT, MOUSE_BUTTON_MIDDLE]:
			if event.pressed and pointer_button == MOUSE_BUTTON_NONE:
				pointer_start = event.position
				pointer_button = event.button_index
			elif not event.pressed and event.button_index == pointer_button:
				var click: bool = pointer_button == MOUSE_BUTTON_LEFT and not dragging and event.position.distance_to(pointer_start) < 6.0
				_end_pointer()
				if click: _inspect_at(event.position)
	if event is InputEventMouseMotion:
		if pointer_button == MOUSE_BUTTON_NONE:
			_hover_at(event.position)
			return
		if not dragging and event.position.distance_to(pointer_start) >= 6.0:
			dragging = true
			Input.set_default_cursor_shape(Input.CURSOR_MOVE)
			hud.set_hover("", Vector2.ZERO)
			_set_follow(false)
			_set_follow_spirit(false)
		if dragging: valley.pan(event.relative)

func _inspect_at(position: Vector2) -> void:
	if not connected or valley.room_id == Valley3D.TEMPLE_ROOM_ID: return
	hud.set_hover("", Vector2.ZERO)
	var target: Dictionary = valley.pick(position)
	if target.has("fauna"):
		_open_fauna(str(target.fauna))
	elif target.has("spirit"):
		_choose_spirit(false)
	elif target.has("temple_entry"):
		_choose_shrine(false)
		_enter_selected_building(str(target.temple_entry))
	elif target.has("shrine"):
		_choose_shrine(false)
	elif target.has("resident"):
		_choose_resident(target.resident)
	elif target.has("resource"):
		_choose_resource(target.resource, false)
	elif target.has("plot"):
		_choose_plot(target.plot, false)
	elif target.has("building"):
		_choose_building(target.building, false)
	else:
		_clear_selection()

func _hover_at(position: Vector2) -> void:
	if not connected or Time.get_ticks_msec() - hover_checked_at < 90: return
	hover_checked_at = Time.get_ticks_msec()
	var target: Dictionary = valley.pick(position)
	var caption := ""
	if target.has("fauna") and is_instance_valid(valley.fauna):
		caption = str(valley.fauna.entries.get(target.fauna,{}).get("name",""))
	elif target.has("spirit"):
		var body := Snapshot.spirit_body(world)
		caption = "谷灵 · " + Snapshot.spirit_state_label(str(body.get("state", "")), not _spirit_temple().is_empty())
	elif target.has("temple_entry"):
		caption = "进入正殿"
	elif target.has("shrine") and not selected_shrine:
		caption = _spirit_home_name()
	elif target.has("resident") and target.resident != selected_resident:
		caption = Snapshot.resident_name(_resident(target.resident))
	elif target.has("resource") and target.resource != selected_resource:
		caption = _resource_title(_resource(target.resource))
	elif target.has("plot") and target.plot != selected_plot:
		caption = GardenObservation.title(world, _plot(target.plot))
	elif target.has("building") and target.building != selected_building:
		caption = _building_name(_building(target.building))
	hud.set_hover(caption, position)
	Input.set_default_cursor_shape(Input.CURSOR_POINTING_HAND if not target.is_empty() else Input.CURSOR_ARROW)
