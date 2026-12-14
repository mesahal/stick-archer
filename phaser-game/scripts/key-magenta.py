#!/usr/bin/env python3
"""Key a flat magenta (#ff00ff) background out of a generated image into a transparent RGBA PNG.

  scripts/key-magenta.py <in.jpg|png> <out.png> [open_px=0] [min_frac=0.01]

Soft alpha from the distance to magenta, then matte removal on the edge pixels (the magenta that bled into
the anti-aliased outline is subtracted, so there is no pink fringe). open_px > 0 additionally removes thin
features narrower than about 2*open_px+1 px (the painted bowstring of a bow). Needs Pillow and numpy.
"""
import sys
import numpy as np
from scipy import ndimage
from PIL import Image, ImageFilter

src, out = sys.argv[1], sys.argv[2]
open_px = int(sys.argv[3]) if len(sys.argv) > 3 else 0
min_frac = float(sys.argv[4]) if len(sys.argv) > 4 else 0.01
im = np.asarray(Image.open(src).convert("RGB")).astype(np.float32)
M = np.array([255.0, 0.0, 255.0], dtype=np.float32)
d = np.sqrt(((im - M) ** 2).sum(axis=2))
a = np.clip((d - 60.0) / (150.0 - 60.0), 0.0, 1.0)
alpha_img = Image.fromarray((a * 255).astype(np.uint8))
if open_px:
    k = 2 * open_px + 1
    alpha_img = alpha_img.filter(ImageFilter.MinFilter(k)).filter(ImageFilter.MaxFilter(k))
alpha_img = alpha_img.filter(ImageFilter.MinFilter(3))  # 1 px erode: drops the last pink ring
a = np.asarray(alpha_img).astype(np.float32) / 255.0
# drop stray specks and string stubs: components smaller than min_frac of the largest one
lab, n = ndimage.label(a > 0.05)
if n > 1:
    sizes = ndimage.sum(np.ones_like(a), lab, range(1, n + 1))
    keep = [i + 1 for i, sz in enumerate(sizes) if sz >= min_frac * sizes.max()]
    a = a * np.isin(lab, keep)
af = np.maximum(a, 1e-3)[..., None]
col = np.clip((im - (1.0 - af) * M) / af, 0, 255)
rgba = np.dstack([col, a * 255.0]).astype(np.uint8)
Image.fromarray(rgba, "RGBA").save(out)
