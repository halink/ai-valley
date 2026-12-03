extends RefCounted

const RECORD_LIMIT := 100
const HALL_ID := "mvp-home"
const RULE_GREETING := "〔规则示例问候〕"
const DRINK_REPORT := "自行饮用1份随身清水，库存实际扣减1份，口渴从"
const DRINK_SUFFIX := "；MVP未启用缺水伤害。"
const Snapshot = preload("res://snapshot.gd")

static func from_world(world: Dictionary, driver: String, limit := RECORD_LIMIT) -> Array[Dictionary]:
	var result: Array[Dictionary] = []
	var residents := {}
	for person in world.get("residents", []):
		residents[person.id] = Snapshot.resident_name(person)
	var events: Array = world.get("events", [])
	for index in range(events.size() - 1, maxi(-1, events.size() - RECORD_LIMIT - 1), -1):
		var event: Dictionary = events[index]
		var text: Variant = event.get("text")
		if not text is String or text.strip_edges().is_empty():
			continue
		var time := world_time(event.get("at"))
		var words := _observer_sentence(event, text, residents, driver, world.id.begins_with("godot-mvp-"))
		if words.is_empty(): continue
		result.append({
			"id": str(event.get("id", index)),
			"day": time.day,
			"time": time.clock,
			"category": words.category,
			"line": _one_line(words.text).left(108),
			"original": str(words.get("detail", text))
		})
		if result.size() >= limit: break
	return result

static func world_time(value: Variant) -> Dictionary:
	if (value is int or value is float) and is_finite(value) and value >= 0 and value <= 9007199254740991:
		var minute := int(floor(value))
		return {"day": int(minute / 1440) + 1, "clock": "%02d:%02d" % [int((minute % 1440) / 60), minute % 60]}
	return {"day": 0, "clock": "—"}

static func _observer_sentence(event: Dictionary, text: String, names: Dictionary, driver: String, mvp: bool) -> Dictionary:
	var category: String = {
		"conversation": "交谈", "production": "劳作", "construction": "营建",
		"trade": "交换", "care": "照护", "system": "山谷", "hazard": "险情",
		"arrival": "来访", "departure": "离谷", "birth": "出生", "death": "离世",
		"relationship": "往来", "education": "学堂", "duty": "值守", "burial": "安葬",
	}.get(str(event.get("kind")), "日常")
	var actors: Variant = event.get("actors")
	var subject := ""
	if actors is Array and not actors.is_empty() and actors[0] is String:
		subject = names.get(actors[0], "")
	var room_at: Variant = event.get("roomAt")
	var in_hall: bool = mvp and event.get("roomId") == HALL_ID and Snapshot.valid_position(room_at) and room_at.x == floor(room_at.x) and room_at.x >= 1 and room_at.y == floor(room_at.y) and room_at.y >= 4
	if event.has("mvpHall"):
		var fact: Variant = event.get("mvpHall")
		if not in_hall or event.get("kind") != "action" or subject.is_empty() or actors.size() != 1 or not fact is Dictionary:
			return {}
		if fact.get("kind") == "sat" and text == subject + "在灶堂坐了一会儿。":
			return {"category": "歇坐", "text": text}
		var prefix := subject + "吃了一份"
		if fact.get("kind") == "ateAtTable" and text.begins_with(prefix) and text.ends_with("。") and text.length() > prefix.length() + 1:
			var line := "%s在灶堂桌边吃了一份%s" % [subject, text.trim_prefix(prefix)]
			return {"category": "进食", "text": line, "detail": line}
		return {}
	var witness: Variant = event.get("miracleWitness")
	if witness is Dictionary:
		var summary_raw: Variant = witness.get("summary")
		var summary := str(summary_raw if summary_raw is String and not (summary_raw as String).strip_edges().is_empty() else text).strip_edges()
		var seen_by := PackedStringArray()
		var ids: Variant = witness.get("witnessIds")
		if ids is Array:
			for wid in ids:
				if wid is String and names.has(wid):
					seen_by.append(str(names[wid]))
		var detail := summary + ("\n\n在场目击居民：" + "、".join(seen_by) if not seen_by.is_empty() else "")
		return {"category": "目击神迹", "text": summary, "detail": detail}
	var woodcraft: Variant = event.get("mvpWoodcraft")
	if mvp and event.get("kind") == "production" and not subject.is_empty() and woodcraft is Dictionary:
		var fixture_name := str(woodcraft.get("fixtureName", Snapshot.woodcraft_fixture_name(str(woodcraft.get("fixtureId", ""))))).strip_edges().left(24)
		var wood_used := Snapshot.number_label(woodcraft.get("woodUsed"))
		var before_val := Snapshot.number_label(woodcraft.get("before"))
		var after_val := Snapshot.number_label(woodcraft.get("after"))
		return {
			"category": "木作",
			"text": "%s修缮「%s」（%s→%s）" % [subject, fixture_name, before_val, after_val],
			"detail": "%s在灶堂木作台修缮了「%s」，消耗木材 %s 份，完好度由 %s 升至 %s。" % [subject, fixture_name, wood_used, before_val, after_val]
		}
	# A completed, named dish is a production fact, not a guess based on
	# action intent or a generic "meal" inventory entry. Keep legacy prose.
	var dish: Variant = event.get("mvpDish")
	if mvp and event.get("kind") == "production" and not subject.is_empty() and dish is Dictionary:
		var name := Snapshot.dish_name(dish.get("name"))
		var servings: Variant = dish.get("servings")
		var ingredients := Snapshot.ingredient_label(dish.get("ingredients"))
		if not name.is_empty() and ingredients != "食材未知" and (servings is int or servings is float) and is_finite(servings) and servings > 0 and servings == floor(servings) and servings <= 9007199254740991:
			return {
				"category": "烹饪",
				"text": "「%s」 · %s烹制%s份" % [name, subject, Snapshot.number_label(servings)],
				"detail": "%s在灶堂烹制了「%s」，共%s份。\n\n实际用料：%s" % [subject, name, Snapshot.number_label(servings), ingredients]
			}
	if event.get("kind") == "conversation" and not subject.is_empty():
		var speech: Variant = event.get("speechText")
		if speech is String and not speech.is_empty():
			if in_hall and actors.size() == 2 and str(event.get("conversationId", "")).begins_with("conversation-"):
				var target: String = names.get(actors[1], "")
				if not target.is_empty():
					var example: bool = speech.begins_with(RULE_GREETING)
					var line := "%s在灶堂向%s%s。" % [subject, target, "打了个招呼" if example else "说了话"]
					return {"category": "问候" if example else category, "text": line, "detail": line}
			if driver == "local-rules" and speech.begins_with(RULE_GREETING):
				speech = speech.trim_prefix(RULE_GREETING)
				var line := subject + "：「" + str(speech) + "」"
				return {"category": "问候", "text": line, "detail": line}
			return {"category": category, "text": subject + "：「" + speech + "」"}
	if mvp and event.get("kind") == "action" and not subject.is_empty():
		if event.get("observerOnly") == true and text.begins_with(subject + "原行动未能完成："): return {}
		if text.begins_with(subject + DRINK_REPORT) and text.ends_with(DRINK_SUFFIX):
			return {"category": "饮水", "text": subject + "喝了一份随身的清水。", "detail": text.trim_suffix(DRINK_SUFFIX) + "。"}
		# Unfinished attempts stay in engine diagnostics, not the life caption.
		for attempt in ["的交谈未完成：", "的当面发言没有传达到", "的烹饪未完成：", "的领取食材未完成："]:
			if text.begins_with(subject + attempt): return {}
	return {"category": category, "text": text}

static func _one_line(text: String) -> String:
	return text.strip_edges().replace("\n", " ").replace("\r", " ").replace("\t", " ")
