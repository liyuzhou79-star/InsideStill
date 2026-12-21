#!/usr/bin/env python3
"""v3: winding tree corridors, ~24 irregular single-door rooms, far outliers."""
from PIL import Image, ImageDraw, ImageFont
from collections import deque

W, H = 72, 78
corridors = [
    (18,9,12,2,""), (42,9,12,2,""),          # hall W/E exits
    (18,11,2,12,""), (52,11,2,16,""),        # west/east arms down
    (35,14,2,9,""),                            # spine from hall south
    (24,21,13,2,""), (24,23,2,12,""),         # spine bends west then south
    (24,33,21,2,""), (43,35,2,14,""),         # bends east then south
    (25,47,20,2,""), (25,49,2,14,""),         # bends west then south
    (25,61,26,2,"深处走廊"),
    (4,20,16,2,""), (4,22,2,18,""),           # west outlier
    (52,25,16,2,""), (66,27,2,16,""),         # east outlier
    (8,30,18,2,""),                            # mid-west branch
    (36,25,2,10,""),                           # mid-east dead branch north
    (45,41,14,2,""), (57,43,2,10,""),         # east-mid branch
    (14,47,13,2,""),                           # west branch off spine
    (2,55,25,2,"远西走廊"),                    # far west outlier
    (49,61,19,2,""), (66,49,2,14,""),         # far east outlier up
    (38,63,2,12,""),                           # deep south outlier
]
hall = (30,6,12,8)
# x,y,w,h,door_side,name,locked,hide
R = [
 (20,4,6,5,'S',"储藏室",0,0),
 (45,4,7,5,'S',"藏书室",1,0),
 (11,12,7,6,'E',"酒窖",0,1),
 (7,14,4,6,'S',"杂物间",0,0),
 (8,22,5,5,'N',"工具间",0,1),
 (6,38,6,6,'W',"旧仓库",0,0),
 (37,15,6,5,'W',"档案室",0,1),
 (27,15,6,6,'S',"地窖房",0,0),
 (26,24,5,6,'W',"储藏室",0,0),
 (14,24,7,6,'S',"藏书室",1,0),
 (12,32,7,6,'N',"酒窖",0,0),
 (32,27,4,6,'S',"杂物间",0,1),
 (38,26,7,6,'W',"档案室",1,0),
 (36,42,7,5,'E',"工具间",0,0),
 (48,35,7,6,'S',"储藏室",0,0),
 (59,44,6,7,'W',"旧仓库",0,0),
 (15,41,7,6,'S',"地窖房",0,1),
 (30,49,7,6,'N',"酒窖",0,0),
 (5,49,7,6,'S',"藏书室",1,0),
 (58,53,8,6,'E',"储藏室",0,1),
 (42,63,7,6,'N',"杂物间",0,0),
 (40,69,7,6,'W',"档案室",1,0),
 (58,18,7,7,'S',"地窖房",0,0),
 (59,31,7,6,'E',"藏书室",1,0),
]
rooms=[dict(x=x,y=y,w=w,h=h,side=s,name=("锁房·"+n if lk else n),locked=bool(lk),hide=bool(hd)) for x,y,w,h,s,n,lk,hd in R]

grid=[[0]*W for _ in range(H)]
def fill(x,y,w,h,v,allow=False):
    for yy in range(y,y+h):
        for xx in range(x,x+w):
            if grid[yy][xx]!=0 and not allow:
                raise SystemExit(f"overlap {xx},{yy} {grid[yy][xx]} vs {v}")
            if grid[yy][xx]==0 or not allow: grid[yy][xx]=v
for x,y,w,h,_ in corridors: fill(x,y,w,h,1,True)
fill(*hall,2)
for i,r in enumerate(rooms): fill(r['x'],r['y'],r['w'],r['h'],100+i)

doors=[]
for i,r in enumerate(rooms):
    cands=[]
    if r['side']=='S':
        ey,cy=r['y']+r['h']-1,r['y']+r['h']
        cands=[(x,ey,x,cy) for x in range(r['x'],r['x']+r['w']) if grid[cy][x]==1]
    elif r['side']=='N':
        ey,cy=r['y'],r['y']-1
        cands=[(x,ey,x,cy) for x in range(r['x'],r['x']+r['w']) if grid[cy][x]==1]
    elif r['side']=='E':
        ex,cx=r['x']+r['w']-1,r['x']+r['w']
        cands=[(ex,y,cx,y) for y in range(r['y'],r['y']+r['h']) if grid[y][cx]==1]
    else:
        ex,cx=r['x'],r['x']-1
        cands=[(ex,y,cx,y) for y in range(r['y'],r['y']+r['h']) if grid[y][cx]==1]
    assert cands, f"room {i} {r} no corridor adjacency"
    doors.append((i,)+cands[len(cands)//2])
door_edges={frozenset(((dx,dy),(cx,cy))) for _,dx,dy,cx,cy in doors}
assert len(doors)==len(rooms)

spawn=(36,12); seen={spawn}; q=deque([spawn])
while q:
    x,y=q.popleft()
    for nx,ny in ((x+1,y),(x-1,y),(x,y+1),(x,y-1)):
        if not(0<=nx<W and 0<=ny<H) or (nx,ny) in seen: continue
        a,b=grid[y][x],grid[ny][nx]
        if b==0: continue
        if (a in(1,2) and b in(1,2)) or a==b or frozenset(((x,y),(nx,ny))) in door_edges:
            seen.add((nx,ny)); q.append((nx,ny))
un=[(x,y) for y in range(H) for x in range(W) if grid[y][x]!=0 and (x,y) not in seen]
assert not un, un[:10]
locked=sum(r['locked'] for r in rooms); hide=sum(r['hide'] for r in rooms)
print(f"rooms={len(rooms)} single-door each, locked={locked}, hiding={hide}, reachable={len(seen)}")

S=32; MX,MY=60,150
img=Image.new("RGB",(W*S+MX*2,H*S+MY+190),(16,14,18)); d=ImageDraw.Draw(img)
FB="/usr/share/fonts/opentype/noto/NotoSerifCJK-Bold.ttc"
title_f=ImageFont.truetype(FB,54); room_f=ImageFont.truetype(FB,24)
corr_f=ImageFont.truetype(FB,23); leg_f=ImageFont.truetype(FB,30); small_f=ImageFont.truetype(FB,24)
d.text((MX,34),"老屋惊魂 · 地窖迷宫平面图（v3草案）",font=title_f,fill=(232,220,196))
d.text((MX,98),"走廊弯曲延伸 · 房间单门死胡同 · 中央大厅偏北 · 唯一出口",font=small_f,fill=(170,158,138))
px=lambda x:MX+x*S; py=lambda y:MY+y*S
cols=[(74,62,48),(66,58,52),(70,60,44),(62,56,50)]
for y in range(H):
    for x in range(W):
        v=grid[y][x]
        if not v: continue
        c=(52,56,66) if v==1 else (96,78,52) if v==2 else ((96,52,48) if rooms[v-100]['locked'] else cols[(v-100)%4])
        d.rectangle([px(x),py(y),px(x+1)-1,py(y+1)-1],fill=c)
WALL=(226,214,190)
for y in range(H):
    for x in range(W):
        v=grid[y][x]
        for nx,ny,horiz in ((x+1,y,False),(x,y+1,True)):
            nv=grid[ny][nx] if 0<=nx<W and 0<=ny<H else 0
            if (v==0 and nv==0) or (v in(1,2) and nv in(1,2)) or v==nv: continue
            if frozenset(((x,y),(nx,ny))) in door_edges: continue
            if horiz: d.line([px(x),py(y+1),px(x+1),py(y+1)],fill=WALL,width=5)
            else: d.line([px(x+1),py(y),px(x+1),py(y+1)],fill=WALL,width=5)
for i,dx,dy,cx,cy in doors:
    if dx==cx:
        yl=py(max(dy,cy)); d.line([px(dx)+3,yl,px(dx+1)-3,yl],fill=(240,190,90),width=7)
    else:
        xl=px(max(dx,cx)); d.line([xl,py(dy)+3,xl,py(dy+1)-3],fill=(240,190,90),width=7)
ex=px(35); d.rectangle([ex,py(6)-12,ex+2*S,py(6)+6],fill=(200,48,40))
d.text((ex+S,py(6)-52),"EXIT 出口大门",font=leg_f,fill=(255,96,84),anchor="ma")
sx,sy=px(spawn[0])+S//2,py(spawn[1])+S//2
d.ellipse([sx-13,sy-13,sx+13,sy+13],fill=(90,220,140),outline=(10,40,20),width=3)
d.text((sx+20,sy),"出生点",font=small_f,fill=(150,240,180),anchor="lm")
d.text((px(36),py(8)),"中央大厅",font=leg_f,fill=(245,230,200),anchor="ma")
d.text((px(36),py(9)+6),"（三个出口）",font=small_f,fill=(220,205,175),anchor="ma")
for x,y,w,h,label in corridors:
    if label: d.text((px(x+w//2),py(y)+S-2),label,font=corr_f,fill=(168,182,205),anchor="ma")
for r in rooms:
    cx,cy=px(r['x'])+r['w']*S//2,py(r['y'])+r['h']*S//2
    d.text((cx,cy-16),r['name'],font=room_f,fill=(255,170,160) if r['locked'] else (228,216,192),anchor="ma")
    if r['locked']: d.text((cx,cy+16),"钥匙开",font=small_f,fill=(255,150,140),anchor="ma")
    if r['hide']: d.text((cx,cy+16),"躲藏柜",font=small_f,fill=(150,220,170),anchor="ma")
ly=MY+H*S+26; lx=MX
for c,t in [((96,78,52),"中央大厅（唯一多出口）"),((52,56,66),"走廊"),((74,62,48),"小房间（单门）"),((96,52,48),"锁房（只能钥匙开）"),((240,190,90),"门"),((200,48,40),"唯一出口")]:
    d.rectangle([lx,ly,lx+34,ly+34],fill=c,outline=WALL,width=2)
    d.text((lx+44,ly+2),t,font=leg_f,fill=(225,215,195))
    lx+=44+int(d.textlength(t,font=leg_f))+46
    if lx>img.width-420: lx=MX; ly+=56
d.text((MX,ly+58),f"共 {len(rooms)} 间小房间，全部只有一个门；锁房 {locked} 间；躲藏柜 {hide} 处。旧书与钥匙每局随机，不标固定位置。",font=small_f,fill=(170,158,138))
out="/home/hatch/workspace/tuxungranny-project/cellar-plane-map-v3-draft.png"
img.save(out); print(out,img.size)
