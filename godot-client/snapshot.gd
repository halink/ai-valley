class_name ValleySnapshot
extends RefCounted

# Full snapshots only. SSE deltas are NOT compatible with this M1 transport.
static func validate(value: Variant, validated_map: Variant = null) -> String:
	if not value is Dictionary or not value.get("world") is Dictionary:
		return "Missing world"
	if value.has("mvp"):
		if not value.mvp is Dictionary or value.mvp.get("driver") not in ["local-rules", "model", "disabled"] or not value.mvp.get("ephemeral") is bool:
			return "Invalid MVP mode"
	var world: Dictionary = value.world
	if not world.get("id") is String or not world.get("revision") is float and not world.get("revision") is int:
		return "Invalid world identity"
	if not is_finite(world.revision) or world.revision < 0 or world.revision != floor(world.revision):
		return "Invalid world revision"
	if not world.get("map") is Dictionary or not world.get("residents") is Array:
		return "Not a full snapshot"
	if not world.get("clock") is Dictionary or not world.clock.get("paused") is bool:
		return "Invalid clock"
	var map: Dictionary = world.map
	if map.has("settlement"):
		if not map.settlement is Dictionary:
			return "Invalid settlement"
		for axis in ["x", "y"]:
			if not (map.settlement.get(axis) is float or map.settlement.get(axis) is int):
				return "Invalid settlement position"
			if not is_finite(map.settlement[axis]):
				return "Invalid settlement position"
	var width = map.get("width", 0)
	var height = map.get("height", 0)
	if not (width is float or width is int) or not (height is float or height is int):
		return "Invalid map dimensions"
	if not is_finite(width) or not is_finite(height) or width <= 0 or height <= 0 or width != floor(width) or height != floor(height) or width * height > 1048576:
		return "Unsupported map dimensions"
	if not map.get("tiles") is Array or map.tiles.size() != int(width * height):
		return "Invalid tiles"
	if not is_same(map, validated_map):
		for tile in map.tiles:
			if not tile is String:
				return "Invalid tile"
	for field in ["buildings", "resources", "events"]:
		if world.has(field) and not world[field] is Array:
			return "Invalid " + field
	for building in world.get("buildings", []):
		if not building is Dictionary or not valid_position(building.get("at")) or not valid_position(building.get("door")):
			return "Invalid building position"
		for axis in ["width", "height"]:
			var size = building.get(axis)
			if not (size is float or size is int) or not is_finite(size) or size <= 0 or size > 1024:
				return "Invalid building size"
	for resource in world.get("resources", []):
		if not resource is Dictionary or not valid_position(resource.get("at")) or not resource.get("kind") is String:
			return "Invalid resource"
		var amount = resource.get("amount")
		if not (amount is float or amount is int) or not is_finite(amount) or amount < 0:
			return "Invalid resource amount"
	for entry in world.get("events", []):
		if not entry is Dictionary:
			return "Invalid event"
	for person in world.residents:
		if not person is Dictionary or not person.get("id") is String or not person.get("at") is Dictionary:
			return "Invalid resident"
		if person.has("inventory") and not person.inventory is Dictionary:
			return "Invalid inventory"
		var activity = person.get("activity")
		if activity != null and (not activity is Dictionary or not activity.get("path") is Array or not activity.get("action") is Dictionary):
			return "Invalid activity"
		if activity is Dictionary and activity.get("room") != null and (not activity.room is Dictionary or not activity.room.get("path") is Array):
			return "Invalid room activity"
		if person.has("appearance") and not person.appearance is Dictionary:
			return "Invalid appearance"
		for axis in ["x", "y"]:
			if not (person.at.get(axis) is float or person.at.get(axis) is int):
				return "Invalid resident position"
			if not is_finite(person.at[axis]):
				return "Invalid resident position"
	if world.has("valleySpiritBody") and world.valleySpiritBody != null:
		var body_error := _validate_spirit_body(world.valleySpiritBody)
		if not body_error.is_empty():
			return body_error
	if world.has("mvpWoodcraft") and world.mvpWoodcraft != null:
		var woodcraft_error := _validate_woodcraft(world.mvpWoodcraft)
		if not woodcraft_error.is_empty():
			return woodcraft_error
	return ""

static func _validate_woodcraft(state: Variant) -> String:
	if not state is Dictionary or state.get("version") != 1:
		return "Invalid mvpWoodcraft"
	if not state.get("buildingId") is String or not state.get("fixtures") is Array:
		return "Invalid mvpWoodcraft fixtures"
	var total: Variant = state.get("completedTotal")
	if not (total is int or total is float) or not is_finite(total) or total < 0 or total != floor(total):
		return "Invalid mvpWoodcraft total"
	for item in state.fixtures:
		if not item is Dictionary or not item.get("id") is String or not item.get("name") is String:
			return "Invalid mvpWoodcraft fixture"
		var cond: Variant = item.get("condition")
		if not (cond is int or cond is float) or not is_finite(cond) or cond < 0 or cond > 100:
			return "Invalid mvpWoodcraft condition"
	return ""

static func woodcraft_state(world: Dictionary) -> Dictionary:
	var state: Variant = world.get("mvpWoodcraft")
	return state if state is Dictionary and _validate_woodcraft(state).is_empty() else {}

static func woodcraft_fixture_name(id: String) -> String:
	return {"hall-table": "灶堂长案", "spice-rack": "青杉木架", "window-lattice": "北窗木棂"}.get(id, "木器")

static func woodcraft_summary(world: Dictionary) -> String:
	var state := woodcraft_state(world)
	if state.is_empty(): return ""
	var fixtures: Array = state.fixtures
	if fixtures.is_empty(): return ""
	var good := 0
	for item in fixtures:
		if float(item.condition) >= 85.0: good += 1
	var done := int(state.completedTotal)
	return "木作 %d/%d 完好" % [good, fixtures.size()] + (" · 已修 %d 次" % done if done > 0 else "")

static func woodcraft_details(world: Dictionary) -> String:
	var state := woodcraft_state(world)
	if state.is_empty(): return ""
	var fixtures: Array = state.fixtures
	if fixtures.is_empty(): return ""
	var parts: Array[String] = []
	for item in fixtures:
		var name_text: String = str(item.name).strip_edges().left(16)
		parts.append("%s %s%%" % [name_text, number_label(item.condition)])
	var done := int(state.completedTotal)
	var header := "灶堂木作台（已修缮 %d 次）" % done if done > 0 else "灶堂木作台（待修缮）"
	return header + "\n" + " · ".join(parts)

static func woodcraft_station(person: Dictionary, room: Dictionary, world: Dictionary) -> Dictionary:
	if person.get("status") != "alive" or person.get("inside") != "mvp-home" or room.get("style") != "hall":
		return {}
	var activity: Variant = person.get("activity")
	if not activity is Dictionary or not activity.get("path") is Array or not activity.path.is_empty():
		return {}
	var action: Variant = activity.get("action")
	var remaining: Variant = activity.get("remaining")
	if not action is Dictionary or action.get("type") != "mvpWoodcraft" or not (remaining is int or remaining is float) or not is_finite(remaining) or remaining <= 0:
		return {}
	var journey: Variant = activity.get("room")
	if journey is Dictionary:
		if journey.get("buildingId") != "mvp-home" or journey.get("mode") != "work" or not journey.get("path") is Array or not journey.path.is_empty():
			return {}
	elif journey != null:
		return {}
	for slot in room.get("slots", []):
		if slot is Dictionary and slot.get("key") == "mvp-woodcraft" and _same_point(person.get("roomAt"), slot.get("at")):
			return slot
	return {}

static func spirit_counsel(snapshot: Dictionary) -> Dictionary:
	var counsel: Variant = snapshot.get("valleySpiritCounsel")
	if not counsel is Dictionary or counsel.get("version") != 1:
		return {}
	var day: Variant = counsel.get("day")
	if not (day is int or day is float) or not is_finite(day) or day < 1 or day != floor(day):
		return {}
	var raw_items: Variant = counsel.get("items")
	if not raw_items is Array or raw_items.size() > 4:
		return {}
	var valid_items: Array[Dictionary] = []
	for item in raw_items:
		if not item is Dictionary: continue
		if not item.get("id") is String or (item.id as String).strip_edges().is_empty(): continue
		if not item.get("title") is String or not item.get("body") is String or not item.get("kind") is String: continue
		var at_min: Variant = item.get("atMinute")
		if not (at_min is int or at_min is float) or not is_finite(at_min) or at_min < 0: continue
		var clean := {
			"id": (item.id as String).left(160),
			"day": int(day),
			"atMinute": float(at_min),
			"kind": str(item.kind),
			"title": (item.title as String).strip_edges().left(48),
			"body": (item.body as String).strip_edges().left(200),
		}
		var cmd: Variant = item.get("suggestedCommand")
		if cmd is String:
			var trimmed := (cmd as String).strip_edges()
			if not trimmed.is_empty() and trimmed.length() <= 240 and not ("\n" in trimmed) and not ("\r" in trimmed):
				clean["suggestedCommand"] = trimmed
		var loc: Variant = item.get("locate")
		if loc is Dictionary and valid_position(loc.get("at")):
			var clean_loc := {"at": loc.at, "label": str(loc.get("label", "山谷位置")).left(48)}
			if loc.get("targetId") is String: clean_loc["targetId"] = loc.targetId
			if loc.get("kind") is String: clean_loc["kind"] = loc.kind
			clean["locate"] = clean_loc
		valid_items.append(clean)
	return {"version": 1, "day": int(day), "items": valid_items}

static func _validate_spirit_body(body: Variant) -> String:
	if not body is Dictionary or body.get("version") != 1:
		return "Invalid valleySpiritBody"
	if not valid_position(body.get("at")) or not valid_position(body.get("target")) or not valid_position(body.get("shrineAt")):
		return "Invalid valleySpiritBody position"
	var facing: Variant = body.get("facing")
	if not (facing is int or facing is float) or not is_finite(facing):
		return "Invalid valleySpiritBody facing"
	if body.get("state") not in ["resting", "observing", "gliding", "blessing", "guarding", "conversing"]:
		return "Invalid valleySpiritBody state"
	if body.get("mode") not in ["roam", "stay", "follow"]:
		return "Invalid valleySpiritBody mode"
	var focus_id: Variant = body.get("focusTargetId")
	if focus_id != null and not focus_id is String:
		return "Invalid valleySpiritBody focusTargetId"
	if body.has("stateUntilMinute") and body.stateUntilMinute != null:
		var until: Variant = body.stateUntilMinute
		if not (until is int or until is float) or not is_finite(until) or until < 0:
			return "Invalid valleySpiritBody stateUntilMinute"
	if body.has("lastMiracle") and body.lastMiracle != null:
		var miracle: Variant = body.lastMiracle
		if not miracle is Dictionary or not miracle.get("eventId") is String or not miracle.get("kind") is String or miracle.get("origin") not in ["player", "guardian"] or not valid_position(miracle.get("at")) or not miracle.get("label") is String:
			return "Invalid valleySpiritBody lastMiracle"
		var at_minute: Variant = miracle.get("atMinute")
		if not (at_minute is int or at_minute is float) or not is_finite(at_minute) or at_minute < 0:
			return "Invalid valleySpiritBody lastMiracle time"
		if miracle.has("targetId") and miracle.targetId != null and not miracle.targetId is String:
			return "Invalid valleySpiritBody lastMiracle targetId"
	return ""

static func spirit_body(world: Dictionary) -> Dictionary:
	var body: Variant = world.get("valleySpiritBody")
	return body if body is Dictionary and _validate_spirit_body(body).is_empty() else {}

static func spirit_state_label(state: String, in_temple_world := false) -> String:
	return {
		"resting": "在庙中静息" if in_temple_world else "石龛栖息",
		"observing": "静观山谷",
		"gliding": "林间巡游",
		"blessing": "施展神力",
		"guarding": "自主守护",
		"conversing": "聆听问山",
	}.get(state, "静候山中")

static func spirit_mode_label(mode: String) -> String:
	return {"roam": "自由巡游", "stay": "驻留凝望", "follow": "随行相伴"}.get(mode, "自由巡游")

static func spirit_guardian_scope(world: Dictionary) -> Dictionary:
	var defaults := {"health": true, "thirst": true, "hunger": true, "building": true, "ecology": true}
	var guard: Variant = world.get("valleySpiritGuard")
	if not guard is Dictionary: return defaults
	var scope: Variant = guard.get("scope")
	if not scope is Dictionary: return defaults
	var result := {}
	for key in defaults:
		var value: Variant = scope.get(key)
		result[key] = value if value is bool else true
	return result

static func project(at: Dictionary) -> Vector2:
	return Vector2((at.x - at.y) * 16.0, (at.x + at.y) * 8.0)

static func visible(person: Dictionary) -> bool:
	return person.get("inside") == null and person.get("regionalLocation") == null and person.get("residency") != "outside" and person.get("status") == "alive"

static func activity_label(person: Dictionary) -> String:
	if not person.has("activity"):
		return "行为：未知"
	var activity = person.get("activity")
	if not activity is Dictionary:
		return "暂无进行中行为 · 决策状态未知"
	var purpose := _action_summary(activity.get("action", {}))
	if not activity.get("path", []).is_empty() or (activity.get("room") is Dictionary and not activity.room.get("path", []).is_empty()):
		return "移动中 · 接下来：" + purpose
	return "到达现场：" + purpose

static func valid_position(at: Variant) -> bool:
	if not at is Dictionary:
		return false
	for axis in ["x", "y"]:
		if not (at.get(axis) is float or at.get(axis) is int) or not is_finite(at[axis]):
			return false
	return true

# Detail formatting never turns missing fields into zero or an inferred decision.
static func number_label(value: Variant) -> String:
	if (value is int or value is float) and is_finite(value):
		return ("%.1f" % value).trim_suffix(".0")
	return "未知"

# Simulation time comes only from the latest snapshot, never the device clock.
static func world_summary(world: Dictionary) -> String:
	var minute = world.get("minute")
	var clock_text := "世界时间未知"
	if (minute is int or minute is float) and is_finite(minute) and minute >= 0 and minute <= 9007199254740991:
		var whole := int(floor(minute))
		var day := int(whole / 1440) + 1
		var within_day := whole % 1440
		clock_text = "第 %d 天 · %02d:%02d（世界时间）" % [day, int(within_day / 60), within_day % 60]
	var resources = world.get("resources")
	if not resources is Array:
		return clock_text + "\n环境资源：未知"
	var berries := 0.0
	var water := 0.0
	var fruits := 0.0
	var wood := 0.0
	var stone := 0.0
	var stocked_bushes := 0
	var bush_count := 0
	for source in resources:
		if not source is Dictionary or source.get("kind") not in ["bush", "spring", "tree", "rock"]:
			continue
		var amount = source.get("amount")
		if not (amount is int or amount is float) or not is_finite(amount) or amount < 0:
			return clock_text + "\n环境资源：未知"
		if source.kind == "bush" and source.get("foodItem") == "fruit":
			fruits += amount
		elif source.kind == "bush":
			berries += amount
			bush_count += 1
			# Match scene nonempty-source coloring; not a harvestability claim.
			if amount > 0: stocked_bushes += 1
		elif source.kind == "spring": water += amount
		elif source.kind == "tree": wood += amount
		elif source.kind == "rock": stone += amount
	return clock_text + "\n浆果 %s · 有果浆果丛 %d/%d · 野果 %s\n水 %s · 木材 %s · 石料 %s\n以上为环境余量，不含居民库存" % [number_label(berries), stocked_bushes, bush_count, number_label(fruits), number_label(water), number_label(wood), number_label(stone)]

static func inventory_label(person: Dictionary) -> String:
	var inventory = person.get("inventory")
	if not inventory is Dictionary:
		return "库存：未知"
	var keys: Array = inventory.keys()
	keys.sort()
	var entries: Array[String] = []
	for key in keys:
		var value = inventory[key]
		if number_label(value) == "未知":
			entries.append(item_name(str(key)) + "：未知")
		elif value != 0:
			entries.append(item_name(str(key)) + "：" + number_label(value))
	return "库存：" + (", ".join(entries) if not entries.is_empty() else "空")

# Only read the physiology this resident is bound to. The snapshot may carry
# an older or guardian-defined version, so missing rates remain unknown.
static func body_reading(world: Dictionary, person: Dictionary) -> Dictionary:
	var reading := {
		"line": "健康 %s · 饥饿 %s · 精力 %s" % [number_label(person.get("health")), number_label(person.get("hunger")), number_label(person.get("energy"))],
		"detail": "",
		"risk": false,
	}
	if person.get("status") != "alive":
		if person.get("status") == "dead": reading.detail = "以上为身故时的身体记录。"
		return reading
	reading.detail = "当前快照未提供完整的身体规则。"
	var definitions: Variant = world.get("definitions")
	var binding: Variant = person.get("physiologyDefinition", "life/physiology@1")
	if not definitions is Dictionary or not binding is String: return reading
	var definition: Variant = definitions.get(binding)
	if not definition is Dictionary or definition.get("id") != "life/physiology" or not definition.get("data") is Dictionary: return reading
	var rules: Dictionary = definition.data
	for key in ["hungerDanger", "energyDanger", "hungerHealthDrain", "energyHealthDrain", "sleepFedThreshold", "sleepHealth", "sleepEnergy", "energyPerMinute"]:
		var value: Variant = rules.get(key)
		if not (value is int or value is float) or not is_finite(value) or value < 0: return reading
	var hunger: Variant = person.get("hunger")
	var energy: Variant = person.get("energy")
	if not (hunger is int or hunger is float) or not is_finite(hunger) or not (energy is int or energy is float) or not is_finite(energy): return reading
	var hunger_drain: float = float(rules.hungerHealthDrain) if hunger > rules.hungerDanger else 0.0
	var exhaustion_drain: float = float(rules.energyHealthDrain) if energy < rules.energyDanger else 0.0
	var causes: Array[String] = []
	if hunger_drain > 0: causes.append("过度饥饿")
	if exhaustion_drain > 0: causes.append("精力耗竭")
	reading.risk = not causes.is_empty()
	var context: String = "当前未触及饥饿、耗竭造成的健康损耗。"
	if reading.risk:
		context = "当前%s；若持续，基础健康损耗约 %s／游戏日。" % ["、".join(causes), number_label((hunger_drain + exhaustion_drain) * 1440.0)]
	var protection: Variant = person.get("decisionProtection")
	var now: Variant = world.get("minute")
	if protection is Dictionary and protection.has("endedAt") and protection.endedAt == null and (now is int or now is float) and is_finite(now):
		var deadline: Variant = protection.get("expiresAt")
		if (deadline is int or deadline is float) and is_finite(deadline) and now < deadline:
			context += "（等待有效决定的保护期可能暂缓此损耗。）"
	reading.detail = context + "\n健康：饥饿 > %s 时每日损耗约 %s，精力 < %s 时每日损耗约 %s，可叠加。" % [number_label(rules.hungerDanger), number_label(rules.hungerHealthDrain * 1440), number_label(rules.energyDanger), number_label(rules.energyHealthDrain * 1440)]
	reading.detail += "\n%s；饥饿 < %s 时，实际睡眠每游戏小时约恢复健康 %s。" % ["实际睡眠可恢复精力" if rules.sleepEnergy > 0 else "当前睡眠规则无精力恢复", number_label(rules.sleepFedThreshold), number_label(rules.sleepHealth * 60)]
	reading.detail += "\n原地停留或歇坐不恢复精力，清醒时每游戏小时自然消耗约 %s。" % number_label(rules.energyPerMinute * 60)
	return reading

# The pantry is optional for old saves, and a malformed or absent stock is not
# evidence of an empty shelf. Observation uses only the supplied balances.
const PANTRY_ITEMS = ["grain", "turnip", "driedFish", "water"]

static func pantry_state(world: Dictionary) -> Dictionary:
	var pantry: Variant = world.get("mvpPantry")
	if not pantry is Dictionary or pantry.get("version") != 1 or not pantry.get("initial") is Dictionary or not pantry.get("stock") is Dictionary:
		return {}
	for item in PANTRY_ITEMS:
		var initial = pantry.initial.get(item)
		var remaining = pantry.stock.get(item)
		if not (initial is int or initial is float) or not (remaining is int or remaining is float): return {}
		if not is_finite(initial) or not is_finite(remaining) or initial != floor(initial) or remaining != floor(remaining): return {}
		if initial < 0 or remaining < 0 or remaining > initial or initial > 9007199254740991: return {}
	return pantry

static func pantry_summary(world: Dictionary) -> String:
	var pantry := pantry_state(world)
	if pantry.is_empty(): return "食材余量未知" if world.has("mvpPantry") else ""
	var stock: Dictionary = pantry.stock
	return "食材余 %s 份" % number_label(stock.grain + stock.turnip + stock.driedFish)

static func pantry_stock_lines(world: Dictionary) -> String:
	var pantry := pantry_state(world)
	if pantry.is_empty(): return "余量未知"
	var lines: Array[String] = []
	for item in PANTRY_ITEMS:
		lines.append("%s %s" % ["清水" if item == "water" else item_name(item), number_label(pantry.stock[item])])
	return lines[0] + " · " + lines[1] + "\n" + lines[2] + " · " + lines[3]

# A resident remembers only their own recorded physical visit. Never fill
# gaps in that record with the present public stock shown on the place card.
static func personal_pantry_memory(person: Dictionary, now: Variant) -> String:
	var memory: Variant = person.get("mvpPantryKnowledge")
	if not memory is Dictionary or not memory.get("stock") is Dictionary: return "本人尚无食材柜亲见余量记录。"
	var at: Variant = memory.get("atMinute")
	if not (at is int or at is float) or not is_finite(at) or at < 0 or at > 9007199254740991: return "食材柜亲见记录未知。"
	if not (now is int or now is float) or not is_finite(now) or now < at: return "食材柜亲见记录未知。"
	var entries: Array[String] = []
	for item in PANTRY_ITEMS:
		var amount: Variant = memory.stock.get(item)
		if not (amount is int or amount is float) or not is_finite(amount) or amount < 0 or amount != floor(amount) or amount > 9007199254740991: return "食材柜亲见记录未知。"
		entries.append("%s %s" % ["清水" if item == "water" else item_name(item), number_label(amount)])
	var minute := int(floor(at))
	return "食材柜 · 上次亲见（不是现时余量）\n第 %d 天 %02d:%02d：%s" % [int(minute / 1440) + 1, int((minute % 1440) / 60), minute % 60, "、".join(entries)]

static func ingredient_label(ingredients: Variant) -> String:
	if not ingredients is Dictionary or ingredients.is_empty(): return "食材未知"
	var keys: Array = ingredients.keys()
	keys.sort()
	var entries: Array[String] = []
	for key in keys:
		var count = ingredients[key]
		if not (count is int or count is float) or not is_finite(count) or count <= 0 or count != floor(count):
			return "食材未知"
		entries.append("%s×%s" % [item_name(str(key)), number_label(count)])
	return "、".join(entries)

static func dish_name(value: Variant) -> String:
	# Names are plain observer text; a legacy unnamed action is not a named dish.
	if not value is String or value.strip_edges().is_empty() or value.length() > 24:
		return ""
	if "\n" in value or "\r" in value or "\t" in value or "「" in value or "」" in value:
		return ""
	return value.strip_edges()

static func cook_label(action: Dictionary) -> String:
	var name := dish_name(action.get("dishName"))
	return "烹制「%s」" % name if not name.is_empty() else "烹饪餐食"

static func seed_action_label(action: Dictionary) -> String:
	var kind := str(action.get("type", ""))
	var quantity: Variant = action.get("quantity", 1)
	var label := "领取种子" if kind == "mvpCollectSeed" else "留种"
	if not (quantity is int or quantity is float) or not is_finite(quantity) or quantity <= 0 or quantity != floor(quantity) or quantity > 9007199254740991:
		return label + "（数量未知）"
	return "%s · %s份%s" % [label, number_label(quantity), "种子" if kind == "mvpCollectSeed" else "根菜"]

# Cooking visuals and labels share the same proof of actual attendance. The
# work pose is not inferred from the intent, a queued action or travel alone.
static func cooking_station(person: Dictionary, room: Dictionary, world: Dictionary) -> Dictionary:
	if person.get("status") != "alive" or person.get("inside") == null:
		return {}
	var activity: Variant = person.get("activity")
	if not activity is Dictionary or not activity.get("path") is Array or not activity.path.is_empty():
		return {}
	var action: Variant = activity.get("action")
	if not action is Dictionary or action.get("type") not in ["cook", "mvpCookIngredients"]:
		return {}
	if action.get("type") == "mvpCookIngredients" and person.get("inside") != "mvp-home":
		return {}
	var remaining: Variant = activity.get("remaining")
	if not (remaining is int or remaining is float) or not is_finite(remaining) or remaining <= 0:
		return {}
	var journey: Variant = activity.get("room")
	if journey is Dictionary:
		if journey.get("buildingId") != person.get("inside") or journey.get("mode") != "work" or not journey.get("path") is Array or not journey.path.is_empty():
			return {}
	elif journey != null:
		return {}
	for slot in room.get("slots", []):
		if slot is Dictionary and slot.get("kind") == "kitchen" and _same_point(person.get("roomAt"), slot.get("at")):
			if journey is Dictionary and not _same_point(journey.get("target"), slot.get("at")):
				continue
			if action.get("type") == "mvpCookIngredients":
				var state: Variant = world.get("rooms")
				if not state is Dictionary or state.get("tick") != world.get("minute"):
					return {}
				for claim in state.get("claims", []):
					if claim is Dictionary and claim.get("buildingId") == person.get("inside") and claim.get("key") == slot.get("key") and claim.get("people", []) is Array and person.get("id") in claim.get("people", []):
						return slot
				return {}
			return slot
	return {}

# Only a visited physical seat counts. A plan with a pending route never
# occupies a stool in the illustration or earns a seated pose.
static func hall_seat(person: Dictionary, room: Dictionary) -> Dictionary:
	if person.get("status") != "alive" or person.get("inside") != "mvp-home" or person.get("residency") == "outside" or person.get("regionalLocation") != null or room.get("style") != "hall":
		return {}
	var activity: Variant = person.get("activity")
	if not activity is Dictionary or not activity.get("path") is Array or not activity.path.is_empty():
		return {}
	var action: Variant = activity.get("action")
	var remaining: Variant = activity.get("remaining")
	if not action is Dictionary or action.get("mvpAtTable") != true or action.get("type") not in ["eat", "wait"] or not (remaining is int or remaining is float) or not is_finite(remaining) or remaining <= 0:
		return {}
	var journey: Variant = activity.get("room")
	if journey is Dictionary:
		if journey.get("buildingId") != "mvp-home" or journey.get("mode") != "work" or not journey.get("path") is Array or not journey.path.is_empty() or not _same_point(journey.get("target"), person.get("roomAt")):
			return {}
	elif journey != null:
		return {}
	for slot in room.get("slots", []):
		if slot is Dictionary and slot.get("kind") == "seat" and str(slot.get("key", "")).begins_with("mvp-dining:") and _same_point(person.get("roomAt"), slot.get("at")):
			return slot
	return {}

static func _action_summary(action: Dictionary) -> String:
	var kind := str(action.get("type", ""))
	if kind == "wait" and action.get("mvpAtTable") == true: return "到灶堂桌边坐一会儿"
	var label := action_name(kind, str(action.get("operation", "")))
	if kind == "mvpCookIngredients": label = cook_label(action)
	if kind == "mvpWoodcraft": return "修缮" + woodcraft_fixture_name(str(action.get("fixtureId", "")))
	if kind in ["mvpCollectSeed", "mvpSaveSeed"]: return seed_action_label(action)
	if kind in ["mvpTakeIngredients", "mvpCookIngredients"]:
		label += "（" + ingredient_label(action.get("ingredients")) + "）"
	return label

static func action_detail(person: Dictionary) -> String:
	var activity = person.get("activity")
	if not activity is Dictionary:
		return activity_label(person)
	var target = activity.get("target")
	var target_text := "未知"
	if valid_position(target):
		target_text = "(%s, %s)" % [target.x, target.y]
	return activity_label(person) + " · 目标位置 " + target_text + " · 剩余工作时间 " + number_label(activity.get("remaining")) + " 世界分钟（不含路程）"

static func _same_point(a: Variant, b: Variant) -> bool:
	return valid_position(a) and valid_position(b) and a.x == b.x and a.y == b.y

static func resident_weather_label(sample: Dictionary, person: Dictionary, minute: Variant) -> String:
	if not (minute is int or minute is float) or not is_finite(minute) or minute < 0:
		return "本人现场天气观察不可用"
	if sample.get("schemaVersion") != 1 or sample.get("atMinute") != minute or not sample.get("resident") is Dictionary:
		return "本人现场天气观察不可用"
	var readings: Dictionary = sample.resident
	if not readings.has(person.get("id")): return "本人现场天气观察不可用"
	var seen: Variant = readings.get(person.get("id"))
	if seen == null or person.get("inside") != null or person.get("status") != "alive":
		return "本人未作当前户外天气观察"
	var weather := {"sun":"晴", "cloud":"阴", "rain":"雨", "snow":"雪", "mixed":"雨雪混合"}
	var temperatures := {"cold":"偏冷", "mild":"温和", "warm":"偏热"}
	var humidity := {"dry":"偏干", "ordinary":"无明显干湿感", "humid":"潮湿"}
	if not seen is Dictionary or not weather.has(seen.get("condition")) or not temperatures.has(seen.get("temperature")) or not humidity.has(seen.get("humidity")):
		return "本人现场天气观察不可用"
	return "本人户外所感（游戏分钟 %s）：%s · %s · %s" % [number_label(minute), weather[seen.condition], temperatures[seen.temperature], humidity[seen.humidity]]

# Plain observer description of the actual action, not inferred intent.
static func life_action(person: Dictionary, world: Dictionary, room_layouts: Dictionary = {}) -> String:
	var activity = person.get("activity")
	if not activity is Dictionary: return activity_label(person)
	var action: Dictionary = activity.get("action", {})
	var kind := str(action.get("type", ""))
	if kind == "mvpShelter":
		var entered: Variant = activity.get("mvpShelterEnteredAt")
		var now: Variant = world.get("minute")
		if not activity.has("mvpShelterEnteredAt") and person.get("inside") == null:
			return "前往共屋 · 本人在户外察觉降雨"
		var actual: bool = (entered is int or entered is float) and is_finite(entered) and entered >= 0 and (now is int or now is float) and is_finite(now) and now >= entered
		if actual and person.get("inside") == "mvp-home" and person.get("status") == "alive":
			var room: Dictionary = room_layouts.get("mvp-home", {})
			var entry: Variant = room.get("entry")
			if _same_point(person.get("roomAt"), entry):
				for building in world.get("buildings", []):
					if building.get("id") == "mvp-home" and building.get("kind") == "lodge" and building.get("ownerId") == "commons" and _same_point(person.get("at"), building.get("door")):
						return "已入共屋前室 · 短候"
		return "避雨安排进行中"
	var verb: String = {"eat":"吃饭", "sleep":"休息", "mvpDrink":"喝水", "talk":"交谈", "plant":"播种", "water":"浇菜", "harvest":"收菜", "cook":"做饭", "mvpCollectSeed":"领种", "mvpSaveSeed":"留种", "wait":"停留"}.get(kind, action_name(kind, str(action.get("operation", ""))))
	if kind == "gather":
		verb = "采集"
		for source in world.get("resources", []):
			if source.get("id") == action.get("resourceId"):
				verb = "取水" if source.get("kind") == "spring" else ("采野果" if source.get("foodItem") == "fruit" else "采浆果") if source.get("kind") == "bush" else "采集" + resource_name(str(source.get("kind")))
	var path = activity.get("path", [])
	var room = activity.get("room")
	var travelling: bool = path is Array and not path.is_empty()
	if room is Dictionary and room.get("path") is Array: travelling = travelling or not room.path.is_empty() or room.get("mode") == "exit"
	if kind in ["eat", "wait"] and action.get("mvpAtTable") == true and room_layouts.get("mvp-home", {}).get("style") == "hall":
		var layout: Dictionary = room_layouts.get("mvp-home", {})
		if not hall_seat(person, layout).is_empty():
			return "在灶堂桌边吃饭" if kind == "eat" else "在灶堂桌边坐着"
		return "在路上 · 去桌边" if travelling else "准备到桌边"
	if kind == "mvpCookIngredients":
		var dish := cook_label(action)
		var layout: Dictionary = {} if person.get("inside") == null else room_layouts.get(person.inside, {})
		var prefix := "在路上 · 去灶堂" if travelling else "正在" if not cooking_station(person, layout, world).is_empty() else "准备"
		return prefix + dish + " · " + ingredient_label(action.get("ingredients"))
	if kind == "mvpWoodcraft":
		var fixture := woodcraft_fixture_name(str(action.get("fixtureId", "")))
		var layout: Dictionary = {} if person.get("inside") == null else room_layouts.get(person.inside, {})
		var prefix := "在路上 · 去灶堂" if travelling else ("正在木作台" if not woodcraft_station(person, layout, world).is_empty() else "准备")
		return prefix + "修缮「" + fixture + "」"
	if kind in ["mvpCollectSeed", "mvpSaveSeed"]:
		return ("在路上 · 去" if travelling else "正在") + seed_action_label(action)
	var label := "在路上 · 去" + verb if travelling else "正在" + verb
	if kind == "mvpTakeIngredients":
		label += " · " + ingredient_label(action.get("ingredients"))
	return label

# The current accepted plan is an explicit game artifact, not hidden model reasoning.
# Never fall back to person.intention: that text can outlive its completed plan.
static func plan_summary(person: Dictionary) -> String:
	if not person.has("plan"):
		return "行为计划：未知"
	var plan = person.get("plan")
	if plan == null:
		return "暂无待执行计划"
	if not plan is Dictionary or not plan.get("actions") is Array:
		return "行为计划：未知"
	var intention = plan.get("intention")
	var declared := "未提供"
	if intention is String and not intention.strip_edges().is_empty():
		# Plain Label text, bounded and single-line; never render markup or links.
		declared = intention.replace("\n", " ").replace("\r", " ").replace("\t", " ").strip_edges().left(240)
		if intention.length() > 240: declared += "…"
	var queued: Array[String] = []
	for action in plan.actions.slice(0, 5):
		queued.append(_action_summary(action) if action is Dictionary else "未知行为")
	var next := "无后续动作"
	if not queued.is_empty():
		next = " → ".join(queued)
		if plan.actions.size() > 5: next += " → …"
	return "计划：" + declared + "\n待执行：" + next

static func failure_label(person: Dictionary) -> String:
	if not person.has("lastFailure"):
		return "上次行为失败：未知"
	# Match whole engine-owned strings only; never echo arbitrary/model text.
	if person.lastFailure == null:
		return "上次行为失败：无记录"
	var reasons := {
		"没有这份可以食用的实际食品": "所选食品不存在、不可食用或数量不足",
		"没有携带一份实际清水": "随身清水不足",
		"资源已不足，须重新决定": "目标资源不足，需要重新决定",
		"资源或实际位置已经变化": "资源或实际位置已变化，需要重新决定",
		"尚未找到这处资源": "目标资源不存在或尚未被居民发现",
		"目标目前没有可达路线": "目标目前没有可达路线",
		"泉水已淤塞，须退水后实际清理才可安全取用": "泉水淤塞，暂不能取水",
		"尚未拥有可使用的真实床位，当前住处存在床位缺口": "当前没有可用床位",
		"MVP当前没有可使用的真实自有床位": "当前没有可用自有床位",
		"真实床位已经失效，须留在当前位置重新决定": "原床位已失效，需要重新决定",
		"原床位已经改变，须留在当前位置重新决定": "原床位已改变，需要重新决定",
		"实际床位或室内路线已阻断，须留在当前位置重新决定": "床位或室内路线受阻",
		"真实床位仍被其他居民实际占用，须重新决定": "床位被其他居民占用"
	}
	var reason := "有记录（未识别原因，详情已隐藏）"
	if person.lastFailure is String:
		reason = reasons.get(person.lastFailure, reason)
	return "上次行为失败：" + reason + "（历史记录，不代表当前仍受阻）"

static func status_number(value: Variant, integer: bool = false) -> String:
	if number_label(value) == "未知" or value < 0:
		return "未知"
	if integer and value != floor(value):
		return "未知"
	return ("%.1f" % value).trim_suffix(".0")

static func model_status(observation: Dictionary, actor_id: String = "") -> String:
	var model = observation.get("model")
	if not model is Dictionary:
		return "模型请求／冷却／上次错误：未知"
	var parts: Array[String] = []
	if observation.get("paused") is bool:
		parts.append("已暂停" if observation.paused else "世界时钟运行中")
	else:
		parts.append("时钟：未知")
	var ids = model.get("requestActorIds")
	var valid_ids: bool = ids is Array
	if valid_ids:
		for id in ids:
			if not id is String:
				valid_ids = false
	if not actor_id.is_empty():
		return ("该居民模型请求处理中" if actor_id in ids else "该居民无进行中模型请求") if valid_ids else "该居民模型请求：未知"
	parts.append("进行中请求数：" + status_number(model.get("requestCount"), true))
	parts.append("冷却中的供应商通道数：" + status_number(model.get("cooldownProviders"), true))
	parts.append("快照时最长剩余冷却：" + status_number(model.get("cooldownRemainingMs")) + " ms")
	var failure = model.get("lastFailure", "unknown")
	var allowed := ["http_429", "http_error", "invalid_response", "unresolved_request", "other_failure"]
	parts.append("最近模型错误：" + ("当前状态无记录" if failure == null else (error_name(str(failure)) if failure in allowed else "未知")))
	return " · ".join(parts)

static func thirst_label(world: Dictionary, person_id: String) -> String:
	var seasons:Variant=world.get("frontierSeasons")
	if seasons is Dictionary and seasons.get("version")==1 and seasons.get("thirst") is Dictionary and seasons.thirst.has(person_id):
		var caption := "口渴 %.1f / 100 · 饮用1份安全水可缓解50" % (float(seasons.thirst[person_id])/14400000.0)
		var p: Dictionary = seasons.get("body",{}).get("people",{}).get(person_id,{})
		if not p.is_empty(): caption += "\n身体观察 · %s · 热湿负荷 %d%% · 多耗体力 %.2f · 久渴疲惫 %.2f · 睡眠恢复 %.1f%%" % [p.reason,roundi(float(p.heat)/10),p.heatEnergy,p.fatigue,float(p.sleepPermille)/10]
		if seasons.get("body",{}).get("definition") == "frontier/body-water-rest@2":
			var losses: Dictionary = p.get("thirstHealth",{})
			caption += "\n久渴造成健康损耗 · 今日 %.2f · 累计 %.2f" % [float(losses.get("today",0)),float(losses.get("total",0))]
		return caption
	var state = world.get("mvpDrinking")
	if not state is Dictionary or state.get("version") != 1 or not state.get("thirst") is Dictionary:
		return "口渴：未启用／未知"
	return "口渴：" + number_label(state.thirst.get(person_id)) + "/100"

# Optional room projection is accepted only for this exact snapshot. Fail closed.
static func room_views(value: Dictionary) -> Dictionary:
	var result := {}
	var view = value.get("roomViews")
	var w: Dictionary = value.world
	var garden := false
	for district: Dictionary in w.get("map",{}).get("suzhouGarden",{}).get("districts",[]):
		if district.get("garden") is Dictionary:
			garden = true
			break
	var views_limit := 2048 if garden else 64
	var width_limit := 64
	var height_limit := 256 if garden else 64
	var slots_limit := 256 if garden else 128
	if not view is Dictionary or view.get("worldId") != w.id or view.get("revision") != w.revision or not view.get("rooms") is Array or view.rooms.size() > views_limit:
		return result
	var observable := {}
	var kinds := ["home","lodge","clinic","school","workshop","barn","greenhouse","store"] if garden else ["home","lodge"]
	for b: Dictionary in w.get("buildings", []):
		if b.get("kind") in kinds: observable[b.get("id","")] = true
	for room in view.rooms:
		if not room is Dictionary or not room.get("buildingId") is String:
			return {}
		if not observable.has(room.buildingId) or result.has(room.buildingId): return {}
		for axis in ["width", "height"]:
			var n = room.get(axis)
			var limit := width_limit if axis == "width" else height_limit
			if not (n is int or n is float) or not is_finite(n) or n != floor(n) or n < 6 or n > limit: return {}
		if not room.get("slots") is Array or room.slots.size() > slots_limit or not room.get("blocked") is Array or room.blocked.size() > 4096 or not room_position(room.get("entry"), room): return {}
		for slot in room.slots:
			if not slot is Dictionary or not slot.get("key") is String or not slot.get("kind") is String or not room_position(slot.get("at"), room): return {}
		for at in room.blocked:
			if not room_position(at, room): return {}
		result[room.buildingId] = room
	return result

static func room_position(at: Variant, room: Dictionary) -> bool:
	return valid_position(at) and at.x == floor(at.x) and at.y == floor(at.y) and at.x >= 0 and at.y >= 0 and at.x < room.width and at.y < room.height

static func resident_room_position(at: Variant, room: Dictionary) -> bool:
	return room_position(at, room) and at.x >= 1 and at.y >= 4 and at.x < room.width-1 and at.y < room.height-1

# Central vocabulary for protocol enums; extend here when adding actions/items.
# Unknown protocol identifiers are not user-facing names.
const ITEM_NAMES := {
	"springSeed": "春秋芜菁种",
	"springRoot": "春秋芜菁",
	"summerSeed": "夏根种",
	"summerRoot": "夏根",
	"winterSeed": "冬根种",
	"winterRoot": "冬根",
	"wood": "木材",
	"stone": "石头",
	"berry": "浆果",
	"seed": "种子",
	"turnip": "根菜",
	"meal": "餐食",
	"water": "清水",
	"grain": "谷物",
	"fruit": "野果",
	"fish": "鱼",
	"egg": "鸡蛋",
	"milk": "鲜奶",
	"cheese": "奶酪",
	"bread": "面包",
	"preserve": "水果罐藏",
	"gameMeat": "生猎肉",
	"fodder": "饲料",
	"manure": "畜粪",
	"compost": "堆肥",
	"herb": "药草",
	"medicine": "照护药剂",
	"ore": "铁矿石",
	"coal": "燃煤",
	"bar": "铁锭",
	"plank": "木板",
	"fiber": "纤维",
	"cloth": "布料",
	"wool": "羊毛",
	"sapling": "果树苗",
	"chickCrate": "鸡雏运输笼",
	"goatCrate": "山羊运输笼",
	"sheepCrate": "绵羊运输笼",
	"duckCrate": "家鸭运输笼",
	"cowCrate": "牛运输栏",
	"axeKit": "斧具",
	"pickKit": "镐具",
	"rodKit": "钓具",
	"spearKit": "猎矛",
	"perch": "鲜湖鲈",
	"carp": "鲜河鲤",
	"catfish": "鲜夜鲶",
	"bream": "鲜雨鲂",
	"snapper": "鲜海鲷",
	"cod": "鲜寒水鳕",
	"crucian": "鲜冬鲫",
	"duckEgg": "鸭蛋",
	"driedFish": "鱼干",
	"meat": "肉",
}

static func item_name(code: String) -> String:
	return ITEM_NAMES.get(code, "未知物品")

const FORMAL_ACTIONS := {
	"accept": "接受交换",
	"adoption": "办理收养",
	"infantEstate": "办理幼儿原宅单项修护",
	"childStay": "接应幼儿临时借宿",
	"receptionMail": "递送同住变更原信",
	"mealProxy": "办理备餐委托",
	"adultPresence": "陪伴照看",
	"agency": "安排生活协助",
	"basinDeed": "到地界办理权契",
	"basinFarm": "南口东畦耕作",
	"basinWood": "踏查南口林缘",
	"build": "营造房屋",
	"buildingMigration": "搬迁建筑",
	"bury": "安葬",
	"businessRelocation": "迁移商铺",
	"care": "照护",
	"civic": "办理公共事务",
	"commons": "取用公共服务",
	"construction": "参与工程",
	"culture": "参与聚会",
	"debt": "处理借贷",
	"design": "绘制或研习图纸",
	"economy": "经营买卖",
	"education": "参与教学",
	"emergencyCare": "安排紧急照护",
	"employment": "办理聘约",
	"familyConsent": "答复家人",
	"familyRelocation": "商议家庭迁居",
	"ferry": "办理渡运",
	"foreignTrade": "办理镇外贸易",
	"frontierHazard": "应对灾情",
	"fosterChild": "接养孩子",
	"funerary": "办理身后事",
	"health": "安排诊疗",
	"homeReply": "回复同住邀请",
	"household": "办理家务",
	"industry": "从事生产",
	"inviteHome": "邀请同住",
	"landRights": "办理用地",
	"lastWish": "留下或查阅心愿",
	"learn": "学艺",
	"leave": "离谷",
	"lodge": "借宿",
	"longCare": "参与长期照护",
	"mvpAgedFruitEat": "吃落果",
	"mvpAgedFruitPickup": "捡落果",
	"offer": "提出交换",
	"outsideAid": "办理谷外接应",
	"personalFoodGift": "分享食物",
	"pregnancyPreparation": "做孕期准备",
	"premises": "办理场地租用",
	"production": "加工物资",
	"promise": "核对约定",
	"propose": "与人商议",
	"publicDuty": "值守",
	"regionSurvey": "外出勘察",
	"respond": "回应提议",
	"separate": "商议分开",
	"settle": "安家",
	"shareFoodSource": "告知食物来源",
	"social": "与人来往",
	"socialAppointment": "安排会面",
	"stayOutside": "在谷外停留",
	"tendChild": "照料孩子",
	"travelToValley": "朝山谷赶路",
	"travelWithFamily": "与家人同行",
	"visitorJourney": "行旅",
	"waterSupply": "办理供水",
}
const OPERATION_NAMES := {
	"civic": {"propose": "提出议案", "vote": "为议案投票", "donate": "向公库捐款", "deliverReserve": "交付公粮", "supplyReserve": "交付储备口粮", "openReserve": "启用口粮储备", "supply": "供应物资", "repair": "修理公共设施"},
	"culture": {"propose": "筹办聚会", "cohost": "答复合办邀请", "rsvp": "回应邀约", "withdraw": "退出聚会", "cancel": "取消聚会", "prepare": "准备会场", "attend": "参加聚会", "open": "主持开场", "speak": "在聚会上发言", "cleanup": "收拾会场", "supply": "送来物资", "take": "领取茶点", "reclaim": "取回余料", "protectEstate": "保管遗留物资", "invite": "发出邀请"},
	"waterSupply": {"drinkCarried": "喝随身的水", "drink": "饮水", "drinkPublic": "喝公共饮水", "setRainBucket": "安放雨桶", "takeRainBucket": "取回雨桶", "confirmRecoveryDrink": "当面回应协助饮水", "assistDrink": "在场协助饮水"},
	"basinFarm": {"inspect":"现场勘田","claim":"申请耕作权","sow":"播种芜菁","irrigate":"现场浇灌","reap":"收获芜菁"},
	"basinWood": {"survey": "勘察林缘", "gather": "采集木材"},
	"industry": {"fish": "钓鱼", "hunt": "狩猎", "mine": "采矿", "feedAnimal": "喂养牲畜", "stockBarnFeed": "给公共食槽投料", "waterAnimal": "给牲畜饮水", "tendTree": "照料果树", "harvestFruit": "采摘果实", "repairFence": "修理围栏", "craft": "制作物品"},
	"education": {"teach": "授课", "study": "学习", "enroll": "报名上课"},
	"construction": {"propose": "提出建造方案", "fund": "资助工程", "work": "施工", "supply": "供应工程材料", "expand": "规划扩建"},
	"employment": {"work": "按约上工", "post": "发布聘约", "renew": "商谈续约"},
}

static func action_name(code: String, operation := "") -> String:
	if OPERATION_NAMES.has(code) and OPERATION_NAMES[code].has(operation): return OPERATION_NAMES[code][operation]
	if FORMAL_ACTIONS.has(code): return FORMAL_ACTIONS[code]
	if code == "mvpShelter": return "前往共屋避雨"
	if code == "mvpInspect": return "查看公共工位"
	if code == "mvpPreservation":
		return {"install":"安装罐藏工位", "preserve":"制作水果罐藏"}.get(operation, "未知罐藏劳动")
	if code == "mvpAgriculture":
		return {"collectSeed":"领取三季种子", "plant":"播种根菜", "harvest":"收获根菜", "clear":"清理作物", "saveSeed":"根菜留种", "cook":"烹饪根菜"}.get(operation, "未知新作物劳动")
	return {"mvpWoodcraft": "灶堂木作修缮", "mvpCollectSeed": "领取种子", "mvpSaveSeed": "留种", "cook": "做饭", "mvpTakeIngredients": "领取食材", "mvpCookIngredients": "烹饪", "plant": "播种", "water": "浇水", "harvest": "收获", "wait": "等待", "gather": "采集", "eat": "进食", "mvpDrink": "饮水", "rest": "休息", "move": "移动", "sleep": "睡觉", "fish": "钓鱼", "talk": "交谈"}.get(code, "未知行为")

static func error_name(code: String) -> String:
	return {"http_429": "请求受限（HTTP 429）", "http_error": "服务响应错误", "invalid_response": "响应格式无效", "unresolved_request": "请求未完成", "other_failure": "其他错误"}.get(code, "未知")

static func resident_name(person: Dictionary) -> String:
	var value = person.get("name")
	return value if value is String and not value.strip_edges().is_empty() else "未命名居民"

static func resident_status(person: Dictionary) -> String:
	return {"alive": "存活", "dead": "死亡"}.get(person.get("status", ""), "状态未知")

static func resident_immersed(world: Dictionary, resident_id: String) -> bool:
	var hazards: Variant = world.get("frontierHazards")
	if not hazards is Dictionary or not hazards.get("waterRescues") is Array: return false
	for entry in hazards.waterRescues:
		if entry is Dictionary and entry.get("personId")==resident_id and entry.get("status")=="immersed": return true
	return false

static func resource_name(code: String) -> String:
	return {"spring": "泉水", "bush": "浆果丛", "tree": "树木", "rock": "岩石"}.get(code, "未知资源")

static func garden_layout(map: Dictionary) -> Dictionary:
	var layout = map.get("mvpGarden")
	return layout if layout is Dictionary and layout.get("version") == 1 else {}

static func resource_place_name(map: Dictionary, resource: Dictionary) -> String:
	if resource.get("kind") == "bush" and resource.get("foodItem") == "fruit": return "野果灌丛"
	var layout := garden_layout(map)
	if not layout.is_empty():
		if resource.get("id") == "mvp-spring" and valid_position(layout.get("well")): return "灶堂水井"
		if resource.get("id") == "mvp-spring-east": return "溪东泉"
	return resource_name(str(resource.get("kind", "")))

# Only the resident's delivered records; never fill gaps from the world ledger.
static func memory_summary(person: Dictionary) -> String:
	var memories = person.get("memories")
	if not memories is Array:
		return "本人近期经历：未知"
	var records: Array = []
	for memory in memories:
		if not memory is Dictionary or not memory.get("text") is String:
			continue
		var received = memory.get("receivedAt")
		if not (received is int or received is float) or not is_finite(received) or received < 0:
			continue
		records.append(memory)
	records.sort_custom(func(a, b): return a.receivedAt > b.receivedAt)
	var lines: Array[String] = ["近期经历"]
	for memory in records.slice(0, 4):
		var source: String = {"self": "亲历", "witness": "目睹", "heard": "听闻"}.get(memory.get("source"), "来源未知")
		var excerpt: String = memory.text.replace("\n", " ").replace("\r", " ").replace("\t", " ").strip_edges().left(180)
		if memory.text.length() > 180: excerpt += "…"
		lines.append("游戏分钟 %s · %s：%s" % [number_label(memory.receivedAt), source, excerpt])
	if records.is_empty(): lines.append("暂无记录。")
	return "\n".join(lines)

# Only describes the received definition; it does not predict the next harvest.
static func resource_renewal(world: Dictionary, resource: Dictionary) -> String:
	var ecology: Variant = world.get("mvpResources")
	if ecology is Dictionary and ecology.get("version") == 1:
		var renewal: Variant = ecology.get("renewal", {}).get(str(resource.get("id", "")))
		if renewal is Dictionary:
			var rate: Variant = renewal.get("perDay")
			if (rate is float or rate is int) and is_finite(float(rate)) and rate > 0:
				return "\n每日恢复 %.2f 份" % float(rate)
	var days: Variant = resource.get("regrowthDays")
	if not (days is float or days is int) or not is_finite(float(days)) or days < 0: return "\n恢复信息未知"
	if days == 0: return "\n不可再生"
	return "\n恢复周期 %s 游戏日" % str(days)

static func decision_receipts(world: Dictionary, id: String) -> String:
	var rows: Array = world.get("metrics", {}).get("residentDecisions", [])
	var lines := PackedStringArray()
	var outcomes := {"accepted":"已接受计划", "rejected":"计划被退回", "failed":"本次决定失败", "interrupted":"服务中断", "withdrawn":"已退出等候"}
	var reasons := {"actor_changed":"人物状态已变", "plan_invalid":"行动条件已变", "preparation":"准备选项失败", "paused":"世界暂停", "limited":"供应方限流", "provider":"供应方返回错误", "invalid_reply":"回复无法用作行动", "unverified":"结果未核实"}
	var stages := {"selected":"选定", "travel":"已动身", "working":"在场办理", "completed":"已办完", "ended":"已结束", "interrupted":"中断", "scheduled":"已安排"}
	for i in range(rows.size()-1, -1, -1):
		var row: Dictionary = rows[i]
		if row.get("actorId") != id: continue
		var label := str(outcomes.get(row.get("outcome",""), "等待回复" if row.has("sent") else ("准备派发" if row.has("reserved") else "排队中")))
		var times := PackedStringArray(["第 %d 分钟排队" % int(row.queued.minute)])
		if row.has("sent"):
			var wait_ms := maxi(0,int(row.sent.wallMs)-int(row.queued.wallMs))
			times.append("等候 %.1f 秒后发起" % (wait_ms/1000.0))
		if row.has("replied"): times.append("第 %d 分钟收到回复" % int(row.replied.minute))
		if row.has("reason"): times.append(str(reasons.get(row.reason, "条件有变化")))
		if row.has("planId"):
			var events: Array = world.get("events", [])
			for j in range(events.size()-1, -1, -1):
				var trace: Dictionary = events[j].get("activityTrace", {})
				if trace.get("planId") == row.planId:
					times.append("第 %d 步%s" % [int(trace.step),str(stages.get(trace.phase,""))])
					break
		var number := "决定 #%d" % int(row.requestNumber) if row.has("requestNumber") else "决定"
		lines.append("%s · %s\n%s" % [number,label,"，".join(times)])
		if lines.size() >= 3: break
	return "\n".join(lines)
