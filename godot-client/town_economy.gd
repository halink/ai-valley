extends RefCounted

const Parcels = preload("res://town_parcels.gd")
const Snapshot = preload("res://snapshot.gd")
const USE := {"home":"住宅","workshop":"工坊","store":"店铺","barn":"畜舍","greenhouse":"温室","pasture":"牧地"}
const LAND := {"surveyed":"已勘察","notice":"公示中","voting":"表决中","approved":"待现场登记","registered":"已登记","review":"保全待复核","superseded":"已由新约接续","objected":"有异议","rejected":"未通过","expired":"已到期","cancelled":"已撤回"}
const OFFER := {"open":"待答复","accepted":"已接受","rejected":"已婉拒","cancelled":"已撤回","expired":"已到期"}
const SHIPPING := {"ready":"待发运","inTransit":"在途","returning":"退运中","arrived":"已抵达","completed":"已交付","cancelled":"已取消"}
const PHASE := {"localIn":"谷内进站","localOut":"谷内出站","regionalIn":"镇外运入","regionalOut":"运往镇外","done":"该段已结束"}

static func item(id: Variant) -> String:
	return Snapshot.item_name(str(id))

static func amounts(bag: Variant) -> String:
	if not bag is Dictionary: return "未记载"
	var lines := PackedStringArray()
	for k in bag:
		if bag[k] is int or bag[k] is float: lines.append("%s × %s" % [item(k),Snapshot.number_label(bag[k])])
	return "、".join(lines) if not lines.is_empty() else "无"

static func cell(p: Variant) -> String:
	if not Snapshot.valid_position(p): return "位置未记载"
	return "(%d, %d)" % [int(p.x),int(p.y)]

static func record_index(book) -> Dictionary:
	var index := {}
	for e in book._objects(book.world.get("events")):
		if not e.get("text") is String: continue
		var keys := []
		if e.get("id") is String: keys.append("event/"+e.id)
		if e.get("designId") is String: keys.append("design/"+e.designId)
		if e.get("economicRecord") is Dictionary:
			for k in ["projectId","offerId","shipmentId"]:
				if e.economicRecord.get(k) is String: keys.append(k+"/"+e.economicRecord[k])
		for k in keys:
			if not index.has(k): index[k]=[]
			index[k].append(e)
	return index

static func originals(book, events: Array) -> String:
	if events.is_empty(): return ""
	var lines := PackedStringArray(["","原文"])
	for e in events.slice(maxi(0,events.size()-6)):
		lines.append("%s　%s" % [book._clock(e.get("at")),e.text])
	return "\n".join(lines)

static func project_details(book, p: Dictionary, records: Dictionary) -> String:
	var lines := PackedStringArray(["工地 "+cell(p.get("at"))+"　出入口 "+cell(p.get("door"))])
	if p.get("ownerId")=="commons": lines.append("产权　公共")
	elif p.get("ownerId") is String: lines.append("产权　"+book._name(book.people,p.ownerId,"未记名所有人"))
	lines.append("现场已投入　"+amounts(p.get("incorporated")))
	for stock in book._objects(p.get("stock")):
		lines.append("现场存料　%s × %s　来源 %s" % [item(stock.get("item")),book._num(stock.get("quantity")),str(stock.get("source","未记载"))])
	for claim in book._objects(p.get("claims")):
		lines.append("待领回　%s × %s　所属 %s" % [item(claim.get("item")),book._num(claim.get("quantity")),str(claim.get("source","未记载"))])
	for step in book._objects(p.get("stages")):
		lines.append("%s需料　%s" % [step.get("name","工序"),amounts(step.get("materials"))])
	if p.get("wetFootingReceipt") is Dictionary:
		var water: Dictionary = p.wetFootingReceipt
		var quality := "原水" if water.get("quality")=="raw" else "安全清水"
		lines.append("湿压用水　%s在 %s 使用自有桶 %s 的%s，%s→%s 份" % [book._name(book.people,water.get("actorId"),"施工人"),cell(water.get("site")),water.get("vesselId",""),quality,book._num(water.get("before")),book._num(water.get("after"))])
		if water.get("origin") is Dictionary:
			lines.append("实际取水 %s　原票 %s" % [cell(water.origin.get("site")),water.origin.get("receiptId","")])
	lines.append("实付工钱 %s 钱　实付材料 %s 钱" % [book._num(p.get("spentWages")),book._num(p.get("spentSupplies"))])
	for d in book._objects(book.world.get("designs",{}).get("records")):
		if d.get("spec",{}).get("kind")=="building" and p.has("definition") and d.spec.get("definition")==p.definition:
			lines.append("采用图纸「%s」　作者 %s" % [str(d.get("name","未题名")),book._name(book.people,d.get("authorId"),"未记名")])
	for right in book._objects(book.world.get("landRights",{}).get("applications")):
		if p.has("landRightId") and right.get("id")==p.landRightId: lines.append("依据用地登记　%s · %s" % [USE.get(right.get("purpose"),"其他用途"),LAND.get(right.get("status"),"状态未记载")])
	return "\n".join(lines)+originals(book,records.get("projectId/"+str(p.id),[]))

static func designs_and_land(book,records: Dictionary) -> void:
	rack_designs(book,records)
	_flume_designs(book,records)
	_roof_proposals(book,records)
	for d in book._objects(book.world.get("designs",{}).get("records")):
		var spec: Variant = d.get("spec")
		if not spec is Dictionary or spec.get("kind")!="building": continue
		var creator: String = book._name(book.people,d.get("authorId"),"未记名")
		var description := "绘制　%s　%s\n用途　%s\n占地　%s × %s 格\n图纸用料　%s\n定额工时　%s 分钟" % [creator,book._clock(d.get("createdAt")),str(d.get("purpose","未记载")),book._num(spec.get("width")),book._num(spec.get("height")),amounts(spec.get("materials")),book._num(spec.get("minutes"))]
		var facility: Variant = d.get("createdIn")
		if d.get("publication") is Dictionary: description += "\n公开于 "+book._name(book.facilities,d.publication.get("buildingId"),"原场所已不可定位")
		book._add("design/"+str(d.id),"图纸 · "+str(d.get("name","未题名")),description+originals(book,records.get("design/"+str(d.id),[])),facility)
	Parcels.populate(book,records)
	var parcels := Parcels.records(book.world)
	var transfers: Array = book._objects(book.world.get("landRights",{}).get("transfers",{}).get("sales"))
	for parcel in parcels:
		var i := int(parcel.parcelIndex)
		if not parcel is Dictionary or not Snapshot.valid_position(parcel): continue
		var owner: String = str(parcel.currentOwner)
		var description := "当前产权　%s\n原始登记　%s\n西北角 %s　%s × %s 格" % [Parcels.owner_name(book.world,book.people,owner),Parcels.owner_name(book.world,book.people,str(parcel.ownerId)),cell(parcel),book._num(parcel.get("width")),book._num(parcel.get("height"))]
		if parcel.has("fromPartition"): description += "\n来源分界 "+str(parcel.fromPartition)+"　独立入口 "+cell(parcel.get("access"))
		if parcel.has("retiredBy"): description = "原号已封存，接续分界 "+str(parcel.retiredBy)+"\n"+description.replace("当前产权","封存时登记")
		for sale in transfers:
			if sale.get("parcelIndex")!=i: continue
			var evidence := []
			for event_id in sale.get("eventIds",[]): evidence.append_array(records.get("event/"+str(event_id),[]))
			var sale_label: String = {"offered":"已报价","sold":"已售出","cancelled":"已撤回","declined":"被婉拒","expired":"已到期","invalid":"已失效"}.get(sale.get("status"),"状态未记载")
			description += "\n%s → %s　%s 钱　%s" % [book._name(book.people,sale.get("sellerId"),"未记名"),book._name(book.people,sale.get("buyerId"),"未记名"),book._num(sale.get("price")),sale_label]
			if sale.get("use") is Dictionary:
				var use: Dictionary=sale.use
				description+="\n带约出售　原租田 %s　承租人 %s　已付 %s 钱　至 %s　原作收取人 %s" % [cell(use.fieldAt),book._name(book.people,use.tenantId,use.tenantId),book._num(use.rent),book._clock(use.endsAt),book._name(book.people,use.cropOwnerId,use.cropOwnerId)]
			description += originals(book,evidence)
		book._add("parcel/"+str(i),"私有建设地 #%d · %s" % [i+1,cell(parcel)],description,null,"",{"x":parcel.x,"y":parcel.y},"地块")
	for a in book._objects(book.world.get("landRights",{}).get("applications")):
		var desc := "%s　%s\n起点 %s　%s × %s 格　出入口 %s\n登记 %s　到期 %s" % [book._name(book.people,a.get("applicantId"),"未记名"),LAND.get(a.get("status"),"状态未记载"),cell(a.get("at")),book._num(a.get("width")),book._num(a.get("height")),cell(a.get("door")),book._clock(a.get("registeredAt")),book._clock(a.get("expiresAt"))]
		if a.has("privateParcelIndex"): desc += "\n私有地 #%d 内的牧场用地，产权保留" % [int(a.privateParcelIndex)+1]
		var terms: Variant = a.get("revision")
		if terms is Dictionary:
			var kind: String = {"renew":"按原约续期","amend":"空地改约","handover":"到期工程移交"}.get(terms.get("kind"),"复核")
			desc += "\n%s　原登记 %s　原权利人 %s" % [kind,str(terms.get("originalId","")),book._name(book.people,terms.get("previousOwner"),"未记名")]
			if terms.has("successor"):
				desc += "\n接手人 %s　本人同意 %s　原工程 %s" % [book._name(book.people,terms.successor,"未记名"),book._clock(terms.get("acceptedAt")),str(terms.get("projectId",""))]
			var inventory: Variant = terms.get("project")
			if inventory is Dictionary:
				desc += "\n原项目已投入　%s　实付工钱 %s 钱" % [amounts(inventory.get("incorporated",{})),book._num(inventory.get("spentWages"))]
				for labor in book._objects(inventory.get("labor")): desc += "\n原劳作　%s　%s 分钟" % [book._name(book.people,labor.get("workerId"),"未记名"),book._num(labor.get("minutes"))]
				for key: String in ["stock","claims"]:
					for lot in book._objects(inventory.get(key)):
						var source := str(lot.get("source","")).trim_prefix("resident:")
						if source == "owner": source = str(terms.get("previousOwner",""))
						desc += "\n%s　%s　%s × %s" % ["工地存料" if key == "stock" else "待原主领回",book._name(book.people,source,source),item(lot.get("item")),book._num(lot.get("quantity"))]
		if a.has("supersededBy"): desc += "\n接续登记 "+str(a.supersededBy)
		var yes := 0
		var no := 0
		for voted in a.get("votes",{}).values():
			if voted == true: yes += 1
			elif voted == false: no += 1
		desc += "\n固定选民 %d 人　赞成 %d　反对 %d　异议 %d" % [a.get("electorate",[]).size(),yes,no,a.get("objections",[]).size()]
		if a.get("reason") is String: desc += "\n"+a.reason
		var evidence := []
		for id in a.get("eventIds",[]): evidence.append_array(records.get("event/"+str(id),[]))
		book._add("land/"+str(a.id),"用地 · "+str(USE.get(a.get("purpose"),"地块")),desc+originals(book,evidence),null,"",a.get("at"),"地块")

static func _roof_proposals(book,records: Dictionary) -> void:
	for upgrade in book._objects(book.world.get("buildingMigrations")):
		var terms: Variant = upgrade.get("residentProposal")
		if not terms is Dictionary: continue
		var state: String = {"offered":"征询中","accepted":"已开工","declined":"已拒绝","cancelled":"已撤回或失效","expired":"已到期","completed":"已完工"}.get(upgrade.get("status"),"未记载")
		var roof := "石板" if terms.get("roof")=="slate" else "木面"
		var lines := PackedStringArray(["%s屋面　%s → %s" % [roof,str(upgrade.get("from","未记载")),str(upgrade.get("to","未记载"))],"提议人　"+book._name(book.people,terms.get("proposerId"),"未记名")])
		lines.append("实耗　%s　现场余料　%s　劳动 %s / %s 分钟" % [amounts(terms.get("consumed")),amounts(upgrade.get("stock")),book._num(upgrade.get("worked")),book._num(upgrade.get("minutes"))])
		for party in book._objects(terms.get("parties")):
			var signature := "待本人答复"
			if party.get("acceptedAt")!=null: signature="亲自同意　"+book._clock(party.acceptedAt)
			elif party.get("reviewedAt")!=null: signature="已读　"+book._clock(party.reviewedAt)
			lines.append("%s　%s　%s" % [book._name(book.people,party.get("residentId"),"未记名"),"、".join(party.get("roles",[])),signature])
		if terms.get("reason") is String: lines.append(str(terms.reason))
		var evidence := []
		for id in terms.get("eventIds",[]): evidence.append_array(records.get("event/"+str(id),[]))
		book._add("roof/"+str(upgrade.id),"屋面改建 · %s　%s" % [book._name(book.facilities,upgrade.get("buildingId"),"原址"),state],"\n".join(lines)+originals(book,evidence),upgrade.get("buildingId"))

static func trade(book,records: Dictionary) -> void:
	var foreign: Dictionary = book.world.get("foreignTrade",{})
	var merchants: Dictionary = book._index(foreign.get("merchants"))
	var offers: Dictionary = book._index(foreign.get("offers"))
	_consignments(book,records)
	_market_cargo(book)
	_ferry_contracts(book)
	_relocations(book)
	_piecework(book)
	_shift_changes(book,records)
	for o: Dictionary in offers.values():
		var merchant: Dictionary = merchants.get(o.get("merchantId"),{})
		var label := ("进口" if o.get("side")=="import" else "出口")+" · "+item(o.get("item"))
		var lines := PackedStringArray(["%s　%s" % [OFFER.get(o.get("status"),"状态未记载"),merchant.get("origin","外地地点未记载")],"商户 %s　镇内当事人 %s" % [merchant.get("name","未记名"),book._name(book.people,o.get("residentId"),"未指定")],"报价量 %s　待协商 %s　单价 %s 钱" % [book._num(o.get("quantity")),book._num(o.get("remaining")),book._num(o.get("price"))],"提出 %s　到期 %s" % [book._clock(o.get("createdAt")),book._clock(o.get("expiresAt"))]])
		var station: Variant = o.get("stationAt",foreign.get("station"))
		lines.append("交接处 "+cell(station))
		book._add("offer/"+str(o.id),"报价 · "+label,"\n".join(lines)+originals(book,records.get("offerId/"+str(o.id),[])),null,"",station,"交接处")
	for s in book._objects(foreign.get("shipments")):
		var route: Dictionary = s.get("route",{})
		var merchant: Dictionary = merchants.get(s.get("merchantId"),{})
		var dest: Variant = s.get("stationAt",foreign.get("station"))
		var place: Variant = route.get("at")
		var lines := PackedStringArray(["%s　%s" % [SHIPPING.get(s.get("status"),"状态未记载"),PHASE.get(route.get("phase"),"行段未记载")],"交接处 %s　镇外 %s" % [cell(dest),merchant.get("origin","未记载")],"约定 %s 份　货单现存 %s 份　货值 %s 钱" % [book._num(s.get("quantity")),book._num(s.get("goods")),book._num(s.get("gross"))]])
		if s.get("split") is Dictionary:
			var split: Dictionary = s.split
			lines.append("%s　按原报价分运。原单 %s 共%s份；另一份货单 %s。" % [book._clock(split.at),split.rootId,book._num(split.total),split.otherId])
		if s.get("publicReserveId") is String:
			lines.append("公共储备采购　原经办人 "+book._name(book.people,s.get("residentId"),"未记载"))
			var handoff: Variant = s.get("publicHandoff")
			if handoff is Dictionary:
				var receiver: String = book._name(book.people,handoff.get("toId"),"未记载")
				if handoff.get("offeredAt")!=null: lines.append("驿站交回　"+book._clock(handoff.offeredAt))
				if handoff.get("acceptedAt")!=null: lines.append("接手经办　%s　%s" % [receiver,book._clock(handoff.acceptedAt)])
				elif handoff.get("withdrawnAt")!=null: lines.append("原经办人取回　"+book._clock(handoff.withdrawnAt))
				else: lines.append("待到站接手　"+receiver)
			if s.get("publicCarrier") is Dictionary and s.get("goods",0)>0:
				place=s.publicCarrier.get("at")
				lines.append(("公粮原地封存　" if s.publicCarrier.get("sealed")==true else "公粮随身保管　")+cell(place))
		if offers.has(s.get("offerId")):
			var offer: Dictionary = offers[s.offerId]
			lines.append("原报价　%s 份，每份 %s 钱" % [book._num(offer.get("quantity")),book._num(offer.get("price"))])
		else: lines.append("原报价当前未载入")
		if Snapshot.valid_position(place): lines.append("货运行段记录点 "+cell(place))
		if s.get("blockedSince")!=null: lines.append("通路中断　"+book._clock(s.blockedSince))
		if s.get("departedAt")!=null: lines.append("出发　"+book._clock(s.departedAt))
		if s.get("arrivesAt")!=null: lines.append("约定到达时刻　"+book._clock(s.arrivesAt))
		if s.get("collectedAt")!=null: lines.append("实收　"+book._clock(s.collectedAt))
		if s.get("actualTax")!=null: lines.append("实结税款　"+book._num(s.actualTax)+" 钱")
		if s.get("returned")==true: lines.append("本单已转入退货流程")
		var name := ("运入" if s.get("side")=="import" else "运出")+" · "+item(s.get("item"))
		book._add("shipment/"+str(s.id),"货运 · "+name,"\n".join(lines)+originals(book,records.get("shipmentId/"+str(s.id),[])),null,"",place if Snapshot.valid_position(place) else dest,"货运行段" if Snapshot.valid_position(place) else "交接处")


static func _market_cargo(book) -> void:
	var economy: Dictionary = book.world.get("economy",{})
	var dock_names: Dictionary = book._index(book.world.get("infrastructure",{}).get("assets"))
	var events: Dictionary = book._index(book.world.get("events"))
	var trips_by_packet := {}
	for trip in book._objects(book.world.get("ferries",{}).get("trips")):
		for freight in book._objects(trip.get("cargo")):
			if freight.get("marketPurchaseId") is String:
				var id: String = freight.get("shipmentId")
				if not trips_by_packet.has(id): trips_by_packet[id]=[]
				trips_by_packet[id].append([trip,freight])
	var states := {"carried":"买方随身","atDock":"存于原起运港","aboard":"船上实载","unloaded":"已卸，待本人领","collected":"已领取","estate":"原址遗产封存"}
	for packet in book._objects(economy.get("marketCargo")):
		var purchase: Dictionary = packet.get("purchase",{})
		var site: Variant = packet.get("at")
		var lines := PackedStringArray([
			"%s　%s　实物余 %s 份" % [states.get(packet.get("status"),"状态未记载"),cell(site),book._num(packet.get("goods"))],
			"%s　原铺 %s　买方 %s" % [book._clock(purchase.get("at")),packet.get("shopName","原店"),book._name(book.people,purchase.get("actorId"),"未记名")],
			"原成交 %s 份　货款 %s 钱　附加款 %s 钱" % [book._num(purchase.get("quantity")),book._num(purchase.get("gross")),book._num(purchase.get("levy"))],
			"原报价 %s　成交原件 %s" % [purchase.get("listingId","未记载"),purchase.get("id","未记载")],
		])
		for lot in book._objects(packet.get("lots")):
			lines.append("原食品批　%s 份　生于 %s　到期 %s" % [book._num(lot.get("quantity")),book._clock(lot.get("producedAt")),book._clock(lot.get("expiresAt"))])
		for record in trips_by_packet.get(packet.id,[]):
			var trip: Dictionary = record[0]
			var freight: Dictionary = record[1]
			lines.append("%s → %s　承运人 %s　运费预存 %s 钱，实付 %s 钱，退回 %s 钱" % [
				book._name(dock_names,trip.get("sourceId"),"原起运港"),book._name(dock_names,trip.get("destinationId"),"原目的港"),
				book._name(book.people,trip.get("operatorId"),"未记名"),book._num(freight.get("fee")),book._num(freight.get("paid")),book._num(freight.get("refunded"))])
			if freight.get("recipientId") is String: lines.append("原约定目的港代领人　"+book._name(book.people,freight.recipientId,"未记名"))
		if packet.get("pickedUpBy") is String: lines.append("%s　领取人 %s" % [book._clock(packet.get("pickedUpAt")),book._name(book.people,packet.pickedUpBy,"未记名")])
		for id in packet.get("eventIds",[]):
			if events.has(id): lines.append(book._clock(events[id].at)+"　"+str(events[id].get("text","")))
		book._add("market-cargo/"+str(packet.id),"本地购货与渡运 · "+item(purchase.get("item")),"\n".join(lines),null,"",site,"原包位置")

static func _ferry_contracts(book) -> void:
	var fleet: Dictionary = book.world.get("ferries",{})
	var docks: Dictionary = book._index(book.world.get("infrastructure",{}).get("assets"))
	var boats: Dictionary = book._index(fleet.get("boats"))
	var events: Dictionary = book._index(book.world.get("events"))
	for trip in book._objects(fleet.get("trips")):
		var agreements: Array = book._objects(trip.get("diversions"))
		if agreements.is_empty() and book._objects(trip.get("cargo")).is_empty() and not trip.has("loadProfile"): continue
		var source: String = book._name(docks,trip.get("sourceId"),"原码头")
		var dest: String = book._name(docks,trip.get("destinationId"),"原目的港")
		var lines := PackedStringArray(["原航线　%s → %s" % [source,dest],"原承运人　"+book._name(book.people,trip.get("operatorId"),"未记名")])
		var limits: Dictionary = trip.get("loadProfile",{}).get("limit",{})
		if not limits.is_empty(): lines.append("额定载重 %s 公斤　舱容 %s 升　客货共用 %s 格" % [book._num(limits.get("kg")),book._num(limits.get("litres")),book._num(trip.get("capacity"))])
		var location: Variant = null
		var boat: Dictionary = boats.get(trip.get("boatId"),{})
		for d in agreements:
			var state: String = {"open":"征询中","agreed":"已签齐，待开航","declined":"已拒绝","cancelled":"已撤回或失效","expired":"已逾时","applied":"已经改航"}.get(d.get("status"),"未记载")
			lines.append("改泊　%s → %s　%s" % [book._name(docks,d.get("fromDockId"),"原港"),book._name(docks,d.get("toDockId"),"备选港"),state])
			lines.append("停船水格 %s　改靠岸格 %s" % [cell(d.get("boatAt")),cell(d.get("landing"))])
			var price: Dictionary = d.get("freightPrice",{})
			if not price.is_empty():
				lines.append("私货改价　每货格 %s 钱　客票照旧" % book._num(price.get("rate")))
				for fee in book._objects(price.get("changes")):
					var payer: String = book._name(book.people,fee.get("payerId"),"未记名")
					var loader: String = book._name(book.people,fee.get("loaderId"),"未记名")
					lines.append("%s　付款人 %s　原装船人 %s　运费 %s → %s 钱" % [str(fee.get("shipmentId","")),payer,loader,book._num(fee.get("oldFee")),book._num(fee.get("newFee"))])
				lines.append("差额已在开航时结转，卸货按实结算" if d.get("status")=="applied" else "本单尚未结转差额")
			if d.get("status")=="applied": location=d.get("landing")
			for id in d.get("signers",[]):
				var reply: Variant = d.get("answers",{}).get(id)
				lines.append("%s　%s" % [book._name(book.people,id,"未记名"),(("同意　" if reply.accept else "拒绝　")+book._clock(reply.at)) if reply is Dictionary else "待本人答复"])
			for id in d.get("eventIds",[]):
				if events.has(id): lines.append(book._clock(events[id].at)+"　"+str(events[id].get("text","")))
		for c in book._objects(trip.get("cargo")):
			lines.append("货单 %s　%s 份　运费预存 %s 钱　实付 %s 钱　退还 %s 钱" % [str(c.get("shipmentId","")),book._num(c.get("quantity")),book._num(c.get("fee")),book._num(c.get("paid")),book._num(c.get("refunded"))])
			if c.get("publicReserveId") is String: lines.append("原公共采购议案支付，未挣运费退回公共账户")
			if c.get("marketPurchaseId") is String: lines.append("本地实付购货原包，原店货款另计")
			var load_data: Dictionary = c.get("load",{})
			if not load_data.is_empty(): lines.append("本货单占 %s 公斤、%s 升" % [book._num(load_data.get("kg")),book._num(load_data.get("litres"))])
			var bond: Dictionary = c.get("bond",{})
			if not bond.is_empty(): lines.append("装船后每份货损赔 %s 钱　保证金实存 %s 钱　实赔原卖方 %s 钱　退回承运人 %s 钱" % [book._num(bond.get("perUnit")),book._num(bond.get("deposited")),book._num(bond.get("paid")),book._num(bond.get("returned"))])
		if boat.get("tripId")==trip.id: location=boat.get("at")
		if trip.get("reason") is String: lines.append(str(trip.reason))
		book._add("ferry/"+str(trip.id),"渡运 · %s → %s" % [source,dest],"\n".join(lines),null,"",location,"渡运位置")

static func residential_leases(book) -> void:
	var originals_by_lease := {}
	for event in book._objects(book.world.get("events")):
		if event.get("leaseId") is String and event.get("text") is String:
			if not originals_by_lease.has(event.leaseId): originals_by_lease[event.leaseId]=[]
			originals_by_lease[event.leaseId].append(event)
	for l in book._objects(book.world.get("economy",{}).get("leases")):
		var terms: Dictionary = l.get("terms",{})
		var site: Variant = l.get("sharedSite")
		if terms.get("station")!="bed" and not site is Dictionary: continue
		var shared: Variant = l.get("sharedHome")
		var label_text := "家庭合租" if shared is Dictionary else "单人租住"
		if site is Dictionary: label_text="住宅兼营" if site.get("use")=="homeCounter" else "住户接纳寄住"
		var lines := PackedStringArray(["产权人　%s　付款人　%s" % [book._name(book.people,l.get("ownerId"),"未记载"),book._name(book.people,l.get("tenantId"),"未记载")]])
		lines.append("%s 日　约定日租 %s 钱　押金 %s 钱" % [book._num(terms.get("days")),book._num(terms.get("rentPerDay")),book._num(terms.get("deposit"))])
		lines.append("已预存 %s 钱　实付房租 %s 钱　退还付款人 %s 钱" % [book._num(l.get("prepaid")),book._num(l.get("paid")),book._num(l.get("refunded"))])
		if l.get("acceptedAt")!=null: lines.append("生效 %s　约定到期 %s" % [book._clock(l.acceptedAt),book._clock(l.get("endsAt"))])
		if site is Dictionary:
			if site.get("use")=="homeCounter": lines.append("经营限桌台，每天第 %s 至 %s 分钟。顾客在门外交收，员工按已签时段到工位。" % [terms.startMinute,int(terms.startMinute)+int(terms.durationMinutes)])
			for id in site.get("hostBeds",{}):
				lines.append("原住 %s　保留第 %d 床" % [book._name(book.people,id,"未记名"),int(site.hostBeds[id])+1])
			for id in site.get("required",[]):
				var signature: Variant = site.get("signatures",{}).get(id)
				lines.append("%s　%s" % [book._name(book.people,id,"未记名"),"亲自同意　"+book._clock(signature) if signature!=null else "待本人同意"])
			for child in site.get("guardians",{}):
				var names := PackedStringArray()
				for id in site.guardians[child]: names.append(book._name(book.people,id,"未记名"))
				lines.append("%s 的在册监护人　%s" % [book._name(book.people,child,"未记名"),"、".join(names)])
		if shared is Dictionary:
			for m in book._objects(shared.get("members")):
				var name_label: String = book._name(book.people,m.get("personId"),"未记载")
				var line := "第 %s 床　%s" % [str(1+int(m.bed)),name_label]
				if m.get("agreedAt")!=null: line += "　本人签署 "+book._clock(m.agreedAt)
				elif m.get("requiresAssent")==false: line += "　本约须同住监护人签署"
				else: line += "　未登记本人签署"
				if m.get("leftAt")!=null: line += "　交还床位 "+book._clock(m.leftAt)
				var guardians := PackedStringArray()
				for id in m.get("guardianIds",[]): guardians.append(book._name(book.people,id,"未记载"))
				if not guardians.is_empty(): line += "　约定同住监护人 "+"、".join(guardians)
				lines.append(line)
		elif terms.get("station")=="bed":
			var guest_bed := 1+int(site.guestBeds[0]) if site is Dictionary else 1
			lines.append("第 %d 床　" % guest_bed+book._name(book.people,l.get("tenantId"),"未记载"))
		if l.get("reason") is String: lines.append("结案　"+l.reason)
		var state: String = {"offered":"待同意","active":"生效中","declined":"已拒绝","withdrawn":"已撤回","expired":"已到期","ended":"已结案"}.get(l.get("status"),"未记载")
		book._add("lease/"+str(l.id),"%s · %s　%s" % [label_text,book._name(book.facilities,l.get("buildingId"),"住宅"),state],"\n".join(lines)+originals(book,originals_by_lease.get(l.id,[])),l.get("buildingId"))

static func food_reserves(book) -> void:
	var foreign: Dictionary = book.world.get("foreignTrade",{})
	var merchants: Dictionary = book._index(foreign.get("merchants"))
	for reserve in book._objects(book.world.get("civic",{}).get("reserves")):
		var f: Variant = reserve.get("foreignProcurement")
		if not f is Dictionary: continue
		var lines := PackedStringArray(["原商行　"+book._name(merchants,f.get("merchantId"),"未记载"),"原经办　"+book._name(book.people,f.get("handlerId"),"未记载")])
		if f.get("water") is Dictionary:
			var ports: Dictionary = book._index(book.world.get("infrastructure",{}).get("assets",[]))
			var water: Dictionary = f.water
			lines.append("水运　%s → %s　累计运费上限 %s 钱　实付 %s 钱" % [book._name(ports,water.get("sourceId"),"原码头"),book._name(ports,water.get("destinationId"),"原港"),book._num(water.get("limit")),book._num(f.get("freightSpent",0))])
			if water.get("alternateId") is String: lines.append("可另签改泊　"+book._name(ports,water.alternateId,"原议案备选港"))
		if f.get("alternateId") is String:
			var answer: Variant = f.get("alternateDecision")
			var status := ("已接受" if answer.accepted else "已拒绝") if answer is Dictionary else "待本人答复"
			lines.append("候补经办　%s　%s" % [book._name(book.people,f.alternateId,"未记载"),status])
		lines.append("有效期　%s 至 %s" % [book._clock(reserve.get("startsAt")),book._clock(reserve.get("expiresAt"))])
		lines.append("采购总限 %s 份　单价 %s 钱　库架现存 %s" % [book._num(reserve.get("quantityLimit")),book._num(reserve.get("unitPrice")),amounts(reserve.get("inventory"))])
		lines.append("授权 %s 钱　实支 %s 钱　已退公库 %s 钱" % [book._num(reserve.get("suppliesLimit")),book._num(reserve.get("spent")),book._num(reserve.get("refunded"))])
		lines.append("镇外已购 %s 份　已送达共屋 %s 份" % [book._num(f.get("acquired")),book._num(f.get("delivered"))])
		for s in book._objects(foreign.get("shipments")):
			if s.get("publicReserveId")==reserve.get("id"):
				lines.append("货单 %s　%s 份　%s" % [s.get("id",""),book._num(s.get("quantity")),SHIPPING.get(s.get("status"),"状态未记载")])
		book._add("reserve/"+str(reserve.id),"镇外公粮 · "+item(reserve.get("item")),"\n".join(lines),reserve.get("buildingId"))

static func shop_reserve_sales(book) -> void:
	var events: Dictionary = book._index(book.world.get("events"))
	var shops: Dictionary = book._index(book.world.get("economy",{}).get("businesses"))
	for reserve in book._objects(book.world.get("civic",{}).get("reserves")):
		for receipt in book._objects(reserve.get("receipts")):
			var sale: Variant = receipt.get("shopPayment")
			if not sale is Dictionary: continue
			var coin: Dictionary = sale.get("coin",{})
			var shop_name: String = book._name(shops,sale.get("businessId"),str(sale.get("businessId","原店")))
			var lines := PackedStringArray([
				"原店　%s　经办人　%s" % [shop_name,book._name(book.people,sale.get("operatorId"),"原经营者")],
				"原取货铺址　"+book._name(book.facilities,sale.get("originBuildingId"),str(sale.get("originBuildingId","未记载"))),
				"实际入库　%s　%s 份%s，实付店账 %s 钱" % [book._clock(receipt.get("at")),book._num(receipt.get("quantity")),item(reserve.get("item")),book._num(coin.get("amount"))],
				"储备专户与原店账　%s → %s" % [coin.get("from",""),coin.get("to","")],
				"原钱票　%s　入库原单　%s" % [coin.get("id",""),receipt.get("id","")]])
			if sale.has("pickupTable") and sale.has("deliveryTable"):
				lines.append("原取货柜位　%s　共屋入库桌台　%s" % [cell(sale.pickupTable),cell(sale.deliveryTable)])
			for lot in book._objects(sale.get("lots")):
				lines.append("原批粮　%s 份，%s 取得，%s 到期" % [book._num(lot.get("quantity")),book._clock(lot.get("producedAt")),book._clock(lot.get("expiresAt"))])
			var originals_found: Array = []
			for id in [sale.get("pickupEventId"),receipt.get("eventId")]:
				if events.has(id) and events[id].get("text") is String: originals_found.append(events[id])
			book._add("reserve-shop/"+str(receipt.get("id","")),"商铺公粮 · "+shop_name,"\n".join(lines)+originals(book,originals_found),reserve.get("buildingId"),str(receipt.get("eventId","")))

static func reserve_credits(book) -> void:
	var credits: Array = book._objects(book.world.get("civic",{}).get("reserveCredits"))
	if credits.is_empty(): return
	var events: Dictionary = book._index(book.world.get("events"))
	var states := {"offered":"待供货人答复","accepted":"待实际交粮","declined":"已谢绝","withdrawn":"已撤回","expired":"已到期","owed":"已入库待付款","paid":"已实付"}
	for credit in credits:
		var label := item(credit.get("item"))
		var quantity: Variant = credit.get("quantity")
		var unit_price: Variant = credit.get("unitPrice")
		var total := _credit_total(book,quantity,unit_price)
		var lines := PackedStringArray([
			"供货人　"+book._name(book.people,credit.get("supplierId"),"原供货人"),
			"%s　%s 份 × %s 钱，共 %s 钱" % [label,book._num(quantity),book._num(unit_price),total],
			"最迟交粮　%s　实交后 %s 日到期" % [book._clock(credit.get("deliveryUntil")),book._num(credit.get("durationDays"))],
			"议案　%s\n原公粮储备　%s" % [credit.get("proposalId",""),credit.get("reserveId","")]])
		if credit.get("acceptedAt") is float or credit.get("acceptedAt") is int:
			lines.append("本人接受　"+book._clock(credit.acceptedAt))
		var delivery: Variant = credit.get("delivery")
		var payment: Variant = credit.get("payment")
		var source := ""
		if delivery is Dictionary:
			lines.append("实际入库　%s　应付日 %s" % [book._clock(delivery.get("at")),book._clock(delivery.get("dueAt"))])
			lines.append("入库原单　"+str(delivery.get("receiptId","")))
			source = str(delivery.get("eventId",""))
		if payment is Dictionary:
			lines.append("实付　%s 钱　%s" % [total,book._clock(payment.get("at"))])
			lines.append("原收款账户　%s\n钱账原号　%s" % [payment.get("account",""),payment.get("reference","")])
		var facts: Array = []
		for id in credit.get("eventIds",[]):
			if events.has(id) and events[id].get("text") is String:
				facts.append(events[id])
		if source.is_empty() and not facts.is_empty(): source = str(facts.back().id)
		var state: String = states.get(credit.get("status"),"状态未记载")
		book._add("reserve-credit/"+str(credit.get("id","")),"公粮赊购 · %s　%s" % [label,state],"\n".join(lines)+originals(book,facts),credit.get("buildingId"),source)

static func _credit_total(book,quantity: Variant,unit_price: Variant) -> String:
	if (quantity is float or quantity is int) and (unit_price is float or unit_price is int):
		return book._num(quantity*unit_price)
	return "未记载"

static func storage_designs(book,records: Dictionary) -> void:
	var state: Dictionary = book.world.get("designs",{})
	var storage_assets: Array = book._objects(state.get("prototypes"))
	var lots: Dictionary = book.world.get("food",{}).get("lots",{})
	for d in book._objects(state.get("records")):
		var spec: Dictionary = d.get("spec",{})
		if spec.get("kind") != "storage": continue
		var lines := PackedStringArray(["作者　%s　%s" % [book._name(book.people,d.get("authorId"),"未记名"),book._clock(d.get("createdAt"))]])
		lines.append("定额　%s；%s分钟　分格%s，容量%s份" % [amounts(spec.get("materials")),book._num(spec.get("minutes")),book._num(spec.get("dividers")),book._num(spec.get("capacity"))])
		if d.get("publication") is Dictionary:
			lines.append("发表　%s　%s" % [book._name(book.facilities,d.publication.get("buildingId"),"未记载"),book._clock(d.publication.get("at"))])
		else: lines.append("尚未发表")
		var learners := PackedStringArray()
		for id in d.get("learnedBy",[]): learners.append(book._name(book.people,id,"未记名"))
		if not learners.is_empty(): lines.append("学过本版　"+"、".join(learners))
		var location: Variant = d.get("createdIn")
		for p in storage_assets:
			if p.get("designId") != d.id: continue
			location = p.get("buildingId")
			var owner: String = book._name(book.people,p.get("ownerId"),"未记名")
			var place: String = book._name(book.facilities,location,"原址未记载")
			if not p.get("storage") is Dictionary:
				lines.append("%s　%s　实作%s分钟" % [owner,place,book._num(p.get("worked"))])
				continue
			var status: String = "已放弃" if p.get("status")=="discarded" else "在原桌台"
			lines.append("%s　%s　%s　实存 %s" % [owner,place,status,amounts(p.storage.get("inventory"))])
			if p.storage.get("firstReturn") is Dictionary:
				lines.append("实测取回　%s　%s" % [item(p.storage.firstReturn.get("item")),book._clock(p.storage.firstReturn.get("at"))])
			if p.storage.get("estateSeal") is Dictionary:
				lines.append("原桌台遗物封存　%s　依继承登记到场领取" % book._clock(p.storage.estateSeal.get("at")))
			var ledger: Dictionary = lots.get("prototype-storage:"+str(p.get("id","")),{})
			for item_id in ledger:
				for lot in book._objects(ledger[item_id]):
					lines.append("原批次　%s %s份，%s制成，%s到期" % [item(item_id),book._num(lot.get("quantity")),book._clock(lot.get("producedAt")),book._clock(lot.get("expiresAt"))])
		book._add("design/"+d.id,"储物工艺 · "+str(d.get("name","无题")), "\n".join(lines)+originals(book,records.get("design/"+d.id,[])),location)

static func _flume_designs(book, records: Dictionary) -> void:
	var state: Dictionary = book.world.get("designs", {})
	var uses: Array = book._objects(state.get("irrigations"))
	for d in book._objects(state.get("records")):
		var spec: Dictionary = d.get("spec", {})
		if spec.get("kind") != "irrigation": continue
		var lines := PackedStringArray(["作者　%s　绘于 %s" % [book._name(book.people,d.get("authorId"),"未记载"),book._clock(d.get("createdAt"))],
			"支架与木导槽　%s　制作 %s 分钟" % [amounts(spec.get("materials")),book._num(spec.get("minutes"))]])
		if d.get("publication") is Dictionary: lines.append("发表　%s" % book._clock(d.publication.get("at")))
		for asset in book._objects(state.get("prototypes")):
			if asset.get("designId") != d.id: continue
			lines.append("实物　%s　%s　已做 %s 分钟　剩余耐用 %s" % [book._name(book.people,asset.get("ownerId"),"未记名"),
				{"assembling":"组装中","ready":"可用","spent":"已耗尽","discarded":"已放弃"}.get(asset.get("status"),"状态未记载"),book._num(asset.get("worked")),book._num(asset.get("durability"))])
		var outlet: Variant = null
		for flow in uses:
			if flow.get("designId") != d.id: continue
			outlet = flow.outlet
			lines.append("%s　%s用桶 %s 引水至田 %s，桶水 %d→%d 份。" % [book._clock(flow.at),book._name(book.people,flow.actorId,"未记名"),
				flow.vesselId,cell(outlet),int(flow.bucketBefore),int(flow.bucketAfter)])
			var quality := "安全清水"
			if flow.get("waterQuality") == "raw": quality = "原水（仅供灌溉）"
			elif flow.get("rawOrigin") is Dictionary: quality = "安全清水（经煮沸）"
			lines.append("水质　"+quality)
			if flow.get("spring") is Dictionary: lines.append("原水实取自井泉 %s　原票 %s" % [cell(flow.spring.site),flow.spring.receiptId])
			elif flow.get("rawOrigin") is Dictionary:
				var origin: Dictionary = flow.rawOrigin
				lines.append("原水来自%s %s　原票 %s" % ["檐下收雨" if origin.kind == "rain" else "淡水取水点",cell(origin.site),origin.receiptId])
			else: lines.append("单一水源的原票未留存")
			lines.append("有效水 %.2f→%.2f，溢流 %.2f。" % [_soil_quantity(flow.waterBefore),_soil_quantity(flow.waterAfter),_soil_quantity(flow.drained)])
		book._add("design/"+d.id,"引水图 · "+str(d.get("name","未题名")),"\n".join(lines)+originals(book,records.get("design/"+d.id,[])),d.get("createdIn"),"",outlet,"最近实际受水田")

static func _soil_quantity(value: Variant) -> float:
	# The saved frontier field denominator is fixed across every v1 water receipt.
	return float(value)/1440000000000000.0

static func rack_designs(book,records: Dictionary) -> void:
	var state: Dictionary = book.world.get("designs",{})
	var designs: Dictionary = book._index(state.get("records"))
	var projects: Array = book._objects(state.get("rackProjects"))
	var trials: Array = book._objects(state.get("trials"))
	for d: Dictionary in designs.values():
		var spec: Dictionary = d.get("spec",{})
		if spec.get("kind")!="prototype": continue
		var lines := PackedStringArray(["作者　%s　绘于 %s" % [book._name(book.people,d.get("authorId"),"未记载"),book._clock(d.get("createdAt"))]])
		var parent: Dictionary = designs.get(d.get("previousDesignId"),{})
		if not parent.is_empty(): lines.append("据原版「%s」改良　原作者 %s" % [str(parent.get("name","无题")),book._name(book.people,parent.get("authorId"),"未记载")])
		lines.append("工艺　%s　每批 %s 份　承重 %s 份　照看 %s 分钟" % ["外墙双层挂网" if spec.get("mounting")=="doubleRack" else "便携晾架",book._num(spec.get("batchSize")),book._num(spec.get("capacity")),book._num(spec.get("trialMinutes"))])
		if d.get("publication") is Dictionary: lines.append("发表　%s　%s" % [book._clock(d.publication.get("at")),book._name(book.facilities,d.publication.get("buildingId"),"原址未记载")])
		else: lines.append("尚未发表")
		var learners := PackedStringArray()
		for id in d.get("learnedBy",[]): learners.append(book._name(book.people,id,"未记名"))
		lines.append("学过本版　"+("、".join(learners) if not learners.is_empty() else "无登记"))
		for class_record in d.get("teaching", []):
			lines.append("%s　%s在%s跟%s同学了%s分钟，掌握本版。" % [book._clock(class_record.at),book._name(book.people,class_record.learnerId,"未记名"),book._name(book.facilities,class_record.buildingId,"原课堂"),book._name(book.people,class_record.teacherId,"未记名"),book._num(class_record.minutes)])
		var facility: Variant = d.get("createdIn")
		for p in projects:
			if p.get("designId")!=d.id: continue
			facility=p.get("buildingId")
			var phase: String = {"approved":"已获准","working":"安装中","installed":"已安装","cancelled":"安装已中止","dismantled":"已拆解"}.get(p.get("status"),"未记载")
			lines.append("%s　%s　%s/45 分钟　现场用料 %s　实际返还 %s" % [book._name(book.facilities,facility,"原址"),phase,book._num(p.get("worked")),amounts(p.get("held")),amounts(p.get("returned"))])
		for t in trials:
			if t.get("designId")!=d.id: continue
			var phase: String = {"working":"试用中","succeeded":"成功","failed":"失败","abandoned":"已放弃"}.get(t.get("status"),"未记载")
			lines.append("%s　%s　%s　投入 %s　产出 %s" % [book._clock(t.get("startedAt")),book._name(book.people,t.get("actorId"),"未记名"),phase,amounts(t.get("input")),amounts(t.get("output"))])
			if t.get("reason") is String: lines.append(t.reason)
		book._add("design/"+d.id,"工艺图 · "+str(d.get("name","无题")),"\n".join(lines)+originals(book,records.get("design/"+d.id,[])),facility)

static func _shift(t: Dictionary) -> String:
	var hours := _shift_hours(t)
	if t.get("pieceLimit") != null:
		return "%s，每批实付 %d 钱，每日最多 %d 批" % [hours,int(t.wage),int(t.pieceLimit)]
	return "%s，足班 %d 钱" % [hours,int(t.wage)]

static func _shift_hours(t: Dictionary) -> String:
	var m := int(t.startMinute)
	return "%02d:%02d 开班，%d 分钟" % [floori(m/60.0),m%60,int(t.durationMinutes)]

static func _piecework(book) -> void:
	var jobs: Dictionary = book.world.get("employment",{})
	var shops: Dictionary = book._index(book.world.get("economy",{}).get("businesses"))
	for contract: Dictionary in book._objects(jobs.get("contracts")):
		var terms: Dictionary = contract.get("terms",{})
		if terms.get("pieceLimit") == null: continue
		for change: Dictionary in book._objects(contract.get("shiftChanges")):
			if change.status=="accepted" and int(change.firstDay)*1440>int(book.world.get("minute",0)):
				terms=terms.duplicate()
				terms.merge(change.previous,true)
				break
		var shop: Dictionary = shops.get(contract.businessId,{})
		var employer: String = book._name(book.people,contract.employerId,"未记名")
		var worker: String = book._name(book.people,contract.workerId,"未记名")
		var label := "生效中" if contract.status == "active" else "已结算"
		var lines := PackedStringArray(["%s　雇主 %s　员工 %s" % [label,employer,worker],_shift(terms),"本人签署 %s，原订第 %d 天至第 %d 天" % [book._clock(contract.get("acceptedAt")),int(contract.startDay)+1,int(contract.endDay)],"累计预存 %d 钱，员工实得 %d 钱，原商铺退余 %d 钱" % [int(contract.reserved),int(contract.paid),int(contract.refunded)]])
		var latest := ""
		for day: Dictionary in book._objects(contract.get("attendance")):
			for batch: Dictionary in book._objects(day.get("pieceReceipts")):
				lines.append("%s　第 %d 批实际入店，实付 %d 钱。付款原票 %s。" % [book._clock(batch.at),int(batch.batch),int(batch.paid),str(batch.coinRef)])
				latest = str(batch.eventId)
		if contract.get("reason") is String: lines.append(str(contract.reason))
		book._add("piecework/"+str(contract.id),"计件聘约 · "+str(shop.get("name","原商铺")),"\n".join(lines),contract.buildingId,latest)

static func _shift_changes(book,records: Dictionary) -> void:
	var shops: Dictionary = book._index(book.world.get("economy",{}).get("businesses"))
	for contract: Dictionary in book._objects(book.world.get("employment",{}).get("contracts")):
		var shop: Dictionary = shops.get(contract.businessId,{})
		for change: Dictionary in book._objects(contract.get("shiftChanges")):
			var label: String = {"offered":"待原员工答复","accepted":"已独立签署","declined":"员工已谢绝","withdrawn":"店主已撤回","expired":"提议已失效"}.get(change.status,"未记载")
			var lines := PackedStringArray(["雇主 %s　员工 %s" % [book._name(book.people,contract.employerId,"未记名"),book._name(book.people,contract.workerId,"未记名")],"原班 %s　提议 %s" % [_shift_hours(change.previous),_shift_hours(change.hours)],"第 %d 日起适用　原聘期至第 %d 日" % [int(change.firstDay)+1,int(contract.endDay)],"提出 %s　答复期限 %s" % [book._clock(change.offeredAt),book._clock(change.expiresAt)]])
			if change.get("reviewedAt") != null: lines.append("员工到店读版 "+book._clock(change.reviewedAt))
			if change.get("resolvedAt") != null: lines.append(label+"　"+book._clock(change.resolvedAt))
			var refs := []
			var latest := ""
			for id in change.get("eventIds",[]):
				refs.append_array(records.get("event/"+str(id),[]))
				latest=str(id)
			book._add("employment-shift/%s/%d" % [str(contract.id),int(change.version)],"原店改班 · %s　第 %d 版　%s" % [str(shop.get("name","原商铺")),int(change.version),label],"\n".join(lines)+originals(book,refs),change.get("buildingId",contract.buildingId),latest)

static func _consignments(book,records: Dictionary) -> void:
	var economy: Dictionary = book.world.get("economy",{})
	var listings: Dictionary = book._index(economy.get("listings"))
	for c in book._objects(economy.get("consignments")):
		var label: String = {"offered":"待店主签","accepted":"待实交","listed":"原址挂牌","held":"原址待领","sold":"已售清","ended":"已结案"}.get(c.status,"未记载")
		var l: Dictionary = listings.get(c.get("listingId"),{})
		var lines := PackedStringArray(["货主 %s　经营者 %s　%s" % [book._name(book.people,c.depositor,c.depositor),book._name(book.people,c.merchant,c.merchant),label],"原址 %s　%s　每份 %s 钱，店铺佣金 %s 钱" % [cell(c.site),item(c.item),book._num(c.unitPrice),book._num(c.unitCommission)],"提议 %s　店主签署 %s　实交 %s" % [book._clock(c.offeredAt),book._clock(c.get("acceptedAt")),book._clock(c.get("depositedAt"))],"约定 %s 份　实际交货 %s　余货 %s　领回 %s　进入货主遗产 %s" % [book._num(c.promised),book._num(c.deposited),book._num(l.get("quantity",0)),book._num(c.collected),book._num(c.estateQuantity)]])
		for lot in book._objects(c.get("lots")):
			lines.append("实交批次 %s 份　制成 %s　到期 %s" % [book._num(lot.quantity),book._clock(lot.producedAt),book._clock(lot.expiresAt)])
		for trade in book._objects(c.get("sales")):
			lines.append("%s买 %s 份　货主实收 %s 钱　店铺佣金 %s 钱　镇库 %s 钱" % [book._name(book.people,trade.buyerId,trade.buyerId),book._num(trade.quantity),book._num(trade.ownerProceeds),book._num(trade.commission),book._num(trade.levy)])
			lines.append("成交收据 "+str(trade.reference))
			for lot in book._objects(trade.get("lots")): lines.append("买方取得 %s 份　原到期 %s" % [book._num(lot.quantity),book._clock(lot.expiresAt)])
		if c.get("reason") is String: lines.append(str(c.reason))
		var refs := []
		for id in c.get("eventIds",[]): refs.append_array(records.get("event/"+str(id),[]))
		book._add("consign/"+str(c.id),"寄售 · "+item(c.item),"\n".join(lines)+originals(book,refs),null,"",c.site,"原店址")

static func _relocations(book) -> void:
	var status := {"preparing":"等待各方确认","moving":"搬运中","completed":"已在新址登记","cancelled":"已撤回或到期"}
	for move: Dictionary in book._objects(book.world.get("economy",{}).get("relocations")):
		var old_name: String = book._name(book.facilities,move.fromBuildingId,"原址")
		var new_name: String = book._name(book.facilities,move.toBuildingId,"新址")
		var lines := PackedStringArray([old_name+" → "+new_name,str(status.get(move.status,"办理中"))])
		for e: Dictionary in move.get("employees",[]):
			var person: String = book._name(book.people,e.workerId,"受雇者")
			lines.append(person+" · 原约 "+_shift(e.terms))
			if e.get("offeredTerms") is Dictionary:
				lines.append("新址第 %d 版 · %s" % [int(e.version),_shift(e.offeredTerms)])
			var answer := "已在新址签署" if e.get("acceptedAt")!=null else "已拒绝或撤回" if e.get("declinedAt")!=null else "已读，待答复" if e.get("reviewedAt")!=null else "待本人阅读"
			lines.append(answer)
		book._add("relocation/"+str(move.id),"迁址 · "+new_name,"\n".join(lines),move.toBuildingId)
