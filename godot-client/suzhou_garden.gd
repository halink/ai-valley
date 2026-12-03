extends RefCounted

const Craft = preload("res://valley_craft.gd")
const Snapshot = preload("res://snapshot.gd")
const Temple = preload("res://suzhou_temple.gd")
const CourtRanges = preload("res://suzhou_court_ranges.gd")
const CHUNK_SIZE := 12
const KINDS := ["moon_gate", "screen_wall", "covered_walk", "rockery", "bamboo", "waterside_pavilion", "garden_bridge"]
const PLANTS := ["bamboo", "pine", "wisteria", "willow", "plum", "osmanthus", "lotus", "reed"]
const PAVILIONS := {"square":"square_pavilion", "waterside":"water_hall", "half":"half_pavilion", "hexagonal":"hexagonal_pavilion"}
const DIRECTIONS := [Vector2i.RIGHT, Vector2i.DOWN, Vector2i.LEFT, Vector2i.UP]
const CORRIDOR_EAVE := 1.94
const CORRIDOR_RISE := .48

var craft: Craft
var prototypes := {}
var deck_heights := {}

func _init(palette: Craft) -> void:
	craft = palette

# Geometry comes exclusively from the saved features. Chunks give Godot small
# frustum bounds, and retain the same triangles for normal terrain picking.
func build(parent: Node3D, map: Dictionary) -> void:
	deck_heights.clear()
	var layout: Variant = map.get("suzhouGarden")
	if not layout is Dictionary or layout.get("version") != 1 or not layout.get("features") is Array: return
	if not map.get("tiles") is Array or map.tiles.size() != int(map.width) * int(map.height): return
	var chunks := {}
	var scenery := {}
	var narrow_gates := {}
	var bounds := Rect2i(0, 0, map.width, map.height)
	var arch_tiles := {}
	var root := Node3D.new()
	root.name = "SuzhouGarden"
	parent.add_child(root)
	_build_arches(root,layout.features,map,bounds,arch_tiles)
	_build_court_paving(chunks,layout.get("courtyardPaving",[]),map,bounds)
	var ranges: Array = layout.get("ranges",[])
	if not ranges.is_empty(): CourtRanges.new(craft).build(root,ranges)
	var courts: Array[Dictionary] = []
	var pavilions := {}
	for district in layout.get("districts", []):
		if not district is Dictionary or not district.get("garden") is Dictionary: continue
		var court: Dictionary = district.garden
		courts.append(court)
		var at := _point(court.get("pavilion"))
		if not bounds.has_point(at) or not PAVILIONS.has(court.get("pavilionStyle")): continue
		pavilions[at] = PAVILIONS[court.pavilionStyle]
	for feature in layout.features:
		if not feature is Dictionary or not Snapshot.valid_position(feature.get("at")): continue
		var kind := str(feature.get("kind", ""))
		if kind not in KINDS or feature.get("axis") not in ["x", "y"]: continue
		var tile := Vector2i(feature.at.x, feature.at.y)
		if not bounds.has_point(tile) or not _matches_ground(kind, map.tiles[tile.y*map.width+tile.x]): continue
		scenery[tile] = feature
	for tile: Vector2i in scenery:
		var gate: Dictionary = scenery[tile]
		if gate.kind != "moon_gate": continue
		var along := Vector2i.DOWN if gate.axis=="y" else Vector2i.RIGHT
		for step: Vector2i in [-along,along]:
			if scenery.get(tile+step,{}).get("kind") in ["covered_walk","waterside_pavilion"]:
				narrow_gates[tile] = true
				break
	for tile: Vector2i in scenery:
		var feature: Dictionary = scenery[tile]
		var kind: String = feature.kind
		if kind == "garden_bridge" and arch_tiles.has(tile): continue
		var yaw := PI * .5 if feature.axis == "y" else 0.0
		if kind == "screen_wall":
			_place_wall(chunks,scenery,narrow_gates,tile,feature)
			continue
		if kind == "covered_walk":
			_place_corridor(chunks,scenery,tile,feature)
			continue
		var model := kind
		if narrow_gates.has(tile): model = "brick_arch"
		if kind == "waterside_pavilion": model = pavilions.get(tile, kind)
		_place(chunks, model, tile, yaw, Vector3.ZERO)
		if kind == "waterside_pavilion" and model == kind:
			var wet := _nearby_water(tile, map, bounds)
			if wet != Vector2i(-1,-1): _place(chunks, "lily_pads", wet, fposmod(tile.x+tile.y,TAU), Vector3.ZERO)
	for court in courts: _court_details(chunks, court, map, bounds)
	if layout.get("temple") is Dictionary:
		Temple.new(craft).build(root, layout.temple)
	for chunk: Vector2i in chunks:
		var cell := Node3D.new()
		cell.name = "Court_%s_%s" % [chunk.x, chunk.y]
		cell.position = Vector3(chunk.x * CHUNK_SIZE, 0, chunk.y * CHUNK_SIZE)
		root.add_child(cell)
		for material: Material in chunks[chunk]:
			var surface: SurfaceTool = chunks[chunk][material]
			craft.mesh(cell, surface.commit(), Vector3.ZERO, material)

func _axis_yaw(direction: Vector2i) -> float:
	return atan2(-direction.y, direction.x)

func _is_gate(feature: Dictionary, axis: String) -> bool:
	return feature.get("kind") == "moon_gate" and feature.get("axis") == axis

func _place_wall(chunks: Dictionary, scenery: Dictionary, narrow_gates: Dictionary, tile: Vector2i, feature: Dictionary) -> void:
	var axis: String = feature.axis
	var along := Vector2i.DOWN if axis == "y" else Vector2i.RIGHT
	var before := _is_gate(scenery.get(tile-along, {}), axis) and not narrow_gates.has(tile-along)
	var after := _is_gate(scenery.get(tile+along, {}), axis) and not narrow_gates.has(tile+along)
	var yaw := _axis_yaw(along)
	var cross := Vector2i(along.y, along.x)
	var cross_axis := "x" if axis == "y" else "y"
	var has_turn := false
	for direction: Vector2i in [-cross,cross]:
		var neighbour: Dictionary = scenery.get(tile+direction,{})
		if neighbour.get("kind") != "screen_wall" or neighbour.get("axis") != cross_axis: continue
		has_turn = true
		var shift := Vector3(direction.x,0,direction.y)*.25
		_place(chunks,"wall_arm",tile,_axis_yaw(direction),shift)
	if before and after: return
	if before or after:
		# The gate's white wing fills 0.86 of the adjacent cell.
		var shift := Vector3(along.x,0,along.y)*(.43 if before else -.43)
		_place(chunks,"gate_return",tile,yaw,shift)
		return
	var model := "screen_wall"
	if has_turn or not str(feature.get("name","")).is_empty() or posmod(tile.x+tile.y,4)==0:
		model = "lime_wall"
	elif posmod(tile.x+2*tile.y,5)==1:
		model = "begonia_wall"
	_place(chunks,model,tile,yaw,Vector3.ZERO)

func _place_corridor(chunks: Dictionary, scenery: Dictionary, tile: Vector2i, feature: Dictionary) -> void:
	var links: Array[int] = []
	for i in range(DIRECTIONS.size()):
		var neighbour: Dictionary = scenery.get(tile+DIRECTIONS[i],{})
		var within_run: bool = neighbour.get("kind")=="covered_walk" and neighbour.get("name")==feature.get("name")
		if within_run or neighbour.get("kind")=="waterside_pavilion": links.append(i)
	if links.size()==2 and posmod(links[1]-links[0],2)==1:
		var start := links[0] if posmod(links[0]+1,4)==links[1] else links[1]
		_place(chunks,"corridor_turn",tile,_axis_yaw(DIRECTIONS[start]),Vector3.ZERO)
		return
	if links.size()>2:
		var mask := 0
		for i in links: mask |= 1 << i
		_place(chunks,"corridor_junction_%d" % mask,tile,0.0,Vector3.ZERO)
		return
	var direction: Vector2i = DIRECTIONS[links[0]] if not links.is_empty() else (Vector2i.RIGHT if feature.axis=="x" else Vector2i.DOWN)
	_place(chunks,"covered_walk",tile,_axis_yaw(direction),Vector3.ZERO)

func _build_arches(root: Node3D, features: Array, map: Dictionary, bounds: Rect2i, drawn: Dictionary) -> void:
	var groups := {}
	for feature in features:
		if not feature is Dictionary or feature.get("kind") != "garden_bridge" or not feature.has("name"): continue
		var tile := _point(feature.get("at"))
		if not bounds.has_point(tile) or map.tiles[tile.y*int(map.width)+tile.x] != "bridge": continue
		var horizontal: bool = feature.get("axis") == "x"
		var key: String = "%s|%s|%s" % [feature.name,feature.get("axis"),tile.y if horizontal else tile.x]
		if not groups.has(key): groups[key] = {"cells":[],"open":[],"horizontal":horizontal,"name":feature.name}
		var group: Dictionary = groups[key]
		group.cells.append(tile)
		if feature.get("navigableBelow") == true: group.open.append(tile)
	for group: Dictionary in groups.values():
		var cells: Array = group.cells
		var opening: Array = group.open
		if opening.is_empty() or opening.size() >= cells.size(): continue
		cells.sort()
		opening.sort()
		var first: Vector2i = cells[0]
		var last: Vector2i = cells[-1]
		if absi(last.x-first.x)+absi(last.y-first.y)+1 != cells.size(): continue
		var open_first: Vector2i = opening[0]
		var open_last: Vector2i = opening[-1]
		if open_first+open_last != first+last or absi(open_last.x-open_first.x)+absi(open_last.y-open_first.y)+1 != opening.size(): continue
		var center := (Vector2(first)+Vector2(last))*.5
		var bridge := Node3D.new()
		bridge.set_meta("garden_bridge", group.name)
		bridge.position = Vector3(center.x,0,center.y)
		bridge.rotation.y = 0.0 if group.horizontal else PI*.5
		root.add_child(bridge)
		var half := cells.size()*.5
		_arch_bridge(bridge,half,opening.size()*.5)
		for tile: Vector2i in cells:
			drawn[tile] = true
			var along := float(tile.x)-center.x if group.horizontal else float(tile.y)-center.y
			deck_heights[tile] = _deck_height(along,half)

func _point(value: Variant) -> Vector2i:
	return Vector2i(value.x, value.y) if Snapshot.valid_position(value) else Vector2i(-1,-1)

func _build_court_paving(chunks: Dictionary, boards: Array, map: Dictionary, extent: Rect2i) -> void:
	var laid := {}
	for row: Dictionary in boards:
		var b: Dictionary = row.bounds
		var area := Rect2i(int(b.x),int(b.y),int(b.width),int(b.height)).intersection(extent)
		for y in range(area.position.y,area.end.y):
			for x in range(area.position.x,area.end.x):
				var tile := Vector2i(x,y)
				if laid.has(tile) or map.tiles[y*int(map.width)+x] not in ["path","road"]: continue
				laid[tile] = true
				var pattern := str(row.pattern)
				if pattern=="slabs": pattern="slab_warm" if posmod(2*x+y,5)<2 else "slab_cool"
				_place(chunks,pattern,tile,0,Vector3.ZERO)

func _court_details(chunks: Dictionary, court: Dictionary, map: Dictionary, bounds: Rect2i) -> void:
	var plant := _point(court.get("plant"))
	var kind := str(court.get("plantKind", ""))
	if bounds.has_point(plant) and kind in PLANTS:
		var actual: String = map.tiles[plant.y * int(map.width) + plant.x]
		if kind == "lotus" and actual == "water":
			_place(chunks, "lotus", plant, 0, Vector3.ZERO)
		elif kind == "reed" and actual in ["water", "sand", "grass", "cliff"]:
			_place(chunks, "reed", plant, 0, Vector3.ZERO)
		elif kind not in ["bamboo", "lotus", "reed"] and actual in ["grass", "cliff", "sand"]:
			_place(chunks, kind, plant, fposmod(plant.x + plant.y, TAU), Vector3.ZERO)
	var shore := _point(court.get("shore"))
	var water := _point(court.get("water"))
	var box: Dictionary = court.get("bounds", {})
	if bounds.has_point(shore) and bounds.has_point(water) and box.has("width") and box.has("height"):
		var basin_extent := Rect2i(int(box.x),int(box.y),int(box.width),int(box.height)).intersection(bounds)
		_pool_edge(chunks, map, basin_extent, water, shore)
	var marks := {}
	for field in ["entry", "exit", "pavilion"]:
		var knot := _point(court.get(field))
		if marks.has(knot) or not bounds.has_point(knot) or map.tiles[knot.y * int(map.width) + knot.x] not in ["path", "road"]: continue
		marks[knot] = true
		_place(chunks, "flower_paving" if field != "exit" else "stone_paving", knot, 0, Vector3.ZERO)

func _pool_edge(chunks: Dictionary, map: Dictionary, extent: Rect2i, water: Vector2i, shore: Vector2i) -> void:
	var width := int(map.width)
	if not extent.has_point(water) or map.tiles[water.y*width+water.x] != "water": return
	var frontier: Array[Vector2i] = [water]
	var seen := {water:true}
	var banks := {}
	var i := 0
	while i < frontier.size():
		var wet := frontier[i]
		i += 1
		for direction: Vector2i in [Vector2i.UP,Vector2i.RIGHT,Vector2i.DOWN,Vector2i.LEFT]:
			var bank := wet + direction
			if not extent.has_point(bank): continue
			var tile: String = map.tiles[bank.y*width+bank.x]
			if tile == "water":
				if not seen.has(bank):
					seen[bank] = true
					frontier.append(bank)
			elif tile in ["grass","sand","path","road"] and not banks.has(bank):
				banks[bank] = direction
	for bank: Vector2i in banks:
		var outward: Vector2i = -banks[bank]
		var angle := atan2(outward.x,outward.y)
		var is_path: bool = map.tiles[bank.y*width+bank.x] in ["path","road"]
		if bank == shore or is_path or posmod(bank.x+bank.y,5)<2:
			_place(chunks,"stone_bank",bank,angle,Vector3.ZERO)
		elif posmod(bank.x+2*bank.y,4)==0:
			var shift := Vector3(outward.x,0,outward.y)*.28
			_place(chunks,"bank_grasses",bank,angle,shift)

func _matches_ground(kind: String, tile: String) -> bool:
	match kind:
		"bamboo", "rockery", "screen_wall": return tile == "cliff"
		"garden_bridge": return tile == "bridge"
		_: return tile not in ["water", "cliff"]

func _place(chunks: Dictionary, kind: String, tile: Vector2i, yaw: float, shift: Vector3) -> void:
	var chunk := Vector2i(floori(float(tile.x) / CHUNK_SIZE), floori(float(tile.y) / CHUNK_SIZE))
	var local := tile - chunk * CHUNK_SIZE
	var pose := Transform3D(Basis(Vector3.UP, yaw), Vector3(local.x, 0, local.y) + shift)
	if not chunks.has(chunk): chunks[chunk] = {}
	var batches: Dictionary = chunks[chunk]
	for part: Dictionary in _prototype(kind):
		var material: Material = part.material
		if not batches.has(material):
			var surface := SurfaceTool.new()
			surface.begin(Mesh.PRIMITIVE_TRIANGLES)
			batches[material] = surface
		batches[material].append_from(part.mesh, 0, pose * part.transform)

func _nearby_water(origin: Vector2i, map: Dictionary, bounds: Rect2i) -> Vector2i:
	var best := Vector2i(-1,-1)
	var distance := 50
	for y in range(origin.y-7, origin.y+8):
		for x in range(origin.x-7, origin.x+8):
			var p := Vector2i(x,y)
			if not bounds.has_point(p) or map.tiles[y*map.width+x] != "water": continue
			var d := origin.distance_squared_to(p)
			if d < distance:
				distance = d
				best = p
	return best

func _prototype(kind: String) -> Array:
	if prototypes.has(kind): return prototypes[kind]
	var model := Node3D.new()
	match kind:
		"moon_gate": _moon_gate(model)
		"brick_arch": _brick_arch(model)
		"screen_wall": _screen_wall(model)
		"lime_wall": _lime_wall(model)
		"wall_arm": _lime_wall(model,.52)
		"begonia_wall": _begonia_wall(model)
		"gate_return":
			craft.box(model, Vector3(0,.935,0), Vector3(.16,1.87,.255), craft.mat("eae5d6"))
			_wall_cap(model,.16,1.87)
		"lily_pads": _lily_pads(model)
		"covered_walk": _straight_corridor(model)
		"corridor_turn": _corner_corridor(model)
		"waterside_pavilion", "square_pavilion": _square_pavilion(model)
		"water_hall": _water_hall(model)
		"half_pavilion": _half_pavilion(model)
		"hexagonal_pavilion": _hexagonal_pavilion(model)
		"rockery": _rockery(model)
		"bamboo": _bamboo(model)
		"pine": _pine(model)
		"wisteria": _wisteria(model)
		"willow": _willow(model)
		"plum": _plum(model)
		"osmanthus": _osmanthus(model)
		"lotus":
			_lily_pads(model)
			_lotus(model)
		"reed": _reed(model)
		"garden_bridge": _stone_bridge(model)
		"stone_bank": _stone_bank(model)
		"bank_grasses": _bank_grasses(model)
		"flower_paving", "stone_paving": _paving(model, kind == "flower_paving")
		"slab_warm", "slab_cool", "brick", "pebbles": _court_paving(model,kind)
		_:
			if kind.begins_with("corridor_junction_"):
				_junction_corridor(model,int(kind.get_slice("_",2)))
	craft.batch(model)
	var parts := []
	for item: MeshInstance3D in model.get_children():
		parts.append({"mesh": item.mesh, "material": item.material_override, "transform": item.transform})
	model.free()
	prototypes[kind] = parts
	return parts

func _quad(surface: SurfaceTool, a: Vector3, b: Vector3, c: Vector3, d: Vector3, ridge := Vector3.ZERO) -> void:
	for p: Vector3 in [a, b, c, a, c, d]:
		if ridge == Vector3.ZERO: surface.set_uv(Vector2(p.x + p.z, p.y))
		else: surface.set_uv(Vector2(p.dot(ridge) / .29, absf(p.dot(ridge.cross(Vector3.UP))) / .26))
		surface.add_vertex(p)

func _mesh_part(parent: Node3D, surface: SurfaceTool, material: Material) -> void:
	surface.generate_normals()
	surface.index()
	craft.mesh(parent, surface.commit(), Vector3.ZERO, material)

func _new_surface() -> SurfaceTool:
	var surface := SurfaceTool.new()
	surface.begin(Mesh.PRIMITIVE_TRIANGLES)
	return surface

# Horizontal slices leave the round opening empty. The inner return joins the
# two faces, so visitors see a stone-lined opening even from an oblique view.
func _moon_gate(parent: Node3D) -> void:
	var plaster := _new_surface()
	var trim := _new_surface()
	var radius := 1.18
	var center_y := .98
	var stone_radius := radius + .095
	var top := center_y + stone_radius
	var levels: Array[float] = [0.0, center_y + radius, top]
	for i in range(1, 36): levels.append(top * i / 36.0)
	levels.sort()
	for i in range(levels.size() - 1):
		var y0 := levels[i]
		var y1 := levels[i + 1]
		var hole0 := sqrt(maxf(0, radius * radius - pow(y0 - center_y, 2)))
		var hole1 := sqrt(maxf(0, radius * radius - pow(y1 - center_y, 2)))
		var stone0 := sqrt(maxf(0, stone_radius * stone_radius - pow(y0 - center_y, 2)))
		var stone1 := sqrt(maxf(0, stone_radius * stone_radius - pow(y1 - center_y, 2)))
		for side: float in [-1.0, 1.0]:
			_gate_face(plaster, side, y0, y1, stone0, stone1, 1.36, 1.36)
			_gate_face(trim, side, y0, y1, hole0, hole1, stone0, stone1)
			if y0 < center_y + radius:
				var a := Vector3(side * hole0, y0, side * .15)
				var b := Vector3(side * hole1, y1, side * .15)
				_quad(trim, a, a - Vector3.BACK * side * .30, b - Vector3.BACK * side * .30, b)
	_mesh_part(parent, plaster, craft.mat("eee9d9"))
	_mesh_part(parent, trim, craft.mat("77817b"))
	craft.box(parent, Vector3(0,(top + 2.35)*.5,0), Vector3(2.72,2.35-top,.30), craft.mat("eee9d9"))
	for side: float in [-1.0, 1.0]:
		craft.box(parent, Vector3(side * 1.34,top*.5,0), Vector3(.04,top,.30), craft.mat("eee9d9"))
	_wall_cap(parent, 2.75, 2.35)

func _gate_face(surface: SurfaceTool, side: float, y0: float, y1: float, inner0: float, inner1: float, outer0: float, outer1: float) -> void:
	for face: float in [-1.0, 1.0]:
		var a := Vector3(side*inner0,y0,face*.15)
		var b := Vector3(side*inner1,y1,face*.15)
		var c := Vector3(side*outer1,y1,face*.15)
		var d := Vector3(side*outer0,y0,face*.15)
		if face == side: _quad(surface, a,b,c,d)
		else: _quad(surface, d,c,b,a)

# A one-cell stone doorway where the next bay is a walk rather than a solid
# wall. Its jambs remain inside the gate cell, leaving the gallery clear.
func _brick_arch(parent: Node3D) -> void:
	var plaster := _new_surface()
	var brick := _new_surface()
	var spring := 1.48
	var aperture := .396
	var edge := .470
	var levels: Array[float] = [0.0,spring,spring+aperture,spring+edge,2.16]
	for i in range(1,14): levels.append(spring+edge*i/14.0)
	levels.sort()
	for i in range(levels.size()-1):
		var y0 := levels[i]
		var y1 := levels[i+1]
		var in0 := _arch_half_width(y0,spring,aperture)
		var in1 := _arch_half_width(y1,spring,aperture)
		var out0 := _arch_half_width(y0,spring,edge)
		var out1 := _arch_half_width(y1,spring,edge)
		for side: float in [-1.0,1.0]:
			_gate_face(plaster,side,y0,y1,out0,out1,.512,.512)
			_gate_face(brick,side,y0,y1,in0,in1,out0,out1)
			if y0<spring+aperture:
				var a := Vector3(side*in0,y0,side*.15)
				var b := Vector3(side*in1,y1,side*.15)
				_quad(brick,a,a-Vector3.BACK*side*.30,b-Vector3.BACK*side*.30,b)
	_mesh_part(parent,plaster,craft.mat("eee9d9"))
	_mesh_part(parent,brick,craft.mat("77817b"))
	for side: float in [-1.0,1.0]:
		craft.box(parent,Vector3(side*.501,1.08,0),Vector3(.022,2.16,.30),craft.mat("eee9d9"))
	_wall_cap(parent,1.024,2.16)

func _arch_half_width(y: float, spring: float, radius: float) -> float:
	return sqrt(maxf(0.0,radius*radius-pow(maxf(0.0,y-spring),2)))

func _wall_cap(parent: Node3D, width: float, y: float) -> void:
	var tile := craft.mat("485452")
	for side: float in [-1.0, 1.0]:
		var course := craft.box(parent, Vector3(0, y + .03, side * .13), Vector3(width, .095, .30), tile)
		course.rotation.x = .29 * side
	craft.box(parent, Vector3(0, y + .105, 0), Vector3(width + .035, .09, .085), craft.mat("66716b"))

func _screen_wall(parent: Node3D) -> void:
	var lime := craft.mat("eae5d6")
	var brick := craft.mat("7c847b")
	craft.box(parent, Vector3(0, .12, 0), Vector3(1, .24, .32), brick)
	craft.box(parent, Vector3(0, .41, 0), Vector3(1, .39, .25), lime)
	craft.box(parent, Vector3(0, 1.63, 0), Vector3(1, .48, .25), lime)
	for x: float in [-.42, .42]:
		craft.box(parent, Vector3(x, 1.0, 0), Vector3(.16, .79, .25), lime)
	for y: float in [.62, 1.38]: craft.box(parent, Vector3(0,y,0), Vector3(.72,.055,.29), brick)
	for sign_x: float in [-1.0, 1.0]:
		for sign_y: float in [-1.0, 1.0]:
			craft.beam(parent, Vector3(sign_x*.31,1.0,0), Vector3(0,1.0+sign_y*.34,0), .047, brick)
	_wall_cap(parent, 1.0, 1.87)

func _lime_wall(parent: Node3D, span := 1.0) -> void:
	craft.box(parent, Vector3(0,.94,0), Vector3(span,1.87,.25), craft.mat("eee9d9"))
	craft.box(parent, Vector3(0,.129,0), Vector3(span,.26,.31), craft.mat("7c847b"))
	_wall_cap(parent, span, 1.87)

func _begonia_wall(parent: Node3D) -> void:
	_screen_wall(parent)
	var brick := craft.mat("818984")
	# The lobed brick window keeps sight of the opposite courtyard between each arm.
	var frame := PackedVector2Array([Vector2(-.34,0),Vector2(-.21,.145),Vector2(-.19,.235),Vector2(0,.35),
		Vector2(.19,.235),Vector2(.21,.145),Vector2(.34,0),Vector2(.21,-.145),Vector2(.19,-.235),
		Vector2(0,-.35),Vector2(-.19,-.235),Vector2(-.21,-.145)])
	for i in range(frame.size()):
		var a := frame[i]
		var b := frame[(i+1)%frame.size()]
		craft.beam(parent, Vector3(a.x,1.0+a.y,.028), Vector3(b.x,1.0+b.y,.028), .061, brick)

func _stone_bank(parent: Node3D) -> void:
	var stone := craft.mat("9a9e8d")
	var coping := craft.mat("bec0ab")
	for i in range(4):
		var x := i*.235-.35
		craft.stone(parent, Vector3(x,.03,.485), Vector3(.26,.18,.27), stone, i)
		craft.box(parent, Vector3(x,.104,.42), Vector3(.222,.065,.24), coping)

func _bank_grasses(parent: Node3D) -> void:
	var sedge := craft.mat("758558")
	for i in range(6):
		var root := Vector3((float(i)-2.5)*.08,0,.09*cos(i*2.4))
		var tip := root+Vector3(.07*cos(i*2.2),.22+.06*(i%3),.09*sin(i*2.4))
		craft.rod(parent,root,tip,.016,.20,sedge,5)

func _paving(parent: Node3D, flower: bool) -> void:
	var slate := craft.mat("6d786e")
	var pale := craft.mat("c4bb9f")
	if not flower:
		for n in range(3):
			craft.box(parent, Vector3(0,.024,(n-1)*.277), Vector3(.89,.031,.265), pale if n%2 else slate)
		return
	craft.box(parent, Vector3(0,.026,0), Vector3(.91,.041,.91), slate)
	# Hai-tang flower paving in pebble and brick at a threshold, set flush with the lane.
	for i in range(4):
		var turn := Basis(Vector3.UP, i*PI*.5)
		for p: Vector3 in [Vector3(.25,.046,0),Vector3(.15,.046,.108),Vector3(.15,.046,-.108)]:
			craft.orb(parent, turn*p, Vector3(.16,.021,.115), pale)
		craft.box(parent, turn*Vector3(.413,.045,0), Vector3(.04,.016,.34) if i%2==0 else Vector3(.34,.016,.04), pale)
	craft.orb(parent, Vector3(0,.046,0), Vector3(.106,.026,.106), craft.mat("966857"))

func _court_paving(parent: Node3D, kind: String) -> void:
	craft.box(parent,Vector3(0,.01,0),Vector3(1,.038,1),craft.mat("81837c"))
	if kind in ["slab_warm","slab_cool"]:
		var stone := craft.mat("adb0a4" if kind=="slab_cool" else "b9b4a0")
		craft.box(parent,Vector3(0,.030,0),Vector3(.982,.019,.982),stone)
	elif kind=="brick":
		var stone := craft.mat("a9a598")
		for course in range(4):
			var z := (course+.5)*.25-.5
			for i in range(3 if course%2 else 2):
				var left := clampf((i-(.50 if course%2 else 0))*.50-.50,-.50,.5)
				var right := clampf(left+.50 if i>0 or course%2==0 else -.25,-.50,.50)
				if right-left>.02:
					craft.box(parent,Vector3((left+right)*.5,.030,z),Vector3(right-left-.012,.019,.234),stone)
	else:
		var pebble := craft.mat("bcb5a0")
		for r in range(4):
			for c in range(5):
				if (r+c)%2==0: continue
				var x := c*.19-.38+.032*sin(r+c)
				var z := r*.23-.35+.025*cos(r+c*2)
				craft.stone(parent,Vector3(x,.027,z),Vector3(.16,.031,.19),pebble,c+r)

func _straight_corridor(parent: Node3D) -> void:
	var wood := craft.mat("614a3c")
	var stone := craft.mat("abb1a2")
	_corridor_plinth(parent,.94)
	for z: float in [-.375,.375]:
		craft.box(parent,Vector3(0,CORRIDOR_EAVE-.09,z),Vector3(1.0,.15,.105),wood)
		_pavilion_column(parent,Vector3(0,0,z),CORRIDOR_EAVE)
		craft.box(parent,Vector3(0,.15,z),Vector3(.17,.09,.17),stone)
	_corridor_roof(parent,CORRIDOR_EAVE,1.0,.50)

func _corridor_plinth(parent: Node3D, depth: float) -> void:
	craft.box(parent,Vector3(0,.064,0),Vector3(1.001,.095,depth),craft.mat("abb1a2"))

func _walk_roof_level(lateral: float) -> float:
	return CORRIDOR_EAVE+CORRIDOR_RISE*pow(1.0-absf(lateral)*2.0,1.6)

# Both tiled slopes terminate on the same diagonal. Their openings use the
# same cross-section as the straight bays at the shared edge of the tile.
func _corner_corridor(parent: Node3D) -> void:
	var roof := _new_surface()
	var wood := craft.mat("614a3c")
	var ridge := craft.mat("4c5655")
	_corridor_plinth(parent,1.001)
	for foot: Vector3 in [Vector3(-.375,0,-.375),Vector3(.375,0,.375)]:
		_pavilion_column(parent,foot,CORRIDOR_EAVE)
	for forward: Vector3 in [Vector3.RIGHT,Vector3.BACK]:
		var lateral_axis := Vector3(forward.z,0,-forward.x)
		var side := -1.0 if forward == Vector3.RIGHT else 1.0
		for i in range(12):
			var a := float(i)/12.0-.5
			var b := float(i+1)/12.0-.5
			var inner_a := lateral_axis*a + forward*(a*side) + Vector3.UP*_walk_roof_level(a)
			var inner_b := lateral_axis*b + forward*(b*side) + Vector3.UP*_walk_roof_level(b)
			var outer_a := lateral_axis*a + forward*.5 + Vector3.UP*_walk_roof_level(a)
			var outer_b := lateral_axis*b + forward*.5 + Vector3.UP*_walk_roof_level(b)
			_quad(roof,inner_a,inner_b,outer_b,outer_a,forward)
		var eave := lateral_axis*(-side*.49)+Vector3.UP*(CORRIDOR_EAVE-.015)
		craft.beam(parent,eave-forward*.5,eave+forward*.5,.095,wood)
		var inner_beam := lateral_axis*(side*.375)+Vector3.UP*(CORRIDOR_EAVE-.09)
		craft.beam(parent,inner_beam+forward*.375,inner_beam+forward*.50,.105,wood)
		var outer_beam := lateral_axis*(-side*.375)+Vector3.UP*(CORRIDOR_EAVE-.09)
		craft.beam(parent,outer_beam-forward*.375,outer_beam+forward*.50,.105,wood)
		var peak := Vector3.UP*(CORRIDOR_EAVE+CORRIDOR_RISE+.02)
		craft.beam(parent,peak,peak+forward*.5,.09,ridge)
	_mesh_part(parent,roof,craft.painted.get_material("ink_roof"))

func _junction_corridor(parent: Node3D, mask: int) -> void:
	var roof := _new_surface()
	var wood := craft.mat("614a3c")
	var peak := Vector3.UP*(CORRIDOR_EAVE+CORRIDOR_RISE)
	_corridor_plinth(parent,1.001)
	for i in DIRECTIONS.size():
		var step: Vector2i = DIRECTIONS[i]
		var forward := Vector3(step.x,0,step.y)
		var side := Vector3(forward.z,0,-forward.x)
		var open := (mask & (1<<i)) != 0
		_pavilion_column(parent,(forward+side)*.375,CORRIDOR_EAVE)
		for j in range(12):
			var a := float(j)/12.0-.5
			var b := float(j+1)/12.0-.5
			var r := forward*.5+side*a+Vector3.UP*(_walk_roof_level(a) if open else CORRIDOR_EAVE)
			var s := forward*.5+side*b+Vector3.UP*(_walk_roof_level(b) if open else CORRIDOR_EAVE)
			for p: Vector3 in [peak,s,r]:
				roof.set_uv(Vector2(p.dot(forward)/.29,absf(p.dot(side))/.26))
				roof.add_vertex(p)
		if open: craft.beam(parent,peak+Vector3.UP*.02,peak+Vector3.UP*.02+forward*.50,.09,wood)
		else:
			var eave := forward*.49+Vector3.UP*(CORRIDOR_EAVE-.015)
			craft.beam(parent,eave-side*.5,eave+side*.5,.095,wood)
	_mesh_part(parent,roof,craft.painted.get_material("ink_roof"))

func _square_pavilion(parent: Node3D) -> void:
	var wood := craft.mat("614a3c")
	var limestone := craft.mat("abb1a2")
	var half := .98
	var side := .81
	var height := 2.14
	craft.box(parent, Vector3(0,.064,0), Vector3(half*2,.095,side*2+.20), limestone)
	for z: float in [-side, side]:
		craft.box(parent, Vector3(0,height-.09,z), Vector3(half*2,.15,.11), wood)
		for x: float in [-half+.08, half-.08]:
			craft.rod(parent, Vector3(x,.13,z), Vector3(x,height,z), .067, .88, wood)
			craft.box(parent, Vector3(x,.17,z), Vector3(.18,.15,.18), limestone)
			craft.beam(parent, Vector3(x,height-.39,z), Vector3(x-signf(x)*.28,height-.11,z), .067, wood)
		craft.box(parent, Vector3(0,.52,z), Vector3(half*1.83,.085,.13), wood)
		for i in range(-2,3): craft.box(parent, Vector3(i*.31,.34,z), Vector3(.045,.34,.045), wood)
	_pavilion_roof(parent, height)

func _half_pavilion(parent: Node3D) -> void:
	var wood := craft.mat("634b3c")
	var stone := craft.mat("a6aa99")
	var plaster := craft.mat("eee7d6")
	var height := 1.94
	craft.box(parent, Vector3(0,.059,0), Vector3(1.85,.105,1.48), stone)
	craft.box(parent, Vector3(0,1.028,-.57), Vector3(1.88,1.85,.14), plaster)
	craft.box(parent, Vector3(0,.34,-.42), Vector3(1.42,.17,.28), wood)
	for x: float in [-.79,.79]:
		_pavilion_column(parent, Vector3(x,0,.51), height)
		craft.beam(parent, Vector3(x,height-.25,.51), Vector3(x-signf(x)*.25,height-.09,.51), .07, wood)
	_corridor_roof(parent, height, 2.01)

func _water_hall(parent: Node3D) -> void:
	var wood := craft.mat("614a3c")
	var stone := craft.mat("adb1a2")
	var height := 1.92
	craft.box(parent, Vector3(0,.066,0), Vector3(2.05,.12,1.61), stone)
	for x: float in [-.84,.84]:
		for z: float in [-.61,.61]: _pavilion_column(parent, Vector3(x,0,z), height)
	for z: float in [-.61,.61]:
		craft.box(parent, Vector3(0,1.79,z), Vector3(1.88,.14,.115), wood)
		craft.box(parent, Vector3(0,.53,z), Vector3(1.51,.074,.16), wood)
		for x: float in [-.59,0,.59]: craft.box(parent, Vector3(x,.34,z), Vector3(.075,.34,.075), wood)
		var edge := _new_surface()
		for i in range(4):
			var a := float(i)/4.0
			var b := float(i+1)/4.0
			var p := _barrel_point(-1.14,a*signf(z),height)
			var q := _barrel_point(-1.14,b*signf(z),height)
			var span := Vector3.RIGHT*2.28
			if z>0: _quad(edge,p,p+span,q+span,q,Vector3.RIGHT)
			else: _quad(edge,q,q+span,p+span,p,Vector3.RIGHT)
		_mesh_part(parent,edge,craft.painted.get_material("ink_roof"))
		craft.box(parent, Vector3(0,height-.015,signf(z)*.88), Vector3(2.28,.091,.1), wood)

func _barrel_point(x: float, u: float, height: float) -> Vector3:
	return Vector3(x,height+.48*(1.0-u*u)+.09*pow(absf(x)/1.14,4),u*.89)

func _pavilion_column(parent: Node3D, foot: Vector3, height: float) -> void:
	craft.rod(parent,foot,foot+Vector3.UP*.145,.124,.92,craft.mat("afb2a0"),8)
	craft.rod(parent,foot+Vector3.UP*.14,foot+Vector3.UP*height,.071,.87,craft.mat("634b3c"),8)

func _hexagonal_pavilion(parent: Node3D) -> void:
	var roof := _new_surface()
	var wood := craft.mat("614a3c")
	var ridge := craft.mat("66716b")
	var paving := craft.mat("b5b6a5")
	var height := 2.18
	craft.rod(parent,Vector3.ZERO,Vector3.UP*.12,1.04,1,paving,6)
	for face in range(6):
		var left := Vector3(cos(face*TAU/6),0,sin(face*TAU/6))
		var right := Vector3(cos((face+1)*TAU/6),0,sin((face+1)*TAU/6))
		_pavilion_column(parent,left*.84,height)
		craft.beam(parent,left*.84+Vector3.UP*(height-.12),right*.84+Vector3.UP*(height-.12),.105,wood)
		if face not in [1,4]:
			craft.beam(parent,left*.79+Vector3.UP*.49,right*.79+Vector3.UP*.49,.102,wood)
		for row in range(6):
			var a := float(row)/6.0
			var b := float(row+1)/6.0
			var p := _hex_roof_point(a,left,height)
			var q := _hex_roof_point(a,right,height)
			var r := _hex_roof_point(b,right,height)
			var s := _hex_roof_point(b,left,height)
			var side := (right-left).normalized()
			_quad(roof,p,s,r.lerp(s,.5)-Vector3.UP*.17,p.lerp(q,.5)-Vector3.UP*.10,side)
			_quad(roof,p.lerp(q,.5)-Vector3.UP*.10,r.lerp(s,.5)-Vector3.UP*.17,r,q,side)
			craft.beam(parent,p,s,.069,ridge)
		craft.beam(parent,_hex_roof_point(1,left,height),_hex_roof_point(1,right,height),.071,ridge)
	_mesh_part(parent,roof,craft.painted.get_material("ink_roof"))
	craft.orb(parent,Vector3(0,height+1.10,0),Vector3(.19,.28,.19),ridge)

func _hex_roof_point(t: float, corner: Vector3, height: float) -> Vector3:
	return corner*lerpf(.024,1.22,t)+Vector3.UP*(height+1.06*pow(1.0-t,1.74)+.245*t*t)

func _corridor_roof(parent: Node3D, height: float, span := 1.014, half_width := .80) -> void:
	var tiles := _new_surface()
	var wood := craft.mat("564c41")
	for side: float in [-1.0, 1.0]:
		for row in range(6):
			var a := float(row)/6.0
			var b := float(row+1)/6.0
			var p := Vector3(-span*.5,height+CORRIDOR_RISE*pow(1.0-a,1.6),side*half_width*a)
			var q := Vector3(-span*.5,height+CORRIDOR_RISE*pow(1.0-b,1.6),side*half_width*b)
			var width := Vector3.RIGHT*span
			if side > 0: _quad(tiles, p,p+width,q+width,q,Vector3.RIGHT)
			else: _quad(tiles, q,q+width,p+width,p,Vector3.RIGHT)
		craft.box(parent, Vector3(0,height-.015,side*(half_width-.01)), Vector3(span,.095,.09), wood)
	_mesh_part(parent, tiles, craft.painted.get_material("ink_roof"))
	craft.box(parent, Vector3(0,height+.50,0), Vector3(span,.09,.12), craft.mat("4c5655"))

func _pavilion_roof(parent: Node3D, height: float) -> void:
	var tiles := _new_surface()
	var edge := craft.mat("626d68")
	for face in range(4):
		var turn := Basis(Vector3.UP, face*PI*.5)
		for row in range(6):
			var a := float(row)/6.0
			var b := float(row+1)/6.0
			for col in range(8):
				var left := float(col)/4.0-1.0
				var right := float(col+1)/4.0-1.0
				_quad(tiles, turn*_hip(a,left,height), turn*_hip(a,right,height), turn*_hip(b,right,height), turn*_hip(b,left,height), turn*Vector3.RIGHT)
			# The high tips silhouette each corner against the pond.
			craft.beam(parent, turn*_hip(a,1.0,height), turn*_hip(b,1.0,height), .089, edge)
		for col in range(8):
			craft.beam(parent, turn*_hip(1,float(col)/4.0-1,height), turn*_hip(1,float(col+1)/4.0-1,height), .076, edge)
	_mesh_part(parent, tiles, craft.painted.get_material("ink_roof"))
	craft.orb(parent, Vector3(0,height+1.06,0), Vector3(.22,.27,.22), edge)
	craft.rod(parent, Vector3(0,height+1.14,0), Vector3(0,height+1.37,0), .069,.09,edge)

func _hip(t: float, x: float, height: float) -> Vector3:
	var spread := lerpf(.036,1.29,t)
	return Vector3(x*spread,height+.97*pow(1.0-t,1.78)+.23*pow(absf(x)*t,3),spread)

func _stone_bridge(parent: Node3D) -> void:
	var ashlar := craft.mat("b9b9a6")
	var coping := craft.mat("d0cdb6")
	for i in range(3):
		craft.box(parent, Vector3((i-1)/3.0,.064,0), Vector3(.329,.094,1.14), ashlar)
	for z: float in [-.54,.54]:
		craft.box(parent, Vector3(0,.47,z), Vector3(1,.082,.10), coping)
		craft.box(parent, Vector3(0,.27,z), Vector3(1,.059,.07), ashlar)
		craft.box(parent, Vector3(0,.32,z), Vector3(.093,.46,.093), ashlar)
		craft.orb(parent, Vector3(0,.57,z), Vector3(.15,.15,.15), coping)

func _deck_height(x: float, half: float) -> float:
	var slope := x / half
	return .09+2.60*maxf(0.0,1.0-slope*slope)

func _arch_bridge(parent: Node3D, half: float, opening: float) -> void:
	var ashlar := craft.mat("9caaa1")
	var coping := craft.mat("c4c9b9")
	var joints := craft.mat("768681")
	var body := _new_surface()
	var rim := _new_surface()
	var width := .69
	var stations: Array[float] = [-half,-opening,opening,half]
	for i in range(1,28): stations.append(lerpf(-opening,opening,float(i)/28))
	stations.sort()
	for i in range(stations.size()-1):
		var x0 := stations[i]
		var x1 := stations[i+1]
		var y0 := _opening_height(x0,opening)
		var y1 := _opening_height(x1,opening)
		var top0 := _deck_height(x0,half)
		var top1 := _deck_height(x1,half)
		_quad(body,Vector3(x0,top0,-width),Vector3(x1,top1,-width),Vector3(x1,top1,width),Vector3(x0,top0,width))
		_quad(body,Vector3(x0,y0,width),Vector3(x1,y1,width),Vector3(x1,y1,-width),Vector3(x0,y0,-width))
		for side: float in [-1.0,1.0]:
			var a := Vector3(x0,y0,width*side)
			var b := Vector3(x1,y1,width*side)
			var c := Vector3(x1,top1,width*side)
			var d := Vector3(x0,top0,width*side)
			if side>0: _quad(body,a,d,c,b)
			else: _quad(body,b,c,d,a)
			if x0>=-opening and x1<=opening:
				a.z += .028*side
				b.z += .028*side
				var rise := Vector3.UP*.135
				if side>0: _quad(rim,a,a+rise,b+rise,b)
				else: _quad(rim,b,b+rise,a+rise,a)
			var rail := Vector3(0,.39,side*.06)
			craft.beam(parent,c+rail,d+rail,.095,coping)
		if i%2==0:
			var at := (x0+x1)*.5
			var top := _deck_height(at,half)
			craft.beam(parent,Vector3(at,top+.009,-width),Vector3(at,top+.009,width),.034,joints)
	for i in range(9):
		var x := lerpf(-half+.12,half-.12,float(i)/8)
		var y := _deck_height(x,half)
		for side: float in [-1.0,1.0]:
			var foot := Vector3(x,y,side*(width+.06))
			craft.box(parent,foot+Vector3.UP*.18,Vector3(.11,.39,.13),ashlar)
			craft.rod(parent,foot+Vector3.UP*.408,foot+Vector3.UP*.487,.081,.78,coping,8)
	_mesh_part(parent,body,ashlar)
	_mesh_part(parent,rim,coping)
	craft.batch(parent)

func _opening_height(x: float, half: float) -> float:
	return 2.30*sqrt(maxf(0.0,1.0-pow(x/half,2)))

func _rockery(parent: Node3D) -> void:
	var pale := craft.mat("9ba497")
	var dark := craft.mat("697b73")
	# Two uneven uprights and a cap leave a through-hole in the scholar's rock.
	craft.stone(parent, Vector3(0,.14,0), Vector3(1.20,.32,.92), dark, 3)
	craft.stone(parent, Vector3(-.29,.49,.03), Vector3(.49,.87,.49), pale, 1)
	craft.stone(parent, Vector3(.25,.44,-.08), Vector3(.42,.81,.51), dark, 4)
	var cap := craft.stone(parent, Vector3(-.025,.90,-.02), Vector3(1.06,.48,.57), pale, 3)
	cap.rotation.z = .19
	var peak := craft.stone(parent, Vector3(.22,1.22,-.02), Vector3(.48,.81,.41), pale, 2)
	peak.rotation.z = -.22
	craft.stone(parent, Vector3(-.42,.20,.26), Vector3(.48,.29,.46), craft.mat("78876b"), 0)

func _bamboo(parent: Node3D) -> void:
	var stem := craft.mat("778c59")
	var joint := craft.mat("a3a779")
	var leaves := _new_surface()
	for i in range(5):
		var angle := i * 2.4
		var foot := Vector3(cos(angle)*.28,.03,sin(angle)*.27)
		var top := foot + Vector3(cos(angle)*.17,1.56+fmod(i*.53,.95),sin(angle)*.15)
		craft.rod(parent,foot,top,.036,.58,stem,7)
		for j in range(1,6):
			var node := foot.lerp(top,j/6.0)
			craft.rod(parent,node,node+Vector3.UP*.025,.036,.92,joint,7)
			if j < 3: continue
			var az := angle+j*2.6
			var branch := Vector3(cos(az)*.32,.16,sin(az)*.32)
			craft.beam(parent,node,node+branch,.025,stem)
			for k in range(3):
				var base := node + branch*(.52+k*.19)
				var leaf_angle := az+(k-1)*.85
				var along := Vector3(cos(leaf_angle)*.32,.018-.05*k,sin(leaf_angle)*.32)
				var blade := Vector3(-along.z,.052,along.x)*.17
				var middle := base + along*.45 + Vector3.UP*.04
				_quad(leaves,base,middle+blade,base+along,middle-blade)
				_quad(leaves,base,middle-blade,base+along,middle+blade)
	_mesh_part(parent, leaves, craft.mat("4e745b"))

func _pine(parent: Node3D) -> void:
	var bark := craft.mat("655145")
	var dark := craft.mat("46654f")
	var light := craft.mat("597756")
	var lower := Vector3(-.13,.77,.12)
	var bend := Vector3(.23,1.36,-.09)
	var top := Vector3(.01,1.95,.05)
	craft.rod(parent,Vector3.ZERO,lower,.12,.76,bark,8)
	craft.rod(parent,lower,bend,.09,.82,bark,8)
	craft.rod(parent,bend,top,.065,.69,bark,8)
	for branch: Array in [[lower,Vector3(-.75,1.18,.19),.65],[bend,Vector3(.8,1.56,-.15),.69],
		[bend,Vector3(-.55,1.69,-.35),.57],[top,Vector3(.04,2.12,.05),.61]]:
		var end: Vector3 = branch[1]
		var spread: float = branch[2]
		craft.rod(parent,branch[0],end,.062,.41,bark,8)
		craft.orb(parent,end,Vector3(spread*1.7,.24,spread*1.24),dark)
		craft.orb(parent,end+Vector3(.16,.10,-.10),Vector3(spread*1.31,.19,spread),light)

func _willow(parent: Node3D) -> void:
	var bark := craft.mat("665b47")
	var branch := Vector3(.04,1.38,0)
	var crown := Vector3(-.17,1.96,0)
	craft.rod(parent,Vector3.ZERO,branch,.115,.73,bark,8)
	craft.rod(parent,branch,crown,.082,.58,bark,8)
	for i in range(8):
		var angle := TAU*i/8.0
		var rim := Vector3(cos(angle)*.66,.15 + .11*cos(i*2.3),sin(angle)*.61)
		var top := crown+rim
		craft.rod(parent,crown,top,.041,.45,bark,6)
		for k in range(3):
			var delta := Vector3(cos(angle+k*.85),0,sin(angle+k*.85))*.13
			var leaf := craft.orb(parent,top+delta-Vector3.UP*(.31+.12*k),Vector3(.29,.92+.16*k,.24),
				craft.mat("658256" if (k+i)%3 else "77955e"))
			leaf.rotation.z = cos(angle)*.22

func _plum(parent: Node3D) -> void:
	var bark := craft.mat("635147")
	var wood := Vector3(-.09,.75,.08)
	var fork := Vector3(.23,1.28,0)
	craft.rod(parent,Vector3.ZERO,wood,.12,.70,bark,8)
	craft.rod(parent,wood,fork,.083,.67,bark,8)
	var rose := craft.mat("ae7577")
	var pale := craft.mat("d1a6a0")
	for i in range(6):
		var angle := 1.64+i*2.38
		var stem := wood if i%3==0 else fork
		var middle := stem+Vector3(cos(angle)*.48,.26+float(i%4)*.09,sin(angle)*.49)
		var end := middle+Vector3(cos(angle+.6)*.28,.17,sin(angle+.6)*.23)
		craft.rod(parent,stem,middle,.048,.69,bark,7)
		craft.rod(parent,middle,end,.033,.24,bark,7)
		for n in range(5):
			var a := angle+n*2.4
			var p := middle.lerp(end,float(n)/5.0)+Vector3(cos(a)*.118,.10,sin(a)*.118)
			craft.orb(parent,p,Vector3(.204,.146,.188),pale if n%3 else rose)

func _wisteria(parent: Node3D) -> void:
	var wood := craft.mat("685142")
	var rope := craft.mat("7c6b50")
	var purple := craft.mat("827891")
	var pale := craft.mat("a798ae")
	var green := craft.mat("65805b")
	for x: float in [-.55,.55]:
		for z: float in [-.41,.41]:
			craft.rod(parent, Vector3(x,0,z), Vector3(x,.15,z),.098,.89,craft.mat("9ca092"),8)
			craft.box(parent, Vector3(x,.95,z),Vector3(.09,1.65,.09),wood)
		craft.box(parent,Vector3(x,1.79,0),Vector3(.086,.075,1.14),wood)
	for z: float in [-.43,-.14,.14,.43]: craft.box(parent,Vector3(0,1.84,z),Vector3(1.35,.057,.059),wood)
	var trunk := Vector3(-.51,.63,-.35)
	craft.rod(parent,Vector3(-.59,0,-.39),trunk,.064,.78,rope)
	craft.rod(parent,trunk,Vector3(-.36,1.82,-.33),.051,.55,rope)
	for i in range(8):
		var x := (float(i)-3.5)*.143
		var z := .25*cos(i*2.4)
		craft.orb(parent,Vector3(x,1.83,z),Vector3(.38,.19,.49),green)
		for j in range(3):
			craft.orb(parent,Vector3(x+.032*j,1.69-.12*j,z),Vector3(.19-.035*j,.17,.15),
				purple if j<2 else pale)

func _osmanthus(parent: Node3D) -> void:
	var bark := craft.mat("635345")
	var green := craft.mat("596d4b")
	var leaves := craft.mat("6c8058")
	var buds := craft.mat("c1ad72")
	craft.rod(parent,Vector3.ZERO,Vector3(-.08,1.36,0),.093,.5,bark,8)
	for i in range(7):
		var angle := i*2.4
		var p := Vector3(cos(angle)*.48,1.30+.12*(i%4),sin(angle)*.42)
		craft.rod(parent,Vector3(0,.89,0),p,.055,.35,bark,7)
		craft.orb(parent,p,Vector3(.74,.58,.67),green if i%3 else leaves)
		for j in range(3):
			var az := angle+j*.71
			craft.orb(parent,p+Vector3(cos(az)*.30,.13+j*.045,sin(az)*.26),Vector3(.091,.071,.091),buds)

func _lotus(parent: Node3D) -> void:
	var stem := craft.mat("6d8b6a")
	var inner := craft.mat("edc3ba")
	var outer := craft.mat("cc9999")
	for i in range(3):
		var angle := i*2.39
		var base := Vector3(cos(angle)*.28,.025,sin(angle)*.29)
		var top := base+Vector3(.01,.23+i*.03,.03)
		craft.rod(parent,base,top,.014,.8,stem,6)
		for j in range(6):
			var a := j*TAU/6.0
			craft.orb(parent,top+Vector3(cos(a)*.05,.025,sin(a)*.05),Vector3(.082,.1,.082),outer)
		craft.orb(parent,top+Vector3.UP*.07,Vector3(.084,.09,.084),inner)

func _reed(parent: Node3D) -> void:
	var reed := craft.mat("82915c")
	var seed := craft.mat("ad9765")
	for i in range(10):
		var angle := i*2.4
		var foot := Vector3(cos(angle)*.31,.015,sin(angle)*.28)
		var top := foot+Vector3(cos(angle)*.17,.73+fmod(i*.43,.54),sin(angle)*.16)
		craft.rod(parent,foot,top,.016,.74,reed,6)
		craft.orb(parent,top,Vector3(.055,.21,.051),seed)
		if i%2 == 0:
			craft.rod(parent,foot.lerp(top,.40),foot+Vector3(cos(angle+.7)*.37,.71,sin(angle+.7)*.39),.022,.14,reed,6)

# A small ornamental planting at the actual water edge of each pavilion.
func _lily_pads(parent: Node3D) -> void:
	var green := _new_surface()
	for i in range(7):
		var angle := i * 2.4
		var center := Vector3(cos(angle)*sqrt(float(i))*.13,.032+i*.0005,sin(angle)*sqrt(float(i))*.14)
		var radius := .092+i*.008
		for j in range(11):
			var a := angle+j*TAU/12.0
			var b := a+TAU/12.0
			for p: Vector3 in [center,center+Vector3(cos(a)*radius,0,sin(a)*radius),center+Vector3(cos(b)*radius,0,sin(b)*radius)]:
				green.set_uv(Vector2(p.x,p.z))
				green.add_vertex(p)
	_mesh_part(parent,green,craft.mat("6c9173"))
	craft.orb(parent, Vector3(.05,.089,-.02), Vector3(.092,.10,.086), craft.mat("e2caba"))
