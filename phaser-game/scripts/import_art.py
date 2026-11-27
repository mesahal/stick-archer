#!/usr/bin/env python3
"""
Copies the Unity project's art into phaser-game/public/assets, cropped and scaled for the web.

The Unity project (../Assets) stays the single source of truth for art; re-run this after art
changes there:

    python3 scripts/import_art.py

Requires Pillow (pip install pillow).
"""
from __future__ import annotations
from pathlib import Path
import shutil
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]          # phaser-game/
UNITY = ROOT.parent / "Assets"
OUT = ROOT / "public" / "assets"


def out(rel: str) -> Path:
    p = OUT / rel
    p.parent.mkdir(parents=True, exist_ok=True)
    return p


def scaled(src: Path, dst: str, *, scale: float | None = None, max_side: int | None = None,
           crop: bool = False, fmt: str = "PNG"):
    im = Image.open(src)
    im = im.convert("RGBA") if fmt == "PNG" else im.convert("RGB")
    if crop and im.mode == "RGBA":
        box = im.getbbox()
        if box:
            im = im.crop(box)
    w, h = im.size
    if scale is not None:
        w, h = round(w * scale), round(h * scale)
    elif max_side is not None and max(w, h) > max_side:
        k = max_side / max(w, h)
        w, h = round(w * k), round(h * k)
    if (w, h) != im.size:
        im = im.resize((w, h), Image.LANCZOS)
    kw = {"quality": 86, "optimize": True} if fmt == "JPEG" else {"optimize": True}
    im.save(out(dst), fmt, **kw)
    return im.size


def main():
    # Characters: keep the full 1080x1440 canvas so every pose shares one foot anchor
    # (feet at y=1356/1440); 1/3 scale is ~2.5x the on-screen size.
    for folder, key in (("Player1_Adventurer", "adventurer"), ("Player2_Soldier", "soldier")):
        for pose in ("idle", "charge", "fire", "ragdoll"):
            scaled(UNITY / "Art/Sprites" / folder / f"archer_{pose}.png",
                   f"chars/{key}_{pose}.png", scale=1 / 3)

    scaled(UNITY / "Art/Sprites/arrow.png", "arena/arrow.png", crop=True, max_side=320)
    scaled(UNITY / "Art/Sprites/bird.png", "arena/bird.png", crop=True, max_side=256)
    scaled(UNITY / "Art/Platforms/platform_top.png", "arena/platform_top.png", crop=True, max_side=640)
    scaled(UNITY / "Art/Platforms/platform_pillar.png", "arena/platform_pillar.png", crop=True, max_side=640)
    scaled(UNITY / "Art/Platforms/crate.png", "arena/crate.png", crop=True, max_side=256)

    for name in ("menu_bg", "bg_victory", "bg_defeat"):
        scaled(UNITY / f"Art/UI/Backgrounds/{name}.png", f"bg/{name}.jpg", fmt="JPEG")
    for name in ("canyon", "duel", "forest", "fortress"):
        scaled(UNITY / f"Art/Backgrounds/arena_bg_{name}.png", f"bg/arena_{name}.jpg", fmt="JPEG")

    for name in ("hit_burst", "impact_ring", "spark", "dust", "smoke", "glow"):
        scaled(UNITY / f"Art/Particles/fx_{name}.png", f"fx/{name}.png", max_side=128)

    # Painted 9-slice shells. Buttons at half size: Unity border 80x24 -> 40x12 here.
    for name in ("lime", "gold", "primary", "success", "danger"):
        scaled(UNITY / f"Art/UI/Chrome/btn_shell_{name}.png", f"ui/btn_{name}.png", scale=0.5)
    scaled(UNITY / "Art/UI/Chrome/panel_shell_modal.png", "ui/panel_modal.png")      # border 72
    scaled(UNITY / "Art/UI/Chrome/panel_shell_card.png", "ui/panel_card.png")        # border 64
    scaled(UNITY / "Art/UI/Chrome/hud_shell_charge.png", "ui/hud_charge.png", scale=0.5)  # border 40x14
    scaled(UNITY / "Art/UI/Chrome/hud_shell_pill.png", "ui/hud_pill.png", scale=0.5)      # border 123x0

    icons = UNITY / "Resources/UI/Icons"
    for p in sorted(icons.glob("*.png")):
        big = p.stem in ("avatar_p1", "avatar_p2", "chest_hourly", "chest_mega")
        scaled(p, f"icons/{p.stem}.png", crop=True, max_side=256 if big else 128)

    fonts = UNITY / "Art/UI/Fonts"
    for f in ("LilitaOne-Regular.ttf", "LilitaOne-OFL.txt", "Inter-Bold.ttf", "Inter-ExtraBold.ttf",
              "Inter-Black.ttf", "LICENSE.txt"):
        shutil.copy2(fonts / f, out(f"fonts/{'Inter-LICENSE.txt' if f == 'LICENSE.txt' else f}"))

    print(f"Imported art into {OUT}")


if __name__ == "__main__":
    main()
