extends Node3D
## Read-only actor presentation. The root stays at the authoritative cell.
const ResidentFigure = preload("res://resident_figure.gd")
const Snapshot = preload("res://snapshot.gd")

static var vessel_meshes := {}
var figure: ResidentFigure
var presentation: Node3D
var body_scale := Vector3.ONE
var view_offset := Vector3.ZERO
var offset_goal := Vector3.ZERO
var activity_pose := "idle"
var activity_phase := 0.0
var animate_activity := false
var carried_fruits := 0
var carried_food := 0
var carried_roots := 0
var carried_meals := 0
var carried_water := 0
var carried_wood := 0
var gathering_kind := ""
var action_item := ""
var dining := false
var hall_seated := false
var bed_pose: Variant = null
var facing_target: Variant = null
var cooking_pot: Variant = null
var props: Node3D
var food_prop: MeshInstance3D
var meal_bowl: MeshInstance3D
var meal_surface: MeshInstance3D
var water_prop: MeshInstance3D
var basket: MeshInstance3D
var stirring_handle: MeshInstance3D
var stirring_paddle: MeshInstance3D
var wood_plane: MeshInstance3D
var wood_mallet: MeshInstance3D
var wood_bundle: MeshInstance3D
var carried_berries: Array[MeshInstance3D] = []

static func paint(color: Color) -> StandardMaterial3D:
	var material := StandardMaterial3D.new()
	material.albedo_color = color
	material.vertex_color_use_as_albedo = true
	material.roughness = 1.0
	material.specular_mode = BaseMaterial3D.SPECULAR_DISABLED
	return material

# Vessel profile follows its outside and the recessed bowl interior.
# Rings are (radius_x, height, radius_z); closed caps, clockwise front faces.
static func loft(rings: Array[Vector3]) -> ArrayMesh:
	var key := str(rings)
	if vessel_meshes.has(key): return vessel_meshes[key]
	var surface := SurfaceTool.new()
	surface.begin(Mesh.PRIMITIVE_TRIANGLES)
	var sides := 18
	for row in range(rings.size()-1):
		for side in range(sides):
			var corners := [
				Vector2i(row, side), Vector2i(row + 1, side),
				Vector2i(row + 1, side + 1), Vector2i(row, side + 1)
			]
			for index in [0, 2, 1, 0, 3, 2]:
				var corner: Vector2i = corners[index]
				var ring := rings[corner.x]
				var angle := TAU * corner.y / sides
				var value := .958 + sin(angle * 3.0 + corner.x * .39) * .036
				surface.set_color(Color(value, value, value))
				surface.set_uv(Vector2(float(corner.y) / sides, ring.y))
				surface.add_vertex(Vector3(cos(angle) * ring.x, ring.y, sin(angle) * ring.z))
	surface.generate_normals()
	var result := surface.commit()
	vessel_meshes[key] = result
	return result

func construct(person: Dictionary) -> void:
	var id := str(person.id)
	set_meta("resident_id", id)
	var variant := int(id.sha256_text().substr(62, 2).hex_to_int()) % 2
	set_meta("silhouette", variant)
	var hair_style: String = {"yan":"tie","tang":"pin"}.get(id, "")
	var wrapped := variant == 0 and hair_style.is_empty()
	rotation.y = -2.94 if wrapped else -2.23
	presentation = Node3D.new()
	presentation.name = "Presentation"
	if id == "tang": body_scale = Vector3(.91, .94, .91)
	if id == "yan": body_scale = Vector3(1.06, 1.02, 1.06)
	add_child(presentation)
	figure = ResidentFigure.new()
	presentation.add_child(figure)
	figure.construct(wrapped, hair_style)
	update_appearance(person)
	_build_provisions()

func _build_provisions() -> void:
	# Presentation vessels, not additional simulated inventory or equipment.
	props = Node3D.new()
	props.name = "Provisions"
	presentation.add_child(props)
	food_prop = provision(Vector3.ONE * .048, "b45858")
	meal_bowl = provision(Vector3.ONE, "d2bd8c")
	meal_bowl.mesh = loft([Vector3(0,-.07,0),Vector3(.08,-.07,.08),Vector3(.17,.05,.17),Vector3(.16,.08,.16),Vector3(.13,.03,.13),Vector3(0,.03,0)])
	meal_surface = provision(Vector3(.13,.015,.13),"af8650")
	# A worn wooden ladle follows the hand into the real hearth as a visual
	# tool, not another simulated inventory object.
	stirring_handle = provision(Vector3.ONE, "9c7651")
	var shaft := CylinderMesh.new()
	shaft.height = 1.0
	shaft.top_radius = .031
	shaft.bottom_radius = .035
	shaft.radial_segments = 8
	shaft.rings = 1
	stirring_handle.mesh = shaft
	stirring_paddle = provision(Vector3(.061,.024,.091), "ac8357")
	water_prop = provision(Vector3.ONE, "9b6948")
	water_prop.mesh = loft([Vector3(0,-.12,0),Vector3(.10,-.12,.10),Vector3(.12,.02,.12),Vector3(.055,.12,.055),Vector3(.055,.19,.055),Vector3(0,.19,0)])
	basket = provision(Vector3.ONE,"b39058")
	basket.mesh = loft([Vector3(0,0,0),Vector3(.17,0,.10),Vector3(.20,.18,.12),Vector3(.17,.18,.09),Vector3(.14,.04,.07),Vector3(0,.04,0)])
	basket.position = Vector3(-.20,.64,.23)
	for i in range(3):
		var berry := provision(Vector3.ONE * .056, "b45858")
		berry.position = Vector3(-.24 + i*.085,.78,.21)
		carried_berries.append(berry)
	# Restrained wooden plane, joiner's mallet & carried timber billet props
	# (shown strictly during active mvpWoodcraft or real wood inventory).
	wood_plane = provision(Vector3.ONE, "9e774e")
	var plane_box := BoxMesh.new()
	plane_box.size = Vector3(0.075, 0.062, 0.19)
	wood_plane.mesh = plane_box
	wood_mallet = provision(Vector3.ONE, "8a6443")
	var mallet_cyl := CylinderMesh.new()
	mallet_cyl.top_radius = 0.042
	mallet_cyl.bottom_radius = 0.042
	mallet_cyl.height = 0.13
	mallet_cyl.radial_segments = 8
	wood_mallet.mesh = mallet_cyl
	wood_bundle = provision(Vector3.ONE, "a88358")
	var billet := CylinderMesh.new()
	billet.top_radius = 0.048
	billet.bottom_radius = 0.052
	billet.height = 0.34
	billet.radial_segments = 8
	wood_bundle.mesh = billet

func provision(size: Vector3, color: String) -> MeshInstance3D:
	var node := MeshInstance3D.new()
	var shape := SphereMesh.new()
	shape.radius = 1.0
	shape.height = 2.0
	shape.radial_segments = 10
	shape.rings = 5
	node.mesh = shape
	node.scale = size
	node.material_override = paint(Color(color))
	node.visible = false
	props.add_child(node)
	return node

func update_provisions(person: Dictionary, world: Dictionary, room: Dictionary = {}) -> void:
	var inventory: Dictionary = person.get("inventory", {})
	carried_food = maxi(0, int(inventory.get("berry", 0)))
	carried_fruits = maxi(0, int(inventory.get("fruit", 0)))
	carried_roots = maxi(0, int(inventory.get("turnip", 0)))
	carried_meals = maxi(0, int(inventory.get("meal", 0)))
	carried_water = maxi(0, int(inventory.get("water", 0)))
	carried_wood = maxi(0, int(inventory.get("wood", 0)))
	gathering_kind = ""
	dining = false
	hall_seated = false
	facing_target = null
	cooking_pot = null
	var activity: Variant = person.get("activity")
	if not activity is Dictionary: return
	var action: Dictionary = activity.get("action", {})
	action_item = str(action.get("item", ""))
	food_prop.material_override = paint(Color("e9d5a4" if action_item == "turnip" else "d7ad58" if action_item == "fruit" else "b45858"))
	food_prop.scale = Vector3.ONE * (.089 if action_item == "turnip" else .074 if action_item == "fruit" else .048)
	hall_seated = not Snapshot.hall_seat(person, room).is_empty()
	if hall_seated:
		dining = true
		for slot in room.slots:
			if slot.kind != "table": continue
			facing_target = Vector3(slot.at.x - .5, 0, slot.at.y - 1.5)
			break
	elif room.get("style") != "hall" and action.get("type") == "eat" and action.get("mvpAtTable", false) and person.get("inside") != null and onsite_pose(person) == "eat":
		var at: Variant = person.get("roomAt")
		for b in world.get("buildings", []):
			if b.id == person.inside and b.id == person.get("homeId"):
				var index: int = b.residents.find(person.id)
				var cx := floorf(maxf(16,float(b.width)*2)/2)
				if index in [0,1] and at is Dictionary and at.x == cx-1+index*2 and at.y == 8:
					dining = true
					facing_target = Vector3(at.x,0,at.y-1)
	if action.get("type") == "gather":
		for source in world.get("resources", []):
			if source.id == action.get("resourceId"):
				gathering_kind = str(source.kind)
				facing_target = Vector3(source.at.x,0,source.at.y)
	elif action.get("type") in ["cook", "mvpCookIngredients"]:
		var station := Snapshot.cooking_station(person, room, world)
		if not station.is_empty():
			# Match the iron pot offset in valley_room_art._stove.
			cooking_pot = Vector3(station.at.x - .22, 1.075, station.at.y - .775)
			facing_target = Vector3(cooking_pot.x, 0, cooking_pot.z)
	elif action.get("type") in ["mvpTakeIngredients", "mvpCollectSeed", "mvpSaveSeed"] and person.get("roomAt") is Dictionary:
		facing_target = Vector3(person.roomAt.x,0,person.roomAt.y-1)
	elif action.get("type") == "mvpWoodcraft":
		var bench_at: Variant = person.get("roomAt")
		for slot in room.get("slots", []):
			if slot.get("key") == "mvp-woodcraft" and slot.get("at") is Dictionary:
				bench_at = slot.at
				break
		if bench_at is Dictionary:
			facing_target = Vector3(float(bench_at.x) - 1.0, 0.0, float(bench_at.y))
	elif action.get("type") in ["plant", "water", "harvest"]:
		for plot in world.get("plots", []):
			if plot.id == action.get("plotId"):
				facing_target = Vector3(plot.at.x,0,plot.at.y-1)
	elif action.get("type") == "talk":
		for other in world.get("residents", []):
			if other.id == action.get("targetId") and other.get("inside") == person.get("inside"):
				var at: Variant = other.get("roomAt") if person.get("inside") != null else other.get("at")
				if at is Dictionary: facing_target = Vector3(at.x,0,at.y)

# The simulation stands at a reserved bedside interaction cell. Only the body
# geometry occupies that bed; root/selection and all pathing remain unchanged.
func update_bed_pose(person: Dictionary, room: Dictionary) -> void:
	bed_pose = null
	if onsite_pose(person) != "rest": return
	var activity: Dictionary = person.activity
	var pinned: Variant = activity.get("mvpBed")
	var journey: Variant = activity.get("room")
	if not pinned is Dictionary: return
	if pinned.get("buildingId") != person.get("inside"): return
	if journey is Dictionary and journey.get("buildingId") != person.get("inside"): return
	for slot in room.get("slots", []):
		if slot.get("kind") != "bed" or slot.get("key") != "bed:" + str(int(pinned.get("index", -1))): continue
		if slot.at != person.get("roomAt"): return
		if journey is Dictionary and slot.at != journey.get("target"): return
		# Match the four occupied cells used by the rendered mattress.
		for x in range(int(slot.at.x)-1, int(slot.at.x)+1):
			for y in range(int(slot.at.y)-2, int(slot.at.y)):
				var occupied := false
				for cell in room.get("blocked", []):
					if cell.x == x and cell.y == y: occupied = true
				if not occupied: return
		bed_pose = Transform3D(Basis(Vector3.RIGHT, PI/2), Vector3(-.5,.83,-2.32))
		return

func advance_activity(delta: float) -> void:
	if animate_activity and activity_pose != "idle":
		activity_phase += maxf(delta, 0.0) * 2.8
		if activity_pose in ["gather", "talk", "eat", "sit", "plant", "water", "harvest", "cook", "seed_collect", "seed_save", "woodcraft"]:
			_face_target(minf(delta * 6.0, 1.0))
		present_pose(false, activity_phase)

func _face_target(weight: float) -> void:
	if not facing_target is Vector3: return
	var direction: Vector3 = facing_target - position
	if direction.length_squared() > .01:
		rotation.y = lerp_angle(rotation.y, atan2(-direction.x, -direction.z), weight)

func update_appearance(person: Dictionary) -> void:
	figure.apply_appearance(person.get("appearance", {}))

func advance_spacing(delta: float) -> void:
	# If somebody passes through this cell, only the passer is spaced away.
	# Keep the actual sitter on the stool; no world position is changed.
	var goal := Vector3.ZERO if hall_seated and activity_pose in ["eat", "sit"] else offset_goal
	if view_offset == Vector3.ZERO and goal == Vector3.ZERO: return
	view_offset = view_offset.move_toward(goal, delta * 2.4)
	presentation.position = Basis(Vector3.UP, -rotation.y) * view_offset

static func onsite_pose(person: Dictionary) -> String:
	var activity: Variant = person.get("activity")
	if not activity is Dictionary or not activity.get("path") is Array or not activity.path.is_empty(): return "idle"
	var room: Variant = activity.get("room")
	if room != null and (not room is Dictionary or not room.get("path") is Array or not room.path.is_empty() or room.get("mode") == "exit"): return "idle"
	var remaining: Variant = activity.get("remaining")
	if not (remaining is int or remaining is float) or not is_finite(remaining) or remaining <= 0: return "idle"
	var action: Variant = activity.get("action")
	if not action is Dictionary: return "idle"
	match action.get("type"):
		"gather": return "gather"
		"cook", "mvpCookIngredients": return "cook"
		"mvpWoodcraft": return "woodcraft"
		"mvpTakeIngredients": return "seed_collect"
		"mvpCollectSeed": return "seed_collect"
		"mvpSaveSeed": return "seed_save"
		"plant": return "plant"
		"water": return "water"
		"design":
			if action.get("operation") == "guideWater": return "water"
		"harvest": return "harvest"
		"eat": return "eat"
		"wait":
			if action.get("mvpAtTable") == true: return "sit"
		"talk": return "talk"
		"mvpDrink": return "drink"
		"sleep":
			if person.get("inside") != null and person.get("roomAt") is Dictionary: return "rest"
	return "idle"

func set_activity_pose(person: Dictionary, enabled: bool, redraw := true) -> void:
	animate_activity = enabled
	var next_pose := onsite_pose(person)
	if (next_pose == "cook" and not cooking_pot is Vector3) or (next_pose == "sit" and not hall_seated):
		next_pose = "idle"
	var hall_cook: bool = next_pose == "cook" and person.get("inside") == "mvp-home"
	var hall_craft: bool = next_pose == "woodcraft" and person.get("inside") == "mvp-home"
	# A paused scene can still show who was sitting, cooking, or woodworking without
	# replaying their movements from the last confirmed snapshot.
	if not enabled and not hall_cook and not hall_craft and not (hall_seated and next_pose in ["sit", "eat"]): next_pose = "idle"
	if next_pose != activity_pose: activity_phase = 0.0
	activity_pose = next_pose
	if redraw:
		if (hall_seated and next_pose in ["sit", "eat"]) or hall_cook or hall_craft: _face_target(1.0)
		present_pose(false, activity_phase)

func present_pose(walking: bool, phase: float) -> void:
	figure.relax()
	figure.scale = body_scale
	var eating := not walking and activity_pose == "eat"
	var drinking := not walking and activity_pose == "drink"
	var drawing_water := not walking and activity_pose == "gather" and gathering_kind == "spring"
	var resting := not walking and activity_pose == "rest" and bed_pose is Transform3D
	var cooking := not walking and activity_pose == "cook" and cooking_pot is Vector3
	var crafting := not walking and activity_pose == "woodcraft"
	stirring_handle.visible = false
	stirring_paddle.visible = false
	wood_plane.visible = crafting
	wood_mallet.visible = crafting
	food_prop.visible = eating and ((action_item == "berry" and carried_food > 0) or (action_item == "fruit" and carried_fruits > 0) or (action_item == "turnip" and carried_roots > 0))
	meal_bowl.visible = eating and action_item == "meal" and carried_meals > 0
	meal_surface.visible = meal_bowl.visible
	water_prop.visible = not resting and (carried_water > 0 or drawing_water)
	basket.visible = not resting and carried_food > 0
	wood_bundle.visible = not resting and not crafting and carried_wood > 0
	for i in range(carried_berries.size()): carried_berries[i].visible = basket.visible and carried_food > i

	if walking:
		figure.walk(phase)
	else:
		_pose_activity(phase, resting)

	var waist := figure.belt()
	water_prop.position = waist * Vector3(.223, -.040, .148)
	water_prop.rotation = Vector3.ZERO
	basket.position = waist * Vector3(-.220, -.115, .151)
	wood_bundle.position = waist * Vector3(.245, -.015, -.035)
	wood_bundle.rotation = Vector3(1.18, 0.14, 0.25)
	for i in range(carried_berries.size()):
		carried_berries[i].position = waist * Vector3(-.308 + i * .083, .014, .163)
	if eating or drinking or drawing_water or (not walking and activity_pose == "water"):
		_pose_held_item(eating, drinking, drawing_water)
	if cooking:
		_pose_ladle(phase)
	if crafting:
		var rhand := figure.grip(1)
		var lhand := figure.grip(0)
		wood_plane.position = rhand.origin + Vector3(0.0, -0.028, -0.068)
		wood_plane.rotation = Vector3(0.08, 0.06 * cos(phase * 1.1), 0.0)
		wood_mallet.position = lhand.origin + Vector3(0.0, -0.015, -0.042)
		wood_mallet.rotation = Vector3(PI * 0.5, 0.25, 0.12 * sin(phase * 1.1))

func _pose_activity(phase: float, resting: bool) -> void:
	match activity_pose:
		"gather":
			var water := gathering_kind == "spring"
			figure.torso.rotation.x = -.60 if water else -.35
			figure.head.rotation.x = -.16 if water else -.11
			figure.reach(0, .24 + sin(phase) * .10, .38, .12)
			figure.reach(1, .39 + sin(phase + .3) * .26, .44, .21)
		"seed_collect", "seed_save":
			figure.torso.rotation.x = -.22
			figure.head.rotation.x = -.24
			var sweep := .12 if activity_pose == "seed_save" else .05
			figure.reach(0, .47 + sin(phase) * sweep, .69, .24)
			figure.reach(1, .55 + sin(phase + 1.2) * sweep, .73, .21)
		"cook":
			# One hand stirs in a small circular sweep; the other steadies the
			# rim. A slow forward lean and downward gaze read clearly at scale.
			figure.torso.rotation.x = -.19 + cos(phase) * .045
			figure.torso.rotation.y = sin(phase) * .065
			figure.head.rotation.x = -.24
			figure.reach(0, .67 + cos(phase) * .15, .86 + sin(phase) * .16, .25 + sin(phase) * .19)
			figure.reach(1, .56, .85 + cos(phase * .5) * .07, .25)
		"woodcraft":
			# Calm, rhythmic Eastern wood-planing stroke over the cedar bench.
			var stroke := sin(phase * 1.1)
			figure.torso.rotation.x = -.23 + stroke * .055
			figure.torso.rotation.y = stroke * .05
			figure.head.rotation.x = -.25
			figure.reach(1, .64 + stroke * .24, .78 - stroke * .16, .16)
			figure.reach(0, .54 + stroke * .10, .82, .24)
		"plant", "water", "harvest":
			figure.torso.rotation.x = -.46 if activity_pose == "water" else -.59
			figure.head.rotation.x = -.13
			figure.reach(0, .32 + sin(phase) * .10, .48, .17)
			figure.reach(1, .43 + sin(phase + .6) * .17, .67, .16)
		"eat", "drink":
			if dining: figure.sit()
			var sip := activity_pose == "drink"
			figure.torso.rotation.x = -.09 if sip else -.15
			figure.head.rotation.x = .06 if sip else -.13
			figure.reach(1, 1.08 if sip else .83, 1.39 + sin(phase) * .10, .64)
			if meal_bowl.visible: figure.reach(0, .73, 1.18, .63)
		"sit":
			figure.sit()
			figure.torso.rotation.x = -.05 + cos(phase * .48) * .016
			figure.reach(0, .12, .56, .26)
			figure.reach(1, .20, .49, .25)
		"talk":
			figure.torso.rotation.y = sin(phase * .6) * .064
			figure.reach(1, .54, .76 + sin(phase) * .26, .26)
		"rest":
			if resting:
				# Cancel root yaw while leaving the world anchor at the bedside cell.
				var lying: Transform3D = Transform3D(Basis(Vector3.UP, -rotation.y), Vector3.ZERO) * bed_pose
				lying.basis = lying.basis.scaled_local(body_scale)
				figure.transform = lying
			else:
				figure.head.rotation.x = -.28

func _pose_held_item(eating: bool, drinking: bool, drawing_water: bool) -> void:
	var hand := figure.grip(1)
	if eating:
		food_prop.position = hand * Vector3(0, -.022, -.028)
		if meal_bowl.visible:
			var other := figure.grip(0)
			meal_bowl.position = hand.origin.lerp(other.origin, .5) + Vector3(0, -.024, -.074)
			meal_surface.position = meal_bowl.position + Vector3(0, .045, 0)
	elif water_prop.visible:
		water_prop.position = hand * Vector3(0, -.015, -.058)
		water_prop.rotation.x = -1.05 if drinking else (-.19 if drawing_water else -.82)

func _pose_ladle(phase: float) -> void:
	var holder := get_parent() as Node3D
	if holder == null: return
	var hand := figure.grip(0).origin
	var tip_on_pot: Vector3 = cooking_pot + Vector3(cos(phase) * .112, .022 + sin(phase) * .016, sin(phase) * .112)
	var tip := presentation.to_local(holder.to_global(tip_on_pot))
	var stem := tip - hand
	var length := stem.length()
	# No impossible stretching between the cook and pot while still turning
	# or smoothing presentation-only spacing.
	if length < .06 or length > 1.25: return
	stirring_handle.position = hand.lerp(tip, .5)
	stirring_handle.quaternion = Quaternion(Vector3.UP, stem / length)
	stirring_handle.scale = Vector3(1, length, 1)
	stirring_paddle.position = tip
	stirring_paddle.rotation = Vector3(0, phase, 0)
	stirring_handle.visible = true
	stirring_paddle.visible = true
