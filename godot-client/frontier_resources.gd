extends Node3D

# Physical resource IDs share geometry. Each picked source is resolved against
# the same meshes, material groups and instance transforms used for drawing.
var positions := {}
var cells := {}
var parts := {}
var signatures := {}
var batches := {}
var instances := {}

func configure(craft, world: Dictionary) -> void:
	if parts.is_empty():
		for style in ["tree", "stump", "bush", "fruit", "bare_bush", "rock", "quarry", "spring", "dry_spring"]:
			var sample := Node3D.new()
			match style:
				"tree", "stump":
					var height := 1.28 if style == "tree" else .26
					craft.rod(sample, Vector3.ZERO, Vector3(.05, height, .015), .19, .68, craft.painted.get_material("timber"))
					if style == "tree":
						craft.stone(sample, Vector3(-.13, 1.29, 0), Vector3(1.82, 1.54, 1.42), craft.mat("597653"), 1)
						craft.stone(sample, Vector3(.22, 1.70, .06), Vector3(1.24, 1.15, 1.20), craft.mat("80905e"), 4)
				"bush", "fruit", "bare_bush":
					craft.stone(sample, Vector3(.05, .31, 0), Vector3(1.32, .75, 1.0), craft.mat("8b9471" if style == "bare_bush" else "6d8457"), 3)
					if style != "bare_bush":
						var skin = craft.mat("bd7151" if style == "fruit" else "934e48")
						for p in [Vector3(-.22,.48,.20),Vector3(.14,.58,-.03),Vector3(.35,.37,.22)]:
							craft.stone(sample, p, Vector3(.19,.19,.19), skin, 1)
				"rock":
					craft.stone(sample, Vector3(0,.30,0), Vector3(1.35,.90,.93), craft.mat("8a8c7f"), 2)
				"quarry":
					craft.stone(sample,Vector3(0,.05,0),Vector3(.72,.10,.53),craft.mat("958c7b"),2)
				"spring", "dry_spring":
					craft.stone(sample, Vector3(0,.075,0), Vector3(1.72,.18,1.28), craft.mat("9d9981"), 3)
					craft.stone(sample, Vector3(0,.15,0), Vector3(1.43,.075,.99), craft.painted.get_material("water") if style == "spring" else craft.mat("766d59"), 3)
			craft.batch(sample)
			parts[style] = []
			for part: MeshInstance3D in sample.get_children():
				parts[style].append({"mesh":part.mesh, "triangles":part.mesh.generate_triangle_mesh(), "transform":part.transform, "material":part.material_override})
			sample.free()
	var grouped := {}
	cells.clear()
	positions.clear()
	instances.clear()
	for source in world.get("resources", []):
		var style := str(source.kind)
		if style not in ["tree","bush","spring","rock"]: continue
		var quantity := float(source.amount)
		if style == "rock" and quantity <= 0: style = "quarry"
		if style == "tree" and quantity <= 0: style = "stump"
		if style == "spring" and quantity <= 0: style = "dry_spring"
		if style == "bush":
			if quantity <= 0: style = "bare_bush"
			elif source.get("foodItem") == "fruit": style = "fruit"
		var cell := Vector2i(source.at.x, source.at.y)
		var id := str(source.id)
		var base := Vector3(cell.x, 0, cell.y)
		var pose := Transform3D(Basis(Vector3.UP, fposmod(cell.x*.85+cell.y*.53, TAU)),base)
		positions[id] = base
		if not cells.has(cell): cells[cell] = []
		cells[cell].append(id)
		instances[id] = {"style":style, "pose":pose}
		if not grouped.has(style): grouped[style] = []
		grouped[style].append(pose)
	for style in parts:
		var poses: Array = grouped.get(style, [])
		var signature := hash(poses)
		if signatures.get(style) == signature: continue
		signatures[style] = signature
		if not batches.has(style):
			var nodes := []
			for part in parts[style]:
				var draw := MultiMeshInstance3D.new()
				draw.multimesh = MultiMesh.new()
				draw.multimesh.transform_format = MultiMesh.TRANSFORM_3D
				draw.multimesh.mesh = part.mesh
				draw.material_override = part.material
				add_child(draw)
				nodes.append(draw)
			batches[style] = nodes
		for i in range(parts[style].size()):
			var batch: MultiMesh = batches[style][i].multimesh
			batch.instance_count = poses.size()
			for j in range(poses.size()):
				batch.set_instance_transform(j, poses[j] * parts[style][i].transform)

func pick(origin: Vector3, direction: Vector3, maximum: float) -> Dictionary:
	if direction.y >= -.00001: return {}
	# Every prototype fits within one cell of its anchor and is under 3 units high.
	var top := origin + direction * ((3.0 - origin.y) / direction.y)
	var ground := origin + direction * (-origin.y / direction.y)
	var best := maximum
	var id := ""
	for z in range(floori(minf(top.z,ground.z))-1,ceili(maxf(top.z,ground.z))+2):
		for x in range(floori(minf(top.x,ground.x))-1,ceili(maxf(top.x,ground.x))+2):
			for candidate in cells.get(Vector2i(x,z), []):
				var object: Dictionary = instances[candidate]
				for part in parts[object.style]:
					var pose: Transform3D = object.pose * part.transform
					var inverse := pose.affine_inverse()
					var local_origin := inverse * origin
					var local_dir := (inverse.basis * direction).normalized()
					var bounds: AABB = part.mesh.get_aabb()
					if bounds.intersects_ray(local_origin,local_dir) == null: continue
					var collision: Dictionary = part.triangles.intersect_ray(local_origin,local_dir)
					if collision.is_empty(): continue
					var distance := ((pose * Vector3(collision.position)) - origin).dot(direction)
					if distance >= 0 and distance < best:
						best = distance
						id = candidate
	return {} if id.is_empty() else {"resource":id}
