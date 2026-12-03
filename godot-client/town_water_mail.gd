extends RefCounted

const PHASE := {"outLand":"从码头去驿站","outRegion":"原信寄往外镇","merchant":"商行已收到，待其决定","backRegion":"回信在镇外邮路","backLand":"由驿站送回码头","dock":"申请已抵码头，待付款人另签","signed":"付款人已另签货运","declined":"已婉拒","expired":"已到期"}
const Snapshot = preload("res://snapshot.gd")

static func populate(book) -> void:
	var state: Dictionary = book.world.get("foreignTrade",{})
	var merchants: Dictionary = book._index(state.get("merchants"))
	var events: Dictionary = book._index(book.world.get("events"))
	for l in book._objects(state.get("waterLetters")):
		var lines := PackedStringArray(["%s → %s　%s" % [l.sourceName,l.destinationName,PHASE.get(l.phase,"状态未记载")]])
		lines.append("发函与付费人　%s　收信商行　%s" % [book._name(book.people,l.get("payerId"),"未记载"),book._name(merchants,l.get("merchantId"),"未记载")])
		lines.append("原货单　%s　%s × %s　具名征询的最高运费 %s 钱" % [l.shipmentId,Snapshot.item_name(str(l.item)),book._num(l.quantity),book._num(l.fee)])
		lines.append("原船程 %s　发函 %s　整份征询截止 %s" % [l.observedTripId,book._clock(l.posted),book._clock(l.expires)])
		if l.has("received"): lines.append("商行收信　"+book._clock(l.received))
		if l.get("reply") is Dictionary: lines.append(("商行申请水运　" if l.reply.apply else "商行具名婉拒　")+book._clock(l.reply.at))
		if l.has("delivered"): lines.append("回信送回原码头　"+book._clock(l.delivered))
		if l.has("cargoId"): lines.append("实际签约船程　%s　货运登记　%s" % [l.signedTripId,l.cargoId])
		for id in l.get("eventIds",[]):
			if events.has(id): lines.append(book._clock(events[id].at)+"　"+str(events[id].get("text","")))
		book._add("water-mail/"+str(l.id),"水运书信 · %s → %s" % [l.sourceName,l.destinationName],"\n".join(lines),null,"",l.get("sourceAt"),"原码头信箱")
