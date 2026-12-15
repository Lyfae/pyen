# Pyen promo

A 33-second, 1920x1080 promo in the style of pyen.app. Not part of the website: Vercel serves only `docs/`.

- `npm i`, then `npx remotion studio` to preview and edit.
- `python soundtrack.py` writes `public/soundtrack.wav` (needs numpy). All sound is synthesized there.
- `npx remotion render Promo out/pyen-promo.mp4 --crf=18 --color-space=bt709 --image-format=png`

The wallpapers are the website's demo art (`docs/js/works.js`). `public/studio` holds real captures of Pyen Studio 0.7.0. The CPU and memory figures are the Windows ones in the site's Resources section.
