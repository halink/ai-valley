extends RefCounted

const Craft = preload("res://valley_craft.gd")
const Houses = preload("res://suzhou_houses.gd")
const Art = preload("res://valley_interface_style.gd")
const FACES := {"north":Vector3.FORWARD,"south":Vector3.BACK,"east":Vector3.RIGHT,"west":Vector3.LEFT}

var craft: Craft
var houses: Houses
var plaster: Material
var brick: Material
var sill: Material
var wood: Material
var inner_wood: Material

func _init(palette: Craft) -> void:
	craft = palette
	houses = Houses.new(craft)
	plaster = craft.mat("eae7d8")
	brick = craft.mat("777d76")
	sill = craft.mat("aeb1a0")
	wood = craft.mat("5d4a3e")
	inner_wood = craft.mat("7b624c")

func build(parent: Node3D, ranges: Array) -> void:
	for range_data: Dictionary in ranges:
		var bounds: Dictionary = range_data.bounds
		var normal: Vector3 = FACES[range_data.facing]
		var tangent := Vector3.UP.cross(normal)
		var facing_north_south := normal.z != 0
		var width := float(bounds.width if facing_north_south else bounds.height)
		var depth := float(bounds.height if facing_north_south else bounds.width)
		var center := Vector3(bounds.x+(bounds.width-1)*.5,0,bounds.y+(bounds.height-1)*.5)
		var door := Vector3(range_data.door.x,0,range_data.door.y)
		var node := Node3D.new()
		node.position = center
		node.basis = Basis(tangent,Vector3.UP,normal)
		node.set_meta("garden_range",range_data.name)
		parent.add_child(node)
		if range_data.form == "gatehouse":
			var lane := Vector2(INF,-INF)
			for at: Dictionary in range_data.get("passage",[]):
				var x := (Vector3(at.x,0,at.y)-center).dot(tangent)
				lane.x = minf(lane.x,x-.5)
				lane.y = maxf(lane.y,x+.5)
			if lane.x < lane.y: _gatehouse(node,width,depth,lane,str(range_data.name))
			else: _wing(node,width,depth,(door-center).dot(tangent),false,str(range_data.name))
		elif range_data.form == "waterside":
			_water_room(node,width,depth,(door-center).dot(tangent),str(range_data.name))
		else:
			_wing(node,width,depth,(door-center).dot(tangent),range_data.form=="studio",str(range_data.name))
		craft.batch(node)

func _base(node: Node3D, width: float, depth: float, height: float) -> void:
	craft.box(node,Vector3(0,height*.5,0),Vector3(width,height,depth),brick)
	craft.box(node,Vector3(0,height+.027,0),Vector3(width,.054,depth),sill)

func _wall(node: Node3D, x: float, z: float, width: float, depth: float, eave: float) -> void:
	if width <= .01 or depth <= .01: return
	var skirt := minf(.43,eave*.30)
	craft.box(node,Vector3(x,skirt*.5,z),Vector3(width,skirt,depth),brick)
	craft.box(node,Vector3(x,(eave+skirt)*.5,z),Vector3(width,eave-skirt,depth),plaster)

func _gatehouse(node: Node3D, width: float, depth: float, lane: Vector2, title: String) -> void:
	var hx := width*.5
	var hz := depth*.5
	var eave := 2.48
	var center := (lane.x+lane.y)*.5
	var opening := lane.y-lane.x
	_base(node,width,depth,.035)
	for steps: Vector2 in [Vector2(-hx,lane.x),Vector2(lane.y,hx)]:
		var span := steps.y-steps.x
		if span <= .01: continue
		var x := (steps.x+steps.y)*.5
		_wall(node,x,0,span,depth,eave)
		for z: float in [-hz,hz]:
			_wall_panel(node,Vector3(x,1.34,z),minf(span*.72,1.34),.77,signf(z))
	for z: float in [-hz,hz]:
		craft.box(node,Vector3(center,eave-.095,z),Vector3(opening,.15,.16),wood)
		craft.box(node,Vector3(center,2.20,z+signf(z)*.014),Vector3(opening,.23,.13),brick)
		craft.box(node,Vector3(center,2.34,z+signf(z)*.038),Vector3(opening+.21,.094,.167),sill)
		for x: float in [lane.x-.085,lane.y+.085]:
			if absf(x)+.045 > hx: continue
			craft.box(node,Vector3(x,1.12,z+signf(z)*.014),Vector3(.099,2.15,.17),brick)
			craft.box(node,Vector3(x,.20,z),Vector3(.16,.34,.24),sill)
		# Only the floor and lintel cross the signed opening, leaving the
		# advertised one- or two-cell passage and its approach open.
		craft.box(node,Vector3(center,.08,z-signf(z)*.13),Vector3(opening,.043,.255),sill)
	houses.court_roof(node,width,depth,eave,.73,false)
	_nameboard(node,title,Vector3(center,2.34,hz+.132),minf(1.55,opening+.15))

func _wing(node: Node3D, width: float, depth: float, entrance: float, studio: bool, title: String) -> void:
	var hx := width*.5
	var hz := depth*.5
	var eave := 2.55 if studio else 2.18
	var front := hz-(minf(.41,depth*.21) if studio else .04)
	var opening := minf(1.24 if studio else .86,width*.62)
	var door_x := clampf(entrance,-hx+opening*.5,hx-opening*.5)
	var door_h := 1.88 if studio else 1.62
	_base(node,width,depth,.12 if studio else .075)
	# The rear house face occupies the courtyard boundary. The softer
	# timber front, opening and veranda all face the authored court door.
	_wall(node,0,-hz+.075,width,.15,eave)
	for side: float in [-1.0,1.0]:
		_wall(node,side*(hx-.077),(front-hz)*.5,.155,front+hz,eave)
	for span: Vector2 in [Vector2(-hx,door_x-opening*.5),Vector2(door_x+opening*.5,hx)]:
		var run := span.y-span.x
		if run <= .01: continue
		var x := (span.x+span.y)*.5
		_wall(node,x,front-.065,run,.13,eave)
		var count := maxi(1,roundi(run/1.39))
		var bay := run/count
		for i in range(count):
			_wall_panel(node,Vector3(span.x+(i+.5)*bay,1.37,front),minf(bay*.70,.98),1.02 if studio else .69,1)
	_main_opening(node,door_x,front,opening,door_h)
	craft.box(node,Vector3(door_x,(door_h+eave+.12)*.5,front-.062),
		Vector3(opening,eave-(door_h+.12),.125),plaster)
	if studio:
		for x: float in [-hx+.14,hx-.14]:
			if absf(x-door_x)>opening*.5+.14: _column(node,Vector3(x,0,hz-.14),eave)
		craft.box(node,Vector3(0,eave-.095,hz-.14),Vector3(width,.15,.128),wood)
		_nameboard(node,title,Vector3(door_x,door_h+.34,front+.115),minf(opening+.22,1.6))
	houses.court_roof(node,width,depth,eave,.63 if studio else .56,false)

func _water_room(node: Node3D, width: float, depth: float, entrance: float, title: String) -> void:
	var hx := width*.5
	var hz := depth*.5
	var eave := 2.25
	var x0 := clampf(entrance,-hx+.38,hx-.38)
	_base(node,width,depth,.21)
	for x: float in [-hx+.14,hx-.14]:
		for z: float in [-hz+.16,hz-.16]: _column(node,Vector3(x,.21,z),eave-.18)
	for z: float in [-hz+.16,hz-.16]:
		craft.box(node,Vector3(0,eave-.12,z),Vector3(width,.17,.127),wood)
		if z<0:
			_rail(node,-hx+.16,hx-.16,z)
		else:
			_rail(node,-hx+.16,x0-.43,z)
			_rail(node,x0+.43,hx-.16,z)
	craft.box(node,Vector3(0,.65,-hz+.25),Vector3(maxf(.4,width-.42),.09,.31),inner_wood)
	_nameboard(node,title,Vector3(x0,1.99,hz-.015),minf(width*.64,1.5))
	houses.court_roof(node,width,depth,eave,.72,width>=3.5 and depth>=2.5)

func _main_opening(node: Node3D, x: float, z: float, wide: float, tall: float) -> void:
	var foot := .13
	var leaf := wide*.5
	craft.box(node,Vector3(x,foot+tall*.5,z+.013),Vector3(wide,tall,.087),wood)
	for side: float in [-1.0,1.0]:
		var center := x+side*leaf*.5
		craft.box(node,Vector3(center,foot+tall*.26,z+.061),Vector3(leaf*.86,tall*.48,.083),inner_wood)
		houses.window(node,Vector3(center,foot+tall*.71,z+.06),leaf*.80,tall*.45,"straight",houses.paper)
		craft.box(node,Vector3(x+side*(wide*.5+.03),foot+tall*.5,z+.049),Vector3(.083,tall,.13),brick)
	craft.box(node,Vector3(x,foot+tall+.04,z+.049),Vector3(wide+.10,.108,.139),brick)

func _wall_panel(node: Node3D, center: Vector3, width: float, height: float, side: float) -> void:
	if width < .35: return
	var frame := Node3D.new()
	frame.position = center
	frame.rotation.y = PI if side<0 else 0.0
	node.add_child(frame)
	craft.box(frame,Vector3(0,0,.021),Vector3(width+.14,height+.14,.068),brick)
	houses.window(frame,Vector3(0,0,.048),width,height,"brocade",houses.paper)
	craft.batch(frame)

func _column(node: Node3D, at: Vector3, height: float) -> void:
	craft.rod(node,at,at+Vector3.UP*.17,.104,.80,sill,8)
	craft.rod(node,at+Vector3.UP*.15,at+Vector3.UP*height,.067,.89,wood,8)

func _rail(node: Node3D, start: float, finish: float, z: float) -> void:
	var span := finish-start
	if span < .20: return
	craft.box(node,Vector3((start+finish)*.5,.65,z),Vector3(span,.081,.090),wood)
	var bars := maxi(2,ceili(span/.41))
	for i in range(bars):
		var x := lerpf(start,finish,float(i)/(bars-1))
		craft.box(node,Vector3(x,.42,z),Vector3(.057,.37,.057),inner_wood)

func _nameboard(node: Node3D, title: String, at: Vector3, width: float) -> void:
	craft.box(node,at,Vector3(width,.22,.056),wood)
	var ink := Label3D.new()
	ink.text = title
	ink.font = Art.hand()
	ink.font_size = 52
	ink.pixel_size = minf(.155,width*.84/maxi(1,title.length()))/52.0
	ink.position = at+Vector3.BACK*.037
	ink.modulate = Color("dccfb2")
	ink.outline_size = 0
	ink.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	node.add_child(ink)
