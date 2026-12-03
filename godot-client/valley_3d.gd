extends Node3D
const Art = preload("res://valley_interface_style.gd")
const Craft = preload("res://valley_craft.gd")
const Architecture = preload("res://valley_architecture.gd")
const Botany = preload("res://valley_botany.gd")
const RoomArt = preload("res://valley_room_art.gd")
const FrontierFauna = preload("res://frontier_fauna.gd")
const FrontierResources = preload("res://frontier_resources.gd")
const SuzhouGarden = preload("res://suzhou_garden.gd")
const TempleInterior = preload("res://suzhou_temple_interior.gd")
const Ground = preload("res://valley_ground.gd")
const PainterlyResident = preload("res://painterly_resident.gd")
const SpiritEntity = preload("res://valley_spirit_entity.gd")
const SpiritVFX = preload("res://valley_spirit_vfx.gd")
# Read-only presentation: every interactive object is anchored to snapshot data.
const Snapshot = preload("res://snapshot.gd")
const Movement = preload("res://completed_movement.gd")
const MIST_BACKDROP = preload("res://art/valley-mists-v1.png")
const LONG_CREEK_BACKDROP = preload("res://art/long-creek-mists-v1.png")
const MEADOW = preload("res://art/courtyard-meadow-v1.png")
const GROUND_SHADER = preload("res://art/courtyard_ground.gdshader")
const SHADOW_SHADER = preload("res://art/courtyard_shadow.gdshader")
const DISC_SHADER = preload("res://art/spirit_ground_disc.gdshader")
const TILE_COLORS := {"grass": 0, "path": 1, "water": 2, "soil": 3, "sand": 4, "road": 5, "bridge": 6, "cliff": 7}
var room_id := ""
var room_layouts := {}
var room_world := ""
var show_place_labels := false
var camera: Camera3D
var sun: DirectionalLight3D
var backdrop: TextureRect
var environment_preview: Dictionary = {}
var agriculture_observation: Dictionary = {}
var soil_observation: Dictionary = {}
var spirit_counsel: Dictionary = {}
var sky_environment: Environment
var building_doors := {}
var plot_positions := {}
var resource_positions := {}
var terrain: Node3D
var actors: Node3D
var spirit_root: Node3D
var vfx_root: SpiritVFX
var spirit_entity: SpiritEntity
var shrine_node: Node3D
var shrine_tile := Vector2i(-999, -999)
var temple_site: Dictionary = {}
var spirit_selected := false
var spirit_conversing := false
var spirit_conversing_target: Variant = null
var ground_material: ShaderMaterial
var contact_shadow_material: ShaderMaterial
var contact_shadow_mesh: PlaneMesh
var current_world_id := ""
var world_paused := true
var world_connected := false
var map_bounds := Vector2(48.0, 36.0)
var suzhou_camera := false
var daylight_level := 1.0
var weather_condition := "sun"
var weather_wind := 0.22
var water_phase := 0.0
var wind_phase := 0.0
var focus := Vector3(16, 0, 12)
var map_key := ""
var people := {}
var residents_root: Node3D
var motions := {}
var last_revision := -1
var camera_focus := Vector3(16, 0, 12)
var camera_size := 26.0
var outdoor_focus := Vector3.ZERO
var outdoor_size := 26.0
var outdoor_span := Vector2.ZERO
var outdoor_fit := true
var outdoor_dimensions := Vector2i.ZERO
var frame_span := Vector2.ZERO
var fit_view := true
const CAMERA_BOOM := Vector3(23, 32, 31)
const SNAPSHOT_SECONDS := 2.0
const WALK_PLAYBACK_SECONDS := SNAPSHOT_SECONDS + 0.25
const DOORWAY_SECONDS_PER_TILE := 0.35
const TEMPLE_ROOM_ID := "suzhou-temple"

var craft := Craft.new()
var suzhou_garden := SuzhouGarden.new(craft)
var architecture := Architecture.new(craft)
var plants := Botany.new(craft, CAMERA_BOOM)
var room_art := RoomArt.new(craft, architecture)
var room_terrain_key := ""
var garden_key := 0
var fauna: FrontierFauna
var frontier_resources: FrontierResources
var frontier_source_key := -1
var frontier_topography := ""
var frontier_tiles: Array = []
var frontier_texture: ImageTexture
var frontier_tile_version := 0
var frontier_building_key := -1
var frontier_buildings: Node3D

const DOORWAY_PLAYBACK_SECONDS := .82
# Replay confirmed travel over the snapshot interval, including partial steps.
func _process(delta: float) -> void:
	var ease := 1.0 - exp(-10.0 * delta)
	if fit_view:
		camera_size = _fitted_size()
	camera_focus = camera_focus.lerp(focus, ease)
	camera.size = lerpf(camera.size, camera_size, ease)
	position_camera()
	for id in people:
		if not motions.has(id): people[id].advance_activity(delta)
	for id in motions.keys():
		var motion: Dictionary = motions[id]
		motion.elapsed = minf(motion.duration, motion.elapsed + maxf(delta, 0.0))
		var offsets: PackedFloat32Array = motion.offsets
		var distance: float = motion.elapsed / motion.duration * offsets[-1]
		var edge: int = motion.edge
		while edge < offsets.size() - 2 and distance >= offsets[edge + 1]:
			edge += 1
		motion.edge = edge
		motion.distance = distance
		var weight := inverse_lerp(offsets[edge], offsets[edge + 1], distance)
		var actor: Node3D = people[id]
		var start: Vector3 = motion.path[edge]
		var target: Vector3 = motion.path[edge+1]
		actor.position = start.lerp(target, weight)
		var direction := target - start
		var facing := atan2(-direction.x, -direction.z)
		var angle: float = motion.angle
		if edge > 0:
			var prior: Vector3 = start - motion.path[edge-1]
			angle = atan2(-prior.x, -prior.z)
		actor.rotation.y = lerp_angle(angle, facing, weight)
		actor.present_pose(true, fposmod(motion.phase + distance * TAU, TAU))
		if motion.elapsed >= motion.duration:
			motions.erase(id)
			actor.present_pose(false, 0.0)
	var height := maxf(1.0, get_viewport().get_visible_rect().size.y)
	for actor in people.values():
		actor.advance_spacing(delta)
		var caption: Label3D = actor.presentation.get_node("NameCaption")
		if caption.visible:
			caption.pixel_size = minf(.012, 25.0 * camera.size / (height * caption.font_size))
	var active_anim := world_connected and not world_paused
	if active_anim and room_id.is_empty():
		water_phase = fposmod(water_phase + maxf(delta, 0.0) * 0.55, TAU * 24.0)
		wind_phase = fposmod(wind_phase + maxf(delta, 0.0) * (1.25 + weather_wind * 1.45), TAU * 24.0)
		if ground_material != null and is_instance_valid(ground_material):
			ground_material.set_shader_parameter("water_phase", water_phase)
		plants.update_wind(wind_phase, 0.018 + weather_wind * 0.028)
	var counsel_active := _has_active_counsel()
	if room_id.is_empty() and spirit_entity != null and is_instance_valid(spirit_entity) and spirit_entity.visible:
		spirit_entity.set_daylight(daylight_level)
		spirit_entity.set_counsel_active(counsel_active)
		spirit_entity.advance(delta, not active_anim, _spirit_focus_world_pos())
		spirit_entity.update_caption_scale(camera.size, height)
		if shrine_node != null and is_instance_valid(shrine_node) and shrine_node.visible:
			shrine_node.update_glow(daylight_level, spirit_entity.spirit_state == "resting" or spirit_entity.guardian_active, spirit_entity.anim_phase, counsel_active)
	elif room_id.is_empty() and shrine_node != null and is_instance_valid(shrine_node) and shrine_node.visible:
		shrine_node.update_glow(daylight_level, false, water_phase, counsel_active)
	if vfx_root != null and is_instance_valid(vfx_root):
		vfx_root.advance(delta, not active_anim, camera_focus, camera.size, weather_condition, weather_wind, room_id)

func settle_motion() -> void:
	for id in motions:
		people[id].position = motions[id].path[-1]
		var direction: Vector3 = motions[id].path[-1] - motions[id].path[-2]
		people[id].rotation.y = atan2(-direction.x, -direction.z)
	motions.clear()
	for actor in people.values(): actor.set_activity_pose({}, false)

func clear_people() -> void:
	motions.clear()
	people.clear()
	clear_children(residents_root)

func _walk_points(path: Array, on_land := false) -> Array[Vector3]:
	var points: Array[Vector3] = []
	for at in path:
		var height := _deck_height_at(int(at.x),int(at.y)) if on_land else 0.0
		points.append(Vector3(at.x, height, at.y))
	return points

func _deck_height_at(x: int, y: int) -> float:
	return float(suzhou_garden.deck_heights.get(Vector2i(x,y),0.0))

func _start_walk(id: String, points: Array[Vector3], doorway := false) -> float:
	if points.size() < 2 or not people.has(id): return 0.0
	var actor: PainterlyResident = people[id]
	var playing: Dictionary = motions.get(id, {})
	var anchor: Vector3 = actor.position if playing.is_empty() else playing.path[-1]
	if not points[0].is_equal_approx(anchor):
		var first := points[0]
		var next := points[1]
		if not is_equal_approx(first.distance_to(anchor) + anchor.distance_to(next), first.distance_to(next)):
			return 0.0
		points[0] = anchor
	var phase := 0.0
	if not playing.is_empty():
		var remainder: Array[Vector3] = [actor.position]
		remainder.append_array(playing.path.slice(playing.edge + 1))
		remainder.append_array(points.slice(1))
		points = remainder
		phase = fposmod(playing.phase + playing.distance * TAU, TAU)
	if points.size() > 2 * (Movement.MAX_ACTOR_STEPS + 2): return 0.0
	var path: Array[Vector3] = [points[0]]
	var offsets := PackedFloat32Array([0.0])
	for point in points.slice(1):
		var distance := path[-1].distance_to(point)
		if distance <= 0.00001: continue
		path.append(point)
		offsets.append(offsets[-1] + distance)
	if path.size() < 2: return 0.0
	var duration := WALK_PLAYBACK_SECONDS
	if doorway: duration = minf(DOORWAY_PLAYBACK_SECONDS, DOORWAY_SECONDS_PER_TILE * offsets[-1])
	motions[id] = {"path":path, "offsets":offsets, "elapsed":0.0, "duration":duration,
		"edge":0, "distance":0.0, "angle":actor.rotation.y, "phase":phase}
	return duration

# The short offset belongs to the rendered threshold, not the resident's grid position.
func walk_doorway(id: String, path: Array, offset: Vector3, arriving: bool) -> float:
	if path.is_empty() or not people.has(id): return 0.0
	var points := _walk_points(path)
	if arriving:
		var actor: PainterlyResident = people[id]
		actor.position = points[0] - offset
		actor.rotation.y = atan2(-offset.x, -offset.z)
		points.push_front(actor.position)
		var target: Vector3 = actor.get_meta("target", points[-1])
		if not target.is_equal_approx(points[-1]): points.append(target)
	else:
		points.append(points[-1] + offset)
	return _start_walk(id, points, true)

func match_follow_view(id: String, size: float) -> void:
	if focus_resident(id):
		fit_view = false
		camera_size = size
		_settle_camera()

func _travel_position(person: Dictionary, cell: Vector3, world: Dictionary, room: Dictionary, on_land: bool) -> Vector3:
	var activity: Variant = person.get("activity")
	if not activity is Dictionary: return cell
	var route: Variant = activity if room.is_empty() else activity.get("room")
	if not route is Dictionary or not route.get("path") is Array or route.path.is_empty(): return cell
	if not room.is_empty() and route.get("buildingId") != room_id: return cell
	var progress: Variant = route.get("travelProgress" if room.is_empty() else "progress")
	if not Movement.nonnegative_number(progress) or progress <= 0.0 or progress >= 1.0: return cell
	var at: Variant = route.path[0]
	if room.is_empty():
		if not Movement.point(at, world): return cell
	elif not Snapshot.resident_room_position(at, room):
		return cell
	var height := _deck_height_at(int(at.x),int(at.y)) if on_land else 0.0
	var next := Vector3(at.x, height, at.y)
	if absf(next.x - cell.x) + absf(next.z - cell.z) != 1.0: return cell
	return cell.lerp(next, float(progress))

func _show_resident(person: Dictionary, cell: Vector3, world: Dictionary, path: Array, animate: bool, pose_enabled: bool, room: Dictionary = {}, on_land := false) -> void:
	var id: String = person.id
	var target := _travel_position(person, cell, world, room, on_land)
	var actor: PainterlyResident = people.get(id)
	var created := actor == null
	if created:
		actor = create_person(person)
		residents_root.add_child(actor)
		people[id] = actor
		_add_resident_caption(actor, person)
		actor.position = target
	if created or actor.get_meta("target", target) != target or not path.is_empty():
		var points := _walk_points(path,on_land)
		var duration := 0.0
		if animate:
			if points.is_empty() and not created and actor.get_meta("cell", cell) == cell:
				points = [cell]
			if not points.is_empty() and points[-1] == cell:
				if not target.is_equal_approx(cell): points.append(target)
				if created: actor.position = points[0]
				duration = _start_walk(id, points)
		if duration == 0.0:
			motions.erase(id)
			actor.position = target
	actor.update_appearance(person)
	actor.update_provisions(person, world, room)
	if not room.is_empty(): actor.update_bed_pose(person, room)
	actor.set_activity_pose(person, pose_enabled, not motions.has(id))
	actor.set_meta("cell", cell)
	actor.set_meta("target", target)

func _finish_residents(visible_ids: Dictionary, selected: String, settle_spacing: bool) -> void:
	for id in people.keys():
		if not visible_ids.has(id):
			motions.erase(id)
			residents_root.remove_child(people[id])
			people[id].queue_free()
			people.erase(id)
	_space_residents(settle_spacing)
	select_resident(selected)

func _ready() -> void:
	terrain = Node3D.new()
	add_child(terrain)
	residents_root = Node3D.new()
	add_child(residents_root)
	actors = Node3D.new()
	add_child(actors)
	spirit_root = Node3D.new()
	spirit_root.name = "SpiritRoot"
	add_child(spirit_root)
	vfx_root = SpiritVFX.new()
	add_child(vfx_root)
	contact_shadow_material = ShaderMaterial.new()
	contact_shadow_material.shader = DISC_SHADER
	contact_shadow_material.set_shader_parameter("shadow_color", Color("393f37"))
	contact_shadow_material.set_shader_parameter("shadow_alpha", 0.25)
	contact_shadow_material.set_shader_parameter("mist_alpha", 0.0)
	contact_shadow_mesh = PlaneMesh.new()
	contact_shadow_mesh.size = Vector2(0.84, 0.84)
	camera = Camera3D.new()
	camera.projection = Camera3D.PROJECTION_ORTHOGONAL
	camera.size = camera_size
	camera.far = 200
	add_child(camera)
	camera.current = true
	position_camera()
	sun = DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-49, -40, 0)
	sun.shadow_blur = 2.3
	sun.shadow_opacity = .74
	sun.light_color = Color("fff4e4")
	sun.light_energy = 0.68
	sun.shadow_enabled = true
	add_child(sun)
	var sheet := CanvasLayer.new()
	sheet.layer = -1
	add_child(sheet)
	backdrop = TextureRect.new()
	backdrop.texture = MIST_BACKDROP
	backdrop.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
	backdrop.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	backdrop.mouse_filter = Control.MOUSE_FILTER_IGNORE
	sheet.add_child(backdrop)
	backdrop.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var environment := WorldEnvironment.new()
	var env := Environment.new()
	sky_environment = env
	env.background_mode = Environment.BG_CANVAS
	env.background_canvas_max_layer = -1
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color("d8e0d6")
	env.ambient_light_energy = 0.51
	environment.environment = env
	add_child(environment)

# Presentation only: consume the same authoritative minute as the observer clock.
# No wall-clock interpolation: paused or disconnected worlds retain their light.
func update_daylight(world: Dictionary) -> void:
	var minute = world.get("minute")
	if not (minute is int or minute is float) or not is_finite(minute) or minute < 0 or minute > 9007199254740991:
		return
	var hour := fmod(float(minute), 1440.0) / 60.0
	var elevation := sin((hour - 6.0) / 24.0 * TAU)
	var time_daylight := smoothstep(-0.15, 0.35, elevation)
	var twilight := (1.0 - absf(time_daylight * 2.0 - 1.0))
	if not environment_preview.is_empty() and environment_preview.get("legacyWeather") != true:
		var level: float = clampf(float(environment_preview.daylightPermille) / 1000.0, 0.0, 1.0)
		var cloud: float = clampf(float(environment_preview.cloudPermille) / 1000.0, 0.0, 1.0)
		var cond: String = str(environment_preview.get("condition", "sun"))
		daylight_level = level
		weather_condition = cond
		weather_wind = clampf(float(environment_preview.get("windPermille", 220)) / 1000.0, 0.0, 1.0)
		var warm_dusk := twilight * (1.0 - cloud * 0.68) * 0.30
		var rain_factor := 0.85 if cond == "rain" else (0.65 if cond == "mixed" else 0.0)
		var snow_factor := 0.75 if cond == "snow" else (0.40 if cond == "mixed" else 0.0)
		# Readability exposure is not sunlight or crop energy.
		sun.light_energy = lerpf(0.30, 0.70, level) * lerpf(1.0, 0.78, rain_factor)
		sun.shadow_opacity = lerpf(0.74, 0.44, maxf(cloud * 0.75, rain_factor))
		var sun_col := Color("b6c6df").lerp(Color("fff4e4"), level).lerp(Color("f4bf92"), warm_dusk)
		sun_col = sun_col.lerp(Color("bfd0d5"), clampf(cloud * 0.24 + rain_factor * 0.26, 0.0, 0.58))
		sun_col = sun_col.lerp(Color("e6eef2"), snow_factor * 0.22)
		sun.light_color = sun_col
		var bg := Color("a8b8cb").lerp(Color.WHITE, level).lerp(Color("f2dec7"), warm_dusk * 0.95)
		bg = bg.lerp(Color("a2b7bf"), clampf(cloud * 0.22 + rain_factor * 0.26, 0.0, 0.50))
		bg = bg.lerp(Color("dfe7ec"), snow_factor * 0.22)
		backdrop.modulate = bg
		var amb := Color("a6b5d3").lerp(Color("d8e0d6"), level).lerp(Color("c3cfd1"), rain_factor * 0.28)
		amb = amb.lerp(Color("d9e3e8"), snow_factor * 0.25)
		sky_environment.ambient_light_color = amb
		var amb_energy := lerpf(0.57, 0.52, level)
		if not room_id.is_empty():
			amb_energy = maxf(amb_energy, 0.58)
		sky_environment.ambient_light_energy = amb_energy
		return
	daylight_level = time_daylight
	var is_legacy_rain: bool = (environment_preview.get("legacyWeather") == true and environment_preview.get("condition") == "rain") or (environment_preview.is_empty() and world.get("weather") == "rain")
	weather_condition = "rain" if is_legacy_rain else "sun"
	weather_wind = 0.42 if is_legacy_rain else 0.20
	# Keep the hand-painted scene readable at night; this is not real moonlight.
	sun.light_energy = lerpf(0.29, 0.68, time_daylight)
	sun.shadow_opacity = 0.48 if is_legacy_rain else 0.74
	sun.light_color = Color("acc2e4").lerp(Color("fff4e4"), time_daylight).lerp(Color("f5bd91"), twilight * .35)
	backdrop.modulate = Color("acbbcc").lerp(Color.WHITE, time_daylight).lerp(Color("f2dfc9"), twilight * .38)
	sky_environment.ambient_light_color = Color("a6b5d3").lerp(Color("d8e0d6"), time_daylight)
	var base_amb := lerpf(0.56, 0.51, time_daylight)
	if not room_id.is_empty():
		base_amb = maxf(base_amb, 0.58)
	sky_environment.ambient_light_energy = base_amb
	if is_legacy_rain:
		# Artistic presentation of the actual legacy rainy state, without
		# fabricating numeric weather measurements or changing simulation.
		sun.light_energy *= 0.74
		sun.light_color = sun.light_color.lerp(Color("b9cbd0"), 0.42)
		backdrop.modulate = backdrop.modulate.lerp(Color("9cb2bb"), 0.30)
		sky_environment.ambient_light_color = sky_environment.ambient_light_color.lerp(Color("bfd0d4"), 0.26)

func position_camera() -> void:
	if room_id == TEMPLE_ROOM_ID:
		camera.projection = Camera3D.PROJECTION_PERSPECTIVE
		camera.near = .1
		camera.far = 65.0
		camera.fov = 62.0
		camera.position = camera_focus
		camera.look_at(TempleInterior.ALTAR_LOOK)
		return
	camera.projection = Camera3D.PROJECTION_ORTHOGONAL
	camera.near = .05
	var distance := CAMERA_BOOM.length()
	if room_id.is_empty() and (map_bounds.x >= 256 or suzhou_camera):
		distance = maxf(distance,camera.size * 1.65)
	camera.far = maxf(200.0,distance * 2.2)
	camera.position = camera_focus + CAMERA_BOOM.normalized() * distance
	camera.look_at(camera_focus)

func _settle_camera() -> void:
	camera_focus = focus
	camera.size = camera_size
	position_camera()

func _fitted_size() -> float:
	var viewport := get_viewport().get_visible_rect().size
	var width := maxf(viewport.x - 100, 1)
	var height := maxf(viewport.y - 154, 1)
	var scale_factor := maxf(frame_span.x / width, frame_span.y / height)
	return maxf(viewport.y * scale_factor, 9.0)

static func _is_long_valley(world: Dictionary) -> bool:
	return str(world.id).begins_with("godot-mvp-") and world.map.width == 48 and world.map.height == 36

static func _is_frontier(world: Dictionary) -> bool:
	return (world.get("mode") == "formal" and world.get("scenario") == "frontier") or (world.get("basinObserverView") == true and world.get("mvpBasin") is Dictionary)

func center(world: Dictionary, immediate := false) -> void:
	if world.is_empty(): return
	if room_id == TEMPLE_ROOM_ID:
		fit_view = false
		focus = TempleInterior.ENTRY_EYE
		_settle_camera()
		return
	var garden: Dictionary = world.map.get("suzhouGarden", {})
	suzhou_camera = garden.get("version") == 1
	fit_view = true
	var extents: Vector3
	if room_layouts.has(room_id):
		var room: Dictionary = room_layouts[room_id]
		focus = Vector3((room.width - 1) * .5, .9, (room.height + 1) * .5)
		extents = Vector3(room.width + .65, 2.9, room.height - 1)
	else:
		focus = Vector3((world.map.width - 1) * .5, .9, (world.map.height - 1) * .5)
		extents = Vector3(world.map.width + 1.8, 4.7, world.map.height + 1.8)
		if _is_long_valley(world):
			focus.y = 1.25
			extents = Vector3(world.map.width + 3.0, 5.6, world.map.height + 2.4)
	var back := CAMERA_BOOM.normalized()
	var right := Vector3.UP.cross(back).normalized()
	var up := back.cross(right)
	frame_span = Vector2(extents.dot(right.abs()), extents.dot(up.abs()))
	camera_size = _fitted_size()
	if immediate and room_id.is_empty() and _is_frontier(world) and Snapshot.valid_position(world.map.get("settlement")):
		fit_view = false
		map_bounds = Vector2(world.map.width,world.map.height)
		focus = Vector3(world.map.settlement.x,.7,world.map.settlement.y)
		camera_size = 36
		if suzhou_camera:
			# Share the opening frame between the occupied hall and the principal pond.
			var largest := 0.0
			var pond_center := focus
			for area in garden.get("lakeAreas", []):
				var surface := float(area.width) * float(area.height)
				if surface > largest:
					largest = surface
					pond_center = Vector3(area.x + (area.width-1)*.5, focus.y, area.y + (area.height-1)*.5)
			focus = focus.lerp(pond_center, .32)
			camera_size = 29
	if immediate or not room_id.is_empty(): _settle_camera()

func _clamp_focus(goal: Vector3) -> Vector3:
	if room_id == TEMPLE_ROOM_ID:
		return Vector3(clampf(goal.x, TempleInterior.VIEW_MIN.x, TempleInterior.VIEW_MAX.x),
			TempleInterior.ENTRY_EYE.y, clampf(goal.z, TempleInterior.VIEW_MIN.y, TempleInterior.VIEW_MAX.y))
	if not room_id.is_empty() and room_layouts.has(room_id):
		var room: Dictionary = room_layouts[room_id]
		return Vector3(
			clampf(goal.x, -2.5, float(room.width) + 1.5),
			goal.y,
			clampf(goal.z, -0.5, float(room.height) + 3.5)
		)
	var max_x := maxf(map_bounds.x, 8.0)
	var max_z := maxf(map_bounds.y, 8.0)
	return Vector3(
		clampf(goal.x, -4.5, max_x + 3.5),
		goal.y,
		clampf(goal.z, -4.5, max_z + 3.5)
	)

func pan(delta: Vector2) -> void:
	if room_id == TEMPLE_ROOM_ID:
		focus = _clamp_focus(focus - Vector3(delta.x, 0.0, delta.y) * .015)
		return
	fit_view = false
	var scale_factor := camera.size / get_viewport().get_visible_rect().size.y
	var up := Vector3(camera.global_basis.y.x, 0, camera.global_basis.y.z)
	var offset := (camera.global_basis.x * delta.x + up * delta.y / maxf(up.length_squared(), .2)) * scale_factor
	camera_focus = _clamp_focus(camera_focus - offset)
	focus = camera_focus
	position_camera()

func pan_world_direction(direction: Vector2, delta: float) -> void:
	if direction.length_squared() <= 0.0001 or delta <= 0.0:
		return
	if room_id == TEMPLE_ROOM_ID:
		focus = _clamp_focus(focus + Vector3(direction.x, 0.0, direction.y) * delta * 3.2)
		return
	fit_view = false
	var input_dir := direction.normalized() if direction.length() > 1.0 else direction
	var right := Vector3(camera.global_basis.x.x, 0.0, camera.global_basis.x.z).normalized()
	var up := Vector3(camera.global_basis.y.x, 0.0, camera.global_basis.y.z).normalized()
	var speed := maxf(camera.size * 0.92, 8.0)
	var move := (right * input_dir.x - up * input_dir.y) * speed * delta
	focus = _clamp_focus(focus + move)

func frame_point(x: float, y: float, close := true) -> void:
	if not is_finite(x) or not is_finite(y):
		return
	fit_view = false
	focus = _clamp_focus(Vector3(x, 0.55, y))
	if close:
		camera_size = 12.5

func select_spirit(is_selected: bool) -> void:
	spirit_selected = is_selected
	if spirit_entity != null and is_instance_valid(spirit_entity):
		spirit_entity.set_selected(is_selected)

func focus_spirit() -> bool:
	if not room_id.is_empty() or spirit_entity == null or not is_instance_valid(spirit_entity) or not spirit_entity.visible or not spirit_entity.has_position:
		return false
	focus = _clamp_focus(spirit_entity.focus_anchor())
	return true

func frame_spirit() -> void:
	if not focus_spirit():
		return
	fit_view = false
	camera_size = 11.5

func spirit_screen_position() -> Vector2:
	if not room_id.is_empty() or spirit_entity == null or not is_instance_valid(spirit_entity) or not spirit_entity.visible or not spirit_entity.has_position:
		return Vector2(-10000, -10000)
	return camera.unproject_position(spirit_entity.position + Vector3(0.0, spirit_entity.current_hover_y + 0.15, 0.0))

func frame_shrine() -> void:
	if not room_id.is_empty(): return
	if not temple_site.is_empty():
		fit_view = false
		var hall: Dictionary = temple_site.hall
		var court: Dictionary = temple_site.court
		var midpoint_z: float = (hall.y + court.y + court.height - 1.0) * .5
		focus = _clamp_focus(Vector3(hall.x+(hall.width-1)*.5, 2.5, midpoint_z))
		var extent := Vector3(maxf(hall.width,court.width)+2, 9.5, court.y+court.height-hall.y+2)
		var back := CAMERA_BOOM.normalized()
		var right := Vector3.UP.cross(back).normalized()
		var up := back.cross(right)
		var view := get_viewport().get_visible_rect().size
		var aspect := maxf(1.0, view.x) / maxf(1.0, view.y)
		camera_size = maxf(extent.dot(up.abs()), extent.dot(right.abs()) / aspect) * 1.10
	elif is_instance_valid(shrine_node) and shrine_node.visible:
		fit_view = false
		focus = _clamp_focus(shrine_node.position + Vector3(0.0, 0.55, 0.0))
		camera_size = 11.5

func shrine_screen_position() -> Vector2:
	if room_id.is_empty():
		var entrance: Variant = temple_site.get("altar")
		if Snapshot.valid_position(entrance):
			return camera.unproject_position(Vector3(entrance.x, .3, entrance.y))
		if is_instance_valid(shrine_node) and shrine_node.visible:
			return camera.unproject_position(shrine_node.position + Vector3(0.0, 0.68, 0.0))
	return Vector2(-10000, -10000)

func set_spirit_conversing(active: bool, look_at_world: Variant = null) -> void:
	spirit_conversing = active
	spirit_conversing_target = look_at_world if active else null
	if spirit_entity != null and is_instance_valid(spirit_entity):
		spirit_entity.set_conversing(active, look_at_world)

func trigger_miracle_vfx(miracle: Dictionary) -> void:
	if vfx_root == null or not is_instance_valid(vfx_root) or miracle.is_empty():
		return
	var fallback := camera_focus
	if spirit_entity != null and is_instance_valid(spirit_entity) and spirit_entity.has_position:
		fallback = spirit_entity.position
	elif shrine_node != null and is_instance_valid(shrine_node):
		fallback = shrine_node.position
	vfx_root.spawn_miracle(miracle, fallback)

func trigger_witness_vfx(witness_event: Dictionary) -> void:
	if vfx_root == null or not is_instance_valid(vfx_root) or witness_event.is_empty():
		return
	var mw: Variant = witness_event.get("miracleWitness")
	var payload: Dictionary = mw if mw is Dictionary else witness_event
	var event_id := str(witness_event.get("id", payload.get("sourceEventId", "")))
	if not event_id.is_empty() and vfx_root.has_seen_witness(event_id):
		return
	var ids: Variant = payload.get("witnessIds")
	var positions: Array[Vector3] = []
	if ids is Array:
		for raw_id in ids:
			var rid := str(raw_id)
			if people.has(rid) and is_instance_valid(people[rid]):
				positions.append(people[rid].position)
	if positions.is_empty():
		if not event_id.is_empty():
			vfx_root.record_seen_witness(event_id)
		return
	vfx_root.spawn_witness(event_id, positions, room_id)

func _has_active_counsel() -> bool:
	var items: Variant = spirit_counsel.get("items")
	return items is Array and not items.is_empty()

func _sync_witness_events(world: Dictionary, allow_live_vfx: bool) -> void:
	if vfx_root == null or not is_instance_valid(vfx_root):
		return
	var events: Variant = world.get("events")
	if not events is Array or events.is_empty():
		return
	var start_idx := maxi(0, events.size() - 24)
	for i in range(start_idx, events.size()):
		var entry: Variant = events[i]
		if not entry is Dictionary or not entry.get("miracleWitness") is Dictionary:
			continue
		var event_id := str(entry.get("id", ""))
		if event_id.is_empty() or vfx_root.has_seen_witness(event_id):
			continue
		if allow_live_vfx and not world_paused:
			trigger_witness_vfx(entry)
		else:
			vfx_root.record_seen_witness(event_id)

func close_view() -> void:
	fit_view = false
	camera_size = 10.5

func zoom(direction: float) -> void:
	if room_id == TEMPLE_ROOM_ID:
		focus = _clamp_focus(focus + Vector3(0.0, 0.0, log(direction) * 6.0))
		return
	fit_view = false
	camera_size = clampf(camera_size * direction, 5.0, maxf(100.0, _fitted_size()))

# Only focus actors already rendered from the current validated snapshot.
# Do not infer an outdoor location for indoor, absent or unknown residents.
func focus_resident(id: String) -> bool:
	if not people.has(id): return false
	var actor: Node3D = people[id]
	focus = actor.position + Vector3(.8, .65, -.65)
	return true

func frame_building(id: String) -> void:
	if not building_doors.has(id): return
	fit_view = false
	focus = building_doors[id] + Vector3(-.8, .6, -1.5)
	camera_size = 18.5

func building_screen_position(id: String) -> Vector2:
	if not building_doors.has(id): return Vector2(-10000, -10000)
	return camera.unproject_position(building_doors[id])

# Plot navigation only uses garden meshes rendered from the current snapshot.
func frame_plot(id: String) -> void:
	if not room_id.is_empty() or not plot_positions.has(id): return
	fit_view = false
	focus = plot_positions[id] + Vector3(0, .3, 0)
	camera_size = 10.5

func plot_screen_position(id: String) -> Vector2:
	if not room_id.is_empty() or not plot_positions.has(id): return Vector2(-10000, -10000)
	return camera.unproject_position(plot_positions[id] + Vector3(0, .18, 0))

# Resource anchors refer only to the rendered, supported outdoor sources.
func frame_resource(id: String) -> void:
	if not room_id.is_empty() or not resource_positions.has(id): return
	fit_view = false
	focus = resource_positions[id] + Vector3(0, .3, 0)
	camera_size = 10.5

func resource_screen_position(id: String) -> Vector2:
	if not room_id.is_empty() or not resource_positions.has(id): return Vector2(-10000, -10000)
	return camera.unproject_position(resource_positions[id] + Vector3(0, .18, 0))

func select_resident(id: String) -> void:
	for key in people:
		var actor: Node3D = people[key]
		var on_bed: bool = actor.activity_pose == "rest" and actor.bed_pose != null
		actor.presentation.get_node("Selection").visible = key == id and not on_bed
		var contact: Node3D = actor.presentation.get_node_or_null("ContactShadow")
		if contact != null:
			contact.visible = not on_bed
		var label: Label3D = actor.presentation.get_node_or_null("NameCaption")
		if label != null:
			label.position.y = 3.2 if on_bed else 2.12
			label.visible = key == id

func clear_children(node: Node) -> void:
	for child in node.get_children():
		node.remove_child(child)
		child.queue_free()

func show_world(world: Dictionary, selected: String, continuous := true, paths: Dictionary = {}) -> void:
	temple_site = world.get("map", {}).get("suzhouGarden", {}).get("temple", {})
	if not world.is_empty() and _is_frontier(world):
		if not is_instance_valid(fauna):
			fauna = FrontierFauna.new()
			fauna.craft = craft
			add_child(fauna)
		fauna.visible = true
		fauna.update(world,room_id if room_world==world.id else "")
	elif is_instance_valid(fauna):
		remove_child(fauna)
		fauna.queue_free()
		fauna=null
	world_connected = not world.is_empty()
	world_paused = world.is_empty() or not continuous or world.get("clock", {}).get("paused", true)
	var valid_room := not temple_site.is_empty() if room_id == TEMPLE_ROOM_ID else room_layouts.has(room_id)
	if not room_id.is_empty() and (world.get("id", "") != room_world or not valid_room):
		room_id = ""
		map_key = ""
		center(world)
	sun.visible = room_id != TEMPLE_ROOM_ID
	update_daylight(world)
	if world.is_empty():
		backdrop.texture = MIST_BACKDROP
		clear_children(terrain)
		clear_children(actors)
		clear_people()
		_clear_spirit()
		if vfx_root != null: vfx_root.reset_world()
		ground_material = null
		current_world_id = ""
		frontier_tiles = []
		frontier_texture = null
		frontier_topography = ""
		last_revision = -1
		map_key = ""
		building_doors.clear()
		plot_positions.clear()
		resource_positions.clear()
		return
	var world_changed := str(world.id) != current_world_id
	if world_changed:
		current_world_id = str(world.id)
		if not _is_frontier(world):
			frontier_texture = null
			frontier_tiles = []
			frontier_topography = ""
		clear_people()
		_clear_spirit()
		if vfx_root != null: vfx_root.reset_world()
	_sync_spirit(world, continuous and not world_changed)
	if not room_id.is_empty():
		spirit_root.visible = false
		backdrop.texture = MIST_BACKDROP
		if room_id == TEMPLE_ROOM_ID:
			_show_temple_room(world)
			return
		show_room(world, selected, continuous, paths)
		_sync_witness_events(world, continuous and not world_changed)
		return
	spirit_root.visible = true
	map_bounds = Vector2(float(world.map.width), float(world.map.height))
	var frontier := _is_frontier(world)
	var drying_walls := {}
	for project in world.get("designs", {}).get("rackProjects", []):
		if project is Dictionary and project.get("status") == "installed":
			drying_walls[str(project.get("buildingId", ""))] = true
	var construction_sites: Array = []
	var building_styles: Dictionary = {}
	if frontier and world.map.get("suzhouGarden", {}).get("version") == 1:
		construction_sites = architecture.garden_houses.construction_sites(world.get("construction", {}).get("projects", []))
		building_styles = _suzhou_building_styles(world, construction_sites)
	var building_signature := hash([_building_visual_signature(world.get("buildings", [])), drying_walls, construction_sites, building_styles])
	var key: String
	if frontier:
		var revision_tag := str(world.get("mapRevision", ""))
		var topography := str([world.id,world.map.width,world.map.height,revision_tag])
		if frontier_texture == null or topography != frontier_topography or (revision_tag.is_empty() and not is_same(frontier_tiles,world.map.tiles)):
			frontier_topography = topography
			frontier_tiles = world.map.tiles
			frontier_tile_version += 1
			var bytes := PackedByteArray()
			bytes.resize(frontier_tiles.size())
			for i in range(bytes.size()): bytes[i] = TILE_COLORS.get(frontier_tiles[i],0)
			frontier_texture = ImageTexture.create_from_image(Image.create_from_data(world.map.width,world.map.height,false,Image.FORMAT_R8,bytes))
		key = topography + ":" + str(frontier_tile_version)
	else:
		key = str(world.id) + ":" + str(world.get("mapRevision", 0)) + ":" + str(hash(world.map)) + ":" + str(building_signature)
	var reset := key != map_key
	if reset:
		if world_changed or not room_terrain_key.is_empty():
			clear_people()
		room_terrain_key = ""
		map_key = key
		ground_material = null
		clear_children(terrain)
		backdrop.texture = LONG_CREEK_BACKDROP if _is_long_valley(world) else MIST_BACKDROP
		if frontier:
			building_doors.clear()
			frontier_buildings = Node3D.new()
			terrain.add_child(frontier_buildings)
			_build_ground(world,Vector2i(world.map.width,world.map.height),Vector3((world.map.width-1)*.5,0,(world.map.height-1)*.5),false,false)
			suzhou_garden.build(terrain, world.map)
		else:
			build_terrain(world)
	if frontier and (reset or building_signature != frontier_building_key):
		frontier_building_key = building_signature
		clear_children(frontier_buildings)
		building_doors.clear()
		for building in world.get("buildings", []):
			var style: Dictionary = building_styles.get(building.get("definition",""),{})
			building_doors[str(building.id)] = architecture.build(frontier_buildings, building, world.map, drying_walls.has(str(building.id)), style)
		for site in construction_sites:
			architecture.garden_houses.build_site(frontier_buildings, site, building_styles.get(site.definition,{}))
	# The landscape and its props are static across resident-only updates,
	# while S3 resource/plot/soil/crop changes rebuild cleanly in place.
	var names: Array = []
	for person in world.get("residents", []):
		names.append([person.id, person.get("name", "")])
	var prop_key := hash([[] if frontier else world.get("resources", []), world.get("plots", []),
		world.get("definitions", {}), names, floorf(float(world.minute) / 1440),
		_soil_visual_signature(), _agriculture_visual_signature()])
	if reset or prop_key != garden_key:
		garden_key = prop_key
		clear_children(actors)
		draw_gardens(world)
		if not frontier: draw_resources(world)
		craft.batch(actors)
	if frontier:
		var source_key := hash(world.get("resources", []))
		if reset or not is_instance_valid(frontier_resources) or frontier_resources.get_parent() != terrain:
			frontier_resources = FrontierResources.new()
			terrain.add_child(frontier_resources)
			frontier_source_key = -1
		if source_key != frontier_source_key:
			frontier_source_key = source_key
			frontier_resources.configure(craft,world)
			resource_positions = frontier_resources.positions

	var revision := int(world.get("revision", 0))
	var pose_enabled: bool = continuous and not world.get("clock", {}).get("paused", true)
	var animate := pose_enabled and not world_changed and revision > last_revision
	if not pose_enabled: settle_motion()
	last_revision = revision
	var visible_ids := {}
	var aboard := {}
	for trip in world.get("ferries",{}).get("trips",[]):
		for passenger in trip.get("aboard",[]): aboard[passenger] = true
	for person in world.get("residents", []):
		if not Snapshot.visible(person) and not (world.get("basinObserverView") == true and person.get("basinObserverPosition") == true): continue
		var immersed := Snapshot.resident_immersed(world,person.id)
		var on_land: bool = frontier and not immersed and not aboard.has(person.id)
		var height := _deck_height_at(int(person.at.x),int(person.at.y)) if on_land else (-.23 if immersed else 0.0)
		var target := Vector3(person.at.x,height,person.at.y)
		if target.x < 0 or target.z < 0 or target.x >= world.map.width or target.z >= world.map.height: continue
		visible_ids[person.id] = true
		_show_resident(person, target, world, paths.get(person.id, []), animate, pose_enabled,{},on_land)
	_finish_residents(visible_ids, selected, false)
	_sync_witness_events(world, continuous and not world_changed)

func _clear_spirit() -> void:
	spirit_entity = null
	shrine_node = null
	shrine_tile = Vector2i(-999, -999)
	if spirit_root != null:
		clear_children(spirit_root)

func temple_shelters_spirit(body: Dictionary) -> bool:
	var entrance: Variant = temple_site.get("altar")
	var at: Variant = body.get("at")
	return body.get("state") == "resting" and Snapshot.valid_position(entrance) and Snapshot.valid_position(at) and Vector2(at.x, at.y).distance_to(Vector2(entrance.x, entrance.y)) <= .35

func _sync_spirit(world: Dictionary, allow_live_vfx: bool) -> void:
	var body: Variant = world.get("valleySpiritBody")
	if not body is Dictionary:
		if spirit_entity != null and is_instance_valid(spirit_entity):
			spirit_entity.visible = false
		if shrine_node != null and is_instance_valid(shrine_node):
			shrine_node.visible = false
		return
	var guard: Variant = world.get("valleySpiritGuard")
	var guard_enabled: bool = guard is Dictionary and guard.get("enabled") == true

	# The wayside shrine belongs to older maps. The temple is already built into its map.
	var s_at: Variant = body.get("shrineAt")
	if temple_site.is_empty() and Snapshot.valid_position(s_at):
		var next_tile := Vector2i(roundi(float(s_at.x)), roundi(float(s_at.y)))
		if shrine_node == null or not is_instance_valid(shrine_node) or shrine_tile != next_tile:
			if shrine_node != null and is_instance_valid(shrine_node):
				spirit_root.remove_child(shrine_node)
				shrine_node.queue_free()
			var shrine := SpiritEntity.SpiritShrine.new()
			shrine.build(craft, next_tile, show_place_labels)
			spirit_root.add_child(shrine)
			shrine_node = shrine
			shrine_tile = next_tile
		shrine_node.visible = true
	elif is_instance_valid(shrine_node):
		spirit_root.remove_child(shrine_node)
		shrine_node.queue_free()
		shrine_node = null
		shrine_tile = Vector2i(-999, -999)

	# Embodied Gu Ling entity (glides smoothly across snapshots).
	if spirit_entity == null or not is_instance_valid(spirit_entity):
		spirit_entity = SpiritEntity.new()
		spirit_entity.construct()
		spirit_entity.set_selected(spirit_selected)
		spirit_entity.set_conversing(spirit_conversing, spirit_conversing_target)
		spirit_root.add_child(spirit_entity)
	spirit_entity.apply_snapshot(body, not allow_live_vfx or not spirit_entity.visible, guard_enabled, temple_site.is_empty())
	spirit_entity.visible = not temple_shelters_spirit(body)

	# Restrained painterly miracle VFX (once per new eventId, never replayed on connect/pause).
	var miracle: Variant = body.get("lastMiracle")
	if miracle is Dictionary:
		var event_id := str(miracle.get("eventId", ""))
		if not allow_live_vfx:
			if vfx_root != null and not event_id.is_empty():
				vfx_root.record_seen(event_id)
		elif room_id.is_empty() and not world_paused:
			trigger_miracle_vfx(miracle)
		elif vfx_root != null and not event_id.is_empty():
			vfx_root.record_seen(event_id)

func _spirit_focus_world_pos() -> Variant:
	if spirit_entity == null or spirit_entity.focus_target_id.is_empty():
		return null
	var fid := spirit_entity.focus_target_id
	if people.has(fid):
		return people[fid].position
	if building_doors.has(fid):
		return building_doors[fid]
	if plot_positions.has(fid):
		return plot_positions[fid]
	if resource_positions.has(fid):
		return resource_positions[fid]
	return null

static func _building_visual_signature(buildings: Variant) -> Array:
	var sig: Array = []
	if not buildings is Array:
		return sig
	for b in buildings:
		if not b is Dictionary: continue
		var cond := float(b.get("condition", 100.0))
		sig.append([b.get("id"), b.get("name"), b.get("kind"), b.get("at"), b.get("width"), b.get("height"), b.get("door"), b.get("definition"), cond < 65.0, cond < 42.0])
	return sig

func _suzhou_building_styles(world: Dictionary, sites: Array) -> Dictionary:
	var known := {}
	var designs: Dictionary = world.get("designs",{})
	for drawing in designs.get("records",[]):
		var spec: Dictionary = drawing.get("spec",{})
		if spec.get("kind") == "building": known[spec.get("definition","")] = spec.get("structure","mixed")
	var styles := {}
	var definitions: Dictionary = world.get("definitions",{})
	for place in world.get("buildings",[]) + sites:
		var key := str(place.get("definition",""))
		if styles.has(key): continue
		var detail: Dictionary = definitions.get(key,{}).get("data",{})
		styles[key] = {"roof":detail.get("art",{}).get("roof",""),"structure":detail.get("structure",known.get(key,"mixed"))}
	return styles

func _soil_visual_signature() -> Array:
	var sig: Array = []
	if soil_observation.is_empty():
		return sig
	var keys := soil_observation.keys()
	keys.sort()
	for k in keys:
		var entry: Variant = soil_observation[k]
		if not entry is Dictionary: continue
		var paw := float(entry.get("paw", 0.0))
		var spirit_w := float(entry.get("spiritWater", 0.0))
		sig.append([k, paw >= 60.0, roundi(paw / 10.0), spirit_w > 0.0])
	return sig

func _agriculture_visual_signature() -> Array:
	var sig: Array = []
	if agriculture_observation.is_empty():
		return sig
	var keys := agriculture_observation.keys()
	keys.sort()
	for k in keys:
		var entry: Variant = agriculture_observation[k]
		if not entry is Dictionary: continue
		sig.append([k, entry.get("kind", ""), entry.get("cultivar", ""), entry.get("mature", false), roundi(float(entry.get("progressPermille", 0)) / 40.0)])
	return sig

# Optional detailed annotations, off by default so scenery reads as a place.
func set_place_labels(enabled: bool) -> void:
	show_place_labels = enabled
	for label in get_tree().get_nodes_in_group("valley_place_labels"):
		label.visible = enabled

func style_caption(label: Label3D, place := false) -> void:
	label.font = Art.hand()
	label.font_size = 36
	label.pixel_size = .012
	label.modulate = Color("293d32")
	label.outline_modulate = Color("f2e8cf")
	label.outline_size = 6
	label.no_depth_test = true
	label.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	if place:
		label.add_to_group("valley_place_labels")
		label.visible = show_place_labels

func create_person(person: Dictionary) -> PainterlyResident:
	var actor := PainterlyResident.new()
	actor.construct(person)
	var ring := TorusMesh.new()
	ring.inner_radius = .398
	ring.outer_radius = .426
	var selection := craft.mesh(actor.presentation, ring, Vector3(0, .036, 0), craft.mat("e8c57f"))
	selection.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	selection.name = "Selection"
	var contact := MeshInstance3D.new()
	contact.name = "ContactShadow"
	contact.mesh = contact_shadow_mesh
	contact.position = Vector3(0.0, 0.024, 0.0)
	contact.material_override = contact_shadow_material
	contact.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	actor.presentation.add_child(contact)
	return actor

func build_terrain(world: Dictionary) -> void:
	var map: Dictionary = world.map
	building_doors.clear()
	var dimensions := Vector2i(map.width, map.height)
	var map_center := Vector3((dimensions.x - 1) * .5, 0, (dimensions.y - 1) * .5)
	var hamlet: bool = world.get("buildings", []).any(func(building): return building.get("id") == "mvp-plum-house")
	var long_valley := _is_long_valley(world)
	_build_ground(world, dimensions, map_center, hamlet, long_valley)
	if long_valley:
		Ground.build_footbridges(terrain, craft, map)
		plants.long_valley(terrain, world)
	else:
		plants.build_rim(terrain, map)
	for building in world.get("buildings", []):
		building_doors[str(building.id)] = architecture.build(terrain, building, map)
	plants.courtyard(terrain, world)
	if hamlet and not long_valley: plants.hamlet(terrain, world)

func _build_ground(world: Dictionary, dimensions: Vector2i, center: Vector3, hamlet: bool, long_valley: bool) -> void:
	var map: Dictionary = world.map
	var frontier := _is_frontier(world)
	var garden: bool = map.get("suzhouGarden", {}).get("version") == 1
	var tile_image := Image.create_empty(dimensions.x, dimensions.y, false, Image.FORMAT_R8) if not frontier else null
	var wash_image := Image.create_empty(dimensions.x, dimensions.y, false, Image.FORMAT_RGBA8) if hamlet or garden else null
	var water_crossings := {}
	if garden:
		for feature in map.suzhouGarden.get("features", []):
			if feature.kind == "garden_bridge": water_crossings[Vector2i(feature.at.x, feature.at.y)] = true
	for y in range(dimensions.y if not frontier or garden else 0):
		for x in range(dimensions.x):
			var index: int = TILE_COLORS.get(map.tiles[y * dimensions.x + x], 0)
			# The two river mouths reach the edge of the diorama. The grid's rim remains closed.
			if long_valley and y in [0, dimensions.y - 1]:
				var inner := clampi(y, 1, dimensions.y - 2)
				if map.tiles[inner * dimensions.x + x] == "water": index = TILE_COLORS.water
			if tile_image != null: tile_image.set_pixel(x, y, Color(index / 255.0, 0, 0))
			if wash_image != null:
				var water := index == 2 or (index == 6 and (long_valley or water_crossings.has(Vector2i(x,y))))
				wash_image.set_pixel(x, y, Color(float(index in [1,5]), float(index == 5), float(water), float(index == 4)))
	var paint := ShaderMaterial.new()
	paint.shader = GROUND_SHADER
	paint.set_shader_parameter("tile_map", frontier_texture if frontier else ImageTexture.create_from_image(tile_image))
	paint.set_shader_parameter("meadow", MEADOW)
	paint.set_shader_parameter("map_size", Vector2(dimensions))
	paint.set_shader_parameter("hamlet", hamlet)
	paint.set_shader_parameter("long_valley", long_valley)
	paint.set_shader_parameter("suzhou_garden", garden)
	paint.set_shader_parameter("water_phase", water_phase)
	ground_material = paint
	if not Snapshot.garden_layout(map).is_empty():
		var beds: Array[Vector2] = []
		for plot in world.get("plots", []):
			if str(plot.get("id", "")).begins_with("mvp-garden-"):
				beds.append(Vector2(plot.at.x, plot.at.y) + Vector2.ONE * .5)
		if beds.size() >= 2:
			var area := Rect2(beds[0], Vector2.ZERO)
			for bed in beds: area = area.expand(bed)
			paint.set_shader_parameter("garden_bounds", Vector4(area.position.x, area.position.y, area.end.x, area.end.y))
	if wash_image != null: paint.set_shader_parameter("terrain_wash", ImageTexture.create_from_image(wash_image))
	if hamlet:
		Ground.hamlet(terrain, craft, dimensions, paint, long_valley)
	else:
		var ground := PlaneMesh.new()
		ground.size = Vector2(dimensions)
		craft.mesh(terrain, ground, center + Vector3(0, .012, 0), paint)
		craft.box(terrain, center - Vector3.UP * .28, Vector3(dimensions.x, .55, dimensions.y), craft.mat("8e8069"))
		craft.box(terrain, center - Vector3.UP * .517, Vector3(dimensions.x + .055, .086, dimensions.y + .055), craft.mat("7b6a54"))
		craft.box(terrain, center + Vector3(0, -.58, 0), Vector3(dimensions.x + .22, .10, dimensions.y + .22), craft.mat("655744"))
	var veil := ShaderMaterial.new()
	veil.shader = SHADOW_SHADER
	veil.set_shader_parameter("board_size", Vector2(dimensions))
	var shadow := PlaneMesh.new()
	shadow.size = Vector2(dimensions) + Vector2(14, 14)
	var depth := 1.12 if long_valley else (.86 if hamlet else .66)
	var paper_shadow := craft.mesh(terrain, shadow, center - Vector3(0, depth, 0), veil)
	paper_shadow.name = "PaperShadow"
	paper_shadow.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF

# CPU triangle queries use the same opaque mesh geometry as rendering. No
# physics bodies/step lag: playback, rotations and camera changes apply now.
# Labels and the selection ring are annotations, not pick/occlusion surfaces.
func pick(screen: Vector2) -> Dictionary:
	if room_id == TEMPLE_ROOM_ID: return {}
	var origin := camera.project_ray_origin(screen)
	var direction := camera.project_ray_normal(screen)
	var nearest := camera.far
	var result := {}
	var pending: Array[Node] = [terrain, actors, residents_root]
	if is_instance_valid(fauna): pending.append(fauna)
	if room_id.is_empty() and spirit_root != null:
		pending.append(spirit_root)
	while not pending.is_empty():
		var node: Node = pending.pop_back()
		if node is Node3D and not node.is_visible_in_tree(): continue
		if node.name in ["Selection", "PaperShadow", "GroundHalo", "ContactShadow"]: continue
		pending.append_array(node.get_children())
		if not node is MeshInstance3D: continue
		var item := node as MeshInstance3D
		if item.mesh == null: continue
		var inverse := item.global_transform.affine_inverse()
		var local_origin := inverse * origin
		var local_direction := (inverse.basis * direction).normalized()
		if item.get_aabb().intersects_ray(local_origin, local_direction) == null: continue
		if not item.mesh.has_meta("pick_triangles"):
			item.mesh.set_meta("pick_triangles", item.mesh.generate_triangle_mesh())
		var triangles: TriangleMesh = item.mesh.get_meta("pick_triangles")
		var hit := triangles.intersect_ray(local_origin, local_direction)
		if hit.is_empty(): continue
		if item.has_meta("foliage_pixels") and not Botany.visible_texel(item, hit.position): continue
		var point: Vector3 = item.global_transform * hit.position
		var distance := (point-origin).dot(direction)
		if distance < 0 or distance >= nearest: continue
		nearest = distance
		result = {}
		var owner_node: Node = item
		while owner_node != self:
			if owner_node.has_meta("spirit_id") and room_id.is_empty():
				result = {"spirit": owner_node.get_meta("spirit_id")}
				break
			if owner_node.has_meta("temple_entry_id") and room_id.is_empty():
				result = {"temple_entry": owner_node.get_meta("temple_entry_id")}
				break
			if owner_node.has_meta("shrine_id") and room_id.is_empty():
				result = {"shrine": owner_node.get_meta("shrine_id")}
				break
			if owner_node.has_meta("fauna_id"):
				result = {"fauna":owner_node.get_meta("fauna_id")}
				break
			if owner_node.has_meta("resident_id"):
				result = {"resident": owner_node.get_meta("resident_id")}
				break
			if owner_node.has_meta("building_id"):
				var id: String = owner_node.get_meta("building_id")
				if not id.is_empty(): result = {"building": id}
				break
			if owner_node.has_meta("plot_id") and room_id.is_empty():
				result = {"plot": owner_node.get_meta("plot_id")}
				break
			if owner_node.has_meta("resource_id") and room_id.is_empty():
				result = {"resource": owner_node.get_meta("resource_id")}
				break
			owner_node = owner_node.get_parent()
		if result.is_empty() and room_id.is_empty() and point.y <= .35 and not temple_site.is_empty():
			var court: Dictionary = temple_site.court
			var court_bounds := Rect2(court.x - .5, court.y - .5, court.width, court.height)
			if court_bounds.has_point(Vector2(point.x, point.z)):
				result = {"shrine": "valley-spirit-shrine"}
	if room_id.is_empty() and is_instance_valid(frontier_resources) and frontier_resources.get_parent() == terrain:
		var resource_hit := frontier_resources.pick(origin,direction,nearest)
		if not resource_hit.is_empty(): return resource_hit
	return result

# Cutaway presentation in room coordinates, not an outdoor footprint or teleport.
func enter_room(world: Dictionary, id: String) -> bool:
	var can_enter := not temple_site.is_empty() if id == TEMPLE_ROOM_ID else room_layouts.has(id)
	if not can_enter: return false
	if room_id.is_empty():
		outdoor_focus = focus
		outdoor_size = camera_size
		outdoor_span = frame_span
		outdoor_fit = fit_view
		outdoor_dimensions = Vector2i(world.map.width, world.map.height)
	room_id = id
	room_world = world.id
	map_key = ""
	settle_motion()
	center(world)
	return true

func leave_room(world: Dictionary) -> void:
	if room_id.is_empty(): return
	room_id = ""
	map_key = ""
	if Vector2i(world.map.width, world.map.height) != outdoor_dimensions:
		center(world, true)
		return
	focus = outdoor_focus
	camera_size = outdoor_size
	frame_span = outdoor_span
	fit_view = outdoor_fit
	if fit_view: camera_size = _fitted_size()
	_settle_camera()

func _show_temple_room(world: Dictionary) -> void:
	if is_instance_valid(fauna): fauna.visible = false
	sky_environment.ambient_light_color = Color("dfccb6")
	sky_environment.ambient_light_energy = .38
	var key := str(world.id) + ":" + TEMPLE_ROOM_ID
	if room_terrain_key == key: return
	room_terrain_key = key
	clear_people()
	clear_children(actors)
	clear_children(terrain)
	TempleInterior.new(craft).build(terrain)

func show_room(world: Dictionary, selected: String, continuous := true, paths: Dictionary = {}) -> void:
	map_key = ""
	var room: Dictionary = room_layouts[room_id]
	var shared := false
	var garden_kind := ""
	for building in world.get("buildings", []):
		if building.get("id") == room_id:
			shared = building.get("kind") == "lodge"
			if world.map.get("suzhouGarden", {}).get("version") == 1: garden_kind = str(building.kind)
			break
	var dining: bool = world.get("mvpRooms", {}).get("version", 0) == 1
	var key := str([world.id, room_id, hash(room), shared, dining, garden_kind])
	var reset := key != room_terrain_key
	if reset:
		clear_people()
		room_terrain_key = key
		clear_children(terrain)
		room_art.build(terrain, room, shared, dining, garden_kind)
	clear_children(actors)
	room_art.paint_cooking(actors, world, room, room_id)
	room_art.paint_seeds(actors, world, room, room_id)
	room_art.paint_pantry(actors, world, room, room_id)
	room_art.paint_woodcraft(actors, world, room, room_id)
	var revision := int(world.revision)
	var pose_enabled: bool = continuous and not world.clock.paused
	var animate := pose_enabled and not reset and revision > last_revision
	if not pose_enabled: settle_motion()
	last_revision = revision
	var visible_ids := {}
	for person in world.residents:
		if person.get("inside") != room_id or person.get("status") != "alive" or person.get("regionalLocation") != null or person.get("residency") == "outside": continue
		if not Snapshot.resident_room_position(person.get("roomAt"),room): continue
		visible_ids[person.id] = true
		_show_resident(person, Vector3(person.roomAt.x, 0, person.roomAt.y), world, paths.get(person.id, []), animate, pose_enabled, room)
	_finish_residents(visible_ids, selected, reset)

func _add_resident_caption(actor: Node3D, person: Dictionary) -> void:
	var label := Label3D.new()
	label.name = "NameCaption"
	label.text = Snapshot.resident_name(person)
	style_caption(label)
	label.outline_size = 4
	label.position.y = 2.12
	actor.presentation.add_child(label)

# More than one resident can occupy a cell. Keep the actor root and confirmed
# path on that cell, while the visible figures stand apart within its bounds.
func _space_residents(settle := false) -> void:
	var cells := {}
	var ids := people.keys()
	ids.sort()
	for id in ids:
		var actor: PainterlyResident = people[id]
		actor.offset_goal = Vector3.ZERO
		if actor.activity_pose == "rest" and actor.bed_pose != null: continue
		var target: Vector3 = actor.get_meta("target", actor.position)
		var cell := Vector2i(roundi(target.x), roundi(target.z))
		if not cells.has(cell): cells[cell] = []
		cells[cell].append(actor)
	var screen_right := Vector3.UP.cross(CAMERA_BOOM).normalized()
	for group in cells.values():
		if group.size() < 2: continue
		for i in range(group.size()):
			group[i].offset_goal = screen_right.rotated(Vector3.UP, PI + i * TAU / group.size()) * .393
	if settle:
		for actor in people.values(): actor.advance_spacing(1.0)

# Each bed is an actual owned plot; growth and moisture come only from snapshots.
func draw_gardens(world: Dictionary) -> void:
	plot_positions.clear()
	var planned := not Snapshot.garden_layout(world.map).is_empty()
	for plot in world.get("plots", []):
		if not _is_frontier(world) and not str(plot.id).begins_with("mvp-garden-"): continue
		var at := Vector3(plot.at.x,0,plot.at.y)
		var crop: Variant = plot.get("crop")
		var wet: bool = crop is Dictionary and crop.get("wateredDay",-1) == floorf(float(world.minute)/1440.0)
		var soil_obs: Dictionary = soil_observation.get(str(plot.id), {})
		if soil_obs.has("paw") and float(soil_obs.paw) >= 60.0:
			wet = true
		var spirit_blessed: bool = float(soil_obs.get("spiritWater", 0.0)) > 0.0
		var status := "空田"
		var growth := -1.0
		var cultivar := ""
		var observed: Dictionary = agriculture_observation.get(str(plot.id), {})
		if observed.get("kind") == "climate":
			cultivar = observed.cultivar
			growth = 1.0 if observed.mature else minf(observed.progressPermille / 1000.0, .999)
			status = str(observed.name) + (" · 成熟可收" if observed.mature else " · 生长 %.1f%%" % (observed.progressPermille / 10.0))
		elif crop is Dictionary and crop.has("mvpCrop"):
			status = "新制作物 · 观测暂缺"
		elif crop is Dictionary:
			var definition: Dictionary = world.get("definitions", {}).get(crop.definition, {})
			var days: float = float(definition.get("data", {}).get("growthDays", 4))
			growth = clampf(float(crop.growth) / maxf(1, days), 0, 1)
			status = "成熟" if growth >= 1 else "生长 %s/%s 天" % [str(int(crop.growth)), str(int(days))]
			status += " · 已浇水" if wet else " · 未浇水"
		# Keep each bed in its own batch so geometry retains its plot identity.
		var bed := Node3D.new()
		bed.set_meta("plot_id", str(plot.id))
		actors.add_child(bed)
		var local_at := at
		if _is_frontier(world):
			bed.position = at
			bed.scale = Vector3(.47,1,.47)
			local_at = Vector3.ZERO
		plants.garden(bed, local_at, wet, growth, planned, cultivar, spirit_blessed)
		craft.batch(bed)
		plot_positions[str(plot.id)] = at
		var owner := ""
		for person in world.get("residents", []):
			if person.id == plot.ownerId: owner = str(person.name)
		var label := Label3D.new()
		label.font = Art.hand()
		label.text = str(plot.get("landName",owner+"的田"))+"\n"+status.replace(" · ", "\n")
		label.position = at+Vector3(0,.18,1.55)
		style_caption(label, true)
		actors.add_child(label)

func draw_resources(world: Dictionary) -> void:
	resource_positions.clear()
	var well = Snapshot.garden_layout(world.map).get("well")
	for resource in world.get("resources", []):
		var at := Vector3(resource.at.x, 0, resource.at.y)
		# Batch each source separately: sharing a material must not merge identities.
		var source := Node3D.new()
		actors.add_child(source)
		if resource.kind in ["spring", "bush", "tree", "rock"]:
			source.set_meta("resource_id", str(resource.id))
			resource_positions[str(resource.id)] = at
		match resource.kind:
			"spring":
				if resource.id == "mvp-spring" and Snapshot.valid_position(well):
					var rim := Vector3(well.x, 0, well.y)
					plants.well(source, rim, at, float(resource.amount))
					resource_positions[str(resource.id)] = rim
					at = rim
				else:
					plants.spring(source, at, float(resource.amount))
			"bush":
				if resource.get("foodItem") == "fruit": plants.fruit_shrub(source, at, float(resource.amount))
				else: plants.berry_bush(source, at, float(resource.amount))
			"tree": plants.resource_tree(source, at, float(resource.amount), float(resource.get("max", 12)))
			"rock": plants.resource_rock(source, at, float(resource.amount))
			_: craft.stone(source, at + Vector3.UP * .171, Vector3(.55, .42, .50), craft.mat("a7a397"), int(at.x + at.z))
		craft.batch(source)
		var label := Label3D.new()
		label.text = Snapshot.resource_place_name(world.map, resource) + "：" + str(resource.amount)
		label.position = at + Vector3(0, .18, 1.35)
		style_caption(label, true)
		actors.add_child(label)
