#!/usr/bin/env bash
# Regenerate the responsive image set (WebP + JPEG/PNG fallbacks).
# Requires ImageMagick 6/7 (`convert` or `magick`).
#
#   ./tools/optimize-images.sh
#
# Photos  -> <name>-480.webp / <name>-960.webp / <name>-960.jpg
# Icons   -> <name>-64.webp  / <name>-128.webp  / <name>-256.webp  (+ optimised .png)
set -euo pipefail
cd "$(dirname "$0")/.."

CONVERT=$(command -v magick || command -v convert)

photos=(assets/img/photo/p1.png assets/img/photo/p2.png assets/img/photo/p3.png)
icons=(assets/img/logo/logo.png assets/img/logo/Arya-White.png assets/img/logo/instagram.png
       assets/img/logo/telegram.png assets/img/logo/whatsapp.png)

for src in "${photos[@]}"; do
  base="${src%.png}"
  "$CONVERT" "$src" -resize 480x480 -strip -quality 80 -define webp:method=6 "${base}-480.webp"
  "$CONVERT" "$src" -resize 960x960 -strip -quality 82 -define webp:method=6 "${base}-960.webp"
  "$CONVERT" "$src" -resize 960x960 -strip -quality 82 -sampling-factor 4:2:0 "${base}-960.jpg"
  # PNG fallback kept for anything that still references the original path
  "$CONVERT" "$src" -resize 960x960 -strip -colors 256 -define png:compression-level=9 "$src"
done

for src in "${icons[@]}"; do
  base="${src%.png}"
  for w in 64 128 256; do
    "$CONVERT" "$src" -resize "${w}x${w}" -strip -quality 82 -define webp:method=6 "${base}-${w}.webp"
  done
  "$CONVERT" "$src" -resize 256x256 -strip -colors 128 -define png:compression-level=9 "$src"
done

echo "done"
