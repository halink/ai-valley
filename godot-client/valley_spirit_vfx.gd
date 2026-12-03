extends Node3D
## Restrained painterly miracle VFX & ink-wash weather precipitation for Valley3D.
## Lightweight MeshInstance3D rings/motes + 1-draw-call MultiMesh rain/snow; freezes cleanly when paused.

const MAX_SEEN_EVENTS := 64
const RAIN_COUNT := 64
const SNOW_COUNT := 56

var active_effects: Array[Dictionary] = []
var seen_events := {}
var seen_order: Array[String] = []
var seen_witnesses := {}
var seen_witness_order: Array[String] = []

var ring_mesh: TorusMesh
var mote_mesh: SphereMesh
var petal_mesh: QuadMesh

var rain_multimesh: MultiMeshInstance3D
var snow_multimesh: MultiMeshInstance3D
var rain_seeds: Array[Vector4] = []
var snow_seeds: Array[Vector4] = []
var weather_time := 0.0
var weather_condition := "sun"

func _ready() -> void:
	name = "ValleySpiritVFX"
	_init_shared_meshes()
	_init_precipitation()

func _init_shared_meshes() -> void:
	ring_mesh = TorusMesh.new()
	ring_mesh.inner_radius = 0.88
	ring_mesh.outer_radius = 1.00
	ring_mesh.rings = 32
	ring_mesh.ring_segments = 6

	mote_mesh = SphereMesh.new()
	mote_mesh.radius = 0.055
	mote_mesh.height = 0.11
	mote_mesh.radial_segments = 8
	mote_mesh.rings = 4

	petal_mesh = QuadMesh.new()
	petal_mesh.size = Vector2(0.11, 0.075)

func _init_precipitation() -> void:
	# Ink-wash rain streaks (1 draw call via MultiMeshInstance3D).
	var streak := QuadMesh.new()
	streak.size = Vector2(0.032, 0.72)
	var rain_mat := StandardMaterial3D.new()
	rain_mat.albedo_color = Color(0.46, 0.58, 0.62, 0.34)
	rain_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	rain_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	rain_mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	rain_mat.no_depth_test = false

	var r_mm := MultiMesh.new()
	r_mm.transform_format = MultiMesh.TRANSFORM_3D
	r_mm.mesh = streak
	r_mm.instance_count = RAIN_COUNT
	rain_multimesh = MultiMeshInstance3D.new()
	rain_multimesh.name = "InkRain"
	rain_multimesh.multimesh = r_mm
	rain_multimesh.material_override = rain_mat
	rain_multimesh.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	rain_multimesh.extra_cull_margin = 24.0
	rain_multimesh.visible = false
	add_child(rain_multimesh)

	for i in range(RAIN_COUNT):
		var a := float(i) * 2.39996
		var r := sqrt((float(i) + 0.5) / float(RAIN_COUNT))
		var speed := 9.2 + fposmod(sin(float(i) * 12.9898) * 43758.5, 1.0) * 3.2
		var phase := fposmod(float(i) * 0.371, 1.0)
		rain_seeds.append(Vector4(cos(a) * r, sin(a) * r, speed, phase))

	# Quiet rice-paper snow flecks (1 draw call via MultiMeshInstance3D).
	var flake := SphereMesh.new()
	flake.radius = 0.045
	flake.height = 0.09
	flake.radial_segments = 6
	flake.rings = 3
	var snow_mat := StandardMaterial3D.new()
	snow_mat.albedo_color = Color(0.95, 0.93, 0.88, 0.66)
	snow_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	snow_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA

	var s_mm := MultiMesh.new()
	s_mm.transform_format = MultiMesh.TRANSFORM_3D
	s_mm.mesh = flake
	s_mm.instance_count = SNOW_COUNT
	snow_multimesh = MultiMeshInstance3D.new()
	snow_multimesh.name = "PaperSnow"
	snow_multimesh.multimesh = s_mm
	snow_multimesh.material_override = snow_mat
	snow_multimesh.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	snow_multimesh.extra_cull_margin = 24.0
	snow_multimesh.visible = false
	add_child(snow_multimesh)

	for i in range(SNOW_COUNT):
		var a := float(i) * 2.39996 + 0.7
		var r := sqrt((float(i) + 0.5) / float(SNOW_COUNT))
		var speed := 1.45 + fposmod(sin(float(i) * 78.233) * 19341.2, 1.0) * 0.75
		var phase := fposmod(float(i) * 0.293, 1.0)
		snow_seeds.append(Vector4(cos(a) * r, sin(a) * r, speed, phase))

func reset_world() -> void:
	for effect in active_effects:
		var root: Node3D = effect.root
		if is_instance_valid(root):
			root.queue_free()
	active_effects.clear()
	seen_events.clear()
	seen_order.clear()
	seen_witnesses.clear()
	seen_witness_order.clear()
	weather_condition = "sun"
	if rain_multimesh != null:
		rain_multimesh.visible = false
	if snow_multimesh != null:
		snow_multimesh.visible = false

func record_seen(event_id: String) -> void:
	if event_id.is_empty() or seen_events.has(event_id):
		return
	seen_events[event_id] = true
	seen_order.append(event_id)
	while seen_order.size() > MAX_SEEN_EVENTS:
		var oldest: String = seen_order.pop_front()
		seen_events.erase(oldest)

func record_seen_witness(event_id: String) -> void:
	if event_id.is_empty() or seen_witnesses.has(event_id):
		return
	seen_witnesses[event_id] = true
	seen_witness_order.append(event_id)
	while seen_witness_order.size() > MAX_SEEN_EVENTS:
		var oldest: String = seen_witness_order.pop_front()
		seen_witnesses.erase(oldest)

func has_seen_witness(event_id: String) -> bool:
	return not event_id.is_empty() and seen_witnesses.has(event_id)

func spawn_witness(event_id: String, positions: Array[Vector3], scope_room_id := "") -> void:
	if not event_id.is_empty():
		if seen_witnesses.has(event_id):
			return
		record_seen_witness(event_id)
	if positions.is_empty():
		return
	for pos in positions.slice(0, 6):
		var root := Node3D.new()
		root.position = Vector3(pos.x, 1.84, pos.z)
		add_child(root)

		var ring_mat := _effect_mat(Color("98c2b4"), 0.50)
		var ring_inst := MeshInstance3D.new()
		ring_inst.mesh = ring_mesh
		ring_inst.material_override = ring_mat
		ring_inst.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		ring_inst.scale = Vector3(0.14, 0.14, 0.14)
		root.add_child(ring_inst)

		var rings: Array[Dictionary] = [{
			"node": ring_inst,
			"mat": ring_mat,
			"delay": 0.0,
			"start_r": 0.14,
			"end_r": 0.56,
			"rise": 0.26,
			"base_alpha": 0.50,
		}]
		var motes: Array[Dictionary] = []
		for i in range(4):
			var col := Color("f4ecd9") if i % 2 == 0 else Color("89b6a7")
			var mat := _effect_mat(col, 0.68)
			var inst := MeshInstance3D.new()
			inst.mesh = mote_mesh
			inst.material_override = mat
			inst.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			var angle := float(i) * TAU * 0.25 + 0.35
			var rad := 0.16
			inst.position = Vector3(cos(angle) * rad, 0.04, sin(angle) * rad)
			root.add_child(inst)
			motes.append({
				"node": inst,
				"mat": mat,
				"angle": angle,
				"radius": rad,
				"start_y": 0.04,
				"dy": 0.44 + float(i % 2) * 0.12,
				"spin": 1.1 if i % 2 == 0 else -0.95,
				"drift_out": 0.18,
				"base_alpha": 0.68,
				"delay": float(i) * 0.08,
				"petal": false,
			})
		active_effects.append({
			"root": root,
			"room_id": scope_room_id,
			"elapsed": 0.0,
			"duration": 1.65,
			"rings": rings,
			"motes": motes,
		})

func spawn_miracle(miracle: Dictionary, fallback_pos: Vector3) -> void:
	if miracle.is_empty():
		return
	var event_id := str(miracle.get("eventId", ""))
	if not event_id.is_empty():
		if seen_events.has(event_id):
			return
		record_seen(event_id)

	var origin := str(miracle.get("origin", "player"))
	var kind := str(miracle.get("kind", ""))
	var label := str(miracle.get("label", ""))
	var pos := fallback_pos
	var at_dict: Variant = miracle.get("at")
	if at_dict is Dictionary and (at_dict.get("x") is int or at_dict.get("x") is float) and (at_dict.get("y") is int or at_dict.get("y") is float):
		var px := float(at_dict.x)
		var py := float(at_dict.y)
		if is_finite(px) and is_finite(py):
			pos = Vector3(px, 0.0, py)

	var style := _classify_style(kind, origin, label)
	var root := Node3D.new()
	root.position = Vector3(pos.x, 0.05, pos.z)
	add_child(root)

	var rings: Array[Dictionary] = []
	var motes: Array[Dictionary] = []

	# 1–2 restrained expanding ink-gouache rings.
	var ring_count := 2 if style.double_ring else 1
	for r_idx in range(ring_count):
		var mat := _effect_mat(style.ring_color if r_idx == 0 else style.secondary_color, style.ring_alpha)
		var mesh_inst := MeshInstance3D.new()
		mesh_inst.mesh = ring_mesh
		mesh_inst.material_override = mat
		mesh_inst.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		mesh_inst.position = Vector3(0.0, 0.04 + r_idx * 0.05, 0.0)
		mesh_inst.scale = Vector3(0.25, 0.16, 0.25)
		root.add_child(mesh_inst)
		rings.append({
			"node": mesh_inst,
			"mat": mat,
			"delay": r_idx * 0.28,
			"start_r": style.start_radius,
			"end_r": style.end_radius * (1.0 if r_idx == 0 else 0.78),
			"rise": style.ring_rise * (1.0 if r_idx == 0 else 1.35),
			"base_alpha": style.ring_alpha * (1.0 if r_idx == 0 else 0.78),
		})

	# Delicate rising motes, blossom petals, or descending dew drops.
	var mote_count: int = style.mote_count
	for i in range(mote_count):
		var use_petal: bool = style.petals and (i % 2 == 0)
		var col: Color = style.mote_color if i % 2 == 0 else style.secondary_color
		var mat := _effect_mat(col, style.mote_alpha)
		var inst := MeshInstance3D.new()
		inst.mesh = petal_mesh if use_petal else mote_mesh
		inst.material_override = mat
		inst.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		var angle := float(i) * TAU / maxf(1.0, float(mote_count)) + float(i % 3) * 0.21
		var rad: float = lerpf(float(style.mote_min_r), float(style.mote_max_r), fposmod(float(i) * 0.618, 1.0))
		var start_y: float = float(style.mote_start_y) + fposmod(float(i) * 0.37, 1.0) * 0.38
		inst.position = Vector3(cos(angle) * rad, start_y, sin(angle) * rad)
		root.add_child(inst)
		motes.append({
			"node": inst,
			"mat": mat,
			"angle": angle,
			"radius": rad,
			"start_y": start_y,
			"dy": style.mote_dy * (0.82 + 0.35 * fposmod(float(i) * 0.43, 1.0)),
			"spin": style.mote_spin * (1.0 if i % 2 == 0 else -0.85),
			"drift_out": style.mote_drift_out,
			"base_alpha": style.mote_alpha,
			"delay": fposmod(float(i) * 0.17, 0.35),
			"petal": use_petal,
		})

	active_effects.append({
		"root": root,
		"room_id": "",
		"elapsed": 0.0,
		"duration": style.duration,
		"rings": rings,
		"motes": motes,
	})

func _classify_style(kind: String, origin: String, label: String) -> Dictionary:
	# Default restrained celadon-parchment blessing circle.
	var style := {
		"ring_color": Color("82a79b"),
		"secondary_color": Color("e5c98a"),
		"mote_color": Color("f1e3bc"),
		"ring_alpha": 0.56,
		"mote_alpha": 0.72,
		"start_radius": 0.28,
		"end_radius": 1.85,
		"ring_rise": 0.35,
		"double_ring": true,
		"mote_count": 10,
		"mote_min_r": 0.22,
		"mote_max_r": 0.78,
		"mote_start_y": 0.24,
		"mote_dy": 1.35,
		"mote_spin": 1.15,
		"mote_drift_out": 0.32,
		"petals": false,
		"duration": 2.3,
	}

	if origin == "guardian" or kind.begins_with("resident.") or kind == "message.deliver":
		# Serene warm paper-lantern protective halo & spiraling ink-gold motes.
		style.ring_color = Color("ecc97e")
		style.secondary_color = Color("89b0a1")
		style.mote_color = Color("f6e3b0")
		style.ring_alpha = 0.62
		style.end_radius = 1.48
		style.ring_rise = 1.15
		style.mote_count = 12
		style.mote_min_r = 0.34
		style.mote_max_r = 0.66
		style.mote_start_y = 0.18
		style.mote_dy = 1.65
		style.mote_spin = 2.1
		style.mote_drift_out = 0.12
		style.duration = 2.45
	elif kind == "weather.set":
		var sunny := "晴" in label or "sun" in label.to_lower()
		if sunny:
			# Warm morning gold sunbeam ring & gentle rising dust motes.
			style.ring_color = Color("ebd08a")
			style.secondary_color = Color("f6ebd0")
			style.mote_color = Color("f4df9e")
			style.ring_alpha = 0.54
			style.end_radius = 2.85
			style.ring_rise = 0.65
			style.mote_count = 14
			style.mote_min_r = 0.35
			style.mote_max_r = 1.45
			style.mote_start_y = 0.20
			style.mote_dy = 1.95
			style.mote_spin = 0.65
			style.duration = 2.6
		else:
			# Celadon mist wash ring & gentle descending silver-jade dew arcs.
			style.ring_color = Color("7fa69b")
			style.secondary_color = Color("a2bcc0")
			style.mote_color = Color("bdd2d4")
			style.ring_alpha = 0.54
			style.end_radius = 2.95
			style.ring_rise = 0.28
			style.mote_count = 14
			style.mote_min_r = 0.35
			style.mote_max_r = 1.55
			style.mote_start_y = 2.15
			style.mote_dy = -1.65
			style.mote_spin = 0.45
			style.mote_drift_out = 0.20
			style.duration = 2.6
	elif kind == "soil.water":
		# Jade-blue water-ink ripples across the 2x2 plot + soft settling dew drops.
		style.ring_color = Color("6b9ca0")
		style.secondary_color = Color("96bdb5")
		style.mote_color = Color("b6d4d1")
		style.ring_alpha = 0.62
		style.start_radius = 0.22
		style.end_radius = 1.55
		style.ring_rise = 0.08
		style.mote_count = 12
		style.mote_min_r = 0.16
		style.mote_max_r = 0.88
		style.mote_start_y = 1.35
		style.mote_dy = -1.15
		style.mote_spin = 0.35
		style.mote_drift_out = 0.08
		style.duration = 2.25
	elif kind.begins_with("resource."):
		# Golden-moss blossom burst (matte moss leaves & plum-gold petals).
		style.ring_color = Color("dfb96f")
		style.secondary_color = Color("94ab74")
		style.mote_color = Color("e6c1a2")
		style.ring_alpha = 0.58
		style.end_radius = 1.68
		style.ring_rise = 0.24
		style.mote_count = 12
		style.mote_min_r = 0.18
		style.mote_max_r = 0.72
		style.mote_start_y = 0.32
		style.mote_dy = 1.42
		style.mote_spin = 1.65
		style.mote_drift_out = 0.46
		style.petals = true
		style.duration = 2.35
	elif kind.begins_with("building.") or kind == "land.set":
		# Warm cedar-dust & celadon blessing ring tracing the work site.
		style.ring_color = Color("cfa86c")
		style.secondary_color = Color("7fa69b")
		style.mote_color = Color("e7d2a1")
		style.ring_alpha = 0.56
		style.end_radius = 2.45
		style.ring_rise = 0.45
		style.mote_count = 14
		style.mote_min_r = 0.40
		style.mote_max_r = 1.35
		style.mote_start_y = 0.15
		style.mote_dy = 1.55
		style.mote_spin = 0.85
		style.mote_drift_out = 0.30
		style.duration = 2.45
	return style

static func _effect_mat(color: Color, alpha: float) -> StandardMaterial3D:
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(color.r, color.g, color.b, alpha)
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	return mat

func advance(delta: float, paused: bool, cam_focus: Vector3, cam_size: float, condition: String, wind_strength: float, current_room_id: String) -> void:
	var dt := maxf(delta, 0.0)
	var in_room := not current_room_id.is_empty()
	weather_condition = condition

	# Keep each active effect visible only in its matching outdoor/indoor scene scope.
	for effect in active_effects:
		var root: Node3D = effect.root
		if is_instance_valid(root):
			root.visible = str(effect.get("room_id", "")) == current_room_id

	# Advance active miracle & witness VFX (frozen cleanly when paused).
	if not paused and dt > 0.0:
		for i in range(active_effects.size() - 1, -1, -1):
			var effect: Dictionary = active_effects[i]
			effect.elapsed += dt
			var duration: float = effect.duration
			if effect.elapsed >= duration:
				var root: Node3D = effect.root
				if is_instance_valid(root):
					root.queue_free()
				active_effects.remove_at(i)
				continue
			_update_effect(effect)

	# Restrained 3D ink-wash rain streaks & rice-paper snow flecks (strictly outdoor & matching actual weather).
	var show_rain := not in_room and condition in ["rain", "mixed"]
	var show_snow := not in_room and condition in ["snow", "mixed"]
	rain_multimesh.visible = show_rain
	snow_multimesh.visible = show_snow
	if not show_rain and not show_snow:
		return
	if not paused and dt > 0.0:
		weather_time = fposmod(weather_time + dt, 3600.0)
	var span := clampf(cam_size * 0.72, 7.5, 24.0)
	var breeze := clampf(wind_strength, 0.0, 1.0)
	if show_rain:
		_update_rain(cam_focus, span, breeze)
	if show_snow:
		_update_snow(cam_focus, span, breeze)

func _update_effect(effect: Dictionary) -> void:
	var elapsed: float = effect.elapsed
	var duration: float = effect.duration
	for ring: Dictionary in effect.rings:
		var local_t := clampf((elapsed - float(ring.delay)) / maxf(0.2, duration - float(ring.delay)), 0.0, 1.0)
		var node: MeshInstance3D = ring.node
		var mat: StandardMaterial3D = ring.mat
		if local_t <= 0.0:
			node.visible = false
			continue
		node.visible = true
		var ease_out := 1.0 - pow(1.0 - local_t, 2.4)
		var r := lerpf(float(ring.start_r), float(ring.end_r), ease_out)
		node.scale = Vector3(r, 0.16, r)
		node.position.y = 0.04 + float(ring.rise) * ease_out
		var fade := smoothstep(0.0, 0.14, local_t) * (1.0 - smoothstep(0.42, 1.0, local_t))
		var c := mat.albedo_color
		mat.albedo_color = Color(c.r, c.g, c.b, float(ring.base_alpha) * fade)

	for mote: Dictionary in effect.motes:
		var local_t := clampf((elapsed - float(mote.delay)) / maxf(0.2, duration - float(mote.delay)), 0.0, 1.0)
		var node: MeshInstance3D = mote.node
		var mat: StandardMaterial3D = mote.mat
		if local_t <= 0.0:
			node.visible = false
			continue
		node.visible = true
		var ease_out := 1.0 - pow(1.0 - local_t, 1.8)
		var angle := float(mote.angle) + local_t * float(mote.spin)
		var rad := float(mote.radius) + ease_out * float(mote.drift_out)
		var y := maxf(0.03, float(mote.start_y) + ease_out * float(mote.dy))
		node.position = Vector3(cos(angle) * rad, y, sin(angle) * rad)
		if mote.petal:
			node.rotation = Vector3(local_t * 2.4, angle + local_t * 1.8, sin(local_t * 5.0) * 0.5)
		var size_factor := smoothstep(0.0, 0.18, local_t) * (1.0 - smoothstep(0.65, 1.0, local_t))
		node.scale = Vector3.ONE * lerpf(0.45, 1.05, size_factor)
		var c := mat.albedo_color
		mat.albedo_color = Color(c.r, c.g, c.b, float(mote.base_alpha) * size_factor)

func _update_rain(center: Vector3, span: float, breeze: float) -> void:
	var mm: MultiMesh = rain_multimesh.multimesh
	# Orient rain quads toward the fixed isometric camera while keeping gentle diagonal slant.
	var cam_yaw := atan2(23.0, 31.0)
	var slant := 0.14 + breeze * 0.18
	var rain_basis := Basis(Vector3.UP, cam_yaw) * Basis(Vector3.BACK, slant)
	var ceiling := 9.5
	for i in range(RAIN_COUNT):
		var seed_v := rain_seeds[i]
		var fall := fposmod(seed_v.w + weather_time * seed_v.z / ceiling, 1.0)
		var y := lerpf(ceiling, 0.25, fall)
		var drift := (ceiling - y) * slant * 0.55
		var x := center.x + seed_v.x * span - drift * 0.7
		var z := center.z + seed_v.y * span + drift * 0.5
		mm.set_instance_transform(i, Transform3D(rain_basis, Vector3(x, y, z)))

func _update_snow(center: Vector3, span: float, breeze: float) -> void:
	var mm: MultiMesh = snow_multimesh.multimesh
	var ceiling := 8.8
	for i in range(SNOW_COUNT):
		var seed_v := snow_seeds[i]
		var fall := fposmod(seed_v.w + weather_time * seed_v.z / ceiling, 1.0)
		var y := lerpf(ceiling, 0.18, fall)
		var flutter_x := sin(weather_time * 1.15 + float(i) * 1.7) * (0.45 + breeze * 0.55)
		var flutter_z := cos(weather_time * 0.95 + float(i) * 2.3) * (0.35 + breeze * 0.45)
		var x := center.x + seed_v.x * span + flutter_x
		var z := center.z + seed_v.y * span + flutter_z
		var s := 0.75 + 0.45 * sin(float(i) * 3.1)
		mm.set_instance_transform(i, Transform3D(Basis.IDENTITY.scaled(Vector3.ONE * s), Vector3(x, y, z)))
