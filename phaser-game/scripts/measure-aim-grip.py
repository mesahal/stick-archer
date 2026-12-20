#!/usr/bin/env python3
"""Measure the front-fist grip of the aim-frame sprites (public/assets/chars/<art>_{idle,charge}_{up,down}.png, 360x480).

  scripts/measure-aim-grip.py [art ...]     (default: every *_idle_up.png)

Grip = 15 px in from the front-most opaque column (the rule the level charge pose follows: right 328 -> grip 313),
at the vertical middle of the fist. Prints AIM_ANCHORS lines for geometry.ts. The string hand (`draw`) is not
measurable from the alpha alone: it is printed as the level draw point (160,134) and must be nudged by eye, and `tilt` (the bow's angle against the
painted arm: about +20 down / -8 up for idle, +22 down / -24 up for charge on the Adventurer) is a starting value to tune by eye.
"""
import glob, os, sys
import numpy as np
from PIL import Image

root = os.path.join(os.path.dirname(__file__), '..', 'public', 'assets', 'chars')
arts = sys.argv[1:] or sorted(os.path.basename(p)[:-12] for p in glob.glob(os.path.join(root, '*_idle_up.png')))
for art in arts:
    print(f"  {art}: {{")
    for pose in ('idle', 'charge'):
        for band in ('up', 'down'):
            a = np.asarray(Image.open(os.path.join(root, f'{art}_{pose}_{band}.png')).convert('RGBA'))[:, :, 3] > 128
            right = np.where(a.any(axis=0))[0].max()
            ys = np.where(a[:, right - 12: right + 1].any(axis=1))[0]
            gx, gy = right - 15, int(ys.mean())
            draw = f"{{ x: 160, y: 134 }}" if pose == 'charge' else f"{{ x: {gx}, y: {gy} }}"
            tilt = {('idle', 'up'): -8, ('idle', 'down'): 20, ('charge', 'up'): -24, ('charge', 'down'): 22}[(pose, band)]
            print(f"    {pose}_{band}: {{ grip: {{ x: {gx}, y: {gy} }}, draw: {draw}, tilt: {tilt} }},")
    print("  },")
