#!/usr/bin/env python3
"""Measure the bow grip of fitted crouch sprites (public/assets/chars/<art>_duck.png, 360x480).

  scripts/measure-duck-grip.py [art ...]     (default: every *_duck.png)

The crouch art holds the front fist forward at chest height (ART_ASSET_PROMPTS.md "Duck crouch poses").
The grip is the front-most opaque column in the band above the knees, 16 px in from the edge (the rule
used for the standing poses), at the fist's vertical middle. Prints DUCK_ANCHORS lines for geometry.ts.
"""
import glob, os, sys
import numpy as np
from PIL import Image

root = os.path.join(os.path.dirname(__file__), '..', 'public', 'assets', 'chars')
arts = sys.argv[1:] or sorted(os.path.basename(p)[:-9] for p in glob.glob(os.path.join(root, '*_duck.png')))
for art in arts:
    a = np.asarray(Image.open(os.path.join(root, f'{art}_duck.png')).convert('RGBA'))[:, :, 3] > 128
    rows = np.where(a.any(axis=1))[0]
    top, bot = rows.min(), rows.max()
    h = bot - top
    band = a[top + int(h * 0.25): top + int(h * 0.65)]  # chest to above the knee
    cols = np.where(band.any(axis=0))[0]
    right = cols.max()
    ys = np.where(band[:, right - 12: right + 1].any(axis=1))[0] + top + int(h * 0.25)
    print(f"  {art}: {{ grip: {{ x: {right - 16}, y: {int(ys.mean())} }}, tilt: 0, scale: 0.8 }},")
