#!/usr/bin/env python3
"""Generate deterministic, locally bundled material textures for Bones."""
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter, ImageDraw

ROOT = Path(__file__).resolve().parents[1] / "public" / "textures"
ROOT.mkdir(parents=True, exist_ok=True)
rng = np.random.default_rng(29)

def noise(w, h, sx, sy):
    a = rng.random((max(2, int(h / sy)), max(2, int(w / sx)))).astype(np.float32)
    im = Image.fromarray((a * 255).astype(np.uint8))
    return np.asarray(im.resize((w, h), Image.Resampling.BICUBIC), dtype=np.float32) / 255 - .5

def save(name, arr, quality=88):
    im = Image.fromarray(np.uint8(np.clip(arr, 0, 255)))
    im.save(ROOT / name, quality=quality, method=6)

W, H = 1024, 1280
y, x = np.mgrid[0:H, 0:W].astype(np.float32)
wood = np.zeros((H, W, 3), np.float32)
edges = [0, 246, 512, 774, 1024]
tones = [1.02, .91, 1.08, .96]
fine = rng.normal(0, 1, (H, W)).astype(np.float32)
broad = noise(W, H, 180, 300)
mid = noise(W, H, 18, 150)
pores = noise(W, H, 2, 22)

for i in range(4):
    l, r = edges[i], edges[i+1]
    xx = x[:, l:r] - l
    yy = y[:, l:r]
    phase = rng.uniform(0, 6.28)
    warp = (13*np.sin(yy/230 + phase) + 7*np.sin(yy/97 + xx/130 + phase)
            + 20*broad[:, l:r] + 5*mid[:, l:r])
    # A subtle knot bends the surrounding grain.
    kx, ky = rng.uniform(65, 190), rng.uniform(180, 1100)
    dx, dy = (xx-kx)/42, (yy-ky)/115
    knot = np.exp(-(dx*dx + dy*dy))
    warp += np.sign(xx-kx) * 22*np.exp(-(dx*dx*.35 + dy*dy*.5))
    u = xx + warp
    rings = np.sin(u*.115 + 1.8*np.sin(u*.021+phase) + .8*np.sin(yy/310))
    dark = np.maximum(0, rings)**5
    fine_grain = np.sin(u*.71 + 2.2*np.sin(u*.047+yy/180) + 3*mid[:, l:r])
    cathedral = np.sin(np.sqrt(((xx-kx)*.9)**2 + ((yy-ky)*.19)**2 + 40)*.13)
    v = (tones[i] - .16*dark + .045*fine_grain + .055*cathedral
         + .20*broad[:, l:r] + .16*mid[:, l:r] + .19*pores[:, l:r]
         + .018*fine[:, l:r] - .12*knot)
    base = np.array([126, 76, 43], np.float32)
    wood[:, l:r] = base*v[..., None]
    wood[:, l:l+2] *= .43
    wood[:, l+2:l+3] *= 1.22
    wood[:, r-2:r] *= .72
    # Staggered butt joints between boards.
    joint = [390, 940, 180, 710][i]
    wood[joint:joint+2, l:r] *= .48
    wood[joint+2:joint+3, l:r] *= 1.15

im = Image.fromarray(np.uint8(np.clip(wood, 0, 255))).convert("RGBA")
wear = Image.new("RGBA", im.size)
d = ImageDraw.Draw(wear)
for _ in range(150):
    sx, sy = int(rng.integers(0,W)), int(rng.integers(0,H))
    length = int(rng.integers(12, 150))
    drift = int(rng.integers(-5, 6))
    col = (224, 178, 119, int(rng.integers(12, 38))) if rng.random()>.35 else (35, 18, 10, int(rng.integers(20, 55)))
    d.line([(sx,sy),(sx+drift,sy+length//2),(sx+drift+1,sy+length)], fill=col, width=1)
im = Image.alpha_composite(im, wear).convert("RGB")
im.save(ROOT/"walnut.webp", quality=88, method=6)

# Dark surrounding walnut, keeping the same grain.
save("dark-walnut.webp", wood*.43)

# Bottle-green wool felt with a dense woven nap.
S=512
yy,xx=np.mgrid[0:S,0:S].astype(np.float32)
n=rng.normal(0,1,(S,S))
cloud=noise(S,S,70,70)
weave=np.sin(xx*np.pi/2)*np.sin(yy*np.pi/2)
felt=np.array([39,83,65],np.float32)[None,None,:] + (n*4.2+cloud*15+weave*2.5)[...,None]*np.array([.8,1,.85])
save("felt.webp",felt,90)

# Oxblood leather pebbling.
small=noise(S,S,3,3)
pebble=noise(S,S,7,7)
leather_cloud=noise(S,S,100,100)
lv=rng.normal(0,3.2,(S,S))+small*24+pebble*15+leather_cloud*18
leather=np.array([91,48,32],np.float32)[None,None,:]+lv[...,None]*np.array([1,.72,.52])
save("leather.webp",leather,90)

# Aged ledger paper.
paper_n=rng.normal(0,2.1,(S,S))+noise(S,S,80,80)*12+noise(S,S,3,12)*5
paper=np.array([235,220,188],np.float32)[None,None,:]+paper_n[...,None]
save("paper.webp",paper,88)

# Natural bone variation.
bone_n=rng.normal(0,1.5,(S,S))+noise(S,S,45,100)*10+noise(S,S,3,35)*5
bone=np.array([239,226,195],np.float32)[None,None,:]+bone_n[...,None]*np.array([1,1,.9])
save("bone.webp",bone,88)

# Brushed brass.
brush=rng.normal(0,1,(S,1))*3.5+rng.normal(0,1.6,(S,S))+noise(S,S,120,2)*12
brass=np.array([190,151,88],np.float32)[None,None,:]+brush[...,None]*np.array([1,.9,.65])
save("brass.webp",brass,88)
for p in sorted(ROOT.iterdir()):
 print(p.name,p.stat().st_size)

# Seamless periodic textures for repeated materials.
def periodic(size, scale, seed):
    gen=np.random.default_rng(seed)
    white=gen.normal(0,1,(size,size))
    fy=np.fft.fftfreq(size)[:,None]
    fx=np.fft.fftfreq(size)[None,:]
    filt=np.exp(-2*(np.pi**2)*(scale**2)*(fx*fx+fy*fy))
    out=np.fft.ifft2(np.fft.fft2(white)*filt).real
    return out/(out.std()+1e-8)

gen=np.random.default_rng(129)
S=512
yy,xx=np.mgrid[0:S,0:S].astype(np.float32)
n=gen.normal(0,1,(S,S))
felt=np.array([39,83,65],np.float32)[None,None,:]+(n*3.5+periodic(S,1.2,1)*2+periodic(S,35,2)*2.5+np.cos(xx*np.pi/2)*np.cos(yy*np.pi/2)*1.5)[...,None]*np.array([.8,1,.85])
save("felt.webp",felt,90)
lv=gen.normal(0,2.5,(S,S))+periodic(S,1.5,3)*5+periodic(S,4,4)*3+periodic(S,40,5)*3
save("leather.webp",np.array([91,48,32],np.float32)[None,None,:]+lv[...,None]*np.array([1,.72,.52]),90)
save("paper.webp",np.array([235,220,188],np.float32)[None,None,:]+(gen.normal(0,1.8,(S,S))+periodic(S,30,6)*2)[...,None],88)
save("bone.webp",np.array([239,226,195],np.float32)[None,None,:]+(gen.normal(0,1.3,(S,S))+periodic(S,20,7)*2)[...,None],88)
