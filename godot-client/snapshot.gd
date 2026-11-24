class_name ValleySnapshot
extends RefCounted

# Full snapshots only. SSE deltas are NOT compatible with this M1 transport.
static func validate(value: Variant) -> String:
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
	return ""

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

static func mode_label(snapshot: Dictionary) -> String:
	var mode = snapshot.get("mvp")
	if not mode is Dictionary:
		return "观察接口 · 客户端尚未验证决策来源"
	if mode.get("fault") == "unresolved_model_request":
		return "模型请求待核实 · 原存档已停表"
	var label := "模型已禁用 · 不自动改用规则"
	if mode.driver == "local-rules":
		label = "规则驱动合成演示 · 不调用大模型"
	elif mode.driver == "model":
		label = "已配置模型 · 供应商响应不等于验收结果"
	return label + (" · 不保存世界" if mode.ephemeral else " · 世界持久保存")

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

static func _action_summary(action: Dictionary) -> String:
	var kind := str(action.get("type", ""))
	var label := action_name(kind, str(action.get("operation", "")))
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
	var label := "在路上 · 去" + verb if travelling else "正在" + verb
	if kind in ["mvpTakeIngredients", "mvpCookIngredients"]:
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
	var state = world.get("mvpDrinking")
	if not state is Dictionary or state.get("version") != 1 or not state.get("thirst") is Dictionary:
		return "口渴：未启用／未知"
	return "口渴：" + number_label(state.thirst.get(person_id)) + "/100"

# Optional room projection is accepted only for this exact snapshot. Fail closed.
static func room_views(value: Dictionary) -> Dictionary:
	var result := {}
	var view = value.get("roomViews")
	var w: Dictionary = value.world
	if not view is Dictionary or view.get("worldId") != w.id or view.get("revision") != w.revision or not view.get("rooms") is Array or view.rooms.size() > 64:
		return result
	for room in view.rooms:
		if not room is Dictionary or not room.get("buildingId") is String:
			return {}
		var found := false
		for b in w.get("buildings", []):
			if b.get("id") == room.buildingId and b.get("kind") in ["home", "lodge"]: found = true
		if not found or result.has(room.buildingId): return {}
		for axis in ["width", "height"]:
			var n = room.get(axis)
			if not (n is int or n is float) or not is_finite(n) or n != floor(n) or n < 6 or n > 64: return {}
		if not room.get("slots") is Array or room.slots.size() > 128 or not room.get("blocked") is Array or room.blocked.size() > 4096 or not room_position(room.get("entry"), room): return {}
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
static func item_name(code: String) -> String:
	return {"springSeed": "春秋芜菁种", "springRoot": "春秋芜菁", "summerSeed": "夏根种", "summerRoot": "夏根", "winterSeed": "冬根种", "winterRoot": "冬根", "preserve": "水果罐藏", "meal": "餐食", "seed": "种子", "turnip": "根菜", "berry": "浆果", "fruit": "野果", "water": "清水", "wood": "木材", "stone": "石头", "fish": "鱼", "grain": "谷物", "meat": "肉", "bread": "面包", "egg": "鸡蛋", "milk": "鲜奶", "cheese": "奶酪", "perch": "鲜湖鲈", "carp": "鲜河鲤", "catfish": "鲜夜鲶", "bream": "鲜雨鲂", "snapper": "鲜海鲷", "cod": "鲜寒水鳕", "crucian": "鲜冬鲫", "duckEgg": "鸭蛋", "driedFish": "鱼干"}.get(code, "未知物品")

static func action_name(code: String, operation := "") -> String:
	if code == "mvpShelter": return "前往共屋避雨"
	if code == "mvpInspect": return "查看公共工位"
	if code == "mvpPreservation":
		return {"install":"安装罐藏工位", "preserve":"制作水果罐藏"}.get(operation, "未知罐藏劳动")
	if code == "mvpAgriculture":
		return {"collectSeed":"领取三季种子", "plant":"播种根菜", "harvest":"收获根菜", "clear":"清理作物", "saveSeed":"根菜留种", "cook":"烹饪根菜"}.get(operation, "未知新作物劳动")
	return {"mvpCollectSeed": "领取种子", "mvpSaveSeed": "留种", "cook": "做饭", "mvpTakeIngredients": "领取食材", "mvpCookIngredients": "烹饪", "plant": "播种", "water": "浇水", "harvest": "收获", "wait": "等待", "gather": "采集", "eat": "进食", "mvpDrink": "饮水", "rest": "休息", "move": "移动", "sleep": "睡觉", "fish": "钓鱼", "talk": "交谈"}.get(code, "未知行为")

static func error_name(code: String) -> String:
	return {"http_429": "请求受限（HTTP 429）", "http_error": "服务响应错误", "invalid_response": "响应格式无效", "unresolved_request": "请求未完成", "other_failure": "其他错误"}.get(code, "未知")

static func resident_name(person: Dictionary) -> String:
	var value = person.get("name")
	return value if value is String and not value.strip_edges().is_empty() else "未命名居民"

static func resident_status(person: Dictionary) -> String:
	return {"alive": "存活", "dead": "死亡"}.get(person.get("status", ""), "状态未知")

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
	for memory in records.slice(0, 3):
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
