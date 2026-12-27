#!/usr/bin/env python3
"""Build photographic table materials and shaded bone domino sprites.

Usage: python3 scripts/generate-realistic.py /path/to/source-photos
Source photos (CC0, Poly Haven):
  american.jpg  https://polyhaven.com/a/american_walnut_veneer
  dark.jpg      https://polyhaven.com/a/dark_wood
  leather.jpg   https://polyhaven.com/a/brown_leather
"""
from pathlib import Path
import sys
import numpy as np
from PIL import Image, ImageFilter

ROOT=Path(__file__).resolve().parents[1]/"public"/"textures"
SRC=Path(sys.argv[1] if len(sys.argv)>1 else "/tmp/bones-polish/photo")
rng=np.random.default_rng(2026)

def save(name,a,quality=90):
    Image.fromarray(np.uint8(np.clip(a,0,255))).save(ROOT/name,quality=quality,method=6)

american=Image.open(SRC/"american.jpg").convert("RGB")
dark=Image.open(SRC/"dark.jpg").convert("RGB")
W,H=1440,1800
wood=np.zeros((H,W,3),np.float32)
edges=[0,350,720,1075,1440]
for i in range(4):
    l,r=edges[i],edges[i+1]
    w=r-l
    # Rotate the photographed veneer so its grain runs along each board.
    src=american.rotate(90,expand=True)
    src2=dark.rotate(90,expand=True)
    off=(i*317)%700
    a=src.crop((off,0,min(off+1100,src.width),src.height)).resize((w,H),Image.Resampling.LANCZOS)
    b=src2.crop((i*90,0,i*90+650,src2.height)).resize((w,H),Image.Resampling.LANCZOS)
    if i%2:
        a=a.transpose(Image.Transpose.FLIP_TOP_BOTTOM)
        b=b.transpose(Image.Transpose.FLIP_TOP_BOTTOM)
    la=np.asarray(a,dtype=np.float32).mean(axis=2)
    lb=np.asarray(b,dtype=np.float32).mean(axis=2)
    la=(la-la.mean())/(la.std()+1e-6)
    lb=(lb-lb.mean())/(lb.std()+1e-6)
    detail=.72*la+.28*lb
    tone=[1.0,.91,1.06,.96][i]
    base=np.array([119,73,43],np.float32)*tone
    wood[:,l:r]=base+detail[...,None]*np.array([19,13,8.5])
    # Fine joinery: dark seam with a narrow polished edge.
    if i>0:
        wood[:,l:l+2]*=.38
        wood[:,l+2:l+3]*=.72
        wood[:,l+3:l+5]*=1.13
    joint=[520,1280,850,330][i]
    wood[joint:joint+2,l:r]*=.45
    wood[joint+2:joint+3,l:r]*=1.1

save("walnut.webp",np.asarray(Image.fromarray(np.uint8(np.clip(wood,0,255))).resize((1200,1500),Image.Resampling.LANCZOS)),82)
save("dark-walnut.webp",np.asarray(Image.fromarray(np.uint8(np.clip(wood*.40,0,255))).resize((1000,1250),Image.Resampling.LANCZOS)),80)

leather=np.asarray(Image.open(SRC/"leather.jpg").convert("RGB").resize((512,512),Image.Resampling.LANCZOS),dtype=np.float32)
lum=leather.mean(axis=2)
detail=(lum-lum.mean())/(lum.std()+1e-6)
save("leather.webp",np.array([76,43,29],np.float32)+detail[...,None]*np.array([13,8.5,6]),84)

# Render domino faces from a height field under a warm overhead light.
PIPS={0:[],1:[5],2:[1,9],3:[1,5,9],4:[1,3,7,9],5:[1,3,5,7,9],6:[1,3,4,6,7,9]}
S=2  # supersampling
TW,TH=128,256

def smooth(v):
    v=np.clip(v,0,1)
    return v*v*(3-2*v)

def render(a,b,horizontal=False,spinner=False):
    w,h=(TH,TW) if horizontal else (TW,TH)
    w*=S;h*=S
    y,x=np.mgrid[0:h,0:w].astype(np.float32)+.5
    # Work in a coordinate system where the short side is 256 px.
    radius=17*S/2
    qx=np.abs(x-w/2)-(w/2-radius)
    qy=np.abs(y-h/2)-(h/2-radius)
    outside=np.sqrt(np.maximum(qx,0)**2+np.maximum(qy,0)**2)
    sdf=outside+np.minimum(np.maximum(qx,qy),0)-radius
    dist=-sdf
    alpha=np.clip(dist+.5,0,1)

    bevel=13.0
    t=np.clip(dist/bevel,0,1)
    height=10*np.sqrt(np.maximum(0,1-(1-t)**2))

    local=np.random.default_rng(100+a*7+b)
    # Low-frequency organic variation and fine longitudinal bone fibres.
    def field(sw,sh):
        arr=local.normal(0,1,(sh,sw)).astype(np.float32)
        im=Image.fromarray(arr,mode="F").resize((w,h),Image.Resampling.BICUBIC)
        return np.asarray(im)
    cloud=field(5,9)
    fibre=field(65,8) if not horizontal else field(8,65)
    grain=local.normal(0,1,(h,w)).astype(np.float32)
    height+=fibre*.10+grain*.035

    pipmask=np.zeros((h,w),np.float32)
    pipdepth=np.zeros((h,w),np.float32)
    for half,n in enumerate([a,b]):
        for p in PIPS[n]:
            col=(p-1)%3;row=(p-1)//3
            u=.25+col*.25
            v=.25+row*.25
            if horizontal:
                cx=(half+u)*w/2;cy=v*h
            else:
                cx=u*w;cy=(half+v)*h/2
            rr=np.sqrt((x-cx)**2+(y-cy)**2)
            rad=15.2
            inside=np.clip((rad-rr)/1.4+.5,0,1)
            depth=np.sqrt(np.clip(1-(rr/rad)**2,0,1))
            pipmask=np.maximum(pipmask,inside)
            pipdepth=np.maximum(pipdepth,depth*inside)
    height-=pipdepth*5.2

    # Engraved central divider.
    axis=x-w/2 if horizontal else y-h/2
    cross=y/h if horizontal else x/w
    line=np.exp(-.5*(axis/1.25)**2)*smooth((cross-.09)/.025)*smooth((.91-cross)/.025)
    height-=line*1.8

    gy,gx=np.gradient(height)
    nx,ny,nz=-gx,-gy,np.ones_like(height)
    norm=np.sqrt(nx*nx+ny*ny+nz*nz)
    nx/=norm;ny/=norm;nz/=norm
    light=np.array([-.42,-.55,.72]);light/=np.linalg.norm(light)
    diffuse=nx*light[0]+ny*light[1]+nz*light[2]
    halfv=light+np.array([0,0,1]);halfv/=np.linalg.norm(halfv)
    spec=np.maximum(0,nx*halfv[0]+ny*halfv[1]+nz*halfv[2])

    base=np.array([235,222,192] if not spinner else [239,222,179],np.float32)
    variation=cloud*3.0+fibre*1.7+grain*.9
    # Broad, soft reflection across the polished face.
    broad=7*np.exp(-(((x/w)*.65+(y/h)*.35-.30)/.32)**2)
    shade=(diffuse-light[2])*100
    color=base[None,None,:]+(variation+broad+shade)[...,None]*np.array([1,.98,.91])
    color+=(np.maximum(0,spec)**38*18)[...,None]
    # Warm occlusion immediately inside the outer rim.
    rim=np.exp(-np.maximum(dist,0)/2.2)
    color-=rim[...,None]*np.array([30,34,37])

    # Dark enamel set into drilled recesses.
    enamel=np.array([37,31,25],np.float32)[None,None,:]+(grain*1.5)[...,None]
    enamel+=((diffuse-light[2])*24)[...,None]
    enamel-=((1-pipdepth)*pipmask*10)[...,None]
    # A restrained glossy reflection within each painted pip.
    enamel+=(np.maximum(0,spec)**70*48)[...,None]
    color=color*(1-pipmask[...,None])+enamel*pipmask[...,None]
    color-=line[...,None]*np.array([112,108,98])

    if spinner:
        # Thin brass inlay identifies the opening double.
        ring=np.exp(-.5*((dist-10)/2.0)**2)
        brass=np.stack([
            171+65*np.sin((x/w+y/h)*5+.4),
            132+52*np.sin((x/w+y/h)*5+.4),
            70+32*np.sin((x/w+y/h)*5+.4)],axis=-1)
        color=color*(1-ring[...,None])+brass*ring[...,None]

    # Turned brass rivet with anisotropic metallic reflections.
    dx=x-w/2;dy=y-h/2
    rr=np.sqrt(dx*dx+dy*dy)
    pr=12.5 if spinner else 10.0
    socket=np.exp(-.5*((rr-(pr+1.5))/1.8)**2)
    color-=socket[...,None]*np.array([75,72,65])
    pin=np.clip(pr-rr+.5,0,1)
    angle=np.arctan2(dy,dx)
    rho=np.clip(rr/pr,0,1)
    reflection=.5+.5*np.cos(2*(angle+.65))
    metal=.30+.48*reflection+.20*np.cos(angle+2.2)*rho
    metal+=.16*np.cos(rho*15)*rho
    metal-=.22*smooth((rho-.78)/.22)
    metal+=.32*np.exp(-(((dx+pr*.30)/(pr*.30))**2+((dy+pr*.34)/(pr*.24))**2))
    metal=np.clip(metal,0,1.15)
    darkbrass=np.array([83,57,27],np.float32)
    midbrass=np.array([190,148,78],np.float32)
    lightbrass=np.array([255,239,190],np.float32)
    m=np.clip(metal,0,1)[...,None]
    brass=np.where(m<.55,darkbrass+(midbrass-darkbrass)*(m/.55),midbrass+(lightbrass-midbrass)*((m-.55)/.45))
    color=color*(1-pin[...,None])+brass*pin[...,None]

    rgba=np.dstack([np.clip(color,0,255),alpha*255]).astype(np.uint8)
    return Image.fromarray(rgba,"RGBA").resize((w//S,h//S),Image.Resampling.LANCZOS)

# Atlas order: index = a*7+b. Two atlases per orientation would be wasteful;
# spinner tiles are stored in the same atlas after the 49 regular tiles.
for horizontal in [False,True]:
    w,h=(TH,TW) if horizontal else (TW,TH)
    cols=10 if not horizontal else 7
    rows=10 if not horizontal else 14
    atlas=Image.new("RGBA",(cols*w,rows*h),(0,0,0,0))
    for sp in range(2):
        for idx in range(49):
            k=sp*49+idx
            tile=render(idx//7,idx%7,horizontal,bool(sp))
            atlas.paste(tile,((k%cols)*w,(k//cols)*h))
    name="dominoes-horizontal.webp" if horizontal else "dominoes-vertical.webp"
    atlas.save(ROOT/name,quality=91,method=6,exact=True)
    print(name,atlas.size,(ROOT/name).stat().st_size)

for p in sorted(ROOT.iterdir()):
    print(p.name,p.stat().st_size)
