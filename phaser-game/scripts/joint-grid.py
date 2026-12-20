#!/usr/bin/env python3
"""Draw a labelled 20 px grid over a sprite so joint positions can be read by eye.

  scripts/joint-grid.py <sprite.png> <out.png> [x0 y0 x1 y1]     (crop in canvas px; default the whole 360x480 frame)

The output is scaled 3x with grid lines every 20 canvas px and labels in canvas coordinates.
"""
import sys
from PIL import Image, ImageDraw

src, out = sys.argv[1], sys.argv[2]
x0, y0, x1, y1 = (int(v) for v in sys.argv[3:7]) if len(sys.argv) >= 7 else (0, 0, 360, 480)
S = 3
im = Image.open(src).convert('RGBA')
bg = Image.new('RGBA', im.size, (122, 138, 154, 255))
bg.alpha_composite(im)
bg = bg.crop((x0, y0, x1, y1)).resize(((x1 - x0) * S, (y1 - y0) * S), Image.NEAREST).convert('RGB')
d = ImageDraw.Draw(bg)
for x in range((x0 // 20) * 20, x1 + 1, 20):
    if x >= x0:
        d.line([((x - x0) * S, 0), ((x - x0) * S, bg.height)], fill=(255, 255, 0), width=1)
        d.text(((x - x0) * S + 2, 2), str(x), fill=(255, 255, 255))
for y in range((y0 // 20) * 20, y1 + 1, 20):
    if y >= y0:
        d.line([(0, (y - y0) * S), (bg.width, (y - y0) * S)], fill=(255, 255, 0), width=1)
        d.text((2, (y - y0) * S + 2), str(y), fill=(255, 255, 255))
bg.save(out)
