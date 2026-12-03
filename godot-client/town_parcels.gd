extends RefCounted

static func records(w: Dictionary) -> Array[Dictionary]:
	var rows: Array[Dictionary] = []
	var source: Array = w.get("definitions",{}).get("land/start@1",{}).get("data",{}).get("parcels",[])
	var owners: Dictionary = w.get("production",{}).get("parcelOwners",{})
	var closed := {}
	for i in source.size():
		var p: Dictionary = source[i].duplicate()
		p["parcelIndex"] = i
		rows.append(p)
	for part in w.get("landRights",{}).get("partitions",[]):
		if part.get("status") != "registered": continue
		closed[int(part.parent.parcelIndex)] = part.id
		for block in part.blocks:
			var p: Dictionary = block.duplicate()
			p["fromPartition"] = part.id
			rows.append(p)
	for row in rows:
		var i := int(row.parcelIndex)
		row["currentOwner"] = owners.get(str(i),owners.get(i,row.ownerId))
		if closed.has(i): row["retiredBy"] = closed[i]
	return rows

static func owner_name(w: Dictionary, people: Dictionary, id: String) -> String:
	if people.has(id): return str(people[id].get("name",id)) if people[id] is Dictionary else str(people[id])
	for title in w.get("production",{}).get("jointTitles",{}).get("titles",[]):
		if id != "co-owned:"+str(title.id): continue
		var names := PackedStringArray()
		for h in title.interests:
			var n: Variant = people.get(h.personId,h.personId)
			names.append("%s %s/%s" % [str(n.get("name",h.personId)) if n is Dictionary else str(n),h.units,title.denominator])
		return "共有　"+"、".join(names)
	return id

static func populate(book, evidence: Dictionary):
	for lease in book._objects(book.world.get("landRights",{}).get("leases")):
		var status := str({"offered":"待答复","active":"有效","retained":"到期保留原茬","ended":"已交还","declined":"已拒绝","expired":"报价到期","withdrawn":"报价撤回","invalid":"原条件失效"}.get(lease.get("status"),""))
		var pasture: Variant = lease.get("pasture")
		var grazing := pasture is Dictionary
		if grazing and lease.get("status") == "retained": status = "到期待清场交还"
		var site_name := "租牧入口" if grazing else "租田"
		var site: Variant = pasture.get("door") if grazing else lease.fieldAt
		var title := "私地牧用租契" if grazing else "私地租契"
		var use := "4×3 牧位" if grazing else "耕作格"
		var body := PackedStringArray(["原出租人　%s　承租人　%s" % [book._name(book.people,lease.ownerId,lease.ownerId),book._name(book.people,lease.tenantId,lease.tenantId)], "地块 #%d　%s %s　%s" % [int(lease.parcel.parcelIndex)+1,use,cell(lease.fieldAt),status], "总租 %s 钱　约定 %s 日" % [book._num(lease.rent),book._num(lease.days)]])
		if grazing:
			body.append("牧门　%s　原畜舍　%s" % [cell(site),book._name(book.facilities,pasture.get("barnId"),"原畜舍")])
			body.append("交还登记入口　"+cell(lease.get("access")))
		if lease.has("paidReceipt"): body.append("已付原总租　%s　截止 %s" % [lease.paidReceipt,book._clock(lease.endsAt)])
		var original := ""
		for f in book._objects(lease.get("facts")):
			body.append("%s　%s" % [book._clock(f.at),f.text]);original=str(f.id)
		book._add(("pasture-lease/" if grazing else "field-lease/")+str(lease.id),title+" · "+status,"\n".join(body),null,original,site,site_name)

	for p in book._objects(book.world.get("landRights",{}).get("partitions")):
		var status: String = {"measuring":"丈量中","offered":"逐人核对","registered":"已登记子地","refused":"已拒绝","expired":"已到期","invalid":"现场复核停止"}.get(p.get("status"),"未记载")
		var text := "原地 #%d　%s　原址 %s　%d×%d 格\n丈量人 %s　实测 %s" % [int(p.parent.parcelIndex)+1,status,cell(p.parent),int(p.parent.width),int(p.parent.height),book._name(book.people,p.proposer,p.proposer),book._clock(p.get("measuredAt"))]
		var marks: Dictionary = p.get("marks",{})
		if marks.get("northwest") is Dictionary: text += "\n西北角实测站位　"+cell(marks.northwest)
		if marks.get("southeast") is Dictionary: text += "\n东南角实测站位　"+cell(marks.southeast)
		for h in p.holders:
			text += "\n原权份 %s %s/%s　%s" % [book._name(book.people,h.personId,h.personId),h.units,p.denominator,"已签署" if p.signatures.has(h.personId) else "尚未签署"]
		for b in p.blocks:
			var label: String = "子地 #%d" % [int(b.parcelIndex)+1] if b.has("parcelIndex") else "拟分地块"
			text += "\n%s　%s　%s　%d×%d（%d格）　入口 %s" % [label,book._name(book.people,b.ownerId,b.ownerId),cell(b),int(b.width),int(b.height),int(b.width*b.height),cell(b.get("access"))]
		for f in p.get("fixtures",[]):
			var kept := "原田与在地作物" if f.kind == "field" and f.get("crop") is Dictionary else ("原农田" if f.kind == "field" else "住宅与 %d 张原床" % int(f.get("beds",0)))
			text += "\n原址保留　%s　%s　%s" % [kept,book._name(book.people,f.ownerId,f.ownerId),cell(f.at)]
		if p.get("reason") is String: text += "\n"+str(p.reason)
		var refs := []
		for id in p.get("eventIds",[]): refs.append_array(evidence.get("event/"+str(id),[]))
		var point: Dictionary = marks.get("northwest",marks.get("southeast",{"x":p.parent.x,"y":p.parent.y}))
		book._add("partition/"+str(p.id),"分界 · 原地 #%d" % [int(p.parent.parcelIndex)+1],text+book.Records.originals(book,refs),null,"",point,"实测界址" if not marks.is_empty() else "原界址")

static func cell(v: Variant) -> String:
	return "(%d, %d)" % [int(v.x),int(v.y)] if v is Dictionary else "待实测"
