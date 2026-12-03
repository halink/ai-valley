extends RefCounted

const Craft = preload("res://valley_craft.gd")
const Spirit = preload("res://valley_spirit_entity.gd")
const MeshBuilder = preload("res://resident_mesh.gd")
const Art = preload("res://valley_interface_style.gd")

# Room coordinates. The visitor enters from the south and looks north to the dais.
const ENTRY_EYE := Vector3(0, 1.65, 8.1)
const ALTAR_LOOK := Vector3(0, 3.9, -4.6)
const VIEW_MIN := Vector2(-1.9, .4)
const VIEW_MAX := Vector2(1.9, 8.1)
const STATUE_AT := Vector3(0, 3.17, -5.15)
const STATUE_SCALE := 3.85

var craft: Craft
var lacquer: Material
var timber: Material
var green: Material
var bronze: Material
var pale_stone: Material
var dark_stone: Material
var paper_light: StandardMaterial3D

func _init(palette: Craft) -> void:
	craft = palette
	lacquer = craft.mat("883e32")
	timber = craft.mat("58392e")
	green = craft.mat("4d7063")
	bronze = craft.mat("b58b4e")
	pale_stone = craft.mat("b0a99a")
	dark_stone = craft.mat("686a61")
	paper_light = craft.mat("e2aa64").duplicate()
	paper_light.emission_enabled = true
	paper_light.emission = Color("edac65")
	paper_light.emission_energy_multiplier = .36

func build(parent: Node3D) -> Node3D:
	var hall := Node3D.new()
	hall.name = "ValleySpiritSanctuary"
	parent.add_child(hall)
	_floor(hall)
	_walls(hall)
	_timber_frame(hall)
	_dais(hall)
	craft.batch(hall)
	_sculpture(hall)
	_lighting(hall)
	return hall

func _floor(hall: Node3D) -> void:
	craft.box(hall, Vector3(0,-.14,.22), Vector3(17.90,.27,17.85), craft.mat("615b50"))
	var slates := [craft.mat("8c8778"), craft.mat("938b7c"), craft.mat("817e71"), craft.mat("9d9583")]
	for row in range(13):
		var z := -7.53+row*1.30
		for column in range(12):
			var x := (column-5.5)*1.43
			craft.box(hall, Vector3(x,-.036,z), Vector3(1.407,.072,1.276), slates[posmod(row*13+column*7+row*column, slates.size())])
	# The bronze inlay and darker stone frame the open procession aisle.
	for side: float in [-1.0,1.0]:
		craft.box(hall, Vector3(side*2.17,.004,3.34), Vector3(.13,.018,10.18), dark_stone)
		craft.box(hall, Vector3(side*2.08,.011,3.34), Vector3(.035,.018,10.18), bronze)
	craft.box(hall, Vector3(0,.018,8.40), Vector3(4.74,.043,.31), pale_stone)

func _walls(hall: Node3D) -> void:
	var plaster := craft.mat("b6a28b")
	var panel := craft.mat("463a31")
	var paper := craft.mat("c0a87d")
	craft.box(hall, Vector3(0,4.08,-8.13), Vector3(17.83,8.17,.30), plaster)
	for side: float in [-1.0,1.0]:
		var x := side*8.66
		craft.box(hall, Vector3(x,4.08,.25), Vector3(.30,8.17,16.8), plaster)
		craft.box(hall, Vector3(x-side*.18,.52,.25), Vector3(.11,1.04,16.8), panel)
		craft.box(hall, Vector3(x-side*.22,1.04,.25), Vector3(.13,.12,16.8), timber)
		# Recessed side lattices and open leaves at the south threshold.
		for z: float in [-5.9,-2.2,1.5,5.2]:
			var at := Vector3(x-side*.20,3.03,z)
			craft.box(hall, at, Vector3(.11,2.78,2.40), timber)
			craft.box(hall, at+Vector3(-side*.08,.23,0), Vector3(.06,2.08,2.11), paper)
			for offset: float in [-.88,-.44,0,.44,.88]:
				craft.box(hall, at+Vector3(-side*.14,.23,offset), Vector3(.09,2.11,.071), lacquer)
			for offset: float in [-.73,-.28,.14,.62,1.03]:
				craft.box(hall, at+Vector3(-side*.15,offset,0), Vector3(.09,.081,2.12), lacquer)
			craft.box(hall, at+Vector3(-side*.14,-1.23,0), Vector3(.16,.25,2.44), lacquer)
		craft.box(hall, Vector3(side*5.69,3.50,8.61), Vector3(6.26,7,.27), plaster)
		craft.box(hall, Vector3(side*2.67,2.93,8.53), Vector3(.23,5.86,.36), lacquer)
		craft.box(hall, Vector3(side*2.90,2.71,8.10), Vector3(.19,5.28,1.11), lacquer)
	craft.box(hall, Vector3(0,6.77,8.61), Vector3(17.68,1.96,.28), plaster)
	craft.box(hall, Vector3(0,5.78,8.48), Vector3(5.59,.27,.39), timber)

func _timber_frame(hall: Node3D) -> void:
	for z: float in [-6.6,-3.38,.40,4.18,7.95]:
		for side: float in [-1.0,1.0]:
			for x: float in [side*4.45,side*8.18]:
				var foot := Vector3(x,0,z)
				craft.rod(hall, foot, foot+Vector3.UP*.23, .49, .96, dark_stone, 16)
				craft.rod(hall, foot+Vector3.UP*.22, foot+Vector3.UP*.42, .43, .86, pale_stone, 16)
				craft.rod(hall, foot+Vector3.UP*.40, foot+Vector3.UP*6.45, .31, .83, lacquer, 16)
				craft.rod(hall, foot+Vector3.UP*6.17, foot+Vector3.UP*6.43, .286, 1.06, timber, 16)
				_brackets(hall, Vector3(x,6.50,z))
		craft.box(hall, Vector3(0,7.12,z), Vector3(16.86,.34,.33), timber)
		craft.box(hall, Vector3(0,6.95,z), Vector3(16.84,.10,.26), lacquer)
		craft.box(hall, Vector3(0,8.24,z), Vector3(10.02,.29,.26), timber)
		for side: float in [-1.0,1.0]:
			craft.beam(hall, Vector3(side*4.64,7.24,z), Vector3(side*3.88,8.24,z), .24, timber)
			craft.box(hall, Vector3(side*2.32,7.72,z), Vector3(.25,1.16,.25), green)
	# Transverse beams continue into the wings. Above them an inset ceiling rises over the axis.
	for side: float in [-1.0,1.0]:
		craft.box(hall, Vector3(side*6.54,7.30,.24), Vector3(4.10,.17,16.84), craft.mat("624939"))
		craft.box(hall, Vector3(side*4.47,7.41,.25), Vector3(.30,.44,16.88), lacquer)
		craft.box(hall, Vector3(side*4.53,8.16,.25), Vector3(.20,1.94,16.92), timber)
		for i in range(25):
			craft.box(hall, Vector3(side*6.57,7.20,-7.5+i*.65), Vector3(4.06,.14,.088), timber)
		for z: float in [-5.01,-1.49,2.29,6.06]:
			craft.box(hall, Vector3(side*4.41,8.06,z), Vector3(.06,.71,2.86), green)
			for panel_z: float in [-1.24,0,1.24]:
				craft.box(hall, Vector3(side*4.36,8.06,z+panel_z), Vector3(.08,.71,.082), lacquer)
	for z: float in [-8.13,8.62]:
		craft.box(hall, Vector3(0,8.40,z), Vector3(9.19,1.52,.31), timber)
	craft.box(hall, Vector3(0,9.12,.25), Vector3(9.13,.16,17.02), craft.mat("563e34"))
	for z: float in [-5.05,-1.49,2.27,6.07]:
		for x: float in [-3.28,3.28]:
			craft.box(hall, Vector3(x,8.86,z), Vector3(2.04,.11,3.10), green)
			craft.box(hall, Vector3(x,8.78,z), Vector3(1.79,.07,2.86), timber)
		_rosette(hall, Vector3(0,8.90,z), 1.41)

func _brackets(hall: Node3D, at: Vector3) -> void:
	craft.box(hall, at, Vector3(.56,.25,.53), timber)
	for layer in range(3):
		var y := .13+layer*.15
		var wings := .72+layer*.27
		craft.box(hall, at+Vector3.UP*y, Vector3(wings,.12,.27), green if layer%2 == 0 else lacquer)
		craft.box(hall, at+Vector3.UP*(y+.072), Vector3(.29,.10,wings*.74), lacquer)
		for side: float in [-1.0,1.0]:
			craft.box(hall, at+Vector3(side*wings*.43,y+.068,0), Vector3(.16,.15,.32), timber)

func _rosette(hall: Node3D, at: Vector3, radius: float) -> void:
	for layer in range(3):
		var r := radius-layer*.31
		var center := at+Vector3.UP*layer*.066
		for edge in range(8):
			var a := edge*TAU/8.0+PI/8.0
			var b := a+TAU/8.0
			craft.beam(hall, center+Vector3(cos(a)*r,0,sin(a)*r), center+Vector3(cos(b)*r,0,sin(b)*r), .095, bronze if layer == 1 else green)
	craft.rod(hall, at-Vector3.UP*.09, at+Vector3.UP*.08, .30, .86, bronze, 12)
	for edge in range(8):
		var angle := edge*TAU/8.0
		var petal := craft.orb(hall, at+Vector3(cos(angle)*.38,-.034,sin(angle)*.38), Vector3(.38,.13,.18), pale_stone)
		petal.rotation.y = -angle

func _dais(hall: Node3D) -> void:
	# Broad stone treads, carved apron and a celadon pedestal supporting the statue.
	for level in range(4):
		var height := .20+level*.24
		craft.box(hall, Vector3(0,height*.5,-4.90-level*.21), Vector3(7.25-level*.27,height,5.70-level*.30), pale_stone if level%2 else dark_stone)
	craft.box(hall, Vector3(0,1.11,-5.10), Vector3(4.98,.43,2.47), green)
	craft.box(hall, Vector3(0,1.32,-5.10), Vector3(5.28,.14,2.67), bronze)
	craft.box(hall, Vector3(0,1.48,-5.10), Vector3(4.75,.19,2.36), green)
	for i in range(-5,6):
		craft.orb(hall, Vector3(i*.413,1.11,-3.847), Vector3(.28,.15,.05), pale_stone)
	_backdrop(hall)
	for side: float in [-1.0,1.0]:
		for z: float in [-2.26,1.6]:
			_lamp(hall, Vector3(side*3.05,0,z))

func _backdrop(hall: Node3D) -> void:
	var recess := craft.mat("3e504b")
	var hills := craft.mat("758f7a")
	craft.box(hall, Vector3(0,4.28,-7.89), Vector3(9.23,7.12,.25), timber)
	craft.box(hall, Vector3(0,4.30,-7.72), Vector3(8.87,6.79,.15), bronze)
	craft.box(hall, Vector3(0,4.30,-7.61), Vector3(8.71,6.61,.11), recess)
	# Tactile stepped ridge relief, set behind the statue's halo and crown.
	for side: float in [-1.0,1.0]:
		var ridges: Array[Vector3] = [Vector3(side*.72,2.39,-7.46), Vector3(side*1.83,3.76,-7.46), Vector3(side*2.49,3.37,-7.46), Vector3(side*3.33,4.61,-7.46), Vector3(side*4.16,3.46,-7.46)]
		for i in range(ridges.size()-1):
			var a := ridges[i]
			var b := ridges[i+1]
			craft.beam(hall, a, b, .088, hills)
			craft.beam(hall, a+Vector3(0,-.19,.016), b+Vector3(0,-.19,.016), .038, bronze)
	craft.box(hall, Vector3(0,7.99,-7.23), Vector3(2.47,.51,.19), timber)
	craft.box(hall, Vector3(0,7.99,-7.114), Vector3(2.36,.44,.077), green)
	var title := Label3D.new()
	title.text = "谷灵"
	title.font = Art.hand()
	title.font_size = 86
	title.pixel_size = .0045
	title.outline_size = 0
	title.modulate = Color("e6c883")
	title.position = Vector3(0,8.0,-7.06)
	title.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	hall.add_child(title)

func _sculpture(hall: Node3D) -> void:
	var sculpture := Node3D.new()
	sculpture.name = "CarvedValleySpirit"
	sculpture.position = STATUE_AT
	sculpture.rotation.y = PI
	sculpture.scale = Vector3.ONE*STATUE_SCALE
	hall.add_child(sculpture)
	# The heart lantern, porcelain face, twig crown and halo use Gu Ling's meshes.
	Spirit._ensure_meshes()
	var clay: StandardMaterial3D = craft.mat("f1e6ce").duplicate()
	clay.vertex_color_use_as_albedo = true
	clay.vertex_color_is_srgb = true
	craft.mesh(sculpture, _carved_mantle(), Vector3.ZERO, clay).name = "CarvedMantle"
	for part: String in ["core","head","halo"]:
		var location := Vector3.ZERO
		if part == "head": location.y = .50
		if part == "halo": location = Vector3(0,.45,.19)
		var item := craft.mesh(sculpture, Spirit.mesh_cache[part], location, clay)
		item.name = part.capitalize()
	for side: float in [-1.0,1.0]:
		craft.mesh(sculpture, _carved_silk(side), Vector3.ZERO, clay)
	var cloud_stone := craft.mat("a2b2a0")
	for lobe: Vector4 in [Vector4(0,1.77,-5.16,1.25), Vector4(-.61,1.69,-4.97,.80), Vector4(.54,1.68,-4.86,.87), Vector4(-1.04,1.64,-5.43,.79), Vector4(.95,1.66,-5.38,.84), Vector4(0,1.91,-5.40,.84)]:
		craft.orb(hall, Vector3(lobe.x,lobe.y,lobe.z), Vector3(lobe.w,.57,lobe.w*.61), cloud_stone)

func _carved_mantle() -> ArrayMesh:
	var carved := MeshBuilder.new()
	var skirt := [
		Vector4(0,-.52,0,.02), Vector4(.076,-.44,.07,.02), Vector4(.18,-.34,.15,.02),
		Vector4(.28,-.22,.24,.01), Vector4(.24,-.05,.20,0), Vector4(0,.26,0,0),
	]
	carved.loft(Vector3.ZERO, skirt, Color("ede2c8"), 0, .07, 40)
	var mantle := [
		Vector4(0,-.278,0,.02), Vector4(.33,-.265,.27,.02), Vector4(.373,-.235,.32,.02),
		Vector4(.378,-.206,.325,.02), Vector4(.367,-.17,.316,.019), Vector4(.319,-.04,.266,.016),
		Vector4(.275,.10,.228,.01), Vector4(.333,.21,.258,.014), Vector4(.327,.29,.245,.01),
		Vector4(.28,.36,.222,.006), Vector4(.181,.417,.157,.002), Vector4(.11,.454,.11,0), Vector4(0,.47,0,0),
	]
	# The hem and shoulder colors share the garment surface, so the trim holds up close.
	carved.patch(48, 72,
		func(u: float, v: float) -> Vector3:
			var row := MeshBuilder.profile_at(mantle, lerpf(-.278,.47,v))
			var angle := TAU*u
			var fold := 1.0+.060*cos(angle*6.0+v*3.0)+.027*sin(angle*9.0-v*6.0)
			return Vector3(sin(angle)*row.x*fold, row.y, row.w-cos(angle)*row.z*fold),
		func(u: float, v: float) -> Color:
			var y := lerpf(-.278,.47,v)
			var shoulder := smoothstep(.12,.19,y)
			var hem := smoothstep(-.253,-.240,y)*(1.0-smoothstep(-.194,-.185,y))
			var cloth := Color("8aae99").lerp(Color("617c66"), shoulder).lerp(Color("d1a96d"), hem)
			return cloth * (.98 + .035*sin(TAU*u*7.0)),
		0)
	for side: float in [-1.0,1.0]:
		var collar: Array[Vector3] = [Vector3(side*.102,.428,-.121), Vector3(side*.157,.325,-.189), Vector3(side*.143,.223,-.248), Vector3(side*.088,.066,-.252)]
		carved.ribbon(collar, [.028,.041,.043,.021], .018, Color("efe5d1"))
	return carved.finish()

func _carved_silk(side: float) -> ArrayMesh:
	var curls := MeshBuilder.new()
	var spine: Array[Vector3] = [Vector3(side*.24,.33,.07), Vector3(side*.51,.34,.14), Vector3(side*.60,.21,.24), Vector3(side*.53,-.01,.19), Vector3(side*.39,-.21,.08), Vector3(side*.43,-.34,.035), Vector3(side*.53,-.30,-.045)]
	var widths := [0.0,.078,.082,.071,.059,.043,0.0]
	curls.patch(12, 32,
		func(u: float, v: float) -> Vector3:
			var along := v*(spine.size()-1)
			var i := mini(int(along), spine.size()-2)
			var t := along-i
			var a := spine[i]
			var b := spine[i+1]
			var before := spine[maxi(0,i-1)]
			var after := spine[mini(spine.size()-1,i+2)]
			var point := a.cubic_interpolate(b,before,after,t)
			var tangent := (a.cubic_interpolate(b,before,after,minf(1,t+.02))-a.cubic_interpolate(b,before,after,maxf(0,t-.02))).normalized()
			var lateral := tangent.cross(Vector3.BACK).normalized()
			var face := tangent.cross(lateral)
			var radius := lerpf(widths[i],widths[i+1],t)
			return point+radius*(lateral*sin(TAU*u)+face*cos(TAU*u)*.62),
		func(u: float, v: float) -> Color:
			var wash := Color("bdd7c0").lerp(Color("e3debc"), v)
			return wash*(.96+.08*cos(u*TAU)),
		0)
	return curls.finish()

func _lamp(hall: Node3D, at: Vector3) -> void:
	craft.rod(hall, at, at+Vector3.UP*.17, .29,.8,dark_stone, 12)
	craft.rod(hall, at+Vector3.UP*.13, at+Vector3.UP*1.28, .056,.90,bronze, 10)
	craft.orb(hall, at+Vector3.UP*1.47, Vector3(.41,.48,.41), paper_light)
	for height: float in [1.25,1.69]:
		craft.rod(hall, at+Vector3.UP*height, at+Vector3.UP*(height+.062), .20,.79,timber, 12)
	for i in range(6):
		var angle := i*TAU/6.0
		var rib := Vector3(cos(angle)*.175,0,sin(angle)*.175)
		craft.rod(hall, at+rib+Vector3.UP*1.31, at+rib+Vector3.UP*1.67,.024,.94,bronze,6)

func _lighting(hall: Node3D) -> void:
	# Fixed hall lights keep the object legible even in the outdoor night cycle.
	_omni(hall, Vector3(-2.75,5.05,-2.96), Color("eff4dd"), 2.1, 8.5)
	_omni(hall, Vector3(2.84,4.44,-2.94), Color("f8d7a5"), 2.0, 8.5)
	for x: float in [-5.8,5.8]:
		_omni(hall, Vector3(x,5.47,3.96), Color("f6ca9c"), 1.41, 10)
	_omni(hall, Vector3(0,5.9,5.47), Color("f9dfbb"), 1.18, 13.4)
	_omni(hall, Vector3(0,6.25,-6.7), Color("acc8b9"), 1.15, 7.85)

func _omni(hall: Node3D, at: Vector3, color: Color, energy: float, reach: float) -> void:
	var light := OmniLight3D.new()
	light.position = at
	light.light_color = color
	light.light_energy = energy
	light.omni_range = reach
	light.omni_attenuation = 1.46
	hall.add_child(light)
