"""Builds the Stick Archer app icon: a moment from a real match in the game's own Duel
arena (like sports-game store icons that show the pitch) - the hero big in the
foreground mid-draw, an opponent across the glowing ring, an arrow streaking between.

Run from the repo root:  python3 designs/app_icon_v2/make_icon.py [--install]
Outputs go to designs/app_icon_v2/ (master + rounded preview). With --install it also
writes phaser-game/assets/icon-{only,foreground,background}.png (the inputs to
`npm run android:assets`) and the web favicon.
"""
import math
import os
import sys

from PIL import Image, ImageDraw, ImageEnhance, ImageFilter

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'designs', 'app_icon_v2')
GAME = os.path.join(ROOT, 'phaser-game')
HERO = os.path.join(ROOT, 'designs', 'assets', 'icons', 'hero_cutout.png')
FOE = os.path.join(GAME, 'public', 'assets', 'chars', 'soldier_charge.png')
ARENA = os.path.join(GAME, 'public', 'assets', 'bg', 'arena_duel.jpg')
WEB_ICONS = os.path.join(GAME, 'public', 'assets', 'icons')

S = 1024
ROT = 12  # how far the hero tilts up to aim


def arena():
    """Square crop of the Duel arena (castle + ring), brightened to read at icon size."""
    img = Image.open(ARENA).convert('RGB')
    full = img.crop((620, 160, 1520, 1060)).resize((S, S), Image.LANCZOS)
    full = ImageEnhance.Brightness(full).enhance(1.45)
    full = ImageEnhance.Color(full).enhance(1.35)
    full = ImageEnhance.Contrast(full).enhance(1.1)
    # moon-glow behind the opponent pulls the eye across the arena
    glow = Image.new('L', (S, S), 0)
    ImageDraw.Draw(glow).ellipse([560, 120, 1000, 560], fill=120)
    full.paste((190, 220, 255), (0, 0), glow.filter(ImageFilter.GaussianBlur(110)))
    return full.convert('RGBA')


def sticker(img, outline_px, shadow_alpha):
    """White sticker outline + soft shadow, returned with padding."""
    pad = outline_px * 3
    a = Image.new('L', (img.width + 2 * pad, img.height + 2 * pad), 0)
    a.paste(img.getchannel('A'), (pad, pad))
    out = Image.new('RGBA', a.size, (0, 0, 0, 0))
    o = a.filter(ImageFilter.MaxFilter(outline_px * 2 + 1))
    sh = Image.new('RGBA', a.size, (5, 12, 40, 0))
    sh.putalpha(o.point(lambda v: int(v * shadow_alpha)).filter(ImageFilter.GaussianBlur(outline_px)))
    out.alpha_composite(sh, (outline_px // 2, outline_px))
    w = Image.new('RGBA', a.size, (255, 255, 255, 0))
    w.putalpha(o)
    out.alpha_composite(w)
    out.alpha_composite(img, (pad, pad))
    return out, pad


def hero():
    h = Image.open(HERO).convert('RGBA')
    h = h.crop((0, 0, h.width, int(h.height * 0.78)))  # knees up
    sc = 0.72
    h = h.resize((int(h.width * sc), int(h.height * sc)), Image.LANCZOS)
    w0, h0 = h.size
    h = h.rotate(ROT, resample=Image.BICUBIC, expand=True)
    px, py = 895 * sc - w0 / 2, 437 * sc - h0 / 2  # nocked arrow tip in the cutout
    r = math.radians(ROT)
    tip = (px * math.cos(r) + py * math.sin(r) + h.width / 2,
           -px * math.sin(r) + py * math.cos(r) + h.height / 2)
    img, pad = sticker(h, 9, 0.6)
    x, y = -120, S - h.height + 130
    return img, (x - pad, y - pad), (x + tip[0], y + tip[1])


def foe():
    f = Image.open(FOE).convert('RGBA').transpose(Image.FLIP_LEFT_RIGHT)
    f = f.crop(f.getbbox())
    sc = 290 / f.height
    f = f.resize((int(f.width * sc), int(f.height * sc)), Image.LANCZOS)
    img, pad = sticker(f, 5, 0.5)
    feet = (860, 625)  # standing on the far side of the ring
    return img, (feet[0] - f.width // 2 - pad, feet[1] - f.height - pad), f.size, feet


def shot(start, end):
    """Glowing arc trail (like a ball-trail in sports icons) and the arrow at its head."""
    layer = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    pts = []
    for i in range(41):
        t = i / 40
        x = start[0] + (end[0] - start[0]) * t
        y = start[1] + (end[1] - start[1]) * t - math.sin(t * math.pi) * 40
        pts.append((x, y))
    glow = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    for i in range(len(pts) - 1):
        t = i / (len(pts) - 1)
        gd.line([pts[i], pts[i + 1]], fill=(255, 210, 90, int(90 + 165 * t)), width=int(10 + 26 * t))
    glow = glow.filter(ImageFilter.GaussianBlur(9))
    layer.alpha_composite(glow)
    layer.alpha_composite(glow)
    d = ImageDraw.Draw(layer)
    for i in range(len(pts) - 1):
        t = i / (len(pts) - 1)
        d.line([pts[i], pts[i + 1]], fill=(255, 250, 225, int(150 + 105 * t)), width=int(4 + 8 * t))
    # arrow at the head, pointing along the trail
    tip = pts[-1]
    ang = math.atan2(tip[1] - pts[-4][1], tip[0] - pts[-4][0])
    ux, uy = math.cos(ang), math.sin(ang)
    nx, ny = -uy, ux
    tail = (tip[0] - ux * 125, tip[1] - uy * 125)
    d.line([tail, tip], fill=(60, 35, 15, 255), width=16)
    d.line([tail, tip], fill=(205, 145, 75, 255), width=9)
    hl, hw = 46, 22
    bx, by = tip[0] - ux * hl, tip[1] - uy * hl
    d.polygon([(tip[0] + ux * 6, tip[1] + uy * 6), (bx + nx * hw, by + ny * hw), (bx - nx * hw, by - ny * hw)],
              fill=(50, 35, 25, 255))
    d.polygon([tip, (bx + nx * (hw - 7), by + ny * (hw - 7)), (bx - nx * (hw - 7), by - ny * (hw - 7))],
              fill=(255, 225, 100, 255))
    for sgn in (1, -1):
        d.polygon([(tail[0] + ux * 26, tail[1] + uy * 26),
                   (tail[0] - ux * 6 + nx * 22 * sgn, tail[1] - uy * 6 + ny * 22 * sgn),
                   (tail[0] + ux * 4, tail[1] + uy * 4)], fill=(235, 55, 55, 255), outline=(90, 20, 20, 255))
    return layer


def main():
    os.makedirs(OUT, exist_ok=True)
    bg = arena()
    fg = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    f_img, f_pos, f_size, feet = foe()
    # contact shadow so the opponent stands on the arena floor
    sh = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(sh).ellipse([feet[0] - 80, feet[1] - 14, feet[0] + 80, feet[1] + 14], fill=(0, 0, 20, 150))
    fg.alpha_composite(sh.filter(ImageFilter.GaussianBlur(6)))
    fg.alpha_composite(f_img, f_pos)
    h_img, h_pos, bow_tip = hero()
    chest = (feet[0] - 25, feet[1] - f_size[1] * 0.62)
    # the arrow is caught just before it reaches the opponent
    end = (bow_tip[0] + (chest[0] - bow_tip[0]) * 0.72, bow_tip[1] + (chest[1] - bow_tip[1]) * 0.72)
    fg.alpha_composite(shot((bow_tip[0] + 30, bow_tip[1] - 6), end))
    fg.alpha_composite(h_img, h_pos)

    master = bg.copy()
    master.alpha_composite(fg)
    master.convert('RGB').save(os.path.join(OUT, 'app_icon_1024.png'))

    mask = Image.new('L', (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, S - 1, S - 1], radius=230, fill=255)
    prev = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    prev.paste(master, (0, 0), mask)
    prev.save(os.path.join(OUT, 'preview_rounded.png'))

    if '--install' in sys.argv:
        # capacitor-assets draws adaptive layers with a 16.7% inset, so the image it is
        # given IS the visible window - the same square as the classic icon.
        assets = os.path.join(GAME, 'assets')
        master.convert('RGB').save(os.path.join(assets, 'icon-only.png'))
        bg.convert('RGB').save(os.path.join(assets, 'icon-background.png'))
        fg.save(os.path.join(assets, 'icon-foreground.png'))
        master.resize((192, 192), Image.LANCZOS).save(os.path.join(WEB_ICONS, 'app_icon.png'))
        print('wrote phaser-game/assets/icon-*.png and the web icon; now run npm run android:assets')


if __name__ == '__main__':
    main()
