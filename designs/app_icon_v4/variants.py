"""Renders alternative versions of the v4 app icon side by side, for the owner to pick from.
Doesn't install anything - make_icon.py stays the one that does.

Run from the repo root:  python3 designs/app_icon_v4/variants.py
Writes designs/app_icon_v4/variants/<n>_<name>.png (1024, square) and variants/sheet.png
(each one as a round launcher icon plus a small 96 px copy, labelled).
"""
import os

from PIL import Image, ImageDraw, ImageFilter, ImageFont

import make_icon as M

OUT = os.path.join(M.OUT, 'variants')
FONT = os.path.join(M.A, 'fonts', 'LilitaOne-Regular.ttf')
S = M.S


def pillar_far(fg, px=790, base=700, w=78):
    pillar = M.fit_w(M.load('arena/platform_pillar.png'), w)
    sh = Image.new('L', (S, S), 0)
    ImageDraw.Draw(sh).ellipse([px - w * 0.8, base - 10, px + w * 0.8, base + 10], fill=150)
    shadow = Image.new('RGBA', (S, S), (0, 0, 20, 0))
    shadow.putalpha(sh.filter(ImageFilter.GaussianBlur(6)))
    fg.alpha_composite(shadow)
    fg.alpha_composite(pillar, (px - pillar.width // 2, base - pillar.height))


def archer(fg, char='adventurer', x=322, h=500, plat_x=330, plat_y=838, plat_w=380):
    surf = M.platform(fg, plat_x, plat_y, plat_w)
    hero = M.fit_h(M.load(f'chars/{char}_charge.png'), h)
    M.place_on(fg, hero, x, surf, 8)


def title(img, text='STICK ARCHER', y=150, size=92):
    """Chunky white game lettering with a dark outline and drop, centred at y."""
    d = ImageDraw.Draw(img)
    font = ImageFont.truetype(FONT, size)
    w = d.textlength(text, font=font)
    x = (S - w) / 2
    d.text((x, y - size / 2 + 8), text, font=font, fill=(10, 20, 60, 255), stroke_width=12, stroke_fill=(10, 20, 60, 255))
    d.text((x, y - size / 2), text, font=font, fill=(255, 214, 80, 255), stroke_width=10, stroke_fill=(30, 22, 70, 255))


def scene(arena='arena_forest', char='adventurer', bird=False):
    bg = M.arena(arena)
    fg = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    if bird:
        # aiming up at one of the arena's birds (bonus targets in a match)
        b = M.fit_w(M.load('arena/bird.png'), 120)
        img, pad = M.sticker(b, 5, 0.4)
        fg.alpha_composite(img, (790 - b.width // 2 - pad, 250 - b.height // 2 - pad))
        M.arrow_in_flight(fg, 640, 365, 150, 18)
    else:
        pillar_far(fg)
        M.arrow_in_flight(fg, 640, 455, 150, 3)
    archer(fg, char)
    master = bg.copy()
    master.alpha_composite(fg)
    return master


def variants():
    v = []
    v.append(('current_forest', 'Current (forest)', scene()))
    v.append(('canyon', 'Canyon arena', scene('arena_canyon')))
    v.append(('fortress', 'Fortress arena', scene('arena_fortress')))
    v.append(('duel', 'Duel arena', scene('arena_duel')))
    v.append(('soldier', 'Soldier archer', scene(char='soldier')))
    v.append(('mirrored', 'Mirrored (shoots left)', scene().transpose(Image.FLIP_LEFT_RIGHT)))
    t = scene()
    title(t)
    v.append(('title', 'With title', t))
    v.append(('bird', 'Shooting a bird', scene(bird=True)))
    return v


def main():
    os.makedirs(OUT, exist_ok=True)
    vs = variants()
    cols, cell, small, pad, lab = 4, 440, 96, 30, 56
    rows = (len(vs) + cols - 1) // cols
    sheet = Image.new('RGB', (cols * (cell + pad) + pad, rows * (cell + lab + small + 3 * pad) + pad), (236, 239, 246))
    d = ImageDraw.Draw(sheet)
    font = ImageFont.truetype(FONT, 34)
    mask = Image.new('L', (cell, cell), 0)
    ImageDraw.Draw(mask).ellipse([0, 0, cell - 1, cell - 1], fill=255)
    smask = Image.new('L', (small, small), 0)
    ImageDraw.Draw(smask).ellipse([0, 0, small - 1, small - 1], fill=255)
    for i, (key, label, img) in enumerate(vs):
        img.convert('RGB').save(os.path.join(OUT, f'{i + 1}_{key}.png'))
        cx = pad + (i % cols) * (cell + pad)
        cy = pad + (i // cols) * (cell + lab + small + 3 * pad)
        d.text((cx, cy), f'{i + 1}. {label}', font=font, fill=(20, 30, 70))
        sheet.paste(img.resize((cell, cell), Image.LANCZOS).convert('RGB'), (cx, cy + lab), mask)
        sheet.paste(img.resize((small, small), Image.LANCZOS).convert('RGB'), (cx + cell // 2 - small // 2, cy + lab + cell + pad), smask)
    sheet.save(os.path.join(OUT, 'sheet.png'))
    print(os.path.join(OUT, 'sheet.png'))


if __name__ == '__main__':
    main()
