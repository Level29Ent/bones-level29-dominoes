#!/usr/bin/env python3
"""Render the original Bones: Level 29 Dominoes icon."""
from pathlib import Path
import math, random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
S = 2048
rng = random.Random(29)
np_rng = np.random.default_rng(29)

y, x = np.mgrid[0:S, 0:S].astype(np.float32)
u, v = x / S, y / S
wave = np.sin(v * 95 + 2.8 * np.sin(u * 5.2 + v * 3) + 1.4 * np.sin(u * 13 - v * 4))
fine = np.sin(v * 390 + 5 * np.sin(u * 4 + v * 8))
noise = np_rng.normal(0, 1, (S, S))
grain = wave * .5 + fine * .22 + noise * .12
light = np.exp(-(((u - .48) / .65) ** 2 + ((v - .43) / .62) ** 2) * 1.5)
base = np.zeros((S, S, 3), dtype=np.float32)
for i, (dark, warm) in enumerate([(48, 139), (15, 55), (10, 25)]):
    base[:, :, i] = dark + (warm - dark) * light + grain * (13 if i == 0 else 6)
for seam in [.24, .76]:
    d = np.abs(v - seam)
    base -= (np.exp(-(d / .003) ** 2) * 35)[:, :, None]
img = Image.fromarray(np.uint8(np.clip(base, 0, 255)), 'RGB').convert('RGBA')

def overlay():
    return Image.new('RGBA', (S, S), (0, 0, 0, 0))

# Inlaid gold table border.
d = ImageDraw.Draw(img)
d.rounded_rectangle((66, 66, S-66, S-66), radius=150, outline=(177, 119, 43, 255), width=9)
d.rounded_rectangle((91, 91, S-91, S-91), radius=130, outline=(92, 43, 19, 255), width=5)

# Impact rings.
rings = overlay()
rd = ImageDraw.Draw(rings)
rd.ellipse((190, 390, 1870, 1770), outline=(255, 190, 76, 150), width=13)
rd.ellipse((105, 290, 1950, 1870), outline=(255, 190, 76, 65), width=7)
img = Image.alpha_composite(img, rings)

PIPS = {
 0: [],
 1: [(0,0)],
 2: [(-1,-1),(1,1)],
 3: [(-1,-1),(0,0),(1,1)],
 4: [(-1,-1),(1,-1),(-1,1),(1,1)],
 5: [(-1,-1),(1,-1),(0,0),(-1,1),(1,1)],
 6: [(-1,-1),(1,-1),(-1,0),(1,0),(-1,1),(1,1)],
}

def domino(value, angle, center, scale=1.0):
    w, h = int(650 * scale), int(1260 * scale)
    pad = 150
    W, H = w + pad*2, h + pad*2
    layer = Image.new('RGBA', (W,H), (0,0,0,0))
    dr = ImageDraw.Draw(layer)
    depth = int(76 * scale)
    # Extruded gold and dark resin sides.
    for k in range(depth, 0, -1):
        t = k / depth
        col = (int(151-65*t), int(91-49*t), int(25-10*t), 255)
        dr.rounded_rectangle((pad+int(k*.25), pad+k, pad+w+int(k*.25), pad+h+k), radius=int(92*scale), fill=col)
    dr.rounded_rectangle((pad-8,pad-8,pad+w+8,pad+h+8), radius=int(96*scale), fill=(83,43,15,255))

    mask = Image.new('L',(W,H),0)
    ImageDraw.Draw(mask).rounded_rectangle((pad,pad,pad+w,pad+h),radius=int(90*scale),fill=255)
    yy, xx = np.mgrid[0:H,0:W].astype(np.float32)
    gx, gy = (xx-pad)/w, (yy-pad)/h
    shade = .5 + .5*np.cos((gx*.65+gy*.35)*math.pi)
    arr = np.zeros((H,W,4),dtype=np.uint8)
    for i,(a,b) in enumerate([(211,255),(177,247),(112,218)]):
        arr[:,:,i] = np.uint8(np.clip(a+(b-a)*shade,0,255))
    arr[:,:,3] = np.array(mask)
    layer = Image.alpha_composite(layer,Image.fromarray(arr,'RGBA'))
    dr = ImageDraw.Draw(layer)

    inset=int(25*scale)
    dr.rounded_rectangle((pad+inset,pad+inset,pad+w-inset,pad+h-inset),radius=int(70*scale),outline=(190,132,43,255),width=int(17*scale))
    inset2=int(43*scale)
    dr.rounded_rectangle((pad+inset2,pad+inset2,pad+w-inset2,pad+h-inset2),radius=int(56*scale),outline=(255,244,194,255),width=int(6*scale))
    mid=pad+h//2
    dr.line((pad+int(85*scale),mid,pad+w-int(85*scale),mid),fill=(174,113,30,255),width=int(15*scale))
    dr.line((pad+int(85*scale),mid+int(10*scale),pad+w-int(85*scale),mid+int(10*scale)),fill=(255,239,180,255),width=int(5*scale))
    cx=pad+w//2
    br=int(30*scale)
    dr.ellipse((cx-br,mid-br,cx+br,mid+br),fill=(218,160,53,255),outline=(126,76,20,255),width=5)

    for half in range(2):
        cy=pad+h*(.255 if half==0 else .745)
        for px,py in PIPS[value]:
            spacing_x=w*.235
            spacing_y=h*.125
            px0=cx+px*spacing_x
            py0=cy+py*spacing_y
            r=int(57*scale)
            dr.ellipse((px0-r-7,py0-r-4,px0+r+7,py0+r+12),fill=(255,249,220,255))
            dr.ellipse((px0-r-5,py0-r-5,px0+r+5,py0+r+5),fill=(174,113,32,255))
            dr.ellipse((px0-r,py0-r,px0+r,py0+r),fill=(48,25,15,255))
            dr.arc((px0-r+8,py0-r+8,px0+r-8,py0+r-8),190,310,fill=(15,9,7,255),width=12)
            dr.arc((px0-r+7,py0-r+7,px0+r-7,py0+r-7),25,145,fill=(117,72,29,255),width=10)

    rotated=layer.rotate(angle,resample=Image.Resampling.BICUBIC,expand=True)
    pos=(int(center[0]*2-rotated.width/2),int(center[1]*2-rotated.height/2))
    shadow=Image.new('RGBA',(S,S),(0,0,0,0))
    alpha=rotated.getchannel('A')
    sh=Image.new('RGBA',rotated.size,(15,5,2,0))
    sh.putalpha(alpha.point(lambda a:int(a*.78)))
    shadow.alpha_composite(sh,(pos[0]+38,pos[1]+65))
    global img
    img=Image.alpha_composite(img,shadow.filter(ImageFilter.GaussianBlur(42)))
    img.alpha_composite(rotated,pos)

domino(5,-57,(455,365),.82)
domino(6,25,(625,590),.88)

# Subtle impact sparks.
sparks=overlay()
sd=ImageDraw.Draw(sparks)
def spark(cx,cy,length,width,angle,color):
    a=math.radians(angle)
    pts=[]
    for along,across in [(0,0),(length*.35,width),(length,0),(length*.35,-width)]:
        pts.append((2*(cx+along*math.cos(a)-across*math.sin(a)),2*(cy+along*math.sin(a)+across*math.cos(a))))
    sd.polygon(pts,fill=color)

for cx,cy,angles in [
 (180,760,[120,155,190,225,260]),
 (850,245,[-100,-60,-20,15]),
 (855,820,[-30,5,40,75]),
 (170,300,[160,200,240]),
]:
 for j,a in enumerate(angles):
    length=rng.randint(35,76)
    spark(cx,cy,length,8 if j%2 else 11,a,(255,211,105,245))
 for _ in range(7):
    px=cx+rng.randint(-65,65); py=cy+rng.randint(-65,65)
    r=rng.uniform(2,5)
    sd.ellipse((2*(px-r),2*(py-r),2*(px+r),2*(py+r)),fill=(255,224,151,220))

glow=sparks.filter(ImageFilter.GaussianBlur(18))
img=Image.alpha_composite(img,glow)
img=Image.alpha_composite(img,sparks)
final=img.convert('RGB').resize((1024,1024),Image.Resampling.LANCZOS)
(ROOT/'assets').mkdir(exist_ok=True)
(ROOT/'public').mkdir(exist_ok=True)
final.save(ROOT/'assets/app-icon-1024.png',optimize=True)
final.resize((512,512),Image.Resampling.LANCZOS).save(ROOT/'public/icon-512.png',optimize=True)
final.resize((180,180),Image.Resampling.LANCZOS).save(ROOT/'public/apple-touch-icon.png',optimize=True)
final.resize((192,192),Image.Resampling.LANCZOS).save(ROOT/'public/icon-192.png',optimize=True)
print('Generated app icons')
