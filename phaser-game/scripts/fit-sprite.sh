#!/bin/sh
# Fit a generated archer pose (flat magenta #ff00ff background) into the game's 360x480 sprite frame.
#   scripts/fit-sprite.sh <in.jpg|png> <out.png> [figureHeightPx=416] [feetBottomY=452] [feetCenterX=187]
# Keys out the magenta, trims, scales the figure to the height, and puts the BOTTOM of the boots at
# feetBottomY with the boots' horizontal centre at feetCenterX (src/game/archer.ts ORIGIN_X/ORIGIN_Y;
# the same frame as public/assets/chars/*.png). Needs ImageMagick (`magick`).
set -e
in="$1"; out="$2"; H="${3:-416}"; FY="${4:-452}"; FX="${5:-187}"
tmp="$(mktemp -d)"
magick "$in" -fuzz 22% -transparent '#ff00ff' -channel A -morphology Erode Disk:1 +channel -trim +repage "$tmp/k.png"
magick "$tmp/k.png" -resize "x$H" "$tmp/s.png"
w=$(magick identify -format %w "$tmp/s.png")
# boots' horizontal centre: the bottom 8% of the figure
bx=$(magick "$tmp/s.png" -gravity south -crop "x$((H * 8 / 100))+0+0" +repage -alpha extract -trim -format '%X %w' info: | awk '{gsub(/[+-]/," ",$1); print $0}' | awk '{print $1 + $2/2}')
x=$(awk -v fx="$FX" -v bx="$bx" 'BEGIN{printf "%d", fx - bx}')
y=$((FY - H))
magick -size 360x480 xc:none "$tmp/s.png" -geometry "+${x}+${y}" -composite "$out"
rm -rf "$tmp"
