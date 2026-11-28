"""Builds the Stick Archer app icon, v3: a bold game emblem (owner request 2026-11-28, replacing
the v2 arena action shot) - a gold-rimmed shield on a royal-blue sunburst, a big golden bow with
a nocked arrow aimed up-right across it, and a red ribbon reading STICK ARCHER.

Drawn entirely in code at 2x and scaled down, so it stays crisp. Everything important sits
inside the central circle, because Android's adaptive icon may mask the square to a circle.

Run from the repo root:  python3 designs/app_icon_v3/make_icon.py [--install]
Outputs go to designs/app_icon_v3/ (master + rounded/circle previews). With --install it also
writes phaser-game/assets/icon-{only,foreground,background}.png (the inputs to
`npm run android:assets`) and the web icon.
"""
import math
import os
import sys

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'designs', 'app_icon_v3')
GAME = os.path.join(ROOT, 'phaser-game')
FONT = os.path.join(GAME, 'public', 'assets', 'fonts', 'LilitaOne-Regular.ttf')
WEB_ICONS = os.path.join(GAME, 'public', 'assets', 'icons')

S = 1024
K = 2  # supersampling
W = S * K


def p(x, y):
    return (x * K, y * K)


def radial(size, inner, outer, cx=0.5, cy=0.5, r=0.75):
    """Radial gradient from `inner` (centre) to `outer` (edge)."""
    w, h = size
    small = Image.new('RGB', (256, 256))
    px = small.load()
    for j in range(256):
        for i in range(256):
            d = min(1.0, math.hypot(i / 255 - cx, j / 255 - cy) / r)
            px[i, j] = tuple(int(inner[k] + (outer[k] - inner[k]) * d) for k in range(3))
    return small.resize((w, h), Image.BICUBIC)


def vertical(size, top, bottom):
    w, h = size
    g = Image.new('RGB', (1, 256))
    for j in range(256):
        t = j / 255
        g.putpixel((0, j), tuple(int(top[k] + (bottom[k] - top[k]) * t) for k in range(3)))
    return g.resize((w, h), Image.BICUBIC)


def background():
    """Royal-blue sunburst with a soft vignette."""
    bg = radial((W, W), (74, 140, 255), (14, 40, 130), r=0.72).convert('RGBA')
    rays = Image.new('L', (W, W), 0)
    d = ImageDraw.Draw(rays)
    c = W / 2
    n = 18
    for i in range(n):
        a0 = (i / n) * 2 * math.pi
        a1 = a0 + math.pi / n
        R = W
        d.polygon([(c, c), (c + R * math.cos(a0), c + R * math.sin(a0)), (c + R * math.cos(a1), c + R * math.sin(a1))], fill=38)
    light = Image.new('RGBA', (W, W), (255, 255, 255, 0))
    light.putalpha(rays)
    bg.alpha_composite(light)
    return bg


def bezier(p0, p1, p2, p3, n=60):
    pts = []
    for i in range(n + 1):
        t = i / n
        u = 1 - t
        pts.append((u ** 3 * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t ** 3 * p3[0],
                    u ** 3 * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t ** 3 * p3[1]))
    return pts


def stroke(d, pts, width, fill):
    """A smooth round-capped stroke: discs stamped every couple of pixels along the path
    (PIL's thick polylines leave notches at every joint)."""
    r = width / 2
    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
        n = max(1, int(math.hypot(x1 - x0, y1 - y0) / 2))
        for i in range(n + 1):
            t = i / n
            x, y = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t
            d.ellipse([x - r, y - r, x + r, y + r], fill=fill)


def shield_points():
    """Heater shield, centred, in 1x units: flat-ish top, straight sides, curved point."""
    pts = []
    top, left, right, side_end, tip = 190, 222, 802, 560, 900
    # gently arched top edge
    for i in range(31):
        t = i / 30
        x = left + (right - left) * t
        pts.append((x, top - math.sin(t * math.pi) * 26))
    pts += bezier((right, top), (right + 4, 380), (right, 470), (right, side_end), 20)[1:]
    pts += bezier((right, side_end), (right, 720), (640, 830), (512, tip), 30)[1:]
    pts += bezier((512, tip), (384, 830), (left, 720), (left, side_end), 30)[1:]
    pts += bezier((left, side_end), (left, 470), (left - 4, 380), (left, top), 20)[1:]
    return pts


def scale_about(pts, f, c=(512, 545)):
    return [(c[0] + (x - c[0]) * f, c[1] + (y - c[1]) * f) for x, y in pts]


def shield():
    layer = Image.new('RGBA', (W, W), (0, 0, 0, 0))
    outer = [p(*q) for q in scale_about(shield_points(), 1.0)]
    rim = [p(*q) for q in scale_about(shield_points(), 0.9)]
    inner = [p(*q) for q in scale_about(shield_points(), 0.86)]

    # drop shadow
    sh = Image.new('L', (W, W), 0)
    ImageDraw.Draw(sh).polygon([(x, y + 26 * K) for x, y in outer], fill=150)
    shadow = Image.new('RGBA', (W, W), (4, 12, 50, 0))
    shadow.putalpha(sh.filter(ImageFilter.GaussianBlur(18 * K)))
    layer.alpha_composite(shadow)

    def fill_poly(poly, img):
        m = Image.new('L', (W, W), 0)
        ImageDraw.Draw(m).polygon(poly, fill=255)
        img = img.convert('RGBA')
        img.putalpha(m)
        layer.alpha_composite(img)

    fill_poly([(x, y) for x, y in outer], vertical((W, W), (120, 66, 0), (80, 40, 0)))  # dark edge
    fill_poly([p(*q) for q in scale_about(shield_points(), 0.975)], vertical((W, W), (255, 226, 110), (222, 140, 20)))  # gold rim
    fill_poly(rim, vertical((W, W), (120, 66, 0), (90, 46, 0)))  # inner bevel line
    fill_poly(inner, radial((W, W), (52, 104, 230), (12, 30, 96), cy=0.42, r=0.5))  # blue field

    # glossy highlight on the upper half of the field
    m = Image.new('L', (W, W), 0)
    ImageDraw.Draw(m).polygon(inner, fill=255)
    gloss = Image.new('L', (W, W), 0)
    ImageDraw.Draw(gloss).ellipse([p(180, 60)[0], p(180, 60)[1], p(844, 470)[0], p(844, 470)[1]], fill=46)
    gloss = ImageChops.multiply(gloss.filter(ImageFilter.GaussianBlur(30 * K)), m)
    g = Image.new('RGBA', (W, W), (255, 255, 255, 0))
    g.putalpha(gloss)
    layer.alpha_composite(g)
    return layer


def bow_and_arrow():
    """Bow + nocked arrow, drawn level (arrow pointing right), then tilted up-right."""
    L = Image.new('RGBA', (W, W), (0, 0, 0, 0))
    d = ImageDraw.Draw(L)
    grip = (470, 512)
    up = bezier((322, 196), (400, 205), (488, 330), grip)
    lo = bezier(grip, (488, 694), (400, 819), (322, 828))
    limb = [p(*q) for q in up + lo[1:]]
    nock = (236, 512)

    # string (behind the arrow)
    s = [p(322, 196), p(*nock), p(322, 828)]
    d.line(s, fill=(40, 25, 10, 255), width=12 * K, joint='curve')
    d.line(s, fill=(255, 250, 235, 255), width=6 * K, joint='curve')

    # bow limbs: dark outline, gold body, light edge
    stroke(d, limb, 58 * K, (70, 38, 0, 255))
    stroke(d, limb, 42 * K, (240, 176, 40, 255))
    stroke(d, [p(x - 6, y) for x, y in up[6:-8]], 12 * K, (255, 238, 150, 255))
    stroke(d, [p(x - 6, y) for x, y in lo[8:-6]], 12 * K, (255, 238, 150, 255))
    # recurve tips
    for ty, dy in ((196, -1), (828, 1)):
        tip = [p(322, ty), p(296, ty + dy * 8), p(278, ty + dy * 34)]
        stroke(d, tip, 30 * K, (70, 38, 0, 255))
        stroke(d, tip, 18 * K, (240, 176, 40, 255))
    # leather grip
    d.rounded_rectangle([*p(446, 452), *p(498, 572)], radius=10 * K, fill=(55, 28, 10, 255))
    d.rounded_rectangle([*p(452, 458), *p(492, 566)], radius=8 * K, fill=(120, 62, 26, 255))
    for gy in (470, 494, 518, 542):
        d.line([p(452, gy), p(492, gy + 8)], fill=(80, 40, 15, 255), width=4 * K)

    # arrow shaft
    head_base = 812
    d.line([p(nock[0] - 4, 512), p(head_base, 512)], fill=(50, 28, 10, 255), width=26 * K)
    d.line([p(nock[0] - 4, 512), p(head_base, 512)], fill=(214, 150, 80, 255), width=14 * K)
    d.line([p(nock[0], 508), p(head_base, 508)], fill=(245, 200, 140, 255), width=4 * K)
    # fletching
    for sgn in (1, -1):
        f = [p(nock[0] + 8, 512), p(nock[0] - 20, 512 + sgn * 46), p(nock[0] + 78, 512 + sgn * 46), p(nock[0] + 100, 512)]
        d.polygon(f, fill=(110, 20, 20, 255))
        f2 = [p(nock[0] + 16, 512), p(nock[0] - 6, 512 + sgn * 36), p(nock[0] + 76, 512 + sgn * 36), p(nock[0] + 92, 512)]
        d.polygon(f2, fill=(232, 52, 48, 255))
    # head: dark outline, steel, shine
    d.polygon([p(head_base - 10, 466), p(900, 512), p(head_base - 10, 558), p(head_base + 16, 512)], fill=(30, 30, 45, 255))
    d.polygon([p(head_base - 2, 478), p(884, 512), p(head_base - 2, 546), p(head_base + 20, 512)], fill=(205, 218, 235, 255))
    d.polygon([p(head_base + 4, 486), p(880, 512), p(head_base + 22, 512)], fill=(255, 255, 255, 255))

    L = L.rotate(32, resample=Image.BICUBIC, center=p(560, 512))
    # a touch smaller, and centred on the shield's field (the grip sat left of centre)
    f = 0.86
    small = L.resize((int(W * f), int(W * f)), Image.LANCZOS)
    L = Image.new('RGBA', (W, W), (0, 0, 0, 0))
    L.alpha_composite(small, (int(W * (1 - f) / 2 + 58 * K), int(W * (1 - f) / 2 - 6 * K)))
    # sticker outline so it pops off the blue field
    a = L.getchannel('A').filter(ImageFilter.MaxFilter(9 * K + 1))
    out = Image.new('RGBA', (W, W), (0, 0, 0, 0))
    sh = Image.new('RGBA', (W, W), (4, 10, 40, 0))
    sh.putalpha(a.point(lambda v: int(v * 0.55)).filter(ImageFilter.GaussianBlur(8 * K)))
    out.alpha_composite(sh, (0, 10 * K))
    white = Image.new('RGBA', (W, W), (255, 255, 255, 0))
    white.putalpha(a)
    out.alpha_composite(white)
    out.alpha_composite(L)
    return out


def ribbon():
    """Red banner across the lower shield with the name in chunky white letters."""
    layer = Image.new('RGBA', (W, W), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    cy, h = 718, 140
    l, r = 150, 874
    # folded tails behind the band
    for sgn in (1, -1):
        x0 = l if sgn == 1 else r
        inner_x = x0 + sgn * 70
        outer_x = x0 - sgn * 40
        tail = [p(inner_x, cy - h / 2 + 34), p(outer_x, cy - h / 2 + 34), p(outer_x + sgn * 30, cy + h / 2 - 10 + 30),
                p(outer_x, cy + h / 2 + 30 + 20), p(inner_x, cy + h / 2 + 30 + 20)]
        d.polygon(tail, fill=(70, 8, 6, 255))
        d.polygon([(x + sgn * 6 * K, y + 4 * K) for x, y in tail[1:4]] + [tail[4], tail[0]], fill=(150, 22, 16, 255))
    # band: dark outline, then red gradient with a gentle smile curve
    def band(pad):
        top = [p(l - pad + (r - l + 2 * pad) * t, cy - h / 2 - pad + math.sin(t * math.pi) * 22) for t in [i / 40 for i in range(41)]]
        bot = [p(r + pad - (r - l + 2 * pad) * t, cy + h / 2 + pad + math.sin(t * math.pi) * 22) for t in [i / 40 for i in range(41)]]
        return top + bot
    d.polygon(band(8), fill=(70, 8, 6, 255))
    m = Image.new('L', (W, W), 0)
    ImageDraw.Draw(m).polygon(band(0), fill=255)
    red = vertical((W, W), (255, 84, 66), (176, 22, 14)).convert('RGBA')
    red.putalpha(m)
    layer.alpha_composite(red)
    # shine strip
    shine = Image.new('L', (W, W), 0)
    ImageDraw.Draw(shine).polygon(band(0)[:41] + [(x, y + 26 * K) for x, y in reversed(band(0)[:41])], fill=70)
    s = Image.new('RGBA', (W, W), (255, 255, 255, 0))
    s.putalpha(shine)
    layer.alpha_composite(s)

    # lettering, following the band's curve: each letter placed on the arc
    text = 'STICK ARCHER'
    font = ImageFont.truetype(FONT, 98 * K)
    widths = [font.getlength(ch) for ch in text]
    track = 2 * K
    total = sum(widths) + track * (len(text) - 1)
    x = W / 2 - total / 2
    for ch, w in zip(text, widths):
        t = (x + w / 2 - p(l, 0)[0]) / ((r - l) * K)
        y = p(0, cy)[1] + math.sin(t * math.pi) * 22 * K - 4 * K
        tile = Image.new('RGBA', (int(w + 60 * K), int(170 * K)), (0, 0, 0, 0))
        td = ImageDraw.Draw(tile)
        o = (30 * K, 20 * K)
        td.text((o[0], o[1] + 8 * K), ch, font=font, fill=(60, 6, 4, 255), stroke_width=10 * K, stroke_fill=(60, 6, 4, 255))
        td.text(o, ch, font=font, fill=(255, 255, 255, 255), stroke_width=9 * K, stroke_fill=(70, 8, 6, 255))
        ang = -math.degrees(math.atan(math.cos(t * math.pi) * math.pi * 22 / (r - l)))
        tile = tile.rotate(ang, resample=Image.BICUBIC, expand=False)
        layer.alpha_composite(tile, (int(x - 30 * K), int(y - tile.height / 2 - 6 * K)))
        x += w + track
    return layer


def sparkle(layer, cx, cy, r):
    d = ImageDraw.Draw(layer)
    c = p(cx, cy)
    R = r * K
    d.polygon([(c[0], c[1] - R), (c[0] + R * 0.22, c[1] - R * 0.22), (c[0] + R, c[1]), (c[0] + R * 0.22, c[1] + R * 0.22),
               (c[0], c[1] + R), (c[0] - R * 0.22, c[1] + R * 0.22), (c[0] - R, c[1]), (c[0] - R * 0.22, c[1] - R * 0.22)],
              fill=(255, 250, 220, 255))


def main():
    os.makedirs(OUT, exist_ok=True)
    bg = background()
    fg = Image.new('RGBA', (W, W), (0, 0, 0, 0))
    fg.alpha_composite(shield())
    fg.alpha_composite(bow_and_arrow())
    fg.alpha_composite(ribbon())
    sparkle(fg, 790, 230, 34)
    sparkle(fg, 838, 300, 18)

    bg = bg.resize((S, S), Image.LANCZOS)
    fg = fg.resize((S, S), Image.LANCZOS)
    master = bg.copy()
    master.alpha_composite(fg)
    master.convert('RGB').save(os.path.join(OUT, 'app_icon_1024.png'))

    # previews: rounded square (launcher) and circle (adaptive mask) side by side
    prev = Image.new('RGBA', (S * 2 + 60, S), (235, 238, 245, 255))
    for i, shape in enumerate(('rounded', 'circle')):
        m = Image.new('L', (S, S), 0)
        if shape == 'rounded':
            ImageDraw.Draw(m).rounded_rectangle([0, 0, S - 1, S - 1], radius=230, fill=255)
        else:
            ImageDraw.Draw(m).ellipse([0, 0, S - 1, S - 1], fill=255)
        prev.paste(master, (i * (S + 60), 0), m)
    prev.save(os.path.join(OUT, 'preview.png'))
    small = Image.new('RGBA', (48 * 4 + 40, 48 + 20), (235, 238, 245, 255))
    for i, sz in enumerate((48, 72, 96)):
        pass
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
