extends RefCounted

const Craft = preload("res://valley_craft.gd")
const Art = preload("res://valley_interface_style.gd")
const GABLE_ROWS := 3
const ROOF_ROWS := 7
const TEMPLE_ID := "valley-spirit-shrine"

var craft: Craft
var lacquer: Material
var dark_wood: Material
var mineral_green: Material
var gold: Material
var granite: Material
var silver_stone: Material
var ridge: Material
var tiles: Material

func _init(palette: Craft) -> void:
	craft = palette
	lacquer = craft.mat("993f32")
	dark_wood = craft.mat("533e37")
	mineral_green = craft.mat("526f68")
	gold = craft.mat("c4a46c")
	granite = craft.mat("8c9188")
	silver_stone = craft.mat("c4c5b4")
	ridge = craft.mat("68726e")
	tiles = craft.painted.get_material("ink_roof")

func build(parent: Node3D, site: Dictionary) -> void:
	var hall: Dictionary = site.hall
	var gate: Dictionary = site.gate
	var landing: Dictionary = site.altar
	var nameplate := str(site.name)
	var group := Node3D.new()
	group.name = "ValleySpiritTemple"
	group.set_meta("shrine_id", TEMPLE_ID)
	parent.add_child(group)

	var house := Node3D.new()
	house.name = "MainSanctuary"
	house.position = Vector3(hall.x+(hall.width-1)*.5, 0, hall.y+(hall.height-1)*.5)
	group.add_child(house)
	# Model units are real tiles. All heavy masonry and stairs stay within the
	# blocked hall footprint, leaving the separate altar and courtyard at grade.
	house.scale = Vector3(float(hall.width)/19.0, 1, float(hall.height)/10.0)
	_sanctuary(house, nameplate)
	craft.batch(house)

	# The main axis reaches the first tread from the registered standing tile.
	var approach := _entrance_part(group, "ForecourtLanding")
	approach.position = Vector3(landing.x, 0, landing.y)
	for i in range(3):
		craft.box(approach, Vector3(0,.024,-1.28+i*.60), Vector3(3.14,.047,.584), silver_stone)
	craft.batch(approach)

	var portal := Node3D.new()
	portal.name = "CeremonialGate"
	portal.position = Vector3(gate.x, 0, gate.y)
	group.add_child(portal)
	_gate(portal, nameplate)
	craft.batch(portal)

func _entrance_part(parent: Node3D, part_name: String) -> Node3D:
	var part := Node3D.new()
	part.name = part_name
	part.set_meta("temple_entry_id", TEMPLE_ID)
	parent.add_child(part)
	return part

func _sanctuary(house: Node3D, title: String) -> void:
	var limestone := craft.mat("b1b4a5")
	var plaster := craft.mat("e5e0d0")
	# A deep terrace, its moulded base and seven broad stone treads.
	for level: Array in [[.11,.22,18.8,7.65],[.57,.78,18.40,7.42],[1.03,.15,18.61,7.55],[1.15,.12,18.85,7.66]]:
		craft.box(house, Vector3(0,level[0],-1.16), Vector3(level[2],level[1],level[3]), silver_stone if level[0] > .95 else granite)
	var stair := _entrance_part(house, "SanctuaryStairs")
	for i in range(7):
		var y := .173*(i+1)
		var z := 4.76-i*.325
		craft.box(stair, Vector3(0,y*.5,z), Vector3(6.65,y,.36), limestone if i%2 else silver_stone)
	craft.batch(stair)
	for x: float in [-3.46,3.46]:
		craft.beam(house, Vector3(x,.31,4.83), Vector3(x,1.36,2.70), .31, granite)
	for side: float in [-1.0,1.0]:
		_balustrade(house, Vector3(side*3.60,1.21,2.52), Vector3(side*9.06,1.21,2.52), 5)
		_balustrade(house, Vector3(side*9.05,1.21,2.45), Vector3(side*9.05,1.21,-4.70), 6)
	# The inner five-bay chamber sits behind a deep, open front colonnade.
	for side: float in [-1.0,1.0]:
		craft.box(house, Vector3(side*4.25,2.77,-1.57), Vector3(6.10,3.05,4.0), plaster)
	craft.box(house, Vector3(0,2.77,-3.47), Vector3(2.42,3.05,.22), craft.mat("8d7157"))
	for x: float in [-7.27,7.27]:
		for z: float in [-3.52,-1.55,.39]:
			craft.box(house, Vector3(x,2.75,z), Vector3(.14,3.08,.16), lacquer)
	for side: float in [-1.0,1.0]:
		craft.box(house, Vector3(side*4.24,1.48,.46), Vector3(6.12,.44,.12), dark_wood)
	for bay: int in [-2,-1,1,2]: _facade_bay(house, bay*2.77, .52)
	_sanctuary_door(house)
	for x: float in [-7.78,-4.68,-1.56,1.56,4.68,7.78]:
		for z: float in [-4.05,1.92]:
			_column(house, Vector3(x,1.21,z), 3.28, .20)
			_bracket(house, Vector3(x,4.36,z), 1.0)
	for z: float in [-4.06,1.93]:
		craft.box(house, Vector3(0,4.43,z), Vector3(16.0,.29,.23), dark_wood)
		craft.box(house, Vector3(0,4.52,z+.015), Vector3(16.12,.066,.26), mineral_green)
	# The upper storey's ribbon of pale clerestory panels makes the two eaves
	# distinct even when the camera is high over the courtyard.
	craft.box(house, Vector3(0,5.60,-1.02), Vector3(12.78,1.45,3.65), plaster)
	for z: float in [-2.87,.81]:
		for i in range(-5,6):
			var x := i*1.22
			craft.box(house, Vector3(x,5.78,z), Vector3(.115,1.03,.075), lacquer)
			if i<5: craft.box(house, Vector3(x+.61,5.85,z), Vector3(.91,.42,.065), mineral_green)
		craft.box(house, Vector3(0,6.23,z), Vector3(13.03,.20,.16), dark_wood)
	_roof(house, -1.04, 9.22, 3.76, 4.77, 1.31, 5.82, .40)
	_roof(house, -1.04, 7.67, 2.90, 6.54, 2.08, 4.94, .47, true)
	_tablet(house, title, Vector3(0,4.06,2.13), 2.70, .66)
	for x: float in [-4.04,4.04]: _lantern(house, Vector3(x,3.77,1.94))

func _facade_bay(house: Node3D, x: float, z: float) -> void:
	var panel := craft.mat("b7a78a")
	craft.box(house, Vector3(x,2.61,z), Vector3(2.43,2.50,.105), dark_wood)
	for sign_x: float in [-1.0,1.0]:
		var cx := x+sign_x*.59
		craft.box(house, Vector3(cx,2.02,z+.066), Vector3(.99,.92,.07), lacquer)
		craft.box(house, Vector3(cx,3.04,z+.066), Vector3(.99,1.01,.07), panel)
		for bar in range(-1,2):
			craft.box(house, Vector3(cx+bar*.26,3.03,z+.113), Vector3(.049,1.06,.06), dark_wood)
		for y: float in [2.66,3.03,3.43]:
			craft.box(house, Vector3(cx,y,z+.113), Vector3(1.01,.051,.06), dark_wood)

func _sanctuary_door(house: Node3D) -> void:
	var doorway := _entrance_part(house, "SanctuaryDoor")
	var pearl := craft.mat("ad9470")
	# Expose the centre bay at the top of the stone stair, with both wooden leaves swung inward.
	craft.box(doorway,Vector3(0,1.27,.78),Vector3(2.52,.11,.67),silver_stone)
	craft.box(doorway,Vector3(0,4.04,.49),Vector3(2.55,.31,.61),dark_wood)
	craft.box(doorway,Vector3(0,3.85,.77),Vector3(2.46,.095,.13),lacquer)
	for side: float in [-1.0,1.0]:
		craft.box(doorway,Vector3(side*1.19,2.59,.52),Vector3(.18,2.75,.39),dark_wood)
		craft.box(doorway,Vector3(side*1.105,2.63,.73),Vector3(.072,2.59,.12),lacquer)
		var leaf := Node3D.new()
		leaf.position = Vector3(side*1.08,1.33,.59)
		leaf.rotation.y = -side*1.20
		doorway.add_child(leaf)
		var center := -side*.55
		craft.box(leaf,Vector3(center,.53,0),Vector3(1.07,1.04,.11),lacquer)
		for x: float in [0.08,.37,.73,1.05]:
			craft.box(leaf,Vector3(-side*x,1.75,0),Vector3(.065,1.36,.085),dark_wood)
		for y: float in [1.09,1.54,1.97,2.38]:
			craft.box(leaf,Vector3(center,y,0),Vector3(1.10,.075,.09),lacquer)
		craft.orb(leaf,Vector3(-side*.92,1.04,.075),Vector3(.095,.12,.09),pearl)
		craft.batch(leaf)
	craft.batch(doorway)

func _column(node: Node3D, foot: Vector3, height: float, radius: float) -> void:
	craft.rod(node,foot,foot+Vector3.UP*.23,radius*1.63,.93,granite,12)
	craft.rod(node,foot+Vector3.UP*.19,foot+Vector3.UP*.31,radius*1.28,1.14,silver_stone,12)
	craft.rod(node,foot+Vector3.UP*.29,foot+Vector3.UP*height,radius, .89,lacquer,12)
	craft.rod(node,foot+Vector3.UP*(height-.17),foot+Vector3.UP*(height-.055),radius*1.16,1.05,dark_wood,12)

func _bracket(node: Node3D, at: Vector3, spread: float) -> void:
	for sign_x: float in [-1.0,1.0]:
		var outer := Vector3(sign_x*.51*spread,.22,.16)
		craft.beam(node, at+Vector3(0,-.19,0), at+outer, .146, mineral_green)
		craft.box(node, at+outer, Vector3(.25,.16,.32), dark_wood)
	craft.box(node, at+Vector3(0,.16,0), Vector3(1.24*spread,.10,.28), lacquer)

func _balustrade(node: Node3D, a: Vector3, b: Vector3, bays: int) -> void:
	for i in range(bays+1):
		var foot := a.lerp(b,float(i)/bays)
		craft.box(node, foot+Vector3.UP*.33, Vector3(.16,.65,.16), silver_stone)
		craft.stone(node, foot+Vector3.UP*.70, Vector3(.26,.21,.26), silver_stone,i)
	craft.beam(node, a+Vector3.UP*.54, b+Vector3.UP*.54, .115, silver_stone)
	craft.beam(node, a+Vector3.UP*.20, b+Vector3.UP*.20, .093, granite)

func _lantern(node: Node3D, center: Vector3) -> void:
	craft.rod(node,center+Vector3.UP*.29,center+Vector3.UP*.57,.022,1,gold)
	craft.orb(node,center,Vector3(.38,.53,.38),craft.mat("c78957"))
	for dy: float in [-.235,.235]:
		craft.rod(node,center+Vector3.UP*dy,center+Vector3.UP*(dy+.035),.138,.92,dark_wood)
	craft.beam(node,center-Vector3.UP*.27,center-Vector3.UP*.50,.039,lacquer)

func _tablet(node: Node3D, title: String, center: Vector3, width: float, height: float) -> void:
	craft.box(node,center,Vector3(width,height,.105),gold)
	craft.box(node,center+Vector3.BACK*.062,Vector3(width-.09,height-.09,.08),craft.mat("384c49"))
	var text := Label3D.new()
	text.font = Art.hand()
	text.font_size = 96
	text.outline_size = 0
	text.pixel_size = height*.78/96.0
	text.modulate = Color("edcf8a")
	text.text = title
	text.position = center+Vector3.BACK*.115
	text.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	node.add_child(text)

func _gate(gate: Node3D, title: String) -> void:
	# The only grounded elements occupy the two solid wall ends at x ±3.
	for x: float in [-3.0,3.0]:
		_column(gate,Vector3(x,0,0),3.72,.27)
		_bracket(gate, Vector3(x,3.54,0),.90)
		craft.box(gate,Vector3(x,.20,0),Vector3(.92,.40,.92),granite)
	craft.box(gate,Vector3(0,3.63,0),Vector3(6.83,.34,.35),lacquer)
	craft.box(gate,Vector3(0,3.88,0),Vector3(7.02,.17,.40),mineral_green)
	for x: float in [-2.15,2.15]:
		craft.beam(gate,Vector3(signf(x)*2.98,2.93,0),Vector3(x,3.54,0),.17,dark_wood)
	_roof(gate,0,3.92,1.00,4.0,.93,2.63,.22,true)
	_tablet(gate,title,Vector3(0,3.39,.21),2.3,.66)

# Under the upper ridge, the gable ends stand vertically above the four slopes.
# The lower eave remains continuous all the way round the colonnade.
func _roof(node: Node3D, z: float, half_x: float, half_z: float, eave: float, rise: float, ridge_x: float, lift: float, gabled := false) -> void:
	var surface := SurfaceTool.new()
	surface.begin(Mesh.PRIMITIVE_TRIANGLES)
	var gables := SurfaceTool.new()
	gables.begin(Mesh.PRIMITIVE_TRIANGLES)
	for face in range(4):
		for row in range(ROOF_ROWS):
			var a := float(row)/ROOF_ROWS
			var b := float(row+1)/ROOF_ROWS
			var is_gable := gabled and face%2==1 and row<GABLE_ROWS
			var material_surface := gables if is_gable else surface
			for col in range(16):
				var left := float(col)/8.0-1.0
				var right := float(col+1)/8.0-1.0
				var corners := [
					_roof_point(face,a,left,z,half_x,half_z,eave,rise,ridge_x,lift,gabled),
					_roof_point(face,a,right,z,half_x,half_z,eave,rise,ridge_x,lift,gabled),
					_roof_point(face,b,right,z,half_x,half_z,eave,rise,ridge_x,lift,gabled),
					_roof_point(face,b,left,z,half_x,half_z,eave,rise,ridge_x,lift,gabled)]
				for index: int in [0,1,2,0,2,3]:
					var p: Vector3 = corners[index]
					var u := p.x if face%2==0 else p.z
					var v := p.z-z if face%2==0 else p.x
					material_surface.set_uv(Vector2(u/.34,absf(v)/.32))
					material_surface.add_vertex(p)
			var p0 := _roof_point(face,a,1,z,half_x,half_z,eave,rise,ridge_x,lift,gabled)
			var p1 := _roof_point(face,b,1,z,half_x,half_z,eave,rise,ridge_x,lift,gabled)
			# Every hip is shared by two faces. Draw each diagonal only once.
			var rake := gabled and row<GABLE_ROWS
			craft.beam(node,p0+Vector3.UP*.055,p1+Vector3.UP*.055,.112,dark_wood if rake else ridge)
		for i in range(16):
			var end0 := _roof_point(face,1,float(i)/8-1,z,half_x,half_z,eave,rise,ridge_x,lift,gabled)
			var end1 := _roof_point(face,1,float(i+1)/8-1,z,half_x,half_z,eave,rise,ridge_x,lift,gabled)
			craft.beam(node,end0-Vector3.UP*.07,end1-Vector3.UP*.07,.15,dark_wood)
	surface.generate_normals()
	surface.index()
	craft.mesh(node,surface.commit(),Vector3.ZERO,tiles)
	if gabled:
		gables.generate_normals()
		gables.index()
		craft.mesh(node,gables.commit(),Vector3.ZERO,craft.mat("d4cebc"))
		var break_ratio := float(GABLE_ROWS)/ROOF_ROWS
		var bottom := eave+rise*pow(1.0-break_ratio,1.55)
		var span := half_z*break_ratio
		for side: float in [-1.0,1.0]:
			var x := (ridge_x+.025)*side
			craft.beam(node,Vector3(x,bottom,z-span),Vector3(x,bottom,z+span),.101,dark_wood)
			craft.beam(node,Vector3(x,bottom,z),Vector3(x,eave+rise-.042,z),.092,lacquer)
			for direction: float in [-1.0,1.0]:
				craft.beam(node,Vector3(x,bottom+.05,z+span*direction*.63),Vector3(x,bottom+rise*.28,z),.069,mineral_green)
	var peak := eave+rise
	craft.rod(node,Vector3(-ridge_x-.04,peak+.09,z),Vector3(ridge_x+.04,peak+.09,z),.13,1,ridge,10)
	for direction: float in [-1.0,1.0]:
		var tip := Vector3(direction*ridge_x,peak+.10,z)
		var wing := tip+Vector3(direction*.26,.18,0)
		craft.rod(node,tip,wing,.15,.75,ridge)
		craft.rod(node,wing,wing+Vector3(-direction*.10,.28,0),.12,.28,ridge)

func _roof_point(face: int, s: float, t: float, z: float, hx: float, hz: float, eave: float, rise: float, ridge_x: float, lift: float, gabled: bool) -> Vector3:
	var start := float(GABLE_ROWS)/ROOF_ROWS if gabled else 0.0
	var skirt := maxf(0.0,(s-start)/(1.0-start))
	var span := lerpf(ridge_x,hx,skirt)
	var y := eave+rise*pow(1.0-s,1.55)+lift*pow(absf(t),4.0)*skirt*skirt
	match face:
		0: return Vector3(t*span,y,z+hz*s)
		1: return Vector3(span,y,z-t*hz*s)
		2: return Vector3(-t*span,y,z-hz*s)
		_: return Vector3(-span,y,z+t*hz*s)
