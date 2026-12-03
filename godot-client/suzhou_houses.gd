extends RefCounted

const Craft = preload("res://valley_craft.gd")
const Art = preload("res://valley_interface_style.gd")
var craft: Craft
var plaster: Material
var dark_lime: Material
var gray_brick: Material
var ashlar: Material
var chestnut: Material
var joinery: Material
var roof_tile: Material
var slate: Material
var paper: Material
var shell_pane: Material
var tiles_by_color: Dictionary = {}

func _init(palette: Craft) -> void:
	craft = palette
	plaster = craft.mat("ecebe2")
	dark_lime = craft.mat("d1d3c6")
	gray_brick = craft.mat("727b77")
	ashlar = craft.mat("acafa3")
	chestnut = craft.mat("624b40")
	joinery = craft.mat("786251")
	roof_tile = craft.painted.get_material("ink_roof")
	slate = craft.mat("596465")
	paper = craft.mat("c6c9bc")
	shell_pane = craft.mat("d6d6c2")

# The caller has aligned local +Z to the actual door. Every wall, sill and
# furnishing belongs to that building's footprint and inherits its picking ID.
func build(house: Node3D, b: Dictionary, width: float, depth: float, entrance: float, style: Dictionary) -> void:
	var kind := str(b.kind)
	var public_hall := kind in ["lodge", "school"]
	var service := kind in ["barn", "workshop", "store"]
	var colonnade := public_hall or kind == "clinic"
	var eave_y := _frame_eave(kind)
	var rise := clampf(depth * (.31 if public_hall else .28), .72, 1.92)
	var porch := minf(.78,depth*.14) if colonnade else .08
	var hx := width*.5-.12
	var hz := depth*.5-.12
	var front := hz-porch
	var good := float(b.get("condition", 100)) >= 42
	var wall := plaster if good else dark_lime
	var structure := str(style.get("structure","mixed"))
	var wainscot := .83 if structure == "masonry" else (.36 if structure == "timber" else (.68 if service else .43))
	var door_x := clampf(entrance,-hx+.14,hx-.14)
	var door_w := minf(minf(width*.43,(hx-absf(door_x)-.055)*2), 1.75 if service or public_hall else 1.16)
	var door_h := minf(eave_y-.45,2.16 if public_hall else 1.98)
	var base_height := .24 if structure != "masonry" else .32
	craft.box(house,Vector3(0,base_height*.5,0),Vector3(width,base_height,depth),gray_brick)
	craft.box(house,Vector3(0,base_height+.032,0),Vector3(width+.03,.065,depth+.03),ashlar)
	_wall_shell(house,hx,hz,front,eave_y,wainscot,wall,door_x,door_w,door_h,structure)
	var hip := kind == "lodge" and width >= 4 and depth >= 3.5
	_roof(house, hx, hz, eave_y, rise, hip, _tiles(str(style.get("roof",""))))
	_door(house,Vector3(door_x,.28,front+.04),door_w,door_h,public_hall,kind=="clinic")
	for side: float in [-1.0,1.0]:
		var jamb := door_x + side*(door_w*.5+.20)
		var run := absf(side*hx-jamb)-.18
		if run < .42: continue
		var panels := maxi(1,roundi(run/(1.13 if public_hall or kind=="greenhouse" else 1.65)))
		var pitch := run / panels
		for i in range(panels):
			var px := jamb+side*(.10+(i+.5)*pitch)
			_facade_panel(house,Vector3(px,0,front+.03),pitch*.82,eave_y,kind)
	if colonnade:
		_veranda(house, hx,hz,eave_y,door_x,door_w)
	if public_hall or kind == "greenhouse":
		# The principal hall can also look out on the pond behind it.
		var rear := Node3D.new()
		rear.rotation.y=PI
		rear.position.z=-hz-.025
		house.add_child(rear)
		var panels := maxi(2,roundi(width/1.23))
		for i in range(panels):
			var px := (float(i)+.5-panels*.5)*(width-.65)/panels
			_facade_panel(rear,Vector3(px,0,0),(width-.65)/panels*.82,eave_y,kind)
		craft.batch(rear)
	for side: float in [-1.0,1.0]:
		var end := Node3D.new()
		end.position=Vector3(side*(hx+.025),0,0)
		end.rotation.y=side*PI*.5
		house.add_child(end)
		_end_wall(end,hz,eave_y,kind)
		craft.batch(end)
	# Nameboards belong to real public or commercial functions; household
	# facades keep their quiet plaster and brick-carved door surround.
	if public_hall or kind in ["clinic","store"]:
		var sign_w := minf(width-.45,2.08 if public_hall else 1.62)
		_sign(house,str(b.get("name","")),Vector3(door_x,door_h+.59,front+.18),sign_w,.32)
	for i in range(2):
		craft.box(house,Vector3(door_x,.071*(2-i),hz+.09+i*.19),Vector3(door_w+.30+i*.11,.134*(2-i),.29),ashlar)
	_entry_joinery(house, kind, door_x, door_h, door_w, front)
	if float(b.get("condition",100)) < 65:
		for side: float in [-1.0,1.0]:
			craft.stone(house,Vector3(side*(hx-.24),.18,front+.14),Vector3(.39,.22,.23),craft.mat("839077"),2)

func _wall_shell(node: Node3D, hx: float, hz: float, front: float, eave: float, base: float,
		wall: Material, door_x: float, door_w: float, door_h: float, structure: String) -> void:
	# Side and rear shells meet in the wall thickness. The front leaves a
	# genuine aperture around the separately made doors and threshold.
	for side: float in [-1.0,1.0]:
		var end := side*(hx-.092)
		var z := (-hz+front)*.5
		var length := hz+front
		craft.box(node,Vector3(end,(eave+.28)*.5,z),Vector3(.184,eave-.28,length),wall)
		craft.box(node,Vector3(end,.28+base*.5,z),Vector3(.209,base,length),gray_brick)
		if structure == "timber":
			craft.box(node,Vector3(end,.28+base,z),Vector3(.231,.093,length),chestnut)
	var roof_height := eave-.28
	craft.box(node,Vector3(0,.28+roof_height*.5,-hz+.09),Vector3(hx*2,roof_height,.18),wall)
	craft.box(node,Vector3(0,.28+base*.5,-hz+.087),Vector3(hx*2,base,.201),gray_brick)
	for span: Vector2 in [Vector2(-hx,door_x-door_w*.5),Vector2(door_x+door_w*.5,hx)]:
		var run := span.y-span.x
		if run <= .01: continue
		var x := span.x+run*.5
		craft.box(node,Vector3(x,.28+roof_height*.5,front-.09),Vector3(run,roof_height,.18),wall)
		craft.box(node,Vector3(x,.28+base*.5,front-.086),Vector3(run,base,.204),gray_brick)
		if structure == "timber":
			craft.box(node,Vector3(x,.28+base,front-.072),Vector3(run,.093,.224),chestnut)
	var lintel := eave-(door_h+.28)
	craft.box(node,Vector3(door_x,eave-lintel*.5,front-.09),Vector3(door_w,lintel,.18),wall)

func _tiles(color: String) -> Material:
	if not tiles_by_color.has(color):
		var original: ShaderMaterial = roof_tile
		var material := original.duplicate() as ShaderMaterial
		# Earlier saved drawings used the full palette. Their color hints
		# resolve to glaze-free, muted clay tones on this garden map.
		var shades := {"blue":"46565e","slate":"535653","clay":"665d52","green":"535e52",
			"wood":"685e51","thatch":"6b6250"}
		material.set_shader_parameter("pigment",Color(shades.get(color,"424e50")))
		tiles_by_color[color]=material
	return tiles_by_color[color]

func _door(node: Node3D, foot: Vector3, width: float, height: float, folding: bool, brick_arch: bool) -> void:
	var casing := gray_brick if brick_arch or not folding else chestnut
	for side: float in [-1.0,1.0]:
		craft.box(node,foot+Vector3(side*(width*.5+.045),height*.5,.045),Vector3(.11,height+.12,.15),casing)
	craft.box(node,foot+Vector3(0,height+.04,.049),Vector3(width+.23,.14,.17),casing)
	craft.box(node,foot+Vector3(0,height+.16,.057),Vector3(width+.38,.078,.21),ashlar if brick_arch or not folding else chestnut)
	var doors := 4 if folding else 2
	for i in range(doors):
		var panel := width/doors
		var x := (i+.5-doors*.5)*panel
		craft.box(node,foot+Vector3(x,height*.5,.06),Vector3(panel-.018,height,.095),chestnut)
		if folding:
			window(node,foot+Vector3(x,height*.68,.125),panel*.77,height*.51,"straight",paper)
		else:
			craft.box(node,foot+Vector3(x,height*.51,.119),Vector3(panel*.74,height*.78,.035),joinery)
		if i == doors/2 or i==doors/2-1:
			var handle_x := x+signf(-x)*panel*.32
			craft.rod(node,foot+Vector3(handle_x,height*.46,.17),foot+Vector3(handle_x,height*.51,.17),.021,1,gray_brick)

func _facade_panel(node: Node3D, at: Vector3, width: float, height: float, kind: String) -> void:
	match kind:
		"barn", "workshop", "store":
			var ventilator_y := height-.57 if kind!="workshop" else height-.79
			var ventilator_h := .40 if kind=="store" else (.72 if kind=="workshop" else .62)
			window(node,at+Vector3.UP*ventilator_y, width,ventilator_h,"slats",craft.mat("585d52"))
		"greenhouse":
			window(node,at+Vector3.UP*1.50,width,1.27,"shell",shell_pane)
		"lodge", "school":
			window(node,at+Vector3.UP*1.68,width,1.73,"brocade" if kind=="lodge" else "straight",paper)
			craft.box(node,at+Vector3(0,.62,.025),Vector3(width,.42,.085),chestnut)
		"clinic": window(node,at+Vector3.UP*1.56,width,1.14,"brocade",paper)
		_: window(node,at+Vector3.UP*1.58,width,1.02,"straight",paper)

func _entry_joinery(node: Node3D, kind: String, x: float, height: float, width: float, front: float) -> void:
	var lintel := Vector3(x,height+.45,front+.13)
	match kind:
		"home", "clinic":
			# The carved brick overdoor is quieter than the hall's timber front.
			var panel_width := width+.42
			craft.box(node,lintel,Vector3(panel_width,.13,.081),gray_brick)
			for i in range(7):
				var offset := (float(i)/6.0-.5)*panel_width*.84
				craft.box(node,lintel+Vector3(offset,0,.049),Vector3(.085,.080,.032),ashlar).rotation.z=PI*.25
		"barn", "workshop", "store":
			# The service doors use heavier ledges and replace decorative joinery
			# with cross-braces where the stock and tools enter.
			for side: float in [-1.0,1.0]:
				var a := Vector3(x+side*width*.115,.51,front+.13)
				var b := Vector3(x+side*width*.416,height+.05,front+.13)
				craft.beam(node,a,b,.069,joinery)

func window(node: Node3D, at: Vector3, width: float, height: float, style: String, pane: Material) -> void:
	var bar := minf(.052,width*.095)
	if style=="shell":
		_shell_panels(node,at,width,height)
	else:
		craft.box(node,at+Vector3.BACK*.036,Vector3(width,height,.060),pane)
	for side: float in [-1.0,1.0]:
		craft.box(node,at+Vector3(side*width*.5,0,.075),Vector3(bar*1.65,height+.075,.115),chestnut)
		craft.box(node,at+Vector3(0,side*height*.5,.075),Vector3(width+.05,bar*1.65,.115),chestnut)
	if style=="shell": return
	var cols := maxi(2,roundi(width/(.19 if style=="slats" else .27)))
	for i in range(1,cols):
		craft.box(node,at+Vector3((float(i)/cols-.5)*width,0,.083),Vector3(bar,height,.063),chestnut)
	if style=="slats": return
	for y: float in [-height/6.0,height/6.0]:
		craft.box(node,at+Vector3(0,y,.089),Vector3(width,bar,.058),chestnut)
	if style=="brocade" and width>.56:
		for side: float in [-1.0,1.0]:
			for i in range(cols):
				var x := ((i+.5)/cols-.5)*width
				var w := width/cols
				var middle := at+Vector3(x,side*height*.345,.092)
				craft.box(node,middle,Vector3(w*.55,bar*.78,.052),chestnut)
				for end: float in [-1.0,1.0]:
					craft.box(node,middle+Vector3(end*w*.247,side*height*.087,0),Vector3(bar*.78,height*.18,.052),chestnut)

func _shell_panels(node: Node3D, at: Vector3, width: float, height: float) -> void:
	# Individually fitted shell panes sit inside small wooden cells. In the
	# warmhouse their light tint keeps this a solid traditional building.
	var cols := maxi(2,roundi(width/.26))
	var rows := maxi(2,roundi(height/.26))
	var cell := Vector2(width/cols,height/rows)
	var warm := craft.mat("c7c8b7")
	craft.box(node,at+Vector3.BACK*.032,Vector3(width,height,.044),chestnut)
	for row in range(rows):
		for col in range(cols):
			var center := at+Vector3((col+.5)*cell.x-width*.5,(row+.5)*cell.y-height*.5,.061)
			craft.box(node,center,Vector3(cell.x-.022,cell.y-.022,.034),shell_pane if (row+col)%3 else warm)

func _veranda(node: Node3D, hx: float, hz: float, height: float, door_x: float, door_w: float) -> void:
	var bays := maxi(2, roundi(hx*2/2.1))
	for i in range(bays+1):
		var x := lerpf(-hx+.09,hx-.09,float(i)/bays)
		if absf(x-door_x)<door_w*.47+.10: continue
		craft.box(node,Vector3(x,.35,hz),Vector3(.22,.17,.22),ashlar)
		craft.rod(node,Vector3(x,.42,hz),Vector3(x,height-.13,hz),.09,.91,chestnut,9)
		for side: float in [-1.0,1.0]:
			if i==0 and side<0 or i==bays and side>0: continue
			craft.beam(node,Vector3(x,height-.48,hz),Vector3(x+side*.29,height-.18,hz),.065,joinery)
	craft.box(node,Vector3(0,height-.14,hz),Vector3(hx*2+.18,.16,.17),chestnut)

func _end_wall(node: Node3D, hz: float, height: float, kind: String) -> void:
	if kind in ["barn","workshop","store","greenhouse"]:
		var span:=minf(hz*1.45,2.25)
		window(node,Vector3(0,height-.75,.02),span,.76,"shell" if kind=="greenhouse" else "slats",shell_pane if kind=="greenhouse" else craft.mat("596052"))
		return
	var w := minf(hz*.90,1.20)
	craft.box(node,Vector3(0,1.62,.048),Vector3(w+.22,1.15,.095),gray_brick)
	window(node,Vector3(0,1.62,.104),w,.92,"brocade" if kind=="lodge" else "straight",paper)

func _sign(node: Node3D, title: String, at: Vector3, width: float, height: float) -> void:
	if title.is_empty(): return
	craft.box(node,at,Vector3(width,height,.062),chestnut)
	var label := Label3D.new()
	label.text=title
	label.font=Art.hand()
	label.font_size=56
	label.pixel_size=minf(height*.73,width*.86/maxi(title.length(),1))/56.0
	label.position=at+Vector3.BACK*.036
	label.modulate=Color("d8cfb7")
	label.outline_size=0
	label.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	node.add_child(label)

func court_roof(node: Node3D, width: float, depth: float, eave: float, rise: float, hips: bool) -> void:
	# Modest eaves and close-cut gable ends keep an enclosing range flush
	# against the adjacent courtyard wall or building.
	_roof(node,width*.5,depth*.5,eave,rise,hips,roof_tile,Vector2(.045,.17))

func _roof(node: Node3D, hx: float, hz: float, eave: float, rise: float, hip: bool, tiles: Material, eaves := Vector2(-1,-1)) -> void:
	var roof:=SurfaceTool.new()
	roof.begin(Mesh.PRIMITIVE_TRIANGLES)
	var half_x := hx+(eaves.x if eaves.x>=0 else (.46 if hip else .065))
	var half_z := hz+(eaves.y if eaves.y>=0 else (.55 if hip else .33))
	var ridgeline := half_x-minf(half_x*.26,half_z*.51) if hip else half_x
	var rows:=8
	var cols:=maxi(8,ceili(hx*2/.45))
	for face in range(4 if hip else 2):
		var end_slope:=face>=2
		for j in range(rows):
			var s0:=float(j)/rows
			var s1:=float(j+1)/rows
			# The top half of a hip-and-gable end is a vertical plaster gable.
			if end_slope and j<4: continue
			for i in range(cols):
				var left:=float(i)/cols*2-1
				var right:=float(i+1)/cols*2-1
				var a:=_roof_point(face,s0,left,half_x,half_z,eave,rise,hip,ridgeline)
				var b:=_roof_point(face,s0,right,half_x,half_z,eave,rise,hip,ridgeline)
				var c:=_roof_point(face,s1,right,half_x,half_z,eave,rise,hip,ridgeline)
				var d:=_roof_point(face,s1,left,half_x,half_z,eave,rise,hip,ridgeline)
				for p:Vector3 in [a,b,c,a,c,d]:
					roof.set_uv(Vector2((p.z if end_slope else p.x)/.28,absf(p.x if end_slope else p.z)/.27))
					roof.add_vertex(p)
		for i in range(cols):
			var a:=_roof_point(face,1,float(i)/cols*2-1,half_x,half_z,eave,rise,hip,ridgeline)
			var b:=_roof_point(face,1,float(i+1)/cols*2-1,half_x,half_z,eave,rise,hip,ridgeline)
			craft.beam(node,a-Vector3.UP*.045,b-Vector3.UP*.045,.092,slate)
			if not end_slope and i%2==0:
				var tile_end:=(a+b)*.5
				craft.rod(node,tile_end-Vector3.BACK*.067,tile_end+Vector3.BACK*.067,.060,1,slate,7)
	for side:float in [-1.0,1.0]:
		var end:=SurfaceTool.new()
		end.begin(Mesh.PRIMITIVE_TRIANGLES)
		var steps:=4 if hip else rows
		var gable_x:=ridgeline*side
		for end_side in range(2):
			var t:=side if end_side==0 else -side
			for j in range(steps):
				var a:=_roof_point(end_side,float(j)/rows,t,half_x,half_z,eave,rise,hip,ridgeline)
				var b:=_roof_point(end_side,float(j+1)/rows,t,half_x,half_z,eave,rise,hip,ridgeline)
				var base0:=Vector3(gable_x,eave-.04,a.z)
				var base1:=Vector3(gable_x,eave-.04,b.z)
				var ring:=[a,b,base1,a,base1,base0] if (end_side==0)==(side<0) else [a,base1,b,a,base0,base1]
				for p:Vector3 in ring:
					end.set_uv(Vector2(p.z,p.y))
					end.add_vertex(p)
				var crest:=Vector3.UP*(.059 if hip else .122)
				craft.beam(node,a+crest,b+crest,.13 if hip else .18,slate)
				if not hip: craft.beam(node,a+Vector3.UP*.045,b+Vector3.UP*.045,.15,plaster)
		end.generate_normals()
		craft.mesh(node,end.commit(),Vector3.ZERO,plaster)
		if hip:
			for z_side:float in [-1.0,1.0]:
				var face:=2 if side>0 else 3
				var t:=-z_side if side>0 else z_side
				for j in range(4,8):
					var a:=_roof_point(face,float(j)/8,t,half_x,half_z,eave,rise,hip,ridgeline)
					var b:=_roof_point(face,float(j+1)/8,t,half_x,half_z,eave,rise,hip,ridgeline)
					craft.beam(node,a+Vector3.UP*.035,b+Vector3.UP*.035,.10,slate)
	var peak:=eave+rise
	craft.rod(node,Vector3(-ridgeline-.035,peak+.065,0),Vector3(ridgeline+.035,peak+.065,0),.083,1,slate,8)
	roof.generate_normals()
	roof.index()
	craft.mesh(node,roof.commit(),Vector3.ZERO,tiles)

func _roof_point(face: int, s: float, t: float, half_x: float, half_z: float, eave: float, rise: float, hip: bool, ridgeline: float) -> Vector3:
	var span:=lerpf(ridgeline,half_x,maxf(0,(s-.50)*2))
	var y:=eave+rise*pow(1.0-s,1.19 if hip else 1.05)
	if hip: y+=.21*pow(absf(t),4)*pow(s,3)
	match face:
		0: return Vector3(t*span,y,s*half_z)
		1: return Vector3(-t*span,y,-s*half_z)
		2: return Vector3(span,y,-t*s*half_z)
		_: return Vector3(-span,y,t*s*half_z)

# Project proposals carry no construction geometry. Once work actually starts,
# snapshot stages distinguish laid foundations, timber framing and roof work.
func construction_sites(projects: Array) -> Array:
	var sites:=[]
	for p in projects:
		if p.get("mode")=="terrain" or p.get("status") in ["proposed","cancelled","completed","removed"]: continue
		var stage:=0
		for i in p.get("stages",[]).size():
			if float(p.stages[i].get("worked",0))>0: stage=i+1
		if stage>0:
			sites.append({"id":p.id,"at":p.at,"door":p.door,"width":p.width,"height":p.height,"mode":p.mode,"stage":stage,
				"kind":p.kind,"definition":p.definition,"buildingId":p.get("buildingId")})
	return sites

func build_site(parent: Node3D, site: Dictionary, style: Dictionary) -> void:
	var node:=Node3D.new()
	node.position=Vector3(site.at.x+(site.width-1)*.5,0,site.at.y+(site.height-1)*.5)
	if site.get("buildingId") is String: node.set_meta("building_id",site.buildingId)
	parent.add_child(node)
	var hx:=float(site.width)*.5-.16
	var hz:=float(site.height)*.5-.16
	var entrance_x:=clampf(float(site.door.x)-node.position.x,-hx+.15,hx-.15)
	var garden_masonry: bool = style.get("structure","mixed")=="masonry"
	var base_height:=.27 if garden_masonry else .19
	if site.mode=="new":
		craft.box(node,Vector3(0,base_height*.5,-hz),Vector3(hx*2,base_height,.22),gray_brick)
		for span:Vector2 in [Vector2(-hx,entrance_x-.43),Vector2(entrance_x+.43,hx)]:
			if span.y-span.x>.02:
				craft.box(node,Vector3((span.x+span.y)*.5,base_height*.5,hz),Vector3(span.y-span.x,base_height,.22),gray_brick)
		for x:float in [-hx,hx]: craft.box(node,Vector3(x,base_height*.5,0),Vector3(.22,base_height,hz*2),gray_brick)
	if site.stage>=2 or site.mode!="new":
		var bays:=maxi(2,roundi(hx*2/2.0))
		for side:float in [-1.0,1.0]:
			var z:=side*hz
			var top:=_frame_eave(str(site.kind)) if site.mode=="new" else 3.34
			for i in range(bays+1):
				var x:=lerpf(-hx,hx,float(i)/bays)
				if side>0 and absf(x-entrance_x)<.54: continue
				craft.rod(node,Vector3(x,.08,z),Vector3(x,top,z),.073 if garden_masonry else .094,.86,joinery,7)
			craft.beam(node,Vector3(-hx,top-.14,z),Vector3(hx,top-.14,z),.10,chestnut)
			if site.mode!="new":
				craft.beam(node,Vector3(-hx,.28,z),Vector3(-hx+hx*.7,top-.14,z),.065,joinery)
	if site.stage>=3 and site.mode=="new":
		var bays:=maxi(2,roundi(hx*2/.65))
		var eave:=_frame_eave(str(site.kind))
		var peak:=eave+clampf(float(site.height)*(.31 if site.kind in ["lodge","school"] else .28),.72,1.92)
		for i in range(bays+1):
			var x:=lerpf(-hx,hx,float(i)/bays)
			for z:float in [-hz,hz]: craft.beam(node,Vector3(x,eave,z),Vector3(x,peak,0),.083,joinery)
		craft.beam(node,Vector3(-hx,peak,0),Vector3(hx,peak,0),.14,chestnut)
	craft.batch(node)

func _frame_eave(kind: String) -> float:
	return 3.18 if kind in ["lodge","school"] else (2.36 if kind in ["barn","greenhouse"] else 2.71)
