#!/usr/bin/env python3
"""Cut a Flow puppet-parts sheet into one PNG per piece (public/assets/rig/<art>/<part>.png).

  scripts/extract-parts.py <art>      reads public/assets/rig_src/<art>/parts_sheet.png (keyed RGBA)

The sheet holds seven separate pieces; each is a connected blob of opaque pixels. They are named by position (the layout
the Flow prompt produces): head top-left, torso below it, four arm pieces in the right column top to bottom (string arm
upper, string forearm, bow arm upper, bow forearm), legs bottom middle. Each crop keeps 3 px of padding. Prints the crop
origins in sheet px, which rigData.ts uses to turn sheet coordinates into pivots.
"""
import json, os, sys
import numpy as np
from PIL import Image
from scipy import ndimage

PAD = 3
art = sys.argv[1]
root = os.path.join(os.path.dirname(__file__), '..', 'public', 'assets')
im = Image.open(os.path.join(root, 'rig_src', art, 'parts_sheet.png')).convert('RGBA')
a = np.asarray(im)[:, :, 3]
lab, n = ndimage.label(a > 200)
blobs = []
for i, s in enumerate(ndimage.find_objects(lab), 1):
    area = int((lab[s] == i).sum())
    if area > 3000:
        blobs.append(dict(i=i, x0=s[1].start, x1=s[1].stop, y0=s[0].start, y1=s[0].stop))
assert len(blobs) == 7, f'expected 7 pieces, found {len(blobs)}'
cx = lambda b: (b['x0'] + b['x1']) / 2
left = sorted([b for b in blobs if cx(b) < 400], key=lambda b: b['y0'])      # head, torso
right = sorted([b for b in blobs if cx(b) >= 400 and b['y0'] < 600], key=lambda b: b['y0'])  # four arm pieces
legs = [b for b in blobs if cx(b) >= 400 and b['y0'] >= 600]
assert len(left) == 2 and len(right) == 4 and len(legs) == 1, (len(left), len(right), len(legs))
named = dict(head=left[0], torso=left[1], backUpper=right[0], backFore=right[1], frontUpper=right[2], frontFore=right[3], legs=legs[0])
out = os.path.join(root, 'rig', art)
os.makedirs(out, exist_ok=True)
meta = {}
for name, b in named.items():
    box = (max(b['x0'] - PAD, 0), max(b['y0'] - PAD, 0), min(b['x1'] + PAD, im.width), min(b['y1'] + PAD, im.height))
    arr = np.asarray(im.crop(box)).copy()
    # keep only this piece (drop neighbours that fall inside the padded box)
    mask = ndimage.binary_dilation(lab[box[1]:box[3], box[0]:box[2]] == b['i'], iterations=PAD)
    arr[~mask] = 0
    Image.fromarray(arr).save(os.path.join(out, f'{name}.png'))
    meta[name] = dict(x=box[0], y=box[1], w=box[2] - box[0], h=box[3] - box[1])
    print(f"{name}: crop origin ({box[0]},{box[1]}) size {box[2]-box[0]}x{box[3]-box[1]}")
json.dump(meta, open(os.path.join(root, 'rig_src', art, 'parts_meta.json'), 'w'), indent=2)
