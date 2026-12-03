extends RefCounted

const Craft = preload("res://valley_craft.gd")
const Architecture = preload("res://valley_architecture.gd")
const SeedObservation = preload("res://seed_observation.gd")
const Snapshot = preload("res://snapshot.gd")
const FONT = preload("res://art/fonts/ValleyCJK-Regular.otf")
const SHADOW = preload("res://art/courtyard_shadow.gdshader")
const GARDEN_FLOOR = preload("res://art/suzhou_room_floor.gdshader")

var craft: Craft
var architecture: Architecture

func _init(palette: Craft, buildings: Architecture) -> void:
	craft = palette
	architecture = buildings

func build(terrain: Node3D, room: Dictionary, shared: bool, dining: bool, garden_kind := "") -> void:
	var width := float(room.width)
	var depth := float(room.height) - 3.0
	var center := Vector3((width - 1.0) * .5, 0, (room.height + 2.0) * .5)
	var style := str(room.get("style", ""))
	if style not in ["grower", "craft", "family", "hall"]: style = ""
	var floor_key: String = {"craft":"smoke_floor", "family":"honey_floor"}.get(style, "floor" if shared else "light_floor")
	var floor_material: Material = craft.painted.get_material(floor_key)
	if not garden_kind.is_empty():
		var pavers := ShaderMaterial.new()
		pavers.shader = GARDEN_FLOOR
		if garden_kind in ["barn","workshop","store","greenhouse"]:
			pavers.set_shader_parameter("stone",Color("858a7b"))
		elif garden_kind in ["lodge","school"]:
			pavers.set_shader_parameter("block_size",Vector2(.73,.71))
		floor_material = pavers
	var frame := craft.painted.get_material("timber")
	craft.box(terrain, center - Vector3.UP * .30, Vector3(width + .29, .31, depth + .27), craft.mat("938575"))
	craft.box(terrain, center - Vector3.UP * .097, Vector3(width, .19, depth), floor_material)
	craft.box(terrain, center - Vector3.UP * .42, Vector3(width + .42, .13, depth + .40), frame)
	var shadow := ShaderMaterial.new()
	shadow.shader = SHADOW
	shadow.set_shader_parameter("board_size", Vector2(width, depth))
	var sheet := PlaneMesh.new()
	sheet.size = Vector2(width + 8, depth + 8)
	var cast := craft.mesh(terrain, sheet, center - Vector3.UP * .5, shadow)
	cast.name = "PaperShadow"
	cast.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_walls(terrain, room, center, depth, frame, style, garden_kind)
	var furnished := {}
	for slot in room.slots:
		match slot.kind:
			"bed":
				if style == "family":
					if slot.key == "bed:0":
						var double_bed := Node3D.new()
						double_bed.name = "DoubleBed"
						double_bed.position = Vector3(slot.at.x + .5, 0, slot.at.y - 1.5)
						double_bed.scale.x = 2.0
						terrain.add_child(double_bed)
						_bed(double_bed, {"x":.5,"y":1.5}, width, false, style)
						craft.batch(double_bed)
				else:
					_bed(terrain, slot.at, width, shared, style)
				for x in range(int(slot.at.x) - 1, int(slot.at.x) + 1):
					for z in range(int(slot.at.y) - 2, int(slot.at.y)):
						furnished[Vector2i(x, z)] = true
			"kitchen":
				if garden_kind in ["","home","lodge","workshop","store"]:
					_stove(terrain, _hearth_position(slot.at))
			"table":
				if style in ["grower", "craft", "family"]:
					_private_table(terrain, slot.at, style)
					for x in [int(slot.at.x) - 1, int(slot.at.x)]:
						furnished[Vector2i(x, int(slot.at.y) - 1)] = true
				elif garden_kind not in ["barn","greenhouse"] and (dining or not garden_kind.is_empty()):
					_table(terrain, slot.at, style != "hall" and garden_kind.is_empty(), garden_kind)
					for x in range(int(slot.at.x) - 2, int(slot.at.x) + 2):
						for z in range(int(slot.at.y) - 2, int(slot.at.y)):
							furnished[Vector2i(x, z)] = true
			"station":
				if slot.get("key") == "mvp-seed":
					_seed_bench(terrain, slot.at)
				elif slot.get("key") == "mvp-pantry":
					_pantry_shelf(terrain, slot.at)
				elif slot.get("key") == "mvp-woodcraft":
					_woodcraft_bench(terrain, slot.at)
				elif not garden_kind.is_empty():
					_suzhou_station(terrain, slot)
			"pen":
				if garden_kind == "barn": _suzhou_pen(terrain, slot.at)
			"crop":
				if garden_kind == "greenhouse": _suzhou_crop_bed(terrain, slot.at)
			"seat":
				if style == "hall" and dining and str(slot.key).begins_with("mvp-dining:"):
					_stool(terrain, Vector3(slot.at.x, 0, slot.at.y), true)
	for at in room.blocked:
		if not furnished.has(Vector2i(at.x, at.y)):
			craft.box(terrain, Vector3(at.x, .056, at.y), Vector3(.88, .11, .88), craft.mat("a3967e"))
	if shared and style.is_empty(): _entry_weave(terrain, room.entry)
	if not style.is_empty(): _furnish(terrain, room, style)
	craft.batch(terrain)

func _entry_weave(root: Node3D, entry: Dictionary) -> void:
	var at := Vector3(entry.x, .006, entry.y - 1.44)
	var edge := craft.mat("776b50")
	var reed := craft.painted.get_material("woven")
	craft.box(root, at, Vector3(1.48, .017, 1.80), edge)
	craft.box(root, at + Vector3.UP * .010, Vector3(1.38, .012, 1.66), reed)
	for x in [-.56, .56]:
		craft.box(root, at + Vector3(x, .018, 0), Vector3(.042, .004, 1.66), edge)
	for z in [-.74, .74]:
		craft.box(root, at + Vector3(0, .018, z), Vector3(1.38, .004, .038), edge)

func _walls(root: Node3D, room: Dictionary, center: Vector3, depth: float, frame: Material, style: String, garden_kind: String) -> void:
	var width := float(room.width)
	var back := center.z - depth * .5
	var front := center.z + depth * .5
	var plaster := craft.mat("c8baaa" if style == "craft" else "cfc6b6")
	var light_plaster := craft.mat("e0cbb9" if style == "family" else "dbd1c2")
	if not garden_kind.is_empty():
		plaster = craft.mat("d9d9cc")
		light_plaster = craft.mat("eeece1")
	for x in [-.42, width - .58]:
		craft.box(root, Vector3(x, .13, center.z), Vector3(.22, .26, depth), frame)
	craft.box(root, Vector3(-.42, 1.28, center.z), Vector3(.24, 2.56, depth), plaster)
	craft.box(root, Vector3(center.x, 1.28, back), Vector3(width, 2.56, .23), light_plaster)
	craft.box(root, Vector3(-.40, 2.56, center.z), Vector3(.32, .21, depth + .10), frame)
	craft.box(root, Vector3(center.x, 2.56, back), Vector3(width + .23, .21, .33), frame)
	var skirting := craft.painted.get_material("wood")
	var base: Material = skirting if garden_kind.is_empty() else craft.mat("888e84")
	craft.box(root, Vector3(.0, .24, center.z), Vector3(.13, .47, depth - .20), base)
	craft.box(root, Vector3(center.x, .25, back + .19), Vector3(width - .30, .49, .16), base)
	for fraction in [.03, .32, .66, .97]:
		var post: float = width * fraction - .5
		craft.box(root, Vector3(post, 1.29, back + .16), Vector3(.20, 2.61, .21), frame)
		craft.box(root, Vector3(post, 2.34, back + .30), Vector3(.27, .19, .44), skirting)
	for fraction in [.21, .56, .93]:
		var post: float = back + depth * fraction
		craft.box(root, Vector3(-.22, 1.28, post), Vector3(.20, 2.56, .22), frame)
		craft.box(root, Vector3(-.08, 2.36, post), Vector3(.43, .21, .27), skirting)
	for fraction in [.187, .808]:
		var x: float = width * fraction - .5
		_room_lattice(root, Vector3(x, 1.66, back + .13), 1.73, 1.11, 5, Color("dac8a6"), garden_kind)
	for fraction in [.39, .73]:
		var window := Node3D.new()
		window.transform = Transform3D(Basis(Vector3.UP, PI * .5), Vector3(-.28, 1.62, back + depth * fraction))
		root.add_child(window)
		_room_lattice(window, Vector3.ZERO, 1.65, 1.06, 4, Color("d0c3a7"), garden_kind)
		craft.batch(window)
	var entry := float(room.entry.x)
	for interval in [Vector2(-.5, entry - .67), Vector2(entry + .67, width - .5)]:
		var span: float = interval.y - interval.x
		if span <= 0: continue
		var middle: float = (interval.x + interval.y) * .5
		craft.box(root, Vector3(middle, .22, front - .11), Vector3(span, .44, .26), plaster)
		craft.box(root, Vector3(middle, .465, front - .11), Vector3(span + .05, .105, .31), frame)
	for side in [-1, 1]:
		craft.box(root, Vector3(entry + side * .68, .38, front - .12), Vector3(.17, .75, .27), frame)
	craft.box(root, Vector3(entry, .035, room.entry.y + .21), Vector3(1.26, .07, 1.06), craft.painted.get_material("woven"))
	craft.box(root, Vector3(entry, .025, front + .17), Vector3(1.44, .16, .55), craft.mat("b4ac9b"))
	craft.box(root, Vector3(entry, -.119, front + .47), Vector3(1.61, .17, .53), craft.mat("a79e8e"))

func _room_lattice(node: Node3D, at: Vector3, width: float, height: float, panes: int, backing: Color, kind: String) -> void:
	if kind.is_empty():
		architecture.lattice(node, at, width, height, panes, backing)
		return
	var houses := architecture.garden_houses
	var pattern := "brocade" if kind in ["lodge","clinic"] else "straight"
	if kind in ["barn","workshop","store"]: pattern = "slats"
	if kind == "greenhouse": pattern = "shell"
	houses.window(node, at, width, height, pattern, houses.shell_pane if pattern == "shell" else houses.paper)

# The props follow registered work, animal and growing slots. Open sides
# leave the exact snap and access cell clear for the assigned person or animal.
func _suzhou_pen(node: Node3D, slot: Dictionary) -> void:
	var at := Vector3(slot.x,0,slot.y-.34)
	var wood := craft.mat("7d6851")
	for side: float in [-1.0,1.0]:
		var x := side*.92
		for z: float in [-.54,.58]:
			craft.box(node,at+Vector3(x,.36,z),Vector3(.127,.72,.138),wood)
		for y: float in [.28,.54]:
			craft.box(node,at+Vector3(x,y,0),Vector3(.088,.092,1.21),wood)
	for y: float in [.28,.54]:
		craft.box(node,at+Vector3(0,y,-.54),Vector3(1.88,.092,.09),wood)

func _suzhou_crop_bed(node: Node3D, slot: Dictionary) -> void:
	var at := Vector3(slot.x,.09,slot.y-.57)
	var brick := craft.mat("8b9281")
	for side: float in [-1.0,1.0]:
		craft.box(node,at+Vector3(side*.64,0,0),Vector3(.14,.18,.85),brick)
		craft.box(node,at+Vector3(0,0,side*.43),Vector3(1.42,.18,.13),brick)
	craft.box(node,at-Vector3.UP*.032,Vector3(1.13,.103,.705),craft.painted.get_material("soil"))

func _suzhou_station(node: Node3D, slot: Dictionary) -> void:
	var key := str(slot.get("key",""))
	var at := Vector3(slot.at.x,0,slot.at.y-.57)
	var wood := craft.mat("735b47")
	if key == "feed-trough":
		craft.box(node,at+Vector3.UP*.105,Vector3(1.18,.20,.49),wood)
		for side: float in [-1.0,1.0]:
			craft.box(node,at+Vector3(0,.28,side*.22),Vector3(1.19,.21,.075),wood)
			craft.box(node,at+Vector3(side*.56,.27,0),Vector3(.083,.22,.48),wood)
		return
	if not key.begins_with("station:") or key == "station:bench": return
	for x: float in [-.46,.46]:
		for z: float in [-.235,.235]:
			craft.box(node,at+Vector3(x,.29,z),Vector3(.092,.58,.10),wood)
	craft.box(node,at+Vector3.UP*.615,Vector3(1.15,.12,.68),craft.mat("8e775b"))
	match key:
		"station:mill":
			craft.rod(node,at+Vector3.UP*.68,at+Vector3.UP*.89,.27,.93,craft.mat("929487"),12)
			craft.rod(node,at+Vector3(.19,.90,0),at+Vector3(.19,1.06,0),.031,.72,wood)
		"station:dairy", "station:preserver":
			for x: float in [-.27,.24]:
				craft.orb(node,at+Vector3(x,.81,0),Vector3(.31,.34,.31),craft.mat("9b8c6c"))
				craft.rod(node,at+Vector3(x,.96,0),at+Vector3(x,1.01,0),.083,.88,wood)
		"station:loom":
			for x: float in [-.45,.45]:
				craft.box(node,at+Vector3(x,.84,0),Vector3(.073,.41,.073),wood)
			craft.box(node,at+Vector3(0,1.06,0),Vector3(.99,.075,.075),wood)
			for i in range(6):
				craft.box(node,at+Vector3((i-2.5)*.091,.866,0),Vector3(.015,.340,.010),craft.mat("b6aa8a"))
		"station:forge":
			craft.box(node,at+Vector3(0,.79,0),Vector3(.57,.24,.41),craft.mat("71756a"))
			craft.box(node,at+Vector3(0,.927,0),Vector3(.42,.066,.30),craft.mat("525b56"))

func _bed(root: Node3D, slot: Dictionary, width: float, shared: bool, style: String) -> void:
	var at := Vector3(slot.x - .5, 0, slot.y - 1.5)
	var wood := craft.painted.get_material("wood")
	var frame := craft.painted.get_material("timber")
	for x in [-.83, .83]:
		for z in [-.84, .84]:
			var height := .88 if z > 0 else .59
			craft.box(root, at + Vector3(x, height * .5, z), Vector3(.16, height, .17), frame)
			craft.orb(root, at + Vector3(x, height + .025, z), Vector3(.18, .10, .18), wood)
		craft.box(root, at + Vector3(x, .34, 0), Vector3(.13, .24, 1.80), wood)
	for z in [-.86, .86]:
		craft.box(root, at + Vector3(0, .33, z), Vector3(1.79, .24, .13), frame)
	craft.box(root, at + Vector3(0, .75, .86), Vector3(1.80, .12, .11), wood)
	for x in [-.60, -.30, .0, .30, .60]:
		craft.box(root, at + Vector3(x, .59, .86), Vector3(.108, .30, .094), wood)
	craft.orb(root, at + Vector3(0, .482, 0), Vector3(2.06, .36, 2.09), craft.painted.get_material("cream_linen"))
	var dye: String = {"grower":"sage_linen","craft":"indigo","family":"rose_linen"}.get(style,
		"indigo" if float(slot.x) < width * .5 and shared else "dyed_linen")
	var quilt := craft.painted.get_material(dye)
	_quilt(root, at, quilt)
	for x in ([-.48,.48] if style == "family" else [0.0]):
		craft.orb(root, at + Vector3(x, .630, .58), Vector3(.80, .24, .43), craft.painted.get_material("cream_linen"))
		craft.orb(root, at + Vector3(x - .28, .636, .585), Vector3(.15, .20, .44), craft.painted.get_material("woven"))
	if style == "family":
		for x in [-.58,-.39,-.2,0,.20,.39,.58]:
			craft.box(root, at + Vector3(x, .713, -.39 + .052 * cos(x * 9)), Vector3(.054, .013, .13), craft.mat("d8ac8b")).rotation.y = PI * .25

func _quilt(root: Node3D, at: Vector3, color: Material) -> void:
	var surface := SurfaceTool.new()
	surface.begin(Mesh.PRIMITIVE_TRIANGLES)
	var points: Array[Vector3] = []
	var edges := [-.99, -.91, -.8, -.61, -.37, -.12, .12, .37, .61, .81, .92, .99]
	for row in range(8):
		for x in edges:
			var z := lerpf(-.93, .30, row / 7.0)
			var overhang := smoothstep(.76, .99, absf(x)) * .143
			var tuck := smoothstep(.61, .93, -z) * .033
			var fold := cos(x * 17.0 + z * 5.7) * .010 + sin(z * 16.0 + x * 3.6) * .005
			points.append(at + Vector3(x, .705 - overhang - tuck + fold, z))
	for row in range(7):
		for column in range(edges.size() - 1):
			var i := row * edges.size() + column
			for index in [i, i + 1, i + edges.size() + 1, i, i + edges.size() + 1, i + edges.size()]:
				surface.add_vertex(points[index])
	surface.generate_normals()
	surface.index()
	craft.mesh(root, surface.commit(), Vector3.ZERO, color)
	var seam := craft.painted.get_material("cream_linen")
	for column in range(1, edges.size() - 2):
		var last_row := 7 * edges.size()
		craft.beam(root, points[last_row + column] + Vector3.UP * .012, points[last_row + column + 1] + Vector3.UP * .012, .035, seam)

func _table(root: Node3D, slot: Dictionary, legacy_stools: bool, garden_kind := "") -> void:
	var at := Vector3(slot.x - .5, 0, slot.y - 1.5)
	var timber := craft.painted.get_material("timber")
	var surface := craft.painted.get_material("light_wood")
	for i in range(5):
		craft.box(root, at + Vector3(0, .88, (i - 2) * .36), Vector3(3.91, .135, .352), surface)
	for side in [-1, 1]:
		craft.box(root, at + Vector3(side * 1.67, .35, 0), Vector3(.19, .17, 1.42), timber)
		craft.box(root, at + Vector3(0, .73, side * .63), Vector3(3.37, .17, .11), timber)
		for end in [-1, 1]:
			craft.beam(root, at + Vector3(side * 1.79, .028, end * .72), at + Vector3(side * 1.66, .835, end * .62), .17, timber)
	craft.box(root, at + Vector3(0, .31, 0), Vector3(3.15, .11, .15), timber)
	if garden_kind in ["school","clinic","workshop","store"]:
		_suzhou_table_settings(root,at,garden_kind)
		return
	var runner := craft.painted.get_material("indigo")
	craft.box(root, at + Vector3(0, .958, 0), Vector3(.78, .022, 1.82), runner)
	var trim := craft.painted.get_material("cream_linen")
	for side in [-1, 1]:
		craft.box(root, at + Vector3(side * .28, .971, 0), Vector3(.045, .009, 1.81), trim)
		craft.box(root, at + Vector3(0, .851, side * .906), Vector3(.78, .214, .023), runner)
		if legacy_stools: _stool(root, Vector3(slot.x + side, 0, slot.y))

func _suzhou_table_settings(root: Node3D, at: Vector3, kind: String) -> void:
	var dark := craft.mat("715945")
	var pale := craft.mat("ddd3b7")
	var soft := craft.mat("867966")
	match kind:
		"school":
			for x: float in [-1.1,0.0,1.1]:
				craft.box(root,at+Vector3(x,.975,-.16),Vector3(.49,.049,.57),pale)
				for i in range(3):
					craft.box(root,at+Vector3(x+(i-1)*.092,1.004,-.17),Vector3(.012,.005,.29),soft)
				craft.rod(root,at+Vector3(x+.31,.994,-.41),at+Vector3(x+.25,.991,.18),.016,.74,dark,7)
		"clinic":
			for x: float in [-.64,-.24,.16]:
				craft.orb(root,at+Vector3(x,1.10,-.29),Vector3(.24,.30,.24),craft.mat("8f9b85"))
				craft.rod(root,at+Vector3(x,1.24,-.29),at+Vector3(x,1.29,-.29),.066,.89,pale,8)
			craft.box(root,at+Vector3(.53,.981,.22),Vector3(.57,.057,.32),pale)
		"workshop":
			for i in range(3):
				craft.box(root,at+Vector3(-.62,.989+.048*i,-.53+.18*i),Vector3(1.33,.052,.14),dark).rotation.y=.14*i
			craft.beam(root,at+Vector3(.35,.99,-.27),at+Vector3(.9,1.0,.20),.072,soft)
		"store":
			for x: float in [-.91,-.23,.45]:
				craft.orb(root,at+Vector3(x,1.02,-.28),Vector3(.43,.18,.37),craft.painted.get_material("woven"))
			craft.box(root,at+Vector3(1.04,.972,.17),Vector3(.49,.04,.32),pale)

func _stool(root: Node3D, at: Vector3, hall := false) -> void:
	craft.box(root, at + Vector3(0, .414, 0), Vector3(.74, .13, .64), craft.painted.get_material("light_wood"))
	if hall:
		# A pale woven inset keeps the empty seat legible against the floor.
		# The matching stools are furniture, not slots assigned to people in the UI.
		craft.box(root, at + Vector3(0, .484, 0), Vector3(.65, .025, .54), craft.painted.get_material("woven"))
		for edge in [-.218, .218]:
			craft.box(root, at + Vector3(0, .498, edge), Vector3(.61, .008, .036), craft.painted.get_material("cream_linen"))
	for x in [-.23, .23]:
		for z in [-.21, .21]:
			craft.beam(root, at + Vector3(x * 1.28, .018, z * 1.24), at + Vector3(x, .36, z), .10, craft.painted.get_material("timber"))

func _private_table(root: Node3D, slot: Dictionary, style: String) -> void:
	var at := Vector3(slot.x - .5, 0, slot.y - 1)
	var h := .45 if style == "family" else .79
	var wood := craft.painted.get_material("wood")
	var frame := craft.painted.get_material("timber")
	craft.box(root, at + Vector3.UP * h, Vector3(1.92, .13, .83), wood)
	for dx in [-.75,.75]:
		for dz in [-.28,.28]:
			craft.box(root, at + Vector3(dx, h * .5, dz), Vector3(.14, h, .14), frame)
	var top := at + Vector3.UP * (h + .07)
	match style:
		"grower":
			for dx in [-.55,.03,.58]:
				_pot(root, top + Vector3(dx, 0, 0), .61 + .24 * (1.0 - absf(dx)))
		"craft":
			for i in range(3):
				var strip := craft.box(root, top + Vector3(-.45, .04 + .033 * i, .14 - i * .14), Vector3(.65, .064, .16), wood)
				strip.rotation.y = -.24 + i * .11
			craft.beam(root, top + Vector3(.27,.10,-.25), top + Vector3(.64,.10,.18), .085, frame)
			craft.box(root, top + Vector3(.28,.137,-.24), Vector3(.29,.17,.094), craft.mat("6c6c62"))
		"family":
			craft.box(root, top - Vector3(.05, 0, 0), Vector3(1.53,.023,.58), craft.painted.get_material("woven"))
			_tea(root, top + Vector3(-.23,.02,0), true)
			for offset in [.24,.63]:
				_tea(root, top + Vector3(offset,.014,.09), false)

func _tea(root: Node3D, at: Vector3, serving: bool) -> void:
	var glaze := craft.mat("8b9c8c" if serving else "c7bda3")
	craft.orb(root, at + Vector3.UP * (.119 if serving else .067), Vector3(.30,.21,.29) if serving else Vector3(.18,.124,.17), glaze)
	if serving:
		craft.rod(root, at + Vector3(.07,.13,0), at + Vector3(.21,.20,0), .044, .53, glaze, 7)
		craft.orb(root, at + Vector3.UP * .222, Vector3(.095,.076,.095), glaze)

func _pot(root: Node3D, at: Vector3, size: float) -> void:
	craft.orb(root, at + Vector3.UP * .16 * size, Vector3(.45,.32,.43) * size, craft.mat("aa7c62"))
	craft.orb(root, at + Vector3.UP * .26 * size, Vector3(.35,.035,.34) * size, craft.mat("796450"))
	for i in range(4):
		var angle := i * 2.38
		var tip := at + Vector3(cos(angle)*.19, .45 + .06 * i, sin(angle)*.19) * size
		craft.beam(root, at + Vector3.UP * .235 * size, tip, .019 * size, craft.mat("71805a"))
		craft.orb(root, tip, Vector3(.21,.075,.14) * size, craft.mat("99a174" if i % 2 else "78885f")).rotation.y = angle

func _furnish(root: Node3D, room: Dictionary, style: String) -> void:
	var wood := craft.painted.get_material("wood")
	var frame := craft.painted.get_material("timber")
	var rug_key: String = {"grower":"sage_linen","craft":"indigo","family":"rose_linen","hall":"woven"}[style]
	var rugs := {"grower":Vector4(7.49,7.27,3.82,2.45), "craft":Vector4(3.51,7.41,3.91,2.63),
		"family":Vector4(10.58,8.72,3.81,2.68), "hall":Vector4(7.47,7.02,5.96,3.19)}
	_woven_rug(root, rugs[style], rug_key)
	var cabinet_x := float(room.width) - 2.46 if style == "family" else (3.2 if style == "hall" else float(room.width) * .57)
	var cabinet := Vector3(cabinet_x, .55, 3.03)
	craft.box(root, cabinet, Vector3(2.19,1.10,.52), frame)
	for x in [-.54, .54]:
		craft.box(root, cabinet + Vector3(x, .03, .275), Vector3(.96,.72,.080), wood)
		craft.box(root, cabinet + Vector3(x,.06,.34), Vector3(.145,.052,.067), craft.mat("b8a178"))
	craft.box(root, cabinet + Vector3.UP * .57, Vector3(2.30,.10,.65), wood)
	if style == "grower":
		_pot(root, cabinet + Vector3(-.65,.62,.06), .82)
		_pot(root, cabinet + Vector3(.58,.62,0), 1.05)
		var seed_tray := Vector3(cabinet_x - 1.39, .28, 3.18)
		craft.orb(root, seed_tray, Vector3(.61,.44,.50), craft.painted.get_material("woven"))
		for knot in [-1,0,1]:
			craft.orb(root, seed_tray + Vector3(knot*.13,.19,.05), Vector3(.18,.13,.17), craft.mat("a28258"))
	elif style == "family":
		_tea(root, cabinet + Vector3(-.67,.62,.06), true)
		for i in range(4):
			craft.box(root, cabinet + Vector3(.37,.68+.048*i,.03), Vector3(.64,.060,.40), craft.painted.get_material("rose_linen" if i % 2 else "cream_linen"))
		_plum_screen(root, 6.75)
		for x in [9.61, 11.49]:
			craft.orb(root, Vector3(x,.080,9.31), Vector3(.63,.145,.56), craft.painted.get_material("woven"))
	elif style != "hall" or not room.get("slots", []).any(func(slot): return slot.get("key") == "mvp-seed"):
		for i in range(4):
			var at := cabinet + Vector3(-.70 + .42*i,.73,.055)
			craft.orb(root, at, Vector3(.31,.27,.28), craft.mat("899084" if i % 2 else "a68b6b"))
			craft.orb(root, at + Vector3.UP * .132, Vector3(.18,.045,.18), wood)
	if style == "hall":
		# Clear space for residents using the table. A lidded vessel is part of
		# the room, not a graphic for a serving of food or a shared drink.
		_tea(root, Vector3(float(room.width) * .5 - .5,.97,5.96), true)
	if style == "craft":
		_hanging_tools(root, 5.24)

func _woven_rug(root: Node3D, box: Vector4, dye: String) -> void:
	var at := Vector3(box.x,.009,box.y)
	var thread := craft.painted.get_material("cream_linen")
	craft.box(root, at, Vector3(box.z,.019,box.w), craft.painted.get_material(dye))
	for direction: int in [-1,1]:
		craft.box(root, at + Vector3(0,.012,direction * (box.w*.5 - .13)), Vector3(box.z,.008,.062), thread)
		craft.box(root, at + Vector3(direction * (box.z*.5 - .14),.012,0), Vector3(.053,.007,box.w), thread)
		for i in range(13):
			var x := at.x + (float(i) / 12.0 - .5) * (box.z - .14)
			var z := at.z + direction * (box.w*.5 + .041)
			craft.box(root, Vector3(x,.017,z), Vector3(.031,.008,.12 + .02 * cos(i * 2)), thread)

func _plum_screen(root: Node3D, x: float) -> void:
	var at := Vector3(x,1.62,2.72)
	var wood := craft.painted.get_material("timber")
	craft.box(root, at, Vector3(2.56,1.38,.087), wood)
	craft.box(root, at + Vector3(0,0,.059), Vector3(2.36,1.19,.035), craft.mat("e3d1ac"))
	var origin := at + Vector3(-.92,-.45,.09)
	var tips := [Vector2(-.31,.23),Vector2(.41,.37),Vector2(.85,.06),Vector2(.16,-.11)]
	for i in range(tips.size()):
		var sprig: Vector2 = tips[i]
		var end := at + Vector3(sprig.x,sprig.y,.095)
		craft.beam(root, origin + Vector3(.17*i,.075*i,0), end, .027, craft.mat("80634e"))
		for j in range(4):
			var flower := end + Vector3(cos(j * 2.41) * .092, sin(j * 2.41) * .078, .012)
			craft.orb(root, flower, Vector3(.078,.070,.023), craft.mat("be8983" if (i+j)%2 else "d5a692"))

func _hanging_tools(root: Node3D, x: float) -> void:
	var wood := craft.painted.get_material("wood")
	craft.box(root, Vector3(x,1.59,2.73), Vector3(2.1,.18,.19), wood)
	for i in range(4):
		var at := Vector3(x + (i-1.5)*.46,1.56,2.87)
		var bottom := at + Vector3(.10*sin(i),-.41 + .045*i,.06)
		craft.beam(root, at, bottom, .079, wood)
		craft.box(root, bottom, Vector3(.16,.088,.083), craft.mat("747771"))

func _hearth_position(slot: Dictionary) -> Vector3:
	return Vector3(slot.x, 0, slot.y - .85)

func _stove(root: Node3D, at: Vector3) -> void:
	var masonry := craft.mat("b3a28b")
	craft.box(root, at + Vector3(0, .38, 0), Vector3(1.48, .76, .89), masonry)
	craft.box(root, at + Vector3(0, .13, .01), Vector3(1.56, .23, .94), craft.mat("998c79"))
	craft.box(root, at + Vector3(0, .80, 0), Vector3(1.64, .16, .99), craft.mat("7c7162"))
	var arch := craft.mat("6a6152")
	craft.box(root, at + Vector3(-.27, .325, .466), Vector3(.35, .36, .056), arch)
	craft.orb(root, at + Vector3(-.27, .481, .47), Vector3(.35, .31, .049), arch)
	for i in range(7):
		var angle := i * PI / 6.0
		var brick := craft.box(root, at + Vector3(-.27 + cos(angle) * .21, .435 + sin(angle) * .21, .473),
			Vector3(.102, .14, .081), craft.mat("c6b49c"))
		brick.rotation.z = angle - PI * .5
	craft.box(root, at + Vector3(.38, .46, -.295), Vector3(.40, .91, .28), masonry)
	craft.box(root, at + Vector3(.38, .92, -.295), Vector3(.47, .13, .34), craft.mat("999084"))
	var iron := craft.mat("555950")
	var center := at + Vector3(-.22, .88, .075)
	craft.orb(root, center + Vector3.UP * .079, Vector3(.56, .22, .55), iron)
	var rim := TorusMesh.new()
	rim.inner_radius = .235
	rim.outer_radius = .286
	rim.rings = 20
	rim.ring_segments = 8
	craft.mesh(root, rim, center + Vector3.UP * .174, iron)
	craft.orb(root, center + Vector3.UP * .143, Vector3(.47, .023, .47), craft.mat("454540"))
	for side in [-1, 1]:
		craft.box(root, center + Vector3(side * .31, .16, 0), Vector3(.15, .064, .12), iron)

func paint_cooking(root: Node3D, world: Dictionary, room: Dictionary, id: String) -> void:
	var occupied := {}
	for person in world.get("residents", []):
		if person.get("inside") != id or person.get("regionalLocation") != null or person.get("residency") == "outside": continue
		var slot := Snapshot.cooking_station(person, room, world)
		if slot.is_empty() or occupied.has(slot.key): continue
		occupied[slot.key] = true
		var at := _hearth_position(slot.at)
		_cooking_contents(root, at, person.activity.action, float(world.minute))
		_steam(root, at, float(world.minute))
		if id == "mvp-home" and room.get("style") == "hall":
			# The glow follows the same confirmed cook as the flame, not the
			# reservation. An empty or merely approached stove remains cold.
			var glow := OmniLight3D.new()
			glow.name = "HearthGlow"
			glow.position = at + Vector3(-.27, .53, .82)
			glow.light_color = Color("efb876")
			glow.light_energy = .56
			glow.omni_range = 2.4
			glow.omni_attenuation = 1.5
			root.add_child(glow)

func _cooking_contents(root: Node3D, at: Vector3, action: Dictionary, minute: float) -> void:
	# The hot hearth and pot surface exist only while a cook is attending
	# the real kitchen slot. Specks suggest ingredients, not unit counts.
	var glow := Vector3(-.27, .34, .50)
	craft.orb(root, at + glow, Vector3(.24,.14,.035), craft.mat("ae5f43"))
	for i in range(3):
		var flame := craft.orb(root, at + glow + Vector3((i - 1) * .062, .060 + sin(minute * .6 + i) * .028, .021), Vector3(.075,.15,.023), craft.mat("e2ac65" if i == 1 else "cf8450"))
		flame.rotation.z = sin(minute + i) * .18
	var ingredients: Variant = action.get("ingredients")
	var known := Snapshot.ingredient_label(ingredients) != "食材未知"
	var water_based: bool = known and float(ingredients.get("water", 0)) > 0
	var surface := at + Vector3(-.22, 1.045, .075)
	craft.orb(root, surface, Vector3(.455,.043,.455), craft.mat("b9a376" if water_based else "ac8b54"))
	if known:
		var keys: Array = ingredients.keys()
		keys.sort()
		var count := 0
		for key in keys:
			if key == "water" or float(ingredients[key]) <= 0: continue
			# Distinct colors follow actual selected food kinds. Unknown foods
			# appear neutral, never as an invented specific ingredient.
			var color: String = {"turnip":"e0cfab", "springRoot":"e0cfab", "summerRoot":"d9a27a", "winterRoot":"e0cfab", "grain":"d4b16b", "driedFish":"917961", "fish":"a1aba3", "egg":"e2cf99", "duckEgg":"e2cf99", "berry":"ae6662", "fruit":"c58e58"}.get(key, "c4ae85")
			for j in range(2):
				var angle := count * 2.399 + minute * .21 + j * .83
				var radius := .09 + (count % 2) * .068
				craft.orb(root, surface + Vector3(cos(angle) * radius, .027, sin(angle) * radius), Vector3(.068,.041,.083), craft.mat(color))
				count += 1
			if count >= 12: break
	var name := Snapshot.dish_name(action.get("dishName"))
	if name.is_empty(): return
	var label := Label3D.new()
	label.text = "烹制「%s」" % (name.left(12) + ("…" if name.length() > 12 else ""))
	label.font = FONT
	label.font_size = 29
	label.pixel_size = .0075
	label.modulate = Color("674b35")
	label.outline_modulate = Color("f1e2bf")
	label.outline_size = 5
	label.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	label.position = at + Vector3(0, 1.96, -.29)
	root.add_child(label)

func _steam(root: Node3D, at: Vector3, minute: float) -> void:
	for i in range(3):
		var drift := fposmod(minute * .08 + i * .29, 1.0)
		var wisp := craft.orb(root, at + Vector3(-.24 + sin(i * 2.1 + drift * 2.0) * .18, 1.18 + drift * .55, .095),
			Vector3(.14 + drift * .13, .04, .075), craft.mat("e3e0cc"))
		wisp.rotation.z = .35 - drift * .65

# Open cedar shelving on the existing wall strip, behind the real work cell.
# Decorative geometry does not occupy any additional walkable room squares.
func _pantry_shelf(root: Node3D, slot: Dictionary) -> void:
	var at := Vector3(slot.x, 0, slot.y - 1)
	var frame := craft.painted.get_material("timber")
	var wood := craft.painted.get_material("wood")
	var board := craft.painted.get_material("light_wood")
	for x in [-1.21, 0., 1.21]:
		craft.box(root, at + Vector3(x, .90, 0), Vector3(.10, 1.56, .60), frame)
	for y in [.16, .91, 1.65]:
		craft.box(root, at + Vector3(0, y, 0), Vector3(2.56, .105, .66), board)
		craft.box(root, at + Vector3(0, y - .045, .344), Vector3(2.52, .075, .038), wood)
	craft.box(root, at + Vector3(0, .90, -.31), Vector3(2.48, 1.56, .06), wood)
	for x in [-1.16, 1.16]:
		craft.box(root, at + Vector3(x, .069, .06), Vector3(.15,.14,.48), frame)

func paint_pantry(root: Node3D, world: Dictionary, room: Dictionary, id: String) -> void:
	if id != "mvp-home": return
	var slot: Dictionary = {}
	for entry in room.get("slots", []):
		if entry.get("key") == "mvp-pantry": slot = entry
	if slot.is_empty(): return
	var at := Vector3(slot.at.x, 0, slot.at.y - 1)
	var pantry := Snapshot.pantry_state(world)
	if not pantry.is_empty():
		var goods := Node3D.new()
		root.add_child(goods)
		# Each little group is a proportional illustration, not a literal unit.
		# A zero balance always leaves its bay bare; the label gives exact counts.
		for index in range(Snapshot.PANTRY_ITEMS.size()):
			var item: String = Snapshot.PANTRY_ITEMS[index]
			var initial := float(pantry.initial[item])
			var stock := float(pantry.stock[item])
			if stock <= 0 or initial <= 0: continue
			var count := clampi(ceili(stock / initial * 3.0), 1, 3)
			var bay := at + Vector3(-.60 if index % 2 == 0 else .60, 1.018 if index < 2 else .268, .035)
			for i in range(count):
				_pantry_bundle(goods, item, bay + Vector3((i - (count - 1) * .5) * .34, 0, 0))
		craft.batch(goods)
	var label := Label3D.new()
	label.text = "食材柜\n" + Snapshot.pantry_stock_lines(world)
	label.font = FONT
	label.font_size = 29
	label.pixel_size = .008
	label.modulate = Color("554c3b")
	label.outline_modulate = Color("f1e2bf")
	label.outline_size = 6
	label.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	label.position = at + Vector3(0,2.03,.39)
	root.add_child(label)

func _pantry_bundle(root: Node3D, item: String, at: Vector3) -> void:
	match item:
		"grain":
			# Cloth sacks tied at the neck.
			craft.orb(root, at + Vector3.UP * .19, Vector3(.30,.38,.36), craft.painted.get_material("cream_linen"))
			craft.orb(root, at + Vector3.UP * .36, Vector3(.16,.13,.17), craft.mat("cbb38c"))
			craft.orb(root, at + Vector3.UP * .325, Vector3(.17,.027,.18), craft.mat("9a7955"))
		"turnip":
			craft.orb(root, at + Vector3.UP * .043, Vector3(.32,.12,.37), craft.painted.get_material("woven"))
			for side in [-1, 1]:
				var vegetable := at + Vector3(side * .075, .16, .003)
				craft.orb(root, vegetable, Vector3(.16,.20,.19), craft.mat("ddcda6"))
				craft.orb(root, vegetable + Vector3(side*.023,.106,0), Vector3(.058,.13,.07), craft.mat("84966a")).rotation.z = -side * .30
		"driedFish":
			craft.orb(root, at + Vector3.UP * .027, Vector3(.30,.065,.40), craft.painted.get_material("woven"))
			for i in range(2):
				var fish := at + Vector3(0,.09 + i * .055,.018)
				craft.orb(root, fish, Vector3(.13,.053,.30), craft.mat("ab8d73"))
				craft.box(root, fish + Vector3(0,0,-.14), Vector3(.16,.027,.085), craft.mat("8e7159")).rotation.y = .17
		"water":
			# Celadon jars, full silhouette separate from the grain sacks above.
			craft.orb(root, at + Vector3.UP * .20, Vector3(.31,.39,.37), craft.mat("859d92"))
			craft.rod(root, at + Vector3.UP * .33, at + Vector3.UP * .42, .094, .84, craft.mat("94a69c"))
			craft.orb(root, at + Vector3.UP * .427, Vector3(.22,.049,.22), craft.mat("b29b77"))

# The station is furnished only when the server supplies its real room slot.
func _seed_bench(root: Node3D, slot: Dictionary) -> void:
	# The existing hall cabinet occupies the nonwalkable wall strip (y=3).
	# Use its top; do not add furniture/blockers to saved walking routes.
	var at := Vector3(slot.x, .31, slot.y - 1)
	var wood := craft.painted.get_material("light_wood")
	craft.box(root, at + Vector3(-.37,.874,0), Vector3(.84,.025,.45), craft.painted.get_material("woven"))
	# Empty tray remains after stock is exhausted; no decorative seed pile.
	craft.box(root, at + Vector3(.49,.89,0), Vector3(.43,.065,.46), craft.mat("a58c66"))
	for dx in [-.23,.23]:
		craft.box(root, at + Vector3(.49+dx,.95,0), Vector3(.035,.12,.47), wood)
	for dz in [-.23,.23]:
		craft.box(root, at + Vector3(.49,.95,dz), Vector3(.48,.12,.035), wood)

func paint_seeds(root: Node3D, world: Dictionary, room: Dictionary, id: String) -> void:
	if id != "mvp-home": return
	var slot: Dictionary = {}
	for entry in room.get("slots", []):
		if entry.get("key") == "mvp-seed": slot = entry
	if slot.is_empty(): return
	var agriculture: bool = world.get("mvpClimate", {}).get("schemaVersion") == 3
	var seeds := {} if agriculture else SeedObservation.state(world)
	var at := Vector3(slot.at.x, .31, slot.at.y - 1)
	if not seeds.is_empty():
		# One paper packet per remaining seed unit, bounded by the finite store.
		for i in range(mini(int(seeds.stock), 8)):
			var packet := craft.box(root, at + Vector3(.38 + (i % 2) * .16,.99 + (i / 4) * .06,-.12 + ((i / 2) % 2) * .20), Vector3(.13,.045,.15), craft.mat("d8c49a"))
			packet.rotation.y = .07 * (i % 3 - 1)
	var label := Label3D.new()
	label.text = "种台 · " + ("三季余量见家园卡" if agriculture else SeedObservation.stock_label(world))
	label.font = FONT
	label.font_size = 32
	label.pixel_size = .010
	label.modulate = Color("554c3b")
	label.outline_modulate = Color("f1e2bf")
	label.outline_size = 7
	label.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	label.position = at + Vector3(0,1.50,.48)
	root.add_child(label)
	for person in world.get("residents", []):
		if person.get("inside") != id or person.get("roomAt") != slot.at: continue
		var activity: Variant = person.get("activity")
		if not activity is Dictionary or activity.get("action", {}).get("type") != "mvpSaveSeed": continue
		if not activity.get("path", []).is_empty() or float(activity.get("remaining", 0)) <= 0: continue
		var journey: Variant = activity.get("room")
		if journey is Dictionary and (journey.get("mode") == "exit" or not journey.get("path", []).is_empty()): continue
		var quantity = activity.get("action", {}).get("quantity", 1)
		if not (quantity is int or quantity is float) or not is_finite(quantity) or quantity < 1 or quantity != floor(quantity) or float(person.get("inventory", {}).get("turnip", 0)) < quantity: continue
		craft.orb(root, at + Vector3(-.27,.95,.03), Vector3(.19,.16,.22), craft.mat("ddcda6"))
		craft.rod(root, at + Vector3(-.27,1.00,.03), at + Vector3(-.24,1.17,.04), .025,.6,craft.mat("7a8b60"))
		break

# Cedar joinery workbench tucked neatly along the left-wall strip beside the
# walkable (2, 9) work tile; structural timber only (no fake completed goods).
func _woodcraft_bench(root: Node3D, slot: Dictionary) -> void:
	var at := Vector3(float(slot.x) - 0.88, 0.0, float(slot.y))
	var frame := craft.painted.get_material("timber")
	var wood := craft.painted.get_material("wood")
	var top_mat := craft.painted.get_material("light_wood")
	# Sturdy mortise-and-tenon bench legs + lower stretchers.
	for dx in [-0.28, 0.28]:
		for dz in [-0.76, 0.76]:
			craft.box(root, at + Vector3(dx, 0.38, dz), Vector3(0.11, 0.76, 0.11), frame)
		craft.box(root, at + Vector3(dx, 0.22, 0.0), Vector3(0.08, 0.09, 1.54), frame)
	for dz in [-0.76, 0.76]:
		craft.box(root, at + Vector3(0.0, 0.22, dz), Vector3(0.58, 0.09, 0.08), frame)
		craft.box(root, at + Vector3(0.0, 0.67, dz), Vector3(0.62, 0.11, 0.09), wood)
	# Lower shelf slats.
	for dx in [-0.14, 0.0, 0.14]:
		craft.box(root, at + Vector3(dx, 0.275, 0.0), Vector3(0.12, 0.035, 1.46), wood)
	# Heavy cedar planing tabletop (front edge at x = slot.x - 0.50, keeping standing tile clear).
	craft.box(root, at + Vector3(0.0, 0.78, 0.0), Vector3(0.76, 0.10, 1.88), top_mat)
	# End wooden vise jaw & bench dog pegs.
	craft.box(root, at + Vector3(0.02, 0.75, 0.98), Vector3(0.54, 0.15, 0.08), frame)
	craft.rod(root, at + Vector3(0.02, 0.75, 0.94), at + Vector3(0.02, 0.75, 1.12), 0.024, 1.0, craft.mat("595c55"), 8)
	craft.box(root, at + Vector3(0.16, 0.85, -0.58), Vector3(0.06, 0.05, 0.06), frame)
	# Back rail tool rack (chisel & try-square resting neatly against wall side).
	craft.box(root, at + Vector3(-0.34, 0.96, 0.0), Vector3(0.07, 0.26, 1.72), frame)
	craft.box(root, at + Vector3(-0.27, 0.855, -0.52), Vector3(0.09, 0.04, 0.34), craft.mat("686c66"))
	craft.box(root, at + Vector3(-0.26, 0.855, 0.50), Vector3(0.12, 0.035, 0.26), wood)

func paint_woodcraft(root: Node3D, world: Dictionary, room: Dictionary, id: String) -> void:
	var wc: Variant = world.get("mvpWoodcraft")
	if not wc is Dictionary or str(wc.get("buildingId", "mvp-home")) != id:
		return
	var fixtures: Variant = wc.get("fixtures")
	if not fixtures is Array or fixtures.is_empty():
		return
	var bench_slot: Dictionary = {}
	var table_slot: Dictionary = {}
	for entry in room.get("slots", []):
		if entry.get("key") == "mvp-woodcraft":
			bench_slot = entry
		elif entry.get("kind") == "table":
			table_slot = entry
	var width := float(room.width)
	var depth := float(room.height) - 3.0
	var center_z := (float(room.height) + 2.0) * 0.5
	var back_z := center_z - depth * 0.5

	var details := Node3D.new()
	details.name = "WoodcraftFixtures"
	root.add_child(details)

	var by_id := {}
	var summary_parts := PackedStringArray()
	for entry in fixtures:
		if not entry is Dictionary:
			continue
		var fid := str(entry.get("id", ""))
		var cond := clampf(float(entry.get("condition", 100.0)), 0.0, 100.0)
		by_id[fid] = entry
		var short_name: String = {"hall-table": "长案", "spice-rack": "木架", "window-lattice": "木棂"}.get(fid, str(entry.get("name", fid)).left(4))
		summary_parts.append("%s %d" % [short_name, roundi(cond)])
		match fid:
			"hall-table":
				if not table_slot.is_empty():
					_paint_table_fixture(details, table_slot.at, cond)
			"spice-rack":
				_paint_spice_rack_fixture(details, Vector3(5.95, 1.56, back_z + 0.24), cond)
			"window-lattice":
				_paint_window_lattice_fixture(details, width, back_z + 0.13, cond)

	# Check whether a resident is currently actively working at the woodcraft bench.
	var active_fixture := ""
	if not bench_slot.is_empty():
		var bench_at := Vector3(float(bench_slot.at.x) - 0.88, 0.0, float(bench_slot.at.y))
		for person in world.get("residents", []):
			if person.get("inside") != id or person.get("roomAt") != bench_slot.at:
				continue
			var activity: Variant = person.get("activity")
			if not activity is Dictionary or activity.get("action", {}).get("type") != "mvpWoodcraft":
				continue
			if not activity.get("path", []).is_empty() or float(activity.get("remaining", 0)) <= 0.0:
				continue
			var journey: Variant = activity.get("room")
			if journey is Dictionary and (journey.get("mode") == "exit" or not journey.get("path", []).is_empty()):
				continue
			var fid := str(activity.get("action", {}).get("fixtureId", ""))
			active_fixture = str(by_id.get(fid, {}).get("name", "木器"))
			_paint_active_woodwork(details, bench_at, float(world.get("minute", 0.0)))
			break
		craft.batch(details)

		var label := Label3D.new()
		if not active_fixture.is_empty():
			label.text = "修整「%s」\n%s" % [active_fixture, " · ".join(summary_parts)]
			label.modulate = Color("634932")
		else:
			label.text = "木作台\n" + " · ".join(summary_parts)
			label.modulate = Color("554c3b")
		label.font = FONT
		label.font_size = 28
		label.pixel_size = 0.008
		label.outline_modulate = Color("f1e2bf")
		label.outline_size = 6
		label.billboard = BaseMaterial3D.BILLBOARD_ENABLED
		label.position = bench_at + Vector3(0.24, 1.88, 0.0)
		root.add_child(label)
	else:
		craft.batch(details)

func _paint_table_fixture(root: Node3D, slot: Dictionary, condition: float) -> void:
	var at := Vector3(float(slot.x) - 0.5, 0.0, float(slot.y) - 1.5)
	if condition < 75.0:
		# Weathered dry-timber scuffs & loose end-grain wear marks along long table edges.
		var worn := craft.mat("897c69")
		var crack := craft.mat("6e6252")
		craft.box(root, at + Vector3(-1.35, 0.955, 0.55), Vector3(0.68, 0.014, 0.24), worn)
		craft.box(root, at + Vector3(1.22, 0.955, -0.48), Vector3(0.74, 0.014, 0.22), worn)
		craft.box(root, at + Vector3(-1.12, 0.961, 0.52), Vector3(0.42, 0.008, 0.045), crack)
		if condition < 60.0:
			craft.box(root, at + Vector3(1.05, 0.959, 0.44), Vector3(0.55, 0.012, 0.16), worn)
	elif condition >= 85.0:
		# Freshly oiled warm honey-cedar inlay & polished corner trim bars.
		var oiled := craft.mat("c59c65")
		for side in [-1.0, 1.0]:
			craft.box(root, at + Vector3(side * 1.82, 0.956, 0.0), Vector3(0.11, 0.016, 1.64), oiled)

func _paint_spice_rack_fixture(root: Node3D, at: Vector3, condition: float) -> void:
	var weathered := condition < 75.0
	var shelf_mat: Material = craft.mat("8a7c69") if weathered else craft.mat("bc9867")
	var frame_mat: Material = craft.mat("6d6051") if weathered else craft.painted.get_material("timber")
	# Two-tier eastern cedar wall rack beside the hearth.
	for x in [-0.66, 0.66]:
		craft.box(root, at + Vector3(x, 0.0, 0.04), Vector3(0.08, 0.72, 0.26), frame_mat)
	var upper := craft.box(root, at + Vector3(0.0, 0.24, 0.06), Vector3(1.48, 0.065, 0.28), shelf_mat)
	var lower := craft.box(root, at + Vector3(0.0, -0.18, 0.06), Vector3(1.48, 0.065, 0.28), shelf_mat)
	if weathered:
		# Slightly askew lower board when unmended.
		lower.rotation.z = -0.045
		upper.rotation.z = 0.018
	else:
		# Neat freshly oiled wooden guardrail & subtle spice canisters when mended.
		craft.box(root, at + Vector3(0.0, 0.33, 0.18), Vector3(1.42, 0.032, 0.035), frame_mat)
		for i in range(4):
			var jar_x := -0.46 + float(i) * 0.31
			var glaze := craft.mat("859d92" if i % 2 == 0 else "b9996d")
			craft.orb(root, at + Vector3(jar_x, 0.34, 0.05), Vector3(0.15, 0.18, 0.15), glaze)
			craft.orb(root, at + Vector3(jar_x, 0.43, 0.05), Vector3(0.10, 0.035, 0.10), frame_mat)

func _paint_window_lattice_fixture(root: Node3D, width: float, z_pos: float, condition: float) -> void:
	var weathered := condition < 75.0
	var bar_mat := craft.mat("867e70") if weathered else craft.mat("b79160")
	for fraction in [0.187, 0.808]:
		var wx: float = width * fraction - 0.5
		if weathered:
			# Subtle aged paper patch & loose mullion slat on north windows.
			var loose := craft.box(root, Vector3(wx + 0.24, 1.58, z_pos + 0.095), Vector3(0.052, 0.86, 0.055), bar_mat)
			loose.rotation.z = 0.075
			craft.box(root, Vector3(wx - 0.34, 1.82, z_pos + 0.045), Vector3(0.32, 0.30, 0.03), craft.mat("b2a58c"))
		else:
			# Crisp freshly oiled cedar trim sill & bright warm rice-paper glow.
			craft.box(root, Vector3(wx, 1.07, z_pos + 0.135), Vector3(1.94, 0.055, 0.12), bar_mat)
			craft.box(root, Vector3(wx, 1.66, z_pos + 0.038), Vector3(1.60, 0.98, 0.025), craft.mat("e8dab9"))

func _paint_active_woodwork(root: Node3D, bench_at: Vector3, minute: float) -> void:
	# Clamped cedar timber workpiece & subtle curled wood shavings strictly during active work.
	var plank := craft.box(root, bench_at + Vector3(0.08, 0.865, 0.04), Vector3(0.26, 0.068, 1.18), craft.mat("c7a472"))
	plank.rotation.y = 0.03
	var shaving_mat := craft.mat("e2cb9c")
	var dust_mat := craft.mat("d6bd8b")
	for i in range(6):
		var drift := fposmod(minute * 0.14 + float(i) * 0.19, 1.0)
		var sx := bench_at.x + 0.08 + sin(float(i) * 2.1 + minute * 0.4) * 0.14
		var sz := bench_at.z - 0.45 + float(i) * 0.18
		var sy := 0.905 + (drift * 0.14 if i % 2 == 0 else 0.0)
		var curl := craft.orb(root, Vector3(sx, sy, sz), Vector3(0.085, 0.024, 0.045), shaving_mat if i % 2 == 0 else dust_mat)
		curl.rotation = Vector3(0.25 * i, float(i) * 1.1 + drift, 0.3)
