#!/usr/bin/env python3
"""Cut a bow-less archer sprite into rig parts.

  scripts/cut-parts.py <art>      reads public/assets/chars/<art>_charge.png and scripts/rig-joints.json,
                                  writes public/assets/rig/<art>/<part>.png (360x480 each)

Masks (priority order): frontFore, backFore, frontUpper, backUpper (capsules around the bones, radius from the JSON, grown 2 px),
head (above the neck line), legs (below the hip line), torso (everything left). The arm and head masks are grown by 2 px
without being removed again from the neighbour, so parts overlap by a couple of pixels and joints show no gap.
"""
import json, os, sys
import numpy as np
from PIL import Image
from scipy import ndimage

art = sys.argv[1]
root = os.path.join(os.path.dirname(__file__), '..')
src = np.asarray(Image.open(os.path.join(root, 'public/assets/chars', f'{art}_charge.png')).convert('RGBA'))
J = json.load(open(os.path.join(os.path.dirname(__file__), 'rig-joints.json')))[art]
H, W = src.shape[:2]
yy, xx = np.mgrid[0:H, 0:W]
alpha = src[:, :, 3] > 8


def capsule(p, q, r):
    p, q = np.array(p, float), np.array(q, float)
    d = q - p
    L2 = float(d @ d) or 1.0
    t = np.clip(((xx - p[0]) * d[0] + (yy - p[1]) * d[1]) / L2, 0, 1)
    cx, cy = p[0] + t * d[0], p[1] + t * d[1]
    return (xx - cx) ** 2 + (yy - cy) ** 2 <= r * r


def grow(m, px=2):
    return ndimage.binary_dilation(m, iterations=px)


R = J['radii']
front_fore = capsule(J['frontElbow'], J['frontWrist'], R['fore']) | capsule(J['frontWrist'], J['frontFist'], R['fist'])
back_fore = capsule(J['backElbow'], J['backWrist'], R['fore']) | capsule(J['backWrist'], J['backFist'], R['backFist'])
front_upper = capsule(J['frontShoulder'], J['frontElbow'], R['upper'])
back_upper = capsule(J['backShoulder'], J['backElbow'], R['upper'])
head = (yy < J['neck'][1] + 2) & (xx >= J['headMinX'])  # above the neck line, right of the quiver
legs = yy >= J['hip'][1]

taken = np.zeros_like(alpha)
parts = {}
for name, m in [('frontFore', front_fore), ('backFore', back_fore), ('frontUpper', front_upper), ('backUpper', back_upper)]:
    own = m & alpha & ~taken
    parts[name] = grow(own) & alpha
    taken |= grow(own, 3) & alpha  # also takes the outline slivers around the arm
for name, m in [('head', head), ('legs', legs)]:
    own = m & alpha & ~taken
    parts[name] = grow(own) & alpha
    taken |= own
parts['torso'] = alpha & ~taken

# Where an arm lay over the body, the head or the torso has a hole. Fill it from the nearest pixel of that part so the body
# is whole when the arm moves off it (the arms still draw on top). Only inside the body box, only close to real pixels.
arm_pixels = alpha & (parts['frontFore'] | parts['backFore'] | parts['frontUpper'] | parts['backUpper'])
x0, x1 = J['bodyBox'][0], J['bodyBox'][1]


def fill_from(name, region, reach=40):
    own = parts[name]
    hole = region & arm_pixels & ~own & (xx >= x0) & (xx <= x1)
    # Take colours from clean pixels only: the dark purple outline would smear into the fill.
    r, g, b = (src[:, :, i].astype(int) for i in range(3))
    clean = own & ~((b > g + 20) & (r > g + 5) & (r + g + b < 330))
    dist, (iy, ix) = ndimage.distance_transform_edt(~clean, return_indices=True)
    hole &= dist < reach
    return hole, (iy, ix)


fills = {}
for name, region in [('head', head & (xx >= J['headFillMinX'])), ('torso', ~head & ~legs)]:
    hole, idx = fill_from(name, region)
    fills[name] = (hole, idx)

out = os.path.join(root, 'public/assets/rig', art)
os.makedirs(out, exist_ok=True)
for name, m in parts.items():
    img = src.copy()
    img[~m] = 0
    if name in fills:
        hole, (iy, ix) = fills[name]
        img[hole] = src[iy[hole], ix[hole]]
        img[hole, 3] = 255
        m = m | hole
    Image.fromarray(img).save(os.path.join(out, f'{name}.png'))
    print(f'{name}: {int(m.sum())} px')
