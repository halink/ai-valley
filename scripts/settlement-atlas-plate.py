"""Render the atlas JSON from settlement-atlas.mjs to a standalone geographic plate."""
import json
import sys
from collections import Counter
from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

FONT = Path(__file__).resolve().parents[1] / "godot-client/art/fonts/ValleyCJK-Regular.otf"
PAPER, INK, MUTED, LINE = "#f7f4e9", "#243e39", "#596e63", "#a5ad99"
RUST, WATER = "#965239", "#196d77"


@lru_cache(maxsize=None)
def font(size):
    return ImageFont.truetype(str(FONT), size)


def words(draw, xy, label, size, color=INK, anchor="la"):
    draw.text(xy, label, fill=color, font=font(size), anchor=anchor)


def inside(point, box):
    return (box["x"] <= point["x"] < box["x"] + box["width"]
            and box["y"] <= point["y"] < box["y"] + box["height"])


def swatch(draw, key, cx, cy, r, colors):
    """Glyph centers correspond to actual map cells. A spring is drawn above other point marks."""
    if key == "tree":
        draw.polygon([(cx, cy-r), (cx+r, cy+r), (cx-r, cy+r)], fill=colors[key])
    elif key == "bush":
        draw.ellipse((cx-r, cy-r, cx+r, cy+r), fill=colors[key], outline="#687c4d")
    elif key == "rock":
        draw.polygon([(cx-r, cy+r), (cx-r, cy), (cx, cy-r), (cx+r, cy), (cx+r, cy+r)], fill=colors[key])
    elif key == "spring":
        draw.polygon([(cx,cy-r-1),(cx+r+1,cy),(cx,cy+r+1),(cx-r-1,cy)], fill=WATER, outline="#e7f7e5")
        draw.point((cx,cy), fill="#f3f7e5")
    elif key == "entrance":
        draw.polygon([(cx,cy-r-2),(cx+r+2,cy+r+1),(cx-r-2,cy+r+1)],fill=RUST,outline=PAPER)
    elif key == "fish":
        draw.ellipse((cx-r,cy-r,cx+r,cy+r),fill="#264f52",outline=PAPER)
        draw.line((cx-r//2,cy,cx+r//2,cy), fill=PAPER)
    elif key == "door":
        draw.rectangle((cx-r,cy-r,cx+r,cy+r),fill=colors[key],outline="#765b45")
    else:
        draw.rectangle((cx-r,cy-r,cx+r,cy+r),fill=colors[key])


def cartography(a, box, scale):
    """Draw a crop directly from native terrain, stock, buildings and garden cells."""
    width, height = box["width"], box["height"]
    img = Image.new("RGB", (width*scale,height*scale), PAPER)
    draw = ImageDraw.Draw(img)
    colors = a["colors"]
    def corner(x,y):
        return (x-box["x"])*scale, (y-box["y"])*scale
    def cell(p):
        x,y = corner(p["x"],p["y"])
        return (x,y,x+scale-1,y+scale-1)
    def center(p):
        x,y=corner(p["x"],p["y"])
        return x+scale//2,y+scale//2
    def marker(p,kind,r):
        if inside(p,box):
            swatch(draw,kind,*center(p),r,colors)

    for row in range(height):
        y=box["y"]+row
        for col in range(width):
            x=box["x"]+col
            i=y*a["width"]+x
            tile=a["tiles"][i]
            l,t=col*scale,row*scale
            draw.rectangle((l,t,l+scale-1,t+scale-1), fill=colors[tile])
            if tile=="w":
                if y and a["tiles"][i-a["width"]] not in "wb":
                    draw.line((l,t,l+scale-1,t),fill="#dfe9d1")
                elif (x*13+y*17)%37==1:
                    draw.line((l+1,t+scale//2,l+scale-2,t+scale//2),fill="#9ac1b9")
            elif tile=="c" and (x+2*y)%7==0:
                draw.line((l+1,t+scale-2,l+scale-2,t+1), fill="#868d83")
            elif tile=="g" and (x*17+y*7)%19==0:
                draw.point((l+1,t+2),fill="#9eaf8d")

    for key,group in (("pasture",a["pasture"]),("farm",a["plots"]),("grave",a["graves"])):
        for p in group:
            if inside(p,box):
                l,t,r,b=cell(p)
                draw.rectangle((l,t,r,b), fill=colors[key])
                if key=="farm":
                    draw.line((l+1,t,l+1,b),fill="#dfbb80")
    for p in a["lots"]:
        x,y=corner(p["x"],p["y"])
        w,h=p["width"]*scale,p["height"]*scale
        for dx in range(0,w,7):
            for yy in (y,y+h-1):
                draw.line((x+dx,yy,x+min(w-1,dx+3),yy),fill=colors["parcel"])
        for dy in range(0,h,7):
            for xx in (x,x+w-1):
                draw.line((xx,y+dy,xx,y+min(h-1,dy+3)),fill=colors["parcel"])
    for paving in a.get("paving",[]):
        b=paving["bounds"]
        x,y=corner(b["x"],b["y"])
        w,h=b["width"]*scale,b["height"]*scale
        draw.rectangle((x,y,x+w-1,y+h-1),fill=colors[paving["pattern"]])
        pitch=max(3,scale//2) if paving["pattern"]=="brick" else scale
        for dy in range(pitch,h,pitch):
            draw.line((x,y+dy,x+w-1,y+dy),fill="#aaa89a")
    for f in a["features"]:
        p,k=f["at"],f["kind"]
        if not inside(p,box):
            continue
        l,t,r,b=cell(p)
        cx,cy=center(p)
        axial=(l,cy,r,cy) if f["axis"]=="x" else (cx,t,cx,b)
        if k in ("screen_wall","covered_walk","garden_bridge","moon_gate"):
            if k=="screen_wall":
                draw.rectangle((l,t,r,b),fill=colors["g"])
            draw.line(axial,fill=colors[k],width=max(2,scale*2//3))
            if k=="screen_wall":
                draw.line(axial,fill="#f2ede0",width=max(1,scale//3))
            elif k=="moon_gate":
                draw.ellipse((cx-2,cy-2,cx+2,cy+2),outline="#fcf0c7")
            elif k=="garden_bridge":
                draw.line((cx-1,cy-1,cx+1,cy+1),fill="#c5e2d3" if f.get("navigableBelow") else "#dac28d")
        elif k=="rockery":
            draw.polygon([(l,b),(l+1,cy),(cx,t),(r,b-1)],fill=colors[k])
            draw.line((l+1,b-1,cx,t+1),fill="#abb1a2")
        elif k=="bamboo":
            draw.rectangle((l,t,r,b),fill=colors["g"])
            draw.line((l+1,b,cx,t),fill=colors[k],width=2)
            draw.line((cx,b,r,t+1),fill=colors[k],width=1)
        elif k=="waterside_pavilion":
            draw.polygon([(l-2,cy),(cx,t-3),(r+2,cy),(cx,b+2)],fill=colors[k],outline=PAPER)

    for house in a.get("ranges",[]):
        b=house["bounds"]
        x,y=corner(b["x"],b["y"])
        w,h=b["width"]*scale,b["height"]*scale
        draw.rectangle((x,y,x+w-1,y+h-1),fill=colors[house["form"]],outline="#504f49")
        if house["facing"] in ("north","south"):
            draw.line((x+1,y+h//2,x+w-2,y+h//2),fill="#c5b592")
        else:
            draw.line((x+w//2,y+1,x+w//2,y+h-2),fill="#c5b592")
        for p in house.get("passage",[]):
            draw.rectangle(cell(p),fill="#e9d6a7")
        marker(house["door"],"door",max(2,scale//2))

    for b in a["buildings"]:
        x,y=corner(b["x"],b["y"])
        w,h=b["width"]*scale,b["height"]*scale
        draw.rectangle((x,y,x+w-1,y+h-1),fill=colors["house"],outline="#705e51",width=2)
        ridge_l,ridge_r=x+w//3,x+w-w//3
        draw.line((x+2,y+2,ridge_l,y+h//2,ridge_r,y+h//2,x+w-3,y+2),fill="#c0ac94",width=2)
        draw.line((x+2,y+h-3,ridge_l,y+h//2),fill="#b5a18a")
        draw.line((ridge_r,y+h//2,x+w-3,y+h-3),fill="#b5a18a")
        marker(b["door"],"door",max(2,scale//2))
    temple=a.get("temple")
    if temple:
        court=temple["court"]
        x,y=corner(court["x"],court["y"])
        right=x+court["width"]*scale-1
        bottom=y+court["height"]*scale-1
        draw.rectangle((x,y,right,bottom),outline=colors["temple_court"],width=2)
        hall=temple["hall"]
        x,y=corner(hall["x"],hall["y"])
        w,h=hall["width"]*scale,hall["height"]*scale
        draw.rectangle((x,y,x+w-1,y+h-1),fill=colors["temple_hall"],outline="#574349",width=2)
        draw.rectangle((x+scale,y+scale,x+w-1-scale,y+h-1-scale),outline="#b3927b",width=2)
        mid=y+h//2
        ridge_l,ridge_r=x+w//4,x+w-w//4
        draw.line((x,y,ridge_l,mid,ridge_r,mid,x+w-1,y),fill="#d4b38a",width=2)
        draw.line((x,y+h-1,ridge_l,mid),fill="#d4b38a",width=2)
        draw.line((ridge_r,mid,x+w-1,y+h-1),fill="#d4b38a",width=2)
        marker(temple["gate"],"temple_gate",max(3,scale//2))
        marker(temple["altar"],"altar",max(3,scale//2))
    for r in a["resources"]:
        if r["kind"]!="spring":
            marker(r,r["kind"],max(2,scale//2))
    for r in a["resources"]:
        if r["kind"]=="spring":
            marker(r,"spring",max(4,scale//2))
    for p in a["labels"]:
        if p["label"]=="垂钓岸":
            marker(p,"fish",max(4,scale//2))
    marker(a["entrance"],"entrance",max(4,scale//2))
    return img


PLANT_INK={"bamboo":"#547558","pine":"#3a6052","wisteria":"#8b768e","willow":"#759361","plum":"#a56369","osmanthus":"#a48a49","lotus":"#7c955f","reed":"#989960"}


def garden_details(a,g):
    crop=g.get("frame",g.get("view"))
    s=max(1,min(400//crop["width"],240//crop["height"]))
    img=cartography(a,crop,s)
    draw=ImageDraw.Draw(img)
    def center(p):
        return ((p["x"]-crop["x"])*s+s//2,(p["y"]-crop["y"])*s+s//2)
    line=[center(p) for p in g.get("route",g.get("loop",[]))]
    draw.line(line,fill="#fff0cb",width=5,joint="curve")
    draw.line(line,fill=RUST,width=2,joint="curve")
    sight=g.get("view",{})
    if "from" in sight:
        x,y=center(sight["from"])
        tx,ty=center(sight["at"])
        segments=max(1,round(max(abs(tx-x),abs(ty-y))/9))
        for i in range(segments):
            start,end=i/segments,(i+.68)/segments
            draw.line((x+(tx-x)*start,y+(ty-y)*start,x+(tx-x)*end,y+(ty-y)*end),fill=WATER,width=2)
        draw.ellipse((x-4,y-4,x+4,y+4),fill=WATER,outline=PAPER)
    if g.get("shore") and g.get("water"):
        px,py=center(g["shore"])
        wx,wy=center(g["water"])
        draw.line((px,py,wx,wy),fill=WATER,width=3)
        draw.ellipse((wx-4,wy-4,wx+4,wy+4),fill="#44868b",outline=PAPER)
    if g.get("rock"):
        x,y=center(g["rock"])
        draw.polygon([(x-6,y+4),(x-3,y-2),(x+1,y-6),(x+6,y+4)],fill="#687274",outline=PAPER)
    if g.get("plant"):
        x,y=center(g["plant"])
        draw.ellipse((x-6,y-6,x+6,y+6),fill=PLANT_INK[g["plantKind"]],outline=PAPER)
        draw.line((x-2,y+3,x+2,y-3),fill=PAPER)
    if g.get("pavilion"):
        x,y=center(g["pavilion"])
        style=g["pavilionStyle"]
        if style=="hexagonal":
            shape=[(x-6,y-2),(x-3,y-6),(x+3,y-6),(x+6,y-2),(x+4,y+4),(x-4,y+4)]
        elif style=="half":
            shape=[(x-6,y+4),(x-6,y-1),(x,y-6),(x+5,y-1),(x+5,y+4)]
        elif style=="waterside":
            shape=[(x-7,y+2),(x-2,y-6),(x+1,y-4),(x+6,y),(x+7,y+2),(x+2,y+4),(x-3,y+4)]
        else:
            shape=[(x-6,y),(x,y-6),(x+6,y),(x,y+6)]
        draw.polygon(shape,fill="#655069",outline=PAPER)
    if g.get("use"):
        x,y=center(g["use"]["at"])
        draw.rectangle((x-4,y-4,x+4,y+4),fill="#99702c",outline=PAPER)
    if g.get("exit"):
        x,y=center(g["exit"])
        draw.rectangle((x-5,y-5,x+5,y+5),fill=RUST,outline=PAPER,width=1)
    if g.get("door"):
        x,y=center(g["door"])
        swatch(draw,"door",x,y,5,a["colors"])
    x,y=center(g["entry"])
    draw.polygon([(x,y-7),(x-6,y+5),(x+6,y+5)],fill="#27584a",outline=PAPER)
    return img


def append_courts(a,overview):
    gardens=a["gardens"]
    margin=56
    columns=3
    col_w=(overview.width-2*margin)//columns
    card_h=366
    header=108
    rows=(len(gardens)+columns-1)//columns
    poster=Image.new("RGB",(overview.width,overview.height+header+rows*card_h+margin),PAPER)
    poster.paste(overview,(0,0))
    draw=ImageDraw.Draw(poster)
    top=overview.height
    draw.line((margin,top,poster.width-margin,top),fill=INK,width=2)
    words(draw,(margin,top+19),"九园游线",36)
    legend="青三角 入园    赭方 出园    赭线 游线    蓝虚线 对景    金方 日用" if a.get("compounds") else "青三角 入园    赭方 出园    赭线 环路    蓝线 水岸    金方 日用"
    words(draw,(poster.width-margin,top+30),legend,18,MUTED,"ra")
    for idx,g in enumerate(gardens):
        left=margin+idx%columns*col_w
        y=top+header+idx//columns*card_h
        words(draw,(left,y),f'{idx+1:02d}',21,MUTED)
        words(draw,(left+43,y-4),g["name"],26)
        schedule=g.get("route",g.get("loop",[]))
        words(draw,(left+col_w-18,y+3),f'{len(schedule)-1} 步',18,MUTED,"ra")
        detail=garden_details(a,g)
        image_y=y+43
        draw.rectangle((left,image_y,left+col_w-18,image_y+240),fill="#e9e9d9",outline=LINE)
        poster.paste(detail,(left+(col_w-18-detail.width)//2,image_y+(240-detail.height)//2))
        caption=g.get("pavilionName") or g.get("view",{}).get("name","")
        words(draw,(left,y+294),g["plantName"]+"   /   "+caption,20)
        use=g["use"]
        words(draw,(left,y+325),f'{use["name"]}　({use["at"]["x"]}, {use["at"]["y"]})',17,MUTED)
    return poster


def append_compounds(a,overview):
    compounds=a["compounds"]
    margin=56
    card_h=327
    header=98
    cols=2
    width=(overview.width-2*margin)//cols
    top=overview.height
    poster=Image.new("RGB",(overview.width,top+header+((len(compounds)+cols-1)//cols)*card_h+margin),PAPER)
    poster.paste(overview,(0,0))
    draw=ImageDraw.Draw(poster)
    draw.line((margin,top,poster.width-margin,top),fill=INK,width=2)
    words(draw,(margin,top+18),"宅院与共屋",36)
    words(draw,(poster.width-margin,top+30),"青三角 巷门    赭线 入院动线    淡方 正房门",18,MUTED,"ra")
    for index,c in enumerate(compounds):
        x=margin+index%cols*width
        y=top+header+index//cols*card_h
        words(draw,(x,y),c["name"],26)
        words(draw,(x+width-18,y+3),f'{len(c["route"])-1} 步',18,MUTED,"ra")
        img=garden_details(a,c)
        draw.rectangle((x,y+43,x+width-18,y+283),fill="#e9e9d9",outline=LINE)
        poster.paste(img,(x+(width-18-img.width)//2,y+43+(240-img.height)//2))
        entry,door=c["entry"],c["door"]
        words(draw,(x,y+291),f'巷门 ({entry["x"]}, {entry["y"]})　→　正房门 ({door["x"]}, {door["y"]})',17,MUTED)
    return poster


def render(a):
    box={"x":0,"y":0,"width":a["width"],"height":a["height"]}
    scale=6
    terrain=cartography(a,box,scale)
    margin,top=56,148
    map_w,map_h=terrain.size
    side_x=margin+map_w+46
    side_w=360
    size=(side_x+side_w+margin, max(top+map_h+164,top+360+len(a["regions"])*42+116))
    plate=Image.new("RGB",size,PAPER)
    draw=ImageDraw.Draw(plate)
    words(draw,(margin,22),"栖谷   /   开局图志",21,MUTED)
    words(draw,(margin,54),a["name"],48)
    words(draw,(size[0]-margin,75),f'{a["residents"]} 位居民    ·    {a["width"]} × {a["height"]} 格    ·    种子 {a["seed"]}',20,anchor="ra")
    draw.line((margin,128,size[0]-margin,128),fill=INK,width=2)
    plate.paste(terrain,(margin,top))
    draw.rectangle((margin,top,margin+map_w,top+map_h),outline="#7e8b78")

    def plotxy(p): return (margin+(p["x"]+.5)*scale,top+(p["y"]+.5)*scale)
    gardens={g["id"]:g for g in a.get("gardens",[])}
    for g in [*gardens.values(),*a.get("compounds",[])]:
        line=[plotxy(p) for p in g.get("route",g.get("loop",[]))]
        draw.line(line,fill="#f9edcd",width=3)
        draw.line(line,fill=RUST,width=1)
    # Offset district numerals from their exact anchor so doors and gates remain visible.
    for n,r in enumerate(a["regions"],1):
        g=gardens.get(r["id"])
        x,y=plotxy(g["entry"] if g else r["landmark"]); left=x-19; center_y=y-18
        draw.line((left,center_y,x,y),fill=INK,width=2)
        draw.ellipse((left-12,center_y-12,left+12,center_y+12),fill="#294a43",outline=PAPER,width=1)
        words(draw,(left,center_y),str(n),13,PAPER,"mm")
    temple=a.get("temple")
    if temple:
        gate_x,gate_y=plotxy(temple["gate"])
        # The leader ends at the real gate. Put its label outside the architectural footprint.
        label=temple["name"]
        label_w=draw.textlength(label,font=font(18))+16
        court=temple["court"]
        call_x=min(margin+map_w-label_w-5,margin+(court["x"]+court["width"])*scale+8)
        call_y=max(top+13,min(top+map_h-15,gate_y+15))
        draw.line((gate_x,gate_y,call_x-3,call_y),fill="#80493e",width=2)
        draw.rounded_rectangle((call_x-3,call_y-13,call_x+label_w,call_y+13),radius=3,fill=PAPER,outline="#a77f6c")
        words(draw,(call_x+5,call_y),label,18,"#754436","lm")
    for x in range(0,a["width"],20):
        xx=margin+x*scale
        draw.line((xx,top+map_h,xx,top+map_h+4),fill=INK)
        words(draw,(xx+1,top+map_h+6),str(x),12,MUTED)
    nx,ny=margin+map_w-22,top+23
    draw.polygon([(nx,ny-9),(nx-4,ny+6),(nx,ny+3),(nx+4,ny+6)], fill=INK)
    words(draw,(nx,ny+8),"北",13,anchor="ma")

    if temple:
        # Show both the main hall and the worshippers' court. Their bounds may be disjoint.
        boxes=(temple["hall"],temple["court"])
        left=min(b["x"] for b in boxes); top_tile=min(b["y"] for b in boxes)
        right=max(b["x"]+b["width"] for b in boxes); bottom=max(b["y"]+b["height"] for b in boxes)
        crop_w=max(right-left+6,(bottom-top_tile+5)*7//5)
        crop={"width":min(a["width"],crop_w),"height":min(a["height"],(crop_w*5+6)//7)}
        focus={"x":(left+right)//2,"y":(top_tile+bottom)//2}
        heading=temple["name"]+"院落"
        gate,altar=temple["gate"],temple["altar"]
        entry_label="正殿入口" if a.get("ranges") else "殿前供台"
        note=f'庙门 ({gate["x"]}, {gate["y"]})  ·  {entry_label} ({altar["x"]}, {altar["y"]})'
    else:
        hall=next(b for b in a["buildings"] if b["id"]=="frontier-hall")
        heading=hall["name"]+"周边"
        crop=dict(a["views"][-1]);focus=a["home"]
        note=f'共屋门 ({focus["x"]}, {focus["y"]})'
    words(draw,(side_x,top-4),heading,25)
    for axis,dim in (("x","width"),("y","height")):
        crop[axis]=max(0,min(a[dim]-crop[dim],focus[axis]-crop[dim]//2))
    side_scale=max(1,side_w//crop["width"])
    inset=cartography(a,crop,side_scale)
    iy=top+42
    plate.paste(inset,(side_x,iy))
    draw.rectangle((side_x,iy,side_x+inset.width,iy+inset.height),outline="#7e8b78")
    words(draw,(side_x,iy+inset.height+5),note,15,MUTED)

    idx_y=iy+inset.height+46
    words(draw,(side_x,idx_y),"九区地名" if len(a["regions"])==9 else "地区地名",24)
    for j,label in enumerate("木果石水"):
        words(draw,(side_x+side_w-112+j*34,idx_y+6),label,16,MUTED,"ma")
    # Numbers are locations with an initial stock and an accessible work tile, not units of output.
    for n,r in enumerate(a["regions"],1):
        y=idx_y+41+(n-1)*38
        draw.line((side_x,y-3,side_x+side_w,y-3),fill="#d7d9ca")
        words(draw,(side_x,y+1),f"{n:02d}",15,MUTED)
        words(draw,(side_x+37,y-1),r["name"],19)
        counts=Counter(p["kind"] for p in a["resources"] if p["amount"]>0 and p["accessible"] and inside(p,r["bounds"]))
        for j,k in enumerate(("tree","bush","rock","spring")):
            words(draw,(side_x+side_w-112+j*34,y+1),str(counts[k]),16,anchor="ma")
    words(draw,(side_x,idx_y+46+len(a["regions"])*38),"数字为开局有存量且可触及的资源点数。",15,MUTED)

    key_y=top+map_h+44
    words(draw,(margin,key_y),"图例",20)
    legend=[("spring","泉井"),("door","房门"),("entrance","入口"),("fish","钓岸"),("garden_bridge","桥面"),("covered_walk","游廊"),("waterside_pavilion","亭榭"),("farm","田块"),("pasture","牧场")]
    for n,(k,label) in enumerate(legend):
        x=margin+76+n*96
        swatch(draw,k,x,key_y+17,6,a["colors"])
        words(draw,(x+12,key_y+3),label,16)
    bar_x,bar_y=margin,key_y+63
    for n in range(2):
        draw.rectangle((bar_x+n*5*scale,bar_y,bar_x+(n+1)*5*scale,bar_y+6),fill=INK if n==0 else PAPER,outline=INK)
    words(draw,(bar_x+10*scale+10,bar_y-7),"10 格",15,MUTED)
    for n,(k,label) in enumerate((("tree","林木"),("bush","果丛"),("rock","可采石料"))):
        x=margin+180+n*94
        swatch(draw,k,x,bar_y+3,5,a["colors"])
        words(draw,(x+12,bar_y-8),label,16)
    if temple:
        for n,(k,label) in enumerate((("temple_hall","正殿"),("temple_gate","庙门"),("altar","殿门" if a.get("ranges") else "供台"))):
            x=margin+500+n*77
            swatch(draw,k,x,bar_y+3,5,a["colors"])
            words(draw,(x+12,bar_y-8),label,16)
    words(draw,(margin+map_w,bar_y-7),"据正式开局逐格绘制",16,MUTED,"ra")
    if gardens:
        plate=append_courts(a,plate)
    return append_compounds(a,plate) if a.get("compounds") else plate


if __name__=="__main__":
    atlas=json.load(sys.stdin)
    out=Path(sys.argv[1])
    picture=render(atlas)
    picture.save(out)
    print(f"{out}  ({picture.width} × {picture.height})")
