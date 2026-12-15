# Turns the Blender frames into the files the page serves.
#   bash design/3d/encode.sh <frames dir>
# Needs the promo project's ffmpeg (npx remotion ffmpeg) and Python with Pillow.
set -e
F="$1"
cd "$(dirname "$0")/../.."
OUT=docs/media
mkdir -p "$OUT"
FF="npx --prefix promo remotion ffmpeg"
# The loop is seamless: 240 frames, and frame 241 would be frame 1 again.
$FF -y -loglevel error -framerate 30 -i "$F/hero_%04d.png" -c:v libx264 -preset slow -crf 24 -pix_fmt yuv420p \
  -tune film -movflags +faststart -an "$OUT/desk-1080.mp4"
$FF -y -loglevel error -framerate 30 -i "$F/hero_%04d.png" -vf scale=1280:-2:flags=lanczos -c:v libx264 -preset slow -crf 26 \
  -pix_fmt yuv420p -tune film -movflags +faststart -an "$OUT/desk-720.mp4"
python - "$F" "$OUT" <<'EOF'
import sys
from PIL import Image
f, out = sys.argv[1], sys.argv[2]
def save(src, name, width):
    im = Image.open(src).convert('RGB')
    if im.width > width:
        im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    im.save(f'{out}/{name}.webp', quality=82, method=6)
    im.save(f'{out}/{name}.jpg', quality=84, optimize=True, progressive=True)
save(f'{f}/hero_0001.png', 'desk-poster', 1920)
save(f'{f}/studio_0001.png', 'desk-studio', 2560)
save(f'{f}/studio_0001.png', 'desk-studio-1280', 1280)
EOF
ls -la "$OUT"
