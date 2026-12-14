#!/usr/bin/env bash
# Records the demo of the README, for the light and the dark theme.
# Needs vhs, ffmpeg, node and qlmanage (macOS), which draws the SVG frames of the mark.
set -euo pipefail
cd "$(dirname "$0")/../../.."

light=docs/brand/animation/relevo-flow-demo-black.gif
dark=docs/brand/animation/relevo-flow-demo-white.gif
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir "$work/svg" "$work/png" "$work/seq"

vhs docs/brand/demo/flow-demo.tape

node docs/brand/demo/flow-demo-mark.cjs "$work/svg"
qlmanage -t -s 440 -o "$work/png" "$work"/svg/*.svg >/dev/null 2>&1
n=0
while read -r frame || [ -n "$frame" ]; do
  ln -s "$work/png/u$(printf '%04d' "$frame").svg.png" "$work/seq/$(printf '%04d' "$n").png"
  n=$((n + 1))
done <"$work/svg/frames.txt"

palette='split[x][y];[x]palettegen=reserve_transparent=0[p];[y][p]paletteuse=dither=none'
ffmpeg -v error -y -i "$light" -framerate 25 -i "$work/seq/%04d.png" \
  -filter_complex "[1]scale=130:130[m];[0][m]overlay=795:40:shortest=1,$palette" -loop 0 "$work/light.gif"
mv "$work/light.gif" "$light"
# The dark theme is the same recording with its colours inverted.
ffmpeg -v error -y -i "$light" -filter_complex "negate,$palette" -loop 0 "$dark"
