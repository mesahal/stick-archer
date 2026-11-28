"""Builds the Stick Archer app icon, v5 (owner's own picture, 2026-11-28): the adventurer drawing
a glowing golden bow in the arena at night. `source.webp` is the owner's image as supplied; this
script only removes the dotted gold circle around his feet (owner request) and installs it.

The circle is removed in two steps: the bright yellow dots are painted out with OpenCV inpainting,
then the whole ring band (their soft gold glow) is replaced with real stone floor copied from just
beside it, blended at the edges. Inpainting or recolouring the glow both left a visible ring. His
boots are boxed off from the band and are too dark and red to count as dots.

Run from the repo root:  python3 designs/app_icon_v5/make_icon.py [--install]
Outputs go to designs/app_icon_v5/ (master, the removal mask for checking, square/round preview).
With --install it also writes phaser-game/assets/icon-{only,foreground,background}.png (the inputs
to `npm run android:assets`) and the web icon.
"""
import os
import sys

import cv2
import numpy as np
from PIL import Image, ImageDraw

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'designs', 'app_icon_v5')
GAME = os.path.join(ROOT, 'phaser-game')
WEB_ICONS = os.path.join(GAME, 'public', 'assets', 'icons')
S = 1024

# The dotted circle, measured on source.webp: centre, radii, and how far a dot may sit off the line.
RING_C = (511, 875)
RING_R = (342, 95)
BAND = 0.16
# Boxes around his boots (left, right), measured on source.webp.
BOOTS = [(308, 700, 448, 915), (546, 700, 692, 892)]
# The stretch of the ring's top edge that runs between his legs (x range).
LEGS_GAP = (430, 560)


def ellipse_dist(h, w):
    """Normalised distance from the ring's centre: 1.0 on the ring's line."""
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    dx, dy = xx - RING_C[0], yy - RING_C[1]
    d = np.sqrt((dx / RING_R[0]) ** 2 + (dy / RING_R[1]) ** 2)
    return xx, yy, dx, dy, np.maximum(d, 1e-3)


def boots_box(h, w):
    m = np.zeros((h, w), bool)
    for x0, y0, x1, y1 in BOOTS:
        m[y0:y1, x0:x1] = True
    return m


def boot_pixels(img):
    """His boots: in each boot box, the one big connected shape of dark outline + brown leather
    (small detached bits of the same colour are the ring's glow, not boot), grown a little to
    keep the boot edges crisp."""
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    hue, sat, val = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    leather = ((val < 70) | ((hue <= 20) & (sat > 60))).astype(np.uint8)
    leather = cv2.morphologyEx(leather, cv2.MORPH_OPEN, np.ones((7, 7), np.uint8))
    out = np.zeros(img.shape[:2], np.uint8)
    for x0, y0, x1, y1 in BOOTS:
        box = leather[y0:y1, x0:x1]
        n, lab, stats, _ = cv2.connectedComponentsWithStats(box)
        if n > 1:
            big = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
            out[y0:y1, x0:x1] = (lab == big)
    out = cv2.morphologyEx(out, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
    return cv2.dilate(out, np.ones((3, 3), np.uint8), iterations=2).astype(bool)


def remove_dots(img):
    """Paints out the bright yellow dots (also the ones peeking past his boots; boot leather is a
    darker, redder brown than the dots)."""
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    hue, sat, val = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    h, w = img.shape[:2]
    *_, d = ellipse_dist(h, w)
    dots = (np.abs(d - 1.0) < BAND) & (val > 150) & (sat > 50) & ((hue >= 18) | ~boots_box(h, w))
    dots = cv2.dilate(dots.astype(np.uint8) * 255, np.ones((5, 5), np.uint8), iterations=2)
    return cv2.inpaint(img, dots, 7, cv2.INPAINT_TELEA), dots


def replace_band(img):
    """Swaps the whole ring band (the dots' soft gold glow) for real stone floor copied from just
    beside it, outside the ring (inside, the floor holds his boots). Blended in with a soft edge so
    there's no seam. Never touches his boots."""
    h, w = img.shape[:2]
    xx, yy, dx, dy, d = ellipse_dist(h, w)
    half = BAND * 1.9                       # band half-width (normalised)
    # outward: below and to the sides is open floor - except at the top between his legs, where
    # outward is his trousers, so that stretch copies from inside (the floor between his boots)
    between_legs = (yy < RING_C[1]) & (xx > LEGS_GAP[0]) & (xx < LEGS_GAP[1])
    shift = np.where(between_legs, -2.2 * half, 2.2 * half)
    k = (d + shift) / d
    mapx = (RING_C[0] + dx * k).astype(np.float32)
    mapy = (RING_C[1] + dy * k).astype(np.float32)
    floor = cv2.remap(img, mapx, mapy, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
    weight = np.clip((half - np.abs(d - 1.0)) / (half * 0.35), 0, 1)
    weight[boot_pixels(img)] = 0
    weight = cv2.GaussianBlur(weight.astype(np.float32), (0, 0), 2)[..., None]
    out = img.astype(np.float32) * (1 - weight) + floor.astype(np.float32) * weight
    out = np.clip(out, 0, 255).astype(np.uint8)
    # last flecks of gold right beside the boots: paint them out
    hsv = cv2.cvtColor(out, cv2.COLOR_BGR2HSV)
    fleck = (np.abs(d - 1.0) < half * 1.3) & (hsv[..., 0] >= 15) & (hsv[..., 0] <= 40) & (hsv[..., 1] > 35) \
        & (hsv[..., 2] > 60) & ~boot_pixels(img)
    fleck = cv2.dilate(fleck.astype(np.uint8) * 255, np.ones((3, 3), np.uint8), iterations=2)
    out = cv2.inpaint(out, fleck, 5, cv2.INPAINT_TELEA)
    return out, np.maximum((weight[..., 0] * 255).astype(np.uint8), fleck)


def main():
    os.makedirs(OUT, exist_ok=True)
    img = cv2.imread(os.path.join(OUT, 'source.webp'))
    if img.shape[:2] != (S, S):
        img = cv2.resize(img, (S, S), interpolation=cv2.INTER_LANCZOS4)
    clean, dots = remove_dots(img)
    clean, band = replace_band(clean)
    cv2.imwrite(os.path.join(OUT, 'removed_mask.png'), np.maximum(dots, band))
    master = Image.fromarray(cv2.cvtColor(clean, cv2.COLOR_BGR2RGB)).convert('RGBA')
    master.convert('RGB').save(os.path.join(OUT, 'app_icon_1024.png'))

    prev = Image.new('RGBA', (S * 2 + 60, S), (235, 238, 245, 255))
    for i, shape in enumerate(('rounded', 'circle')):
        m = Image.new('L', (S, S), 0)
        if shape == 'rounded':
            ImageDraw.Draw(m).rounded_rectangle([0, 0, S - 1, S - 1], radius=230, fill=255)
        else:
            ImageDraw.Draw(m).ellipse([0, 0, S - 1, S - 1], fill=255)
        prev.paste(master, (i * (S + 60), 0), m)
    prev.save(os.path.join(OUT, 'preview.png'))

    if '--install' in sys.argv:
        # One flat picture: the adaptive icon's background layer is the picture itself and the
        # foreground is empty, so Android shows exactly this image (masked to its launcher shape).
        assets = os.path.join(GAME, 'assets')
        master.convert('RGB').save(os.path.join(assets, 'icon-only.png'))
        master.convert('RGB').save(os.path.join(assets, 'icon-background.png'))
        Image.new('RGBA', (S, S), (0, 0, 0, 0)).save(os.path.join(assets, 'icon-foreground.png'))
        master.resize((192, 192), Image.LANCZOS).save(os.path.join(WEB_ICONS, 'app_icon.png'))
        print('wrote phaser-game/assets/icon-*.png and the web icon; now run npm run android:assets')


if __name__ == '__main__':
    main()
