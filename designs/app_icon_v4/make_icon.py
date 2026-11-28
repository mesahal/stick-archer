"""Builds the Stick Archer app icon, v4 (owner request 2026-11-28): a moment from a real match,
built only from the game's own match art so the icon looks exactly like playing.

The forest arena behind; one archer - the player's adventurer - big, drawing his bow on a
floating wooden platform; the stone pillar beside him and an arrow in flight over it, off across
the arena (owner asked for a single character, no opponent). Everything important sits inside the central circle so
Android's round adaptive mask doesn't clip it.

Run from the repo root:  python3 designs/app_icon_v4/make_icon.py [--install]
Outputs go to designs/app_icon_v4/ (master + square/round preview). With --install it also
writes phaser-game/assets/icon-{only,foreground,background}.png (the inputs to
`npm run android:assets`) and the web icon.
"""
import math
import os
import sys

from PIL import Image, ImageDraw, ImageEnhance, ImageFilter

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'designs', 'app_icon_v4')
GAME = os.path.join(ROOT, 'phaser-game')
A = os.path.join(GAME, 'public', 'assets')
WEB_ICONS = os.path.join(A, 'icons')

S = 1024


def load(rel):
    return Image.open(os.path.join(A, rel)).convert('RGBA')


def fit_w(img, w):
    img = img.crop(img.getbbox())
    return img.resize((round(w), round(img.height * w / img.width)), Image.LANCZOS)


def fit_h(img, h):
    img = img.crop(img.getbbox())
    return img.resize((round(img.width * h / img.height), round(h)), Image.LANCZOS)


def arena(name='arena_forest'):
    """Square crop of a match arena (forest by default: the one a match opens in), brightened
    for icon size."""
    img = Image.open(os.path.join(A, 'bg', f'{name}.jpg')).convert('RGB')
    full = img.crop((260, 0, 1340, 1080)).resize((S, S), Image.LANCZOS)
    full = ImageEnhance.Brightness(full).enhance(1.55)
    full = ImageEnhance.Color(full).enhance(1.3)
    full = ImageEnhance.Contrast(full).enhance(1.08)
    full = full.convert('RGBA')
    # moonlight behind the hero's head and bow so his silhouette pops
    glow = Image.new('L', (S, S), 0)
    ImageDraw.Draw(glow).ellipse([40, 40, 700, 620], fill=95)
    light = Image.new('RGBA', (S, S), (170, 225, 255, 0))
    light.putalpha(glow.filter(ImageFilter.GaussianBlur(110)))
    full.alpha_composite(light)
    return full


def sticker(img, outline_px, shadow_alpha):
    """White sticker outline + soft shadow, returned with its padding. Thin lines (bowstrings)
    get no outline: an outlined string boxes the bright sky inside the bow into a white patch.
    (An outline-free version was tried; the owner preferred the outline.)"""
    pad = outline_px * 3
    a = Image.new('L', (img.width + 2 * pad, img.height + 2 * pad), 0)
    a.paste(img.getchannel('A').point(lambda v: 255 if v > 160 else 0), (pad, pad))
    core = a.filter(ImageFilter.MinFilter(5))
    o = core.filter(ImageFilter.MaxFilter(outline_px * 2 + 5))
    out = Image.new('RGBA', a.size, (0, 0, 0, 0))
    sh = Image.new('RGBA', a.size, (5, 12, 40, 0))
    sh.putalpha(o.point(lambda v: int(v * shadow_alpha)).filter(ImageFilter.GaussianBlur(outline_px * 1.5)))
    out.alpha_composite(sh, (outline_px // 2, outline_px))
    w = Image.new('RGBA', a.size, (255, 255, 255, 0))
    w.putalpha(o)
    out.alpha_composite(w)
    out.alpha_composite(img, (pad, pad))
    return out, pad


def place_on(layer, sprite, feet_x, surface_y, outline):
    """A character standing with his feet on `surface_y`, sticker-outlined."""
    img, pad = sticker(sprite, outline, 0.55)
    layer.alpha_composite(img, (round(feet_x - sprite.width / 2 - pad), round(surface_y - sprite.height - pad + 4)))


def platform(layer, cx, top_y, w):
    """A floating wooden platform with a soft shadow under it; returns its walking surface y."""
    p = fit_w(load('arena/platform_top.png'), w)
    sh = Image.new('L', (S, S), 0)
    ImageDraw.Draw(sh).ellipse([cx - w * 0.45, top_y + p.height + 6, cx + w * 0.45, top_y + p.height + 40], fill=110)
    shadow = Image.new('RGBA', (S, S), (0, 0, 20, 0))
    shadow.putalpha(sh.filter(ImageFilter.GaussianBlur(14)))
    layer.alpha_composite(shadow)
    layer.alpha_composite(p, (round(cx - w / 2), round(top_y)))
    return top_y + p.height * 0.22  # the plank's top face


def arrow_in_flight(layer, x, y, length, angle_deg):
    """The game's arrow mid-flight, with a faint speed trail behind it."""
    a = fit_w(load('arena/arrow.png'), length)
    trail = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(trail)
    r = math.radians(angle_deg)
    ux, uy = math.cos(r), -math.sin(r)
    tail = (x - ux * length / 2, y - uy * length / 2)
    for i in range(24):
        t = i / 23
        px, py = tail[0] - ux * 220 * (1 - t), tail[1] - uy * 220 * (1 - t) + math.sin((1 - t) * 1.2) * 18
        d.ellipse([px - 3 - 5 * t, py - 3 - 5 * t, px + 3 + 5 * t, py + 3 + 5 * t], fill=(255, 240, 190, int(40 + 150 * t)))
    layer.alpha_composite(trail.filter(ImageFilter.GaussianBlur(3)))
    rot = a.rotate(angle_deg, resample=Image.BICUBIC, expand=True)
    img, pad = sticker(rot, 4, 0.4)
    layer.alpha_composite(img, (round(x - rot.width / 2 - pad), round(y - rot.height / 2 - pad)))


def main():
    os.makedirs(OUT, exist_ok=True)
    bg = arena()
    fg = Image.new('RGBA', (S, S), (0, 0, 0, 0))

    # Wide view: the stone pillar stands far back across the arena, small, near the horizon
    pillar = fit_w(load('arena/platform_pillar.png'), 78)
    px, base = 790, 700
    sh = Image.new('L', (S, S), 0)
    ImageDraw.Draw(sh).ellipse([px - 60, base - 10, px + 60, base + 10], fill=150)
    shadow = Image.new('RGBA', (S, S), (0, 0, 20, 0))
    shadow.putalpha(sh.filter(ImageFilter.GaussianBlur(6)))
    fg.alpha_composite(shadow)
    fg.alpha_composite(pillar, (px - pillar.width // 2, base - pillar.height))

    # arrow in flight, heading off toward the far pillar
    arrow_in_flight(fg, 640, 455, 150, 3)

    # the one archer, in front on his platform (smaller than before, for the wider view)
    surf = platform(fg, 330, 838, 380)
    hero = fit_h(load('chars/adventurer_charge.png'), 500)
    place_on(fg, hero, 322, surf, 8)

    master = bg.copy()
    master.alpha_composite(fg)
    master.convert('RGB').save(os.path.join(OUT, 'app_icon_1024.png'))

    # previews: rounded square (launcher) and circle (adaptive mask) side by side, plus small
    prev = Image.new('RGBA', (S * 2 + 60, S), (235, 238, 245, 255))
    for i, shape in enumerate(('rounded', 'circle')):
        m = Image.new('L', (S, S), 0)
        if shape == 'rounded':
            ImageDraw.Draw(m).rounded_rectangle([0, 0, S - 1, S - 1], radius=230, fill=255)
        else:
            ImageDraw.Draw(m).ellipse([0, 0, S - 1, S - 1], fill=255)
        prev.paste(master, (i * (S + 60), 0), m)
    prev.save(os.path.join(OUT, 'preview.png'))
    master.resize((96, 96), Image.LANCZOS).save(os.path.join(OUT, 'preview_96.png'))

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
