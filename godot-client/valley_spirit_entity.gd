extends Node3D
## Embodied 3D Gu Ling (Valley Spirit) & Mountain Wayside Shrine (山灵石龛).
## Hand-painted Eastern storybook gouache presentation — matte pigments, soft paper-lantern core, no neon.

const Craft = preload("res://valley_craft.gd")
const MeshBuilder = preload("res://resident_mesh.gd")
const Art = preload("res://valley_interface_style.gd")
const SPIRIT_SHADER = preload("res://art/spirit_pigment.gdshader")
const DISC_SHADER = preload("res://art/spirit_ground_disc.gdshader")

const DYE_MATTE := 0
const DYE_SILK := 1
const DYE_LANTERN := 2
const DYE_HALO := 3

const CAMERA_DIR := Vector3(23.0, 0.0, 31.0)
# Perch offset beside 山灵石龛 in screen-right foreground so Gu Ling, its ground halo,
# and the stone shrine all read clearly with zero roof/plinth intersection.
const SHRINE_PERCH_OFFSET := Vector3(0.94, 0.0, -0.16)
const SHRINE_CLEARANCE_RADIUS := 0.85

static var mesh_cache := {}

var body_material: ShaderMaterial
var ribbon_material: StandardMaterial3D
var disc_material: ShaderMaterial

var ground_disc: MeshInstance3D
var selection_node: Node3D
var name_caption: Label3D
var body_pivot: Node3D
var head_pivot: Node3D
var halo_pivot: Node3D
var ribbon_left: Node3D
var ribbon_right: Node3D
var soul_light: OmniLight3D

var authoritative_pos := Vector3.ZERO
var display_pos := Vector3.ZERO
var target_pos := Vector3.ZERO
var shrine_pos := Vector3.ZERO
var has_shrine_pos := false
var has_position := false

var spirit_state := "resting"
var spirit_mode := "roam"
var backend_facing := 0.0
var focus_target_id := ""

var conversing_override := false
var conversing_look_at: Variant = null
var selected := false

var anim_phase := 0.0
var current_hover_y := 1.24
var current_yaw := 0.0
var current_pitch := 0.0
var current_roll := 0.0
var current_lantern_glow := 0.42
var daylight_level := 1.0
var guardian_active := false
var counsel_active := false

func construct() -> void:
	name = "ValleySpiritEntity"
	set_meta("spirit_id", "valley-spirit")
	_ensure_meshes()

	body_material = ShaderMaterial.new()
	body_material.shader = SPIRIT_SHADER
	body_material.set_shader_parameter("lantern_glow", 0.42)
	body_material.set_shader_parameter("lantern_tint", Color("f4da99"))
	body_material.set_shader_parameter("rim_tint", Color("f4ecd9"))
	body_material.set_shader_parameter("rim_strength", 0.16)

	ribbon_material = StandardMaterial3D.new()
	ribbon_material.albedo_color = Color(0.95, 0.93, 0.87, 0.78)
	ribbon_material.vertex_color_use_as_albedo = true
	ribbon_material.roughness = 1.0
	ribbon_material.metallic = 0.0
	ribbon_material.specular_mode = BaseMaterial3D.SPECULAR_DISABLED
	ribbon_material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	ribbon_material.cull_mode = BaseMaterial3D.CULL_DISABLED

	# Soft orthographic ground shadow + celadon mist disc at y = 0.036.
	disc_material = ShaderMaterial.new()
	disc_material.shader = DISC_SHADER
	var disc_plane := PlaneMesh.new()
	disc_plane.size = Vector2(1.42, 1.42)
	ground_disc = MeshInstance3D.new()
	ground_disc.name = "GroundHalo"
	ground_disc.mesh = disc_plane
	ground_disc.position = Vector3(0.0, 0.036, 0.0)
	ground_disc.material_override = disc_material
	ground_disc.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(ground_disc)

	# Selection ring (celadon-gold double ring, visible only when selected).
	selection_node = Node3D.new()
	selection_node.name = "Selection"
	selection_node.visible = false
	add_child(selection_node)
	_build_selection_rings()

	# Floating body pivot (hover height + yaw + banking).
	body_pivot = Node3D.new()
	body_pivot.name = "BodyPivot"
	body_pivot.position = Vector3(0.0, current_hover_y, 0.0)
	add_child(body_pivot)

	var cloak := MeshInstance3D.new()
	cloak.name = "Cloak"
	cloak.mesh = mesh_cache["cloak"]
	cloak.material_override = body_material
	body_pivot.add_child(cloak)

	var core := MeshInstance3D.new()
	core.name = "LanternCore"
	core.mesh = mesh_cache["core"]
	core.material_override = body_material
	core.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	body_pivot.add_child(core)

	# Soft warm paper-lantern OmniLight3D (no shadows for WebGL2 speed).
	soul_light = OmniLight3D.new()
	soul_light.name = "SoulLight"
	soul_light.position = Vector3(0.0, 0.10, -0.14)
	soul_light.light_color = Color("f4d392")
	soul_light.light_energy = 0.24
	soul_light.omni_range = 4.6
	soul_light.omni_attenuation = 1.65
	soul_light.shadow_enabled = false
	body_pivot.add_child(soul_light)

	# Expressive head + hood + mountain-twig & jade crown.
	head_pivot = Node3D.new()
	head_pivot.name = "HeadPivot"
	head_pivot.position = Vector3(0.0, 0.50, 0.0)
	body_pivot.add_child(head_pivot)

	var head := MeshInstance3D.new()
	head.name = "Head"
	head.mesh = mesh_cache["head"]
	head.material_override = body_material
	head_pivot.add_child(head)

	# Back jade-gold brush-circle halo.
	halo_pivot = Node3D.new()
	halo_pivot.name = "HaloPivot"
	halo_pivot.position = Vector3(0.0, 0.42, 0.19)
	body_pivot.add_child(halo_pivot)

	var halo := MeshInstance3D.new()
	halo.name = "Halo"
	halo.mesh = mesh_cache["halo"]
	halo.material_override = body_material
	halo.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	halo_pivot.add_child(halo)

	# Two flowing mist-silk ribbon arcs arching behind shoulders.
	ribbon_left = Node3D.new()
	ribbon_left.name = "RibbonLeft"
	ribbon_left.position = Vector3(-0.20, 0.30, 0.05)
	body_pivot.add_child(ribbon_left)
	var left_mesh := MeshInstance3D.new()
	left_mesh.mesh = mesh_cache["ribbon_left"]
	left_mesh.material_override = ribbon_material
	left_mesh.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	ribbon_left.add_child(left_mesh)

	ribbon_right = Node3D.new()
	ribbon_right.name = "RibbonRight"
	ribbon_right.position = Vector3(0.20, 0.30, 0.05)
	body_pivot.add_child(ribbon_right)
	var right_mesh := MeshInstance3D.new()
	right_mesh.mesh = mesh_cache["ribbon_right"]
	right_mesh.material_override = ribbon_material
	right_mesh.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	ribbon_right.add_child(right_mesh)

	# Floating storybook name caption (shown when selected).
	name_caption = Label3D.new()
	name_caption.name = "NameCaption"
	name_caption.text = "谷灵"
	name_caption.font = Art.hand()
	name_caption.font_size = 38
	name_caption.pixel_size = 0.012
	name_caption.modulate = Color("293d32")
	name_caption.outline_modulate = Color("f4ecd9")
	name_caption.outline_size = 5
	name_caption.no_depth_test = true
	name_caption.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	name_caption.position = Vector3(0.0, 2.52, 0.0)
	name_caption.visible = false
	add_child(name_caption)

	# Default gentle facing toward camera so Gu Ling greets cleanly on initial load.
	current_yaw = atan2(-CAMERA_DIR.x, -CAMERA_DIR.z)
	body_pivot.rotation.y = current_yaw

func _build_selection_rings() -> void:
	var outer := TorusMesh.new()
	outer.inner_radius = 0.455
	outer.outer_radius = 0.492
	outer.rings = 28
	outer.ring_segments = 8
	var outer_mat := StandardMaterial3D.new()
	outer_mat.albedo_color = Color("e5c37a")
	outer_mat.roughness = 1.0
	outer_mat.specular_mode = BaseMaterial3D.SPECULAR_DISABLED
	outer_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	var outer_inst := MeshInstance3D.new()
	outer_inst.name = "Selection"
	outer_inst.mesh = outer
	outer_inst.position = Vector3(0.0, 0.048, 0.0)
	outer_inst.material_override = outer_mat
	outer_inst.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	selection_node.add_child(outer_inst)

	var inner := TorusMesh.new()
	inner.inner_radius = 0.352
	inner.outer_radius = 0.374
	inner.rings = 24
	inner.ring_segments = 6
	var inner_mat := StandardMaterial3D.new()
	inner_mat.albedo_color = Color("7fa69b")
	inner_mat.roughness = 1.0
	inner_mat.specular_mode = BaseMaterial3D.SPECULAR_DISABLED
	inner_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	var inner_inst := MeshInstance3D.new()
	inner_inst.name = "Selection"
	inner_inst.mesh = inner
	inner_inst.position = Vector3(0.0, 0.045, 0.0)
	inner_inst.material_override = inner_mat
	inner_inst.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	selection_node.add_child(inner_inst)

func apply_snapshot(body: Dictionary, immediate: bool, guard_enabled: bool, has_wayside_shrine := true) -> void:
	guardian_active = guard_enabled
	var s_at: Variant = body.get("shrineAt")
	has_shrine_pos = false
	if has_wayside_shrine and s_at is Dictionary and (s_at.get("x") is int or s_at.get("x") is float) and (s_at.get("y") is int or s_at.get("y") is float):
		var sx := float(s_at.x)
		var sy := float(s_at.y)
		if is_finite(sx) and is_finite(sy):
			shrine_pos = Vector3(sx, 0.0, sy)
			has_shrine_pos = true
	var at_dict: Variant = body.get("at")
	if at_dict is Dictionary and (at_dict.get("x") is int or at_dict.get("x") is float) and (at_dict.get("y") is int or at_dict.get("y") is float):
		var next_pos := Vector3(float(at_dict.x), 0.0, float(at_dict.y))
		if is_finite(next_pos.x) and is_finite(next_pos.z):
			if has_shrine_pos and next_pos.distance_to(shrine_pos) < SHRINE_CLEARANCE_RADIUS:
				next_pos = shrine_pos + SHRINE_PERCH_OFFSET
			authoritative_pos = next_pos
			if not has_position or immediate or display_pos.distance_to(authoritative_pos) > 14.0:
				display_pos = authoritative_pos
				position = display_pos
				has_position = true
	var tgt: Variant = body.get("target")
	if tgt is Dictionary and (tgt.get("x") is int or tgt.get("x") is float) and (tgt.get("y") is int or tgt.get("y") is float):
		target_pos = Vector3(float(tgt.x), 0.0, float(tgt.y))
	else:
		target_pos = authoritative_pos
	var raw_facing: Variant = body.get("facing")
	if (raw_facing is int or raw_facing is float) and is_finite(float(raw_facing)):
		backend_facing = float(raw_facing)
	var st: Variant = body.get("state")
	if st is String and st in ["resting", "observing", "gliding", "blessing", "guarding", "conversing"]:
		spirit_state = st
	var md: Variant = body.get("mode")
	if md is String and md in ["roam", "stay", "follow"]:
		spirit_mode = md
	var ft: Variant = body.get("focusTargetId")
	focus_target_id = str(ft) if ft is String else ""

func set_selected(is_selected: bool) -> void:
	selected = is_selected
	if selection_node != null:
		selection_node.visible = selected
	if name_caption != null:
		name_caption.visible = selected

func set_conversing(active: bool, look_at: Variant = null) -> void:
	conversing_override = active
	conversing_look_at = look_at if active else null

func set_daylight(level: float) -> void:
	daylight_level = clampf(level, 0.0, 1.0)

func set_counsel_active(active: bool) -> void:
	counsel_active = active

func focus_anchor() -> Vector3:
	return position + Vector3(0.42, current_hover_y * 0.72, -0.36)

func update_caption_scale(camera_size: float, viewport_height: float) -> void:
	if name_caption != null and name_caption.visible:
		name_caption.pixel_size = minf(0.012, 26.0 * camera_size / (maxf(1.0, viewport_height) * name_caption.font_size))

func advance(delta: float, paused: bool, focus_world_pos: Variant = null) -> void:
	if not has_position:
		return
	var dt := maxf(delta, 0.0)
	var effective_state := spirit_state
	if conversing_override and spirit_state not in ["blessing", "guarding"]:
		effective_state = "conversing"

	# Smooth glide interpolation (freezes cleanly when paused).
	var velocity := Vector3.ZERO
	if not paused and dt > 0.0:
		var glide_rate := 3.6 if effective_state == "gliding" else 2.8
		var weight := 1.0 - exp(-glide_rate * dt)
		var prev := display_pos
		display_pos = display_pos.lerp(authoritative_pos, weight)
		if display_pos.distance_to(authoritative_pos) < 0.004:
			display_pos = authoritative_pos
		velocity = (display_pos - prev) / dt
		position = display_pos
		anim_phase = fposmod(anim_phase + dt, TAU * 60.0)

	var speed := Vector2(velocity.x, velocity.z).length()
	var is_moving := speed > 0.08

	# Target hover height, posture, lantern glow & halo per state.
	var goal_hover := 1.28
	var bob_amp := 0.065
	var bob_freq := 1.65
	var goal_pitch := 0.0
	var goal_head_x := 0.0
	var goal_head_z := 0.0
	var halo_scale := 0.86
	var halo_speed := 0.28
	var lantern_boost := 0.0
	var ribbon_lift := 0.0
	var mist_color := Color("7fa69b")
	var mist_alpha := 0.22

	match effective_state:
		"resting":
			goal_hover = 1.08
			bob_amp = 0.036
			bob_freq = 1.05
			goal_pitch = 0.04
			goal_head_x = -0.11
			halo_scale = 0.76
			halo_speed = 0.12
			lantern_boost = 0.09
			ribbon_lift = -0.15
			mist_alpha = 0.20
		"gliding":
			goal_hover = 1.38
			bob_amp = 0.082
			bob_freq = 2.05
			goal_pitch = clampf(speed * 0.075, 0.06, 0.22)
			goal_head_x = 0.04
			halo_scale = 0.92
			halo_speed = 0.45
			lantern_boost = 0.06
			ribbon_lift = -0.06
			mist_alpha = 0.24
		"observing":
			goal_hover = 1.26
			bob_amp = 0.052
			bob_freq = 1.45
			goal_head_x = -0.08
			goal_head_z = sin(anim_phase * 0.95) * 0.11
			halo_scale = 0.88
			halo_speed = 0.25
			lantern_boost = 0.05
			mist_alpha = 0.22
		"blessing":
			goal_hover = 1.60
			bob_amp = 0.070
			bob_freq = 2.25
			goal_pitch = -0.05
			goal_head_x = 0.10
			halo_scale = 1.26
			halo_speed = 0.95
			lantern_boost = 0.40
			ribbon_lift = 0.28
			mist_color = Color("d8b976")
			mist_alpha = 0.34
		"guarding":
			goal_hover = 1.44
			bob_amp = 0.055
			bob_freq = 1.75
			goal_head_x = -0.04
			halo_scale = 1.16
			halo_speed = 0.65
			lantern_boost = 0.34
			ribbon_lift = 0.16
			mist_color = Color("e2c27c")
			mist_alpha = 0.32
		"conversing":
			goal_hover = 1.32
			bob_amp = 0.052
			bob_freq = 1.55
			goal_head_x = -0.05 + sin(anim_phase * 2.1) * 0.045
			goal_head_z = sin(anim_phase * 1.15) * 0.075
			halo_scale = 1.00
			halo_speed = 0.36
			lantern_boost = 0.18
			ribbon_lift = 0.08
			mist_color = Color("96b8ad")
			mist_alpha = 0.26

	# If gliding directly across the stone shrine footprint, arc gracefully above its 1.5u cap.
	var shrine_arc_lift := 0.0
	if has_shrine_pos:
		var shrine_dist := Vector2(display_pos.x - shrine_pos.x, display_pos.z - shrine_pos.z).length()
		if shrine_dist < 0.78:
			shrine_arc_lift = (1.0 - smoothstep(0.35, 0.78, shrine_dist)) * 0.96

	var bob := sin(anim_phase * bob_freq) * bob_amp
	var ease_w := 1.0 if paused else (1.0 - exp(-4.8 * dt))
	current_hover_y = lerpf(current_hover_y, goal_hover + shrine_arc_lift + bob, ease_w)
	body_pivot.position.y = current_hover_y

	# Desired yaw: glide heading -> conversing look target -> focus target -> backend facing.
	var desired_yaw := current_yaw
	if is_moving:
		desired_yaw = atan2(-velocity.x, -velocity.z)
	elif effective_state == "conversing":
		var look_dir := _resolve_look_direction(conversing_look_at)
		if look_dir.length_squared() > 0.01:
			desired_yaw = atan2(-look_dir.x, -look_dir.z)
		else:
			desired_yaw = atan2(-CAMERA_DIR.x, -CAMERA_DIR.z)
	elif focus_world_pos is Vector3 and focus_world_pos.distance_squared_to(display_pos) > 0.04:
		var fd: Vector3 = focus_world_pos - display_pos
		desired_yaw = atan2(-fd.x, -fd.z)
	else:
		var dir := Vector3(cos(backend_facing), 0.0, sin(backend_facing))
		desired_yaw = atan2(-dir.x, -dir.z)

	var yaw_delta := angle_difference(current_yaw, desired_yaw)
	if not paused:
		current_yaw = lerp_angle(current_yaw, desired_yaw, 1.0 - exp(-5.2 * dt))
	var goal_roll := clampf(-yaw_delta * 0.26, -0.22, 0.22) if is_moving else sin(anim_phase * 0.8) * 0.025
	current_pitch = lerpf(current_pitch, goal_pitch, ease_w)
	current_roll = lerpf(current_roll, goal_roll, ease_w)

	body_pivot.rotation = Vector3(-current_pitch, current_yaw, current_roll)
	head_pivot.rotation.x = lerpf(head_pivot.rotation.x, goal_head_x, ease_w)
	head_pivot.rotation.z = lerpf(head_pivot.rotation.z, goal_head_z, ease_w)

	# Flowing silk ribbons sway asynchronously and trail gently during flight.
	var trail := clampf(speed * 0.14, 0.0, 0.34)
	var sway_l := sin(anim_phase * 1.9) * 0.11
	var sway_r := cos(anim_phase * 1.7 + 0.8) * 0.11
	ribbon_left.rotation = Vector3(trail + sway_l * 0.6, -0.10 + sway_l * 0.7, -ribbon_lift - sway_l * 0.5)
	ribbon_right.rotation = Vector3(trail + sway_r * 0.6, 0.10 + sway_r * 0.7, ribbon_lift + sway_r * 0.5)

	# Quiet jade-gold halo orbit & scale (gentle breathing bloom when counsel is active).
	var counsel_breath := (0.5 + 0.5 * sin(anim_phase * 2.25)) if counsel_active else 0.0
	var next_halo_scale := lerpf(halo_pivot.scale.x, halo_scale + counsel_breath * 0.08, ease_w)
	halo_pivot.scale = Vector3.ONE * next_halo_scale
	if not paused:
		halo_pivot.rotation.z = fposmod(halo_pivot.rotation.z + dt * (halo_speed + (0.14 if counsel_active else 0.0)), TAU)
	halo_pivot.rotation.x = 0.18 + sin(anim_phase * 0.9) * 0.06

	# Warm paper-lantern core & subtle dusk/night OmniLight3D (serene breathing shimmer on active counsel).
	var night_factor := 1.0 - daylight_level
	var breathe := 0.5 + 0.5 * sin(anim_phase * 1.75)
	var guard_warmth := 0.10 if guardian_active else 0.0
	var counsel_shimmer := (0.09 + counsel_breath * 0.14) if counsel_active else 0.0
	var target_glow := clampf(0.28 + night_factor * 0.36 + lantern_boost + guard_warmth + counsel_shimmer + breathe * 0.08, 0.24, 0.98)
	current_lantern_glow = lerpf(current_lantern_glow, target_glow, ease_w)
	body_material.set_shader_parameter("lantern_glow", current_lantern_glow)
	body_material.set_shader_parameter("lantern_tint", Color("f4da99").lerp(Color("f7e8b4"), counsel_breath * 0.65))
	soul_light.light_energy = lerpf(0.16, 0.62, night_factor) + lantern_boost * 0.45 + guard_warmth * 0.3 + counsel_shimmer * 0.55 + breathe * 0.04
	soul_light.omni_range = 4.2 + lantern_boost * 1.8 + night_factor * 0.9 + (0.45 if counsel_active else 0.0)

	# Orthographic ground shadow & mist disc reflects hover height cleanly.
	var height_ratio := clampf((current_hover_y - 0.85) / 0.85, 0.0, 1.0)
	var disc_scale := lerpf(1.06, 0.82, height_ratio)
	ground_disc.scale = Vector3(disc_scale, 1.0, disc_scale)
	disc_material.set_shader_parameter("mist_color", mist_color)
	disc_material.set_shader_parameter("mist_alpha", mist_alpha + night_factor * 0.08)
	disc_material.set_shader_parameter("shadow_alpha", lerpf(0.32, 0.18, height_ratio))
	disc_material.set_shader_parameter("pulse", sin(anim_phase * 1.6))

	# Keep caption cleanly perched above crown.
	name_caption.position.y = current_hover_y + 1.18

func _resolve_look_direction(target: Variant) -> Vector3:
	if target == null:
		return Vector3.ZERO
	if target is Vector2:
		return Vector3(target.x - display_pos.x, 0.0, target.y - display_pos.z)
	if target is Vector3:
		return Vector3(target.x - display_pos.x, 0.0, target.z - display_pos.z)
	if target is Dictionary and (target.get("x") is int or target.get("x") is float) and (target.get("y") is int or target.get("y") is float):
		return Vector3(float(target.x) - display_pos.x, 0.0, float(target.y) - display_pos.z)
	return Vector3.ZERO

static func _ensure_meshes() -> void:
	if not mesh_cache.is_empty():
		return
	mesh_cache["cloak"] = _build_cloak_mesh()
	mesh_cache["core"] = _build_core_mesh()
	mesh_cache["head"] = _build_head_mesh()
	mesh_cache["halo"] = _build_halo_mesh()
	mesh_cache["ribbon_left"] = _build_ribbon_mesh(-1.0)
	mesh_cache["ribbon_right"] = _build_ribbon_mesh(1.0)

static func _build_cloak_mesh() -> ArrayMesh:
	var mb := MeshBuilder.new()
	# Outer celadon-jade flowing mountain-spirit mantle (tapered mist tail below, wide bell hem, graceful shoulders).
	var celadon := Color("7fa69b")
	var pale_paper := Color("f0e6d0")
	var deep_moss := Color("5f7967")
	var ochre_gold := Color("d6b778")

	# Lower floating rice-paper inner skirt mist-tail (graceful tapered bottom — floating spirit, no feet).
	mb.loft(Vector3.ZERO, [
		Vector4(0.0, -0.52, 0.0, 0.02),
		Vector4(0.07, -0.44, 0.06, 0.02),
		Vector4(0.18, -0.34, 0.15, 0.015),
		Vector4(0.28, -0.22, 0.24, 0.01),
		Vector4(0.24, -0.05, 0.20, 0.005),
		Vector4(0.21, 0.16, 0.17, 0.0),
		Vector4(0.16, 0.34, 0.14, 0.0),
		Vector4(0.0, 0.39, 0.0, 0.0),
	], pale_paper, DYE_SILK, 0.075, 28)

	# Outer draped celadon-jade cloak mantle with softly pleated bell silhouette.
	var outer_profile := [
		Vector4(0.0, -0.29, 0.0, 0.02),
		Vector4(0.355, -0.25, 0.30, 0.02),
		Vector4(0.370, -0.18, 0.315, 0.02),
		Vector4(0.320, -0.04, 0.265, 0.015),
		Vector4(0.265, 0.10, 0.220, 0.010),
		Vector4(0.285, 0.24, 0.225, 0.006),
		Vector4(0.270, 0.33, 0.210, 0.004),
		Vector4(0.175, 0.40, 0.150, 0.002),
		Vector4(0.115, 0.44, 0.110, 0.0),
		Vector4(0.0, 0.46, 0.0, 0.0),
	]
	mb.loft(Vector3.ZERO, outer_profile, celadon, DYE_SILK, 0.088, 32)

	# Hem trim band in quiet parchment-gold along the outer cloak edge.
	mb.loft(Vector3.ZERO, [
		Vector4(0.0, -0.265, 0.0, 0.02),
		Vector4(0.366, -0.245, 0.308, 0.02),
		Vector4(0.376, -0.210, 0.318, 0.02),
		Vector4(0.368, -0.185, 0.312, 0.02),
		Vector4(0.0, -0.178, 0.0, 0.02),
	], ochre_gold, DYE_HALO, 0.075, 32)

	# Layered shoulder shawl / crane-wing mantle cap in deep moss-celadon.
	mb.loft(Vector3.ZERO, [
		Vector4(0.0, 0.15, 0.0, 0.012),
		Vector4(0.325, 0.19, 0.245, 0.015),
		Vector4(0.338, 0.26, 0.252, 0.012),
		Vector4(0.295, 0.34, 0.222, 0.006),
		Vector4(0.185, 0.415, 0.155, 0.002),
		Vector4(0.112, 0.455, 0.108, 0.0),
		Vector4(0.0, 0.470, 0.0, 0.0),
	], deep_moss, DYE_SILK, 0.060, 28)

	# Cross-collar rice-paper stole ribbons across chest (framing the lantern heart).
	var left_stole: Array[Vector3] = [
		Vector3(-0.095, 0.425, -0.115),
		Vector3(-0.140, 0.340, -0.185),
		Vector3(-0.125, 0.210, -0.222),
		Vector3(-0.070, 0.080, -0.232),
		Vector3(-0.025, -0.070, -0.250),
	]
	mb.ribbon(left_stole, [0.024, 0.040, 0.044, 0.036, 0.016], 0.012, pale_paper, DYE_SILK)
	var right_stole: Array[Vector3] = [
		Vector3(0.095, 0.425, -0.115),
		Vector3(0.140, 0.340, -0.185),
		Vector3(0.125, 0.210, -0.222),
		Vector3(0.070, 0.080, -0.232),
		Vector3(0.025, -0.070, -0.250),
	]
	mb.ribbon(right_stole, [0.024, 0.040, 0.044, 0.036, 0.016], 0.012, pale_paper, DYE_SILK)

	# Two delicate sleeve wings tucked softly at the sides.
	for side in [-1.0, 1.0]:
		mb.loft(Vector3(side * 0.27, 0.12, -0.02), [
			Vector4(0.0, -0.25, 0.0, 0.02),
			Vector4(0.065, -0.19, 0.09, 0.02),
			Vector4(0.115, -0.05, 0.13, 0.01),
			Vector4(0.110, 0.11, 0.12, 0.0),
			Vector4(0.072, 0.21, 0.08, 0.0),
			Vector4(0.0, 0.25, 0.0, 0.0),
		], celadon.lightened(0.08), DYE_SILK, 0.06, 18)

	return mb.finish()

static func _build_core_mesh() -> ArrayMesh:
	var mb := MeshBuilder.new()
	var lantern_center := Vector3(0.0, 0.09, -0.215)
	# Warm oiled rice-paper lantern soul-core nestled at chest.
	mb.loft(lantern_center, [
		Vector4(0.0, -0.125, 0.0, 0.0),
		Vector4(0.055, -0.105, 0.055, 0.0),
		Vector4(0.108, -0.042, 0.105, 0.0),
		Vector4(0.116, 0.018, 0.112, 0.0),
		Vector4(0.094, 0.078, 0.092, 0.0),
		Vector4(0.048, 0.114, 0.048, 0.0),
		Vector4(0.0, 0.126, 0.0, 0.0),
	], Color("f7e4b2"), DYE_LANTERN, 0.04, 18)

	# Slim cedar-bronze lantern caps top & bottom.
	var cap_color := Color("7c6248")
	for y_cap in [-0.118, 0.116]:
		mb.loft(lantern_center + Vector3(0.0, y_cap, 0.0), [
			Vector4(0.0, -0.016, 0.0, 0.0),
			Vector4(0.060, -0.012, 0.060, 0.0),
			Vector4(0.064, 0.004, 0.064, 0.0),
			Vector4(0.052, 0.016, 0.052, 0.0),
			Vector4(0.0, 0.020, 0.0, 0.0),
		], cap_color, DYE_MATTE, 0.0, 14)

	# Delicate dangling tassel bead under the lantern core.
	mb.loft(lantern_center + Vector3(0.0, -0.175, 0.0), [
		Vector4(0.0, -0.055, 0.0, 0.0),
		Vector4(0.022, -0.020, 0.022, 0.0),
		Vector4(0.026, 0.018, 0.026, 0.0),
		Vector4(0.010, 0.048, 0.010, 0.0),
		Vector4(0.0, 0.054, 0.0, 0.0),
	], Color("c9985a"), DYE_HALO, 0.0, 12)
	return mb.finish()

static func _build_head_mesh() -> ArrayMesh:
	var mb := MeshBuilder.new()
	var ivory := Color("f4ecd9")
	var hood := Color("6e8d7f")
	var ink := Color("3e382f")
	var twig := Color("5c6e59")
	var jade := Color("8bb3a5")
	var blossom := Color("e6e4be")
	var cinnabar := Color("b4644e")

	# Smooth porcelain-ivory mountain spirit face/head (warm rounded storybook ovoid).
	mb.loft(Vector3(0.0, 0.14, 0.0), [
		Vector4(0.0, -0.175, 0.0, 0.0),
		Vector4(0.115, -0.145, 0.115, -0.005),
		Vector4(0.180, -0.065, 0.175, -0.012),
		Vector4(0.195, 0.025, 0.188, -0.010),
		Vector4(0.178, 0.115, 0.175, -0.004),
		Vector4(0.125, 0.185, 0.128, 0.005),
		Vector4(0.0, 0.215, 0.0, 0.008),
	], ivory, DYE_SILK, 0.0, 28)

	# Celadon-moss hood cowl wrapping the crown & back of the head.
	mb.loft(Vector3(0.0, 0.165, 0.036), [
		Vector4(0.0, -0.210, 0.0, 0.03),
		Vector4(0.195, -0.165, 0.170, 0.03),
		Vector4(0.228, -0.045, 0.205, 0.025),
		Vector4(0.226, 0.085, 0.205, 0.018),
		Vector4(0.182, 0.185, 0.175, 0.012),
		Vector4(0.105, 0.245, 0.110, 0.010),
		Vector4(0.0, 0.275, 0.0, 0.012),
	], hood, DYE_SILK, 0.035, 26)

	# Expressive serene curved ink-brush eyes on the -Z front face.
	for side in [-1.0, 1.0]:
		var eye_pts: Array[Vector3] = [
			Vector3(side * 0.040, 0.130, -0.192),
			Vector3(side * 0.068, 0.145, -0.186),
			Vector3(side * 0.096, 0.132, -0.172),
		]
		mb.ribbon(eye_pts, [0.005, 0.011, 0.005], 0.006, ink, DYE_MATTE)

	# Tiny vermilion-clay forehead mountain-seal mark (眉心朱砂点).
	mb.loft(Vector3(0.0, 0.222, -0.186), [
		Vector4(0.0, -0.022, 0.0, 0.0),
		Vector4(0.014, -0.004, 0.010, 0.0),
		Vector4(0.012, 0.014, 0.009, 0.0),
		Vector4(0.0, 0.026, 0.0, 0.0),
	], cinnabar, DYE_MATTE, 0.0, 10)

	# Mountain-Spirit Twig / Moss-Blossom Crown sprigs rising asymmetrically from hood.
	for side in [-1.0, 1.0]:
		var h_boost := 0.035 if side > 0.0 else 0.0
		var branch: Array[Vector3] = [
			Vector3(side * 0.075, 0.355, 0.015),
			Vector3(side * 0.145, 0.445 + h_boost * 0.5, 0.005),
			Vector3(side * 0.215, 0.545 + h_boost, -0.010),
			Vector3(side * 0.175, 0.635 + h_boost, -0.018),
		]
		mb.ribbon(branch, [0.022, 0.017, 0.012, 0.005], 0.012, twig, DYE_MATTE)
		# Small moss-blossom bud near each twig tip.
		var tip := Vector3(side * 0.205, 0.555 + h_boost, -0.015)
		mb.loft(tip, [
			Vector4(0.0, -0.032, 0.0, 0.0),
			Vector4(0.038, -0.010, 0.034, 0.0),
			Vector4(0.032, 0.020, 0.030, 0.0),
			Vector4(0.0, 0.036, 0.0, 0.0),
		], blossom if side < 0.0 else Color("e8c57f"), DYE_HALO, 0.0, 12)

	# Petite celadon-jade floating crown bead nestled between the twigs.
	mb.loft(Vector3(0.0, 0.505, -0.008), [
		Vector4(0.0, -0.048, 0.0, 0.0),
		Vector4(0.048, -0.018, 0.042, 0.0),
		Vector4(0.050, 0.018, 0.044, 0.0),
		Vector4(0.0, 0.050, 0.0, 0.0),
	], jade, DYE_HALO, 0.0, 14)

	return mb.finish()

static func _build_halo_mesh() -> ArrayMesh:
	var mb := MeshBuilder.new()
	var gold := Color("dec07c")
	var jade := Color("88b0a2")
	var radius := 0.34
	var segments := 36
	var tube := 0.015
	# Subtle broken brush-stroke circle (305-degree arc so it feels hand-inked, not mechanical).
	mb.patch(segments, 8,
		func(u: float, v: float) -> Vector3:
			var theta := lerpf(0.28, TAU - 0.28, u)
			var phi := v * TAU
			var taper := sin(PI * u)
			var r_tube := tube * (0.35 + 0.65 * pow(taper, 0.45))
			var cx := cos(theta) * (radius + cos(phi) * r_tube)
			var cy := sin(theta) * (radius + cos(phi) * r_tube)
			var cz := sin(phi) * r_tube
			return Vector3(cx, cy, cz),
		func(u: float, _v: float) -> Color:
			return gold.lerp(jade, 0.35 * sin(u * PI)),
		DYE_HALO)

	# Three small orbital pearl beads at harmonious angles.
	for i in range(3):
		var a := 0.65 + i * 2.15
		var pos := Vector3(cos(a) * (radius + 0.045), sin(a) * (radius + 0.045), 0.0)
		mb.loft(pos, [
			Vector4(0.0, -0.024, 0.0, 0.0),
			Vector4(0.024, 0.0, 0.024, 0.0),
			Vector4(0.0, 0.024, 0.0, 0.0),
		], jade if i == 1 else gold, DYE_HALO, 0.0, 10)
	return mb.finish()

static func _build_ribbon_mesh(side: float) -> ArrayMesh:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var steps := 22
	var paper := Color("f4ecd9")
	var celadon := Color("9bbcb1")
	var prev_top := Vector3.ZERO
	var prev_bot := Vector3.ZERO
	for i in range(steps + 1):
		var t := float(i) / steps
		var x := side * (0.04 + sin(t * PI * 0.92) * 0.44 + t * 0.14)
		var y := 0.14 * sin(t * PI * 1.15) - t * 0.56
		var z := 0.06 + t * 0.42 + sin(t * TAU) * 0.09
		var width := 0.068 * sin(clampf(t * 0.95 + 0.05, 0.0, 1.0) * PI) + 0.012 * (1.0 - t)
		var tilt := Vector3(side * 0.25, 1.0, 0.15 * sin(t * PI)).normalized()
		var center := Vector3(x, y, z)
		var top := center + tilt * width
		var bot := center - tilt * width
		var col := paper.lerp(celadon, smoothstep(0.25, 0.95, t))
		if i > 0:
			var n := (top - prev_top).cross(bot - prev_top).normalized()
			if n.length_squared() < 0.001:
				n = Vector3.UP
			for pair in [
				[prev_top, col], [top, col], [bot, col],
				[prev_top, col], [bot, col], [prev_bot, col],
			]:
				st.set_normal(n)
				st.set_color(pair[1])
				st.add_vertex(pair[0])
		prev_top = top
		prev_bot = bot
	st.generate_normals()
	st.index()
	return st.commit()


# ==============================================================================
# 山灵石龛 (Mountain Spirit Wayside Stone Shrine Landmark)
# ==============================================================================
class SpiritShrine extends Node3D:
	var wick_material: ShaderMaterial
	var wick_light: OmniLight3D
	var shrine_tile := Vector2i(-999, -999)

	func build(craft: Craft, tile: Vector2i, show_label: bool) -> void:
		shrine_tile = tile
		name = "ValleySpiritShrine"
		set_meta("shrine_id", "valley-spirit-shrine")
		position = Vector3(float(tile.x), 0.0, float(tile.y))

		var body := Node3D.new()
		# Angle gently toward the fixed isometric camera (+23, +31) so the stone niche & wick read clearly.
		body.rotation.y = 0.52
		add_child(body)

		var slate_light := craft.mat("a59e8d")
		var slate_mid := craft.mat("8e8c7e")
		var slate_dark := craft.mat("72756a")
		var niche_inner := craft.mat("515650")
		var moss_mat := craft.mat("6d8265")
		var moss_light := craft.mat("889974")
		var grass_mat := craft.mat("788054")
		var roof_mat := craft.painted.get_material("moss_roof")
		var timber_mat := craft.painted.get_material("timber")

		# Ground mossy pebbles & stepping stone apron.
		for i in range(6):
			var a := i * TAU / 6.0 + 0.35
			var dist := 0.44 + (i % 2) * 0.08
			var pebble := craft.stone(body, Vector3(cos(a) * dist, 0.055, sin(a) * dist),
				Vector3(0.24, 0.11 + (i % 3) * 0.02, 0.21), slate_mid if i % 2 == 0 else moss_mat, i + 3)
			pebble.rotation.y = a

		# Tiny tufts of mountain grass tucked beside plinth.
		for i in range(4):
			var a := 0.9 + i * 1.6
			var foot := Vector3(cos(a) * 0.43, 0.02, sin(a) * 0.43)
			var tip := foot + Vector3(cos(a) * 0.08, 0.22 + (i % 2) * 0.06, sin(a) * 0.08)
			craft.rod(body, foot, tip, 0.016, 0.12, grass_mat, 5)

		# Two-tier hand-hewn stone plinth.
		craft.box(body, Vector3(0.0, 0.085, 0.0), Vector3(0.84, 0.17, 0.80), slate_dark)
		craft.box(body, Vector3(0.0, 0.25, 0.0), Vector3(0.64, 0.19, 0.60), slate_mid)
		craft.box(body, Vector3(0.0, 0.36, 0.0), Vector3(0.70, 0.055, 0.66), slate_light)
		# Small moss cushion draping one plinth corner.
		craft.stone(body, Vector3(-0.30, 0.18, 0.26), Vector3(0.22, 0.10, 0.20), moss_light, 2)

		# Carved stone niche chamber (open front facing +Z toward viewer).
		var chamber_y := 0.68
		craft.box(body, Vector3(0.0, chamber_y, -0.17), Vector3(0.56, 0.58, 0.16), slate_mid)
		for side in [-1.0, 1.0]:
			craft.box(body, Vector3(side * 0.225, chamber_y, 0.02), Vector3(0.12, 0.58, 0.44), slate_light)
			craft.box(body, Vector3(side * 0.24, chamber_y, 0.21), Vector3(0.095, 0.56, 0.095), slate_mid)
		# Dark recessed interior backing + lintel + altar shelf.
		craft.box(body, Vector3(0.0, chamber_y, -0.07), Vector3(0.36, 0.48, 0.06), niche_inner)
		craft.box(body, Vector3(0.0, 0.96, 0.02), Vector3(0.60, 0.09, 0.50), slate_light)
		craft.box(body, Vector3(0.0, 0.42, 0.05), Vector3(0.38, 0.05, 0.30), slate_light)

		# Tiny jade stone tablet behind the wick inside the niche.
		craft.box(body, Vector3(0.0, 0.60, -0.015), Vector3(0.11, 0.23, 0.035), craft.mat("7fa69b"))

		# Miniature double-slope curved gray-tile roof cap + ridge + lotus finial.
		for side in [-1.0, 1.0]:
			var slope := craft.box(body, Vector3(0.0, 1.135, side * 0.20), Vector3(0.92, 0.095, 0.48), roof_mat)
			slope.rotation.x = side * 0.40
		craft.box(body, Vector3(0.0, 1.01, 0.02), Vector3(0.76, 0.065, 0.62), timber_mat)
		craft.rod(body, Vector3(-0.49, 1.245, 0.0), Vector3(0.49, 1.245, 0.0), 0.058, 1.0, slate_dark, 10)
		for side in [-1.0, 1.0]:
			craft.rod(body, Vector3(side * 0.41, 1.245, 0.0), Vector3(side * 0.54, 1.32, 0.0), 0.056, 0.48, slate_dark, 8)
		# Small moss accent on roof corner & carved lotus-bud finial on peak.
		craft.stone(body, Vector3(-0.26, 1.16, -0.18), Vector3(0.18, 0.07, 0.16), moss_mat, 1)
		craft.orb(body, Vector3(0.0, 1.35, 0.0), Vector3(0.13, 0.17, 0.13), slate_light)
		craft.orb(body, Vector3(0.0, 1.45, 0.0), Vector3(0.06, 0.09, 0.06), craft.mat("83a699"))

		craft.batch(body)

		# Warm oiled-paper wick lantern sitting on the niche altar (not batched so shader glow animates).
		wick_material = ShaderMaterial.new()
		wick_material.shader = SPIRIT_SHADER
		wick_material.set_shader_parameter("lantern_glow", 0.35)
		wick_material.set_shader_parameter("lantern_tint", Color("f2d590"))
		var wick_mb := MeshBuilder.new()
		wick_mb.loft(Vector3.ZERO, [
			Vector4(0.0, -0.05, 0.0, 0.0),
			Vector4(0.048, -0.035, 0.048, 0.0),
			Vector4(0.055, 0.015, 0.055, 0.0),
			Vector4(0.036, 0.062, 0.036, 0.0),
			Vector4(0.0, 0.078, 0.0, 0.0),
		], Color("f5e0a8"), DYE_LANTERN, 0.0, 12)
		var wick := MeshInstance3D.new()
		wick.name = "ShrineWick"
		wick.mesh = wick_mb.finish()
		wick.position = Vector3(0.0, 0.51, 0.11)
		wick.material_override = wick_material
		wick.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		body.add_child(wick)

		wick_light = OmniLight3D.new()
		wick_light.name = "ShrineLight"
		wick_light.position = Vector3(0.0, 0.64, 0.24)
		wick_light.light_color = Color("f2cb84")
		wick_light.light_energy = 0.14
		wick_light.omni_range = 2.7
		wick_light.omni_attenuation = 1.75
		wick_light.shadow_enabled = false
		body.add_child(wick_light)

		# Optional place label (off by default, toggled with valley place labels).
		var label := Label3D.new()
		label.text = "山灵石龛"
		label.font = Art.hand()
		label.font_size = 34
		label.pixel_size = 0.011
		label.modulate = Color("293d32")
		label.outline_modulate = Color("f2e8cf")
		label.outline_size = 6
		label.no_depth_test = true
		label.billboard = BaseMaterial3D.BILLBOARD_ENABLED
		label.position = Vector3(0.0, 1.78, 0.0)
		label.add_to_group("valley_place_labels")
		label.visible = show_label
		add_child(label)

	func update_glow(daylight: float, resting_or_guarding: bool, phase: float, counsel_waiting := false) -> void:
		if wick_material == null or wick_light == null:
			return
		var night := 1.0 - clampf(daylight, 0.0, 1.0)
		var flicker := 0.5 + 0.5 * sin(phase * 2.1 + 0.7)
		var counsel_pulse := (0.10 + 0.14 * (0.5 + 0.5 * sin(phase * 2.35))) if counsel_waiting else 0.0
		var boost := (0.26 if resting_or_guarding else 0.0) + counsel_pulse
		wick_material.set_shader_parameter("lantern_glow", clampf(0.24 + night * 0.42 + boost + flicker * 0.07, 0.2, 0.96))
		wick_light.light_energy = lerpf(0.08, 0.44, night) + boost * 0.38 + flicker * 0.03
